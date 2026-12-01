import { describe, expect, it } from "vitest";
import { transactionTypes } from "../src/config/transactions.js";
import { preview } from "./fakes.js";

describe("help", () => {
  it.each(["/help", "/start"])("lists every format with an example for %s", async (command) => {
    const { channel } = await preview(command);
    expect(channel.texts).toHaveLength(1);
    const help = channel.texts[0]!.text;
    for (const type of transactionTypes) {
      expect(help).toContain(type.id);
      expect(help).toContain(type.example);
    }
  });

  it("answers a command addressed to the bot", async () => {
    const { channel } = await preview("/help@catat_transaksi_bot");
    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toContain("TRANSFER");
  });

  it("warns that a Note must not start with an amount unit", async () => {
    const { channel } = await preview("/help");
    expect(channel.texts[0]!.text).toMatch(/note tidak boleh diawali kata satuan/i);
  });

  it("saves nothing for a help command", async () => {
    const { channel } = await preview("/help");
    expect(channel.previews).toHaveLength(0);
  });

  it("answers /help before the Sensitive Input guard", async () => {
    const { channel } = await preview("/help 081234567890");
    expect(channel.texts).toHaveLength(1);
    expect(channel.texts[0]!.text).toContain("TRANSFER");
  });
});
