# Jejak Perjalanan — Google Maps Timeline Animator (9:16 Reels / TikTok)

Aplikasi web untuk mengubah file riwayat lokasi Google Maps (`Linimasa.json` / `Timeline.json`) menjadi video animasi perjalanan bergaya **Cinematic 9:16 (1080p MP4)** yang siap dibagikan ke Instagram Reels, TikTok, dan YouTube Shorts.

**Live Demo:** https://jejak-perjalanan.ijalproject.workers.dev

> **100% Privat & Aman:** Seluruh file `Linimasa.json` diproses sepenuhnya di browser kamu (client-side). Data lokasi tidak pernah di-upload atau disimpan ke server mana pun.

---

## Fitur Utama

- **Format Vertikal 9:16 (Reels / TikTok / Shorts)** dengan overlay HUD tanggal, koordinat, total jarak (KM), dan jumlah hari aktif.
- **Beragam Pilihan Peta:**
  - **Satelit Gelap** (Esri World Imagery — gratis tanpa API key)
  - **CARTO Dark Matter, CARTO Positron (Light), CARTO Voyager** (Vector GL, bisa pakai API key gratis dari CARTO)
  - **OpenFreeMap Dark & Midnight Blue Fiord** (Vector, gratis tanpa API key)
  - **Filter Peta Bersih:** otomatis menyembunyikan sungai dan label kecil yang ramai.
- **Nama Kota Otomatis:** nama kota yang benar-benar kamu kunjungi muncul dengan animasi *fade-in* tepat saat rute tiba di kota tersebut.
- **Kamera Sinematik Pintar:**
  - *Camera Deadzone* di dalam kota supaya kamera tetap tenang dan tidak bikin pusing.
  - Deselerasi & *look-ahead zoom* halus saat perjalanan jauh antar kota (>100 km).
  - **Outro Zoom-Out** di akhir video untuk menampilkan seluruh rute perjalanan secara penuh.
- **Offline Frame-by-Frame Render MP4 1080p:** hasil video `1080×1920` (30 FPS, 14 Mbps H.264) dirender presisi frame demi frame tanpa lag atau *frame drop*.
- **Filter Privasi & GPS Glitch:** otomatis menyaring lonjakan GPS dan menyediakan opsi sensor area rumah (~1,2 km).
- **Mendukung Semua Format Google Maps Timeline:** Android on-device export (`semanticSegments`), iOS on-device export, serta arsip lama Google Takeout (`Records.json` & `Semantic Location History`).

---

## Cara Pakai

### 1. Ekspor Data Linimasa dari Google Maps (HP)

**Android:**
1. Buka **Pengaturan (Settings)** HP → **Lokasi (Location)**.
2. Pilih **Layanan lokasi (Location services)** → **Linimasa (Timeline)**.
3. Pilih akun Google kamu → ketuk **Ekspor data Linimasa (Export Timeline data)**.
4. Simpan file `.json` (biasanya bernama `Linimasa.json` atau `Timeline.json`) lalu pindahkan ke PC/laptop.

**iPhone (iOS):**
1. Buka aplikasi **Google Maps** → ketuk **foto profil** di pojok kanan atas.
2. Pilih **Linimasa Anda (Your Timeline)**.
3. Ketuk ikon **titik tiga (`⋮`)** → **Pengaturan lokasi dan privasi**.
4. Scroll ke bawah → ketuk **Ekspor data Linimasa (Export Timeline data)** lalu simpan ke *Files*.

### 2. Buat & Render Animasi

1. Buka **https://jejak-perjalanan.ijalproject.workers.dev** (disarankan pakai **Chrome** atau **Edge** terbaru di desktop agar render MP4 1080p berjalan optimal).
2. **Drag & drop** file `Linimasa.json` / `Timeline.json` kamu ke kotak upload di panel kanan.
3. Atur tampilan sesuai selera:
   - **Rentang Waktu:** pilih *Semua*, *1 Tahun*, *90 Hari*, *30 Hari*, atau tanggal khusus.
   - **Judul Overlay & Warna Jejak:** pilih *Electric Cyan*, *Sunset Gold*, *Neon Magenta*, atau *Emerald Pulse*.
   - **Peta Dasar & Mode Kamera:** default memakai *Satelit Gelap* + *Auto Follow 3D*.
   - *(Opsional)* Jika ingin memakai peta **CARTO**, klik link **Ambil gratis** ke https://carto.com/basemaps/apikey, masukkan email, lalu tempel API key gratisnya di kolom yang tersedia.
   - *(Opsional)* Centang **Sensor Area Rumah** jika ingin menyamarkan radius ~1,2 km di sekitar rumah sebelum upload ke media sosial.
4. Klik **Render & Download MP4 1080p** — tunggu progres render selesai hingga file `jejak-perjalanan-1080p-9x16.mp4` otomatis terunduh.

---

## Menjalankan Secara Lokal

Tidak perlu instalasi package apa pun (cukup **Node.js**):

```bash
git clone https://github.com/fahrisyad-max/jejak-perjalanan.git
cd jejak-perjalanan
node server.js
```

Lalu buka **http://127.0.0.1:3456** di browser.

---

## Deploy Sendiri ke Cloudflare Workers

Aplikasi ini 100% statis (folder `public/`), sehingga sangat mudah di-deploy gratis ke Cloudflare Workers:

```bash
npm install --global cf
cf auth login
cf deploy public
```

---

## Struktur Proyek

```text
jejak-perjalanan/
├── public/
│   ├── index.html   # Tampilan studio 9:16 & panel kontrol
│   ├── styles.css   # Styling dark/light HUD & layout responsif
│   ├── parser.js    # Parser universal Google Maps Timeline + filter GPS & privasi
│   ├── cities.js    # Daftar kota Indonesia & regional + matcher lokasi singgah
│   └── app.js       # Engine peta MapLibre GL, kamera sinematik & renderer MP4 1080p
├── server.js        # Server statis lokal ringan (zero-dependency Node.js)
├── .gitignore       # Mencegah data lokasi pribadi & build output ikut ter-commit
└── README.md        # Panduan penggunaan
```
