import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import RekapNilaiPage from '@/app/(dashboard)/nilai/page';
import { exportToExcel, exportMultiSheetToExcel } from '@/lib/excel';

const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();

jest.mock('@/components/ui/Toast', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
  }),
}));

let mockUser = { id: 'admin-1', email: 'admin@example.com' };
let mockIsAdmin = true;

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
  }),
}));

jest.mock('@/hooks/useRole', () => ({
  useRole: () => ({
    isAdmin: mockIsAdmin,
  }),
}));

jest.mock('@/lib/excel', () => ({
  exportToExcel: jest.fn(),
  exportMultiSheetToExcel: jest.fn(),
}));

const mockState = {
  semester: { id: 'sem-1', nama: 'Ganjil', is_active: true },
  kelas: [
    { id: 'k-1', nama: 'X IPA 1' },
    { id: 'k-2', nama: 'X IPA 2' },
    { id: 'k-3', nama: 'X IPA 3' }, // Empty class
  ],
  mapel: [{ id: 'm-1', nama: 'Matematika' }],
  komponen_nilai: [{ id: 'komp-1', mapel_id: 'm-1', guru_id: 'admin-1', semester_id: 'sem-1', nama: 'UH 1', bobot: 100, urutan: 1 }],
  siswa: [
    { id: 's-1', nis: '101', nisn: '001', nama: 'Ani', jenis_kelamin: 'P', kelas_id: 'k-1', semester_id: 'sem-1' },
    { id: 's-3', nis: '103', nisn: '003', nama: 'Zaki', jenis_kelamin: 'L', kelas_id: 'k-1', semester_id: 'sem-1' },
    { id: 's-2', nis: '102', nisn: '002', nama: 'Budi', jenis_kelamin: 'L', kelas_id: 'k-2', semester_id: 'sem-1' },
  ],
  nilai: [
    { id: 'n-1', siswa_id: 's-1', komponen_nilai_id: 'komp-1', semester_id: 'sem-1', nilai: 88 },
    { id: 'n-3', siswa_id: 's-3', komponen_nilai_id: 'komp-1', semester_id: 'sem-1', nilai: 98 },
    { id: 'n-2', siswa_id: 's-2', komponen_nilai_id: 'komp-1', semester_id: 'sem-1', nilai: 95 },
  ],
  nilai_akhir: [],
  kehadiran: [],
};

function createChain(table: string) {
  const filters: { type: string; col?: string; val?: unknown }[] = [];

  const resolveRows = () => {
    const tableData = (mockState as unknown as Record<string, Record<string, unknown>[]>)[table];
    const rows = Array.isArray(tableData) ? [...tableData] : [];
    return rows.filter((row) =>
      filters.every((f) => {
        if (f.type === 'eq') return row[f.col!] === f.val;
        if (f.type === 'in') return (f.val as unknown[]).includes(row[f.col!]);
        return true;
      })
    );
  };

  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: (col: string, val: unknown) => {
      filters.push({ type: 'eq', col, val });
      return chain;
    },
    in: (col: string, val: unknown[]) => {
      filters.push({ type: 'in', col, val });
      return chain;
    },
    is: () => chain,
    order: () => chain,
    limit: () => chain,
    single: async () => {
      if (table === 'semester') return { data: mockState.semester, error: null };
      const rows = resolveRows();
      return { data: rows[0] || null, error: null };
    },
    then: (onFulfilled: (value: { data: Record<string, unknown>[]; error: null }) => unknown) => {
      return Promise.resolve({ data: resolveRows(), error: null }).then(onFulfilled);
    },
  };

  return chain;
}

jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: (table: string) => createChain(table),
  }),
}));

