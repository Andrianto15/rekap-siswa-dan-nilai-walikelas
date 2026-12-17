-- ==============================================================================
-- MIGRATION: Harden RLS Soft-Delete Boundaries, Grade SELECT Isolation, & Subject Attendance Writes
-- ==============================================================================

-- 1. Item 1: Ensure soft-deleted admins lose admin privileges immediately
create or replace function public.is_admin()
returns boolean as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and deleted_at is null
  );
$$ language sql security definer;

-- 2. Item 2: Enforce deleted_at is null on siswa RLS policies
drop policy if exists "Siswa viewable by admin, wali kelas, or guru mapel" on public.siswa;
create policy "Siswa viewable by admin, wali kelas, or guru mapel"
  on public.siswa for select
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.guru_kelas gk
      where gk.guru_id = auth.uid()
        and gk.kelas_id = public.siswa.kelas_id
        and gk.semester_id = public.siswa.semester_id
        and gk.deleted_at is null
    ) or
    exists (
      select 1 from public.guru_mapel gm
      where gm.guru_id = auth.uid()
        and gm.semester_id = public.siswa.semester_id
        and gm.deleted_at is null
    )
  );

drop policy if exists "Siswa manageable by admin or wali kelas" on public.siswa;
create policy "Siswa manageable by admin or wali kelas"
  on public.siswa for all
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.guru_kelas gk
      where gk.guru_id = auth.uid()
        and gk.kelas_id = public.siswa.kelas_id
        and gk.semester_id = public.siswa.semester_id
        and gk.deleted_at is null
    )
  )
  with check (
    public.is_admin() or
    exists (
      select 1 from public.guru_kelas gk
      where gk.guru_id = auth.uid()
        and gk.kelas_id = public.siswa.kelas_id
        and gk.semester_id = public.siswa.semester_id
        and gk.deleted_at is null
    )
  );

-- 3. Items 2 & 5: Enforce deleted_at is null on kehadiran SELECT and allow active guru_mapel writes for mapel attendance
drop policy if exists "Kehadiran viewable by admin, wali kelas, or guru mapel" on public.kehadiran;
create policy "Kehadiran viewable by admin, wali kelas, or guru mapel"
  on public.kehadiran for select
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.siswa s
      join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
      where s.id = public.kehadiran.siswa_id
        and s.deleted_at is null
        and gk.deleted_at is null
        and gk.guru_id = auth.uid()
    ) or
    (
      public.kehadiran.mapel_id is not null and
      exists (
        select 1 from public.guru_mapel gm
        where gm.guru_id = auth.uid()
          and gm.mapel_id = public.kehadiran.mapel_id
          and gm.semester_id = public.kehadiran.semester_id
          and gm.deleted_at is null
      )
    )
  );

drop policy if exists "Kehadiran manageable by admin or wali kelas" on public.kehadiran;
drop policy if exists "Kehadiran manageable by admin, wali kelas, or guru mapel" on public.kehadiran;
create policy "Kehadiran manageable by admin, wali kelas, or guru mapel"
  on public.kehadiran for all
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.siswa s
      join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
      where s.id = public.kehadiran.siswa_id
        and s.deleted_at is null
        and gk.deleted_at is null
        and gk.guru_id = auth.uid()
    ) or
    (
      public.kehadiran.mapel_id is not null and
      exists (
        select 1 from public.guru_mapel gm
        where gm.guru_id = auth.uid()
          and gm.mapel_id = public.kehadiran.mapel_id
          and gm.semester_id = public.kehadiran.semester_id
          and gm.deleted_at is null
      )
    )
  )
  with check (
    public.is_admin() or
    exists (
      select 1 from public.siswa s
      join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
      where s.id = public.kehadiran.siswa_id
        and s.deleted_at is null
        and gk.deleted_at is null
        and gk.guru_id = auth.uid()
    ) or
    (
      public.kehadiran.mapel_id is not null and
      exists (
        select 1 from public.guru_mapel gm
        where gm.guru_id = auth.uid()
          and gm.mapel_id = public.kehadiran.mapel_id
          and gm.semester_id = public.kehadiran.semester_id
          and gm.deleted_at is null
      )
    )
  );

