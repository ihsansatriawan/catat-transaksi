import { describe, expect, it, vi } from "vitest";
import { createCore } from "../src/core/core.js";
import type { ButtonAction, Config, IncomingMessage } from "../src/core/types.js";
import {
  createTestConfig,
  FakeClock,
  InMemoryStore,
  RecordingChannel,
  SECOND_ADMIN,
  TEST_ADMIN,
} from "./fakes.js";

const SENT_AT = new Date("2024-01-01T00:00:00Z");
const TRANSACTION_ID = "telegram:123:42";
const PREVIEW_TTL_MS = 5 * 60 * 1000;

type HarnessOptions = {
  config?: Config;
  previewTtlMs?: number;
  store?: InMemoryStore;
};

function createHarness(options: HarnessOptions = {}) {
  const channel = new RecordingChannel();
  const store = options.store ?? new InMemoryStore();
  const clock = new FakeClock();
  const core = createCore({
    channel,
    store,
    clock,
    config: options.config ?? createTestConfig(),
    previewTtlMs: options.previewTtlMs ?? PREVIEW_TTL_MS,
  });
  return { core, channel, store, clock };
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

function retryAction(transactionId = TRANSACTION_ID): ButtonAction {
  return {
    channel: "telegram",
    chatId: "123",
    senderId: TEST_ADMIN.telegramUserId,
    action: "retry",
    transactionId,
  };
}

function incoming(overrides: Partial<IncomingMessage> = {}): IncomingMessage {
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

describe("incoming message", () => {
  it("shows a Preview for a valid Transfer from a configured Admin", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming());

    expect(channel.previews).toEqual([
      {
        chatId: "123",
        preview: {
          transactionId: TRANSACTION_ID,
          text: "TRANSFER · BRI → BCA\nAmount Rp500.000 · Fee Rp5.000\nNote: -",
          actions: [
            { id: "save", label: "Simpan" },
            { id: "cancel", label: "Batal" },
          ],
        },
      },
    ]);
    expect(store.rows).toHaveLength(0);
    expect(channel.texts).toHaveLength(0);
  });

  it("accepts plain digits and whole rb/jt amounts", async () => {
    const digits = createHarness();
    await digits.core.handleIncomingMessage(incoming({ text: "trf bri bca 500000 5rb" }));
    expect(digits.channel.previews[0]!.preview.text).toContain("Amount Rp500.000 · Fee Rp5.000");

    const millions = createHarness();
    await millions.core.handleIncomingMessage(incoming({ text: "trf bri bca 2jt 5rb" }));
    expect(millions.channel.previews[0]!.preview.text).toContain("Amount Rp2.000.000 · Fee Rp5.000");
  });

  it("keeps the note after the last field", async () => {
    const { core, channel } = createHarness();
    await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb 5rb titipan bu ani" }));
    expect(channel.previews[0]!.preview.text).toContain("Note: titipan bu ani");
  });

  it("matches the keyword and aliases case-insensitively", async () => {
    const { core, channel } = createHarness();
    await core.handleIncomingMessage(incoming({ text: "TRF BRI BCA 500rb 5rb" }));
    expect(channel.previews).toHaveLength(1);
  });

  it("replies with the sender's user ID and does nothing else for a non-Admin private message", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming({ senderId: "999" }));
    expect(channel.texts).toEqual([
      { chatId: "123", text: "Akses ditolak. User ID kamu: 999" },
    ]);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("replies with an Indonesian error and saves nothing when the message cannot be parsed", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming({ text: "halo apa kabar" }));
    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toMatch(/tidak dikenali/i);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });
});

describe("access control and non-transaction messages", () => {
  it("stays silent in a group chat, even from an Admin", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming({ chatType: "group" }));
    expect(channel.texts).toHaveLength(0);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("stays silent in a group chat from a non-Admin, not even a rejection", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming({ chatType: "group", senderId: "999" }));
    expect(channel.texts).toHaveLength(0);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("rejects an edited message from an Admin without saving anything", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming({ kind: "edited" }));
    expect(channel.texts).toEqual([
      { chatId: "123", text: "edit tidak didukung, kirim pesan baru" },
    ]);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("rejects a non-text message from an Admin", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming({ kind: "unsupported", text: "" }));
    expect(channel.texts).toEqual([{ chatId: "123", text: "hanya pesan teks" }]);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });
});

const SENSITIVE_REPLY = "Pesan berisi data sensitif, kirim ulang tanpa PIN/OTP/nomor rekening.";

