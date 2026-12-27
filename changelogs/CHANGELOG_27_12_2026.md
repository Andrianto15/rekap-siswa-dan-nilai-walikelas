# Changelog 27-12-2026

## Versi 0.3.52
### Konfigurasi Mekanisme Penilaian & Komposisi Nilai Akhir per Guru
- **Database & RLS (`supabase/migrations/20261227000001_add_konfigurasi_penilaian_guru.sql`, `supabase/schema.sql`)**:
  - Menambahkan tabel baru `konfigurasi_penilaian_guru` per `(guru_id, semester_id)` dengan kolom `mekanisme_input` (`manual` | `tugas_toggle`), `mode_nilai_akhir` (`rata_rata` | `berbobot`), `bobot_tugas` (default `80`), `bobot_ujian` (default `20`), constraint `bobot_tugas + bobot_ujian = 100`, soft delete (`deleted_at`), dan trigger `updated_at`.
  - Menerapkan partial unique index `uq_konfigurasi_penilaian_guru_semester` dan kebijakan RLS ketat (`select` hanya admin atau guru pemilik aktif; `all` khusus admin, tanpa `using (true)`).
- **Types & Helper Murni (`src/lib/types.ts`, `src/lib/penilaian-config.ts`)**:
  - Menambahkan `MekanismeInputNilai`, `ModeNilaiAkhir`, dan interface `KonfigurasiPenilaianGuru`.
  - Menambahkan helper `normalizeKonfigurasiPenilaian`, `validateKonfigurasiPenilaian`, `calculateStudentScore`, `buildInitialScoresMapForMode`, `isTugasSlot`, `isUjianSlot`, dan `getMissingDefaultToggleKomponen`.
- **Integrasi Kalkulasi (`src/lib/rekap-nilai-export.ts`, `src/lib/nilai-excel.ts`, `src/components/nilai/UploadNilaiModal.tsx`)**:
  - Menyelaraskan perhitungan nilai rata-rata/berbobot pada Rekap Nilai, Ekspor Excel (single & multi-sheet), dan Upload Nilai Excel parsial dengan parameter opsional `gradingConfig` (tetap backward compatible).
- **UI Admin Mapping Guru (`src/app/(dashboard)/admin/mapping/page.tsx`)**:
  - Menambahkan tab ke-3 **Mekanisme Penilaian** (scrollable di mobile) untuk mengatur seluruh guru per semester aktif.
  - Menyediakan tampilan kartu mobile-first (`md:hidden`), tabel desktop (`hidden md:block`), serta modal konfigurasi dengan auto-komplemen bobot ke 100%.
- **UI Input & Rekap Nilai (`src/app/(dashboard)/nilai/input/page.tsx`, `src/app/(dashboard)/nilai/page.tsx`)**:
  - Auto-inisialisasi 5 komponen default (`Tugas 1`, `Tugas 2`, `Tugas 3`, `UTS`, `UAS`) saat guru bermode `tugas_toggle` belum memiliki slot lengkap.
  - Default nilai `100` (Mengumpulkan) untuk Tugas 1–3 dengan tombol toggle mobile & desktop (`min-h-[44px]`, `aria-pressed`, `aria-label`) ke `0` (Tidak Mengumpulkan).
  - Menampilkan banner mode & komposisi bobot aktif serta menyimpan `nilai_akhir` meski seluruh tugas di-toggle `0`.
- **Testing & Dokumentasi**:
  - Menambahkan `tests/lib/penilaian-config.test.ts` dan `tests/components/input-nilai-toggle.test.tsx`.
  - Memperbarui `tests/lib/rekap-nilai-export.test.ts`, `tests/components/admin-mapping.test.tsx`, `tests/supabase/rls-security-schema.test.ts`, dan `doc/PRD.md`.
- **Perbaikan Resolusi Guru saat Admin Mengakses Nilai**:
  - Menambahkan helper `resolveTargetGuruId` di `src/lib/penilaian-config.ts`.
  - Memperbarui `src/app/(dashboard)/nilai/input/page.tsx` dan `src/app/(dashboard)/nilai/page.tsx` agar saat Admin membuka nilai kelas/mapel guru lain, konfigurasi penilaian, filter komponen, auto-init default, upload Excel, dan penyimpanan `nilai_akhir` selalu mengikuti guru terkait dengan prioritas `guru_mapel` → `guru_kelas` (wali kelas) → `komponen_nilai` → Admin.
  - Menambahkan unit test `resolveTargetGuruId` dan skenario Admin mengedit kelas wali kelas di `tests/components/input-nilai-toggle.test.tsx`.
