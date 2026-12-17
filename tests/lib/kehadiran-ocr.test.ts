import {
  normalizeNis,
  validateOcrImagePayload,
  buildGeminiOcrRequestPayload,
  parseGeminiOcrResponse,
  parseTesseractOcrResult,
  matchOcrRowsToSiswa,
  buildCountsMapFromPreview,
  MAX_OCR_IMAGE_BYTES,
  type OcrExtractedRow,
  type OcrMatchedRow,
} from '@/lib/kehadiran-ocr';
import type { KehadiranCounts } from '@/lib/kehadiran-keseluruhan';
import type { Siswa } from '@/lib/types';

describe('kehadiran-ocr helpers', () => {
  const siswaList: Siswa[] = [
    { id: 's-1', nama: 'ADITIA MAULANA PRATAMA', nis: '252610008', nisn: '0091', kelas_id: 'k-1', semester_id: 'sem-1' },
    { id: 's-2', nama: 'AHMAD FAUZAN', nis: '252610016', nisn: '0092', kelas_id: 'k-1', semester_id: 'sem-1' },
    { id: 's-3', nama: 'ALPA AULIA', nis: '2526-10031', nisn: null, kelas_id: 'k-1', semester_id: 'sem-1' },
  ];

  describe('normalizeNis', () => {
    it('trims whitespace, strips non-alphanumeric separators, and uppercases', () => {
      expect(normalizeNis(' 252610008 ')).toBe('252610008');
      expect(normalizeNis('2526-100.31')).toBe('252610031');
      expect(normalizeNis('ab 12-34')).toBe('AB1234');
      expect(normalizeNis('')).toBe('');
    });
  });

  describe('validateOcrImagePayload', () => {
    const validBase64 = Buffer.from('fake-jpeg-bytes').toString('base64');

    it('accepts valid JPEG, PNG, and WebP base64 payloads with or without data URL prefix', () => {
      expect(validateOcrImagePayload(validBase64, 'image/jpeg')).toEqual({
        ok: true,
        base64: validBase64,
        mimeType: 'image/jpeg',
      });

      expect(
        validateOcrImagePayload(`data:image/png;base64,${validBase64}`, 'image/png')
      ).toEqual({
        ok: true,
        base64: validBase64,
        mimeType: 'image/png',
      });

      expect(validateOcrImagePayload(validBase64, 'image/webp')).toEqual({
        ok: true,
        base64: validBase64,
        mimeType: 'image/webp',
      });
    });

    it('rejects unsupported MIME types, empty data, and oversized images (>5MB)', () => {
      expect(validateOcrImagePayload(validBase64, 'image/gif')).toEqual({
        ok: false,
        error: expect.stringMatching(/Format gambar/i),
      });

      expect(validateOcrImagePayload('   ', 'image/jpeg')).toEqual({
        ok: false,
        error: expect.stringMatching(/Gambar kosong/i),
      });

      const oversizedLength = Math.ceil(((MAX_OCR_IMAGE_BYTES + 1024) * 4) / 3);
      const oversizedBase64 = 'A'.repeat(oversizedLength);
      expect(validateOcrImagePayload(oversizedBase64, 'image/jpeg')).toEqual({
        ok: false,
        error: expect.stringMatching(/Ukuran gambar/i),
      });
    });
  });

  describe('buildGeminiOcrRequestPayload', () => {
    it('builds structured Gemini Vision payload focusing only on JUMLAH S, I, A columns', () => {
      const payload = buildGeminiOcrRequestPayload({
        imageBase64: 'YWJj',
        mimeType: 'image/jpeg',
        siswaList,
        bulan: 7,
        tahun: 2026,
      });

      const parts = payload.contents[0].parts;
      expect(parts[0]).toEqual({
        inline_data: {
          mime_type: 'image/jpeg',
          data: 'YWJj',
        },
      });
      const promptText = parts[1].text;
      expect(promptText).toContain('252610008');
      expect(promptText).toContain('ADITIA MAULANA PRATAMA');
      expect(promptText).toMatch(/JUMLAH/i);
      expect(promptText).toMatch(/S, I, A/);
      expect(promptText).toMatch(/Abaikan kolom H/i);

      expect(payload.generationConfig.temperature).toBe(0);
      expect(payload.generationConfig.responseMimeType).toBe('application/json');
      expect(payload.generationConfig.responseSchema).toBeDefined();
    });
  });

  describe('parseGeminiOcrResponse', () => {
    it('parses JSON text including markdown fences and sanitizes counts 0..31', () => {
      const geminiRes = {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: [
                    '```json',
                    JSON.stringify({
                      rows: [
                        { nis: '252610008', nama: 'ADITIA MAULANA PRATAMA', sakit: 0, izin: 1, alpa: 0 },
                        { nis: '252610016', nama: 'AHMAD FAUZAN', sakit: -2, izin: 99, alpa: '3.8' },
                        { nis: '   ', nama: 'NO NIS', sakit: 1, izin: 0, alpa: 0 },
                      ],
                    }),
                    '```',
                  ].join('\n'),
                },
              ],
            },
          },
        ],
      };

      const rows = parseGeminiOcrResponse(geminiRes);
      expect(rows).toEqual([
        { nis: '252610008', nama: 'ADITIA MAULANA PRATAMA', sakit: 0, izin: 1, alpa: 0 },
        { nis: '252610016', nama: 'AHMAD FAUZAN', sakit: 0, izin: 31, alpa: 3 },
      ]);
    });

    it('throws a clear error on malformed Gemini response', () => {
      expect(() => parseGeminiOcrResponse({ candidates: [] })).toThrow(/Respons OCR/i);
      expect(() =>
        parseGeminiOcrResponse({
          candidates: [{ content: { parts: [{ text: 'not-valid-json' }] } }],
        })
      ).toThrow(/Format hasil OCR/i);
    });
  });

  describe('parseTesseractOcrResult', () => {
    it('extracts S, I, A counts aligned with NIS row coordinates from Tesseract TSV', () => {
      const header = 'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
      const tsvRows = [
        header,
        // Column headers for H, S, I, A on the right side
        '5\t1\t1\t1\t1\t1\t1500\t100\t20\t20\t95\tH',
        '5\t1\t1\t1\t1\t2\t1560\t100\t20\t20\t95\tS',
        '5\t1\t1\t1\t1\t3\t1620\t100\t20\t20\t95\tI',
        '5\t1\t1\t1\t1\t4\t1680\t100\t20\t20\t95\tA',
        // Row 1: NIS 252610008 at y=200, I=1 at x=1622, y=202
        '5\t1\t2\t1\t1\t1\t40\t200\t110\t22\t94\t252610008',
        '5\t1\t2\t1\t1\t2\t1622\t202\t18\t20\t88\t1',
        // Row 2: NIS 252610016 at y=240, S=2 at x=1562, A=1 at x=1682
        '5\t1\t2\t1\t2\t1\t42\t240\t110\t22\t94\t252610016',
        '5\t1\t2\t1\t2\t2\t1562\t242\t18\t20\t85\t2',
        '5\t1\t2\t1\t2\t3\t1682\t241\t18\t20\t86\t1',
      ].join('\n');

      const rows = parseTesseractOcrResult({
        tsv: tsvRows,
        text: '',
        siswaList,
      });

      expect(rows).toEqual([
        { nis: '252610008', nama: 'ADITIA MAULANA PRATAMA', sakit: 0, izin: 1, alpa: 0 },
        { nis: '252610016', nama: 'AHMAD FAUZAN', sakit: 2, izin: 0, alpa: 1 },
      ]);
    });

    it('falls back to plain text line parsing when TSV has no header coordinates', () => {
      const text = [
        '252610008 ADITIA MAULANA PRATAMA 0 1 0',
        '252610016 AHMAD FAUZAN 2 1 3',
      ].join('\n');

      const rows = parseTesseractOcrResult({
        tsv: '',
        text,
        siswaList,
      });

      expect(rows).toEqual([
        { nis: '252610008', nama: 'ADITIA MAULANA PRATAMA', sakit: 0, izin: 1, alpa: 0 },
        { nis: '252610016', nama: 'AHMAD FAUZAN', sakit: 2, izin: 1, alpa: 3 },
      ]);
    });
  });

  describe('matchOcrRowsToSiswa and buildCountsMapFromPreview', () => {
    it('matches by normalized NIS, collects unmatched NIS rows, marks missing students, and preserves existing dispen', () => {
      const extractedRows: OcrExtractedRow[] = [
        { nis: '252610008', nama: 'ADITIA', sakit: 1, izin: 2, alpa: 0 },
        { nis: '252610031', nama: 'ALPA AULIA', sakit: 0, izin: 0, alpa: 4 },
        { nis: '999999999', nama: 'SISWA LUAR', sakit: 2, izin: 1, alpa: 1 },
      ];

      const existingCountsMap: Record<string, KehadiranCounts> = {
        's-1': { sakit: 0, izin: 0, alpa: 0, dispen: 3 },
        's-2': { sakit: 1, izin: 0, alpa: 0, dispen: 2 },
        's-3': { sakit: 0, izin: 0, alpa: 0, dispen: 1 },
      };

      const result = matchOcrRowsToSiswa({
        extractedRows,
        siswaList,
        existingCountsMap,
      });

      expect(result.matchedCount).toBe(2);
      expect(result.missingCount).toBe(1);
      expect(result.unmatchedRows).toEqual([
        { nis: '999999999', nama: 'SISWA LUAR', sakit: 2, izin: 1, alpa: 1 },
      ]);

      expect(result.matchedRows).toEqual<OcrMatchedRow[]>([
        {
          siswa: siswaList[0],
          sakit: 1,
          izin: 2,
          alpa: 0,
          dispen: 3,
          matchStatus: 'matched',
          ocrNis: '252610008',
        },
        {
          siswa: siswaList[1],
          sakit: 0,
          izin: 0,
          alpa: 0,
          dispen: 2,
          matchStatus: 'not_found',
          ocrNis: null,
        },
        {
          siswa: siswaList[2],
          sakit: 0,
          izin: 0,
          alpa: 4,
          dispen: 1,
          matchStatus: 'matched',
          ocrNis: '252610031',
        },
      ]);

      expect(buildCountsMapFromPreview(result.matchedRows)).toEqual({
        's-1': { sakit: 1, izin: 2, alpa: 0, dispen: 3 },
        's-2': { sakit: 0, izin: 0, alpa: 0, dispen: 2 },
        's-3': { sakit: 0, izin: 0, alpa: 4, dispen: 1 },
      });
    });

    it('detects S/I/A columns in Tesseract TSV even when header I is misread as 1 or |', () => {
      const tsv = [
        'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
        '5\t1\t1\t1\t1\t1\t500\t10\t20\t20\t95\tS',
        '5\t1\t1\t1\t1\t2\t550\t10\t20\t20\t95\t1',
        '5\t1\t1\t1\t1\t3\t600\t10\t20\t20\t95\tA',
        '5\t1\t1\t2\t1\t1\t50\t100\t80\t20\t95\t252610008',
        '5\t1\t1\t2\t1\t2\t500\t100\t20\t20\t95\t2',
        '5\t1\t1\t2\t1\t3\t550\t100\t20\t20\t95\t3',
        '5\t1\t1\t2\t1\t4\t600\t100\t20\t20\t95\t1',
      ].join('\n');

      expect(parseTesseractOcrResult({ tsv, siswaList })).toEqual([
        {
          nis: '252610008',
          nama: 'ADITIA MAULANA PRATAMA',
          sakit: 2,
          izin: 3,
          alpa: 1,
        },
      ]);
    });
  });
});
