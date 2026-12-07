# Desain Game: Capsa Banting Lokal & Multiplayer

**Tanggal:** 2026-12-07  
**Skala Pekerjaan:** Proyek Penuh (Full-Stack Web Game)  
**Lokasi Proyek:** `/home/tamsy/Projects/capsa-banting` (akan dihubungkan ke repo GitHub)  
**Status:** Siap Review & Persetujuan Pengguna

---

## 1. Tujuan & Alasan (Intent & Why)

Membangun game kartu **Capsa Banting** untuk 4 pemain yang bisa langsung dimainkan bersama teman di berbagai perangkat (PC/desktop, HP, dan tablet) maupun dimainkan sendiri melawan bot—tanpa perlu install aplikasi khusus atau membuat akun. Game harus fleksibel dipakai saat kumpul bareng di satu Wi-Fi/hotspot lokal (bahkan tanpa internet luar), maupun saat masing-masing pemain berada di jaringan berbeda dengan alur sederhana: buat meja lalu bagikan kode meja.

---

## 2. Sasaran, Bukan Sasaran, & Anti-Sasaran

### Sasaran (Goals)
- **Aturan Capsa Banting yang akurat dan konsisten:** 4 pemain, 1 deck standar 52 kartu tanpa joker (13 kartu per pemain), pemenang adalah pemain yang kartunya habis duluan, mendukung aturan khusus pengguna (Straight hingga `J-Q-K-A-2` tanpa `A-2-3-4-5`, kumpul kartu `3` & pembuka `3♠` di ronde pertama serta pasca-Bom, **Four of a Kind murni 4 kartu tanpa `+1`** yang hanya melawan sesama Four of a Kind & mengebom `2` satuan), serta opsi mode **Pakai Urutan Kembang** maupun **Tanpa Urutan Kembang**.
- **Lintas perangkat tanpa hambatan:** Berjalan mulus di browser desktop/PC, HP (Android/iOS), dan tablet dengan tata letak adaptif yang nyaman dipakai di layar lebar maupun layar potret sempit.
- **Fleksibel di semua mode main:**
  - **Solo melawan 3 bot:** berjalan penuh di sisi browser tanpa butuh koneksi WebSocket ke server (tidak memerlukan PWA/Service Worker offline-first).
  - **Multiplayer:** hingga 4 pemain manusia lewat kode meja, dengan opsi mengisi kursi kosong memakai bot.
  - **Lokal maupun beda jaringan:** mendukung main di satu Wi-Fi/hotspot lokal sekaligus beda jaringan (internet) lewat kode meja yang sama.
- **Akses cepat:** Cukup masukkan nama panggilan, lalu buat meja atau masukkan kode meja.
- **Tampilan nyaman dan jelas:** Mengusung tema **Meja Felt Hijau Klasik** dengan kontras kartu tinggi.

### Bukan Sasaran (Non-Goals)
- Mode permainan kartu lain seperti Texas Hold'em Poker, Capsa Susun, atau sistem taruhan uang/chip virtual.
- Sistem akun pengguna, login/registrasi, profil permanen, leaderboard global, atau matchmaking acak publik.
- Aplikasi native terpisah untuk Android/iOS/Desktop (fokus pada web app responsif).
- Fitur PWA offline-first / Service Worker precaching.
- Voice/video chat bawaan.

### Anti-Sasaran (Anti-Goals — Hal yang Membuat Proyek Gagal Meski Berjalan)
- **Kartu rahasia bocor:** Pemain bisa melihat kartu lawan lewat inspect browser atau jaringan.
- **Tidak nyaman di layar HP:** 13 kartu terlalu kecil sehingga sering salah ketuk atau tombol aksi terpotong.
- **Meja bubar gara-gara gangguan kecil:** Satu pemain HP yang layarnya sempat mati atau tab-nya ter-refresh langsung merusak jalannya ronde.
- **Aturan terasa "aneh":** Validasi kombinasi meleset (misal Four of a Kind masih minta `+1` atau bisa memotong Full House, `A-2-3-4-5` malah dianggap sah, atau mekanisme kumpul `3` & pembuka `3♠` tidak berjalan).

---

## 3. Batasan (Constraints)

