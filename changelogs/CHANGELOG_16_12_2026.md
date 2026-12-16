# Changelog 16-12-2026

## Versi 0.3.37
### Fitur Upload Nilai Excel Parsial & Download Template di Menu Input Nilai Siswa
- **Helper Upload & Template Nilai (`src/lib/nilai-excel.ts`)**:
  - Menambahkan `NILAI_TEMPLATE_HEADERS` (`NIS`, `Nama`, `Kelas`, `Nilai 1` sampai `Nilai 5`), `buildNilaiTemplateRows` (pre-fill siswa sesuai cakupan `Per Kelas` maupun `Per Tingkat` dengan sanitasi formula injection `=`, `+`, `-`, `@` dan kolom nilai kosong), `buildNilaiTemplateFilename`, `extractKelasTingkat`, `groupKelasByTingkat`, serta `chunkArray`.
  - Menambahkan `parseScoreCell` (membedakan sel kosong `empty` yang dilewati dari nilai `0` yang valid, mendukung desimal koma/titik, dan menolak angka di luar rentang `0-100`) serta `parseNilaiExcelRows` (pencocokan `NIS` terkunci pada siswa kelas target atau tingkat kelas terpilih pada mode `allowMultiClass`, validasi kesesuaian kolom `Kelas` per siswa, deteksi `NIS` duplikat dalam file, dan penandaan baris kosong sebagai `skipped`).
  - Menambahkan `findMissingKomponenSlots`, `buildNilaiPartialSavePlan` (update parsial ketat sehingga hanya kolom nilai yang terisi yang disimpan ke `nilai` tanpa menimpa komponen lain yang kosong, revive soft-deleted record untuk menghindari error PostgreSQL `42P10`, serta rekalkulasi `rata_rata` di `nilai_akhir` dengan mempertahankan override manual `nilai_akhir`), dan `getHumanizedUploadNilaiError`.
- **Modal Upload Nilai Mobile-First (`src/components/nilai/UploadNilaiModal.tsx`)**:
  - Menggunakan alur 2 langkah (`Upload` -> `Preview` -> `Simpan Nilai`) dengan pilihan cakupan **Per Kelas** (dropdown pilih kelas) atau **Per Tingkat** (dropdown `Semua Kelas X`, `Semua Kelas XI`, dst. tanpa mencampur tingkat lain) sehingga template Excel dan pratinjau otomatis menyesuaikan cakupan yang dipilih.
  - Langkah 1 menampilkan banner konteks target beserta jumlah siswa, pemetaan `Nilai 1`-`Nilai 5`, tombol `Unduh Template`, dan area unggah `.xlsx`/`.xls` (maksimal `2MB`).
  - Setelah unggah berhasil, modal otomatis berpindah ke langkah 2 (`Pratinjau Sebelum Simpan`) yang menampilkan perbandingan nilai lama vs nilai baru, kolom `Kelas` pada mode `Per Tingkat`, penanda `Tetap (nilai)` pada kolom kosong, filter status (`Semua`, `Valid`, `Tidak Valid`), tombol `Kembali`, dan tombol `Simpan Nilai` dengan query/insert bertahap (`chunkArray`).
  - Mendukung reflow responsif (kartu di `<md` dan tabel di `>=md`), target sentuh `min-h-[44px]`, serta dukungan dark mode penuh.
  - Membuat komponen nilai otomatis (`Nilai N`) bila ada kolom `Nilai N` terisi yang belum memiliki komponen pada urutan `N`, lalu menyinkronkan data matriks nilai setelah impor berhasil.
- **Integrasi Halaman Input Nilai (`src/app/(dashboard)/nilai/input/page.tsx`)**:
  - Menambahkan tombol `Upload Nilai` (`min-h-[44px]`) di header aksi halaman `/nilai/input` untuk membuka `UploadNilaiModal` dan me-refresh komponen serta matriks nilai setelah impor selesai.
- **Testing & Dokumentasi**:
  - Menambahkan `tests/lib/nilai-excel.test.ts` (28 tests) dan `tests/components/upload-nilai-modal.test.tsx` (6 tests).
  - Memperbarui `doc/PRD.md` pada bagian Nilai, Menu Nilai, Strategi Testing, UI/UX, dan Hardening Keamanan.

## Versi 0.3.38
### Pencarian Global, Opsi Semua Kelas, & Kolom Kelas di Menu Kelola Data Siswa
- **Helper Domain Siswa (`src/lib/siswa.ts`)**:
  - Menambahkan `ALL_KELAS_OPTION` (`'ALL'`), `DEFAULT_KELAS_NAMA` (`'X APAT'`), `resolveDefaultKelasId` (memprioritaskan kelas `X APAT` saat pertama dibuka untuk admin dan kelas binaan untuk wali kelas), `buildKelasFilterOptions` (menyertakan opsi `Semua Kelas` untuk admin serta membatasi non-admin ke kelas binaannya sesuai SEC-04), dan `filterSiswaGlobal` (pencarian lintas kelas berdasarkan `nama`, `nis`, atau `nisn`).
