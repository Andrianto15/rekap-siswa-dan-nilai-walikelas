'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Users,
  Plus,
  FileSpreadsheet,
  Download,
  Upload,
  Search,
  Edit2,
  Trash2,
  AlertCircle,
  CheckCircle2,
  FileUp,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Modal } from '@/components/ui/Modal';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableEmpty } from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';
import { downloadExcelTemplate, parseExcelFile, MAX_EXCEL_FILE_SIZE } from '@/lib/excel';
import {
  ALL_KELAS_OPTION,
  parseGender,
  partitionSiswaImport,
  toggleSiswaSelection,
  toggleAllSiswaSelection,
  isAllSiswaSelected,
  isSomeSiswaSelected,
  resolveDefaultKelasId,
  buildKelasFilterOptions,
  buildModalKelasOptions,
  findDuplicateActiveNis,
  findImportNisConflicts,
  formatSiswaSaveError,
  filterSiswaGlobal,
} from '@/lib/siswa';
import type { Siswa, Kelas, Semester, GuruKelas, JenisKelamin } from '@/lib/types';

interface ParsedExcelRow {
  NIS?: string | number;
  NISN?: string | number;
  'Nama Lengkap'?: string;
  'L/P'?: string;
  'Jenis Kelamin'?: string;
  JK?: string;
  nis?: string | number;
  nisn?: string | number;
  nama?: string;
  nama_lengkap?: string;
  jenis_kelamin?: string;
  jk?: string;
  gender?: string;
  [key: string]: unknown;
}

interface ParsedSiswa {
  nis: string;
  nisn?: string;
  nama: string;
  jenis_kelamin?: JenisKelamin;
  isValid: boolean;
  error?: string;
}

