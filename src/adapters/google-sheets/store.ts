import { google } from "googleapis";
import type { Env } from "../../config/env.js";
import type { TransactionRow, TransactionStore } from "../../core/types.js";

export function createGoogleSheetsStore(env: Env, sheetName: string): TransactionStore {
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
        range: `${sheetName}!A:A`,
      });
      const rows = response.data.values ?? [];
      return rows.some((row) => row[0] === transactionId);
    },

    async append(row: TransactionRow): Promise<void> {
      await sheets.spreadsheets.values.append({
        spreadsheetId: env.SPREADSHEET_ID,
        range: `${sheetName}!A1`,
        // RAW keeps text such as `=` from being run as a formula.
        valueInputOption: "RAW",
        requestBody: { values: [toSheetRow(row)] },
      });
    },
  };
}

export function toSheetRow(row: TransactionRow): (string | number)[] {
  return [
    row.id,
    row.timestamp,
    row.adminId,
    row.type,
    row.account,
    row.destination ?? "",
    row.amount,
    row.fee ?? "",
    row.note ?? "",
    row.rawMessage,
    row.parser,
  ];
}
