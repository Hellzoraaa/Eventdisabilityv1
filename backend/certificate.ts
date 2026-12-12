import PDFDocument from 'pdfkit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CertificateData {
  nomor: string;
  namaPeserta: string;
  jenis: 'kegiatan' | 'pembelajaran';
  namaKegiatan: string;
  penyelenggara: string;
  /** Contoh: "12 Maret 2026" atau "12 – 14 Maret 2026" */
  tanggalText: string;
  kota: string;
  tanggalTerbit: string;
  penandatangan: string;
  jabatan: string;
  namaAplikasi: string;
  /** Data URL (png/jpg) logo lembaga. Format lain (svg) diabaikan. */
  logoDataUrl?: string | null;
  /** --- Khusus template sertifikat kegiatan (Lajnah Pentashihan Mushaf Al-Qur'an) --- */
  /** Tempat kegiatan, mis. "Kantor Kementerian Agama Kabupaten Bantul". Kosong = kalimat "bertempat di" dihilangkan. */
  lokasi?: string;
  /** Sasaran peserta, mis. "Bagi Penyuluh Agama dan Penghulu ...". Kosong = baris dihilangkan. */
  sasaran?: string;
  /** Data peserta; baris yang kosong tidak dicetak. */
  nip?: string;
  jabatanPeserta?: string;
  unitKerja?: string;
  /** Rincian materi (halaman 2). Kosong = sertifikat hanya 1 halaman. */
  materi?: { judul: string; jp: number }[];
}

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** 2026-03-12 -> "12 Maret 2026" */
export function formatTanggalIndonesia(iso?: string | null): string {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return `${Number(m[3])} ${BULAN[Number(m[2]) - 1] ?? ''} ${m[1]}`;
}

