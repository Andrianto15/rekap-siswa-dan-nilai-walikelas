'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Users,
  CalendarCheck2,
  GraduationCap,
  Sparkles,
  School,
  BookOpen,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  CalendarDays,
  GitFork,
  Database,
} from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import type { Semester, Kelas, Mapel, GuruKelas, GuruMapel, KehadiranKeseluruhan, Siswa } from '@/lib/types';
import { sumKehadiranKeseluruhanTotals } from '@/lib/kehadiran-keseluruhan';
import { summarizeActiveStudentsPerClass, type ClassStudentCount } from '@/lib/dashboard';

export default function DashboardPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user, profile } = useAuth();
  const { isAdmin } = useRole();
  const { error: toastError } = useToast();

  const [activeSemester, setActiveSemester] = useState<Semester | null>(null);
  const [loading, setLoading] = useState(true);

  // Guru-specific states
  const [waliKelas, setWaliKelas] = useState<Kelas | null>(null);
  const [ampuMapels, setAmpuMapels] = useState<Mapel[]>([]);
  const [studentCount, setStudentCount] = useState<number>(0);
  const [monthlyAbsences, setMonthlyAbsences] = useState<{ sakit: number; izin: number; alpa: number; dispen: number }>({
    sakit: 0,
    izin: 0,
    alpa: 0,
    dispen: 0,
  });

  // Admin-specific stats
  const [adminStats, setAdminStats] = useState<{
    totalKelas: number;
    totalGuru: number;
    totalSiswa: number;
    totalMapel: number;
  }>({
    totalKelas: 0,
    totalGuru: 0,
    totalSiswa: 0,
    totalMapel: 0,
  });
  const [classStudentCounts, setClassStudentCounts] = useState<ClassStudentCount[]>([]);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      // 1. Get active semester
      const { data: semData } = await supabase
        .from('semester')
        .select(`*, tahun_ajaran (*)`)
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (semData) {
        setActiveSemester(semData as unknown as Semester);

        if (isAdmin) {
          // Admin Stats
          const [kRes, gRes, sRes, mRes] = await Promise.all([
            supabase.from('kelas').select('id, nama').is('deleted_at', null).order('nama', { ascending: true }),
            supabase.from('profiles').select('id', { count: 'exact', head: true }).is('deleted_at', null),
            supabase.from('siswa').select('id, kelas_id').eq('semester_id', semData.id).is('deleted_at', null),
            supabase.from('mapel').select('id', { count: 'exact', head: true }).is('deleted_at', null),
          ]);

          const kelasList = (kRes.data || []) as Pick<Kelas, 'id' | 'nama'>[];
          const siswaList = (sRes.data || []) as Pick<Siswa, 'kelas_id'>[];

          setAdminStats({
            totalKelas: kelasList.length,
            totalGuru: gRes.count || 0,
            totalSiswa: siswaList.length,
            totalMapel: mRes.count || 0,
          });
          setClassStudentCounts(summarizeActiveStudentsPerClass(kelasList, siswaList));
        }

        // Guru Stats
        if (user) {
          // Wali Kelas assignment
          const { data: wkData } = await supabase
            .from('guru_kelas')
            .select(`*, kelas (*)`)
            .eq('guru_id', user.id)
            .eq('semester_id', semData.id)
            .is('deleted_at', null)
            .single();

          if (wkData && (wkData as unknown as GuruKelas).kelas) {
            const currentKelas = (wkData as unknown as GuruKelas).kelas as Kelas;
            setWaliKelas(currentKelas);

            // Student count for this class
            const { count: sCount, data: sData } = await supabase
              .from('siswa')
              .select('id', { count: 'exact' })
              .eq('kelas_id', currentKelas.id)
              .eq('semester_id', semData.id)
              .is('deleted_at', null);

            setStudentCount(sCount || 0);

            // Current month attendance records from kehadiran_keseluruhan
            if (sData && sData.length > 0) {
              const now = new Date();
              const year = now.getFullYear();
              const month = now.getMonth() + 1;

              const sIds = sData.map((s) => s.id);
              const { data: attData } = await supabase
                .from('kehadiran_keseluruhan')
                .select('*')
                .eq('semester_id', semData.id)
                .eq('tahun', year)
                .eq('bulan', month)
                .in('siswa_id', sIds)
                .is('deleted_at', null);

              setMonthlyAbsences(
                sumKehadiranKeseluruhanTotals((attData || []) as unknown as KehadiranKeseluruhan[])
              );
            }
          }

          // Mata Pelajaran yang diampu
          const { data: gmData } = await supabase
            .from('guru_mapel')
            .select(`*, mapel (*)`)
            .eq('guru_id', user.id)
            .eq('semester_id', semData.id)
            .is('deleted_at', null);

          if (gmData) {
            const mapels = gmData
              .map((item) => (item as unknown as GuruMapel).mapel)
              .filter(Boolean) as Mapel[];
            setAmpuMapels(mapels);
          }
        }
      }
    } catch (err: unknown) {
      toastError('Gagal Mengambil Data Dashboard', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [supabase, user, isAdmin, toastError]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const currentMonthName = useMemo(() => {
    return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date());
  }, []);

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#36648b] via-[#4682b4] to-[#0ea5e9] p-6 md:p-8 text-white shadow-xl shadow-[#4682b4]/20">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-semibold text-white inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                {activeSemester
                  ? `Semester ${activeSemester.tipe.toUpperCase()} ${activeSemester.tahun_ajaran?.nama || ''}`
                  : 'Memuat Semester...'}
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
              Selamat Datang, {profile?.full_name || 'Bapak/Ibu Guru'}!
            </h1>
            <p className="text-blue-100 text-sm mt-1 max-w-xl">
              Portal Rekap Kehadiran dan Penilaian Siswa. Pantau presensi dan hasil belajar kelas binaan secara terpadu.
            </p>
          </div>

          {/* Quick status pill */}
          <div className="bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/10 flex flex-col gap-1 min-w-[200px]">
            <span className="text-[11px] text-blue-200 uppercase font-bold tracking-wider">
              Status Penugasan
            </span>
            <p className="text-sm font-bold text-white">
              {waliKelas ? `Wali Kelas ${waliKelas.nama}` : isAdmin ? 'Administrator Sistem' : 'Belum Ditugaskan'}
            </p>
            {ampuMapels.length > 0 && (
              <p className="text-xs text-blue-200 truncate max-w-[220px]">
                Mengajar: {ampuMapels.map((m) => m.nama).join(', ')}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Admin Stats Grid (If Admin) */}
      {isAdmin && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Statistik Master Data Sekolah
            </h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold mb-2">
                <School className="w-5 h-5" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Kelas</p>
              <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">{adminStats.totalKelas}</p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-[#4682b4]/10 dark:bg-[#4682b4]/20 text-[#4682b4] dark:text-[#6ba3ce] flex items-center justify-center font-bold mb-2">
                <UserCheck className="w-5 h-5" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Guru / Akun</p>
              <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">{adminStats.totalGuru}</p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold mb-2">
                <Users className="w-5 h-5" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Siswa Aktif</p>
              <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">{adminStats.totalSiswa}</p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold mb-2">
                <BookOpen className="w-5 h-5" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Mata Pelajaran</p>
              <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">{adminStats.totalMapel}</p>
            </div>
          </div>

          <div className="mt-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Siswa Aktif per Kelas
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                {loading ? 'Memuat...' : `${classStudentCounts.length} kelas`}
              </span>
            </div>

            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse"
                  />
                ))}
              </div>
            ) : classStudentCounts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada kelas terdaftar.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {classStudentCounts.map((item) => (
                  <div
                    key={item.id}
                    aria-label={`Jumlah siswa aktif kelas ${item.nama}: ${item.count}`}
                    className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                      {item.nama}
                    </span>
                    <span className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                      {item.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Guru / Wali Kelas Monthly Attendance Summary */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <CalendarCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Presensi Kelas {waliKelas ? waliKelas.nama : ''} ({currentMonthName})
            </h2>
          </div>
          <Link href="/kehadiran" className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-semibold inline-flex items-center gap-1">
            <span>Lihat Rekap Lengkap</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Siswa di Kelas</span>
              <Badge variant="default" size="sm">Binaan</Badge>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-slate-100">{loading ? '...' : studentCount}</p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">Siswa terdaftar aktif</p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Sakit (S)</span>
              <Badge variant="sakit" size="sm">Bulan Ini</Badge>
            </div>
            <p className="text-2xl font-black text-amber-600 dark:text-amber-400">{loading ? '...' : monthlyAbsences.sakit}</p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">Hari tidak hadir</p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Izin (I)</span>
              <Badge variant="izin" size="sm">Bulan Ini</Badge>
            </div>
            <p className="text-2xl font-black text-blue-600 dark:text-blue-400">{loading ? '...' : monthlyAbsences.izin}</p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">Hari dengan keterangan</p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Alpa (A)</span>
              <Badge variant="alpa" size="sm">Bulan Ini</Badge>
            </div>
            <p className="text-2xl font-black text-rose-600 dark:text-rose-400">{loading ? '...' : monthlyAbsences.alpa}</p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">Tanpa keterangan</p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Dispen (D)</span>
              <Badge variant="dispen" size="sm">Bulan Ini</Badge>
            </div>
            <p className="text-2xl font-black text-teal-600 dark:text-teal-400">{loading ? '...' : monthlyAbsences.dispen}</p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">Dispensasi resmi</p>
          </div>
        </div>
      </div>

      {/* Quick Action Navigation Grid */}
      <div>
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-3">
          Aksi Cepat & Navigasi
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Link
            href="/kehadiran/input"
            className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 hover:shadow-md transition group flex flex-col justify-between"
          >
            <div>
              <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
                <CalendarCheck2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition">
                Input Kehadiran Hari Ini
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Catat presensi harian atau perbarui grid absensi bulanan siswa kelas binaan.
              </p>
            </div>
            <div className="mt-4 flex items-center text-xs font-bold text-blue-600 dark:text-blue-400 gap-1">
              <span>Buka Presensi</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition" />
            </div>
          </Link>

          <Link
            href="/nilai/input"
            className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#4682b4] dark:hover:border-[#6ba3ce] hover:shadow-md transition group flex flex-col justify-between"
          >
            <div>
              <div className="w-11 h-11 rounded-2xl bg-[#4682b4]/10 dark:bg-[#4682b4]/20 text-[#4682b4] dark:text-[#6ba3ce] flex items-center justify-center mb-3 group-hover:scale-105 transition">
                <GraduationCap className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#4682b4] dark:group-hover:text-[#6ba3ce] transition">
                Input Nilai Siswa
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Masukkan nilai per komponen (UH/UTS/UAS), hitung rata-rata, dan tentukan nilai akhir.
              </p>
            </div>
            <div className="mt-4 flex items-center text-xs font-bold text-[#4682b4] dark:text-[#6ba3ce] gap-1">
              <span>Buka Penilaian</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition" />
            </div>
          </Link>

          <Link
            href="/siswa"
            className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 dark:hover:border-emerald-500 hover:shadow-md transition group flex flex-col justify-between"
          >
            <div>
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3 group-hover:scale-105 transition">
                <Users className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition">
                Kelola Data Siswa
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Lihat daftar nama siswa, tambah siswa baru, atau impor data massal dari file Excel.
              </p>
            </div>
            <div className="mt-4 flex items-center text-xs font-bold text-emerald-600 dark:text-emerald-400 gap-1">
              <span>Buka Data Siswa</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition" />
            </div>
          </Link>
        </div>
      </div>

      {/* Admin Quick Links (If Admin) */}
      {isAdmin && (
        <div className="bg-slate-100/70 dark:bg-slate-900/60 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Pintasan Menu Administrator
            </h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <Link
              href="/admin/periode"
              className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 text-center flex flex-col items-center gap-1.5 transition text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
            >
              <CalendarDays className="w-5 h-5 text-slate-500 dark:text-slate-400" />
              <span className="text-xs font-semibold">Tahun & Sem</span>
            </Link>

            <Link
              href="/admin/kelas"
              className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 text-center flex flex-col items-center gap-1.5 transition text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
            >
              <School className="w-5 h-5 text-slate-500 dark:text-slate-400" />
              <span className="text-xs font-semibold">Master Kelas</span>
            </Link>

            <Link
              href="/admin/mapel"
              className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 text-center flex flex-col items-center gap-1.5 transition text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
            >
              <BookOpen className="w-5 h-5 text-slate-500 dark:text-slate-400" />
              <span className="text-xs font-semibold">Master Mapel</span>
            </Link>

            <Link
              href="/admin/users"
              className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 text-center flex flex-col items-center gap-1.5 transition text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
            >
              <UserCheck className="w-5 h-5 text-slate-500 dark:text-slate-400" />
              <span className="text-xs font-semibold">Kelola User</span>
            </Link>

            <Link
              href="/admin/mapping"
              className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 text-center flex flex-col items-center gap-1.5 transition text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
            >
              <GitFork className="w-5 h-5 text-slate-500 dark:text-slate-400" />
              <span className="text-xs font-semibold">Mapping Guru</span>
            </Link>

            <Link
              href="/admin/data"
              className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 text-center flex flex-col items-center gap-1.5 transition text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
            >
              <Database className="w-5 h-5 text-slate-500 dark:text-slate-400" />
              <span className="text-xs font-semibold">Semua Data</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
