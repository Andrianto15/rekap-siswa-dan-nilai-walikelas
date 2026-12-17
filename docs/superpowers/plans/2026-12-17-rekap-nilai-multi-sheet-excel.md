# Rekap Nilai & Ranking Multi-Sheet Excel Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan opsi ekspor Excel "Semua Kelas" (1 file `.xlsx`, 1 sheet per kelas) di samping opsi "Kelas Ini" pada halaman Rekap Nilai & Ranking (`/nilai`).

**Architecture:** Menambahkan helper `exportMultiSheetToExcel` dan `sanitizeSheetName` di `src/lib/excel.ts`, mengekstrak pure helper agregasi & pembuat baris Excel per kelas ke `src/lib/rekap-nilai-export.ts` agar dipakai ulang oleh mode 1 kelas dan semua kelas, lalu mengganti tombol tunggal `Unduh Excel` di `src/app/(dashboard)/nilai/page.tsx` menjadi dropdown 2 opsi (`Kelas Ini` dan `Semua Kelas`) dengan batch query Supabase per semester & mapel aktif.

**Tech Stack:** Next.js (App Router), React, TypeScript, Tailwind CSS, `xlsx` (`^0.18.5`), Supabase JS client, Jest + React Testing Library.

## Global Constraints

- Bahasa UI: Bahasa Indonesia konsisten dengan halaman `/nilai`.
- Mobile-first UI: dropdown & tombol ekspor harus nyaman di layar mobile sebelum desktop (`antislop-ui`, `antislop-layoutmobile`).
- Keamanan & wewenang data: query tetap menggunakan client Supabase dengan filter `semester_id`, `deleted_at IS NULL`, serta `kelasList` yang menjadi hak akses user (patuh RLS).
- Kualitas & dokumentasi: unit test Jest di `tests/` harus pass semua; update `doc/PRD.md` dan buat `changelogs/CHANGELOG_17_12_2026.md`.

## Review Focus

1. **Nama sheet melebihi 31 karakter atau mengandung karakter terlarang (`\ / ? * [ ] :`)**: `sanitizeSheetName` harus membersihkan karakter terlarang, memotong maksimal 31 karakter, dan memberi sufiks unik (`(2)`, `(3)`, dst.) jika ada bentrokan nama sheet setelah pemotongan.
2. **Kelas kosong (0 siswa)**: kelas tanpa siswa di-skip; jika seluruh kelas kosong, ekspor batal dan tampilkan toast error `Tidak Ada Data`.
3. **Nilai akhir vs rata-rata & ranking siswa tanpa nilai**: siswa dengan `nilaiAkhir <= 0` tidak mendapat angka ranking (`undefined` -> `'-'` di Excel), dan `nilaiAkhir` tetap memprioritaskan `nilai_akhir` tersimpan sebelum fallback ke rata-rata komponen.
4. **Filter `komponen_nilai` dan `nilai` lintas mapel**: saat batch query semua kelas, `nilai` harus hanya dipetakan ke `komponenList` milik `selectedMapelId` agar nilai mapel lain tidak ikut terhitung.
5. **UX dropdown di mobile & loading state**: dropdown menutup saat klik di luar / `Escape` / setelah memilih opsi, dan tombol menampilkan status loading saat mengambil data semua kelas sehingga tidak terjadi double-download.

---

### Task 1: Multi-sheet Excel helper & sheet name sanitization

**Files:**
- Modify: `src/lib/excel.ts`
- Test: `tests/lib/excel.test.ts`

**Interfaces:**
- Produces in `src/lib/excel.ts`:
  - `export interface ExcelSheetInput { sheetName: string; data: Record<string, unknown>[] | (string | number | null | undefined)[][]; headers?: string[]; }`
  - `export function sanitizeSheetName(rawName: string, existingNames?: Set<string>): string`
  - `export function exportMultiSheetToExcel(filename: string, sheets: ExcelSheetInput[]): void`

- [ ] **Step 1: Write the failing tests in `tests/lib/excel.test.ts`**

Add tests for `sanitizeSheetName` (invalid chars `\ / ? * [ ] :`, >31 chars truncation, duplicate names after truncation, empty fallback `'Sheet'`) and `exportMultiSheetToExcel` (creates workbook with multiple sheets via `XLSX.utils.book_append_sheet`, triggers single `.xlsx` download, throws if `sheets` is empty).

- [ ] **Step 2: Run test to verify it fails**

Run: `rtk npx jest tests/lib/excel.test.ts`
Expected: FAIL because `sanitizeSheetName` and `exportMultiSheetToExcel` are not exported from `src/lib/excel.ts`.

- [ ] **Step 3: Implement `sanitizeSheetName` and `exportMultiSheetToExcel` in `src/lib/excel.ts`**

Extract shared `buildWorksheet(data, headers)` helper so `exportToExcel` and `exportMultiSheetToExcel` share worksheet construction without duplication. Enforce 31-char Excel limit and unique names via `existingNames` set.

- [ ] **Step 4: Run test to verify it passes**

Run: `rtk npx jest tests/lib/excel.test.ts`
Expected: PASS (all tests in `tests/lib/excel.test.ts`).

---

### Task 2: Pure rekap nilai aggregation & Excel row builder

**Files:**
- Create: `src/lib/rekap-nilai-export.ts`
- Test: `tests/lib/rekap-nilai-export.test.ts`