/** Rentang tanggal ringkas: "12 – 14 Maret 2026", "30 Maret – 2 April 2026", dst. */
export function formatRentangTanggal(start?: string | null, end?: string | null): string {
  const s = String(start ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const e = String(end ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!s) return '';
  if (!e || (e[1] === s[1] && e[2] === s[2] && e[3] === s[3])) return formatTanggalIndonesia(start);
  const sm = BULAN[Number(s[2]) - 1], em = BULAN[Number(e[2]) - 1];
  if (s[1] === e[1] && s[2] === e[2]) return `${Number(s[3])} – ${Number(e[3])} ${sm} ${s[1]}`;
  if (s[1] === e[1]) return `${Number(s[3])} ${sm} – ${Number(e[3])} ${em} ${s[1]}`;
  return `${formatTanggalIndonesia(start)} – ${formatTanggalIndonesia(end)}`;
}

function logoBuffer(dataUrl?: string | null): Buffer | null {
  const m = String(dataUrl ?? '').match(/^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) return null;
  try { return Buffer.from(m[2], 'base64'); } catch { return null; }
}

const GREEN = '#0b4f3c';
const GOLD = '#b08d2e';
const INK = '#1e293b';
const MUTED = '#64748b';

/** Membuat sertifikat PDF (A4 landscape) dan mengembalikannya sebagai Buffer. */
export function buildCertificatePdf(d: CertificateData): Promise<Buffer> {
  // Sertifikat kegiatan memakai template resmi (PDF terlampir). Jika aset template tidak ditemukan,
  // jatuh kembali ke desain bawaan di bawah supaya pengiriman sertifikat tidak berhenti.
  if (d.jenis === 'kegiatan') {
    const tpl = loadTemplateAssets();
    if (tpl) return buildTemplateCertificatePdf(d, tpl);
  }
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 0,
      info: { Title: `Sertifikat - ${d.namaPeserta}`, Author: d.namaAplikasi, Subject: d.namaKegiatan },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;   // 841.89
    const H = doc.page.height;  // 595.28
    const cx = W / 2;

    // ---- Bingkai ----
    doc.rect(0, 0, W, H).fill('#fffdf7');
    doc.lineWidth(5).strokeColor(GREEN).rect(22, 22, W - 44, H - 44).stroke();
    doc.lineWidth(1.2).strokeColor(GOLD).rect(32, 32, W - 64, H - 64).stroke();
    // Ornamen sudut
    const corner = (x: number, y: number, sx: number, sy: number) => {
      doc.save().lineWidth(2.2).strokeColor(GOLD);
      doc.moveTo(x, y + sy * 46).lineTo(x, y).lineTo(x + sx * 46, y).stroke();
      doc.circle(x + sx * 12, y + sy * 12, 3.2).fill(GOLD);
      doc.restore();
    };
    corner(44, 44, 1, 1); corner(W - 44, 44, -1, 1); corner(44, H - 44, 1, -1); corner(W - 44, H - 44, -1, -1);

    // ---- Logo & nama penyelenggara ----
    let y = 58;
    const logo = logoBuffer(d.logoDataUrl);
    if (logo) {
      try { doc.image(logo, cx - 24, y, { fit: [48, 48], align: 'center', valign: 'center' }); y += 54; }
      catch { /* logo rusak: lewati saja */ }
    }
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor(GREEN)
      .text(d.penyelenggara.toUpperCase(), 70, y, { width: W - 140, align: 'center', characterSpacing: 1.2, lineBreak: false, ellipsis: true });
    y += 24;

    // ---- Judul ----
    doc.font('Times-Bold').fontSize(46).fillColor(GREEN)
      .text('SERTIFIKAT', 0, y, { width: W, align: 'center', characterSpacing: 6 });
    y += 54;
    doc.font('Helvetica').fontSize(10).fillColor(GOLD)
      .text(d.jenis === 'kegiatan' ? 'PENGHARGAAN PARTISIPASI KEGIATAN' : 'PENGHARGAAN PENYELESAIAN PEMBELAJARAN', 0, y, { width: W, align: 'center', characterSpacing: 2.4 });
    y += 16;
    doc.fontSize(9.5).fillColor(MUTED).font('Helvetica')
      .text(`Nomor: ${d.nomor}`, 0, y, { width: W, align: 'center' });
    y += 30;

    // ---- Isi ----
    doc.font('Helvetica').fontSize(12).fillColor(MUTED)
      .text('Diberikan kepada', 0, y, { width: W, align: 'center' });
    y += 24;

    // Nama peserta: kecilkan font bila panjang agar tetap satu baris
    let nameSize = 34;
    doc.font('Times-BoldItalic');
    while (nameSize > 16 && doc.fontSize(nameSize).widthOfString(d.namaPeserta) > W - 180) nameSize -= 1;
    doc.fillColor(INK).fontSize(nameSize).text(d.namaPeserta, 70, y, { width: W - 140, align: 'center', lineBreak: false });
    y += nameSize + 6;
    doc.lineWidth(1).strokeColor(GOLD).moveTo(cx - 150, y).lineTo(cx + 150, y).stroke();
    y += 16;

    const verb = d.jenis === 'kegiatan'
      ? 'atas partisipasinya dalam kegiatan'
      : 'telah menyelesaikan program pembelajaran';
    doc.font('Helvetica').fontSize(12).fillColor(MUTED).text(verb, 0, y, { width: W, align: 'center' });
    y += 22;
    doc.font('Times-Bold').fontSize(20).fillColor(GREEN)
      .text(d.namaKegiatan, 90, y, { width: W - 180, align: 'center', lineGap: 2 });
    y = doc.y + 8;
    if (d.tanggalText) {
      doc.font('Helvetica').fontSize(11.5).fillColor(INK)
        .text(`yang dilaksanakan pada ${d.tanggalText}`, 90, y, { width: W - 180, align: 'center' });
    }

    // ---- Tanda tangan ----
    const sy = H - 142;
    doc.font('Helvetica').fontSize(11).fillColor(INK)
      .text(`${d.kota ? d.kota + ', ' : ''}${d.tanggalTerbit}`, 0, sy, { width: W - 90, align: 'right' });
    doc.font('Helvetica').fontSize(10.5).fillColor(MUTED)
      .text(d.jabatan || 'Penyelenggara', 0, sy + 15, { width: W - 90, align: 'right' });
    const sigW = 190;
    const sigX = W - 90 - sigW;
    doc.lineWidth(0.8).strokeColor(INK).moveTo(sigX, sy + 66).lineTo(sigX + sigW, sy + 66).stroke();
    doc.font('Helvetica-Bold').fontSize(12).fillColor(INK)
      .text(d.penandatangan || d.penyelenggara, sigX - 40, sy + 71, { width: sigW + 40, align: 'right', lineBreak: false, ellipsis: true });

    // Segel kiri bawah
    doc.save().lineWidth(2).strokeColor(GOLD).circle(100, H - 100, 32).stroke();
    doc.lineWidth(0.8).circle(100, H - 100, 27).stroke();
    doc.font('Helvetica-Bold').fontSize(8).fillColor(GOLD).text('SERTIFIKAT', 68, H - 106, { width: 64, align: 'center', characterSpacing: 0.6 });
    doc.font('Helvetica').fontSize(7).text('RESMI', 68, H - 94, { width: 64, align: 'center', characterSpacing: 1.4 });
    doc.restore();

    doc.end();
  });
}

