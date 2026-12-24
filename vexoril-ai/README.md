# Vexoril AI

Starter project Vexoril AI: React + Vite, Supabase Auth/Postgres, OpenRouter, dan Vercel Serverless Function.

## Isi fitur saat ini
- Daftar dan masuk menggunakan Supabase Auth (email/password).
- Chat AI melalui OpenRouter.
- Pilihan model terbatas pada model yang disediakan di UI dan API.
- Riwayat percakapan dan pesan tersimpan di Supabase.
- Tata letak responsif untuk desktop dan ponsel.
- API key OpenRouter hanya digunakan di server (`/api/chat.js`), tidak dikirim ke browser.

> Ini adalah fondasi aplikasi yang bisa dijalankan, bukan produk final. Fitur admin, paket Premium/QRIS, generator gambar, streaming jawaban, dan manajemen pengguna belum dibuat.

## 1. Buat project Supabase
1. Buat project di https://supabase.com.
2. Buka **Project Settings → API**.
3. Salin Project URL dan `anon` / publishable key.
4. Buka **SQL Editor**, jalankan seluruh isi `supabase/schema.sql`.
5. Buka **Authentication → Providers → Email** dan pastikan Email provider aktif.
6. Untuk uji coba, kamu dapat menonaktifkan Confirm email di Authentication settings. Untuk penggunaan publik, lebih baik aktifkan konfirmasi email.

## 2. Siapkan OpenRouter
1. Buat API key di https://openrouter.ai/keys.
2. Tambahkan saldo/kredit atau pilih model yang tersedia sesuai akun.
3. Model default adalah `openrouter/auto`. Model tertentu mungkin memerlukan kredit atau akses tersendiri.

## 3. Environment Variables
Buat file `.env` lokal (salin dari `.env.example`) untuk pengembangan:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY
OPENROUTER_API_KEY=YOUR_OPENROUTER_API_KEY
OPENROUTER_MODEL=openrouter/auto
SITE_URL=http://localhost:5173
```

Penting:
- `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` adalah konfigurasi publik Supabase. Keamanan data tetap bergantung pada RLS yang sudah disediakan.
- `OPENROUTER_API_KEY` dan `OPENROUTER_MODEL` adalah variabel server. Jangan beri awalan `VITE_`, jangan masukkan key ke source code, dan jangan commit `.env`.
- Jangan pernah memakai Supabase `service_role` key di frontend. Starter ini tidak memerlukannya.

## 4. Jalankan di komputer
```bash
npm install
npm run dev
```
Buka alamat lokal yang ditampilkan Vite. Catatan: `vite dev` hanya menjalankan frontend; endpoint `/api/chat` adalah Vercel Function. Untuk menguji chat secara lokal, pasang Vercel CLI (`npm i -g vercel`), jalankan `vercel login` dan `vercel link`, lalu jalankan `vercel dev` (atau `npm run dev:vercel`) dari folder project. Pastikan environment variables sudah tersedia di file `.env` atau diambil dari project Vercel.

## 5. Deploy ke Vercel
1. Upload/push seluruh isi folder project ini ke repository GitHub.
2. Di Vercel pilih **Add New → Project**, impor repository tersebut.
3. Framework preset: Vite (biasanya terdeteksi otomatis).
4. Tambahkan Environment Variables berikut di Project Settings → Environment Variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `OPENROUTER_API_KEY`
   - `OPENROUTER_MODEL` (isi `openrouter/auto`)
   - `SITE_URL` (isi URL domain Vercel kamu, misalnya `https://nama-project.vercel.app`)
5. Pastikan Build Command `npm run build` dan Output Directory `dist`.
6. Deploy. Jika mengubah environment variables, lakukan redeploy agar nilainya digunakan.
7. Di Supabase → Authentication → URL Configuration, set **Site URL** ke domain Vercel dan tambahkan domain tersebut ke **Redirect URLs**.

## 6. Tes setelah deploy
- Buka domain Vercel dan daftar akun.
- Masuk, kirim pesan singkat, lalu pastikan balasan muncul.
- Periksa tabel `conversations` dan `messages` di Supabase.
- Jika ada error, buka Vercel → Project → Functions → `/api/chat` → Logs.

## Troubleshooting
- **Layar kosong:** buka Vercel deployment logs dan browser console; pastikan semua file `src/` ikut ter-upload, build berhasil, dan environment variables Vite sudah benar.
- **"Server belum dikonfigurasi":** cek semua environment variables di Vercel lalu redeploy.
- **401 / sesi tidak valid:** keluar lalu masuk kembali; periksa Supabase URL dan anon key.
- **OpenRouter 401:** API key salah/tidak aktif.
- **OpenRouter 402:** saldo/kredit atau akses model tidak mencukupi.
- **Tabel tidak ditemukan / permission denied:** jalankan `supabase/schema.sql` dan pastikan RLS aktif.
- **Email tidak bisa daftar:** cek Email provider dan pengaturan konfirmasi email di Supabase.

## Struktur
```text
vexoril-ai/
├── api/
│   └── chat.js
├── src/
│   ├── App.jsx
│   ├── main.jsx
│   ├── supabase.js
│   └── styles.css
├── supabase/
│   └── schema.sql
├── .env.example
├── .gitignore
├── index.html
├── package.json
└── vite.config.js
```
