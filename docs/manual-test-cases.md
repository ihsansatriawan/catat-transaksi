# Manual Test Cases — Bot Transaksi BRILink

Dokumen ini berisi semua kasus uji manual untuk bot Telegram pencatat Transaksi Outlet (PR #11, branch `integration/mvp`). Setiap kasus dijalankan langsung di Telegram oleh owner, lalu hasilnya dicentang di kolom **Status** (✅ lulus / ❌ gagal) dan **Catatan**.

Istilah mengikuti `GLOSSARY.md`: **Admin**, **Transaction**, **Preview**, **Account**, **Cash**, **Destination**, **Amount**, **Fee**, **Note**, **Sensitive Input**.

Teks balasan bot dikutip persis dari kode (`src/core/core.ts`, `src/core/format.ts`). Untuk kasus LLM, keluaran model bisa bervariasi — yang diperiksa adalah **invariant**-nya: Type, Account, Destination, Amount dan Fee harus sesuai pesan; Fee tidak boleh dikarang; tidak ada yang tersimpan tanpa menekan **Simpan**.

## Persiapan

1. **Spreadsheet uji.** Buat spreadsheet khusus uji (jangan pakai data produksi). Buat tab bernama `Transactions`, isi baris 1 (kolom A–K) persis:

   ```text
   ID | Timestamp | Admin | Type | Account | Destination | Amount | Fee | Note | Raw Message | Parser
   ```

   Bagikan spreadsheet ke email service account (`GOOGLE_SERVICE_ACCOUNT_EMAIL`) sebagai **Editor**. Isi `SPREADSHEET_ID` di `.env` dengan ID spreadsheet uji. **Hapus semua baris hasil uji setelah selesai.**

2. **`.env`** (salin dari `.env.example`). Variabel yang wajib diisi: `TELEGRAM_BOT_TOKEN`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `SPREADSHEET_ID`. Pengaturan per bagian:

   | Bagian | `LLM_ENABLED` | `PREVIEW_TTL_MS` | Keterangan |
   | --- | --- | --- | --- |
   | TC-01 – TC-85 (non-LLM) | `false` | `60000` (1 menit) | TTL kecil dipakai untuk kasus kedaluwarsa; balasan validasi deterministik hanya saat LLM mati |
   | TC-86 – TC-101 (LLM) | `true` | `300000` (default) | Isi juga `LLM_API_KEY` dan `LLM_MODEL` (model harus mendukung structured outputs di OpenRouter) |

   Untuk kasus kegagalan LLM: `LLM_TIMEOUT_MS=1` (TC-100), kunci salah (TC-99), lalu kembalikan ke `30000` / kunci asli.

3. **Restart bot setelah mengubah `.env` atau `src/config/admins.ts`** — konfigurasi hanya dibaca saat proses start: hentikan proses (Ctrl+C), lalu `pnpm start` lagi. Jangan pernah menjalankan dua instance dengan token yang sama (long polling menolak poller kedua).

4. **Admin allowlist.** Pastikan `telegramUserId` kamu terdaftar di `src/config/admins.ts` (cek ID lewat [@userinfobot](https://t.me/userinfobot)). Kolom **Admin** di Sheets berisi `id` dari konfigurasi (saat ini `ihsan`).

5. **Akun Telegram kedua** (belum terdaftar di allowlist) untuk kasus kontrol akses dan Sensitive Input. Untuk TC-77 varian (b), daftarkan sementara akun kedua sebagai Admin kedua di `src/config/admins.ts`, restart, dan hapus lagi setelah selesai.

6. **Cara membaca hasil:**
   - Preview selalu 3 baris: `<TYPE> · <Account> → <Destination>` (tanpa `→` bila tidak ada Destination), `Amount Rp… · Fee Rp…` (Fee `-` bila tidak ada), `Note: …` (`-` bila tidak ada). Tombol: **Simpan** / **Batal**.
   - Setelah tombol ditekan, pesan Preview **diedit** menjadi status akhirnya dan tombolnya hilang (kecuali `BELUM tersimpan` yang menyisakan tombol **Coba lagi**).
   - Kolom **ID** = `telegram:<chatId>:<messageId>` pesan asli; **Timestamp** = waktu pesan **dikirim** (bukan waktu Simpan), format `yyyy-MM-dd HH:mm:ss` zona Asia/Jakarta; **Parser** = `RULE_BASED` atau `LLM`.
   - Activity panggilan LLM bisa dilihat di halaman **Activity** akun OpenRouter (openrouter.ai).

> Catatan: bot yang sedang berjalan dari checkout ini tidak boleh di-start/stop oleh penulis dokumen; semua langkah restart di bawah dilakukan oleh owner saat menguji.

## 1. Jenis Transaksi dan kolom Sheets (TC-01 – TC-15)

Kondisi: `LLM_ENABLED=false`, akun Admin terdaftar, chat pribadi. Untuk semua kasus: kirim pesan → cocokkan Preview → tekan **Simpan** → cocokkan baris baru di Sheets. Alias yang tersedia: kata kunci `trf/setor/tarik/topup/masuk/keluar/mutasi` plus alias `transfer/deposit/withdrawal/top-up/inflow/outflow/internal`; alias Cash: `kas`, `tunai`, `cash`. Semua cocok tanpa memandang huruf besar/kecil.

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-01 | TRANSFER standar + format baris lengkap | Bot jalan, sheet uji kosong | Kirim `trf bri bca 500rb 5rb`; tunggu ±1 menit; tekan **Simpan** | Preview: `TRANSFER · BRI → BCA`<br>`Amount Rp500.000 · Fee Rp5.000`<br>`Note: -`<br>Setelah Simpan pesan berubah jadi `✅ Tersimpan` + teks Preview, tombol hilang | 1 baris: Type `TRANSFER`, Account `BRI`, Destination `BCA`, Amount `500000` (angka), Fee `5000` (angka), Note kosong, Parser `RULE_BASED`, Admin `ihsan`, ID `telegram:<chatId>:<messageId>`, Raw Message = teks asli, Timestamp = waktu **kirim** (Asia/Jakarta), bukan waktu Simpan | | |
| TC-02 | DEPOSIT | Seperti TC-01 | Kirim `setor bri bca 2jt 10rb` → Simpan | Preview: `DEPOSIT · BRI → BCA`<br>`Amount Rp2.000.000 · Fee Rp10.000`<br>`Note: -` → `✅ Tersimpan` | Type `DEPOSIT`, Account `BRI`, Destination `BCA`, Amount `2000000`, Fee `10000` | | |
| TC-03 | WITHDRAWAL, Destination kosong | Seperti TC-01 | Kirim `tarik bri 1jt 10rb` → Simpan | Preview: `WITHDRAWAL · BRI` (tanpa panah)<br>`Amount Rp1.000.000 · Fee Rp10.000`<br>`Note: -` → `✅ Tersimpan` | Type `WITHDRAWAL`, Account `BRI` (Account penerima uang), **Destination kosong**, Amount `1000000`, Fee `10000` | | |
| TC-04 | TOPUP ke e-wallet | Seperti TC-01 | Kirim `topup bri dana 100rb 2rb` → Simpan | Preview: `TOPUP · BRI → DANA`<br>`Amount Rp100.000 · Fee Rp2.000`<br>`Note: -` → `✅ Tersimpan` | Type `TOPUP`, Account `BRI`, Destination `DANA`, Amount `100000`, Fee `2000` | | |
| TC-05 | INFLOW ke Cash, Fee kosong | Seperti TC-01 | Kirim `masuk kas 500rb tambahan modal` → Simpan | Preview: `INFLOW · Cash`<br>`Amount Rp500.000 · Fee -`<br>`Note: tambahan modal` → `✅ Tersimpan` | Type `INFLOW`, Account `Cash`, Destination kosong, Amount `500000`, **Fee kosong**, Note `tambahan modal` | | |
| TC-06 | INFLOW ke Account bank | Seperti TC-01 | Kirim `masuk bri 10jt tambah saldo` → Simpan | Preview: `INFLOW · BRI`<br>`Amount Rp10.000.000 · Fee -`<br>`Note: tambah saldo` → `✅ Tersimpan` | Type `INFLOW`, Account `BRI`, Amount `10000000`, Fee kosong | | |
| TC-07 | OUTFLOW dari Cash | Seperti TC-01 | Kirim `keluar kas 20rb beli plastik` → Simpan | Preview: `OUTFLOW · Cash`<br>`Amount Rp20.000 · Fee -`<br>`Note: beli plastik` → `✅ Tersimpan` | Type `OUTFLOW`, Account `Cash`, Destination kosong, Amount `20000`, Fee kosong, Note `beli plastik` | | |
| TC-08 | INTERNAL_TRANSFER, Fee kosong | Seperti TC-01 | Kirim `mutasi bri kas 5jt` → Simpan | Preview: `INTERNAL_TRANSFER · BRI → Cash`<br>`Amount Rp5.000.000 · Fee -`<br>`Note: -` → `✅ Tersimpan` | Type `INTERNAL_TRANSFER`, Account `BRI`, Destination `Cash`, Amount `5000000`, **Fee kosong** | | |
| TC-09 | Huruf besar semua | Seperti TC-01 | Kirim `TRF BRI BCA 500rb 5rb` → Simpan | Preview sama persis dengan TC-01 (`TRANSFER · BRI → BCA`, `Amount Rp500.000 · Fee Rp5.000`) → `✅ Tersimpan` | Baris sama dengan TC-01 | | |
| TC-10 | Alias kata kunci | Seperti TC-01 | Kirim `transfer bri bca 500rb 5rb` → Simpan; lalu `top-up bri dana 100rb 2rb` → Simpan | Preview pertama `TRANSFER · BRI → BCA`; kedua `TOPUP · BRI → DANA` (alias `transfer` dan `top-up` dikenali) | Type `TRANSFER` dan `TOPUP`, Parser `RULE_BASED` | | |
| TC-11 | Alias Cash (`tunai`) | Seperti TC-01 | Kirim `mutasi bri tunai 5jt` → Simpan | Preview: `INTERNAL_TRANSFER · BRI → Cash`<br>`Amount Rp5.000.000 · Fee -` → `✅ Tersimpan` | Account `BRI`, Destination `Cash` | | |
| TC-12 | Note bebas setelah field terakhir | Seperti TC-01 | Kirim `trf bri bca 500rb 5rb titipan bu ani` → Simpan | Preview baris 3: `Note: titipan bu ani` → `✅ Tersimpan` | Note `titipan bu ani`; Amount/Fee tidak berubah | | |
| TC-13 | Fee nol eksplisit | Seperti TC-01 | Kirim `trf bri bca 500rb 0` → Simpan | Preview: `Amount Rp500.000 · Fee Rp0` → `✅ Tersimpan` | Fee berisi angka `0` (bukan sel kosong) | | |
| TC-14 | Dua pesan identik = dua Transaksi | Seperti TC-01 | Kirim `trf bri bca 100rb 1rb` **dua kali** sebagai dua pesan terpisah; Simpan keduanya | Dua Preview terpisah, masing-masing dengan tombol sendiri; keduanya `✅ Tersimpan` | **2 baris**, Amount `100000` Fee `1000`, ID berbeda (messageId berbeda) | | |
| TC-15 | Note diawali `=` tidak jadi formula | Seperti TC-01 | Kirim `trf bri bca 500rb 5rb =SUM(A1:A2)` → Simpan | Preview: `Note: =SUM(A1:A2)` → `✅ Tersimpan` | Sel Note berisi teks literal `=SUM(A1:A2)`, **bukan** hasil formula (append memakai opsi RAW) | | |

## 2. Bentuk Amount (TC-16 – TC-31)

Kondisi: **`LLM_ENABLED=false` wajib** (dengan LLM menyala, pesan yang gagal bisa "diselamatkan" LLM sehingga balasan tidak deterministik). Bentuk yang diterima berlaku untuk Amount **dan** Fee.

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-16 | Amount digit polos | LLM mati | Kirim `trf bri bca 500000 0` | Preview dengan `Amount Rp500.000 · Fee Rp0` | (Opsional Simpan) Amount `500000` | | |
| TC-17 | Amount titik ribuan | LLM mati | Kirim `trf bri bca 500.000 0` | Preview dengan `Amount Rp500.000 · Fee Rp0` | Amount `500000` | | |
| TC-18 | Amount jutaan bertitik | LLM mati | Kirim `trf bri bca 1.500.000 0` | Preview dengan `Amount Rp1.500.000 · Fee Rp0` | Amount `1500000` | | |
| TC-19 | Amount `rb` | LLM mati | Kirim `trf bri bca 500rb 0` | Preview dengan `Amount Rp500.000 · Fee Rp0` | Amount `500000` | | |
| TC-20 | Amount `ribu` | LLM mati | Kirim `trf bri bca 500ribu 0` | Preview dengan `Amount Rp500.000 · Fee Rp0` | Amount `500000` | | |
| TC-21 | Amount `k` | LLM mati | Kirim `trf bri bca 500k 0` | Preview dengan `Amount Rp500.000 · Fee Rp0` | Amount `500000` | | |
| TC-22 | Amount `jt` | LLM mati | Kirim `trf bri bca 1jt 0` | Preview dengan `Amount Rp1.000.000 · Fee Rp0` | Amount `1000000` | | |
| TC-23 | Amount `juta` | LLM mati | Kirim `trf bri bca 1juta 0` | Preview dengan `Amount Rp1.000.000 · Fee Rp0` | Amount `1000000` | | |
| TC-24 | Amount desimal `1,5jt` | LLM mati | Kirim `trf bri bca 1,5jt 0` | Preview dengan `Amount Rp1.500.000 · Fee Rp0` | Amount `1500000` | | |
| TC-25 | Amount desimal `2,5rb` | LLM mati | Kirim `trf bri bca 2,5rb 0` | Preview dengan `Amount Rp2.500 · Fee Rp0` | Amount `2500` | | |
| TC-26 | Bentuk yang sama sebagai Fee | LLM mati | Kirim `trf bri bca 5jt 1,5jt`, lalu `trf bri bca 5jt 2,5rb` | Preview pertama `Amount Rp5.000.000 · Fee Rp1.500.000`; kedua `Amount Rp5.000.000 · Fee Rp2.500` | Fee `1500000` / `2500` sebagai angka | | |
| TC-27 | Titik desimal `1.5jt` ditolak | LLM mati | Kirim `trf bri bca 1.5jt 5rb` | `Pesan tidak dikenali. Amount "1.5jt" tidak valid.` — tanpa Preview | Tidak ada baris baru | | |
| TC-28 | Koma tanpa satuan `1,5` ditolak | LLM mati | Kirim `trf bri bca 1,5 5rb` | `Pesan tidak dikenali. Amount "1,5" tidak valid.` — tanpa Preview | Tidak ada baris baru | | |
| TC-29 | Satuan dipisah spasi `500 rb` ditolak | LLM mati | Kirim `trf bri bca 500 rb 5rb` | `Pesan tidak dikenali. Amount "500" diikuti kata satuan "rb". Tulis tanpa spasi (contoh: 500rb), dan Note tidak boleh diawali kata satuan.` — tanpa Preview | Tidak ada baris baru | | |
| TC-30 | Bukan rupiah bulat `1,2345rb` ditolak | LLM mati | Kirim `trf bri bca 1,2345rb 5rb` | `Pesan tidak dikenali. Amount "1,2345rb" tidak valid.` (hasilnya 1234,5 — bukan bulat) | Tidak ada baris baru | | |
| TC-31 | Satuan spasi pada INFLOW ditolak | LLM mati | Kirim `masuk kas 500 rb tambahan modal` | `Pesan tidak dikenali. Amount "500" diikuti kata satuan "rb". Tulis tanpa spasi (contoh: 500rb), dan Note tidak boleh diawali kata satuan.` — tanpa Preview | Tidak ada baris baru | | |

## 3. Aturan Note (TC-32 – TC-37)

Kondisi: `LLM_ENABLED=false`. Note tidak boleh diawali kata satuan (`rb`, `ribu`, `k`, `jt`, `juta`) — kode memeriksa kata tepat setelah Amount **dan** setelah Fee. Note yang diawali kata kunci Type dianggap Transaksi kedua.

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-32 | Note diawali kata satuan setelah Fee | LLM mati | Kirim `trf bri bca 500rb 5rb ribu titipan` | `Pesan tidak dikenali. Fee "5rb" diikuti kata satuan "ribu". Tulis tanpa spasi (contoh: 5rbribu), dan Note tidak boleh diawali kata satuan.` — tanpa Preview (kesalahan dilaporkan pada token Fee, bukan Note) | Tidak ada baris baru | | |
| TC-33 | Note diawali kata satuan setelah Amount (Type tanpa Fee) | LLM mati | Kirim `masuk kas 500rb jt modal` | `Pesan tidak dikenali. Amount "500rb" diikuti kata satuan "jt". Tulis tanpa spasi (contoh: 500rbjt), dan Note tidak boleh diawali kata satuan.` — tanpa Preview | Tidak ada baris baru | | |
| TC-34 | Note diawali kata kunci Type (`trf`) | LLM mati | Kirim `trf bri bca 500rb 5rb trf bri bni 100rb 2rb` | `Pesan tidak dikenali. Kirim satu transaksi per pesan.` | Tidak ada baris baru | | |
| TC-35 | Note diawali kata kunci Type (`mutasi`) | LLM mati | Kirim `keluar kas 20rb mutasi bri kas 5jt` | `Pesan tidak dikenali. Kirim satu transaksi per pesan.` | Tidak ada baris baru | | |
| TC-36 | Kata kunci Type di tengah Note diterima | LLM mati | Kirim `keluar kas 20rb uang masuk` → Simpan | Preview `OUTFLOW · Cash`, `Amount Rp20.000 · Fee -`, `Note: uang masuk` → `✅ Tersimpan` | Note `uang masuk` | | |
| TC-37 | Pesan dua baris ditolak | LLM mati | Kirim satu pesan dua baris (Shift+Enter):<br>`trf bri bca 500rb 5rb`<br>`trf bri bca 100rb 5rb` | `Pesan tidak dikenali. Kirim satu transaksi per pesan.` | Tidak ada baris baru | | |

## 4. Aturan validasi (TC-38 – TC-55)

Kondisi: **`LLM_ENABLED=false` wajib**. Semua balasan diawali `Pesan tidak dikenali. ` diikuti pesan kesalahan; beberapa kesalahan bisa muncul sekaligus dalam satu balasan. Tidak ada Preview dan tidak ada baris untuk semua kasus di bagian ini.

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-38 | Fee hilang pada TRANSFER | LLM mati | Kirim `trf bri bca 500rb` | `Pesan tidak dikenali. Field fee belum diisi.` | Tidak ada baris baru | | |
| TC-39 | Fee hilang pada DEPOSIT / WITHDRAWAL / TOPUP | LLM mati | Kirim `setor bri bca 2jt`, lalu `tarik bri 1jt`, lalu `topup bri dana 100rb` | Ketiganya: `Pesan tidak dikenali. Field fee belum diisi.` | Tidak ada baris baru | | |
| TC-40 | Fee lebih besar dari Amount | LLM mati | Kirim `trf bri bca 500rb 5jt` | `Pesan tidak dikenali. Fee harus lebih kecil dari Amount.` | Tidak ada baris baru | | |
| TC-41 | Fee sama dengan Amount | LLM mati | Kirim `trf bri bca 500rb 500rb` | `Pesan tidak dikenali. Fee harus lebih kecil dari Amount.` | Tidak ada baris baru | | |
| TC-42 | Amount nol | LLM mati | Kirim `trf bri bca 0 5rb` | `Pesan tidak dikenali. Amount harus bilangan bulat positif.` | Tidak ada baris baru | | |
| TC-43 | Amount nol dengan satuan | LLM mati | Kirim `trf bri bca 0rb 5rb` | `Pesan tidak dikenali. Amount harus bilangan bulat positif.` | Tidak ada baris baru | | |
| TC-44 | Cash sebagai Account Customer Transaction | LLM mati | Kirim `trf kas bca 500rb 5rb` | `Pesan tidak dikenali. Account harus berupa bank, bukan Cash.` | Tidak ada baris baru | | |
| TC-45 | Cash pada WITHDRAWAL | LLM mati | Kirim `tarik kas 1jt 10rb` | `Pesan tidak dikenali. Account harus berupa bank, bukan Cash.` | Tidak ada baris baru | | |
| TC-46 | Account tak dikenal disebut namanya | LLM mati | Kirim `trf xyz bca 500rb 5rb` | `Pesan tidak dikenali. Account "xyz" tidak dikenal.` | Tidak ada baris baru | | |
| TC-47 | Destination tak dikenal disebut namanya | LLM mati | Kirim `trf bri xyz 500rb 5rb` | `Pesan tidak dikenali. Destination "xyz" tidak dikenal.` | Tidak ada baris baru | | |
| TC-48 | E-wallet pada TRANSFER | LLM mati | Kirim `trf bri dana 500rb 5rb` | `Pesan tidak dikenali. Destination "dana" harus berupa bank.` | Tidak ada baris baru | | |
| TC-49 | Bank pada TOPUP | LLM mati | Kirim `topup bri bca 100rb 2rb` | `Pesan tidak dikenali. Destination "bca" harus berupa ewallet.` | Tidak ada baris baru | | |
| TC-50 | INTERNAL_TRANSFER Account sama | LLM mati | Kirim `mutasi bri bri 5jt` | `Pesan tidak dikenali. Account sumber dan tujuan tidak boleh sama.` | Tidak ada baris baru | | |
| TC-51 | Note wajib pada INFLOW | LLM mati | Kirim `masuk kas 500rb` | `Pesan tidak dikenali. Note wajib diisi.` | Tidak ada baris baru | | |
| TC-52 | Note wajib pada OUTFLOW | LLM mati | Kirim `keluar kas 20rb` | `Pesan tidak dikenali. Note wajib diisi.` | Tidak ada baris baru | | |
| TC-53 | Beberapa kesalahan dalam satu balasan | LLM mati | Kirim `trf kas dana 500rb` | `Pesan tidak dikenali. Field fee belum diisi. Account harus berupa bank, bukan Cash. Destination "dana" harus berupa bank.` (ketiga kesalahan sekaligus) | Tidak ada baris baru | | |
| TC-54 | Kata kunci tak dikenal | LLM mati | Kirim `halo apa kabar` | `Pesan tidak dikenali. Jenis transaksi "halo" tidak dikenal.` | Tidak ada baris baru | | |
| TC-55 | Fee negatif ditolak parser | LLM mati | Kirim `trf bri bca 500rb -5` | `Pesan tidak dikenali. Fee "-5" tidak valid.` | Tidak ada baris baru | | |

## 5. `/help` dan `/start` (TC-56 – TC-58)

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-56 | `/help` daftar format | Bot jalan | Kirim `/help` | Balasan persis:<br>`Format transaksi yang didukung:`<br>`TRANSFER: trf bri bca 500rb 5rb`<br>`DEPOSIT: setor bri bca 2jt 10rb`<br>`WITHDRAWAL: tarik bri 1jt 10rb`<br>`TOPUP: topup bri dana 100rb 2rb`<br>`INFLOW: masuk kas 500rb tambahan modal`<br>`OUTFLOW: keluar kas 20rb beli plastik`<br>`INTERNAL_TRANSFER: mutasi bri kas 5jt`<br>`Note tidak boleh diawali kata satuan (rb, ribu, k, jt, juta).` | Tidak ada baris baru | | |
| TC-57 | `/start` sama dengan `/help` | Bot jalan | Kirim `/start` | Balasan sama persis dengan TC-56 | Tidak ada baris baru | | |
| TC-58 | `/help` dengan argumen / disebut bot | Bot jalan | Kirim `/help 081234567890`, lalu `/help@<username_bot>` | Keduanya tetap membalas daftar format (help diperiksa **sebelum** guard Sensitive Input); bukan balasan data sensitif | Tidak ada baris baru | | |

## 6. Kontrol akses (TC-59 – TC-65)

Kondisi: siapkan akun Telegram kedua yang **tidak** terdaftar di `src/config/admins.ts`.

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-59 | User tak terdaftar di chat pribadi | Akun kedua belum jadi Admin | Dari akun kedua, kirim `trf bri bca 500rb 5rb` | `Akses ditolak. User ID kamu: <ID akun kedua>` — tanpa Preview, tanpa proses lain | Tidak ada baris baru | | |
| TC-60 | Grup diabaikan, meski dari Admin | Bot dimasukkan ke grup | Dari akun Admin, kirim `trf bri bca 500rb 5rb` di grup | **Tidak ada balasan sama sekali** (bot diam) | Tidak ada baris baru | | |
| TC-61 | Grup dari non-Admin juga diam | Bot di grup | Dari akun kedua, kirim pesan apa pun di grup | Tidak ada balasan, bahkan penolakan akses | Tidak ada baris baru | | |
| TC-62 | Pesan yang diedit | Chat pribadi Admin | Kirim `trf bri bca 500rb 5rb`, lalu **edit** pesan itu (ubah teksnya) | `edit tidak didukung, kirim pesan baru`; tidak ada Preview baru; yang sudah tersimpan tidak berubah | Tidak ada baris baru | | |
| TC-63 | Foto | Chat pribadi Admin | Kirim foto (boleh dengan caption) | `hanya pesan teks` | Tidak ada baris baru | | |
| TC-64 | Stiker / voice note | Chat pribadi Admin | Kirim stiker, lalu voice note | Keduanya: `hanya pesan teks` | Tidak ada baris baru | | |
| TC-65 | Tombol ditekan non-Admin | Admin punya Preview aktif | Forward pesan Preview ke akun kedua (non-Admin), tekan **Simpan** di sana | **Tidak terjadi apa-apa**: tanpa balasan, tanpa penyimpanan | Tidak ada baris baru | | |

## 7. Sensitive Input (TC-66 – TC-73)

Balasan penolakan selalu persis: `Pesan berisi data sensitif, kirim ulang tanpa PIN/OTP/nomor rekening.` Guard berjalan setelah cek akses, sebelum parsing dan sebelum LLM. Kata utuh yang memicu: `pin`, `otp`, `password`, `sandi`, `cvv`, `kode verifikasi` (case-insensitive), plus **deret 10 digit atau lebih**.

> Perhatian: Amount digit polos ≥ 1 miliar (10 digit, mis. `1000000000`) ikut terdeteksi sebagai Sensitive Input. Tulis dengan titik (`1.000.000.000`) atau satuan (`1000jt`) bila perlu.

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-66 | Kata `pin` | Chat pribadi Admin | Kirim `trf bri bca 500rb 5rb pin` | `Pesan berisi data sensitif, kirim ulang tanpa PIN/OTP/nomor rekening.` — tanpa Preview; pesan **tidak dihapus** dari chat | Tidak ada baris baru | | |
| TC-67 | Kata sensitif lain | Chat pribadi Admin | Kirim berurutan: `trf bri bca 500rb 5rb otp`, `... password`, `... sandi`, `... cvv`, `... kode verifikasi` (dan varian huruf besar, mis. `PIN`) | Semuanya dibalas teks penolakan sensitif yang sama | Tidak ada baris baru | | |
| TC-68 | Deret 10 digit | Chat pribadi Admin | Kirim `trf bri bca 500rb 5rb 1234567890` | Balasan penolakan sensitif | Tidak ada baris baru | | |
| TC-69 | Nomor telepon | Chat pribadi Admin | Kirim `081234567890` | Balasan penolakan sensitif | Tidak ada baris baru | | |
| TC-70 | `pinjaman` bukan `pin` (harus lolos) | Chat pribadi Admin | Kirim `keluar kas 50rb pinjaman` → Simpan | Preview `OUTFLOW · Cash`, `Note: pinjaman` → `✅ Tersimpan` | Note `pinjaman` | | |
| TC-71 | Amount digit panjang < 10 (harus lolos) | Chat pribadi Admin | Kirim `trf bri bca 500000 5rb`, lalu `trf bri bca 500000000 5rb` | Keduanya Preview normal (6 dan 9 digit tidak memicu guard) | Amount `500000` / `500000000` bila di-Simpan | | |
| TC-72 | Log tidak memuat isi pesan | Akses ke konsol proses bot | Kirim `pin 1234`; periksa konsol bot | Konsol memuat baris `Sensitive input rejected: channel=telegram chatId=… messageId=… senderId=…` **tanpa** teks `1234` atau isi pesan; pesan tetap ada di chat | Tidak ada baris baru | | |
| TC-73 | Akses dicek sebelum guard sensitif | Akun kedua non-Admin | Dari akun kedua, kirim `pin 1234` | `Akses ditolak. User ID kamu: <ID akun kedua>` — **bukan** balasan sensitif | Tidak ada baris baru | | |

## 8. Siklus hidup Preview (TC-74 – TC-81)

Kondisi: `PREVIEW_TTL_MS=60000` (1 menit) untuk kasus kedaluwarsa; restart bot sesuai langkah. Kedaluwarsa hanya diperiksa **saat tombol ditekan** (tidak ada timer). Preview hidup di memori — hilang saat restart; Sheets satu-satunya sumber kebenaran.

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-74 | Batal | Preview aktif | Kirim `trf bri bca 500rb 5rb`, tekan **Batal** | Pesan berubah jadi `❌ Dibatalkan` + teks Preview; tombol hilang | Tidak ada baris baru | | |
| TC-75 | Simpan setelah kedaluwarsa | TTL 60 detik | Kirim `trf bri bca 500rb 5rb`; tunggu **lebih dari 60 detik**; tekan **Simpan** | Pesan berubah jadi `⌛ Kedaluwarsa` + teks Preview; tidak menyimpan | Tidak ada baris baru | | |
| TC-76 | Batal setelah kedaluwarsa | TTL 60 detik | Kirim pesan; tunggu > 60 detik; tekan **Batal** | `⌛ Kedaluwarsa` + teks Preview (kedaluwarsa dicek lebih dulu daripada aksi Batal) | Tidak ada baris baru | | |
| TC-77 | Hanya pengirim yang bisa mengonfirmasi | Akun Admin A punya Preview aktif | Forward pesan Preview ke akun B. (a) B non-Admin: tekan **Simpan**. (b) B Admin terdaftar (sementara): tekan **Simpan**. Lalu A menekan **Simpan** di pesan aslinya | (a) Tanpa balasan, tanpa penyimpanan. (b) Tidak ada baris tersimpan; B menerima `⌛ Preview kedaluwarsa, kirim ulang pesannya` — tombol yang dipindah chat membangun ulang ID dari chat baru, sehingga jatuh ke jalur Preview tak dikenal (guard sender-only murni tercakup uji otomatis). Preview asli A tetap utuh dan bisa di-Simpan oleh A | Setelah langkah A: tepat 1 baris, bukan 2 | | |
| TC-78 | Beberapa Preview sekaligus | Bot jalan | Kirim 3 pesan berurutan: `trf bri bca 100rb 1rb`, `tarik bri 200rb 2rb`, `masuk kas 50rb modal`. Tekan **Simpan** hanya pada Preview **kedua**, lalu Simpan keduanya yang lain | 3 Preview terpisah, masing-masing dengan tombol sendiri; menekan satu tidak mengubah yang lain; semua berakhir `✅ Tersimpan` | 3 baris, ID masing-masing berbeda; urutan penyimpanan bebas | | |
| TC-79 | Simpan dua kali (double tap) | Preview aktif | Kirim `trf bri bca 500rb 5rb`; tekan **Simpan** dua kali cepat | Pertama: pesan jadi `✅ Tersimpan`. Kedua: pesan baru `✅ Sudah tersimpan` (bot mengecek Sheets dulu) | **Tepat 1 baris** | | |
| TC-80 | Tombol setelah restart — sudah tersimpan | Baris sudah ada | Kirim `trf bri bca 500rb 5rb` → Simpan (sukses). **Restart bot**. Tekan **Simpan** lagi di Preview lama | Bot mengirim **pesan baru** `✅ Sudah tersimpan` (bukan edit; peta pesan hilang saat restart) | Tetap **1 baris**, tidak ada duplikat | | |
| TC-81 | Tombol setelah restart — belum tersimpan | Preview belum di-Simpan | Kirim `trf bri bca 500rb 5rb` (jangan Simpan). **Restart bot**. Tekan **Simpan** di Preview lama; lalu kirim ulang teks yang sama dan Simpan | Pesan baru `⌛ Preview kedaluwarsa, kirim ulang pesannya`; tidak menyimpan dari tombol lama. Pesan ulang menghasilkan Preview baru yang bisa di-Simpan (`✅ Tersimpan`) | 1 baris (dari pesan ulang), ID baru | | |

## 9. Keandalan penyimpanan (TC-82 – TC-83)

Cara mensimulasikan kegagalan Sheets secara manual: **cabut sementara akses share service account** ke spreadsheet uji (Google Sheets → Share → hapus email service account). Semua panggilan API (cek ID maupun append) akan gagal tanpa perlu restart bot. Pulihkan akses (Editor) untuk menguji **Coba lagi**. Retry otomatis 3× dan kasus "baris masuk tapi laporan gagal" sulit dipicu manual dan sudah tercakup uji otomatis (fault injection di `tests/core.test.ts`).

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-82 | `BELUM tersimpan` + Coba lagi | Akses service account aktif | Kirim `trf bri bca 500rb 5rb` → Preview muncul. **Cabut akses share** service account. Tekan **Simpan**. Setelah gagal, **pulihkan akses**, lalu tekan **Coba lagi** | Setelah 3 percobaan gagal: pesan jadi `⚠️ BELUM tersimpan` + teks Preview, dengan tombol **Coba lagi** (tidak pernah mengklaim `✅ Tersimpan`). Setelah akses pulih dan Coba lagi ditekan: `✅ Tersimpan` | Saat gagal: 0 baris. Setelah Coba lagi: **tepat 1 baris**, ID sama dengan Preview awal (`telegram:<chatId>:<messageId>` pesan asli) | | |
| TC-83 | Coba lagi setelah TTL lewat | TTL 60 detik; akses service account aktif | Kirim pesan → cabut akses → Simpan → `⚠️ BELUM tersimpan`. Tunggu **> 60 detik**, lalu tekan **Coba lagi** | `⌛ Kedaluwarsa` + teks Preview; tidak menyimpan meski akses kemudian dipulihkan | Tidak ada baris baru | | |

## 10. Pemeriksaan header saat startup (TC-84 – TC-85)

Bot membaca baris header setiap start dan menolak jalan bila tidak cocok persis dengan konfigurasi (`src/config/sheets.ts`), sehingga baris tidak mungkin mendarat di kolom yang salah.

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-84 | Header tidak cocok → menolak start | Bot jalan normal | Ubah satu sel header, mis. G1 `Amount` → `Nominal`. **Restart bot** | Proses keluar dengan error di konsol:<br>`Sheet "Transactions" header row does not match the configured columns.`<br>`Expected: ID, Timestamp, Admin, Type, Account, Destination, Amount, Fee, Note, Raw Message, Parser`<br>`Actual: ID, Timestamp, Admin, Type, Account, Destination, Nominal, Fee, Note, Raw Message, Parser`<br>Bot tidak membalas apa pun di Telegram | Tidak ada baris baru | | |
| TC-85 | Header dipulihkan → start normal | Header salah dari TC-84 | Kembalikan G1 menjadi `Amount`. **Restart bot**. Kirim `trf bri bca 500rb 5rb` → Simpan | Bot start tanpa error; Preview normal; `✅ Tersimpan` | Baris mendarat di kolom yang benar (Amount di kolom G, angka) | | |

## 11. LLM fallback (TC-86 – TC-101)

Kondisi: `LLM_ENABLED=true`, `LLM_API_KEY` dan `LLM_MODEL` terisi (model mendukung structured outputs), `LLM_TIMEOUT_MS=30000`. Keluaran LLM bisa bervariasi — periksa **invariant**: Type, Account, Destination, Amount, Fee sesuai isi pesan; **Fee tidak pernah dikarang**; tanpa **Simpan** tidak ada yang tersimpan; kolom **Parser** = `LLM`. Jumlah panggilan bisa dilihat di halaman **Activity** OpenRouter.

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-86 | TRANSFER bebas | LLM menyala | Kirim `tadi transfer ke BCA 500 ribu pakai BRI, admin 5 ribu` → Simpan | Preview `TRANSFER · BRI → BCA`, `Amount Rp500.000 · Fee Rp5.000` → `✅ Tersimpan` | Type `TRANSFER`, Account `BRI`, Destination `BCA`, Amount `500000`, Fee `5000`, **Parser `LLM`** | | |
| TC-87 | DEPOSIT bebas | LLM menyala | Kirim `nasabah setor tunai 2 juta ke rekening BCA nya sendiri dari BRI, biaya 10 ribu` → Simpan | Invariant Preview: `DEPOSIT · BRI → BCA`, Amount `Rp2.000.000`, Fee `Rp10.000` | Type `DEPOSIT`, Amount `2000000`, Fee `10000`, Parser `LLM` | | |
| TC-88 | WITHDRAWAL bebas | LLM menyala | Kirim `tarik tunai 1 juta dari BRI, biaya 10 ribu` → Simpan | Invariant Preview: `WITHDRAWAL · BRI`, Amount `Rp1.000.000`, Fee `Rp10.000`, tanpa Destination | Type `WITHDRAWAL`, Account `BRI`, Destination kosong, Amount `1000000`, Fee `10000`, Parser `LLM` | | |
| TC-89 | TOPUP bebas | LLM menyala | Kirim `top up DANA 100 ribu dari BRI, admin 2 ribu` → Simpan | Invariant Preview: `TOPUP · BRI → DANA`, Amount `Rp100.000`, Fee `Rp2.000` | Type `TOPUP`, Destination `DANA`, Amount `100000`, Fee `2000`, Parser `LLM` | | |
| TC-90 | INFLOW bebas | LLM menyala | Kirim `tambah modal 500 ribu ke kas` → Simpan | Invariant Preview: `INFLOW · Cash`, Amount `Rp500.000`, **Fee `-`**, Note terisi (tidak kosong) | Type `INFLOW`, Account `Cash`, Amount `500000`, **Fee kosong**, Note terisi, Parser `LLM` | | |
| TC-91 | OUTFLOW bebas | LLM menyala | Kirim `beli plastik 20 ribu dari kas` → Simpan | Invariant Preview: `OUTFLOW · Cash`, Amount `Rp20.000`, **Fee `-`**, Note terisi | Type `OUTFLOW`, Account `Cash`, Amount `20000`, Fee kosong, Parser `LLM` | | |
| TC-92 | INTERNAL_TRANSFER bebas | LLM menyala | Kirim `pindahkan 5 juta dari BRI ke kas` → Simpan | Invariant Preview: `INTERNAL_TRANSFER · BRI → Cash`, Amount `Rp5.000.000`, **Fee `-`** | Type `INTERNAL_TRANSFER`, Account `BRI`, Destination `Cash`, Amount `5000000`, Fee kosong, Parser `LLM` | | |
| TC-93 | Typo diselamatkan LLM | LLM menyala | Kirim `trf bri bcaa 500rb 5rb` → Simpan | Preview `TRANSFER · BRI → BCA`, `Amount Rp500.000 · Fee Rp5.000` (typo `bcaa` dikoreksi ke BCA) | Parser `LLM`, Destination `BCA` | | |
| TC-94 | Informasi kurang → minta kirim ulang | LLM menyala | Kirim `transfer ke BCA 500 ribu dari BRI` (tanpa Fee) | `Informasi belum lengkap: fee. Kirim ulang pesan lengkapnya.` (daftar field bisa bervariasi; invariant: menyebut `fee`, meminta kirim ulang, **tanpa Preview**, Fee tidak dikarang) | Tidak ada baris baru | | |
| TC-95 | Beberapa Transaksi dalam satu pesan | LLM menyala | Kirim `transfer 500 ribu ke BCA dan 100 ribu ke BNI dari BRI, admin 5 ribu` | `Kirim satu transaksi per pesan.` — tanpa Preview | Tidak ada baris baru | | |
| TC-96 | Hasil LLM ditolak validator | LLM menyala | Kirim `trf bri bca 500rb 5jt` (Fee ≥ Amount; rule gagal, LLM mengekstrak nilai yang sama) | `Hasil LLM tidak valid: Fee harus lebih kecil dari Amount. Kirim ulang pesannya.` (invariant: diawali `Hasil LLM tidak valid:`, menyebut aturan yang dilanggar, tanpa Preview) | Tidak ada baris baru | | |
| TC-97 | Pesan rule-valid & tombol tidak ke LLM | LLM menyala; catat jumlah Activity OpenRouter | Kirim `trf bri bca 500rb 5rb` → Simpan; tekan tombol lagi | Preview normal (`RULE_BASED`), `✅ Tersimpan`, lalu `✅ Sudah tersimpan`; **tidak ada entri Activity baru** | Parser baris = `RULE_BASED` | | |
| TC-98 | Pesan non-Transaksi tidak ke LLM | LLM menyala; catat jumlah Activity | Kirim berurutan: `/help`, `/start`, `trf bri bca 500rb 5rb pin`, foto, pesan yang diedit; dari akun kedua: pesan bebas; di grup: pesan bebas | Balasan sesuai bagian 5–7 (help, sensitif, `hanya pesan teks`, `edit tidak didukung…`, `Akses ditolak…`, grup diam); **tidak ada entri Activity baru** untuk semua pesan ini | Tidak ada baris baru | | |
| TC-99 | Kunci API salah | LLM menyala | Set `LLM_API_KEY` ke string asal yang salah, **restart**; kirim `tadi transfer ke BCA 500 ribu pakai BRI, admin 5 ribu`; kembalikan kunci asli setelahnya | `Gagal membaca pesan dengan LLM: OpenRouter HTTP 401. Kirim ulang pesannya.` (kode bisa 401/403; invariant: prefiks `Gagal membaca pesan dengan LLM:` + status HTTP + minta kirim ulang, tanpa Preview) | Tidak ada baris baru | | |
| TC-100 | Timeout LLM | LLM menyala | Set `LLM_TIMEOUT_MS=1`, **restart**; kirim `tadi transfer ke BCA 500 ribu pakai BRI, admin 5 ribu`; kembalikan `30000` setelahnya | `LLM timeout. Kirim ulang pesannya.` — tanpa Preview | Tidak ada baris baru | | |
| TC-101 | LLM dimatikan | `LLM_ENABLED=false`, restart | Kirim `tadi transfer ke BCA 500 ribu pakai BRI, admin 5 ribu` | `Pesan tidak dikenali. Jenis transaksi "tadi" tidak dikenal.`; **tidak ada entri Activity baru**; pesan standar tetap berfungsi | Tidak ada baris baru | | |

## 12. Docker (TC-102 – TC-103)

| No | Skenario | Kondisi awal | Kirim / Lakukan | Hasil yang diharapkan (balasan bot) | Cek di Sheets | Status | Catatan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-102 | Build image | Docker terpasang | Jalankan `docker build -t catat-transaksi .` | Build sukses tanpa error (pnpm install frozen-lockfile + `pnpm build` di dalam image) | — | | |
| TC-103 | Container jalan (opsional) | **Hentikan dulu bot lokal** (`pnpm start`) — satu token hanya boleh satu poller | `docker run -d --name catat-transaksi --restart unless-stopped --env-file .env catat-transaksi`; kirim `trf bri bca 500rb 5rb` → Simpan; lalu `docker stop catat-transaksi && docker rm catat-transaksi`; jalankan lagi bot lokal | Preview normal → `✅ Tersimpan`; header check lolos di container | 1 baris benar, Parser `RULE_BASED`; hapus baris uji setelahnya | | |

## Ringkasan

| Kemampuan | Jumlah kasus | Nomor |
| --- | --- | --- |
| Jenis Transaksi & kolom Sheets | 15 | TC-01 – TC-15 |
| Bentuk Amount | 16 | TC-16 – TC-31 |
| Aturan Note | 6 | TC-32 – TC-37 |
| Aturan validasi | 18 | TC-38 – TC-55 |
| `/help` dan `/start` | 3 | TC-56 – TC-58 |
| Kontrol akses | 7 | TC-59 – TC-65 |
| Sensitive Input | 8 | TC-66 – TC-73 |
| Siklus hidup Preview | 8 | TC-74 – TC-81 |
| Keandalan penyimpanan | 2 | TC-82 – TC-83 |
| Pemeriksaan header startup | 2 | TC-84 – TC-85 |
| LLM fallback | 16 | TC-86 – TC-101 |
| Docker | 2 | TC-102 – TC-103 |
| **Total** | **103** | |