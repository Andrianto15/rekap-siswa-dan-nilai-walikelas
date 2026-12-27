import type { Kelas, KomponenNilai, KonfigurasiPenilaianGuru, Siswa } from './types';
import { calculateStudentScore } from './penilaian-config';

export const NILAI_SLOTS = [1, 2, 3, 4, 5] as const;
export type NilaiSlot = (typeof NILAI_SLOTS)[number];

export const NILAI_TEMPLATE_HEADERS = [
  'NIS',
  'Nama',
  'Kelas',
  'Nilai 1',
  'Nilai 2',
  'Nilai 3',
  'Nilai 4',
  'Nilai 5',
];

export type ParsedScoreCell =
  | { state: 'empty' }
  | { state: 'valid'; value: number }
  | { state: 'invalid'; reason: string };

export type ParsedNilaiRowStatus = 'valid' | 'skipped' | 'invalid';

export type SiswaTemplateItem = Pick<Siswa, 'nis' | 'nama'> & { kelasNama?: string };
export type SiswaLookupItem = Pick<Siswa, 'id' | 'nis' | 'nama'> & { kelasNama?: string };

export interface ParsedNilaiExcelRow {
  rowNumber: number;
  nis: string;
  nama: string;
  kelas: string;
  siswaId?: string;
  siswaNama?: string;
  siswaKelas?: string;
  scores: Partial<Record<NilaiSlot, number>>;
  filledSlots: NilaiSlot[];
  status: ParsedNilaiRowStatus;
  error?: string;
}

export interface ParseNilaiExcelResult {
  rows: ParsedNilaiExcelRow[];
  validRows: ParsedNilaiExcelRow[];
  skippedRows: ParsedNilaiExcelRow[];
  invalidRows: ParsedNilaiExcelRow[];
  usedSlots: NilaiSlot[];
}

export interface ExistingNilaiRecord {
  id: string;
  siswa_id: string;
  komponen_nilai_id: string;
  nilai: number;
  deleted_at?: string | null;
}

export interface ExistingNilaiAkhirRecord {
  id: string;
  siswa_id: string;
  rata_rata: number;
  nilai_akhir: number;
  deleted_at?: string | null;
}

export interface NilaiPartialSavePlan {
  nilaiToInsert: {
    siswa_id: string;
    komponen_nilai_id: string;
    semester_id: string;
    nilai: number;
    created_at: string;
    updated_at: string;
  }[];
  nilaiToUpdate: {
    id: string;
    nilai: number;
    deleted_at: null;
    updated_at: string;
  }[];
  nilaiAkhirToInsert: {
    siswa_id: string;
    mapel_id: string;
    guru_id: string;
    semester_id: string;
    rata_rata: number;
    nilai_akhir: number;
    created_at: string;
    updated_at: string;
  }[];
  nilaiAkhirToUpdate: {
    id: string;
    guru_id: string;
    rata_rata: number;
    nilai_akhir: number;
    deleted_at: null;
    updated_at: string;
  }[];
  updatedStudentsCount: number;
  updatedCellsCount: number;
}

