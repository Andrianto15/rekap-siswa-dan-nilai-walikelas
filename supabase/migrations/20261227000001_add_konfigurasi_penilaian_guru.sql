-- ==============================================================================
-- Migration: Tambah tabel konfigurasi_penilaian_guru
-- Deskripsi: Menyimpan mekanisme input nilai (manual / tugas_toggle) dan
--            komposisi nilai akhir (rata_rata / berbobot) per guru per semester.
-- ==============================================================================

create table if not exists public.konfigurasi_penilaian_guru (
  id uuid primary key default gen_random_uuid(),
  guru_id uuid not null references public.profiles(id) on delete cascade,
  semester_id uuid not null references public.semester(id) on delete cascade,
  mekanisme_input text not null default 'manual' check (mekanisme_input in ('manual', 'tugas_toggle')),
  mode_nilai_akhir text not null default 'rata_rata' check (mode_nilai_akhir in ('rata_rata', 'berbobot')),
  bobot_tugas int not null default 80 check (bobot_tugas >= 0 and bobot_tugas <= 100),
  bobot_ujian int not null default 20 check (bobot_ujian >= 0 and bobot_ujian <= 100),
  constraint chk_konfigurasi_penilaian_total_bobot check (bobot_tugas + bobot_ujian = 100),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz null
);

create unique index if not exists uq_konfigurasi_penilaian_guru_semester
  on public.konfigurasi_penilaian_guru (guru_id, semester_id)
  where deleted_at is null;

drop trigger if exists set_konfigurasi_penilaian_guru_updated_at on public.konfigurasi_penilaian_guru;
create trigger set_konfigurasi_penilaian_guru_updated_at
  before update on public.konfigurasi_penilaian_guru
  for each row execute function public.handle_updated_at();

alter table public.konfigurasi_penilaian_guru enable row level security;

drop policy if exists "Konfigurasi penilaian viewable by admin or own guru" on public.konfigurasi_penilaian_guru;
create policy "Konfigurasi penilaian viewable by admin or own guru"
  on public.konfigurasi_penilaian_guru for select
  to authenticated
  using (
    public.is_admin() or
    (public.is_active_user() and guru_id = auth.uid())
  );

drop policy if exists "Konfigurasi penilaian manageable by admin" on public.konfigurasi_penilaian_guru;
create policy "Konfigurasi penilaian manageable by admin"
  on public.konfigurasi_penilaian_guru for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());
