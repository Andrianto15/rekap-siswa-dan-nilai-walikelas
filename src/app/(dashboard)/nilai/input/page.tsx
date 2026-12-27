'use client';

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  GraduationCap,
  Settings2,
  Plus,
  Trash2,
  Edit2,
  Save,
  Calculator,
  ArrowLeft,
  FileSpreadsheet,
  Check,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Modal } from '@/components/ui/Modal';
import { UploadNilaiModal } from '@/components/nilai/UploadNilaiModal';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';
import { formatNumber } from '@/lib/utils';
import {
  validateKomponenUrutan,
  getHumanizedKomponenError,
  getNextAvailableOrder,
} from '@/lib/komponen-nilai';
import {
  DEFAULT_KONFIGURASI_PENILAIAN,
  DEFAULT_TUGAS_MISSING_SCORE,
  DEFAULT_TUGAS_SCORE,
  buildInitialScoresMapForMode,
  calculateStudentScore,
  getMissingDefaultToggleKomponen,
  isTugasSlot,
  normalizeKonfigurasiPenilaian,
  resolveTargetGuruId,
  type NormalizedKonfigurasiPenilaian,
} from '@/lib/penilaian-config';
import type { Siswa, Kelas, Mapel, Semester, KomponenNilai, GuruKelas, GuruMapel, KonfigurasiPenilaianGuru, Nilai } from '@/lib/types';

