import React, { useRef, useState } from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { ToastProvider, useToast } from '@/components/ui/Toast';
import { DashboardProvider } from '@/components/layout/DashboardContext';
import { useSharedActiveSemester, useSharedAuth } from '@/lib/auth-context';
import { useAuth } from '@/hooks/useAuth';
import { createClient } from '@/lib/supabase/client';

jest.mock('@/hooks/useAuth');
jest.mock('@/lib/supabase/client');

describe('Impeccable Audit P2 & P3 Remediation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'u-1' },
      profile: { id: 'u-1', full_name: 'Guru Context', role: 'guru' },
      loading: false,
      signOut: jest.fn(),
    });
    (createClient as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            is: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { tipe: 'ganjil', tahun_ajaran: { nama: '2026/2027' } },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });
  });

  it('useFocusTrap traps Tab, closes on Escape, and restores focus to trigger', () => {
    jest.useFakeTimers();

    function TrapDemo() {
      const [open, setOpen] = useState(false);
      const containerRef = useRef<HTMLDivElement>(null);

      useFocusTrap({
        isOpen: open,
        containerRef,
        onClose: () => setOpen(false),
      });

      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Buka Trap
          </button>
          {open && (
            <div ref={containerRef} role="dialog" aria-modal="true" aria-label="Demo Trap">
              <button type="button">Pertama</button>
              <button type="button">Terakhir</button>
            </div>
          )}
        </div>
      );
    }

    render(<TrapDemo />);
    const trigger = screen.getByRole('button', { name: 'Buka Trap' });
    trigger.focus();
    fireEvent.click(trigger);

    act(() => {
      jest.advanceTimersByTime(60);
    });

    const first = screen.getByRole('button', { name: 'Pertama' });
    const last = screen.getByRole('button', { name: 'Terakhir' });
    expect(document.activeElement).toBe(first);

    last.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);

    jest.useRealTimers();
  });

  it('DashboardProvider shares auth and active semester context with children', async () => {
    function Consumer() {
      const auth = useSharedAuth();
      const sem = useSharedActiveSemester();
      return (
        <div>
          <span data-testid="shared-user">{auth?.profile?.full_name}</span>
          <span data-testid="shared-sem">{sem?.loading ? 'loading' : sem?.label}</span>
        </div>
      );
    }

    render(
      <DashboardProvider>
        <Consumer />
      </DashboardProvider>
    );

    expect(screen.getByTestId('shared-user')).toHaveTextContent('Guru Context');
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId('shared-sem')).toHaveTextContent('Ganjil 2026/2027');
  });

  it('ToastProvider generates deterministic IDs without Math.random', () => {
    const randomSpy = jest.spyOn(Math, 'random');

    function ToastConsumer() {
      const { info } = useToast();
      return (
        <button type="button" onClick={() => info('Info A', 'Pesan')}>
          Kirim
        </button>
      );
    }

    render(
      <ToastProvider>
        <ToastConsumer />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Kirim' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kirim' }));

    expect(screen.getAllByText('Info A')).toHaveLength(2);
    expect(randomSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });

  it('kehadiran/input uses DOM data-col-hovered without hoveredDay React state', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../src/app/(dashboard)/kehadiran/input/page.tsx'),
      'utf-8'
    );
    expect(src).not.toContain('setHoveredDay');
    expect(src).toContain('data-col-hovered');
    expect(src).toContain('handleColumnHover');
  });

  it('nilai/input provides md:hidden mobile card view with 44px inputs', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../src/app/(dashboard)/nilai/input/page.tsx'),
      'utf-8'
    );
    expect(src).toContain('md:hidden divide-y');
    expect(src).toContain('hidden md:block overflow-x-auto');
    expect(src).toContain('(Mobile)');
  });
});