- **Target perangkat:** Desktop/PC, tablet, dan HP melalui browser modern (Chrome, Safari, Firefox, Edge).
- **Lingkungan pengembangan tersedia:** Node.js v22+, npm 10+, dan Git tersedia di mesin pengguna.
- **Konektivitas:** Harus bisa berjalan di LAN/Wi-Fi lokal tanpa bergantung pada layanan cloud pihak ketiga saat mode lokal, namun tetap mudah di-deploy atau di-tunnel untuk main beda jaringan.

---

## 4. Pendekatan yang Dipertimbangkan & Pilihan Final

| Pendekatan | Ringkasan | Trade-off |
|---|---|---|
| **1. Web App Full-Stack (React/Vite + Server WebSocket Node.js/TypeScript)** *(Dipilih)* | Satu proyek berisi frontend web + server game WebSocket ringan, dengan mesin aturan TypeScript bersama untuk mode solo bot di browser dan multiplayer di server. | Untuk main beda jaringan setiap saat perlu sekali deploy server ke hosting (atau tunnel dari laptop host). Sebagai gantinya: lancar di semua mode (solo vs bot, LAN tanpa internet, dan online), kartu aman di server, stabil di HP, dan tahan reconnect. |
| **2. Web Statis + Peer-to-Peer (WebRTC)** | Frontend statis; browser pembuat meja jadi host dan pemain lain konek langsung lewat WebRTC. | Tanpa server backend, tetapi meja langsung bubar jika browser/layar HP host mati, rawan gagal di jaringan NAT ketat, dan tetap butuh internet untuk signaling awal (tidak bisa LAN murni tanpa internet). |
| **3. Web Frontend + Layanan Room Cloud Terkelola (misal PartyKit/Cloudflare)** | Frontend web tersambung ke layanan room serverless pihak ketiga. | Praktis untuk online saja, tetapi terikat akun pihak ketiga dan tidak cocok untuk main lokal murni di satu Wi-Fi tanpa internet. |

**Keputusan Pengguna:** Memilih **Pendekatan 1** karena satu-satunya yang mendukung semua skenario (solo lawan bot, lokal satu Wi-Fi tanpa internet, dan beda jaringan online) secara stabil dengan kartu rahasia yang aman di server.

---

## 5. Spesifikasi Fitur & Aturan Main

### 5.1 Aturan Capsa Banting
**Keputusan Pengguna:**
- **Deck & Pemain:** 4 pemain, 52 kartu standar tanpa joker, dibagikan 13 kartu per pemain. Pemenang ronde adalah pemain yang kartunya habis duluan.
- **Urutan Nilai Kartu:** `3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A < 2`.
- **Dua Mode Urutan Kembang (Suit Mode):** Dapat dipilih sebelum permainan dimulai (untuk mode Solo maupun di Ruang Tunggu oleh host):
  1. **Pakai Urutan Kembang (Bawaan):** `♦ (Wajik) < ♣ (Keriting) < ♥ (Hati) < ♠ (Sekop)`.
  2. **Tanpa Urutan Kembang (Angka Saja):** Keempat kembang dianggap sama kuatnya:
     - Untuk **Single, Pair, Straight, dan Straight Flush**, kombinasi dengan angka yang sama nilainya seri (tidak saling mengalahkan; pemain harus mengeluarkan angka yang lebih tinggi).
     - Untuk **Flush**, pembandingnya adalah **angka kartu tertinggi hingga terendah** di dalam Flush tersebut (bukan kembangnya).
     - Penentu pemain pembuka pada ronde Kumpul `3` tetap pemegang **`3♠`**.
- **Aturan Pembuka & Kumpul Kartu `3` (`3♠` Starter):**
  - **Ronde Pertama** dan **Ronde Berikutnya setelah di ronde sebelumnya ada pemain yang terkena Bom** (kartu `2` satuannya dipotong oleh Four of a Kind atau Straight Flush):
    - Keempat pemain **mengumpulkan/membuang semua kartu angka `3`** yang mereka pegang di awal ronde sebelum permainan dimulai (pemain langsung bermain dengan sisa kartu masing-masing tanpa angka `3`).
    - Pemain yang tadi memegang **`3♠`** mendapat giliran pertama dengan **langkah bebas** (karena `3♠` sudah ikut dikumpulkan, pemain bisa membuka dengan kombinasi sah apa pun dari sisa kartunya).
  - **Ronde Berikutnya setelah ronde biasa (tidak ada yang terkena Bom):**
    - Kartu angka `3` **tidak** dikumpulkan (tetap berada di tangan dan sah dimainkan seperti biasa).
    - **Pemenang ronde sebelumnya** langsung mendapat giliran pertama dengan langkah bebas.
