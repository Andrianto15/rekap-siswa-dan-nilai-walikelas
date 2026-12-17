import type ExcelJS from 'exceljs';

async function loadExcelJs() {
  const mod = await import('exceljs');
  return mod.default ?? mod;
}

/**
 * Trigger browser download for an ExcelJS workbook buffer
 */
async function downloadWorkbook(workbook: ExcelJS.Workbook, filename: string): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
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
  const Excel = await loadExcelJs();
  const workbook = new Excel.Workbook();
  const worksheet = workbook.addWorksheet('Template');

  const safeHeaders = headers.map((h) => sanitizeExcelExportValue(h));
  const safeRows = sampleRows.map((row) => row.map((cell) => sanitizeExcelExportValue(cell)));

  worksheet.addRow(safeHeaders);
  safeRows.forEach((row) => worksheet.addRow(row));
  worksheet.columns = safeHeaders.map((h) => ({ width: Math.max(String(h).length + 5, 18) }));

  await downloadWorkbook(workbook, filename);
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

function appendSheetToWorkbook(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  data: ExcelSheetData,
  headers?: string[]
): void {
  const worksheet = workbook.addWorksheet(sheetName);
  const safeHeaders = headers?.map((h) => sanitizeExcelExportValue(h));

  if (Array.isArray(data) && data.length > 0 && Array.isArray(data[0])) {
    if (safeHeaders) {
      worksheet.addRow(safeHeaders);
    }
    for (const row of data as (string | number | null | undefined)[][]) {
      worksheet.addRow(row.map((cell) => sanitizeExcelExportValue(cell ?? '')));
    }
    return;
  }

  if (Array.isArray(data) && data.length === 0) {
    if (safeHeaders) {
      worksheet.addRow(safeHeaders);
    }
    return;
  }

  const jsonRows = data as Record<string, unknown>[];
  const resolvedHeaders =
    safeHeaders && safeHeaders.length > 0
      ? safeHeaders
      : Object.keys(jsonRows[0] || {}).map((k) => sanitizeExcelExportValue(k));

  if (resolvedHeaders.length > 0) {
    worksheet.addRow(resolvedHeaders);
  }

  for (const row of jsonRows) {
    const values = resolvedHeaders.map((header) => sanitizeExcelExportValue(row[header] ?? ''));
    worksheet.addRow(values);
  }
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
  const Excel = await loadExcelJs();
  const workbook = new Excel.Workbook();
  appendSheetToWorkbook(workbook, sanitizeSheetName(sheetName || 'Data'), data, headers);

  await downloadWorkbook(workbook, filename);
}

/**
 * Export multiple sheets into a single Excel workbook
 */
export async function exportMultiSheetToExcel(filename: string, sheets: ExcelSheetInput[]): Promise<void> {
  if (!sheets.length) {
    throw new Error('Minimal satu sheet diperlukan untuk ekspor Excel');
  }

  const Excel = await loadExcelJs();
  const workbook = new Excel.Workbook();
  const usedNames = new Set<string>();

  sheets.forEach(({ sheetName, data, headers }) => {
    const safeName = sanitizeSheetName(sheetName, usedNames);
    appendSheetToWorkbook(workbook, safeName, data, headers);
  });

  await downloadWorkbook(workbook, filename);
}

export const MAX_EXCEL_FILE_SIZE = 2 * 1024 * 1024; // 2MB
export const MAX_EXCEL_ROWS = 5000;

function formatCellValue(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || '').join('');
    }
    if ('result' in value && value.result !== undefined && value.result !== null) {
      return formatCellValue(value.result as ExcelJS.CellValue);
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
  }
  return String(value);
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target?.result instanceof ArrayBuffer) {
        resolve(e.target.result);
      } else {
        reject(new Error('Gagal membaca file Excel'));
      }
    };
    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Parse uploaded Excel (.xlsx) file into an array of objects
 */
export async function parseExcelFile<T = Record<string, unknown>>(file: File): Promise<T[]> {
  if (file.size > MAX_EXCEL_FILE_SIZE) {
    throw new Error('Ukuran file melebihi batas maksimal 2MB');
  }

  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.xlsx')) {
    throw new Error('Format file tidak didukung. Harap unggah file .xlsx');
  }

  const arrayBuffer = await readFileAsArrayBuffer(file);
  const Excel = await loadExcelJs();
  const workbook = new Excel.Workbook();
  await workbook.xlsx.load(arrayBuffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet || worksheet.rowCount === 0) {
    return [];
  }

  if (worksheet.rowCount > MAX_EXCEL_ROWS + 1) {
    throw new Error(`Jumlah baris melebihi batas maksimal ${MAX_EXCEL_ROWS} baris`);
  }

  const headerRow = worksheet.getRow(1);
  const headers: string[] = [];
  const colCount = Math.max(headerRow.cellCount, worksheet.columnCount);

  for (let col = 1; col <= colCount; col += 1) {
    const rawHeader = formatCellValue(headerRow.getCell(col).value).trim();
    headers[col] = rawHeader || `__EMPTY_${col}`;
  }

  const rows: T[] = [];
  for (let rowIdx = 2; rowIdx <= worksheet.rowCount; rowIdx += 1) {
    const row = worksheet.getRow(rowIdx);
    const obj: Record<string, string> = {};
    let hasValue = false;

    for (let col = 1; col <= colCount; col += 1) {
      const key = headers[col];
      if (!key) continue;
      const cellVal = formatCellValue(row.getCell(col).value);
      if (cellVal !== '') {
        hasValue = true;
      }
      obj[key] = cellVal;
    }

    if (hasValue) {
      rows.push(obj as T);
    }
  }

  return rows;
}
