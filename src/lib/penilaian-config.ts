/**
 * Nama File    : penilaian-config.ts
 * Deskripsi    : Helper murni untuk konfigurasi mekanisme penilaian per guru per semester,
 *                validasi bobot, inisialisasi nilai default tugas toggle, dan kalkulasi nilai akhir.
 * Dibuat oleh  : Antigravity
 * Tanggal      : 27-12-2026
 */

import type {
  KomponenNilai,
  KonfigurasiPenilaianGuru,
  MekanismeInputNilai,
  ModeNilaiAkhir,
  Nilai,
  Siswa,
} from './types';

export interface NormalizedKonfigurasiPenilaian {
  mekanisme_input: MekanismeInputNilai;
  mode_nilai_akhir: ModeNilaiAkhir;
  bobot_tugas: number;
  bobot_ujian: number;
}

export interface DefaultKomponenSlot {
  urutan: number;
  nama: string;
}

export const TUGAS_SLOT_MIN = 1;
export const TUGAS_SLOT_MAX = 3;
export const UJIAN_SLOTS = [4, 5] as const;

export const DEFAULT_TUGAS_SCORE = 100;
export const DEFAULT_TUGAS_MISSING_SCORE = 0;

export const DEFAULT_BOBOT_TUGAS = 80;
export const DEFAULT_BOBOT_UJIAN = 20;
export const TOTAL_BOBOT_REQUIRED = 100;

export const DEFAULT_KONFIGURASI_PENILAIAN: NormalizedKonfigurasiPenilaian = {
  mekanisme_input: 'manual',
  mode_nilai_akhir: 'rata_rata',
  bobot_tugas: DEFAULT_BOBOT_TUGAS,
  bobot_ujian: DEFAULT_BOBOT_UJIAN,
};

export const DEFAULT_TUGAS_TOGGLE_KOMPONEN: readonly DefaultKomponenSlot[] = [
  { urutan: 1, nama: 'Tugas 1' },
  { urutan: 2, nama: 'Tugas 2' },
  { urutan: 3, nama: 'Tugas 3' },
  { urutan: 4, nama: 'UTS' },
  { urutan: 5, nama: 'UAS' },
];

const VALID_MEKANISME: readonly MekanismeInputNilai[] = ['manual', 'tugas_toggle'];
const VALID_MODE: readonly ModeNilaiAkhir[] = ['rata_rata', 'berbobot'];

/**
 * Mengecek apakah nomor urutan komponen termasuk slot Tugas (1–3).
 *
 * @param urutan - Nomor urutan komponen nilai (1–5)
 * @returns `true` jika urutan berada di rentang 1–3
 */
export function isTugasSlot(urutan: number): boolean {
  return urutan >= TUGAS_SLOT_MIN && urutan <= TUGAS_SLOT_MAX;
}

/**
 * Mengecek apakah nomor urutan komponen termasuk slot Ujian/UTS/UAS (4–5).
 *
 * @param urutan - Nomor urutan komponen nilai (1–5)
 * @returns `true` jika urutan bernilai 4 atau 5
 */
export function isUjianSlot(urutan: number): boolean {
  return urutan === UJIAN_SLOTS[0] || urutan === UJIAN_SLOTS[1];
}

/**
 * Menormalisasi konfigurasi penilaian agar selalu memiliki nilai enum dan bobot yang aman.
 *
 * @param config - Konfigurasi mentah dari database atau undefined/null
 * @returns Objek konfigurasi penilaian yang sudah tervalidasi dengan default aman
 */
export function normalizeKonfigurasiPenilaian(
  config?: Partial<KonfigurasiPenilaianGuru> | null
): NormalizedKonfigurasiPenilaian {
  const mekanisme_input: MekanismeInputNilai =
    config?.mekanisme_input && VALID_MEKANISME.includes(config.mekanisme_input)
      ? config.mekanisme_input
      : DEFAULT_KONFIGURASI_PENILAIAN.mekanisme_input;

  const mode_nilai_akhir: ModeNilaiAkhir =
    config?.mode_nilai_akhir && VALID_MODE.includes(config.mode_nilai_akhir)
      ? config.mode_nilai_akhir
      : DEFAULT_KONFIGURASI_PENILAIAN.mode_nilai_akhir;

  const rawTugas = config?.bobot_tugas;
  const rawUjian = config?.bobot_ujian;
  const bobotValid =
    typeof rawTugas === 'number' &&
    typeof rawUjian === 'number' &&
    Number.isInteger(rawTugas) &&
    Number.isInteger(rawUjian) &&
    rawTugas >= 0 &&
    rawTugas <= TOTAL_BOBOT_REQUIRED &&
    rawUjian >= 0 &&
    rawUjian <= TOTAL_BOBOT_REQUIRED &&
    rawTugas + rawUjian === TOTAL_BOBOT_REQUIRED;

  return {
    mekanisme_input,
    mode_nilai_akhir,
    bobot_tugas: bobotValid ? rawTugas : DEFAULT_BOBOT_TUGAS,
    bobot_ujian: bobotValid ? rawUjian : DEFAULT_BOBOT_UJIAN,
  };
}