- **Kombinasi Normal yang Sah:**
  - **Single** (1 kartu) — dibandingkan nilai; jika nilai sama dan Mode Pakai Urutan Kembang aktif, bandingkan kembangnya.
  - **Pair** (2 kartu bernilai sama) — dibandingkan nilai; jika nilai sama dan Mode Pakai Urutan Kembang aktif, bandingkan kembang tertinggi di dalam pair.
  - **Tris / Three of a Kind** (3 kartu bernilai sama) — dibandingkan nilai.
  - **Kombinasi 5 Kartu** dengan urutan kekuatan: **Straight < Flush < Full House < Straight Flush**.
- **Aturan Straight (5 Kartu):**
  - Urutan valid dari yang terendah **`3-4-5-6-7`** hingga yang tertinggi **`J-Q-K-A-2`** (`A` dan `2` berada di posisi tinggi).
  - **`A-2-3-4-5` maupun `2-3-4-5-6` tidak sah** (serta tidak ada urutan memutar seperti `Q-K-A-2-3` atau `K-A-2-3-4`).
  - Jika dua Straight memiliki nilai kartu tertinggi sama: pada Mode Pakai Urutan Kembang bandingkan kembang kartu tertingginya; pada Mode Tanpa Urutan Kembang nilainya seri (tidak saling mengalahkan).
- **Four of a Kind (4 Kartu Murni — Tanpa `+1`):**
  - Terdiri dari tepat **4 kartu bernilai sama** (tidak memerlukan kartu pengikut `+1`).
  - Dapat dikeluarkan saat giliran bebas (kontrol meja), saling mengalahkan **sesama Four of a Kind** berdasarkan nilai angkanya, dan berfungsi sebagai **Bom** untuk memotong kartu **`2` satuan** (kembang apa saja).
  - **Tidak** dapat dipakai untuk memotong kombinasi 5 kartu (Straight, Flush, Full House).
  - Dapat dikalahkan oleh Four of a Kind yang nilainya lebih tinggi atau oleh **Straight Flush** (5 kartu).
- **Straight Flush (5 Kartu):** Peringkat tertinggi di kombinasi 5 kartu, sekaligus dapat digunakan sebagai Bom untuk memotong kartu `2` satuan maupun mengalahkan Four of a Kind.

**Detail Aturan Tambahan `[Keputusan Desainer]`:**
- **Perbandingan Flush:** Pada Mode Pakai Urutan Kembang, bandingkan **kembang terlebih dahulu** (`♦ < ♣ < ♥ < ♠`), baru nilai kartu tertinggi hingga terendah. Pada Mode Tanpa Urutan Kembang, bandingkan langsung nilai kartu tertinggi hingga terendah (seri jika kelima angkanya sama persis).
- **Perbandingan Full House:** Bandingkan nilai **3 kartu (tris)**-nya.
- **Perbandingan Sesama Straight Flush:** Bandingkan **urutan angka Straight-nya terlebih dahulu** (`3-4-5-6-7` terendah hingga `J-Q-K-A-2` tertinggi); jika urutan angkanya sama, pada Mode Pakai Urutan Kembang bandingkan kembangnya (`♦ < ♣ < ♥ < ♠`), sedangkan pada Mode Tanpa Urutan Kembang nilainya seri.
- **Perbandingan Bom terhadap Pair `2`:** Four of a Kind dan Straight Flush memotong **`2` satuan** saja; tidak memotong Pair `2`. Status "ronde terkena Bom" (yang memicu Kumpul `3` di ronde berikutnya) aktif setiap kali sebuah Four of a Kind atau Straight Flush dimainkan untuk memotong kartu `2` satuan lawan.
- **Pass Lock:** Jika pemain memilih **Pass** pada suatu putaran (trick), pemain tersebut tidak boleh masuk lagi pada putaran itu sampai semua pemain lain ikut Pass dan putaran selesai (pemain terakhir yang melempar kartu mendapat giliran bebas baru).
- **Menutup Permainan:** Pemain boleh menghabiskan kartu terakhirnya dengan kombinasi sah apa pun, termasuk kartu `2` atau Bom.
- **Sistem Skor & Penalti Sisa Kartu:**
  - Setiap ronde, pemain yang kalah mendapat poin penalti berdasarkan sisa kartu di tangannya:
    - Jika pemain **belum sempat mengeluarkan kartu sama sekali** selama ronde tersebut (kartu tersisa sama dengan seluruh kartu awalnya setelah kumpul `3`): `sisa × 3`.
    - Selain itu: sisa **10–12 kartu** (`sisa × 2`), sisa **1–9 kartu** (`sisa × 1`).
  - Pemenang ronde mendapat nilai positif sebesar total penalti ketiga pemain yang kalah (zero-sum), dan skor diakumulasikan antar-ronde selama berada di meja yang sama (dengan tombol *Reset Skor* untuk host).

