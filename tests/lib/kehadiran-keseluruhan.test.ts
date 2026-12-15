import {
  MAX_MONTHLY_ATTENDANCE,
  EMPTY_KEHADIRAN_COUNTS,
  sanitizeAttendanceCount,
  parseMonthYearParams,
  buildMonthlyCountsMap,
  aggregateKehadiranKeseluruhan,
  sumKehadiranKeseluruhanTotals,
  hasKehadiranKeseluruhanChanges,
  partitionKehadiranKeseluruhanSave,
  resolveKeseluruhanKelasAccess,
  type KehadiranCounts,
} from '@/lib/kehadiran-keseluruhan';
import type { Kelas, Siswa, KehadiranKeseluruhan } from '@/lib/types';

describe('kehadiran-keseluruhan helpers', () => {
  const kelasList: Kelas[] = [
    { id: 'k-1', nama: '7A' },
    { id: 'k-2', nama: '7B' },
    { id: 'k-3', nama: '8A' },
  ];

  const siswaList: Siswa[] = [
    { id: 's-1', nama: 'Ahmad', nis: '1001', nisn: '001', kelas_id: 'k-1', semester_id: 'sem-1' },
    { id: 's-2', nama: 'Budi', nis: '1002', nisn: '002', kelas_id: 'k-1', semester_id: 'sem-1' },
    { id: 's-3', nama: 'Citra', nis: '1003', nisn: null, kelas_id: 'k-1', semester_id: 'sem-1' },
  ];

  describe('sanitizeAttendanceCount', () => {
    it('sanitizes empty, negative, non-numeric, decimal, and out-of-range values to integer 0..31', () => {
      expect(MAX_MONTHLY_ATTENDANCE).toBe(31);
      expect(sanitizeAttendanceCount('')).toBe(0);
      expect(sanitizeAttendanceCount('   ')).toBe(0);
      expect(sanitizeAttendanceCount('-3')).toBe(0);
      expect(sanitizeAttendanceCount(-1)).toBe(0);
      expect(sanitizeAttendanceCount('abc')).toBe(0);
      expect(sanitizeAttendanceCount(Number.NaN)).toBe(0);
      expect(sanitizeAttendanceCount('1.9')).toBe(1);
      expect(sanitizeAttendanceCount(4.7)).toBe(4);
      expect(sanitizeAttendanceCount('31')).toBe(31);
      expect(sanitizeAttendanceCount('99')).toBe(31);
      expect(sanitizeAttendanceCount(5)).toBe(5);
    });
  });

  describe('parseMonthYearParams', () => {
    const fallback = new Date(2026, 11, 15); // Dec 2026 -> month 12, year 2026

    it('parses valid month and year strings', () => {
      expect(parseMonthYearParams('12', '2026', fallback)).toEqual({ month: 12, year: 2026 });
      expect(parseMonthYearParams('1', '2025', fallback)).toEqual({ month: 1, year: 2025 });
    });

    it('falls back safely for invalid month or year params', () => {
      expect(parseMonthYearParams('0', '2026', fallback)).toEqual({ month: 12, year: 2026 });
      expect(parseMonthYearParams('13', '2026', fallback)).toEqual({ month: 12, year: 2026 });
      expect(parseMonthYearParams('abc', '1999', fallback)).toEqual({ month: 12, year: 2026 });
      expect(parseMonthYearParams(null, null, fallback)).toEqual({ month: 12, year: 2026 });
    });
  });

  describe('resolveKeseluruhanKelasAccess', () => {
    it('allows admin to access all classes and honors valid urlKelasId', () => {
      const res = resolveKeseluruhanKelasAccess({
        isAdmin: true,
        kelasList,
        assignedKelasId: null,
        urlKelasId: 'k-2',
      });
      expect(res.availableKelas).toEqual(kelasList);
      expect(res.selectedKelasId).toBe('k-2');
      expect(res.canAccess).toBe(true);
      expect(res.canEdit).toBe(true);
    });

    it('falls back to first class for admin when urlKelasId is invalid', () => {
      const res = resolveKeseluruhanKelasAccess({
        isAdmin: true,
        kelasList,
        assignedKelasId: null,
        urlKelasId: 'k-unknown',
      });
      expect(res.selectedKelasId).toBe('k-1');
    });

    it('locks wali kelas to assigned class only and ignores urlKelasId tampering', () => {
      const res = resolveKeseluruhanKelasAccess({
        isAdmin: false,
        kelasList,
        assignedKelasId: 'k-2',
        urlKelasId: 'k-3',
      });
      expect(res.availableKelas).toEqual([{ id: 'k-2', nama: '7B' }]);
      expect(res.selectedKelasId).toBe('k-2');
      expect(res.canAccess).toBe(true);
      expect(res.canEdit).toBe(true);
    });

    it('denies access and disables editing for non-admin without assigned class', () => {
      const res = resolveKeseluruhanKelasAccess({
        isAdmin: false,
        kelasList,
        assignedKelasId: null,
        urlKelasId: 'k-1',
      });
      expect(res.availableKelas).toEqual([]);
      expect(res.selectedKelasId).toBe('');
      expect(res.canAccess).toBe(false);
      expect(res.canEdit).toBe(false);
    });
  });

  describe('buildMonthlyCountsMap and hasKehadiranKeseluruhanChanges', () => {
    it('builds default 0 counts and populates active records ignoring soft-deleted rows', () => {
      const records: KehadiranKeseluruhan[] = [
        {
          id: 'kk-1',
          siswa_id: 's-1',
          semester_id: 'sem-1',
          tahun: 2026,
          bulan: 12,
          sakit: 2,
          izin: 1,
          alpa: 0,
          dispen: 3,
          deleted_at: null,
        },
        {
          id: 'kk-del',
          siswa_id: 's-2',
          semester_id: 'sem-1',
          tahun: 2026,
          bulan: 12,
          sakit: 5,
          izin: 0,
          alpa: 0,
          dispen: 0,
          deleted_at: '2026-12-10T00:00:00Z',
        },
      ];

      const map = buildMonthlyCountsMap(siswaList, records);
      expect(map['s-1']).toEqual({ sakit: 2, izin: 1, alpa: 0, dispen: 3 });
      expect(map['s-2']).toEqual(EMPTY_KEHADIRAN_COUNTS);
      expect(map['s-3']).toEqual(EMPTY_KEHADIRAN_COUNTS);
    });

    it('detects dirty state accurately across all 4 fields', () => {
      const initial: Record<string, KehadiranCounts> = {
        's-1': { sakit: 1, izin: 0, alpa: 0, dispen: 0 },
      };
      const same: Record<string, KehadiranCounts> = {
        's-1': { sakit: 1, izin: 0, alpa: 0, dispen: 0 },
        's-2': { sakit: 0, izin: 0, alpa: 0, dispen: 0 },
      };
      const modified: Record<string, KehadiranCounts> = {
        's-1': { sakit: 1, izin: 0, alpa: 2, dispen: 0 },
      };

      expect(hasKehadiranKeseluruhanChanges(['s-1', 's-2'], same, initial)).toBe(false);
      expect(hasKehadiranKeseluruhanChanges(['s-1', 's-2'], modified, initial)).toBe(true);
    });
  });

  describe('partitionKehadiranKeseluruhanSave', () => {
    it('partitions save into insert, update, and soft-delete without touching soft-deleted baseline rows', () => {
      const existingRecords: KehadiranKeseluruhan[] = [
        // s-1 exists and will be modified
        {
          id: 'kk-1',
          siswa_id: 's-1',
          semester_id: 'sem-1',
          tahun: 2026,
          bulan: 12,
          sakit: 1,
          izin: 0,
          alpa: 0,
          dispen: 0,
          deleted_at: null,
        },
        // s-2 exists and will be reset to 0,0,0,0 -> soft-delete
        {
          id: 'kk-2',
          siswa_id: 's-2',
          semester_id: 'sem-1',
          tahun: 2026,
          bulan: 12,
          sakit: 0,
          izin: 2,
          alpa: 0,
          dispen: 0,
          deleted_at: null,
        },
        // s-3 has only a soft-deleted row in history -> treated as new insert
        {
          id: 'kk-3-old',
          siswa_id: 's-3',
          semester_id: 'sem-1',
          tahun: 2026,
          bulan: 12,
          sakit: 1,
          izin: 0,
          alpa: 0,
          dispen: 0,
          deleted_at: '2026-12-01T00:00:00Z',
        },
      ];

      const countsMap: Record<string, KehadiranCounts> = {
        's-1': { sakit: 3, izin: 0, alpa: 0, dispen: 0 }, // update
        's-2': { sakit: 0, izin: 0, alpa: 0, dispen: 0 }, // soft-delete
        's-3': { sakit: 0, izin: 0, alpa: 1, dispen: 0 }, // insert
        's-4': { sakit: 0, izin: 0, alpa: 0, dispen: 0 }, // skip all-zero new
      };

      const nowIso = '2026-12-15T08:00:00.000Z';
      const result = partitionKehadiranKeseluruhanSave({
        siswaIds: ['s-1', 's-2', 's-3', 's-4'],
        countsMap,
        existingRecords,
        semesterId: 'sem-1',
        tahun: 2026,
        bulan: 12,
        nowIso,
      });

      expect(result.toUpdate).toEqual([
        { id: 'kk-1', sakit: 3, izin: 0, alpa: 0, dispen: 0, updated_at: nowIso },
      ]);
      expect(result.toSoftDeleteIds).toEqual(['kk-2']);
      expect(result.toInsert).toEqual([
        {
          siswa_id: 's-3',
          semester_id: 'sem-1',
          tahun: 2026,
          bulan: 12,
          sakit: 0,
          izin: 0,
          alpa: 1,
          dispen: 0,
        },
      ]);
    });

    it('skips unchanged active records', () => {
      const existingRecords: KehadiranKeseluruhan[] = [
        {
          id: 'kk-1',
          siswa_id: 's-1',
          semester_id: 'sem-1',
          tahun: 2026,
          bulan: 12,
          sakit: 2,
          izin: 1,
          alpa: 0,
          dispen: 0,
          deleted_at: null,
        },
      ];

      const result = partitionKehadiranKeseluruhanSave({
        siswaIds: ['s-1'],
        countsMap: { 's-1': { sakit: 2, izin: 1, alpa: 0, dispen: 0 } },
        existingRecords,
        semesterId: 'sem-1',
        tahun: 2026,
        bulan: 12,
        nowIso: '2026-12-15T08:00:00.000Z',
      });

      expect(result.toInsert).toEqual([]);
      expect(result.toUpdate).toEqual([]);
      expect(result.toSoftDeleteIds).toEqual([]);
    });
  });

  describe('aggregateKehadiranKeseluruhan and sumKehadiranKeseluruhanTotals', () => {
    const multiMonthRecords: KehadiranKeseluruhan[] = [
      {
        id: 'r-1',
        siswa_id: 's-1',
        semester_id: 'sem-1',
        tahun: 2026,
        bulan: 10,
        sakit: 1,
        izin: 2,
        alpa: 0,
        dispen: 1,
        deleted_at: null,
      },
      {
        id: 'r-2',
        siswa_id: 's-1',
        semester_id: 'sem-1',
        tahun: 2026,
        bulan: 11,
        sakit: 2,
        izin: 0,
        alpa: 1,
        dispen: 0,
        deleted_at: null,
      },
      {
        id: 'r-3-deleted',
        siswa_id: 's-2',
        semester_id: 'sem-1',
        tahun: 2026,
        bulan: 11,
        sakit: 10,
        izin: 10,
        alpa: 10,
        dispen: 10,
        deleted_at: '2026-12-01T00:00:00Z',
      },
    ];

    it('sums active records across months per student and computes totalAbsen', () => {
      const rekap = aggregateKehadiranKeseluruhan(siswaList, multiMonthRecords);
      expect(rekap).toHaveLength(3);
      expect(rekap[0]).toEqual({
        siswa: siswaList[0],
        sakit: 3,
        izin: 2,
        alpa: 1,
        dispen: 1,
        totalAbsen: 7,
      });
      expect(rekap[1]).toEqual({
        siswa: siswaList[1],
        sakit: 0,
        izin: 0,
        alpa: 0,
        dispen: 0,
        totalAbsen: 0,
      });
    });

    it('sums overall monthly totals for dashboard cards ignoring soft-deleted rows', () => {
      expect(sumKehadiranKeseluruhanTotals(multiMonthRecords)).toEqual({
        sakit: 3,
        izin: 2,
        alpa: 1,
        dispen: 1,
      });
    });
  });
});
