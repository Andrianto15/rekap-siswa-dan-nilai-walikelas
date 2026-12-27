'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileUp,
  Info,
  MinusCircle,
  Save,
  X,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { downloadExcelTemplate, MAX_EXCEL_FILE_SIZE, parseExcelFile } from '@/lib/excel';
import {
  NILAI_SLOTS,
  NILAI_TEMPLATE_HEADERS,
  buildNilaiPartialSavePlan,
  buildNilaiTemplateFilename,
  buildNilaiTemplateRows,
  chunkArray,
  extractKelasTingkat,
  findMissingKomponenSlots,
  getHumanizedUploadNilaiError,
  groupKelasByTingkat,
  parseNilaiExcelRows,
  type ExistingNilaiAkhirRecord,
  type ExistingNilaiRecord,
  type NilaiSlot,
  type ParseNilaiExcelResult,
  type SiswaLookupItem,
} from '@/lib/nilai-excel';
import type { Kelas, KomponenNilai, KonfigurasiPenilaianGuru, Mapel, Semester, Siswa } from '@/lib/types';

export interface UploadNilaiModalProps {
  isOpen: boolean;
  onClose: () => void;
  supabase: ReturnType<typeof createClient>;
  userId?: string;
  activeSemester: Semester | null;
  currentKelas: Pick<Kelas, 'id' | 'nama'> | null;
  kelasList?: Pick<Kelas, 'id' | 'nama'>[];
  currentMapel: Pick<Mapel, 'id' | 'nama'> | null;
  siswaList: Pick<Siswa, 'id' | 'nis' | 'nama'>[];
  komponenList: KomponenNilai[];
  existingScoresMap?: Record<string, Record<string, number | ''>>;
  gradingConfig?: Partial<KonfigurasiPenilaianGuru> | null;
  onSuccess: () => Promise<void> | void;
}

const EMPTY_SCORES_MAP: Record<string, Record<string, number | ''>> = {};

