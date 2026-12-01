import { Bot } from "grammy";
import type { Message } from "grammy/types";
import { systemClock } from "../../core/clock.js";
import { createCore } from "../../core/core.js";
import type {
  ButtonActionName,
  Config,
  Extractor,
  IncomingMessage,
  TransactionStore,
} from "../../core/types.js";
import { createTelegramChannel } from "./channel.js";

export type CreateTelegramBotOptions = {
  config: Config;
  store: TransactionStore;
  token: string;
  previewTtlMs: number;
  /** The LLM fallback. When absent, the LLM is disabled. */
  extractor?: Extractor;
};

const ACTIONS: ButtonActionName[] = ["save", "cancel", "retry"];

/**
 * Builds the Telegram adapter. grammY long polling handles updates one at a time,
 * which is what serializes saves (ADR 0002).
 */
export function createTelegramBot({
  config,
  store,
  token,
  previewTtlMs,
  extractor,
}: CreateTelegramBotOptions): Bot {
  const bot = new Bot(token);
  const channel = createTelegramChannel(bot);
  const core = createCore({ channel, store, clock: systemClock, config, previewTtlMs, extractor });

  bot.on("message", async (ctx) => {
    const message = ctx.message;
    if (!message) return;
    await core.handleIncomingMessage(toIncomingMessage(message, "text"));
  });

  bot.on("edited_message", async (ctx) => {
    const message = ctx.editedMessage;
    if (!message) return;
    await core.handleIncomingMessage(toIncomingMessage(message, "edited"));
  });

  bot.on("callback_query", async (ctx) => {
    const query = ctx.callbackQuery;
    const data = query.data;
    if (!data) return;
    const [action, messageId] = data.split(":");
    if (!isAction(action) || messageId === undefined) return;

    const chatId = query.message ? String(query.message.chat.id) : "";
    await core.handleButtonAction({
      channel: "telegram",
      chatId,
      senderId: String(query.from.id),
      action,
      transactionId: `telegram:${chatId}:${messageId}`,
    });
    await ctx.answerCallbackQuery();
  });

  return bot;
}

function isAction(value: string | undefined): value is ButtonActionName {
  return value !== undefined && (ACTIONS as string[]).includes(value);
}

/** Translates a Telegram message into the core's neutral incoming message. */
function toIncomingMessage(message: Message, kind: "text" | "edited"): IncomingMessage {
  const text = message.text ?? "";
  return {
    channel: "telegram",
    chatId: String(message.chat.id),
    chatType: message.chat.type === "private" ? "private" : "group",
    messageId: String(message.message_id),
    senderId: message.from ? String(message.from.id) : "",
    kind: kind === "edited" ? "edited" : text ? "text" : "unsupported",
    text,
    sentAt: new Date(message.date * 1000),
  };
}
