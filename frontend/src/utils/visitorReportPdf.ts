// Pembuat PDF "Laporan Pengunjung Website" (desain mengikuti template Laporan Qur'an Inklusif Indonesia).
// Grafik tren digambar langsung di PDF (vektor), jadi tajam dan tidak bergantung pada tampilan layar.

export interface VisitorReportData {
  range: { start: string; end: string; granularity: 'hour' | 'day' | 'month'; label: string };
  cards: { online: number; totalVisitors: number; newVisitors: number; returningVisitors: number; pageViews: number; sessions: number };
  series: { key: string; label: string; views: number; visitors: number }[];
  topPages: { path: string; page: string; views: number; visitors: number }[];
  devices: { device: string; visitors: number }[];
  generatedAtWib: string;
  visitors: {
    code: string; device: string; browser: string; isNew: boolean; sessions: number; pageViews: number; durationSec: number;
    firstActivityAt: string | null; lastActivityAt: string | null;
  }[];
  visitorsTotal: number;
  visitorsShown: number;
}

export type VisitorReportMode = 'day' | 'week' | 'month' | 'year' | 'range';

const MODE_LABEL: Record<VisitorReportMode, string> = {
  day: 'Harian', week: 'Mingguan', month: 'Bulanan', year: 'Tahunan', range: 'Rentang Tanggal',
};

const nf = new Intl.NumberFormat('id-ID');
const fmt = (n: number) => nf.format(Math.round(Number(n) || 0));

