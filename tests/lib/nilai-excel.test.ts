import {
  NILAI_TEMPLATE_HEADERS,
  buildNilaiTemplateRows,
  buildNilaiTemplateFilename,
  parseScoreCell,
  parseNilaiExcelRows,
  findMissingKomponenSlots,
  buildNilaiPartialSavePlan,
  getHumanizedUploadNilaiError,
  chunkArray,
  extractKelasTingkat,
  groupKelasByTingkat,
} from '@/lib/nilai-excel';

describe('nilai-excel.ts', () => {
  describe('NILAI_TEMPLATE_HEADERS', () => {
    it('matches required column order NIS, Nama, Kelas, Nilai 1-5', () => {
      expect(NILAI_TEMPLATE_HEADERS).toEqual([
        'NIS',
        'Nama',
        'Kelas',
        'Nilai 1',
        'Nilai 2',
        'Nilai 3',
        'Nilai 4',
        'Nilai 5',
      ]);
    });
  });

  describe('buildNilaiTemplateRows', () => {
    it('pre-fills NIS, Nama, Kelas with empty Nilai 1-5 and neutralizes formula injection', () => {
      const rows = buildNilaiTemplateRows(
        [
          { nis: '1001', nama: 'Budi Santoso' },
          { nis: '=1002', nama: '+Citra@Test' },
        ],
        'XI TKJ 1'
      );

      expect(rows).toEqual([
        ['1001', 'Budi Santoso', 'XI TKJ 1', '', '', '', '', ''],
        ["'=1002", "'+Citra@Test", 'XI TKJ 1', '', '', '', '', ''],
      ]);
    });

    it('returns 2 sample rows using fallback kelas when siswaList is empty', () => {
      const rows = buildNilaiTemplateRows([], '');
      expect(rows).toHaveLength(2);
      expect(rows[0][2]).toBe('XI TKJ 1');
      expect(rows[0].slice(3)).toEqual(['', '', '', '', '']);
    });

    it('uses per-student kelasNama when provided for multi-class templates', () => {
      const rows = buildNilaiTemplateRows(
        [
          { nis: '1001', nama: 'Ahmad', kelasNama: 'XI TKJ 1' },
          { nis: '2001', nama: '=Budi', kelasNama: '+XI TKJ 2' },
        ],
        'Fallback'
      );

      expect(rows).toEqual([
        ['1001', 'Ahmad', 'XI TKJ 1', '', '', '', '', ''],
        ['2001', "'=Budi", "'+XI TKJ 2", '', '', '', '', ''],
      ]);
    });
  });

  describe('buildNilaiTemplateFilename', () => {
    it('sanitizes kelas and mapel names into filename', () => {
      expect(buildNilaiTemplateFilename('XI TKJ 1', 'Matematika / Wajib')).toBe(
        'Template_Input_Nilai_XI_TKJ_1_Matematika_Wajib.xlsx'
      );
      expect(buildNilaiTemplateFilename('Semua Kelas', 'Matematika')).toBe(
        'Template_Input_Nilai_Semua_Kelas_Matematika.xlsx'
      );
    });

    it('falls back to Template_Input_Nilai.xlsx when names are missing', () => {
      expect(buildNilaiTemplateFilename('', '')).toBe('Template_Input_Nilai.xlsx');
    });
  });

  describe('parseScoreCell', () => {
    it('treats empty string, whitespace, null, and undefined as empty', () => {
      expect(parseScoreCell('')).toEqual({ state: 'empty' });
      expect(parseScoreCell('   ')).toEqual({ state: 'empty' });
      expect(parseScoreCell(null)).toEqual({ state: 'empty' });
      expect(parseScoreCell(undefined)).toEqual({ state: 'empty' });
    });

    it('treats 0 and "0" as valid score 0', () => {
      expect(parseScoreCell(0)).toEqual({ state: 'valid', value: 0 });
      expect(parseScoreCell('0')).toEqual({ state: 'valid', value: 0 });
      expect(parseScoreCell('0.0')).toEqual({ state: 'valid', value: 0 });
    });

    it('parses integer, dot decimal, and Indonesian comma decimal between 0 and 100', () => {
      expect(parseScoreCell('85')).toEqual({ state: 'valid', value: 85 });
      expect(parseScoreCell(85.5)).toEqual({ state: 'valid', value: 85.5 });
      expect(parseScoreCell('87,5')).toEqual({ state: 'valid', value: 87.5 });
      expect(parseScoreCell('100')).toEqual({ state: 'valid', value: 100 });
    });

    it('rejects out-of-range or non-numeric values', () => {
      expect(parseScoreCell('-1').state).toBe('invalid');
      expect(parseScoreCell('100.5').state).toBe('invalid');
      expect(parseScoreCell('abc').state).toBe('invalid');
      expect(parseScoreCell('85a').state).toBe('invalid');
      expect(parseScoreCell('-').state).toBe('invalid');
    });
  });

  describe('parseNilaiExcelRows', () => {
    const siswaList = [
      { id: 's-1', nis: '1001', nama: 'Ahmad' },
      { id: 's-2', nis: '1002', nama: 'Budi' },
    ];

    it('parses partial scores (e.g. only Nilai 5 filled) and leaves Nilai 1-4 untouched', () => {
      const result = parseNilaiExcelRows(
        [
          {
            NIS: '1001',
            Nama: 'Ahmad',
            Kelas: 'XI TKJ 1',
            'Nilai 1': '',
            'Nilai 2': '',
            'Nilai 3': '',
            'Nilai 4': '',
            'Nilai 5': '95',
          },
        ],
        siswaList,
        'XI TKJ 1'
      );

      expect(result.validRows).toHaveLength(1);
      expect(result.validRows[0]).toMatchObject({
        siswaId: 's-1',
        nis: '1001',
        scores: { 5: 95 },
        filledSlots: [5],
        status: 'valid',
      });
      expect(result.usedSlots).toEqual([5]);
    });

    it('supports flexible header casing/variants and ignores completely blank rows', () => {
      const result = parseNilaiExcelRows(
        [
          { nis: '1001', 'Nama Lengkap': 'Ahmad', kelas: 'xi tkj 1', nilai_1: '80', Nilai5: '90' },
          { NIS: '', Nama: '', Kelas: '', 'Nilai 1': '' },
        ],
        siswaList,
        'XI TKJ 1'
      );

      expect(result.rows).toHaveLength(1);
      expect(result.validRows[0].scores).toEqual({ 1: 80, 5: 90 });
      expect(result.usedSlots).toEqual([1, 5]);
    });

    it('marks rows with all empty Nilai 1-5 as skipped', () => {
      const result = parseNilaiExcelRows(
        [{ NIS: '1001', Nama: 'Ahmad', Kelas: 'XI TKJ 1', 'Nilai 1': '', 'Nilai 5': '' }],
        siswaList,
        'XI TKJ 1'
      );

      expect(result.skippedRows).toHaveLength(1);
      expect(result.validRows).toHaveLength(0);
      expect(result.invalidRows).toHaveLength(0);
    });

    it('rejects NIS outside active class', () => {
      const result = parseNilaiExcelRows(
        [{ NIS: '9999', Nama: 'Siswa Luar', Kelas: 'XI TKJ 1', 'Nilai 1': '85' }],
        siswaList,
        'XI TKJ 1'
      );

      expect(result.invalidRows).toHaveLength(1);
      expect(result.invalidRows[0].error).toMatch(/NIS.*tidak ditemukan/i);
    });

    it('rejects cross-class rows when Kelas column mismatches expectedKelasNama', () => {
      const result = parseNilaiExcelRows(
        [{ NIS: '1001', Nama: 'Ahmad', Kelas: 'XII RPL 2', 'Nilai 1': '85' }],
        siswaList,
        'XI TKJ 1'
      );

      expect(result.invalidRows).toHaveLength(1);
      expect(result.invalidRows[0].error).toMatch(/kelas tidak sesuai/i);
    });

    it('rejects duplicate NIS rows in the same file', () => {
      const result = parseNilaiExcelRows(
        [
          { NIS: '1001', Nama: 'Ahmad', Kelas: 'XI TKJ 1', 'Nilai 1': '80' },
          { NIS: '1001', Nama: 'Ahmad', Kelas: 'XI TKJ 1', 'Nilai 2': '85' },
        ],
        siswaList,
        'XI TKJ 1'
      );

      expect(result.validRows).toHaveLength(1);
      expect(result.invalidRows).toHaveLength(1);
      expect(result.invalidRows[0].error).toMatch(/NIS duplikat/i);
    });

    it('rejects row with invalid score and names the offending column', () => {
      const result = parseNilaiExcelRows(
        [{ NIS: '1001', Nama: 'Ahmad', Kelas: 'XI TKJ 1', 'Nilai 3': '120' }],
        siswaList,
        'XI TKJ 1'
      );

      expect(result.invalidRows).toHaveLength(1);
      expect(result.invalidRows[0].error).toContain('Nilai 3');
    });

    it('supports allowMultiClass mode across different classes and validates per-student kelas', () => {
      const multiSiswa = [
        { id: 's-1', nis: '1001', nama: 'Ahmad', kelasNama: 'XI TKJ 1' },
        { id: 's-2', nis: '2001', nama: 'Citra', kelasNama: 'XI TKJ 2' },
      ];

      const result = parseNilaiExcelRows(
        [
          { NIS: '1001', Nama: 'Ahmad', Kelas: 'XI TKJ 1', 'Nilai 5': '90' },
          { NIS: '2001', Nama: 'Citra', Kelas: 'XI TKJ 2', 'Nilai 5': '95' },
          { NIS: '1002', Nama: 'Unknown', Kelas: 'XI TKJ 1', 'Nilai 5': '80' },
        ],
        multiSiswa,
        '',
        { allowMultiClass: true, scopeLabel: 'Semua Kelas XI' }
      );

      expect(result.validRows).toHaveLength(2);
      expect(result.validRows[0].siswaKelas).toBe('XI TKJ 1');
      expect(result.validRows[1].siswaKelas).toBe('XI TKJ 2');
      expect(result.invalidRows).toHaveLength(1);
      expect(result.invalidRows[0].error).toMatch(/Semua Kelas XI/i);

      const mismatchResult = parseNilaiExcelRows(
        [{ NIS: '1001', Nama: 'Ahmad', Kelas: 'XI TKJ 2', 'Nilai 5': '90' }],
        multiSiswa,
        '',
        { allowMultiClass: true }
      );
      expect(mismatchResult.invalidRows).toHaveLength(1);
      expect(mismatchResult.invalidRows[0].error).toMatch(/kelas tidak sesuai/i);
    });
  });

  describe('findMissingKomponenSlots', () => {
    it('returns slots used in Excel that are missing from komponenList', () => {
      const missing = findMissingKomponenSlots([2, 5], [
        { urutan: 1 },
        { urutan: 2 },
        { urutan: 3 },
      ]);
      expect(missing).toEqual([5]);
    });
  });

  describe('buildNilaiPartialSavePlan', () => {
    const komponenList = [
      { id: 'k-1', urutan: 1 },
      { id: 'k-2', urutan: 2 },
      { id: 'k-3', urutan: 3 },
      { id: 'k-4', urutan: 4 },
      { id: 'k-5', urutan: 5 },
    ];

    it('inserts ONLY Nilai 5 and does NOT touch existing Nilai 1-4 in DB', () => {
      const plan = buildNilaiPartialSavePlan({
        validRows: [
          {
            rowNumber: 2,
            nis: '1001',
            nama: 'Ahmad',
            kelas: 'XI TKJ 1',
            siswaId: 's-1',
            siswaNama: 'Ahmad',
            scores: { 5: 95 },
            filledSlots: [5],
            status: 'valid',
          },
        ],
        komponenList,
        existingNilaiRecords: [
          { id: 'n-1', siswa_id: 's-1', komponen_nilai_id: 'k-1', nilai: 80, deleted_at: null },
          { id: 'n-2', siswa_id: 's-1', komponen_nilai_id: 'k-2', nilai: 85, deleted_at: null },
          { id: 'n-3', siswa_id: 's-1', komponen_nilai_id: 'k-3', nilai: 90, deleted_at: null },
          { id: 'n-4', siswa_id: 's-1', komponen_nilai_id: 'k-4', nilai: 88, deleted_at: null },
        ],
        existingNilaiAkhirRecords: [],
        semesterId: 'sem-1',
        mapelId: 'mapel-1',
        guruId: 'guru-1',
        timestamp: '2026-12-16T00:00:00.000Z',
      });

      expect(plan.nilaiToInsert).toEqual([
        {
          siswa_id: 's-1',
          komponen_nilai_id: 'k-5',
          semester_id: 'sem-1',
          nilai: 95,
          created_at: '2026-12-16T00:00:00.000Z',
          updated_at: '2026-12-16T00:00:00.000Z',
        },
      ]);
      expect(plan.nilaiToUpdate).toEqual([]);
      expect(plan.nilaiAkhirToInsert).toEqual([
        {
          siswa_id: 's-1',
          mapel_id: 'mapel-1',
          guru_id: 'guru-1',
          semester_id: 'sem-1',
          rata_rata: 87.6,
          nilai_akhir: 87.6,
          created_at: '2026-12-16T00:00:00.000Z',
          updated_at: '2026-12-16T00:00:00.000Z',
        },
      ]);
      expect(plan.updatedStudentsCount).toBe(1);
      expect(plan.updatedCellsCount).toBe(1);
    });

    it('updates ONLY existing Nilai 5 without touching Nilai 1-4 and preserves manual nilai_akhir override', () => {
      const plan = buildNilaiPartialSavePlan({
        validRows: [
          {
            rowNumber: 2,
            nis: '1001',
            nama: 'Ahmad',
            kelas: 'XI TKJ 1',
            siswaId: 's-1',
            siswaNama: 'Ahmad',
            scores: { 5: 95 },
            filledSlots: [5],
            status: 'valid',
          },
        ],
        komponenList,
        existingNilaiRecords: [
          { id: 'n-1', siswa_id: 's-1', komponen_nilai_id: 'k-1', nilai: 80, deleted_at: null },
          { id: 'n-2', siswa_id: 's-1', komponen_nilai_id: 'k-2', nilai: 85, deleted_at: null },
          { id: 'n-3', siswa_id: 's-1', komponen_nilai_id: 'k-3', nilai: 90, deleted_at: null },
          { id: 'n-4', siswa_id: 's-1', komponen_nilai_id: 'k-4', nilai: 88, deleted_at: null },
          { id: 'n-5', siswa_id: 's-1', komponen_nilai_id: 'k-5', nilai: 70, deleted_at: null },
        ],
        existingNilaiAkhirRecords: [
          { id: 'na-1', siswa_id: 's-1', rata_rata: 85.8, nilai_akhir: 90, deleted_at: null },
        ],
        semesterId: 'sem-1',
        mapelId: 'mapel-1',
        guruId: 'guru-1',
        timestamp: '2026-12-16T00:00:00.000Z',
      });

      expect(plan.nilaiToInsert).toEqual([]);
      expect(plan.nilaiToUpdate).toEqual([
        {
          id: 'n-5',
          nilai: 95,
          deleted_at: null,
          updated_at: '2026-12-16T00:00:00.000Z',
        },
      ]);
      expect(plan.nilaiAkhirToUpdate).toEqual([
        {
          id: 'na-1',
          guru_id: 'guru-1',
          rata_rata: 87.6,
          nilai_akhir: 90,
          deleted_at: null,
          updated_at: '2026-12-16T00:00:00.000Z',
        },
      ]);
    });

    it('updates auto-synced nilai_akhir when it previously matched rata_rata', () => {
      const plan = buildNilaiPartialSavePlan({
        validRows: [
          {
            rowNumber: 2,
            nis: '1001',
            nama: 'Ahmad',
            kelas: 'XI TKJ 1',
            siswaId: 's-1',
            siswaNama: 'Ahmad',
            scores: { 5: 95 },
            filledSlots: [5],
            status: 'valid',
          },
        ],
        komponenList,
        existingNilaiRecords: [
          { id: 'n-1', siswa_id: 's-1', komponen_nilai_id: 'k-1', nilai: 80, deleted_at: null },
          { id: 'n-2', siswa_id: 's-1', komponen_nilai_id: 'k-2', nilai: 85, deleted_at: null },
          { id: 'n-3', siswa_id: 's-1', komponen_nilai_id: 'k-3', nilai: 90, deleted_at: null },
          { id: 'n-4', siswa_id: 's-1', komponen_nilai_id: 'k-4', nilai: 88, deleted_at: null },
        ],
        existingNilaiAkhirRecords: [
          { id: 'na-1', siswa_id: 's-1', rata_rata: 85.8, nilai_akhir: 85.8, deleted_at: null },
        ],
        semesterId: 'sem-1',
        mapelId: 'mapel-1',
        guruId: 'guru-1',
        timestamp: '2026-12-16T00:00:00.000Z',
      });

      expect(plan.nilaiAkhirToUpdate[0]).toMatchObject({
        id: 'na-1',
        rata_rata: 87.6,
        nilai_akhir: 87.6,
      });
    });

    it('revives soft-deleted nilai row and prefers active row if both exist', () => {
      const plan = buildNilaiPartialSavePlan({
        validRows: [
          {
            rowNumber: 2,
            nis: '1001',
            nama: 'Ahmad',
            kelas: 'XI TKJ 1',
            siswaId: 's-1',
            siswaNama: 'Ahmad',
            scores: { 1: 88, 2: 92 },
            filledSlots: [1, 2],
            status: 'valid',
          },
        ],
        komponenList,
        existingNilaiRecords: [
          { id: 'n-1-del', siswa_id: 's-1', komponen_nilai_id: 'k-1', nilai: 50, deleted_at: '2026-01-01T00:00:00Z' },
          { id: 'n-2-del', siswa_id: 's-1', komponen_nilai_id: 'k-2', nilai: 40, deleted_at: '2026-01-01T00:00:00Z' },
          { id: 'n-2-act', siswa_id: 's-1', komponen_nilai_id: 'k-2', nilai: 75, deleted_at: null },
        ],
        existingNilaiAkhirRecords: [],
        semesterId: 'sem-1',
        mapelId: 'mapel-1',
        guruId: 'guru-1',
        timestamp: '2026-12-16T00:00:00.000Z',
      });

      expect(plan.nilaiToUpdate).toEqual([
        { id: 'n-1-del', nilai: 88, deleted_at: null, updated_at: '2026-12-16T00:00:00.000Z' },
        { id: 'n-2-act', nilai: 92, deleted_at: null, updated_at: '2026-12-16T00:00:00.000Z' },
      ]);
    });

    it('saves score 0 properly and computes rata_rata = 0', () => {
      const plan = buildNilaiPartialSavePlan({
        validRows: [
          {
            rowNumber: 2,
            nis: '1001',
            nama: 'Ahmad',
            kelas: 'XI TKJ 1',
            siswaId: 's-1',
            siswaNama: 'Ahmad',
            scores: { 1: 0 },
            filledSlots: [1],
            status: 'valid',
          },
        ],
        komponenList,
        existingNilaiRecords: [],
        existingNilaiAkhirRecords: [],
        semesterId: 'sem-1',
        mapelId: 'mapel-1',
        guruId: 'guru-1',
        timestamp: '2026-12-16T00:00:00.000Z',
      });

      expect(plan.nilaiToInsert).toHaveLength(1);
      expect(plan.nilaiToInsert[0].nilai).toBe(0);
      expect(plan.nilaiAkhirToInsert[0]).toMatchObject({
        rata_rata: 0,
        nilai_akhir: 0,
      });
    });
  });

  describe('getHumanizedUploadNilaiError', () => {
    it('maps RLS error to user-friendly authorization message', () => {
      expect(
        getHumanizedUploadNilaiError(new Error('new row violates row-level security policy'))
      ).toBe('Anda tidak memiliki wewenang untuk mengubah nilai pada mata pelajaran ini.');
    });
  });

  describe('chunkArray', () => {
    it('splits arrays into chunks of requested size and handles empty arrays', () => {
      expect(chunkArray([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
      expect(chunkArray([], 100)).toEqual([]);
    });
  });

  describe('extractKelasTingkat & groupKelasByTingkat', () => {
    it('extracts Roman and numeric grade prefixes cleanly', () => {
      expect(extractKelasTingkat('X TKJ 1')).toBe('X');
      expect(extractKelasTingkat('XI RPL 2')).toBe('XI');
      expect(extractKelasTingkat('XII MM 1')).toBe('XII');
      expect(extractKelasTingkat('Kelas XI TKJ 1')).toBe('XI');
      expect(extractKelasTingkat('7A')).toBe('7');
      expect(extractKelasTingkat('10 RPL 1')).toBe('10');
    });

    it('groups and sorts classes by grade level', () => {
      const grouped = groupKelasByTingkat([
        { id: 'k-3', nama: 'XI TKJ 2' },
        { id: 'k-1', nama: 'X TKJ 1' },
        { id: 'k-5', nama: 'XII TKJ 1' },
        { id: 'k-4', nama: 'XI TKJ 1' },
        { id: 'k-2', nama: 'X RPL 1' },
      ]);

      expect(grouped).toEqual([
        {
          tingkat: 'X',
          label: 'Semua Kelas X',
          kelasList: [
            { id: 'k-2', nama: 'X RPL 1' },
            { id: 'k-1', nama: 'X TKJ 1' },
          ],
        },
        {
          tingkat: 'XI',
          label: 'Semua Kelas XI',
          kelasList: [
            { id: 'k-4', nama: 'XI TKJ 1' },
            { id: 'k-3', nama: 'XI TKJ 2' },
          ],
        },
        {
          tingkat: 'XII',
          label: 'Semua Kelas XII',
          kelasList: [{ id: 'k-5', nama: 'XII TKJ 1' }],
        },
      ]);
    });
  });
});
