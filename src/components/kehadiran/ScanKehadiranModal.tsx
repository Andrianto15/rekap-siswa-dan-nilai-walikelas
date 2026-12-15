'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileWarning,
  RotateCcw,
  Save,
  ScanText,
  Upload,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import {
  MAX_MONTHLY_ATTENDANCE,
  buildMonthlyCountsMap,
  partitionKehadiranKeseluruhanSave,
  sanitizeAttendanceCount,
} from '@/lib/kehadiran-keseluruhan';
import {
  buildCountsMapFromPreview,
  type OcrExtractedRow,
  type OcrMatchedRow,
} from '@/lib/kehadiran-ocr';
import {
  compressImageFileForOcr,
  runBrowserOcr,
  type BrowserOcrProgress,
  type CompressedOcrImage,
} from '@/lib/kehadiran-ocr-browser';
import type { KehadiranKeseluruhan, Kelas, Siswa } from '@/lib/types';

export type OcrEngineMode = 'gemini' | 'browser';

export interface ScanKehadiranModalProps {
  isOpen: boolean;
  onClose: () => void;
  isAdmin: boolean;
  availableKelas: Kelas[];
  defaultKelasId: string;
  defaultMonth: number;
  defaultYear: number;
  activeSemesterId: string;
  onSaved: (target: { kelasId: string; month: number; year: number }) => Promise<void> | void;
}

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, idx) => {
  const monthNum = idx + 1;
  const label = new Intl.DateTimeFormat('id-ID', { month: 'long' }).format(
    new Date(2026, idx, 1)
  );
  return { value: monthNum, label };
});

