import fs from 'fs';
import path from 'path';

describe('Database Security Schema & Migration (SEC-01 to SEC-04)', () => {
  const rootDir = path.resolve(__dirname, '../../');
  const schemaPath = path.join(rootDir, 'supabase/schema.sql');
  const migrationPath = path.join(
    rootDir,
    'supabase/migrations/20261024000001_fix_security_and_rls_boundaries.sql'
  );

  it('migration file must exist', () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
  });

  describe('handle_new_user() security (SEC-03)', () => {
    it('migration and schema must not trust raw_user_meta_data for role assignment', () => {
      const migrationContent = fs.existsSync(migrationPath)
        ? fs.readFileSync(migrationPath, 'utf-8')
        : '';
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      // Must not assign role directly from client user_metadata in code
      expect(migrationContent).not.toMatch(/coalesce\s*\([^;]*raw_user_meta_data->>'role'/i);
      expect(schemaContent).not.toMatch(/coalesce\s*\([^;]*raw_user_meta_data->>'role'/i);

      // Must explicitly default/hardcode role to 'guru'
      expect(migrationContent).toMatch(/'guru'/);
    });
  });

  describe('profiles update policy (SEC-01)', () => {
    it('prevents non-admins from changing their role', () => {
      const migrationContent = fs.existsSync(migrationPath)
        ? fs.readFileSync(migrationPath, 'utf-8')
        : '';
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      // The policy check must protect the role column from unauthorized updates
      expect(migrationContent).toMatch(/create policy[\s\S]*?profiles[\s\S]*?for update/i);
      expect(migrationContent).toMatch(/is_admin/i);
      expect(schemaContent).toMatch(/is_admin/i);
    });
  });

  describe('grade and component RLS policies (SEC-02)', () => {
    it('does not allow standalone guru_id = auth.uid() bypass for komponen_nilai', () => {
      const migrationContent = fs.existsSync(migrationPath)
        ? fs.readFileSync(migrationPath, 'utf-8')
        : '';
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      // Neither migration nor updated schema should allow raw guru_id = auth.uid() without guru_mapel relation check
      const looseGuruPattern = /public\.komponen_nilai.*using\s*\(\s*public\.is_admin\(\)\s*or\s*guru_id\s*=\s*auth\.uid\(\)\s*or/i;
      expect(migrationContent).not.toMatch(looseGuruPattern);
      expect(schemaContent).not.toMatch(looseGuruPattern);
    });

    it('requires assignment for nilai and nilai_akhir', () => {
      const migrationContent = fs.existsSync(migrationPath)
        ? fs.readFileSync(migrationPath, 'utf-8')
        : '';

      expect(migrationContent).toMatch(/public\.guru_mapel/);
    });
  });

  describe('student and attendance access policies (SEC-04)', () => {
    it('does not have wide-open using (true) on siswa select', () => {
      const migrationContent = fs.existsSync(migrationPath)
        ? fs.readFileSync(migrationPath, 'utf-8')
        : '';
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      const openSiswaSelect = /create policy\s+"Siswa viewable by authenticated"\s+on\s+public\.siswa\s+for select\s+to authenticated\s+using\s*\(\s*true\s*\)/i;
      expect(migrationContent).not.toMatch(openSiswaSelect);
      expect(schemaContent).not.toMatch(openSiswaSelect);
    });

    it('limits siswa and kehadiran select to admin or assigned teachers', () => {
      const migrationContent = fs.existsSync(migrationPath)
        ? fs.readFileSync(migrationPath, 'utf-8')
        : '';

      expect(migrationContent).toMatch(/guru_kelas/);
    });
  });

  describe('kehadiran_keseluruhan table & RLS security', () => {
    const kkMigrationPath = path.join(
      rootDir,
      'supabase/migrations/20261215000001_add_kehadiran_keseluruhan_table.sql'
    );

    it('migration file must exist', () => {
      expect(fs.existsSync(kkMigrationPath)).toBe(true);
    });

    it('defines kehadiran_keseluruhan table, constraints, partial unique index, trigger, and RLS in migration and schema.sql', () => {
      const kkMigration = fs.existsSync(kkMigrationPath)
        ? fs.readFileSync(kkMigrationPath, 'utf-8')
        : '';
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      for (const sql of [kkMigration, schemaContent]) {
        expect(sql).toMatch(/create table if not exists public\.kehadiran_keseluruhan/i);
        expect(sql).toMatch(/sakit\s+int\s+not\s+null\s+default\s+0\s+check\s*\(\s*sakit\s*>=\s*0\s+and\s+sakit\s*<=\s*31\s*\)/i);
        expect(sql).toMatch(/izin\s+int\s+not\s+null\s+default\s+0\s+check\s*\(\s*izin\s*>=\s*0\s+and\s+izin\s*<=\s*31\s*\)/i);
        expect(sql).toMatch(/alpa\s+int\s+not\s+null\s+default\s+0\s+check\s*\(\s*alpa\s*>=\s*0\s+and\s+alpa\s*<=\s*31\s*\)/i);
        expect(sql).toMatch(/dispen\s+int\s+not\s+null\s+default\s+0\s+check\s*\(\s*dispen\s*>=\s*0\s+and\s+dispen\s*<=\s*31\s*\)/i);
        expect(sql).toMatch(/uq_kehadiran_keseluruhan_siswa_periode/i);
        expect(sql).toMatch(/set_kehadiran_keseluruhan_updated_at/i);
        expect(sql).toMatch(/alter table public\.kehadiran_keseluruhan enable row level security/i);
      }
    });

    it('restricts kehadiran_keseluruhan access strictly to admin or assigned wali kelas without using (true)', () => {
      const kkMigration = fs.existsSync(kkMigrationPath)
        ? fs.readFileSync(kkMigrationPath, 'utf-8')
        : '';
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      const openSelect = /on\s+public\.kehadiran_keseluruhan[^;]*using\s*\(\s*true\s*\)/i;
      expect(kkMigration).not.toMatch(openSelect);
      expect(schemaContent).not.toMatch(openSelect);

      expect(kkMigration).toMatch(/public\.is_admin\(\)/i);
      expect(kkMigration).toMatch(/public\.guru_kelas/i);
      expect(kkMigration).toMatch(/deleted_at\s+is\s+null/i);
      expect(schemaContent).toMatch(/Kehadiran keseluruhan viewable by admin or wali kelas/i);
      expect(schemaContent).toMatch(/Kehadiran keseluruhan manageable by admin or wali kelas/i);
    });
  });

  describe('hardened RLS soft-delete, grade SELECT isolation, & subject attendance writes', () => {
    const hardenMigrationPath = path.join(
      rootDir,
      'supabase/migrations/20261217000001_harden_rls_soft_delete_and_attendance.sql'
    );

    it('migration file must exist', () => {
      expect(fs.existsSync(hardenMigrationPath)).toBe(true);
    });

    it('is_admin() must check deleted_at is null in migration and schema.sql', () => {
      const migration = fs.readFileSync(hardenMigrationPath, 'utf-8');
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      for (const sql of [migration, schemaContent]) {
        expect(sql).toMatch(
          /create or replace function public\.is_admin\(\)[\s\S]*?deleted_at is null/i
        );
      }
    });

    it('restricts nilai and nilai_akhir SELECT without using (true)', () => {
      const migration = fs.readFileSync(hardenMigrationPath, 'utf-8');
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      const openNilaiSelect = /on\s+public\.nilai\s+for select\s+to authenticated\s+using\s*\(\s*true\s*\)/i;
      const openNASelect = /on\s+public\.nilai_akhir\s+for select\s+to authenticated\s+using\s*\(\s*true\s*\)/i;

      expect(schemaContent).not.toMatch(openNilaiSelect);
      expect(schemaContent).not.toMatch(openNASelect);
      expect(migration).toMatch(/Nilai viewable by admin, wali kelas, or guru mapel/i);
      expect(migration).toMatch(/Nilai akhir viewable by admin, wali kelas, or guru mapel/i);
      expect(schemaContent).toMatch(/Nilai viewable by admin, wali kelas, or guru mapel/i);
      expect(schemaContent).toMatch(/Nilai akhir viewable by admin, wali kelas, or guru mapel/i);
    });

    it('allows active guru_mapel writes on kehadiran when mapel_id is not null and enforces deleted_at is null', () => {
      const migration = fs.readFileSync(hardenMigrationPath, 'utf-8');
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      for (const sql of [migration, schemaContent]) {
        expect(sql).toMatch(/Kehadiran manageable by admin, wali kelas, or guru mapel/i);
        expect(sql).toMatch(/gk\.deleted_at is null/i);
        expect(sql).toMatch(/gm\.deleted_at is null/i);
        expect(sql).toMatch(/kn\.deleted_at is null/i);
      }
    });

    it('targets partial unique indexes with where deleted_at is null in schema.sql seed inserts', () => {
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');
      expect(schemaContent).toMatch(/on conflict \(nama\) where deleted_at is null do nothing/i);
      expect(schemaContent).toMatch(
        /on conflict \(tahun_ajaran_id, tipe\) where deleted_at is null do nothing/i
      );
    });
  });

  describe('BOLA, cross-semester integrity, search_path, active user, & guru_mapel.kelas_id hardening', () => {
    const migration2Path = path.join(
      rootDir,
      'supabase/migrations/20261217000002_harden_rls_bola_semester_and_guru_mapel_kelas.sql'
    );

    it('migration file must exist', () => {
      expect(fs.existsSync(migration2Path)).toBe(true);
    });

    it('sets search_path = public, pg_temp on SECURITY DEFINER functions and defines is_active_user()', () => {
      const migration = fs.readFileSync(migration2Path, 'utf-8');
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      for (const sql of [migration, schemaContent]) {
        expect(sql).toMatch(
          /create or replace function public\.handle_new_user\(\)[\s\S]*?security definer set search_path = public, pg_temp/i
        );
        expect(sql).toMatch(
          /create or replace function public\.is_admin\(\)[\s\S]*?security definer set search_path = public, pg_temp/i
        );
        expect(sql).toMatch(
          /create or replace function public\.is_active_user\(\)[\s\S]*?security definer set search_path = public, pg_temp/i
        );
      }
    });

    it('prevents non-admins from modifying deleted_at on own profile', () => {
      const migration = fs.readFileSync(migration2Path, 'utf-8');
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      for (const sql of [migration, schemaContent]) {
        expect(sql).toMatch(
          /create policy "Users can update own profile"[\s\S]*?auth\.uid\(\)\s*=\s*id\s*and\s*deleted_at\s*is\s*null[\s\S]*?with check[\s\S]*?auth\.uid\(\)\s*=\s*id\s*and\s*deleted_at\s*is\s*null/i
        );
      }
    });

    it('adds kelas_id to guru_mapel and scopes RLS by gm.kelas_id', () => {
      const migration = fs.readFileSync(migration2Path, 'utf-8');
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      expect(migration).toMatch(/alter table public\.guru_mapel[\s\S]*?add column if not exists kelas_id uuid/i);
      expect(schemaContent).toMatch(/create table if not exists public\.guru_mapel[\s\S]*?kelas_id uuid/i);

      for (const sql of [migration, schemaContent]) {
        expect(sql).toMatch(/uq_guru_mapel_kelas_active/i);
        expect(sql).toMatch(/gm\.kelas_id\s*=\s*(?:public\.siswa\.kelas_id|s\.kelas_id)/i);
      }
    });

    it('enforces cross-teacher BOLA ownership on komponen_nilai, nilai, and nilai_akhir', () => {
      const migration = fs.readFileSync(migration2Path, 'utf-8');
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      for (const sql of [migration, schemaContent]) {
        expect(sql).toMatch(
          /create policy "Komponen nilai manageable by admin or guru mapel"[\s\S]*?using\s*\([\s\S]*?guru_id\s*=\s*auth\.uid\(\)/i
        );
        expect(sql).toMatch(
          /create policy "Nilai manageable by admin or assigned guru"[\s\S]*?kn\.guru_id\s*=\s*auth\.uid\(\)/i
        );
        expect(sql).toMatch(
          /create policy "Nilai akhir manageable by admin or assigned guru"[\s\S]*?using\s*\([\s\S]*?guru_id\s*=\s*auth\.uid\(\)/i
        );
      }
    });

    it('enforces cross-semester integrity and is_active_user() on kehadiran, nilai, and nilai_akhir', () => {
      const migration = fs.readFileSync(migration2Path, 'utf-8');
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      for (const sql of [migration, schemaContent]) {
        expect(sql).toMatch(/s\.semester_id\s*=\s*public\.kehadiran\.semester_id/i);
        expect(sql).toMatch(/s\.semester_id\s*=\s*public\.nilai\.semester_id/i);
        expect(sql).toMatch(/kn\.semester_id\s*=\s*public\.nilai\.semester_id/i);
        expect(sql).toMatch(/s\.semester_id\s*=\s*public\.nilai_akhir\.semester_id/i);
        expect(sql).toMatch(/public\.is_active_user\(\)/i);
      }
    });
  });

  describe('konfigurasi_penilaian_guru table & RLS security', () => {
    const cfgMigrationPath = path.join(
      rootDir,
      'supabase/migrations/20261227000001_add_konfigurasi_penilaian_guru.sql'
    );

    it('migration file exists and matches schema.sql constraints and RLS', () => {
      expect(fs.existsSync(cfgMigrationPath)).toBe(true);
      const migration = fs.readFileSync(cfgMigrationPath, 'utf-8');
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

      for (const sql of [migration, schemaContent]) {
        expect(sql).toMatch(/create table if not exists public\.konfigurasi_penilaian_guru/i);
        expect(sql).toMatch(/check\s*\(\s*mekanisme_input\s+in\s*\(\s*'manual'\s*,\s*'tugas_toggle'\s*\)\s*\)/i);
        expect(sql).toMatch(/check\s*\(\s*mode_nilai_akhir\s+in\s*\(\s*'rata_rata'\s*,\s*'berbobot'\s*\)\s*\)/i);
        expect(sql).toMatch(/chk_konfigurasi_penilaian_total_bobot/i);
        expect(sql).toMatch(/bobot_tugas\s*\+\s*bobot_ujian\s*=\s*100/i);
        expect(sql).toMatch(/uq_konfigurasi_penilaian_guru_semester/i);
        expect(sql).toMatch(/set_konfigurasi_penilaian_guru_updated_at/i);
        expect(sql).toMatch(/alter table public\.konfigurasi_penilaian_guru enable row level security/i);
        expect(sql).toMatch(/Konfigurasi penilaian viewable by admin or own guru/i);
        expect(sql).toMatch(/Konfigurasi penilaian manageable by admin/i);
      }

      // Tidak boleh memakai using (true)
      expect(migration).not.toMatch(/using\s*\(\s*true\s*\)/i);
    });
  });
});
