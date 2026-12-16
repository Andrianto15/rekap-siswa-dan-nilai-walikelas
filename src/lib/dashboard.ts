import type { Kelas, Siswa } from './types';

export interface ClassStudentCount {
  id: string;
  nama: string;
  count: number;
}

/**
 * Mengagregasi jumlah siswa aktif per kelas berdasarkan daftar kelas aktif.
 */
export function summarizeActiveStudentsPerClass(
  kelasList: Pick<Kelas, 'id' | 'nama'>[],
  siswaList: Pick<Siswa, 'kelas_id'>[]
): ClassStudentCount[] {
  const counts = new Map<string, number>();

  for (const siswa of siswaList) {
    counts.set(siswa.kelas_id, (counts.get(siswa.kelas_id) ?? 0) + 1);
  }

  return kelasList.map((kelas) => ({
    id: kelas.id,
    nama: kelas.nama,
    count: counts.get(kelas.id) ?? 0,
  }));
}
