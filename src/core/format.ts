import type { ParsedTransaction } from "./parser.js";
import type { Config } from "./types.js";

const JAKARTA_TIME_ZONE = "Asia/Jakarta";
const rupiah = new Intl.NumberFormat("id-ID");

export function formatRupiah(value: number): string {
  return `Rp${rupiah.format(value)}`;
}

export function formatTimestamp(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: JAKARTA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
}

export function renderPreviewText(transaction: ParsedTransaction): string {
  const route = transaction.destination
    ? `${transaction.type.id} · ${transaction.account.name} → ${transaction.destination.name}`
    : `${transaction.type.id} · ${transaction.account.name}`;
  const fee = transaction.fee === undefined ? "-" : formatRupiah(transaction.fee);
  return [route, `Amount ${formatRupiah(transaction.amount)} · Fee ${fee}`, `Note: ${transaction.note ?? "-"}`].join(
    "\n",
  );
}

export function renderOutcomeText(outcome: string, transaction: ParsedTransaction): string {
  return `${outcome}\n${renderPreviewText(transaction)}`;
}

/** Built from the same Transaction configuration the parser uses. */
export function renderHelp(config: Config): string {
  const lines = config.transactionTypes.map((type) => `${type.id}: ${type.example}`);
  return [
    "Format transaksi yang didukung:",
    ...lines,
    "Note tidak boleh diawali kata satuan (rb, ribu, k, jt, juta).",
  ].join("\n");
}
