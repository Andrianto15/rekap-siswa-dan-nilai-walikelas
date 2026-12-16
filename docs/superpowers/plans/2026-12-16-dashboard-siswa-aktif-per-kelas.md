# Jumlah Siswa Aktif per Kelas di Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menampilkan rincian jumlah siswa aktif per kelas pada semester berjalan di halaman Dashboard khusus untuk Admin.

**Architecture:** Memperluas query `kelas` (`id, nama`) dan `siswa` (`id, kelas_id`) pada blok `isAdmin` di `DashboardPage` tanpa menambah round-trip jaringan, lalu mengagregasinya melalui helper murni `summarizeActiveStudentsPerClass` di `src/lib/dashboard.ts` dan merendernya sebagai grid mobile-first di bawah *Statistik Master Data Sekolah*.

**Tech Stack:** Next.js (App Router, React Client Component), TypeScript, Tailwind CSS, Supabase JS Client, Jest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-16-dashboard-siswa-aktif-per-kelas-design.md`

## Global Constraints

- Akses khusus `isAdmin`: pengguna non-admin (Guru/Wali Kelas) tidak boleh melihat bagian rincian siswa per kelas di Dashboard (Rule 13 `AGENTS.md`).
- Mobile-first UI: layout harus responsif mulai dari layar mobile (`grid-cols-2`) sebelum breakpoint desktop (`sm:`, `md:`, `lg:`), konsisten dengan dark mode (`dark:`) dan `antislop-ui` / `antislop-layoutmobile`.
- Filter aktif: hanya menghitung `kelas` dengan `deleted_at IS NULL` dan `siswa` pada `semester_id` aktif dengan `deleted_at IS NULL`.
- Setiap perubahan logika disertai unit test Jest di folder `tests/`, pembaruan `doc/PRD.md`, dan ringkasan di `changelogs/CHANGELOG_16_12_2026.md`.

## Review Focus

- Kelas tanpa siswa aktif pada semester berjalan harus tetap tampil dengan nilai `0`, bukan hilang dari daftar.
- Data siswa dengan `kelas_id` yang tidak ada di daftar `kelas` aktif (mis. kelas sudah di-soft-delete) tidak boleh memunculkan entri `undefined` atau crash.
- State `loading` pada Dashboard harus tampil rapi tanpa flicker angka `0` sebelum fetch selesai.
- Daftar kelas kosong (`kelasList = []`) harus menampilkan empty state yang jelas.
- Non-admin (`isAdmin = false`) tidak boleh memicu query `kelas`/`siswa` milik admin ataupun merender section *Siswa Aktif per Kelas*.

---

### Task 1: Helper Agregasi Siswa Aktif per Kelas

**Files:**
- Create: `src/lib/dashboard.ts`
- Test: `tests/lib/dashboard.test.ts`

**Interfaces:**
- Produces:
  - `export interface ClassStudentCount { id: string; nama: string; count: number; }`
  - `export function summarizeActiveStudentsPerClass(kelasList: Pick<Kelas, 'id' | 'nama'>[], siswaList: Pick<Siswa, 'kelas_id'>[]): ClassStudentCount[]`

- [ ] **Step 1: Write the failing test**

```ts
import { summarizeActiveStudentsPerClass } from '@/lib/dashboard';

