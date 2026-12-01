import { formatTimestamp, renderHelp, renderOutcomeText, renderPreviewText } from "./format.js";
import { parseTransaction, type ParsedTransaction } from "./parser.js";
import { PreviewStore } from "./previews.js";
import { containsSensitiveInput } from "./sensitive.js";
import { validateTransaction } from "./validation.js";
import type {
  Admin,
  ButtonAction,
  Channel,
  Clock,
  Config,
  ExtractionResult,
  ExtractionVocabulary,
  Extractor,
  IncomingMessage,
  Parser,
  TransactionRow,
  TransactionStore,
} from "./types.js";

export type CoreDeps = {
  channel: Channel;
  store: TransactionStore;
  clock: Clock;
  config: Config;
  previewTtlMs: number;
  /** The LLM fallback. When absent, the LLM is disabled. */
  extractor?: Extractor;
};

export type Core = {
  handleIncomingMessage(event: IncomingMessage): Promise<void>;
  handleButtonAction(event: ButtonAction): Promise<void>;
};

const SAVED = "✅ Tersimpan";
const CANCELLED = "❌ Dibatalkan";
const EXPIRED = "⌛ Kedaluwarsa";
const ALREADY_SAVED = "✅ Sudah tersimpan";
const NOT_SAVED = "⚠️ BELUM tersimpan";
const UNKNOWN_EXPIRED = "⌛ Preview kedaluwarsa, kirim ulang pesannya";
const EDITED_NOT_SUPPORTED = "edit tidak didukung, kirim pesan baru";
const TEXT_ONLY = "hanya pesan teks";
const SENSITIVE_REPLY = "Pesan berisi data sensitif, kirim ulang tanpa PIN/OTP/nomor rekening.";
const MULTIPLE_TRANSACTIONS_REPLY = "Kirim satu transaksi per pesan.";
const LLM_TIMEOUT_REPLY = "LLM timeout. Kirim ulang pesannya.";
const MAX_SAVE_ATTEMPTS = 3;

function missingInfoReply(fields: string[]): string {
  return `Informasi belum lengkap: ${fields.join(", ")}. Kirim ulang pesan lengkapnya.`;
}

function invalidExtractionReply(errors: string[]): string {
  return `Hasil LLM tidak valid: ${errors.join(" ")} Kirim ulang pesannya.`;
}

function extractorErrorReply(message: string): string {
  return `Gagal membaca pesan dengan LLM: ${message}. Kirim ulang pesannya.`;
}

