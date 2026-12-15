/* eslint-disable @typescript-eslint/no-explicit-any */
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import InputKehadiranPage from '@/app/(dashboard)/kehadiran/input/page';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';
import { useToast } from '@/components/ui/Toast';
import { useSearchParams } from 'next/navigation';
import { compressImageFileForOcr, runBrowserOcr } from '@/lib/kehadiran-ocr-browser';

jest.mock('@/lib/supabase/client');
jest.mock('@/hooks/useAuth');
jest.mock('@/hooks/useRole');
jest.mock('@/components/ui/Toast');
jest.mock('@/lib/kehadiran-ocr-browser');
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
jest.mock('next/navigation', () => ({
  useSearchParams: jest.fn(() => new URLSearchParams('type=keseluruhan&month=7&year=2026')),
}));

function createQueryChain(resolvedValue: { data: any; error: any }) {
  const chain: any = {
    select: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    in: jest.fn(() => chain),
    is: jest.fn(() => chain),
    gte: jest.fn(() => chain),
    lte: jest.fn(() => chain),
    order: jest.fn(() => chain),
    limit: jest.fn(() => chain),
    single: jest.fn(() => Promise.resolve(resolvedValue)),
    update: jest.fn(() => chain),
    insert: jest.fn(() => Promise.resolve(resolvedValue)),
    then: (resolve: any, reject: any) => Promise.resolve(resolvedValue).then(resolve, reject),
  };
  return chain;
}

