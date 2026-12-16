/* eslint-disable @typescript-eslint/no-explicit-any */
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import RekapKehadiranPage from '@/app/(dashboard)/kehadiran/page';
import InputKehadiranPage from '@/app/(dashboard)/kehadiran/input/page';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';
import { useToast } from '@/components/ui/Toast';
import { useSearchParams } from 'next/navigation';

jest.mock('@/lib/supabase/client');
jest.mock('@/hooks/useAuth');
jest.mock('@/hooks/useRole');
jest.mock('@/components/ui/Toast');
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
jest.mock('next/navigation', () => ({
  useSearchParams: jest.fn(() => new URLSearchParams()),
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

describe('RekapKehadiranPage - Kehadiran Keseluruhan', () => {
  const mockToast = {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  };

  const semesterRow = { id: 'sem-1', tipe: 'ganjil', is_active: true, tahun_ajaran: { nama: '2026/2027' } };
  const kelasRows = [
    { id: 'k-1', nama: '7A' },
    { id: 'k-2', nama: '7B' },
  ];
  const mapelRows = [{ id: 'm-1', nama: 'Matematika' }];
  const siswaRows = [
    { id: 's-1', nama: 'Ahmad', nis: '1001', nisn: '0011', kelas_id: 'k-1', semester_id: 'sem-1' },
    { id: 's-2', nama: 'Budi', nis: '1002', nisn: null, kelas_id: 'k-1', semester_id: 'sem-1' },
  ];
  const keseluruhanRows = [
    { id: 'kk-1', siswa_id: 's-1', semester_id: 'sem-1', tahun: 2026, bulan: 12, sakit: 2, izin: 1, alpa: 0, dispen: 1, deleted_at: null },
  ];

  function buildSupabaseMock(options: {
    guruKelasData: any;
    kehadiranKeseluruhanData?: any[];
  }) {
    const tablesQueried: string[] = [];
    const mock = {
      from: jest.fn((table: string) => {
        tablesQueried.push(table);
        if (table === 'semester') return createQueryChain({ data: semesterRow, error: null });
        if (table === 'kelas') return createQueryChain({ data: kelasRows, error: null });
        if (table === 'mapel') return createQueryChain({ data: mapelRows, error: null });
        if (table === 'guru_kelas') return createQueryChain({ data: options.guruKelasData, error: null });
        if (table === 'guru_mapel') return createQueryChain({ data: null, error: null });
        if (table === 'siswa') return createQueryChain({ data: siswaRows, error: null });
        if (table === 'kehadiran') return createQueryChain({ data: [], error: null });
        if (table === 'kehadiran_keseluruhan') {
          return createQueryChain({ data: options.kehadiranKeseluruhanData ?? keseluruhanRows, error: null });
        }
        return createQueryChain({ data: [], error: null });
      }),
      tablesQueried,
    };
    return mock;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    (useToast as jest.Mock).mockReturnValue(mockToast);
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-1', email: 'guru@school.id' },
      profile: { id: 'user-1', full_name: 'Guru', role: 'guru' },
    });
  });

  it('allows admin to select any class in Kehadiran Keseluruhan, queries kehadiran_keseluruhan, and omits Aksi column', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: true, role: 'admin' });
    const mock = buildSupabaseMock({ guruKelasData: null });
    (createClient as jest.Mock).mockReturnValue(mock);

    render(<RekapKehadiranPage />);

    const keseluruhanTab = await screen.findByRole('button', { name: /Kehadiran Keseluruhan/i });
    fireEvent.click(keseluruhanTab);

    await waitFor(() => {
      expect(mock.tablesQueried).toContain('kehadiran_keseluruhan');
    });

    const kelasSelect = screen.getByLabelText('Pilih Kelas') as HTMLSelectElement;
    expect(kelasSelect).not.toBeDisabled();
    expect(screen.getByRole('option', { name: '7A' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '7B' })).toBeInTheDocument();

    expect(screen.queryByRole('columnheader', { name: 'Aksi' })).not.toBeInTheDocument();
    expect(screen.getByText('4 hari')).toBeInTheDocument();
  });

  it('locks wali kelas to assigned class only in Kehadiran Keseluruhan', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false, role: 'guru' });
    const mock = buildSupabaseMock({
      guruKelasData: { id: 'gk-1', guru_id: 'user-1', kelas_id: 'k-2', semester_id: 'sem-1' },
    });
    (createClient as jest.Mock).mockReturnValue(mock);

    render(<RekapKehadiranPage />);

    const keseluruhanTab = await screen.findByRole('button', { name: /Kehadiran Keseluruhan/i });
    fireEvent.click(keseluruhanTab);

    await waitFor(() => {
      expect(mock.tablesQueried).toContain('kehadiran_keseluruhan');
    });

    const kelasSelect = screen.getByLabelText('Pilih Kelas') as HTMLSelectElement;
    expect(kelasSelect).toBeDisabled();
    expect(screen.queryByRole('option', { name: '7A' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: '7B' })).toBeInTheDocument();
  });

  it('shows empty state and disables Input Presensi when non-admin teacher has no wali kelas assignment', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false, role: 'guru' });
    const mock = buildSupabaseMock({ guruKelasData: null });
    (createClient as jest.Mock).mockReturnValue(mock);

    render(<RekapKehadiranPage />);

    const keseluruhanTab = await screen.findByRole('button', { name: /Kehadiran Keseluruhan/i });
    fireEvent.click(keseluruhanTab);

    await waitFor(() => {
      expect(
        screen.getByText('Anda belum ditugaskan sebagai Wali Kelas pada semester aktif.')
      ).toBeInTheDocument();
    });

    const inputBtn = screen.getByRole('button', { name: /Input Presensi/i });
    expect(inputBtn).toBeDisabled();
    expect(mock.tablesQueried).not.toContain('kehadiran_keseluruhan');
  });
});

