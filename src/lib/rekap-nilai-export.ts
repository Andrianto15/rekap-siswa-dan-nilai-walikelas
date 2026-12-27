import type {
  Kehadiran,
  KomponenNilai,
  KonfigurasiPenilaianGuru,
  Nilai,
  NilaiAkhir,
  RekapNilaiSiswa,
  Siswa,
} from './types';
import { calculateStudentScore } from './penilaian-config';

export interface BuildRekapNilaiParams {
  siswaList: Siswa[];
  komponenList: KomponenNilai[];
  nilaiList: Nilai[];
  nilaiAkhirList: NilaiAkhir[];
  attendanceRecords: Kehadiran[];
  sortMode: 'ranking' | 'alphabetical';
  gradingConfig?: Partial<KonfigurasiPenilaianGuru> | null;
}

/**
 * Resolve predicate info for a given final score
 */
export function getPredikatInfo(
  score: number
): { label: string; variant: 'success' | 'info' | 'warning' | 'danger' } {
  if (score >= 85) return { label: 'A (Sangat Baik)', variant: 'success' };
  if (score >= 75) return { label: 'B (Baik)', variant: 'info' };
  if (score >= 65) return { label: 'C (Cukup)', variant: 'warning' };
  return { label: 'D (Kurang)', variant: 'danger' };
}

/**
 * Resolve predicate label for Excel export
 */
export function getPredikatLabel(score: number): string {
  return getPredikatInfo(score).label;
}

/**
 * Aggregate component scores, final scores, subject attendance, and ranking for a student list
 */
export function buildRekapNilaiList({
  siswaList,
  komponenList,
  nilaiList,
  nilaiAkhirList,
  attendanceRecords,
  sortMode,
  gradingConfig,
}: BuildRekapNilaiParams): RekapNilaiSiswa[] {
  const rawList: RekapNilaiSiswa[] = siswaList.map((siswa) => {
    const nilaiKomponen: Record<string, number | null> = {};

    komponenList.forEach((comp) => {
      const record = nilaiList.find(
        (n) => n.siswa_id === siswa.id && n.komponen_nilai_id === comp.id
      );
      if (record && typeof record.nilai === 'number') {
        nilaiKomponen[comp.id] = record.nilai;
      } else {
        nilaiKomponen[comp.id] = null;
      }
    });

    const calculatedAvg = calculateStudentScore({
      komponenList,
      studentScores: nilaiKomponen,
      config: gradingConfig,
    });
    const finalScoreRecord = nilaiAkhirList.find((na) => na.siswa_id === siswa.id);
    const nilaiAkhir =
      finalScoreRecord && typeof finalScoreRecord.nilai_akhir === 'number'
        ? finalScoreRecord.nilai_akhir
        : calculatedAvg;

    const studentAtt = attendanceRecords.filter((r) => r.siswa_id === siswa.id);
    const sakit = studentAtt.filter((r) => r.status === 'S').length;
    const izin = studentAtt.filter((r) => r.status === 'I').length;
    const alpa = studentAtt.filter((r) => r.status === 'A').length;
    const dispen = studentAtt.filter((r) => r.status === 'D').length;

    return {
      siswa,
      nilaiKomponen,
      rataRata: calculatedAvg,
      nilaiAkhir,
      kehadiranMapel: {
        sakit,
        izin,
        alpa,
        dispen,
        totalAbsen: sakit + izin + alpa + dispen,
      },
    };
  });

  const sortedForRanking = [...rawList].sort((a, b) => b.nilaiAkhir - a.nilaiAkhir);
  const rankedWithPositions = sortedForRanking.map((item, idx) => ({
    ...item,
    ranking: item.nilaiAkhir > 0 ? idx + 1 : undefined,
  }));

  if (sortMode === 'alphabetical') {
    return [...rankedWithPositions].sort((a, b) => a.siswa.nama.localeCompare(b.siswa.nama));
  }

  return rankedWithPositions;
}

/**
 * Build Excel headers and rows for a single class Rekap Nilai & Ranking sheet
 */
export function buildRekapNilaiSheetData(
  rankedData: RekapNilaiSiswa[],
  komponenList: KomponenNilai[]
): { headers: string[]; rows: (string | number)[][] } {
  const compHeaders = komponenList.map((c) => c.nama);
  const headers = [
    'Peringkat',
    'NISN',
    'NIS',
    'Nama Siswa',
    ...compHeaders,
    'Rata-Rata',
    'Nilai Akhir',
    'Predikat',
    'Sakit (S)',
    'Izin (I)',
    'Alpa (A)',
    'Dispen (D)',
    'Total Absen Mapel',
  ];

  const rows = rankedData.map((item) => {
    const compScores = komponenList.map((c) => item.nilaiKomponen[c.id] ?? '-');
    const predikat = item.nilaiAkhir > 0 ? getPredikatLabel(item.nilaiAkhir) : '-';
    const att = item.kehadiranMapel;

    return [
      item.ranking || '-',
      item.siswa.nisn || '-',
      item.siswa.nis,
      item.siswa.nama,
      ...compScores,
      item.rataRata > 0 ? item.rataRata : '-',
      item.nilaiAkhir > 0 ? item.nilaiAkhir : '-',
      predikat,
      att ? att.sakit : 0,
      att ? att.izin : 0,
      att ? att.alpa : 0,
      att ? att.dispen : 0,
      att ? att.totalAbsen : 0,
    ];
  });

  return { headers, rows };
}
