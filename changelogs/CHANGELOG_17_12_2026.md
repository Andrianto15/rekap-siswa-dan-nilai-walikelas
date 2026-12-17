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

## Versi 0.3.44
### Remediasi Audit P1 (`/impeccable audit`)
- **Design System & Semantic Tokens (`DESIGN.md`, `src/app/globals.css`)**:
  - Memperbarui `DESIGN.md` agar akurat mendokumentasikan sistem desain *Rekap Siswa & Nilai Wali Kelas*.
  - Menambahkan blok `@theme inline`, aturan global `:focus-visible`, serta styling scrollbar mode gelap pada `src/app/globals.css`.
- **Kontras WCAG AA/AAA & Semantik `<Link>` (`src/components/ui/Button.tsx`, `src/app/(dashboard)/nilai/page.tsx`, `kehadiran/page.tsx`, `admin/data/page.tsx`, `not-found.tsx`)**:
  - Memperbarui varian `primary` ke `#36648b` (terang) dan `#6ba3ce` teks `#090d16` (gelap), serta mengekspor `getButtonClasses` untuk menghilangkan seluruh `<Link><Button>` bersarang.
- **Dark Mode & Konsistensi Warna (`nilai/input`, `kehadiran/input`, `admin/data`, `admin/*`, `dashboard`, `ConfirmDialog`, `error.tsx`, `not-found.tsx`, `loading.tsx`)**:
  - Melengkapi kelas `dark:` di seluruh halaman kerja utama dan rute sistem, menyelaraskan warna sel Dispen (`D`) ke `teal`, dan memigrasikan warna brand di halaman admin ke token `brand`.
- **Aksesibilitas Keyboard & Touch Target 44px (`kehadiran/input`, `BottomNav.tsx`, `nilai/input`, `nilai/page.tsx`)**:
  - Menambahkan roving `tabIndex` + navigasi panah/Home/End pada matriks presensi bulanan, mengeraskan drawer `BottomNav` (`role="dialog"`, `aria-modal="true"`, trap fokus, `Escape`, pemulihan fokus), dan memperbesar target sentuh ke `min-h-[44px]`.
- **Performa Bundle Excel (`src/lib/excel.ts` & pemanggil)**:
  - Mengubah `xlsx` menjadi dynamic `import('xlsx')` secara asinkron.
- **Testing & QA**:
  - Menambahkan `tests/components/impeccable-audit-p1.test.tsx` dan memperbarui unit test terkait.

## Versi 0.3.45
### Polish & Penyempurnaan (`/impeccable polish`)
- **Dialog Focus Safety (`ConfirmDialog.tsx`, `Modal.tsx`)**:
  - Fokus default ke tombol `Batal` untuk varian `danger`, pemulihan fokus ke pemicu saat dialog ditutup, dan kelengkapan focus trap `select`/`textarea`.
- **Semantik Navigasi & ARIA Tabs (`Sidebar.tsx`, `BottomNav.tsx`, `admin/data/page.tsx`, `admin/mapping/page.tsx`)**:
  - Menghapus `<h1>` duplikat di `Sidebar`, menambahkan `aria-current="page"` pada tautan aktif, dan menambahkan `role="tablist"`/`role="tab"`/`aria-selected` pada tab admin.
- **Reduced Motion, Visual & Cleanup (`globals.css`, `dashboard/page.tsx`, halaman admin/nilai/kehadiran)**:
  - Menonaktifkan `.animate-pulse` dan `[class*="transition-"]` saat `prefers-reduced-motion: reduce`, menambahkan `tabular-nums` dan token `brand` di dashboard, serta membersihkan impor/state tak terpakai.
- **Testing & QA**:
  - Menambahkan `tests/components/impeccable-polish.test.tsx` dan memverifikasi seluruh test suite, TypeScript, serta ESLint.

### Remediasi Audit P2 & P3 (`optimize`, `adapt`, `colorize`, `distill`, `polish`)
- **Deduplikasi Focus Trap & ID Unik (`src/hooks/useFocusTrap.ts`, `Modal.tsx`, `ConfirmDialog.tsx`, `BottomNav.tsx`)**:
  - Mengekstrak hook bersama `useFocusTrap` dan mengganti ID statis modal dengan React `useId()`.
