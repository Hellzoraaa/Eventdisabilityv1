// Pembuat PDF "Laporan Data Peserta" (kegiatan & pembelajaran).
// Desain mengikuti template laporan Qur'an Inklusif Indonesia (sama dengan Laporan Pengunjung Website):
// font Times, tabel putih bergaris hitam, kop dengan logo. Dipakai oleh Dashboard Superadmin maupun Mitra.

export interface ParticipantReportOptions {
  /** Sub-judul kop, mis. "Laporan Data Peserta Kegiatan". */
  title: string;
  /** Baris keterangan di bawah sub-judul (kegiatan, filter, dsb). "Dibuat" ditambahkan otomatis. */
  infoLines: string[];
  /** Baris tabel Ringkasan: [indikator, nilai, keterangan]. */
  summary: [string, string | number, string][];
  breakdownTitle: string;
  breakdownHead: string;
  breakdown: { label: string; count: number }[];
  tableTitle: string;
  head: string[];
  body: string[][];
  /** Lebar kolom (mm) per indeks; kolom tanpa lebar dibagi otomatis. */
  columnWidths?: Record<number, number>;
  logoDataUrl?: string | null;
}

const nf = new Intl.NumberFormat('id-ID');
const fmt = (n: number) => nf.format(Math.round(Number(n) || 0));

// Font bawaan PDF tidak memuat tanda baca khusus; ganti agar tidak menjadi karakter rusak.
export const pdfClean = (t: unknown) => String(t ?? '')
  .replace(/[\u2013\u2014]/g, '-').replace(/\u00b7/g, '-')
  .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
  .replace(/\u2026/g, '...').replace(/[\r\n]+/g, ' ');

export const pdfDateTime = (iso?: string | null) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const parts = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${g('day')}/${g('month')}/${g('year')} ${g('hour')}:${g('minute')}`;
};

export const pdfLabel = (v: unknown) => {
  const t = String(v ?? '').replace(/_/g, ' ').split('+').join(' dan ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '-';
};

export const loadLogoDataUrl = async (url = '/logo-quran.png'): Promise<string | null> => {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch { return null; }
};

export const participantReportFileName = (prefix: string) => `${prefix}_${new Date().toISOString().slice(0, 10)}.pdf`;

export async function buildParticipantReportPdf(opts: ParticipantReportOptions) {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);

  // Landscape agar tabel peserta yang kolomnya banyak tetap terbaca.
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 14;
  const contentW = pageW - M * 2;
  const BLACK: [number, number, number] = [0, 0, 0];
  const DARK: [number, number, number] = [30, 41, 59];
  const WHITE: [number, number, number] = [255, 255, 255];
  const FONT = 'times';

  let y = M;
  const ensureSpace = (need: number) => { if (y + need > pageH - 16) { doc.addPage(); y = M; } };
  const sectionTitle = (text: string) => {
    ensureSpace(16);
    doc.setFont(FONT, 'bold'); doc.setFontSize(12.5); doc.setTextColor(...BLACK);
    doc.text(pdfClean(text), M, y);
    doc.setDrawColor(...BLACK); doc.setLineWidth(0.25); doc.line(M, y + 2.6, M + contentW, y + 2.6);
    y += 8;
  };
  const afterTable = () => { y = ((doc as any).lastAutoTable?.finalY ?? y) + 8; };
  const tableBase = {
    margin: { left: M, right: M, bottom: 16 },
    theme: 'plain' as const,
    styles: { font: FONT, fontSize: 9, cellPadding: 1.8, textColor: DARK, lineColor: BLACK, lineWidth: 0.2, fillColor: WHITE, overflow: 'linebreak' as const },
    headStyles: { fillColor: WHITE, textColor: BLACK, fontStyle: 'bold' as const },
  };

  // ---------- Kop ----------
  let textX = M;
  if (opts.logoDataUrl) {
    try { doc.addImage(opts.logoDataUrl, 'PNG', M, y - 2, 26, 26); textX = M + 31; } catch { /* logo opsional */ }
  }
  doc.setFont(FONT, 'bold'); doc.setFontSize(15); doc.setTextColor(...BLACK);
  doc.text("LAPORAN QUR'AN INKLUSIF INDONESIA", textX, y + 5.5);
  doc.setFontSize(11.5);
  doc.text(pdfClean(opts.title), textX, y + 11.5);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  const lines = [...opts.infoLines, `Dibuat: ${pdfDateTime(new Date().toISOString())} WIB (Jakarta/Indonesia)`];
  lines.forEach((l, i) => doc.text(pdfClean(l), textX, y + 16.5 + i * 5, { maxWidth: contentW - (textX - M) }));
  y += Math.max(29, 16.5 + lines.length * 5 + 3);
  doc.setDrawColor(...BLACK); doc.setLineWidth(0.9); doc.line(M, y, M + contentW, y);
  y += 8;

  // ---------- Ringkasan ----------
  sectionTitle('Ringkasan Peserta');
  autoTable(doc, {
    ...tableBase, startY: y,
    head: [['Indikator', 'Nilai', 'Keterangan']],
    body: opts.summary.map(([a, b, c]) => [a, typeof b === 'number' ? fmt(b) : b, c]),
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 70 }, 1: { cellWidth: 40 } },
  });
  afterTable();

  // ---------- Rincian ----------
  sectionTitle(opts.breakdownTitle);
  const total = opts.breakdown.reduce((a, b) => a + b.count, 0);
  autoTable(doc, {
    ...tableBase, startY: y,
    head: [[opts.breakdownHead, 'Peserta', 'Persentase']],
    body: opts.breakdown.length
      ? opts.breakdown.map((b) => [pdfClean(b.label), fmt(b.count), `${total ? Math.round((b.count / total) * 100) : 0}%`])
      : [['Belum ada data', '', '']],
    columnStyles: { 0: { cellWidth: 100 } },
  });
  afterTable();

  // ---------- Data peserta ----------
  sectionTitle(opts.tableTitle);
  const columnStyles: Record<number, { cellWidth: number }> = {};
  Object.entries(opts.columnWidths ?? {}).forEach(([k, w]) => { columnStyles[Number(k)] = { cellWidth: w }; });
  autoTable(doc, {
    ...tableBase, startY: y,
    styles: { ...tableBase.styles, fontSize: 8, cellPadding: 1.6 },
    head: [opts.head],
    body: opts.body.length
      ? opts.body.map((r) => r.map(pdfClean))
      : [['-', 'Belum ada peserta pada data yang dipilih', ...Array(Math.max(0, opts.head.length - 2)).fill('')]],
    columnStyles,
  });
  afterTable();

  doc.setFont(FONT, 'italic'); doc.setFontSize(8); doc.setTextColor(...BLACK);
  ensureSpace(8);
  doc.text('Laporan ini memuat data peserta sesuai pencarian dan filter yang sedang diterapkan pada dashboard.', M, y);

  // ---------- Footer tiap halaman ----------
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont(FONT, 'normal'); doc.setFontSize(8); doc.setTextColor(...BLACK);
    doc.text(`Halaman ${p} dari ${pages}`, pageW - M, pageH - 8, { align: 'right' });
  }
  return doc;
}
