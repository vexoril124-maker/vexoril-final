# Vexoril AI

Project React + Vite + Supabase + OpenRouter untuk deployment ke Vercel.

## 1. Persiapan Supabase
1. Buat project Supabase.
2. Buka SQL Editor.
3. Jalankan seluruh isi `supabase/schema.sql`.
4. Salin Project URL dan anon/public key dari Project Settings → API.

## 2. Environment Variables di Vercel
Buka Project Settings → Environment Variables dan tambahkan:

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | URL project Supabase |
| `VITE_SUPABASE_ANON_KEY` | anon/public key Supabase |
| `OPENROUTER_API_KEY` | API key OpenRouter |
| `OPENROUTER_MODEL` | `openrouter/auto` |

`OPENROUTER_API_KEY` harus menjadi server environment variable tanpa awalan `VITE_`.
Jangan pernah memasukkan Supabase `service_role` key ke frontend.

## 3. Deploy
1. Upload/push seluruh isi folder project ini ke repository GitHub.
2. Import repository di Vercel.
3. Framework preset: Vite.
4. Build command: `npm run build`.
5. Output directory: `dist`.
6. Tambahkan environment variables seperti di atas.
7. Deploy.

Vercel akan menjalankan API serverless dari `api/chat.js`.

## 4. Menjadikan akun sebagai admin
1. Daftar akun melalui aplikasi.
2. Di Supabase → Table Editor → `profiles`, cari baris akun tersebut.
3. Salin nilai `id`.
4. Buka SQL Editor dan jalankan perintah berikut dengan UUID akun yang benar:

```sql
update public.profiles
set role = 'admin'
where id = 'UUID_AKUN_ADMIN';
```

Refresh aplikasi. Menu Admin Dashboard akan muncul untuk akun tersebut.
Jangan mengubah role lewat browser/client.

## 5. Catatan fitur
- Login dan registrasi menggunakan Supabase Auth.
- Riwayat chat dan pesan tersimpan di Supabase.
- Permintaan AI diproses melalui `/api/chat`; API key OpenRouter tetap di server.
- Panel Premium saat ini berupa tampilan dasar. Sistem pembayaran, verifikasi pembayaran, dan aktivasi otomatis belum diintegrasikan.
- Admin Dashboard saat ini merupakan panel dasar, bukan sistem manajemen pengguna lengkap.
- Pemilihan model mengikuti model yang disediakan OpenRouter dan dapat berubah ketersediaannya.

## 6. Jika terjadi error
- Pastikan semua environment variables sudah diisi dan deployment diulang.
- Pastikan SQL `schema.sql` sudah dijalankan.
- Pastikan Vercel memakai root directory project yang berisi `package.json`.
- Periksa deployment log terbaru, bukan deployment lama.
