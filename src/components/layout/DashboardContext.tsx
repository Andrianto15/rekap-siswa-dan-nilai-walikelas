'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { ActiveSemesterContext, AuthContext } from '@/lib/auth-context';

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const [semesterState, setSemesterState] = useState<{ label: string | null; loading: boolean }>({
    label: null,
    loading: true,
  });

  useEffect(() => {
    let isMounted = true;
    const supabase = createClient();

    if (!supabase || typeof supabase.from !== 'function') {
      setSemesterState({ label: 'Belum Diatur', loading: false });
      return;
    }

    async function fetchActiveSemester() {
      try {
        const { data, error } = await supabase
          .from('semester')
          .select('tipe, tahun_ajaran(nama)')
          .eq('is_active', true)
          .is('deleted_at', null)
          .single();

        if (!isMounted) return;

        if (error || !data) {
          setSemesterState({ label: 'Belum Diatur', loading: false });
        } else {
          const tipe = data.tipe
            ? data.tipe.charAt(0).toUpperCase() + data.tipe.slice(1).toLowerCase()
            : '';
          const tahun = (data.tahun_ajaran as { nama?: string } | null)?.nama || '';
          setSemesterState({
            label: [tipe, tahun].filter(Boolean).join(' ') || 'Belum Diatur',
            loading: false,
          });
        }
      } catch {
        if (isMounted) setSemesterState({ label: 'Belum Diatur', loading: false });
      }
    }

    fetchActiveSemester();

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <AuthContext.Provider value={auth}>
      <ActiveSemesterContext.Provider value={semesterState}>
        {children}
      </ActiveSemesterContext.Provider>
    </AuthContext.Provider>
  );
}
