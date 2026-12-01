import type { SheetConfig } from "../core/types.js";

export const sheet: SheetConfig = {
  name: "Transactions",
  columns: [
    "ID",
    "Timestamp",
    "Admin",
    "Type",
    "Account",
    "Destination",
    "Amount",
    "Fee",
    "Note",
    "Raw Message",
    "Parser",
  ],
};
