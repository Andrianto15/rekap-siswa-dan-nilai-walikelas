'use client';

import React, { useEffect, useState } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { BottomNav } from '@/components/layout/BottomNav';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { DashboardProvider } from '@/components/layout/DashboardContext';
import { cn } from '@/lib/utils';

const SIDEBAR_STORAGE_KEY = 'sidebar-collapsed';

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const [isCollapsed, setIsCollapsed] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === 'true') {
        setIsCollapsed(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const handleToggle = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  };

  return (
    <DashboardProvider>
      <div className="min-h-screen bg-[var(--bg-main)] dark:bg-[#090d16] text-[var(--text-main)] flex">
        {/* Desktop Sidebar */}
        <Sidebar isCollapsed={isCollapsed} onToggle={handleToggle} />

        {/* Main Content Area */}
        <div
          data-testid="dashboard-main-wrapper"
          className={cn(
            'flex-1 flex flex-col min-h-screen transition-[padding] duration-200',
            isCollapsed ? 'md:pl-20' : 'md:pl-64'
          )}
        >
          <Header />
          <main className="flex-1 p-4 md:p-8 pb-6 md:pb-8 max-w-7xl mx-auto w-full">
            {children}
          </main>
          <Footer />
        </div>

        {/* Mobile Bottom Navigation */}
        <BottomNav />
      </div>
    </DashboardProvider>
  );
}
