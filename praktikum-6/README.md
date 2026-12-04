# API Wisata Sulawesi Tengah

Layanan REST API dan GraphQL berbasis Node.js (core module `http`, `fs/promises`, `path`, `crypto` serta package `graphql`) untuk mengelola data destinasi wisata Sulawesi Tengah, data wilayah kabupaten/kota, autentikasi API key dan JWT, serta informasi cuaca terkini dari Open-Meteo.

---

## 1. Struktur Repository

```text
praktikum-api/praktikum-6/
├── data/
│   ├── destinations.json   # Data destinasi wisata Sulawesi Tengah
│   ├── regions.json        # Data kabupaten/kota beserta koordinat cuaca
│   ├── users.json          # [Buat sendiri] Data akun pengguna (diabaikan Git)
│   └── api-keys.json       # [Buat sendiri] Daftar API key klien (diabaikan Git)
├── .env                    # [Buat sendiri] Konfigurasi TOKEN_SECRET (diabaikan Git)
├── .gitignore              # Daftar file sensitif & folder yang tidak diunggah ke Git
├── bedah-token.js          # Utilitas untuk memeriksa header & payload token JWT
├── buat-user.js            # Skrip CLI untuk membuat akun di data/users.json
├── package.json            # Metadata proyek & dependensi (graphql)
├── package-lock.json       # Pengunci versi dependensi npm
├── README.md               # Dokumentasi penggunaan repository ini
├── server.js               # Kode utama server HTTP (REST v1, REST v2, & GraphQL)
└── test-praktikum6.js      # Suite pengujian otomatis REST, Auth, & GraphQL
```

---

## 2. Cara Menjalankan dari Repository yang Baru Di-Clone

Prasyarat: **Node.js versi 20.6 atau lebih baru** (diperlukan untuk opsi `--env-file`).

1. **Clone repository dan masuk ke direktori proyek:**
   ```bash
   git clone https://github.com/mohyusfi/praktikum-api.git
   cd praktikum-api/praktikum-6
   ```

2. **Pasang dependensi (`node_modules/`):**
   ```bash
   npm install
   ```
   *(Catatan untuk pengguna Windows PowerShell: jika muncul error kebijakan eksekusi skrip, jalankan `npm.cmd install` atau gunakan Command Prompt / Git Bash).*

3. **Buat ketiga file konfigurasi lokal yang tidak disertakan di repository** (lihat Bagian 3 di bawah).

4. **Jalankan server dengan membaca file `.env`:**
   ```bash
   node --watch --env-file=.env server.js
   ```
   Server akan berjalan pada `http://localhost:3000`. Jika dijalankan tanpa `--env-file=.env`, server akan langsung berhenti karena `TOKEN_SECRET` belum diatur.

5. **Jalankan pengujian otomatis:**
   ```bash
   npm test
   ```
   Perintah ini menjalankan `node --test test-praktikum6.js` menggunakan direktori data sementara yang terisolasi (tidak mengubah file di `data/`).

---

## 3. File yang Harus Dibuat Sendiri

Demi keamanan, file berikut tercantum pada `.gitignore` dan **tidak disimpan di repository**. Buat ketiga file ini sebelum menjalankan server:

### A. File `.env`
Buat file `.env` di folder root proyek (sejajar dengan `server.js`):
```env
TOKEN_SECRET=ganti-dengan-kalimat-rahasia-jwt-milik-anda
```

### B. File `data/users.json`
File ini menyimpan akun pengguna (`admin`, `editor`, `viewer`) beserta *salt* dan hash kata sandi untuk `POST /login`. Buat menggunakan skrip `buat-user.js`:
```bash
node buat-user.js <username> <password> <admin|editor|viewer>
```
Contoh:
```bash
node buat-user.js editor GANTI-PASSWORD-EDITOR editor
node buat-user.js admin GANTI-PASSWORD-ADMIN admin
```

### C. File `data/api-keys.json`
Buat file `data/api-keys.json` untuk mendaftarkan API key aplikasi klien yang diizinkan mengakses API melalui header `x-api-key`:
```json
[
  {
    "client": "Aplikasi Wisata Sulteng (Android)",
    "key": "GANTI-DENGAN-API-KEY-KLIEN-1"
  },
  {
    "client": "Website Dinas Pariwisata",
    "key": "GANTI-DENGAN-API-KEY-KLIEN-2"
  }
]
```

---

## 4. Daftar Versi API dan Tanggal Berakhirnya `v1`

| Versi / Antarmuka | Status | Tanggal Berakhir (*Sunset*) | Keterangan |
| :--- | :--- | :--- | :--- |
| **REST `v1`** | *Deprecated* (Akan Dihentikan) | **30 Juni 2027** (`Wed, 30 Jun 2027 00:00:00 GMT`) | Format lama dengan field `"region"` berisi nama daerah (mis. `"Poso"`). Setiap respons `v1` menyertakan header HTTP `Sunset`. |
| **REST `v2`** | **Aktif (Direkomendasikan)** | Tidak ada | Format terbaru dengan relasi `"regionId"` (angka), mendukung filter `?regionId=<id>` pada `/v2/destinations`, serta menyediakan endpoint `/v2/regions`. |
| **GraphQL (`/graphql`)** | **Aktif** | Tidak ada (tanpa nomor versi) | Evolusi schema tanpa versi baru. Pada `type Weather`, field `windSpeed` ditandai `@deprecated(reason: "Gunakan windSpeedKmh sebagai pengganti")` dan digantikan oleh `windSpeedKmh`. |

