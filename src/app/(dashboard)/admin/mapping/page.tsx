'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { GitFork, Plus, Trash2, School, BookOpen, User } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Modal } from '@/components/ui/Modal';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableEmpty } from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { partitionGuruMapelAssignments } from '@/lib/mapping';
import type { Profile, Kelas, Mapel, Semester, GuruKelas, GuruMapel } from '@/lib/types';

export default function MappingAdminPage() {
  const supabase = useMemo(() => createClient(), []);
  const { success: toastSuccess, error: toastError } = useToast();
  const confirm = useConfirm();

  const [activeTab, setActiveTab] = useState<'wali' | 'mapel'>('wali');
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>('');

  const [gurus, setGurus] = useState<Profile[]>([]);
  const [kelasList, setKelasList] = useState<Kelas[]>([]);
  const [mapelList, setMapelList] = useState<Mapel[]>([]);

  const [waliMappings, setWaliMappings] = useState<GuruKelas[]>([]);
  const [mapelMappings, setMapelMappings] = useState<GuruMapel[]>([]);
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
      <div role="tablist" aria-label="Kategori Mapping Guru" className="flex border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'wali'}
          onClick={() => setActiveTab('wali')}
          className={`flex items-center gap-2 px-5 py-3 min-h-[44px] text-sm font-semibold border-b-2 transition cursor-pointer ${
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
          className={`flex items-center gap-2 px-5 py-3 min-h-[44px] text-sm font-semibold border-b-2 transition cursor-pointer ${
            activeTab === 'mapel'
              ? 'border-brand text-brand'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Guru Mata Pelajaran ({mapelMappings.length})</span>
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
    </div>
  );
}