-- 4. Item 2: Enforce deleted_at is null on komponen_nilai write policy
drop policy if exists "Komponen nilai manageable by admin or guru mapel" on public.komponen_nilai;
create policy "Komponen nilai manageable by admin or guru mapel"
  on public.komponen_nilai for all
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.guru_mapel gm
      where gm.guru_id = auth.uid()
        and gm.mapel_id = public.komponen_nilai.mapel_id
        and gm.semester_id = public.komponen_nilai.semester_id
        and gm.deleted_at is null
    )
  )
  with check (
    public.is_admin() or
    (
      guru_id = auth.uid() and
      exists (
        select 1 from public.guru_mapel gm
        where gm.guru_id = auth.uid()
          and gm.mapel_id = public.komponen_nilai.mapel_id
          and gm.semester_id = public.komponen_nilai.semester_id
          and gm.deleted_at is null
      )
    )
  );

-- 5. Items 2 & 4: Restrict nilai SELECT to admin, active wali kelas, or active guru mapel & enforce deleted_at is null
drop policy if exists "Nilai viewable by authenticated" on public.nilai;
drop policy if exists "Nilai viewable by admin, wali kelas, or guru mapel" on public.nilai;
create policy "Nilai viewable by admin, wali kelas, or guru mapel"
  on public.nilai for select
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.siswa s
      join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
      where s.id = public.nilai.siswa_id
        and s.deleted_at is null
        and gk.deleted_at is null
        and gk.guru_id = auth.uid()
    ) or
    exists (
      select 1 from public.komponen_nilai kn
      join public.guru_mapel gm on gm.mapel_id = kn.mapel_id and gm.semester_id = kn.semester_id
      where kn.id = public.nilai.komponen_nilai_id
        and kn.deleted_at is null
        and gm.deleted_at is null
        and gm.guru_id = auth.uid()
    )
  );

drop policy if exists "Nilai manageable by admin or assigned guru" on public.nilai;
create policy "Nilai manageable by admin or assigned guru"
  on public.nilai for all
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.komponen_nilai kn
      join public.guru_mapel gm on gm.mapel_id = kn.mapel_id and gm.semester_id = kn.semester_id
      where kn.id = public.nilai.komponen_nilai_id
        and kn.deleted_at is null
        and gm.deleted_at is null
        and gm.guru_id = auth.uid()
    )
  )
  with check (
    public.is_admin() or
    exists (
      select 1 from public.komponen_nilai kn
      join public.guru_mapel gm on gm.mapel_id = kn.mapel_id and gm.semester_id = kn.semester_id
      where kn.id = public.nilai.komponen_nilai_id
        and kn.deleted_at is null
        and gm.deleted_at is null
        and gm.guru_id = auth.uid()
    )
  );

-- 6. Items 2 & 4: Restrict nilai_akhir SELECT to admin, active wali kelas, or active guru mapel & enforce deleted_at is null
drop policy if exists "Nilai akhir viewable by authenticated" on public.nilai_akhir;
drop policy if exists "Nilai akhir viewable by admin, wali kelas, or guru mapel" on public.nilai_akhir;
create policy "Nilai akhir viewable by admin, wali kelas, or guru mapel"
  on public.nilai_akhir for select
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.siswa s
      join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
      where s.id = public.nilai_akhir.siswa_id
        and s.deleted_at is null
        and gk.deleted_at is null
        and gk.guru_id = auth.uid()
    ) or
    exists (
      select 1 from public.guru_mapel gm
      where gm.guru_id = auth.uid()
        and gm.mapel_id = public.nilai_akhir.mapel_id
        and gm.semester_id = public.nilai_akhir.semester_id
        and gm.deleted_at is null
    )
  );

drop policy if exists "Nilai akhir manageable by admin or assigned guru" on public.nilai_akhir;
create policy "Nilai akhir manageable by admin or assigned guru"
  on public.nilai_akhir for all
  to authenticated
  using (
    public.is_admin() or
    exists (
      select 1 from public.guru_mapel gm
      where gm.guru_id = auth.uid()
        and gm.mapel_id = public.nilai_akhir.mapel_id
        and gm.semester_id = public.nilai_akhir.semester_id
        and gm.deleted_at is null
    )
  )
  with check (
    public.is_admin() or
    (
      guru_id = auth.uid() and
      exists (
        select 1 from public.guru_mapel gm
        where gm.guru_id = auth.uid()
          and gm.mapel_id = public.nilai_akhir.mapel_id
          and gm.semester_id = public.nilai_akhir.semester_id
          and gm.deleted_at is null
      )
    )
  );
