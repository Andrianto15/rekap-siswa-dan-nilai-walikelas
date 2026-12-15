# Changelog 15-12-2026

## Versi 0.3.35
### Hotfix Keamanan Dependensi Next.js (16.4.3 -> 16.5.1)
- **Upgrade Framework (`package.json`, `package-lock.json`)**:
  - Memperbarui `next` dan `eslint-config-next` dari `16.4.3` ke `16.5.1` untuk menambal security advisory Next.js yang terdeteksi saat build.
- **Konfigurasi Next.js (`next.config.ts`)**:
  - Menambahkan `experimental.agentUpgrade: "security"` sambil mempertahankan konfigurasi `devIndicators: false`.
- **Testing & Dokumentasi**:
  - Memperbarui batas versi aman Next.js pada `tests/dependencies.test.ts` (`>= 16.5.1`).
  - Memperbarui `doc/PRD.md` Bagian 7 dan Bagian 9 agar selaras dengan versi `next@16.5.1`.
