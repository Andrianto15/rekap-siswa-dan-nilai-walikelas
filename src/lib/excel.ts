import type * as XLSXTypes from 'xlsx';

async function loadXlsx() {
  return import('xlsx');
}

/**
 * Trigger browser download for a workbook buffer
 */
function downloadWorkbook(XLSX: typeof XLSXTypes, workbook: XLSXTypes.WorkBook, filename: string) {
  const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([excelBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Neutralize spreadsheet formula triggers (=, +, -, @) when exporting text cells.
 * Preserves the single '-' placeholder used for empty cells.
 */
export function sanitizeExcelExportValue<T>(value: T): T {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (trimmed !== '-' && /^[=+\-@]/.test(trimmed)) {
    return `'${trimmed}` as T;
  }
  return value;
}

/**
 * Generate and download an Excel template file with headers and optional sample data
 */
export async function downloadExcelTemplate(
  filename: string,
  headers: string[],
  sampleRows: (string | number)[][] = []
): Promise<void> {
  const XLSX = await loadXlsx();
  const safeHeaders = headers.map((h) => sanitizeExcelExportValue(h));
  const safeRows = sampleRows.map((row) => row.map((cell) => sanitizeExcelExportValue(cell)));
  const wsData = [safeHeaders, ...safeRows];
  const worksheet = XLSX.utils.aoa_to_sheet(wsData);

  // Set column widths
  worksheet['!cols'] = safeHeaders.map((h) => ({ wch: Math.max(h.length + 5, 18) }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Template');

  downloadWorkbook(XLSX, workbook, filename);
}

export type ExcelSheetData =
  | Record<string, unknown>[]
  | (string | number | null | undefined)[][];

export interface ExcelSheetInput {
  sheetName: string;
  data: ExcelSheetData;
  headers?: string[];
}

const MAX_SHEET_NAME_LENGTH = 31;

/**
 * Sanitize and optionally deduplicate an Excel worksheet name (<= 31 chars, no \ / ? * [ ] :)
 */
export function sanitizeSheetName(rawName: string, existingNames?: Set<string>): string {
  const cleaned = rawName
    .replace(/[\\/?*[\]:]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const base = (cleaned || 'Sheet').slice(0, MAX_SHEET_NAME_LENGTH).trim() || 'Sheet';

  if (!existingNames) {
    return base;
  }

  let candidate = base;
  let counter = 2;
  while (existingNames.has(candidate)) {
    const suffix = ` (${counter})`;
    const truncatedBase = base.slice(0, MAX_SHEET_NAME_LENGTH - suffix.length).trimEnd();
    candidate = `${truncatedBase}${suffix}`;
    counter += 1;
  }

  existingNames.add(candidate);
  return candidate;
}

function buildWorksheet(XLSX: typeof XLSXTypes, data: ExcelSheetData, headers?: string[]): XLSXTypes.WorkSheet {
  const safeHeaders = headers?.map((h) => sanitizeExcelExportValue(h));

  if (Array.isArray(data) && data.length > 0 && Array.isArray(data[0])) {
    const safeRows = (data as (string | number | null | undefined)[][]).map((row) =>
      row.map((cell) => sanitizeExcelExportValue(cell))
    );
    const aoaData = safeHeaders ? [safeHeaders, ...safeRows] : safeRows;
    return XLSX.utils.aoa_to_sheet(aoaData as (string | number)[][]);
  }
  if (Array.isArray(data) && data.length === 0 && safeHeaders) {
    return XLSX.utils.aoa_to_sheet([safeHeaders]);
  }
  const safeJsonRows = (data as Record<string, unknown>[]).map((row) => {
    const sanitized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      sanitized[k] = sanitizeExcelExportValue(v);
    }
    return sanitized;
  });
  return XLSX.utils.json_to_sheet(safeJsonRows, { header: safeHeaders });
}

/**
 * Export structured JSON data or Array of Arrays to an Excel spreadsheet
 */
export async function exportToExcel(
  filename: string,
  sheetName: string,
  data: ExcelSheetData,
  headers?: string[]
): Promise<void> {
  const XLSX = await loadXlsx();
  const worksheet = buildWorksheet(XLSX, data, headers);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sanitizeSheetName(sheetName || 'Data'));

  downloadWorkbook(XLSX, workbook, filename);
}

/**
 * Export multiple sheets into a single Excel workbook
 */
export async function exportMultiSheetToExcel(filename: string, sheets: ExcelSheetInput[]): Promise<void> {
  if (!sheets.length) {
    throw new Error('Minimal satu sheet diperlukan untuk ekspor Excel');
  }

  const XLSX = await loadXlsx();
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  sheets.forEach(({ sheetName, data, headers }) => {
    const worksheet = buildWorksheet(XLSX, data, headers);
    const safeName = sanitizeSheetName(sheetName, usedNames);
    XLSX.utils.book_append_sheet(workbook, worksheet, safeName);
  });

  downloadWorkbook(XLSX, workbook, filename);
}

export const MAX_EXCEL_FILE_SIZE = 2 * 1024 * 1024; // 2MB

/**
 * Parse uploaded Excel (.xlsx, .xls) file into an array of objects
 */
export async function parseExcelFile<T = Record<string, unknown>>(file: File): Promise<T[]> {
  if (file.size > MAX_EXCEL_FILE_SIZE) {
    throw new Error('Ukuran file melebihi batas maksimal 2MB');
  }

  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
    throw new Error('Format file tidak didukung. Harap unggah file .xlsx atau .xls');
  }

  const XLSX = await loadXlsx();

  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });

        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];

        // Parse as JSON array of objects
        const jsonData = XLSX.utils.sheet_to_json<T>(worksheet, {
          defval: '',
          raw: false,
        });

        resolve(jsonData);
      } catch (error) {
        reject(error);
      }
    };

    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
}
