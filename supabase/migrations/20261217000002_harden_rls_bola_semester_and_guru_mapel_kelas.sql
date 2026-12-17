-- ==============================================================================
-- MIGRATION: Harden RLS (Cross-Teacher BOLA, Cross-Semester Integrity,
-- Active User Check, SECURITY DEFINER search_path) & Add kelas_id to guru_mapel
-- ==============================================================================

-- 1. Item 10 (Option B): Scope guru_mapel per kelas_id
alter table public.guru_mapel
  add column if not exists kelas_id uuid null references public.kelas(id) on delete cascade;

drop index if exists public.uq_guru_mapel;
drop index if exists public.uq_guru_mapel_active;

create unique index if not exists uq_guru_mapel_kelas_active
  on public.guru_mapel (guru_id, mapel_id, kelas_id, semester_id)
  where deleted_at is null and kelas_id is not null;

create unique index if not exists uq_guru_mapel_legacy_active
  on public.guru_mapel (guru_id, mapel_id, semester_id)
  where deleted_at is null and kelas_id is null;

-- 2. Item 8 & 7: Harden SECURITY DEFINER functions with search_path + add is_active_user()
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    'guru'
  )
  on conflict (id) do update set
    full_name = coalesce(excluded.full_name, public.profiles.full_name),
    updated_at = now();
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function public.is_admin()
returns boolean as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and deleted_at is null
  );
$$ language sql security definer set search_path = public, pg_temp;

create or replace function public.is_active_user()
returns boolean as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and deleted_at is null
  );
$$ language sql security definer set search_path = public, pg_temp;

-- 3. Item 7: Prevent non-admins from self-soft-deleting or modifying deleted_at
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (
    public.is_admin() or (
      auth.uid() = id and
      deleted_at is null
    )
  )
  with check (
    public.is_admin() or (
      auth.uid() = id and
      deleted_at is null and
      role = (select p.role from public.profiles p where p.id = auth.uid())
    )
  );

-- 4. Items 7 & 10: Restrict siswa SELECT & writes to active users and class-scoped guru_mapel
drop policy if exists "Siswa viewable by admin, wali kelas, or guru mapel" on public.siswa;
create policy "Siswa viewable by admin, wali kelas, or guru mapel"
  on public.siswa for select
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and (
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
            and gm.kelas_id = public.siswa.kelas_id
            and gm.semester_id = public.siswa.semester_id
            and gm.deleted_at is null
        )
      )
    )
  );

drop policy if exists "Siswa manageable by admin or wali kelas" on public.siswa;
create policy "Siswa manageable by admin or wali kelas"
  on public.siswa for all
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and
      exists (
        select 1 from public.guru_kelas gk
        where gk.guru_id = auth.uid()
          and gk.kelas_id = public.siswa.kelas_id
          and gk.semester_id = public.siswa.semester_id
          and gk.deleted_at is null
      )
    )
  )
  with check (
    public.is_admin() or
    (
      public.is_active_user() and
      exists (
        select 1 from public.guru_kelas gk
        where gk.guru_id = auth.uid()
          and gk.kelas_id = public.siswa.kelas_id
          and gk.semester_id = public.siswa.semester_id
          and gk.deleted_at is null
      )
    )
  );

-- 5. Items 3, 7, & 10: Kehadiran RLS with cross-semester, active-user, and class-scoped guru_mapel
drop policy if exists "Kehadiran viewable by admin, wali kelas, or guru mapel" on public.kehadiran;
create policy "Kehadiran viewable by admin, wali kelas, or guru mapel"
  on public.kehadiran for select
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and (
        exists (
          select 1 from public.siswa s
          join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
          where s.id = public.kehadiran.siswa_id
            and s.semester_id = public.kehadiran.semester_id
            and s.deleted_at is null
            and gk.deleted_at is null
            and gk.guru_id = auth.uid()
        ) or
        (
          public.kehadiran.mapel_id is not null and
          exists (
            select 1 from public.siswa s
            join public.guru_mapel gm
              on gm.kelas_id = s.kelas_id
             and gm.semester_id = s.semester_id
            where s.id = public.kehadiran.siswa_id
              and s.semester_id = public.kehadiran.semester_id
              and s.deleted_at is null
              and gm.guru_id = auth.uid()
              and gm.mapel_id = public.kehadiran.mapel_id
              and gm.deleted_at is null
          )
        )
      )
    )
  );

