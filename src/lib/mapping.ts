export interface ExistingGuruMapelRow {
  id: string;
  kelas_id: string | null;
  deleted_at?: string | null;
}

export interface GuruMapelInsertPayload {
  guru_id: string;
  mapel_id: string;
  kelas_id: string;
  semester_id: string;
  updated_at: string;
}

export interface PartitionGuruMapelResult {
  toInsert: GuruMapelInsertPayload[];
  toRestoreIds: string[];
  alreadyActiveCount: number;
}

/**
 * Partition selected class IDs into new inserts, soft-deleted restores, and already-active rows.
 */
export function partitionGuruMapelAssignments(params: {
  guruId: string;
  mapelId: string;
  semesterId: string;
  kelasIds: string[];
  existingRows: ExistingGuruMapelRow[];
  timestamp?: string;
}): PartitionGuruMapelResult {
  const {
    guruId,
    mapelId,
    semesterId,
    kelasIds,
    existingRows,
    timestamp = new Date().toISOString(),
  } = params;

  const byKelas = new Map<string, ExistingGuruMapelRow>();
  for (const row of existingRows) {
    if (!row.kelas_id) continue;
    const prev = byKelas.get(row.kelas_id);
    if (!prev || (prev.deleted_at && !row.deleted_at)) {
      byKelas.set(row.kelas_id, row);
    }
  }

  const uniqueKelasIds = Array.from(new Set(kelasIds.filter(Boolean)));
  const toInsert: GuruMapelInsertPayload[] = [];
  const toRestoreIds: string[] = [];
  let alreadyActiveCount = 0;

  for (const kelasId of uniqueKelasIds) {
    const existing = byKelas.get(kelasId);
    if (!existing) {
      toInsert.push({
        guru_id: guruId,
        mapel_id: mapelId,
        kelas_id: kelasId,
        semester_id: semesterId,
        updated_at: timestamp,
      });
    } else if (existing.deleted_at) {
      toRestoreIds.push(existing.id);
    } else {
      alreadyActiveCount += 1;
    }
  }

  return { toInsert, toRestoreIds, alreadyActiveCount };
}
