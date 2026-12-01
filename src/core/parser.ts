import type { Account, Config, Destination, TransactionType } from "./types.js";
import { findTransactionType, validateTransaction, type TransactionCandidate } from "./validation.js";

export type ParsedTransaction = {
  type: TransactionType;
  account: Account;
  /** A Destination, or the second Account of an INTERNAL_TRANSFER. */
  destination?: Destination | Account;
  amount: number;
  fee?: number;
  note?: string;
};

export type ParseResult = { ok: true; transaction: ParsedTransaction } | { ok: false; errors: string[] };

const AMOUNT_UNITS: Record<string, number> = {
  rb: 1_000,
  ribu: 1_000,
  k: 1_000,
  jt: 1_000_000,
  juta: 1_000_000,
};

// Digits, or dots only as thousands separators in groups of three. A comma is a
// decimal and only allowed before a unit. Everything else is a parse failure.
const AMOUNT_PATTERN = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(rb|ribu|k|jt|juta)?$/i;

export function parseTransaction(config: Config, text: string): ParseResult {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { ok: false, errors: ["Pesan kosong."] };
  }
  // Exactly one Transaction per message: a second one must never be swallowed into the Note.
  if (trimmed.split("\n").length > 1) {
    return { ok: false, errors: ["Kirim satu transaksi per pesan."] };
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const keyword = tokens[0]!;
  const type = findTransactionType(config, keyword);
  if (!type) {
    return { ok: false, errors: [`Jenis transaksi "${keyword}" tidak dikenal.`] };
  }

  const args = tokens.slice(1);
  const candidate: TransactionCandidate = { type: type.id };
  let index = 0;

  // Read the fields in the configured order. Missing tokens are left undefined
  // and reported by the shared validator.
  for (const field of type.fields) {
    const token = args[index];
    index += 1;
    if (token === undefined) break;
    if (field === "account") {
      // The first Account is the source; a second one is the Destination of an INTERNAL_TRANSFER.
      if (candidate.account === undefined) candidate.account = token;
      else candidate.destination = token;
    } else if (field === "destination") {
      candidate.destination = token;
    } else if (field === "amount") {
      const value = parseAmount(token);
      if (value === null) {
        return { ok: false, errors: [`Amount "${token}" tidak valid.`] };
      }
      const unit = args[index];
      if (isAmountUnit(unit)) {
        return { ok: false, errors: [unitWordError("Amount", token, unit!)] };
      }
      candidate.amount = value;
    } else if (field === "fee") {
      const value = parseAmount(token);
      if (value === null) {
        return { ok: false, errors: [`Fee "${token}" tidak valid.`] };
      }
      const unit = args[index];
      if (isAmountUnit(unit)) {
        return { ok: false, errors: [unitWordError("Fee", token, unit!)] };
      }
      candidate.fee = value;
    }
  }

  const noteTokens = args.slice(index);
  if (noteTokens.length > 0) {
    // A Note that starts with a Type keyword is a second Transaction in disguise.
    if (findTransactionType(config, noteTokens[0]!)) {
      return { ok: false, errors: ["Kirim satu transaksi per pesan."] };
    }
    candidate.note = noteTokens.join(" ");
  }

  return validateTransaction(config, candidate);
}

export function parseAmount(token: string): number | null {
  const match = AMOUNT_PATTERN.exec(token);
  if (!match) return null;
  const [, whole, fraction, unitRaw] = match;
  const unit = unitRaw?.toLowerCase();
  if (fraction !== undefined && unit === undefined) return null;

  const multiplier = unit ? AMOUNT_UNITS[unit]! : 1;
  const base = Number(whole!.replace(/\./g, ""));
  let value = base * multiplier;
  if (fraction !== undefined) {
    value += (Number(fraction) * multiplier) / 10 ** fraction.length;
  }
  return Number.isSafeInteger(value) && Number.isInteger(value) ? value : null;
}

function isAmountUnit(token: string | undefined): boolean {
  return token !== undefined && Object.prototype.hasOwnProperty.call(AMOUNT_UNITS, token.toLowerCase());
}

function unitWordError(field: "Amount" | "Fee", token: string, unit: string): string {
  return `${field} "${token}" diikuti kata satuan "${unit}". Tulis tanpa spasi (contoh: ${token}${unit}), dan Note tidak boleh diawali kata satuan.`;
}
