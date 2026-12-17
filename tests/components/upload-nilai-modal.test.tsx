import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { UploadNilaiModal } from '@/components/nilai/UploadNilaiModal';
import { downloadExcelTemplate, parseExcelFile } from '@/lib/excel';

const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();
const mockToastInfo = jest.fn();

jest.mock('@/components/ui/Toast', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
    info: mockToastInfo,
  }),
}));

jest.mock('@/lib/excel', () => {
  const actual = jest.requireActual('@/lib/excel');
  return {
    ...actual,
    downloadExcelTemplate: jest.fn(),
    parseExcelFile: jest.fn(),
  };
});

interface MockSupabaseConfig {
  siswaByQuery?: { id: string; nis: string; nama: string; kelas_id: string }[];
  existingNilai?: { id: string; siswa_id: string; komponen_nilai_id: string; nilai: number; deleted_at: string | null }[];
  existingNilaiAkhir?: { id: string; siswa_id: string; rata_rata: number; nilai_akhir: number; deleted_at: string | null }[];
  insertedKomponen?: { id: string; mapel_id: string; guru_id: string; semester_id: string; nama: string; urutan: number }[];
}

function createMockSupabase(config: MockSupabaseConfig = {}) {
  const calls = {
    komponenInsert: [] as unknown[],
    nilaiInsert: [] as unknown[],
    nilaiUpdate: [] as { payload: unknown; id: string }[],
    nilaiAkhirInsert: [] as unknown[],
    nilaiAkhirUpdate: [] as { payload: unknown; id: string }[],
  };

  const client = {
    from: jest.fn((table: string) => {
      if (table === 'siswa') {
        let kelasFilter: string | null = null;
        let kelasIdsFilter: string[] | null = null;
        const selectChain: {
          eq: jest.Mock;
          in: jest.Mock;
          is: jest.Mock;
          order: jest.Mock;
          then: (resolve: (v: unknown) => void) => void;
        } = {
          eq: jest.fn((col: string, val: string) => {
            if (col === 'kelas_id') kelasFilter = val;
            return selectChain;
          }),
          in: jest.fn((col: string, vals: string[]) => {
            if (col === 'kelas_id') kelasIdsFilter = vals;
            return selectChain;
          }),
          is: jest.fn(() => selectChain),
          order: jest.fn(() => selectChain),
          then: (resolve: (v: unknown) => void) => {
            const allSiswa = config.siswaByQuery || [];
            let filtered = allSiswa;
            if (kelasFilter) {
              filtered = filtered.filter((s) => s.kelas_id === kelasFilter);
            }
            if (kelasIdsFilter) {
              filtered = filtered.filter((s) => kelasIdsFilter!.includes(s.kelas_id));
            }
            resolve({ data: filtered, error: null });
          },
        };
        return {
          select: jest.fn(() => selectChain),
        };
      }

      if (table === 'komponen_nilai') {
        return {
          insert: jest.fn((rows: unknown[]) => {
            calls.komponenInsert.push(rows);
            return {
              select: jest.fn().mockResolvedValue({
                data: config.insertedKomponen || [],
                error: null,
              }),
            };
          }),
        };
      }

      if (table === 'nilai') {
        const selectChain = {
          in: jest.fn().mockReturnThis(),
          is: jest.fn().mockReturnThis(),
          then: (resolve: (v: unknown) => void) =>
            resolve({ data: config.existingNilai || [], error: null }),
        };
        return {
          select: jest.fn(() => selectChain),
          insert: jest.fn((rows: unknown[]) => {
            calls.nilaiInsert.push(rows);
            return Promise.resolve({ error: null });
          }),
          update: jest.fn((payload: unknown) => ({
            eq: jest.fn((_col: string, id: string) => {
              calls.nilaiUpdate.push({ payload, id });
              return Promise.resolve({ error: null });
            }),
          })),
        };
      }

      if (table === 'nilai_akhir') {
        const selectChain = {
          in: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          then: (resolve: (v: unknown) => void) =>
            resolve({ data: config.existingNilaiAkhir || [], error: null }),
        };
        return {
          select: jest.fn(() => selectChain),
          insert: jest.fn((rows: unknown[]) => {
            calls.nilaiAkhirInsert.push(rows);
            return Promise.resolve({ error: null });
          }),
          update: jest.fn((payload: unknown) => ({
            eq: jest.fn((_col: string, id: string) => {
              calls.nilaiAkhirUpdate.push({ payload, id });
              return Promise.resolve({ error: null });
            }),
          })),
        };
      }

      return {};
    }),
  };

  return { client, calls };
}

