import type { KehadiranStatus } from '@/lib/types';

export interface ExistingKehadiranRecord {
  id: string;
  siswa_id: string;
  tanggal: string;
  status: KehadiranStatus;
}

export interface KehadiranInsertRow {
  siswa_id: string;
  semester_id: string;
  mapel_id: string | null;
  tanggal: string;
  status: KehadiranStatus;
}

export interface KehadiranUpdateRow {
  id: string;
  status: KehadiranStatus;
  updated_at: string;
}

export interface KehadiranSavePlan {
  toInsert: KehadiranInsertRow[];
  toUpdate: KehadiranUpdateRow[];
  toSoftDeleteIds: string[];
}

const VALID_ABSENCE_STATUSES = new Set<KehadiranStatus>(['S', 'I', 'A', 'D']);

/**
 * Partition daily or monthly attendance changes into minimal insert, update, and soft-delete operations
 * so untouched records are never deleted when a save fails midway.
 */
export function partitionKehadiranSave(params: {
  existingRecords: ExistingKehadiranRecord[];
  desiredMap: Record<string, KehadiranStatus | null>;
  semesterId: string;
  mapelId: string | null;
  nowIso?: string;
}): KehadiranSavePlan {
  const {
    existingRecords,
    desiredMap,
    semesterId,
    mapelId,
    nowIso = new Date().toISOString(),
  } = params;

  const existingByKey = new Map<string, ExistingKehadiranRecord>();
  for (const rec of existingRecords) {
    existingByKey.set(`${rec.siswa_id}_${rec.tanggal}`, rec);
  }

  const toInsert: KehadiranInsertRow[] = [];
  const toUpdate: KehadiranUpdateRow[] = [];
  const toSoftDeleteIds: string[] = [];

  for (const [key, desiredStatus] of Object.entries(desiredMap)) {
    const sepIdx = key.lastIndexOf('_');
    if (sepIdx <= 0 || sepIdx >= key.length - 1) continue;

    const siswaId = key.slice(0, sepIdx);
    const tanggal = key.slice(sepIdx + 1);
    const existing = existingByKey.get(key);
    const normalizedDesired =
      desiredStatus && VALID_ABSENCE_STATUSES.has(desiredStatus) ? desiredStatus : null;

    if (existing) {
      if (!normalizedDesired) {
        toSoftDeleteIds.push(existing.id);
      } else if (existing.status !== normalizedDesired) {
        toUpdate.push({
          id: existing.id,
          status: normalizedDesired,
          updated_at: nowIso,
        });
      }
    } else if (normalizedDesired) {
      toInsert.push({
        siswa_id: siswaId,
        semester_id: semesterId,
        mapel_id: mapelId,
        tanggal,
        status: normalizedDesired,
      });
    }
  }

  return { toInsert, toUpdate, toSoftDeleteIds };
}
