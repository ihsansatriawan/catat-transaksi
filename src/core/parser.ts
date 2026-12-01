import type { Account, Config, Destination, TransactionType } from "./types.js";

export type ParsedTransaction = {
  type: TransactionType;
  account: Account;
  /** A Destination, or the second Account of an INTERNAL_TRANSFER. */
  destination?: Destination | Account;
  amount: number;
  fee?: number;
  note?: string;
};

export type ParseResult = { ok: true; transaction: ParsedTransaction } | { ok: false; error: string };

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
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const keyword = tokens[0];
  if (keyword === undefined) {
    return { ok: false, error: "Pesan kosong." };
  }

  const type = findTransactionType(config, keyword);
  if (!type) {
    return { ok: false, error: `Jenis transaksi "${keyword}" tidak dikenal.` };
  }

  const args = tokens.slice(1);
  let index = 0;
  let account: Account | undefined;
  let destination: Destination | Account | undefined;
  let amount: number | undefined;
  let fee: number | undefined;

  for (const field of type.fields) {
    const token = args[index];
    index += 1;
    if (token === undefined) {
      return { ok: false, error: `Field ${field} belum diisi.` };
    }
    if (field === "account") {
      const found = findAccount(config, token);
      if (!found) return { ok: false, error: `Account "${token}" tidak dikenal.` };
      // The first Account is the source; a second one is the Destination of an INTERNAL_TRANSFER.
      if (account === undefined) account = found;
      else destination = found;
    } else if (field === "destination") {
      destination = findDestination(config, token);
      if (!destination) return { ok: false, error: `Destination "${token}" tidak dikenal.` };
    } else if (field === "amount") {
      const value = parseAmount(token);
      if (value === null || isAmountUnit(args[index])) {
        return { ok: false, error: `Amount "${token}" tidak valid.` };
      }
      amount = value;
    } else if (field === "fee") {
      const value = parseAmount(token);
      if (value === null || isAmountUnit(args[index])) {
        return { ok: false, error: `Fee "${token}" tidak valid.` };
      }
      fee = value;
    }
  }

  const noteTokens = args.slice(index);
  const note = noteTokens.length > 0 ? noteTokens.join(" ") : undefined;
  if (type.note === "required" && note === undefined) {
    return { ok: false, error: "Note wajib diisi." };
  }
  if (!account || amount === undefined) {
    return { ok: false, error: "Transaksi tidak lengkap." };
  }

  return { ok: true, transaction: { type, account, destination, amount, fee, note } };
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

function findTransactionType(config: Config, token: string): TransactionType | undefined {
  const key = token.toLowerCase();
  return config.transactionTypes.find(
    (type) =>
      type.keyword.toLowerCase() === key || type.aliases.some((alias) => alias.toLowerCase() === key),
  );
}

function findAccount(config: Config, token: string): Account | undefined {
  const key = token.toLowerCase();
  return config.accounts.find(
    (account) => account.id.toLowerCase() === key || account.aliases.some((alias) => alias.toLowerCase() === key),
  );
}

function findDestination(config: Config, token: string): Destination | undefined {
  const key = token.toLowerCase();
  return config.destinations.find(
    (destination) =>
      destination.id.toLowerCase() === key ||
      destination.aliases.some((alias) => alias.toLowerCase() === key),
  );
}
