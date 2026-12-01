# Channel adapters even with only Telegram

The core (input guard, parsers, validator, Preview, saving to Google Sheets) knows nothing about Telegram. Each Channel is an adapter: it turns its own updates into neutral incoming messages and button actions, and carries out the core's outgoing requests (send text, show a Preview with buttons, show a Preview's outcome) in its own way, for example by editing the Preview message on Telegram or sending a new message where editing is not possible.

This deliberately breaks the "no abstraction for single-use code" rule in `docs/agents/CODE_CONVENTION.md`. A WhatsApp Channel is planned after the Telegram MVP, and adding it should mean writing one adapter, not reworking the core. For the same reason, Transaction IDs carry the Channel as a prefix (`telegram:<chatId>:<messageId>`), and each Admin is configured once with one identity per Channel, so an Admin keeps the same id across Channels.
