import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent } from '@testing-library/react';
import { getButtonClasses } from '@/components/ui/Button';
import GlobalError from '@/app/error';
import NotFound from '@/app/not-found';
import Loading from '@/app/loading';
import { ConfirmProvider, useConfirm } from '@/components/ui/ConfirmDialog';
import { BottomNav } from '@/components/layout/BottomNav';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';

jest.mock('@/hooks/useAuth');
jest.mock('@/hooks/useRole');
jest.mock('next/navigation', () => ({
  usePathname: jest.fn().mockReturnValue('/dashboard'),
}));

describe('Impeccable Audit P1 Remediation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      profile: { full_name: 'Guru P1', role: 'guru' },
      signOut: jest.fn(),
    });
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false });
  });

  it('DESIGN.md reflects Rekap Siswa & Nilai Wali Kelas instead of Andesa PDF Utility', () => {
    const designMd = fs.readFileSync(path.resolve(__dirname, '../../DESIGN.md'), 'utf-8');
    expect(designMd).toContain('Rekap Siswa & Nilai Wali Kelas');
    expect(designMd).not.toContain('Andesa PDF Utility');
    expect(designMd).not.toContain('Signature Pad');
  });

  it('globals.css defines @theme inline tokens, global :focus-visible, and dark scrollbar', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../../src/app/globals.css'), 'utf-8');
    expect(css).toContain('@theme inline');
    expect(css).toContain('--color-brand: var(--color-primary);');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('.dark ::-webkit-scrollbar-thumb');
  });

  it('getButtonClasses produces WCAG AA/AAA primary contrast and 44px touch target', () => {
    const classes = getButtonClasses({ variant: 'primary', size: 'sm' });
    expect(classes).toContain('bg-[#36648b]');
    expect(classes).toContain('dark:bg-[#6ba3ce]');
    expect(classes).toContain('dark:text-[#090d16]');
    expect(classes).toContain('min-h-[44px]');
  });

  it('NotFound renders accessible dark-mode surface and link without nested button', () => {
    const { container } = render(<NotFound />);
    const link = screen.getByRole('link', { name: /kembali ke dashboard/i });
    expect(link).toHaveAttribute('href', '/dashboard');
    expect(link.querySelector('button')).toBeNull();
    expect(container.firstChild).toHaveClass('dark:bg-[#090d16]');
  });

  it('GlobalError and Loading include dark mode styling', () => {
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { container: errContainer } = render(
      <GlobalError error={new Error('Tes error')} reset={jest.fn()} />
    );
    expect(errContainer.innerHTML).toContain('dark:bg-slate-900');
    expect(errContainer.innerHTML).toContain('dark:text-slate-100');
    errSpy.mockRestore();

    const { container: loadContainer } = render(<Loading />);
    expect(loadContainer.innerHTML).toContain('dark:bg-blue-950/60');
    expect(loadContainer.innerHTML).toContain('dark:text-slate-200');
  });

  it('ConfirmDialog icon badge supports dark mode', () => {
    function Trigger() {
      const confirm = useConfirm();
      return (
        <button type="button" onClick={() => void confirm('Hapus item?')}>
          Buka
        </button>
      );
    }

    render(
      <ConfirmProvider>
        <Trigger />
      </ConfirmProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buka' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.innerHTML).toContain('dark:bg-rose-950/60');
  });

  it('BottomNav drawer has dialog semantics, Escape close, focus restore, and 44px theme toggle', () => {
    render(<BottomNav />);

    const triggerBtn = screen.getByRole('button', { name: /menu lainnya/i });
    expect(triggerBtn).toHaveAttribute('aria-haspopup', 'dialog');
    expect(triggerBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(triggerBtn);

    const dialog = screen.getByRole('dialog', { name: /menu lainnya/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(triggerBtn).toHaveAttribute('aria-expanded', 'true');

    const themeBtn = screen.getByRole('button', { name: /mode terang/i });
    expect(themeBtn).toHaveClass('min-h-[44px]');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(triggerBtn);
  });
});
