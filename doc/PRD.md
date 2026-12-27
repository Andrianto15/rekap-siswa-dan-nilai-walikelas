# PRD — Rekap Siswa & Nilai Wali Kelas

## 1. Ringkasan

Aplikasi web **mobile-first** untuk guru wali kelas dalam mengelola **rekap kehadiran** dan **rekap nilai** siswa. Dibangun untuk **satu sekolah** dengan dua role: **Admin** dan **Guru**.

- **Tech stack**: Next.js (App Router) + Supabase (Auth, DB, Storage) + Vercel
- **Target**: Responsive web, dioptimalkan untuk mobile

---

## 2. User & Role

| Role | Deskripsi |
|------|-----------|
| **Admin** | Kelola user, mapping guru ↔ mapel ↔ kelas, akses semua data (read + write) |
| **Guru** | Input kehadiran & nilai untuk kelas & mapel yang di-assign, lihat dashboard |

> User dibuat oleh Admin. **Tidak ada fitur self-register**.

---

## 3. Konsep Data Utama

### 3.1 Tahun Ajaran & Semester

- Data dikelompokkan per **tahun ajaran** (misal: 2026/2027) dan **semester** (Ganjil / Genap).
- Admin menentukan tahun ajaran & semester aktif.
- Guru hanya bisa input data pada semester aktif.

### 3.2 Kelas & Siswa

- Satu guru = **satu kelas** (wali kelas).
- Siswa terdaftar di satu kelas per tahun ajaran.
- Identitas siswa memuat **NIS** (Nomor Induk Siswa, wajib), **NISN** (Nomor Induk Siswa Nasional, opsional), dan **Jenis Kelamin** (`L`/`P`, opsional).
- Input siswa bisa **satu per satu** atau **upload file Excel** dengan template kolom `NISN`, `NIS`, `Nama Lengkap`, dan `L/P`.

### 3.3 Mata Pelajaran

- Admin mapping guru ↔ mapel.
- Guru hanya input nilai mapel yang dia ajar.

### 3.4 Kehadiran

- Dua jenis presensi dalam sub-menu:
  1. **Kehadiran Mapel (Wali Kelas)**: Presensi ketidakhadiran per mata pelajaran yang diampu pada tabel `kehadiran`. Guru otomatis ter-mapping ke mapel yang diampu tanpa dropdown pemilihan, sedangkan Admin memiliki dropdown filter untuk memilih mapel. Tracking per hari per siswa (input per tanggal atau grid bulanan), default = **Hadir**.
  2. **Kehadiran Keseluruhan**: Rekapitulasi dan input angka jumlah ketidakhadiran per bulan (`S`, `I`, `A`, `D`, nilai integer `0..31`) per siswa pada tabel terpisah `kehadiran_keseluruhan`. Tampilan `Keseluruhan Semester` otomatis menjumlahkan seluruh bulan aktif pada semester berjalan. Admin dapat memilih seluruh kelas melalui dropdown, sedangkan Wali Kelas hanya dapat melihat dan mengisi kelas yang diampunya saja. Dilengkapi fitur **Scan Rekap Kehadiran (Dual-Mode OCR)** untuk membaca kolom `S`, `I`, `A` berdasarkan `NIS` dari foto buku rekap fisik menggunakan `Gemini Vision` atau `OCR Browser (Lokal)` lengkap dengan pratinjau & edit sebelum simpan (nilai `D` eksisting tetap dipertahankan).
- Status: **Sakit (S)**, **Izin (I)**, **Alfa (A)**, **Dispen (D)**.
- View dan export menampilkan identitas lengkap siswa (NIS & NISN).

### 3.5 Nilai

- Maksimal **5 komponen nilai** per mapel (misal: UH1, UH2, UTS, UAS, Tugas).
- Nama komponen bisa dikustomisasi oleh guru.
- Pengaturan komponen nilai: Urutan komponen unik per mapel, guru, dan semester dengan validasi ramah pengguna, saran urutan otomatis, penanda status urutan pada dropdown, dan penerjemah error teknis Postgres ke pesan toast manusiawi.
- Rata-rata dihitung otomatis dari komponen yang terisi.
- **Konfigurasi Mekanisme Penilaian & Komposisi Nilai Akhir per Guru per Semester (`konfigurasi_penilaian_guru`)**:
  - Berlaku untuk **seluruh guru** (bukan hanya wali kelas) dan disimpan per `(guru_id, semester_id)` pada menu Admin **Mapping Guru → tab Mekanisme Penilaian**.
  - **Mekanisme Input** (independen):
    - `manual` (default): 1–5 komponen input angka manual `0–100`.
    - `tugas_toggle`: 5 komponen tetap (`Tugas 1`, `Tugas 2`, `Tugas 3` pada urutan 1–3; `UTS`, `UAS` pada urutan 4–5). Komponen default dibuat otomatis jika belum tersedia. Tugas 1–3 otomatis terisi nilai `100` (Mengumpulkan) dan guru cukup toggle ke `0` (Tidak Mengumpulkan) untuk siswa yang tidak mengumpulkan; UTS & UAS tetap input manual `0–100`.
  - **Komposisi Nilai Akhir** (independen):
    - `rata_rata` (default): rata-rata murni dari seluruh komponen bernilai angka.
    - `berbobot`: `(rata-rata Tugas 1–3 × bobot_tugas%) + (rata-rata UTS & UAS 4–5 × bobot_ujian%)`, default `80% Tugas / 20% UTS & UAS` (dapat disesuaikan per guru dengan total wajib `100%`). Jika hanya salah satu UTS/UAS yang terisi, rata-rata ujian dihitung dari komponen yang terisi; jika belum ada nilai ujian, kontribusi ujian = `0`.
  - Rumus ini disinkronkan di halaman Input Nilai (mobile & desktop), Rekap Nilai, Upload Nilai Excel parsial, dan Ekspor Excel.
  - Saat **Admin** membuka/mengedit nilai kelas guru lain, sistem otomatis memakai konfigurasi dan `guru_id` milik guru terkait dengan urutan prioritas: `guru_mapel` (kelas + mapel + semester) → `guru_kelas` (wali kelas) → `komponen_nilai` eksisting → akun Admin.
- **Nilai akhir** = rata-rata (atau hasil berbobot), tapi bisa di-edit manual.
- Ranking otomatis berdasarkan nilai akhir.
- **Upload Nilai via Excel Parsial (`/nilai/input`)**: Guru/Admin dapat memilih cakupan **Per Kelas** (pilih satu kelas via dropdown) atau **Per Tingkat** (`Semua Kelas X`, `Semua Kelas XI`, dst. tanpa mencampur tingkat lain), mengunduh template Excel (`NIS`, `Nama`, `Kelas`, `Nilai 1` sampai `Nilai 5`) yang otomatis menyesuaikan daftar siswa & kolom `Kelas`, lalu mengunggah nilai secara parsial. Kolom nilai yang dibiarkan kosong tidak akan menimpa atau menghapus nilai komponen yang sudah tersimpan di database (misal jika hanya `Nilai 5` yang diisi, maka hanya komponen ke-5 yang diperbarui sementara komponen 1-4 tetap utuh). Jika slot `Nilai N` diisi namun komponen urutan `N` belum dibuat, sistem membuat komponen `Nilai N` otomatis saat impor. Rata-rata pada `nilai_akhir` dihitung ulang dari gabungan nilai eksisting dan nilai baru dengan tetap mempertahankan `nilai_akhir` manual jika sudah pernah di-override.
- Tampilan dan ekspor rekap nilai menampilkan integrasi informasi **absensi per mapel** (Sakit, Izin, Alpa, Dispen, Total Absen) serta identitas lengkap siswa (NIS & NISN).

---

## 4. Fitur Detail

### 4.1 Autentikasi

- Login via email + password (Supabase Auth).
- Tidak ada register — admin buat akun.
- Redirect berdasarkan role setelah login.

### 4.2 Dashboard Guru

- Summary kehadiran bulan ini dari `kehadiran_keseluruhan` kelas binaan (bulan dan tahun berjalan): total **S**, **I**, **A**, **D**.
- Total siswa di kelas.
- Quick action buttons ke input kehadiran & nilai.
- Khusus **Admin**: menampilkan statistik master data sekolah (*Total Kelas*, *Total Guru / Akun*, *Total Siswa Aktif*, *Mata Pelajaran*) beserta rincian **Siswa Aktif per Kelas** pada semester aktif (termasuk kelas dengan jumlah siswa `0`).

### 4.3 Menu Kehadiran (Guru & Admin)