describe('summarizeActiveStudentsPerClass', () => {
  it('menghitung jumlah siswa aktif per kelas termasuk kelas dengan 0 siswa', () => {
    const kelasList = [
      { id: 'k1', nama: 'X APAT' },
      { id: 'k2', nama: 'XI APAT' },
      { id: 'k3', nama: 'XII APAT' },
    ];
    const siswaList = [
      { kelas_id: 'k1' },
      { kelas_id: 'k1' },
      { kelas_id: 'k3' },
    ];

    expect(summarizeActiveStudentsPerClass(kelasList, siswaList)).toEqual([
      { id: 'k1', nama: 'X APAT', count: 2 },
      { id: 'k2', nama: 'XI APAT', count: 0 },
      { id: 'k3', nama: 'XII APAT', count: 1 },
    ]);
  });

  it('mengabaikan siswa dengan kelas_id yang tidak ada di kelasList aktif dan menangani array kosong', () => {
    expect(summarizeActiveStudentsPerClass([], [{ kelas_id: 'k1' }])).toEqual([]);
    expect(
      summarizeActiveStudentsPerClass(
        [{ id: 'k1', nama: 'X APAT' }],
        [{ kelas_id: 'k-deleted' }, { kelas_id: 'k1' }]
      )
    ).toEqual([{ id: 'k1', nama: 'X APAT', count: 1 }]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/lib/dashboard.test.ts`
Expected: FAIL with `Cannot find module '@/lib/dashboard'`.

- [ ] **Step 3: Implement `summarizeActiveStudentsPerClass` in `src/lib/dashboard.ts`**

Buat `ClassStudentCount` dan `summarizeActiveStudentsPerClass(kelasList, siswaList)` menggunakan `Map<string, number>` untuk menghitung frekuensi `kelas_id` di `siswaList` lalu memetakan `kelasList` ke `{ id, nama, count }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/lib/dashboard.test.ts`
Expected: PASS (2 tests passed).

---

### Task 2: Query & UI Siswa Aktif per Kelas di `DashboardPage`

**Files:**
- Modify: `src/app/(dashboard)/dashboard/page.tsx`
- Test: `tests/components/dashboard-page.test.tsx`

**Interfaces:**
- Consumes: `summarizeActiveStudentsPerClass`, `ClassStudentCount` from `@/lib/dashboard`

- [ ] **Step 1: Write the failing component test**

Di `tests/components/dashboard-page.test.tsx`, mock `@/hooks/useAuth`, `@/hooks/useRole`, `@/components/ui/Toast`, dan `@/lib/supabase/client` (untuk `semester`, `kelas`, `profiles`, `siswa`, `mapel`, `guru_kelas`, `guru_mapel`):
1. Test `admin`: merender judul `Siswa Aktif per Kelas`, nama kelas (`X APAT`, `XI APAT`), dan jumlah siswanya (`2`, `0`).
2. Test `guru` (`isAdmin: false`): tidak merender `Siswa Aktif per Kelas`.
3. Test `admin` saat `kelas` kosong: merender `Belum ada kelas terdaftar`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/components/dashboard-page.test.tsx`
Expected: FAIL karena `Siswa Aktif per Kelas` belum dirender di `DashboardPage`.

- [ ] **Step 3: Update `src/app/(dashboard)/dashboard/page.tsx`**

1. Tambah state `classStudentCounts` bertipe `ClassStudentCount[]` (default `[]`).
2. Di blok `if (isAdmin)` pada `fetchDashboardData`:
   - Ubah query `kelas` menjadi `.select('id, nama').is('deleted_at', null).order('nama', { ascending: true })`.
   - Ubah query `siswa` menjadi `.select('id, kelas_id').eq('semester_id', semData.id).is('deleted_at', null)`.
   - Hitung `totalKelas = (kRes.data || []).length`, `totalSiswa = (sRes.data || []).length`, dan `setClassStudentCounts(summarizeActiveStudentsPerClass(kRes.data || [], sRes.data || []))`.
3. Di dalam blok `{isAdmin && (...)}` tepat di bawah grid 4 kartu *Statistik Master Data Sekolah*, render sub-section **Siswa Aktif per Kelas**:
   - Header ringkas dengan label `Siswa Aktif per Kelas` dan info jumlah kelas.
   - Saat `loading`: skeleton/placeholder atau teks `Memuat...`.
   - Saat kosong: teks `Belum ada kelas terdaftar`.
   - Saat ada data: grid mobile-first `grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5` menampilkan nama kelas dan jumlah siswa aktif.

- [ ] **Step 4: Run component test to verify it passes**

Run: `npx jest tests/components/dashboard-page.test.tsx`
Expected: PASS (3 tests passed).

---

### Task 3: Update Dokumentasi (`PRD.md`, Changelog) & Verifikasi Akhir

**Files:**
- Modify: `doc/PRD.md`
- Create/Modify: `changelogs/CHANGELOG_16_12_2026.md`

- [ ] **Step 1: Update `doc/PRD.md`**

Tambahkan poin di bagian `4.2 Dashboard Guru` (atau catatan khusus Admin pada Dashboard) mengenai tampilan rincian jumlah siswa aktif per kelas pada semester aktif untuk Admin.

- [ ] **Step 2: Tulis ringkasan di `changelogs/CHANGELOG_16_12_2026.md`**

Catat perubahan di bawah tanggal `16-12-2026` sesuai format rule 10 `AGENTS.md`.

- [ ] **Step 3: Run full test suite & typecheck/lint**

Run: `npm test`
Expected: Seluruh unit test PASS tanpa error/skip.

Run: `npm run lint`
Expected: Exit code 0.
