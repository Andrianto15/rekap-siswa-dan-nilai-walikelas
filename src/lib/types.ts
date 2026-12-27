export type Role = 'admin' | 'guru';

export type SemesterTipe = 'ganjil' | 'genap';

export type KehadiranStatus = 'S' | 'I' | 'A' | 'D';

export interface Profile {
  id: string;
  full_name: string;
  role: Role;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface TahunAjaran {
  id: string;
  nama: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface Semester {
  id: string;
  tahun_ajaran_id: string;
  tipe: SemesterTipe;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  tahun_ajaran?: TahunAjaran;
}

export interface Kelas {
  id: string;
  nama: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface Mapel {
  id: string;
  nama: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface GuruKelas {
  id: string;
  guru_id: string;
  kelas_id: string;
  semester_id: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  guru?: Profile;
  kelas?: Kelas;
  semester?: Semester;
}

export interface GuruMapel {
  id: string;
  guru_id: string;
  mapel_id: string;
  kelas_id?: string | null;
  semester_id: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  guru?: Profile;
  mapel?: Mapel;
  kelas?: Kelas;
  semester?: Semester;
}

export type JenisKelamin = 'L' | 'P';

export interface Siswa {
  id: string;
  nama: string;
  nis: string;
  nisn?: string | null;
  jenis_kelamin?: JenisKelamin | null;
  kelas_id: string;
  semester_id: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  kelas?: Kelas;
}

export interface Kehadiran {
  id: string;
  siswa_id: string;
  semester_id: string;
  mapel_id?: string | null;
  tanggal: string; // YYYY-MM-DD
  status: KehadiranStatus;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  siswa?: Siswa;
  mapel?: Mapel;
}

export interface KehadiranKeseluruhan {
  id: string;
  siswa_id: string;
  semester_id: string;
  tahun: number;
  bulan: number;
  sakit: number;
  izin: number;
  alpa: number;
  dispen: number;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  siswa?: Siswa;
}

export interface KomponenNilai {
  id: string;
  mapel_id: string;
  guru_id: string;
  semester_id: string;
  nama: string;
  urutan: number;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface Nilai {
  id: string;
  siswa_id: string;
  komponen_nilai_id: string;
  semester_id: string;
  nilai: number;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  komponen?: KomponenNilai;
}

export interface NilaiAkhir {
  id: string;
  siswa_id: string;
  mapel_id: string;
  guru_id: string;
  semester_id: string;
  rata_rata: number;
  nilai_akhir: number;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  siswa?: Siswa;
  mapel?: Mapel;
}

export type MekanismeInputNilai = 'manual' | 'tugas_toggle';

export type ModeNilaiAkhir = 'rata_rata' | 'berbobot';

export interface KonfigurasiPenilaianGuru {
  id?: string;
  guru_id?: string;
  semester_id?: string;
  mekanisme_input: MekanismeInputNilai;
  mode_nilai_akhir: ModeNilaiAkhir;
  bobot_tugas: number;
  bobot_ujian: number;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

// Rekap Kehadiran Data Structure
export interface RekapKehadiranSiswa {
  siswa: Siswa;
  sakit: number;
  izin: number;
  alpa: number;
  dispen: number;
  totalAbsen: number;
}

// Rekap Nilai Data Structure
export interface RekapNilaiSiswa {
  siswa: Siswa;
  nilaiKomponen: Record<string, number | null>; // key: komponen_nilai_id
  rataRata: number;
  nilaiAkhir: number;
  ranking?: number;
  kehadiranMapel?: {
    sakit: number;
    izin: number;
    alpa: number;
    dispen: number;
    totalAbsen: number;
  };
}
