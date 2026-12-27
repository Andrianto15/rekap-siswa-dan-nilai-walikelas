import {
  DEFAULT_KONFIGURASI_PENILAIAN,
  DEFAULT_TUGAS_TOGGLE_KOMPONEN,
  buildInitialScoresMapForMode,
  calculateStudentScore,
  getMissingDefaultToggleKomponen,
  isTugasSlot,
  isUjianSlot,
  normalizeKonfigurasiPenilaian,
  resolveTargetGuruId,
  validateKonfigurasiPenilaian,
} from '@/lib/penilaian-config';

describe('penilaian-config.ts', () => {
  describe('slot classification', () => {
    it('classifies slots 1-3 as tugas and 4-5 as ujian', () => {
      expect([1, 2, 3].every(isTugasSlot)).toBe(true);
      expect([4, 5].some(isTugasSlot)).toBe(false);
      expect([4, 5].every(isUjianSlot)).toBe(true);
      expect([1, 2, 3].some(isUjianSlot)).toBe(false);
    });
  });

  describe('normalizeKonfigurasiPenilaian', () => {
    it('falls back to defaults when config is null or invalid', () => {
      expect(normalizeKonfigurasiPenilaian(null)).toEqual(DEFAULT_KONFIGURASI_PENILAIAN);
      expect(
        normalizeKonfigurasiPenilaian({
          mekanisme_input: 'invalid' as never,
          mode_nilai_akhir: 'invalid' as never,
          bobot_tugas: 70,
          bobot_ujian: 20, // sum != 100
        })
      ).toEqual(DEFAULT_KONFIGURASI_PENILAIAN);
    });

    it('preserves valid custom configuration', () => {
      expect(
        normalizeKonfigurasiPenilaian({
          mekanisme_input: 'tugas_toggle',
          mode_nilai_akhir: 'berbobot',
          bobot_tugas: 70,
          bobot_ujian: 30,
        })
      ).toEqual({
        mekanisme_input: 'tugas_toggle',
        mode_nilai_akhir: 'berbobot',
        bobot_tugas: 70,
        bobot_ujian: 30,
      });
    });
  });

  describe('validateKonfigurasiPenilaian', () => {
    it('accepts valid rata_rata and berbobot configs', () => {
      expect(
        validateKonfigurasiPenilaian({
          mekanisme_input: 'manual',
          mode_nilai_akhir: 'rata_rata',
        }).valid
      ).toBe(true);

      expect(
        validateKonfigurasiPenilaian({
          mekanisme_input: 'tugas_toggle',
          mode_nilai_akhir: 'berbobot',
          bobot_tugas: 80,
          bobot_ujian: 20,
        }).valid
      ).toBe(true);
    });

    it('rejects berbobot config when sum != 100 or non-integer', () => {
      const sumErr = validateKonfigurasiPenilaian({
        mekanisme_input: 'tugas_toggle',
        mode_nilai_akhir: 'berbobot',
        bobot_tugas: 80,
        bobot_ujian: 30,
      });
      expect(sumErr.valid).toBe(false);
      expect(sumErr.error).toMatch(/100%/);

      const floatErr = validateKonfigurasiPenilaian({
        mekanisme_input: 'tugas_toggle',
        mode_nilai_akhir: 'berbobot',
        bobot_tugas: 79.5,
        bobot_ujian: 20.5,
      });
      expect(floatErr.valid).toBe(false);
    });
  });

  describe('calculateStudentScore', () => {
    const komponen = [
      { id: 'c1', urutan: 1 },
      { id: 'c2', urutan: 2 },
      { id: 'c3', urutan: 3 },
      { id: 'c4', urutan: 4 },
      { id: 'c5', urutan: 5 },
    ];

    it('computes pure average in rata_rata mode', () => {
      const score = calculateStudentScore({
        komponenList: komponen,
        studentScores: { c1: 100, c2: 0, c3: 100, c4: 80, c5: 70 },
        config: { mode_nilai_akhir: 'rata_rata' },
      });
      expect(score).toBe(70); // (100+0+100+80+70)/5 = 70
    });

    it('computes weighted score 80% tugas + 20% UTS/UAS', () => {
      // Tugas avg = (100 + 100 + 0)/3 = 66.6667 -> 80% = 53.3333
      // Ujian avg = (80 + 90)/2 = 85 -> 20% = 17
      // Total = 70.3333 -> 70.3
      const score = calculateStudentScore({
        komponenList: komponen,
        studentScores: { c1: 100, c2: 100, c3: 0, c4: 80, c5: 90 },
        config: {
          mode_nilai_akhir: 'berbobot',
          bobot_tugas: 80,
          bobot_ujian: 20,
        },
      });
      expect(score).toBe(70.3);
    });

    it('averages only filled ujian slots when UAS is not entered yet', () => {
      // Tugas avg = 100 -> 80% = 80
      // Ujian avg = 75 (hanya UTS) -> 20% = 15
      // Total = 95
      const score = calculateStudentScore({
        komponenList: komponen,
        studentScores: { c1: 100, c2: 100, c3: 100, c4: 75, c5: '' },
        config: {
          mode_nilai_akhir: 'berbobot',
          bobot_tugas: 80,
          bobot_ujian: 20,
        },
      });
      expect(score).toBe(95);
    });

    it('treats missing ujian as 0 contribution when only tugas exist', () => {
      // Tugas avg = 100 -> 80% = 80, ujian = 0 -> total = 80
      const score = calculateStudentScore({
        komponenList: komponen,
        studentScores: { c1: 100, c2: 100, c3: 100 },
        config: {
          mode_nilai_akhir: 'berbobot',
          bobot_tugas: 80,
          bobot_ujian: 20,
        },
      });
      expect(score).toBe(80);
    });

    it('returns 0 when no numeric scores are filled', () => {
      expect(
        calculateStudentScore({
          komponenList: komponen,
          studentScores: {},
          config: { mode_nilai_akhir: 'berbobot', bobot_tugas: 80, bobot_ujian: 20 },
        })
      ).toBe(0);
    });

    it('supports custom weights (e.g. 70% tugas / 30% ujian)', () => {
      const score = calculateStudentScore({
        komponenList: komponen,
        studentScores: { c1: 100, c2: 100, c3: 100, c4: 50, c5: 50 },
        config: { mode_nilai_akhir: 'berbobot', bobot_tugas: 70, bobot_ujian: 30 },
      });
      expect(score).toBe(85); // 70 + 15 = 85
    });
  });

  describe('buildInitialScoresMapForMode', () => {
    const siswa = [{ id: 's1' }, { id: 's2' }];
    const komponen = [
      { id: 'c1', urutan: 1 },
      { id: 'c2', urutan: 2 },
      { id: 'c3', urutan: 3 },
      { id: 'c4', urutan: 4 },
      { id: 'c5', urutan: 5 },
    ];

    it('defaults missing tugas slots (1-3) to 100 and keeps existing 0 in tugas_toggle mode', () => {
      const map = buildInitialScoresMapForMode({
        siswaList: siswa,
        komponenList: komponen,
        existingNilai: [
          { siswa_id: 's1', komponen_nilai_id: 'c2', nilai: 0 },
          { siswa_id: 's1', komponen_nilai_id: 'c4', nilai: 85 },
        ],
        config: { mekanisme_input: 'tugas_toggle' },
      });

      expect(map.s1).toEqual({
        c1: 100,
        c2: 0,
        c3: 100,
        c4: 85,
      });
      expect(map.s2).toEqual({
        c1: 100,
        c2: 100,
        c3: 100,
      });
    });

    it('does not auto-fill defaults in manual mode', () => {
      const map = buildInitialScoresMapForMode({
        siswaList: siswa,
        komponenList: komponen,
        existingNilai: [{ siswa_id: 's1', komponen_nilai_id: 'c4', nilai: 85 }],
        config: { mekanisme_input: 'manual' },
      });

      expect(map.s1).toEqual({ c4: 85 });
      expect(map.s2).toEqual({});
    });
  });

  describe('getMissingDefaultToggleKomponen', () => {
    it('returns missing default slots out of 1-5', () => {
      expect(getMissingDefaultToggleKomponen([])).toEqual(DEFAULT_TUGAS_TOGGLE_KOMPONEN);
      expect(
        getMissingDefaultToggleKomponen([{ urutan: 1 }, { urutan: 4 }]).map((s) => s.urutan)
      ).toEqual([2, 3, 5]);
    });
  });

  describe('resolveTargetGuruId', () => {
    it('always returns currentUserId for non-admin', () => {
      expect(
        resolveTargetGuruId({
          isAdmin: false,
          currentUserId: 'guru-self',
          guruMapelGuruId: 'guru-mapel',
          guruKelasGuruId: 'wali-kelas',
          komponenGuruId: 'guru-komp',
        })
      ).toBe('guru-self');
    });

    it('prioritizes guru_mapel > guru_kelas > komponen > admin for admin user', () => {
      expect(
        resolveTargetGuruId({
          isAdmin: true,
          currentUserId: 'admin-1',
          guruMapelGuruId: 'gm-1',
          guruKelasGuruId: 'gk-1',
          komponenGuruId: 'komp-1',
        })
      ).toBe('gm-1');

      expect(
        resolveTargetGuruId({
          isAdmin: true,
          currentUserId: 'admin-1',
          guruMapelGuruId: null,
          guruKelasGuruId: 'gk-1',
          komponenGuruId: 'komp-1',
        })
      ).toBe('gk-1');

      expect(
        resolveTargetGuruId({
          isAdmin: true,
          currentUserId: 'admin-1',
          guruMapelGuruId: null,
          guruKelasGuruId: null,
          komponenGuruId: 'komp-1',
        })
      ).toBe('komp-1');

      expect(
        resolveTargetGuruId({
          isAdmin: true,
          currentUserId: 'admin-1',
          guruMapelGuruId: null,
          guruKelasGuruId: null,
          komponenGuruId: null,
        })
      ).toBe('admin-1');
    });
  });
});
