# Flash Poker — Capsa Banting, Domino Gaple, Blackjack, Texas Hold'em & Video Poker

Mainkan kelima permainan di browser PC, tablet, atau HP. Capsa Banting, Domino Gaple, Blackjack, dan Texas Hold'em mendukung mode solo dan daring. Video Poker khusus solo.

Lihat tampilan lobi di [desktop](docs/screenshots/home-desktop.jpg) atau [ponsel](docs/screenshots/home-mobile.jpg). Pilih **Cara bermain** untuk membaca aturan singkat. Di layar kecil, kontrol suara ada di menu pengaturan.

Saat bermain daring, ketuk ikon senyum kuning di atas meja untuk membuka [pilihan emot](docs/screenshots/emot-meja.png). Semua pemain di meja itu bisa melihat emot di posisi pengirim. Emot biasa bisa dikirim sekali setiap tiga detik, termasuk di luar giliran. Pilih **Sembunyikan emot lawan** untuk menonaktifkan tampilan emot dari pemain lain di perangkatmu.

Untuk menampilkan [animasi besar di tengah layar](docs/screenshots/mega-emot.png), aktifkan **Mega Emot** lalu pilih satu dari [delapan karakter](docs/screenshots/mega-karakter.png). Pilih **WKWK** untuk melihat [joker berjoget](docs/screenshots/joker.gif). Setiap pemain mendapat satu kali pemakaian per ronde Capsa atau Blackjack, per tangan Texas Hold’em, atau per pertandingan Gaple. Taruhan dan pembagian kartu Blackjack termasuk dalam ronde yang sama. Memuat ulang halaman atau menyambung kembali tidak menambah jatah.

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
- **Tidak Boleh Pegang Empat `2`:** jika pembagian membuat satu pemain memegang keempat kartu `2`, pembagian itu batal dan kartu langsung dikocok serta dibagi ulang (meja menampilkan pemberitahuan "Kartu dibagi ulang").
- **Urutan Angka:** `3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A < 2`.
- **Kombinasi Valid:**
  - **Single** (1 kartu), **Pair** (2 kartu sama).
  - **Kombinasi 3 Kartu** *(sejajar, hanya melawan jenis masing-masing)*:
    - **Tris** (3 kartu angka sama) — hanya dilawan dengan Tris lebih tinggi.
    - **Beruntun 3 Kartu Kembang Sama** (misal `4♠-5♠-6♠`, valid dari `A-2-3` (terkecil), `3-4-5`, hingga `K-A-2`; setelah `2` turun hanya `3-4-5` hingga `Q-K-A`) — hanya dilawan dengan sesama Beruntun 3 kartu yang lebih tinggi.
  - **Kombinasi 5 Kartu** *(terpisah, tidak ada Flush biasa maupun Straight beda kembang)*:
    - **Full House** (`Tris + Pair`) — hanya dilawan dengan sesama Full House.
    - **Beruntun + Pair / Bantalan** (`3 Beruntun kembang sama + Pair`) — hanya dilawan dengan sesama Beruntun + Pair.
  - **Kombinasi Bom:**
    - **Four of a Kind:** kombinasi murni 4 kartu dengan angka sama (tanpa kartu tambahan). Selama `2` masih menjadi kartu tertinggi, hanya untuk **mengebom `2` satuan** atau mengalahkan sesama Four of a Kind yang lebih kecil.
    - **Straight Flush (5 Kartu):** 5 kartu berurutan dengan kembang sama, termasuk sambungan melingkar `2` dengan `3` (`A-2-3-4-5 < 2-3-4-5-6 < 3-4-5-6-7 < ... < J-Q-K-A-2 < Q-K-A-2-3 < K-A-2-3-4`). Selama `2` belum turun, hanya untuk **mengebom `2` satuan** atau mengalahkan sesama Straight Flush 5 kartu yang lebih kecil.
