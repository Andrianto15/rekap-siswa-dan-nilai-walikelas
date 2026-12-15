import {
  EMPTY_KEHADIRAN_COUNTS,
  sanitizeAttendanceCount,
  type KehadiranCounts,
} from '@/lib/kehadiran-keseluruhan';
import type { Siswa } from '@/lib/types';

export const ALLOWED_OCR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedOcrMimeType = (typeof ALLOWED_OCR_MIME_TYPES)[number];

export const MAX_OCR_IMAGE_BYTES = 5 * 1024 * 1024;

export interface OcrExtractedRow {
  nis: string;
  nama: string;
  sakit: number;
  izin: number;
  alpa: number;
}

export interface OcrMatchedRow {
  siswa: Siswa;
  sakit: number;
  izin: number;
  alpa: number;
  dispen: number;
  matchStatus: 'matched' | 'not_found';
  ocrNis: string | null;
}

export interface OcrMatchResult {
  matchedRows: OcrMatchedRow[];
  unmatchedRows: OcrExtractedRow[];
  matchedCount: number;
  missingCount: number;
}

export type OcrImageValidationResult =
  | { ok: true; base64: string; mimeType: AllowedOcrMimeType }
  | { ok: false; error: string };

export function normalizeNis(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

export function validateOcrImagePayload(
  rawImageBase64: string,
  mimeType: string
): OcrImageValidationResult {
  const normalizedMime = String(mimeType || '').trim().toLowerCase();
  if (!ALLOWED_OCR_MIME_TYPES.includes(normalizedMime as AllowedOcrMimeType)) {
    return {
      ok: false,
      error: 'Format gambar tidak didukung. Gunakan file JPG, PNG, atau WebP.',
    };
  }

  let cleanBase64 = String(rawImageBase64 || '').trim();
  const dataUrlPrefixMatch = cleanBase64.match(/^data:[^;]+;base64,(.*)$/i);
  if (dataUrlPrefixMatch) {
    cleanBase64 = dataUrlPrefixMatch[1].trim();
  }
  cleanBase64 = cleanBase64.replace(/\s+/g, '');

  if (!cleanBase64) {
    return {
      ok: false,
      error: 'Gambar kosong. Ambil foto atau pilih gambar terlebih dahulu.',
    };
  }

  // Estimate decoded byte size from base64 length without buffering full image.
  const padding = cleanBase64.endsWith('==') ? 2 : cleanBase64.endsWith('=') ? 1 : 0;
  const decodedBytes = Math.floor((cleanBase64.length * 3) / 4) - padding;
  if (decodedBytes <= 0 || decodedBytes > MAX_OCR_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'Ukuran gambar terlalu besar (maksimal 5 MB). Coba ambil ulang dengan resolusi lebih kecil.',
    };
  }

  return {
    ok: true,
    base64: cleanBase64,
    mimeType: normalizedMime as AllowedOcrMimeType,
  };
}

export function buildGeminiOcrRequestPayload(params: {
  imageBase64: string;
  mimeType: AllowedOcrMimeType;
  siswaList: Siswa[];
  bulan: number;
  tahun: number;
}) {
  const { imageBase64, mimeType, siswaList, bulan, tahun } = params;
  const studentReference = siswaList
    .map((s) => `${s.nis} | ${s.nama}`)
    .join('\n');

  const prompt = [
    `Baca foto buku rekap presensi bulanan siswa untuk bulan ${bulan} tahun ${tahun}.`,
    'Dokumen ini umumnya terdiri dari 2 halaman: sisi kiri memuat kolom No. Induk (NIS) dan Nama Siswa, sisi kanan memuat grid tanggal 1-31 dan kolom JUMLAH (H, S, I, A).',
    'Tugas Anda:',
    '1. Untuk setiap baris siswa, cocokan No. Induk (NIS) pada sisi kiri dengan kolom JUMLAH di sisi kanan pada baris yang sejajar.',
    '2. Ekstrak HANYA angka pada kolom S (Sakit), I (Izin), dan A (Alpa) di bagian JUMLAH.',
    '3. Abaikan kolom H (Hadir), % Hadir, dan seluruh isi kotak tanggal harian 1-31.',
    '4. Jika sel S, I, atau A kosong atau berupa tanda strip/titik, isi nilainya dengan 0.',
    '5. Gunakan daftar referensi siswa kelas ini untuk memastikan penulisan NIS tepat:',
    studentReference || '(daftar referensi kosong)',
  ].join('\n');

  return {
    contents: [
      {
        parts: [
          {
            inline_data: {
              mime_type: mimeType,
              data: imageBase64,
            },
          },
          {
            text: prompt,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          rows: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                nis: { type: 'STRING' },
                nama: { type: 'STRING' },
                sakit: { type: 'INTEGER' },
                izin: { type: 'INTEGER' },
                alpa: { type: 'INTEGER' },
              },
              required: ['nis', 'nama', 'sakit', 'izin', 'alpa'],
            },
          },
        },
        required: ['rows'],
      },
    },
  };
}