describe('Scan Rekap Kehadiran (Dual-Mode OCR)', () => {
  const originalFetch = global.fetch;
  const mockToast = {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  };

  const semesterRow = { id: 'sem-1', tipe: 'ganjil', is_active: true, tahun_ajaran: { nama: '2026/2027' } };
  const kelasRows = [
    { id: 'k-1', nama: 'XI TKJ' },
    { id: 'k-2', nama: 'XI RPL' },
  ];
  const mapelRows = [{ id: 'm-1', nama: 'Matematika' }];
  const siswaRows = [
    { id: 's-1', nama: 'ADITIA MAULANA PRATAMA', nis: '252610008', nisn: '0091', kelas_id: 'k-1', semester_id: 'sem-1' },
    { id: 's-2', nama: 'AHMAD FAUZAN', nis: '252610016', nisn: '0092', kelas_id: 'k-1', semester_id: 'sem-1' },
  ];
  const existingKeseluruhan = [
    { id: 'kk-1', siswa_id: 's-1', semester_id: 'sem-1', tahun: 2026, bulan: 7, sakit: 0, izin: 0, alpa: 0, dispen: 3, deleted_at: null },
  ];

  function buildSupabaseMock(options: {
    guruKelasData: any;
    existingData?: any[];
  }) {
    const insertMock = jest.fn(() => Promise.resolve({ data: null, error: null }));
    const updateMock = jest.fn(() => createQueryChain({ data: null, error: null }));

    const mock = {
      from: jest.fn((table: string) => {
        if (table === 'semester') return createQueryChain({ data: semesterRow, error: null });
        if (table === 'kelas') return createQueryChain({ data: kelasRows, error: null });
        if (table === 'mapel') return createQueryChain({ data: mapelRows, error: null });
        if (table === 'guru_kelas') return createQueryChain({ data: options.guruKelasData, error: null });
        if (table === 'guru_mapel') return createQueryChain({ data: null, error: null });
        if (table === 'siswa') return createQueryChain({ data: siswaRows, error: null });
        if (table === 'kehadiran_keseluruhan') {
          const chain = createQueryChain({ data: options.existingData ?? existingKeseluruhan, error: null });
          chain.insert = insertMock;
          chain.update = updateMock;
          return chain;
        }
        return createQueryChain({ data: [], error: null });
      }),
      insertMock,
      updateMock,
    };
    return mock;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    (useToast as jest.Mock).mockReturnValue(mockToast);
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-1', email: 'walikelas@school.id' },
      profile: { id: 'user-1', full_name: 'Wali Kelas', role: 'guru' },
    });
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams('type=keseluruhan&month=7&year=2026')
    );
    (compressImageFileForOcr as jest.Mock).mockResolvedValue({
      base64: 'bW9jay1pbWFnZQ==',
      mimeType: 'image/jpeg',
      dataUrl: 'data:image/jpeg;base64,bW9jay1pbWFnZQ==',
    });
    global.fetch = jest.fn();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('shows Scan Rekap button in keseluruhan mode for editable user and hides it in mapel mode or when guru has no class', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false, role: 'guru' });
    (createClient as jest.Mock).mockReturnValue(
      buildSupabaseMock({
        guruKelasData: { id: 'gk-1', guru_id: 'user-1', kelas_id: 'k-1', semester_id: 'sem-1' },
      })
    );

    render(<InputKehadiranPage />);

    const scanButton = await screen.findByRole('button', { name: /Scan Rekap/i });
    expect(scanButton).toBeInTheDocument();

    // Switching to Kehadiran Mapel hides Scan Rekap
    fireEvent.click(screen.getByRole('button', { name: /Kehadiran Mapel/i }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Scan Rekap/i })).not.toBeInTheDocument();
    });
    await screen.findByText(/ADITIA MAULANA PRATAMA/i);
  });

  it('hides Scan Rekap when non-admin teacher has no assigned wali kelas', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false, role: 'guru' });
    (createClient as jest.Mock).mockReturnValue(buildSupabaseMock({ guruKelasData: null }));

    render(<InputKehadiranPage />);

    await screen.findByText(/Anda belum ditugaskan sebagai Wali Kelas/i);
    expect(screen.queryByRole('button', { name: /Scan Rekap/i })).not.toBeInTheDocument();
  });

  it('scans with Gemini Vision, renders preview & edit preserving dispen, and saves to kehadiran_keseluruhan without em dash', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false, role: 'guru' });
    const mock = buildSupabaseMock({
      guruKelasData: { id: 'gk-1', guru_id: 'user-1', kelas_id: 'k-1', semester_id: 'sem-1' },
    });
    (createClient as jest.Mock).mockReturnValue(mock);

    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        engine: 'gemini',
        matchedCount: 1,
        missingCount: 1,
        unmatchedRows: [{ nis: '99999999', nama: 'SISWA TIDAK TERDAFTAR', sakit: 1, izin: 0, alpa: 0 }],
        matchedRows: [
          {
            siswa: siswaRows[0],
            sakit: 2,
            izin: 1,
            alpa: 0,
            dispen: 3,
            matchStatus: 'matched',
            ocrNis: '252610008',
          },
          {
            siswa: siswaRows[1],
            sakit: 0,
            izin: 0,
            alpa: 0,
            dispen: 0,
            matchStatus: 'not_found',
            ocrNis: null,
          },
        ],
      }),
    });

    render(<InputKehadiranPage />);

    const scanBtn = await screen.findByRole('button', { name: /Scan Rekap/i });
    fireEvent.click(scanBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog.textContent).not.toContain('—');

    // Wali kelas class selector inside modal is locked
    const modalKelasSelect = screen.getByLabelText('Pilih Kelas Scan') as HTMLSelectElement;
    expect(modalKelasSelect).toBeDisabled();

    // Camera input has capture="environment"
    const cameraInput = screen.getByLabelText('Ambil Foto dari Kamera') as HTMLInputElement;
    expect(cameraInput).toHaveAttribute('capture', 'environment');

    const mockFile = new File(['dummy'], 'rekap.jpg', { type: 'image/jpeg' });
    fireEvent.change(cameraInput, { target: { files: [mockFile] } });

    const processBtn = await screen.findByRole('button', { name: /Proses Scan OCR/i });
    await waitFor(() => expect(processBtn).not.toBeDisabled());
    fireEvent.click(processBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/kehadiran/scan-ocr',
        expect.objectContaining({ method: 'POST' })
      );
    });

    // Preview step renders matched summary and unmatched warning
    expect(await screen.findByText(/1 cocok via NIS/i)).toBeInTheDocument();
    expect(screen.getByText(/SISWA TIDAK TERDAFTAR/i)).toBeInTheDocument();

    // Edit Sakit count for ADITIA in preview
    const sakitInputs = screen.getAllByLabelText('Preview Sakit (S) untuk ADITIA MAULANA PRATAMA');
    expect(sakitInputs[0]).toHaveClass('min-h-[44px]');
    fireEvent.change(sakitInputs[0], { target: { value: '4' } });

    // Filter toggle to "Ada Absen" hides student with 0/0/0
    fireEvent.click(screen.getByRole('button', { name: /Ada Absen/i }));
    expect(screen.queryAllByLabelText('Preview Sakit (S) untuk AHMAD FAUZAN')).toHaveLength(0);

    // Save from preview preserves existing dispen: 3
    const savePreviewBtn = screen.getByRole('button', { name: /Simpan Hasil Scan/i });
    fireEvent.click(savePreviewBtn);

    await waitFor(() => {
      expect(mock.updateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          sakit: 4,
          izin: 1,
          alpa: 0,
          dispen: 3,
        })
      );
    });
  });

  it('offers one-click OCR Browser fallback when Gemini quota is exceeded (429)', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: true, role: 'admin' });
    (createClient as jest.Mock).mockReturnValue(buildSupabaseMock({ guruKelasData: null }));

    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({
        error: 'Kuota Gemini API sedang penuh atau habis. Silakan coba mode OCR Browser.',
        code: 'QUOTA_EXCEEDED',
      }),
    });

    (runBrowserOcr as jest.Mock).mockResolvedValue({
      matchedCount: 1,
      missingCount: 1,
      unmatchedRows: [],
      matchedRows: [
        {
          siswa: siswaRows[0],
          sakit: 1,
          izin: 0,
          alpa: 2,
          dispen: 3,
          matchStatus: 'matched',
          ocrNis: '252610008',
        },
        {
          siswa: siswaRows[1],
          sakit: 0,
          izin: 0,
          alpa: 0,
          dispen: 0,
          matchStatus: 'not_found',
          ocrNis: null,
        },
      ],
    });

    render(<InputKehadiranPage />);

    const scanBtn = await screen.findByRole('button', { name: /Scan Rekap/i });
    fireEvent.click(scanBtn);

    // Admin can select class inside modal
    const modalKelasSelect = await screen.findByLabelText('Pilih Kelas Scan');
    expect(modalKelasSelect).not.toBeDisabled();

    const galleryInput = screen.getByLabelText('Pilih Foto dari Galeri');
    const mockFile = new File(['dummy'], 'rekap.jpg', { type: 'image/jpeg' });
    fireEvent.change(galleryInput, { target: { files: [mockFile] } });

    const processBtn = await screen.findByRole('button', { name: /Proses Scan OCR/i });
    await waitFor(() => expect(processBtn).not.toBeDisabled());
    fireEvent.click(processBtn);

    const fallbackBtn = await screen.findByRole('button', { name: /Coba OCR Browser/i });
    fireEvent.click(fallbackBtn);

    await waitFor(() => {
      expect(runBrowserOcr).toHaveBeenCalledTimes(1);
    });

    expect(
      await screen.findByText(/Hasil OCR browser pada tulisan tangan perlu dicek ulang sebelum simpan/i)
    ).toBeInTheDocument();
  });

  it('allows selecting OCR Browser (Lokal) directly without calling Gemini API', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: true, role: 'admin' });
    (createClient as jest.Mock).mockReturnValue(buildSupabaseMock({ guruKelasData: null }));

    (runBrowserOcr as jest.Mock).mockResolvedValue({
      matchedCount: 2,
      missingCount: 0,
      unmatchedRows: [],
      matchedRows: [
        {
          siswa: siswaRows[0],
          sakit: 0,
          izin: 1,
          alpa: 0,
          dispen: 3,
          matchStatus: 'matched',
          ocrNis: '252610008',
        },
        {
          siswa: siswaRows[1],
          sakit: 2,
          izin: 0,
          alpa: 0,
          dispen: 0,
          matchStatus: 'matched',
          ocrNis: '252610016',
        },
      ],
    });

    render(<InputKehadiranPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Scan Rekap/i }));
    fireEvent.click(await screen.findByRole('button', { name: /OCR Browser \(Lokal\)/i }));

    const galleryInput = screen.getByLabelText('Pilih Foto dari Galeri');
    fireEvent.change(galleryInput, {
      target: { files: [new File(['dummy'], 'rekap.jpg', { type: 'image/jpeg' })] },
    });

    const processBtn = await screen.findByRole('button', { name: /Proses Scan OCR/i });
    await waitFor(() => expect(processBtn).not.toBeDisabled());
    fireEvent.click(processBtn);

    await waitFor(() => {
      expect(runBrowserOcr).toHaveBeenCalledTimes(1);
    });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(await screen.findByText(/2 cocok via NIS/i)).toBeInTheDocument();
  });
});