| Fitur | Deskripsi |
|-------|-----------|
| Sub-menu Kehadiran Mapel | Rekap & input kehadiran khusus mata pelajaran berbasis tanggal. Guru otomatis ter-mapping ke mapelnya, Admin dapat memilih mapel melalui dropdown filter. |
| Sub-menu Kehadiran Keseluruhan | Rekap & input angka bulanan (`S`, `I`, `A`, `D`, rentang `0..31`) per siswa pada tabel `kehadiran_keseluruhan`. Admin bebas memilih kelas via dropdown, sedangkan Wali Kelas terkunci hanya pada kelas yang diampu (tanpa modal riwayat per tanggal). |
| Input per tanggal (Mapel) | Pilih tanggal -> tampilkan semua siswa -> pilih Hadir/S/I/A/D |
| Input per bulan (Mapel) | Pilih bulan -> grid siswa x tanggal -> isi S/I/A/D. Dilengkapi freeze header tanggal (sticky top), kolom nama siswa (sticky left), serta highlight hover interaktif dua arah (horizontal baris siswa dan vertikal kolom tanggal) dengan indikator aktif pada header dan sel perpotongan. |
| Input angka bulanan (Keseluruhan) | Pilih kelas (Admin) & bulan -> tampilkan seluruh siswa -> isi angka S, I, A, D (0-31) dengan total live dan tombol Simpan Presensi berbasis dirty-state. |
| Scan Rekap Kehadiran (OCR) | Pada sub-menu Kehadiran Keseluruhan, pilih Mode OCR (`Gemini Vision` atau `OCR Browser (Lokal)`), pilih Kelas & Bulan/Tahun, ambil foto kamera/galeri -> ekstrak kolom `S, I, A` via lookup `NIS` -> preview & edit hasil sebelum simpan ke `kehadiran_keseluruhan` (nilai `D` eksisting tetap dipertahankan). |
| Rekap per bulan | Tabel semua siswa, kolom: NISN, NIS, Nama, S, I, A, D count per bulan |
| Rekap keseluruhan | Tabel semua siswa, kolom: NISN, NIS, Nama, total S, I, A, D semester ini (penjumlahan lintas bulan aktif untuk Kehadiran Keseluruhan) |
| Rekap per siswa (Mapel) | Detail riwayat ketidakhadiran per tanggal per siswa pada sub-menu Kehadiran Mapel (menampilkan NISN & NIS) |
| Download Excel | Export rekap ke file `.xlsx` lengkap dengan judul sub-menu/mapel, NISN, dan NIS |

### 4.4 Menu Nilai (Guru)

| Fitur | Deskripsi |
|-------|-----------|
| Input nilai | Pilih mapel → tabel siswa (NISN, NIS, Nama) × komponen nilai → isi nilai (atau tombol toggle `100`/`0` untuk slot Tugas 1–3 pada mode `tugas_toggle` dengan banner mode & komposisi aktif) |
| Upload Nilai Excel | Pilih cakupan (`Per Kelas` atau `Per Tingkat`, misal `Semua Kelas X` / `Semua Kelas XI`) -> unduh template Excel (`NIS`, `Nama`, `Kelas`, `Nilai 1`-`Nilai 5`) yang menyesuaikan cakupan -> unggah file -> otomatis masuk langkah pratinjau nilai lama vs nilai baru (kolom kosong bertanda `Tetap`, filter status, tombol `Kembali`) -> klik `Simpan Nilai` untuk impor parsial ke database |
| Rekap nilai | Tabel semua siswa + komponen + rata-rata per mapel + NISN & NIS + info absensi per mapel (S, I, A, D) |
| Nilai akhir | Tabel nilai akhir (rata-rata) per siswa, editable |
| Ranking | Urutan siswa 1-N berdasarkan nilai akhir |
| Download Excel | Export rekap nilai ke file `.xlsx` lengkap dengan urutan NISN, NIS, komponen, rata-rata, nilai akhir, predikat, dan statistik absensi per mapel |

### 4.5 Menu Siswa (Guru)

| Fitur | Deskripsi |
|-------|-----------|
| Daftar siswa | List siswa dengan kolom Checkbox, No, NISN, NIS, Nama, Kelas, L/P, dan Aksi. Default awal menampilkan kelas `X APAT` (admin) atau kelas binaan (wali kelas); admin memiliki opsi filter `Semua Kelas` serta pencarian global lintas seluruh kelas berdasarkan Nama, NIS, atau NISN |
| Tambah siswa | Form input satu per satu (NIS, NISN opsional, Nama Lengkap, Jenis Kelamin L/P, Kelas) dengan validasi NIS aktif tunggal per semester agar tidak ada 2 siswa aktif bersamaan di kelas yang sama maupun berbeda |
| Upload Excel | Upload file `.xlsx` untuk bulk import (kolom NISN, NIS, Nama Lengkap, L/P) dengan indikator parameter kelas & semester tujuan impor serta deteksi duplikat NIS di file dan konflik NIS aktif di kelas lain |
| Edit / Hapus | Edit data siswa termasuk pindah kelas langsung dari modal edit (khusus Admin; Wali Kelas terkunci di kelas binaannya sesuai RLS) dengan validasi NIS aktif tunggal, hapus siswa satu per satu, bulk delete terpilih via checkbox, atau hapus seluruh siswa di kelas aktif (soft delete) |

### 4.6 Menu Admin

| Fitur | Deskripsi |
|-------|-----------|
| Kelola user | CRUD user (guru/admin), assign role |
| Kelola kelas | CRUD kelas |
| Kelola mapel | CRUD mata pelajaran |
| Mapping guru ↔ mapel | Assign mapel ke guru |
| Mapping guru ↔ kelas | Assign kelas ke guru (wali kelas) |
| Mekanisme penilaian per guru | Tab ke-3 pada halaman Mapping Guru (`/admin/mapping`) untuk mengatur mekanisme input (`Manual` / `Tugas Toggle 1–3 + UTS/UAS 4–5`) dan komposisi nilai akhir (`Rata-rata Murni` / `Berbobot` dengan bobot Tugas % + UTS & UAS % = 100%) per guru per semester |
| Tahun ajaran & semester | Kelola periode, set aktif |
| View semua data | Pilih guru + mapel -> lihat/edit kehadiran keseluruhan (`kehadiran_keseluruhan` kelas binaan via `/kehadiran/input?type=keseluruhan&kelasId=...`) & nilai (lengkap dengan NIS & NISN) |

---

## 5. Non-Functional Requirements & Data Safety

| Aspek | Target |
|-------|--------|
| **Responsive** | Mobile-first, usable di 360px+ |
| **Performance** | First load < 3s di 3G |
| **Auth** | Row Level Security (RLS) di Supabase |
| **Data Safety & Soft Delete** | Universal soft delete (`deleted_at timestamptz null`) pada seluruh 14 tabel database (`profiles`, `tahun_ajaran`, `semester`, `kelas`, `mapel`, `guru_kelas`, `guru_mapel`, `siswa`, `kehadiran`, `kehadiran_keseluruhan`, `komponen_nilai`, `nilai`, `nilai_akhir`, `konfigurasi_penilaian_guru`). Seluruh query select memfilter `deleted_at is null`, dan operasi delete melakukan update timestamp. Partial unique index digunakan untuk record aktif (`where deleted_at is null`). Operasi upsert (impor siswa, mapping guru, input nilai, input kehadiran keseluruhan, konfigurasi penilaian guru) dipartisi menjadi query eksisting + insert data baru / update data lama / soft-delete untuk kompatibilitas PostgreSQL partial unique indexes tanpa error `42P10`. |
| **Audit Timestamps** | Universal audit columns (`created_at timestamptz default now()` & `updated_at timestamptz default now()`) pada seluruh 14 tabel database. `created_at` diisi sekali saat insert, dan `updated_at` diperbarui otomatis oleh trigger PostgreSQL (`handle_updated_at()`) dan layer aplikasi pada setiap update/mutasi. |
| **Browser** | Chrome, Safari, Firefox (latest 2 versions) |

---

## 6. Out of Scope (V1)

- Notifikasi push / email
- Multi-sekolah / multi-tenant
- Cetak raport
- Integrasi Dapodik
- PWA / offline mode
- Chat / komunikasi guru-siswa

---

## 7. Testing Strategy & Quality Assurance