export default function InputNilaiPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user } = useAuth();
  const { isAdmin } = useRole();
  const { success: toastSuccess, error: toastError, info: toastInfo } = useToast();
  const confirm = useConfirm();

  const [activeSemester, setActiveSemester] = useState<Semester | null>(null);
  const [kelasList, setKelasList] = useState<Kelas[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<string>('');

  const [mapelList, setMapelList] = useState<Mapel[]>([]);
  const [selectedMapelId, setSelectedMapelId] = useState<string>('');

  const [siswaList, setSiswaList] = useState<Siswa[]>([]);
  const [rawNilaiList, setRawNilaiList] = useState<Nilai[]>([]);
  const [komponenList, setKomponenList] = useState<KomponenNilai[]>([]);
  const [komponenLoadedKey, setKomponenLoadedKey] = useState<string>('');
  const [mappedGuruId, setMappedGuruId] = useState<string | null>(null);
  const [mappedGuruLoadedKey, setMappedGuruLoadedKey] = useState<string>('');
  const [gradingConfig, setGradingConfig] = useState<NormalizedKonfigurasiPenilaian>(DEFAULT_KONFIGURASI_PENILAIAN);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const autoInitRef = useRef<Set<string>>(new Set());
  const dirtyScoresRef = useRef<boolean>(false);

  // Scores matrix: { [siswa_id]: { [komponen_id]: number | '' } }
  const [scoresMap, setScoresMap] = useState<Record<string, Record<string, number | ''>>>({});

  // Final scores override matrix: { [siswa_id]: number | '' }
  const [finalScoresMap, setFinalScoresMap] = useState<Record<string, number | ''>>({});

  // Modal: Manage Components (T-037)
  const [isCompModalOpen, setIsCompModalOpen] = useState(false);
  const [compName, setCompName] = useState('');
  const [compOrder, setCompOrder] = useState<number>(1);
  const [editingComp, setEditingComp] = useState<KomponenNilai | null>(null);
  const [savingComp, setSavingComp] = useState(false);
  const handleCloseCompModal = useCallback(() => setIsCompModalOpen(false), []);

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const handleCloseUploadModal = useCallback(() => setIsUploadModalOpen(false), []);

  const currentKelas = useMemo(
    () => kelasList.find((k) => k.id === selectedKelasId) || null,
    [kelasList, selectedKelasId]
  );

  const currentMapel = useMemo(
    () => mapelList.find((m) => m.id === selectedMapelId) || null,
    [mapelList, selectedMapelId]
  );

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

        // Teacher assignments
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

  // 2. Fetch components for selected mapel & semester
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
      setKomponenLoadedKey(`${selectedMapelId}_${activeSemester.id}`);
    } catch (err: unknown) {
      toastError('Gagal Memuat Komponen Nilai', (err as Error).message);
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

  // 2b. Fetch grading configuration for effective guru & active semester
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

  // 3. Fetch students and existing scores
  const fetchGradingData = useCallback(async () => {
    if (!selectedKelasId || !selectedMapelId || !activeSemester) return;
    setLoading(true);

    try {
      // 3.1 Get students
      const { data: sData, error: sError } = await supabase
        .from('siswa')
        .select('*')
        .eq('kelas_id', selectedKelasId)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null)
        .order('nama', { ascending: true });

      if (sError) throw sError;
      const students: Siswa[] = sData || [];
      setSiswaList(students);

      if (students.length > 0) {
        const studentIds = students.map((s) => s.id);

        // 3.2 Get existing component scores
        const { data: nData, error: nError } = await supabase
          .from('nilai')
          .select('*')
          .eq('semester_id', activeSemester.id)
          .in('siswa_id', studentIds)
          .is('deleted_at', null);

        if (nError) throw nError;

        // Store raw scores; scoresMap is synced cleanly once komponen & gradingConfig resolve
        setRawNilaiList((nData || []) as Nilai[]);
        dirtyScoresRef.current = false;

        // 3.3 Get existing final scores (nilai_akhir)
        const { data: naData, error: naError } = await supabase
          .from('nilai_akhir')
          .select('*')
          .eq('mapel_id', selectedMapelId)
          .eq('semester_id', activeSemester.id)
          .in('siswa_id', studentIds)
          .is('deleted_at', null);

        if (naError) throw naError;

        const newFinalMap: Record<string, number | ''> = {};
        students.forEach((s) => {
          newFinalMap[s.id] = '';
        });

        (naData || []).forEach((row) => {
          newFinalMap[row.siswa_id] = row.nilai_akhir;
        });
        setFinalScoresMap(newFinalMap);
      } else {
        setRawNilaiList([]);
        dirtyScoresRef.current = false;
        setScoresMap({});
        setFinalScoresMap({});
      }
    } catch (err: unknown) {
      toastError('Gagal Memuat Data Nilai', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [supabase, selectedKelasId, selectedMapelId, activeSemester, toastError]);

  // Sinkronkan scoresMap dari rawNilaiList + komponenList + gradingConfig tanpa menimpa editan user
  useEffect(() => {
    if (dirtyScoresRef.current) return;
    setScoresMap(
      buildInitialScoresMapForMode({
        siswaList,
        komponenList,
        existingNilai: rawNilaiList,
        config: gradingConfig,
      })
    );
  }, [siswaList, komponenList, rawNilaiList, gradingConfig]);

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

  // Auto-init 5 komponen default (Tugas 1-3, UTS, UAS) untuk mode tugas_toggle
  useEffect(() => {
    if (
      !activeSemester ||
      !selectedMapelId ||
      !effectiveConfigGuruId ||
      gradingConfig.mekanisme_input !== 'tugas_toggle' ||
      komponenLoadedKey !== `${selectedMapelId}_${activeSemester.id}` ||
      (isAdmin && mappedGuruLoadedKey !== activeMappingKey)
    ) {
      return;
    }

    const missing = getMissingDefaultToggleKomponen(komponenList);
    if (missing.length === 0) return;

    const initKey = `${selectedMapelId}_${activeSemester.id}_${effectiveConfigGuruId}`;
    if (autoInitRef.current.has(initKey)) return;
    autoInitRef.current.add(initKey);

    let cancelled = false;
    (async () => {
      try {
        const toInsert = missing.map((slot) => ({
          mapel_id: selectedMapelId,
          guru_id: effectiveConfigGuruId,
          semester_id: activeSemester.id,
          nama: slot.nama,
          urutan: slot.urutan,
        }));
        const { error } = await supabase.from('komponen_nilai').insert(toInsert);
        if (error) throw error;
        if (!cancelled) {
          await fetchKomponen();
        }
      } catch (err: unknown) {
        autoInitRef.current.delete(initKey);
        if (!cancelled) {
          toastError('Gagal Membuat Komponen Default', (err as Error).message);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeSemester,
    selectedMapelId,
    effectiveConfigGuruId,
    gradingConfig.mekanisme_input,
    komponenLoadedKey,
    komponenList,
    isAdmin,
    mappedGuruLoadedKey,
    activeMappingKey,
    supabase,
    fetchKomponen,
    toastError,
  ]);

  useEffect(() => {
    if (selectedKelasId && selectedMapelId && activeSemester) {
      fetchGradingData();
    }
  }, [selectedKelasId, selectedMapelId, activeSemester, fetchGradingData]);

  // Toggle nilai tugas (100 = mengumpulkan, 0 = tidak mengumpulkan)
  const handleToggleTugas = (siswaId: string, compId: string) => {
    dirtyScoresRef.current = true;
    setScoresMap((prev) => {
      const current = prev[siswaId]?.[compId];
      const nextVal = current === DEFAULT_TUGAS_SCORE ? DEFAULT_TUGAS_MISSING_SCORE : DEFAULT_TUGAS_SCORE;
      return {
        ...prev,
        [siswaId]: {
          ...(prev[siswaId] || {}),
          [compId]: nextVal,
        },
      };
    });
  };

  // Handle score change in matrix cell
  const handleScoreChange = (siswaId: string, compId: string, val: string) => {
    dirtyScoresRef.current = true;
    let numVal: number | '' = '';
    if (val !== '') {
      const parsed = parseFloat(val);
      if (!isNaN(parsed)) {
        numVal = Math.min(Math.max(parsed, 0), 100);
      }
    }

    setScoresMap((prev) => ({
      ...prev,
      [siswaId]: {
        ...(prev[siswaId] || {}),
        [compId]: numVal,
      },
    }));
  };

  // Calculate average / weighted score for student based on active gradingConfig
  const calculateStudentAvg = (siswaId: string): number => {
    return calculateStudentScore({
      komponenList,
      studentScores: scoresMap[siswaId] || {},
      config: gradingConfig,
    });
  };

  // Handle final score override change
  const handleFinalScoreChange = (siswaId: string, val: string) => {
    let numVal: number | '' = '';
    if (val !== '') {
      const parsed = parseFloat(val);
      if (!isNaN(parsed)) {
        numVal = Math.min(Math.max(parsed, 0), 100);
      }
    }

    setFinalScoresMap((prev) => ({
      ...prev,
      [siswaId]: numVal,
    }));
  };

  // Fill final score with calculated average
  const handleAutoFillFinalScores = () => {
    const updated: Record<string, number | ''> = {};
    siswaList.forEach((s) => {
      const avg = calculateStudentAvg(s.id);
      updated[s.id] = avg > 0 ? avg : '';
    });
    setFinalScoresMap(updated);
    toastInfo('Kalkulasi Otomatis', 'Nilai akhir diisi otomatis dengan nilai rata-rata.');
  };

  // Save all scores & final scores
  const handleSaveAllGrades = async () => {
    if (!activeSemester || !selectedMapelId || !siswaList.length) return;
    setSaving(true);

    try {
      const effectiveGuruId = effectiveConfigGuruId || user?.id || '00000000-0000-0000-0000-000000000000';
      const studentIds = siswaList.map((s) => s.id);
      const compIds = komponenList.map((c) => c.id);

      // 1. Prepare component scores payload
      const nilaiRows: {
        siswa_id: string;
        komponen_nilai_id: string;
        semester_id: string;
        nilai: number;
        updated_at: string;
      }[] = [];

      siswaList.forEach((s) => {
        const studentScores = scoresMap[s.id] || {};
        komponenList.forEach((c) => {
          const score = studentScores[c.id];
          if (typeof score === 'number') {
            nilaiRows.push({
              siswa_id: s.id,
              komponen_nilai_id: c.id,
              semester_id: activeSemester.id,
              nilai: score,
              updated_at: new Date().toISOString(),
            });
          }
        });
      });

      // Save / Update / Soft-delete cleared nilai
      if (compIds.length > 0) {
        const { data: existingNilai, error: fetchNilaiErr } = await supabase
          .from('nilai')
          .select('id, siswa_id, komponen_nilai_id, deleted_at')
          .in('siswa_id', studentIds)
          .in('komponen_nilai_id', compIds);

        if (fetchNilaiErr) throw fetchNilaiErr;

        const existingNilaiMap = new Map<string, { id: string; deleted_at?: string | null }>();
        const nilaiToSoftDeleteIds: string[] = [];

        for (const rec of existingNilai || []) {
          const key = `${rec.siswa_id}_${rec.komponen_nilai_id}`;
          const prev = existingNilaiMap.get(key);
          if (!prev || (prev.deleted_at && !rec.deleted_at)) {
            existingNilaiMap.set(key, rec);
          }

          if (!rec.deleted_at && typeof scoresMap[rec.siswa_id]?.[rec.komponen_nilai_id] !== 'number') {
            nilaiToSoftDeleteIds.push(rec.id);
          }
        }

        if (nilaiToSoftDeleteIds.length > 0) {
          const nowIso = new Date().toISOString();
          const { error: deleteNilaiErr } = await supabase
            .from('nilai')
            .update({ deleted_at: nowIso, updated_at: nowIso })
            .in('id', nilaiToSoftDeleteIds);
          if (deleteNilaiErr) throw deleteNilaiErr;
        }

        const nilaiToInsert: {
          siswa_id: string;
          komponen_nilai_id: string;
          semester_id: string;
          nilai: number;
          created_at: string;
          updated_at: string;
        }[] = [];
        const nilaiUpdatePromises: Promise<{ error: unknown }>[] = [];

        nilaiRows.forEach((row) => {
          const key = `${row.siswa_id}_${row.komponen_nilai_id}`;
          const existingId = existingNilaiMap.get(key)?.id;
          if (existingId) {
            nilaiUpdatePromises.push(
              supabase
                .from('nilai')
                .update({
                  nilai: row.nilai,
                  deleted_at: null,
                  updated_at: row.updated_at,
                })
                .eq('id', existingId) as unknown as Promise<{ error: unknown }>
            );
          } else {
            nilaiToInsert.push({
              ...row,
              created_at: row.updated_at,
            });
          }
        });

        if (nilaiToInsert.length > 0) {
          const { error: insertNilaiErr } = await supabase.from('nilai').insert(nilaiToInsert);
          if (insertNilaiErr) throw insertNilaiErr;
        }
        if (nilaiUpdatePromises.length > 0) {
          const results = await Promise.all(nilaiUpdatePromises);
          const firstErr = results.find((r) => r.error)?.error;
          if (firstErr) throw firstErr;
        }
      }

      // 2. Prepare final scores payload
      const nilaiAkhirRows: {
        siswa_id: string;
        mapel_id: string;
        guru_id: string;
        semester_id: string;
        rata_rata: number;
        nilai_akhir: number;
        updated_at: string;
      }[] = [];

      siswaList.forEach((s) => {
        const studentScores = scoresMap[s.id] || {};
        const hasAnyNumericScore = komponenList.some((c) => typeof studentScores[c.id] === 'number');
        const avg = calculateStudentAvg(s.id);
        const finalVal = typeof finalScoresMap[s.id] === 'number' ? (finalScoresMap[s.id] as number) : avg;

        if (hasAnyNumericScore || avg > 0 || finalVal > 0) {
          nilaiAkhirRows.push({
            siswa_id: s.id,
            mapel_id: selectedMapelId,
            guru_id: effectiveGuruId,
            semester_id: activeSemester.id,
            rata_rata: avg,
            nilai_akhir: finalVal,
            updated_at: new Date().toISOString(),
          });
        }
      });

      // Save / Update nilai_akhir
      if (nilaiAkhirRows.length > 0) {
        const { data: existingNA, error: fetchNAErr } = await supabase
          .from('nilai_akhir')
          .select('id, siswa_id, deleted_at')
          .in('siswa_id', studentIds)
          .eq('mapel_id', selectedMapelId)
          .eq('semester_id', activeSemester.id);

        if (fetchNAErr) throw fetchNAErr;

        const existingNAMap = new Map<string, { id: string; deleted_at?: string | null }>();
        for (const rec of existingNA || []) {
          const prev = existingNAMap.get(rec.siswa_id);
          if (!prev || (prev.deleted_at && !rec.deleted_at)) {
            existingNAMap.set(rec.siswa_id, rec);
          }
        }
        const naToInsert: {
          siswa_id: string;
          mapel_id: string;
          guru_id: string;
          semester_id: string;
          rata_rata: number;
          nilai_akhir: number;
          created_at: string;
          updated_at: string;
        }[] = [];
        const naUpdatePromises: Promise<{ error: unknown }>[] = [];

        nilaiAkhirRows.forEach((row) => {
          const existingId = existingNAMap.get(row.siswa_id)?.id;
          if (existingId) {
            naUpdatePromises.push(
              supabase
                .from('nilai_akhir')
                .update({
                  guru_id: row.guru_id,
                  rata_rata: row.rata_rata,
                  nilai_akhir: row.nilai_akhir,
                  deleted_at: null,
                  updated_at: row.updated_at,
                })
                .eq('id', existingId) as unknown as Promise<{ error: unknown }>
            );
          } else {
            naToInsert.push({
              ...row,
              created_at: row.updated_at,
            });
          }
        });

        if (naToInsert.length > 0) {
          const { error: insertNAErr } = await supabase.from('nilai_akhir').insert(naToInsert);
          if (insertNAErr) throw insertNAErr;
        }
        if (naUpdatePromises.length > 0) {
          const naResults = await Promise.all(naUpdatePromises);
          const firstErr = naResults.find((r) => r.error)?.error;
          if (firstErr) throw firstErr;
        }
      }

      toastSuccess('Berhasil Disimpan', 'Nilai komponen dan nilai akhir berhasil disimpan.');
      fetchGradingData();
    } catch (err: unknown) {
      toastError('Gagal Menyimpan Nilai', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  // Manage component save (T-037)
  const handleSaveComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compName.trim() || !selectedMapelId || !activeSemester) return;

    const validation = validateKomponenUrutan(compOrder, komponenList, editingComp?.id);
    if (!validation.valid) {
      toastError('Urutan Sudah Digunakan', validation.error || 'Nomor urutan sudah digunakan.');
      return;
    }

    setSavingComp(true);

    try {
      const effectiveGuruId = effectiveConfigGuruId || user?.id || '00000000-0000-0000-0000-000000000000';

      if (editingComp) {
        const { error } = await supabase
          .from('komponen_nilai')
          .update({
            nama: compName.trim(),
            urutan: compOrder,
            updated_at: new Date().toISOString(),
          })
          .eq('id', editingComp.id);

        if (error) throw error;
        toastSuccess('Berhasil', 'Komponen nilai diperbarui.');
      } else {
        if (komponenList.length >= 5) {
          toastError('Batas Maksimal', 'Maksimal 5 komponen nilai per mata pelajaran.');
          setSavingComp(false);
          return;
        }

        const { error } = await supabase.from('komponen_nilai').insert({
          mapel_id: selectedMapelId,
          guru_id: effectiveGuruId,
          semester_id: activeSemester.id,
          nama: compName.trim(),
          urutan: compOrder,
        });

        if (error) throw error;
        toastSuccess('Berhasil', 'Komponen nilai baru ditambahkan.');
      }

      setCompName('');
      setEditingComp(null);
      fetchKomponen();
    } catch (err: unknown) {
      const humanized = getHumanizedKomponenError(err, compOrder);
      toastError(humanized.title, humanized.message);
    } finally {
      setSavingComp(false);
    }
  };

  // Delete Component
  const handleDeleteComponent = async (id: string, name: string) => {
    const isConfirmed = await confirm({
      title: 'Hapus Komponen Nilai',
      message: `Hapus komponen "${name}"? Seluruh nilai terkait komponen ini akan dihapus.`,
      confirmText: 'Hapus Komponen',
      variant: 'danger',
    });
    if (!isConfirmed) return;

    try {
      const { error } = await supabase
        .from('komponen_nilai')
        .update({
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (error) throw error;
      toastSuccess('Berhasil', `Komponen ${name} dihapus.`);
      fetchKomponen();
      fetchGradingData();
    } catch (err: unknown) {
      toastError('Gagal Menghapus Komponen', (err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/nilai"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition"
            title="Kembali ke Rekap Nilai"
            aria-label="Kembali ke Rekap Nilai"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-brand/10 dark:bg-brand/20 text-brand rounded-xl">
                <GraduationCap className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Input Nilai Siswa</h1>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Input nilai per komponen (0-100), kalkulasi rata-rata otomatis, dan sesuaikan nilai akhir.
            </p>
          </div>
        </div>

        {/* Top Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="min-h-[44px]"
            disabled={!selectedKelasId || !selectedMapelId || !activeSemester}
            leftIcon={<FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
            onClick={() => setIsUploadModalOpen(true)}
          >
            Upload Nilai
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="min-h-[44px]"
            leftIcon={<Settings2 className="w-4 h-4 text-slate-600" />}
            onClick={() => {
              setEditingComp(null);
              setCompName('');
              setCompOrder(getNextAvailableOrder(komponenList));
              setIsCompModalOpen(true);
            }}
          >
            Atur Komponen ({komponenList.length}/5)
          </Button>

          <Button
            variant="primary"
            size="sm"
            className="min-h-[44px]"
            isLoading={saving}
            leftIcon={<Save className="w-4 h-4" />}
            onClick={handleSaveAllGrades}
          >
            Simpan Nilai
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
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
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Mata Pelajaran:</span>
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

        <Button
          variant="outline"
          size="sm"
          leftIcon={<Calculator className="w-4 h-4 text-blue-600" />}
          onClick={handleAutoFillFinalScores}
        >
          Isi Nilai Akhir = Rata-Rata
        </Button>
      </div>

      {/* Active Grading Mode Banner */}
      {(gradingConfig.mekanisme_input === 'tugas_toggle' || gradingConfig.mode_nilai_akhir === 'berbobot') && (
        <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 flex flex-wrap items-center gap-2 text-xs">
          {gradingConfig.mekanisme_input === 'tugas_toggle' && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold">
              Mode: Tugas Toggle (1–3 default 100) + UTS/UAS (4–5 manual)
            </span>
          )}
          {gradingConfig.mode_nilai_akhir === 'berbobot' && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200 font-semibold">
              Komposisi: {gradingConfig.bobot_tugas}% Tugas / {gradingConfig.bobot_ujian}% UTS &amp; UAS
            </span>
          )}
        </div>
      )}

      {/* Grading Matrix Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Tabel Nilai Siswa ({siswaList.length})
          </span>
          <span className="text-[11px] text-slate-600 dark:text-slate-400">
            {komponenList.length === 0
              ? 'Belum ada komponen nilai. Klik "Atur Komponen" di atas.'
              : `${komponenList.length} komponen penilaian aktif`}
          </span>
        </div>

        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Memuat matriks nilai...
            </div>
          ) : siswaList.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada siswa di kelas ini.
            </div>
          ) : (
            siswaList.map((siswa, idx) => {
              const studentScores = scoresMap[siswa.id] || {};
              const avg = calculateStudentAvg(siswa.id);
              const finalVal = finalScoresMap[siswa.id] ?? '';

              return (
                <div key={siswa.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {idx + 1}. {siswa.nama}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        NIS: {siswa.nis}{siswa.nisn ? ` • NISN: ${siswa.nisn}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      Rata: {avg > 0 ? formatNumber(avg, 1) : '-'}
                    </span>
                  </div>

                  {komponenList.length > 0 && (
                    <div className="grid grid-cols-2 gap-2.5">
                      {komponenList.map((comp) => {
                        const val = studentScores[comp.id] ?? '';
                        const isToggleCell =
                          gradingConfig.mekanisme_input === 'tugas_toggle' && isTugasSlot(comp.urutan);

                        if (isToggleCell) {
                          const isCollected = val === DEFAULT_TUGAS_SCORE;
                          return (
                            <div key={comp.id} className="flex flex-col gap-1">
                              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                                {comp.nama}
                              </span>
                              <button
                                type="button"
                                aria-pressed={isCollected}
                                aria-label={`${comp.nama} ${siswa.nama}: ${isCollected ? 'Mengumpulkan (100)' : 'Tidak mengumpulkan (0)'}`}
                                onClick={() => handleToggleTugas(siswa.id, comp.id)}
                                className={`w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-bold tabular-nums transition cursor-pointer ${
                                  isCollected
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:border-emerald-700 dark:text-emerald-300'
                                    : 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100 dark:bg-rose-950/50 dark:border-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {isCollected ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                                <span>{isCollected ? 'Kumpul (100)' : 'Tidak (0)'}</span>
                              </button>
                            </div>
                          );
                        }

                        return (
                          <label key={comp.id} className="flex flex-col gap-1">
                            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                              {comp.nama}
                            </span>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.5"
                              placeholder="0"
                              aria-label={`Nilai ${comp.nama} untuk ${siswa.nama} (Mobile)`}
                              value={val}
                              onChange={(e) => handleScoreChange(siswa.id, comp.id, e.target.value)}
                              className="w-full min-h-[44px] text-center font-semibold text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-2 py-2 text-sm tabular-nums focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
                            />
                          </label>
                        );
                      })}
                    </div>
                  )}

                  <label className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs font-bold text-blue-900 dark:text-blue-200">
                      Nilai Akhir (Raport)
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      placeholder={avg > 0 ? String(avg) : '0'}
                      aria-label={`Nilai akhir untuk ${siswa.nama} (Mobile)`}
                      value={finalVal}
                      onChange={(e) => handleFinalScoreChange(siswa.id, e.target.value)}
                      className="w-28 min-h-[44px] text-center font-bold text-blue-900 dark:text-blue-200 bg-blue-50/40 dark:bg-slate-800 border border-blue-300 dark:border-blue-700 rounded-xl px-2.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand shadow-xs"
                    />
                  </label>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-100/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 font-semibold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="p-3 w-12 text-center">No</th>
                <th className="p-3 w-32">NISN</th>
                <th className="p-3 w-28">NIS</th>
                <th className="p-3 min-w-[160px]">Nama Siswa</th>
                {komponenList.map((comp) => (
                  <th key={comp.id} className="p-3 text-center min-w-[100px]">
                    <div className="font-bold text-slate-800 dark:text-slate-100">{comp.nama}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">Urutan #{comp.urutan}</div>
                  </th>
                ))}
                <th className="p-3 text-center w-28 bg-slate-200/50 dark:bg-slate-800">
                  <div>Rata-Rata</div>
                  {gradingConfig.mode_nilai_akhir === 'berbobot' && (
                    <div className="text-[10px] font-normal text-blue-700 dark:text-blue-300">
                      ({gradingConfig.bobot_tugas}/{gradingConfig.bobot_ujian})
                    </div>
                  )}
                </th>
                <th className="p-3 text-center w-36 bg-blue-50/60 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200">
                  Nilai Akhir (Raport)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={komponenList.length + 6} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    Memuat matriks nilai...
                  </td>
                </tr>
              ) : siswaList.length === 0 ? (
                <tr>
                  <td colSpan={komponenList.length + 6} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    Belum ada siswa di kelas ini.
                  </td>
                </tr>
              ) : (
                siswaList.map((siswa, idx) => {
                  const studentScores = scoresMap[siswa.id] || {};
                  const avg = calculateStudentAvg(siswa.id);
                  const finalVal = finalScoresMap[siswa.id] ?? '';

                  return (
                    <tr key={siswa.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition">
                      <td className="p-3 text-center font-semibold text-slate-500 dark:text-slate-400">{idx + 1}</td>
                      <td className="p-3 font-mono font-medium text-slate-600 dark:text-slate-400 text-xs">{siswa.nisn || '-'}</td>
                      <td className="p-3 font-mono font-medium text-slate-700 dark:text-slate-300 text-xs">{siswa.nis}</td>
                      <td className="p-3 font-bold text-slate-900 dark:text-slate-100">{siswa.nama}</td>

                      {/* Component score inputs / tugas toggles */}
                      {komponenList.map((comp) => {
                        const val = studentScores[comp.id] ?? '';
                        const isToggleCell =
                          gradingConfig.mekanisme_input === 'tugas_toggle' && isTugasSlot(comp.urutan);

                        if (isToggleCell) {
                          const isCollected = val === DEFAULT_TUGAS_SCORE;
                          return (
                            <td key={comp.id} className="p-2 text-center">
                              <button
                                type="button"
                                aria-pressed={isCollected}
                                aria-label={`${comp.nama} ${siswa.nama}: ${isCollected ? 'Mengumpulkan (100)' : 'Tidak mengumpulkan (0)'}`}
                                onClick={() => handleToggleTugas(siswa.id, comp.id)}
                                className={`min-w-[76px] min-h-[44px] mx-auto px-2.5 inline-flex items-center justify-center gap-1 rounded-xl border text-xs font-bold tabular-nums transition cursor-pointer ${
                                  isCollected
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:border-emerald-700 dark:text-emerald-300'
                                    : 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100 dark:bg-rose-950/50 dark:border-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {isCollected ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                                <span>{isCollected ? '100' : '0'}</span>
                              </button>
                            </td>
                          );
                        }

                        return (
                          <td key={comp.id} className="p-2 text-center">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.5"
                              placeholder="0"
                              aria-label={`Nilai ${comp.nama} untuk ${siswa.nama}`}
                              value={val}
                              onChange={(e) => handleScoreChange(siswa.id, comp.id, e.target.value)}
                              className="w-20 min-h-[44px] mx-auto text-center font-semibold text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-2 py-2 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4682b4]/30 focus:border-[#4682b4] dark:focus:border-[#6ba3ce]"
                            />
                          </td>
                        );
                      })}

                      {/* Calculated Average */}
                      <td className="p-3 text-center bg-slate-50/60 dark:bg-slate-800/40 font-bold text-slate-800 dark:text-slate-200">
                        {avg > 0 ? formatNumber(avg, 1) : '-'}
                      </td>

                      {/* Editable Final Score */}
                      <td className="p-2 text-center bg-blue-50/30 dark:bg-blue-950/20">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          placeholder={avg > 0 ? String(avg) : '0'}
                          aria-label={`Nilai akhir untuk ${siswa.nama}`}
                          value={finalVal}
                          onChange={(e) => handleFinalScoreChange(siswa.id, e.target.value)}
                          className="w-24 min-h-[44px] mx-auto text-center font-bold text-blue-900 dark:text-blue-200 bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-[#4682b4]/30 focus:border-[#4682b4] dark:focus:border-[#6ba3ce] shadow-xs"
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Manage Components (T-037) */}
      <Modal
        isOpen={isCompModalOpen}
        onClose={handleCloseCompModal}
        title="Pengaturan Komponen Nilai"
        description="Maksimal 5 komponen per mata pelajaran (misal: Tugas, UH1, UTS, UAS)."
        maxWidth="lg"
      >
        <div className="space-y-5">
          {/* Form add / edit component */}
          <form onSubmit={handleSaveComponent} className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              {editingComp ? 'Edit Komponen' : 'Tambah Komponen Baru'}
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <Input
                  label="Nama Komponen"
                  placeholder="Contoh: Tugas 1, UH 1, UTS, UAS"
                  value={compName}
                  onChange={(e) => setCompName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Select
                  label="Urutan Tampil"
                  value={compOrder}
                  onChange={(e) => setCompOrder(parseInt(e.target.value, 10))}
                  options={[1, 2, 3, 4, 5].map((num) => {
                    const existing = komponenList.find(
                      (c) => c.urutan === num && (!editingComp || c.id !== editingComp.id)
                    );
                    return {
                      value: num,
                      label: existing ? `Urutan ${num} (Dipakai: ${existing.nama})` : `Urutan ${num}`,
                    };
                  })}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {editingComp && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEditingComp(null);
                    setCompName('');
                    setCompOrder(getNextAvailableOrder(komponenList));
                  }}
                >
                  Batal Edit
                </Button>
              )}
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={savingComp}
                disabled={!editingComp && komponenList.length >= 5}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                {editingComp ? 'Simpan Perubahan' : 'Tambah Komponen'}
              </Button>
            </div>
          </form>

          {/* List of existing components */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2">
              Daftar Komponen Saat Ini ({komponenList.length}/5)
            </h4>
            {komponenList.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-slate-500 dark:text-slate-400 text-xs">
                Belum ada komponen nilai yang dibuat.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {komponenList.map((comp) => (
                  <div key={comp.id} className="p-3 flex items-center justify-between bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-brand/10 dark:bg-brand/20 text-brand font-bold text-xs flex items-center justify-center">
                        {comp.urutan}
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{comp.nama}</span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingComp(comp);
                          setCompName(comp.nama);
                          setCompOrder(comp.urutan);
                        }}
                        className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                        title="Edit Komponen"
                        aria-label={`Edit komponen nilai ${comp.nama}`}
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteComponent(comp.id, comp.nama)}
                        className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                        title="Hapus Komponen"
                        aria-label={`Hapus komponen nilai ${comp.nama}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseCompModal}
            >
              Selesai
            </Button>
          </div>
        </div>
      </Modal>

      <UploadNilaiModal
        isOpen={isUploadModalOpen}
        onClose={handleCloseUploadModal}
        supabase={supabase}
        userId={effectiveConfigGuruId || user?.id}
        activeSemester={activeSemester}
        currentKelas={currentKelas}
        kelasList={kelasList}
        currentMapel={currentMapel}
        siswaList={siswaList}
        komponenList={komponenList}
        existingScoresMap={scoresMap}
        gradingConfig={gradingConfig}
        onSuccess={async () => {
          await fetchKomponen();
          await fetchGradingData();
        }}
      />
    </div>
  );
}
