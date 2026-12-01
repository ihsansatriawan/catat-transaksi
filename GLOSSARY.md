# Catat Transaksi

A Telegram bot that records a BRILink **Outlet**'s money movements into Google Sheets, replacing the paper book.

## Language

### People and places

**Outlet**:
The BRILink agent business whose money movements the bot records. Each future cabang is its own Outlet.
_Avoid_: branch (clashes with a bank's kantor cabang), agen, toko

**Admin**:
A person on the allowlist who sends **Transaction** messages to the bot on behalf of the **Outlet**. All Admins have the same rights.
_Avoid_: user, operator, owner

**Channel**:
A chat app through which an **Admin** talks to the bot: Telegram now, WhatsApp later.
_Avoid_: platform, provider (and never for an e-wallet, which is a **Destination**)

**Customer**:
A person served by the **Outlet** (nasabah), who hands over or receives the money of a **Customer Transaction**.
_Avoid_: client, user

### Money

**Account**:
A bank account of the **Outlet**, or its **Cash**, through which it moves money.
_Avoid_: source, akun (for anything the Outlet does not own)

**Cash**:
The physical money in the **Outlet**'s drawer, treated as one of its **Accounts**.
_Avoid_: kas, tunai, laci

**Destination**:
Where the money of a **Transaction** is sent: a bank or e-wallet outside the **Outlet**, or, in an **Internal Transfer**, another **Account** of the Outlet.
_Avoid_: target, channel, tujuan

**Amount**:
The principal value of a **Transaction** in whole rupiah, excluding the **Fee**.
_Avoid_: nominal, total

**Fee**:
What the **Customer** pays the **Outlet** for a **Customer Transaction**, in whole rupiah. It is the gross charge, not the Outlet's profit, and excludes any cost the bank charges the Outlet.
_Avoid_: biaya admin, admin fee, profit

### Transactions

**Transaction**:
One money movement of the **Outlet**, recorded from exactly one **Admin** message.
_Avoid_: entry, record, row

**Customer Transaction**:
A **Transaction** done for a **Customer**, which always carries a **Fee** (possibly zero) and always goes through a bank **Account**, never **Cash**: a **Transfer**, **Deposit**, **Withdrawal** or **Top-up**.

**Transfer**:
A **Customer Transaction** where the Customer hands over cash and the **Outlet** sends the **Amount** from an **Account** to someone else's account at a **Destination**.

**Deposit**:
A **Customer Transaction** like a **Transfer**, except the receiving account at the **Destination** belongs to the Customer themself.
_Avoid_: setor tunai

**Withdrawal**:
A **Customer Transaction** where the Customer's money enters an **Account** and the **Outlet** hands the Customer the **Amount** in cash.
_Avoid_: tarik tunai

**Top-up**:
A **Customer Transaction** where the Customer hands over cash and the **Outlet** loads the **Amount** from an **Account** into an e-wallet **Destination**.

**Internal Transfer**:
A **Transaction** that moves the **Amount** from one **Account** of the **Outlet** to a different one. It has no **Fee**.
_Avoid_: mutasi

**Inflow**:
A **Transaction** where money enters an **Account** from outside the **Outlet** and not from a **Customer**, such as added capital. It has no **Fee**.
_Avoid_: cash in, modal

**Outflow**:
A **Transaction** where money leaves an **Account** for something other than a **Customer**, such as an operating expense or money the owner takes. It has no **Fee**.
_Avoid_: cash out, expense

### Recording

**Preview**:
A **Transaction** read from an **Admin** message, shown to that Admin to save or cancel. Every Transaction passes through a Preview: it is recorded only after that Admin saves it, and expires if they do not.
_Avoid_: draft, pending transaction

**Sensitive Input**:
A message containing a PIN, OTP, password, card verification code, or a long number such as an account, card or phone number. It is never recorded or forwarded.
