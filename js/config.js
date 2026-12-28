/**
 * Konfigurasi Aplikasi Stok Opname KP5
 * - Database Teks   : Supabase (cepat ~150ms)
 * - Foto Dokumentasi: Google Drive folder "Dokumentasi Stok Opname KP5" via Apps Script
 */
window.APP_CONFIG = {
  SUPABASE_URL: 'https://bsfvkdlwefwdqptjadyp.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_rTgnVHw5XFvLHCdAR8zOIQ_JD7cy9Yk',
  DRIVE_FOLDER_NAME: 'Dokumentasi Stok Opname KP5',
  GAS_WEB_APP_URL: 'https://script.google.com/macros/s/AKfycbwSGc9WgHNtJjPfisijHzg3NPVB5Crtp4EU4zqBkdaGzF9kA_66gM3E-C52ZRm1E5n6IQ/exec',

  // Daftar Nama User yang diizinkan mengakses tombol "Reset Hasil Stok Opname".
  // Untuk menambah user baru nanti, cukup tambahkan baris baru di bawah ini (pakai tanda kutip dan koma).
  RESET_ALLOWED_USERS: [
    'Dasema Hulu',
    'Masliana'
  ]
};