- **Framework**: Jest + React Testing Library (`@testing-library/react`)
- **Environment**: Custom JSDOM with Node Web Standard APIs (Fetch, Request, Response, Headers)
- **Test Directory**: `tests/`
- **Coverage Suites**:
  - `tests/lib/kehadiran-mapel.test.ts`: Validasi logika pemisahan presensi per mapel vs keseluruhan, agregasi kehadiran per mapel ke rekap nilai siswa, serta kontrol hak akses filter mapel untuk Admin vs Guru.
  - `tests/lib/kehadiran-keseluruhan.test.ts`: Validasi sanitasi input angka `0..31`, parsing parameter bulan/tahun, isolasi akses kelas Admin vs Wali Kelas vs Guru tanpa kelas, deteksi dirty state, agregasi bulanan & semester, serta partisi simpan aman (`insert`, `update`, `soft-delete`).
  - `tests/lib/kehadiran-ocr.test.ts`: Validasi normalisasi `NIS`, validasi payload gambar OCR (`jpeg/png/webp`, max `5 MB`), builder payload & parser response Gemini Vision, parser TSV/teks Tesseract browser, pencocokan `NIS` ke siswa kelas target, dan preservasi nilai `dispen` (`D`).
  - `tests/api/kehadiran-scan-ocr.test.ts`: Verifikasi endpoint `POST /api/kehadiran/scan-ocr` (auth `401`, validasi `400`, isolasi wali kelas `403`, missing `GEMINI_API_KEY` `503`, kuota penuh `429 QUOTA_EXCEEDED`, sukses `200` untuk Admin & Wali Kelas).
  - `tests/components/kehadiran-keseluruhan.test.tsx`: Verifikasi halaman rekap `/kehadiran` dan form input `/kehadiran/input?type=keseluruhan` (lock kelas Wali Kelas, abaikan tampering `kelasId` URL, empty state guru tanpa kelas, input angka S/I/A/D dengan target sentuh 44px, live total, dan persistensi ke `kehadiran_keseluruhan`).
  - `tests/components/scan-kehadiran-modal.test.tsx`: Verifikasi tombol `Scan Rekap` pada mode `Kehadiran Keseluruhan`, dual-mode switcher (`Gemini Vision` & `OCR Browser (Lokal)`), penguncian kelas wali kelas, fallback 1-klik ke OCR Browser saat kuota Gemini habis (`429`), preview & edit angka `S/I/A`, filter `Semua Siswa`/`Ada Absen`, serta simpan ke `kehadiran_keseluruhan` dengan preservasi `dispen`.
  - `tests/lib/siswa.test.ts`: Validasi struktur data Siswa (NIS, NISN, Jenis Kelamin L/P), format template Excel impor, parsing Excel file dengan NISN & L/P, algoritma pencarian/filter siswa global (`filterSiswaGlobal`), resolusi kelas default `X APAT` (`resolveDefaultKelasId`), opsi filter & modal kelas berbasis role (`buildKelasFilterOptions`, `buildModalKelasOptions`), validasi NIS aktif tunggal (`findDuplicateActiveNis`, `findImportNisConflicts`, `formatSiswaSaveError`), partisi aman operasi import (`partitionSiswaImport`), serta helper seleksi bulk delete (`toggleSiswaSelection`, `toggleAllSiswaSelection`, `isAllSiswaSelected`, `isSomeSiswaSelected`).
  - `tests/lib/kehadiran.test.ts`: Validasi agregasi presensi ketidakhadiran (S, I, A, D), total ketidakhadiran, siklus transisi status grid bulanan, filtering penyimpanan absence-only, format kolom ekspor Excel, serta deteksi perubahan status (dirty state checking).
  - `tests/lib/utils.test.ts`: Utility formatting (`formatDate`, `formatShortDate`, `formatNumber`) & `cn`.
  - `tests/lib/excel.test.ts`: Template download, Excel export, and Excel file parser (`parseExcelFile`).
  - `tests/lib/soft-delete.test.ts`: Soft delete integrity verification, active records filtering logic & model structure.
  - `tests/lib/timestamps.test.ts`: Timestamp mutation tracking, `created_at` immutability & `updated_at` trigger logic.
  - `tests/hooks/useRole.test.ts` & `tests/hooks/useAuth.test.ts`: Role resolution, session state management & sign out.
  - `tests/lib/supabase/supabase.test.ts`: Browser and server Supabase client instantiation.
  - `tests/lib/supabase/middleware.test.ts`: Authentication guarding, admin role authorization, and route redirection.
  - `tests/api/admin-users.test.ts` & `tests/api/admin-users-id.test.ts`: User management API endpoints (auth, validation, soft-delete & CRUD responses).
  - `tests/components/ui.test.tsx`: UI primitives (`Button`, `Badge`, `Input`, `Select`, `Modal`, `ConfirmDialog`, `Toast`, `Table`).
  - `tests/components/kelas-dropdown.test.tsx`: Verifikasi format label dropdown pemilih kelas langsung menggunakan nama kelas tanpa redundant prefix "Kelas ".
  - `tests/components/kelas-table.test.tsx`: Verifikasi rendering tabel kelas menampilkan nama kelas ("Kelas [nama]") tanpa badge redundan.
  - `tests/components/siswa-table.test.tsx`: Verifikasi rendering tabel siswa dengan kolom checkbox seleksi massal, urutan kolom NISN sebelum NIS, interaksi select-all / indeterminate, banner info parameter kelas tujuan impor, dan pratinjau impor Excel.
  - `tests/components/kehadiran-nilai-table.test.tsx`: Verifikasi rendering tabel Kehadiran, Rekap Nilai, dan Input Nilai dengan urutan kolom NISN sebelum NIS.
  - `tests/components/input-kehadiran.test.tsx`: Verifikasi status disabled/enabled tombol Simpan Presensi pada perubahan data, freeze header tanggal & kolom nama siswa, serta interaktivitas hover highlight dua arah (horizontal baris siswa dan vertikal kolom tanggal).
  - `tests/components/a11y-p1.test.tsx`: Verifikasi kepatuhan A11y (viewport pinch-to-zoom tidak dimatikan, aria-invalid/aria-describedby pada Input/Select, dialog role & modal aria-labelledby, serta theming dark mode pada Table).
  - `tests/components/header.test.tsx`: Verifikasi rendering dinamis semester aktif dari Supabase, fallback teks saat belum diatur, adaptasi label mobile-first, dan penanganan aksi logout pada komponen Header.
  - `tests/components/a11y-p2.test.tsx`: Verifikasi focus trap keyboard (`Tab` & `Shift+Tab` wrapping) pada komponen `Modal` dan `ConfirmDialog` demi kepatuhan WCAG 2.4.3 Focus Order.
  - `tests/lib/komponen-nilai.test.ts`: Verifikasi validasi client-side keunikan nomor urutan komponen nilai, humanisasi error database PostgreSQL (`uq_komponen_nilai_urutan_active`), dan penentuan otomatis slot urutan kosong berikutnya (`getNextAvailableOrder`).
  - `tests/lib/nilai-excel.test.ts`: Verifikasi header dan pre-fill template Excel nilai (`NIS`, `Nama`, `Kelas`, `Nilai 1`-`Nilai 5`, termasuk per-siswa `kelasNama` untuk mode per tingkat), sanitasi formula injection, parsing sel nilai (`0` valid vs kosong dilewati, desimal koma/titik), isolasi `NIS` kelas aktif maupun `allowMultiClass` per tingkat (`extractKelasTingkat`, `groupKelasByTingkat`) dengan validasi kolom `Kelas` per siswa, `chunkArray`, serta `buildNilaiPartialSavePlan` (update parsial tanpa menimpa kolom kosong, auto-create slot komponen, revive soft-delete, rekalkulasi `rata_rata` dan preservasi override manual `nilai_akhir`).
  - `tests/components/upload-nilai-modal.test.tsx`: Verifikasi modal `UploadNilaiModal` dengan alur 2 langkah (`Upload` -> `Preview` -> `Simpan Nilai`): pemilihan cakupan `Per Kelas` (dropdown kelas) vs `Per Tingkat` (`Semua Kelas X` / `Semua Kelas XI`, pemblokiran `NIS` lintas tingkat, adaptasi template & preview kolom `Kelas`), transisi otomatis ke pratinjau setelah unggah, tampilan nilai lama yang dipertahankan (`Tetap (80)`), navigasi `Kembali` / `Lihat Preview`, upload parsial hanya `Nilai 5` tanpa menyentuh `Nilai 1`-`4`, auto-create komponen baru saat slot belum ada, serta pemblokiran baris lintas kelas / `NIS` tidak dikenal.
  - `tests/components/footer.test.tsx`: Verifikasi rendering semantic footer (`<footer>` / `role="contentinfo"`), atribusi hak cipta, badge lisensi MIT, label versi aplikasi, dan clearance padding bawah untuk navigasi mobile `BottomNav`.
  - `tests/components/dashboard-layout.test.tsx`: Verifikasi integrasi terpadu layout utama dashboard yang merender `Header`, `Sidebar`, `BottomNav`, dan `Footer` pada seluruh halaman terautentikasi setelah login.
  - `tests/readme.test.ts`: Verifikasi integritas struktur berkas `README.md`, keberadaan aset branding/logo, badges, kelengkapan panduan instalasi/QA, penggunaan GitHub admonitions, dan ketiadaan section redundan sesuai standar open-source.
  - `tests/dependencies.test.ts`: Verifikasi persyaratan versi dependensi framework aman (Next.js >= 16.5.1, React >= 19.3.1) dan konfigurasi build stabil dengan flag `--webpack`.