function sanitizeExtractedRows(rawRows: unknown[]): OcrExtractedRow[] {
  const rows: OcrExtractedRow[] = [];
  for (const item of rawRows) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const nis = String(record.nis ?? '').trim();
    if (!normalizeNis(nis)) continue;
    rows.push({
      nis,
      nama: String(record.nama ?? '').trim(),
      sakit: sanitizeAttendanceCount((record.sakit as string | number) ?? 0),
      izin: sanitizeAttendanceCount((record.izin as string | number) ?? 0),
      alpa: sanitizeAttendanceCount((record.alpa as string | number) ?? 0),
    });
  }
  return rows;
}

export function parseGeminiOcrResponse(geminiResponse: unknown): OcrExtractedRow[] {
  const candidates = (geminiResponse as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })?.candidates;
  const rawText = candidates?.[0]?.content?.parts?.[0]?.text;

  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Respons OCR dari Gemini kosong atau tidak valid.');
  }

  const cleanedText = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleanedText);
  } catch {
    throw new Error('Format hasil OCR dari Gemini tidak dapat dibaca.');
  }

  const rawRows = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { rows?: unknown[] }).rows)
    ? (parsed as { rows: unknown[] }).rows
    : null;

  if (!rawRows) {
    throw new Error('Format hasil OCR dari Gemini tidak memiliki daftar baris siswa.');
  }

  return sanitizeExtractedRows(rawRows);
}

