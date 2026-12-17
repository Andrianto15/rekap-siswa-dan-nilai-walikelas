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
