import type { Account, Config, Destination, TransactionType } from "./types.js";

export type ParsedTransaction = {
  type: TransactionType;
  account: Account;
  destination?: Destination;
  amount: number;
  fee?: number;
  note?: string;
};

export type ParseResult = { ok: true; transaction: ParsedTransaction } | { ok: false; error: string };

// Only whole thousands and millions for now. More forms arrive in a later ticket.
const AMOUNT_UNITS: Record<string, number> = {
  rb: 1_000,
  jt: 1_000_000,
};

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
  let destination: Destination | undefined;
  let amount: number | undefined;
  let fee: number | undefined;

  for (const field of type.fields) {
    const token = args[index];
    index += 1;
    if (token === undefined) {
      return { ok: false, error: `Field ${field} belum diisi.` };
    }
    if (field === "account") {
      account = findAccount(config, token);
      if (!account) return { ok: false, error: `Account "${token}" tidak dikenal.` };
    } else if (field === "destination") {
      destination = findDestination(config, token);
      if (!destination) return { ok: false, error: `Destination "${token}" tidak dikenal.` };
    } else if (field === "amount") {
      const value = parseAmount(token);
      if (value === null) return { ok: false, error: `Amount "${token}" tidak valid.` };
      amount = value;
    } else if (field === "fee") {
      const value = parseAmount(token);
      if (value === null) return { ok: false, error: `Fee "${token}" tidak valid.` };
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
  const match = /^(\d+)(rb|jt)?$/i.exec(token);
  if (!match) return null;
  const whole = Number(match[1]);
  const unit = match[2]?.toLowerCase();
  const value = unit ? whole * AMOUNT_UNITS[unit]! : whole;
  return Number.isSafeInteger(value) ? value : null;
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