interface TsvWord {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

function parseTsvWords(tsv: string): TsvWord[] {
  const lines = String(tsv || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = lines[0].split('\t');
  const leftIdx = headers.indexOf('left');
  const topIdx = headers.indexOf('top');
  const widthIdx = headers.indexOf('width');
  const heightIdx = headers.indexOf('height');
  const textIdx = headers.indexOf('text');

  if ([leftIdx, topIdx, widthIdx, heightIdx, textIdx].some((i) => i < 0)) {
    return [];
  }

  const words: TsvWord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split('\t');
    const text = (cols[textIdx] || '').trim();
    if (!text) continue;
    const left = Number(cols[leftIdx]);
    const top = Number(cols[topIdx]);
    const width = Number(cols[widthIdx]);
    const height = Number(cols[heightIdx]);
    if (![left, top, width, height].every(Number.isFinite)) continue;
    words.push({
      text,
      left,
      top,
      width,
      height,
      centerX: left + width / 2,
      centerY: top + height / 2,
    });
  }

  return words;
}

function detectSiaHeaderColumns(words: TsvWord[]): { sX: number; iX: number; aX: number; headerTop: number } | null {
  const sCandidates = words.filter((w) => w.text.toUpperCase() === 'S');
  const iCandidates = words.filter((w) => ['I', '1', '|'].includes(w.text.toUpperCase()) && w.text.toUpperCase() === 'I');
  const aCandidates = words.filter((w) => w.text.toUpperCase() === 'A');

  let best: { sX: number; iX: number; aX: number; headerTop: number; score: number } | null = null;
  for (const sWord of sCandidates) {
    for (const iWord of iCandidates) {
      if (iWord.centerX <= sWord.centerX) continue;
      if (Math.abs(iWord.centerY - sWord.centerY) > Math.max(sWord.height, 24) * 1.5) continue;
      for (const aWord of aCandidates) {
        if (aWord.centerX <= iWord.centerX) continue;
        if (Math.abs(aWord.centerY - sWord.centerY) > Math.max(sWord.height, 24) * 1.5) continue;

        const gapSI = iWord.centerX - sWord.centerX;
        const gapIA = aWord.centerX - iWord.centerX;
        const spacingRatio = Math.max(gapSI, gapIA) / Math.max(1, Math.min(gapSI, gapIA));
        if (spacingRatio > 2.5) continue;

        // Prefer header row closer to top-right area of the sheet.
        const score = sWord.centerX - sWord.centerY;
        if (!best || score > best.score) {
          best = {
            sX: sWord.centerX,
            iX: iWord.centerX,
            aX: aWord.centerX,
            headerTop: Math.min(sWord.top, iWord.top, aWord.top),
            score,
          };
        }
      }
    }
  }

  return best ? { sX: best.sX, iX: best.iX, aX: best.aX, headerTop: best.headerTop } : null;
}

function parseIntegerToken(raw: string): number | null {
  const cleaned = raw.trim().replace(/[Oo]/g, '0');
  if (!/^\d{1,2}$/.test(cleaned)) return null;
  return sanitizeAttendanceCount(cleaned);
}

function parsePlainTextLines(text: string, siswaList: Siswa[]): OcrExtractedRow[] {
  const knownByNormalizedNis = new Map<string, Siswa>();
  siswaList.forEach((s) => {
    const norm = normalizeNis(s.nis);
    if (norm) knownByNormalizedNis.set(norm, s);
  });

  const rows: OcrExtractedRow[] = [];
  const seenNis = new Set<string>();
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const tokens = line.split(/\s+/);
    let matchedSiswa: Siswa | undefined;
    let nisTokenIdx = -1;

    for (let idx = 0; idx < tokens.length; idx++) {
      const normToken = normalizeNis(tokens[idx]);
      if (normToken.length >= 4 && knownByNormalizedNis.has(normToken)) {
        matchedSiswa = knownByNormalizedNis.get(normToken);
        nisTokenIdx = idx;
        break;
      }
    }

    if (!matchedSiswa) continue;
    const normNis = normalizeNis(matchedSiswa.nis);
    if (seenNis.has(normNis)) continue;
    seenNis.add(normNis);

    const trailingNumbers = tokens
      .slice(nisTokenIdx + 1)
      .map(parseIntegerToken)
      .filter((v): v is number => v !== null);

    let sakit = 0;
    let izin = 0;
    let alpa = 0;
    if (trailingNumbers.length >= 3) {
      const lastThree = trailingNumbers.slice(-3);
      [sakit, izin, alpa] = lastThree;
    }

    rows.push({
      nis: matchedSiswa.nis,
      nama: matchedSiswa.nama,
      sakit,
      izin,
      alpa,
    });
  }

  return rows;
}

