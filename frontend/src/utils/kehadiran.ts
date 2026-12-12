import type { Participant } from '../types.ts';

// Helper tampilan kehadiran peserta per hari (data dihitung server: hariHadir, totalHari, minHadir, rincianKehadiran).

export type KehadiranStatus = 'penuh' | 'sebagian' | 'belum' | 'batal';

export const KEHADIRAN_STATUS_LABEL: Record<KehadiranStatus, string> = {
  penuh: 'Hadir Penuh',
  sebagian: 'Hadir Sebagian',
  belum: 'Belum Hadir',
  batal: 'Batal',
};

/** Teks "X/N"; "-" bila kegiatan belum punya tanggal. */
export const kehadiranText = (p: Pick<Participant, 'hariHadir' | 'totalHari'>): string => {
  const total = p.totalHari ?? 0;
  return total > 0 ? `${p.hariHadir ?? 0}/${total}` : '-';
};

export const kehadiranStatus = (p: Pick<Participant, 'statusKehadiran' | 'hariHadir' | 'totalHari'>): KehadiranStatus => {
  if (p.statusKehadiran === 'batal') return 'batal';
  const hadir = p.hariHadir ?? 0;
  const total = p.totalHari ?? 0;
  if (hadir <= 0) return 'belum';
  return total > 0 && hadir >= total ? 'penuh' : 'sebagian';
};

/** Peserta memenuhi batas minimal hadir (server mengisi statusKehadiran = 'hadir' bila terpenuhi). */
export const memenuhiBatasHadir = (p: Pick<Participant, 'statusKehadiran'>): boolean => p.statusKehadiran === 'hadir';

/** "08:12" -> "08.12" */
export const formatJamHadir = (jam?: string | null): string => (jam ? jam.replace(':', '.') : '');

export const formatTanggalSingkat = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

// Mencegah formula injection saat CSV dibuka di spreadsheet.
const csvSafe = (v: string) => (/^[=@\t\r]/.test(v) || /^[+-](?![\d\s().-]*$)/.test(v) ? `'${v}` : v);
export const csvCell = (v: unknown): string => `"${csvSafe(String(v ?? '')).replace(/"/g, '""')}"`;
