# Implementation Plan: Scan Rekap Kehadiran (Dual-Mode OCR)

## Ringkasan Desain & Arsitektur

1. **Dual-Mode OCR pada `Input Presensi -> Kehadiran Keseluruhan`:**
   - **Mode 1 — Gemini Vision (`gemini-2.5-flash` / `GEMINI_OCR_MODEL`)** via `POST /api/kehadiran/scan-ocr` (default): akurat membaca buku rekap 2 halaman (NIS di sisi kiri, tulisan tangan angka `JUMLAH S, I, A` di sisi kanan) dengan `responseSchema` JSON terstruktur dan `temperature: 0`.
   - **Mode 2 — OCR Browser (Lokal)** via `tesseract.js` (`src/lib/kehadiran-ocr-browser.ts`): diproses 100% di browser tanpa kuota API menggunakan dynamic import, dengan parsing koordinat TSV (`left, top, width, height`) kolom `S / I / A` serta fallback baris teks.
   - **Auto-Fallback 1-Klik:** Saat Gemini mengembalikan error kuota (`429` / `QUOTA_EXCEEDED`), API key belum terpasang (`503` / `NOT_CONFIGURED`), atau gagal jaringan, modal menawarkan tombol `Coba OCR Browser` langsung memakai foto yang sudah diambil.

2. **Lookup NIS & Preservasi Dispen (`D`):**
   - `src/lib/kehadiran-ocr.ts` menormalisasi `NIS` (`normalizeNis`), mencocokkan ke daftar siswa aktif kelas terpilih (`matchOcrRowsToSiswa`), mengabaikan kolom `H` serta grid tanggal 1-31, dan mempertahankan nilai `dispen` (`D`) yang sudah tersimpan di `kehadiran_keseluruhan`.
   - Baris foto yang NIS-nya tidak cocok ditampilkan pada banner peringatan agar tidak hilang diam-diam.

3. **Keamanan & Isolasi Wewenang Wali Kelas:**
   - `GEMINI_API_KEY` tersimpan strictly di server (`POST /api/kehadiran/scan-ocr`).
   - Endpoint memverifikasi sesi (`401`), role `profiles`, serta keanggotaan aktif `guru_kelas` untuk non-admin (`403` bila mencoba scan kelas lain).
   - Daftar siswa referensi dan data `dispen` eksisting diambil langsung dari Supabase di server/RLS.
   - Validasi whitelist MIME (`image/jpeg`, `image/png`, `image/webp`), ukuran maksimal `5 MB`, dan sanitasi integer `0..31`.

4. **UI Mobile-First (`src/components/kehadiran/ScanKehadiranModal.tsx` & `src/components/ui/Modal.tsx`):**
   - `Modal.tsx` mendukung tinggi dinamis `max-h-[90dvh]` dengan area konten scrollable.
   - Step 1: switcher Mode OCR, pemilihan Kelas (terkunci untuk Wali Kelas, bebas untuk Admin), Bulan, Tahun, input Kamera (`capture="environment"`) & Galeri, serta kompresi Canvas max `2048px` JPEG (`0.85`).
   - Step 2: ringkasan cocok/belum terdeteksi, toggle `Lihat Foto`, filter `Semua Siswa` / `Ada Absen`, edit nilai `S, I, A` (kartu mobile `min-h-[44px]` & tabel desktop), lalu simpan via `partitionKehadiranKeseluruhanSave`.