export default function SiswaPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user } = useAuth();
  const { isAdmin } = useRole();
  const { success: toastSuccess, error: toastError, info: toastInfo } = useToast();
  const confirm = useConfirm();

  const [activeSemester, setActiveSemester] = useState<Semester | null>(null);
  const [kelasList, setKelasList] = useState<Kelas[]>([]);
  const [assignedKelasId, setAssignedKelasId] = useState<string>('');
  const [selectedKelasId, setSelectedKelasId] = useState<string>('');

  const [siswaList, setSiswaList] = useState<Siswa[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingBulk, setDeletingBulk] = useState(false);

  // Modal: Add / Edit Single Student
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSiswa, setEditingSiswa] = useState<Siswa | null>(null);
  const [nis, setNis] = useState('');
  const [nisn, setNisn] = useState('');
  const [nama, setNama] = useState('');
  const [jenisKelamin, setJenisKelamin] = useState<JenisKelamin | ''>('');
  const [modalKelasId, setModalKelasId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modal: Import Excel
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [parsedList, setParsedList] = useState<ParsedSiswa[]>([]);
  const [importing, setImporting] = useState(false);

  // Fetch initial active semester and class assignment
  const initData = useCallback(async () => {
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

        // 2. Get all classes
        const { data: kData } = await supabase
          .from('kelas')
          .select('*')
          .is('deleted_at', null)
          .order('nama', { ascending: true });

        if (kData) setKelasList(kData);

        // 3. If teacher, find assigned class; otherwise default to X APAT
        let guruAssignedId: string | null = null;
        if (user && !isAdmin) {
          const { data: guruKelasData } = await supabase
            .from('guru_kelas')
            .select('*')
            .eq('guru_id', user.id)
            .eq('semester_id', semData.id)
            .is('deleted_at', null)
            .single();

          if (guruKelasData) {
            guruAssignedId = (guruKelasData as GuruKelas).kelas_id;
            setAssignedKelasId(guruAssignedId);
          }
        }

        if (kData && kData.length > 0) {
          setSelectedKelasId(resolveDefaultKelasId(kData, guruAssignedId, isAdmin));
        }
      }
    } catch (err: unknown) {
      toastError('Gagal Mengambil Data Awal', (err as Error).message);
    }
  }, [supabase, user, isAdmin, toastError]);

  const isGlobalMode = isAdmin && (selectedKelasId === ALL_KELAS_OPTION || searchQuery.trim().length > 0);

  // Fetch student list for selected class (or all classes when admin searches globally / selects Semua Kelas)
  const fetchSiswa = useCallback(async () => {
    if (!activeSemester) return;
    if (!isGlobalMode && !selectedKelasId) return;
    setLoading(true);

    try {
      let query = supabase
        .from('siswa')
        .select('*, kelas:kelas(id, nama)')
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null)
        .order('nama', { ascending: true });

      if (!isGlobalMode) {
        const targetKelasId = isAdmin ? selectedKelasId : assignedKelasId || selectedKelasId;
        query = query.eq('kelas_id', targetKelasId);
      }

      const { data, error } = await query;

      if (error) throw error;
      setSiswaList((data as unknown as Siswa[]) || []);
      setSelectedIds((prev) => prev.filter((id) => (data || []).some((s) => s.id === id)));
    } catch (err: unknown) {
      toastError('Gagal Memuat Daftar Siswa', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [supabase, selectedKelasId, assignedKelasId, activeSemester, isAdmin, isGlobalMode, toastError]);

  useEffect(() => {
    initData();
  }, [initData]);

  useEffect(() => {
    if (activeSemester && (isGlobalMode || selectedKelasId)) {
      fetchSiswa();
    }
  }, [selectedKelasId, activeSemester, isGlobalMode, fetchSiswa]);

  // Current selected class object
  const currentKelas = useMemo(
    () => kelasList.find((k) => k.id === selectedKelasId),
    [kelasList, selectedKelasId]
  );

  const kelasNameById = useMemo(
    () => new Map(kelasList.map((k) => [k.id, k.nama])),
    [kelasList]
  );

  // Available classes: admin sees Semua Kelas + all classes, non-admin only sees assigned class (SEC-04 UI Layer)
  const availableKelasOptions = useMemo(
    () => buildKelasFilterOptions(kelasList, assignedKelasId || selectedKelasId, isAdmin),
    [isAdmin, kelasList, assignedKelasId, selectedKelasId]
  );

  const modalKelasOptions = useMemo(
    () => buildModalKelasOptions(kelasList, assignedKelasId || selectedKelasId, isAdmin),
    [isAdmin, kelasList, assignedKelasId, selectedKelasId]
  );

  // Filtered students by search query
  const filteredSiswa = useMemo(
    () => filterSiswaGlobal(siswaList, searchQuery),
    [siswaList, searchQuery]
  );

  // Selection states & helpers
  const visibleIds = useMemo(() => filteredSiswa.map((s) => s.id), [filteredSiswa]);
  const isAllSelected = useMemo(() => isAllSiswaSelected(selectedIds, visibleIds), [selectedIds, visibleIds]);
  const isSomeSelected = useMemo(() => isSomeSiswaSelected(selectedIds, visibleIds), [selectedIds, visibleIds]);

  const handleToggleSelectAll = () => {
    setSelectedIds((prev) => toggleAllSiswaSelection(prev, visibleIds));
  };

  const handleToggleSelectSiswa = (id: string) => {
    setSelectedIds((prev) => toggleSiswaSelection(prev, id));
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  // Open modal add / edit single student
  const openModal = (siswa?: Siswa) => {
    if (!siswa && selectedKelasId === ALL_KELAS_OPTION) {
      toastInfo('Pilih Kelas Terlebih Dahulu', 'Silakan pilih kelas tujuan pada filter Pilih Kelas sebelum menambah siswa baru.');
      return;
    }
    if (siswa) {
      setEditingSiswa(siswa);
      setNis(siswa.nis);
      setNisn(siswa.nisn || '');
      setNama(siswa.nama);
      setJenisKelamin(siswa.jenis_kelamin || '');
      setModalKelasId(siswa.kelas_id);
    } else {
      setEditingSiswa(null);
      setNis('');
      setNisn('');
      setNama('');
      setJenisKelamin('');
      setModalKelasId(selectedKelasId);
    }
    setIsModalOpen(true);
  };

  // Submit add / edit single student
  const handleSaveSiswa = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNis = nis.trim();
    const targetKelasId = isAdmin ? (modalKelasId || selectedKelasId) : (assignedKelasId || selectedKelasId);
    if (!trimmedNis || !nama.trim() || !targetKelasId || targetKelasId === ALL_KELAS_OPTION || !activeSemester) return;
    setSubmitting(true);

    try {
      const { data: activeWithSameNis, error: checkErr } = await supabase
        .from('siswa')
        .select('id, nis, nama, kelas_id')
        .eq('semester_id', activeSemester.id)
        .eq('nis', trimmedNis)
        .is('deleted_at', null);

      if (checkErr) throw checkErr;

      const duplicate = findDuplicateActiveNis(trimmedNis, activeWithSameNis || [], editingSiswa?.id);
      if (duplicate) {
        const dupKelasNama = kelasNameById.get(duplicate.kelas_id) || 'kelas lain';
        toastError(
          'NIS Sudah Digunakan',
          `NIS "${trimmedNis}" sudah aktif digunakan oleh ${duplicate.nama} di kelas ${dupKelasNama}.`
        );
        return;
      }

      if (editingSiswa) {
        const { error } = await supabase
          .from('siswa')
          .update({
            nis: trimmedNis,
            nisn: nisn.trim() || null,
            nama: nama.trim(),
            jenis_kelamin: jenisKelamin || null,
            kelas_id: targetKelasId,
            updated_at: new Date().toISOString(),
          })
          .eq('id', editingSiswa.id);

        if (error) throw error;
        toastSuccess('Berhasil', 'Data siswa berhasil diperbarui');
      } else {
        const { error } = await supabase.from('siswa').insert({
          nis: trimmedNis,
          nisn: nisn.trim() || null,
          nama: nama.trim(),
          jenis_kelamin: jenisKelamin || null,
          kelas_id: targetKelasId,
          semester_id: activeSemester.id,
        });

        if (error) throw error;
        toastSuccess('Berhasil', 'Siswa baru berhasil ditambahkan');
      }

      setIsModalOpen(false);
      fetchSiswa();
    } catch (err: unknown) {
      toastError('Gagal Menyimpan', formatSiswaSaveError(err as { code?: string; message?: string }));
    } finally {
      setSubmitting(false);
    }
  };

  // Soft delete single student
  const handleDeleteSiswa = async (id: string, studentName: string) => {
    const isConfirmed = await confirm({
      title: 'Hapus Siswa',
      message: `Hapus data siswa "${studentName}"? Siswa ini akan dinonaktifkan.`,
      confirmText: 'Hapus Siswa',
      variant: 'danger',
    });
    if (!isConfirmed) return;

    try {
      const { error } = await supabase
        .from('siswa')
        .update({
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      if (error) throw error;
      toastSuccess('Berhasil', `Data siswa ${studentName} berhasil dihapus`);
      setSelectedIds((prev) => prev.filter((item) => item !== id));
      fetchSiswa();
    } catch (err: unknown) {
      toastError('Gagal Menghapus', (err as Error).message);
    }
  };

  // Bulk soft delete selected students
  const handleBulkDelete = async () => {
    if (!selectedIds.length || !activeSemester) return;

    const count = selectedIds.length;
    const isConfirmed = await confirm({
      title: `Hapus ${count} Siswa Terpilih`,
      message: `Apakah Anda yakin ingin menghapus ${count} data siswa yang dipilih? Siswa yang dihapus akan dinonaktifkan.`,
      confirmText: `Ya, Hapus (${count}) Siswa`,
      variant: 'danger',
    });
    if (!isConfirmed) return;

    setDeletingBulk(true);
    try {
      let query = supabase
        .from('siswa')
        .update({
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .in('id', selectedIds)
        .eq('semester_id', activeSemester.id);

      if (!isAdmin) {
        query = query.eq('kelas_id', assignedKelasId || selectedKelasId);
      }

      const { error } = await query;

      if (error) throw error;

      toastSuccess('Berhasil', `${count} data siswa berhasil dihapus`);
      setSelectedIds([]);
      fetchSiswa();
    } catch (err: unknown) {
      toastError('Gagal Menghapus Siswa', (err as Error).message);
    } finally {
      setDeletingBulk(false);
    }
  };

  // Bulk soft delete all students in active class
  const handleDeleteAllInClass = async () => {
    if (!siswaList.length || !selectedKelasId || selectedKelasId === ALL_KELAS_OPTION || searchQuery.trim() || !activeSemester) return;

    const totalCount = siswaList.length;
    const isConfirmed = await confirm({
      title: 'Hapus Semua Siswa di Kelas Ini',
      message: `Apakah Anda yakin ingin menghapus seluruh data siswa (${totalCount} siswa) di kelas ini? Siswa yang dihapus akan dinonaktifkan.`,
      confirmText: `Ya, Hapus Semua (${totalCount}) Siswa`,
      variant: 'danger',
    });
    if (!isConfirmed) return;

    setDeletingBulk(true);
    try {
      const allIds = siswaList.map((s) => s.id);
      const { error } = await supabase
        .from('siswa')
        .update({
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .in('id', allIds)
        .eq('kelas_id', selectedKelasId)
        .eq('semester_id', activeSemester.id);

      if (error) throw error;

      toastSuccess('Berhasil', `Seluruh data siswa (${totalCount} siswa) di kelas ini berhasil dihapus`);
      setSelectedIds([]);
      fetchSiswa();
    } catch (err: unknown) {
      toastError('Gagal Menghapus Seluruh Siswa', (err as Error).message);
    } finally {
      setDeletingBulk(false);
    }
  };

  // Download template Excel
  const handleDownloadTemplate = async () => {
    const headers = ['NISN', 'NIS', 'Nama Lengkap', 'L/P'];
    const sampleRows = [
      ['0012345678', '1001', 'Ahmad Dani Pratama', 'L'],
      ['0012345679', '1002', 'Bunga Citra Lestari', 'P'],
      ['0012345680', '1003', 'Citra Kirana Dewi', 'P'],
    ];
    await downloadExcelTemplate('Template_Impor_Siswa.xlsx', headers, sampleRows);
    toastInfo('Mengunduh Template', 'File template Excel berhasil diunduh.');
  };

  // Handle file select for Excel
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_EXCEL_FILE_SIZE) {
      toastError('File Terlalu Besar', 'Ukuran file melebihi batas maksimal 2MB.');
      e.target.value = '';
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
      toastError('Format Tidak Didukung', 'Harap unggah file dengan format .xlsx atau .xls.');
      e.target.value = '';
      return;
    }

    setExcelFile(file);

    try {
      const rows = await parseExcelFile<ParsedExcelRow>(file);
      const parsed: ParsedSiswa[] = rows.map((row) => {
        const nisVal = String(row['NIS'] || row['nis'] || '').trim();
        const nisnVal = String(row['NISN'] || row['nisn'] || '').trim();
        const namaVal = String(row['Nama Lengkap'] || row['nama_lengkap'] || row['nama'] || '').trim();
        const rawJk =
          row['L/P'] ??
          row['Jenis Kelamin'] ??
          row['JK'] ??
          row['jenis_kelamin'] ??
          row['jk'] ??
          row['gender'];
        const jkVal = parseGender(rawJk);

        const isValid = Boolean(nisVal && namaVal);
        return {
          nis: nisVal,
          nisn: nisnVal || undefined,
          nama: namaVal,
          jenis_kelamin: jkVal,
          isValid,
          error: !nisVal ? 'NIS kosong' : !namaVal ? 'Nama kosong' : undefined,
        };
      });

      setParsedList(parsed);
    } catch (err: unknown) {
      toastError('Gagal Membaca File Excel', (err as Error).message);
      setParsedList([]);
    }
  };

  // Confirm bulk insert / update from parsed Excel
  const handleImportExcel = async () => {
    if (!parsedList.length || !selectedKelasId || !activeSemester) return;
    const validRows = parsedList.filter((r) => r.isValid);
    if (!validRows.length) {
      toastError('Tidak Ada Data Valid', 'Periksa kembali kolom NIS dan Nama Lengkap pada file.');
      return;
    }

    setImporting(true);
    try {
      const normalizedRows = validRows.map((r) => ({ ...r, nis: r.nis.trim() }));
      const nisList = normalizedRows.map((r) => r.nis);

      // Fetch existing records (including soft-deleted) to validate active NIS conflicts & insert vs update
      const { data: existingRecords, error: fetchErr } = await supabase
        .from('siswa')
        .select('id, nis, nama, kelas_id, deleted_at')
        .eq('semester_id', activeSemester.id)
        .in('nis', nisList);

      if (fetchErr) throw fetchErr;

      const { duplicateInFile, activeInOtherClass } = findImportNisConflicts(
        normalizedRows,
        existingRecords || [],
        selectedKelasId
      );

      if (duplicateInFile.length > 0) {
        toastError(
          'Duplikat NIS di File Excel',
          `Terdapat NIS ganda di file Excel: ${duplicateInFile.slice(0, 5).join(', ')}.`
        );
        return;
      }

      if (activeInOtherClass.length > 0) {
        const firstConflict = activeInOtherClass[0];
        const conflictKelas = kelasNameById.get(firstConflict.kelas_id) || 'kelas lain';
        toastError(
          'NIS Aktif di Kelas Lain',
          `NIS "${firstConflict.nis}" (${firstConflict.nama || 'siswa'}) sudah aktif di ${conflictKelas}. Gunakan Edit Siswa untuk memindahkan kelas.`
        );
        return;
      }

      const { toInsert, toUpdate } = partitionSiswaImport(
        normalizedRows,
        existingRecords || [],
        selectedKelasId,
        activeSemester.id
      );

      if (toInsert.length > 0) {
        const { error: insertErr } = await supabase.from('siswa').insert(toInsert);
        if (insertErr) throw insertErr;
      }

      if (toUpdate.length > 0) {
        const updatePromises = toUpdate.map((item) =>
          supabase
            .from('siswa')
            .update({
              nisn: item.nisn,
              nama: item.nama,
              jenis_kelamin: item.jenis_kelamin,
              kelas_id: item.kelas_id,
              deleted_at: item.deleted_at,
              updated_at: item.updated_at,
            })
            .eq('id', item.id)
        );
        const results = await Promise.all(updatePromises);
        const firstErr = results.find((r) => r.error)?.error;
        if (firstErr) throw firstErr;
      }

      toastSuccess(
        'Impor Berhasil',
        `${validRows.length} siswa berhasil dimasukkan ke kelas ${currentKelas?.nama || ''}.`
      );
      setIsExcelModalOpen(false);
      setExcelFile(null);
      setParsedList([]);
      fetchSiswa();
    } catch (err: unknown) {
      toastError('Gagal Mengimpor Data', formatSiswaSaveError(err as { code?: string; message?: string }));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-[#4682b4]/10 dark:bg-[#4682b4]/20 text-[#4682b4] dark:text-[#6ba3ce] rounded-xl">
              <Users className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Kelola Data Siswa</h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Daftar siswa aktif di kelas binaan pada semester berjalan.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {siswaList.length > 0 && selectedKelasId !== ALL_KELAS_OPTION && !searchQuery.trim() && (
            <Button
              variant="outline"
              size="sm"
              className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200 dark:border-rose-900/60"
              leftIcon={<Trash2 className="w-4 h-4 text-rose-500" />}
              disabled={loading || deletingBulk}
              onClick={handleDeleteAllInClass}
            >
              Hapus Semua
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            leftIcon={<FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
            onClick={() => {
              if (selectedKelasId === ALL_KELAS_OPTION) {
                toastInfo('Pilih Kelas Terlebih Dahulu', 'Silakan pilih kelas tujuan pada filter Pilih Kelas sebelum mengimpor data.');
                return;
              }
              setExcelFile(null);
              setParsedList([]);
              setIsExcelModalOpen(true);
            }}
          >
            Impor Excel
          </Button>

          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => openModal()}
          >
            Tambah Siswa
          </Button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">Pilih Kelas:</span>
          <div className="w-full sm:w-48">
            <Select
              aria-label="Pilih Kelas"
              value={selectedKelasId}
              disabled={!isAdmin && availableKelasOptions.length <= 1}
              onChange={(e) => {
                setSelectedKelasId(e.target.value);
                setSelectedIds([]);
              }}
              options={availableKelasOptions}
            />
          </div>
        </div>

        <div className="w-full sm:w-80">
          <Input
            placeholder={isAdmin ? 'Cari global: Nama, NIS, atau NISN...' : 'Cari berdasarkan Nama, NIS, atau NISN...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="w-4 h-4 text-slate-400" />}
          />
        </div>
      </div>

      {/* Selection / Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 p-3 sm:px-4 sm:py-3 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-full text-xs font-bold bg-[#4682b4] text-white">
              {selectedIds.length}
            </span>
            <span className="text-xs font-semibold text-blue-950 dark:text-blue-100">
              siswa dipilih
            </span>
            <span className="text-xs text-[#4682b4] dark:text-[#6ba3ce] hidden sm:inline">
              (dari total {siswaList.length} siswa)
            </span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClearSelection}
              disabled={deletingBulk}
              className="text-xs flex-1 sm:flex-none"
            >
              Batalkan Pilihan
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              leftIcon={<Trash2 className="w-4 h-4" />}
              isLoading={deletingBulk}
              onClick={handleBulkDelete}
              className="text-xs flex-1 sm:flex-none"
            >
              Hapus Terpilih ({selectedIds.length})
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-14 text-center p-0">
              <div className="flex items-center justify-center min-w-[44px] min-h-[44px]">
                <input
                  type="checkbox"
                  aria-label="Pilih semua siswa"
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#4682b4] focus:ring-[#4682b4] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                  checked={isAllSelected}
                  disabled={loading || filteredSiswa.length === 0}
                  ref={(el) => {
                    if (el) el.indeterminate = isSomeSelected;
                  }}
                  onChange={handleToggleSelectAll}
                />
              </div>
            </TableHead>
            <TableHead className="w-14">No</TableHead>
            <TableHead className="w-32">NISN</TableHead>
            <TableHead className="w-28">NIS</TableHead>
            <TableHead>Nama Lengkap</TableHead>
            <TableHead className="w-28 whitespace-nowrap">Kelas</TableHead>
            <TableHead className="w-20 text-center">L/P</TableHead>
            <TableHead className="text-right">Aksi</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableEmpty colSpan={8} message="Memuat data siswa..." />
          ) : filteredSiswa.length === 0 ? (
            <TableEmpty
              colSpan={8}
              message={
                searchQuery
                  ? `Tidak ada siswa yang cocok dengan "${searchQuery}".`
                  : selectedKelasId === ALL_KELAS_OPTION
                  ? 'Belum ada siswa di semester aktif. Pilih kelas lalu klik "Tambah Siswa" atau "Impor Excel".'
                  : 'Belum ada siswa di kelas ini. Klik "Tambah Siswa" atau "Impor Excel".'
              }
            />
          ) : (
            filteredSiswa.map((item, index) => {
              const isSelected = selectedIds.includes(item.id);
              const kelasNama = item.kelas?.nama || kelasNameById.get(item.kelas_id) || '-';
              return (
                <TableRow
                  key={item.id}
                  className={isSelected ? 'bg-blue-50/40 dark:bg-blue-950/20 hover:bg-blue-50/70 dark:hover:bg-blue-950/30' : undefined}
                >
                  <TableCell className="text-center p-0">
                    <div className="flex items-center justify-center min-w-[44px] min-h-[44px]">
                      <input
                        type="checkbox"
                        aria-label={`Pilih siswa ${item.nama}`}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#4682b4] focus:ring-[#4682b4] cursor-pointer"
                        checked={isSelected}
                        onChange={() => handleToggleSelectSiswa(item.id)}
                      />
                    </div>
                  </TableCell>
                  <TableCell className="font-semibold text-slate-500 dark:text-slate-400">{index + 1}</TableCell>
                  <TableCell className="font-mono text-xs text-slate-600 dark:text-slate-400">
                    {item.nisn || '-'}
                  </TableCell>
                  <TableCell className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {item.nis}
                  </TableCell>
                  <TableCell>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{item.nama}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {kelasNama}
                    </span>
                  </TableCell>
                  <TableCell className="text-center">
                    {item.jenis_kelamin ? (
                      <span
                        className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md text-xs font-bold ${
                          item.jenis_kelamin === 'L'
                            ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900/60'
                            : 'bg-pink-50 dark:bg-pink-950/40 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-900/60'
                        }`}
                      >
                        {item.jenis_kelamin}
                      </span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">-</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openModal(item)}
                        className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                        title="Edit Siswa"
                        aria-label={`Edit data siswa ${item.nama}`}
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSiswa(item.id, item.nama)}
                        className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                        title="Hapus Siswa"
                        aria-label={`Hapus data siswa ${item.nama}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>

      {/* Modal Add / Edit Single Student */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingSiswa ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
      >
        <form onSubmit={handleSaveSiswa} className="space-y-4">
          <Input
            label="Nomor Induk Siswa (NIS)"
            placeholder="Contoh: 20260101"
            value={nis}
            onChange={(e) => setNis(e.target.value)}
            required
            helperText="Nomor Induk Siswa unik di sekolah."
          />

          <Input
            label="Nomor Induk Siswa Nasional (NISN)"
            placeholder="Contoh: 0012345678"
            value={nisn}
            onChange={(e) => setNisn(e.target.value)}
            helperText="Opsional (10 digit nomor induk nasional)."
          />

          <Input
            label="Nama Lengkap"
            placeholder="Contoh: Ahmad Maulana"
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            required
          />

          <Select
            label="Jenis Kelamin"
            value={jenisKelamin}
            onChange={(e) => setJenisKelamin(e.target.value as JenisKelamin | '')}
            options={[
              { value: '', label: 'Pilih Jenis Kelamin (Opsional)' },
              { value: 'L', label: 'Laki-laki (L)' },
              { value: 'P', label: 'Perempuan (P)' },
            ]}
            helperText="Opsional (L / P)."
          />

          <Select
            label="Kelas"
            value={modalKelasId}
            onChange={(e) => setModalKelasId(e.target.value)}
            options={modalKelasOptions}
            disabled={!isAdmin}
            required
            helperText={
              isAdmin
                ? 'Pilih kelas siswa (dapat diubah untuk memindahkan kelas).'
                : 'Kelas mengikuti kelas binaan Anda.'
            }
          />

          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={submitting}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Import Excel */}
      <Modal
        isOpen={isExcelModalOpen}
        onClose={() => setIsExcelModalOpen(false)}
        title="Impor Data Siswa via Excel"
        maxWidth="lg"
      >
        <div className="space-y-5">
          {/* Target Class Info Banner */}
          <div className="p-3.5 bg-blue-50/70 border border-blue-200/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500">Kelas Tujuan Impor</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-sm font-bold text-slate-900">
                    {currentKelas?.nama || 'Belum dipilih'}
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                    Kelas Aktif
                  </span>
                </div>
              </div>
            </div>

            {activeSemester && (
              <div className="text-left sm:text-right pl-12 sm:pl-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-blue-100/60">
                <p className="text-[10px] text-slate-400 font-medium">Semester Berjalan</p>
                <p className="text-xs font-semibold text-slate-700">
                  Semester {activeSemester.tipe ? activeSemester.tipe.toUpperCase() : ''}{' '}
                  {activeSemester.tahun_ajaran?.nama ? `(${activeSemester.tahun_ajaran.nama})` : ''}
                </p>
              </div>
            )}
          </div>

          {/* Step 1: Download template */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-800">1. Unduh Format Template Excel</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Pastikan format kolom sesuai (kolom <code>NISN</code>, <code>NIS</code>, <code>Nama Lengkap</code>, dan <code>L/P</code>).
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={handleDownloadTemplate}
            >
              Unduh Template
            </Button>
          </div>

          {/* Step 2: Upload file */}
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-2">
              2. Pilih File Excel (.xlsx / .xls)
            </label>
            <div className="border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-2xl p-6 text-center bg-slate-50/50 transition relative cursor-pointer">
              <input
                type="file"
                accept=".xlsx, .xls"
                onChange={handleFileChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <FileUp className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-xs font-medium text-slate-700">
                {excelFile ? excelFile.name : 'Klik atau seret file Excel ke sini'}
              </p>
              <p className="text-[10px] text-slate-400 mt-1">Mendukung format .xlsx dan .xls</p>
            </div>
          </div>

          {/* Step 3: Preview parsed data */}
          {parsedList.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-800">
                  Pratinjau Data ({parsedList.filter((p) => p.isValid).length} Valid dari {parsedList.length} Baris)
                </span>
              </div>
              <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 sticky top-0 text-slate-700 font-semibold border-b">
                    <tr>
                      <th className="p-2 w-10">Status</th>
                      <th className="p-2 w-24">NISN</th>
                      <th className="p-2 w-20">NIS</th>
                      <th className="p-2">Nama Lengkap</th>
                      <th className="p-2 w-16 text-center">L/P</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedList.map((item, idx) => (
                      <tr key={idx} className={item.isValid ? 'bg-white' : 'bg-rose-50/70'}>
                        <td className="p-2">
                          {item.isValid ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <span title={item.error}>
                              <AlertCircle className="w-4 h-4 text-rose-600" />
                            </span>
                          )}
                        </td>
                        <td className="p-2 font-mono font-medium text-slate-600">{item.nisn || '-'}</td>
                        <td className="p-2 font-mono font-medium">{item.nis || '-'}</td>
                        <td className="p-2">{item.nama || '-'}</td>
                        <td className="p-2 text-center font-bold text-slate-700">{item.jenis_kelamin || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsExcelModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={!parsedList.some((p) => p.isValid)}
              isLoading={importing}
              leftIcon={<Upload className="w-4 h-4" />}
              onClick={handleImportExcel}
            >
              Impor ke Database
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
