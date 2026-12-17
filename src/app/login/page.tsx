'use client';

import React, { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Lock, Mail, School, ShieldAlert } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { sanitizeRedirectPath } from '@/lib/utils';

import packageJson from '../../../package.json';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = sanitizeRedirectPath(searchParams.get('redirect'));
  const errorParam = searchParams.get('error');

  const { error: toastError, success: toastSuccess } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        toastError('Gagal Masuk', error.message || 'Email atau kata sandi tidak valid');
        setLoading(false);
        return;
      }

      if (data.user) {
        // Fetch active profile; soft-deleted accounts have deleted_at != null so single() returns null.
        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', data.user.id)
          .is('deleted_at', null)
          .single();

        if (!profile) {
          await supabase.auth.signOut();
          toastError('Akun Tidak Aktif', 'Akun Anda telah dinonaktifkan. Hubungi administrator.');
          setLoading(false);
          return;
        }

        toastSuccess('Berhasil Masuk', 'Selamat datang kembali!');

        router.push(redirectUrl !== '/login' ? redirectUrl : '/dashboard');
        router.refresh();
      }
    } catch (err: unknown) {
      toastError('Terjadi Kesalahan', (err as Error).message || 'Gagal terhubung ke server');
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-8 border border-slate-200 dark:border-slate-800 shadow-xl shadow-slate-200/50 dark:shadow-none">
      <div className="text-center mb-8">
        <div className="w-14 h-14 rounded-2xl bg-[#4682b4] text-white mx-auto flex items-center justify-center shadow-lg shadow-[#4682b4]/30 mb-4">
          <School className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Rekap Siswa & Nilai</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Masuk dengan akun guru atau administrator
        </p>
      </div>

      {errorParam && (
        <div className="mb-5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center gap-2.5 text-amber-800 dark:text-amber-200 text-xs">
          <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>Sesi login telah berakhir atau gagal. Silakan masuk kembali.</span>
        </div>
      )}

      <form onSubmit={handleLogin} className="space-y-4">
        <Input
          label="Email"
          type="email"
          placeholder="nama@sekolah.sch.id"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
          leftIcon={<Mail className="w-4 h-4" />}
        />

        <Input
          label="Kata Sandi"
          type="password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="current-password"
          leftIcon={<Lock className="w-4 h-4" />}
        />

        <div className="pt-2">
          <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={loading}>
            Masuk ke Aplikasi
          </Button>
        </div>
      </form>

      <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 text-center space-y-1.5">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Sistem Informasi Rekap Wali Kelas &amp; Guru Mapel
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          v{packageJson.version} &bull; &copy; 2026 - {new Date().getFullYear()}
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-main)] dark:bg-[#090d16] text-[var(--text-main)] flex items-center justify-center p-4">
      <Suspense fallback={<div className="text-slate-400 text-sm">Memuat form login...</div>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
