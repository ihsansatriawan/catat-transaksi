import { z } from "zod";

/** Previews expire after this long unless overridden in the environment. */
export const DEFAULT_PREVIEW_TTL_MS = 5 * 60 * 1000;

const envSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().min(1),
  GOOGLE_PRIVATE_KEY: z.string().min(1),
  SPREADSHEET_ID: z.string().min(1),
  PREVIEW_TTL_MS: z.coerce.number().int().positive().default(DEFAULT_PREVIEW_TTL_MS),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return envSchema.parse(source);
}
