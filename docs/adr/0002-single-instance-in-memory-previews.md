# One instance, in-memory Previews, Google Sheets as the only store

The bot runs as exactly one long-running process. Previews waiting for an Admin live only in memory, and Google Sheets is the only place Transactions are stored: there is no database. Telegram updates arrive by long polling (grammY's `bot.start()`), which handles them one at a time, so saves are serialized without a queue of our own. Telegram refuses a second poller, which guards the one-instance rule, and re-sends unconfirmed updates after a crash.

## Considered Options

- **Telegram webhook**: rejected. grammY ends a webhook request after 10 seconds and Telegram then re-sends the update, so slow LLM calls would need our own in-memory queue, and that queue loses already-acknowledged updates on a crash. Nothing would stop a second instance either. The planned WhatsApp Channel will still need an HTTP webhook of its own (see ADR 0001).

## Consequences

- Previews are lost on restart. A button press on a Preview the bot no longer holds checks Google Sheets for its Transaction ID and answers "already saved" or "expired", never a guess.
- Running two instances, or a serverless host, breaks Previews.
