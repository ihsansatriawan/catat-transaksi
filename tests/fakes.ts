import { accounts } from "../src/config/accounts.js";
import { destinations } from "../src/config/destinations.js";
import { sheet } from "../src/config/sheets.js";
import { transactionTypes } from "../src/config/transactions.js";
import { createCore } from "../src/core/core.js";
import type {
  Channel,
  Clock,
  Config,
  IncomingMessage,
  OutcomeMessage,
  PreviewMessage,
  TransactionRow,
  TransactionStore,
} from "../src/core/types.js";

export const TEST_ADMIN = { id: "budi", name: "Budi", telegramUserId: "111" };
export const SECOND_ADMIN = { id: "siti", name: "Siti", telegramUserId: "222" };

export function createTestConfig(overrides: Partial<Config> = {}): Config {
  return {
    transactionTypes,
    accounts,
    destinations,
    sheet,
    admins: [TEST_ADMIN],
    ...overrides,
  };
}

export class RecordingChannel implements Channel {
  readonly texts: { chatId: string; text: string }[] = [];
  readonly previews: { chatId: string; preview: PreviewMessage }[] = [];
  readonly outcomes: { chatId: string; outcome: OutcomeMessage }[] = [];

  async sendText(chatId: string, text: string): Promise<void> {
    this.texts.push({ chatId, text });
  }

  async showPreview(chatId: string, preview: PreviewMessage): Promise<void> {
    this.previews.push({ chatId, preview });
  }

  async showOutcome(chatId: string, outcome: OutcomeMessage): Promise<void> {
    this.outcomes.push({ chatId, outcome });
  }
}

export class InMemoryStore implements TransactionStore {
  readonly rows: TransactionRow[] = [];
  /** The header row readHeader() returns. Set it before starting. */
  header: string[] = [];

  async exists(transactionId: string): Promise<boolean> {
    return this.rows.some((row) => row.id === transactionId);
  }

  async append(row: TransactionRow): Promise<void> {
    this.rows.push(row);
  }

  async readHeader(): Promise<string[]> {
    return this.header;
  }
}

export class FakeClock implements Clock {
  private current: Date;

  constructor(initial: Date = new Date("2024-01-01T00:00:00Z")) {
    this.current = initial;
  }

  now(): Date {
    return this.current;
  }

  set(date: Date): void {
    this.current = date;
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

export const SENT_AT = new Date("2024-01-01T00:00:00Z");
export const PREVIEW_TTL_MS = 5 * 60 * 1000;

export function createHarness(config: Config = createTestConfig()) {
  const channel = new RecordingChannel();
  const store = new InMemoryStore();
  const clock = new FakeClock();
  const core = createCore({ channel, store, clock, config, previewTtlMs: PREVIEW_TTL_MS });
  return { core, channel, store, clock };
}

export function incoming(text: string, overrides: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    channel: "telegram",
    chatId: "123",
    chatType: "private",
    messageId: "42",
    senderId: TEST_ADMIN.telegramUserId,
    kind: "text",
    text,
    sentAt: SENT_AT,
    ...overrides,
  };
}

/** Sends one message through the core and returns everything the fakes recorded. */
export async function preview(text: string, config?: Config) {
  const harness = createHarness(config);
  await harness.core.handleIncomingMessage(incoming(text));
  return harness;
}