- **Shared Auth & Semester Context (`src/lib/auth-context.ts`, `DashboardContext.tsx`, `DashboardShell.tsx`, `Header.tsx`, `useAuth.ts`)**:
  - Membagikan state sesi & semester aktif pada `DashboardShell` untuk menghindari query Supabase berulang.
- **Performa Grid & Responsif Mobile (`kehadiran/input/page.tsx`, `nilai/input/page.tsx`)**:
  - Menghilangkan re-render React saat hover kolom matriks presensi menggunakan atribut `data-col-hovered`.
  - Menambahkan tampilan kartu mobile (`md:hidden`) dengan input `min-h-[44px]` pada halaman input nilai.
- **Token `brand` & Toast ID (`Header.tsx`, `Sidebar.tsx`, `BottomNav.tsx`, `kehadiran/*`, `nilai/*`, `UploadNilaiModal.tsx`, `ScanKehadiranModal.tsx`, `Toast.tsx`)**:
  - Memigrasikan kelas hex brand ke token `brand` dan mengganti `Math.random()` pada `Toast.tsx` dengan counter deterministik.
- **Testing & QA**:
  - Menambahkan `tests/components/impeccable-p2-p3.test.tsx` serta memverifikasi seluruh test suite, TypeScript, dan ESLint.

## Versi 0.3.46
### Perbaikan Keamanan RLS, Auth Ban, Open Redirect, & Safe Save Presensi (Audit 1–5)
- **Hardening RLS & Soft-Delete (`supabase/migrations/20261217000001_harden_rls_soft_delete_and_attendance.sql`, `supabase/schema.sql`)**:
  - Memperbarui `public.is_admin()` agar memeriksa `deleted_at is null`.
  - Menambahkan filter `deleted_at is null` pada relasi `guru_kelas`, `guru_mapel`, `siswa`, dan `komponen_nilai` di kebijakan RLS tabel `siswa`, `kehadiran`, `komponen_nilai`, `nilai`, dan `nilai_akhir`.
  - Membatasi kebijakan `SELECT` pada tabel `nilai` dan `nilai_akhir` hanya untuk Admin, Wali Kelas aktif, atau Guru Mapel aktif.
  - Membuka kebijakan mutasi tabel `kehadiran` untuk `guru_mapel` aktif khusus presensi mapel (`mapel_id is not null`).
- **Auth Ban & Proteksi Login (`src/app/api/admin/users/[id]/route.ts`, `src/app/login/page.tsx`, `src/app/auth/callback/route.ts`, `src/lib/utils.ts`)**:
  - Mem-ban user Auth (`ban_duration: '876000h'`) saat akun dihapus via `DELETE /api/admin/users/[id]` dengan rollback otomatis jika ban gagal.
  - Menolak login jika profil aktif (`deleted_at is null`) tidak ditemukan dengan memanggil `signOut()`.
  - Mengekstrak `sanitizeRedirectPath` ke `src/lib/utils.ts` dan menerapkannya di `/login` dan `/auth/callback` untuk mencegah Open Redirect.
- **Diff-Based Safe Save Presensi (`src/lib/kehadiran-save.ts`, `src/app/(dashboard)/kehadiran/input/page.tsx`)**:
  - Mengganti pola hapus-semua-lalu-insert pada `handleSaveDaily` dan `handleSaveGrid` dengan `partitionKehadiranSave` + `applyKehadiranSavePlan` yang hanya mengubah sel yang berubah dan memeriksa `{ error }` di setiap langkah.
- **Testing & QA**:
  - Menambahkan `tests/lib/kehadiran-save.test.ts` serta memperbarui `tests/supabase/rls-security-schema.test.ts`, `tests/api/admin-users-id.test.ts`, dan `tests/lib/utils.test.ts`.
  - Seluruh 51 test suites lulus (334 tests passed), `tsc --noEmit` 0 error, `npm run lint` 0 error.
- **PRD**:
  - Memperbarui Bagian 9 `doc/PRD.md` sesuai kebijakan RLS, proteksi login, dan penyimpanan presensi terbaru.