- **Halaman Kelola Data Siswa (`src/app/(dashboard)/siswa/page.tsx`)**:
  - **Pencarian Global**: Mengetik `NIS`, `NISN`, atau `Nama` langsung mencari ke seluruh data siswa pada semester aktif tanpa harus mengganti filter kelas terlebih dahulu (khusus admin; wali kelas tetap terisolasi pada kelas binaannya).
  - **Filter & Default Kelas**: Menambahkan opsi `Semua Kelas` pada dropdown `Pilih Kelas`, sementara saat halaman pertama kali dibuka tetap otomatis menampilkan kelas `X APAT`.
  - **Kolom Kelas di Tabel**: Menambahkan kolom `Kelas` dengan badge nama kelas dan `whitespace-nowrap` serta memperbarui `TableEmpty` `colSpan` menjadi `8`.
  - **Keamanan Aksi**: Menyembunyikan tombol `Hapus Semua` saat mode `Semua Kelas` atau pencarian global aktif, mengarahkan user memilih kelas target sebelum `Tambah Siswa`/`Impor Excel` jika filter berada di `Semua Kelas`, dan menyesuaikan `handleBulkDelete` agar aman untuk mode global maupun wali kelas.
- **Testing & Dokumentasi**:
  - Menambahkan 4 unit test baru pada `tests/lib/siswa.test.ts` (total 20 tests pass).
  - Memperbarui `doc/PRD.md` pada bagian Menu Siswa, Kolom Tabel Siswa, Strategi Testing, dan Mekanisme Bulk Delete.

## Versi 0.3.39
### Informasi Jumlah Siswa Aktif per Kelas di Dashboard (Admin)
- **Helper Dashboard (`src/lib/dashboard.ts`)**:
  - Menambahkan `ClassStudentCount` dan `summarizeActiveStudentsPerClass` untuk menghitung jumlah siswa aktif pada semester berjalan untuk setiap kelas aktif (termasuk kelas dengan `0` siswa dan mengabaikan `kelas_id` yang tidak terdaftar aktif).
- **Halaman Dashboard (`src/app/(dashboard)/dashboard/page.tsx`)**:
  - Memperluas query `kelas` (`id, nama`, urut `nama`) dan `siswa` (`id, kelas_id`, filter `semester_id` aktif & `deleted_at IS NULL`) di blok `isAdmin` tanpa menambah round-trip jaringan.
  - Menambahkan section mobile-first **Siswa Aktif per Kelas** (`grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6`) di bawah *Statistik Master Data Sekolah* khusus untuk Admin, lengkap dengan skeleton loading dan empty state.
- **Testing & Dokumentasi**:
  - Menambahkan `tests/lib/dashboard.test.ts` (2 tests) dan `tests/components/dashboard-page.test.tsx` (3 tests).
  - Memperbarui `doc/PRD.md` pada bagian `4.2 Dashboard Guru`.

## Versi 0.3.40
### Sticky Header Tombol Simpan & Header Tabel di Input Kehadiran Keseluruhan
- **Halaman Input Kehadiran (`src/app/(dashboard)/kehadiran/input/page.tsx`)**:
  - Menjadikan Filter & Action Bar (berisi filter Kelas, Bulan, `Scan Rekap`, dan tombol `Simpan Presensi`) `sticky top-16 z-[15]` dengan padding responsif (`p-3 md:p-4 gap-2.5 md:gap-4`) dan background solid agar tetap mudah diakses saat scroll di mobile maupun desktop.
  - Membungkus tabel desktop **Kehadiran Keseluruhan** (`>=md`) dengan container scrollable `overflow-auto max-h-[calc(100vh-240px)] min-h-[320px]` dan menambahkan `sticky top-0 z-10` dengan background solid pada `<thead>` agar nama kolom (`No`, `NISN`, `NIS`, `Nama Siswa`, `Sakit (S)`, `Izin (I)`, `Alpa (A)`, `Dispen (D)`, `Total`) tetap freeze saat scroll daftar siswa.
- **Testing & Dokumentasi**:
  - Menambahkan unit test sticky bar & sticky `<thead>` di `tests/components/kehadiran-keseluruhan.test.tsx`.
  - Memperbarui `doc/PRD.md` pada bagian UI/UX `Sub-Menu Kehadiran`.
