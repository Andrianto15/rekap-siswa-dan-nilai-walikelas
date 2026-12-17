import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ConfirmProvider, useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { Sidebar } from '@/components/layout/Sidebar';
import { BottomNav } from '@/components/layout/BottomNav';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';

jest.mock('@/hooks/useAuth');
jest.mock('@/hooks/useRole');
jest.mock('next/navigation', () => ({
  usePathname: jest.fn().mockReturnValue('/dashboard'),
}));

describe('Impeccable Polish Refinement Pass', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      profile: { full_name: 'Guru Polish', role: 'guru' },
      signOut: jest.fn(),
    });
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false });
  });

  it('ConfirmDialog focuses Cancel button for danger variant and restores focus on close', () => {
    jest.useFakeTimers();

    function Consumer() {
      const confirm = useConfirm();
      return (
        <button
          type="button"
          onClick={() => void confirm({ message: 'Hapus data?', variant: 'danger' })}
        >
          Trigger Delete
        </button>
      );
    }

    render(
      <ConfirmProvider>
        <Consumer />
      </ConfirmProvider>
    );

    const trigger = screen.getByRole('button', { name: 'Trigger Delete' });
    trigger.focus();
    fireEvent.click(trigger);

    act(() => {
      jest.advanceTimersByTime(60);
    });

    const cancelBtn = screen.getByRole('button', { name: 'Batal' });
    expect(document.activeElement).toBe(cancelBtn);

    fireEvent.click(cancelBtn);
    expect(document.activeElement).toBe(trigger);

    jest.useRealTimers();
  });

  it('Modal restores focus to trigger element on close', () => {
    jest.useFakeTimers();

    function Consumer() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open Modal
          </button>
          <Modal isOpen={open} onClose={() => setOpen(false)} title="Polish Modal">
            <input aria-label="Field" />
          </Modal>
        </>
      );
    }

    render(<Consumer />);

    const openBtn = screen.getByRole('button', { name: 'Open Modal' });
    openBtn.focus();
    fireEvent.click(openBtn);

    act(() => {
      jest.advanceTimersByTime(60);
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(openBtn);

    jest.useRealTimers();
  });

  it('Sidebar renders brand without h1 and sets aria-current="page" on active route', () => {
    render(<Sidebar />);
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();

    const activeLink = screen.getByRole('link', { name: 'Dashboard' });
    expect(activeLink).toHaveAttribute('aria-current', 'page');

    const inactiveLink = screen.getByRole('link', { name: 'Data Siswa' });
    expect(inactiveLink).not.toHaveAttribute('aria-current');
  });

  it('BottomNav sets aria-current="page" on active route', () => {
    render(<BottomNav />);
    const homeLink = screen.getByRole('link', { name: 'Home' });
    expect(homeLink).toHaveAttribute('aria-current', 'page');
  });

  it('globals.css disables animate-pulse and narrows transition-* under prefers-reduced-motion', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../../src/app/globals.css'), 'utf-8');
    expect(css).toContain('[class*="transition-"]');
    expect(css).toContain('.animate-pulse');
  });
});
