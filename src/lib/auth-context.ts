'use client';

import { createContext, useContext } from 'react';
import type { User } from '@supabase/supabase-js';
import type { Profile } from '@/lib/types';

export interface AuthState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

export interface ActiveSemesterState {
  label: string | null;
  loading: boolean;
}

export const AuthContext = createContext<AuthState | null>(null);
export const ActiveSemesterContext = createContext<ActiveSemesterState | null>(null);

export function useSharedAuth(): AuthState | null {
  return useContext(AuthContext);
}

export function useSharedActiveSemester(): ActiveSemesterState | null {
  return useContext(ActiveSemesterContext);
}
