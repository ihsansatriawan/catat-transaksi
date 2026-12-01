import { formatTimestamp, renderHelp, renderOutcomeText, renderPreviewText } from "./format.js";
import { parseTransaction, type ParsedTransaction } from "./parser.js";
import { PreviewStore } from "./previews.js";
import { containsSensitiveInput } from "./sensitive.js";
import type {
  Admin,
  ButtonAction,
  Channel,
  Clock,
  Config,
  IncomingMessage,
  TransactionRow,
  TransactionStore,
} from "./types.js";

export type CoreDeps = {
  channel: Channel;
  store: TransactionStore;
  clock: Clock;
  config: Config;
  previewTtlMs: number;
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
const MAX_SAVE_ATTEMPTS = 3;

export function createCore({ channel, store, clock, config, previewTtlMs }: CoreDeps): Core {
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
      if (!result.ok) {
        await channel.sendText(event.chatId, `Pesan tidak dikenali. ${result.error}`);
        return;
      }

      const row = buildRow(event, admin, result.transaction);
      previews.set({
        row,
        parsed: result.transaction,
        senderId: event.senderId,
        chatId: event.chatId,
        createdAt: clock.now(),
      });

      await channel.showPreview(event.chatId, {
        transactionId: row.id,
        text: renderPreviewText(result.transaction),
        actions: [
          { id: "save", label: "Simpan" },
          { id: "cancel", label: "Batal" },
        ],
      });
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
        await channel.showOutcome(event.chatId, {
          transactionId: event.transactionId,
          text: renderOutcomeText(EXPIRED, preview.parsed),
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
   * Up to 3 attempts. Each attempt checks the store first, so a row that
   * landed even though the append reported failure is never written twice.
   */
  async function save(row: TransactionRow): Promise<boolean> {
    for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt += 1) {
      if (await store.exists(row.id)) return true;
      try {
        await store.append(row);
        return true;
      } catch {
        // A transient error or timeout: try the next attempt.
      }
    }
    return false;
  }

  /**
   * The Preview is no longer held (expired or lost on restart), so the store is
   * the only source of truth. It is never saved from here.
   */
  async function answerUnknownPreview(event: ButtonAction): Promise<void> {
    const text = (await store.exists(event.transactionId)) ? ALREADY_SAVED : UNKNOWN_EXPIRED;
    await channel.showOutcome(event.chatId, { transactionId: event.transactionId, text });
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

function buildRow(event: IncomingMessage, admin: Admin, transaction: ParsedTransaction): TransactionRow {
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
    parser: "RULE_BASED",
  };
}
