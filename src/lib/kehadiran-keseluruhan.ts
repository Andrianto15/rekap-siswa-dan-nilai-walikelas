import type { Kelas, KehadiranKeseluruhan, RekapKehadiranSiswa, Siswa } from '@/lib/types';

export const MAX_MONTHLY_ATTENDANCE = 31;

export interface KehadiranCounts {
  sakit: number;
  izin: number;
  alpa: number;
  dispen: number;
}

export const EMPTY_KEHADIRAN_COUNTS: KehadiranCounts = {
  sakit: 0,
  izin: 0,
  alpa: 0,
  dispen: 0,
};

export function sanitizeAttendanceCount(raw: string | number): number {
  const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }
  const floored = Math.floor(parsed);
  return Math.min(floored, MAX_MONTHLY_ATTENDANCE);
}

export function parseMonthYearParams(
  monthParam: string | null,
  yearParam: string | null,
  fallbackDate: Date = new Date()
): { month: number; year: number } {
  const fallbackMonth = fallbackDate.getMonth() + 1;
  const fallbackYear = fallbackDate.getFullYear();

  const parsedMonth = monthParam ? Number(monthParam) : Number.NaN;
  const parsedYear = yearParam ? Number(yearParam) : Number.NaN;

  const month =
    Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
      ? parsedMonth
      : fallbackMonth;
  const year =
    Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
      ? parsedYear
      : fallbackYear;

  return { month, year };
}

export function resolveKeseluruhanKelasAccess(params: {
  isAdmin: boolean;
  kelasList: Kelas[];
  assignedKelasId: string | null;
  urlKelasId?: string | null;
}): {
  availableKelas: Kelas[];
  selectedKelasId: string;
  canAccess: boolean;
  canEdit: boolean;
} {
  const { isAdmin, kelasList, assignedKelasId, urlKelasId } = params;

  if (isAdmin) {
    const matchedUrl = urlKelasId ? kelasList.find((k) => k.id === urlKelasId) : undefined;
    const selectedKelasId = matchedUrl ? matchedUrl.id : kelasList[0]?.id || '';
    return {
      availableKelas: kelasList,
      selectedKelasId,
      canAccess: kelasList.length > 0,
      canEdit: kelasList.length > 0,
    };
  }

  // Non-admin teachers are strictly locked to their assigned wali kelas class.
  const assignedKelas = assignedKelasId
    ? kelasList.find((k) => k.id === assignedKelasId)
    : undefined;

  if (!assignedKelas) {
    return {
      availableKelas: [],
      selectedKelasId: '',
      canAccess: false,
      canEdit: false,
    };
  }

  return {
    availableKelas: [assignedKelas],
    selectedKelasId: assignedKelas.id,
    canAccess: true,
    canEdit: true,
  };
}

export function buildMonthlyCountsMap(
  siswaList: Siswa[],
  records: KehadiranKeseluruhan[]
): Record<string, KehadiranCounts> {
  const activeBySiswa = new Map<string, KehadiranKeseluruhan>();
  records.forEach((rec) => {
    if (!rec.deleted_at) {
      activeBySiswa.set(rec.siswa_id, rec);
    }
  });

  const map: Record<string, KehadiranCounts> = {};
  siswaList.forEach((siswa) => {
    const found = activeBySiswa.get(siswa.id);
    map[siswa.id] = found
      ? {
          sakit: sanitizeAttendanceCount(found.sakit),
          izin: sanitizeAttendanceCount(found.izin),
          alpa: sanitizeAttendanceCount(found.alpa),
          dispen: sanitizeAttendanceCount(found.dispen),
        }
      : { ...EMPTY_KEHADIRAN_COUNTS };
  });

  return map;
}

export function hasKehadiranKeseluruhanChanges(
  siswaIds: string[],
  currentMap: Record<string, KehadiranCounts>,
  initialMap: Record<string, KehadiranCounts>
): boolean {
  return siswaIds.some((siswaId) => {
    const cur = currentMap[siswaId] || EMPTY_KEHADIRAN_COUNTS;
    const init = initialMap[siswaId] || EMPTY_KEHADIRAN_COUNTS;
    return (
      cur.sakit !== init.sakit ||
      cur.izin !== init.izin ||
      cur.alpa !== init.alpa ||
      cur.dispen !== init.dispen
    );
  });
}

