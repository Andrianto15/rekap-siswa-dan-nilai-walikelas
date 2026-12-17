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
