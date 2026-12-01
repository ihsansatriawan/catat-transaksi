import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/config/env.js";

const BASE = {
  TELEGRAM_BOT_TOKEN: "token",
  GOOGLE_SERVICE_ACCOUNT_EMAIL: "bot@example.iam.gserviceaccount.com",
  GOOGLE_PRIVATE_KEY: "private-key",
  SPREADSHEET_ID: "spreadsheet-id",
};

describe("environment", () => {
  it("defaults the Preview time-to-live to 5 minutes", () => {
    expect(loadEnv(BASE).PREVIEW_TTL_MS).toBe(5 * 60 * 1000);
  });

  it("reads the Preview time-to-live from the environment", () => {
    expect(loadEnv({ ...BASE, PREVIEW_TTL_MS: "60000" }).PREVIEW_TTL_MS).toBe(60000);
  });

  it("rejects a Preview time-to-live that is not a positive number", () => {
    expect(() => loadEnv({ ...BASE, PREVIEW_TTL_MS: "0" })).toThrow();
    expect(() => loadEnv({ ...BASE, PREVIEW_TTL_MS: "-1" })).toThrow();
    expect(() => loadEnv({ ...BASE, PREVIEW_TTL_MS: "soon" })).toThrow();
  });
});
