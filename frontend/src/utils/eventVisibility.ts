import type { TrainingProposal } from '../types.ts';

/**
 * Event publik: mode public tetap mengikuti aturan lama (tidak memakai tautan undangan).
 * Event terbatas/private baru boleh muncul sebagai arsip setelah tanggal berakhirnya lewat.
 * Perbandingan memakai YYYY-MM-DD agar tidak terpengaruh zona waktu browser.
 */
const getYMD = (value: unknown): string => {
  const match = String(value ?? '').trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] || '';
};

const getEndDate = (event: TrainingProposal): string => {
  const explicitEnd = getYMD(event.tanggalBerakhirKegiatan);
  if (explicitEnd) return explicitEnd;

  // Kompatibilitas event lama yang belum memiliki tanggal berakhir tersimpan.
  const start = getYMD(event.tanggalKegiatan);
  const duration = String(event.durasiProgram ?? '').trim().match(/^(\d+)\s*(jam|hari|minggu|bulan)$/i);
  if (!start || !duration) return '';

  const count = Math.max(1, Number(duration[1]));
  const unit = duration[2].toLowerCase();
  const date = new Date(`${start}T12:00:00`);
  if (unit === 'hari') date.setDate(date.getDate() + count - 1);
  else if (unit === 'minggu') date.setDate(date.getDate() + count * 7 - 1);
  else if (unit === 'bulan') {
    date.setMonth(date.getMonth() + count);
    date.setDate(date.getDate() - 1);
  }
  // Durasi jam berarti event berakhir pada hari yang sama.
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const isEventVisibleToPublic = (event: TrainingProposal, today = new Date()): boolean => {
  const isPrivate = String(event.publishMode ?? '').toLowerCase() === 'private';
  if (!isPrivate) return !event.invitationToken;

  const endDate = getEndDate(event);
  if (!endDate) return false;

  const todayYMD = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  // Baru tampil sehari setelah tanggal berakhir terlewati.
  return todayYMD > endDate;
};

export const isEventFinished = (event: TrainingProposal, today = new Date()): boolean => {
  const endDate = getEndDate(event);
  if (!endDate) return false;
  const todayYMD = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return todayYMD > endDate;
};

const toYMD = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const dayNumber = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
};

/**
 * Urutan katalog berdasarkan tanggal (tanggal, bulan, tahun):
 * 1) kegiatan yang sedang berlangsung / akan datang di atas, dari tanggal terdekat
 *    (mis. Januari sebelum Februari);
 * 2) kegiatan yang sudah lewat di bawah, dari tanggal terbaru ke terlama
 *    (mis. 26 Nov 2025 di atas 25 Nov 2025, sehingga tanggal paling lama berada paling bawah);
 * 3) kegiatan tanpa tanggal valid paling bawah.
 */
export const compareByDateProximity = (
  a: { start?: unknown; end?: unknown },
  b: { start?: unknown; end?: unknown },
  today = new Date(),
): number => {
  const t = dayNumber(toYMD(today));
  const rank = (x: { start?: unknown; end?: unknown }) => {
    const start = getYMD(x.start);
    const end = getYMD(x.end) || start;
    if (!start) return { group: 2, start: 0, end: 0 };
    return { group: dayNumber(end) < t ? 1 : 0, start: dayNumber(start), end: dayNumber(end) };
  };
  const ra = rank(a);
  const rb = rank(b);
  if (ra.group !== rb.group) return ra.group - rb.group;
  if (ra.group === 1) return rb.start - ra.start || rb.end - ra.end; // sudah lewat: terbaru dulu
  return ra.start - rb.start || ra.end - rb.end; // berlangsung/akan datang: terdekat dulu
};

export const compareEventsByDate = (a: TrainingProposal, b: TrainingProposal, today = new Date()): number =>
  compareByDateProximity(
    { start: a.tanggalKegiatan, end: getEndDate(a) },
    { start: b.tanggalKegiatan, end: getEndDate(b) },
    today,
  );
