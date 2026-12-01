import type { Account } from "../core/types.js";

/** The Outlet's own accounts, including Cash. */
export const accounts: Account[] = [
  { id: "bri", name: "BRI", kind: "bank", aliases: ["bri"] },
  { id: "bca", name: "BCA", kind: "bank", aliases: ["bca"] },
  { id: "cash", name: "Cash", kind: "cash", aliases: ["kas", "tunai", "cash"] },
];
