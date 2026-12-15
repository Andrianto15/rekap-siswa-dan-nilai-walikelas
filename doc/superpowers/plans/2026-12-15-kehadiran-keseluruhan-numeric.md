# Implementation Plan: Rombak Kehadiran Keseluruhan (Input Angka Bulanan S/I/A/D)

## Ringkasan Desain & Arsitektur

1. **Tabel Baru `public.kehadiran_keseluruhan`:**
   - Menyimpan angka rekap bulanan per siswa (`siswa_id`, `semester_id`, `tahun`, `bulan`, `sakit`, `izin`, `alpa`, `dispen` integer `0..31`, `created_at`, `updated_at`, `deleted_at`).
   - Partial unique index `uq_kehadiran_keseluruhan_siswa_periode` pada `(siswa_id, semester_id, tahun, bulan) where deleted_at is null`.
   - RLS ketat: hanya `Admin` dan `Wali Kelas` aktif (`guru_kelas` dengan `deleted_at is null`) untuk kelas binaannya.
   - Tabel `kehadiran` eksisting tetap dipakai penuh untuk `Kehadiran Mapel`.
2. **Helper Murni (`src/lib/kehadiran-keseluruhan.ts`):**
   - `sanitizeAttendanceCount` (integer aman `0..31`).
   - `resolveKeseluruhanKelasAccess` (Admin pilih semua kelas; Wali Kelas terkunci ke kelas diampu dan mengabaikan manipulasi `kelasId`; guru tanpa kelas diblokir akses/inputnya).
   - `buildMonthlyCountsMap`, `hasKehadiranKeseluruhanChanges`, `aggregateKehadiranKeseluruhan`, `sumKehadiranKeseluruhanTotals`.
   - `partitionKehadiranKeseluruhanSave` (partisi insert, update, soft-delete saat seluruh nilai 0 agar kompatibel dengan partial unique index tanpa error `42P10`).
3. **Halaman Rekap (`/kehadiran`) & Input (`/kehadiran/input?type=keseluruhan`):**
   - Rekap dan input terpisah (konsisten dengan `Kehadiran Mapel` dan modul `Nilai`).
   - Mode `Kehadiran Keseluruhan` di `/kehadiran` menampilkan rekap bulanan atau penjumlahan semester tanpa kolom `Aksi`/modal riwayat tanggal.
   - Mode `Kehadiran Keseluruhan` di `/kehadiran/input` menampilkan pemilih kelas berbasis role, pemilih bulan, dan input angka `S`, `I`, `A`, `D` responsif (mobile card `grid-cols-2 sm:grid-cols-4` dengan target sentuh 44px, tabel desktop `>=md`, dark mode, live total, tombol `Simpan Presensi` berbasis dirty-state).
4. **Sinkronisasi Modul Lain:**
   - `/dashboard`: kartu ringkasan absensi bulan berjalan membaca `kehadiran_keseluruhan`.
   - `/admin/data`: tab Kehadiran membaca `kehadiran_keseluruhan` dan mengarahkan `Edit Presensi` ke `/kehadiran/input?type=keseluruhan&kelasId=...`.
