/* eslint-disable @typescript-eslint/no-explicit-any */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import InputNilaiPage from '@/app/(dashboard)/nilai/input/page';
import { createClient } from '@/lib/supabase/client';

let mockUser = { id: 'g-1', email: 'guru@example.com' };
let mockIsAdmin = false;
const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();
const mockToastInfo = jest.fn();
const mockConfirm = jest.fn().mockResolvedValue(true);

jest.mock('@/lib/supabase/client');
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser }),
}));
jest.mock('@/hooks/useRole', () => ({
  useRole: () => ({ isAdmin: mockIsAdmin }),
}));
jest.mock('@/components/ui/Toast', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
    info: mockToastInfo,
  }),
}));
jest.mock('@/components/ui/ConfirmDialog', () => ({
  useConfirm: () => mockConfirm,
}));

describe('InputNilaiPage tugas_toggle + berbobot mode', () => {
  let nilaiInsertMock: jest.Mock;
  let nilaiAkhirInsertMock: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = { id: 'g-1', email: 'guru@example.com' };
    mockIsAdmin = false;
    nilaiInsertMock = jest.fn().mockResolvedValue({ error: null });
    nilaiAkhirInsertMock = jest.fn().mockResolvedValue({ error: null });

    const dataByTable: Record<string, any[]> = {
      semester: [{ id: 'sem-1', tipe: 'ganjil', is_active: true, tahun_ajaran: { nama: '2026/2027' } }],
      kelas: [{ id: 'k-1', nama: '7A' }],
      mapel: [{ id: 'm-1', nama: 'Matematika' }],
      guru_kelas: [{ id: 'gk-1', guru_id: 'g-1', kelas_id: 'k-1', semester_id: 'sem-1' }],
      guru_mapel: [{ id: 'gm-1', guru_id: 'g-1', mapel_id: 'm-1', kelas_id: 'k-1', semester_id: 'sem-1' }],
      konfigurasi_penilaian_guru: [
        {
          id: 'cfg-1',
          guru_id: 'g-1',
          semester_id: 'sem-1',
          mekanisme_input: 'tugas_toggle',
          mode_nilai_akhir: 'berbobot',
          bobot_tugas: 80,
          bobot_ujian: 20,
        },
      ],
      komponen_nilai: [
        { id: 'c1', mapel_id: 'm-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'Tugas 1', urutan: 1 },
        { id: 'c2', mapel_id: 'm-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'Tugas 2', urutan: 2 },
        { id: 'c3', mapel_id: 'm-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'Tugas 3', urutan: 3 },
        { id: 'c4', mapel_id: 'm-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'UTS', urutan: 4 },
        { id: 'c5', mapel_id: 'm-1', guru_id: 'g-1', semester_id: 'sem-1', nama: 'UAS', urutan: 5 },
      ],
      siswa: [{ id: 's-1', nama: 'Budi', nis: '1001', nisn: '001', kelas_id: 'k-1', semester_id: 'sem-1' }],
      nilai: [],
      nilai_akhir: [],
    };

    const makeChain = (table: string) => {
      let lastMode: 'select' | 'insert' | 'update' = 'select';
      const rows = dataByTable[table] || [];
      const chain: any = {
        select: jest.fn(() => {
          lastMode = 'select';
          return chain;
        }),
        eq: jest.fn(() => chain),
        in: jest.fn(() => chain),
        is: jest.fn(() => chain),
        order: jest.fn(() => chain),
        limit: jest.fn(() => chain),
        single: jest.fn(() => Promise.resolve({ data: rows[0] || null, error: null })),
        insert: jest.fn((payload: any) => {
          lastMode = 'insert';
          if (table === 'nilai') return nilaiInsertMock(payload);
          if (table === 'nilai_akhir') return nilaiAkhirInsertMock(payload);
          return Promise.resolve({ error: null });
        }),
        update: jest.fn(() => {
          lastMode = 'update';
          return chain;
        }),
        then: (resolve: any, reject: any) => {
          if (lastMode === 'update') {
            return Promise.resolve({ error: null }).then(resolve, reject);
          }
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
      return chain;
    };

    (createClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => makeChain(table)),
    });
  });

  it('defaults Tugas 1-3 to 100, allows toggling to 0, calculates 80/20 weighted score, and saves', async () => {
    render(<InputNilaiPage />);

    // Banner mode & komposisi tampil
    expect(
      await screen.findByText(/Mode: Tugas Toggle \(1–3 default 100\)/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Komposisi: 80% Tugas \/ 20% UTS & UAS/i)
    ).toBeInTheDocument();

    // Tunggu tombol toggle Tugas 1 untuk Budi (desktop & mobile ada, ambil yang pertama)
    const tugas1Buttons = await screen.findAllByRole('button', {
      name: /Tugas 1 Budi: Mengumpulkan \(100\)/i,
    });
    expect(tugas1Buttons.length).toBeGreaterThanOrEqual(1);
    expect(tugas1Buttons[0]).toHaveAttribute('aria-pressed', 'true');

    // Toggle Tugas 1 menjadi 0 (tidak mengumpulkan)
    fireEvent.click(tugas1Buttons[0]);

    const toggledButtons = await screen.findAllByRole('button', {
      name: /Tugas 1 Budi: Tidak mengumpulkan \(0\)/i,
    });
    expect(toggledButtons[0]).toHaveAttribute('aria-pressed', 'false');

    // Input UTS = 80, UAS = 90
    const utsInput = screen.getByLabelText('Nilai UTS untuk Budi');
    const uasInput = screen.getByLabelText('Nilai UAS untuk Budi');
    fireEvent.change(utsInput, { target: { value: '80' } });
    fireEvent.change(uasInput, { target: { value: '90' } });

    // Tugas avg = (0+100+100)/3 = 66.6667 -> 80% = 53.3333
    // Ujian avg = (80+90)/2 = 85 -> 20% = 17
    // Total = 70.3
    await waitFor(() => {
      expect(screen.getAllByText(/70[.,]3/).length).toBeGreaterThanOrEqual(1);
    });

    // Simpan nilai
    fireEvent.click(screen.getByRole('button', { name: /Simpan Nilai/i }));

    await waitFor(() => {
      expect(nilaiInsertMock).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ siswa_id: 's-1', komponen_nilai_id: 'c1', nilai: 0 }),
          expect.objectContaining({ siswa_id: 's-1', komponen_nilai_id: 'c2', nilai: 100 }),
          expect.objectContaining({ siswa_id: 's-1', komponen_nilai_id: 'c3', nilai: 100 }),
          expect.objectContaining({ siswa_id: 's-1', komponen_nilai_id: 'c4', nilai: 80 }),
          expect.objectContaining({ siswa_id: 's-1', komponen_nilai_id: 'c5', nilai: 90 }),
        ])
      );
      expect(nilaiAkhirInsertMock).toHaveBeenCalledWith([
        expect.objectContaining({
          siswa_id: 's-1',
          rata_rata: 70.3,
          nilai_akhir: 70.3,
        }),
      ]);
    });
  });

  it('uses wali kelas config (not admin config) and saves guru_id as wali kelas when admin edits another class', async () => {
    mockUser = { id: 'admin-1', email: 'admin@example.com' };
    mockIsAdmin = true;

    const adminDataByTable: Record<string, any[]> = {
      semester: [{ id: 'sem-1', tipe: 'ganjil', is_active: true, tahun_ajaran: { nama: '2026/2027' } }],
      kelas: [{ id: 'k-2', nama: '7B' }],
      mapel: [{ id: 'm-1', nama: 'Matematika' }],
      guru_mapel: [], // Kosong -> harus fallback ke guru_kelas (wali kelas)
      guru_kelas: [{ id: 'gk-2', guru_id: 'wali-2', kelas_id: 'k-2', semester_id: 'sem-1' }],
      konfigurasi_penilaian_guru: [
        {
          id: 'cfg-wali-2',
          guru_id: 'wali-2',
          semester_id: 'sem-1',
          mekanisme_input: 'tugas_toggle',
          mode_nilai_akhir: 'berbobot',
          bobot_tugas: 80,
          bobot_ujian: 20,
        },
      ],
      komponen_nilai: [
        { id: 'c1', mapel_id: 'm-1', guru_id: 'wali-2', semester_id: 'sem-1', nama: 'Tugas 1', urutan: 1 },
        { id: 'c2', mapel_id: 'm-1', guru_id: 'wali-2', semester_id: 'sem-1', nama: 'Tugas 2', urutan: 2 },
        { id: 'c3', mapel_id: 'm-1', guru_id: 'wali-2', semester_id: 'sem-1', nama: 'Tugas 3', urutan: 3 },
        { id: 'c4', mapel_id: 'm-1', guru_id: 'wali-2', semester_id: 'sem-1', nama: 'UTS', urutan: 4 },
        { id: 'c5', mapel_id: 'm-1', guru_id: 'wali-2', semester_id: 'sem-1', nama: 'UAS', urutan: 5 },
      ],
      siswa: [{ id: 's-2', nama: 'Siti', nis: '2002', nisn: '002', kelas_id: 'k-2', semester_id: 'sem-1' }],
      nilai: [],
      nilai_akhir: [],
    };

    const makeAdminChain = (table: string) => {
      let lastMode: 'select' | 'insert' | 'update' = 'select';
      const filters: { col: string; val: any }[] = [];
      const resolveRows = () =>
        (adminDataByTable[table] || []).filter((row) =>
          filters.every((f) => (f.col in row ? row[f.col] === f.val : true))
        );

      const chain: any = {
        select: jest.fn(() => {
          lastMode = 'select';
          return chain;
        }),
        eq: jest.fn((col: string, val: any) => {
          filters.push({ col, val });
          return chain;
        }),
        in: jest.fn(() => chain),
        is: jest.fn(() => chain),
        order: jest.fn(() => chain),
        limit: jest.fn(() => chain),
        single: jest.fn(() => Promise.resolve({ data: resolveRows()[0] || null, error: null })),
        insert: jest.fn((payload: any) => {
          lastMode = 'insert';
          if (table === 'nilai') return nilaiInsertMock(payload);
          if (table === 'nilai_akhir') return nilaiAkhirInsertMock(payload);
          return Promise.resolve({ error: null });
        }),
        update: jest.fn(() => {
          lastMode = 'update';
          return chain;
        }),
        then: (resolve: any, reject: any) => {
          if (lastMode === 'update') {
            return Promise.resolve({ error: null }).then(resolve, reject);
          }
          return Promise.resolve({ data: resolveRows(), error: null }).then(resolve, reject);
        },
      };
      return chain;
    };

    (createClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => makeAdminChain(table)),
    });

    render(<InputNilaiPage />);

    // Harus memuat konfigurasi milik wali-2 (bukan admin-1 yang kosong)
    expect(
      await screen.findByText(/Mode: Tugas Toggle \(1–3 default 100\)/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Komposisi: 80% Tugas \/ 20% UTS & UAS/i)
    ).toBeInTheDocument();

    // Tunggu tombol toggle Tugas 1 muncul lalu simpan
    const tugas1Buttons = await screen.findAllByRole('button', {
      name: /Tugas 1 Siti: Mengumpulkan \(100\)/i,
    });
    expect(tugas1Buttons.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Simpan Nilai/i }));

    await waitFor(() => {
      expect(nilaiAkhirInsertMock).toHaveBeenCalledWith([
        expect.objectContaining({
          siswa_id: 's-2',
          guru_id: 'wali-2',
          rata_rata: 80,
          nilai_akhir: 80,
        }),
      ]);
    });
  });
});
