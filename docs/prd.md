# PRD — BRILink Transaction Bot (MVP)

Istilah domain mengikuti `GLOSSARY.md`. Keputusan arsitektur tercatat di `docs/adr/`.

## 1. Background & Goal

Admin BRILink menggunakan berbagai aplikasi perbankan, mencatat transaksi di buku, lalu merekapnya ke Google Sheets pada akhir sesi.

MVP menggantikan pencatatan buku dengan Telegram Bot. Satu bot melayani satu **Outlet** dan mencatat setiap **Transaction** ke satu Google Sheet `Transactions`. Setiap pesan dibaca (rule-based, lalu LLM jika perlu), ditampilkan sebagai **Preview**, dan baru disimpan setelah **Admin** pengirim menekan Simpan.

Di luar MVP: beberapa Outlet (cabang) dengan penandaan Outlet per Admin.

## 2. User Flow

1. Admin mengirim pesan teks ke Telegram Bot di private chat.
2. Authorization (`admins.ts`) dan input guard memeriksa pengirim dan isi pesan.
3. Rule-based parser mengekstrak data, lalu shared validator memeriksanya.
4. Jika parsing atau validasi gagal dan LLM aktif, LLM menerima pesan asli beserta validation errors. Hasilnya diperiksa oleh validator yang sama.
5. Jika valid (dari rule-based maupun LLM), bot menampilkan **Preview** dengan tombol **Simpan** dan **Batal**. Setiap Transaction melewati Preview, termasuk yang dari rule-based. Tidak ada yang tersimpan sebelum Admin menekan Simpan. Preview kedaluwarsa setelah 5 menit (default, bisa diatur). Beberapa Preview boleh menunggu sekaligus, masing-masing dengan tombolnya sendiri.
6. Simpan: bot menyimpan ke Google Sheets (lihat section 4 dan 5 untuk idempotency). Pesan Preview lalu diedit ke status akhir (**Tersimpan**, **Dibatalkan**, **Kedaluwarsa**, atau **BELUM tersimpan**) dan tombolnya dihapus. Kedaluwarsa dideteksi saat tombol ditekan, bukan dengan timer.
7. Jika hasil LLM tidak valid atau LLM gagal, bot membalas dengan alasannya dan meminta Admin memperbaiki serta mengirim ulang pesan.
8. Bot hanya menulis "Tersimpan" setelah penyimpanan terkonfirmasi.

Contoh ringkasan setelah tersimpan:

```
✅ Tersimpan
TRANSFER · BRI → BCA
Amount Rp500.000 · Fee Rp5.000
Note: -
```

Aturan tambahan:
- Jika LLM nonaktif, kegagalan rule-based langsung menjadi balasan error.
- Kegagalan penyimpanan, command bot, dan akses tidak sah tidak pernah memicu LLM.
- Pesan yang diedit tidak diproses. Bot membalas "edit tidak didukung, kirim pesan baru".
- Koreksi transaksi yang sudah tersimpan dilakukan manual di Google Sheets.
- Pesan non-teks (foto, stiker, voice note) dibalas "hanya pesan teks".
- `/start` sama dengan `/help`. `/help` dibentuk dari config transaksi yang sama dengan parser.
- Balasan bot memakai bahasa Indonesia dan menyebut field mana yang salah.

## 3. Transaction Formats

Format pesan tidak case-sensitive.

| Type | Format | Contoh |
|---|---|---|
| TRANSFER | `trf <account> <destination> <amount> <fee> [note]` | `trf bri bca 500rb 5rb` |
| DEPOSIT | `setor <account> <destination> <amount> <fee> [note]` | `setor bri bca 2jt 10rb` |
| WITHDRAWAL | `tarik <account> <amount> <fee> [note]` | `tarik bri 1jt 10rb` |
| TOPUP | `topup <account> <destination> <amount> <fee> [note]` | `topup bri dana 100rb 2rb` |
| INFLOW | `masuk <account> <amount> <note>` | `masuk kas 500rb tambahan modal`, `masuk bri 10jt tambah saldo` |
| OUTFLOW | `keluar <account> <amount> <note>` | `keluar kas 20rb beli plastik` |
| INTERNAL_TRANSFER | `mutasi <account> <account> <amount> [note]` | `mutasi bri kas 5jt` |

