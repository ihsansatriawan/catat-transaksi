import { describe, expect, it } from "vitest";
import type { Bot } from "grammy";
import { createTelegramChannel } from "../src/adapters/telegram/channel.js";

const NOT_MODIFIED =
  "Call to 'editMessageText' failed! (400: Bad Request: message is not modified: " +
  "specified new message content and reply markup are exactly the same as a current content and reply markup of the message)";

function createFakeBot(editError: Error | undefined) {
  const calls = { sent: 0, edited: 0 };
  const bot = {
    api: {
      async sendMessage() {
        calls.sent += 1;
        return { message_id: 7 };
      },
      async editMessageText() {
        calls.edited += 1;
        if (editError) throw editError;
        return true;
      },
    },
  };
  return { bot: bot as unknown as Bot, calls };
}

const PREVIEW = {
  transactionId: "telegram:123:42",
  text: "TRANSFER",
  actions: [{ id: "save" as const, label: "Simpan" }],
};

describe("Telegram channel outcomes", () => {
  it("treats a 'message is not modified' error as success", async () => {
    const { bot, calls } = createFakeBot(new Error(NOT_MODIFIED));
    const channel = createTelegramChannel(bot);

    await channel.showPreview("123", PREVIEW);
    await expect(
      channel.showOutcome("123", { transactionId: PREVIEW.transactionId, text: "same" }),
    ).resolves.toBeUndefined();

    expect(calls.edited).toBe(1);
  });

  it("still propagates any other edit error", async () => {
    const { bot } = createFakeBot(new Error("Call to 'editMessageText' failed! (400: Bad Request)"));
    const channel = createTelegramChannel(bot);

    await channel.showPreview("123", PREVIEW);
    await expect(
      channel.showOutcome("123", { transactionId: PREVIEW.transactionId, text: "same" }),
    ).rejects.toThrow("Bad Request");
  });
});
