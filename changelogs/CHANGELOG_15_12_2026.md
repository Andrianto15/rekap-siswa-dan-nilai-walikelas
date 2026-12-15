# Changelog 15-12-2026

## Versi 0.3.34
### Rombak Fitur Kehadiran Keseluruhan (Input Angka Bulanan S/I/A/D & Isolasi Akses Wali Kelas)
- **Skema Database & Keamanan RLS (`supabase/migrations/20261215000001_add_kehadiran_keseluruhan_table.sql`, `supabase/schema.sql`, `src/lib/types.ts`)**:
  - Menambahkan tabel baru `public.kehadiran_keseluruhan` untuk menyimpan angka ketidakhadiran bulanan (`sakit`, `izin`, `alpa`, `dispen` integer `0..31`) per `siswa_id`, `semester_id`, `tahun`, dan `bulan` lengkap dengan `created_at`, `updated_at` (trigger `handle_updated_at()`), serta soft-delete (`deleted_at`).
  - Menambahkan partial unique index `uq_kehadiran_keseluruhan_siswa_periode` untuk record aktif (`where deleted_at is null`).
  - Menerapkan Row Level Security (RLS) ketat pada `kehadiran_keseluruhan`: hanya Admin dan Wali Kelas terdaftar di `guru_kelas` aktif (`deleted_at is null`) yang dapat melihat atau mengubah data siswa kelas binaannya.
  - Menambahkan interface TypeScript `KehadiranKeseluruhan` pada `src/lib/types.ts`.
- **Helper Murni Logika Presensi Keseluruhan (`src/lib/kehadiran-keseluruhan.ts`)**:
  - Menambahkan `sanitizeAttendanceCount` (validasi batas `0..31`), `parseMonthYearParams`, `resolveKeseluruhanKelasAccess`, `buildMonthlyCountsMap`, `hasKehadiranKeseluruhanChanges`, `aggregateKehadiranKeseluruhan`, `sumKehadiranKeseluruhanTotals`, serta `partitionKehadiranKeseluruhanSave` (partisi insert, update, dan soft-delete ketika nilai dikembalikan ke `0` agar aman dari error Postgres `42P10`).
- **Halaman Rekap Kehadiran (`/kehadiran`)**:
  - Tab `Kehadiran Keseluruhan` membaca data dari `kehadiran_keseluruhan` (mode `Rekap Bulanan` memfilter `tahun` & `bulan`, mode `Keseluruhan Semester` menjumlahkan seluruh bulan aktif di semester berjalan).
  - Mengunci pemilih kelas untuk non-admin hanya pada kelas yang diampu di `guru_kelas` (Admin tetap bebas memilih seluruh kelas). Menampilkan empty state informatif dan menonaktifkan tombol `Input Presensi` serta `Unduh Excel` bila guru belum ditugaskan sebagai wali kelas.
  - Menghilangkan kolom `Aksi` dan modal riwayat tanggal khusus pada tab `Kehadiran Keseluruhan` karena data berbentuk angka ringkasan bulanan.
- **Halaman Input Kehadiran (`/kehadiran/input?type=keseluruhan`)**:
  - Mengganti antarmuka Harian/Grid Bulanan dan tombol `Semua Hadir` pada mode `Kehadiran Keseluruhan` menjadi input angka langsung untuk `Sakit (S)`, `Izin (I)`, `Alpa (A)`, dan `Dispen (D)` per bulan.
  - Mobile-first reflow: tampilan kartu per siswa dengan grid `2x2` (`sm:grid-cols-4`) di layar kecil/tablet (`<md`) dan tabel terstruktur di desktop (`>=md`), target sentuh minimal `44x44px`, label aksesibilitas `aria-label` per siswa & status, live total absen, dukungan dark mode, serta tombol `Simpan Presensi` berbasis dirty-state.
  - Mengunci pemilihan kelas untuk Wali Kelas serta mengabaikan manipulasi query parameter `kelasId` pada URL oleh non-admin.
- **Sinkronisasi Dashboard & Supervisi Admin (`/dashboard`, `/admin/data`)**:
  - Kartu ringkasan absensi bulan ini pada `/dashboard` disinkronkan membaca `kehadiran_keseluruhan`.
  - Tab Kehadiran pada `/admin/data` disinkronkan menjumlahkan `kehadiran_keseluruhan` semester aktif dengan tautan `Edit Presensi` ke `/kehadiran/input?type=keseluruhan&kelasId=...`.