describe('RekapNilaiPage Excel Export Options', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = { id: 'admin-1', email: 'admin@example.com' };
    mockIsAdmin = true;
    mockState.komponen_nilai = [
      { id: 'komp-1', mapel_id: 'm-1', guru_id: 'admin-1', semester_id: 'sem-1', nama: 'UH 1', bobot: 100, urutan: 1 },
    ];
    mockState.siswa = [
      { id: 's-1', nis: '101', nisn: '001', nama: 'Ani', jenis_kelamin: 'P', kelas_id: 'k-1', semester_id: 'sem-1' },
      { id: 's-3', nis: '103', nisn: '003', nama: 'Zaki', jenis_kelamin: 'L', kelas_id: 'k-1', semester_id: 'sem-1' },
      { id: 's-2', nis: '102', nisn: '002', nama: 'Budi', jenis_kelamin: 'L', kelas_id: 'k-2', semester_id: 'sem-1' },
    ];
    mockState.nilai = [
      { id: 'n-1', siswa_id: 's-1', komponen_nilai_id: 'komp-1', semester_id: 'sem-1', nilai: 88 },
      { id: 'n-3', siswa_id: 's-3', komponen_nilai_id: 'komp-1', semester_id: 'sem-1', nilai: 98 },
      { id: 'n-2', siswa_id: 's-2', komponen_nilai_id: 'komp-1', semester_id: 'sem-1', nilai: 95 },
    ];
  });

  it('shows 2 export options and exports current class when "Kelas Ini" is clicked', async () => {
    render(<RekapNilaiPage />);

    await waitFor(() => {
      expect(screen.getByText('Ani')).toBeInTheDocument();
    });

    const trigger = screen.getByRole('button', { name: /Unduh Excel/i });
    fireEvent.click(trigger);

    const currentClassOption = screen.getByRole('menuitem', { name: /Kelas Ini/i });
    const allClassesOption = screen.getByRole('menuitem', { name: /Semua Kelas/i });
    expect(currentClassOption).toBeInTheDocument();
    expect(allClassesOption).toBeInTheDocument();

    fireEvent.click(currentClassOption);

    expect(exportToExcel).toHaveBeenCalledTimes(1);
    expect(exportToExcel).toHaveBeenCalledWith(
      'Rekap_Nilai_X IPA 1_Matematika.xlsx',
      'X IPA 1',
      expect.any(Array),
      expect.any(Array)
    );
    const exportedRows = (exportToExcel as jest.Mock).mock.calls[0][2];
    expect(exportedRows.map((r: (string | number)[]) => r[3])).toEqual(['Ani', 'Zaki']);
    expect(exportedRows.map((r: (string | number)[]) => r[0])).toEqual([2, 1]);
  });

  it('exports 1 multi-sheet Excel file for all non-empty classes when "Semua Kelas" is clicked', async () => {
    render(<RekapNilaiPage />);

    await waitFor(() => {
      expect(screen.getByText('Ani')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Unduh Excel/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Semua Kelas/i }));

    await waitFor(() => {
      expect(exportMultiSheetToExcel).toHaveBeenCalledTimes(1);
    });

    const [filename, sheets] = (exportMultiSheetToExcel as jest.Mock).mock.calls[0];
    expect(filename).toBe('Rekap_Nilai_Semua_Kelas_Matematika.xlsx');
    expect(sheets).toHaveLength(2); // X IPA 3 has 0 students so skipped
    expect(sheets[0].sheetName).toBe('X IPA 1');
    expect(sheets[0].data.map((r: (string | number)[]) => r[3])).toEqual(['Ani', 'Zaki']);
    expect(sheets[0].data.map((r: (string | number)[]) => r[0])).toEqual([2, 1]);
    expect(sheets[1].sheetName).toBe('X IPA 2');
    expect(mockToastSuccess).toHaveBeenCalled();
  });

  it('shows error toast when all classes have no students', async () => {
    mockState.siswa = [];
    render(<RekapNilaiPage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Unduh Excel/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Unduh Excel/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Semua Kelas/i }));

    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalledWith(
        'Tidak Ada Data',
        'Tidak ada data siswa di seluruh kelas untuk diekspor.'
      );
    });
    expect(exportMultiSheetToExcel).not.toHaveBeenCalled();
  });

  it('chunks multi-class export queries for more than 100 students without truncation', async () => {
    mockState.siswa = Array.from({ length: 120 }, (_, i) => ({
      id: `s-${i + 1}`,
      nis: String(1000 + i),
      nisn: String(2000 + i),
      nama: `Siswa ${String(i + 1).padStart(3, '0')}`,
      jenis_kelamin: 'L',
      kelas_id: i < 60 ? 'k-1' : 'k-2',
      semester_id: 'sem-1',
    }));
    mockState.nilai = mockState.siswa.map((s, i) => ({
      id: `n-${i + 1}`,
      siswa_id: s.id,
      komponen_nilai_id: 'komp-1',
      semester_id: 'sem-1',
      nilai: 80 + (i % 20),
    }));

    render(<RekapNilaiPage />);

    await waitFor(() => {
      expect(screen.getByText('Siswa 001')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Unduh Excel/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Semua Kelas/i }));

    await waitFor(() => {
      expect(exportMultiSheetToExcel).toHaveBeenCalledTimes(1);
    });

    const [, sheets] = (exportMultiSheetToExcel as jest.Mock).mock.calls[0];
    expect(sheets).toHaveLength(2);
    expect(sheets[0].data).toHaveLength(60);
    expect(sheets[1].data).toHaveLength(60);
    // Ensure student #120 (in second chunk >100) still has its score, not '-'
    expect(sheets[1].data[59][4]).toBe(99);
  });

  it('scopes komponen_nilai to current guru_id for non-admin teachers', async () => {
    mockUser = { id: 'guru-1', email: 'guru1@example.com' };
    mockIsAdmin = false;
    mockState.komponen_nilai = [
      { id: 'komp-g1', mapel_id: 'm-1', guru_id: 'guru-1', semester_id: 'sem-1', nama: 'UH Guru 1', bobot: 100, urutan: 1 },
      { id: 'komp-g2', mapel_id: 'm-1', guru_id: 'guru-2', semester_id: 'sem-1', nama: 'UH Guru 2', bobot: 100, urutan: 1 },
    ];

    render(<RekapNilaiPage />);

    await waitFor(() => {
      expect(screen.getByText('UH Guru 1')).toBeInTheDocument();
    });
    expect(screen.queryByText('UH Guru 2')).not.toBeInTheDocument();
  });
});