// ======================== TEMPLATE SERTIFIKAT KEGIATAN ========================
// Latar (ornamen + logo) diambil dari PDF template; seluruh teks digambar ulang dari data.
// Ukuran halaman & koordinat mengikuti template (Letter landscape, 792 x 612 pt).

const TPL_W = 792;
const TPL_H = 612;
const TPL_GREEN = '#1B4D3E';
const TPL_GOLD = '#B8860B';
const TPL_INK = '#111111';
const TPL_GREY = '#595959';

const TPL_HEADER = {
  kementerian: 'KEMENTERIAN AGAMA REPUBLIK INDONESIA',
  lembaga: "LAJNAH PENTASHIHAN MUSHAF AL-QUR'AN",
  alamat: "Gedung Bayt Al-Qur'an & Museum Istiqlal, Taman Mini Indonesia Indah, Jakarta Timur 13560",
};

interface TemplateAssets {
  bg1: Buffer; bg2: Buffer; logo: Buffer;
  fonts: Record<'reg' | 'bold' | 'ital' | 'serifBold' | 'serifItal' | 'serifBoldItal', string>;
}
let templateAssetsCache: TemplateAssets | null | undefined;

function loadTemplateAssets(): TemplateAssets | null {
  if (templateAssetsCache !== undefined) return templateAssetsCache;
  const here = (() => { try { return path.dirname(fileURLToPath(import.meta.url)); } catch { return process.cwd(); } })();
  // Dev (tsx): backend/assets · build (dist/server.js): ../assets · dijalankan dari folder backend: ./assets
  const candidates = [path.join(here, 'assets', 'sertifikat'), path.join(here, '..', 'assets', 'sertifikat'), path.join(process.cwd(), 'assets', 'sertifikat'), path.join(process.cwd(), 'backend', 'assets', 'sertifikat')];
  for (const dir of candidates) {
    try {
      const f = (n: string) => path.join(dir, n);
      const fn = (n: string) => path.join(dir, 'fonts', n);
      const a: TemplateAssets = {
        bg1: fs.readFileSync(f('bg-sertifikat.jpg')), bg2: fs.readFileSync(f('bg-rincian.jpg')), logo: fs.readFileSync(f('logo-kemenag.png')),
        fonts: {
          reg: fn('Carlito-Regular.ttf'), bold: fn('Carlito-Bold.ttf'), ital: fn('Carlito-Italic.ttf'),
          serifBold: fn('Caladea-Bold.ttf'), serifItal: fn('Caladea-Italic.ttf'), serifBoldItal: fn('Caladea-BoldItalic.ttf'),
        },
      };
      for (const p of Object.values(a.fonts)) fs.accessSync(p);
      return (templateAssetsCache = a);
    } catch { /* coba lokasi berikutnya */ }
  }
  console.error('[Sertifikat] Aset template tidak ditemukan; memakai desain bawaan.');
  return (templateAssetsCache = null);
}

