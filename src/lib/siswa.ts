import type { JenisKelamin, Kelas, Siswa } from './types';

export const ALL_KELAS_OPTION = 'ALL';
export const DEFAULT_KELAS_NAMA = 'X APAT';

export interface RawImportRow {
  nis: string;
  nisn?: string | null;
  nama: string;
  jenis_kelamin?: JenisKelamin | null;
}

export interface ExistingSiswaRef {
  id: string;
  nis: string;
  deleted_at?: string | null;
}

export interface PartitionResult {
  toInsert: {
    nis: string;
    nisn: string | null;
    nama: string;
    jenis_kelamin: JenisKelamin | null;
    kelas_id: string;
    semester_id: string;
    created_at: string;
    updated_at: string;
  }[];
  toUpdate: {
    id: string;
    nisn: string | null;
    nama: string;
    jenis_kelamin: JenisKelamin | null;
    kelas_id: string;
    deleted_at: null;
    updated_at: string;
  }[];
}

export const parseGender = (rawVal: unknown): JenisKelamin | undefined => {
  const val = String(rawVal || '').trim().toUpperCase();
  if (val === 'L' || val === 'LAKI-LAKI' || val === 'LAKI' || val === 'PRIA' || val === 'M' || val === 'MALE') return 'L';
  if (val === 'P' || val === 'PEREMPUAN' || val === 'WANITA' || val === 'F' || val === 'FEMALE') return 'P';
  return undefined;
};

export const partitionSiswaImport = (
  validRows: RawImportRow[],
  existingRecords: ExistingSiswaRef[],
  kelasId: string,
  semesterId: string,
  timestamp: string = new Date().toISOString()
): PartitionResult => {
  const existingMap = new Map<string, ExistingSiswaRef>();
  for (const rec of existingRecords) {
    const prev = existingMap.get(rec.nis);
    if (!prev || (prev.deleted_at && !rec.deleted_at)) {
      existingMap.set(rec.nis, rec);
    }
  }
  const toInsert: PartitionResult['toInsert'] = [];
  const toUpdate: PartitionResult['toUpdate'] = [];

  for (const row of validRows) {
    const existingId = existingMap.get(row.nis)?.id;
    if (existingId) {
      toUpdate.push({
        id: existingId,
        nisn: row.nisn || null,
        nama: row.nama,
        jenis_kelamin: row.jenis_kelamin || null,
        kelas_id: kelasId,
        deleted_at: null,
        updated_at: timestamp,
      });
    } else {
      toInsert.push({
        nis: row.nis,
        nisn: row.nisn || null,
        nama: row.nama,
        jenis_kelamin: row.jenis_kelamin || null,
        kelas_id: kelasId,
        semester_id: semesterId,
        created_at: timestamp,
        updated_at: timestamp,
      });
    }
  }

  return { toInsert, toUpdate };
};

export const toggleSiswaSelection = (selectedIds: string[], id: string): string[] => {
  return selectedIds.includes(id)
    ? selectedIds.filter((item) => item !== id)
    : [...selectedIds, id];
};

export const toggleAllSiswaSelection = (selectedIds: string[], targetIds: string[]): string[] => {
  if (targetIds.length === 0) return selectedIds;
  const isAllSelected = targetIds.every((id) => selectedIds.includes(id));
  if (isAllSelected) {
    return selectedIds.filter((id) => !targetIds.includes(id));
  }
  const set = new Set([...selectedIds, ...targetIds]);
  return Array.from(set);
};

export const isAllSiswaSelected = (selectedIds: string[], targetIds: string[]): boolean => {
  return targetIds.length > 0 && targetIds.every((id) => selectedIds.includes(id));
};

export const isSomeSiswaSelected = (selectedIds: string[], targetIds: string[]): boolean => {
  const isAll = isAllSiswaSelected(selectedIds, targetIds);
  return !isAll && targetIds.some((id) => selectedIds.includes(id));
};