describe('UploadNilaiModal (2-step Upload -> Preview -> Simpan)', () => {
  const activeSemester = {
    id: 'sem-1',
    tahun_ajaran_id: 'ta-1',
    tipe: 'ganjil' as const,
    is_active: true,
    tahun_ajaran: { id: 'ta-1', nama: '2026/2027', is_active: true },
  };
  const currentKelas = { id: 'kls-1', nama: 'XI TKJ 1' };
  const currentMapel = { id: 'mapel-1', nama: 'Matematika' };
  const siswaList = [
    { id: 's-1', nis: '1001', nama: 'Ahmad', kelas_id: 'kls-1', semester_id: 'sem-1' },
    { id: 's-2', nis: '1002', nama: 'Budi', kelas_id: 'kls-1', semester_id: 'sem-1' },
  ];
  const fullKomponenList = [
    { id: 'k-1', mapel_id: 'mapel-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'Tugas 1', urutan: 1 },
    { id: 'k-2', mapel_id: 'mapel-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'UH 1', urutan: 2 },
    { id: 'k-3', mapel_id: 'mapel-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'UTS', urutan: 3 },
    { id: 'k-4', mapel_id: 'mapel-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'Tugas 2', urutan: 4 },
    { id: 'k-5', mapel_id: 'mapel-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'UAS', urutan: 5 },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows upload step without Simpan Nilai button and triggers template download', () => {
    const { client } = createMockSupabase();
    render(
      <UploadNilaiModal
        isOpen={true}
        onClose={jest.fn()}
        supabase={client as never}
        userId="g-1"
        activeSemester={activeSemester}
        currentKelas={currentKelas}
        currentMapel={currentMapel}
        siswaList={siswaList}
        komponenList={fullKomponenList}
        onSuccess={jest.fn()}
      />
    );

    expect(screen.getAllByText('XI TKJ 1').length).toBeGreaterThan(0);
    expect(screen.getByText('Matematika')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simpan Nilai/i })).not.toBeInTheDocument();

    const downloadBtn = screen.getByRole('button', { name: /Unduh Template/i });
    expect(downloadBtn.className).toContain('min-h-[44px]');
    fireEvent.click(downloadBtn);

    expect(downloadExcelTemplate).toHaveBeenCalledWith(
      'Template_Input_Nilai_XI_TKJ_1_Matematika.xlsx',
      ['NIS', 'Nama', 'Kelas', 'Nilai 1', 'Nilai 2', 'Nilai 3', 'Nilai 4', 'Nilai 5'],
      [
        ['1001', 'Ahmad', 'XI TKJ 1', '', '', '', '', ''],
        ['1002', 'Budi', 'XI TKJ 1', '', '', '', '', ''],
      ]
    );
  });

  it('transitions to preview step showing preserved old scores and supports Kembali before Simpan Nilai', async () => {
    (parseExcelFile as jest.Mock).mockResolvedValue([
      {
        NIS: '1001',
        Nama: 'Ahmad',
        Kelas: 'XI TKJ 1',
        'Nilai 1': '',
        'Nilai 2': '',
        'Nilai 3': '',
        'Nilai 4': '',
        'Nilai 5': '95',
      },
    ]);

    const { client, calls } = createMockSupabase({
      existingNilai: [
        { id: 'n-1', siswa_id: 's-1', komponen_nilai_id: 'k-1', nilai: 80, deleted_at: null },
        { id: 'n-2', siswa_id: 's-1', komponen_nilai_id: 'k-2', nilai: 85, deleted_at: null },
        { id: 'n-3', siswa_id: 's-1', komponen_nilai_id: 'k-3', nilai: 90, deleted_at: null },
        { id: 'n-4', siswa_id: 's-1', komponen_nilai_id: 'k-4', nilai: 88, deleted_at: null },
      ],
      existingNilaiAkhir: [
        { id: 'na-1', siswa_id: 's-1', rata_rata: 85.8, nilai_akhir: 85.8, deleted_at: null },
      ],
    });
    const onSuccess = jest.fn();
    const onClose = jest.fn();

    render(
      <UploadNilaiModal
        isOpen={true}
        onClose={onClose}
        supabase={client as never}
        userId="g-1"
        activeSemester={activeSemester}
        currentKelas={currentKelas}
        currentMapel={currentMapel}
        siswaList={siswaList}
        komponenList={fullKomponenList}
        existingScoresMap={{
          's-1': { 'k-1': 80, 'k-2': 85, 'k-3': 90, 'k-4': 88 },
        }}
        onSuccess={onSuccess}
      />
    );

    const fileInput = screen.getByLabelText(/Pilih File Excel/i);
    const file = new File(['dummy'], 'nilai5.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/Pratinjau Sebelum Simpan/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/1 Valid/i)).toBeInTheDocument();
    expect(screen.getByText('Tetap (80)')).toBeInTheDocument();
    expect(screen.getByText('Tetap (85)')).toBeInTheDocument();
    expect(screen.getByText('Tetap (90)')).toBeInTheDocument();
    expect(screen.getByText('Tetap (88)')).toBeInTheDocument();
    expect(calls.nilaiInsert).toHaveLength(0);

    // Kembali returns to upload step without saving
    fireEvent.click(screen.getByRole('button', { name: /Kembali/i }));
    expect(screen.queryByText(/Pratinjau Sebelum Simpan/i)).not.toBeInTheDocument();
    expect(calls.nilaiInsert).toHaveLength(0);

    // Re-enter preview and save
    fireEvent.click(screen.getByRole('button', { name: /Lihat Preview/i }));
    expect(screen.getByText(/Pratinjau Sebelum Simpan/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Simpan Nilai/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    expect(calls.komponenInsert).toHaveLength(0);
    expect(calls.nilaiInsert).toHaveLength(1);
    expect(calls.nilaiInsert[0]).toEqual([
      expect.objectContaining({
        siswa_id: 's-1',
        komponen_nilai_id: 'k-5',
        nilai: 95,
      }),
    ]);
    expect(calls.nilaiUpdate).toHaveLength(0);
    expect(calls.nilaiAkhirUpdate).toHaveLength(1);
    expect(calls.nilaiAkhirUpdate[0]).toMatchObject({
      id: 'na-1',
      payload: expect.objectContaining({ rata_rata: 87.6, nilai_akhir: 87.6 }),
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('auto-creates missing komponen slot on Simpan Nilai from preview step', async () => {
    (parseExcelFile as jest.Mock).mockResolvedValue([
      { NIS: '1001', Nama: 'Ahmad', Kelas: 'XI TKJ 1', 'Nilai 5': '92' },
    ]);

    const { client, calls } = createMockSupabase({
      insertedKomponen: [
        { id: 'k-new-5', mapel_id: 'mapel-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'Nilai 5', urutan: 5 },
      ],
    });
    const onSuccess = jest.fn();

    render(
      <UploadNilaiModal
        isOpen={true}
        onClose={jest.fn()}
        supabase={client as never}
        userId="g-1"
        activeSemester={activeSemester}
        currentKelas={currentKelas}
        currentMapel={currentMapel}
        siswaList={siswaList}
        komponenList={fullKomponenList.slice(0, 4)}
        onSuccess={onSuccess}
      />
    );

    const fileInput = screen.getByLabelText(/Pilih File Excel/i);
    const file = new File(['dummy'], 'nilai5.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/Komponen baru akan dibuat otomatis/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Simpan Nilai/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    expect(calls.komponenInsert).toHaveLength(1);
    expect(calls.komponenInsert[0]).toEqual([
      expect.objectContaining({
        mapel_id: 'mapel-1',
        guru_id: 'g-1',
        semester_id: 'sem-1',
        nama: 'Nilai 5',
        urutan: 5,
      }),
    ]);
    expect(calls.nilaiInsert[0]).toEqual([
      expect.objectContaining({
        siswa_id: 's-1',
        komponen_nilai_id: 'k-new-5',
        nilai: 92,
      }),
    ]);
  });

  it('transitions to preview with disabled Simpan Nilai when all rows fail validation', async () => {
    (parseExcelFile as jest.Mock).mockResolvedValue([
      { NIS: '9999', Nama: 'Luar Kelas', Kelas: 'XII RPL 1', 'Nilai 1': '88' },
    ]);

    const { client, calls } = createMockSupabase();

    render(
      <UploadNilaiModal
        isOpen={true}
        onClose={jest.fn()}
        supabase={client as never}
        userId="g-1"
        activeSemester={activeSemester}
        currentKelas={currentKelas}
        currentMapel={currentMapel}
        siswaList={siswaList}
        komponenList={fullKomponenList}
        onSuccess={jest.fn()}
      />
    );

    const fileInput = screen.getByLabelText(/Pilih File Excel/i);
    const file = new File(['dummy'], 'invalid.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/1 Tidak Valid/i)).toBeInTheDocument();
    });

    const saveBtn = screen.getByRole('button', { name: /Simpan Nilai/i });
    expect(saveBtn).toBeDisabled();
    expect(screen.getByRole('button', { name: /Kembali/i })).toBeInTheDocument();
    expect(calls.nilaiInsert).toHaveLength(0);
  });

  it('switches to Per Tingkat (Semua Kelas XI / Semua Kelas X), adapts template per grade, and blocks out-of-grade NIS', async () => {
    const kelasList = [
      { id: 'kls-x1', nama: 'X TKJ 1' },
      { id: 'kls-x2', nama: 'X RPL 1' },
      { id: 'kls-1', nama: 'XI TKJ 1' },
      { id: 'kls-2', nama: 'XI TKJ 2' },
    ];
    const allSiswa = [
      { id: 's-x1', nis: '3001', nama: 'Dina', kelas_id: 'kls-x1' },
      { id: 's-x2', nis: '3002', nama: 'Eko', kelas_id: 'kls-x2' },
      { id: 's-1', nis: '1001', nama: 'Ahmad', kelas_id: 'kls-1' },
      { id: 's-3', nis: '2001', nama: 'Citra', kelas_id: 'kls-2' },
    ];

    (parseExcelFile as jest.Mock).mockResolvedValue([
      { NIS: '1001', Nama: 'Ahmad', Kelas: 'XI TKJ 1', 'Nilai 5': '91' },
      { NIS: '2001', Nama: 'Citra', Kelas: 'XI TKJ 2', 'Nilai 5': '96' },
      { NIS: '3001', Nama: 'Dina', Kelas: 'X TKJ 1', 'Nilai 5': '88' },
    ]);

    const { client, calls } = createMockSupabase({
      siswaByQuery: allSiswa,
      existingNilai: [
        { id: 'n-1', siswa_id: 's-1', komponen_nilai_id: 'k-1', nilai: 80, deleted_at: null },
      ],
    });
    const onSuccess = jest.fn();

    render(
      <UploadNilaiModal
        isOpen={true}
        onClose={jest.fn()}
        supabase={client as never}
        userId="g-1"
        activeSemester={activeSemester}
        currentKelas={currentKelas}
        kelasList={kelasList}
        currentMapel={currentMapel}
        siswaList={siswaList}
        komponenList={fullKomponenList}
        onSuccess={onSuccess}
      />
    );

    const perTingkatBtn = screen.getByRole('button', { name: /Per Tingkat/i });
    fireEvent.click(perTingkatBtn);

    await waitFor(() => {
      expect(screen.getByText(/Mencakup Semua Kelas XI \(XI TKJ 1, XI TKJ 2\)/i)).toBeInTheDocument();
    });

    // Switch to Kelas X first and verify template downloads ONLY Class X students
    const tingkatSelect = screen.getByLabelText(/Pilih Tingkat Kelas Target Upload/i);
    fireEvent.change(tingkatSelect, { target: { value: 'X' } });

    await waitFor(() => {
      expect(screen.getByText(/Mencakup Semua Kelas X \(X RPL 1, X TKJ 1\)/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Unduh Template/i }));
    expect(downloadExcelTemplate).toHaveBeenCalledWith(
      'Template_Input_Nilai_Semua_Kelas_X_Matematika.xlsx',
      ['NIS', 'Nama', 'Kelas', 'Nilai 1', 'Nilai 2', 'Nilai 3', 'Nilai 4', 'Nilai 5'],
      [
        ['3002', 'Eko', 'X RPL 1', '', '', '', '', ''],
        ['3001', 'Dina', 'X TKJ 1', '', '', '', '', ''],
      ]
    );

    // Switch back to Kelas XI and verify template + upload isolates to XI only
    fireEvent.change(tingkatSelect, { target: { value: 'XI' } });

    await waitFor(() => {
      expect(screen.getByText(/Mencakup Semua Kelas XI \(XI TKJ 1, XI TKJ 2\)/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Unduh Template/i }));
    expect(downloadExcelTemplate).toHaveBeenCalledWith(
      'Template_Input_Nilai_Semua_Kelas_XI_Matematika.xlsx',
      ['NIS', 'Nama', 'Kelas', 'Nilai 1', 'Nilai 2', 'Nilai 3', 'Nilai 4', 'Nilai 5'],
      [
        ['1001', 'Ahmad', 'XI TKJ 1', '', '', '', '', ''],
        ['2001', 'Citra', 'XI TKJ 2', '', '', '', '', ''],
      ]
    );

    const fileInput = screen.getByLabelText(/Pilih File Excel/i);
    const file = new File(['dummy'], 'kelas-xi.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/2 Valid/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/1 Tidak Valid/i)).toBeInTheDocument();
    expect(screen.getAllByText('XI TKJ 2').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Simpan Nilai/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    expect(calls.nilaiInsert[0]).toEqual([
      expect.objectContaining({ siswa_id: 's-1', komponen_nilai_id: 'k-5', nilai: 91 }),
      expect.objectContaining({ siswa_id: 's-3', komponen_nilai_id: 'k-5', nilai: 96 }),
    ]);
  });

  it('switches target class via Per Kelas dropdown and adapts template to that class', async () => {
    const kelasList = [
      { id: 'kls-1', nama: 'XI TKJ 1' },
      { id: 'kls-2', nama: 'XI TKJ 2' },
    ];
    const allSiswa = [
      { id: 's-1', nis: '1001', nama: 'Ahmad', kelas_id: 'kls-1' },
      { id: 's-3', nis: '2001', nama: 'Citra', kelas_id: 'kls-2' },
    ];

    const { client } = createMockSupabase({ siswaByQuery: allSiswa });

    render(
      <UploadNilaiModal
        isOpen={true}
        onClose={jest.fn()}
        supabase={client as never}
        userId="g-1"
        activeSemester={activeSemester}
        currentKelas={currentKelas}
        kelasList={kelasList}
        currentMapel={currentMapel}
        siswaList={siswaList}
        komponenList={fullKomponenList}
        onSuccess={jest.fn()}
      />
    );

    const kelasSelect = screen.getByLabelText(/Pilih Kelas Target Upload/i);
    fireEvent.change(kelasSelect, { target: { value: 'kls-2' } });

    await waitFor(() => {
      expect(screen.getByText(/1 siswa/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Unduh Template/i }));
    expect(downloadExcelTemplate).toHaveBeenCalledWith(
      'Template_Input_Nilai_XI_TKJ_2_Matematika.xlsx',
      ['NIS', 'Nama', 'Kelas', 'Nilai 1', 'Nilai 2', 'Nilai 3', 'Nilai 4', 'Nilai 5'],
      [['2001', 'Citra', 'XI TKJ 2', '', '', '', '', '']]
    );
  });

  it('updates more than 20 existing student scores cleanly in sequential batches', async () => {
    const manyStudents = Array.from({ length: 25 }, (_, i) => ({
      id: `s-${i + 1}`,
      nis: String(1001 + i),
      nama: `Siswa ${i + 1}`,
    }));
    const existingNilai = manyStudents.map((s, i) => ({
      id: `nilai-${i + 1}`,
      siswa_id: s.id,
      komponen_nilai_id: 'k-1',
      nilai: 70,
      deleted_at: null,
    }));
    const existingNilaiAkhir = manyStudents.map((s, i) => ({
      id: `na-${i + 1}`,
      siswa_id: s.id,
      rata_rata: 70,
      nilai_akhir: 70,
      deleted_at: null,
    }));

    (parseExcelFile as jest.Mock).mockResolvedValue(
      manyStudents.map((s) => ({
        NIS: s.nis,
        Nama: s.nama,
        Kelas: 'XI TKJ 1',
        'Nilai 1': 85,
      }))
    );

    const { client, calls } = createMockSupabase({
      existingNilai,
      existingNilaiAkhir,
    });
    const onSuccess = jest.fn();

    render(
      <UploadNilaiModal
        isOpen={true}
        onClose={jest.fn()}
        supabase={client as never}
        userId="g-1"
        activeSemester={activeSemester}
        currentKelas={currentKelas}
        currentMapel={currentMapel}
        siswaList={manyStudents}
        komponenList={fullKomponenList}
        onSuccess={onSuccess}
      />
    );

    const input = document.getElementById('upload-nilai-excel-input') as HTMLInputElement;
    const file = new File(['dummy'], 'batch25.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Simpan Nilai/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Simpan Nilai/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
    expect(calls.nilaiUpdate).toHaveLength(25);
    expect(calls.nilaiAkhirUpdate).toHaveLength(25);
  });
});