Makna tiap type:
- **Transfer**: nasabah menyerahkan uang tunai. Outlet mengirim Amount dari **Account** bank miliknya ke rekening orang lain di **Destination** bank.
- **Deposit**: sama seperti Transfer, tetapi rekening penerima di **Destination** milik nasabah sendiri.
- **Withdrawal**: uang nasabah masuk ke Account bank Outlet yang disebut di pesan (Account ini menerima). Outlet menyerahkan uang tunai ke nasabah.
- **Top-up**: nasabah menyerahkan uang tunai. Outlet mengisi Amount dari Account bank miliknya ke **Destination** e-wallet.
- **Inflow**: uang masuk ke Account dari luar Outlet, bukan dari nasabah (modal, tambahan saldo).
- **Outflow**: uang keluar dari Account, bukan untuk nasabah (biaya operasional, uang yang diambil pemilik).
- **Internal Transfer**: memindahkan Amount antar dua Account berbeda milik Outlet, termasuk **Cash**.

### Aturan nominal dan fee
- **Amount** adalah pokok transaksi dalam rupiah bulat, tidak termasuk **Fee**.
- **Fee** adalah total yang dibayar nasabah ke Outlet, bukan keuntungan. Biaya bank yang ditanggung Outlet (misalnya BI-FAST) tidak dicatat.
- Contoh: nasabah menyerahkan Rp505.000 untuk transfer Rp500.000, maka Amount `500000`, Fee `5000`.
- Fee wajib untuk TRANSFER, DEPOSIT, WITHDRAWAL, dan TOPUP. Nilai `0` harus ditulis eksplisit. INFLOW, OUTFLOW, dan INTERNAL_TRANSFER tidak punya Fee.
- **Note** adalah teks bebas setelah field terakhir. Wajib untuk INFLOW dan OUTFLOW, opsional untuk yang lain.
- Format nominal yang diterima parser rule-based: `500000`, `500.000`, `1.500.000`, `500rb`, `500ribu`, `500k`, `1jt`, `1juta`, `1,5jt`, `2,5rb`.
- Titik hanya pemisah ribuan. Koma hanya desimal sebelum satuan.
- Ditolak (dihitung sebagai kegagalan rule-based, lalu ke LLM): `1.5jt`, `1,5` tanpa satuan, `500 rb` (spasi sebelum satuan), dan hasil bukan bilangan bulat seperti `1,2345rb`.

### Aturan pesan
- Satu pesan = tepat satu Transaction. Pesan berisi beberapa transaksi ditolak (rule-based maupun LLM) dan Admin diminta mengirimnya satu per satu.
- Dua pesan identik yang dikirim terpisah adalah dua Transaction. Duplikasi hanya dicegah untuk message ID yang sama.
- Pesan tidak lengkap, misalnya `trf bri bca 500rb`, masuk ke LLM. Jika Fee tetap tidak ada, bot meminta Admin mengirim ulang pesan yang lengkap. Bot tidak menyimpan state percakapan.
- Pesan bebas, misalnya `tadi transfer ke BCA 500 ribu pakai BRI, admin 5 ribu`, masuk ke LLM lalu menjadi Preview.

### Account, Cash, dan Destination (config `accounts.ts`)
- **Account** adalah milik Outlet: rekening bank dan **Cash** (uang fisik di laci). Cash dipanggil dengan alias pesan `kas`, `tunai`, atau `cash`.
- Daftar awal sementara: `bri`, `bca`, `kas`. Perlu divalidasi dengan Admin.
- Dua rekening di bank yang sama memakai alias berbeda, misalnya `bri1` dan `bri2`.
- **Customer Transaction** (TRANSFER, DEPOSIT, WITHDRAWAL, TOPUP) hanya boleh memakai rekening bank, tidak boleh Cash. Cash hanya muncul di INFLOW, OUTFLOW, dan INTERNAL_TRANSFER.
- **Destination** adalah daftar tertutup di config, dengan `kind`:
  - `bank`: hanya untuk TRANSFER dan DEPOSIT. Awal: BRI, BCA, Mandiri, BNI, BSI, BTN, CIMB, Permata, Danamon, Jago, SeaBank, blu.
  - `e-wallet`: hanya untuk TOPUP. Awal: DANA, OVO, GoPay, ShopeePay, LinkAja.
