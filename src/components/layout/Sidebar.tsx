'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  CalendarCheck2,
  GraduationCap,
  CalendarDays,
  School,
  BookOpen,
  UserCheck,
  GitFork,
  Database,
  LogOut,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useRole } from '@/hooks/useRole';
import { useAuth } from '@/hooks/useAuth';

interface SidebarProps {
  isCollapsed?: boolean;
  onToggle?: () => void;
}

export function Sidebar({ isCollapsed = false, onToggle }: SidebarProps) {
  const pathname = usePathname();
  const { isAdmin } = useRole();
  const { signOut } = useAuth();

  const guruNavItems = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Data Siswa', href: '/siswa', icon: Users },
    { name: 'Kehadiran', href: '/kehadiran', icon: CalendarCheck2 },
    { name: 'Rekap Nilai', href: '/nilai', icon: GraduationCap },
  ];

  const adminNavItems = [
    { name: 'Tahun & Semester', href: '/admin/periode', icon: CalendarDays },
    { name: 'Kelola Kelas', href: '/admin/kelas', icon: School },
    { name: 'Mata Pelajaran', href: '/admin/mapel', icon: BookOpen },
    { name: 'Manajemen User', href: '/admin/users', icon: UserCheck },
    { name: 'Mapping Guru', href: '/admin/mapping', icon: GitFork },
    { name: 'Lihat Semua Data', href: '/admin/data', icon: Database },
  ];

  const renderNavLink = (
    item: { name: string; href: string; icon: React.ComponentType<{ className?: string }> },
    exactOnly = false
  ) => {
    const Icon = item.icon;
    const isActive =
      pathname === item.href || (!exactOnly && pathname.startsWith(item.href));

    return (
      <Link
        key={item.href}
        href={item.href}
        title={isCollapsed ? item.name : undefined}
        aria-label={item.name}
        className={cn(
          'flex items-center py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[44px]',
          isCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5',
          isActive
            ? 'bg-[#4682b4]/10 dark:bg-[#4682b4]/20 text-[#4682b4] dark:text-[#6ba3ce] font-semibold'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
        )}
      >
        <Icon
          className={cn(
            'w-5 h-5 shrink-0',
            isActive ? 'text-[#4682b4] dark:text-[#6ba3ce]' : 'text-slate-400 dark:text-slate-500'
          )}
        />
        {!isCollapsed && <span className="truncate">{item.name}</span>}
      </Link>
    );
  };

  return (
    <aside
      className={cn(
        'hidden md:flex md:flex-col md:fixed md:inset-y-0 z-30 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-[width] duration-200',
        isCollapsed ? 'md:w-20' : 'md:w-64'
      )}
    >
      {/* Brand Header */}
      <div
        className={cn(
          'flex items-center h-16 border-b border-slate-100 dark:border-slate-800',
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4 pl-6'
        )}
      >
        {!isCollapsed && (
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 shrink-0 rounded-lg bg-[#4682b4] flex items-center justify-center text-white shadow-xs font-bold text-lg">
              R
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
                Rekap Siswa
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate">
                Wali Kelas & Guru
              </p>
            </div>
          </div>
        )}

        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={isCollapsed ? 'Perluas menu samping' : 'Ciutkan menu samping'}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? 'Perluas menu' : 'Ciutkan menu'}
            className="flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#4682b4] dark:hover:text-[#6ba3ce] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-5 h-5" />
            ) : (
              <PanelLeftClose className="w-5 h-5" />
            )}
          </button>
        )}
      </div>

      {/* Nav List */}
      <div className={cn('flex-1 overflow-y-auto py-5 space-y-6', isCollapsed ? 'px-2' : 'px-4')}>
        <div>
          {!isCollapsed && (
            <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Menu Utama
            </p>
          )}
          <nav className="space-y-1">
            {guruNavItems.map((item) => renderNavLink(item, item.href === '/dashboard'))}
          </nav>
        </div>

        {isAdmin && (
          <div>
            {isCollapsed ? (
              <div className="border-t border-slate-100 dark:border-slate-800 my-2" />
            ) : (
              <div className="flex items-center gap-1.5 px-3 mb-2">
                <ShieldCheck className="w-3.5 h-3.5 text-[#4682b4] dark:text-[#6ba3ce]" />
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#4682b4] dark:text-[#6ba3ce]">
                  Administrator
                </p>
              </div>
            )}
            <nav className="space-y-1">
              {adminNavItems.map((item) => renderNavLink(item))}
            </nav>
          </div>
        )}
      </div>

      {/* Footer / Logout */}
      <div className={cn('border-t border-slate-100 dark:border-slate-800', isCollapsed ? 'p-2' : 'p-4')}>
        <button
          type="button"
          onClick={signOut}
          title="Keluar"
          aria-label="Keluar"
          className={cn(
            'flex items-center w-full py-2.5 rounded-lg text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer min-h-[44px]',
            isCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
          )}
        >
          <LogOut className="w-5 h-5 shrink-0" />
          {!isCollapsed && <span>Keluar</span>}
        </button>
      </div>
    </aside>
  );
}
