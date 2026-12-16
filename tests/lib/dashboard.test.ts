import { summarizeActiveStudentsPerClass } from '@/lib/dashboard';

describe('summarizeActiveStudentsPerClass', () => {
  it('menghitung jumlah siswa aktif per kelas termasuk kelas dengan 0 siswa', () => {
    const kelasList = [
      { id: 'k1', nama: 'X APAT' },
      { id: 'k2', nama: 'XI APAT' },
      { id: 'k3', nama: 'XII APAT' },
    ];
    const siswaList = [
      { kelas_id: 'k1' },
      { kelas_id: 'k1' },
      { kelas_id: 'k3' },
    ];

    expect(summarizeActiveStudentsPerClass(kelasList, siswaList)).toEqual([
      { id: 'k1', nama: 'X APAT', count: 2 },
      { id: 'k2', nama: 'XI APAT', count: 0 },
      { id: 'k3', nama: 'XII APAT', count: 1 },
    ]);
  });

  it('mengabaikan siswa dengan kelas_id di luar kelasList aktif dan menangani array kosong', () => {
    expect(summarizeActiveStudentsPerClass([], [{ kelas_id: 'k1' }])).toEqual([]);
    expect(
      summarizeActiveStudentsPerClass(
        [{ id: 'k1', nama: 'X APAT' }],
        [{ kelas_id: 'k-deleted' }, { kelas_id: 'k1' }]
      )
    ).toEqual([{ id: 'k1', nama: 'X APAT', count: 1 }]);
  });
});
