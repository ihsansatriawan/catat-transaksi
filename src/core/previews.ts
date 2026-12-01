import type { ParsedTransaction } from "./parser.js";
import type { TransactionRow } from "./types.js";

export type Preview = {
  row: TransactionRow;
  parsed: ParsedTransaction;
  senderId: string;
  chatId: string;
  createdAt: Date;
};

/** In-memory only: Previews are lost on restart (ADR 0002). */
export class PreviewStore {
  private readonly previews = new Map<string, Preview>();

  set(preview: Preview): void {
    this.previews.set(preview.row.id, preview);
  }

  get(transactionId: string): Preview | undefined {
    return this.previews.get(transactionId);
  }

  delete(transactionId: string): void {
    this.previews.delete(transactionId);
  }
}