drop policy if exists "Kehadiran manageable by admin, wali kelas, or guru mapel" on public.kehadiran;
create policy "Kehadiran manageable by admin, wali kelas, or guru mapel"
  on public.kehadiran for all
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and (
        exists (
          select 1 from public.siswa s
          join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
          where s.id = public.kehadiran.siswa_id
            and s.semester_id = public.kehadiran.semester_id
            and s.deleted_at is null
            and gk.deleted_at is null
            and gk.guru_id = auth.uid()
        ) or
        (
          public.kehadiran.mapel_id is not null and
          exists (
            select 1 from public.siswa s
            join public.guru_mapel gm
              on gm.kelas_id = s.kelas_id
             and gm.semester_id = s.semester_id
            where s.id = public.kehadiran.siswa_id
              and s.semester_id = public.kehadiran.semester_id
              and s.deleted_at is null
              and gm.guru_id = auth.uid()
              and gm.mapel_id = public.kehadiran.mapel_id
              and gm.deleted_at is null
          )
        )
      )
    )
  )
  with check (
    public.is_admin() or
    (
      public.is_active_user() and (
        exists (
          select 1 from public.siswa s
          join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
          where s.id = public.kehadiran.siswa_id
            and s.semester_id = public.kehadiran.semester_id
            and s.deleted_at is null
            and gk.deleted_at is null
            and gk.guru_id = auth.uid()
        ) or
        (
          public.kehadiran.mapel_id is not null and
          exists (
            select 1 from public.siswa s
            join public.guru_mapel gm
              on gm.kelas_id = s.kelas_id
             and gm.semester_id = s.semester_id
            where s.id = public.kehadiran.siswa_id
              and s.semester_id = public.kehadiran.semester_id
              and s.deleted_at is null
              and gm.guru_id = auth.uid()
              and gm.mapel_id = public.kehadiran.mapel_id
              and gm.deleted_at is null
          )
        )
      )
    )
  );

-- 6. Item 7: Add is_active_user() to kehadiran_keseluruhan policies
drop policy if exists "Kehadiran keseluruhan viewable by admin or wali kelas" on public.kehadiran_keseluruhan;
create policy "Kehadiran keseluruhan viewable by admin or wali kelas"
  on public.kehadiran_keseluruhan for select
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and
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
  );

drop policy if exists "Kehadiran keseluruhan manageable by admin or wali kelas" on public.kehadiran_keseluruhan;
create policy "Kehadiran keseluruhan manageable by admin or wali kelas"
  on public.kehadiran_keseluruhan for all
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and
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
  )
  with check (
    public.is_admin() or
    (
      public.is_active_user() and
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
  );

-- 7. Items 1 & 7: Prevent cross-teacher BOLA on komponen_nilai
drop policy if exists "Komponen nilai manageable by admin or guru mapel" on public.komponen_nilai;
create policy "Komponen nilai manageable by admin or guru mapel"
  on public.komponen_nilai for all
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and
      guru_id = auth.uid() and
      exists (
        select 1 from public.guru_mapel gm
        where gm.guru_id = auth.uid()
          and gm.mapel_id = public.komponen_nilai.mapel_id
          and gm.semester_id = public.komponen_nilai.semester_id
          and gm.deleted_at is null
      )
    )
  )
  with check (
    public.is_admin() or
    (
      public.is_active_user() and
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

-- 8. Items 1, 3, 7, & 10: Prevent cross-teacher BOLA, cross-semester writes, and scope guru_mapel by kelas_id on nilai
drop policy if exists "Nilai viewable by admin, wali kelas, or guru mapel" on public.nilai;
create policy "Nilai viewable by admin, wali kelas, or guru mapel"
  on public.nilai for select
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and (
        exists (
          select 1 from public.siswa s
          join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
          where s.id = public.nilai.siswa_id
            and s.semester_id = public.nilai.semester_id
            and s.deleted_at is null
            and gk.deleted_at is null
            and gk.guru_id = auth.uid()
        ) or
        exists (
          select 1 from public.komponen_nilai kn
          join public.siswa s on s.id = public.nilai.siswa_id
          join public.guru_mapel gm
            on gm.mapel_id = kn.mapel_id
           and gm.kelas_id = s.kelas_id
           and gm.semester_id = kn.semester_id
          where kn.id = public.nilai.komponen_nilai_id
            and kn.deleted_at is null
            and kn.semester_id = public.nilai.semester_id
            and s.semester_id = public.nilai.semester_id
            and s.deleted_at is null
            and gm.deleted_at is null
            and gm.guru_id = auth.uid()
        )
      )
    )
  );