- Destination yang tidak dikenal dianggap tidak valid.
- Pada INTERNAL_TRANSFER, Destination adalah Account lain milik Outlet dan harus berbeda dari Account asal.

## 4. Google Sheets

Gunakan satu sheet: `Transactions`. Satu Transaction valid menghasilkan satu baris.

Kolom, sesuai urutan:

`ID | Timestamp | Admin | Type | Account | Destination | Amount | Fee | Note | Raw Message | Parser`

| Field | Keterangan |
|---|---|
| ID | `<channel>:<chatId>:<messageId>` dari pesan Admin asal, contoh `telegram:123456789:42`. |
| Timestamp | Waktu Admin **mengirim** pesan (bukan waktu konfirmasi). Format teks `yyyy-MM-dd HH:mm:ss`, zona Asia/Jakarta. |
| Admin | `id` dari `admins.ts`, contoh `budi`. Bukan Telegram user ID. |
| Type | Jenis transaksi. |
| Account | Account Outlet yang mengirim atau menerima, sesuai tabel di bawah. |
| Destination | Tujuan sesuai tabel di bawah. |
| Amount | Integer rupiah. |
| Fee | Integer rupiah. Kosong untuk INFLOW, OUTFLOW, dan INTERNAL_TRANSFER. |
| Note | Teks bebas. |
| Raw Message | Pesan asli, disimpan apa adanya. |
| Parser | `RULE_BASED` atau `LLM`. |

Pengisian kolom Account dan Destination:

| Type | Account | Destination |
|---|---|---|
| TRANSFER | rekening bank yang mengirim | bank penerima |
| DEPOSIT | rekening bank yang mengirim | bank nasabah |
| TOPUP | rekening bank yang membayar | e-wallet |
| WITHDRAWAL | rekening bank yang menerima | kosong |
| INTERNAL_TRANSFER | Account asal | Account tujuan |
| INFLOW / OUTFLOW | Account | kosong |

- Field yang tidak relevan dikosongkan.
- Amount dan Fee disimpan sebagai angka. Gunakan input mode RAW agar teks tidak dijalankan sebagai formula.
- Header dibuat manual satu kali (didokumentasikan di README). Saat startup, bot memeriksa header sesuai config kolom. Jika tidak cocok, bot menolak jalan dan menampilkan error yang jelas.

## 5. Functional Requirements

- Bot hanya memproses pesan teks dari Admin yang terdaftar di `admins.ts`, lewat private chat.
- Admin di `admins.ts` = allowlist. Semua Admin punya hak sama. Setiap Admin memiliki `id`, `name`, dan `telegramUserId`, misalnya `{ id: "budi", name: "Budi", telegramUserId: 123456789 }`. Field per Admin seperti `whatsappNumber` dan `outlet` bisa ditambahkan nanti.
- Pengirim yang tidak terdaftar di private chat menerima balasan `Akses ditolak. User ID kamu: <id>` dan tidak ada aksi lain. Di group chat, bot diam.
- Rule-based dan LLM parser memakai common interface dan shared transaction schema.
- Semua hasil parsing divalidasi secara deterministik: type, Account dan Destination (termasuk aturan kind dan larangan Cash di Customer Transaction), field wajib dan opsional, Amount positif, Fee nonnegatif, **Fee lebih kecil dari Amount** (menangkap salah ketik seperti `trf bri bca 500rb 5jt`), dan integer rupiah.
- LLM hanya melakukan structured extraction. LLM tidak punya akses ke Google Sheets dan tidak boleh menebak informasi yang tidak ada di pesan.
- Semua kegagalan parsing atau validasi rule-based diteruskan ke LLM jika LLM aktif, setelah input guard.
- Setiap Transaction (rule-based maupun LLM) harus dikonfirmasi Admin pengirim lewat Preview sebelum disimpan. Preview disimpan di memori dengan TTL (default 5 menit, bisa diatur di `.env`).
- Preview yang dibatalkan, kedaluwarsa, atau invalid tidak disimpan.
- Input guard (**Sensitive Input**) berjalan sebelum parser dan LLM:
  - Terdeteksi jika pesan memuat kata utuh (case-insensitive) `pin`, `otp`, `password`, `sandi`, `cvv`, atau `kode verifikasi`. Kata seperti `pinjaman` tidak diblokir.
  - Terdeteksi juga jika ada deret ≥ 10 digit (nomor rekening, kartu, atau telepon). Nominal seperti `500000` tetap lolos.
  - Pesan yang ditolak tidak disimpan dan tidak dikirim ke LLM. Bot membalas `Pesan berisi data sensitif, kirim ulang tanpa PIN/OTP/nomor rekening.` Bot tidak menghapus pesan dari chat.
  - Nama nasabah tidak dideteksi. Raw Message disimpan apa adanya.
  - Log tidak pernah memuat isi pesan yang ditolak.