export function UploadNilaiModal({
  isOpen,
  onClose,
  supabase,
  userId,
  activeSemester,
  currentKelas,
  kelasList,
  currentMapel,
  siswaList,
  komponenList,
  existingScoresMap = EMPTY_SCORES_MAP,
  gradingConfig,
  onSuccess,
}: UploadNilaiModalProps) {
  const { success: toastSuccess, error: toastError, info: toastInfo } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const availableKelasList = useMemo(() => {
    if (kelasList && kelasList.length > 0) return kelasList;
    return currentKelas ? [currentKelas] : [];
  }, [kelasList, currentKelas]);

  const kelasNameById = useMemo(
    () => new Map(availableKelasList.map((k) => [k.id, k.nama])),
    [availableKelasList]
  );

  const gradeGroups = useMemo(
    () => groupKelasByTingkat(availableKelasList),
    [availableKelasList]
  );

  const [scopeMode, setScopeMode] = useState<'single' | 'grade'>('single');
  const [targetKelasId, setTargetKelasId] = useState<string>(currentKelas?.id || '');
  const [targetTingkat, setTargetTingkat] = useState<string>(
    currentKelas ? extractKelasTingkat(currentKelas.nama) : ''
  );
  const [fetchedSiswaList, setFetchedSiswaList] = useState<SiswaLookupItem[]>([]);
  const [fetchedExistingScoresMap, setFetchedExistingScoresMap] = useState<
    Record<string, Record<string, number | ''>>
  >({});
  const [loadingScope, setLoadingScope] = useState(false);
  const [scopeError, setScopeError] = useState<string | null>(null);

  const [step, setStep] = useState<'upload' | 'preview'>('upload');
  const [previewFilter, setPreviewFilter] = useState<'all' | 'valid' | 'invalid'>('all');
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ParseNilaiExcelResult | null>(null);
  const [importing, setImporting] = useState(false);

  const selectedScopeKelas = useMemo(
    () => availableKelasList.find((k) => k.id === targetKelasId) || currentKelas,
    [availableKelasList, targetKelasId, currentKelas]
  );

  const selectedGradeGroup = useMemo(
    () => gradeGroups.find((g) => g.tingkat === targetTingkat) || gradeGroups[0] || null,
    [gradeGroups, targetTingkat]
  );

  const selectedGradeKelasIdsKey = selectedGradeGroup
    ? selectedGradeGroup.kelasList.map((k) => k.id).join(',')
    : '';

  const mapelNama = currentMapel?.nama || '';
  const scopeLabel =
    scopeMode === 'grade'
      ? selectedGradeGroup?.label || 'Per Tingkat'
      : selectedScopeKelas?.nama || 'Kelas belum dipilih';

  const resetFileState = () => {
    setStep('upload');
    setPreviewFilter('all');
    setExcelFile(null);
    setParseResult(null);
    setParseError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!isOpen) {
      resetFileState();
      setScopeError(null);
      return;
    }

    setScopeMode('single');
    setTargetKelasId(currentKelas?.id || kelasList?.[0]?.id || '');
    setTargetTingkat(
      currentKelas
        ? extractKelasTingkat(currentKelas.nama)
        : gradeGroups[0]?.tingkat || ''
    );
    // Only reset scope when modal opens or active page class changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, currentKelas?.id]);

  const isUsingDefaultClass = scopeMode === 'single' && targetKelasId === currentKelas?.id;

  const scopeSiswaList = useMemo(
    () =>
      isUsingDefaultClass
        ? siswaList.map((s) => ({
            ...s,
            kelasNama: currentKelas?.nama || '',
          }))
        : fetchedSiswaList,
    [isUsingDefaultClass, siswaList, currentKelas?.nama, fetchedSiswaList]
  );

  const scopeExistingScoresMap = isUsingDefaultClass ? existingScoresMap : fetchedExistingScoresMap;

  useEffect(() => {
    if (!isOpen || !activeSemester || isUsingDefaultClass) {
      setLoadingScope(false);
      setScopeError(null);
      return;
    }

    if (scopeMode === 'grade' && !selectedGradeKelasIdsKey) {
      setFetchedSiswaList([]);
      setFetchedExistingScoresMap({});
      setLoadingScope(false);
      return;
    }

    let cancelled = false;

    const loadScopeData = async () => {
      setLoadingScope(true);
      setScopeError(null);

      try {
        let query = supabase
          .from('siswa')
          .select('id, nis, nama, kelas_id')
          .eq('semester_id', activeSemester.id)
          .is('deleted_at', null);

        if (scopeMode === 'single' && targetKelasId) {
          query = query.eq('kelas_id', targetKelasId);
        } else if (scopeMode === 'grade' && selectedGradeKelasIdsKey) {
          query = query.in('kelas_id', selectedGradeKelasIdsKey.split(','));
        }

        const { data: fetchedSiswa, error: siswaErr } = await query.order('nama', {
          ascending: true,
        });
        if (siswaErr) throw siswaErr;

        const mappedSiswa: SiswaLookupItem[] = ((fetchedSiswa || []) as {
          id: string;
          nis: string;
          nama: string;
          kelas_id: string;
        }[])
          .map((s) => ({
            id: s.id,
            nis: s.nis,
            nama: s.nama,
            kelasNama: kelasNameById.get(s.kelas_id) || '',
          }))
          .sort((a, b) => {
            const kelasCmp = (a.kelasNama || '').localeCompare(b.kelasNama || '');
            return kelasCmp !== 0 ? kelasCmp : a.nama.localeCompare(b.nama);
          });

        const nextScoresMap: Record<string, Record<string, number | ''>> = {};
        const compIds = komponenList.map((k) => k.id);

        if (mappedSiswa.length > 0 && compIds.length > 0) {
          const studentChunks = chunkArray(
            mappedSiswa.map((s) => s.id),
            100
          );

          for (const chunk of studentChunks) {
            const { data: nData, error: nErr } = await supabase
              .from('nilai')
              .select('siswa_id, komponen_nilai_id, nilai')
              .in('siswa_id', chunk)
              .in('komponen_nilai_id', compIds)
              .is('deleted_at', null);

            if (nErr) throw nErr;
            (nData || []).forEach((row) => {
              if (!nextScoresMap[row.siswa_id]) {
                nextScoresMap[row.siswa_id] = {};
              }
              nextScoresMap[row.siswa_id][row.komponen_nilai_id] = row.nilai;
            });
          }
        }

        if (!cancelled) {
          setFetchedSiswaList(mappedSiswa);
          setFetchedExistingScoresMap(nextScoresMap);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setScopeError((err as Error).message || 'Gagal memuat daftar siswa untuk cakupan ini.');
          setFetchedSiswaList([]);
          setFetchedExistingScoresMap({});
        }
      } finally {
        if (!cancelled) {
          setLoadingScope(false);
        }
      }
    };

    void loadScopeData();

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    activeSemester,
    isUsingDefaultClass,
    scopeMode,
    targetKelasId,
    selectedGradeKelasIdsKey,
    komponenList,
    kelasNameById,
    supabase,
  ]);

  const komponenBySlot = useMemo(() => {
    const map = new Map<number, KomponenNilai>();
    komponenList.forEach((k) => map.set(k.urutan, k));
    return map;
  }, [komponenList]);

  const missingSlots = useMemo(() => {
    if (!parseResult) return [];
    return findMissingKomponenSlots(parseResult.usedSlots, komponenList);
  }, [parseResult, komponenList]);

  const totalFilledCells = useMemo(() => {
    if (!parseResult) return 0;
    return parseResult.validRows.reduce((acc, row) => acc + row.filledSlots.length, 0);
  }, [parseResult]);

  const visiblePreviewRows = useMemo(() => {
    if (!parseResult) return [];
    if (previewFilter === 'valid') return parseResult.validRows;
    if (previewFilter === 'invalid') return parseResult.invalidRows;
    return parseResult.rows;
  }, [parseResult, previewFilter]);

  const getExistingScore = (siswaId: string | undefined, slot: NilaiSlot): number | '' => {
    if (!siswaId) return '';
    const comp = komponenBySlot.get(slot);
    if (!comp) return '';
    const val = scopeExistingScoresMap[siswaId]?.[comp.id];
    return typeof val === 'number' ? val : '';
  };

  const handleScopeModeChange = (nextMode: 'single' | 'grade') => {
    if (nextMode === scopeMode) return;
    setScopeMode(nextMode);
    resetFileState();
  };

  const handleTargetKelasChange = (nextKelasId: string) => {
    if (nextKelasId === targetKelasId) return;
    setTargetKelasId(nextKelasId);
    resetFileState();
  };

  const handleTargetTingkatChange = (nextTingkat: string) => {
    if (nextTingkat === targetTingkat) return;
    setTargetTingkat(nextTingkat);
    resetFileState();
  };

  const handleDownloadTemplate = async () => {
    const targetName =
      scopeMode === 'grade'
        ? selectedGradeGroup?.label || 'Per Tingkat'
        : selectedScopeKelas?.nama || '';
    const filename = buildNilaiTemplateFilename(targetName, mapelNama);
    const rows = buildNilaiTemplateRows(scopeSiswaList, selectedScopeKelas?.nama || '');
    await downloadExcelTemplate(filename, NILAI_TEMPLATE_HEADERS, rows);
    toastInfo('Template Diunduh', 'Isi hanya kolom nilai yang ingin diperbarui.');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParseError(null);
    setParseResult(null);

    if (file.size > MAX_EXCEL_FILE_SIZE) {
      const msg = 'Ukuran file melebihi batas maksimal 2MB.';
      setParseError(msg);
      toastError('File Terlalu Besar', msg);
      e.target.value = '';
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.xlsx')) {
      const msg = 'Format file tidak didukung. Harap unggah file .xlsx.';
      setParseError(msg);
      toastError('Format Tidak Didukung', msg);
      e.target.value = '';
      return;
    }

    setExcelFile(file);
    setParsing(true);

    try {
      const rawRows = await parseExcelFile<Record<string, unknown>>(file);
      const parsed = parseNilaiExcelRows(
        rawRows,
        scopeSiswaList,
        selectedScopeKelas?.nama || '',
        {
          allowMultiClass: scopeMode === 'grade',
          scopeLabel: selectedGradeGroup?.label,
        }
      );
      setParseResult(parsed);
      setPreviewFilter('all');

      if (parsed.rows.length === 0) {
        setParseError('File Excel tidak memiliki baris data siswa yang dapat dibaca.');
        setStep('upload');
      } else {
        setStep('preview');
      }
    } catch (err: unknown) {
      const msg = (err as Error).message || 'Gagal membaca file Excel.';
      setParseError(msg);
      toastError('Gagal Membaca File Excel', msg);
      setStep('upload');
    } finally {
      setParsing(false);
    }
  };

  const handleImport = async () => {
    const hasValidScope =
      scopeMode === 'grade' ? Boolean(selectedGradeGroup) : Boolean(selectedScopeKelas);
    if (!parseResult || parseResult.validRows.length === 0 || !activeSemester || !currentMapel || !hasValidScope) {
      return;
    }

    setImporting(true);
    try {
      const effectiveGuruId = userId || '00000000-0000-0000-0000-000000000000';
      let activeKomponenList = [...komponenList];

      if (missingSlots.length > 0) {
        const toCreate = missingSlots.map((slot) => ({
          mapel_id: currentMapel.id,
          guru_id: effectiveGuruId,
          semester_id: activeSemester.id,
          nama: `Nilai ${slot}`,
          urutan: slot,
        }));

        const { data: createdKomponen, error: compErr } = await supabase
          .from('komponen_nilai')
          .insert(toCreate)
          .select('*');

        if (compErr) throw compErr;
        if (createdKomponen) {
          activeKomponenList = [...activeKomponenList, ...(createdKomponen as KomponenNilai[])];
        }
      }

      const affectedStudentIds = parseResult.validRows
        .map((r) => r.siswaId)
        .filter((id): id is string => Boolean(id));
      const allKomponenIds = activeKomponenList.map((k) => k.id);
      const studentChunks = chunkArray(affectedStudentIds, 100);

      // Query without deleted_at filter in chunks so soft-deleted rows revive without hitting 42P10.
      const existingNilai: ExistingNilaiRecord[] = [];
      const existingNA: ExistingNilaiAkhirRecord[] = [];

      for (const chunk of studentChunks) {
        const { data: nilaiChunk, error: fetchNilaiErr } = await supabase
          .from('nilai')
          .select('id, siswa_id, komponen_nilai_id, nilai, deleted_at')
          .in('siswa_id', chunk)
          .in('komponen_nilai_id', allKomponenIds);

        if (fetchNilaiErr) throw fetchNilaiErr;
        if (nilaiChunk) existingNilai.push(...(nilaiChunk as ExistingNilaiRecord[]));

        const { data: naChunk, error: fetchNAErr } = await supabase
          .from('nilai_akhir')
          .select('id, siswa_id, rata_rata, nilai_akhir, deleted_at')
          .in('siswa_id', chunk)
          .eq('mapel_id', currentMapel.id)
          .eq('semester_id', activeSemester.id);

        if (fetchNAErr) throw fetchNAErr;
        if (naChunk) existingNA.push(...(naChunk as ExistingNilaiAkhirRecord[]));
      }

      const plan = buildNilaiPartialSavePlan({
        validRows: parseResult.validRows,
        komponenList: activeKomponenList,
        existingNilaiRecords: existingNilai,
        existingNilaiAkhirRecords: existingNA,
        semesterId: activeSemester.id,
        mapelId: currentMapel.id,
        guruId: effectiveGuruId,
        gradingConfig,
      });

      for (const insertChunk of chunkArray(plan.nilaiToInsert, 100)) {
        const { error: insertNilaiErr } = await supabase.from('nilai').insert(insertChunk);
        if (insertNilaiErr) throw insertNilaiErr;
      }

      for (const updateChunk of chunkArray(plan.nilaiToUpdate, 20)) {
        const updateResults = await Promise.all(
          updateChunk.map((item) =>
            supabase
              .from('nilai')
              .update({
                nilai: item.nilai,
                deleted_at: item.deleted_at,
                updated_at: item.updated_at,
              })
              .eq('id', item.id)
          )
        );
        const firstErr = updateResults.find((r) => r.error)?.error;
        if (firstErr) throw firstErr;
      }

      for (const insertNAChunk of chunkArray(plan.nilaiAkhirToInsert, 100)) {
        const { error: insertNAErr } = await supabase.from('nilai_akhir').insert(insertNAChunk);
        if (insertNAErr) throw insertNAErr;
      }

      for (const updateNAChunk of chunkArray(plan.nilaiAkhirToUpdate, 20)) {
        const naUpdateResults = await Promise.all(
          updateNAChunk.map((item) =>
            supabase
              .from('nilai_akhir')
              .update({
                guru_id: item.guru_id,
                rata_rata: item.rata_rata,
                nilai_akhir: item.nilai_akhir,
                deleted_at: item.deleted_at,
                updated_at: item.updated_at,
              })
              .eq('id', item.id)
          )
        );
        const firstErr = naUpdateResults.find((r) => r.error)?.error;
        if (firstErr) throw firstErr;
      }

      toastSuccess(
        'Berhasil Mengimpor Nilai',
        `${plan.updatedCellsCount} nilai untuk ${plan.updatedStudentsCount} siswa berhasil diperbarui.`
      );
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      toastError('Gagal Mengimpor Nilai', getHumanizedUploadNilaiError(err));
    } finally {
      setImporting(false);
    }
  };

  const modalDescription =
    step === 'upload'
      ? 'Langkah 1 dari 2: Pilih cakupan kelas, unduh template, lalu unggah file Excel.'
      : 'Langkah 2 dari 2: Periksa pratinjau perubahan nilai sebelum disimpan ke database.';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Upload Nilai via Excel"
      description={modalDescription}
      maxWidth="2xl"
    >
      {step === 'upload' ? (
        <div className="space-y-4">
          {/* Target context banner */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#4682b4] text-white flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Target Upload Nilai
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <span>{scopeLabel}</span>
                  <span className="text-slate-400 dark:text-slate-500">/</span>
                  <span className="text-brand">
                    {mapelNama || 'Mapel belum dipilih'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                    {loadingScope ? 'Memuat...' : `${scopeSiswaList.length} siswa`}
                  </span>
                </div>
              </div>
            </div>

            {activeSemester && (
              <div className="text-left sm:text-right pl-12 sm:pl-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-200 dark:border-slate-700">
                <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                  Semester Aktif
                </p>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Semester {activeSemester.tipe ? activeSemester.tipe.toUpperCase() : ''}{' '}
                  {activeSemester.tahun_ajaran?.nama ? `(${activeSemester.tahun_ajaran.nama})` : ''}
                </p>
              </div>
            )}
          </div>

          {/* Scope selector: Per Kelas vs Per Tingkat */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Cakupan Kelas Template &amp; Upload
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={scopeMode === 'single'}
                onClick={() => handleScopeModeChange('single')}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  scopeMode === 'single'
                    ? 'bg-brand text-white border-brand'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Per Kelas
              </button>
              <button
                type="button"
                aria-pressed={scopeMode === 'grade'}
                onClick={() => handleScopeModeChange('grade')}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  scopeMode === 'grade'
                    ? 'bg-brand text-white border-brand'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Per Tingkat
              </button>
            </div>

            {scopeMode === 'single' && availableKelasList.length > 0 && (
              <Select
                aria-label="Pilih Kelas Target Upload"
                value={targetKelasId}
                onChange={(e) => handleTargetKelasChange(e.target.value)}
                options={availableKelasList.map((k) => ({
                  value: k.id,
                  label: k.nama,
                }))}
              />
            )}

            {scopeMode === 'grade' && gradeGroups.length > 0 && (
              <div className="space-y-1.5">
                <Select
                  aria-label="Pilih Tingkat Kelas Target Upload"
                  value={selectedGradeGroup?.tingkat || ''}
                  onChange={(e) => handleTargetTingkatChange(e.target.value)}
                  options={gradeGroups.map((g) => ({
                    value: g.tingkat,
                    label: `${g.label} (${g.kelasList.length} kelas)`,
                  }))}
                />
                {selectedGradeGroup && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Mencakup {selectedGradeGroup.label} (
                    {selectedGradeGroup.kelasList.map((k) => k.nama).join(', ')}).
                  </p>
                )}
              </div>
            )}

            {scopeError && (
              <div
                role="alert"
                className="p-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{scopeError}</span>
              </div>
            )}
          </div>

          {/* Mapping summary */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Pemetaan Kolom Template ke Komponen Nilai
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {NILAI_SLOTS.map((slot) => {
                const comp = komponenBySlot.get(slot);
                return (
                  <div
                    key={slot}
                    className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      Nilai {slot}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      {comp ? comp.nama : 'Otomatis jika diisi'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Download template */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                1. Unduh Template Excel ({scopeLabel})
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Kolom template: <code>NIS</code>, <code>Nama</code>, <code>Kelas</code>,{' '}
                <code>Nilai 1</code> sampai <code>Nilai 5</code>. Kolom nilai yang dibiarkan kosong
                tidak akan mengubah atau menimpa nilai yang sudah tersimpan.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[44px] w-full sm:w-auto shrink-0"
              disabled={loadingScope}
              leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
              onClick={handleDownloadTemplate}
            >
              Unduh Template
            </Button>
          </div>

          {/* Upload file */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="upload-nilai-excel-input"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                2. Pilih File Excel (.xlsx)
              </label>
              {excelFile && (
                <button
                  type="button"
                  onClick={resetFileState}
                  className="min-h-[44px] px-2.5 inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                  aria-label="Hapus file Excel terpilih"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Hapus File
                </button>
              )}
            </div>

            <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-brand rounded-xl p-5 text-center bg-slate-50/70 dark:bg-slate-800/30 transition relative">
              <input
                ref={fileInputRef}
                id="upload-nilai-excel-input"
                type="file"
                accept=".xlsx"
                disabled={loadingScope}
                onChange={handleFileChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
              />
              <FileUp
                className="w-7 h-7 text-slate-500 dark:text-slate-400 mx-auto mb-2"
                aria-hidden="true"
              />
              <p className="text-xs font-medium text-slate-800 dark:text-slate-100 break-all">
                {loadingScope
                  ? 'Memuat daftar siswa...'
                  : parsing
                  ? 'Membaca file Excel...'
                  : excelFile
                  ? excelFile.name
                  : 'Klik atau seret file Excel ke sini'}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                Format .xlsx, ukuran maksimal 2MB
              </p>
            </div>
          </div>

          {parseError && (
            <div
              role="alert"
              className="p-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{parseError}</span>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] w-full sm:w-auto"
              onClick={onClose}
            >
              Batal
            </Button>
            {parseResult && parseResult.rows.length > 0 && (
              <Button
                type="button"
                variant="primary"
                className="min-h-[44px] w-full sm:w-auto"
                leftIcon={<Eye className="w-4 h-4" aria-hidden="true" />}
                onClick={() => setStep('preview')}
              >
                Lihat Preview
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Preview header & summary */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Pratinjau Sebelum Simpan
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 break-all">
                  File: <span className="font-semibold">{excelFile?.name || '-'}</span> |{' '}
                  {scopeLabel} / {mapelNama}
                </p>
              </div>
              {parseResult && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {parseResult.validRows.length} Valid ({totalFilledCells} sel nilai)
                  </span>
                  {parseResult.skippedRows.length > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {parseResult.skippedRows.length} Dilewati
                    </span>
                  )}
                  {parseResult.invalidRows.length > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                      {parseResult.invalidRows.length} Tidak Valid
                    </span>
                  )}
                </div>
              )}
            </div>

            {parseResult && (parseResult.invalidRows.length > 0 || parseResult.skippedRows.length > 0) && (
              <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setPreviewFilter('all')}
                  className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    previewFilter === 'all'
                      ? 'bg-brand text-white border-brand'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Semua ({parseResult.rows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFilter('valid')}
                  className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    previewFilter === 'valid'
                      ? 'bg-brand text-white border-brand'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Valid ({parseResult.validRows.length})
                </button>
                {parseResult.invalidRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('invalid')}
                    className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      previewFilter === 'invalid'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                    }`}
                  >
                    Tidak Valid ({parseResult.invalidRows.length})
                  </button>
                )}
              </div>
            )}
          </div>

          {missingSlots.length > 0 && (
            <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Komponen baru akan dibuat otomatis saat disimpan:{' '}
                <strong>{missingSlots.map((s) => `Nilai ${s}`).join(', ')}</strong>.
              </span>
            </div>
          )}

          {/* Mobile cards (<md) */}
          <div className="md:hidden max-h-[50dvh] overflow-y-auto space-y-2 pr-0.5">
            {visiblePreviewRows.map((row) => (
              <div
                key={`${row.rowNumber}-${row.nis}`}
                className={
                  row.status === 'invalid'
                    ? 'p-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 space-y-1.5'
                    : row.status === 'skipped'
                    ? 'p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 space-y-1.5'
                    : 'p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-1.5'
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {row.siswaNama || row.nama || '-'}
                    </p>
                    <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                      Baris {row.rowNumber} | NIS: {row.nis || '-'}
                      {scopeMode === 'grade' && (row.siswaKelas || row.kelas)
                        ? ` | ${row.siswaKelas || row.kelas}`
                        : ''}
                    </p>
                  </div>
                  {row.status === 'valid' ? (
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                      aria-label="Valid"
                    />
                  ) : row.status === 'skipped' ? (
                    <MinusCircle
                      className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0"
                      aria-label="Dilewati"
                    />
                  ) : (
                    <AlertCircle
                      className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0"
                      aria-label="Tidak Valid"
                    />
                  )}
                </div>

                {row.status === 'valid' && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {row.filledSlots.map((slot) => {
                      const oldVal = getExistingScore(row.siswaId, slot);
                      return (
                        <span
                          key={slot}
                          className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-[#36648b] dark:text-[#6ba3ce] text-[11px] font-semibold"
                        >
                          Nilai {slot}:{' '}
                          {typeof oldVal === 'number'
                            ? `${oldVal} -> ${row.scores[slot]}`
                            : row.scores[slot]}
                        </span>
                      );
                    })}
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 self-center">
                      (kolom kosong tetap tidak diubah)
                    </span>
                  </div>
                )}

                {row.status === 'skipped' && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Semua kolom nilai kosong. Baris ini dilewati.
                  </p>
                )}

                {row.error && (
                  <p className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                    {row.error}
                  </p>
                )}
              </div>
            ))}
          </div>

          {/* Desktop table (>=md) */}
          <div className="hidden md:block max-h-[50dvh] overflow-auto border border-slate-200 dark:border-slate-700 rounded-xl">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 sticky top-0 text-slate-700 dark:text-slate-200 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="p-2.5 w-20">Status</th>
                  <th className="p-2.5 w-24">NIS</th>
                  <th className="p-2.5 min-w-[140px]">Nama</th>
                  {scopeMode === 'grade' && <th className="p-2.5 w-28">Kelas</th>}
                  {NILAI_SLOTS.map((slot) => (
                    <th key={slot} className="p-2.5 text-center w-24">
                      Nilai {slot}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visiblePreviewRows.map((row) => (
                  <tr
                    key={`${row.rowNumber}-${row.nis}`}
                    className={
                      row.status === 'invalid'
                        ? 'bg-rose-50/70 dark:bg-rose-950/30'
                        : row.status === 'skipped'
                        ? 'bg-slate-50/80 dark:bg-slate-800/30'
                        : 'bg-white dark:bg-slate-900'
                    }
                  >
                    <td className="p-2.5">
                      {row.status === 'valid' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          Valid
                        </span>
                      ) : row.status === 'skipped' ? (
                        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                          <MinusCircle className="w-4 h-4" aria-hidden="true" />
                          Lewat
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 font-medium"
                          title={row.error}
                        >
                          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                          Error
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 font-mono text-slate-700 dark:text-slate-200">
                      {row.nis || '-'}
                    </td>
                    <td className="p-2.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {row.siswaNama || row.nama || '-'}
                      </div>
                      {row.error && (
                        <div className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5">
                          {row.error}
                        </div>
                      )}
                    </td>
                    {scopeMode === 'grade' && (
                      <td className="p-2.5 text-slate-700 dark:text-slate-200 font-medium">
                        {row.siswaKelas || row.kelas || '-'}
                      </td>
                    )}
                    {NILAI_SLOTS.map((slot) => {
                      const val = row.scores[slot];
                      const oldVal = getExistingScore(row.siswaId, slot);
                      return (
                        <td key={slot} className="p-2.5 text-center">
                          {typeof val === 'number' ? (
                            <span className="inline-flex items-center justify-center gap-1">
                              {typeof oldVal === 'number' && (
                                <span className="line-through text-slate-400 dark:text-slate-500 text-[11px]">
                                  {oldVal}
                                </span>
                              )}
                              <span className="font-bold text-[#36648b] dark:text-[#6ba3ce]">
                                {val}
                              </span>
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {typeof oldVal === 'number' ? `Tetap (${oldVal})` : 'Tetap (-)'}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Preview step footer */}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] w-full sm:w-auto"
              leftIcon={<ArrowLeft className="w-4 h-4" aria-hidden="true" />}
              onClick={() => setStep('upload')}
              disabled={importing}
            >
              Kembali
            </Button>
            <Button
              type="button"
              variant="primary"
              className="min-h-[44px] w-full sm:w-auto"
              disabled={
                !parseResult ||
                parseResult.validRows.length === 0 ||
                importing ||
                !activeSemester ||
                !currentMapel ||
                (scopeMode === 'single' && !selectedScopeKelas)
              }
              isLoading={importing}
              leftIcon={<Save className="w-4 h-4" aria-hidden="true" />}
              onClick={handleImport}
            >
              Simpan Nilai
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