export function parseTesseractOcrResult(params: {
  tsv?: string;
  text?: string;
  siswaList: Siswa[];
}): OcrExtractedRow[] {
  const { tsv = '', text = '', siswaList } = params;
  const words = parseTsvWords(tsv);
  const siaCols = detectSiaHeaderColumns(words);

  if (!words.length || !siaCols) {
    return parsePlainTextLines(text, siswaList);
  }

  const knownByNormalizedNis = new Map<string, Siswa>();
  siswaList.forEach((s) => {
    const norm = normalizeNis(s.nis);
    if (norm) knownByNormalizedNis.set(norm, s);
  });

  const colSpacing = Math.max(20, (siaCols.aX - siaCols.sX) / 2);
  const sMinX = siaCols.sX - colSpacing * 0.6;
  const aMaxX = siaCols.aX + colSpacing * 0.6;

  const nisMatches: Array<{ siswa: Siswa; word: TsvWord }> = [];
  const seenNis = new Set<string>();
  for (const w of words) {
    if (w.centerY <= siaCols.headerTop) continue;
    const norm = normalizeNis(w.text);
    if (norm.length >= 4 && knownByNormalizedNis.has(norm) && !seenNis.has(norm)) {
      seenNis.add(norm);
      nisMatches.push({ siswa: knownByNormalizedNis.get(norm)!, word: w });
    }
  }

  if (!nisMatches.length) {
    return parsePlainTextLines(text, siswaList);
  }

  nisMatches.sort((a, b) => a.word.centerY - b.word.centerY);

  const numericRightWords = words.filter(
    (w) =>
      w.centerY > siaCols.headerTop &&
      w.centerX >= sMinX &&
      w.centerX <= aMaxX &&
      parseIntegerToken(w.text) !== null
  );

  return nisMatches.map(({ siswa, word }, idx) => {
    const prevY = idx > 0 ? nisMatches[idx - 1].word.centerY : -Infinity;
    const nextY = idx < nisMatches.length - 1 ? nisMatches[idx + 1].word.centerY : Infinity;
    const bandHalfHeight = Math.max(16, word.height * 1.1);
    const minY = Math.max(word.centerY - bandHalfHeight, (prevY + word.centerY) / 2);
    const maxY = Math.min(word.centerY + bandHalfHeight, (word.centerY + nextY) / 2);

    const rowNumbers = numericRightWords.filter((w) => w.centerY >= minY && w.centerY <= maxY);

    let sakit = 0;
    let izin = 0;
    let alpa = 0;

    for (const numWord of rowNumbers) {
      const value = parseIntegerToken(numWord.text);
      if (value === null) continue;
      const distS = Math.abs(numWord.centerX - siaCols.sX);
      const distI = Math.abs(numWord.centerX - siaCols.iX);
      const distA = Math.abs(numWord.centerX - siaCols.aX);
      const minDist = Math.min(distS, distI, distA);
      if (minDist === distS) sakit = value;
      else if (minDist === distI) izin = value;
      else alpa = value;
    }

    return {
      nis: siswa.nis,
      nama: siswa.nama,
      sakit,
      izin,
      alpa,
    };
  });
}

export function matchOcrRowsToSiswa(params: {
  extractedRows: OcrExtractedRow[];
  siswaList: Siswa[];
  existingCountsMap: Record<string, KehadiranCounts>;
}): OcrMatchResult {
  const { extractedRows, siswaList, existingCountsMap } = params;

  const extractedByNis = new Map<string, OcrExtractedRow>();
  const matchedNisSet = new Set<string>();

  const knownNormalizedNis = new Set(siswaList.map((s) => normalizeNis(s.nis)).filter(Boolean));
  const unmatchedRows: OcrExtractedRow[] = [];

  for (const row of extractedRows) {
    const norm = normalizeNis(row.nis);
    if (!norm) continue;
    if (knownNormalizedNis.has(norm)) {
      if (!extractedByNis.has(norm)) {
        extractedByNis.set(norm, row);
      }
    } else {
      unmatchedRows.push(row);
    }
  }

  let matchedCount = 0;
  let missingCount = 0;

  const matchedRows: OcrMatchedRow[] = siswaList.map((siswa) => {
    const norm = normalizeNis(siswa.nis);
    const existing = existingCountsMap[siswa.id] || EMPTY_KEHADIRAN_COUNTS;
    const found = norm ? extractedByNis.get(norm) : undefined;

    if (found && !matchedNisSet.has(norm)) {
      matchedNisSet.add(norm);
      matchedCount += 1;
      return {
        siswa,
        sakit: sanitizeAttendanceCount(found.sakit),
        izin: sanitizeAttendanceCount(found.izin),
        alpa: sanitizeAttendanceCount(found.alpa),
        dispen: sanitizeAttendanceCount(existing.dispen),
        matchStatus: 'matched',
        ocrNis: found.nis,
      };
    }

    missingCount += 1;
    return {
      siswa,
      sakit: 0,
      izin: 0,
      alpa: 0,
      dispen: sanitizeAttendanceCount(existing.dispen),
      matchStatus: 'not_found',
      ocrNis: null,
    };
  });

  return {
    matchedRows,
    unmatchedRows,
    matchedCount,
    missingCount,
  };
}

export function buildCountsMapFromPreview(
  matchedRows: OcrMatchedRow[]
): Record<string, KehadiranCounts> {
  const result: Record<string, KehadiranCounts> = {};
  for (const row of matchedRows) {
    result[row.siswa.id] = {
      sakit: sanitizeAttendanceCount(row.sakit),
      izin: sanitizeAttendanceCount(row.izin),
      alpa: sanitizeAttendanceCount(row.alpa),
      dispen: sanitizeAttendanceCount(row.dispen),
    };
  }
  return result;
}
