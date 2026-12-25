# Panduan deploy (ikuti urutan)

1. **Firebase Console**: Authentication > Sign-in method: aktifkan Email/Password dan Google. Settings > Authorized domains: tambahkan vexorilai.my.id (dan www jika dipakai).
2. **Supabase > SQL Editor**: jalankan supabase/migrasi-firebase.sql setelah mengganti GANTI_PROJECT_ID (2 tempat di fungsi app_user_id).
3. **Supabase > Authentication > Third-Party Auth**: tambah integrasi Firebase dengan Project ID yang sama.
4. **Vercel > Environment Variables**, pastikan ada:
   VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET,
   VITE_FIREBASE_MESSAGING_SENDER_ID, VITE_FIREBASE_APP_ID, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY,
   SUPABASE_SERVICE_ROLE_KEY, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, OPENROUTER_API_KEY.
   Opsional: IMAGE_MODEL, SITE_URL. Node.js Version: 22.x atau lebih baru.
5. **GitHub**: unggah isi ZIP menimpa file lama (jangan hapus repo), lalu tunggu deploy "Ready".
6. **Tes**: akun lama (Google, atau Daftar ulang dengan email sama lalu verifikasi), akun baru, riwayat chat, kirim gambar/PDF, buat gambar, voice chat, upload bukti bayar, dashboard admin.

## Catatan
- Password lama Supabase tidak pindah ke Firebase.
- Buat gambar hanya untuk Premium dan admin. Pasang batas kredit pada key OpenRouter.
- Voice chat memakai fitur browser (Chrome/Edge/Safari); tidak semua browser mendukung.
- Jika ada masalah: di Vercel kembalikan deployment sebelumnya.
