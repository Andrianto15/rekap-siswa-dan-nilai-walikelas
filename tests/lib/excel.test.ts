import {
  downloadExcelTemplate,
  exportMultiSheetToExcel,
  exportToExcel,
  parseExcelFile,
  sanitizeExcelExportValue,
  sanitizeSheetName,
} from '@/lib/excel';
import ExcelJS from 'exceljs';

describe('excel.ts', () => {
  let appendChildSpy: jest.SpyInstance;
  let removeChildSpy: jest.SpyInstance;

  beforeEach(() => {
    appendChildSpy = jest.spyOn(document.body, 'appendChild');
    removeChildSpy = jest.spyOn(document.body, 'removeChild');
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('downloadExcelTemplate', () => {
    it('should generate an Excel template and trigger download with proper filename', async () => {
      const filename = 'Template_Siswa';
      const headers = ['NISN', 'Nama Siswa', 'Jenis Kelamin'];
      const sampleRows = [['1234567890', 'Budi Santoso', 'L']];

      await downloadExcelTemplate(filename, headers, sampleRows);

      expect(appendChildSpy).toHaveBeenCalledTimes(1);
      const anchor = appendChildSpy.mock.calls[0][0] as HTMLAnchorElement;
      expect(anchor.tagName.toLowerCase()).toBe('a');
      expect(anchor.download).toBe('Template_Siswa.xlsx');
      expect(removeChildSpy).toHaveBeenCalledTimes(1);
    });

    it('should preserve .xlsx extension if filename already contains it', async () => {
      await downloadExcelTemplate('Template.xlsx', ['Header1'], []);
      const anchor = appendChildSpy.mock.calls[0][0] as HTMLAnchorElement;
      expect(anchor.download).toBe('Template.xlsx');
    });
  });

  describe('exportToExcel', () => {
    it('should export array of JSON objects to Excel', async () => {
      const data = [
        { nisn: '123', nama: 'Budi', nilai: 90 },
        { nisn: '124', nama: 'Siti', nilai: 95 },
      ];

      await exportToExcel('Rekap_Nilai', 'Nilai', data);

      expect(appendChildSpy).toHaveBeenCalledTimes(1);
      const anchor = appendChildSpy.mock.calls[0][0] as HTMLAnchorElement;
      expect(anchor.download).toBe('Rekap_Nilai.xlsx');
    });

    it('should export array of arrays (AOA) with headers to Excel', async () => {
      const data = [
        ['123', 'Budi', 90],
        ['124', 'Siti', 95],
      ];
      const headers = ['NISN', 'Nama', 'Nilai'];

      await exportToExcel('Rekap_AOA.xlsx', '', data, headers);

      const anchor = appendChildSpy.mock.calls[0][0] as HTMLAnchorElement;
      expect(anchor.download).toBe('Rekap_AOA.xlsx');
    });
  });

  describe('parseExcelFile', () => {
    it('should parse an Excel file and resolve with JSON data', async () => {
      // Create a small xlsx workbook in-memory
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Sheet1');
      ws.addRows([
        ['NISN', 'Nama'],
        ['001', 'Ani'],
        ['002', 'Budi'],
      ]);
      const buffer = await wb.xlsx.writeBuffer();

      const file = new File([buffer], 'test.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });

      const result = await parseExcelFile<{ NISN: string; Nama: string }>(file);
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ NISN: '001', Nama: 'Ani' });
      expect(result[1]).toEqual({ NISN: '002', Nama: 'Budi' });
    });

    it('should reject with error when file reading or parsing fails', async () => {
      // Mock FileReader to trigger error
      const originalFileReader = window.FileReader;
      class MockErrorFileReader {
        onerror: ((err: unknown) => void) | null = null;
        readAsArrayBuffer() {
          setTimeout(() => {
            if (this.onerror) {
              this.onerror(new Error('Read failed'));
            }
          }, 0);
        }
      }
      window.FileReader = MockErrorFileReader as unknown as typeof FileReader;

      const file = new File(['invalid'], 'test.xlsx');
      await expect(parseExcelFile(file)).rejects.toBeDefined();

      window.FileReader = originalFileReader;
    });

    it('should reject file exceeding maximum size (2MB) (SEC-06)', async () => {
      // Create a mock file with size > 2MB (e.g. 2.5MB)
      const oversizedBlob = new Blob([new Uint8Array(2.5 * 1024 * 1024)]);
      const file = new File([oversizedBlob], 'oversized.xlsx');

      await expect(parseExcelFile(file)).rejects.toThrow('Ukuran file melebihi batas maksimal 2MB');
    });

    it('should reject file with unsupported extension or legacy .xls (SEC-06)', async () => {
      const exeFile = new File(['test content'], 'malicious.exe');
      await expect(parseExcelFile(exeFile)).rejects.toThrow('Format file tidak didukung');

      const xlsFile = new File(['test content'], 'legacy.xls');
      await expect(parseExcelFile(xlsFile)).rejects.toThrow('Format file tidak didukung');
    });

    it('should reject file exceeding MAX_EXCEL_ROWS (5000)', async () => {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Sheet1');
      ws.addRow(['NIS', 'Nama']);
      for (let i = 0; i < 5001; i += 1) {
        ws.addRow([String(i), `Siswa ${i}`]);
      }
      const buffer = await wb.xlsx.writeBuffer();
      const file = new File([buffer], 'too-many-rows.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });

      await expect(parseExcelFile(file)).rejects.toThrow('Jumlah baris melebihi batas maksimal 5000 baris');
    });
  });

  describe('sanitizeSheetName', () => {
    it('should strip invalid Excel sheet characters and trim whitespace', () => {
      expect(sanitizeSheetName('  X IPA: 1 / [Test]?*\\  ')).toBe('X IPA 1 Test');
    });

    it('should truncate sheet name to 31 characters', () => {
      const longName = 'Kelas XII MIPA Unggulan Semester Ganjil';
      const result = sanitizeSheetName(longName);
      expect(result.length).toBeLessThanOrEqual(31);
      expect(result).toBe(longName.slice(0, 31).trim());
    });

    it('should deduplicate sheet names when colliding in existingNames set', () => {
      const used = new Set<string>();
      const first = sanitizeSheetName('Kelas XII MIPA Unggulan Tambahan 1', used);
      const second = sanitizeSheetName('Kelas XII MIPA Unggulan Tambahan 2', used);
      const third = sanitizeSheetName('Kelas XII MIPA Unggulan Tambahan 3', used);

      expect(first).not.toBe(second);
      expect(second).not.toBe(third);
      expect(first.length).toBeLessThanOrEqual(31);
      expect(second.length).toBeLessThanOrEqual(31);
      expect(third.length).toBeLessThanOrEqual(31);
    });

    it('should fallback to "Sheet" when sanitized name is empty', () => {
      expect(sanitizeSheetName('///???***')).toBe('Sheet');
    });
  });

  describe('exportMultiSheetToExcel', () => {
    it('should create one workbook with multiple sheets and trigger single download', async () => {
      const addWorksheetSpy = jest.spyOn(ExcelJS.Workbook.prototype, 'addWorksheet');

      await exportMultiSheetToExcel('Rekap_Semua_Kelas.xlsx', [
        {
          sheetName: 'X IPA 1',
          headers: ['NIS', 'Nama'],
          data: [['001', 'Ani']],
        },
        {
          sheetName: 'X IPA 2',
          headers: ['NIS', 'Nama'],
          data: [['002', 'Budi']],
        },
      ]);

      expect(addWorksheetSpy).toHaveBeenCalledTimes(2);
      expect(addWorksheetSpy.mock.calls[0][0]).toBe('X IPA 1');
      expect(addWorksheetSpy.mock.calls[1][0]).toBe('X IPA 2');
      expect(appendChildSpy).toHaveBeenCalledTimes(1);
      const anchor = appendChildSpy.mock.calls[0][0] as HTMLAnchorElement;
      expect(anchor.download).toBe('Rekap_Semua_Kelas.xlsx');
    });

    it('should throw when sheets array is empty', async () => {
      await expect(exportMultiSheetToExcel('Empty.xlsx', [])).rejects.toThrow(
        'Minimal satu sheet diperlukan untuk ekspor Excel'
      );
    });
  });

  describe('sanitizeExcelExportValue', () => {
    it('neutralizes spreadsheet formula triggers while preserving "-" placeholder and numbers', () => {
      expect(sanitizeExcelExportValue('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
      expect(sanitizeExcelExportValue('+CMD')).toBe("'+CMD");
      expect(sanitizeExcelExportValue('-1+1')).toBe("'-1+1");
      expect(sanitizeExcelExportValue('@foo')).toBe("'@foo");
      expect(sanitizeExcelExportValue('-')).toBe('-');
      expect(sanitizeExcelExportValue('Budi Santoso')).toBe('Budi Santoso');
      expect(sanitizeExcelExportValue(95)).toBe(95);
    });
  });
});