export function ScanKehadiranModal({
  isOpen,
  onClose,
  isAdmin,
  availableKelas,
  defaultKelasId,
  defaultMonth,
  defaultYear,
  activeSemesterId,
  onSaved,
}: ScanKehadiranModalProps) {
  const supabase = useMemo(() => createClient(), []);
  const { success: toastSuccess, error: toastError } = useToast();

  const [step, setStep] = useState<'capture' | 'preview'>('capture');
  const [ocrMode, setOcrMode] = useState<OcrEngineMode>('gemini');
  const [activeEngine, setActiveEngine] = useState<OcrEngineMode>('gemini');
  const [targetKelasId, setTargetKelasId] = useState<string>(defaultKelasId);
  const [targetMonth, setTargetMonth] = useState<number>(defaultMonth);
  const [targetYear, setTargetYear] = useState<number>(defaultYear);

  const [imageData, setImageData] = useState<CompressedOcrImage | null>(null);
  const [preparingImage, setPreparingImage] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [browserProgress, setBrowserProgress] = useState<BrowserOcrProgress | null>(null);

  const [scanError, setScanError] = useState<string | null>(null);
  const [canFallbackToBrowser, setCanFallbackToBrowser] = useState(false);

  const [previewRows, setPreviewRows] = useState<OcrMatchedRow[]>([]);
  const [unmatchedRows, setUnmatchedRows] = useState<OcrExtractedRow[]>([]);
  const [matchedCount, setMatchedCount] = useState(0);
  const [missingCount, setMissingCount] = useState(0);

  const [filterMode, setFilterMode] = useState<'all' | 'absent'>('all');
  const [showPhotoInPreview, setShowPhotoInPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setStep('capture');
    setOcrMode('gemini');
    setTargetKelasId(defaultKelasId || availableKelas[0]?.id || '');
    setTargetMonth(defaultMonth);
    setTargetYear(defaultYear);
    setImageData(null);
    setPreparingImage(false);
    setScanning(false);
    setBrowserProgress(null);
    setScanError(null);
    setCanFallbackToBrowser(false);
    setPreviewRows([]);
    setUnmatchedRows([]);
    setMatchedCount(0);
    setMissingCount(0);
    setFilterMode('all');
    setShowPhotoInPreview(false);
    setSaving(false);
  }, [isOpen, defaultKelasId, defaultMonth, defaultYear, availableKelas]);

  const yearOptions = useMemo(() => {
    const baseYear = new Date().getFullYear();
    const years = new Set<number>([baseYear - 1, baseYear, baseYear + 1, defaultYear]);
    return Array.from(years)
      .sort((a, b) => a - b)
      .map((y) => ({ value: y, label: String(y) }));
  }, [defaultYear]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanError(null);
    setCanFallbackToBrowser(false);
    setPreparingImage(true);
    try {
      const compressed = await compressImageFileForOcr(file);
      setImageData(compressed);
    } catch (err: unknown) {
      setScanError((err as Error).message || 'Gagal membaca gambar.');
    } finally {
      setPreparingImage(false);
    }
  };

  const fetchClassSiswaAndExisting = async (kelasId: string, month: number, year: number) => {
    const { data: siswaData, error: siswaError } = await supabase
      .from('siswa')
      .select('*')
      .eq('kelas_id', kelasId)
      .eq('semester_id', activeSemesterId)
      .is('deleted_at', null)
      .order('nama', { ascending: true });

    if (siswaError) throw siswaError;
    const siswaList = (siswaData || []) as Siswa[];
    if (siswaList.length === 0) {
      throw new Error('Belum ada siswa aktif pada kelas dan semester ini.');
    }

    const siswaIds = siswaList.map((s) => s.id);
    const { data: existingData, error: existingError } = await supabase
      .from('kehadiran_keseluruhan')
      .select('*')
      .eq('semester_id', activeSemesterId)
      .eq('tahun', year)
      .eq('bulan', month)
      .in('siswa_id', siswaIds)
      .is('deleted_at', null);

    if (existingError) throw existingError;
    const existingRecords = (existingData || []) as KehadiranKeseluruhan[];
    const existingCountsMap = buildMonthlyCountsMap(siswaList, existingRecords);

    return { siswaList, existingRecords, existingCountsMap };
  };

  const handleRunBrowserOcr = async () => {
    if (!imageData || !targetKelasId || !activeSemesterId) return;
    setScanning(true);
    setScanError(null);
    setCanFallbackToBrowser(false);
    setBrowserProgress({ status: 'Menyiapkan engine OCR browser...', progress: 0 });

    try {
      const { siswaList, existingCountsMap } = await fetchClassSiswaAndExisting(
        targetKelasId,
        targetMonth,
        targetYear
      );

      const result = await runBrowserOcr({
        imageDataUrl: imageData.dataUrl,
        siswaList,
        existingCountsMap,
        onProgress: (p) => setBrowserProgress(p),
      });

      setActiveEngine('browser');
      setPreviewRows(result.matchedRows);
      setUnmatchedRows(result.unmatchedRows);
      setMatchedCount(result.matchedCount);
      setMissingCount(result.missingCount);
      setStep('preview');
    } catch (err: unknown) {
      setScanError(
        (err as Error).message || 'Gagal membaca gambar menggunakan OCR Browser.'
      );
    } finally {
      setScanning(false);
      setBrowserProgress(null);
    }
  };

  const handleRunGeminiOcr = async () => {
    if (!imageData || !targetKelasId) return;
    setScanning(true);
    setScanError(null);
    setCanFallbackToBrowser(false);

    try {
      const res = await fetch('/api/kehadiran/scan-ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kelasId: targetKelasId,
          bulan: targetMonth,
          tahun: targetYear,
          imageBase64: imageData.base64,
          mimeType: imageData.mimeType,
        }),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        const errorCode = json?.code as string | undefined;
        const canFallback =
          res.status === 429 ||
          res.status === 502 ||
          res.status === 503 ||
          errorCode === 'QUOTA_EXCEEDED' ||
          errorCode === 'NOT_CONFIGURED' ||
          errorCode === 'OCR_FAILED';
        setCanFallbackToBrowser(canFallback);
        setScanError(
          json?.error || 'Gagal memproses gambar dengan Gemini Vision. Coba OCR Browser atau foto ulang.'
        );
        return;
      }

      setActiveEngine('gemini');
      setPreviewRows(json.matchedRows || []);
      setUnmatchedRows(json.unmatchedRows || []);
      setMatchedCount(Number(json.matchedCount || 0));
      setMissingCount(Number(json.missingCount || 0));
      setStep('preview');
    } catch {
      setCanFallbackToBrowser(true);
      setScanError(
        'Koneksi ke layanan Gemini Vision gagal. Anda dapat mencoba mode OCR Browser.'
      );
    } finally {
      setScanning(false);
    }
  };

  const handleStartScan = () => {
    if (ocrMode === 'browser') {
      void handleRunBrowserOcr();
    } else {
      void handleRunGeminiOcr();
    }
  };

  const handlePreviewCountChange = (
    siswaId: string,
    field: 'sakit' | 'izin' | 'alpa',
    rawValue: string
  ) => {
    const sanitized = sanitizeAttendanceCount(rawValue);
    setPreviewRows((prev) =>
      prev.map((row) => (row.siswa.id === siswaId ? { ...row, [field]: sanitized } : row))
    );
  };

  const absentOnlyCount = useMemo(
    () => previewRows.filter((r) => r.sakit > 0 || r.izin > 0 || r.alpa > 0).length,
    [previewRows]
  );

  const visiblePreviewRows = useMemo(() => {
    if (filterMode === 'absent') {
      return previewRows.filter((r) => r.sakit > 0 || r.izin > 0 || r.alpa > 0);
    }
    return previewRows;
  }, [previewRows, filterMode]);

  const handleSavePreview = async () => {
    if (!activeSemesterId || !targetKelasId || previewRows.length === 0) return;
    setSaving(true);

    try {
      const { siswaList, existingRecords, existingCountsMap } =
        await fetchClassSiswaAndExisting(targetKelasId, targetMonth, targetYear);

      const previewCountsMap = buildCountsMapFromPreview(previewRows);
      // Merge existing Dispen (D) from database so OCR scan never overwrites D values.
      const finalCountsMap = Object.fromEntries(
        siswaList.map((s) => {
          const preview = previewCountsMap[s.id];
          const existing = existingCountsMap[s.id];
          return [
            s.id,
            {
              sakit: preview ? preview.sakit : 0,
              izin: preview ? preview.izin : 0,
              alpa: preview ? preview.alpa : 0,
              dispen: existing ? existing.dispen : preview?.dispen ?? 0,
            },
          ];
        })
      );

      const nowIso = new Date().toISOString();
      const { toInsert, toUpdate, toSoftDeleteIds } = partitionKehadiranKeseluruhanSave({
        siswaIds: siswaList.map((s) => s.id),
        countsMap: finalCountsMap,
        existingRecords,
        semesterId: activeSemesterId,
        tahun: targetYear,
        bulan: targetMonth,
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
      }).format(new Date(targetYear, targetMonth - 1, 1));
      toastSuccess(
        'Hasil Scan Disimpan',
        `Rekap kehadiran ${monthLabel} berhasil disimpan ke sistem.`
      );
      await onSaved({ kelasId: targetKelasId, month: targetMonth, year: targetYear });
      onClose();
    } catch (err: unknown) {
      toastError('Gagal Menyimpan Hasil Scan', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={step === 'capture' ? 'Scan Rekap Kehadiran' : 'Preview & Edit Hasil Scan'}
      description={
        step === 'capture'
          ? 'Foto atau unggah kertas rekap bulanan untuk membaca kolom S, I, dan A berdasarkan NIS.'
          : 'Periksa angka S, I, A hasil ekstraksi sebelum menyimpan ke Kehadiran Keseluruhan.'
      }
      maxWidth="2xl"
    >
      {step === 'capture' ? (
        <div className="space-y-5">
          {/* Engine Mode Selector */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Mode OCR
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setOcrMode('gemini');
                  setScanError(null);
                  setCanFallbackToBrowser(false);
                }}
                aria-pressed={ocrMode === 'gemini'}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold transition flex flex-col items-start justify-center text-left cursor-pointer ${
                  ocrMode === 'gemini'
                    ? 'bg-white dark:bg-slate-900 text-[#4682b4] dark:text-[#6ba3ce] shadow-xs border border-slate-200/80 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span>Gemini Vision</span>
                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  Akurat untuk tulisan tangan & 2 halaman
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOcrMode('browser');
                  setScanError(null);
                  setCanFallbackToBrowser(false);
                }}
                aria-pressed={ocrMode === 'browser'}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold transition flex flex-col items-start justify-center text-left cursor-pointer ${
                  ocrMode === 'browser'
                    ? 'bg-white dark:bg-slate-900 text-[#4682b4] dark:text-[#6ba3ce] shadow-xs border border-slate-200/80 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span>OCR Browser (Lokal)</span>
                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  Diproses di perangkat tanpa kuota API
                </span>
              </button>
            </div>
          </div>

          {/* Target Class & Period Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label="Kelas"
              aria-label="Pilih Kelas Scan"
              value={targetKelasId}
              disabled={!isAdmin}
              onChange={(e) => setTargetKelasId(e.target.value)}
              options={availableKelas.map((k) => ({ value: k.id, label: k.nama }))}
            />
            <Select
              label="Bulan"
              aria-label="Pilih Bulan Scan"
              value={targetMonth}
              onChange={(e) => setTargetMonth(Number(e.target.value))}
              options={MONTH_OPTIONS}
            />
            <Select
              label="Tahun"
              aria-label="Pilih Tahun Scan"
              value={targetYear}
              onChange={(e) => setTargetYear(Number(e.target.value))}
              options={yearOptions}
            />
          </div>

          {/* Camera & Gallery Photo Triggers */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#4682b4]/40 dark:border-[#6ba3ce]/40 bg-[#4682b4]/5 dark:bg-[#4682b4]/15 hover:bg-[#4682b4]/10 text-[#36648b] dark:text-[#6ba3ce] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition">
                <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Ambil Foto (Kamera)</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  aria-label="Ambil Foto dari Kamera"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              <label className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition">
                <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Pilih dari Galeri</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Pilih Foto dari Galeri"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>

            {preparingImage ? (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-600 dark:text-slate-300 text-center">
                Menyiapkan dan mengompres gambar...
              </div>
            ) : imageData ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 overflow-hidden">
                <div className="relative aspect-video w-full bg-slate-100 dark:bg-slate-900">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageData.dataUrl}
                    alt="Pratinjau foto rekap kehadiran"
                    width={1280}
                    height={720}
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  Panduan Pengambilan Foto
                </p>
                <p>
                  Pastikan kolom No. Induk (kiri) dan kolom JUMLAH S, I, A (kanan) terlihat penuh dalam satu frame dan pencahayaan merata.
                </p>
              </div>
            )}
          </div>

          {/* Scanning Progress State */}
          {scanning && (
            <div className="p-3.5 rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-sky-900 dark:text-sky-200">
                <span>
                  {ocrMode === 'browser'
                    ? browserProgress?.status || 'Memproses gambar di browser...'
                    : 'Memproses gambar dengan Gemini Vision...'}
                </span>
                {ocrMode === 'browser' && browserProgress && (
                  <span className="tabular-nums">{browserProgress.progress}%</span>
                )}
              </div>
              {ocrMode === 'browser' && browserProgress && (
                <div className="w-full h-2 rounded-full bg-sky-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-[#4682b4] dark:bg-[#6ba3ce] transition-all duration-150"
                    style={{ width: `${Math.max(5, browserProgress.progress)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Error State with One-Click Browser Fallback */}
          {scanError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                <p>{scanError}</p>
              </div>
              {canFallbackToBrowser && imageData && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={scanning}
                  onClick={() => void handleRunBrowserOcr()}
                  leftIcon={<ScanText className="w-4 h-4" />}
                >
                  Coba OCR Browser
                </Button>
              )}
            </div>
          )}

          {/* Step 1 Footer */}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button type="button" variant="outline" onClick={onClose} disabled={scanning}>
              Batal
            </Button>
            <Button
              type="button"
              variant="primary"
              isLoading={scanning}
              disabled={!imageData || preparingImage || !targetKelasId}
              leftIcon={<ScanText className="w-4 h-4" />}
              onClick={handleStartScan}
            >
              Proses Scan OCR
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{matchedCount} cocok via NIS</span>
              </span>
              {missingCount > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200">
                  <FileWarning className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{missingCount} belum terdeteksi (isi manual 0)</span>
                </span>
              )}
            </div>

            {imageData && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={showPhotoInPreview ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                onClick={() => setShowPhotoInPreview((v) => !v)}
              >
                {showPhotoInPreview ? 'Sembunyikan Foto' : 'Lihat Foto'}
              </Button>
            )}
          </div>

          {activeEngine === 'browser' && (
            <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
              Hasil OCR browser pada tulisan tangan perlu dicek ulang sebelum simpan.
            </div>
          )}

          {unmatchedRows.length > 0 && (
            <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
              <p className="font-semibold">
                {unmatchedRows.length} baris di foto tidak cocok dengan NIS siswa kelas ini:
              </p>
              <ul className="space-y-0.5 font-mono text-[11px]">
                {unmatchedRows.map((u, idx) => (
                  <li key={`${u.nis}-${idx}`}>
                    NIS {u.nis} ({u.nama || 'Tanpa Nama'}): S={u.sakit}, I={u.izin}, A={u.alpa}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {showPhotoInPreview && imageData && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-slate-900 aspect-video w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageData.dataUrl}
                alt="Foto dokumen rekap kehadiran"
                width={1280}
                height={720}
                className="w-full h-full object-contain"
              />
            </div>
          )}

          {/* Quick Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              aria-pressed={filterMode === 'all'}
              className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                filterMode === 'all'
                  ? 'bg-[#4682b4] text-white border-[#4682b4]'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              Semua Siswa ({previewRows.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('absent')}
              aria-pressed={filterMode === 'absent'}
              className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                filterMode === 'absent'
                  ? 'bg-[#4682b4] text-white border-[#4682b4]'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              Ada Absen ({absentOnlyCount})
            </button>
          </div>

          {visiblePreviewRows.length === 0 ? (
            <div className="p-6 text-center rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Tidak ada siswa dengan nilai S, I, atau A di atas 0 pada hasil scan ini.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setFilterMode('all')}
              >
                Tampilkan Semua Siswa
              </Button>
            </div>
          ) : (
            <>
              {/* Mobile Cards (<md) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {visiblePreviewRows.map((row, idx) => (
                  <div key={row.siswa.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {idx + 1}. {row.siswa.nama}
                        </p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          NIS: {row.siswa.nis}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          row.matchStatus === 'matched'
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {row.matchStatus === 'matched' ? 'Cocok' : 'Manual'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          Sakit (S)
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={MAX_MONTHLY_ATTENDANCE}
                          step={1}
                          value={row.sakit}
                          onChange={(e) =>
                            handlePreviewCountChange(row.siswa.id, 'sakit', e.target.value)
                          }
                          aria-label={`Preview Sakit (S) untuk ${row.siswa.nama}`}
                          className="min-h-[44px] w-full rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/40 dark:bg-slate-800 px-2 py-2 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4682b4]"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold text-[#4682b4] dark:text-[#6ba3ce]">
                          Izin (I)
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={MAX_MONTHLY_ATTENDANCE}
                          step={1}
                          value={row.izin}
                          onChange={(e) =>
                            handlePreviewCountChange(row.siswa.id, 'izin', e.target.value)
                          }
                          aria-label={`Preview Izin (I) untuk ${row.siswa.nama}`}
                          className="min-h-[44px] w-full rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/40 dark:bg-slate-800 px-2 py-2 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4682b4]"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                          Alpa (A)
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={MAX_MONTHLY_ATTENDANCE}
                          step={1}
                          value={row.alpa}
                          onChange={(e) =>
                            handlePreviewCountChange(row.siswa.id, 'alpa', e.target.value)
                          }
                          aria-label={`Preview Alpa (A) untuk ${row.siswa.nama}`}
                          className="min-h-[44px] w-full rounded-lg border border-rose-200 dark:border-rose-800/80 bg-rose-50/40 dark:bg-slate-800 px-2 py-2 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4682b4]"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table (>=md) */}
              <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 w-12">No</th>
                      <th className="py-2.5 px-3 w-28">NIS</th>
                      <th className="py-2.5 px-3">Nama Siswa</th>
                      <th className="py-2.5 px-2 text-center w-20 text-amber-700 dark:text-amber-300">S</th>
                      <th className="py-2.5 px-2 text-center w-20 text-[#4682b4] dark:text-[#6ba3ce]">I</th>
                      <th className="py-2.5 px-2 text-center w-20 text-rose-700 dark:text-rose-300">A</th>
                      <th className="py-2.5 px-3 text-center w-24">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {visiblePreviewRows.map((row, idx) => (
                      <tr key={row.siswa.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                          {row.siswa.nis}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-900 dark:text-slate-100">
                          {row.siswa.nama}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={MAX_MONTHLY_ATTENDANCE}
                            step={1}
                            value={row.sakit}
                            onChange={(e) =>
                              handlePreviewCountChange(row.siswa.id, 'sakit', e.target.value)
                            }
                            aria-label={`Preview Sakit (S) untuk ${row.siswa.nama}`}
                            className="w-16 min-h-[44px] rounded-lg border border-amber-200 dark:border-amber-800/80 bg-white dark:bg-slate-800 px-2 py-1 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4682b4]"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={MAX_MONTHLY_ATTENDANCE}
                            step={1}
                            value={row.izin}
                            onChange={(e) =>
                              handlePreviewCountChange(row.siswa.id, 'izin', e.target.value)
                            }
                            aria-label={`Preview Izin (I) untuk ${row.siswa.nama}`}
                            className="w-16 min-h-[44px] rounded-lg border border-sky-200 dark:border-sky-800/80 bg-white dark:bg-slate-800 px-2 py-1 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4682b4]"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={MAX_MONTHLY_ATTENDANCE}
                            step={1}
                            value={row.alpa}
                            onChange={(e) =>
                              handlePreviewCountChange(row.siswa.id, 'alpa', e.target.value)
                            }
                            aria-label={`Preview Alpa (A) untuk ${row.siswa.nama}`}
                            className="w-16 min-h-[44px] rounded-lg border border-rose-200 dark:border-rose-800/80 bg-white dark:bg-slate-800 px-2 py-1 text-sm font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4682b4]"
                          />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              row.matchStatus === 'matched'
                                ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {row.matchStatus === 'matched' ? 'Cocok' : 'Manual'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Step 2 Footer */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Nilai Dispen (D) yang sudah tersimpan tidak diubah oleh hasil scan.
            </p>
            <div className="flex flex-col-reverse sm:flex-row gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                leftIcon={<RotateCcw className="w-4 h-4" />}
                onClick={() => setStep('capture')}
              >
                Scan Ulang
              </Button>
              <Button
                type="button"
                variant="primary"
                isLoading={saving}
                leftIcon={<Save className="w-4 h-4" />}
                onClick={() => void handleSavePreview()}
              >
                Simpan Hasil Scan
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
