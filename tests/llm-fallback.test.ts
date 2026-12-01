import { describe, expect, it } from "vitest";
import { createCore } from "../src/core/core.js";
import type { ButtonAction, IncomingMessage } from "../src/core/types.js";
import {
  createTestConfig,
  FakeClock,
  InMemoryStore,
  RecordingChannel,
  StubExtractor,
  TEST_ADMIN,
} from "./fakes.js";

const SENT_AT = new Date("2024-01-01T00:00:00Z");
const TRANSACTION_ID = "telegram:123:42";
const PREVIEW_TTL_MS = 5 * 60 * 1000;

const CANDIDATE = {
  type: "TRANSFER",
  account: "BRI",
  destination: "BCA",
  amount: 500000,
  fee: 5000,
};

function createHarness(extractor?: StubExtractor) {
  const channel = new RecordingChannel();
  const store = new InMemoryStore();
  const clock = new FakeClock();
  const core = createCore({
    channel,
    store,
    clock,
    config: createTestConfig(),
    previewTtlMs: PREVIEW_TTL_MS,
    extractor,
  });
  return { core, channel, store, clock };
}

function incoming(overrides: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    channel: "telegram",
    chatId: "123",
    chatType: "private",
    messageId: "42",
    senderId: TEST_ADMIN.telegramUserId,
    kind: "text",
    text: "trf bri bcaa 500rb 5rb",
    sentAt: SENT_AT,
    ...overrides,
  };
}

function saveAction(transactionId = TRANSACTION_ID): ButtonAction {
  return {
    channel: "telegram",
    chatId: "123",
    senderId: TEST_ADMIN.telegramUserId,
    action: "save",
    transactionId,
  };
}