### 5.2 Alur Masuk, Ruangan/Meja, & Mode Bermain
- **Layar Awal (Lobby Entry):**
  - Input **Nama Panggilan** (tanpa akun/password; disimpan di `localStorage` supaya tidak perlu ketik ulang).
  - Pilihan **Mode Kembang** untuk Solo maupun saat Buat Meja: **Pakai Urutan Kembang** (`♦ < ♣ < ♥ < ♠`, bawaan) atau **Tanpa Urutan Kembang (Angka Saja)**.
  - Tiga aksi utama:
    1. **Main Solo (vs Bot):** Langsung masuk ke meja melawan 3 bot yang berjalan penuh di sisi browser tanpa membutuhkan koneksi WebSocket ke server (tidak memerlukan PWA/Service Worker offline-first `[Keputusan Desainer]`).
    2. **Buat Meja:** Membuat ruangan baru dan menghasilkan **kode meja** pendek yang mudah dibaca/diketik (misal 4–6 huruf/angka tanpa karakter membingungkan seperti `O/0`, `I/1`).
    3. **Gabung Meja:** Memasukkan kode meja untuk bergabung ke ruangan yang sudah dibuat.
- **Ruang Tunggu (Waiting Room):**
  - Menampilkan 4 kursi meja. Kursi yang terisi pemain manusia menampilkan nama & status terhubung.
  - Host (pembuat meja) dapat **mengubah Mode Kembang**, **menambah atau menghapus Bot** di kursi kosong kapan saja sebelum ronde dimulai, lalu menekan **Mulai Permainan** begitu 4 kursi terisi (kombinasi manusia + bot).
  - Menampilkan **Kode Meja** dengan tombol salin cepat dan **QR Code / alamat jaringan lokal** (saat server berjalan lokal) agar teman di HP pada Wi-Fi yang sama bisa langsung bergabung tanpa mengetik IP secara manual `[Keputusan Desainer]`.
- **Perubahan Pemain Antar-Ronde & Saat Putus Koneksi `[Keputusan Desainer]`:**
  - Transisi state ruangan mendukung `waiting <-> playing <-> round_end`:
    - **Saat sedang bermain (`playing`) jika pemain terputus:** Kursi ditandai `"Terputus..."` dengan masa tenggang **60 detik**. Host bisa menekan **"Ganti dengan Bot"** lebih cepat, atau setelah 60 detik server otomatis mengaktifkan Bot sementara untuk kursi tersebut agar meja tidak macet. Kursi tetap menyimpan `playerToken` dan kepemilikan skor manusia aslinya—jika pemain kembali memakai `playerToken` yang sama, ia langsung mengambil alih kursinya kembali dari Bot sementara.
    - **Saat jeda antar-ronde (`round_end`):** Jika pemain keluar ke lobi, kursinya otomatis diganti Bot agar pemain lain tetap bisa langsung lanjut ronde berikutnya. Selain tombol **Ronde Berikutnya**, host juga punya tombol **Atur Meja** untuk kembali ke Ruang Tunggu (`waiting`) sambil mempertahankan skor kumulatif (misalnya jika ada teman baru yang ingin masuk menggantikan kursi Bot sebelum ronde berikutnya dimulai).
