import { describe, expect, it } from "vitest";
import { preview } from "./fakes.js";

type RejectionCase = {
  text: string;
  /** The field the reply must name. */
  field: RegExp;
  /** A token the reply must quote, when the rule is about an unknown value. */
  token?: string;
};

const REJECTIONS: RejectionCase[] = [
  // Fee is required on every Customer Transaction.
  { text: "trf bri bca 500rb", field: /fee/i },
  { text: "setor bri bca 2jt", field: /fee/i },
  { text: "tarik bri 1jt", field: /fee/i },
  { text: "topup bri dana 100rb", field: /fee/i },

  // The Fee must be smaller than the Amount.
  { text: "trf bri bca 500rb 5jt", field: /fee/i },
  { text: "trf bri bca 500rb 500rb", field: /fee/i },

  // The Amount must be a positive whole number of rupiah.
  { text: "trf bri bca 0 5rb", field: /amount/i },
  { text: "trf bri bca 0rb 5rb", field: /amount/i },

  // A Customer Transaction never uses Cash as its Account.
  { text: "trf kas bca 500rb 5rb", field: /account/i },
  { text: "tarik kas 1jt 10rb", field: /account/i },
  { text: "setor tunai bca 2jt 10rb", field: /account/i },
  { text: "topup kas dana 100rb 2rb", field: /account/i },

  // An unknown Account or Destination is named in the reply.
  { text: "trf xyz bca 500rb 5rb", field: /account/i, token: "xyz" },
  { text: "tarik xyz 1jt 10rb", field: /account/i, token: "xyz" },
  { text: "trf bri xyz 500rb 5rb", field: /destination/i, token: "xyz" },

  // The Destination's kind must match the Type.
  { text: "trf bri dana 500rb 5rb", field: /destination/i },
  { text: "setor bri dana 2jt 10rb", field: /destination/i },
  { text: "topup bri bca 100rb 2rb", field: /destination/i },

  // An Internal Transfer needs two different Accounts.
  { text: "mutasi bri bri 5jt", field: /account/i },

  // Inflow and Outflow need a Note.
  { text: "masuk kas 500rb", field: /note/i },
  { text: "keluar kas 20rb", field: /note/i },

  // More than one line is never a single Transaction.
  { text: "trf bri bca 500rb 5rb\ntrf bri bca 100rb 5rb", field: /satu transaksi/i },
];

describe("shared validation rules", () => {
  it.each(REJECTIONS)(
    "rejects $text with an Indonesian reply naming $field",
    async ({ text, field, token }) => {
      const { channel, store } = await preview(text);

      expect(channel.previews).toHaveLength(0);
      expect(channel.texts).toHaveLength(1);
      expect(channel.texts[0]!.text).toMatch(field);
      if (token) expect(channel.texts[0]!.text).toContain(token);
      expect(store.rows).toHaveLength(0);
    },
  );

  it("reports every wrong field of a message in one reply", async () => {
    const { channel, store } = await preview("trf kas dana 500rb");

    expect(channel.previews).toHaveLength(0);
    expect(channel.texts).toHaveLength(1);
    const reply = channel.texts[0]!.text;
    expect(reply).toMatch(/fee/i);
    expect(reply).toMatch(/account/i);
    expect(reply).toMatch(/destination/i);
    expect(store.rows).toHaveLength(0);
  });

  it.each([
    "trf bri bca 500rb 0",
    "setor bri bca 2jt 0",
    "tarik bri 1jt 0",
    "topup bri dana 100rb 0",
  ])("accepts an explicit Fee of 0 on %s", async (text) => {
    const { channel } = await preview(text);
    expect(channel.previews[0]!.preview.text).toContain("· Fee Rp0");
  });

  it.each([
    "trf bri bca 500rb 5rb",
    "setor bri bca 2jt 10rb",
    "tarik bri 1jt 10rb",
    "topup bri dana 100rb 2rb",
    "masuk kas 500rb tambahan modal",
    "keluar kas 20rb beli plastik",
    "mutasi bri kas 5jt",
  ])("still accepts the valid message %s", async (text) => {
    const { channel, store } = await preview(text);
    expect(channel.previews).toHaveLength(1);
    expect(store.rows).toHaveLength(0);
  });
});