describe("LLM fallback", () => {
  it("never calls the Extractor for a valid rule-based message", async () => {
    const extractor = new StubExtractor({ kind: "transaction", candidate: CANDIDATE });
    const { core, channel } = createHarness(extractor);

    await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb 5rb" }));

    expect(extractor.requests).toHaveLength(0);
    expect(channel.previews).toHaveLength(1);
    expect(channel.texts).toHaveLength(0);
  });

  it("calls the Extractor on a rule-based failure and shows a Preview with the LLM parser", async () => {
    const extractor = new StubExtractor({ kind: "transaction", candidate: CANDIDATE });
    const { core, channel, store } = createHarness(extractor);

    await core.handleIncomingMessage(incoming());

    expect(extractor.requests).toHaveLength(1);
    expect(channel.previews).toHaveLength(1);
    expect(channel.previews[0]!.preview.text).toContain("TRANSFER · BRI → BCA");
    expect(channel.texts).toHaveLength(0);
    expect(store.rows).toHaveLength(0);

    await core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]!.parser).toBe("LLM");
  });

  it("sends the raw message, the rule-based errors and the allowed vocabulary", async () => {
    const extractor = new StubExtractor({ kind: "transaction", candidate: CANDIDATE });
    const { core } = createHarness(extractor);

    await core.handleIncomingMessage(incoming({ text: "trf bri bcaa 500rb 5rb" }));

    const request = extractor.requests[0]!;
    expect(request.rawMessage).toBe("trf bri bcaa 500rb 5rb");
    expect(request.errors.join(" ")).toMatch(/bcaa/i);
    expect(request.vocabulary.types.map((type) => type.id)).toContain("TRANSFER");
    expect(request.vocabulary.accounts.map((account) => account.name)).toContain("BRI");
    expect(request.vocabulary.destinations.map((destination) => destination.name)).toContain("BCA");
  });

  it("passes every validation error to the Extractor", async () => {
    const extractor = new StubExtractor({ kind: "missing", fields: ["fee"] });
    const { core } = createHarness(extractor);

    await core.handleIncomingMessage(incoming({ text: "trf kas dana 500rb" }));

    const errors = extractor.requests[0]!.errors.join(" ");
    expect(errors).toMatch(/fee/i);
    expect(errors).toMatch(/account/i);
    expect(errors).toMatch(/destination/i);
  });

  it("replies with the validation error and never calls the Extractor when the LLM is disabled", async () => {
    const { core, channel, store } = createHarness();

    await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb" }));

    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toMatch(/fee/i);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("asks for the complete message when the Extractor reports missing information", async () => {
    const extractor = new StubExtractor({ kind: "missing", fields: ["fee"] });
    const { core, channel, store } = createHarness(extractor);

    await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb" }));

    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toMatch(/fee/i);
    expect(channel.texts[0]!.text).toMatch(/kirim ulang/i);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("sends a Note that starts with a Type keyword to the Extractor", async () => {
    const extractor = new StubExtractor({ kind: "multiple" });
    const { core, channel } = createHarness(extractor);

    await core.handleIncomingMessage(
      incoming({ text: "trf bri bca 500rb 5rb trf bri bni 100rb 2rb" }),
    );

    expect(extractor.requests).toHaveLength(1);
    expect(channel.texts[0]!.text).toMatch(/satu transaksi/i);
  });

  it("asks for one transaction at a time when the Extractor reports several", async () => {
    const extractor = new StubExtractor({ kind: "multiple" });
    const { core, channel, store } = createHarness(extractor);

    await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb 5rb\ntrf bri bni 100rb 5rb" }));

    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toMatch(/satu transaksi/i);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("rejects an Extractor candidate that fails the shared validator", async () => {
    const extractor = new StubExtractor({
      kind: "transaction",
      candidate: { type: "TRANSFER", account: "BRI", destination: "BCA", amount: 500000 },
    });
    const { core, channel, store } = createHarness(extractor);

    await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb" }));

    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toMatch(/tidak valid/i);
    expect(channel.texts[0]!.text).toMatch(/fee/i);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("replies with the reason when the Extractor errors", async () => {
    const extractor = new StubExtractor({ kind: "error", message: "upstream 500" });
    const { core, channel, store } = createHarness(extractor);

    await core.handleIncomingMessage(incoming());

    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toContain("upstream 500");
    expect(channel.texts[0]!.text).toMatch(/kirim ulang/i);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("replies with the reason when the Extractor times out", async () => {
    const extractor = new StubExtractor({ kind: "timeout" });
    const { core, channel, store } = createHarness(extractor);

    await core.handleIncomingMessage(incoming());

    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toMatch(/timeout/i);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("replies with the reason when the Extractor throws", async () => {
    const extractor = new StubExtractor();
    extractor.setFailure(new Error("network down"));
    const { core, channel } = createHarness(extractor);

    await core.handleIncomingMessage(incoming());

    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toContain("network down");
    expect(channel.previews).toHaveLength(0);
  });
});

describe("messages that never reach the Extractor", () => {
  function enabled() {
    const extractor = new StubExtractor({ kind: "transaction", candidate: CANDIDATE });
    return { extractor, ...createHarness(extractor) };
  }

  it("does not send Sensitive Input to the Extractor", async () => {
    const { core, channel, extractor } = enabled();
    await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb 5rb pin" }));
    expect(extractor.requests).toHaveLength(0);
    expect(channel.previews).toHaveLength(0);
    expect(channel.texts[0]!.text).toMatch(/sensitif/i);
  });

  it.each(["/help", "/start"])("does not send %s to the Extractor", async (text) => {
    const { core, channel, extractor } = enabled();
    await core.handleIncomingMessage(incoming({ text }));
    expect(extractor.requests).toHaveLength(0);
    expect(channel.texts).toHaveLength(1);
  });

  it("does not send an unauthorized message to the Extractor", async () => {
    const { core, channel, extractor } = enabled();
    await core.handleIncomingMessage(incoming({ senderId: "999" }));
    expect(extractor.requests).toHaveLength(0);
    expect(channel.texts[0]!.text).toMatch(/akses ditolak/i);
  });

  it("does not send a group message to the Extractor", async () => {
    const { core, channel, extractor } = enabled();
    await core.handleIncomingMessage(incoming({ chatType: "group" }));
    expect(extractor.requests).toHaveLength(0);
    expect(channel.texts).toHaveLength(0);
  });

  it("does not send an edited message to the Extractor", async () => {
    const { core, channel, extractor } = enabled();
    await core.handleIncomingMessage(incoming({ kind: "edited" }));
    expect(extractor.requests).toHaveLength(0);
    expect(channel.texts[0]!.text).toMatch(/edit tidak didukung/i);
  });

  it("does not send a non-text message to the Extractor", async () => {
    const { core, channel, extractor } = enabled();
    await core.handleIncomingMessage(incoming({ kind: "unsupported", text: "" }));
    expect(extractor.requests).toHaveLength(0);
    expect(channel.texts[0]!.text).toMatch(/hanya pesan teks/i);
  });

  it("does not call the Extractor from a button action", async () => {
    const { core, extractor } = enabled();
    await core.handleButtonAction(saveAction("telegram:123:999"));
    expect(extractor.requests).toHaveLength(0);
  });
});
