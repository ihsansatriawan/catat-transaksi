import { describe, expect, it } from "vitest";
import { start } from "../src/startup.js";
import { createTestConfig, InMemoryStore } from "./fakes.js";

/** The header row the owner writes into the sheet, quoted from the spec. */
const HEADER = [
  "ID",
  "Timestamp",
  "Admin",
  "Type",
  "Account",
  "Destination",
  "Amount",
  "Fee",
  "Note",
  "Raw Message",
  "Parser",
];

function createHarness(header: string[]) {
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

describe("startup", () => {
  it("starts the bot when the sheet header matches the configured columns", async () => {
    const harness = createHarness(HEADER);
    await harness.start();
    expect(harness.starts()).toBe(1);
  });

  it("refuses to start, naming both headers, when the sheet header does not match", async () => {
    const harness = createHarness(["Wrong", "Header"]);
    await expect(harness.start()).rejects.toThrow(/Expected: ID, Timestamp, Admin, Type/);
    await expect(harness.start()).rejects.toThrow(/Actual: Wrong, Header/);
    expect(harness.starts()).toBe(0);
  });

  it("reads the header at every start, so a later mismatch is caught", async () => {
    const harness = createHarness(HEADER);
    await harness.start();
    harness.store.header = ["Changed"];
    await expect(harness.start()).rejects.toThrow(/Changed/);
    expect(harness.starts()).toBe(1);
  });
});