- **Koneksi Lokal vs Beda Jaringan:**
  - Server yang sama mendukung keduanya:
    - **Lokal (satu Wi-Fi/hotspot):** Jalankan server di 1 PC/laptop (`0.0.0.0`), server menampilkan alamat LAN (misal `http://192.168.x.x:3000`) dan frontend bisa menampilkan QR code menuju link meja tersebut.
    - **Beda jaringan (internet):** Deploy proyek yang sama ke layanan hosting Node.js/WebSocket (atau ekspos sementara memakai Cloudflare Tunnel / ngrok). Link publik yang sama otomatis dipakai untuk berbagi kode meja.

### 5.3 Tampilan & Pengalaman Pengguna (UI/UX)
**Keputusan Pengguna:**
- **Tema Visual:** **Meja Felt Hijau Klasik** (permukaan felt hijau gelap hangat dengan bingkai kayu, kartu putih kontras tinggi dengan angka dan simbol kembang besar yang mudah terbaca).
- **Tata Letak Responsif:**
  - **Desktop / Tablet (Lanskap):** 13 kartu pemain berjajar 1 baris rapi di bagian bawah; 3 lawan ditempatkan di posisi kiri, atas, dan kanan lengkap dengan nama, badge Bot/Manusia, jumlah sisa kartu, status giliran aktif, dan indikator `PASS`; area tengah menampilkan tumpukan kartu terakhir yang dimainkan beserta nama kombinasi dan siapa yang memainkannya; kode meja & tombol papan skor di sudut atas.
  - **HP (Potret — Ramah Jempol):** 13 kartu otomatis tersusun menjadi **2 baris** agar kartu tetap besar dan tidak mudah salah ketuk; 3 lawan diringkas menjadi bar status kompak di bagian atas; area meja tengah lega; tombol aksi (**Urutkan**, **Pass**, **Banting**) berada di bagian bawah yang mudah dijangkau jempol.

**Detail UX Tambahan `[Keputusan Desainer]`:**
- **Interaksi Kartu:** Ketuk/klik kartu untuk memilih (kartu terangkat jelas dengan highlight emas); tombol **Banting** otomatis aktif hanya saat kartu yang dipilih membentuk kombinasi sah yang bisa mengalahkan kartu di meja, sekaligus menampilkan label kombinasinya (misal `Banting (Pair 9)` atau `Banting (Bom 4×K)`).
- **Tombol Urutkan (Sort):** Bisa beralih cepat antara urut **Angka** (`3..2`) dan urut **Kembang** (`♦♣♥♠`).
- **Ringkasan Akhir Ronde:** Modal papan skor setelah 1 pemain habis, menampilkan sisa kartu masing-masing pemain, penalti ronde ini, total skor kumulatif, dan tombol **Ronde Berikutnya** / **Atur Meja** (host) / **Kembali ke Lobi**.
- **Indikator Giliran & Feedback:** Penanda jelas saat giliran pemain aktif (highlight bingkai + teks giliran), badge mode kembang yang sedang aktif di meja, pengumuman singkat di awal ronde ketika aturan **Kumpul `3`** aktif (menampilkan kartu `3` yang dikumpulkan & siapa pemegang `3♠` yang jalan duluan), riwayat singkat langkah terakhir di meja, dan animasi perpindahan kartu yang ringan tanpa membuat HP lambat.

---

## 6. Arsitektur Teknis (Pendekatan 1)

### 6.1 Struktur Proyek (Satu Repositori, 3 Modul)
- **`shared/` (TypeScript murni, tanpa dependensi browser/server):**
  - Model kartu, deck, dan pengacakan.
  - Evaluator & validator kombinasi Capsa Banting (Single, Pair, Tris, 4-of-a-Kind murni, 5-card combos dengan Straight `3..A-2` tanpa `A-2-3-4-5`, opsi Mode Pakai Urutan Kembang vs Tanpa Urutan Kembang, aturan Bom, serta aturan Kumpul `3` & pembuka `3♠`).
  - State machine ronde/permainan yang deterministik (start round, kumpul `3` saat ronde 1 / pasca-Bom, play cards, pass, end trick, calculate scores).
  - **Bot AI:** Mesin pengambil keputusan untuk pemain bot (dapat berjalan di server untuk multiplayer campuran maupun di browser untuk mode Solo).