- Idempotency: sebelum setiap append, bot memeriksa apakah Transaction ID sudah ada di sheet. Jika penyimpanan gagal atau hasilnya tidak pasti, bot mencoba ulang otomatis hingga 3 kali, dan setiap percobaan memeriksa ID dulu. Retry buta tidak dilakukan.
- Jika tetap gagal, bot membalas **BELUM tersimpan** dengan tombol **Coba lagi**. Tombol ini memakai ID yang sama dan berlaku selama masih dalam TTL.
- Tombol pada Preview yang sudah tidak dipegang bot (setelah restart atau TTL habis) dicek dulu ke Google Sheets dengan Transaction ID-nya:
  - Jika ada: bot membalas `✅ Sudah tersimpan`.
  - Jika tidak ada: bot membalas `⌛ Preview kedaluwarsa, kirim ulang pesannya`.
- Penyimpanan diserialisasi karena update diproses satu per satu (lihat section 6).
- Command `/help` menampilkan format dari config yang sama dengan parser.

## 6. Technical Approach

**Stack:** Node.js, TypeScript, grammY (Telegram), Google Sheets API, Zod, Vitest, LLM lewat OpenRouter (API kompatibel OpenAI).

```text
Channel adapter (Telegram/grammY, long polling)
  → Authorization (admins.ts) / Input Guard
  → Rule-Based Parser → Shared Validator
      ├─ Valid → Preview (Simpan/Batal) → Google Sheets
      └─ Invalid → LLM Parser → Shared Validator
                     ├─ Valid → Preview (Simpan/Batal) → Google Sheets
                     └─ Invalid → Error Response
```

**Channel adapters (lihat ADR 0001):**
- Core (input guard, parser, validator, Preview, penyimpanan) tidak mengenal Telegram.
- Input masuk ke core sebagai pesan netral `{ channel, chatId, messageId, senderId, text, sentAt }`, atau sebagai aksi tombol (Simpan, Batal, Coba lagi) beserta ID Preview-nya.
- Output dari core: kirim teks, tampilkan Preview dengan tombol, dan tampilkan hasil Preview. Telegram mengedit pesan Preview. Channel yang tidak bisa mengedit mengirim pesan baru.
- WhatsApp nanti cukup satu adapter baru. WhatsApp Cloud API memakai webhook sendiri.

**Deployment (lihat ADR 0002):**
- Tepat satu proses yang berjalan terus, satu instance, bukan serverless (misalnya VPS kecil dengan Docker).
- Telegram memakai long polling lewat `bot.start()` grammY. Update diproses satu per satu, sehingga penyimpanan terserialisasi tanpa queue sendiri. Tidak perlu URL publik.
- Telegram menolak poller kedua, sehingga satu instance terjaga.
- Tidak ada database tambahan. Google Sheets adalah satu-satunya penyimpanan.
- Preview hidup di memori dan hilang saat restart.
- Webhook untuk Telegram tidak dipakai. Alasannya: grammY menutup request webhook setelah 10 detik, lalu Telegram mengirim ulang update. Pemanggilan LLM yang lambat akan memerlukan queue sendiri di memori, dan queue itu kehilangan update yang sudah di-ack saat crash.