drop policy if exists "Nilai manageable by admin or assigned guru" on public.nilai;
create policy "Nilai manageable by admin or assigned guru"
  on public.nilai for all
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and
      exists (
        select 1 from public.komponen_nilai kn
        join public.siswa s on s.id = public.nilai.siswa_id
        join public.guru_mapel gm
          on gm.mapel_id = kn.mapel_id
         and gm.kelas_id = s.kelas_id
         and gm.semester_id = kn.semester_id
        where kn.id = public.nilai.komponen_nilai_id
          and kn.guru_id = auth.uid()
          and kn.deleted_at is null
          and kn.semester_id = public.nilai.semester_id
          and s.semester_id = public.nilai.semester_id
          and s.deleted_at is null
          and gm.deleted_at is null
          and gm.guru_id = auth.uid()
      )
    )
  )
  with check (
    public.is_admin() or
    (
      public.is_active_user() and
      exists (
        select 1 from public.komponen_nilai kn
        join public.siswa s on s.id = public.nilai.siswa_id
        join public.guru_mapel gm
          on gm.mapel_id = kn.mapel_id
         and gm.kelas_id = s.kelas_id
         and gm.semester_id = kn.semester_id
        where kn.id = public.nilai.komponen_nilai_id
          and kn.guru_id = auth.uid()
          and kn.deleted_at is null
          and kn.semester_id = public.nilai.semester_id
          and s.semester_id = public.nilai.semester_id
          and s.deleted_at is null
          and gm.deleted_at is null
          and gm.guru_id = auth.uid()
      )
    )
  );

-- 9. Items 1, 3, 7, & 10: Prevent cross-teacher BOLA, cross-semester writes, and scope guru_mapel by kelas_id on nilai_akhir
drop policy if exists "Nilai akhir viewable by admin, wali kelas, or guru mapel" on public.nilai_akhir;
create policy "Nilai akhir viewable by admin, wali kelas, or guru mapel"
  on public.nilai_akhir for select
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and (
        exists (
          select 1 from public.siswa s
          join public.guru_kelas gk on gk.kelas_id = s.kelas_id and gk.semester_id = s.semester_id
          where s.id = public.nilai_akhir.siswa_id
            and s.semester_id = public.nilai_akhir.semester_id
            and s.deleted_at is null
            and gk.deleted_at is null
            and gk.guru_id = auth.uid()
        ) or
        exists (
          select 1 from public.siswa s
          join public.guru_mapel gm
            on gm.kelas_id = s.kelas_id
           and gm.semester_id = s.semester_id
          where s.id = public.nilai_akhir.siswa_id
            and s.semester_id = public.nilai_akhir.semester_id
            and s.deleted_at is null
            and gm.guru_id = auth.uid()
            and gm.mapel_id = public.nilai_akhir.mapel_id
            and gm.deleted_at is null
        )
      )
    )
  );

drop policy if exists "Nilai akhir manageable by admin or assigned guru" on public.nilai_akhir;
create policy "Nilai akhir manageable by admin or assigned guru"
  on public.nilai_akhir for all
  to authenticated
  using (
    public.is_admin() or
    (
      public.is_active_user() and
      guru_id = auth.uid() and
      exists (
        select 1 from public.siswa s
        join public.guru_mapel gm
          on gm.kelas_id = s.kelas_id
         and gm.semester_id = s.semester_id
        where s.id = public.nilai_akhir.siswa_id
          and s.semester_id = public.nilai_akhir.semester_id
          and s.deleted_at is null
          and gm.guru_id = auth.uid()
          and gm.mapel_id = public.nilai_akhir.mapel_id
          and gm.deleted_at is null
      )
    )
  )
  with check (
    public.is_admin() or
    (
      public.is_active_user() and
      guru_id = auth.uid() and
      exists (
        select 1 from public.siswa s
        join public.guru_mapel gm
          on gm.kelas_id = s.kelas_id
         and gm.semester_id = s.semester_id
        where s.id = public.nilai_akhir.siswa_id
          and s.semester_id = public.nilai_akhir.semester_id
          and s.deleted_at is null
          and gm.guru_id = auth.uid()
          and gm.mapel_id = public.nilai_akhir.mapel_id
          and gm.deleted_at is null
      )
    )
  );
