---
name: Rekap Siswa dan Nilai Walikelas
description: Sistem Informasi Rekap Kehadiran dan Penilaian Siswa untuk Wali Kelas dan Guru Mata Pelajaran
colors:
  primary: "#4682b4"
  primary-btn: "#36648b"
  primary-hover: "#2a5070"
  accent: "#0ea5e9"
  neutral-bg: "#f8fafc"
  neutral-surface: "#ffffff"
  neutral-border: "#e2e8f0"
  neutral-border-hover: "#cbd5e1"
  neutral-muted-hover: "#94a3b8"
  text-primary: "#0f172a"
  text-secondary: "#64748b"
  dark-bg: "#090d16"
  dark-surface: "#0f172a"
  dark-border: "#1e293b"
  dark-primary: "#6ba3ce"
  dark-primary-fg: "#090d16"
  dark-muted-thumb: "#334155"
  dark-muted-hover: "#475569"
  black: "#000000"
typography:
  display:
    fontFamily: "Public Sans, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "clamp(1.5rem, 4vw, 1.875rem)"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Public Sans, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Public Sans, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "normal"
  body:
    fontFamily: "Public Sans, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "Public Sans, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.02em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "normal"
  micro:
    fontFamily: "Public Sans, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "normal"
  nano:
    fontFamily: "Public Sans, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "0.625rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.02em"
rounded:
  xs: "4px"
  sm: "0.375rem"
  md: "0.5rem"
  lg: "0.75rem"
  xl: "1rem"
  2xl: "1.5rem"
  full: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.primary-btn}"
    textColor: "{colors.neutral-surface}"
    rounded: "{rounded.md}"
    padding: "0.5rem 1rem"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  card-tool:
    backgroundColor: "{colors.neutral-surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.xl}"
    padding: "1.5rem"
---

# Design System: Rekap Siswa & Nilai Wali Kelas

## Overview

**Surface Mode: Operate** — Portal digital sekolah berbasis Next.js dan Supabase untuk Wali Kelas, Guru Mata Pelajaran, dan Administrator. Fokus desain adalah kejelasan pemindaian data siswa, kecepatan input presensi dan nilai, serta kenyamanan kerja lintas perangkat seluler maupun desktop.

**Key Characteristics:**

- **Mobile-first ergonomics:** Minimum target sentuh `44x44px` (`min-h-[44px] min-w-[44px]`), navigasi bawah tetap (`BottomNav`) dengan safe-area inset pada layar `<md`, serta kartu responsif untuk tabel lebar.
- **Semantic token architecture:** CSS custom properties pada `:root` dan `.dark` dipetakan ke utilitas Tailwind v4 melalui `@theme inline` (`--color-brand`, `--color-surface`, `--color-canvas`, `--color-border-subtle`, `--color-ink`, `--color-ink-muted`).
- **WCAG 2.1 AA contrast & keyboard parity:** Kontras teks minimal `4.5:1`, indikator `:focus-visible` global, dan navigasi keyboard penuh termasuk roving `tabIndex` pada matriks presensi bulanan.

## Colors

### Brand & Accent

- **Steel Blue Brand (`--color-primary`)**: `#4682b4` (dark: `#6ba3ce`) — ikon aktif, badge info, indikator fokus, dan aksen utama.
- **Primary Button Fill**: `#36648b` dengan teks `#ffffff` (rasio kontras `6.13:1` AA), hover `#2a5070`. Mode gelap: `#6ba3ce` dengan teks `#090d16` (rasio kontras `7.18:1` AAA), hover `#85b6db`.
- **Sky Accent (`--color-accent`)**: `#0ea5e9` (dark: `#38bdf8`) — progres, sorotan sekunder, dan status interaktif.

### Neutral Surfaces

- **Canvas (`--bg-main`)**: `#f8fafc` / dark: `#090d16`
- **Card Surface (`--bg-card`)**: `#ffffff` / dark: `#0f172a`
- **Hairline Border (`--border-card`)**: `#e2e8f0` / dark: `#1e293b`
- **Text Main (`--text-main`)**: `#0f172a` / dark: `#f8fafc`
- **Text Muted (`--text-muted`)**: `#64748b` / dark: `#94a3b8`

### Attendance Status Palette

- **Hadir (`H`)**: Emerald (`emerald-100` / `emerald-800`, dark: `emerald-950/50` / `emerald-300`)
- **Sakit (`S`)**: Amber (`amber-100` / `amber-800`, dark: `amber-950/50` / `amber-300`)
- **Izin (`I`)**: Sky (`sky-100` / `sky-800`, dark: `sky-950/50` / `sky-300`)
- **Alpa (`A`)**: Rose (`rose-100` / `rose-800`, dark: `rose-950/50` / `rose-300`)
- **Dispen (`D`)**: Teal (`teal-100` / `teal-800`, dark: `teal-950/50` / `teal-300`)

## Typography

- **Primary Sans (`--font-sans`)**: `Public Sans` — keterbacaan tinggi pada tabel nama, NIS/NISN, dan formulir.
- **Monospace (`--font-mono`)**: `JetBrains Mono` — NIS, NISN, nilai numerik tabular (`tabular-nums`), dan tag versi.

## Layout & Elevation

- **Mobile (`<768px`)**: `BottomNav` fixed di bawah + drawer modal `role="dialog"` untuk menu admin, tema, dan keluar akun; daftar kartu untuk input presensi/nilai.
- **Desktop (`>=768px`)**: `Sidebar` dapat diciutkan (`md:w-64` / `md:w-20` tersimpan di `localStorage`) + `Header` sticky (`h-16`) + kontainer utama `max-w-7xl`.
- **Shadows**: `--shadow-card-rest`, `--shadow-card-hover`, dan `--shadow-modal` untuk dialog/modal.

## Components & Accessibility

- **Buttons & Links (`Button.tsx`)**: Gunakan `getButtonClasses(...)` bila `<Link>` harus tampil sebagai tombol (hindari `<Link><Button>` bersarang).
- **Forms (`Input.tsx`, `Select.tsx`)**: `min-h-[44px]`, label eksplisit (`htmlFor` atau `aria-label`), `aria-invalid`, dan `aria-describedby`.
- **Dialogs (`Modal.tsx`, `ConfirmDialog.tsx`, `BottomNav.tsx`)**: `role="dialog"` / `role="alertdialog"`, `aria-modal="true"`, trap fokus `Tab`/`Shift+Tab`, tutup dengan `Escape`, dan pemulihan fokus ke pemicu.
- **Motion**: Hormati `@media (prefers-reduced-motion: reduce)` dengan mereduksi durasi transisi dan menonaktifkan animasi berulang.
