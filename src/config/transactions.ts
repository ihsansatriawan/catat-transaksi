import type { TransactionType } from "../core/types.js";

/** Single source of truth for the rule-based parser, the validator and `/help`. */
export const transactionTypes: TransactionType[] = [
  {
    id: "TRANSFER",
    keyword: "trf",
    aliases: ["transfer"],
    fields: ["account", "destination", "amount", "fee"],
    note: "optional",
  },
];
