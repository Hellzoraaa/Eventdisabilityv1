import nodemailer from 'nodemailer';

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;

function getTransporter() {
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
    throw new Error('GMAIL_USER / GMAIL_APP_PASSWORD belum diisi di file .env');
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    });
  }
  return transporter;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

// Email palsu bentukan server (nomorWA@peserta.id) tidak boleh dikirimi.
export const isRealEmail = (email?: string | null): boolean =>
  !!email && /^\S+@\S+\.\S+$/.test(email) && !email.endsWith('@peserta.id');

export async function sendWaLinkEmail(p: { to: string; nama: string; eventName: string; waLink: string }) {
  const text = [
    `Assalamualaikum Warahmatullahi Wabarakatuh ${p.nama},`,
    '',
    `Terima kasih sudah mendaftar di ${p.eventName}. Pendaftaran Anda sudah kami terima.`,
    'Untuk informasi dan pengumuman selanjutnya, silakan bergabung ke grup WhatsApp event melalui tautan berikut:',
    '',
    p.waLink,
    '',
    'Gunakan nomor WhatsApp yang sama dengan yang Anda daftarkan.',
    '',
    'Email ini dikirim otomatis karena Anda mendaftar pada kegiatan tersebut. Jika Anda tidak merasa mendaftar, abaikan email ini.',
  ].join('\n');

  const html = `
    <p>Assalamualaikum Warahmatullahi Wabarakatuh ${esc(p.nama)},</p>
    <p>Terima kasih sudah mendaftar di <b>${esc(p.eventName)}</b>. Pendaftaran Anda sudah kami terima.</p>
    <p>Untuk informasi dan pengumuman selanjutnya, silakan bergabung ke grup WhatsApp event melalui tautan berikut:</p>
    <p><a href="${p.waLink}">${p.waLink}</a></p>
    <p>Gunakan nomor WhatsApp yang sama dengan yang Anda daftarkan.</p>
    <p><small>Email ini dikirim otomatis karena Anda mendaftar pada kegiatan tersebut. Jika Anda tidak merasa mendaftar, abaikan email ini.</small></p>`;

  await getTransporter().sendMail({
    from: `"${process.env.MAIL_SENDER_NAME || 'Panitia Event'}" <${process.env.GMAIL_USER}>`,
    replyTo: process.env.GMAIL_USER,
    to: p.to,
    subject: `Pendaftaran ${p.eventName} diterima`,
    text,
    html,
  });
}