/**
 * Memvalidasi input konfigurasi penilaian sebelum disimpan ke database.
 *
 * @param config - Objek konfigurasi penilaian yang akan disimpan
 * @returns Status validitas beserta pesan error ramah pengguna jika tidak valid
 */
export function validateKonfigurasiPenilaian(
  config: Partial<KonfigurasiPenilaianGuru>
): { valid: boolean; error?: string } {
  if (!config.mekanisme_input || !VALID_MEKANISME.includes(config.mekanisme_input)) {
    return { valid: false, error: 'Mekanisme input penilaian tidak valid.' };
  }

  if (!config.mode_nilai_akhir || !VALID_MODE.includes(config.mode_nilai_akhir)) {
    return { valid: false, error: 'Mode komposisi nilai akhir tidak valid.' };
  }

  if (config.mode_nilai_akhir === 'berbobot') {
    const { bobot_tugas, bobot_ujian } = config;
    if (
      typeof bobot_tugas !== 'number' ||
      typeof bobot_ujian !== 'number' ||
      !Number.isInteger(bobot_tugas) ||
      !Number.isInteger(bobot_ujian)
    ) {
      return { valid: false, error: 'Bobot tugas dan UTS/UAS harus berupa bilangan bulat.' };
    }
    if (
      bobot_tugas < 0 ||
      bobot_tugas > TOTAL_BOBOT_REQUIRED ||
      bobot_ujian < 0 ||
      bobot_ujian > TOTAL_BOBOT_REQUIRED
    ) {
      return { valid: false, error: 'Bobot tugas dan UTS/UAS harus berada di rentang 0–100%.' };
    }
    if (bobot_tugas + bobot_ujian !== TOTAL_BOBOT_REQUIRED) {
      return {
        valid: false,
        error: `Total bobot tugas dan UTS/UAS harus 100% (saat ini ${bobot_tugas + bobot_ujian}%).`,
      };
    }
  }

  return { valid: true };
}

function roundToOneDecimal(value: number): number {
  return parseFloat(value.toFixed(1));
}

function averageOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  const total = values.reduce((acc, v) => acc + v, 0);
  return total / values.length;
}

/**
 * Menghitung rata-rata / nilai kalkulasi seorang siswa berdasarkan mode penilaian aktif.
 *
 * @param params.komponenList - Daftar komponen nilai aktif untuk mapel tersebut
 * @param params.studentScores - Peta nilai siswa per `komponen_nilai_id`
 * @param params.config - Konfigurasi penilaian guru (default: rata-rata murni)
 * @returns Angka hasil perhitungan dibulatkan 1 desimal (0 jika belum ada nilai terisi)
 */
export function calculateStudentScore(params: {
  komponenList: Pick<KomponenNilai, 'id' | 'urutan'>[];
  studentScores: Record<string, number | '' | null | undefined>;
  config?: Partial<KonfigurasiPenilaianGuru> | null;
}): number {
  const { komponenList, studentScores, config } = params;
  const normalized = normalizeKonfigurasiPenilaian(config);

  if (normalized.mode_nilai_akhir === 'berbobot') {
    const tugasValues: number[] = [];
    const ujianValues: number[] = [];

    for (const comp of komponenList) {
      const val = studentScores[comp.id];
      if (typeof val !== 'number' || Number.isNaN(val)) continue;
      if (isTugasSlot(comp.urutan)) {
        tugasValues.push(val);
      } else if (isUjianSlot(comp.urutan)) {
        ujianValues.push(val);
      }
    }

    const tugasAvg = averageOrNull(tugasValues);
    const ujianAvg = averageOrNull(ujianValues);
    if (tugasAvg === null && ujianAvg === null) return 0;

    const weighted =
      (tugasAvg ?? 0) * (normalized.bobot_tugas / TOTAL_BOBOT_REQUIRED) +
      (ujianAvg ?? 0) * (normalized.bobot_ujian / TOTAL_BOBOT_REQUIRED);

    return roundToOneDecimal(weighted);
  }

  const allValues: number[] = [];
  for (const comp of komponenList) {
    const val = studentScores[comp.id];
    if (typeof val === 'number' && !Number.isNaN(val)) {
      allValues.push(val);
    }
  }

  const avg = averageOrNull(allValues);
  return avg === null ? 0 : roundToOneDecimal(avg);
}