- **Command**: `npm test` / `npm run test:coverage`

---

## 8. UI/UX Standards & Form Controls

- **A11y & Aksesibilitas Mobile (WCAG 2.1 AA Compliance)**:
  - **Pinch-to-Zoom**: Viewport tidak menonaktifkan zoom pengguna (`maximumScale` dan `userScalable: false` dihapus) demi kepatuhan WCAG 1.4.4 Resize Text.
  - **Accessible Names & Form States (WCAG 4.1.2)**: Seluruh input matriks nilai per siswa, dropdown filter kelas & mapel tanpa label visual, dan tombol aksi ikonik (Edit, Hapus, Navigasi Bulan) wajib menyertakan atribut `aria-label` deskriptif.
  - **Error Linking**: Komponen `Input` dan `Select` otomatis menambahkan atribut `aria-invalid="true"` dan `aria-describedby` ke elemen teks error saat validasi gagal.
  - **Dialog Semantics & Focus Trap (WCAG 2.4.3 Focus Order)**: Komponen `Modal` menggunakan `role="dialog"`, `aria-modal="true"`, tautan ID `aria-labelledby` & `aria-describedby`, serta mekanisme focus trap keyboard yang membatasi navigasi `Tab`/`Shift+Tab` di dalam dialog. Auto-focus elemen interaktif pertama hanya dieksekusi saat modal pertama kali terbuka (`isOpen` transisi ke `true`) dengan proteksi `contains(document.activeElement)` dan referensi `onClose` stabil via ref, sehingga form modal yang me-render ulang state (seperti pengetikan nama komponen nilai) tidak merebut fokus kembali ke tombol tutup/close icon X. `ConfirmDialog` menggunakan `role="alertdialog"` dengan auto-focus tombol konfirmasi dan Tab focus wrap-around yang sama.
  - **Live Regions**: Komponen `Toast` menggunakan container `role="status"` dan `aria-live="polite"`.
  - **Motion Sensitivity (WCAG 2.3.3)**: Implementasi gentle fallback pada `@media (prefers-reduced-motion: reduce)` (durasi transisi 50ms terukur dan mematikan infinite spin) guna menjaga persepsi perubahan state tanpa memicu gangguan vestibular.
- **Theming & Dark Mode Foundation**:
  - Seluruh layout inti (`Header`, `Sidebar`, `BottomNav`) dan komponen UI dasar (`Table`, `Modal`, `ConfirmDialog`, `Toast`, `Input`, `Select`) mendukung kelas semantik varian mode gelap (`dark:*`) berkesinambungan dengan token CSS `DESIGN.md`.
- **Sub-Menu Kehadiran (Kehadiran Mapel & Kehadiran Keseluruhan)**:
  - Tersedia navigasi tab switcher responsif pada modul `/kehadiran` dan `/kehadiran/input`.
  - Pada **Kehadiran Mapel**, Admin memiliki akses filter dropdown pemilihan mata pelajaran, sedangkan Guru otomatis menggunakan mapel yang diampu dengan tampilan badge/indikator nama mapel tanpa dropdown.
  - Pada **Kehadiran Keseluruhan**, data disimpan per bulan sebagai angka `S`, `I`, `A`, `D` (`0..31`) pada `kehadiran_keseluruhan` tanpa switcher Harian/Grid dan tanpa modal riwayat tanggal. Admin dapat memilih seluruh kelas melalui dropdown, sedangkan Wali Kelas terkunci hanya pada kelas binaannya (dan Guru tanpa penugasan wali kelas melihat empty state informatif dengan kontrol input dinonaktifkan).
  - Form input `/kehadiran/input?type=keseluruhan` menggunakan reflow mobile-first: kartu per siswa dengan grid input `2x2` (`sm:grid-cols-4`) di layar kecil/tablet (`<md`) dan tabel terstruktur scrollable (`overflow-auto max-h-[calc(100vh-240px)]`) dengan header tabel `sticky top-0` di desktop (`>=md`), bar filter & tombol `Simpan Presensi` yang `sticky top-16` di bawah navbar utama saat halaman di-scroll, target sentuh minimal `44px`, label aksesibilitas `aria-label` per siswa & status, live total absen, serta dukungan dark mode penuh.
  - Modal `Scan Rekap Kehadiran` (`ScanKehadiranModal.tsx`) menggunakan container scrollable `max-h-[90dvh]`, tombol pilihan mode OCR, trigger kamera/galeri `min-h-[44px]`, preview edit mobile-first (`grid-cols-3` kartu `<md`, tabel `>=md`), dan penanda jelas tanpa em dash atau ikon dekoratif.
- **Matrix Presensi Bulanan (`/kehadiran/input?mode=grid`)**:
  - **Freeze Header & Kolom**: Container scrollable `overflow-auto` dengan `sticky top-0` untuk baris header tanggal dan `sticky left-0` untuk kolom Nama Siswa.
  - **Highlight Interaktif Dua Arah (Cross-Highlighting)**:
    - **Horizontal**: Baris siswa di-highlight saat kursor berada di atasnya (`hover:bg-blue-50/80` pada baris dan `group-hover:bg-blue-50/80` pada sel sticky nama siswa).
    - **Vertikal**: Saat kursor berada di sel kolom tanggal tertentu atau di header tanggal, seluruh kolom tanggal tersebut ter-highlight secara vertikal. Header tanggal mendapat penanda aktif (`bg-blue-100 text-blue-800 font-bold shadow-xs`), sel berstatus (`S`, `I`, `A`, `D`) dipertegas dengan kontras warna aktif yang lebih jelas, dan sel kosong mendapat background `bg-blue-50/90`.
    - **Fokus Titik Temu**: Sel persimpangan aktif (baris aktif + kolom aktif) memiliki sorotan terkuat (`hover:!bg-blue-200 hover:!text-slate-800`), memudahkan verifikasi absensi siswa pada tanggal yang dituju.
- **Integrasi Absensi & Ekspor Excel pada Rekap Nilai & Ranking (`/nilai`)**:
  - Tabel Rekap Nilai menyajikan kolom informasi absensi per mata pelajaran (S, I, A, D) di samping rekapitulasi komponen nilai, rata-rata, nilai akhir, dan ranking.
  - Ekspor Excel rekap nilai menyertakan kolom rincian ketidakhadiran per mapel secara otomatis.
  - Tombol **Unduh Excel** menyediakan 2 opsi dropdown: **Kelas Ini** (1 sheet untuk kelas aktif, file `Rekap_Nilai_<Kelas>_<Mapel>.xlsx`) dan **Semua Kelas** (1 file `Rekap_Nilai_Semua_Kelas_<Mapel>.xlsx` dengan 1 sheet per kelas non-kosong untuk mapel aktif, sanitasi nama sheet maks 31 karakter & unik). Hasil ekspor Excel selalu diurutkan berdasarkan nama siswa (A-Z) dengan kolom `Peringkat` tetap terisi sesuai nilai akhir.
- **Tabel Kelola Kelas (Admin)**:
  - Kolom Nama Kelas pada tabel Kelola Kelas (`/admin/kelas`) hanya menampilkan teks nama kelas (`"Kelas [nama]"`) tanpa kotak badge nama kelas ganda/redundan di sampingnya.
- **Dropdown Pemilihan Kelas**:
  - Seluruh opsi dropdown kelas (`<Select>`) menampilkan nama kelas secara langsung tanpa prefix "Kelas " (contoh: `"XI TKJ 3"`, `"X RPL 1"`, bukan `"Kelas XI TKJ 3"`).
  - Konsisten diterapkan di seluruh modul: Siswa, Kehadiran, Input Kehadiran, Nilai, Input Nilai, Admin Supervisi Data, dan Admin Mapping Guru/Wali Kelas.