export async function sendOtpEmail(p: { to: string; nama: string; otp: string; minutes: number }) {
  const text = [
    `Assalamualaikum Warahmatullahi Wabarakatuh ${p.nama},`,
    '',
    `Kode OTP untuk mengatur ulang kata sandi Anda: ${p.otp}`,
    `Kode berlaku ${p.minutes} menit dan hanya bisa dipakai sekali.`,
    '',
    'Jangan bagikan kode ini kepada siapa pun, termasuk pihak yang mengaku admin.',
    'Jika Anda tidak meminta reset kata sandi, abaikan email ini. Kata sandi Anda tidak berubah.',
  ].join('\n');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0f172a">
      <p>Assalamualaikum Warahmatullahi Wabarakatuh ${esc(p.nama)},</p>
      <p>Gunakan kode OTP berikut untuk mengatur ulang kata sandi akun Anda:</p>
      <p style="font-size:32px;font-weight:700;letter-spacing:8px;background:#f1f5f9;border-radius:12px;padding:16px;text-align:center;margin:20px 0">${esc(p.otp)}</p>
      <p>Kode berlaku <b>${p.minutes} menit</b> dan hanya bisa dipakai sekali.</p>
      <p style="color:#b91c1c"><b>Jangan bagikan kode ini kepada siapa pun</b>, termasuk pihak yang mengaku admin.</p>
      <p style="color:#64748b;font-size:13px">Jika Anda tidak meminta reset kata sandi, abaikan email ini. Kata sandi Anda tidak berubah.</p>
    </div>`;

  await getTransporter().sendMail({
    from: `"${process.env.MAIL_SENDER_NAME || 'Panitia Event'}" <${process.env.GMAIL_USER}>`,
    replyTo: process.env.GMAIL_USER,
    to: p.to,
    subject: `Kode OTP reset kata sandi: ${p.otp}`,
    text,
    html,
  });
}

export async function sendCertificateEmail(p: {
  to: string;
  nama: string;
  namaKegiatan: string;
  jenis: 'kegiatan' | 'pembelajaran';
  nomor: string;
  pdf: Buffer;
}) {
  const label = p.jenis === 'kegiatan' ? 'kegiatan' : 'program pembelajaran';
  const fileName = `Sertifikat - ${p.nama}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() + '.pdf';
  const text = [
    `Assalamualaikum Warahmatullahi Wabarakatuh ${p.nama},`,
    '',
    `Terima kasih telah mengikuti ${label} "${p.namaKegiatan}" sampai selesai.`,
    'Sebagai bentuk apresiasi, kami lampirkan sertifikat Anda pada email ini (format PDF).',
    '',
    `Nomor sertifikat: ${p.nomor}`,
    '',
    'Semoga ilmu yang didapat bermanfaat dan membawa keberkahan.',
    '',
    'Email ini dikirim otomatis oleh panitia. Jika ada kesalahan data pada sertifikat, silakan hubungi panitia.',
  ].join('\n');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0f172a;line-height:1.55">
      <p>Assalamualaikum Warahmatullahi Wabarakatuh ${esc(p.nama)},</p>
      <p>Terima kasih telah mengikuti ${label} <b>${esc(p.namaKegiatan)}</b> sampai selesai.</p>
      <p>Sebagai bentuk apresiasi, kami lampirkan <b>sertifikat</b> Anda pada email ini (format PDF).</p>
      <p style="background:#f1f5f9;border-radius:10px;padding:10px 14px;font-size:13px">Nomor sertifikat: <b>${esc(p.nomor)}</b></p>
      <p>Semoga ilmu yang didapat bermanfaat dan membawa keberkahan.</p>
      <p style="color:#64748b;font-size:12px">Email ini dikirim otomatis oleh panitia. Jika ada kesalahan data pada sertifikat, silakan hubungi panitia.</p>
    </div>`;

  await getTransporter().sendMail({
    from: `"${process.env.MAIL_SENDER_NAME || 'Panitia Event'}" <${process.env.GMAIL_USER}>`,
    replyTo: process.env.GMAIL_USER,
    to: p.to,
    subject: `Sertifikat ${p.namaKegiatan}`,
    text,
    html,
    attachments: [{ filename: fileName, content: p.pdf, contentType: 'application/pdf' }],
  });
}


export async function sendMitraDecisionEmail(p: {
  to: string; nama: string; referenceCode: string; approved: boolean; alasanPenolakan?: string;
}) {
  const greeting = `Assalamualaikum Warahmatullahi Wabarakatuh ${p.nama},`;
  const decision = p.approved
    ? 'Selamat! Pendaftaran Mitra Quran Inklusif Anda telah disetujui. Akun Mitra Anda telah diaktifkan. Silakan gunakan fitur Lupa Password pada halaman masuk untuk mengatur kata sandi akun.'
    : `Mohon maaf, pendaftaran Mitra Quran Inklusif Anda belum dapat disetujui.\n\nAlasan penolakan: ${p.alasanPenolakan || '-'}`;
  const text = [greeting, '', `Kode pengajuan: ${p.referenceCode}`, '', decision, '', 'Terima kasih telah menggunakan Quran Inklusif.'].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a;line-height:1.6"><p>${esc(greeting)}</p><p>Kode pengajuan: <b>${esc(p.referenceCode)}</b></p>${p.approved ? '<p><b>Selamat! Pendaftaran Mitra Quran Inklusif Anda telah disetujui.</b></p><p>Akun Mitra Anda telah diaktifkan. Silakan gunakan fitur <b>Lupa Password</b> pada halaman masuk untuk mengatur kata sandi akun.</p>' : `<p><b>Mohon maaf, pendaftaran Mitra Quran Inklusif Anda belum dapat disetujui.</b></p><p>Alasan penolakan: ${esc(p.alasanPenolakan || '-')}</p>`}<p>Terima kasih telah menggunakan Quran Inklusif.</p></div>`;
  await getTransporter().sendMail({
    from: `"${process.env.MAIL_SENDER_NAME || 'Quran Inklusif'}" <${process.env.GMAIL_USER}>`,
    replyTo: process.env.GMAIL_USER, to: p.to,
    subject: p.approved ? 'Pendaftaran Mitra Quran Inklusif Disetujui' : 'Informasi Hasil Pengajuan Mitra Quran Inklusif',
    text, html,
  });
}