- **Testing & Dokumentasi**:
  - Menambahkan unit test `tests/lib/kehadiran-keseluruhan.test.ts` (13 tests) dan component test `tests/components/kehadiran-keseluruhan.test.tsx` (6 tests), serta memperbarui `tests/supabase/rls-security-schema.test.ts`, `tests/lib/soft-delete.test.ts`, dan `tests/lib/timestamps.test.ts`.
  - Memperbarui `doc/PRD.md` pada bagian Kehadiran, Dashboard, Menu Admin, Data Safety, Strategi Testing, UI/UX, dan Hardening Keamanan.

## Versi 0.3.35
### Hotfix Keamanan Dependensi Next.js (16.4.3 -> 16.5.1)
- **Upgrade Framework (`package.json`, `package-lock.json`)**:
  - Memperbarui `next` dan `eslint-config-next` dari `16.4.3` ke `16.5.1` untuk menambal security advisory Next.js yang terdeteksi saat build.
- **Konfigurasi Next.js (`next.config.ts`)**:
  - Menambahkan `experimental.agentUpgrade: "security"` sambil mempertahankan konfigurasi `devIndicators: false`.
- **Testing & Dokumentasi**:
  - Memperbarui batas versi aman Next.js pada `tests/dependencies.test.ts` (`>= 16.5.1`).
  - Memperbarui `doc/PRD.md` Bagian 7 dan Bagian 9 agar selaras dengan versi `next@16.5.1`.

## Versi 0.3.36
### Fitur Scan Rekap Kehadiran (Dual-Mode OCR: Gemini Vision & OCR Browser)
- **Helper OCR & Matching NIS (`src/lib/kehadiran-ocr.ts`, `src/lib/kehadiran-ocr-browser.ts`)**:
  - Menambahkan `normalizeNis`, `validateOcrImagePayload` (whitelist `jpeg/png/webp`, max `5 MB`), `buildGeminiOcrRequestPayload`, `parseGeminiOcrResponse`, `parseTesseractOcrResult` (penjajaran koordinat TSV kolom `S, I, A` + fallback teks), `matchOcrRowsToSiswa` (lookup berdasarkan `NIS` dan preservasi nilai `dispen` / `D`), serta `buildCountsMapFromPreview`.
  - Menambahkan kompresi gambar client-side (`compressImageFileForOcr`) dan runner lokal browser `tesseract.js` (`runBrowserOcr` dengan dynamic import dan progress callback).
- **Endpoint Server Gemini Vision (`src/app/api/kehadiran/scan-ocr/route.ts`, `.env.example`)**:
  - Menambahkan API route `POST /api/kehadiran/scan-ocr` untuk memproses gambar rekap kehadiran memakai `Gemini Vision` (`gemini-2.5-flash` / `GEMINI_OCR_MODEL`).
  - Memvalidasi sesi pengguna (`401`), wewenang `guru_kelas` aktif untuk non-admin (`403`), ketersediaan `GEMINI_API_KEY` (`503 NOT_CONFIGURED`), dan mendeteksi limit kuota (`429 QUOTA_EXCEEDED`).
- **UI Scan, Preview, Edit & Fallback (`src/components/kehadiran/ScanKehadiranModal.tsx`, `src/components/ui/Modal.tsx`, `src/app/(dashboard)/kehadiran/input/page.tsx`)**:
  - Menambahkan tombol `Scan Rekap` di menu `Input Presensi -> Kehadiran Keseluruhan` saat pengguna memiliki akses edit.
  - Menyediakan pemilihan mode OCR (`Gemini Vision` atau `OCR Browser (Lokal)`), pemilihan Kelas (terkunci untuk Wali Kelas, bebas pilih untuk Admin), Bulan, Tahun, pengambilan foto kamera (`capture="environment"`) maupun galeri, serta tombol fallback 1-klik `Coba OCR Browser` saat Gemini gagal atau kuota penuh.
  - Menyediakan langkah preview & edit responsif mobile-first (filter `Semua Siswa` / `Ada Absen`, toggle `Lihat Foto`, peringatan NIS tak cocok, kartu mobile `<md` `min-h-[44px]` & tabel desktop `>=md`) sebelum simpan ke `kehadiran_keseluruhan`.
- **Testing & Dokumentasi**:
  - Menambahkan `tests/lib/kehadiran-ocr.test.ts` (9 tests), `tests/api/kehadiran-scan-ocr.test.ts` (7 tests), dan `tests/components/scan-kehadiran-modal.test.tsx` (5 tests).
  - Memperbarui `doc/PRD.md` dan `doc/superpowers/plans/2026-12-15-scan-rekap-kehadiran-ocr.md`.