### Pemberitahuan Berakhirnya Layanan `v1`
- Layanan **REST API `v1`** akan dihentikan pada **30 Juni 2027** (`2027-06-30T00:00:00Z`).
- Setiap respons dari endpoint `v1` otomatis menyertakan header:
  ```http
  Sunset: Wed, 30 Jun 2027 00:00:00 GMT
  ```
- Aplikasi klien yang masih memakai `v1` disarankan segera bermigrasi ke `v2`.

---

## 5. Cara Memilih Versi pada Request REST

Klien dapat menentukan versi API REST melalui salah satu dari dua cara berikut:

1. **URI Versioning (Awalan Alamat):**
   - `GET /v1/destinations/1`
   - `GET /v2/destinations/1`

2. **Header Versioning (`x-api-version`):**
   - Gunakan alamat tanpa awalan versi (misalnya `GET /destinations/1`) dengan menyertakan header `x-api-version: 1` atau `x-api-version: 2`.

3. **Penanganan Error Versi:**
   - Jika request REST tidak memakai awalan `/v1` atau `/v2` dan tidak menyertakan header `x-api-version`, server menjawab **`400 Bad Request`** dengan pesan yang menjelaskan kedua cara menyebut versi.
   - Jika header `x-api-version` bernilai selain `1` atau `2`, server menjawab **`400 Bad Request`**.

---

## 6. Autentikasi dan Daftar Endpoint

### Header Autentikasi
- `x-api-key: <api_key>` — **Wajib** pada seluruh endpoint.
- `Authorization: Bearer <token>` — **Wajib** pada endpoint `/me` serta operasi tulis (`POST`, `PUT`, `DELETE`) dan mutasi GraphQL sesuai hak akses (*role*).

### Daftar Endpoint

| Method | Endpoint | Autentikasi / Role | Keterangan |
| :--- | :--- | :--- | :--- |
| `POST` | `/login` | API Key | Login pengguna untuk memperoleh token JWT |
| `GET` | `/me` | API Key + JWT | Menampilkan identitas dan sisa masa berlaku token pengguna |
| `GET` | `/v1/destinations` | API Key | Daftar destinasi format `v1` (mendukung `?category=`, disertai header `Sunset`) |
| `GET` | `/v1/destinations/:id` | API Key | Detail destinasi format `v1` (disertai header `Sunset`) |
| `POST` | `/v1/destinations` | API Key + JWT (`admin`/`editor`) | Tambah destinasi format `v1` (menerima `region` teks) |
| `PUT` | `/v1/destinations/:id` | API Key + JWT (`admin`/`editor`) | Ubah destinasi format `v1` |
| `DELETE` | `/v1/destinations/:id` | API Key + JWT (`admin`) | Hapus destinasi |
| `GET` | `/v2/destinations` | API Key | Daftar destinasi format `v2` (mendukung `?category=` dan `?regionId=`) |
| `GET` | `/v2/destinations/:id` | API Key | Detail destinasi format `v2` |
| `POST` | `/v2/destinations` | API Key + JWT (`admin`/`editor`) | Tambah destinasi format `v2` (menerima `regionId`) |
| `PUT` | `/v2/destinations/:id` | API Key + JWT (`admin`/`editor`) | Ubah destinasi format `v2` |
| `DELETE` | `/v2/destinations/:id` | API Key + JWT (`admin`) | Hapus destinasi |
| `GET` | `/v2/regions` | API Key | Daftar wilayah kabupaten/kota Sulawesi Tengah |
| `GET` | `/v2/regions/:id` | API Key | Detail wilayah berdasarkan ID |
| `POST` | `/graphql` | API Key (+ JWT untuk mutasi) | Query & mutasi GraphQL (`destinations`, `regions`, `weather`) |

*(Catatan: seluruh endpoint `/destinations` dan `/regions` di atas juga dapat dipanggil tanpa awalan versi dengan header `x-api-version: 1` atau `x-api-version: 2`, dengan catatan `/regions` hanya tersedia pada versi `2`).*

### Contoh Query GraphQL (`POST /graphql`)

```graphql
query {
  region(id: 1) {
    name
    weather {
      temperature
      windSpeedKmh
      humidity
      time
    }
  }
}
```

---

## Tim Penyusun

- **ALIFIAS** (`Alifias77`, `F5512520099`) — Validasi input REST/JWT, perbaikan skrip `package.json`, dan suite pengujian otomatis (`test-praktikum6.js`)
- **Akhsan Maulana R.** (`F5512530114`) — Pengujian API, dokumentasi, dan penyusunan laporan Praktikum 6

