import { describe, expect, it } from "vitest";
import { transactionTypes } from "../src/config/transactions.js";
import type { Config, TransactionRow } from "../src/core/types.js";
import { createTestConfig, preview, TEST_ADMIN } from "./fakes.js";

function hasOwn(row: TransactionRow, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(row, key);
}

type FormatCase = {
  text: string;
  preview: string;
  row: Partial<TransactionRow>;
  absent: ("destination" | "fee")[];
};

const FORMAT_CASES: FormatCase[] = [
  {
    text: "setor bri bca 2jt 10rb",
    preview: "DEPOSIT · BRI → BCA\nAmount Rp2.000.000 · Fee Rp10.000\nNote: -",
    row: { type: "DEPOSIT", account: "BRI", destination: "BCA", amount: 2000000, fee: 10000 },
    absent: [],
  },
  {
    text: "tarik bri 1jt 10rb",
    preview: "WITHDRAWAL · BRI\nAmount Rp1.000.000 · Fee Rp10.000\nNote: -",
    row: { type: "WITHDRAWAL", account: "BRI", amount: 1000000, fee: 10000 },
    absent: ["destination"],
  },
  {
    text: "topup bri dana 100rb 2rb",
    preview: "TOPUP · BRI → DANA\nAmount Rp100.000 · Fee Rp2.000\nNote: -",
    row: { type: "TOPUP", account: "BRI", destination: "DANA", amount: 100000, fee: 2000 },
    absent: [],
  },
  {
    text: "masuk kas 500rb tambahan modal",
    preview: "INFLOW · Cash\nAmount Rp500.000 · Fee -\nNote: tambahan modal",
    row: { type: "INFLOW", account: "Cash", amount: 500000, note: "tambahan modal" },
    absent: ["destination", "fee"],
  },
  {
    text: "keluar kas 20rb beli plastik",
    preview: "OUTFLOW · Cash\nAmount Rp20.000 · Fee -\nNote: beli plastik",
    row: { type: "OUTFLOW", account: "Cash", amount: 20000, note: "beli plastik" },
    absent: ["destination", "fee"],
  },
  {
    text: "mutasi bri kas 5jt",
    preview: "INTERNAL_TRANSFER · BRI → Cash\nAmount Rp5.000.000 · Fee -\nNote: -",
    row: { type: "INTERNAL_TRANSFER", account: "BRI", destination: "Cash", amount: 5000000 },
    absent: ["fee"],
  },
];

describe("every Transaction format", () => {
  it.each(FORMAT_CASES)(
    "$text produces the right Preview and row",
    async ({ text, preview: expectedPreview, row: expectedRow, absent }) => {
      const { channel, core, store } = await preview(text);

      expect(channel.previews).toHaveLength(1);
      expect(channel.previews[0]!.preview.text).toBe(expectedPreview);
      expect(store.rows).toHaveLength(0);

      await core.handleButtonAction({
        channel: "telegram",
        chatId: "123",
        senderId: TEST_ADMIN.telegramUserId,
        action: "save",
        transactionId: "telegram:123:42",
      });

      const row = store.rows[0]!;
      expect(row).toMatchObject(expectedRow);
      for (const key of absent) {
        expect(hasOwn(row, key)).toBe(false);
      }
    },
  );

  it.each([
    "TRF BRI BCA 500rb 5rb",
    "SETOR bri BCA 2jt 10rb",
    "TARIK BRI 1jt 10rb",
    "TOPUP BRI DANA 100rb 2rb",
    "MASUK TUNAI 500rb modal",
    "KELUAR kas 20rb plastik",
    "MUTASI BRI KAS 5jt",
  ])("is case-insensitive for %s", async (text) => {
    const { channel } = await preview(text);
    expect(channel.previews).toHaveLength(1);
  });

  it("keeps every token after the last field as the Note", async () => {
    const { channel } = await preview("trf bri bca 500rb 5rb titipan bu ani");
    expect(channel.previews[0]!.preview.text).toContain("Note: titipan bu ani");
  });

  it("records a Type added through configuration only", async () => {
    const config: Config = {
      ...createTestConfig(),
      transactionTypes: [
        ...transactionTypes,
        {
          id: "BONUS",
          keyword: "bonus",
          aliases: [],
          fields: ["account", "amount"],
          note: "optional",
          example: "bonus kas 50rb",
        },
      ],
    };
    const { channel } = await preview("bonus kas 50rb", config);
    expect(channel.previews[0]!.preview.text).toBe(
      "BONUS · Cash\nAmount Rp50.000 · Fee -\nNote: -",
    );
  });
});

const ACCEPTED_AMOUNTS: [string, string][] = [
  ["500000", "Rp500.000"],
  ["500.000", "Rp500.000"],
  ["1.500.000", "Rp1.500.000"],
  ["500rb", "Rp500.000"],
  ["500ribu", "Rp500.000"],
  ["500k", "Rp500.000"],
  ["1jt", "Rp1.000.000"],
  ["1juta", "Rp1.000.000"],
  ["1,5jt", "Rp1.500.000"],
  ["2,5rb", "Rp2.500"],
];

const REJECTED_AMOUNTS = ["1.5jt", "1,5", "500 rb", "1,2345rb"];

describe("amount and fee forms", () => {
  it.each(ACCEPTED_AMOUNTS)("accepts %s as the Amount", async (form, rupiah) => {
    const { channel } = await preview(`trf bri bca ${form} 0`);
    expect(channel.previews[0]!.preview.text).toContain(`Amount ${rupiah} · Fee Rp0`);
  });

  it.each(ACCEPTED_AMOUNTS)("accepts %s as the Fee", async (form, rupiah) => {
    const { channel } = await preview(`trf bri bca 5jt ${form}`);
    expect(channel.previews[0]!.preview.text).toContain(`Amount Rp5.000.000 · Fee ${rupiah}`);
  });

  it.each(REJECTED_AMOUNTS)("rejects %s as an amount form", async (form) => {
    const { channel, store } = await preview(`trf bri bca ${form} 5rb`);
    expect(channel.previews).toHaveLength(0);
    expect(channel.texts).toHaveLength(1);
    expect(store.rows).toHaveLength(0);
  });

  it("rejects a unit separated from its number by a space on any Type", async () => {
    const { channel, store } = await preview("masuk kas 500 rb tambahan modal");
    expect(channel.previews).toHaveLength(0);
    expect(channel.texts).toHaveLength(1);
    expect(store.rows).toHaveLength(0);
  });

  it("explains a unit word that follows the Fee as a separate word", async () => {
    const { channel, store } = await preview("trf bri bca 500rb 0 ribu");
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
    expect(channel.texts[0]!.text).toBe(
      'Pesan tidak dikenali. Fee "0" diikuti kata satuan "ribu". Tulis tanpa spasi (contoh: 0ribu), dan Note tidak boleh diawali kata satuan.',
    );
  });

  it("explains a unit word that follows the Amount as a separate word", async () => {
    const { channel, store } = await preview("masuk kas 500 rb modal");
    expect(channel.previews).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
    expect(channel.texts[0]!.text).toBe(
      'Pesan tidak dikenali. Amount "500" diikuti kata satuan "rb". Tulis tanpa spasi (contoh: 500rb), dan Note tidak boleh diawali kata satuan.',
    );
  });
});
