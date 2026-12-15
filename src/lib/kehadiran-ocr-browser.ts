import type { KehadiranCounts } from '@/lib/kehadiran-keseluruhan';
import {
  matchOcrRowsToSiswa,
  parseTesseractOcrResult,
  type AllowedOcrMimeType,
  type OcrMatchResult,
} from '@/lib/kehadiran-ocr';
import type { Siswa } from '@/lib/types';

export interface CompressedOcrImage {
  base64: string;
  mimeType: AllowedOcrMimeType;
  dataUrl: string;
}

export interface BrowserOcrProgress {
  status: string;
  progress: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

function splitDataUrl(dataUrl: string, fallbackMime: AllowedOcrMimeType): CompressedOcrImage {
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/i);
  const rawMime = (match?.[1] || fallbackMime).toLowerCase();
  const mimeType: AllowedOcrMimeType =
    rawMime === 'image/png' || rawMime === 'image/webp' ? rawMime : 'image/jpeg';
  const base64 = match?.[2] || '';
  return { base64, mimeType, dataUrl };
}

export async function compressImageFileForOcr(
  file: File,
  maxDimension = 2048
): Promise<CompressedOcrImage> {
  const rawDataUrl = await readFileAsDataUrl(file);
  const fallbackMime: AllowedOcrMimeType =
    file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';

  if (typeof document === 'undefined') {
    return splitDataUrl(rawDataUrl, fallbackMime);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        if (!width || !height) {
          resolve(splitDataUrl(rawDataUrl, fallbackMime));
          return;
        }

        const scale = Math.min(1, maxDimension / Math.max(width, height));
        const targetW = Math.max(1, Math.round(width * scale));
        const targetH = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(splitDataUrl(rawDataUrl, fallbackMime));
          return;
        }

        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressedUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve(splitDataUrl(compressedUrl, 'image/jpeg'));
      } catch {
        resolve(splitDataUrl(rawDataUrl, fallbackMime));
      }
    };
    img.onerror = () => resolve(splitDataUrl(rawDataUrl, fallbackMime));
    img.src = rawDataUrl;
  });
}

function translateTesseractStatus(status: string): string {
  const lower = status.toLowerCase();
  if (lower.includes('loading tesseract')) return 'Menyiapkan engine OCR browser...';
  if (lower.includes('initializing tesseract')) return 'Menginisialisasi OCR...';
  if (lower.includes('loading language')) return 'Memuat data bahasa OCR...';
  if (lower.includes('initializing api')) return 'Menyiapkan pembacaan dokumen...';
  if (lower.includes('recognizing text')) return 'Membaca teks dan angka presensi...';
  return 'Memproses gambar di browser...';
}

export async function runBrowserOcr(params: {
  imageDataUrl: string;
  siswaList: Siswa[];
  existingCountsMap: Record<string, KehadiranCounts>;
  onProgress?: (progress: BrowserOcrProgress) => void;
}): Promise<OcrMatchResult> {
  const { imageDataUrl, siswaList, existingCountsMap, onProgress } = params;
  const { createWorker } = await import('tesseract.js');

  const worker = await createWorker('eng', 1, {
    logger: (msg) => {
      if (!onProgress) return;
      onProgress({
        status: translateTesseractStatus(msg.status || ''),
        progress: Math.round((msg.progress || 0) * 100),
      });
    },
  });

  try {
    const result = await worker.recognize(imageDataUrl, {}, { text: true, tsv: true });
    const extractedRows = parseTesseractOcrResult({
      tsv: result.data.tsv || '',
      text: result.data.text || '',
      siswaList,
    });

    return matchOcrRowsToSiswa({
      extractedRows,
      siswaList,
      existingCountsMap,
    });
  } finally {
    await worker.terminate();
  }
}