/** Neutralize spreadsheet formula triggers (=, +, -, @) when exporting text cells. */
export function sanitizeExcelCell(value: string): string {
  const trimmed = value.trim();
  if (/^[=+\-@]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

export function buildNilaiTemplateRows(
  siswaList: SiswaTemplateItem[],
  fallbackKelasNama: string
): (string | number)[][] {
  const safeFallbackKelas = sanitizeExcelCell(fallbackKelasNama || 'XI TKJ 1');

  if (siswaList.length === 0) {
    return [
      ['1001', 'Ahmad Dani Pratama', safeFallbackKelas, '', '', '', '', ''],
      ['1002', 'Bunga Citra Lestari', safeFallbackKelas, '', '', '', '', ''],
    ];
  }

  return siswaList.map((siswa) => [
    sanitizeExcelCell(siswa.nis),
    sanitizeExcelCell(siswa.nama),
    sanitizeExcelCell(siswa.kelasNama || fallbackKelasNama || 'XI TKJ 1'),
    '',
    '',
    '',
    '',
    '',
  ]);
}

export function buildNilaiTemplateFilename(kelasNama?: string, mapelNama?: string): string {
  const cleanPart = (val?: string) =>
    (val || '')
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

  const parts = [cleanPart(kelasNama), cleanPart(mapelNama)].filter(Boolean);
  if (parts.length === 0) {
    return 'Template_Input_Nilai.xlsx';
  }
  return `Template_Input_Nilai_${parts.join('_')}.xlsx`;
}

export function parseScoreCell(raw: unknown): ParsedScoreCell {
  if (raw === null || raw === undefined) {
    return { state: 'empty' };
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) {
      return { state: 'invalid', reason: 'Harus bernilai antara 0 sampai 100' };
    }
    return { state: 'valid', value: raw };
  }

  const trimmed = String(raw).trim();
  if (trimmed === '') {
    return { state: 'empty' };
  }

  const normalized = trimmed.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { state: 'invalid', reason: `Format angka tidak valid ("${trimmed}")` };
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
    return { state: 'invalid', reason: 'Nilai harus berada di rentang 0-100' };
  }

  return { state: 'valid', value: parsed };
}

function normalizeHeaderKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function extractNormalizedRow(rawRow: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(rawRow)) {
    normalized[normalizeHeaderKey(key)] = val;
  }
  return normalized;
}

