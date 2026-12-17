import { partitionKehadiranSave } from '@/lib/kehadiran-save';

describe('partitionKehadiranSave', () => {
  const nowIso = '2026-12-17T06:00:00.000Z';

  it('inserts new absences, updates changed statuses, soft-deletes cleared statuses, and leaves unchanged records untouched', () => {
    const plan = partitionKehadiranSave({
      existingRecords: [
        { id: 'rec-unchanged', siswa_id: 's1', tanggal: '2026-12-01', status: 'S' },
        { id: 'rec-update', siswa_id: 's2', tanggal: '2026-12-01', status: 'S' },
        { id: 'rec-delete', siswa_id: 's3', tanggal: '2026-12-01', status: 'A' },
      ],
      desiredMap: {
        's1_2026-12-01': 'S',
        's2_2026-12-01': 'I',
        's3_2026-12-01': null,
        's4_2026-12-01': 'D',
        's5_2026-12-01': null,
      },
      semesterId: 'sem-1',
      mapelId: 'mapel-1',
      nowIso,
    });

    expect(plan.toInsert).toEqual([
      {
        siswa_id: 's4',
        semester_id: 'sem-1',
        mapel_id: 'mapel-1',
        tanggal: '2026-12-01',
        status: 'D',
      },
    ]);
    expect(plan.toUpdate).toEqual([
      {
        id: 'rec-update',
        status: 'I',
        updated_at: nowIso,
      },
    ]);
    expect(plan.toSoftDeleteIds).toEqual(['rec-delete']);
  });

  it('supports null mapelId for general attendance and keys containing underscores in siswa_id', () => {
    const plan = partitionKehadiranSave({
      existingRecords: [],
      desiredMap: {
        'siswa_01_2026-12-02': 'A',
      },
      semesterId: 'sem-1',
      mapelId: null,
      nowIso,
    });

    expect(plan.toInsert).toEqual([
      {
        siswa_id: 'siswa_01',
        semester_id: 'sem-1',
        mapel_id: null,
        tanggal: '2026-12-02',
        status: 'A',
      },
    ]);
    expect(plan.toUpdate).toEqual([]);
    expect(plan.toSoftDeleteIds).toEqual([]);
  });
});
