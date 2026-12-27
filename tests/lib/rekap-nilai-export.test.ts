import {
  buildRekapNilaiList,
  buildRekapNilaiSheetData,
  getPredikatLabel,
} from '@/lib/rekap-nilai-export';
import type { Kehadiran, KomponenNilai, Nilai, NilaiAkhir, Siswa } from '@/lib/types';

const makeSiswa = (overrides: Partial<Siswa>): Siswa => ({
  id: 's-1',
  nis: '1001',
  nisn: '001001',
  nama: 'Ani',
  jenis_kelamin: 'P',
  kelas_id: 'k-1',
  semester_id: 'sem-1',
  created_at: '',
  updated_at: '',
  ...overrides,
});

const makeKomponen = (overrides: Partial<KomponenNilai>): KomponenNilai => ({
  id: 'komp-1',
  mapel_id: 'm-1',
  guru_id: 'g-1',
  semester_id: 'sem-1',
  nama: 'UH 1',
  urutan: 1,
  created_at: '',
  updated_at: '',
  ...overrides,
});

describe('rekap-nilai-export.ts', () => {
  const komponenList: KomponenNilai[] = [
    makeKomponen({ id: 'komp-1', nama: 'UH 1', urutan: 1 }),
    makeKomponen({ id: 'komp-2', nama: 'UTS', urutan: 2 }),
  ];

  const siswaList: Siswa[] = [
    makeSiswa({ id: 's-1', nis: '1001', nisn: '001', nama: 'Budi' }),
    makeSiswa({ id: 's-2', nis: '1002', nisn: '002', nama: 'Ani' }),
    makeSiswa({ id: 's-3', nis: '1003', nisn: null as unknown as string, nama: 'Cici' }),
  ];

  const nilaiList: Nilai[] = [
    {
      id: 'n-1',
      siswa_id: 's-1',
      komponen_nilai_id: 'komp-1',
      semester_id: 'sem-1',
      nilai: 80,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'n-2',
      siswa_id: 's-1',
      komponen_nilai_id: 'komp-2',
      semester_id: 'sem-1',
      nilai: 90,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'n-3',
      siswa_id: 's-2',
      komponen_nilai_id: 'komp-1',
      semester_id: 'sem-1',
      nilai: 70,
      created_at: '',
      updated_at: '',
    },
    // Score from another subject's component must not be counted
    {
      id: 'n-other',
      siswa_id: 's-3',
      komponen_nilai_id: 'komp-other-mapel',
      semester_id: 'sem-1',
      nilai: 100,
      created_at: '',
      updated_at: '',
    },
  ];

  const nilaiAkhirList: NilaiAkhir[] = [
    {
      id: 'na-1',
      siswa_id: 's-2',
      mapel_id: 'm-1',
      semester_id: 'sem-1',
      guru_id: 'g-1',
      rata_rata: 70,
      nilai_akhir: 92,
      created_at: '',
      updated_at: '',
    },
  ];

  const attendanceRecords: Kehadiran[] = [
    {
      id: 'a-1',
      siswa_id: 's-1',
      mapel_id: 'm-1',
      semester_id: 'sem-1',
      tanggal: '2026-10-01',
      status: 'S',
      created_at: '',
      updated_at: '',
    },
    {
      id: 'a-2',
      siswa_id: 's-1',
      mapel_id: 'm-1',
      semester_id: 'sem-1',
      tanggal: '2026-10-02',
      status: 'A',
      created_at: '',
      updated_at: '',
    },
  ];

  describe('getPredikatLabel', () => {
    it('returns expected predicate labels', () => {
      expect(getPredikatLabel(85)).toBe('A (Sangat Baik)');
      expect(getPredikatLabel(75)).toBe('B (Baik)');
      expect(getPredikatLabel(65)).toBe('C (Cukup)');
      expect(getPredikatLabel(64.9)).toBe('D (Kurang)');
    });
  });

  describe('buildRekapNilaiList', () => {
    it('computes ranking descending, prefers nilai_akhir record, and counts subject attendance', () => {
      const result = buildRekapNilaiList({
        siswaList,
        komponenList,
        nilaiList,
        nilaiAkhirList,
        attendanceRecords,
        sortMode: 'ranking',
      });

      expect(result.map((r) => r.siswa.nama)).toEqual(['Ani', 'Budi', 'Cici']);
      expect(result[0].ranking).toBe(1);
      expect(result[0].nilaiAkhir).toBe(92);
      expect(result[0].rataRata).toBe(70);

      expect(result[1].ranking).toBe(2);
      expect(result[1].nilaiAkhir).toBe(85);
      expect(result[1].kehadiranMapel).toEqual({
        sakit: 1,
        izin: 0,
        alpa: 1,
        dispen: 0,
        totalAbsen: 2,
      });

      expect(result[2].ranking).toBeUndefined();
      expect(result[2].nilaiAkhir).toBe(0);
    });

    it('sorts alphabetically while preserving computed ranking when sortMode is alphabetical', () => {
      const result = buildRekapNilaiList({
        siswaList,
        komponenList,
        nilaiList,
        nilaiAkhirList,
        attendanceRecords,
        sortMode: 'alphabetical',
      });

      expect(result.map((r) => r.siswa.nama)).toEqual(['Ani', 'Budi', 'Cici']);
      expect(result[0].ranking).toBe(1);
      expect(result[1].ranking).toBe(2);
      expect(result[2].ranking).toBeUndefined();
    });
  });

  describe('buildRekapNilaiSheetData', () => {
    it('builds exact Excel headers and formatted rows', () => {
      const ranked = buildRekapNilaiList({
        siswaList,
        komponenList,
        nilaiList,
        nilaiAkhirList,
        attendanceRecords,
        sortMode: 'ranking',
      });

      const { headers, rows } = buildRekapNilaiSheetData(ranked, komponenList);

      expect(headers).toEqual([
        'Peringkat',
        'NISN',
        'NIS',
        'Nama Siswa',
        'UH 1',
        'UTS',
        'Rata-Rata',
        'Nilai Akhir',
        'Predikat',
        'Sakit (S)',
        'Izin (I)',
        'Alpa (A)',
        'Dispen (D)',
        'Total Absen Mapel',
      ]);

      expect(rows[0]).toEqual([
        1,
        '002',
        '1002',
        'Ani',
        70,
        '-',
        70,
        92,
        'A (Sangat Baik)',
        0,
        0,
        0,
        0,
        0,
      ]);

      expect(rows[2]).toEqual([
        '-',
        '-',
        '1003',
        'Cici',
        '-',
        '-',
        '-',
        '-',
        '-',
        0,
        0,
        0,
        0,
        0,
      ]);
    });
  });

  describe('buildRekapNilaiList with gradingConfig berbobot', () => {
    it('calculates weighted average 80/20 and custom 70/30 from tugas (1-3) and UTS/UAS (4-5)', () => {
      const fiveKomponen: KomponenNilai[] = [
        makeKomponen({ id: 'c1', nama: 'Tugas 1', urutan: 1 }),
        makeKomponen({ id: 'c2', nama: 'Tugas 2', urutan: 2 }),
        makeKomponen({ id: 'c3', nama: 'Tugas 3', urutan: 3 }),
        makeKomponen({ id: 'c4', nama: 'UTS', urutan: 4 }),
        makeKomponen({ id: 'c5', nama: 'UAS', urutan: 5 }),
      ];
      const student = makeSiswa({ id: 's-w1', nis: '2001', nama: 'Dina' });
      const scores: Nilai[] = [
        { id: 'nw1', siswa_id: 's-w1', komponen_nilai_id: 'c1', semester_id: 'sem-1', nilai: 100 },
        { id: 'nw2', siswa_id: 's-w1', komponen_nilai_id: 'c2', semester_id: 'sem-1', nilai: 100 },
        { id: 'nw3', siswa_id: 's-w1', komponen_nilai_id: 'c3', semester_id: 'sem-1', nilai: 0 },
        { id: 'nw4', siswa_id: 's-w1', komponen_nilai_id: 'c4', semester_id: 'sem-1', nilai: 80 },
        { id: 'nw5', siswa_id: 's-w1', komponen_nilai_id: 'c5', semester_id: 'sem-1', nilai: 90 },
      ];

      const res8020 = buildRekapNilaiList({
        siswaList: [student],
        komponenList: fiveKomponen,
        nilaiList: scores,
        nilaiAkhirList: [],
        attendanceRecords: [],
        sortMode: 'ranking',
        gradingConfig: {
          mekanisme_input: 'tugas_toggle',
          mode_nilai_akhir: 'berbobot',
          bobot_tugas: 80,
          bobot_ujian: 20,
        },
      });
      // Tugas avg = 66.6667 * 0.8 = 53.3333; Ujian avg = 85 * 0.2 = 17; Total = 70.3
      expect(res8020[0].rataRata).toBe(70.3);
      expect(res8020[0].nilaiAkhir).toBe(70.3);

      const res7030 = buildRekapNilaiList({
        siswaList: [student],
        komponenList: fiveKomponen,
        nilaiList: scores,
        nilaiAkhirList: [],
        attendanceRecords: [],
        sortMode: 'ranking',
        gradingConfig: {
          mekanisme_input: 'tugas_toggle',
          mode_nilai_akhir: 'berbobot',
          bobot_tugas: 70,
          bobot_ujian: 30,
        },
      });
      // Tugas avg = 66.6667 * 0.7 = 46.6667; Ujian avg = 85 * 0.3 = 25.5; Total = 72.2
      expect(res7030[0].rataRata).toBe(72.2);
      expect(res7030[0].nilaiAkhir).toBe(72.2);
    });
  });
});