export function parseNilaiExcelRows(
  rawRows: Record<string, unknown>[],
  siswaList: SiswaLookupItem[],
  expectedKelasNama: string,
  options?: { allowMultiClass?: boolean; scopeLabel?: string }
): ParseNilaiExcelResult {
  const allowMultiClass = Boolean(options?.allowMultiClass);
  const siswaByNis = new Map(siswaList.map((s) => [s.nis.trim(), s]));
  const seenNis = new Set<string>();

  const rows: ParsedNilaiExcelRow[] = [];
  const validRows: ParsedNilaiExcelRow[] = [];
  const skippedRows: ParsedNilaiExcelRow[] = [];
  const invalidRows: ParsedNilaiExcelRow[] = [];
  const usedSlotsSet = new Set<NilaiSlot>();

  rawRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    const norm = extractNormalizedRow(rawRow);

    const nis = String(norm.nis ?? '').trim();
    const nama = String(norm.nama ?? norm.namalengkap ?? norm.namasiswa ?? '').trim();
    const kelas = String(norm.kelas ?? '').trim();

    const rawSlots: Record<NilaiSlot, unknown> = {
      1: norm.nilai1,
      2: norm.nilai2,
      3: norm.nilai3,
      4: norm.nilai4,
      5: norm.nilai5,
    };

    const hasAnyScoreRaw = NILAI_SLOTS.some(
      (slot) => rawSlots[slot] !== undefined && rawSlots[slot] !== null && String(rawSlots[slot]).trim() !== ''
    );

    if (!nis && !nama && !kelas && !hasAnyScoreRaw) {
      return;
    }

    const baseRow: ParsedNilaiExcelRow = {
      rowNumber,
      nis,
      nama,
      kelas,
      scores: {},
      filledSlots: [],
      status: 'valid',
    };

    if (!nis) {
      const invalidRow: ParsedNilaiExcelRow = { ...baseRow, status: 'invalid', error: 'NIS kosong' };
      rows.push(invalidRow);
      invalidRows.push(invalidRow);
      return;
    }

    if (seenNis.has(nis)) {
      const invalidRow: ParsedNilaiExcelRow = {
        ...baseRow,
        status: 'invalid',
        error: `NIS duplikat (${nis}) dalam file`,
      };
      rows.push(invalidRow);
      invalidRows.push(invalidRow);
      return;
    }
    seenNis.add(nis);

    const matchedSiswa = siswaByNis.get(nis);
    if (!matchedSiswa) {
      const invalidRow: ParsedNilaiExcelRow = {
        ...baseRow,
        status: 'invalid',
        error: allowMultiClass
          ? options?.scopeLabel
            ? `NIS ${nis} tidak ditemukan di ${options.scopeLabel}`
            : `NIS ${nis} tidak ditemukan pada semester aktif`
          : `NIS ${nis} tidak ditemukan di kelas ${expectedKelasNama || 'aktif'}`,
      };
      rows.push(invalidRow);
      invalidRows.push(invalidRow);
      return;
    }

    const studentExpectedKelas = allowMultiClass
      ? matchedSiswa.kelasNama || ''
      : expectedKelasNama;

    if (
      kelas &&
      studentExpectedKelas &&
      kelas.toLowerCase() !== studentExpectedKelas.trim().toLowerCase()
    ) {
      const invalidRow: ParsedNilaiExcelRow = {
        ...baseRow,
        siswaId: matchedSiswa.id,
        siswaNama: matchedSiswa.nama,
        siswaKelas: studentExpectedKelas,
        status: 'invalid',
        error: `Kelas tidak sesuai ("${kelas}", seharusnya "${studentExpectedKelas}")`,
      };
      rows.push(invalidRow);
      invalidRows.push(invalidRow);
      return;
    }

    const scores: Partial<Record<NilaiSlot, number>> = {};
    const filledSlots: NilaiSlot[] = [];
    const slotErrors: string[] = [];

    for (const slot of NILAI_SLOTS) {
      const parsed = parseScoreCell(rawSlots[slot]);
      if (parsed.state === 'valid') {
        scores[slot] = parsed.value;
        filledSlots.push(slot);
      } else if (parsed.state === 'invalid') {
        slotErrors.push(`Nilai ${slot}: ${parsed.reason}`);
      }
    }

    if (slotErrors.length > 0) {
      const invalidRow: ParsedNilaiExcelRow = {
        ...baseRow,
        siswaId: matchedSiswa.id,
        siswaNama: matchedSiswa.nama,
        siswaKelas: studentExpectedKelas || undefined,
        scores,
        filledSlots,
        status: 'invalid',
        error: slotErrors.join('; '),
      };
      rows.push(invalidRow);
      invalidRows.push(invalidRow);
      return;
    }

    if (filledSlots.length === 0) {
      const skippedRow: ParsedNilaiExcelRow = {
        ...baseRow,
        siswaId: matchedSiswa.id,
        siswaNama: matchedSiswa.nama,
        siswaKelas: studentExpectedKelas || undefined,
        status: 'skipped',
      };
      rows.push(skippedRow);
      skippedRows.push(skippedRow);
      return;
    }

    filledSlots.forEach((slot) => usedSlotsSet.add(slot));
    const validRow: ParsedNilaiExcelRow = {
      ...baseRow,
      siswaId: matchedSiswa.id,
      siswaNama: matchedSiswa.nama,
      siswaKelas: studentExpectedKelas || undefined,
      scores,
      filledSlots,
      status: 'valid',
    };
    rows.push(validRow);
    validRows.push(validRow);
  });

  const usedSlots = Array.from(usedSlotsSet).sort((a, b) => a - b) as NilaiSlot[];
  return { rows, validRows, skippedRows, invalidRows, usedSlots };
}

export function findMissingKomponenSlots(
  usedSlots: NilaiSlot[],
  komponenList: Pick<KomponenNilai, 'urutan'>[]
): NilaiSlot[] {
  const existingOrders = new Set(komponenList.map((k) => k.urutan));
  return usedSlots.filter((slot) => !existingOrders.has(slot));
}

