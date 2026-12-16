import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import DashboardPage from '@/app/(dashboard)/dashboard/page';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';

jest.mock('@/hooks/useAuth');
jest.mock('@/hooks/useRole');
jest.mock('@/components/ui/Toast');
jest.mock('@/lib/supabase/client');

interface MockSupabaseConfig {
  kelasData?: { id: string; nama: string }[];
  siswaData?: { id: string; kelas_id: string }[];
}

function buildSupabaseMock({ kelasData = [], siswaData = [] }: MockSupabaseConfig) {
  const from = jest.fn((table: string) => {
    if (table === 'semester') {
      return {
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            is: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: {
                  id: 'sem-1',
                  tipe: 'ganjil',
                  tahun_ajaran: { nama: '2026/2027' },
                },
                error: null,
              }),
            }),
          }),
        }),
      };
    }

    if (table === 'kelas') {
      return {
        select: jest.fn().mockReturnValue({
          is: jest.fn().mockReturnValue({
            order: jest.fn().mockResolvedValue({
              data: kelasData,
              error: null,
            }),
          }),
        }),
      };
    }

    if (table === 'profiles' || table === 'mapel') {
      return {
        select: jest.fn().mockReturnValue({
          is: jest.fn().mockResolvedValue({
            count: 5,
            error: null,
          }),
        }),
      };
    }

    if (table === 'siswa') {
      return {
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            is: jest.fn().mockResolvedValue({
              data: siswaData,
              error: null,
            }),
          }),
        }),
      };
    }

    if (table === 'guru_kelas') {
      return {
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              is: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          }),
        }),
      };
    }

    if (table === 'guru_mapel') {
      return {
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              is: jest.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
        }),
      };
    }

    return { select: jest.fn() };
  });

  return { from };
}

describe('DashboardPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-1' },
      profile: { full_name: 'Admin Test', role: 'admin' },
    });
    (useToast as jest.Mock).mockReturnValue({
      error: jest.fn(),
    });
  });

  it('menampilkan rincian jumlah siswa aktif per kelas untuk admin', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: true });
    (createClient as jest.Mock).mockReturnValue(
      buildSupabaseMock({
        kelasData: [
          { id: 'k1', nama: 'X APAT' },
          { id: 'k2', nama: 'XI APAT' },
        ],
        siswaData: [
          { id: 's1', kelas_id: 'k1' },
          { id: 's2', kelas_id: 'k1' },
        ],
      })
    );

    render(<DashboardPage />);

    expect(await screen.findByText('Siswa Aktif per Kelas')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('X APAT')).toBeInTheDocument();
      expect(screen.getByText('XI APAT')).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Jumlah siswa aktif kelas X APAT: 2')).toBeInTheDocument();
    expect(screen.getByLabelText('Jumlah siswa aktif kelas XI APAT: 0')).toBeInTheDocument();
  });

  it('menampilkan empty state saat admin belum memiliki kelas terdaftar', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: true });
    (createClient as jest.Mock).mockReturnValue(
      buildSupabaseMock({
        kelasData: [],
        siswaData: [],
      })
    );

    render(<DashboardPage />);

    expect(await screen.findByText('Belum ada kelas terdaftar.')).toBeInTheDocument();
  });

  it('tidak menampilkan section siswa aktif per kelas untuk non-admin', async () => {
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false });
    const mockClient = buildSupabaseMock({
      kelasData: [{ id: 'k1', nama: 'X APAT' }],
      siswaData: [{ id: 's1', kelas_id: 'k1' }],
    });
    (createClient as jest.Mock).mockReturnValue(mockClient);

    render(<DashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Selamat Datang/i)).toBeInTheDocument();
    });

    expect(screen.queryByText('Siswa Aktif per Kelas')).not.toBeInTheDocument();
    expect(mockClient.from).not.toHaveBeenCalledWith('kelas');
  });
});