**LLM:**
- Satu client OpenAI-compatible. Tidak ada abstraksi multi-provider.
- `.env`: `LLM_ENABLED`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_TIMEOUT_MS`.
- Request memakai `response_format: json_schema` (strict), `provider.require_parameters: true`, dan `provider.data_collection: "deny"` di OpenRouter.
- Model yang dipilih harus mendukung `structured_outputs` di OpenRouter.
- Zod validator tetap menjadi pemeriksaan akhir, karena kepatuhan schema tidak dijamin di setiap provider.

**Configuration-driven:** definisi transaksi adalah single source of truth untuk rule-based parser, LLM prompt dan schema, validator, dan `/help`.

- `transactions.ts`: type, keyword dan alias, urutan dan tipe field, required dan optional field, aturan fee.
- `accounts.ts`: Account (termasuk Cash) dengan alias, dan Destination dengan `kind` dan alias.
- `amounts.ts`: aturan nominal dan satuan.
- `sheets.ts`: nama sheet dan column mapping.
- `admins.ts`: daftar Admin (allowlist).
- `.env`: Telegram bot token, Google credentials dan spreadsheet ID, pengaturan LLM di atas, dan TTL Preview.

Penambahan type transaksi dengan tipe field yang sudah didukung cukup lewat config. Parser, validator, Preview, dan Google Sheets repository dipisahkan agar mudah diuji.

## 7. Acceptance Criteria

- [ ] Pesan standar yang valid menghasilkan Preview tanpa LLM call, dan hanya tersimpan setelah Simpan.
- [ ] Setiap kegagalan parsing atau validasi rule-based memicu LLM fallback jika LLM aktif dan input guard lolos.
- [ ] Setiap Transaction (rule-based maupun LLM) hanya tersimpan setelah Admin pengirim menekan Simpan.
- [ ] Informasi tidak lengkap, Amount tidak valid, LLM gagal, Batal, dan Preview kedaluwarsa tidak menghasilkan baris.
- [ ] Amount dan Fee tersimpan sebagai integer rupiah.
- [ ] Mengirim ulang pesan yang sama, konfirmasi yang sama, atau menekan tombol berulang kali tidak pernah membuat baris duplikat.
- [ ] Bot tidak pernah mengklaim tersimpan ketika penyimpanan gagal atau belum terverifikasi.
- [ ] Tombol pada Preview yang tidak dikenal dijawab jujur setelah pengecekan ke sheet.
- [ ] Sensitive Input tidak pernah tersimpan atau dikirim ke LLM.
- [ ] LLM bisa dinonaktifkan tanpa mengganggu rule-based flow.
- [ ] Format, Account, Destination, Admin, dan column mapping bisa diubah lewat config.
- [ ] Bot menolak jalan jika header sheet tidak cocok dengan config.
- [ ] Automated tests mencakup parser, validator, routing, Preview dan konfirmasi, input guard, serta persistence dan idempotency.

## 8. Out of Scope

Ledger, balance tracking, rekonsiliasi, session management, koreksi transaksi lewat bot (dilakukan manual di Sheets), dashboard, WhatsApp (direncanakan sebagai Channel adapter), multiple Outlet (direncanakan lewat penandaan Outlet per Admin), OCR, voice note, database tambahan, dan eksekusi transaksi perbankan.

## 9. Assumptions

- Format transaksi, daftar Account, dan daftar Destination bersifat sementara sampai divalidasi dengan Admin.
- LLM lewat OpenRouter. Model dipilih di `.env` dan harus mendukung structured outputs.
- Bot hanya mencatat Transaction. Bot tidak memverifikasi keberhasilan transaksi di bank.
- Selama pilot, buku tetap dipakai sebagai pembanding sampai pencatatan terbukti andal.