**Interfaces:**
- Consumes: `Siswa`, `KomponenNilai`, `Nilai`, `NilaiAkhir`, `Kehadiran`, `RekapNilaiSiswa` from `@/lib/types`
- Produces in `src/lib/rekap-nilai-export.ts`:
  - `export function getPredikatLabel(score: number): string`
  - `export function buildRekapNilaiList(params: { siswaList: Siswa[]; komponenList: KomponenNilai[]; nilaiList: Nilai[]; nilaiAkhirList: NilaiAkhir[]; attendanceRecords: Kehadiran[]; sortMode: 'ranking' | 'alphabetical'; }): RekapNilaiSiswa[]`
  - `export function buildRekapNilaiSheetData(rankedData: RekapNilaiSiswa[], komponenList: KomponenNilai[]): { headers: string[]; rows: (string | number)[][] }`

- [ ] **Step 1: Write the failing tests in `tests/lib/rekap-nilai-export.test.ts`**

Test:
- `buildRekapNilaiList` computes component scores, `rataRata`, `nilaiAkhir` (preferring `nilai_akhir` record over `calculatedAvg`), `kehadiranMapel` counts (`S`, `I`, `A`, `D`), ranking descending with `undefined` when `nilaiAkhir <= 0`, and `sortMode: 'alphabetical'`.
- `buildRekapNilaiSheetData` produces exact headers (`['Peringkat', 'NISN', 'NIS', 'Nama Siswa', ...compHeaders, 'Rata-Rata', 'Nilai Akhir', 'Predikat', 'Sakit (S)', 'Izin (I)', 'Alpa (A)', 'Dispen (D)', 'Total Absen Mapel']`) and formatted rows (`'-'` for missing scores/rank).

- [ ] **Step 2: Run test to verify it fails**

Run: `rtk npx jest tests/lib/rekap-nilai-export.test.ts`
Expected: FAIL because `@/lib/rekap-nilai-export` does not exist.

- [ ] **Step 3: Implement `src/lib/rekap-nilai-export.ts`**

Implement `getPredikatLabel`, `buildRekapNilaiList`, and `buildRekapNilaiSheetData` matching existing logic in `src/app/(dashboard)/nilai/page.tsx`.

- [ ] **Step 4: Run test to verify it passes**

Run: `rtk npx jest tests/lib/rekap-nilai-export.test.ts`
Expected: PASS.

---

### Task 3: 2-Option Excel export UI & batch all-classes export in `/nilai`

**Files:**
- Modify: `src/app/(dashboard)/nilai/page.tsx`
- Test: `tests/app/nilai.test.tsx`

**Interfaces:**
- Consumes: `exportToExcel`, `exportMultiSheetToExcel` from `@/lib/excel`; `buildRekapNilaiList`, `buildRekapNilaiSheetData`, `getPredikatLabel` from `@/lib/rekap-nilai-export`.

- [ ] **Step 1: Write failing tests in `tests/app/nilai.test.tsx`**

Test:
- Renders `Unduh Excel` dropdown trigger; clicking opens 2 options: `Kelas Ini` and `Semua Kelas`.
- Selecting `Kelas Ini` calls `exportToExcel` with `Rekap_Nilai_<Kelas>_<Mapel>.xlsx`.
- Selecting `Semua Kelas` batch-fetches `siswa`, `nilai`, `nilai_akhir`, `kehadiran` for all `kelasList`, skips empty classes, and calls `exportMultiSheetToExcel` with `Rekap_Nilai_Semua_Kelas_<Mapel>.xlsx` and 1 sheet per non-empty class.
- Shows toast error `Tidak Ada Data` if all classes have 0 students.

- [ ] **Step 2: Run test to verify it fails**

Run: `rtk npx jest tests/app/nilai.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Update `src/app/(dashboard)/nilai/page.tsx`**

- Replace inline `rankedData` aggregation & row building with `buildRekapNilaiList` and `buildRekapNilaiSheetData`.
- Add `exportingAll` state and `exportMenuOpen` dropdown state (close on outside click & `Escape`).
- Implement `handleExportAllClassesExcel` with batch Supabase queries (`siswa` `.in('kelas_id', kelasIds)`, `nilai`, `nilai_akhir`, `kehadiran` `.in('siswa_id', allStudentIds)`) and `exportMultiSheetToExcel`.
- Render accessible, mobile-friendly `Unduh Excel` dropdown with options `Kelas Ini (${currentKelas})` and `Semua Kelas (${kelasList.length} Kelas)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `rtk npx jest tests/app/nilai.test.tsx`
Expected: PASS.

---

### Task 4: Documentation, Changelog, and Full Verification

**Files:**
- Modify: `doc/PRD.md`
- Create: `changelogs/CHANGELOG_17_12_2026.md`

- [ ] **Step 1: Update `doc/PRD.md`**

Add requirement note for 2-option Excel export on `/nilai` (`Kelas Ini` single-sheet and `Semua Kelas` multi-sheet per class).

- [ ] **Step 2: Create `changelogs/CHANGELOG_17_12_2026.md`**

Follow `AGENTS.md` rule 10 format (`17-12-2026`, grouped by app version).

- [ ] **Step 3: Run full test suite and typecheck**

Run: `rtk npm test` and `rtk npx tsc --noEmit`
Expected: All Jest tests pass, 0 TypeScript errors.
