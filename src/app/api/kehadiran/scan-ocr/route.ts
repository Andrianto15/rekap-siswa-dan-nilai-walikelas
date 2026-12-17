import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { buildMonthlyCountsMap } from '@/lib/kehadiran-keseluruhan';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  buildGeminiOcrRequestPayload,
  matchOcrRowsToSiswa,
  parseGeminiOcrResponse,
  validateOcrImagePayload,
} from '@/lib/kehadiran-ocr';
import type { KehadiranKeseluruhan, Siswa } from '@/lib/types';

const OCR_RATE_LIMIT = 10;
const OCR_RATE_WINDOW_MS = 10 * 60 * 1000;
const OCR_FETCH_TIMEOUT_MS = 30_000;

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
    }

    const kelasId = String(body.kelasId || '').trim();
    const bulan = Number(body.bulan);
    const tahun = Number(body.tahun);
    const imageBase64 = String(body.imageBase64 || '');
    const mimeType = String(body.mimeType || '');

    if (!kelasId) {
      return NextResponse.json({ error: 'Kelas wajib dipilih.' }, { status: 400 });
    }
    if (!Number.isInteger(bulan) || bulan < 1 || bulan > 12) {
      return NextResponse.json({ error: 'Bulan tidak valid (harus 1-12).' }, { status: 400 });
    }
    if (!Number.isInteger(tahun) || tahun < 2000 || tahun > 2100) {
      return NextResponse.json({ error: 'Tahun tidak valid (harus 2000-2100).' }, { status: 400 });
    }

    const imageValidation = validateOcrImagePayload(imageBase64, mimeType);
    if (!imageValidation.ok) {
      return NextResponse.json({ error: imageValidation.error }, { status: 400 });
    }

    const { data: activeSemester, error: semesterError } = await supabase
      .from('semester')
      .select('id')
      .eq('is_active', true)
      .is('deleted_at', null)
      .single();

    if (semesterError || !activeSemester) {
      return NextResponse.json({ error: 'Semester aktif belum diatur.' }, { status: 400 });
    }

    const { data: currentProfile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .is('deleted_at', null)
      .single();

    if (!currentProfile) {
      return NextResponse.json(
        { error: 'Forbidden: Profil pengguna tidak aktif.' },
        { status: 403 }
      );
    }

    const isAdmin = currentProfile.role === 'admin';

    if (!isAdmin) {
      // Non-admin teachers may only scan attendance for their active wali kelas assignment.
      const { data: guruKelas } = await supabase
        .from('guru_kelas')
        .select('id')
        .eq('guru_id', user.id)
        .eq('kelas_id', kelasId)
        .eq('semester_id', activeSemester.id)
        .is('deleted_at', null)
        .single();

      if (!guruKelas) {
        return NextResponse.json(
          { error: 'Forbidden: Anda tidak memiliki wewenang wali kelas untuk kelas ini.' },
          { status: 403 }
        );
      }
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error: 'GEMINI_API_KEY belum dikonfigurasi di server. Gunakan mode OCR Browser sebagai alternatif.',
          code: 'NOT_CONFIGURED',
        },
        { status: 503 }
      );
    }

    const { data: siswaData, error: siswaError } = await supabase
      .from('siswa')
      .select('*')
      .eq('kelas_id', kelasId)
      .eq('semester_id', activeSemester.id)
      .is('deleted_at', null)
      .order('nama', { ascending: true });

    if (siswaError) {
      return NextResponse.json({ error: siswaError.message }, { status: 400 });
    }

    const siswaList = (siswaData || []) as Siswa[];
    if (siswaList.length === 0) {
      return NextResponse.json(
        { error: 'Belum ada siswa aktif pada kelas dan semester ini.' },
        { status: 400 }
      );
    }

    const siswaIds = siswaList.map((s) => s.id);
    const { data: existingData } = await supabase
      .from('kehadiran_keseluruhan')
      .select('*')
      .eq('semester_id', activeSemester.id)
      .eq('tahun', tahun)
      .eq('bulan', bulan)
      .in('siswa_id', siswaIds)
      .is('deleted_at', null);

    const existingRecords = (existingData || []) as KehadiranKeseluruhan[];
    const existingCountsMap = buildMonthlyCountsMap(siswaList, existingRecords);

    const model = process.env.GEMINI_OCR_MODEL?.trim() || 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const geminiPayload = buildGeminiOcrRequestPayload({
      imageBase64: imageValidation.base64,
      mimeType: imageValidation.mimeType,
      siswaList,
      bulan,
      tahun,
    });

    const rateLimit = checkRateLimit(`ocr:${user.id}`, {
      limit: OCR_RATE_LIMIT,
      windowMs: OCR_RATE_WINDOW_MS,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: 'Terlalu banyak permintaan scan OCR. Silakan coba beberapa menit lagi.',
          code: 'RATE_LIMITED',
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(geminiPayload),
      signal: AbortSignal.timeout(OCR_FETCH_TIMEOUT_MS),
    });

    const geminiJson = await geminiRes.json().catch(() => null);

    if (!geminiRes.ok) {
      const upstreamStatus = (geminiJson as { error?: { status?: string; message?: string } })?.error?.status;
      if (geminiRes.status === 429 || upstreamStatus === 'RESOURCE_EXHAUSTED') {
        return NextResponse.json(
          {
            error: 'Kuota Gemini API sedang penuh atau habis. Silakan coba mode OCR Browser.',
            code: 'QUOTA_EXCEEDED',
          },
          { status: 429 }
        );
      }

      return NextResponse.json(
        {
          error: 'Gagal memproses gambar dengan Gemini Vision. Silakan coba lagi atau gunakan mode OCR Browser.',
          code: 'OCR_FAILED',
        },
        { status: 502 }
      );
    }

    const extractedRows = parseGeminiOcrResponse(geminiJson);
    const matched = matchOcrRowsToSiswa({
      extractedRows,
      siswaList,
      existingCountsMap,
    });

    return NextResponse.json({
      engine: 'gemini',
      ...matched,
    });
  } catch {
    return NextResponse.json(
      {
        error: 'Terjadi kesalahan saat memproses scan OCR.',
        code: 'OCR_FAILED',
      },
      { status: 500 }
    );
  }
}