describe("sensitive input", () => {
  it.each([
    "trf bri bca 500rb 5rb pin",
    "trf bri bca 500rb 5rb PIN",
    "trf bri bca 500rb 5rb otp",
    "trf bri bca 500rb 5rb password",
    "trf bri bca 500rb 5rb sandi",
    "trf bri bca 500rb 5rb cvv",
    "trf bri bca 500rb 5rb kode verifikasi",
    "trf bri bca 500rb 5rb KODE VERIFIKASI",
  ])("rejects a message containing the whole word in %s", async (text) => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming({ text }));

    expect(channel.texts).toEqual([{ chatId: "123", text: SENSITIVE_REPLY }]);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("rejects a run of 10 or more digits", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb 5rb 1234567890" }));

    expect(channel.texts).toEqual([{ chatId: "123", text: SENSITIVE_REPLY }]);
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it.each([
    "trf bri bca 500rb 5rb pinjaman",
    "trf bri bca 500000 5rb",
    "trf bri bca 500000000 5rb",
    "keluar kas 50rb pinjaman",
  ])("does not treat the normal message %s as sensitive", async (text) => {
    const { core, channel } = createHarness();
    await core.handleIncomingMessage(incoming({ text }));

    expect(channel.texts.map((entry) => entry.text)).not.toContain(SENSITIVE_REPLY);
  });

  it("shows a Preview for a message where pinjaman is just a Note", async () => {
    const { core, channel } = createHarness();
    await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb 5rb pinjaman" }));

    expect(channel.previews).toHaveLength(1);
    expect(channel.previews[0]!.preview.text).toContain("Note: pinjaman");
  });

  it("checks authorization before the sensitive input guard", async () => {
    const { core, channel } = createHarness();
    await core.handleIncomingMessage(incoming({ senderId: "999", text: "pin 1234" }));

    expect(channel.texts.map((entry) => entry.text)).not.toContain(SENSITIVE_REPLY);
    expect(channel.previews).toHaveLength(0);
  });

  it("checks the sensitive input guard before parsing", async () => {
    const { core, channel } = createHarness();
    await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb 5rb pin" }));

    expect(channel.texts).toEqual([{ chatId: "123", text: SENSITIVE_REPLY }]);
    expect(channel.previews).toHaveLength(0);
  });

  it("replies without deleting the message from the chat", async () => {
    const { core, channel } = createHarness();
    await core.handleIncomingMessage(incoming({ text: "pin 1234" }));

    expect(channel.texts).toHaveLength(1);
    expect(channel.outcomes).toHaveLength(0);
  });

  it("never logs the text of a rejected message", async () => {
    const { core } = createHarness();
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    try {
      await core.handleIncomingMessage(incoming({ text: "trf bri bca 500rb 5rb 1234567890" }));

      const logged = spies
        .flatMap((spy) => spy.mock.calls.flat())
        .map(String)
        .join("\n");
      expect(spies.some((spy) => spy.mock.calls.length > 0)).toBe(true);
      expect(logged).not.toContain("1234567890");
      expect(logged).not.toContain("trf bri bca");
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  });
});

describe("button action", () => {
  async function createPreview() {
    const harness = createHarness();
    await harness.core.handleIncomingMessage(incoming());
    return harness;
  }

  it("appends the row and shows Tersimpan when the Admin presses Simpan", async () => {
    const { core, channel, store } = await createPreview();
    await core.handleButtonAction({
      channel: "telegram",
      chatId: "123",
      senderId: TEST_ADMIN.telegramUserId,
      action: "save",
      transactionId: TRANSACTION_ID,
    });

    expect(store.rows).toEqual([
      {
        id: TRANSACTION_ID,
        timestamp: "2024-01-01 07:00:00",
        adminId: "budi",
        type: "TRANSFER",
        account: "BRI",
        destination: "BCA",
        amount: 500000,
        fee: 5000,
        rawMessage: "trf bri bca 500rb 5rb",
        parser: "RULE_BASED",
      },
    ]);
    expect(channel.outcomes[0]!.outcome.text).toBe(
      "✅ Tersimpan\nTRANSFER · BRI → BCA\nAmount Rp500.000 · Fee Rp5.000\nNote: -",
    );
  });

  it("saves nothing and shows Dibatalkan when the Admin presses Batal", async () => {
    const { core, channel, store } = await createPreview();
    await core.handleButtonAction({
      channel: "telegram",
      chatId: "123",
      senderId: TEST_ADMIN.telegramUserId,
      action: "cancel",
      transactionId: TRANSACTION_ID,
    });

    expect(store.rows).toHaveLength(0);
    expect(channel.outcomes[0]!.outcome.text).toBe(
      "❌ Dibatalkan\nTRANSFER · BRI → BCA\nAmount Rp500.000 · Fee Rp5.000\nNote: -",
    );
  });

  it("does not append a duplicate when the Transaction ID already exists", async () => {
    const { core, channel, store } = await createPreview();
    store.rows.push({
      id: TRANSACTION_ID,
      timestamp: "2024-01-01 07:00:00",
      adminId: "budi",
      type: "TRANSFER",
      account: "BRI",
      destination: "BCA",
      amount: 500000,
      fee: 5000,
      rawMessage: "trf bri bca 500rb 5rb",
      parser: "RULE_BASED",
    });

    await core.handleButtonAction({
      channel: "telegram",
      chatId: "123",
      senderId: TEST_ADMIN.telegramUserId,
      action: "save",
      transactionId: TRANSACTION_ID,
    });

    expect(store.rows).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("Tersimpan");
  });

  it("appends exactly one row when Simpan is pressed twice", async () => {
    const { core, store } = await createPreview();
    const action = {
      channel: "telegram",
      chatId: "123",
      senderId: TEST_ADMIN.telegramUserId,
      action: "save" as const,
      transactionId: TRANSACTION_ID,
    };
    await core.handleButtonAction(action);
    await core.handleButtonAction(action);
    expect(store.rows).toHaveLength(1);
  });

  it("shows BELUM tersimpan with Coba lagi, never Tersimpan, when every append fails", async () => {
    const { core, channel, store } = await createPreview();
    store.faultNextAppends("fail", "timeout", "fail");

    await core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(0);
    expect(channel.outcomes).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("BELUM tersimpan");
    expect(channel.outcomes[0]!.outcome.text).not.toContain("✅ Tersimpan");
  });

  it("ignores a button action from a sender who is not a configured Admin", async () => {
    const { core, channel, store } = await createPreview();
    await core.handleButtonAction({
      channel: "telegram",
      chatId: "123",
      senderId: "999",
      action: "save",
      transactionId: TRANSACTION_ID,
    });
    expect(store.rows).toHaveLength(0);
    expect(channel.outcomes).toHaveLength(0);
  });
});

describe("preview expiry", () => {
  it("saves when Simpan is pressed before the Preview expires", async () => {
    const ttl = 5 * 60 * 1000;
    const { core, store, clock } = createHarness({ previewTtlMs: ttl });
    await core.handleIncomingMessage(incoming());
    clock.advance(ttl - 1);
    await core.handleButtonAction(saveAction());
    expect(store.rows).toHaveLength(1);
  });

  it("shows Kedaluwarsa and saves nothing when Simpan is pressed after the time-to-live", async () => {
    const ttl = 5 * 60 * 1000;
    const { core, channel, store, clock } = createHarness({ previewTtlMs: ttl });
    await core.handleIncomingMessage(incoming());
    clock.advance(ttl);
    await core.handleButtonAction(saveAction());
    expect(store.rows).toHaveLength(0);
    expect(channel.outcomes).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("Kedaluwarsa");
  });

  it("uses the configured time-to-live rather than a fixed one", async () => {
    const { core, store, clock } = createHarness({ previewTtlMs: 1_000 });
    await core.handleIncomingMessage(incoming());
    clock.advance(1_001);
    await core.handleButtonAction(saveAction());
    expect(store.rows).toHaveLength(0);
  });

  it("replies Sudah tersimpan when an expired Preview's row already landed", async () => {
    const ttl = 5 * 60 * 1000;
    const store = new InMemoryStore();
    const { core, channel, clock } = createHarness({ store, previewTtlMs: ttl });
    await core.handleIncomingMessage(incoming());
    // The row lands on the last attempt but the append still reports failure,
    // so the Preview stays held and the save is reported as not saved.
    store.faultNextAppends("fail", "fail", "land-then-fail");
    await core.handleButtonAction(saveAction());
    expect(store.rows).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("BELUM tersimpan");

    clock.advance(ttl);
    await core.handleButtonAction(retryAction());

    expect(store.rows).toHaveLength(1);
    expect(channel.outcomes[1]!.outcome.text).toContain("Sudah tersimpan");
    expect(channel.outcomes[1]!.outcome.text).not.toContain("Kedaluwarsa");
  });
});

describe("sender-only actions", () => {
  it("does nothing when another Admin presses Simpan on someone else's Preview", async () => {
    const config = createTestConfig({ admins: [TEST_ADMIN, SECOND_ADMIN] });
    const { core, channel, store } = createHarness({ config });
    await core.handleIncomingMessage(incoming({ senderId: TEST_ADMIN.telegramUserId }));

    await core.handleButtonAction({ ...saveAction(), senderId: SECOND_ADMIN.telegramUserId });

    expect(store.rows).toHaveLength(0);
    expect(channel.outcomes).toHaveLength(0);

    // The sender can still act on it afterwards.
    await core.handleButtonAction(saveAction());
    expect(store.rows).toHaveLength(1);
  });
});

describe("several Previews at once", () => {
  it("keeps each Preview independent when acting on one", async () => {
    const { core, store } = createHarness();
    await core.handleIncomingMessage(incoming({ messageId: "1", text: "trf bri bca 500rb 5rb" }));
    await core.handleIncomingMessage(incoming({ messageId: "2", text: "trf bri bca 100rb 5rb" }));

    await core.handleButtonAction(saveAction("telegram:123:1"));
    expect(store.rows.map((row) => row.id)).toEqual(["telegram:123:1"]);

    await core.handleButtonAction(saveAction("telegram:123:2"));
    expect(store.rows.map((row) => row.id)).toEqual(["telegram:123:1", "telegram:123:2"]);
  });
});

describe("unknown Preview after a restart", () => {
  it("replies Sudah tersimpan when the store already holds the Transaction ID", async () => {
    const store = new InMemoryStore();
    const first = createHarness({ store });
    await first.core.handleIncomingMessage(incoming());
    await first.core.handleButtonAction(saveAction());
    expect(store.rows).toHaveLength(1);

    // A fresh core over the same store no longer holds the Preview (restart).
    const restarted = createHarness({ store });
    await restarted.core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(1);
    expect(restarted.channel.outcomes).toHaveLength(1);
    expect(restarted.channel.outcomes[0]!.outcome.text).toBe("✅ Sudah tersimpan");
  });

  it("replies Kedaluwarsa and saves nothing when the store does not hold the ID", async () => {
    const store = new InMemoryStore();
    const first = createHarness({ store });
    await first.core.handleIncomingMessage(incoming());

    // The Preview is gone but was never saved.
    const restarted = createHarness({ store });
    await restarted.core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(0);
    expect(restarted.channel.outcomes).toHaveLength(1);
    expect(restarted.channel.outcomes[0]!.outcome.text).toBe(
      "⌛ Preview kedaluwarsa, kirim ulang pesannya",
    );
  });

  it("ignores an unknown Preview pressed by a non-Admin", async () => {
    const store = new InMemoryStore();
    const restarted = createHarness({ store });
    await restarted.core.handleButtonAction({ ...saveAction(), senderId: "999" });
    expect(store.rows).toHaveLength(0);
    expect(restarted.channel.outcomes).toHaveLength(0);
  });

  it("still replies when the exists check errors, without claiming it was saved", async () => {
    const store = new InMemoryStore();
    const restarted = createHarness({ store });
    store.faultNextExists("fail");

    await restarted.core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(0);
    expect(restarted.channel.outcomes).toHaveLength(1);
    expect(restarted.channel.outcomes[0]!.outcome.text).not.toContain("Sudah tersimpan");
    expect(restarted.channel.outcomes[0]!.outcome.text).toContain("kedaluwarsa");
  });
});

describe("reliable saving", () => {
  async function createPreviewWithFailedSaves(store: InMemoryStore) {
    const harness = createHarness({ store });
    await harness.core.handleIncomingMessage(incoming());
    store.faultNextAppends("fail", "timeout", "fail");
    await harness.core.handleButtonAction(saveAction());
    return harness;
  }

  it("retries a failed append and saves on a later attempt", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming());
    store.faultNextAppends("fail");

    await core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("Tersimpan");
  });

  it("retries a timed-out append and saves on a later attempt", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming());
    store.faultNextAppends("timeout", "fail");

    await core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("Tersimpan");
  });

  it("shows BELUM tersimpan with a Coba lagi button after three failed attempts", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming());
    store.faultNextAppends("fail", "timeout", "fail");

    await core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(0);
    expect(channel.outcomes).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("BELUM tersimpan");
    expect(channel.outcomes[0]!.outcome.text).not.toContain("✅ Tersimpan");
    expect(channel.outcomes[0]!.outcome.actions).toEqual([{ id: "retry", label: "Coba lagi" }]);
  });

  it("treats a row that landed but reported failure as saved on the next attempt", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming());
    store.faultNextAppends("land-then-fail");

    await core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("Tersimpan");
  });

  it("counts a failing exists check as a failed attempt and retries", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming());
    store.faultNextExists("fail");

    await core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("Tersimpan");
  });

  it("shows BELUM tersimpan with Coba lagi after three failed exists checks", async () => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming());
    store.faultNextExists("fail", "timeout", "fail");

    await core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(0);
    expect(channel.outcomes).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("BELUM tersimpan");
    expect(channel.outcomes[0]!.outcome.actions).toEqual([{ id: "retry", label: "Coba lagi" }]);
  });

  it("keeps exactly one row when the last attempt lands but reports failure, then Coba lagi", async () => {
    const store = new InMemoryStore();
    const { core, channel } = createHarness({ store });
    await core.handleIncomingMessage(incoming());
    store.faultNextAppends("fail", "fail", "land-then-fail");

    await core.handleButtonAction(saveAction());
    expect(store.rows).toHaveLength(1);
    expect(channel.outcomes[0]!.outcome.text).toContain("BELUM tersimpan");

    await core.handleButtonAction(retryAction());
    expect(store.rows).toHaveLength(1);
    expect(channel.outcomes[1]!.outcome.text).toContain("Tersimpan");
  });

  it("Coba lagi reuses the same Transaction ID while the Preview is within its time-to-live", async () => {
    const store = new InMemoryStore();
    const { core, channel, clock } = await createPreviewWithFailedSaves(store);
    clock.advance(1_000);

    await core.handleButtonAction(retryAction());

    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]!.id).toBe(TRANSACTION_ID);
    expect(channel.outcomes[1]!.outcome.text).toContain("Tersimpan");
  });

  it("Coba lagi after the time-to-live behaves like an expired Preview", async () => {
    const store = new InMemoryStore();
    const { core, channel, clock } = await createPreviewWithFailedSaves(store);
    clock.advance(PREVIEW_TTL_MS);

    await core.handleButtonAction(retryAction());

    expect(store.rows).toHaveLength(0);
    expect(channel.outcomes[1]!.outcome.text).toContain("Kedaluwarsa");
  });

  it("Coba lagi on a Preview the bot no longer holds checks the store instead of saving", async () => {
    const store = new InMemoryStore();
    const first = await createPreviewWithFailedSaves(store);
    expect(first.channel.outcomes[0]!.outcome.text).toContain("BELUM tersimpan");

    const restarted = createHarness({ store });
    await restarted.core.handleButtonAction(retryAction());

    expect(store.rows).toHaveLength(0);
    expect(restarted.channel.outcomes[0]!.outcome.text).toBe(
      "⌛ Preview kedaluwarsa, kirim ulang pesannya",
    );
  });

  it("never produces a second row when the same message is delivered again", async () => {
    const store = new InMemoryStore();
    const first = createHarness({ store });
    await first.core.handleIncomingMessage(incoming());
    await first.core.handleButtonAction(saveAction());
    expect(store.rows).toHaveLength(1);

    // Telegram re-delivers the same message after a restart.
    const restarted = createHarness({ store });
    await restarted.core.handleIncomingMessage(incoming());
    await restarted.core.handleButtonAction(saveAction());

    expect(store.rows).toHaveLength(1);
  });
});

describe("one Transaction per message", () => {
  it.each([
    "trf bri bca 500rb 5rb trf bri bni 100rb 2rb",
    "trf bri bca 500rb 5rb transfer bri bni",
    "keluar kas 20rb mutasi bri kas 5jt",
  ])("rejects %s because the Note starts with a Type keyword", async (text) => {
    const { core, channel, store } = createHarness();
    await core.handleIncomingMessage(incoming({ text }));

    expect(channel.previews).toHaveLength(0);
    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toMatch(/satu transaksi/i);
    expect(store.rows).toHaveLength(0);
  });

  it.each([
    "keluar kas 20rb uang masuk",
    "masuk kas 500rb tambahan modal",
    "trf bri bca 500rb 5rb titipan bu ani",
  ])("accepts %s because the Note does not start with a Type keyword", async (text) => {
    const { core, channel } = createHarness();
    await core.handleIncomingMessage(incoming({ text }));

    expect(channel.previews).toHaveLength(1);
  });
});