/**
 * Membangun matriks skor awal untuk halaman Input Nilai sesuai mekanisme aktif.
 * Pada mode `tugas_toggle`, slot urutan 1–3 yang belum tersimpan otomatis diisi 100.
 *
 * @param params.siswaList - Daftar siswa kelas aktif
 * @param params.komponenList - Daftar komponen nilai aktif
 * @param params.existingNilai - Record nilai eksisting dari database
 * @param params.config - Konfigurasi penilaian guru
 * @returns Matriks `{ [siswa_id]: { [komponen_id]: number | '' } }`
 */
export function buildInitialScoresMapForMode(params: {
  siswaList: Pick<Siswa, 'id'>[];
  komponenList: Pick<KomponenNilai, 'id' | 'urutan'>[];
  existingNilai: Pick<Nilai, 'siswa_id' | 'komponen_nilai_id' | 'nilai'>[];
  config?: Partial<KonfigurasiPenilaianGuru> | null;
}): Record<string, Record<string, number | ''>> {
  const { siswaList, komponenList, existingNilai, config } = params;
  const normalized = normalizeKonfigurasiPenilaian(config);

  const result: Record<string, Record<string, number | ''>> = {};
  for (const siswa of siswaList) {
    result[siswa.id] = {};
  }

  for (const row of existingNilai) {
    if (result[row.siswa_id] && typeof row.nilai === 'number') {
      result[row.siswa_id][row.komponen_nilai_id] = row.nilai;
    }
  }

  if (normalized.mekanisme_input === 'tugas_toggle') {
    for (const siswa of siswaList) {
      const studentScores = result[siswa.id];
      for (const comp of komponenList) {
        if (isTugasSlot(comp.urutan) && typeof studentScores[comp.id] !== 'number') {
          studentScores[comp.id] = DEFAULT_TUGAS_SCORE;
        }
      }
    }
  }

  return result;
}

/**
 * Mengembalikan daftar komponen default mode tugas toggle yang urutannya belum ada.
 *
 * @param komponenList - Daftar komponen nilai aktif saat ini
 * @returns Array slot default yang perlu dibuat otomatis
 */
export function getMissingDefaultToggleKomponen(
  komponenList: Pick<KomponenNilai, 'urutan'>[]
): DefaultKomponenSlot[] {
  const existingOrders = new Set(komponenList.map((k) => k.urutan));
  return DEFAULT_TUGAS_TOGGLE_KOMPONEN.filter((slot) => !existingOrders.has(slot.urutan));
}

/**
 * Menentukan `guru_id` pemilik konfigurasi penilaian & komponen nilai yang aktif.
 * Untuk non-admin selalu memakai `currentUserId`; untuk admin diprioritaskan:
 * 1) `guru_mapel`, 2) `guru_kelas` (wali kelas), 3) `komponen_nilai`, 4) `currentUserId`.
 *
 * @param params - Informasi role dan kandidat guru_id dari berbagai sumber
 * @returns `guru_id` target atau string kosong jika tidak tersedia
 */
export function resolveTargetGuruId(params: {
  isAdmin: boolean;
  currentUserId?: string | null;
  guruMapelGuruId?: string | null;
  guruKelasGuruId?: string | null;
  komponenGuruId?: string | null;
}): string {
  const { isAdmin, currentUserId, guruMapelGuruId, guruKelasGuruId, komponenGuruId } = params;
  if (!isAdmin) {
    return currentUserId || '';
  }
  return guruMapelGuruId || guruKelasGuruId || komponenGuruId || currentUserId || '';
}