## Versi 0.3.47
### Perbaikan Bug Harian & Integritas Data (Audit Batch 2: 6–10 & 14)
- **Tanggal Default Lokal Presensi Harian (`src/lib/utils.ts`, `src/app/(dashboard)/kehadiran/input/page.tsx`)**:
  - Menambahkan `getLocalDateString` berbasis waktu lokal untuk menggantikan `toISOString().split('T')[0]` agar presensi pagi hari (00:00–06:59 WIB) tidak mundur ke tanggal kemarin.
- **Perbaikan Seed Partial Unique Index (`supabase/schema.sql`)**:
  - Menambahkan klausa `where deleted_at is null` pada seluruh `on conflict` seed awal (`tahun_ajaran`, `semester`, `kelas`, `mapel`).
- **Hardening API Admin Users (`src/app/api/admin/users/route.ts`, `src/app/api/admin/users/[id]/route.ts`)**:
  - Memaginasi `listUsers` (`perPage: 1000`) pada `GET` agar email user tetap tampil melewati 50 akun.
  - Memvalidasi `role` (`admin`/`guru`), menghapus Auth user yatim (`deleteUser`) jika upsert profil gagal pada `POST`, dan mengembalikan error `400` jika `updateUserById` gagal pada `PUT`.
- **Keamanan Aktivasi & Hapus Periode (`src/app/(dashboard)/admin/periode/page.tsx`)**:
  - Menyimpan tahun ajaran / semester baru terlebih dulu sebelum menonaktifkan periode lain, serta melakukan cascade soft-delete semester anak saat tahun ajaran dihapus.
- **Resolusi Aman Soft-Delete (`src/lib/siswa.ts`, `src/app/(dashboard)/nilai/input/page.tsx`, `src/app/(dashboard)/admin/mapping/page.tsx`)**:
  - Memprioritaskan baris aktif (`deleted_at is null`) pada `partitionSiswaImport` dan `handleSaveAllGrades`, serta mengganti `.maybeSingle()` di `admin/mapping` dengan `.order('deleted_at', { ascending: true, nullsFirst: true }).limit(1)`.
- **Testing & QA**:
  - Memperbarui unit test di `tests/lib/utils.test.ts`, `tests/supabase/rls-security-schema.test.ts`, `tests/api/admin-users.test.ts`, `tests/api/admin-users-id.test.ts`, dan `tests/lib/siswa.test.ts`.
  - Seluruh 51 test suites lulus (342 tests passed), `tsc --noEmit` 0 error, `npm run lint` 0 error.
- **PRD**:
  - Memperbarui Bagian 9 `doc/PRD.md` sesuai perbaikan integritas data dan API Batch 2.

## Versi 0.3.48
### Perbaikan Skala Multi-Kelas & Isolasi Komponen Guru (Audit Batch 3: 11–13)
- **Chunked Multi-Class Excel Export (`src/app/(dashboard)/nilai/page.tsx`)**:
  - Mengubah query ekspor `Semua Kelas` menjadi bertahap per 5 kelas dan per 100 siswa menggunakan `chunkArray` agar tidak terpotong batas 1.000 baris PostgREST.
- **Batched Updates Upload Nilai (`src/components/nilai/UploadNilaiModal.tsx`)**:
  - Memproses pembaruan `nilai` dan `nilai_akhir` secara ber-batch (`chunkArray(..., 20)`) untuk mencegah ratusan HTTP `PATCH` serentak saat upload cakupan `Per Tingkat`.
- **Isolasi Komponen Nilai per Guru (`src/app/(dashboard)/nilai/page.tsx`, `src/app/(dashboard)/nilai/input/page.tsx`)**:
  - Memfilter `komponen_nilai` berdasarkan `guru_id` untuk non-admin sehingga guru berbeda pada mata pelajaran yang sama tidak saling bentrok urutan maupun batas 5 komponen.
- **Testing & QA**:
  - Menambahkan unit test chunking >100 siswa & isolasi `guru_id` di `tests/app/nilai.test.tsx`, serta batching >20 update di `tests/components/upload-nilai-modal.test.tsx`.
  - Seluruh 51 test suites lulus (345 tests passed), `tsc --noEmit` 0 error, `npm run lint` 0 error.
