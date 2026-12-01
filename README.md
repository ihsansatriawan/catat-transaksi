# Catat Transaksi

A Telegram bot that records a BRILink **Outlet**'s money movements into a Google Sheet, replacing the paper book.

An **Admin** messages the bot in a private chat. The bot reads the message, shows a **Preview** with **Simpan** and **Batal** buttons, and writes a row to the `Transactions` sheet only after the Admin presses Simpan.

This is the first slice: only the **Transfer** type with whole `rb`/`jt` amounts. More types and amount forms come later.

## Requirements

- Node.js 22 or newer
- pnpm
- A Telegram bot token from [@BotFather](https://t.me/BotFather)
- A Google Cloud service account with the **Google Sheets API** enabled

## Setup

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Create the spreadsheet. Add a tab named `Transactions` and put the header row in row 1, one value per column from A to K:

   ```text
   ID | Timestamp | Admin | Type | Account | Destination | Amount | Fee | Note | Raw Message | Parser
   ```

   At startup the bot reads this row and refuses to start if it does not match exactly, naming what it expected and what it found. The bot does not create this row.

3. Create a service account in Google Cloud, enable the Google Sheets API, and create a JSON key for it.

4. Share the spreadsheet with the service account's email (`...@...iam.gserviceaccount.com`) as an **Editor**.

5. Copy the environment file and fill it in:

   ```bash
   cp .env.example .env
   ```

   These are all the variables the bot reads:

   | Variable | Meaning |
   | --- | --- |
   | `TELEGRAM_BOT_TOKEN` | The token from @BotFather. |
   | `GOOGLE_SERVICE_ACCOUNT_EMAIL` | `client_email` from the service account JSON key. |
   | `GOOGLE_PRIVATE_KEY` | `private_key` from the JSON key, on one line with the `\n` escapes kept. |
   | `SPREADSHEET_ID` | The ID from the spreadsheet URL: `https://docs.google.com/spreadsheets/d/<ID>/edit`. |
   | `PREVIEW_TTL_MS` | How long a Preview stays open before it expires, in milliseconds. Defaults to `300000` (5 minutes). |

6. Add yourself to the Admin allowlist in [`src/config/admins.ts`](src/config/admins.ts): set your `id`, `name` and `telegramUserId`. To find your Telegram user ID, message [@userinfobot](https://t.me/userinfobot).

7. Start the bot:

   ```bash
   pnpm start
   ```

## First smoke test

1. Start the bot with `pnpm start`.
2. In a private chat with the bot, send:

   ```text
   trf bri bca 500rb 5rb
   ```

3. The bot replies with a Preview showing `TRANSFER · BRI → BCA`, `Amount Rp500.000 · Fee Rp5.000`, and **Simpan** / **Batal** buttons.
4. Press **Simpan**. The message is edited to `✅ Tersimpan`.
5. Open the `Transactions` sheet and confirm a new row:
   - **ID**: `telegram:<chatId>:<messageId>`
   - **Timestamp**: the time you sent the message, `yyyy-MM-dd HH:mm:ss` in Asia/Jakarta
   - **Admin**: your configured `id`
   - **Type**: `TRANSFER`
   - **Account**: `BRI`, **Destination**: `BCA`
   - **Amount**: `500000`, **Fee**: `5000`
   - **Parser**: `RULE_BASED`

## Scripts

| Command | Description |
| --- | --- |
| `pnpm start` | Run the bot with long polling. |
| `pnpm build` | Compile TypeScript to `dist/`. |
| `pnpm typecheck` | Type-check without emitting. |
| `pnpm test` | Run the Vitest suite. |

## Deploy

The bot is one long-running process with Previews held in memory, so:

- **Run exactly one instance.** Telegram long polling refuses a second poller, and a second instance would not see the first instance's Previews.
- **Never deploy to a serverless host.** Cold starts, several instances and suspended processes all break Previews.

Build the image and run the container:

```bash
docker build -t catat-transaksi .

docker run -d --name catat-transaksi \
  --restart unless-stopped \
  --env-file .env \
  catat-transaksi
```

The container runs `node dist/index.js` and reads its configuration from the environment, so pass the same variables as `.env` (see the table in [Setup](#setup)). Never run two containers from the same bot token.

## Configuration

Behavior comes from `src/config/`, the single source of truth used by the parser, the Preview and the sheet row:

- `transactions.ts` — Transaction types, keywords and field order
- `accounts.ts` — the Outlet's Accounts and their aliases (including Cash)
- `destinations.ts` — the closed list of Destinations
- `sheets.ts` — the sheet name and column order
- `admins.ts` — the Admin allowlist

## Notes

- **Run exactly one instance.** Telegram long polling refuses a second poller, and Previews are serialized by processing one update at a time.
- **Previews live in memory.** They are lost on restart; the sheet is the only store.
- Do not deploy to a serverless host.
