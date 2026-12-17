# Changelog 17-12-2026

## Versi 0.3.41
### Fitur Collapse Side Menu Desktop
- **Client Shell & Persistensi Layout (`src/components/layout/DashboardShell.tsx`, `src/app/(dashboard)/layout.tsx`)**:
  - Menambahkan `DashboardShell` sebagai client wrapper untuk mengelola state `isCollapsed` beserta persistensi `localStorage` (`sidebar-collapsed`) dengan default expanded.
  - Menyesuaikan padding area konten utama secara dinamis (`md:pl-64` saat expanded, `md:pl-20` saat collapsed) dengan transisi halus (`transition-[padding] duration-200`).
  - Tampilan mobile tetap menggunakan `BottomNav` tanpa perubahan.
- **Sidebar Compact Mode (`src/components/layout/Sidebar.tsx`)**:
  - Menambahkan props opsional `isCollapsed` dan `onToggle` agar tetap kompatibel dengan pemanggilan standalone.
  - Menambahkan tombol toggle (`PanelLeftClose` / `PanelLeftOpen`) berukuran `min-h-[44px] min-w-[44px]` dengan atribut `aria-label` dan `aria-expanded`.
  - Menyembunyikan teks brand, header section, label menu, dan label tombol keluar saat collapsed serta memusatkan ikon dengan atribut `title` sebagai tooltip.
- **Testing & QA**:
  - Menambahkan unit test collapse/expand dan persistensi `localStorage` pada `tests/components/sidebar.test.tsx`.
  - Seluruh 45 test suites lulus 100% (291 tests passed).
- **PRD**:
  - Memperbarui `doc/PRD.md` dengan spesifikasi fitur collapse side menu desktop.

## Versi 0.3.42
### Ekspor Excel Multi-Sheet Semua Kelas (`/nilai`)
- **Multi-Sheet Excel Helper (`src/lib/excel.ts`)**:
  - Menambahkan `sanitizeSheetName` (hapus karakter terlarang `\ / ? * [ ] :`, batas 31 karakter, deduplikasi nama) dan `exportMultiSheetToExcel` untuk menggabungkan banyak sheet ke dalam 1 file `.xlsx`.
- **Helper Agregasi Rekap Nilai (`src/lib/rekap-nilai-export.ts`)**:
  - Mengekstrak `getPredikatInfo`, `getPredikatLabel`, `buildRekapNilaiList`, dan `buildRekapNilaiSheetData` agar dipakai ulang antara ekspor 1 kelas dan semua kelas.
- **Dropdown 2 Opsi Unduh Excel (`src/app/(dashboard)/nilai/page.tsx`)**:
  - Mengubah tombol `Unduh Excel` menjadi dropdown 2 opsi ramah mobile (`min-h-[44px]`): **Kelas Ini** (1 sheet) dan **Semua Kelas** (batch query per semester & mapel aktif, 1 sheet per kelas non-kosong).
  - Mengatur hasil ekspor Excel (baik `Kelas Ini` maupun `Semua Kelas`) agar selalu diurutkan berdasarkan nama siswa (A-Z) dengan tetap mempertahankan nilai kolom `Peringkat`.
- **Testing & QA**:
  - Menambahkan unit test di `tests/lib/excel.test.ts`, `tests/lib/rekap-nilai-export.test.ts`, dan `tests/app/nilai.test.tsx`.
- **PRD**:
  - Memperbarui `doc/PRD.md` dengan spesifikasi ekspor Excel 2 opsi pada Rekap Nilai & Ranking.

## Versi 0.3.43
### Edit Kelas Siswa & Validasi NIS Aktif Tunggal (`/siswa`)
- **Domain Helper & Validasi (`src/lib/siswa.ts`)**:
  - Menambahkan `buildModalKelasOptions` untuk menampilkan seluruh kelas bagi Admin dan hanya kelas binaan bagi Wali Kelas.
  - Menambahkan `findDuplicateActiveNis` untuk mencegah dua siswa aktif memiliki NIS yang sama dalam satu semester (baik di kelas yang sama maupun berbeda).
  - Menambahkan `findImportNisConflicts` untuk mendeteksi duplikat NIS di dalam file Excel maupun konflik dengan siswa aktif di kelas lain saat impor.
  - Menambahkan `formatSiswaSaveError` untuk memetakan error unique constraint Postgres (`23505` / `uq_siswa_nis_semester`) menjadi pesan yang mudah dipahami.
- **Halaman Kelola Data Siswa (`src/app/(dashboard)/siswa/page.tsx`)**:
  - Menambahkan dropdown `Select` **Kelas** pada modal Tambah/Edit Siswa sehingga Admin dapat memindahkan kelas siswa langsung tanpa hapus-lalu-tambah, sementara Wali Kelas tetap terkunci pada kelas binaannya sesuai RLS.
  - Menambahkan pre-check NIS aktif dan penanganan error `23505` pada `handleSaveSiswa` serta validasi konflik NIS pada `handleImportExcel`.
  - Opsi tambah dan hapus (satuan, terpilih, hapus semua) tetap berfungsi penuh.
- **Testing & QA**:
  - Menambahkan unit test di `tests/lib/siswa.test.ts` (47 test suites, 308 tests passed) dan typecheck TypeScript (`tsc --noEmit`) tanpa error.
- **PRD**:
  - Memperbarui `doc/PRD.md` pada bagian Menu Siswa dan cakupan unit test `tests/lib/siswa.test.ts`.