- **PRD**:
  - Memperbarui Bagian 9 `doc/PRD.md` dengan spesifikasi skala multi-kelas dan isolasi komponen nilai guru.

## Versi 0.3.49
### Perbaikan Keamanan Ekspor, OCR Fallback, & Cleanup (Audit Batch 4: 15–20)
- **Sanitasi Formula Injection Global (`src/lib/excel.ts`)**:
  - Menambahkan `sanitizeExcelExportValue` pada `buildWorksheet` dan `downloadExcelTemplate` sehingga seluruh ekspor Excel (`rekap-nilai`, `kehadiran`, `admin/data`, template) terlindungi dari formula injection (`=`, `+`, `-`, `@`).
- **Soft-Delete Nilai yang Dikosongkan (`src/app/(dashboard)/nilai/input/page.tsx`)**:
  - Memperbarui `handleSaveAllGrades` untuk men-soft-delete baris `nilai` aktif ketika sel nilai dikosongkan (`''`).
- **Hitungan Siswa Aktif di Master Kelas (`src/app/(dashboard)/admin/kelas/page.tsx`)**:
  - Mengganti `siswa (count)` dengan agregasi `summarizeActiveStudentsPerClass` berbasis semester aktif dan `deleted_at is null`.
- **Perbaikan Fallback Header OCR Browser (`src/lib/kehadiran-ocr.ts`)**:
  - Memperbaiki kondisi `iCandidates` di `detectSiaHeaderColumns` agar header kolom `I` yang terbaca sebagai `1` atau `|` tetap terdeteksi.
- **Deduplikasi Rekap Nilai & Save Kehadiran Keseluruhan (`src/app/(dashboard)/admin/data/page.tsx`, `src/lib/kehadiran-keseluruhan.ts`, `src/app/(dashboard)/kehadiran/input/page.tsx`, `src/components/kehadiran/ScanKehadiranModal.tsx`)**:
  - Mengganti agregasi inline di `admin/data/page.tsx` dengan `buildRekapNilaiList`, serta mengekstrak `executeKehadiranKeseluruhanSave` untuk dipakai bersama di `kehadiran/input` dan `ScanKehadiranModal`.
- **Respons `401 JSON` Middleware API (`src/lib/supabase/middleware.ts`)**:
  - Mengembalikan `NextResponse.json({ error: 'Unauthorized' }, { status: 401 })` untuk permintaan `/api/*` yang belum terautentikasi.
- **Testing & QA**:
  - Menambahkan unit test di `tests/lib/excel.test.ts`, `tests/lib/kehadiran-ocr.test.ts`, dan `tests/lib/supabase/middleware.test.ts`.
  - Seluruh 51 test suites lulus (348 tests passed), `tsc --noEmit` 0 error, `npm run lint` 0 error.
- **PRD**:
  - Memperbarui Bagian 9 `doc/PRD.md` sesuai perbaikan Batch 4.

## Versi 0.3.50
### Remediasi Security Audit Menyeluruh (`/security-audit` Items 1–10)
- **Hardening RLS, Cross-Teacher BOLA, Cross-Semester Integrity, & `guru_mapel.kelas_id` (`supabase/migrations/20261217000002_harden_rls_bola_semester_and_guru_mapel_kelas.sql`, `supabase/schema.sql`)**:
  - Menambahkan `kelas_id` pada tabel `guru_mapel` beserta partial unique index `uq_guru_mapel_kelas_active` dan membatasi RLS `siswa`, `kehadiran`, `nilai`, dan `nilai_akhir` untuk guru mapel berdasarkan kelas dan semester penugasan.
  - Menegakkan kepemilikan `guru_id = auth.uid()` pada `USING` & `WITH CHECK` kebijakan mutasi `komponen_nilai`, `nilai` (`kn.guru_id = auth.uid()`), dan `nilai_akhir` (mencegah cross-teacher BOLA).
  - Menambahkan verifikasi integritas lintas semester (`s.semester_id = <table>.semester_id`, `kn.semester_id = nilai.semester_id`) pada `kehadiran`, `nilai`, dan `nilai_akhir`.
  - Menambahkan `public.is_active_user()`, mengunci `set search_path = public, pg_temp` pada seluruh fungsi `SECURITY DEFINER`, dan mencegah non-admin mengubah `deleted_at` pada `profiles`.