- **Aturan `2` Turun (Sambungan 5 Kartu `2–3`):**
  - Begitu seseorang memainkan **Straight Flush 5 kartu yang menyambungkan `2` dengan `3`** (`A-2-3-4-5`, `2-3-4-5-6`, `Q-K-A-2-3`, atau `K-A-2-3-4`), untuk sisa ronde tersebut angka **`2` turun menjadi angka terkecil** (`2 < 3 < 4 < ... < A`).
  - Setelah `2` turun, **Bom tidak berlaku lagi** (Four of a Kind dan Straight Flush 5 kartu menjadi kombinasi biasa yang hanya melawan sesamanya). Pada ronde baru berikutnya, `2` kembali menjadi kartu tertinggi.
- **Kartu `2` Tidak Boleh Disisakan di Akhir:** selama `2` masih menjadi kartu tertinggi, pemain tidak boleh menghabiskan kartu dengan kombinasi yang berisi `2`, dan tidak boleh mengeluarkan kartu yang membuat sisa tangannya hanya kartu `2`. Kartu `2` harus dimainkan lebih dulu. Setelah `2` turun, aturan ini tidak berlaku.
- **Kena Bom = Ronde Langsung Selesai:** Begitu kartu `2` satuan seseorang dipotong Bom (Four of a Kind / Straight Flush), ronde langsung berakhir. Yang kena bom **Kalah (`-1`)**, pengebom **`+1`**, pemain lain **`0`**; pemain yang sudah habis kartu sebelumnya tetap mendapat skor juaranya. Ronde berikutnya kumpul kartu `3` lagi.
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

- **Batas Waktu Giliran:** Setiap pemain manusia punya **30 detik** per giliran (berlaku di Solo maupun Multiplayer, dihitung oleh server). Jika waktu habis: otomatis **Pass** bila ada kombinasi di meja, atau otomatis membuang **1 kartu terkecil** yang sah saat giliran bebas.

## 5. Tampilan & Fitur Meja

- **3 Tema yang bisa dipilih pemain:** *Felt Klasik* (bawaan), *Kasino Malam*, dan *Santai Cerah*. Pilih di Lobi atau lewat menu ⚙ saat bermain; pilihan tersimpan di perangkat masing-masing.
- **Latar hidup di sekitar meja (semua permainan):** tiap tema punya tempatnya sendiri — bar malam (*Felt Klasik*), lantai atas menghadap kota saat hujan (*Kasino Malam*), dan teras tepi laut (*Santai Cerah*). Gerakannya berhenti jika perangkat memakai pengaturan "kurangi gerakan".
- **Tombol & kartu 3D:** tombol terangkat dan tertekan saat diketuk; kartu terpilih terangkat dengan bayangan tebal (desktop: sedikit miring saat disorot).
- **Bantuan bermain:** tombol **Saran** memilih kombinasi sah terkecil (ketuk lagi untuk alternatif lain), peringatan **"Tinggal N!"** saat lawan sisa ≤3 kartu, **riwayat langkah** per putaran, hitung mundur giliran di avatar pemain, serta **efek suara** dengan tombol mute.

## 6. Game Lain di Flash Poker

Di lobi, pilih permainan untuk membuka menunya. Tautan undangan (`?room=KODE`, `?do=KODE`, `?bj=KODE`, atau `?he=KODE`) langsung membuka menu permainan dan mengisi kode meja.