export function partitionKehadiranKeseluruhanSave(params: {
  siswaIds: string[];
  countsMap: Record<string, KehadiranCounts>;
  existingRecords: KehadiranKeseluruhan[];
  semesterId: string;
  tahun: number;
  bulan: number;
  nowIso: string;
}): {
  toInsert: Array<{
    siswa_id: string;
    semester_id: string;
    tahun: number;
    bulan: number;
    sakit: number;
    izin: number;
    alpa: number;
    dispen: number;
  }>;
  toUpdate: Array<{
    id: string;
    sakit: number;
    izin: number;
    alpa: number;
    dispen: number;
    updated_at: string;
  }>;
  toSoftDeleteIds: string[];
} {
  const { siswaIds, countsMap, existingRecords, semesterId, tahun, bulan, nowIso } = params;

  const activeBySiswa = new Map<string, KehadiranKeseluruhan>();
  existingRecords.forEach((rec) => {
    if (!rec.deleted_at) {
      activeBySiswa.set(rec.siswa_id, rec);
    }
  });

  const toInsert: Array<{
    siswa_id: string;
    semester_id: string;
    tahun: number;
    bulan: number;
    sakit: number;
    izin: number;
    alpa: number;
    dispen: number;
  }> = [];
  const toUpdate: Array<{
    id: string;
    sakit: number;
    izin: number;
    alpa: number;
    dispen: number;
    updated_at: string;
  }> = [];
  const toSoftDeleteIds: string[] = [];

  // Partition into insert, update, and soft-delete so partial unique index never triggers 42P10.
  siswaIds.forEach((siswaId) => {
    const raw = countsMap[siswaId] || EMPTY_KEHADIRAN_COUNTS;
    const sakit = sanitizeAttendanceCount(raw.sakit);
    const izin = sanitizeAttendanceCount(raw.izin);
    const alpa = sanitizeAttendanceCount(raw.alpa);
    const dispen = sanitizeAttendanceCount(raw.dispen);
    const isAllZero = sakit === 0 && izin === 0 && alpa === 0 && dispen === 0;

    const existing = activeBySiswa.get(siswaId);

    if (existing) {
      if (isAllZero) {
        toSoftDeleteIds.push(existing.id);
      } else if (
        existing.sakit !== sakit ||
        existing.izin !== izin ||
        existing.alpa !== alpa ||
        existing.dispen !== dispen
      ) {
        toUpdate.push({
          id: existing.id,
          sakit,
          izin,
          alpa,
          dispen,
          updated_at: nowIso,
        });
      }
    } else if (!isAllZero) {
      toInsert.push({
        siswa_id: siswaId,
        semester_id: semesterId,
        tahun,
        bulan,
        sakit,
        izin,
        alpa,
        dispen,
      });
    }
  });

  return { toInsert, toUpdate, toSoftDeleteIds };
}

export function aggregateKehadiranKeseluruhan(
  siswaList: Siswa[],
  records: KehadiranKeseluruhan[]
): RekapKehadiranSiswa[] {
  const totalsBySiswa = new Map<string, KehadiranCounts>();

  records.forEach((rec) => {
    if (rec.deleted_at) return;
    const prev = totalsBySiswa.get(rec.siswa_id) || { ...EMPTY_KEHADIRAN_COUNTS };
    totalsBySiswa.set(rec.siswa_id, {
      sakit: prev.sakit + sanitizeAttendanceCount(rec.sakit),
      izin: prev.izin + sanitizeAttendanceCount(rec.izin),
      alpa: prev.alpa + sanitizeAttendanceCount(rec.alpa),
      dispen: prev.dispen + sanitizeAttendanceCount(rec.dispen),
    });
  });

  return siswaList.map((siswa) => {
    const counts = totalsBySiswa.get(siswa.id) || EMPTY_KEHADIRAN_COUNTS;
    return {
      siswa,
      sakit: counts.sakit,
      izin: counts.izin,
      alpa: counts.alpa,
      dispen: counts.dispen,
      totalAbsen: counts.sakit + counts.izin + counts.alpa + counts.dispen,
    };
  });
}

export function sumKehadiranKeseluruhanTotals(records: KehadiranKeseluruhan[]): KehadiranCounts {
  return records.reduce<KehadiranCounts>(
    (acc, rec) => {
      if (rec.deleted_at) return acc;
      return {
        sakit: acc.sakit + sanitizeAttendanceCount(rec.sakit),
        izin: acc.izin + sanitizeAttendanceCount(rec.izin),
        alpa: acc.alpa + sanitizeAttendanceCount(rec.alpa),
        dispen: acc.dispen + sanitizeAttendanceCount(rec.dispen),
      };
    },
    { ...EMPTY_KEHADIRAN_COUNTS }
  );
}

/**
 * Execute a partitioned kehadiran_keseluruhan save plan (soft-deletes, updates, inserts).
 */
export async function executeKehadiranKeseluruhanSave(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: { from: (table: string) => any },
  plan: ReturnType<typeof partitionKehadiranKeseluruhanSave>,
  nowIso: string
): Promise<void> {
  if (plan.toSoftDeleteIds.length > 0) {
    const { error: deleteError } = await supabase
      .from('kehadiran_keseluruhan')
      .update({ deleted_at: nowIso, updated_at: nowIso })
      .in('id', plan.toSoftDeleteIds);
    if (deleteError) throw deleteError;
  }

  if (plan.toUpdate.length > 0) {
    const updateResults = await Promise.all(
      plan.toUpdate.map((item) =>
        supabase
          .from('kehadiran_keseluruhan')
          .update({
            sakit: item.sakit,
            izin: item.izin,
            alpa: item.alpa,
            dispen: item.dispen,
            updated_at: item.updated_at,
          })
          .eq('id', item.id)
      )
    );
    const failedUpdate = updateResults.find((res: { error?: unknown }) => res.error);
    if (failedUpdate?.error) throw failedUpdate.error;
  }

  if (plan.toInsert.length > 0) {
    const { error: insertError } = await supabase
      .from('kehadiran_keseluruhan')
      .insert(plan.toInsert);
    if (insertError) throw insertError;
  }
}