export const resolveDefaultKelasId = (
  kelasList: Kelas[],
  assignedKelasId: string | null | undefined,
  isAdmin: boolean
): string => {
  if (!isAdmin && assignedKelasId) {
    return assignedKelasId;
  }
  const apat = kelasList.find((k) => k.nama.trim().toUpperCase() === DEFAULT_KELAS_NAMA);
  return apat?.id || kelasList[0]?.id || '';
};

export const buildKelasFilterOptions = (
  kelasList: Kelas[],
  assignedKelasId: string,
  isAdmin: boolean
): { value: string; label: string }[] => {
  if (isAdmin) {
    return [
      { value: ALL_KELAS_OPTION, label: 'Semua Kelas' },
      ...kelasList.map((k) => ({ value: k.id, label: k.nama })),
    ];
  }
  return kelasList
    .filter((k) => k.id === assignedKelasId)
    .map((k) => ({ value: k.id, label: k.nama }));
};

export const buildModalKelasOptions = (
  kelasList: Kelas[],
  assignedKelasId: string,
  isAdmin: boolean
): { value: string; label: string }[] => {
  const source = isAdmin ? kelasList : kelasList.filter((k) => k.id === assignedKelasId);
  return source.map((k) => ({ value: k.id, label: k.nama }));
};

export interface ActiveSiswaNisRef {
  id: string;
  nis: string;
  nama: string;
  kelas_id: string;
}

export const findDuplicateActiveNis = (
  nis: string,
  activeRecords: ActiveSiswaNisRef[],
  excludeSiswaId?: string
): ActiveSiswaNisRef | null => {
  const normalizedNis = nis.trim();
  if (!normalizedNis) return null;
  return (
    activeRecords.find((r) => r.nis.trim() === normalizedNis && r.id !== excludeSiswaId) || null
  );
};

export interface ImportSiswaExistingRef {
  id: string;
  nis: string;
  nama?: string;
  kelas_id?: string;
  deleted_at?: string | null;
}

export const findImportNisConflicts = (
  rows: RawImportRow[],
  existingRecords: ImportSiswaExistingRef[],
  targetKelasId: string
): {
  duplicateInFile: string[];
  activeInOtherClass: { nis: string; nama?: string; kelas_id: string }[];
} => {
  const seen = new Set<string>();
  const duplicateSet = new Set<string>();
  for (const row of rows) {
    const normalized = row.nis.trim();
    if (!normalized) continue;
    if (seen.has(normalized)) {
      duplicateSet.add(normalized);
    } else {
      seen.add(normalized);
    }
  }

  const activeInOtherClass: { nis: string; nama?: string; kelas_id: string }[] = [];
  for (const rec of existingRecords) {
    if (!rec.deleted_at && rec.kelas_id && rec.kelas_id !== targetKelasId && seen.has(rec.nis.trim())) {
      activeInOtherClass.push({
        nis: rec.nis.trim(),
        nama: rec.nama,
        kelas_id: rec.kelas_id,
      });
    }
  }

  return {
    duplicateInFile: Array.from(duplicateSet),
    activeInOtherClass,
  };
};

export const formatSiswaSaveError = (error: { code?: string; message?: string }): string => {
  if (error.code === '23505' || error.message?.includes('uq_siswa_nis_semester')) {
    return 'NIS sudah digunakan oleh siswa aktif lain di semester ini (di kelas yang sama atau kelas berbeda).';
  }
  return error.message || 'Terjadi kesalahan saat menyimpan data siswa.';
};

export const filterSiswaGlobal = (siswaList: Siswa[], searchQuery: string): Siswa[] => {
  const q = searchQuery.toLowerCase().trim();
  if (!q) return siswaList;
  return siswaList.filter(
    (s) =>
      s.nama.toLowerCase().includes(q) ||
      s.nis.toLowerCase().includes(q) ||
      (s.nisn && s.nisn.toLowerCase().includes(q))
  );
};

