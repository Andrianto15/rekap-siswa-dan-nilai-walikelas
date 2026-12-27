'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { GitFork, Plus, Trash2, School, BookOpen, User, SlidersHorizontal, Settings2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Modal } from '@/components/ui/Modal';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableEmpty } from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { partitionGuruMapelAssignments } from '@/lib/mapping';
import {
  DEFAULT_BOBOT_TUGAS,
  DEFAULT_BOBOT_UJIAN,
  TOTAL_BOBOT_REQUIRED,
  normalizeKonfigurasiPenilaian,
  validateKonfigurasiPenilaian,
} from '@/lib/penilaian-config';
import type {
  Profile,
  Kelas,
  Mapel,
  Semester,
  GuruKelas,
  GuruMapel,
  KonfigurasiPenilaianGuru,
  MekanismeInputNilai,
  ModeNilaiAkhir,
} from '@/lib/types';

export default function MappingAdminPage() {
  const supabase = useMemo(() => createClient(), []);
  const { success: toastSuccess, error: toastError } = useToast();
  const confirm = useConfirm();

  const [activeTab, setActiveTab] = useState<'wali' | 'mapel' | 'penilaian'>('wali');
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>('');

  const [gurus, setGurus] = useState<Profile[]>([]);
  const [kelasList, setKelasList] = useState<Kelas[]>([]);
  const [mapelList, setMapelList] = useState<Mapel[]>([]);

  const [waliMappings, setWaliMappings] = useState<GuruKelas[]>([]);
  const [mapelMappings, setMapelMappings] = useState<GuruMapel[]>([]);
  const [penilaianConfigs, setPenilaianConfigs] = useState<KonfigurasiPenilaianGuru[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal Wali Kelas
  const [isWaliModalOpen, setIsWaliModalOpen] = useState(false);
  const [selectedGuruIdWali, setSelectedGuruIdWali] = useState('');
  const [selectedKelasId, setSelectedKelasId] = useState('');
  const [submittingWali, setSubmittingWali] = useState(false);

  // Modal Guru Mapel
  const [isMapelModalOpen, setIsMapelModalOpen] = useState(false);
  const [selectedGuruIdMapel, setSelectedGuruIdMapel] = useState('');
  const [selectedMapelId, setSelectedMapelId] = useState('');
  const [selectedKelasIdsMapel, setSelectedKelasIdsMapel] = useState<string[]>([]);
  const [submittingMapel, setSubmittingMapel] = useState(false);

  // Modal Konfigurasi Penilaian Guru
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [editingGuruConfig, setEditingGuruConfig] = useState<Profile | null>(null);
  const [configMekanisme, setConfigMekanisme] = useState<MekanismeInputNilai>('manual');
  const [configModeNilaiAkhir, setConfigModeNilaiAkhir] = useState<ModeNilaiAkhir>('rata_rata');
  const [configBobotTugas, setConfigBobotTugas] = useState<number>(DEFAULT_BOBOT_TUGAS);
  const [configBobotUjian, setConfigBobotUjian] = useState<number>(DEFAULT_BOBOT_UJIAN);
  const [submittingConfig, setSubmittingConfig] = useState(false);

  // Fetch base metadata: Semesters, Gurus, Kelas, Mapel
  const fetchMetadata = useCallback(async () => {
    try {
      // Semesters with tahun ajaran
      const { data: semData } = await supabase
        .from('semester')
        .select(`
          *,
          tahun_ajaran (*)
        `)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (semData && semData.length > 0) {
        setSemesters(semData as unknown as Semester[]);
        const active = semData.find((s) => s.is_active) || semData[0];
        setSelectedSemesterId(active.id);
      }

      // Gurus (role = 'guru' or 'admin')
      const { data: guruData } = await supabase
        .from('profiles')
        .select('*')
        .is('deleted_at', null)
        .order('full_name', { ascending: true });
      if (guruData) setGurus(guruData);

      // Kelas
      const { data: kData } = await supabase
        .from('kelas')
        .select('*')
        .is('deleted_at', null)
        .order('nama', { ascending: true });
      if (kData) setKelasList(kData);

      // Mapel
      const { data: mData } = await supabase
        .from('mapel')
        .select('*')
        .is('deleted_at', null)
        .order('nama', { ascending: true });
      if (mData) setMapelList(mData);
    } catch (err: unknown) {
      toastError('Gagal Mengambil Metadata', (err as Error).message);
    }
  }, [supabase, toastError]);

  // Fetch mappings for the selected semester
  const fetchMappings = useCallback(async (semId: string) => {
    if (!semId) return;
    setLoading(true);
    try {
      // Fetch Wali Kelas
      const { data: waliData, error: waliError } = await supabase
        .from('guru_kelas')
        .select(`
          *,
          guru:profiles (*),
          kelas:kelas (*)
        `)
        .eq('semester_id', semId)
        .is('deleted_at', null);

      if (waliError) throw waliError;
      setWaliMappings((waliData || []) as unknown as GuruKelas[]);

      // Fetch Guru Mapel
      const { data: mapelData, error: mapelError } = await supabase
        .from('guru_mapel')
        .select(`
          *,
          guru:profiles (*),
          mapel:mapel (*),
          kelas:kelas (*)
        `)
        .eq('semester_id', semId)
        .is('deleted_at', null);

      if (mapelError) throw mapelError;
      setMapelMappings((mapelData || []) as unknown as GuruMapel[]);

      // Fetch Konfigurasi Penilaian Guru
      const { data: configData, error: configError } = await supabase
        .from('konfigurasi_penilaian_guru')
        .select('*')
        .eq('semester_id', semId)
        .is('deleted_at', null);

      if (configError) throw configError;
      setPenilaianConfigs((configData || []) as unknown as KonfigurasiPenilaianGuru[]);
    } catch (err: unknown) {
      toastError('Gagal Mengambil Data Mapping', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [supabase, toastError]);

  useEffect(() => {
    fetchMetadata();
  }, [fetchMetadata]);

  useEffect(() => {
    if (selectedSemesterId) {
      fetchMappings(selectedSemesterId);
    }
  }, [selectedSemesterId, fetchMappings]);

  // Save Wali Kelas Mapping
  const handleSaveWali = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuruIdWali || !selectedKelasId || !selectedSemesterId) return;
    setSubmittingWali(true);

    try {
      const { data: existingRows, error: fetchErr } = await supabase
        .from('guru_kelas')
        .select('id')
        .eq('guru_id', selectedGuruIdWali)
        .eq('semester_id', selectedSemesterId)
        .order('deleted_at', { ascending: true, nullsFirst: true })
        .limit(1);

      if (fetchErr) throw fetchErr;
      const existing = existingRows?.[0];

      let saveError;
      if (existing) {
        const { error } = await supabase
          .from('guru_kelas')
          .update({
            kelas_id: selectedKelasId,
            deleted_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id);
        saveError = error;
      } else {
        const { error } = await supabase.from('guru_kelas').insert({
          guru_id: selectedGuruIdWali,
          kelas_id: selectedKelasId,
          semester_id: selectedSemesterId,
          updated_at: new Date().toISOString(),
        });
        saveError = error;
      }

      if (saveError) throw saveError;
      toastSuccess('Berhasil', 'Penetapan Wali Kelas berhasil disimpan');
      setIsWaliModalOpen(false);
      fetchMappings(selectedSemesterId);
    } catch (err: unknown) {
      toastError('Gagal Menyimpan', (err as Error).message);
    } finally {
      setSubmittingWali(false);
    }
  };

  // Delete Wali Kelas Mapping
  const handleDeleteWali = async (id: string) => {
    const isConfirmed = await confirm({
      title: 'Hapus Penugasan Wali Kelas',
      message: 'Hapus penugasan wali kelas ini? Guru tidak akan lagi memiliki akses sebagai wali kelas untuk kelas tersebut.',
      confirmText: 'Hapus Penugasan',
      variant: 'danger',
    });
    if (!isConfirmed) return;
    try {
      const { error } = await supabase
        .from('guru_kelas')
        .update({
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (error) throw error;
      toastSuccess('Berhasil', 'Penugasan wali kelas dihapus');
      fetchMappings(selectedSemesterId);
    } catch (err: unknown) {
      toastError('Gagal Menghapus', (err as Error).message);
    }
  };

  const toggleKelasMapel = (kelasId: string) => {
    setSelectedKelasIdsMapel((prev) =>
      prev.includes(kelasId) ? prev.filter((id) => id !== kelasId) : [...prev, kelasId]
    );
  };

  const handleToggleAllKelasMapel = () => {
    if (selectedKelasIdsMapel.length === kelasList.length) {
      setSelectedKelasIdsMapel([]);
    } else {
      setSelectedKelasIdsMapel(kelasList.map((k) => k.id));
    }
  };

  // Save Guru Mapel Mapping (supports multiple classes at once)
  const handleSaveMapel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuruIdMapel || !selectedMapelId || selectedKelasIdsMapel.length === 0 || !selectedSemesterId) return;
    setSubmittingMapel(true);

    try {
      const { data: existingRows, error: fetchErr } = await supabase
        .from('guru_mapel')
        .select('id, kelas_id, deleted_at')
        .eq('guru_id', selectedGuruIdMapel)
        .eq('mapel_id', selectedMapelId)
        .eq('semester_id', selectedSemesterId)
        .in('kelas_id', selectedKelasIdsMapel);

      if (fetchErr) throw fetchErr;

      const nowIso = new Date().toISOString();
      const { toInsert, toRestoreIds, alreadyActiveCount } = partitionGuruMapelAssignments({
        guruId: selectedGuruIdMapel,
        mapelId: selectedMapelId,
        semesterId: selectedSemesterId,
        kelasIds: selectedKelasIdsMapel,
        existingRows: (existingRows || []) as { id: string; kelas_id: string | null; deleted_at?: string | null }[],
        timestamp: nowIso,
      });

      if (toRestoreIds.length > 0) {
        const { error: restoreErr } = await supabase
          .from('guru_mapel')
          .update({
            deleted_at: null,
            updated_at: nowIso,
          })
          .in('id', toRestoreIds);
        if (restoreErr) throw restoreErr;
      }

      if (toInsert.length > 0) {
        const { error: insertErr } = await supabase.from('guru_mapel').insert(toInsert);
        if (insertErr) throw insertErr;
      }

      const savedCount = toRestoreIds.length + toInsert.length;
      if (savedCount === 0 && alreadyActiveCount > 0) {
        toastSuccess('Sudah Terdaftar', `${alreadyActiveCount} penugasan kelas sudah aktif sebelumnya`);
      } else {
        toastSuccess('Berhasil', `${savedCount} penugasan kelas Guru Mata Pelajaran berhasil disimpan`);
      }

      setIsMapelModalOpen(false);
      fetchMappings(selectedSemesterId);
    } catch (err: unknown) {
      toastError('Gagal Menyimpan', (err as Error).message);
    } finally {
      setSubmittingMapel(false);
    }
  };

  // Delete Guru Mapel Mapping
  const handleDeleteMapel = async (id: string) => {
    const isConfirmed = await confirm({
      title: 'Hapus Penugasan Guru Mapel',
      message: 'Hapus penugasan mata pelajaran ini? Guru tidak akan lagi memiliki akses input nilai untuk mapel tersebut.',
      confirmText: 'Hapus Penugasan',
      variant: 'danger',
    });
    if (!isConfirmed) return;
    try {
      const { error } = await supabase
        .from('guru_mapel')
        .update({
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (error) throw error;
      toastSuccess('Berhasil', 'Penugasan guru mapel dihapus');
      fetchMappings(selectedSemesterId);
    } catch (err: unknown) {
      toastError('Gagal Menghapus', (err as Error).message);
    }
  };

  // Peta konfigurasi penilaian berdasarkan guru_id untuk lookup cepat
  const configByGuruId = useMemo(() => {
    const map = new Map<string, KonfigurasiPenilaianGuru>();
    for (const cfg of penilaianConfigs) {
      if (cfg.guru_id) map.set(cfg.guru_id, cfg);
    }
    return map;
  }, [penilaianConfigs]);

  const handleOpenConfigModal = (guru: Profile) => {
    const existing = normalizeKonfigurasiPenilaian(configByGuruId.get(guru.id));
    setEditingGuruConfig(guru);
    setConfigMekanisme(existing.mekanisme_input);
    setConfigModeNilaiAkhir(existing.mode_nilai_akhir);
    setConfigBobotTugas(existing.bobot_tugas);
    setConfigBobotUjian(existing.bobot_ujian);
    setIsConfigModalOpen(true);
  };

  const handleBobotTugasChange = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      setConfigBobotTugas(0);
      setConfigBobotUjian(TOTAL_BOBOT_REQUIRED);
      return;
    }
    const clamped = Math.min(Math.max(parsed, 0), TOTAL_BOBOT_REQUIRED);
    setConfigBobotTugas(clamped);
    setConfigBobotUjian(TOTAL_BOBOT_REQUIRED - clamped);
  };

  const handleBobotUjianChange = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      setConfigBobotUjian(0);
      setConfigBobotTugas(TOTAL_BOBOT_REQUIRED);
      return;
    }
    const clamped = Math.min(Math.max(parsed, 0), TOTAL_BOBOT_REQUIRED);
    setConfigBobotUjian(clamped);
    setConfigBobotTugas(TOTAL_BOBOT_REQUIRED - clamped);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGuruConfig || !selectedSemesterId) return;

    const payload = {
      mekanisme_input: configMekanisme,
      mode_nilai_akhir: configModeNilaiAkhir,
      bobot_tugas: configModeNilaiAkhir === 'berbobot' ? configBobotTugas : DEFAULT_BOBOT_TUGAS,
      bobot_ujian: configModeNilaiAkhir === 'berbobot' ? configBobotUjian : DEFAULT_BOBOT_UJIAN,
    };

    const validation = validateKonfigurasiPenilaian(payload);
    if (!validation.valid) {
      toastError('Konfigurasi Tidak Valid', validation.error || 'Periksa kembali bobot penilaian.');
      return;
    }

    setSubmittingConfig(true);
    try {
      const { data: existingRows, error: fetchErr } = await supabase
        .from('konfigurasi_penilaian_guru')
        .select('id')
        .eq('guru_id', editingGuruConfig.id)
        .eq('semester_id', selectedSemesterId)
        .order('deleted_at', { ascending: true, nullsFirst: true })
        .limit(1);

      if (fetchErr) throw fetchErr;
      const existing = existingRows?.[0];
      const nowIso = new Date().toISOString();

      if (existing) {
        const { error } = await supabase
          .from('konfigurasi_penilaian_guru')
          .update({
            ...payload,
            deleted_at: null,
            updated_at: nowIso,
          })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('konfigurasi_penilaian_guru').insert({
          guru_id: editingGuruConfig.id,
          semester_id: selectedSemesterId,
          ...payload,
          updated_at: nowIso,
        });
        if (error) throw error;
      }

      toastSuccess('Berhasil', `Mekanisme penilaian untuk ${editingGuruConfig.full_name} berhasil disimpan.`);
      setIsConfigModalOpen(false);
      fetchMappings(selectedSemesterId);
    } catch (err: unknown) {
      toastError('Gagal Menyimpan Konfigurasi', (err as Error).message);
    } finally {
      setSubmittingConfig(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-brand/10 text-brand dark:bg-brand/20 rounded-xl">
              <GitFork className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Mapping Guru</h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Petakan guru sebagai wali kelas atau pengampu mata pelajaran pada tiap semester.
          </p>
        </div>

        {/* Semester Filter */}
        <div className="w-full sm:w-64">
          <Select
            aria-label="Pilih Semester"
            value={selectedSemesterId}
            onChange={(e) => setSelectedSemesterId(e.target.value)}
            options={semesters.map((s) => ({
              value: s.id,
              label: `${s.tahun_ajaran?.nama || ''} - Semester ${s.tipe.toUpperCase()} ${s.is_active ? '(Aktif)' : ''}`,
            }))}
          />
        </div>
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Kategori Mapping Guru" className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'wali'}
          onClick={() => setActiveTab('wali')}
          className={`flex items-center gap-2 px-5 py-3 min-h-[44px] shrink-0 whitespace-nowrap text-sm font-semibold border-b-2 transition cursor-pointer ${
            activeTab === 'wali'
              ? 'border-brand text-brand'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <School className="w-4 h-4" />
          <span>Wali Kelas ({waliMappings.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'mapel'}
          onClick={() => setActiveTab('mapel')}
          className={`flex items-center gap-2 px-5 py-3 min-h-[44px] shrink-0 whitespace-nowrap text-sm font-semibold border-b-2 transition cursor-pointer ${
            activeTab === 'mapel'
              ? 'border-brand text-brand'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Guru Mata Pelajaran ({mapelMappings.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'penilaian'}
          onClick={() => setActiveTab('penilaian')}
          className={`flex items-center gap-2 px-5 py-3 min-h-[44px] shrink-0 whitespace-nowrap text-sm font-semibold border-b-2 transition cursor-pointer ${
            activeTab === 'penilaian'
              ? 'border-brand text-brand'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Mekanisme Penilaian ({gurus.length})</span>
        </button>
      </div>

      {/* Tab 1: Wali Kelas */}
      {activeTab === 'wali' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Satu guru menjadi wali kelas untuk satu rombel kelas per semester.
            </p>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setSelectedGuruIdWali('');
                setSelectedKelasId('');
                setIsWaliModalOpen(true);
              }}
            >
              Tugaskan Wali Kelas
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">No</TableHead>
                <TableHead>Nama Guru</TableHead>
                <TableHead>Kelas Binaan</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableEmpty colSpan={4} message="Memuat penugasan wali kelas..." />
              ) : waliMappings.length === 0 ? (
                <TableEmpty colSpan={4} message="Belum ada guru yang ditugaskan sebagai wali kelas di semester ini." />
              ) : (
                waliMappings.map((item, index) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-semibold text-slate-500 dark:text-slate-400">{index + 1}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 font-bold text-xs flex items-center justify-center">
                          <User className="w-4 h-4" />
                        </div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{item.guru?.full_name || 'Guru'}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 font-bold text-xs border border-emerald-200 dark:border-emerald-800/60">
                        Kelas {item.kelas?.nama}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteWali(item.id)}
                        className="p-2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                        title="Hapus Penugasan"
                        aria-label={`Hapus penugasan wali kelas ${item.guru?.full_name || 'Guru'} untuk kelas ${item.kelas?.nama || ''}`.trim()}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Tab 2: Guru Mapel */}
      {activeTab === 'mapel' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Guru dapat mengampu satu atau lebih mata pelajaran pada semester ini.
            </p>
            <Button
              variant="primary"
              size="sm"
              className="min-h-[44px]"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setSelectedGuruIdMapel('');
                setSelectedMapelId('');
                setSelectedKelasIdsMapel([]);
                setIsMapelModalOpen(true);
              }}
            >
              Tugaskan Guru Mapel
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">No</TableHead>
                <TableHead>Nama Guru</TableHead>
                <TableHead>Mata Pelajaran yang Diampu</TableHead>
                <TableHead>Kelas</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableEmpty colSpan={5} message="Memuat penugasan guru mata pelajaran..." />
              ) : mapelMappings.length === 0 ? (
                <TableEmpty colSpan={5} message="Belum ada penugasan guru mata pelajaran di semester ini." />
              ) : (
                mapelMappings.map((item, index) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-semibold text-slate-500 dark:text-slate-400">{index + 1}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-brand/10 text-brand dark:bg-brand/20 font-bold text-xs flex items-center justify-center">
                          <User className="w-4 h-4" />
                        </div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{item.guru?.full_name || 'Guru'}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-brand/10 text-brand dark:bg-brand/20 font-bold text-xs border border-brand/20 dark:border-brand/30">
                        {item.mapel?.nama}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 font-semibold text-xs border border-slate-200 dark:border-slate-700">
                        {item.kelas?.nama || 'Semua Kelas'}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteMapel(item.id)}
                        className="p-1.5 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                        title="Hapus Penugasan"
                        aria-label={`Hapus penugasan mapel ${item.mapel?.nama || ''} ${item.kelas?.nama || ''} untuk ${item.guru?.full_name || 'Guru'}`.trim()}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Tab 3: Mekanisme Penilaian */}
      {activeTab === 'penilaian' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Atur mekanisme input nilai dan komposisi nilai akhir per guru pada semester ini. Tanpa pengaturan khusus, guru menggunakan mode Manual dan Rata-rata Murni.
          </p>

          {/* Mobile Card View */}
          <div className="md:hidden space-y-3">
            {loading ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                Memuat konfigurasi penilaian guru...
              </div>
            ) : gurus.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                Belum ada data guru tersedia.
              </div>
            ) : (
              gurus.map((guru) => {
                const cfg = normalizeKonfigurasiPenilaian(configByGuruId.get(guru.id));
                const isToggle = cfg.mekanisme_input === 'tugas_toggle';
                const isWeighted = cfg.mode_nilai_akhir === 'berbobot';
                return (
                  <div
                    key={guru.id}
                    className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 shrink-0 rounded-full bg-brand/10 text-brand dark:bg-brand/20 flex items-center justify-center">
                          <User className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                            {guru.full_name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                            {guru.role}
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-[44px] shrink-0"
                        leftIcon={<Settings2 className="w-4 h-4" />}
                        aria-label={`Atur mekanisme penilaian ${guru.full_name}`}
                        onClick={() => handleOpenConfigModal(guru)}
                      >
                        Atur
                      </Button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          isToggle
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                            : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {isToggle ? 'Tugas Toggle (1-3) + UTS/UAS' : 'Manual (Eksisting)'}
                      </span>
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          isWeighted
                            ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60'
                            : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {isWeighted
                          ? `Berbobot (${cfg.bobot_tugas}% / ${cfg.bobot_ujian}%)`
                          : 'Rata-rata Murni'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">No</TableHead>
                  <TableHead>Nama Guru</TableHead>
                  <TableHead>Mekanisme Input</TableHead>
                  <TableHead>Komposisi Nilai Akhir</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableEmpty colSpan={5} message="Memuat konfigurasi penilaian guru..." />
                ) : gurus.length === 0 ? (
                  <TableEmpty colSpan={5} message="Belum ada data guru tersedia." />
                ) : (
                  gurus.map((guru, index) => {
                    const cfg = normalizeKonfigurasiPenilaian(configByGuruId.get(guru.id));
                    const isToggle = cfg.mekanisme_input === 'tugas_toggle';
                    const isWeighted = cfg.mode_nilai_akhir === 'berbobot';
                    return (
                      <TableRow key={guru.id}>
                        <TableCell className="font-semibold text-slate-500 dark:text-slate-400">{index + 1}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-brand/10 text-brand dark:bg-brand/20 font-bold text-xs flex items-center justify-center">
                              <User className="w-4 h-4" />
                            </div>
                            <div>
                              <span className="font-semibold text-slate-900 dark:text-slate-100 block">{guru.full_name}</span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">{guru.role}</span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border ${
                              isToggle
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                                : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {isToggle ? 'Tugas Toggle (1-3) + UTS/UAS' : 'Manual (Eksisting)'}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border ${
                              isWeighted
                                ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60'
                                : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {isWeighted
                              ? `Berbobot (${cfg.bobot_tugas}% Tugas / ${cfg.bobot_ujian}% UTS & UAS)`
                              : 'Rata-rata Murni'}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            className="min-h-[44px]"
                            leftIcon={<Settings2 className="w-4 h-4" />}
                            aria-label={`Atur mekanisme penilaian ${guru.full_name}`}
                            onClick={() => handleOpenConfigModal(guru)}
                          >
                            Atur
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* Modal: Assign Wali Kelas */}
      <Modal
        isOpen={isWaliModalOpen}
        onClose={() => setIsWaliModalOpen(false)}
        title="Tugaskan Wali Kelas"
        description="Pilih guru dan rombongan kelas binaan."
      >
        <form onSubmit={handleSaveWali} className="space-y-4">
          <Select
            label="Pilih Guru"
            value={selectedGuruIdWali}
            onChange={(e) => setSelectedGuruIdWali(e.target.value)}
            placeholder="-- Pilih Guru --"
            required
            options={gurus.map((g) => ({
              value: g.id,
              label: `${g.full_name} (${g.role})`,
            }))}
          />

          <Select
            label="Pilih Kelas"
            value={selectedKelasId}
            onChange={(e) => setSelectedKelasId(e.target.value)}
            placeholder="-- Pilih Kelas --"
            required
            options={kelasList.map((k) => ({
              value: k.id,
              label: k.nama,
            }))}
          />

          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsWaliModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={submittingWali}>
              Tugaskan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Assign Guru Mapel */}
      <Modal
        isOpen={isMapelModalOpen}
        onClose={() => setIsMapelModalOpen(false)}
        title="Tugaskan Guru Mata Pelajaran"
        description="Pilih guru, mata pelajaran, dan kelas yang diampu."
      >
        <form onSubmit={handleSaveMapel} className="space-y-4">
          <Select
            label="Pilih Guru"
            value={selectedGuruIdMapel}
            onChange={(e) => setSelectedGuruIdMapel(e.target.value)}
            placeholder="-- Pilih Guru --"
            required
            options={gurus.map((g) => ({
              value: g.id,
              label: `${g.full_name} (${g.role})`,
            }))}
          />

          <Select
            label="Pilih Mata Pelajaran"
            value={selectedMapelId}
            onChange={(e) => setSelectedMapelId(e.target.value)}
            placeholder="-- Pilih Mata Pelajaran --"
            required
            options={mapelList.map((m) => ({
              value: m.id,
              label: m.nama,
            }))}
          />

          <fieldset className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <legend className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Pilih Kelas ({selectedKelasIdsMapel.length} dipilih)
              </legend>
              {kelasList.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleAllKelasMapel}
                  className="min-h-[44px] px-2 text-xs font-semibold text-brand hover:underline cursor-pointer"
                >
                  {selectedKelasIdsMapel.length === kelasList.length ? 'Batal Semua' : 'Pilih Semua'}
                </button>
              )}
            </div>

            {kelasList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada data kelas tersedia.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-52 overflow-y-auto p-1">
                {kelasList.map((k) => {
                  const checked = selectedKelasIdsMapel.includes(k.id);
                  return (
                    <label
                      key={k.id}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer transition select-none ${
                        checked
                          ? 'bg-brand/10 border-brand text-brand dark:bg-brand/20 dark:border-brand dark:text-slate-100'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-brand/50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleKelasMapel(k.id)}
                        className="w-4 h-4 rounded border-slate-300 text-brand focus:ring-brand"
                      />
                      <span className="truncate">{k.nama}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>

          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              onClick={() => setIsMapelModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="min-h-[44px]"
              isLoading={submittingMapel}
              disabled={selectedKelasIdsMapel.length === 0}
            >
              Tugaskan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Konfigurasi Mekanisme Penilaian Guru */}
      <Modal
        isOpen={isConfigModalOpen}
        onClose={() => setIsConfigModalOpen(false)}
        title="Konfigurasi Mekanisme Penilaian"
        description={
          editingGuruConfig
            ? `Atur mekanisme input & komposisi nilai akhir untuk ${editingGuruConfig.full_name}.`
            : 'Atur mekanisme input dan komposisi nilai akhir guru.'
        }
      >
        <form onSubmit={handleSaveConfig} className="space-y-4">
          <Select
            label="Mekanisme Input Nilai"
            value={configMekanisme}
            onChange={(e) => setConfigMekanisme(e.target.value as MekanismeInputNilai)}
            options={[
              {
                value: 'manual',
                label: 'Manual (Eksisting) — input angka 0-100 untuk semua komponen',
              },
              {
                value: 'tugas_toggle',
                label: 'Tugas Toggle (1-3) + UTS/UAS (4-5) — default 100, toggle ke 0',
              },
            ]}
          />

          <Select
            label="Komposisi Nilai Akhir"
            value={configModeNilaiAkhir}
            onChange={(e) => setConfigModeNilaiAkhir(e.target.value as ModeNilaiAkhir)}
            options={[
              {
                value: 'rata_rata',
                label: 'Rata-rata Murni dari semua komponen terisi',
              },
              {
                value: 'berbobot',
                label: 'Berbobot (Tugas % + UTS & UAS %)',
              },
            ]}
          />

          {configModeNilaiAkhir === 'berbobot' && (
            <div className="p-3.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Bobot Tugas (%)"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={configBobotTugas}
                  onChange={(e) => handleBobotTugasChange(e.target.value)}
                  required
                />
                <Input
                  label="Bobot UTS & UAS (%)"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={configBobotUjian}
                  onChange={(e) => handleBobotUjianChange(e.target.value)}
                  required
                />
              </div>
              <p className="text-[11px] text-blue-900 dark:text-blue-200 font-medium">
                Total bobot: {configBobotTugas + configBobotUjian}% (otomatis seimbang ke 100%). Nilai Tugas dihitung dari rata-rata komponen #1–#3, dan UTS/UAS dari rata-rata komponen #4–#5.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              onClick={() => setIsConfigModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="min-h-[44px]"
              isLoading={submittingConfig}
            >
              Simpan Konfigurasi
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