export function createCore({ channel, store, clock, config, previewTtlMs, extractor }: CoreDeps): Core {
  const previews = new PreviewStore();

  return {
    async handleIncomingMessage(event) {
      if (event.chatType === "group") return;

      const admin = findAdmin(config, event.senderId);
      if (!admin) {
        await channel.sendText(event.chatId, `Akses ditolak. User ID kamu: ${event.senderId}`);
        return;
      }

      if (event.kind === "edited") {
        await channel.sendText(event.chatId, EDITED_NOT_SUPPORTED);
        return;
      }

      if (event.kind === "unsupported") {
        await channel.sendText(event.chatId, TEXT_ONLY);
        return;
      }

      if (isHelpCommand(event.text)) {
        await channel.sendText(event.chatId, renderHelp(config));
        return;
      }

      if (containsSensitiveInput(event.text)) {
        console.warn(
          `Sensitive input rejected: channel=${event.channel} chatId=${event.chatId} messageId=${event.messageId} senderId=${event.senderId}`,
        );
        await channel.sendText(event.chatId, SENSITIVE_REPLY);
        return;
      }

      const result = parseTransaction(config, event.text);
      if (result.ok) {
        await showPreview(event, admin, result.transaction, "RULE_BASED");
        return;
      }

      await handleRuleFailure(event, admin, result.errors);
    },

    async handleButtonAction(event) {
      const admin = findAdmin(config, event.senderId);
      if (!admin) return;

      const preview = previews.get(event.transactionId);
      if (!preview) {
        await answerUnknownPreview(event);
        return;
      }

      // Only the Admin who sent the original message may act on its Preview.
      if (preview.senderId !== event.senderId) return;

      if (isExpired(preview.createdAt, clock.now(), previewTtlMs)) {
        previews.delete(event.transactionId);
        // The row may have landed even though the save reported failure.
        const outcome = (await storeHasRow(store, event.transactionId)) ? ALREADY_SAVED : EXPIRED;
        await channel.showOutcome(event.chatId, {
          transactionId: event.transactionId,
          text: renderOutcomeText(outcome, preview.parsed),
        });
        return;
      }

      if (event.action === "cancel") {
        previews.delete(event.transactionId);
        await channel.showOutcome(event.chatId, {
          transactionId: event.transactionId,
          text: renderOutcomeText(CANCELLED, preview.parsed),
        });
        return;
      }

      if (event.action === "save" || event.action === "retry") {
        if (await save(preview.row)) {
          previews.delete(event.transactionId);
          await channel.showOutcome(event.chatId, {
            transactionId: event.transactionId,
            text: renderOutcomeText(SAVED, preview.parsed),
          });
          return;
        }
        await channel.showOutcome(event.chatId, {
          transactionId: event.transactionId,
          text: renderOutcomeText(NOT_SAVED, preview.parsed),
          actions: [{ id: "retry", label: "Coba lagi" }],
        });
      }
    },
  };

  /**
   * A rule-based parse or validation failure. When the LLM is enabled the
   * Extractor is tried; otherwise the validation error is sent as-is.
   */
  async function handleRuleFailure(
    event: IncomingMessage,
    admin: Admin,
    ruleErrors: string[],
  ): Promise<void> {
    if (!extractor) {
      await channel.sendText(event.chatId, `Pesan tidak dikenali. ${ruleErrors.join(" ")}`);
      return;
    }

    let result: ExtractionResult;
    try {
      result = await extractor.extract({
        rawMessage: event.text,
        errors: ruleErrors,
        vocabulary: buildVocabulary(config),
      });
    } catch (error) {
      await channel.sendText(event.chatId, extractorErrorReply(errorMessage(error)));
      return;
    }

    switch (result.kind) {
      case "missing":
        await channel.sendText(event.chatId, missingInfoReply(result.fields));
        return;
      case "multiple":
        await channel.sendText(event.chatId, MULTIPLE_TRANSACTIONS_REPLY);
        return;
      case "timeout":
        await channel.sendText(event.chatId, LLM_TIMEOUT_REPLY);
        return;
      case "error":
        await channel.sendText(event.chatId, extractorErrorReply(result.message));
        return;
      case "transaction": {
        const validated = validateTransaction(config, result.candidate);
        if (!validated.ok) {
          await channel.sendText(event.chatId, invalidExtractionReply(validated.errors));
          return;
        }
        await showPreview(event, admin, validated.transaction, "LLM");
      }
    }
  }

  async function showPreview(
    event: IncomingMessage,
    admin: Admin,
    transaction: ParsedTransaction,
    parser: Parser,
  ): Promise<void> {
    const row = buildRow(event, admin, transaction, parser);
    previews.set({
      row,
      parsed: transaction,
      senderId: event.senderId,
      chatId: event.chatId,
      createdAt: clock.now(),
    });

    await channel.showPreview(event.chatId, {
      transactionId: row.id,
      text: renderPreviewText(transaction),
      actions: [
        { id: "save", label: "Simpan" },
        { id: "cancel", label: "Batal" },
      ],
    });
  }

  /**
   * Up to 3 attempts. Each attempt checks the store first, so a row that
   * landed even though the append reported failure is never written twice.
   */
  async function save(row: TransactionRow): Promise<boolean> {
    for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt += 1) {
      try {
        // A row that landed even though append reported failure is found here.
        if (await store.exists(row.id)) return true;
        await store.append(row);
        return true;
      } catch {
        // A transient error or timeout, including a failed exists check: try the next attempt.
      }
    }
    return false;
  }

  /**
   * The Preview is no longer held (expired or lost on restart), so the store is
   * the only source of truth. It is never saved from here. A failed exists
   * check must still reply, and must not claim the row was saved.
   */
  async function answerUnknownPreview(event: ButtonAction): Promise<void> {
    const text = (await storeHasRow(store, event.transactionId)) ? ALREADY_SAVED : UNKNOWN_EXPIRED;
    await channel.showOutcome(event.chatId, { transactionId: event.transactionId, text });
  }
}

/** Whether the store already holds the Transaction ID. A failed check counts as absent. */
async function storeHasRow(store: TransactionStore, transactionId: string): Promise<boolean> {
  try {
    return await store.exists(transactionId);
  } catch {
    return false;
  }
}

function isExpired(createdAt: Date, now: Date, ttlMs: number): boolean {
  return now.getTime() - createdAt.getTime() >= ttlMs;
}

function findAdmin(config: Config, senderId: string): Admin | undefined {
  return config.admins.find((admin) => admin.telegramUserId === senderId);
}

function isHelpCommand(text: string): boolean {
  const command = text.trim().split(/\s+/)[0]?.toLowerCase().split("@")[0];
  return command === "/help" || command === "/start";
}

function buildRow(
  event: IncomingMessage,
  admin: Admin,
  transaction: ParsedTransaction,
  parser: Parser,
): TransactionRow {
  return {
    id: `${event.channel}:${event.chatId}:${event.messageId}`,
    timestamp: formatTimestamp(event.sentAt),
    adminId: admin.id,
    type: transaction.type.id,
    account: transaction.account.name,
    ...(transaction.destination ? { destination: transaction.destination.name } : {}),
    amount: transaction.amount,
    ...(transaction.fee !== undefined ? { fee: transaction.fee } : {}),
    ...(transaction.note !== undefined ? { note: transaction.note } : {}),
    rawMessage: event.text,
    parser,
  };
}

/** The allowed vocabulary the Extractor may choose from, derived from configuration. */
function buildVocabulary(config: Config): ExtractionVocabulary {
  return {
    types: config.transactionTypes.map((type) => ({
      id: type.id,
      keyword: type.keyword,
      aliases: type.aliases,
    })),
    accounts: config.accounts.map((account) => ({
      id: account.id,
      name: account.name,
      kind: account.kind,
      aliases: account.aliases,
    })),
    destinations: config.destinations.map((destination) => ({
      id: destination.id,
      name: destination.name,
      kind: destination.kind,
      aliases: destination.aliases,
    })),
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
