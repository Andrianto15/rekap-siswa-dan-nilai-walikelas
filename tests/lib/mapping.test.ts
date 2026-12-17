import { partitionGuruMapelAssignments } from '@/lib/mapping';

describe('partitionGuruMapelAssignments', () => {
  it('partitions new inserts, soft-deleted restores, and already-active classes while deduplicating input', () => {
    const result = partitionGuruMapelAssignments({
      guruId: 'g-1',
      mapelId: 'm-1',
      semesterId: 'sem-1',
      kelasIds: ['k-1', 'k-2', 'k-3', 'k-3'],
      existingRows: [
        { id: 'row-active', kelas_id: 'k-1', deleted_at: null },
        { id: 'row-deleted', kelas_id: 'k-2', deleted_at: '2026-01-01T00:00:00Z' },
        { id: 'row-deleted-dup', kelas_id: 'k-1', deleted_at: '2026-01-01T00:00:00Z' },
      ],
      timestamp: '2026-12-17T12:00:00Z',
    });

    expect(result.alreadyActiveCount).toBe(1);
    expect(result.toRestoreIds).toEqual(['row-deleted']);
    expect(result.toInsert).toEqual([
      {
        guru_id: 'g-1',
        mapel_id: 'm-1',
        kelas_id: 'k-3',
        semester_id: 'sem-1',
        updated_at: '2026-12-17T12:00:00Z',
      },
    ]);
  });
});