- **UI Mapping Guru Mapel per Kelas (`src/lib/types.ts`, `src/app/(dashboard)/admin/mapping/page.tsx`, `dashboard/page.tsx`, `admin/data/page.tsx`)**:
  - Menambahkan pilihan kelas (`Select`) dan kolom kelas pada tab Guru Mapel di `/admin/mapping` dengan deduplikasi daftar mapel di dashboard dan supervisi admin.
- **Migrasi `xlsx` -> `exceljs` (`package.json`, `src/lib/excel.ts`, `siswa/page.tsx`, `UploadNilaiModal.tsx`)**:
  - Mengganti `xlsx@0.18.5` (CVE unpatched) dengan `exceljs`, membatasi unggahan ke `.xlsx` dan maksimal `5.000` baris (`MAX_EXCEL_ROWS`).
- **Middleware, Rate Limit OCR, Security Headers, & Validasi Admin Users API (`src/lib/supabase/middleware.ts`, `src/lib/rate-limit.ts`, `src/app/api/kehadiran/scan-ocr/route.ts`, `next.config.ts`, `src/app/api/admin/users/**`)**:
  - Memperbaiki celah bypass ekstensi statis pada rute terproteksi di middleware.
  - Menambahkan rate limiter per user (`10` req/`10` menit), timeout `30` detik (`AbortSignal.timeout`), cek profil aktif (`403`), dan sanitasi pesan error upstream pada `/api/kehadiran/scan-ocr`.
  - Menambahkan HTTP security headers (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`) pada `next.config.ts`.
  - Menambahkan validasi UUID/email/nama/password, urutan update Auth sebelum `profiles`, dan sanitasi pesan error `500` pada API `/api/admin/users`.
- **Testing & QA**:
  - Menambahkan `tests/next-config.test.ts` serta memperbarui `tests/supabase/rls-security-schema.test.ts`, `tests/lib/excel.test.ts`, `tests/lib/siswa.test.ts`, `tests/lib/supabase/middleware.test.ts`, `tests/api/kehadiran-scan-ocr.test.ts`, `tests/api/admin-users.test.ts`, dan `tests/api/admin-users-id.test.ts`.
  - Seluruh 52 test suites lulus (365 tests passed), `tsc --noEmit` 0 error, `npm run lint` 0 error.
- **PRD**:
  - Memperbarui `doc/PRD.md` (Bagian 6 & Bagian 9) sesuai seluruh perbaikan keamanan terbaru.

## Versi 0.3.51
### Multi-Pilih Kelas pada Mapping Guru Mata Pelajaran (`/admin/mapping`)
- **Helper Partisi Penugasan (`src/lib/mapping.ts`)**:
  - Menambahkan `partitionGuruMapelAssignments` untuk memisahkan daftar `kelas_id` terpilih menjadi baris baru (`toInsert`), baris soft-deleted untuk dipulihkan (`toRestoreIds`), dan penugasan yang sudah aktif.
- **Multi-Checkbox Kelas (`src/app/(dashboard)/admin/mapping/page.tsx`)**:
  - Mengganti dropdown kelas tunggal pada modal **Tugaskan Guru Mata Pelajaran** menjadi grid checkbox multi-pilih (`min-h-[44px]` ramah mobile, dukungan dark mode, serta tombol `Pilih Semua` / `Batal Semua`) sehingga 1 guru + 1 mapel dapat ditugaskan ke banyak kelas dalam satu kali simpan.
- **Testing & QA**:
  - Menambahkan `tests/lib/mapping.test.ts` dan `tests/components/admin-mapping.test.tsx`.
- **PRD**:
  - Memperbarui Bagian 9 `doc/PRD.md` dengan spesifikasi multi-pilih kelas pada `/admin/mapping`.
