'use client';

import React, { useEffect, useState, useCallback, useMemo, useRef, Suspense } from 'react';
import {
  CalendarCheck2,
  Calendar as CalendarIcon,
  Grid,
  Save,
  CheckCircle2,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Layers,
  Camera,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { ScanKehadiranModal } from '@/components/kehadiran/ScanKehadiranModal';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';
import { getLocalDateString } from '@/lib/utils';
import type {
  Siswa,
  Kelas,
  Mapel,
  Semester,
  KehadiranStatus,
  KehadiranKeseluruhan,
  GuruKelas,
  GuruMapel,
} from '@/lib/types';
import {
  EMPTY_KEHADIRAN_COUNTS,
  MAX_MONTHLY_ATTENDANCE,
  buildMonthlyCountsMap,
  hasKehadiranKeseluruhanChanges,
  parseMonthYearParams,
  partitionKehadiranKeseluruhanSave,
  resolveKeseluruhanKelasAccess,
  sanitizeAttendanceCount,
  type KehadiranCounts,
} from '@/lib/kehadiran-keseluruhan';
import { partitionKehadiranSave, type ExistingKehadiranRecord } from '@/lib/kehadiran-save';

function InputKehadiranContent() {
  const supabase = useMemo(() => createClient(), []);
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { isAdmin } = useRole();
  const { success: toastSuccess, error: toastError, info: toastInfo } = useToast();

  const urlType = searchParams.get('type');
  const urlKelasId = searchParams.get('kelasId');
  const urlMapelId = searchParams.get('mapelId');
  const urlMonth = searchParams.get('month');
  const urlYear = searchParams.get('year');

  // Sub-Menu: 'mapel' (Kehadiran per Mapel) | 'keseluruhan' (Kehadiran Keseluruhan bulanan S/I/A/D)
  const [subMode, setSubMode] = useState<'mapel' | 'keseluruhan'>(
    urlType === 'keseluruhan' ? 'keseluruhan' : 'mapel'
  );

  const [activeSemester, setActiveSemester] = useState<Semester | null>(null);
  const [kelasList, setKelasList] = useState<Kelas[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<string>(urlKelasId || '');
  const [assignedKelasId, setAssignedKelasId] = useState<string | null>(null);

  // Mapel States
  const [mapelList, setMapelList] = useState<Mapel[]>([]);
  const [selectedMapelId, setSelectedMapelId] = useState<string>(urlMapelId || '');
  const [assignedMapel, setAssignedMapel] = useState<Mapel | null>(null);

  const [siswaList, setSiswaList] = useState<Siswa[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Mode: 'daily' (per tanggal) or 'grid' (per bulan)
  const [mode, setMode] = useState<'daily' | 'grid'>('daily');

  // Daily Mode States
  const todayStr = useMemo(() => getLocalDateString(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  // Map: siswa_id -> 'S' | 'I' | 'A' | 'D' | null (null means Hadir)
  const [dailyStatusMap, setDailyStatusMap] = useState<Record<string, KehadiranStatus | null>>({});
  const [initialDailyStatusMap, setInitialDailyStatusMap] = useState<Record<string, KehadiranStatus | null>>({});

  // Grid & Keseluruhan Month States
  const initialPeriod = useMemo(() => parseMonthYearParams(urlMonth, urlYear), [urlMonth, urlYear]);
  const [gridYear, setGridYear] = useState<number>(initialPeriod.year);
  const [gridMonth, setGridMonth] = useState<number>(initialPeriod.month); // 1-12
  // Map: `${siswa_id}_${dateStr}` -> 'S' | 'I' | 'A' | 'D' | null
  const [gridStatusMap, setGridStatusMap] = useState<Record<string, KehadiranStatus | null>>({});
  const [initialGridStatusMap, setInitialGridStatusMap] = useState<Record<string, KehadiranStatus | null>>({});
  // Hovered day for vertical matrix column highlight (DOM-only, zero React re-render)
  const hoveredDayRef = useRef<number | null>(null);
  const [activeGridCell, setActiveGridCell] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const gridTableRef = useRef<HTMLTableElement>(null);

  const handleColumnHover = useCallback((day: number | null) => {
    if (hoveredDayRef.current === day) return;
    const table = gridTableRef.current;
    if (table) {
      if (hoveredDayRef.current !== null) {
        table
          .querySelectorAll(`[data-day="${hoveredDayRef.current}"]`)
          .forEach((el) => el.removeAttribute('data-col-hovered'));
      }
      if (day !== null) {
        table
          .querySelectorAll(`[data-day="${day}"]`)
          .forEach((el) => el.setAttribute('data-col-hovered', 'true'));
      }
    }
    hoveredDayRef.current = day;
  }, []);

  const moveGridFocus = useCallback((nextRow: number, nextCol: number) => {
    setActiveGridCell({ row: nextRow, col: nextCol });
    const target = gridTableRef.current?.querySelector<HTMLElement>(
      `[data-grid-cell="${nextRow}-${nextCol}"]`
    );
    target?.focus();
  }, []);

  // Keseluruhan Numeric Monthly States
  const [keseluruhanRecords, setKeseluruhanRecords] = useState<KehadiranKeseluruhan[]>([]);
  const [keseluruhanCountsMap, setKeseluruhanCountsMap] = useState<Record<string, KehadiranCounts>>({});
  const [initialKeseluruhanCountsMap, setInitialKeseluruhanCountsMap] = useState<Record<string, KehadiranCounts>>({});
  const [scanModalOpen, setScanModalOpen] = useState(false);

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
          // Wali kelas mapping
          const { data: guruKelasData } = await supabase
            .from('guru_kelas')
            .select('*')
            .eq('guru_id', user.id)
            .eq('semester_id', semData.id)
            .is('deleted_at', null)
            .single();

          if (guruKelasData) {
            const mappedKelasId = (guruKelasData as GuruKelas).kelas_id;
            setAssignedKelasId(mappedKelasId);
            setSelectedKelasId(mappedKelasId);
          } else {
            setAssignedKelasId(null);
            if (urlKelasId) {
              setSelectedKelasId(urlKelasId);
            } else if (kData && kData.length > 0) {
              setSelectedKelasId(kData[0].id);
            }
          }

          // Teacher mapel mapping
          const { data: guruMapelData } = await supabase
            .from('guru_mapel')
            .select(`*, mapel (*)`)
            .eq('guru_id', user.id)
            .eq('semester_id', semData.id)
            .is('deleted_at', null)
            .limit(1)
            .single();

          if (guruMapelData && (guruMapelData as unknown as GuruMapel).mapel) {
            const mapped = (guruMapelData as unknown as GuruMapel).mapel as Mapel;
            setAssignedMapel(mapped);
            setSelectedMapelId(mapped.id);
          } else if (urlMapelId) {
            setSelectedMapelId(urlMapelId);
          } else if (mData && mData.length > 0) {
            setSelectedMapelId(mData[0].id);
          }
        } else {
          if (urlKelasId) {
            setSelectedKelasId(urlKelasId);
          } else if (kData && kData.length > 0) {
            setSelectedKelasId(kData[0].id);
          }

          if (urlMapelId) {
            setSelectedMapelId(urlMapelId);
          } else if (mData && mData.length > 0) {
            setSelectedMapelId(mData[0].id);
          }
        }
      }
    } catch (err: unknown) {
      toastError('Gagal Mengambil Data Awal', (err as Error).message);
    }
  }, [supabase, user, isAdmin, urlKelasId, urlMapelId, toastError]);

  const keseluruhanAccess = useMemo(
    () =>
      resolveKeseluruhanKelasAccess({
        isAdmin,
        kelasList,
        assignedKelasId,
        urlKelasId: isAdmin ? selectedKelasId || urlKelasId : null,
      }),
    [isAdmin, kelasList, assignedKelasId, selectedKelasId, urlKelasId]
  );

  const effectiveKelasId =
    subMode === 'keseluruhan' ? keseluruhanAccess.selectedKelasId : selectedKelasId;

  // 2. Fetch students for class
  const fetchSiswa = useCallback(async () => {
    if (!activeSemester) return;

    if (subMode === 'keseluruhan' && (!keseluruhanAccess.canAccess || !effectiveKelasId)) {
      setSiswaList([]);
      setKeseluruhanRecords([]);
      setKeseluruhanCountsMap({});
      setInitialKeseluruhanCountsMap({});
      setLoading(false);
      return;
    }

    if (!effectiveKelasId) return;

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('siswa')
        .select('*')
        .eq('kelas_id', effectiveKelasId)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null)
        .order('nama', { ascending: true });

      if (error) throw error;
      setSiswaList(data || []);
    } catch (err: unknown) {
      toastError('Gagal Memuat Siswa', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [supabase, activeSemester, subMode, keseluruhanAccess.canAccess, effectiveKelasId, toastError]);

  // 3. Fetch daily attendance records
  const fetchDailyAttendance = useCallback(async () => {
    if (subMode !== 'mapel' || !activeSemester || !siswaList.length || !selectedDate || !selectedMapelId) return;

    try {
      const siswaIds = siswaList.map((s) => s.id);
      const { data, error } = await supabase
        .from('kehadiran')
        .select('*')
        .eq('tanggal', selectedDate)
        .eq('mapel_id', selectedMapelId)
        .in('siswa_id', siswaIds)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null);

      if (error) throw error;

      const map: Record<string, KehadiranStatus | null> = {};
      siswaList.forEach((s) => {
        map[s.id] = null; // Default: Hadir
      });
      (data || []).forEach((row) => {
        map[row.siswa_id] = row.status as KehadiranStatus;
      });
      setDailyStatusMap(map);
      setInitialDailyStatusMap(map);
    } catch (err: unknown) {
      toastError('Gagal Memuat Presensi Harian', (err as Error).message);
    }
  }, [supabase, activeSemester, siswaList, selectedDate, subMode, selectedMapelId, toastError]);

  // 4. Fetch monthly grid attendance records
  const daysInMonth = useMemo(() => {
    return new Date(gridYear, gridMonth, 0).getDate();
  }, [gridYear, gridMonth]);

  const fetchMonthlyAttendance = useCallback(async () => {
    if (subMode !== 'mapel' || !activeSemester || !siswaList.length || !selectedMapelId) return;

    try {
      const siswaIds = siswaList.map((s) => s.id);
      const startDate = `${gridYear}-${String(gridMonth).padStart(2, '0')}-01`;
      const endDate = `${gridYear}-${String(gridMonth).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

      const { data, error } = await supabase
        .from('kehadiran')
        .select('*')
        .gte('tanggal', startDate)
        .lte('tanggal', endDate)
        .eq('mapel_id', selectedMapelId)
        .in('siswa_id', siswaIds)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null);

      if (error) throw error;

      const map: Record<string, KehadiranStatus | null> = {};
      (data || []).forEach((row) => {
        const key = `${row.siswa_id}_${row.tanggal}`;
        map[key] = row.status as KehadiranStatus;
      });
      setGridStatusMap(map);
      setInitialGridStatusMap(map);
    } catch (err: unknown) {
      toastError('Gagal Memuat Presensi Bulanan', (err as Error).message);
    }
  }, [supabase, activeSemester, siswaList, gridYear, gridMonth, daysInMonth, subMode, selectedMapelId, toastError]);

  const fetchKeseluruhanAttendance = useCallback(async () => {
    if (
      subMode !== 'keseluruhan' ||
      !activeSemester ||
      !keseluruhanAccess.canAccess
    ) {
      return;
    }

    if (!siswaList.length) {
      setKeseluruhanRecords([]);
      setKeseluruhanCountsMap({});
      setInitialKeseluruhanCountsMap({});
      return;
    }

    try {
      const siswaIds = siswaList.map((s) => s.id);
      const { data, error } = await supabase
        .from('kehadiran_keseluruhan')
        .select('*')
        .eq('semester_id', activeSemester.id)
        .eq('tahun', gridYear)
        .eq('bulan', gridMonth)
        .in('siswa_id', siswaIds)
        .is('deleted_at', null);

      if (error) throw error;

      const records = (data || []) as unknown as KehadiranKeseluruhan[];
      const countsMap = buildMonthlyCountsMap(siswaList, records);
      setKeseluruhanRecords(records);
      setKeseluruhanCountsMap(countsMap);
      setInitialKeseluruhanCountsMap(countsMap);
    } catch (err: unknown) {
      toastError('Gagal Memuat Presensi Bulanan', (err as Error).message);
    }
  }, [supabase, subMode, activeSemester, siswaList, keseluruhanAccess.canAccess, gridYear, gridMonth, toastError]);

  useEffect(() => {
    initData();
  }, [initData]);

  useEffect(() => {
    if (activeSemester) {
      fetchSiswa();
    }
  }, [activeSemester, fetchSiswa]);

  useEffect(() => {
    if (subMode === 'keseluruhan') {
      fetchKeseluruhanAttendance();
    } else if (mode === 'daily') {
      fetchDailyAttendance();
    } else {
      fetchMonthlyAttendance();
    }
  }, [mode, subMode, selectedMapelId, fetchDailyAttendance, fetchMonthlyAttendance, fetchKeseluruhanAttendance]);

  // Check if there are unsaved changes
  const hasDailyChanges = useMemo(() => {
    if (!siswaList.length) return false;
    return siswaList.some((s) => {
      const current = dailyStatusMap[s.id] ?? null;
      const initial = initialDailyStatusMap[s.id] ?? null;
      return current !== initial;
    });
  }, [siswaList, dailyStatusMap, initialDailyStatusMap]);

  const hasGridChanges = useMemo(() => {
    if (!siswaList.length) return false;
    for (const s of siswaList) {
      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${gridYear}-${String(gridMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const key = `${s.id}_${dateStr}`;
        const current = gridStatusMap[key] ?? null;
        const initial = initialGridStatusMap[key] ?? null;
        if (current !== initial) return true;
      }
    }
    return false;
  }, [siswaList, daysInMonth, gridYear, gridMonth, gridStatusMap, initialGridStatusMap]);

  const hasKeseluruhanChanges = useMemo(() => {
    if (!siswaList.length) return false;
    return hasKehadiranKeseluruhanChanges(
      siswaList.map((s) => s.id),
      keseluruhanCountsMap,
      initialKeseluruhanCountsMap
    );
  }, [siswaList, keseluruhanCountsMap, initialKeseluruhanCountsMap]);

  const hasChanges =
    subMode === 'keseluruhan'
      ? hasKeseluruhanChanges
      : mode === 'daily'
      ? hasDailyChanges
      : hasGridChanges;

  const handleKeseluruhanCountChange = (
    siswaId: string,
    field: keyof KehadiranCounts,
    rawValue: string
  ) => {
    const sanitized = sanitizeAttendanceCount(rawValue);
    setKeseluruhanCountsMap((prev) => ({
      ...prev,
      [siswaId]: {
        ...(prev[siswaId] || EMPTY_KEHADIRAN_COUNTS),
        [field]: sanitized,
      },
    }));
  };

  const handleSaveKeseluruhan = async () => {
    if (!activeSemester || !siswaList.length || !keseluruhanAccess.canEdit) return;
    setSaving(true);

    try {
      const nowIso = new Date().toISOString();
      const { toInsert, toUpdate, toSoftDeleteIds } = partitionKehadiranKeseluruhanSave({
        siswaIds: siswaList.map((s) => s.id),
        countsMap: keseluruhanCountsMap,
        existingRecords: keseluruhanRecords,
        semesterId: activeSemester.id,
        tahun: gridYear,
        bulan: gridMonth,
        nowIso,
      });

      if (toSoftDeleteIds.length > 0) {
        const { error: deleteError } = await supabase
          .from('kehadiran_keseluruhan')
          .update({ deleted_at: nowIso, updated_at: nowIso })
          .in('id', toSoftDeleteIds);
        if (deleteError) throw deleteError;
      }

      if (toUpdate.length > 0) {
        const updateResults = await Promise.all(
          toUpdate.map((item) =>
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
        const failedUpdate = updateResults.find((res) => res.error);
        if (failedUpdate?.error) throw failedUpdate.error;
      }

      if (toInsert.length > 0) {
        const { error: insertError } = await supabase
          .from('kehadiran_keseluruhan')
          .insert(toInsert);
        if (insertError) throw insertError;
      }

      const monthLabel = new Intl.DateTimeFormat('id-ID', {
        month: 'long',
        year: 'numeric',
      }).format(new Date(gridYear, gridMonth - 1, 1));
      toastSuccess('Berhasil Disimpan', `Presensi keseluruhan ${monthLabel} telah diperbarui.`);
      await fetchKeseluruhanAttendance();
    } catch (err: unknown) {
      toastError('Gagal Menyimpan Presensi', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  // Handle daily status toggle
  const handleDailyStatusChange = (siswaId: string, status: KehadiranStatus | null) => {
    setDailyStatusMap((prev) => ({
      ...prev,
      [siswaId]: status,
    }));
  };

  // Set all students as present for the selected day
  const handleSetAllPresentDaily = () => {
    const updated: Record<string, KehadiranStatus | null> = {};
    siswaList.forEach((s) => {
      updated[s.id] = null;
    });
    setDailyStatusMap(updated);
    toastInfo('Tandai Hadir', 'Semua siswa ditandai hadir.');
  };

  const applyKehadiranSavePlan = async (
    plan: ReturnType<typeof partitionKehadiranSave>,
    nowIso: string
  ) => {
    if (plan.toSoftDeleteIds.length > 0) {
      const { error: deleteErr } = await supabase
        .from('kehadiran')
        .update({ deleted_at: nowIso, updated_at: nowIso })
        .in('id', plan.toSoftDeleteIds);
      if (deleteErr) throw deleteErr;
    }

    if (plan.toUpdate.length > 0) {
      const updateResults = await Promise.all(
        plan.toUpdate.map((item) =>
          supabase
            .from('kehadiran')
            .update({ status: item.status, updated_at: item.updated_at })
            .eq('id', item.id)
        )
      );
      const failedUpdate = updateResults.find((res) => res.error);
      if (failedUpdate?.error) throw failedUpdate.error;
    }

    if (plan.toInsert.length > 0) {
      const { error: insertError } = await supabase.from('kehadiran').insert(plan.toInsert);
      if (insertError) throw insertError;
    }
  };

  // Save Daily Attendance (diff-based absence-only pattern)
  const handleSaveDaily = async () => {
    if (!activeSemester || !selectedDate || !siswaList.length) return;
    if (subMode === 'mapel' && !selectedMapelId) {
      toastError('Mata Pelajaran Belum Dipilih', 'Pilih mata pelajaran terlebih dahulu.');
      return;
    }
    setSaving(true);

    try {
      const siswaIds = siswaList.map((s) => s.id);
      const nowIso = new Date().toISOString();
      const mapelId = subMode === 'mapel' ? selectedMapelId : null;

      let existingQuery = supabase
        .from('kehadiran')
        .select('id, siswa_id, tanggal, status')
        .eq('tanggal', selectedDate)
        .in('siswa_id', siswaIds)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null);

      existingQuery = mapelId
        ? existingQuery.eq('mapel_id', mapelId)
        : existingQuery.is('mapel_id', null);

      const { data: existingData, error: existingErr } = await existingQuery;
      if (existingErr) throw existingErr;

      const desiredMap: Record<string, KehadiranStatus | null> = {};
      siswaList.forEach((s) => {
        desiredMap[`${s.id}_${selectedDate}`] = dailyStatusMap[s.id] ?? null;
      });

      const plan = partitionKehadiranSave({
        existingRecords: (existingData || []) as ExistingKehadiranRecord[],
        desiredMap,
        semesterId: activeSemester.id,
        mapelId,
        nowIso,
      });

      await applyKehadiranSavePlan(plan, nowIso);

      toastSuccess('Berhasil Disimpan', `Presensi tanggal ${selectedDate} telah diperbarui.`);
      fetchDailyAttendance();
    } catch (err: unknown) {
      toastError('Gagal Menyimpan Presensi', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  // Grid cell cycle: Hadir (null) -> S -> I -> A -> D -> Hadir (null)
  const handleCycleGridCell = (siswaId: string, day: number) => {
    const dateStr = `${gridYear}-${String(gridMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const key = `${siswaId}_${dateStr}`;
    const current = gridStatusMap[key] || null;

    let next: KehadiranStatus | null = null;
    if (current === null) next = 'S';
    else if (current === 'S') next = 'I';
    else if (current === 'I') next = 'A';
    else if (current === 'A') next = 'D';
    else if (current === 'D') next = null;

    setGridStatusMap((prev) => ({
      ...prev,
      [key]: next,
    }));
  };

  // Save Monthly Grid Attendance (diff-based absence-only pattern)
  const handleSaveGrid = async () => {
    if (!activeSemester || !siswaList.length) return;
    if (subMode === 'mapel' && !selectedMapelId) {
      toastError('Mata Pelajaran Belum Dipilih', 'Pilih mata pelajaran terlebih dahulu.');
      return;
    }
    setSaving(true);

    try {
      const siswaIds = siswaList.map((s) => s.id);
      const startDate = `${gridYear}-${String(gridMonth).padStart(2, '0')}-01`;
      const endDate = `${gridYear}-${String(gridMonth).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
      const nowIso = new Date().toISOString();
      const mapelId = subMode === 'mapel' ? selectedMapelId : null;

      let existingQuery = supabase
        .from('kehadiran')
        .select('id, siswa_id, tanggal, status')
        .gte('tanggal', startDate)
        .lte('tanggal', endDate)
        .in('siswa_id', siswaIds)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null);

      existingQuery = mapelId
        ? existingQuery.eq('mapel_id', mapelId)
        : existingQuery.is('mapel_id', null);

      const { data: existingData, error: existingErr } = await existingQuery;
      if (existingErr) throw existingErr;

      const desiredMap: Record<string, KehadiranStatus | null> = {};
      for (const s of siswaList) {
        for (let d = 1; d <= daysInMonth; d++) {
          const dateStr = `${gridYear}-${String(gridMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const key = `${s.id}_${dateStr}`;
          desiredMap[key] = gridStatusMap[key] ?? null;
        }
      }

      const plan = partitionKehadiranSave({
        existingRecords: (existingData || []) as ExistingKehadiranRecord[],
        desiredMap,
        semesterId: activeSemester.id,
        mapelId,
        nowIso,
      });

      await applyKehadiranSavePlan(plan, nowIso);

      toastSuccess('Berhasil Disimpan', `Presensi bulan ${gridMonth}/${gridYear} telah diperbarui.`);
      fetchMonthlyAttendance();
    } catch (err: unknown) {
      toastError('Gagal Menyimpan Presensi', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const currentMapelName = useMemo(() => {
    if (subMode !== 'mapel') return '';
    return mapelList.find((m) => m.id === selectedMapelId)?.nama || assignedMapel?.nama || 'Mapel';
  }, [subMode, mapelList, selectedMapelId, assignedMapel]);

  return (
    <div className="space-y-6">
      {/* Sub-Menu Tabs Switcher */}
      <div className="flex bg-slate-100 dark:bg-slate-800 p-1.5 rounded-2xl max-w-lg border border-slate-200/80 dark:border-slate-700/80">
        <button
          type="button"
          onClick={() => setSubMode('mapel')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            subMode === 'mapel'
              ? 'bg-white dark:bg-slate-700 text-brand shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>Kehadiran Mapel</span>
        </button>
        <button
          type="button"
          onClick={() => setSubMode('keseluruhan')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            subMode === 'keseluruhan'
              ? 'bg-white dark:bg-slate-700 text-brand shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span>Kehadiran Keseluruhan</span>
        </button>
      </div>

      {/* Header with Back Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/kehadiran"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition"
            title="Kembali ke Rekap Kehadiran"
            aria-label="Kembali ke Rekap Kehadiran"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-brand/10 dark:bg-brand/20 text-brand rounded-xl">
                <CalendarCheck2 className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                {subMode === 'mapel' ? 'Input Kehadiran Mapel' : 'Input Kehadiran Keseluruhan'}
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {subMode === 'mapel'
                ? `Catat absensi ketidakhadiran khusus mapel ${currentMapelName || ''}.`
                : 'Masukkan jumlah ketidakhadiran (S, I, A, D) per siswa untuk bulan terpilih.'}
            </p>
          </div>
        </div>

        {/* Mode Switcher (Harian vs Grid) only for Mapel */}
        {subMode === 'mapel' && (
          <div className="flex bg-slate-200/80 dark:bg-slate-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setMode('daily')}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === 'daily'
                  ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <CalendarIcon className="w-4 h-4" />
              <span>Harian (Per Tanggal)</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('grid')}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === 'grid'
                  ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Grid className="w-4 h-4" />
              <span>Grid Bulanan</span>
            </button>
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div className="sticky top-16 z-[15] bg-white dark:bg-slate-900 p-3 md:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-2.5 md:gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Class selector */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Kelas:</span>
            <div className="w-36">
              {subMode === 'keseluruhan' ? (
                <Select
                  aria-label="Pilih Kelas"
                  value={effectiveKelasId}
                  disabled={!isAdmin}
                  placeholder={!isAdmin && !keseluruhanAccess.canAccess ? 'Belum ditugaskan' : undefined}
                  onChange={(e) => setSelectedKelasId(e.target.value)}
                  options={keseluruhanAccess.availableKelas.map((k) => ({
                    value: k.id,
                    label: k.nama,
                  }))}
                />
              ) : (
                <Select
                  aria-label="Pilih Kelas"
                  value={selectedKelasId}
                  onChange={(e) => setSelectedKelasId(e.target.value)}
                  options={kelasList.map((k) => ({
                    value: k.id,
                    label: k.nama,
                  }))}
                />
              )}
            </div>
          </div>

          {/* Mapel Filter: Admin has dropdown, Teacher is auto-mapped (info badge) */}
          {subMode === 'mapel' && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Mapel:</span>
              {isAdmin ? (
                <div className="w-44">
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
              ) : (
                <div className="px-3 py-1.5 bg-brand/10 dark:bg-brand/20 text-brand font-bold text-xs rounded-xl border border-brand/20 dark:border-brand/40">
                  {assignedMapel?.nama || currentMapelName || 'Mapel Diampu'}
                </div>
              )}
            </div>
          )}

          {/* Date or Month Picker */}
          {subMode === 'mapel' && mode === 'daily' ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Tanggal:</span>
              <input
                type="date"
                aria-label="Pilih Tanggal"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="min-h-[44px] bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Bulan:</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Bulan sebelumnya"
                  onClick={() => {
                    if (gridMonth === 1) {
                      setGridMonth(12);
                      setGridYear((y) => y - 1);
                    } else {
                      setGridMonth((m) => m - 1);
                    }
                  }}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 px-2">
                  {new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(
                    new Date(gridYear, gridMonth - 1, 1)
                  )}
                </span>
                <button
                  type="button"
                  aria-label="Bulan berikutnya"
                  onClick={() => {
                    if (gridMonth === 12) {
                      setGridMonth(1);
                      setGridYear((y) => y + 1);
                    } else {
                      setGridMonth((m) => m + 1);
                    }
                  }}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {subMode === 'keseluruhan' && keseluruhanAccess.canEdit && activeSemester && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Camera className="w-4 h-4 text-brand" />}
              onClick={() => setScanModalOpen(true)}
            >
              Scan Rekap
            </Button>
          )}

          {subMode === 'mapel' && mode === 'daily' && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
              onClick={handleSetAllPresentDaily}
            >
              Semua Hadir
            </Button>
          )}

          <Button
            variant="primary"
            size="sm"
            isLoading={saving}
            disabled={
              !hasChanges ||
              loading ||
              siswaList.length === 0 ||
              (subMode === 'keseluruhan' && !keseluruhanAccess.canEdit)
            }
            leftIcon={<Save className="w-4 h-4" />}
            onClick={
              subMode === 'keseluruhan'
                ? handleSaveKeseluruhan
                : mode === 'daily'
                ? handleSaveDaily
                : handleSaveGrid
            }
          >
            Simpan Presensi
          </Button>
        </div>
      </div>

      {/* KESELURUHAN NUMERIC MONTHLY INPUT */}
      {subMode === 'keseluruhan' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="p-4 bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Daftar Siswa ({siswaList.length})
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Isi angka jumlah hari (0 sampai {MAX_MONTHLY_ATTENDANCE}) untuk S, I, A, D bulan terpilih.
            </span>
          </div>

          {!loading && !keseluruhanAccess.canAccess ? (
            <div className="p-10 text-center text-slate-600 dark:text-slate-300 text-sm">
              Anda belum ditugaskan sebagai Wali Kelas pada semester aktif. Hubungi Admin untuk penugasan kelas binaan.
            </div>
          ) : loading ? (
            <div className="p-10 text-center text-slate-500 dark:text-slate-400 text-sm">
              Memuat daftar siswa dan presensi bulanan...
            </div>
          ) : siswaList.length === 0 ? (
            <div className="p-10 text-center text-slate-500 dark:text-slate-400 text-sm">
              Belum ada siswa di kelas ini.
            </div>
          ) : (
            <>
              {/* Mobile card layout (<md) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {siswaList.map((siswa, idx) => {
                  const counts = keseluruhanCountsMap[siswa.id] || EMPTY_KEHADIRAN_COUNTS;
                  const total = counts.sakit + counts.izin + counts.alpa + counts.dispen;

                  return (
                    <div key={siswa.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {idx + 1}. {siswa.nama}
                          </p>
                          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            NIS: {siswa.nis}
                            {siswa.nisn ? ` | NISN: ${siswa.nisn}` : ''}
                          </p>
                        </div>
                        <span className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                          {total} hari
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <label className="flex flex-col gap-1">
                          <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                            Sakit (S)
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={MAX_MONTHLY_ATTENDANCE}
                            step={1}
                            value={counts.sakit}
                            onChange={(e) => handleKeseluruhanCountChange(siswa.id, 'sakit', e.target.value)}
                            aria-label={`Jumlah Sakit (S) untuk ${siswa.nama}`}
                            className="min-h-[44px] w-full rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/40 dark:bg-slate-800 px-3 py-2 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-brand"
                          />
                        </label>

                        <label className="flex flex-col gap-1">
                          <span className="text-xs font-semibold text-brand">
                            Izin (I)
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={MAX_MONTHLY_ATTENDANCE}
                            step={1}
                            value={counts.izin}
                            onChange={(e) => handleKeseluruhanCountChange(siswa.id, 'izin', e.target.value)}
                            aria-label={`Jumlah Izin (I) untuk ${siswa.nama}`}
                            className="min-h-[44px] w-full rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/40 dark:bg-slate-800 px-3 py-2 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-brand"
                          />
                        </label>

                        <label className="flex flex-col gap-1">
                          <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                            Alpa (A)
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={MAX_MONTHLY_ATTENDANCE}
                            step={1}
                            value={counts.alpa}
                            onChange={(e) => handleKeseluruhanCountChange(siswa.id, 'alpa', e.target.value)}
                            aria-label={`Jumlah Alpa (A) untuk ${siswa.nama}`}
                            className="min-h-[44px] w-full rounded-lg border border-rose-200 dark:border-rose-800/80 bg-rose-50/40 dark:bg-slate-800 px-3 py-2 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-brand"
                          />
                        </label>

                        <label className="flex flex-col gap-1">
                          <span className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                            Dispen (D)
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={MAX_MONTHLY_ATTENDANCE}
                            step={1}
                            value={counts.dispen}
                            onChange={(e) => handleKeseluruhanCountChange(siswa.id, 'dispen', e.target.value)}
                            aria-label={`Jumlah Dispen (D) untuk ${siswa.nama}`}
                            className="min-h-[44px] w-full rounded-lg border border-teal-200 dark:border-teal-800/80 bg-teal-50/40 dark:bg-slate-800 px-3 py-2 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-brand"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table layout (>=md) */}
              <div className="hidden md:block overflow-auto max-h-[calc(100vh-240px)] min-h-[320px]">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 shadow-xs">
                    <tr>
                      <th className="py-3 px-4 w-14">No</th>
                      <th className="py-3 px-4 w-32">NISN</th>
                      <th className="py-3 px-4 w-28">NIS</th>
                      <th className="py-3 px-4">Nama Siswa</th>
                      <th className="py-3 px-3 text-center w-24 text-amber-700 dark:text-amber-300">Sakit (S)</th>
                      <th className="py-3 px-3 text-center w-24 text-brand">Izin (I)</th>
                      <th className="py-3 px-3 text-center w-24 text-rose-700 dark:text-rose-300">Alpa (A)</th>
                      <th className="py-3 px-3 text-center w-24 text-teal-700 dark:text-teal-300">Dispen (D)</th>
                      <th className="py-3 px-4 text-center w-24">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {siswaList.map((siswa, idx) => {
                      const counts = keseluruhanCountsMap[siswa.id] || EMPTY_KEHADIRAN_COUNTS;
                      const total = counts.sakit + counts.izin + counts.alpa + counts.dispen;

                      return (
                        <tr key={siswa.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-3 px-4 font-semibold text-slate-500 dark:text-slate-400">{idx + 1}</td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                            {siswa.nisn || '-'}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {siswa.nis}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                            {siswa.nama}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={MAX_MONTHLY_ATTENDANCE}
                              step={1}
                              value={counts.sakit}
                              onChange={(e) => handleKeseluruhanCountChange(siswa.id, 'sakit', e.target.value)}
                              aria-label={`Jumlah Sakit (S) untuk ${siswa.nama}`}
                              className="w-20 min-h-[44px] rounded-lg border border-amber-200 dark:border-amber-800/80 bg-white dark:bg-slate-800 px-2 py-1.5 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-brand"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={MAX_MONTHLY_ATTENDANCE}
                              step={1}
                              value={counts.izin}
                              onChange={(e) => handleKeseluruhanCountChange(siswa.id, 'izin', e.target.value)}
                              aria-label={`Jumlah Izin (I) untuk ${siswa.nama}`}
                              className="w-20 min-h-[44px] rounded-lg border border-sky-200 dark:border-sky-800/80 bg-white dark:bg-slate-800 px-2 py-1.5 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-brand"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={MAX_MONTHLY_ATTENDANCE}
                              step={1}
                              value={counts.alpa}
                              onChange={(e) => handleKeseluruhanCountChange(siswa.id, 'alpa', e.target.value)}
                              aria-label={`Jumlah Alpa (A) untuk ${siswa.nama}`}
                              className="w-20 min-h-[44px] rounded-lg border border-rose-200 dark:border-rose-800/80 bg-white dark:bg-slate-800 px-2 py-1.5 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-brand"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={MAX_MONTHLY_ATTENDANCE}
                              step={1}
                              value={counts.dispen}
                              onChange={(e) => handleKeseluruhanCountChange(siswa.id, 'dispen', e.target.value)}
                              aria-label={`Jumlah Dispen (D) untuk ${siswa.nama}`}
                              className="w-20 min-h-[44px] rounded-lg border border-teal-200 dark:border-teal-800/80 bg-white dark:bg-slate-800 px-2 py-1.5 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-brand"
                            />
                          </td>
                          <td className="py-3 px-4 text-center font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                            {total} hari
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODE 1: DAILY VIEW */}
      {subMode === 'mapel' && mode === 'daily' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Daftar Siswa ({siswaList.length})
            </span>
            <span className="text-[11px] text-slate-500">
              Klik status untuk mengubah (S = Sakit, I = Izin, A = Alpa, D = Dispen, H = Hadir)
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {loading ? (
              <div className="p-10 text-center text-slate-400 text-sm">Memuat siswa...</div>
            ) : siswaList.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-sm">
                Belum ada siswa di kelas ini.
              </div>
            ) : (
              siswaList.map((siswa, idx) => {
                const currentStatus = dailyStatusMap[siswa.id] || null;

                return (
                  <div
                    key={siswa.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-blue-50/60 transition"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-slate-400 text-xs w-6">{idx + 1}.</span>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{siswa.nama}</p>
                        <p className="text-xs font-mono text-slate-400">
                          NIS: {siswa.nis}{siswa.nisn ? ` • NISN: ${siswa.nisn}` : ''}
                        </p>
                      </div>
                    </div>

                    {/* Radio-like toggle buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() => handleDailyStatusChange(siswa.id, null)}
                        aria-pressed={currentStatus === null}
                        aria-label={`Set status Hadir untuk ${siswa.nama}`}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer border inline-flex items-center justify-center ${
                          currentStatus === null
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs dark:bg-emerald-600 dark:border-emerald-500'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        Hadir
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDailyStatusChange(siswa.id, 'S')}
                        aria-pressed={currentStatus === 'S'}
                        aria-label={`Set status Sakit untuk ${siswa.nama}`}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer border inline-flex items-center justify-center ${
                          currentStatus === 'S'
                            ? 'bg-amber-500 text-white border-amber-500 shadow-xs dark:bg-amber-600 dark:border-amber-500'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        Sakit (S)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDailyStatusChange(siswa.id, 'I')}
                        aria-pressed={currentStatus === 'I'}
                        aria-label={`Set status Izin untuk ${siswa.nama}`}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer border inline-flex items-center justify-center ${
                          currentStatus === 'I'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs dark:bg-blue-600 dark:border-blue-500'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        Izin (I)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDailyStatusChange(siswa.id, 'A')}
                        aria-pressed={currentStatus === 'A'}
                        aria-label={`Set status Alpa untuk ${siswa.nama}`}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer border inline-flex items-center justify-center ${
                          currentStatus === 'A'
                            ? 'bg-rose-600 text-white border-rose-600 shadow-xs dark:bg-rose-600 dark:border-rose-500'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        Alpa (A)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDailyStatusChange(siswa.id, 'D')}
                        aria-pressed={currentStatus === 'D'}
                        aria-label={`Set status Dispen untuk ${siswa.nama}`}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer border inline-flex items-center justify-center ${
                          currentStatus === 'D'
                            ? 'bg-purple-600 text-white border-purple-600 shadow-xs dark:bg-purple-600 dark:border-purple-500'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        Dispen (D)
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* MODE 2: MONTHLY GRID MATRIX VIEW */}
      {subMode === 'mapel' && mode === 'grid' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="p-4 bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Matrix Presensi Bulanan ({daysInMonth} Hari)
            </span>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
              <span>Keterangan:</span>
              <Badge variant="hadir" size="sm">Hadir (-)</Badge>
              <Badge variant="sakit" size="sm">S</Badge>
              <Badge variant="izin" size="sm">I</Badge>
              <Badge variant="alpa" size="sm">A</Badge>
              <Badge variant="dispen" size="sm">D</Badge>
            </div>
          </div>

          <div className="overflow-auto max-h-[calc(100vh-280px)] min-h-[340px] border-t border-slate-200 dark:border-slate-800">
            <table
              ref={gridTableRef}
              role="grid"
              aria-label="Matriks Kehadiran Bulanan"
              onMouseLeave={() => handleColumnHover(null)}
              className="w-full text-xs text-center border-collapse"
            >
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold border-b border-slate-200 dark:border-slate-700 sticky top-0 z-20 shadow-xs">
                <tr role="row">
                  <th
                    role="columnheader"
                    onMouseEnter={() => handleColumnHover(null)}
                    className="p-2.5 text-left sticky top-0 left-0 bg-slate-100 dark:bg-slate-800 z-30 min-w-[160px] border-r border-b border-slate-200 dark:border-slate-700"
                  >
                    Nama Siswa
                  </th>
                  {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
                    <th
                      key={d}
                      role="columnheader"
                      data-day={d}
                      onMouseEnter={() => handleColumnHover(d)}
                      className="p-2 min-w-[40px] sm:min-w-[36px] border-r border-b border-slate-200 dark:border-slate-700 last:border-r-0 sticky top-0 z-20 cursor-pointer transition-colors bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 data-[col-hovered=true]:bg-blue-100 dark:data-[col-hovered=true]:bg-blue-950/70 data-[col-hovered=true]:text-blue-800 dark:data-[col-hovered=true]:text-blue-200 data-[col-hovered=true]:font-bold data-[col-hovered=true]:shadow-xs"
                    >
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr role="row">
                    <td colSpan={daysInMonth + 1} className="py-10 text-slate-500 dark:text-slate-400">
                      Memuat matrix kehadiran...
                    </td>
                  </tr>
                ) : siswaList.length === 0 ? (
                  <tr role="row">
                    <td colSpan={daysInMonth + 1} className="py-10 text-slate-500 dark:text-slate-400">
                      Belum ada siswa di kelas ini.
                    </td>
                  </tr>
                ) : (
                  siswaList.map((siswa, rowIdx) => (
                    <tr key={siswa.id} role="row" className="group hover:bg-blue-50/80 dark:hover:bg-slate-800/70 transition-colors">
                      <td
                        role="rowheader"
                        onMouseEnter={() => handleColumnHover(null)}
                        className="p-2.5 text-left sticky left-0 bg-white dark:bg-slate-900 group-hover:bg-blue-50/80 dark:group-hover:bg-slate-800/90 z-10 border-r border-slate-200 dark:border-slate-800 max-w-[200px] transition-colors"
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{siswa.nama}</div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          NIS: {siswa.nis}{siswa.nisn ? ` • NISN: ${siswa.nisn}` : ''}
                        </div>
                      </td>
                      {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d, colIdx) => {
                        const dateStr = `${gridYear}-${String(gridMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                        const key = `${siswa.id}_${dateStr}`;
                        const status = gridStatusMap[key] || null;
                        const isActiveCell =
                          Math.min(activeGridCell.row, Math.max(0, siswaList.length - 1)) === rowIdx &&
                          Math.min(activeGridCell.col, Math.max(0, daysInMonth - 1)) === colIdx;
                        const statusLabel =
                          status === 'S'
                            ? 'Sakit'
                            : status === 'I'
                            ? 'Izin'
                            : status === 'A'
                            ? 'Alpa'
                            : status === 'D'
                            ? 'Dispensasi'
                            : 'Hadir';

                        return (
                          <td
                            key={d}
                            role="gridcell"
                            data-day={d}
                            data-grid-cell={`${rowIdx}-${colIdx}`}
                            tabIndex={isActiveCell ? 0 : -1}
                            onMouseEnter={() => handleColumnHover(d)}
                            onFocus={() => setActiveGridCell({ row: rowIdx, col: colIdx })}
                            onClick={() => {
                              setActiveGridCell({ row: rowIdx, col: colIdx });
                              handleCycleGridCell(siswa.id, d);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleCycleGridCell(siswa.id, d);
                              } else if (e.key === 'ArrowRight') {
                                e.preventDefault();
                                moveGridFocus(rowIdx, Math.min(daysInMonth - 1, colIdx + 1));
                              } else if (e.key === 'ArrowLeft') {
                                e.preventDefault();
                                moveGridFocus(rowIdx, Math.max(0, colIdx - 1));
                              } else if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                moveGridFocus(Math.min(siswaList.length - 1, rowIdx + 1), colIdx);
                              } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                moveGridFocus(Math.max(0, rowIdx - 1), colIdx);
                              } else if (e.key === 'Home') {
                                e.preventDefault();
                                moveGridFocus(rowIdx, 0);
                              } else if (e.key === 'End') {
                                e.preventDefault();
                                moveGridFocus(rowIdx, daysInMonth - 1);
                              }
                            }}
                            className={`p-1 min-w-[40px] sm:min-w-[36px] min-h-[44px] h-11 border-r border-slate-100 dark:border-slate-800 last:border-r-0 cursor-pointer font-bold select-none transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus:z-10 ${
                              status === 'S'
                                ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/60 data-[col-hovered=true]:bg-amber-200 dark:data-[col-hovered=true]:bg-amber-900/60 data-[col-hovered=true]:text-amber-900 dark:data-[col-hovered=true]:text-amber-200 data-[col-hovered=true]:shadow-xs'
                                : status === 'I'
                                ? 'bg-sky-100 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 hover:bg-sky-200 dark:hover:bg-sky-900/60 data-[col-hovered=true]:bg-sky-200 dark:data-[col-hovered=true]:bg-sky-900/60 data-[col-hovered=true]:text-sky-900 dark:data-[col-hovered=true]:text-sky-200 data-[col-hovered=true]:shadow-xs'
                                : status === 'A'
                                ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 hover:bg-rose-200 dark:hover:bg-rose-900/60 data-[col-hovered=true]:bg-rose-200 dark:data-[col-hovered=true]:bg-rose-900/60 data-[col-hovered=true]:text-rose-900 dark:data-[col-hovered=true]:text-rose-200 data-[col-hovered=true]:shadow-xs'
                                : status === 'D'
                                ? 'bg-teal-100 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 hover:bg-teal-200 dark:hover:bg-teal-900/60 data-[col-hovered=true]:bg-teal-200 dark:data-[col-hovered=true]:bg-teal-900/60 data-[col-hovered=true]:text-teal-900 dark:data-[col-hovered=true]:text-teal-200 data-[col-hovered=true]:shadow-xs'
                                : 'group-hover:bg-blue-50 dark:group-hover:bg-slate-800/70 group-hover:text-blue-900 dark:group-hover:text-slate-200 hover:!bg-blue-100 dark:hover:!bg-slate-700 hover:!text-blue-950 dark:hover:!text-white text-slate-500 dark:text-slate-400 font-bold data-[col-hovered=true]:bg-blue-100 dark:data-[col-hovered=true]:bg-blue-950/60 data-[col-hovered=true]:text-blue-950 dark:data-[col-hovered=true]:text-blue-100 data-[col-hovered=true]:group-hover:bg-blue-200 dark:data-[col-hovered=true]:group-hover:bg-blue-900/60'
                            }`}
                            aria-label={`Presensi ${siswa.nama}, Tanggal ${d}: ${statusLabel}`}
                            title={`Presensi ${siswa.nama}, Tanggal ${d}: ${statusLabel} (Klik atau tekan Enter/Spasi untuk ubah)`}
                          >
                            {status || '·'}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {activeSemester && (
        <ScanKehadiranModal
          isOpen={scanModalOpen}
          onClose={() => setScanModalOpen(false)}
          isAdmin={isAdmin}
          availableKelas={keseluruhanAccess.availableKelas}
          defaultKelasId={effectiveKelasId}
          defaultMonth={gridMonth}
          defaultYear={gridYear}
          activeSemesterId={activeSemester.id}
          onSaved={async ({ kelasId, month, year }) => {
            if (isAdmin && kelasId !== selectedKelasId) {
              setSelectedKelasId(kelasId);
            }
            if (month !== gridMonth) setGridMonth(month);
            if (year !== gridYear) setGridYear(year);
            if (
              (!isAdmin || kelasId === selectedKelasId) &&
              month === gridMonth &&
              year === gridYear
            ) {
              await fetchKeseluruhanAttendance();
            }
          }}
        />
      )}
    </div>
  );
}

export default function InputKehadiranPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-400">Memuat halaman...</div>}>
      <InputKehadiranContent />
    </Suspense>
  );
}
