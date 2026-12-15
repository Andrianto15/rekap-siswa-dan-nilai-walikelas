-- Add table kehadiran_keseluruhan for monthly numeric attendance summary (S, I, A, D)
create table if not exists public.kehadiran_keseluruhan (
  id uuid primary key default gen_random_uuid(),
  siswa_id uuid not null references public.siswa(id) on delete cascade,
  semester_id uuid not null references public.semester(id) on delete cascade,
  tahun int not null check (tahun between 2000 and 2100),
  bulan int not null check (bulan between 1 and 12),
  sakit int not null default 0 check (sakit >= 0 and sakit <= 31),
  izin int not null default 0 check (izin >= 0 and izin <= 31),
  alpa int not null default 0 check (alpa >= 0 and alpa <= 31),
  dispen int not null default 0 check (dispen >= 0 and dispen <= 31),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz null
);

create unique index if not exists uq_kehadiran_keseluruhan_siswa_periode
  on public.kehadiran_keseluruhan (siswa_id, semester_id, tahun, bulan)
  where deleted_at is null;

drop trigger if exists set_kehadiran_keseluruhan_updated_at on public.kehadiran_keseluruhan;
create trigger set_kehadiran_keseluruhan_updated_at
  before update on public.kehadiran_keseluruhan
  for each row execute function public.handle_updated_at();

alter table public.kehadiran_keseluruhan enable row level security;

drop policy if exists "Kehadiran keseluruhan viewable by admin or wali kelas" on public.kehadiran_keseluruhan;
create policy "Kehadiran keseluruhan viewable by admin or wali kelas"
  on public.kehadiran_keseluruhan for select
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.siswa s
      join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
      where s.id = public.kehadiran_keseluruhan.siswa_id
        and s.semester_id = public.kehadiran_keseluruhan.semester_id
        and s.deleted_at is null
        and gk.deleted_at is null
        and gk.guru_id = auth.uid()
    )
  );

drop policy if exists "Kehadiran keseluruhan manageable by admin or wali kelas" on public.kehadiran_keseluruhan;
create policy "Kehadiran keseluruhan manageable by admin or wali kelas"
  on public.kehadiran_keseluruhan for all
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.siswa s
      join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
      where s.id = public.kehadiran_keseluruhan.siswa_id
        and s.semester_id = public.kehadiran_keseluruhan.semester_id
        and s.deleted_at is null
        and gk.deleted_at is null
        and gk.guru_id = auth.uid()
    )
  )
  with check (
    public.is_admin() or
    exists (
      select 1 from public.siswa s
      join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
      where s.id = public.kehadiran_keseluruhan.siswa_id
        and s.semester_id = public.kehadiran_keseluruhan.semester_id
        and s.deleted_at is null
        and gk.deleted_at is null
        and gk.guru_id = auth.uid()
    )
  );
