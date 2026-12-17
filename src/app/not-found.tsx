import React from 'react';
import Link from 'next/link';
import { FileQuestion, ArrowLeft } from 'lucide-react';
import { getButtonClasses } from '@/components/ui/Button';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[var(--bg-main)] dark:bg-[#090d16] flex items-center justify-center p-6 text-center">
      <div className="bg-white dark:bg-slate-900 p-8 md:p-10 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl shadow-slate-200/40 dark:shadow-none max-w-md w-full">
        <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-4">
          <FileQuestion className="w-8 h-8" />
        </div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Halaman Tidak Ditemukan</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
          Maaf, halaman yang Anda tuju tidak tersedia atau telah dipindahkan.
        </p>

        <div className="mt-6">
          <Link
            href="/dashboard"
            className={getButtonClasses({ variant: 'primary', size: 'md' })}
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Kembali ke Dashboard</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