function buildTemplateCertificatePdf(d: CertificateData, t: TemplateAssets): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: [TPL_W, TPL_H], margin: 0,
      info: { Title: `Sertifikat - ${d.namaPeserta}`, Author: d.namaAplikasi, Subject: d.namaKegiatan },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('Sans', t.fonts.reg); doc.registerFont('SansB', t.fonts.bold); doc.registerFont('SansI', t.fonts.ital);
    doc.registerFont('SerifB', t.fonts.serifBold); doc.registerFont('SerifI', t.fonts.serifItal); doc.registerFont('SerifBI', t.fonts.serifBoldItal);

    /** Teks rata tengah satu baris; font dikecilkan bila melebihi maxW. y = tepi atas baris. */
    const center = (text: string, y: number, font: string, size: number, color: string, maxW = TPL_W - 80) => {
      doc.font(font);
      let s = size;
      while (s > 7 && doc.fontSize(s).widthOfString(text) > maxW) s -= 0.25;
      doc.fillColor(color).fontSize(s).text(text, 0, y, { width: TPL_W, align: 'center', lineBreak: false });
    };

    // ---------- Halaman 1: sertifikat ----------
    doc.image(t.bg1, 0, 0, { width: TPL_W, height: TPL_H });
    doc.image(t.logo, 368, 37, { fit: [56, 53], align: 'center', valign: 'center' });

    center(TPL_HEADER.kementerian, 96, 'SansB', 13, TPL_INK);
    center(TPL_HEADER.lembaga, 112, 'SansB', 15.2, TPL_INK);
    center(TPL_HEADER.alamat, 129.5, 'Sans', 9, TPL_GREY);
    center('SERTIFIKAT', 156, 'SerifB', 31.6, TPL_GREEN);
    center(`Nomor: ${d.nomor || '…………………………'}`, 197, 'Sans', 10.5, TPL_INK);
    center('Diberikan kepada:', 218, 'SerifI', 12.2, TPL_INK);

    // Nama peserta
    center(d.namaPeserta, 238, 'SerifBI', 25, TPL_INK, 560);

    // NIP / Jabatan / Unit Kerja (hanya baris yang terisi)
    const rows = ([['NIP', d.nip], ['Jabatan', d.jabatanPeserta], ['Unit Kerja', d.unitKerja]] as [string, string | undefined][])
      .filter(([, v]) => String(v ?? '').trim());
    rows.forEach(([label, val], i) => {
      const ry = 276.5 + i * 16.9;
      doc.font('SansB').fontSize(10.6).fillColor(TPL_INK).text(label, 217.8, ry, { lineBreak: false });
      doc.font('Sans').fontSize(10.6).text(':', 297.1, ry, { lineBreak: false });
      doc.font('Sans').fontSize(11);
      let s = 11; while (s > 7 && doc.fontSize(s).widthOfString(String(val)) > 300) s -= 0.25;
      doc.fontSize(s).text(String(val).trim(), 311.4, ry, { lineBreak: false });
    });

    center('Atas partisipasinya sebagai Peserta', 334, 'SerifI', 12.1, TPL_INK);
    center(d.namaKegiatan.toUpperCase(), 353.5, 'SansB', 14.4, TPL_GOLD, 640);
    let yy = 375.2;
    if (d.sasaran?.trim()) { center(d.sasaran.trim(), yy, 'SansB', 11.6, TPL_INK, 640); }
    yy = 397.3;
    const waktu = d.tanggalText ? `Yang diselenggarakan pada tanggal ${d.tanggalText}` : 'Yang diselenggarakan';
    const lokasi = d.lokasi?.trim();
    center(lokasi ? `${waktu} bertempat di ${lokasi}.` : `${waktu}.`, yy, 'Sans', 10.6, TPL_INK, 680);

    // Tanda tangan
    const sx = 454.5;
    doc.font('Sans').fontSize(10.5).fillColor(TPL_INK)
      .text(`${d.kota ? d.kota + ', ' : ''}${d.tanggalTerbit}`, sx, 424, { lineBreak: false });
    doc.font('SansB').fontSize(10.5)
      .text(`${d.jabatan || 'Penyelenggara'},`, sx, 436.8, { width: TPL_W - sx - 40, lineBreak: false, ellipsis: true });
    doc.font('SansB').fontSize(10.5)
      .text(d.penandatangan || d.penyelenggara, sx, 509.4, { width: TPL_W - sx - 40, lineBreak: false, ellipsis: true });

    // ---------- Halaman 2: rincian materi (jika ada) ----------
    const materi = (d.materi ?? []).filter(m => m && String(m.judul ?? '').trim());
    if (materi.length) {
      doc.addPage({ size: [TPL_W, TPL_H], margin: 0 });
      doc.image(t.bg2, 0, 0, { width: TPL_W, height: TPL_H });
      center(`RINCIAN MATERI ${d.namaKegiatan.toUpperCase()}`, 46, 'SansB', 14.3, TPL_GREEN, 700);
      if (d.sasaran?.trim()) center(d.sasaran.trim(), 67, 'SansB', 10.5, TPL_INK, 700);
      center(`Nomor Sertifikat: ${d.nomor || '…………………………'}`, 84.5, 'SansI', 9.5, TPL_GREY);

      const x0 = 61, x1 = 731, cNo = 105, cJp = 622, rh = 23;
      let y = 108.5;
      doc.rect(x0, y, x1 - x0, 22.5).fill(TPL_GREEN);
      doc.font('SansB').fontSize(11).fillColor('#FFFFFF');
      doc.text('No.', x0, y + 7, { width: cNo - x0, align: 'center', lineBreak: false });
      doc.text('Materi / Topik Pelatihan', cNo + 5, y + 7, { lineBreak: false });
      doc.text('Alokasi Waktu', cJp, y + 7, { width: x1 - cJp, align: 'center', lineBreak: false });
      y += 22.5;

      doc.lineWidth(0.6).strokeColor('#000000');
      materi.forEach((m, i) => {
        if (i % 2 === 1) doc.save().fillOpacity(0.55).rect(x0, y, x1 - x0, rh).fill('#FFFFFF').restore();
        doc.font('Sans').fontSize(11).fillColor(TPL_INK);
        doc.text(`${i + 1}.`, x0, y + 7, { width: cNo - x0, align: 'center', lineBreak: false });
        let s = 11; while (s > 7 && doc.fontSize(s).widthOfString(m.judul) > cJp - cNo - 12) s -= 0.25;
        doc.fontSize(s).text(m.judul.trim(), cNo + 5, y + 7, { lineBreak: false });
        doc.fontSize(11).text(`${m.jp} JP`, cJp, y + 7, { width: x1 - cJp, align: 'center', lineBreak: false });
        doc.moveTo(x0, y + rh).lineTo(x1, y + rh).stroke();
        y += rh;
      });
      const total = materi.reduce((a, m) => a + (Number(m.jp) || 0), 0);
      doc.font('SansB').fontSize(11).fillColor(TPL_GREEN);
      doc.text('Total Jam Pelajaran', x0, y + 7, { width: cJp - x0 - 5, align: 'right', lineBreak: false });
      doc.text(`${total} JP`, cJp, y + 7, { width: x1 - cJp, align: 'center', lineBreak: false });
      doc.moveTo(x0, y + rh).lineTo(x1, y + rh).stroke();
      // bingkai tabel
      const top = 108.5, bottom = y + rh;
      doc.moveTo(x0, top).lineTo(x0, bottom).moveTo(x1, top).lineTo(x1, bottom).moveTo(cNo, top + 22.5).lineTo(cNo, y).moveTo(cJp, top + 22.5).lineTo(cJp, bottom).stroke();
    }

    doc.end();
  });
}
