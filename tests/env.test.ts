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

describe("LLM environment", () => {
  it("disables the LLM by default", () => {
    const env = loadEnv(BASE);
    expect(env.LLM_ENABLED).toBe(false);
    expect(env.LLM_BASE_URL).toBe("https://openrouter.ai/api/v1");
    expect(env.LLM_TIMEOUT_MS).toBe(30_000);
  });

  it("reads the LLM configuration from the environment", () => {
    const env = loadEnv({
      ...BASE,
      LLM_ENABLED: "true",
      LLM_API_KEY: "secret-key",
      LLM_MODEL: "openai/gpt-4o-mini",
      LLM_BASE_URL: "https://example.test/v1",
      LLM_TIMEOUT_MS: "5000",
    });

    expect(env.LLM_ENABLED).toBe(true);
    expect(env.LLM_API_KEY).toBe("secret-key");
    expect(env.LLM_MODEL).toBe("openai/gpt-4o-mini");
    expect(env.LLM_BASE_URL).toBe("https://example.test/v1");
    expect(env.LLM_TIMEOUT_MS).toBe(5000);
  });

  it("treats LLM_ENABLED=1 as enabled and LLM_ENABLED=0 as disabled", () => {
    expect(loadEnv({ ...BASE, LLM_ENABLED: "1" }).LLM_ENABLED).toBe(true);
    expect(loadEnv({ ...BASE, LLM_ENABLED: "0" }).LLM_ENABLED).toBe(false);
  });

  it("rejects a value that is not a boolean for LLM_ENABLED", () => {
    expect(() => loadEnv({ ...BASE, LLM_ENABLED: "yes" })).toThrow();
  });

  it("rejects an LLM timeout that is not a positive number", () => {
    expect(() => loadEnv({ ...BASE, LLM_TIMEOUT_MS: "0" })).toThrow();
    expect(() => loadEnv({ ...BASE, LLM_TIMEOUT_MS: "soon" })).toThrow();
  });
});
