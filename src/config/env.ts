import { z } from "zod";

/** Previews expire after this long unless overridden in the environment. */
export const DEFAULT_PREVIEW_TTL_MS = 5 * 60 * 1000;

/** How long the LLM Extractor waits for a response unless overridden. */
export const DEFAULT_LLM_TIMEOUT_MS = 30 * 1000;

const envSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().min(1),
  GOOGLE_PRIVATE_KEY: z.string().min(1),
  SPREADSHEET_ID: z.string().min(1),
  PREVIEW_TTL_MS: z.coerce.number().int().positive().default(DEFAULT_PREVIEW_TTL_MS),
  LLM_ENABLED: z
    .enum(["true", "false", "1", "0"])
    .default("false")
    .transform((value) => value === "true" || value === "1"),
  LLM_BASE_URL: z.string().url().default("https://openrouter.ai/api/v1"),
  LLM_API_KEY: z.string().default(""),
  LLM_MODEL: z.string().default(""),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(DEFAULT_LLM_TIMEOUT_MS),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return envSchema.parse(source);
}