- **`server/` (Node.js + TypeScript):**
  - Server HTTP (melayani file build frontend statis di produksi + endpoint info jaringan lokal untuk QR code) dan server **WebSocket** untuk sinkronisasi real-time.
  - **Otoritatif (Authoritative Server):** Server memegang deck dan seluruh kartu tiap pemain. Setiap client hanya menerima snapshot state yang sudah disaring (kartu miliknya sendiri + jumlah kartu lawan + kartu di meja + skor + giliran).
  - **Manajemen Ruangan:** In-memory room store dengan kode ruangan unik, pembersihan ruangan idle otomatis, dan timer giliran bot yang natural (~700–1200 ms agar manusia mudah mengikuti jalannya kartu).
  - **Reconnect & Ketahanan Koneksi `[Keputusan Desainer]`:**
    - Setiap pemain mendapat `playerToken` rahasia yang disimpan di `sessionStorage` browser.
    - Jika tab ter-refresh atau koneksi HP terputus sebentar, client otomatis menyambung ulang dengan `roomCode + playerToken` dan langsung kembali ke kursinya tanpa kehilangan kartu.
    - Saat pemain terputus saat `playing`, statusnya ditandai `"Terputus..."` selama masa tenggang **60 detik**; host dapat memilih **"Ganti dengan Bot"** kapan saja, atau setelah 60 detik server otomatis mengaktifkan Bot sementara agar meja tidak macet. Kursi tetap menyimpan `playerToken` dan skor pemain aslinya sehingga manusia dapat mengambil alih kembali kursinya jika menyambung lagi.
    - Jika host keluar/terputus permanen, hak host otomatis berpindah ke pemain manusia aktif berikutnya.
- **`client/` (React + Vite + TypeScript):**
  - Antarmuka web responsif (Lobi, Ruang Tunggu, Meja Permainan, Papan Skor).
  - Abstraksi transport yang menyatukan dua mode dengan antarmuka UI yang sama persis:
    - **Local Client Controller** (untuk Solo vs Bot, langsung menjalankan `shared/` engine di browser tanpa WebSocket).
    - **WebSocket Client** (untuk Multiplayer lokal & online, termasuk auto-reconnect).

### 6.2 Strategi Bot AI `[Keputusan Desainer]`
- Satu tingkat kesulitan seimbang (kasual-cerdas):
  - Pada giliran bebas, bot memprioritaskan membuang kombinasi 5 kartu atau pair/tris bernilai rendah lebih dulu agar tidak menyisakan kartu "sampah", sambil menghindari memecah Bom atau membuang kartu `2` terlalu awal.
  - Saat merespons kartu di meja, bot memilih kombinasi terendah yang sah untuk mengalahkan meja; bot hanya memakai kartu `2` atau Bom ketika memang diperlukan (misal lawan sisa kartu sedikit atau lawan melempar kartu tinggi/2).
  - Jika ada lawan yang tinggal 1–2 kartu, bot bermain lebih defensif dengan menahan/memotong menggunakan kartu tertinggi agar lawan tidak langsung habis.

---

## 7. Yang Diserahkan ke Builder (Left to the Builder)

Bagian berikut sengaja tidak dikunci di dokumen ini agar builder dapat memilih implementasi yang paling bersih saat menyusun rencana:
- Pemilihan library spesifik untuk WebSocket (`ws` vs `socket.io`), styling CSS (Tailwind vs CSS Modules), generator QR code, dan test runner (`vitest`).
- Struktur file internal di dalam `shared/`, `server/`, dan `client/`, serta skema persis pesan WebSocket.
- Detail animasi kartu, efek suara opsional (dengan tombol mute), dan tuning detail heuristik Bot AI.
- Konfigurasi script `npm` untuk menjalankan development mode, build produksi, dan start server lokal (`npm run dev`, `npm run build`, `npm start`) serta panduan singkat deploy/tunnel di `README.md`.