- **Chip virtual:** saldo chip mainan disimpan di perangkat (mulai 1.000). Tidak bisa dibeli atau diuangkan; jika saldo di bawah 50, tersedia tombol **+1.000 gratis**.
- **Domino Gaple (2–4 pemain, solo vs 3 bot atau online):** satu set 28 kartu, 7 kartu per pemain (sisanya tidak dipakai).
  - Ronde pertama dibuka pemegang balak tertinggi dengan balak itu; ronde berikutnya dibuka pemenang ronde sebelumnya dengan kartu bebas. Pembagian diulang jika ada yang mendapat 5 balak atau lebih.
  - Pemain wajib memasang jika punya kartu yang cocok. Jika tidak, gilirannya dilewati otomatis.
  - Ronde selesai saat kartu seseorang habis, atau saat semua buntu (**gaple**): titik paling sedikit menang; jika seri, yang kartunya lebih sedikit, lalu yang gilirannya lebih dulu.
  - Pemain lain mendapat poin sebanyak sisa titik di tangannya. Permainan selesai saat ada yang mencapai **100 poin**; poin paling sedikit juara.
  - **Online:** **Buat meja daring**, bagikan kode / tautan `?do=KODE` / QR, host bisa menambah bot lalu menekan **Mulai**. Giliran 25 detik (30 detik di solo). Pemain yang keluar di tengah permainan digantikan bot; pemain baru bisa masuk setelah permainan selesai.
- **Video Poker (Jacks or Better, solo):** taruhan 10–50 chip, tahan kartu lalu tukar sekali. Pembayaran sesuai tabel; Royal Flush pada taruhan maksimal dibayar 40.000. Keyboard: `1`–`5` menahan kartu, `Enter` membagikan/menukar.
- **Blackjack (solo melawan bandar):** shoe 6 dek (dikocok ulang saat tersisa < 60 kartu), Blackjack dibayar 3:2, bandar berhenti di semua 17, Double pada dua kartu pertama, Split hingga 4 tangan (split As hanya dapat satu kartu), tanpa insurance. Taruhan bebas sampai seluruh saldo (di meja daring: seluruh modal meja, minimal 10). Tersedia saran langkah berdasarkan strategi dasar.
- **Blackjack online (2–3 pemain + bot):** di menu Blackjack pilih **Buat meja daring**, bagikan kode / tautan `?bj=KODE` / QR. Host bisa menambah bot. Semua pemain mulai dengan **modal meja 1.000 chip** yang dihitung server (terpisah dari saldo pribadi); modal habis bisa diisi ulang (tercatat di meja).
  - Alur ronde: taruhan 15 detik (langsung dibagikan jika semua sudah bertaruh) → giliran tiap pemain 20 detik (otomatis **Cukup** jika habis) → bandar → hasil 5 detik → ronde berikutnya.
  - Kartu tertutup bandar tidak dikirim ke browser sebelum dibuka. Pemain yang refresh/terputus kembali ke kursinya (masa tenggang 60 detik).
- **Texas Hold'em (no-limit, blind 10/20, maks. 6 pemain):**
  - **Solo vs 5 bot:** buy-in hingga 1.000 dari saldo pribadi; sisa chip kembali ke saldo saat keluar meja (jika tab tertutup di tengah permainan, chip dikembalikan saat menu Hold'em dibuka lagi). Isi ulang mengambil 1.000 dari saldo.
  - **Online:** **Buat meja daring** di menu Hold'em, bagikan kode / tautan `?he=KODE` / QR, host bisa menambah bot lalu menekan **Mulai**. Semua pemain mulai dengan modal meja 1.000 yang dihitung server.
  - Aturan: tombol dealer berputar, heads-up mengikuti aturan standar (button = small blind), raise minimal sebesar raise sebelumnya, side pot untuk all-in, pot dibagi rata jika seri (chip ganjil ke pemain kiri dealer). Kartu lawan tidak pernah dikirim ke browser kecuali dibuka saat showdown.
  - Giliran 25 detik (30 detik di solo); jika habis otomatis Check atau Fold. Bot menilai kekuatan tangan, draw, dan pot odds.

## Skrip Workspace

- `npm run dev` — Jalankan server & client dalam mode development
- `npm run build` — Build `shared`, `client`, dan `server`
- `npm start` — Jalankan server produksi (`node server/dist/index.js`)
- `npm test` — Jalankan seluruh unit & integration test (`vitest run`)
- `npm run typecheck` — Verifikasi TypeScript seluruh workspace
