import { z } from "zod";
import type { ParsedTransaction } from "./parser.js";
import type { Account, Config, Destination, TransactionType } from "./types.js";

/** A Transaction as read from a message or returned by the LLM, before validation. */
export type TransactionCandidate = {
  type: string;
  account?: string;
  destination?: string;
  amount?: number;
  fee?: number;
  note?: string;
};

export type ValidationResult =
  | { ok: true; transaction: ParsedTransaction }
  | { ok: false; errors: string[] };

/** The fields both parsers read, before any validation. */
export const transactionCandidateSchema = z.object({
  type: z.string(),
  account: z.string().optional(),
  destination: z.string().optional(),
  amount: z.number().optional(),
  fee: z.number().optional(),
  note: z.string().optional(),
});

/**
 * The single schema every parser shares: the rule-based parser and the LLM
 * Extractor. It resolves the configured vocabulary and enforces the rules
 * that hold no matter how the fields were read.
 */
export function createTransactionSchema(config: Config) {
  return transactionCandidateSchema.superRefine((candidate, ctx) => {
      const type = findTransactionType(config, candidate.type);
      if (!type) {
        addIssue(ctx, "type", `Jenis transaksi "${candidate.type}" tidak dikenal.`);
        return;
      }

      const accountCount = type.fields.filter((field) => field === "account").length;
      const needsDestination = type.fields.includes("destination");
      const needsAmount = type.fields.includes("amount");
      // Every Customer Transaction carries a Fee; the others never do.
      const isCustomer = type.fields.includes("fee");

      const missing: string[] = [];
      if (accountCount >= 1 && candidate.account === undefined) missing.push("account");
      if ((accountCount >= 2 || needsDestination) && candidate.destination === undefined) {
        missing.push("destination");
      }
      if (needsAmount && candidate.amount === undefined) missing.push("amount");
      if (isCustomer && candidate.fee === undefined) missing.push("fee");
      for (const field of missing) addIssue(ctx, field, `Field ${field} belum diisi.`);

      const account = candidate.account === undefined ? undefined : findAccount(config, candidate.account);
      if (candidate.account !== undefined && !account) {
        addIssue(ctx, "account", `Account "${candidate.account}" tidak dikenal.`);
      }
      if (account && isCustomer && account.kind === "cash") {
        addIssue(ctx, "account", "Account harus berupa bank, bukan Cash.");
      }

      if (candidate.destination !== undefined) {
        if (type.destinationKind) {
          const destination = findDestination(config, candidate.destination);
          if (!destination) {
            addIssue(ctx, "destination", `Destination "${candidate.destination}" tidak dikenal.`);
          } else if (destination.kind !== type.destinationKind) {
            addIssue(
              ctx,
              "destination",
              `Destination "${candidate.destination}" harus berupa ${type.destinationKind}.`,
            );
          }
        } else if (accountCount >= 2) {
          const destinationAccount = findAccount(config, candidate.destination);
          if (!destinationAccount) {
            addIssue(ctx, "destination", `Destination "${candidate.destination}" tidak dikenal.`);
          } else if (account && destinationAccount.id === account.id) {
            addIssue(ctx, "destination", "Account sumber dan tujuan tidak boleh sama.");
          }
        } else {
          addIssue(ctx, "destination", "Destination tidak didukung untuk jenis transaksi ini.");
        }
      }

      if (candidate.amount !== undefined && !isPositiveWhole(candidate.amount)) {
        addIssue(ctx, "amount", "Amount harus bilangan bulat positif.");
      }

      if (isCustomer && candidate.fee !== undefined) {
        if (!isNonNegativeWhole(candidate.fee)) {
          addIssue(ctx, "fee", "Fee harus bilangan bulat tidak negatif.");
        } else if (candidate.amount !== undefined && candidate.fee >= candidate.amount) {
          addIssue(ctx, "fee", "Fee harus lebih kecil dari Amount.");
        }
      }
      if (!isCustomer && candidate.fee !== undefined) {
        addIssue(ctx, "fee", "Fee tidak didukung untuk jenis transaksi ini.");
      }

      if (type.note === "required" && (candidate.note === undefined || candidate.note.trim() === "")) {
        addIssue(ctx, "note", "Note wajib diisi.");
      }
    });
}

/** Validates a candidate and resolves it against the configured vocabulary. */
export function validateTransaction(config: Config, candidate: TransactionCandidate): ValidationResult {
  const result = createTransactionSchema(config).safeParse(candidate);
  if (!result.success) {
    const errors = result.error.issues.map((issue) => issue.message);
    return { ok: false, errors: errors.length > 0 ? errors : ["Transaksi tidak valid."] };
  }
  return { ok: true, transaction: resolveTransaction(config, candidate) };
}

function resolveTransaction(config: Config, candidate: TransactionCandidate): ParsedTransaction {
  const type = findTransactionType(config, candidate.type)!;
  const account = findAccount(config, candidate.account!)!;
  const destination = resolveDestination(config, type, candidate.destination);
  return {
    type,
    account,
    ...(destination ? { destination } : {}),
    amount: candidate.amount!,
    ...(candidate.fee !== undefined ? { fee: candidate.fee } : {}),
    ...(candidate.note !== undefined ? { note: candidate.note } : {}),
  };
}

function resolveDestination(
  config: Config,
  type: TransactionType,
  raw: string | undefined,
): Destination | Account | undefined {
  if (raw === undefined) return undefined;
  return type.destinationKind ? findDestination(config, raw) : findAccount(config, raw);
}

export function findTransactionType(config: Config, token: string): TransactionType | undefined {
  const key = token.toLowerCase();
  return config.transactionTypes.find(
    (type) =>
      type.id.toLowerCase() === key ||
      type.keyword.toLowerCase() === key ||
      type.aliases.some((alias) => alias.toLowerCase() === key),
  );
}

export function findAccount(config: Config, token: string): Account | undefined {
  const key = token.toLowerCase();
  return config.accounts.find(
    (account) => account.id.toLowerCase() === key || account.aliases.some((alias) => alias.toLowerCase() === key),
  );
}

export function findDestination(config: Config, token: string): Destination | undefined {
  const key = token.toLowerCase();
  return config.destinations.find(
    (destination) =>
      destination.id.toLowerCase() === key ||
      destination.aliases.some((alias) => alias.toLowerCase() === key),
  );
}

function isPositiveWhole(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

function isNonNegativeWhole(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

function addIssue(ctx: z.RefinementCtx, path: string, message: string): void {
  ctx.addIssue({ code: "custom", path: [path], message });
}
