import { google } from "googleapis";
import type { Env } from "../../config/env.js";
import type { SheetConfig } from "../../core/types.js";
import type { TransactionRow, TransactionStore } from "../../core/types.js";

export function createGoogleSheetsStore(env: Env, sheet: SheetConfig): TransactionStore {
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    },
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const sheets = google.sheets({ version: "v4", auth });

  return {
    async exists(transactionId: string): Promise<boolean> {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId: env.SPREADSHEET_ID,
        range: `${sheet.name}!A:A`,
      });
      const rows = response.data.values ?? [];
      return rows.some((row) => row[0] === transactionId);
    },

    async append(row: TransactionRow): Promise<void> {
      await sheets.spreadsheets.values.append({
        spreadsheetId: env.SPREADSHEET_ID,
        range: `${sheet.name}!A1`,
        // RAW keeps text such as `=` from being run as a formula.
        valueInputOption: "RAW",
        requestBody: { values: [toSheetRow(row, sheet.columns)] },
      });
    },

    async readHeader(): Promise<string[]> {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId: env.SPREADSHEET_ID,
        range: `${sheet.name}!1:1`,
      });
      return (response.data.values?.[0] ?? []).map(String);
    },
  };
}

type Cell = string | number;

const COLUMN_VALUES: Record<string, (row: TransactionRow) => Cell> = {
  ID: (row) => row.id,
  Timestamp: (row) => row.timestamp,
  Admin: (row) => row.adminId,
  Type: (row) => row.type,
  Account: (row) => row.account,
  Destination: (row) => row.destination ?? "",
  Amount: (row) => row.amount,
  Fee: (row) => row.fee ?? "",
  Note: (row) => row.note ?? "",
  "Raw Message": (row) => row.rawMessage,
  Parser: (row) => row.parser,
};

/** Builds a sheet row in the configured column order. */
export function toSheetRow(row: TransactionRow, columns: string[]): Cell[] {
  return columns.map((column) => {
    const read = COLUMN_VALUES[column];
    if (!read) throw new Error(`Unknown sheet column: ${column}`);
    return read(row);
  });
}
