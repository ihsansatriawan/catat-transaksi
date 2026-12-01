import { accounts } from "../src/config/accounts.js";
import { destinations } from "../src/config/destinations.js";
import { sheet } from "../src/config/sheets.js";
import { transactionTypes } from "../src/config/transactions.js";
import { createCore } from "../src/core/core.js";
import type {
  ButtonAction,
  Channel,
  Clock,
  Config,
  ExtractionRequest,
  ExtractionResult,
  Extractor,
  IncomingMessage,
  OutcomeMessage,
  PreviewMessage,
  TransactionRow,
  TransactionStore,
} from "../src/core/types.js";
import { start } from "../src/startup.js";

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

/**
 * A fault to inject into the next append().
 * - `fail`: the append errors and no row lands.
 * - `timeout`: the append reports a timeout and no row lands.
 * - `land-then-fail`: the row lands but the append still reports failure.
 */
export type StoreFault = "fail" | "timeout" | "land-then-fail";

export class InMemoryStore implements TransactionStore {
  readonly rows: TransactionRow[] = [];
  /** The header row readHeader() returns. Set it before starting. */
  header: string[] = [];
  private readonly appendFaults: StoreFault[] = [];
  private readonly existsFaults: StoreFault[] = [];

  /** Queues faults for the next append() calls, in order. */
  faultNextAppends(...faults: StoreFault[]): void {
    this.appendFaults.push(...faults);
  }

  /** Queues faults for the next exists() calls, in order. */
  faultNextExists(...faults: StoreFault[]): void {
    this.existsFaults.push(...faults);
  }

  async exists(transactionId: string): Promise<boolean> {
    const fault = this.existsFaults.shift();
    if (fault === "fail") throw new Error("sheet exists check failed");
    if (fault === "timeout") throw new Error("sheet exists check timed out");
    return this.rows.some((row) => row.id === transactionId);
  }

  async append(row: TransactionRow): Promise<void> {
    const fault = this.appendFaults.shift();
    if (fault === "land-then-fail") {
      this.rows.push(row);
      throw new Error("sheet append landed but reported failure");
    }
    if (fault === "fail") {
      throw new Error("sheet append failed");
    }
    if (fault === "timeout") {
      throw new Error("sheet append timed out");
    }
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

/** A prepared Extractor result, or a thrown error, for the LLM fallback tests. */
export class StubExtractor implements Extractor {
  readonly requests: ExtractionRequest[] = [];
  private result: ExtractionResult;
  private failure: Error | undefined;

  constructor(result: ExtractionResult = { kind: "error", message: "no result prepared" }) {
    this.result = result;
  }

  setResult(result: ExtractionResult): void {
    this.result = result;
  }

  setFailure(error: Error): void {
    this.failure = error;
  }

  async extract(request: ExtractionRequest): Promise<ExtractionResult> {
    this.requests.push(request);
    if (this.failure) throw this.failure;
    return this.result;
  }
}

export type HarnessOptions = {
  config?: Config;
  store?: InMemoryStore;
  previewTtlMs?: number;
  extractor?: Extractor;
};

export function createHarness(options: HarnessOptions = {}) {
  const channel = new RecordingChannel();
  const store = options.store ?? new InMemoryStore();
  const clock = new FakeClock();
  const core = createCore({
    channel,
    store,
    clock,
    config: options.config ?? createTestConfig(),
    previewTtlMs: options.previewTtlMs ?? PREVIEW_TTL_MS,
    extractor: options.extractor,
  });
  return { core, channel, store, clock };
}

export function incoming(overrides: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    channel: "telegram",
    chatId: "123",
    chatType: "private",
    messageId: "42",
    senderId: TEST_ADMIN.telegramUserId,
    kind: "text",
    text: "trf bri bca 500rb 5rb",
    sentAt: SENT_AT,
    ...overrides,
  };
}

function action(name: ButtonAction["action"], transactionId: string): ButtonAction {
  return {
    channel: "telegram",
    chatId: "123",
    senderId: TEST_ADMIN.telegramUserId,
    action: name,
    transactionId,
  };
}

export function saveAction(transactionId = "telegram:123:42"): ButtonAction {
  return action("save", transactionId);
}

export function retryAction(transactionId = "telegram:123:42"): ButtonAction {
  return action("retry", transactionId);
}

/** Sends one message through the core and returns everything the fakes recorded. */
export async function preview(text: string, config?: Config) {
  const harness = createHarness({ config });
  await harness.core.handleIncomingMessage(incoming({ text }));
  return harness;
}

/** A harness for the startup header check, with a fake bot start. */
export function createStartupHarness(header: string[]) {
  const config = createTestConfig();
  const store = new InMemoryStore();
  store.header = header;
  let starts = 0;
  return {
    config,
    store,
    starts: () => starts,
    start: () =>
      start({
        config,
        store,
        startBot: async () => {
          starts += 1;
        },
      }),
  };
}