- **Identitas Siswa & Kolom Seleksi Siswa**:
  - Urutan kolom pada tabel daftar siswa (`/siswa`): `[Checkbox]` → `No` → `NISN` → `NIS` → `Nama Siswa` → `Kelas` → `L/P` → `Aksi`.
  - Urutan kolom pada tabel rekap kehadiran (`/kehadiran`), tabel rekap nilai (`/nilai`), dan tabel matriks input nilai (`/nilai/input`): `No` / `Peringkat` → `NISN` → `NIS` → `Nama Siswa` ...
  - Ekspor spreadsheet Excel dan pratinjau data impor menggunakan urutan kolom **NISN**, **NIS**, **Nama Lengkap**, dst.
  - Input NISN dan Jenis Kelamin bersifat opsional namun disertakan dalam template download, import Excel, tabel daftar siswa, pratinjau data, dan form modal siswa.
- **Mekanisme Bulk Delete & Delete All pada Kelola Data Siswa (`/siswa`)**:
  - Checkbox per baris dan checkbox select-all pada header tabel dengan dukungan status *indeterminate*.
  - Toolbar aksi bulk responsif (mobile-first) yang muncul otomatis saat ada siswa terpilih: menyajikan badge counter siswa terpilih, tombol *Batalkan Pilihan*, dan tombol *Hapus Terpilih (N)*.
  - Tombol *Hapus Semua* pada header untuk menghapus seluruh siswa di kelas aktif dalam satu tindakan terkonfirmasi (hanya tampil saat kelas spesifik dipilih dan tidak sedang dalam mode pencarian global).
  - Dialog konfirmasi bahaya (`variant: 'danger'`) untuk mencegah penghapusan data yang tidak disengaja.
  - Eksekusi soft-delete aman terisolasi pada `semester_id` aktif (serta terkunci pada `kelas_id` binaan untuk non-admin).
- **Modal Impor Siswa via Excel (`/siswa`)**:
  - Menyajikan banner informasi parameter kelas tujuan impor yang aktif dipilih (`currentKelas`) beserta semester dan tahun ajaran berjalan secara kontras dan mobile-friendly di bagian atas modal.
  - Mencegah kebingungan atau salah target impor kelas bagi wali kelas maupun admin saat mengunggah file spreadsheet.
- **Status Presensi Siswa**:
  - Pilihan status ketidakhadiran mencakup Sakit (S - Amber), Izin (I - Blue), Alfa (A - Rose), dan Dispen (D - Purple).
  - Terintegrasi di input harian, matrix bulanan, rekap kehadiran, dashboard, supervisi admin, dan ekspor spreadsheet.
- **Form Input Presensi (Simpan Presensi State)**:
  - Tombol Simpan Presensi pada `/kehadiran/input` berstatus disabled secara default ketika tidak ada perubahan status dari database baseline.
  - Tombol otomatis menjadi aktif (enabled) hanya ketika terdapat perbedaan antara status saat ini dengan status awal (mode harian maupun bulanan).
  - Tombol kembali disabled setelah proses penyimpanan berhasil diselesaikan atau perubahan dibatalkan ke nilai semula.
- **Indikator Semester Aktif Dinamis & Adaptasi Mobile Header (`Header.tsx`)**:
  - Semester aktif dimuat secara dinamis via query Supabase (`semester` relasi `tahun_ajaran` dengan filter `is_active = true` dan `deleted_at is null`).
  - Fallback informatif (`Belum Diatur`) bila belum disetel oleh Administrator.
  - Ergonomi mobile-first: menyembunyikan prefix label visual `"Semester Aktif: "` pada breakpoint kecil (`<sm`), mempertahankan ikon kalender dan format ringkas (misal: `Ganjil 2026/2027`) untuk mencegah overflow layout dengan pill identitas pengguna dan kontrol logout.
- **Standar Design System & Mobile Ergonomics (DESIGN.md)**:
  - **Palet Warna**: Steel Blue Accent (`#4682b4`, dark `#6ba3ce`, hover `#36648b`), Sky Glow Accent (`#0ea5e9`, dark `#38bdf8`), Slate neutrals (`#f8fafc` bg, `#ffffff` card, `#e2e8f0` border, `#0f172a` text main).
  - **Tipografi**: Public Sans untuk display & body, JetBrains Mono untuk code & metadata teknis.
  - **Bentuk & Elevasi**: Base radius `0.5rem` (`rounded-lg`), Card radius `1rem` (`rounded-xl`), Pill radius `rounded-full`. Resting surface flat dengan hairline border (`1px solid var(--border-card)`), elevasi bertingkat (`--shadow-card-hover`, `--shadow-modal`) hanya aktif saat hover/focus/modal.
  - **Touch Ergonomics**: Minimum tap target 44px (`min-h-[44px]`) untuk seluruh kontrol interaktif di mobile, padding responsif dengan dukungan `env(safe-area-inset-bottom)`.
  - **Antislop Rules**: Ikon kontekstual fungsional tanpa pulse tanpa tujuan (misal `CalendarDays` pada indikator semester aktif).
- **Aksesibilitas & Standar Kontras Matriks Kehadiran (`/kehadiran/input`)**:
  - Matriks kehadiran bulanan memenuhi standar rasio kontras WCAG 2.1 AA (minimal 4.5:1). Mengeliminasi status teks kontras rendah pada hover kolom aktif dengan warna kontras tinggi `text-blue-950 font-bold dark:text-blue-100` pada `bg-blue-100` / `bg-blue-200`. Tanda presensi default menggunakan `text-slate-500 dark:text-slate-400`.
  - Aksesibilitas keyboard dan pembaca layar: tabel matriks kehadiran mengimplementasikan semantik ARIA `role="grid"`, `role="row"`, `role="columnheader"`, `role="rowheader"`, dan `role="gridcell"`. Sel matriks mendukung navigasi fokus (`tabIndex={0}`) serta pengubahan siklus status presensi via tombol `Enter` atau `Space` dan dilengkapi `aria-label` deskriptif lengkap (nama siswa, tanggal, dan status presensi).
- **Standardisasi Touch Target 44x44px & Aksesibilitas Kontrol Tabel (WCAG 2.5.5 & 4.1.2)**:
  - Seluruh tombol aksi ikon pada tabel admin (`/admin/kelas`, `/admin/users`, `/admin/periode`, `/admin/mapel`, `/admin/mapping`, `/kehadiran`, dan `/nilai/input`) distandarkan dengan dimensi target sentuh minimal 44x44px (`min-h-[44px] min-w-[44px] flex items-center justify-center`).
  - Dilengkapi atribut `aria-label` deskriptif unik per baris data (misal: `"Edit nama kelas 7A"`, `"Hapus pengguna Budi"`, `"Lihat riwayat ketidakhadiran Siti"`) demi kepatuhan pembaca layar.
- **Standarisasi Kontrol Toggle Presensi Harian (`/kehadiran/input`)**:
  - Tombol pilihan status presensi harian (Hadir, Sakit, Izin, Alpa, Dispen) diperbesar ke standar mobile touch ergonomics `min-h-[44px] px-3.5 py-2` guna mencegah salah tekan (mis-tap) saat pencatatan presensi kelas melalui perangkat seluler.
  - Mengimplementasikan atribut state `aria-pressed` (true/false), `aria-label`, dan varian tema gelap (`dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300`).
- **Kontrol Pengalih Tema (Theme Switcher) & Konsistensi Dark Mode Terpadu**:
  - Tombol pengalih mode gelap / terang (Sun/Moon toggle) terintegrasi pada `Header.tsx` (desktop & mobile) dan drawer menu `BottomNav.tsx` (mobile) dengan persistensi `localStorage` ('theme': 'light' | 'dark'), sinkronisasi real-time via `THEME_EVENT` (`theme-change`), serta manajemen class `.dark` di root `<html>`.
  - Mengonfigurasi `@custom-variant dark (&:where(.dark, .dark *));` pada Tailwind CSS v4 di `src/app/globals.css` agar utility classes `dark:...` mematuhi class `.dark` secara deterministik dan tidak teroverride oleh media query `prefers-color-scheme` saat pengguna beralih ke mode terang.
  - Mencegah Flash of Unstyled Content (FOUC) melalui inline script sinkronisasi tema di `<head>` `RootLayout` (`src/app/layout.tsx`).
  - Memenuhi standar touch target minimal 44x44px (`min-h-[44px] min-w-[44px]`) serta dilengkapi atribut `aria-label` deskriptif (`Ganti ke Mode Gelap` / `Ganti ke Mode Terang`).
  - Halaman Dashboard (`/dashboard`) diselaraskan penuh dengan varian tema gelap (`dark:bg-slate-900`, `dark:border-slate-800`, `dark:text-slate-100`, `dark:text-slate-400`, `dark:bg-blue-950/60`, `dark:bg-emerald-950/60`, `dark:bg-amber-950/60`, `dark:bg-teal-950/60`).
  - Palet status dispensasi (`Badge variant="dispen"`) diselaraskan ke warna semantik Teal (`bg-teal-100 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300`) guna menghindari kesan AI color palette dan mempertahankan kontras visual natural di mode terang maupun gelap.
