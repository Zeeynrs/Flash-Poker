# Capsa Banting (Big Two)

Permainan kartu **Capsa Banting** untuk 4 pemain (bisa dimainkan **Solo Offline melawan Bot AI** maupun **Multiplayer Online / LAN** lewat browser PC, tablet, dan HP).

## Prasyarat

- Node.js 20+ (disarankan 22+) dan npm

```bash
npm install
```

## 1. Mode Development

Menjalankan backend server (`@capsa/server` pada port `3000`) dan Vite dev server (`@capsa/client` dengan proxy `/api` dan `/ws`) secara bersamaan:

```bash
npm run dev
```

Buka URL Vite yang tampil di terminal (umumnya `http://localhost:5173`). Menghentikan proses (`Ctrl+C`) akan menutup kedua server secara bersih.

## 2. Main Lokal (1 Wi-Fi / Hotspot)

Build seluruh workspace lalu jalankan server produksi terpadu (HTTP + WebSocket):

```bash
npm run build
npm start
```

- **Host (PC/Laptop):** buka `http://localhost:3000` di browser, buat meja, lalu bagikan **Kode Meja** atau **Tautan Gabung** di panel **Undang Teman** pada ruang tunggu (jika terdapat beberapa antarmuka jaringan, pilih alamat jaringan yang sesuai).
- **Pemain Lain (HP/Tablet/Laptop di Wi-Fi atau hotspot yang sama):** buka URL pada **Tautan Gabung** di panel **Undang Teman** (misalnya `http://192.168.x.x:3000/?room=...`) atau **scan QR Code** langsung dari kamera HP.

## 3. Main Beda Jaringan (Online)

### Opsi A: Deploy ke Hosting Node.js + WebSocket
Deploy repositori ke platform yang mendukung proses Node.js dan WebSocket (seperti **Railway**, **Render**, atau **Fly.io**) dengan konfigurasi:

- **Build command:** `npm run build`
- **Start command:** `npm start`
- **Port:** server otomatis membaca environment variable `PORT` (default `3000`).

Setelah live, semua pemain cukup membuka URL publik aplikasi tersebut dari mana saja.

### Opsi B: Ekspos Sementara dengan Cloudflare Tunnel
Jika ingin langsung bermain online dari laptop tanpa deploy:

```bash
npm run build
npm start
```

Di terminal lain, jalankan:

```bash
cloudflared tunnel --url http://localhost:3000
```

Bagikan URL `https://*.trycloudflare.com` yang dihasilkan kepada teman untuk bergabung ke room.

## 4. Ringkasan Aturan Capsa Banting

- **Dek & Pembagian:** 52 kartu standar tanpa joker. Setiap dari 4 pemain mendapat 13 kartu per ronde.
- **Urutan Angka:** `3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A < 2`.
- **Kombinasi Valid:**
  - **Single** (1 kartu), **Pair** (2 kartu sama).
  - **Kombinasi 3 Kartu** *(sejajar, hanya melawan jenis masing-masing)*:
    - **Tris** (3 kartu angka sama) — hanya dilawan dengan Tris lebih tinggi.
    - **Beruntun 3 Kartu Kembang Sama** (misal `4♠-5♠-6♠`, valid dari `3-4-5` hingga `K-A-2`) — hanya dilawan dengan sesama Beruntun 3 kartu yang lebih tinggi.
  - **Kombinasi 5 Kartu** *(terpisah, tidak ada Flush biasa maupun Straight beda kembang)*:
    - **Full House** (`Tris + Pair`) — hanya dilawan dengan sesama Full House.
    - **Beruntun + Pair / Bantalan** (`3 Beruntun kembang sama + Pair`) — hanya dilawan dengan sesama Beruntun + Pair.
  - **Kombinasi Bom:**
    - **Four of a Kind:** kombinasi murni 4 kartu dengan angka sama (tanpa kartu tambahan). Selama `2` masih menjadi kartu tertinggi, hanya untuk **mengebom `2` satuan** atau mengalahkan sesama Four of a Kind yang lebih kecil.
    - **Straight Flush (5 Kartu):** 5 kartu berurutan dengan kembang sama, termasuk sambungan melingkar `2` dengan `3` (`A-2-3-4-5 < 2-3-4-5-6 < 3-4-5-6-7 < ... < J-Q-K-A-2 < Q-K-A-2-3 < K-A-2-3-4`). Selama `2` belum turun, hanya untuk **mengebom `2` satuan** atau mengalahkan sesama Straight Flush 5 kartu yang lebih kecil.
- **Aturan `2` Turun (Sambungan 5 Kartu `2–3`):**
  - Begitu seseorang memainkan **Straight Flush 5 kartu yang menyambungkan `2` dengan `3`** (`A-2-3-4-5`, `2-3-4-5-6`, `Q-K-A-2-3`, atau `K-A-2-3-4`), untuk sisa ronde tersebut angka **`2` turun menjadi angka terkecil** (`2 < 3 < 4 < ... < A`).
  - Setelah `2` turun, **Bom tidak berlaku lagi** (Four of a Kind dan Straight Flush 5 kartu menjadi kombinasi biasa yang hanya melawan sesamanya). Pada ronde baru berikutnya, `2` kembali menjadi kartu tertinggi.
- **Kumpul `3` & Pembuka `3♠`:**
  - Berlaku pada **ronde pertama** dan **ronde setelah terjadinya Bom** (pemotongan `2` satuan menggunakan Four of a Kind atau Straight Flush).
  - Seluruh kartu berangka `3` di tangan pemain dikumpulkan sebelum ronde dimulai, lalu pemegang `3♠` menjadi pembuka pertama.
  - Pada ronde lanjutan tanpa Bom di ronde sebelumnya, kartu `3` tidak dikumpulkan dan pemenang ronde sebelumnya langsung menjadi pembuka.
- **Mode Kembang (dapat dipilih di Lobi / Ruang Tunggu):**
  - **Pakai Urutan Kembang (`♠ > ♥ > ♣ > ♦`):** kembang menentukan pemenang saat angka kombinasi sama kuat (Single, Pair, Beruntun 3, Beruntun+Pair, Straight Flush 5 kartu).
  - **Tanpa Urutan Kembang:** hanya kekuatan angka yang dibandingkan; kartu dengan angka sama kuat tidak dapat saling mengalahkan.
- **Lanjut Main Sampai 1 Orang Kalah & Sistem Skor:**
  - Ketika satu pemain menghabiskan kartunya, putaran meja langsung reset sehingga pemain aktif berikutnya bebas mengeluarkan kombinasi apa saja (kartu penutup pemenang tidak mengikat pemain berikutnya).
  - Permainan berlanjut sampai 3 pemain habis kartu dan menyisakan 1 pemain yang kalah.
  - **Skor urutan selesai:** Juara 1 **`+2`**, Juara 2 **`+1`**, Juara 3 **`+0`**, Juara 4 (Kalah) **`-1`**. Juara 1 membuka ronde berikutnya jika tidak terjadi Bom.

## Skrip Workspace

- `npm run dev` — Jalankan server & client dalam mode development
- `npm run build` — Build `shared`, `client`, dan `server`
- `npm start` — Jalankan server produksi (`node server/dist/index.js`)
- `npm test` — Jalankan seluruh unit & integration test (`vitest run`)
- `npm run typecheck` — Verifikasi TypeScript seluruh workspace
