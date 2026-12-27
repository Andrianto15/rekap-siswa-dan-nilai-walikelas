'use client';

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  GraduationCap,
  Download,
  ChevronDown,
  Plus,
  Trophy,
  Award,
  TrendingUp,
  BarChart3,
} from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Button, getButtonClasses } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableEmpty } from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';
import { exportMultiSheetToExcel, exportToExcel } from '@/lib/excel';
import {
  buildRekapNilaiList,
  buildRekapNilaiSheetData,
  getPredikatInfo,
} from '@/lib/rekap-nilai-export';
import { chunkArray } from '@/lib/nilai-excel';
import {
  DEFAULT_KONFIGURASI_PENILAIAN,
  normalizeKonfigurasiPenilaian,
  resolveTargetGuruId,
  type NormalizedKonfigurasiPenilaian,
} from '@/lib/penilaian-config';
import { formatNumber } from '@/lib/utils';
import type { Siswa, Kelas, Mapel, Semester, KomponenNilai, Nilai, NilaiAkhir, Kehadiran, GuruKelas, GuruMapel, KonfigurasiPenilaianGuru, RekapNilaiSiswa } from '@/lib/types';

export default function RekapNilaiPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user } = useAuth();
  const { isAdmin } = useRole();
  const { success: toastSuccess, error: toastError } = useToast();

  const [activeSemester, setActiveSemester] = useState<Semester | null>(null);
  const [kelasList, setKelasList] = useState<Kelas[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<string>('');

  const [mapelList, setMapelList] = useState<Mapel[]>([]);
  const [selectedMapelId, setSelectedMapelId] = useState<string>('');

  const [siswaList, setSiswaList] = useState<Siswa[]>([]);
  const [komponenList, setKomponenList] = useState<KomponenNilai[]>([]);
  const [nilaiList, setNilaiList] = useState<Nilai[]>([]);
  const [nilaiAkhirList, setNilaiAkhirList] = useState<NilaiAkhir[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<Kehadiran[]>([]);
  const [mappedGuruId, setMappedGuruId] = useState<string | null>(null);
  const [mappedGuruLoadedKey, setMappedGuruLoadedKey] = useState<string>('');
  const [gradingConfig, setGradingConfig] = useState<NormalizedKonfigurasiPenilaian>(DEFAULT_KONFIGURASI_PENILAIAN);
  const [loading, setLoading] = useState(true);

  // Sorting mode: 'ranking' (highest final score first) or 'alphabetical' (by name)
  const [sortMode, setSortMode] = useState<'ranking' | 'alphabetical'>('ranking');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingAll, setExportingAll] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [exportMenuOpen]);

  // 1. Initial metadata
  const initData = useCallback(async () => {
    try {
      const { data: semData } = await supabase
        .from('semester')
        .select(`*, tahun_ajaran (*)`)
        .eq('is_active', true)
        .is('deleted_at', null)
        .single();

      if (semData) {
        setActiveSemester(semData as unknown as Semester);

        // Fetch Kelas
        const { data: kData } = await supabase
          .from('kelas')
          .select('*')
          .is('deleted_at', null)
          .order('nama', { ascending: true });
        if (kData) setKelasList(kData);

        // Fetch Mapel
        const { data: mData } = await supabase
          .from('mapel')
          .select('*')
          .is('deleted_at', null)
          .order('nama', { ascending: true });
        if (mData) setMapelList(mData);

        if (user && !isAdmin) {
          const { data: guruKelasData } = await supabase
            .from('guru_kelas')
            .select('*')
            .eq('guru_id', user.id)
            .eq('semester_id', semData.id)
            .is('deleted_at', null)
            .single();

          if (guruKelasData) {
            setSelectedKelasId((guruKelasData as GuruKelas).kelas_id);
          } else if (kData && kData.length > 0) {
            setSelectedKelasId(kData[0].id);
          }

          const { data: guruMapelData } = await supabase
            .from('guru_mapel')
            .select('*')
            .eq('guru_id', user.id)
            .eq('semester_id', semData.id)
            .is('deleted_at', null)
            .limit(1)
            .single();

          if (guruMapelData) {
            setSelectedMapelId((guruMapelData as GuruMapel).mapel_id);
          } else if (mData && mData.length > 0) {
            setSelectedMapelId(mData[0].id);
          }
        } else {
          if (kData && kData.length > 0) setSelectedKelasId(kData[0].id);
          if (mData && mData.length > 0) setSelectedMapelId(mData[0].id);
        }
      }
    } catch (err: unknown) {
      toastError('Gagal Mengambil Data Awal', (err as Error).message);
    }
  }, [supabase, user, isAdmin, toastError]);

  const activeMappingKey =
    selectedKelasId && selectedMapelId && activeSemester
      ? `${selectedKelasId}_${selectedMapelId}_${activeSemester.id}`
      : '';

  // 1b. For admin, resolve target teacher: guru_mapel -> guru_kelas (wali kelas)
  const fetchMappedGuru = useCallback(async () => {
    if (!isAdmin || !selectedKelasId || !selectedMapelId || !activeSemester) {
      setMappedGuruId(null);
      setMappedGuruLoadedKey(activeMappingKey);
      return;
    }
    try {
      const { data: gmData } = await supabase
        .from('guru_mapel')
        .select('guru_id')
        .eq('kelas_id', selectedKelasId)
        .eq('mapel_id', selectedMapelId)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null)
        .limit(1);

      const gmGuruId = Array.isArray(gmData) ? (gmData[0] as { guru_id?: string } | undefined)?.guru_id : undefined;
      if (gmGuruId) {
        setMappedGuruId(gmGuruId);
        setMappedGuruLoadedKey(activeMappingKey);
        return;
      }

      const { data: gkData } = await supabase
        .from('guru_kelas')
        .select('guru_id')
        .eq('kelas_id', selectedKelasId)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null)
        .limit(1);

      const gkGuruId = Array.isArray(gkData) ? (gkData[0] as { guru_id?: string } | undefined)?.guru_id : undefined;
      setMappedGuruId(gkGuruId || null);
    } catch {
      setMappedGuruId(null);
    } finally {
      setMappedGuruLoadedKey(activeMappingKey);
    }
  }, [supabase, isAdmin, selectedKelasId, selectedMapelId, activeSemester, activeMappingKey]);

  // 2. Fetch components for selected mapel
  const fetchKomponen = useCallback(async () => {
    if (!selectedMapelId || !activeSemester) return;
    if (isAdmin && mappedGuruLoadedKey !== activeMappingKey) return;
    try {
      let query = supabase
        .from('komponen_nilai')
        .select('*')
        .eq('mapel_id', selectedMapelId)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null);

      if (!isAdmin && user?.id) {
        query = query.eq('guru_id', user.id);
      } else if (isAdmin && mappedGuruId) {
        query = query.eq('guru_id', mappedGuruId);
      }

      const { data, error } = await query.order('urutan', { ascending: true });

      if (error) throw error;
      setKomponenList(data || []);
    } catch (err: unknown) {
      toastError('Gagal Memuat Komponen', (err as Error).message);
    }
  }, [supabase, selectedMapelId, activeSemester, isAdmin, user, mappedGuruId, mappedGuruLoadedKey, activeMappingKey, toastError]);

  const effectiveConfigGuruId = useMemo(
    () =>
      resolveTargetGuruId({
        isAdmin,
        currentUserId: user?.id,
        guruMapelGuruId: mappedGuruId,
        komponenGuruId: komponenList[0]?.guru_id,
      }),
    [isAdmin, user, mappedGuruId, komponenList]
  );

  // 2b. Fetch grading config for effective guru & active semester
  const fetchGradingConfig = useCallback(async () => {
    if (!activeSemester || !effectiveConfigGuruId) {
      setGradingConfig(DEFAULT_KONFIGURASI_PENILAIAN);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('konfigurasi_penilaian_guru')
        .select('*')
        .eq('guru_id', effectiveConfigGuruId)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null)
        .limit(1);

      if (error) throw error;
      const row = Array.isArray(data) ? (data[0] as KonfigurasiPenilaianGuru | undefined) : undefined;
      setGradingConfig(normalizeKonfigurasiPenilaian(row));
    } catch {
      setGradingConfig(DEFAULT_KONFIGURASI_PENILAIAN);
    }
  }, [supabase, activeSemester, effectiveConfigGuruId]);

  // 3. Fetch grading, ranking, and subject attendance records
  const fetchGradingRecords = useCallback(async () => {
    if (!selectedKelasId || !selectedMapelId || !activeSemester) return;
    setLoading(true);

    try {
      // 3.1 Fetch students
      const { data: sData, error: sError } = await supabase
        .from('siswa')
        .select('*')
        .eq('kelas_id', selectedKelasId)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null)
        .order('nama', { ascending: true });

      if (sError) throw sError;
      const students = sData || [];
      setSiswaList(students);

      if (students.length > 0) {
        const studentIds = students.map((s) => s.id);

        // 3.2 Component scores
        const { data: nData, error: nError } = await supabase
          .from('nilai')
          .select('*')
          .eq('semester_id', activeSemester.id)
          .in('siswa_id', studentIds)
          .is('deleted_at', null);

        if (nError) throw nError;
        setNilaiList((nData || []) as unknown as Nilai[]);

        // 3.3 Final scores
        const { data: naData, error: naError } = await supabase
          .from('nilai_akhir')
          .select('*')
          .eq('mapel_id', selectedMapelId)
          .eq('semester_id', activeSemester.id)
          .in('siswa_id', studentIds)
          .is('deleted_at', null);

        if (naError) throw naError;
        setNilaiAkhirList((naData || []) as unknown as NilaiAkhir[]);

        // 3.4 Attendance for this subject
        const { data: attData, error: attError } = await supabase
          .from('kehadiran')
          .select('*')
          .eq('semester_id', activeSemester.id)
          .eq('mapel_id', selectedMapelId)
          .in('siswa_id', studentIds)
          .is('deleted_at', null);

        if (attError) throw attError;
        setAttendanceRecords((attData || []) as unknown as Kehadiran[]);
      } else {
        setNilaiList([]);
        setNilaiAkhirList([]);
        setAttendanceRecords([]);
      }
    } catch (err: unknown) {
      toastError('Gagal Memuat Rekap Nilai', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [supabase, selectedKelasId, selectedMapelId, activeSemester, toastError]);

  useEffect(() => {
    initData();
  }, [initData]);

  useEffect(() => {
    if (activeMappingKey) {
      fetchMappedGuru();
    }
  }, [activeMappingKey, fetchMappedGuru]);

  useEffect(() => {
    if (selectedMapelId && activeSemester) {
      fetchKomponen();
    }
  }, [selectedMapelId, activeSemester, fetchKomponen]);

  useEffect(() => {
    if (activeSemester && effectiveConfigGuruId && (!isAdmin || mappedGuruLoadedKey === activeMappingKey)) {
      fetchGradingConfig();
    }
  }, [activeSemester, effectiveConfigGuruId, isAdmin, mappedGuruLoadedKey, activeMappingKey, fetchGradingConfig]);

  useEffect(() => {
    if (selectedKelasId && selectedMapelId && activeSemester) {
      fetchGradingRecords();
    }
  }, [selectedKelasId, selectedMapelId, activeSemester, fetchGradingRecords]);

  // Aggregate and rank data with subject attendance
  const rankedData: RekapNilaiSiswa[] = useMemo(
    () =>
      buildRekapNilaiList({
        siswaList,
        komponenList,
        nilaiList,
        nilaiAkhirList,
        attendanceRecords,
        sortMode,
        gradingConfig,
      }),
    [siswaList, komponenList, nilaiList, nilaiAkhirList, attendanceRecords, sortMode, gradingConfig]
  );

  // Statistics summaries
  const validScores = useMemo(
    () => rankedData.map((d) => d.nilaiAkhir).filter((val) => val > 0),
    [rankedData]
  );

  const classAverage = useMemo(() => {
    if (!validScores.length) return 0;
    const sum = validScores.reduce((acc, v) => acc + v, 0);
    return parseFloat((sum / validScores.length).toFixed(1));
  }, [validScores]);

  const maxScore = useMemo(() => {
    if (!validScores.length) return 0;
    return Math.max(...validScores);
  }, [validScores]);

  const minScore = useMemo(() => {
    if (!validScores.length) return 0;
    return Math.min(...validScores);
  }, [validScores]);

  const getPredikat = getPredikatInfo;

  const currentKelasName = kelasList.find((k) => k.id === selectedKelasId)?.nama || 'Kelas';
  const currentMapelName = mapelList.find((m) => m.id === selectedMapelId)?.nama || 'Mapel';

  // Export single class to Excel (T-042)
  const handleExportCurrentClassExcel = async () => {
    setExportMenuOpen(false);
    if (!rankedData.length) {
      toastError('Tidak Ada Data', 'Tidak ada data nilai untuk diekspor.');
      return;
    }

    const alphabeticalData = [...rankedData].sort((a, b) =>
      a.siswa.nama.localeCompare(b.siswa.nama)
    );
    const { headers, rows } = buildRekapNilaiSheetData(alphabeticalData, komponenList);

    await exportToExcel(
      `Rekap_Nilai_${currentKelasName}_${currentMapelName}.xlsx`,
      currentKelasName,
      rows,
      headers
    );

    toastSuccess('Ekspor Berhasil', 'File rekap nilai berhasil diunduh.');
  };

  // Export all classes into 1 multi-sheet Excel workbook
  const handleExportAllClassesExcel = async () => {
    setExportMenuOpen(false);
    if (!activeSemester || !selectedMapelId || !kelasList.length) {
      toastError('Tidak Ada Data', 'Kelas atau mata pelajaran belum tersedia.');
      return;
    }

    setExportingAll(true);
    try {
      const kelasIds = kelasList.map((k) => k.id);

      const students: Siswa[] = [];
      for (const kelasChunk of chunkArray(kelasIds, 5)) {
        const { data: chunkStudents, error: sError } = await supabase
          .from('siswa')
          .select('*')
          .eq('semester_id', activeSemester.id)
          .in('kelas_id', kelasChunk)
          .is('deleted_at', null)
          .order('nama', { ascending: true });

        if (sError) throw sError;
        if (chunkStudents) students.push(...(chunkStudents as Siswa[]));
      }

      if (!students.length) {
        toastError('Tidak Ada Data', 'Tidak ada data siswa di seluruh kelas untuk diekspor.');
        return;
      }

      const allStudentIds = students.map((s) => s.id);
      const komponenIds = komponenList.map((k) => k.id);

      const allNilai: Nilai[] = [];
      const allNilaiAkhir: NilaiAkhir[] = [];
      const allAttendance: Kehadiran[] = [];

      // Query in chunks of 100 students so multi-class exports never hit PostgREST's 1,000-row cap.
      for (const studentChunk of chunkArray(allStudentIds, 100)) {
        const [nilaiRes, nilaiAkhirRes, attRes] = await Promise.all([
          komponenIds.length > 0
            ? supabase
                .from('nilai')
                .select('*')
                .eq('semester_id', activeSemester.id)
                .in('komponen_nilai_id', komponenIds)
                .in('siswa_id', studentChunk)
                .is('deleted_at', null)
            : Promise.resolve({ data: [], error: null }),
          supabase
            .from('nilai_akhir')
            .select('*')
            .eq('mapel_id', selectedMapelId)
            .eq('semester_id', activeSemester.id)
            .in('siswa_id', studentChunk)
            .is('deleted_at', null),
          supabase
            .from('kehadiran')
            .select('*')
            .eq('semester_id', activeSemester.id)
            .eq('mapel_id', selectedMapelId)
            .in('siswa_id', studentChunk)
            .is('deleted_at', null),
        ]);

        if (nilaiRes.error) throw nilaiRes.error;
        if (nilaiAkhirRes.error) throw nilaiAkhirRes.error;
        if (attRes.error) throw attRes.error;

        if (nilaiRes.data) allNilai.push(...(nilaiRes.data as unknown as Nilai[]));
        if (nilaiAkhirRes.data) allNilaiAkhir.push(...(nilaiAkhirRes.data as unknown as NilaiAkhir[]));
        if (attRes.data) allAttendance.push(...(attRes.data as unknown as Kehadiran[]));
      }

      const sheets = kelasList
        .map((kelas) => {
          const classStudents = students.filter((s) => s.kelas_id === kelas.id);
          if (!classStudents.length) return null;

          const classStudentIds = new Set(classStudents.map((s) => s.id));
          const classRanked = buildRekapNilaiList({
            siswaList: classStudents,
            komponenList,
            nilaiList: allNilai.filter((n) => classStudentIds.has(n.siswa_id)),
            nilaiAkhirList: allNilaiAkhir.filter((na) => classStudentIds.has(na.siswa_id)),
            attendanceRecords: allAttendance.filter((a) => classStudentIds.has(a.siswa_id)),
            sortMode: 'alphabetical',
            gradingConfig,
          });

          const { headers, rows } = buildRekapNilaiSheetData(classRanked, komponenList);
          return {
            sheetName: kelas.nama,
            headers,
            data: rows,
          };
        })
        .filter((sheet): sheet is NonNullable<typeof sheet> => sheet !== null);

      if (!sheets.length) {
        toastError('Tidak Ada Data', 'Tidak ada data siswa di seluruh kelas untuk diekspor.');
        return;
      }

      await exportMultiSheetToExcel(
        `Rekap_Nilai_Semua_Kelas_${currentMapelName}.xlsx`,
        sheets
      );

      toastSuccess(
        'Ekspor Berhasil',
        `File rekap nilai ${sheets.length} kelas berhasil diunduh.`
      );
    } catch (err: unknown) {
      toastError('Gagal Ekspor Excel', (err as Error).message);
    } finally {
      setExportingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-brand/10 dark:bg-brand/20 text-brand rounded-xl">
              <GraduationCap className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Rekap Nilai & Ranking</h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Rekapitulasi perolehan nilai, ranking siswa, dan absensi per mata pelajaran.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative" ref={exportMenuRef}>
            <Button
              variant="outline"
              size="sm"
              disabled={exportingAll}
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              leftIcon={<Download className="w-4 h-4 text-slate-600 dark:text-slate-300" />}
              rightIcon={<ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />}
              onClick={() => setExportMenuOpen((prev) => !prev)}
            >
              {exportingAll ? 'Menyiapkan Excel...' : 'Unduh Excel'}
            </Button>

            {exportMenuOpen && (
              <div
                role="menu"
                aria-label="Pilihan Unduh Excel"
                className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1.5 z-30"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportCurrentClassExcel}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer flex flex-col justify-center"
                >
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Kelas Ini ({currentKelasName})
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    1 sheet untuk kelas aktif
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportAllClassesExcel}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer flex flex-col justify-center border-t border-slate-100 dark:border-slate-800"
                >
                  <span className="text-xs font-semibold text-brand">
                    Semua Kelas ({kelasList.length} Kelas)
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    1 file, dipisah per sheet tiap kelas
                  </span>
                </button>
              </div>
            )}
          </div>

          <Link
            href="/nilai/input"
            className={getButtonClasses({ variant: 'primary', size: 'sm' })}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Input &amp; Atur Nilai</span>
          </Link>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-brand/10 dark:bg-brand/20 text-brand flex items-center justify-center font-bold">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Rata-Rata Kelas</p>
            <p className="text-lg font-bold text-brand">
              {classAverage > 0 ? formatNumber(classAverage, 1) : '-'}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Nilai Tertinggi</p>
            <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
              {maxScore > 0 ? formatNumber(maxScore, 1) : '-'}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Nilai Terendah</p>
            <p className="text-lg font-bold text-amber-600 dark:text-amber-400">
              {minScore > 0 ? formatNumber(minScore, 1) : '-'}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-brand/10 dark:bg-brand/20 text-brand flex items-center justify-center font-bold">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Siswa Dinilai</p>
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {validScores.length} / {siswaList.length}
            </p>
          </div>
        </div>
      </div>

      {/* Filter and Sorting Options */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Kelas:</span>
            <div className="w-36">
              <Select
                aria-label="Pilih Kelas"
                value={selectedKelasId}
                onChange={(e) => setSelectedKelasId(e.target.value)}
                options={kelasList.map((k) => ({
                  value: k.id,
                  label: k.nama,
                }))}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Mapel:</span>
            <div className="w-48">
              <Select
                aria-label="Pilih Mata Pelajaran"
                value={selectedMapelId}
                onChange={(e) => setSelectedMapelId(e.target.value)}
                options={mapelList.map((m) => ({
                  value: m.id,
                  label: m.nama,
                }))}
              />
            </div>
          </div>
        </div>

        {/* Sort Switcher */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Urutkan:</span>
          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
            <button
              type="button"
              onClick={() => setSortMode('ranking')}
              className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                sortMode === 'ranking'
                  ? 'bg-white dark:bg-slate-700 text-brand shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Ranking (Tertinggi)
            </button>
            <button
              type="button"
              onClick={() => setSortMode('alphabetical')}
              className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                sortMode === 'alphabetical'
                  ? 'bg-white dark:bg-slate-700 text-brand shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Nama Siswa (A-Z)
            </button>
          </div>
        </div>
      </div>

      {/* Grading Composition Indicator */}
      {gradingConfig.mode_nilai_akhir === 'berbobot' && (
        <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200 font-semibold">
            Komposisi Nilai: {gradingConfig.bobot_tugas}% Tugas / {gradingConfig.bobot_ujian}% UTS &amp; UAS
          </span>
        </div>
      )}

      {/* Table */}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-20 text-center">Peringkat</TableHead>
            <TableHead className="w-32">NISN</TableHead>
            <TableHead className="w-28">NIS</TableHead>
            <TableHead>Nama Siswa</TableHead>
            {komponenList.map((comp) => (
              <TableHead key={comp.id} className="text-center">
                {comp.nama}
              </TableHead>
            ))}
            <TableHead className="text-center w-28 bg-slate-100/60">Rata-Rata</TableHead>
            <TableHead className="text-center w-28 bg-blue-50/60 text-blue-900">Nilai Akhir</TableHead>
            <TableHead className="text-center w-36">Predikat</TableHead>
            <TableHead className="text-center w-36 bg-amber-50/40 text-amber-900">Absensi Mapel</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableEmpty colSpan={komponenList.length + 8} message="Memuat rekap nilai..." />
          ) : rankedData.length === 0 ? (
            <TableEmpty colSpan={komponenList.length + 8} message="Belum ada siswa di kelas ini." />
          ) : (
            rankedData.map((item) => {
              const predikat = item.nilaiAkhir > 0 ? getPredikat(item.nilaiAkhir) : null;
              const att = item.kehadiranMapel;

              return (
                <TableRow key={item.siswa.id}>
                  {/* Ranking Medal Badge (T-041) */}
                  <TableCell className="text-center">
                    {item.ranking === 1 ? (
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-100 text-amber-800 font-extrabold text-xs shadow-xs" title="Juara 1">
                        🥇 1
                      </span>
                    ) : item.ranking === 2 ? (
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-200 text-slate-800 font-extrabold text-xs shadow-xs" title="Juara 2">
                        🥈 2
                      </span>
                    ) : item.ranking === 3 ? (
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-50 text-amber-900 border border-amber-300 font-extrabold text-xs shadow-xs" title="Juara 3">
                        🥉 3
                      </span>
                    ) : item.ranking ? (
                      <span className="font-semibold text-slate-500 text-xs">#{item.ranking}</span>
                    ) : (
                      <span className="text-slate-300">-</span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-slate-600 dark:text-slate-400">
                    {item.siswa.nisn || '-'}
                  </TableCell>
                  <TableCell className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {item.siswa.nis}
                  </TableCell>
                  <TableCell>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{item.siswa.nama}</span>
                  </TableCell>

                  {/* Component Scores */}
                  {komponenList.map((comp) => {
                    const score = item.nilaiKomponen[comp.id];
                    return (
                      <TableCell key={comp.id} className="text-center font-medium">
                        {typeof score === 'number' ? formatNumber(score, 1) : <span className="text-slate-400 dark:text-slate-500">-</span>}
                      </TableCell>
                    );
                  })}

                  {/* Calculated Average */}
                  <TableCell className="text-center bg-slate-50/60 dark:bg-slate-800/40 font-semibold text-slate-700 dark:text-slate-300">
                    {item.rataRata > 0 ? formatNumber(item.rataRata, 1) : <span className="text-slate-400 dark:text-slate-500">-</span>}
                  </TableCell>

                  {/* Materialized Final Score */}
                  <TableCell className="text-center bg-blue-50/30 dark:bg-blue-950/20 font-bold text-blue-900 dark:text-blue-200">
                    {item.nilaiAkhir > 0 ? (
                      <span className="px-2.5 py-1 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 font-bold text-xs">
                        {formatNumber(item.nilaiAkhir, 1)}
                      </span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">-</span>
                    )}
                  </TableCell>

                  {/* Predicate */}
                  <TableCell className="text-center">
                    {predikat ? (
                      <Badge variant={predikat.variant} size="sm">
                        {predikat.label}
                      </Badge>
                    ) : (
                      <span className="text-slate-300">-</span>
                    )}
                  </TableCell>

                  {/* Subject Attendance Information */}
                  <TableCell className="text-center bg-amber-50/20">
                    {att && att.totalAbsen > 0 ? (
                      <div className="flex items-center justify-center gap-1 font-semibold text-[11px]">
                        {att.sakit > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800" title={`Sakit: ${att.sakit}`}>
                            {att.sakit}S
                          </span>
                        )}
                        {att.izin > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800" title={`Izin: ${att.izin}`}>
                            {att.izin}I
                          </span>
                        )}
                        {att.alpa > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800" title={`Alpa: ${att.alpa}`}>
                            {att.alpa}A
                          </span>
                        )}
                        {att.dispen > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800" title={`Dispen: ${att.dispen}`}>
                            {att.dispen}D
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-emerald-600 text-xs font-medium">100% Hadir</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
