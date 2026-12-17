/* eslint-disable @typescript-eslint/no-explicit-any */
import { POST } from '@/app/api/kehadiran/scan-ocr/route';
import { createClient } from '@/lib/supabase/server';
import { resetRateLimitStore } from '@/lib/rate-limit';

jest.mock('@/lib/supabase/server');

function createQueryChain(resolvedValue: { data: any; error: any }) {
  const chain: any = {
    select: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    in: jest.fn(() => chain),
    is: jest.fn(() => chain),
    order: jest.fn(() => chain),
    single: jest.fn(() => Promise.resolve(resolvedValue)),
    then: (resolve: any, reject: any) => Promise.resolve(resolvedValue).then(resolve, reject),
  };
  return chain;
}

describe('API POST /api/kehadiran/scan-ocr', () => {
  const validBase64 = Buffer.from('mock-jpeg-image').toString('base64');
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  const semesterRow = { id: 'sem-1', is_active: true };
  const siswaRows = [
    { id: 's-1', nama: 'ADITIA', nis: '252610008', nisn: '001', kelas_id: 'k-1', semester_id: 'sem-1' },
    { id: 's-2', nama: 'FAUZAN', nis: '252610016', nisn: '002', kelas_id: 'k-1', semester_id: 'sem-1' },
  ];

  function buildSupabaseMock(options: {
    user?: { id: string } | null;
    role?: 'admin' | 'guru' | null;
    guruKelasData?: any;
    existingKeseluruhan?: any[];
  }) {
    const user = options.user === undefined ? { id: 'user-1' } : options.user;
    return {
      auth: {
        getUser: jest.fn().mockResolvedValue({ data: { user } }),
      },
      from: jest.fn((table: string) => {
        if (table === 'profiles') {
          return createQueryChain({
            data: options.role === null ? null : { role: options.role ?? 'admin' },
            error: null,
          });
        }
        if (table === 'semester') {
          return createQueryChain({ data: semesterRow, error: null });
        }
        if (table === 'guru_kelas') {
          return createQueryChain({ data: options.guruKelasData ?? null, error: null });
        }
        if (table === 'siswa') {
          return createQueryChain({ data: siswaRows, error: null });
        }
        if (table === 'kehadiran_keseluruhan') {
          return createQueryChain({ data: options.existingKeseluruhan ?? [], error: null });
        }
        return createQueryChain({ data: [], error: null });
      }),
    };
  }

  function makeRequest(body: Record<string, unknown>) {
    return new Request('http://localhost/api/kehadiran/scan-ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    resetRateLimitStore();
    process.env = { ...originalEnv, GEMINI_API_KEY: 'test-gemini-key' };
    delete process.env.GEMINI_OCR_MODEL;
    global.fetch = jest.fn();
  });

  afterAll(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('returns 401 when user is not authenticated', async () => {
    (createClient as jest.Mock).mockResolvedValue(buildSupabaseMock({ user: null }));

    const res = await POST(
      makeRequest({ kelasId: 'k-1', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    expect(res.status).toBe(401);
  });

  it('returns 400 on invalid payload params or unsupported image', async () => {
    (createClient as jest.Mock).mockResolvedValue(buildSupabaseMock({ role: 'admin' }));

    const resMissingKelas = await POST(
      makeRequest({ kelasId: '', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    expect(resMissingKelas.status).toBe(400);

    const resBadMonth = await POST(
      makeRequest({ kelasId: 'k-1', bulan: 13, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    expect(resBadMonth.status).toBe(400);

    const resBadMime = await POST(
      makeRequest({ kelasId: 'k-1', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/gif' })
    );
    expect(resBadMime.status).toBe(400);
  });

  it('returns 403 when non-admin teacher tries to scan an unassigned class', async () => {
    (createClient as jest.Mock).mockResolvedValue(
      buildSupabaseMock({ role: 'guru', guruKelasData: null })
    );

    const res = await POST(
      makeRequest({ kelasId: 'k-other', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.error).toMatch(/wewenang|wali kelas/i);
  });

  it('returns 503 with NOT_CONFIGURED when GEMINI_API_KEY is missing', async () => {
    delete process.env.GEMINI_API_KEY;
    (createClient as jest.Mock).mockResolvedValue(buildSupabaseMock({ role: 'admin' }));

    const res = await POST(
      makeRequest({ kelasId: 'k-1', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json.code).toBe('NOT_CONFIGURED');
  });

  it('returns 429 with QUOTA_EXCEEDED when Gemini returns 429 or RESOURCE_EXHAUSTED', async () => {
    (createClient as jest.Mock).mockResolvedValue(buildSupabaseMock({ role: 'admin' }));
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' } }),
    });

    const res = await POST(
      makeRequest({ kelasId: 'k-1', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    const json = await res.json();

    expect(res.status).toBe(429);
    expect(json.code).toBe('QUOTA_EXCEEDED');
  });

  it('returns 200 for admin with matched rows and preserved existing dispen', async () => {
    (createClient as jest.Mock).mockResolvedValue(
      buildSupabaseMock({
        role: 'admin',
        existingKeseluruhan: [
          { id: 'kk-1', siswa_id: 's-1', semester_id: 'sem-1', tahun: 2026, bulan: 7, sakit: 0, izin: 0, alpa: 0, dispen: 2, deleted_at: null },
        ],
      })
    );
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    rows: [
                      { nis: '252610008', nama: 'ADITIA', sakit: 1, izin: 2, alpa: 0 },
                      { nis: '999999', nama: 'UNKNOWN', sakit: 1, izin: 0, alpa: 0 },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    });

    const res = await POST(
      makeRequest({ kelasId: 'k-1', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(global.fetch).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-goog-api-key': 'test-gemini-key',
          'Content-Type': 'application/json',
        }),
      })
    );
    expect(json.engine).toBe('gemini');
    expect(json.matchedCount).toBe(1);
    expect(json.missingCount).toBe(1);
    expect(json.unmatchedRows).toHaveLength(1);
    expect(json.matchedRows[0]).toEqual(
      expect.objectContaining({
        sakit: 1,
        izin: 2,
        alpa: 0,
        dispen: 2,
        matchStatus: 'matched',
      })
    );
  });

  it('returns 200 for wali kelas scanning their assigned class', async () => {
    (createClient as jest.Mock).mockResolvedValue(
      buildSupabaseMock({
        role: 'guru',
        guruKelasData: { id: 'gk-1', guru_id: 'user-1', kelas_id: 'k-1', semester_id: 'sem-1' },
      })
    );
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    rows: [{ nis: '252610016', nama: 'FAUZAN', sakit: 0, izin: 1, alpa: 2 }],
                  }),
                },
              ],
            },
          },
        ],
      }),
    });

    const res = await POST(
      makeRequest({ kelasId: 'k-1', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.matchedCount).toBe(1);
  });

  it('returns 403 when active profile is missing (soft-deleted)', async () => {
    (createClient as jest.Mock).mockResolvedValue(buildSupabaseMock({ role: null }));

    const res = await POST(
      makeRequest({ kelasId: 'k-1', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    expect(res.status).toBe(403);
  });

  it('returns 429 with Retry-After when per-user rate limit is exceeded', async () => {
    (createClient as jest.Mock).mockResolvedValue(buildSupabaseMock({ role: 'admin' }));
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ rows: [] }) }] } }],
      }),
    });

    for (let i = 0; i < 10; i += 1) {
      const okRes = await POST(
        makeRequest({ kelasId: 'k-1', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
      );
      expect(okRes.status).toBe(200);
    }

    const limitedRes = await POST(
      makeRequest({ kelasId: 'k-1', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    const json = await limitedRes.json();

    expect(limitedRes.status).toBe(429);
    expect(json.code).toBe('RATE_LIMITED');
    expect(limitedRes.headers.get('Retry-After')).toBeTruthy();
  });

  it('sanitizes upstream error messages on 502 and passes AbortSignal timeout to fetch', async () => {
    (createClient as jest.Mock).mockResolvedValue(buildSupabaseMock({ role: 'admin' }));
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: { message: 'INTERNAL_SECRET_UPSTREAM_DETAIL' } }),
    });

    const res = await POST(
      makeRequest({ kelasId: 'k-1', bulan: 7, tahun: 2026, imageBase64: validBase64, mimeType: 'image/jpeg' })
    );
    const json = await res.json();

    expect(res.status).toBe(502);
    expect(json.error).not.toContain('INTERNAL_SECRET_UPSTREAM_DETAIL');
    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      })
    );
  });
});
