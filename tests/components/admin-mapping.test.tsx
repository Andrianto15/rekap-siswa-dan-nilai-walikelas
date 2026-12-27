/* eslint-disable @typescript-eslint/no-explicit-any */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MappingAdminPage from '@/app/(dashboard)/admin/mapping/page';
import { createClient } from '@/lib/supabase/client';

jest.mock('@/lib/supabase/client');
jest.mock('@/components/ui/Toast', () => ({
  useToast: () => ({
    success: jest.fn(),
    error: jest.fn(),
  }),
}));
jest.mock('@/components/ui/ConfirmDialog', () => ({
  useConfirm: () => jest.fn().mockResolvedValue(true),
}));

describe('MappingAdminPage multi-class guru_mapel assignment', () => {
  let mockInsert: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockInsert = jest.fn().mockResolvedValue({ error: null });

    const createChain = (resolved: any) => {
      const chain: any = {
        select: jest.fn(() => chain),
        eq: jest.fn(() => chain),
        in: jest.fn(() => chain),
        is: jest.fn(() => chain),
        order: jest.fn(() => chain),
        limit: jest.fn(() => Promise.resolve(resolved)),
        insert: mockInsert,
        update: jest.fn(() => chain),
        then: (resolve: any, reject: any) => Promise.resolve(resolved).then(resolve, reject),
      };
      return chain;
    };

    const mockSupabase = {
      from: jest.fn((table: string) => {
        if (table === 'semester') {
          return createChain({
            data: [{ id: 'sem-1', tipe: 'ganjil', is_active: true, tahun_ajaran: { nama: '2026/2027' } }],
            error: null,
          });
        }
        if (table === 'profiles') {
          return createChain({
            data: [{ id: 'g-1', full_name: 'Pak Budi', role: 'guru' }],
            error: null,
          });
        }
        if (table === 'kelas') {
          return createChain({
            data: [
              { id: 'k-1', nama: '7A' },
              { id: 'k-2', nama: '7B' },
              { id: 'k-3', nama: '8A' },
            ],
            error: null,
          });
        }
        if (table === 'mapel') {
          return createChain({
            data: [{ id: 'm-1', nama: 'Matematika' }],
            error: null,
          });
        }
        if (table === 'guru_kelas') {
          return createChain({ data: [], error: null });
        }
        if (table === 'guru_mapel') {
          return createChain({ data: [], error: null });
        }
        return createChain({ data: [], error: null });
      }),
    };

    (createClient as jest.Mock).mockReturnValue(mockSupabase);
  });

  it('allows checking multiple classes and inserts all selected classes in one submit', async () => {
    render(<MappingAdminPage />);

    const mapelTab = await screen.findByRole('tab', { name: /Guru Mata Pelajaran/i });
    fireEvent.click(mapelTab);

    const addBtn = await screen.findByRole('button', { name: /Tugaskan Guru Mapel/i });
    fireEvent.click(addBtn);

    const guruSelect = await screen.findByLabelText(/Pilih Guru/i);
    fireEvent.change(guruSelect, { target: { value: 'g-1' } });

    const mapelSelect = screen.getByLabelText(/Pilih Mata Pelajaran/i);
    fireEvent.change(mapelSelect, { target: { value: 'm-1' } });

    const checkbox7A = screen.getByLabelText('7A');
    const checkbox7B = screen.getByLabelText('7B');
    fireEvent.click(checkbox7A);
    fireEvent.click(checkbox7B);

    expect(screen.getByText(/Pilih Kelas \(2 dipilih\)/i)).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: /^Tugaskan$/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith([
        expect.objectContaining({
          guru_id: 'g-1',
          mapel_id: 'm-1',
          kelas_id: 'k-1',
          semester_id: 'sem-1',
        }),
        expect.objectContaining({
          guru_id: 'g-1',
          mapel_id: 'm-1',
          kelas_id: 'k-2',
          semester_id: 'sem-1',
        }),
      ]);
    });
  });

  it('supports Pilih Semua and Batal Semua toggle for classes', async () => {
    render(<MappingAdminPage />);

    fireEvent.click(await screen.findByRole('tab', { name: /Guru Mata Pelajaran/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Tugaskan Guru Mapel/i }));

    const selectAllBtn = await screen.findByRole('button', { name: /Pilih Semua/i });
    fireEvent.click(selectAllBtn);
    expect(screen.getByText(/Pilih Kelas \(3 dipilih\)/i)).toBeInTheDocument();

    const unselectAllBtn = screen.getByRole('button', { name: /Batal Semua/i });
    fireEvent.click(unselectAllBtn);
    expect(screen.getByText(/Pilih Kelas \(0 dipilih\)/i)).toBeInTheDocument();
  });

  it('opens Mekanisme Penilaian tab and saves tugas_toggle + berbobot config for a guru', async () => {
    render(<MappingAdminPage />);

    const penilaianTab = await screen.findByRole('tab', { name: /Mekanisme Penilaian/i });
    fireEvent.click(penilaianTab);

    const configButtons = await screen.findAllByRole('button', {
      name: /Atur mekanisme penilaian Pak Budi/i,
    });
    fireEvent.click(configButtons[0]);

    const mekanismeSelect = await screen.findByLabelText(/Mekanisme Input Nilai/i);
    fireEvent.change(mekanismeSelect, { target: { value: 'tugas_toggle' } });

    const modeSelect = screen.getByLabelText(/Komposisi Nilai Akhir/i);
    fireEvent.change(modeSelect, { target: { value: 'berbobot' } });

    const bobotTugasInput = screen.getByLabelText(/Bobot Tugas \(%\)/i);
    fireEvent.change(bobotTugasInput, { target: { value: '75' } });
    expect(screen.getByLabelText(/Bobot UTS & UAS \(%\)/i)).toHaveValue(25);

    fireEvent.click(screen.getByRole('button', { name: /Simpan Konfigurasi/i }));

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          guru_id: 'g-1',
          semester_id: 'sem-1',
          mekanisme_input: 'tugas_toggle',
          mode_nilai_akhir: 'berbobot',
          bobot_tugas: 75,
          bobot_ujian: 25,
        })
      );
    });
  });
});
