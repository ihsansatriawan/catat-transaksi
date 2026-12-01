import type { Config } from "../core/types.js";
import { accounts } from "./accounts.js";
import { admins } from "./admins.js";
import { destinations } from "./destinations.js";
import { sheet } from "./sheets.js";
import { transactionTypes } from "./transactions.js";

export const config: Config = {
  transactionTypes,
  accounts,
  destinations,
  sheet,
  admins,
};
