# AGENTS.md — Panduan Kontribusi Khusus Praktikum 6

Dokumen ini memandu agent anggota kelompok untuk berkontribusi **khusus di folder `praktikum-6/`** pada repository `mohyusfi/praktikum-api` agar setiap anggota muncul di daftar **Contributors** GitHub tanpa merusak hasil Praktikum 6.

## Batasan Ruang Lingkup
- Batasi seluruh perubahan **hanya di dalam folder `praktikum-6/`**. Biarkan folder lain (`Go_Rest/`, `graphql/`, `praktikum-2/`, `praktikum-5.zip`) tetap utuh.
- Pertahankan seluruh fitur Praktikum 6 di `praktikum-6/server.js` tetap berfungsi (`/v1`, `/v2`, header `Sunset`, filter `?regionId=`, header `x-api-version`, dan GraphQL `windSpeedKmh` + `@deprecated` pada `windSpeed`).
- Pertahankan dependensi hanya menggunakan core module Node.js dan package `graphql`.
- Jaga agar file rahasia (`praktikum-6/.env`, `praktikum-6/data/users.json`, `praktikum-6/data/api-keys.json`) dan `praktikum-6/node_modules/` tetap berada di luar Git.

## Syarat Wajib Muncul di GitHub Contributors
1. **Email Git cocok dengan GitHub:** `git config user.email` harus sama persis dengan email terverifikasi di akun GitHub anggota (atau email `@users.noreply.github.com` miliknya).
2. **Commit masuk ke branch `main`:** GitHub hanya menghitung kontributor dari commit yang sudah tergabung di branch `main`.
3. **Akses push / PR:** Pemilik repo mengundang anggota via **Settings → Collaborators**, atau anggota melakukan **Fork → Pull Request** ke `main`.

## Langkah Kerja untuk Agent Teman
Jalankan langkah berikut secara berurutan. Berhenti dan tanyakan ke pengguna jika nama lengkap, NIM/stambuk, atau email GitHub belum diketahui.

1. **Sinkronkan repository terbaru**
   - Jalankan `git pull origin main` (atau `git clone https://github.com/mohyusfi/praktikum-api.git` jika belum ada).
   - *Selesai jika:* working tree berada di `main` terbaru dan `git status` bersih.

2. **Verifikasi identitas Git anggota**
   - Jalankan `git config user.name` dan `git config user.email`.
   - Atur secara lokal di repo ini agar cocok dengan akun GitHub anggota:
     ```bash
     git config user.name "Nama Lengkap Anggota"
     git config user.email "email-github-anggota@contoh.com"
     ```
   - *Selesai jika:* `user.name` berupa nama lengkap dan `user.email` cocok dengan akun GitHub anggota.

3. **Buat branch khusus anggota**
   - Jalankan `git switch -c praktikum-6/<nama-panggilan>` dari `main`.
   - *Selesai jika:* `git branch --show-current` menampilkan `praktikum-6/<nama-panggilan>`.

4. **Tambahkan kontribusi di `praktikum-6/`**
   - Edit `praktikum-6/README.md`: tambahkan bagian `## Tim Penyusun` di paling bawah (jika belum ada), lalu masukkan baris baru berisi nama lengkap, NIM/stambuk, dan peran anggota pada Praktikum 6.
   - *Selesai jika:* `git status` hanya menampilkan file di dalam `praktikum-6/` yang memang dimaksudkan untuk diubah dan tidak ada file sensitif.

5. **Commit, push, dan gabungkan ke `main`**
   - Jalankan:
     ```bash
     git add praktikum-6/README.md
     git commit -m "docs(praktikum-6): tambah kontributor <Nama>"
     git push -u origin praktikum-6/<nama-panggilan>
     ```
   - Buat **Pull Request** ke `main` di GitHub (atau merge ke `main` lalu `git push origin main` jika sudah menjadi collaborator).
   - *Selesai jika:* commit anggota sudah tergabung di `origin/main` dan akun GitHub anggota muncul pada riwayat commit serta daftar **Contributors** repository.
