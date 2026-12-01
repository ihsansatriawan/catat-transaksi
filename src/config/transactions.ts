import type { TransactionType } from "../core/types.js";

/** Single source of truth for the rule-based parser, the validator and `/help`. */
export const transactionTypes: TransactionType[] = [
  {
    id: "TRANSFER",
    keyword: "trf",
    aliases: ["transfer"],
    fields: ["account", "destination", "amount", "fee"],
    note: "optional",
    destinationKind: "bank",
    example: "trf bri bca 500rb 5rb",
  },
  {
    id: "DEPOSIT",
    keyword: "setor",
    aliases: ["deposit"],
    fields: ["account", "destination", "amount", "fee"],
    note: "optional",
    destinationKind: "bank",
    example: "setor bri bca 2jt 10rb",
  },
  {
    id: "WITHDRAWAL",
    keyword: "tarik",
    aliases: ["withdrawal"],
    fields: ["account", "amount", "fee"],
    note: "optional",
    example: "tarik bri 1jt 10rb",
  },
  {
    id: "TOPUP",
    keyword: "topup",
    aliases: ["top-up"],
    fields: ["account", "destination", "amount", "fee"],
    note: "optional",
    destinationKind: "ewallet",
    example: "topup bri dana 100rb 2rb",
  },
  {
    id: "INFLOW",
    keyword: "masuk",
    aliases: ["inflow"],
    fields: ["account", "amount"],
    note: "required",
    example: "masuk kas 500rb tambahan modal",
  },
  {
    id: "OUTFLOW",
    keyword: "keluar",
    aliases: ["outflow"],
    fields: ["account", "amount"],
    note: "required",
    example: "keluar kas 20rb beli plastik",
  },
  {
    id: "INTERNAL_TRANSFER",
    keyword: "mutasi",
    aliases: ["internal"],
    fields: ["account", "account", "amount"],
    note: "optional",
    example: "mutasi bri kas 5jt",
  },
];
