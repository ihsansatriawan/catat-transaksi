import { InlineKeyboard, type Bot } from "grammy";
import type { Channel } from "../../core/types.js";

/**
 * Translates the core's outgoing requests into Telegram calls.
 * Remembers which Telegram message carries each Preview so an outcome can edit it.
 */
export function createTelegramChannel(bot: Bot): Channel {
  const previewMessages = new Map<string, number>();

  return {
    async sendText(chatId, text) {
      await bot.api.sendMessage(chatId, text);
    },

    async showPreview(chatId, preview) {
      const messageId = messageIdFromTransactionId(preview.transactionId);
      const keyboard = new InlineKeyboard();
      for (const action of preview.actions) {
        keyboard.text(action.label, `${action.id}:${messageId}`);
      }
      const message = await bot.api.sendMessage(chatId, preview.text, { reply_markup: keyboard });
      previewMessages.set(preview.transactionId, message.message_id);
    },

    async showOutcome(chatId, outcome) {
      const messageId = previewMessages.get(outcome.transactionId);
      const keyboard = new InlineKeyboard();
      for (const action of outcome.actions ?? []) {
        keyboard.text(action.label, `${action.id}:${messageIdFromTransactionId(outcome.transactionId)}`);
      }
      if (messageId === undefined) {
        await bot.api.sendMessage(chatId, outcome.text, { reply_markup: keyboard });
        return;
      }
      try {
        await bot.api.editMessageText(chatId, messageId, outcome.text, {
          reply_markup: keyboard,
        });
      } catch (error) {
        // Pressing Simpan twice in a row produces the same text and keyboard,
        // and Telegram then rejects the edit. That is the outcome already shown.
        if (!isMessageNotModified(error)) throw error;
      }
      if (!outcome.actions?.length) previewMessages.delete(outcome.transactionId);
    },
  };
}

function isMessageNotModified(error: unknown): boolean {
  return error instanceof Error && /message is not modified/i.test(error.message);
}

function messageIdFromTransactionId(transactionId: string): string {
  const parts = transactionId.split(":");
  return parts[parts.length - 1] ?? "";
}