export function buildNilaiPartialSavePlan(params: {
  validRows: ParsedNilaiExcelRow[];
  komponenList: Pick<KomponenNilai, 'id' | 'urutan'>[];
  existingNilaiRecords: ExistingNilaiRecord[];
  existingNilaiAkhirRecords: ExistingNilaiAkhirRecord[];
  semesterId: string;
  mapelId: string;
  guruId: string;
  timestamp?: string;
  gradingConfig?: Partial<KonfigurasiPenilaianGuru> | null;
}): NilaiPartialSavePlan {
  const {
    validRows,
    komponenList,
    existingNilaiRecords,
    existingNilaiAkhirRecords,
    semesterId,
    mapelId,
    guruId,
    timestamp = new Date().toISOString(),
    gradingConfig,
  } = params;

  const komponenBySlot = new Map<number, string>(komponenList.map((k) => [k.urutan, k.id]));
  const activeKomponenIds = new Set(komponenList.map((k) => k.id));

  // Prefer active rows over soft-deleted rows when both exist for the same key.
  const existingNilaiByKey = new Map<string, ExistingNilaiRecord>();
  const activeScoresByStudent = new Map<string, Map<string, number>>();

  for (const rec of existingNilaiRecords) {
    const key = `${rec.siswa_id}_${rec.komponen_nilai_id}`;
    const prev = existingNilaiByKey.get(key);
    if (!prev || (prev.deleted_at && !rec.deleted_at)) {
      existingNilaiByKey.set(key, rec);
    }

    if (!rec.deleted_at && activeKomponenIds.has(rec.komponen_nilai_id)) {
      let studentMap = activeScoresByStudent.get(rec.siswa_id);
      if (!studentMap) {
        studentMap = new Map<string, number>();
        activeScoresByStudent.set(rec.siswa_id, studentMap);
      }
      studentMap.set(rec.komponen_nilai_id, Number(rec.nilai));
    }
  }

  const existingNAByStudent = new Map<string, ExistingNilaiAkhirRecord>();
  for (const rec of existingNilaiAkhirRecords) {
    const prev = existingNAByStudent.get(rec.siswa_id);
    if (!prev || (prev.deleted_at && !rec.deleted_at)) {
      existingNAByStudent.set(rec.siswa_id, rec);
    }
  }

  const nilaiToInsert: NilaiPartialSavePlan['nilaiToInsert'] = [];
  const nilaiToUpdate: NilaiPartialSavePlan['nilaiToUpdate'] = [];
  const nilaiAkhirToInsert: NilaiPartialSavePlan['nilaiAkhirToInsert'] = [];
  const nilaiAkhirToUpdate: NilaiPartialSavePlan['nilaiAkhirToUpdate'] = [];
  const affectedStudentIds = new Set<string>();
  let updatedCellsCount = 0;

  for (const row of validRows) {
    if (!row.siswaId) continue;

    let studentScores = activeScoresByStudent.get(row.siswaId);
    if (!studentScores) {
      studentScores = new Map<string, number>();
      activeScoresByStudent.set(row.siswaId, studentScores);
    }

    let studentChanged = false;

    for (const slot of NILAI_SLOTS) {
      const value = row.scores[slot];
      if (typeof value !== 'number') continue;

      const komponenId = komponenBySlot.get(slot);
      if (!komponenId) continue;

      const key = `${row.siswaId}_${komponenId}`;
      const existing = existingNilaiByKey.get(key);
      if (existing) {
        nilaiToUpdate.push({
          id: existing.id,
          nilai: value,
          deleted_at: null,
          updated_at: timestamp,
        });
      } else {
        nilaiToInsert.push({
          siswa_id: row.siswaId,
          komponen_nilai_id: komponenId,
          semester_id: semesterId,
          nilai: value,
          created_at: timestamp,
          updated_at: timestamp,
        });
      }

      studentScores.set(komponenId, value);
      studentChanged = true;
      updatedCellsCount += 1;
    }

    if (studentChanged) {
      affectedStudentIds.add(row.siswaId);
    }
  }

  for (const siswaId of affectedStudentIds) {
    const mergedScores = activeScoresByStudent.get(siswaId);
    if (!mergedScores || mergedScores.size === 0) continue;

    const studentScoresRecord: Record<string, number> = {};
    for (const [kompId, val] of mergedScores.entries()) {
      studentScoresRecord[kompId] = val;
    }

    const avg = calculateStudentScore({
      komponenList,
      studentScores: studentScoresRecord,
      config: gradingConfig,
    });
    const existingNA = existingNAByStudent.get(siswaId);

    if (existingNA) {
      const isActive = !existingNA.deleted_at;
      const hasManualOverride =
        isActive && Number(existingNA.nilai_akhir) !== Number(existingNA.rata_rata);
      const nextFinal = hasManualOverride ? Number(existingNA.nilai_akhir) : avg;

      nilaiAkhirToUpdate.push({
        id: existingNA.id,
        guru_id: guruId,
        rata_rata: avg,
        nilai_akhir: nextFinal,
        deleted_at: null,
        updated_at: timestamp,
      });
    } else {
      nilaiAkhirToInsert.push({
        siswa_id: siswaId,
        mapel_id: mapelId,
        guru_id: guruId,
        semester_id: semesterId,
        rata_rata: avg,
        nilai_akhir: avg,
        created_at: timestamp,
        updated_at: timestamp,
      });
    }
  }

  return {
    nilaiToInsert,
    nilaiToUpdate,
    nilaiAkhirToInsert,
    nilaiAkhirToUpdate,
    updatedStudentsCount: affectedStudentIds.size,
    updatedCellsCount,
  };
}

