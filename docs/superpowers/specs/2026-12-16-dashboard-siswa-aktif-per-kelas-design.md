# Desain: Jumlah Siswa Aktif per Kelas di Dashboard (Admin)

**Tanggal**: 2026-12-16  
**Scope**: Small change

## Tujuan & Alasan
Menampilkan rincian jumlah siswa aktif per kelas pada halaman Dashboard agar Admin dapat memantau distribusi siswa di setiap kelas pada semester aktif secara langsung tanpa membuka halaman Master Kelas atau Data Siswa satu per satu.

## Pendekatan
- **Dipilih — Query langsung di `DashboardPage` (`isAdmin`)**: Memperluas query `kelas` (`id, nama`, urut `nama` ascending) dan `siswa` (`id, kelas_id`, filter `semester_id` aktif & `deleted_at IS NULL`) di dalam `Promise.all` yang sudah ada. Total kelas dan total siswa aktif dihitung dari hasil query tersebut sehingga tidak menambah round-trip jaringan.
- **Alternatif yang ditolak**: Membuat API route atau RPC database baru. Tidak diperlukan karena kebijakan RLS pada `kelas` dan `siswa` sudah mengizinkan `is_admin()` membaca data terkait secara langsung.

## Desain UI & Data
- **Akses**: Khusus `isAdmin` (menjaga batasan wewenang wali kelas / Rule 13).
- **Posisi**: Di bawah grid 4 kartu *Statistik Master Data Sekolah* pada `src/app/(dashboard)/dashboard/page.tsx`.
- **Layout (Mobile-first)**: Sub-section *"Siswa Aktif per Kelas"* dengan grid responsif `grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5`.
- **Isi Kartu**: Nama kelas (`kelas.nama`) dan jumlah siswa aktif pada semester berjalan (termasuk `0` untuk kelas tanpa siswa), konsisten dengan tema light/dark dashboard, serta menampilkan status loading/kosong.
- **Logika Murni**: Ekstraksi helper agregasi ke `src/lib/` agar dapat diuji secara terisolasi.

## Pengujian & Dokumentasi
- Unit test Jest untuk helper agregasi dan render komponen `DashboardPage` (admin vs non-admin).
- Pembaruan `doc/PRD.md` dan `changelogs/CHANGELOG_16_12_2026.md`.