- **Pengaturan Komponen Nilai & Validasi Humanis (`/nilai/input`)**:
  - Modal pengaturan komponen nilai menyediakan pemilihan urutan tampil 1..5 dengan penanda visual jika suatu nomor urutan telah digunakan oleh komponen lain (`Urutan N (Dipakai: [nama])`).
  - Sistem otomatis menyarankan slot nomor urutan terendah yang masih tersedia (`getNextAvailableOrder`) saat membuka modal tambah atau membatalkan mode edit, mencegah konflik nomor urutan pada daftar non-kontigu.
  - Validasi *client-side* memblokir pengiriman urutan duplikat sebelum request ke database dikirim.
  - Error handler memetakan pesan teknis database PostgreSQL `duplicate key value violates unique constraint "uq_komponen_nilai_urutan_active"` menjadi notifikasi toast manusiawi: `"Nomor urutan [N] sudah digunakan oleh komponen lain. Silakan pilih nomor urutan yang berbeda."` dengan judul `"Urutan Sudah Digunakan"`.
- **Modal `UploadNilaiModal` (`/nilai/input`)**:
  - Menggunakan alur 2 langkah (`Upload` -> `Preview` -> `Simpan Nilai`): pada langkah 1 menampilkan banner konteks target (termasuk jumlah siswa), pemilih cakupan `Per Kelas` (dropdown pilih kelas) vs `Per Tingkat` (dropdown `Semua Kelas X`, `Semua Kelas XI`, dst.), pemetaan kolom `Nilai 1`-`Nilai 5`, tombol `Unduh Template` (`min-h-[44px]`), dan area unggah `.xlsx` tanpa tombol simpan sebelum pratinjau; setelah file terbaca otomatis berpindah ke langkah 2 (`Pratinjau Sebelum Simpan`).
  - Langkah pratinjau menyediakan ringkasan status (`Valid`, `Dilewati`, `Tidak Valid`), filter (`Semua`, `Valid`, `Tidak Valid`), kolom `Kelas` pada mode `Per Tingkat`, perbandingan nilai lama vs nilai baru (`old -> new` atau coret nilai lama), penanda `Tetap (nilai)` untuk kolom kosong, tombol `Kembali`, dan tombol `Simpan Nilai` dengan batching chunk (`100` siswa per batch).
  - Mobile-first reflow: daftar kartu per siswa di layar kecil (`<md`) dan tabel scrollable di desktop (`>=md`) dengan target sentuh `min-h-[44px]`, kontras WCAG 2.1 AA, label aksesibel, dan dukungan dark mode penuh.
- **Tombol Keluar & Konfigurasi Overlay Lingkungan Pengembangan (`Sidebar.tsx`, `next.config.ts`)**:
  - Tombol aksi Keluar akun pada sidebar navigasi menggunakan ikon standar `LogOut` dari `lucide-react` dengan standar aksesibilitas touch target minimal 44px (`min-h-[44px]`), atribut `title="Keluar"`, serta `aria-label="Keluar"`.
  - Mengonfigurasi `devIndicators: false` pada `next.config.ts` untuk menonaktifkan badge floating developer indicator Next.js ("N") di pojok kiri bawah yang menutupi ikon tombol keluar pada lingkungan development (`next dev`).
- **Fitur Collapse Side Menu Desktop (`DashboardShell.tsx`, `Sidebar.tsx`)**:
  - Pengguna desktop (`>=md`) dapat menciutkan (`md:w-20`) atau memperluas (`md:w-64`) sidebar melalui tombol toggle (`PanelLeftClose` / `PanelLeftOpen`, touch target `min-h-[44px] min-w-[44px]`, atribut `aria-label` & `aria-expanded`) di header sidebar.
  - State collapse dikelola pada `DashboardShell.tsx` dengan penyesuaian padding konten utama dinamis (`md:pl-20` vs `md:pl-64`, transisi `duration-200`) serta persistensi `localStorage` (`sidebar-collapsed`).
  - Saat diciutkan, teks brand, header section, label menu, dan teks tombol keluar disembunyikan, ikon dipusatkan dengan tooltip `title` pada setiap item navigasi; tampilan mobile tetap menggunakan `BottomNav`.