describe('InputKehadiranPage - Kehadiran Keseluruhan', () => {
  const mockToast = {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  };

  const semesterRow = { id: 'sem-1', tipe: 'ganjil', is_active: true, tahun_ajaran: { nama: '2026/2027' } };
  const kelasRows = [
    { id: 'k-1', nama: '7A' },
    { id: 'k-2', nama: '7B' },
  ];
  const mapelRows = [{ id: 'm-1', nama: 'Matematika' }];
  const siswaRows = [
    { id: 's-1', nama: 'Ahmad', nis: '1001', nisn: '0011', kelas_id: 'k-1', semester_id: 'sem-1' },
  ];

  function buildInputSupabaseMock(options: {
    guruKelasData: any;
    existingKeseluruhan?: any[];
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
          const chain = createQueryChain({ data: options.existingKeseluruhan ?? [], error: null });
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
      user: { id: 'user-1', email: 'guru@school.id' },
      profile: { id: 'user-1', full_name: 'Guru', role: 'guru' },
    });
  });

  it('hides daily/grid mode switcher and Semua Hadir button, and locks wali kelas ignoring tampered kelasId URL param', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false, role: 'guru' });
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams('type=keseluruhan&kelasId=k-2&month=12&year=2026')
    );

    const mock = buildInputSupabaseMock({
      guruKelasData: { id: 'gk-1', guru_id: 'user-1', kelas_id: 'k-1', semester_id: 'sem-1' },
    });
    (createClient as jest.Mock).mockReturnValue(mock);

    render(<InputKehadiranPage />);

    await waitFor(() => {
      expect(screen.getAllByText('Ahmad').length).toBeGreaterThan(0);
    });

    expect(screen.queryByRole('button', { name: /Harian \(Per Tanggal\)/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Grid Bulanan/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Semua Hadir/i })).not.toBeInTheDocument();

    const kelasSelect = screen.getByLabelText('Pilih Kelas') as HTMLSelectElement;
    expect(kelasSelect).toBeDisabled();
    expect(kelasSelect.value).toBe('k-1');
    expect(screen.queryByRole('option', { name: '7B' })).not.toBeInTheDocument();
  });

  it('updates live total, enables Simpan Presensi with 44px touch targets, and saves numeric counts to kehadiran_keseluruhan', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: true, role: 'admin' });
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams('type=keseluruhan&kelasId=k-1&month=12&year=2026')
    );

    const mock = buildInputSupabaseMock({ guruKelasData: null, existingKeseluruhan: [] });
    (createClient as jest.Mock).mockReturnValue(mock);

    render(<InputKehadiranPage />);

    await waitFor(() => {
      expect(screen.getAllByLabelText('Jumlah Sakit (S) untuk Ahmad').length).toBeGreaterThan(0);
    });

    const saveBtn = screen.getByRole('button', { name: /Simpan Presensi/i });
    expect(saveBtn).toBeDisabled();

    const sakitInputs = screen.getAllByLabelText('Jumlah Sakit (S) untuk Ahmad') as HTMLInputElement[];
    expect(sakitInputs[0].className).toContain('min-h-[44px]');

    fireEvent.change(sakitInputs[0], { target: { value: '3' } });

    await waitFor(() => {
      expect(saveBtn).not.toBeDisabled();
    });
    expect(screen.getAllByText('3 hari').length).toBeGreaterThan(0);

    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mock.insertMock).toHaveBeenCalledWith([
        {
          siswa_id: 's-1',
          semester_id: 'sem-1',
          tahun: 2026,
          bulan: 12,
          sakit: 3,
          izin: 0,
          alpa: 0,
          dispen: 0,
        },
      ]);
    });
  });

  it('shows empty state and keeps Simpan Presensi disabled when non-admin teacher has no wali kelas assignment', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false, role: 'guru' });
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams('type=keseluruhan&kelasId=k-1')
    );

    const mock = buildInputSupabaseMock({ guruKelasData: null });
    (createClient as jest.Mock).mockReturnValue(mock);

    render(<InputKehadiranPage />);

    await waitFor(() => {
      expect(
        screen.getByText(
          'Anda belum ditugaskan sebagai Wali Kelas pada semester aktif. Hubungi Admin untuk penugasan kelas binaan.'
        )
      ).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /Simpan Presensi/i })).toBeDisabled();
  });

  it('freezes the filter/action bar with Simpan Presensi and the desktop table header on scroll', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: true, role: 'admin' });
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams('type=keseluruhan&kelasId=k-1&month=12&year=2026')
    );

    const mock = buildInputSupabaseMock({ guruKelasData: null, existingKeseluruhan: [] });
    (createClient as jest.Mock).mockReturnValue(mock);

    const { container } = render(<InputKehadiranPage />);

    await waitFor(() => {
      expect(screen.getAllByLabelText('Jumlah Sakit (S) untuk Ahmad').length).toBeGreaterThan(0);
    });

    const saveBtn = screen.getByRole('button', { name: /Simpan Presensi/i });
    const filterBar = saveBtn.parentElement?.parentElement;
    expect(filterBar?.className).toContain('sticky');
    expect(filterBar?.className).toContain('top-16');

    const table = container.querySelector('table');
    expect(table).not.toBeNull();
    expect(table?.parentElement?.className).toContain('overflow-auto');
    const thead = table?.querySelector('thead');
    expect(thead?.className).toContain('sticky');
    expect(thead?.className).toContain('top-0');
  });
});
