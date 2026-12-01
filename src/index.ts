import { createGoogleSheetsStore } from "./adapters/google-sheets/store.js";
import { createOpenRouterExtractor } from "./adapters/openrouter/extractor.js";
import { createTelegramBot } from "./adapters/telegram/bot.js";
import { loadEnv } from "./config/env.js";
import { config } from "./config/index.js";
import { start } from "./startup.js";

async function main(): Promise<void> {
  const env = loadEnv();
  const store = createGoogleSheetsStore(env, config.sheet);
  const extractor = env.LLM_ENABLED
    ? createOpenRouterExtractor(config, {
        baseUrl: env.LLM_BASE_URL,
        apiKey: env.LLM_API_KEY,
        model: env.LLM_MODEL,
        timeoutMs: env.LLM_TIMEOUT_MS,
      })
    : undefined;

  await start({
    config,
    store,
    startBot: async () => {
      const bot = createTelegramBot({
        config,
        store,
        token: env.TELEGRAM_BOT_TOKEN,
        previewTtlMs: env.PREVIEW_TTL_MS,
        extractor,
      });
      await bot.start();
    },
  });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