- **Lisensi Repositori**:
  - Seluruh repositori dan source code dilisensikan di bawah open-source [MIT License](file:///Users/andriantonuriskandar/Documents/Playground/rekap-siswa-dan-nilai-walikelas/LICENSE) dengan atribusi hak cipta tahun 2026.
- **Komponen Footer Terpadu Pascartautentikasi (`Footer.tsx`, `DashboardLayout.tsx`)**:
  - Footer tersemat di seluruh halaman aplikasi setelah login melalui wrapper layout utama `src/app/(dashboard)/layout.tsx`.
  - Menyajikan informasi nama aplikasi, atribusi hak cipta pengembang, penanda versi aplikasi dinamis dari `package.json`, dan status lisensi open-source MIT.
  - Ergonomi Mobile-First: Dilengkapi clearance padding bawah responsif (`pb-24 md:pb-0`) pada elemen footer agar teks hak cipta dan metadata tidak terhalang atau bertumpukan dengan bilah navigasi bawah (`BottomNav`) yang menempel tetap (`fixed bottom-0`). Layout reflow vertikal tersusun rapi di layar sempit (<md) dan menyebar horizontal berimbang di layar desktop (>=md).
- **Penyelarasan Audit Desain, Aksesibilitas, & Performa Komprehensif (Impeccable Audit Mitigation)**:
  - **Aksesibilitas Label Kontrol Pemilihan (`aria-label`)**: Menambahkan atribut `aria-label` deskriptif pada seluruh elemen filter `<Select>` (misal: `"Pilih Kelas"`, `"Pilih Mata Pelajaran"`, `"Pilih Semester"`, `"Pilih Guru yang Ingin Disupervisi"`) untuk memastikan pembaca layar mengidentifikasi fungsi kontrol tanpa label teks visual mandiri.
  - **Ergonomi Sentuh Mobile Checkbox Seleksi Siswa (`/siswa`)**: Membungkus seluruh checkbox seleksi siswa (select-all di header tabel maupun per baris data siswa) ke dalam kontainer sentuh berukuran minimum 44x44px (`min-w-[44px] min-h-[44px] flex items-center justify-center`) guna mematuhi standar WCAG 2.5.5 Target Size tanpa mengganggu presisi layout tabel data.
  - **Standarisasi Rasio Kontras Teks WCAG 2.1 AA**: Meningkatkan token teks kontras rendah (`text-slate-400` rasio ~2.8:1 pada latar terang) menjadi `text-slate-500` (rasio 4.6:1) pada mode terang dan mempertahankan `dark:text-slate-400` pada mode gelap di seluruh elemen navigasi, copyright, form login, sel tabel, dan status kosong (`Sidebar`, `Footer`, `/login`, `TableEmpty`).
  - **Konsistensi Theming Dark Mode & Brand Accent Steel Blue (`#4682b4`)**: Menyempurnakan kartu ringkasan, bilah filter, tab navigasi, dan header halaman admin (`/nilai`, `/kehadiran`, `/admin/kelas`, `/admin/mapel`, `/admin/periode`, `/admin/mapping`, `/admin/users`) dengan token tema gelap lengkap (`dark:bg-slate-900`, `dark:border-slate-800`, `dark:text-slate-100`) serta aksen primer Steel Blue.
  - **Optimalisasi Performa Klien Supabase (Admin Pages)**: Membungkus inisialisasi `createClient()` dengan React `useMemo(() => createClient(), [])` pada seluruh halaman admin (`admin/kelas`, `admin/mapel`, `admin/periode`, `admin/mapping`) guna mencegah instansiasi ulang klien Supabase dan kebocoran listener pada tiap siklus re-render komponen.
- **Remediasi Audit P1 (`/impeccable audit` — Kontras, Dark Mode, Aksesibilitas, & Bundle)**:
  - **Sinkronisasi `DESIGN.md` & Token Tailwind v4**: Menyelaraskan `DESIGN.md` dengan sistem desain portal sekolah *Rekap Siswa & Nilai Wali Kelas*, menambahkan blok `@theme inline` (`--color-brand`, `--color-surface`, `--color-canvas`, `--color-border-subtle`, `--color-ink`, `--color-ink-muted`), indikator `:focus-visible` global, serta scrollbar mode gelap pada `src/app/globals.css`.
  - **Kontras Tombol Primer WCAG 2.1 AA/AAA & Semantik `<Link>`**: Memperbarui varian `primary` pada `Button.tsx` (`#36648b` teks putih 6.13:1 di mode terang; `#6ba3ce` teks `#090d16` 7.18:1 di mode gelap), mengekspor `getButtonClasses(...)` untuk menggantikan `<Link><Button>` bersarang, serta meningkatkan kontras teks sekunder di `dashboard/page.tsx` dan `loading.tsx`.
  - **Cakupan Dark Mode Penuh**: Melengkapi dukungan mode gelap pada `nilai/input`, matriks bulanan `kehadiran/input` (termasuk penyelarasan status Dispen `D` ke warna `teal`), `admin/data`, `ConfirmDialog`, `error.tsx`, `not-found.tsx`, `loading.tsx`, serta migrasi kelas warna brand ke token `brand` di halaman admin.
  - **Aksesibilitas Keyboard & Ergonomi Sentuh 44px**: Menerapkan roving `tabIndex` + navigasi panah (`ArrowUp/Down/Left/Right`, `Home`, `End`) pada matriks presensi bulanan (`kehadiran/input`), mengeraskan drawer `BottomNav` dengan `role="dialog"`, `aria-modal="true"`, tutup `Escape`, focus trap, dan pemulihan fokus, serta menaikkan input matriks nilai (`nilai/input`), sel matriks presensi, tombol urutkan (`/nilai`), dan tombol tema mobile ke `min-h-[44px]`.
  - **Lazy-Loading `xlsx`**: Mengubah impor `xlsx` di `src/lib/excel.ts` menjadi dynamic `import('xlsx')` agar tidak membebani bundle awal halaman yang tidak melakukan ekspor/impor Excel.
- **Polish & Penyempurnaan Aksesibilitas (`/impeccable polish`)**:
  - **Dialog Focus Safety (`ConfirmDialog.tsx`, `Modal.tsx`)**: Memfokuskan tombol `Batal` secara default pada dialog konfirmasi `danger`, menyertakan `select`/`textarea` pada focus trap, serta memulihkan fokus ke elemen pemicu saat `ConfirmDialog` maupun `Modal` ditutup.
  - **Semantik Navigasi & Tab (`Sidebar.tsx`, `BottomNav.tsx`, `admin/data`, `admin/mapping`)**: Mengubah judul brand sidebar dari `<h1>` menjadi `<p>` untuk mencegah duplikasi `<h1>`, menambahkan `aria-current="page"` pada tautan aktif, serta melengkapi `role="tablist"`, `role="tab"`, dan `aria-selected` pada bilah tab admin.
  - **Reduced Motion & Konsistensi Visual (`globals.css`, `dashboard/page.tsx`)**: Menonaktifkan `.animate-pulse` dan membatasi `[class*="transition-"]` pada `prefers-reduced-motion: reduce`, menambahkan `tabular-nums` pada angka KPI dashboard, menyelaraskan aksen non-status ke token `brand`, dan membersihkan impor/state tak terpakai.
- **Remediasi Audit P2 & P3 (`optimize`, `adapt`, `colorize`, `distill`, `polish`)**:
  - **Shared Hook `useFocusTrap` (`src/hooks/useFocusTrap.ts`)**: Menyatukan logika focus trap, `Escape`, scroll lock, dan pemulihan fokus pada `Modal`, `ConfirmDialog`, dan drawer `BottomNav`, serta mengganti ID statis `Modal` dengan React `useId()`.
  - **Shared Shell Context (`src/lib/auth-context.ts`, `DashboardContext.tsx`, `DashboardShell.tsx`, `Header.tsx`, `useAuth.ts`)**: Membagikan state autentikasi dan semester aktif melalui context di `DashboardShell` agar komponen shell tidak mengulang query Supabase.
  - **Zero-Re-Render Grid Hover (`kehadiran/input`)**: Mengganti state `hoveredDay` dengan manipulasi atribut `data-col-hovered` langsung pada DOM tabel sehingga pergerakan kursor tidak memicu re-render 930+ sel.
  - **Tata Letak Kartu Mobile Matriks Nilai (`nilai/input`)**: Menambahkan daftar kartu bertumpuk (`md:hidden`) dengan input `min-h-[44px]` pada layar kecil sambil mempertahankan tabel matriks di desktop (`>=md`).
  - **Migrasi Token `brand` & ID Toast Deterministik (`Toast.tsx`)**: Menyelaraskan sisa kelas warna aksen `#4682b4`/`#6ba3ce` pada header, navigasi, halaman kehadiran/nilai, dan modal ke utilitas token `brand`, serta mengganti `Math.random()` pada `ToastProvider` dengan counter ref monotonik.

---

## 9. Kebijakan & Hardening Keamanan (Security Hardening & Access Control)

Sesuai hasil audit keamanan menyeluruh dan mematuhi aturan wewenang wali kelas (Rule 13 [AGENTS.md](file:///Users/andriantonuriskandar/Documents/Playground/rekap-siswa-dan-nilai-walikelas/AGENTS.md#L13)):

- **Proteksi Otorisasi Row Level Security (RLS)**:
  - **Pencegahan Privilege Escalation & Pencabutan Akses User Terhapus**: Kebijakan UPDATE tabel `profiles` membatasi pengubahan kolom `role` dan mencegah non-admin mengubah `deleted_at` miliknya sendiri (`deleted_at is null` pada `USING` & `WITH CHECK`). Fungsi `public.is_admin()` dan `public.is_active_user()` memeriksa `deleted_at is null` pada `profiles`, seluruh fungsi `SECURITY DEFINER` (`handle_new_user`, `is_admin`, `is_active_user`) mengunci `set search_path = public, pg_temp`, penghapusan user via `DELETE /api/admin/users/[id]` mem-ban akun Auth (`ban_duration: '876000h'`) dengan rollback otomatis jika gagal, dan halaman `/login` langsung melakukan `signOut` jika profil aktif tidak ditemukan.
  - **Pencegahan Role Spoofing Registrasi**: Fungsi trigger `public.handle_new_user()` secara ketat mengabaikan `raw_user_meta_data->>'role'` dari klien dan selalu menetapkan role default `'guru'`. Promosi role hanya dapat dilakukan oleh Admin melalui API server terproteksi.
  - **Isolasi Data Siswa, Presensi, & Penugasan Aktif per Kelas (`guru_mapel.kelas_id`)**: Tabel `guru_mapel` menyertakan kolom `kelas_id` (beserta partial unique index `uq_guru_mapel_kelas_active`) sehingga 1 guru + 1 mata pelajaran dapat mengampu satu atau banyak kelas sekaligus. UI `/admin/mapping` menyediakan multi-select checkbox kelas (`Pilih Semua` / `Batal Semua`) dalam 1x simpan (`partitionGuruMapelAssignments`). Kebijakan SELECT dan mutasi pada `siswa`, `kehadiran`, `nilai`, dan `nilai_akhir` membatasi akses guru mapel hanya untuk kelas yang diampu pada semester aktif (`gm.kelas_id = siswa.kelas_id`, `public.is_active_user()`, `deleted_at is null`), serta menegakkan integritas lintas semester (`s.semester_id = <table>.semester_id`, `kn.semester_id = nilai.semester_id`).
  - **Penulisan Kehadiran Mapel oleh Guru Pengampu & Diff-Based Save**: Kebijakan mutasi tabel `kehadiran` mengizinkan `guru_mapel` aktif untuk menyimpan presensi mata pelajaran (`mapel_id is not null`) khusus siswa di kelas yang diampu pada semester yang sama. Penyimpanan presensi harian dan grid bulanan di `/kehadiran/input` menggunakan diff-based helper `partitionKehadiranSave` (`src/lib/kehadiran-save.ts`) serta validasi error di setiap query agar kegagalan simpan tidak menghapus catatan presensi hari/siswa lain, dan tanggal default presensi harian menggunakan waktu lokal perangkat (`getLocalDateString`).
  - **Keamanan & Keandalan API Manajemen User & Periode**: Endpoint `/api/admin/users` memaginasi `listUsers` (`perPage: 1000`), memvalidasi format `email`, panjang `full_name` (1–120 karakter), `password` (min. 8 karakter), `role` (`admin`/`guru`), dan UUID parameter `id`. Pada `PUT`, kredensial Auth diperbarui sebelum `profiles` agar kegagalan Auth tidak mengubah profil; pada `DELETE`, role Admin diperiksa sebelum cek self-delete; error `500` mengembalikan pesan generik tanpa membocorkan detail internal; serta membersihkan Auth user yatim (`deleteUser`) jika upsert profil gagal pada `POST`. Pengelolaan `/admin/periode` menyimpan periode baru sebelum menonaktifkan periode lain serta melakukan cascade soft-delete semester anak saat tahun ajaran dihapus.
  - **Resolusi Aman Soft-Delete (Partial Unique Index)**: Pencocokan ulang data pada impor siswa (`partitionSiswaImport`), simpan nilai manual (`/nilai/input`), dan mapping guru (`/admin/mapping`) memprioritaskan baris aktif (`deleted_at is null`) agar tidak memicu konflik unique index (`23505`) maupun `PGRST116`.
  - **Skala Multi-Kelas & Isolasi Komponen Nilai Guru**:
    - Ekspor Excel `Semua Kelas` pada `/nilai` melakukan query bertahap (*chunked*) per 5 kelas dan per 100 siswa (`chunkArray`) agar tidak terpotong batas default 1.000 baris PostgREST.
    - Pembaruan massal pada fitur Upload Nilai Excel (`/nilai/input`) diproses secara sekuensial dalam batch 20 baris (`chunkArray(..., 20)`) guna menghindari lonjakan koneksi dan rate-limit pada unggahan skala tingkat.
    - Pengelolaan `komponen_nilai` di `/nilai` dan `/nilai/input` diisolasi per `guru_id` untuk pengguna non-admin sehingga dua guru pengampu mata pelajaran yang sama tidak saling bertabrakan slot urutan (1–5) maupun batas 5 komponen.
  - **Isolasi Ketat Kehadiran Keseluruhan (`kehadiran_keseluruhan`)**: Kebijakan SELECT dan mutasi (INSERT/UPDATE/DELETE) pada tabel `kehadiran_keseluruhan` dibatasi eksklusif untuk Admin atau Wali Kelas aktif siswa terkait berdasarkan `guru_kelas` aktif (`deleted_at is null`), sehingga guru mapel lain atau wali kelas lain tidak dapat membaca maupun mengubah data presensi keseluruhan kelas lain.
  - **Pencegahan Manipulasi Nilai Lintas Guru, Kelas, & Mapel (BOLA Fix)**: Kebijakan mutasi (`FOR ALL` `USING` dan `WITH CHECK`) pada `komponen_nilai`, `nilai`, dan `nilai_akhir` mewajibkan kepemilikan `guru_id = auth.uid()` (atau `kn.guru_id = auth.uid()` pada `nilai`) serta relasi penugasan aktif `guru_mapel` per kelas dan semester (`deleted_at is null`) atau hak Admin, mencegah satu guru menghapus/mengubah komponen atau nilai milik guru lain pada mapel yang sama.
- **Proteksi Route Middleware, Security Headers HTTP, & Sanitasi Auth Callback/Login**:
  - Rute pertukaran kode autentikasi `/auth/callback` diizinkan diakses tanpa session aktif pada middleware Next.js.
  - Permintaan tanpa autentikasi ke endpoint `/api/*` langsung mengembalikan respons JSON `401 Unauthorized` alih-alih pengalihan HTML ke `/login`.
  - Filter berkas publik pada middleware mengecualikan prefiks rute terproteksi (`/api`, `/admin`, `/dashboard`, `/siswa`, `/nilai`, `/kehadiran`) sebelum mencocokkan ekstensi aset statis (`.(svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|ttf|eot)$`).
  - `next.config.ts` menetapkan HTTP security headers global pada `/(.*)` (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, dan `Strict-Transport-Security`).
  - Helper bersama `sanitizeRedirectPath` (`src/lib/utils.ts`) digunakan pada `/auth/callback` dan `/login` untuk mensterilkan parameter `next`/`redirect` dengan memvalidasi awalan `/` tunggal serta menolak URL protocol-relative (`//`, `/\`) maupun protokol eksternal guna mencegah serangan Open Redirect.
- **Validasi Berkas Impor Siswa & Upload Nilai (DoS, Formula Injection, & Class Isolation)**:
  - Pembatasan ukuran berkas impor Excel maksimal 2MB (`MAX_EXCEL_FILE_SIZE = 2 * 1024 * 1024`), batas maksimal 5.000 baris (`MAX_EXCEL_ROWS = 5000`), serta validasi format `.xlsx` menggunakan pustaka `exceljs` (menggantikan `xlsx@0.18.5` yang memiliki CVE unpatched).
  - Seluruh ekspor Excel dan unduhan template (`src/lib/excel.ts`) menerapkan `sanitizeExcelExportValue` untuk menetralkan sel teks berawalan pemicu formula (`=`, `+`, `-`, `@`) dengan prefiks `'`.
  - Pada fitur Upload Nilai Excel (`/nilai/input`), pencocokan `NIS` dikunci hanya terhadap daftar siswa pada cakupan yang dipilih (`Per Kelas` = kelas target, `Per Tingkat` = kelas-kelas pada tingkat terpilih di semester aktif yang berhak diakses via RLS), baris dengan kolom `Kelas` yang tidak cocok dengan kelas target / kelas siswa tersebut ditolak di pratinjau, sel teks pada template download disanitasi dari awalan pemicu formula Excel (`=`, `+`, `-`, `@`), dan mutasi database tetap dijaga oleh kebijakan RLS `komponen_nilai`, `nilai`, dan `nilai_akhir`.
  - Pada input nilai manual (`/nilai/input`), sel nilai yang dikosongkan dan disimpan kembali otomatis di-soft-delete (`deleted_at`) dari database agar nilai lama tidak tertinggal.
  - Hitungan jumlah siswa pada `/admin/kelas` disaring berdasarkan semester aktif dan siswa aktif (`deleted_at is null`), dan OCR browser (`parseTesseractOcrResult`) mendukung fallback deteksi header kolom `I` yang terbaca sebagai `1` atau `|`.
- **Isolasi Klien Server Admin**:
  - Inisialisasi `createAdminClient()` diisolasi secara mandiri menggunakan `@supabase/supabase-js` dengan `persistSession: false` tanpa pembagian cookie store sesi pengguna biasa.
  - Menghapus fallback diam-diam ke `NEXT_PUBLIC_SUPABASE_ANON_KEY` dan melempar error eksplisit jika variabel `SUPABASE_SERVICE_ROLE_KEY` tidak tersedia di environment server.
- **Isolasi API OCR & Otorisasi Server (`POST /api/kehadiran/scan-ocr`)**:
  - `GEMINI_API_KEY` disimpan dan dipanggil eksklusif di server; tidak pernah diekspos ke bundle klien.
  - Endpoint memverifikasi sesi Supabase (`401`), profil aktif `profiles` (`403` jika nonaktif/terhapus), dan penugasan aktif `guru_kelas` untuk non-admin (`403` jika mencoba memindai kelas lain), menerapkan rate-limit per user (`10` permintaan per `10` menit dengan header `Retry-After` / kode `RATE_LIMITED`), timeout `30` detik (`AbortSignal.timeout`), sanitasi pesan error upstream, mengambil daftar siswa referensi langsung dari database server, serta membatasi format MIME (`image/jpeg`, `image/png`, `image/webp`) dan ukuran maksimal `5 MB`.
- **Isolasi UI Pemilih Kelas**:
  - Dropdown pemilihan kelas pada halaman `/siswa` dan sub-menu `Kehadiran Keseluruhan` (`/kehadiran` & `/kehadiran/input?type=keseluruhan`) secara otomatis dibatasi hanya menampilkan kelas binaan yang ditugaskan kepada wali kelas yang bersangkutan jika bukan berstatus Admin, serta mengabaikan parameter URL `kelasId` yang dimanipulasi untuk non-admin.
- **Pembaruan Dependensi & Keamanan Framework**:
  - Pembaruan framework utama ke `next@16.5.1` dan `eslint-config-next@16.5.1` guna meremediasi security advisory Next.js, disertai konfigurasi `experimental.agentUpgrade: "security"` pada `next.config.ts`.
  - Pembaruan pustaka dependensi inti: `@supabase/supabase-js@2.118.0`, `@supabase/ssr@0.12.7`, `react@19.3.1`, `react-dom@19.3.1`, `@types/node@^22.20.5` (penyelarasan ke Node.js 22 Active LTS), `lucide-react@1.61.0`, `tailwind-merge@3.7.0`, dan tooling dev Jest 30.5.2.
  - Mitigasi ref mutation pada `src/components/ui/Modal.tsx` menggunakan `useEffect` untuk kepatuhan React 19 hooks.
  - Konfigurasi skrip build `"build": "next build --webpack"` untuk memastikan stabilitas kompilasi produksi tanpa kendala port socket Turbopack di lingkungan terisolasi.


