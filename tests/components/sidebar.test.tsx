import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Sidebar } from '@/components/layout/Sidebar';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole';

jest.mock('@/hooks/useAuth');
jest.mock('@/hooks/useRole');
jest.mock('next/navigation', () => ({
  usePathname: jest.fn().mockReturnValue('/dashboard'),
}));
jest.mock('@/components/layout/Header', () => ({
  Header: () => <div data-testid="header" />,
}));
jest.mock('@/components/layout/Footer', () => ({
  Footer: () => <div data-testid="footer" />,
}));
jest.mock('@/components/layout/BottomNav', () => ({
  BottomNav: () => <div data-testid="bottom-nav" />,
}));

describe('Sidebar component', () => {
  const mockSignOut = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      signOut: mockSignOut,
    });
    (useRole as jest.Mock).mockReturnValue({
      isAdmin: false,
    });
  });

  it('renders brand header and teacher navigation items', () => {
    render(<Sidebar />);

    expect(screen.getByText('Rekap Siswa')).toBeInTheDocument();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Data Siswa')).toBeInTheDocument();
    expect(screen.getByText('Kehadiran')).toBeInTheDocument();
    expect(screen.getByText('Rekap Nilai')).toBeInTheDocument();
  });

  it('renders admin items when user is admin', () => {
    (useRole as jest.Mock).mockReturnValue({
      isAdmin: true,
    });

    render(<Sidebar />);

    expect(screen.getByText('Administrator')).toBeInTheDocument();
    expect(screen.getByText('Tahun & Semester')).toBeInTheDocument();
    expect(screen.getByText('Kelola Kelas')).toBeInTheDocument();
    expect(screen.getByText('Manajemen User')).toBeInTheDocument();
  });

  it('renders logout button and calls signOut on click', () => {
    render(<Sidebar />);

    const logoutBtn = screen.getByRole('button', { name: /keluar/i });
    expect(logoutBtn).toBeInTheDocument();

    fireEvent.click(logoutBtn);
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('hides labels and applies compact width when collapsed', () => {
    const onToggle = jest.fn();
    const { container } = render(<Sidebar isCollapsed={true} onToggle={onToggle} />);

    const aside = container.querySelector('aside');
    expect(aside).toHaveClass('md:w-20');
    expect(aside).not.toHaveClass('md:w-64');
    expect(screen.queryByText('Rekap Siswa')).not.toBeInTheDocument();
    expect(screen.queryByText('Menu Utama')).not.toBeInTheDocument();
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('title', 'Dashboard');

    const toggleBtn = screen.getByRole('button', { name: /perluas menu/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});

describe('DashboardShell component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    (useAuth as jest.Mock).mockReturnValue({ signOut: jest.fn() });
    (useRole as jest.Mock).mockReturnValue({ isAdmin: false });
  });

  it('toggles sidebar collapse state and persists to localStorage', () => {
    const { container } = render(
      <DashboardShell>
        <div>Konten</div>
      </DashboardShell>
    );

    const mainWrapper = container.querySelector('[data-testid="dashboard-main-wrapper"]');
    expect(mainWrapper).toHaveClass('md:pl-64');

    const collapseBtn = screen.getByRole('button', { name: /ciutkan menu/i });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(collapseBtn);

    expect(mainWrapper).toHaveClass('md:pl-20');
    expect(localStorage.getItem('sidebar-collapsed')).toBe('true');
    expect(screen.getByRole('button', { name: /perluas menu/i })).toHaveAttribute('aria-expanded', 'false');
  });

  it('restores collapsed state from localStorage on mount', () => {
    localStorage.setItem('sidebar-collapsed', 'true');

    const { container } = render(
      <DashboardShell>
        <div>Konten</div>
      </DashboardShell>
    );

    const mainWrapper = container.querySelector('[data-testid="dashboard-main-wrapper"]');
    expect(mainWrapper).toHaveClass('md:pl-20');
    expect(screen.getByRole('button', { name: /perluas menu/i })).toBeInTheDocument();
  });
});