// Font bawaan PDF tidak memuat tanda baca khusus; ganti agar tidak menjadi karakter rusak.
const clean = (t: unknown) => String(t ?? '').replace(/[\u2013\u2014]/g, '-').replace(/\u00b7/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');

const fmtDur = (sec: number) => {
  const t = Math.max(0, Math.round(Number(sec) || 0));
  if (t < 60) return `${t} dtk`;
  const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const d = t % 60;
  if (h > 0) return `${h} j ${m} mnt`;
  return d > 0 ? `${m} mnt ${d} dtk` : `${m} mnt`;
};

const dateTimeId = (s?: string | null) => {
  if (!s) return '-';
  const t = String(s).replace('T', ' ');
  return `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)} ${t.slice(11, 16)}`;
};

const R = (content: string) => ({ content, styles: { halign: 'right' as const } });

const DAY_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTH_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
// Label lengkap untuk tabel: jam "08:00", hari "Kamis, 10 Desember 2026", bulan "Desember 2026".
const fullBucketLabel = (key: string, label: string, gran: 'hour' | 'day' | 'month') => {
  if (gran === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(key)) {
    const d = new Date(`${key}T00:00:00Z`);
    return `${DAY_ID[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTH_ID[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }
  if (gran === 'month' && /^\d{4}-\d{2}$/.test(key)) return `${MONTH_ID[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
  return label;
};

export const visitorReportFileName = (mode: VisitorReportMode, range: { start: string; end: string }, filter: { date: string; week: string; month: string; year: string }) => {
  const slug = mode === 'day' ? filter.date
    : mode === 'week' ? filter.week
    : mode === 'month' ? filter.month
    : mode === 'year' ? filter.year
    : `${range.start}_sd_${range.end}`;
  return `statistik-pengunjung-website_${mode}_${slug}.pdf`;
};

interface BuildOptions {
  mode: VisitorReportMode;
  logoDataUrl?: string | null;
}

export async function buildVisitorReportPdf(data: VisitorReportData, opts: BuildOptions) {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);

  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 14;
  const contentW = pageW - M * 2;
  // Template: teks Times New Roman, tabel putih dengan garis hitam, grafik biru tua + hijau.
  const PRIMARY: [number, number, number] = [0, 90, 113];
  const GREEN: [number, number, number] = [16, 185, 129];
  const GREY: [number, number, number] = [90, 90, 90];
  const DARK: [number, number, number] = [30, 41, 59];
  const BLACK: [number, number, number] = [0, 0, 0];
  const FONT = 'times';

  let y = M;
  const ensureSpace = (need: number) => {
    if (y + need > pageH - 16) { doc.addPage(); y = M; }
  };
  const sectionTitle = (text: string) => {
    ensureSpace(14);
    doc.setFont(FONT, 'bold'); doc.setFontSize(12.5); doc.setTextColor(...BLACK);
    doc.text(clean(text), M, y);
    doc.setDrawColor(...BLACK); doc.setLineWidth(0.25); doc.line(M, y + 2.6, M + contentW, y + 2.6);
    y += 8;
  };
  const afterTable = () => { y = ((doc as any).lastAutoTable?.finalY ?? y) + 8; };
  const tableBase = {
    margin: { left: M, right: M, bottom: 16 },
    theme: 'plain' as const,
    styles: { font: FONT, fontSize: 9, cellPadding: 1.6, textColor: DARK, lineColor: BLACK, lineWidth: 0.2, fillColor: [255, 255, 255] as [number, number, number] },
    headStyles: { fillColor: [255, 255, 255] as [number, number, number], textColor: BLACK, fontStyle: 'bold' as const },
  };

  // ---------- Kop ----------
  let textX = M;
  if (opts.logoDataUrl) {
    try { doc.addImage(opts.logoDataUrl, 'PNG', M, y - 2, 26, 26); textX = M + 31; } catch { /* logo opsional */ }
  }
  doc.setFont(FONT, 'bold'); doc.setFontSize(15); doc.setTextColor(...BLACK);
  doc.text("LAPORAN QUR'AN INKLUSIF INDONESIA", textX, y + 5.5);
  doc.setFont(FONT, 'bold'); doc.setFontSize(11.5);
  doc.text('Laporan Pengunjung Website', textX, y + 11.5);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...BLACK);
  doc.text(`Periode ${MODE_LABEL[opts.mode]}: ${clean(data.range.label)}`, textX, y + 16.5);
  doc.text(`Dibuat: ${dateTimeId(data.generatedAtWib)} WIB (Jakarta/Indonesia)`, textX, y + 21.5);
  y += 29;
  doc.setDrawColor(...BLACK); doc.setLineWidth(0.9); doc.line(M, y, M + contentW, y);
  y += 8;

  // ---------- Ringkasan ----------
  const c = data.cards;
  const pagesPerVisitor = c.totalVisitors > 0 ? (c.pageViews / c.totalVisitors).toFixed(1).replace('.', ',') : '0';
  sectionTitle('Ringkasan Pengunjung');
  autoTable(doc, {
    ...tableBase, startY: y,
    head: [['Indikator', 'Nilai', 'Keterangan']],
    body: [
      ['Total Pengunjung', fmt(c.totalVisitors), 'Pengunjung unik pada periode'],
      ['Pengunjung Baru', fmt(c.newVisitors), 'Pertama kali mengakses website'],
      ['Pengunjung Kembali', fmt(c.returningVisitors), 'Sudah pernah berkunjung sebelumnya'],
      ['Total Kunjungan (Page Views)', fmt(c.pageViews), 'Seluruh halaman yang dibuka'],
      ['Total Sesi Kunjungan', fmt(c.sessions), 'Sesi baru setelah 30 menit tanpa aktivitas'],
      ['Rata-rata Halaman per Pengunjung', pagesPerVisitor, 'Page views dibagi pengunjung unik'],
      ['Pengunjung Online Saat Dibuat', fmt(c.online), 'Heartbeat dalam 90 detik terakhir'],
    ],
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 62 }, 1: { cellWidth: 40 } },
  });
  afterTable();

  // ---------- Grafik tren (vektor) ----------
  const gran = data.range.granularity;
  const granText = gran === 'hour' ? 'per Jam' : gran === 'month' ? 'per Bulan' : 'per Hari';
  sectionTitle(`Grafik Tren Kunjungan ${granText}`);
  const chartH = 62;
  ensureSpace(chartH + 16);

  // legenda
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...BLACK);
  doc.setFillColor(...PRIMARY); doc.rect(M, y - 2.6, 3, 3, 'F'); doc.text('Page views', M + 4.5, y);
  doc.setFillColor(...GREEN); doc.rect(M + 28, y - 2.6, 3, 3, 'F'); doc.text('Aktivitas Pengunjung', M + 32.5, y);
  y += 4;

  const series = data.series;
  const padL = 10; const padB = 8; const padT = 4;
  const cx0 = M + padL; const cw = contentW - padL - 1;
  const cy0 = y + padT; const ch = chartH - padB - padT;
  const maxVal = Math.max(1, ...series.flatMap((s) => [s.views, s.visitors]));
  const niceMax = Math.max(4, Math.ceil(maxVal / 4) * 4);

  doc.setLineWidth(0.15);
  for (let i = 0; i <= 4; i++) {
    const gy = cy0 + ch - (ch * i) / 4;
    doc.setDrawColor(226, 232, 240); doc.line(cx0, gy, cx0 + cw, gy);
    doc.setFont(FONT, 'normal'); doc.setFontSize(7); doc.setTextColor(...GREY);
    doc.text(fmt((niceMax * i) / 4), cx0 - 1.5, gy + 0.8, { align: 'right' });
  }
  const n = Math.max(1, series.length);
  const slot = cw / n;
  const bw = Math.max(0.3, Math.min(4.2, slot * 0.38));
  const every = Math.ceil(n / 14);
  const showValues = n <= 14;
  series.forEach((s, i) => {
    const mid = cx0 + slot * i + slot / 2;
    const hv = (s.views / niceMax) * ch;
    const hu = (s.visitors / niceMax) * ch;
    if (hv > 0) { doc.setFillColor(...PRIMARY); doc.rect(mid - bw - 0.15, cy0 + ch - hv, bw, hv, 'F'); }
    if (hu > 0) { doc.setFillColor(...GREEN); doc.rect(mid + 0.15, cy0 + ch - hu, bw, hu, 'F'); }
    if (showValues && s.views > 0) {
      doc.setFontSize(6); doc.setTextColor(...DARK);
      doc.text(fmt(s.views), mid - bw / 2 - 0.15, cy0 + ch - hv - 0.8, { align: 'center' });
    }
    if (i % every === 0) {
      doc.setFont(FONT, 'normal'); doc.setFontSize(7); doc.setTextColor(...GREY);
      doc.text(clean(s.label), mid, cy0 + ch + 3.6, { align: 'center' });
    }
  });
  doc.setDrawColor(...BLACK); doc.setLineWidth(0.3); doc.line(cx0, cy0 + ch, cx0 + cw, cy0 + ch);
  y += chartH + 4;

  const totalViews = series.reduce((a, s) => a + s.views, 0);
  const peak = series.reduce((best, s) => (s.views > best.views ? s : best), series[0] ?? { label: '-', views: 0, visitors: 0 });
  if (totalViews > 0) {
    doc.setFont(FONT, 'italic'); doc.setFontSize(9); doc.setTextColor(...BLACK);
    doc.text(clean(`Puncak kunjungan: ${peak.label} (${fmt(peak.views)} page views, ${fmt(peak.visitors)} pengunjung unik).`), M, y);
    y += 9;
  } else {
    doc.setFont(FONT, 'italic'); doc.setFontSize(9); doc.setTextColor(...BLACK);
    doc.text('Belum ada kunjungan tercatat pada periode ini.', M, y);
    y += 9;
  }

  // ---------- Tabel tren ----------
  sectionTitle(`Data Tren Kunjungan ${granText}`);
  const sumViews = series.reduce((a, s) => a + s.views, 0);
  autoTable(doc, {
    ...tableBase, startY: y,
    head: [[gran === 'hour' ? 'Jam' : gran === 'month' ? 'Bulan' : 'Tanggal', 'Page Views', 'Aktivitas Pengunjung']],
    body: series.map((s) => [clean(fullBucketLabel(s.key, s.label, gran)), fmt(s.views), fmt(s.visitors)]),
    foot: [['Total', fmt(sumViews), `${fmt(c.totalVisitors)} (Aktivitas Per periode)`]],
    showFoot: 'lastPage',
    footStyles: { fillColor: [255, 255, 255] as [number, number, number], textColor: BLACK, fontStyle: 'bold' as const },
  });
  afterTable();

  // ---------- Halaman terpopuler & perangkat ----------
  sectionTitle('Halaman Terpopuler');
  autoTable(doc, {
    ...tableBase, startY: y,
    head: [['No', 'Halaman', 'Alamat', 'Page Views', 'Pengunjung']],
    body: data.topPages.length ? data.topPages.map((p, i) => [String(i + 1), clean(p.page), clean(p.path), fmt(p.views), fmt(p.visitors)]) : [['-', 'Belum ada data', '', '', '']],
    columnStyles: { 0: { cellWidth: 10 } },
  });
  afterTable();

  sectionTitle('Perangkat Pengunjung');
  const totalDev = data.devices.reduce((a, d) => a + d.visitors, 0);
  autoTable(doc, {
    ...tableBase, startY: y,
    head: [['Perangkat', 'Pengunjung', 'Persentase']],
    body: data.devices.length ? data.devices.map((d) => [clean(d.device), fmt(d.visitors), `${totalDev ? Math.round((d.visitors / totalDev) * 100) : 0}%`]) : [['Belum ada data', '', '']],
      });
  afterTable();

  // ---------- Data pengunjung ----------
  sectionTitle('Data Pengunjung Website');
  if (data.visitorsTotal > data.visitorsShown) {
    doc.setFont(FONT, 'italic'); doc.setFontSize(8.5); doc.setTextColor(...BLACK);
    doc.text(`Menampilkan ${fmt(data.visitorsShown)} pengunjung dengan halaman terbanyak dari total ${fmt(data.visitorsTotal)} pengunjung.`, M, y - 1);
    y += 3;
  }
  autoTable(doc, {
    ...tableBase, startY: y,
    styles: { ...tableBase.styles, fontSize: 8, cellPadding: 1.8 },
    head: [['No', 'Kode', 'Perangkat', 'Status', R('Sesi'), R('Halaman'), 'Total Waktu', 'Aktivitas Pertama', 'Aktivitas Terakhir']],
    body: data.visitors.length
      ? data.visitors.map((v, i) => [String(i + 1), v.code, `${clean(v.device)} / ${clean(v.browser)}`, v.isNew ? 'Baru' : 'Kembali', fmt(v.sessions), fmt(v.pageViews), fmtDur(v.durationSec), dateTimeId(v.firstActivityAt), dateTimeId(v.lastActivityAt)])
      : [['-', 'Belum ada pengunjung tercatat pada periode ini', '', '', '', '', '', '', '']],
    columnStyles: { 0: { cellWidth: 8 }, 4: { halign: 'right' }, 5: { halign: 'right' } },
  });
  afterTable();

  doc.setFont(FONT, 'italic'); doc.setFontSize(8); doc.setTextColor(...BLACK);
  ensureSpace(8);
  doc.text('Kode pengunjung bersifat anonim; alamat IP dan identitas pribadi tidak disimpan. Total waktu dihitung dari aktivitas tercatat tiap sesi.', M, y);

  // ---------- Footer tiap halaman ----------
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont(FONT, 'normal'); doc.setFontSize(8); doc.setTextColor(...BLACK);
    doc.text(`Halaman ${p} dari ${pages}`, pageW - M, pageH - 8, { align: 'right' });
  }

  return doc;
}