export interface KelasTingkatGroup {
  tingkat: string;
  label: string;
  kelasList: Pick<Kelas, 'id' | 'nama'>[];
}

export function extractKelasTingkat(kelasNama: string): string {
  const cleaned = kelasNama.trim().toUpperCase().replace(/^KELAS\s+/, '');
  if (!cleaned) return '';

  const romanMatch = cleaned.match(/^(XII|XI|X)(?=\s|-|_|$|[0-9])/);
  if (romanMatch) {
    return romanMatch[1];
  }

  const digitMatch = cleaned.match(/^(\d+)/);
  if (digitMatch) {
    return digitMatch[1];
  }

  return cleaned.split(/\s+/)[0] || cleaned;
}

const ROMAN_GRADE_RANK: Record<string, number> = {
  X: 10,
  XI: 11,
  XII: 12,
};

export function groupKelasByTingkat(
  kelasList: Pick<Kelas, 'id' | 'nama'>[]
): KelasTingkatGroup[] {
  const map = new Map<string, Pick<Kelas, 'id' | 'nama'>[]>();

  for (const kelas of kelasList) {
    const tingkat = extractKelasTingkat(kelas.nama);
    if (!tingkat) continue;
    const list = map.get(tingkat) || [];
    list.push(kelas);
    map.set(tingkat, list);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => {
      const rankA = ROMAN_GRADE_RANK[a] ?? (/^\d+$/.test(a) ? Number(a) : Number.MAX_SAFE_INTEGER);
      const rankB = ROMAN_GRADE_RANK[b] ?? (/^\d+$/.test(b) ? Number(b) : Number.MAX_SAFE_INTEGER);
      if (rankA !== rankB) return rankA - rankB;
      return a.localeCompare(b);
    })
    .map(([tingkat, items]) => ({
      tingkat,
      label: `Semua Kelas ${tingkat}`,
      kelasList: [...items].sort((a, b) => a.nama.localeCompare(b.nama)),
    }));
}

export function chunkArray<T>(items: T[], size = 100): T[][] {
  if (items.length === 0 || size <= 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function getHumanizedUploadNilaiError(err: unknown): string {
  const errMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message: unknown }).message)
      : '';

  if (errMsg.toLowerCase().includes('row-level security') || errMsg.includes('42501')) {
    return 'Anda tidak memiliki wewenang untuk mengubah nilai pada mata pelajaran ini.';
  }

  return errMsg || 'Terjadi kesalahan saat mengimpor nilai.';
}
