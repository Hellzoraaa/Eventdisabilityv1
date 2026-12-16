import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import bcrypt from 'bcryptjs';
import { createServer as createViteServer } from 'vite';
import type {
  User,
  TrainingProposal,
  TPQProgram,
  Participant,
  QuranCommunity,
  SystemStats,
  DisabilityMaster,
  EventCategory,
  ApplicationSettings,
  SystemLog
} from '../frontend/src/types.ts';
import { getDbPool } from './database/mysql.ts';
import { sendWaLinkEmail, sendOtpEmail, sendCertificateEmail, sendMitraDecisionEmail, isRealEmail } from './mailer.ts';
import { buildCertificatePdf, formatRentangTanggal, formatTanggalIndonesia } from './certificate.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Autentikasi per-browser menggunakan cookie bertanda tangan (tanpa dependency tambahan).
// Untuk produksi, atur SESSION_SECRET di environment agar secret stabil dan kuat.
const SESSION_COOKIE = 'efd_session';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function signSessionValue(userId: string): string {
  const payload = Buffer.from(userId, 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function readSessionUserId(req: express.Request): string | null {
  const cookieHeader = req.headers.cookie || '';
  const cookie = cookieHeader.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) return null;

  const value = cookie.slice(SESSION_COOKIE.length + 1);
  const separator = value.lastIndexOf('.');
  if (separator <= 0) return null;

  const payload = value.slice(0, separator);
  const suppliedSignature = value.slice(separator + 1);
  const expectedSignature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');

  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;

  try {
    const userId = Buffer.from(payload, 'base64url').toString('utf8');
    return userId || null;
  } catch {
    return null;
  }
}

function setSessionCookie(res: express.Response, userId: string): void {
  const value = signSessionValue(userId);
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`);
}

function clearSessionCookie(res: express.Response): void {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}


// ======================== API ROUTES ========================

function jsonParse<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'string') {
    try { return JSON.parse(value) as T; } catch { return fallback; }
  }
  return value as T;
}

function mapDbUser(row: any): User {
  return {
    id: String(row.user_id_string || row.id || ''),
    name: row.name ?? '',
    email: row.email ?? '',
    role: row.role === 'superadmin' ? 'superadmin' : 'mitra',
    phone: row.phone ?? '',
    organizationName: row.organizationName ?? row.organization_name ?? undefined,
    organizationLogo: row.organizationLogo ?? row.organization_logo ?? undefined,
    isVerified: row.is_verified != null ? Boolean(row.is_verified) : true,
    province: row.province ?? undefined,
    city: row.city ?? undefined,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
    avatar: row.avatar ?? undefined,
  };
}

function mapDbDisability(row: any): DisabilityMaster {
  return {
    id: String(row.disability_id_string ?? row.id),
    kode: row.kode ?? '',
    nama: row.nama ?? '',
    kategoriUtama: row.kategori_utama ?? '',
    deskripsi: row.deskripsi ?? '',
    metodePembelajaran: row.metode_pembelajaran ?? '',
    fasilitasRekomendasi: jsonParse<string[]>(row.fasilitas_rekomendasi, []),
    warnaHex: row.warna_hex ?? '#005a71',
    icon: row.icon ?? 'accessible',
    isAktif: Boolean(Number(row.is_aktif)),
    izinkanPublikasi: Boolean(Number(row.izinkan_publikasi)),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

function mapDbEventCategory(row: any): EventCategory {
  return {
    id: String(row.category_id_string ?? row.id),
    kode: row.kode ?? '',
    nama: row.nama ?? '',
    deskripsi: row.deskripsi ?? '',
    icon: row.icon ?? 'category',
    warnaHex: row.warna_hex ?? '#0284c7',
    isAktif: Boolean(row.is_aktif),
    urutan: Number(row.urutan ?? 0),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapDbCommunity(row: any): QuranCommunity {
  return {
    id: String(row.community_id_string ?? row.id),
    namaLembaga: row.nama_lembaga ?? '',
    kategoriDisabilitas: jsonParse<string[]>(row.kategori_disabilitas, []),
    provinsi: row.provinsi ?? '',
    kota: row.kota ?? '',
    alamatLengkap: row.alamat_lengkap ?? '',
    latitude: Number(row.latitude ?? 0),
    longitude: Number(row.longitude ?? 0),
    kontakWa: row.kontak_wa ?? '',
    kontakEmail: row.kontak_email ?? '',
    jumlahSantri: Number(row.jumlah_santri ?? 0),
    fasilitasTersedia: jsonParse<string[]>(row.fasilitas_tersedia, []),
    programUnggulan: row.program_unggulan ?? '',
    deskripsi: row.deskripsi ?? '',
    verified: Boolean(row.is_verified),
    activeEventsCount: Number(row.activeEventsCount ?? 0),
    logo: row.logo || row.user_org_logo || row.organization_logo || undefined,
  };
}


function mapDbTPQ(row: any): TPQProgram {
  return {
    id: String(row.program_id_string ?? row.id),
    mitraId: String(row.mitra_id_string ?? row.mitra_id ?? ''),
    mitraName: row.mitraName ?? row.name ?? '',
    mitraOrg: row.mitraOrg ?? row.organization_name ?? '',
    // Nomor WhatsApp penyelenggara (users.phone); dipakai tombol "Hubungi Penyelenggara" setelah peserta mendaftar.
    mitraPhone: row.mitraPhone ?? '',
    noWaLembaga: row.nomor_wa_lembaga ?? '',
    // Logo lembaga mitra penyelenggara (users.organization_logo), dipakai di kartu & halaman TPQ.
    mitraLogo: row.userOrgLogo ?? row.organization_logo ?? undefined,
    namaProgram: row.nama_program ?? '',
    jenisTPQ: row.jenis_tpq === 'braille' ? 'braille' : 'isyarat',
    deskripsiProgram: row.deskripsi_program ?? '',
    tujuanPembelajaran: row.tujuan_pembelajaran ?? '',
    targetPeserta: row.target_peserta ?? '',
    kuotaPeserta: Number(row.kuota_peserta ?? 0),
    materiPembelajaran: row.materi_pembelajaran ?? '',
    metodePembelajaran: row.metode_pembelajaran ?? '',
    kebutuhanFasilitas: jsonParse<string[]>(row.kebutuhan_fasilitas, []),
    frekuensiPertemuan: row.frekuensi_pertemuan ?? '',
    fotoDokumentasi: jsonParse<string[]>(row.foto_dokumentasi, []),
    hariPertemuan: jsonParse<string[]>(row.hari_pertemuan, []),
    jamMulai: row.jam_mulai ? String(row.jam_mulai).slice(0, 5) : null,
    jamSelesai: row.jam_selesai ? String(row.jam_selesai).slice(0, 5) : null,
    // DATE dari mysql2 bisa berupa objek Date; jangan gunakan String(date).slice()
    // karena hasil seperti 'Thu Oct 15' akan diparse browser sebagai tahun 2001.
    tanggalMulai: dateOnly(row.tanggal_mulai) || null,
    tanggalSelesai: dateOnly(row.tanggal_selesai) || null,
    batasPendaftaran: dateOnly(row.batas_pendaftaran) || null,
    benefitProgram: row.benefit_program ?? '',
    provinsi: row.provinsi ?? '',
    kota: row.kota ?? '',
    lokasiDanAlamat: row.lokasi_dan_alamat ?? '',
    latitude: Number(row.latitude ?? 0),
    longitude: Number(row.longitude ?? 0),
    status: row.status ?? 'menunggu_persetujuan',
    alasanPenolakan: row.alasan_penolakan ?? undefined,
    isAktif: Boolean(Number(row.is_aktif)),
    izinkanPublikasi: Boolean(Number(row.izinkan_publikasi)),
    jumlahPendaftar: Number(row.jumlah_pendaftar ?? 0),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  };
}

// MySQL DATE columns may arrive as JavaScript Date objects. String(date).slice(0, 10)
// produces values such as 'Tue Oct 13', which are not valid YYYY-MM-DD dates.
function dateOnly(value: any): string {
  if (value == null || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // Pool memakai dateStrings untuk kolom DATE, jadi Date di sini hanya muncul dari sumber lain.
    // Pakai komponen tanggal lokal (bukan UTC) agar tanggal kalender tidak bergeser satu hari di WIB.
    const y = value.getFullYear(), m = String(value.getMonth() + 1).padStart(2, '0'), d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const raw = String(value).trim();
  const iso = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

function normalizeEventDateAndTime(row: any) {
  const rawDate = dateOnly(row.tanggal_kegiatan ?? '');
  const legacy = rawDate.match(/^(\d{4}-\d{2}-\d{2})\s*\((\d{1,2}:\d{2})(?::\d{2})?\s*-\s*(\d{1,2}:\d{2})(?::\d{2})?\)$/);
  const date = legacy ? legacy[1] : rawDate;
  const start = row.waktu_mulai ?? row.waktuMulai ?? row.jamMulai ?? (legacy ? legacy[2] : null);
  const end = row.waktu_selesai ?? row.waktuSelesai ?? row.jamSelesai ?? (legacy ? legacy[3] : null);
  const toHHmm = (value: any) => value == null || value === '' ? '' : String(value).slice(0, 5);
  return { date, start: toHHmm(start), end: toHHmm(end) };
}

function mapDbEvent(row: any): TrainingProposal {
  const schedule = normalizeEventDateAndTime(row);
  return ({
    id: String(row.proposal_id_string ?? row.id),
    mitraId: row.mitra_id_string ?? undefined,
    mitraName: row.mitraName ?? undefined,
    mitraOrg: row.mitraOrg ?? row.mitra_org ?? '',
    namaKegiatan: row.nama_kegiatan ?? '',
    jenisEvent: row.jenis_event ?? '',
    deskripsiPelatihan: row.deskripsi_pelatihan ?? '',
    benefit: row.benefit ?? '',
    persyaratan: row.persyaratan ?? '',
    durasiProgram: row.durasi_program ?? '',
    batasPendaftaran: dateOnly(row.batas_pendaftaran),
    lokasiDanAlamat: row.lokasi_dan_alamat ?? '',
    provinsi: row.provinsi ?? '',
    kota: row.kota ?? '',
    latitude: Number(row.latitude ?? 0),
    longitude: Number(row.longitude ?? 0),
    tanggalKegiatan: schedule.date,
    tanggalBerakhirKegiatan: dateOnly(row.tanggal_berakhir_kegiatan) || undefined,
    waktuMulai: schedule.start,
    waktuSelesai: schedule.end,
    jamMulai: schedule.start,
    jamSelesai: schedule.end,
    targetDanKuotaPeserta: Number(row.target_dan_kuota_peserta ?? 0),
    kuotaDisetujui: row.kuota_disetujui == null ? undefined : Number(row.kuota_disetujui),
    kebutuhanPeserta: jsonParse<string[]>(row.kebutuhan_peserta, []),
    status: row.status ?? 'menunggu_persetujuan',
    alasanPenolakan: row.alasan_penolakan ?? undefined,
    tanggalPersetujuan: row.tanggal_persetujuan ? new Date(row.tanggal_persetujuan).toISOString() : undefined,
    linkPendaftaran: row.link_pendaftaran ?? undefined,
    publishMode: row.publish_mode ?? 'public',
    invitationToken: row.invitation_token ?? undefined,
    namaPretest: row.nama_pretest ?? undefined,
    namaPostest: row.nama_postest ?? undefined,
    narasumber: jsonParse<string[]>(row.narasumber, []),
    isAktif: Boolean(row.is_aktif),
    jumlahPendaftar: Number(row.jumlah_pendaftar ?? 0),
    mitraLogo: row.mitra_logo ?? row.mitraLogo ?? row.userOrgLogo ?? undefined,
    logoUrl: row.logo_url ?? row.logoUrl ?? row.mitra_logo ?? row.mitraLogo ?? row.userOrgLogo ?? undefined,
    isVerified: row.is_verified != null ? Boolean(row.is_verified) : true,
    isMitraResmi: row.is_mitra_resmi != null ? Boolean(row.is_mitra_resmi) : true,
    alurSeleksi: row.alur_seleksi ?? 'Seleksi Berkas & Verifikasi Khusus',
    kategoriDisabilitasUtama: row.kategori_disabilitas_utama ?? (
      (row.nama_kegiatan && (row.nama_kegiatan.toLowerCase().includes('braille') || row.nama_kegiatan.toLowerCase().includes('netra'))) ? 'Tunanetra' :
      (row.nama_kegiatan && (row.nama_kegiatan.toLowerCase().includes('isyarat') || row.nama_kegiatan.toLowerCase().includes('tuli') || row.nama_kegiatan.toLowerCase().includes('rungu'))) ? 'Tuli' :
      (row.nama_kegiatan && (row.nama_kegiatan.toLowerCase().includes('umum') || row.nama_kegiatan.toLowerCase().includes('non-disabilitas') || row.nama_kegiatan.toLowerCase().includes('pengajar'))) ? 'Umum / Non-Disabilitas' :
      (row.nama_kegiatan && row.nama_kegiatan.toLowerCase().includes('daksa')) ? 'Umum / Non-Disabilitas' :
      (row.nama_kegiatan && row.nama_kegiatan.toLowerCase().includes('autis')) ? 'Umum / Non-Disabilitas' : 'Umum / Non-Disabilitas'
    ),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    fotoDokumentasi: jsonParse<string[]>(row.foto_dokumentasi, []),
    eventCategoryId: row.event_category_id_string ?? undefined,
    disabilityId: row.disability_id_string ?? undefined,
  } as TrainingProposal);
}

function mapDbParticipant(row: any): Participant {
  return {
    id: String(row.participant_id_string ?? row.id),
    eventId: row.event_id_string ?? '',
    eventTitle: row.eventTitle ?? '',
    namaLengkap: row.nama_lengkap ?? '',
    noWa: row.no_wa ?? '',
    email: row.email ?? '',
    usia: Number(row.usia ?? 0),
    kategoriDisabilitas: row.kategori_disabilitas ?? '',
    kebutuhanFasilitas: jsonParse<string[]>(row.kebutuhan_fasilitas, []),
    catatanKhusus: row.catatan_khusus ?? '',
    statusKehadiran: row.status_kehadiran ?? 'terdaftar',
    jenisKelamin: row.jenis_kelamin ?? '',
    alamat: row.alamat ?? '',
    nilaiPretest: row.nilai_pretest == null ? null : Number(row.nilai_pretest),
    nilaiPostest: row.nilai_postest == null ? null : Number(row.nilai_postest),
    waktuDaftar: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

async function getPool() {
  const pool = await getDbPool();
  if (!pool) throw new Error('Database MySQL tidak tersedia.');
  return pool;
}

/**
 * Memastikan setiap akun Mitra mempunyai 1 record di quran_communities.
 *
 * Homepage membaca daftar Mitra dari quran_communities, bukan langsung dari users.
 * Karena itu users dan quran_communities harus selalu disinkronkan.
 */
async function ensureMitraCommunity(userIdString: string) {
  const pool = await getPool();
  const [userRows] = await pool.query(
    `SELECT id, user_id_string, name, email, phone, role,
            organization_name, organization_logo, province, city, address
       FROM users
      WHERE user_id_string = ?
      LIMIT 1`,
    [userIdString]
  );

  const user = Array.isArray(userRows) ? (userRows as any[])[0] : null;
  if (!user) throw new Error('Pengguna tidak ditemukan.');
  if (String(user.role) !== 'mitra') return null;

  const numericUserId = Number(user.id);
  const namaLembaga = String(user.organization_name || user.name || '').trim();
  const provinsi = String(user.province || '').trim();
  const kota = String(user.city || '').trim();
  const alamat = String(user.address || '').trim() || [kota, provinsi].filter(Boolean).join(', ');
  const kontakWa = String(user.phone || '').trim();
  const kontakEmail = String(user.email || '').trim().toLowerCase();
  const logo = user.organization_logo ? String(user.organization_logo) : null;

  if (!namaLembaga) {
    throw new Error('Nama lembaga mitra belum tersedia.');
  }

  const [existingRows] = await pool.query(
    `SELECT id, community_id_string
       FROM quran_communities
      WHERE user_id = ? OR nama_lembaga = ?
      ORDER BY CASE WHEN user_id = ? THEN 0 ELSE 1 END, id ASC
      LIMIT 1`,
    [numericUserId, namaLembaga, numericUserId]
  );

  const existing = Array.isArray(existingRows) ? (existingRows as any[])[0] : null;

  if (existing) {
    await pool.query(
      `UPDATE quran_communities
          SET user_id = ?,
              nama_lembaga = ?,
              provinsi = ?,
              kota = ?,
              alamat_lengkap = ?,
              kontak_wa = ?,
              kontak_email = ?,
              logo = ?,
              is_verified = TRUE,
              updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`,
      [
        numericUserId,
        namaLembaga,
        provinsi,
        kota,
        alamat,
        kontakWa,
        kontakEmail || null,
        logo,
        existing.id,
      ]
    );

    return String(existing.community_id_string || existing.id);
  }

  const communityId = `comm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  await pool.query(
    `INSERT INTO quran_communities
      (community_id_string, user_id, nama_lembaga, kategori_disabilitas,
       provinsi, kota, alamat_lengkap, latitude, longitude, kontak_wa,
       kontak_email, jumlah_santri, fasilitas_tersedia, program_unggulan,
       deskripsi, logo, is_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
    [
      communityId,
      numericUserId,
      namaLembaga,
      JSON.stringify([]),
      provinsi,
      kota,
      alamat,
      0,
      0,
      kontakWa,
      kontakEmail || null,
      0,
      JSON.stringify([]),
      '',
      `Mitra resmi ${namaLembaga}`,
      logo,
    ]
  );

  return communityId;
}

/**
 * Backfill untuk akun Mitra lama yang sudah ada di users tetapi belum mempunyai
 * record quran_communities. Aman dijalankan berulang kali karena helper di atas
 * akan memperbarui record yang sudah ada dan hanya membuat yang belum ada.
 */
async function syncAllMitraCommunities() {
  try {
    const pool = await getPool();
    const [rows] = await pool.query(
      `SELECT user_id_string
         FROM users
        WHERE role = 'mitra'
        ORDER BY id ASC`
    );

    let synced = 0;
    for (const row of rows as any[]) {
      try {
        await ensureMitraCommunity(String(row.user_id_string));
        synced++;
      } catch (error) {
        console.warn(
          `[Mitra Sync] Gagal sinkronisasi ${row.user_id_string}:`,
          error instanceof Error ? error.message : String(error)
        );
      }
    }

    console.log(`[Mitra Sync] ${synced}/${Array.isArray(rows) ? rows.length : 0} akun Mitra tersinkronisasi ke quran_communities.`);
  } catch (error) {
    console.error('[Mitra Sync] Gagal melakukan sinkronisasi Mitra:', error);
  }
}

// ======================== SYSTEM LOG: IDENTITAS PELAKU ========================
// Setiap log menyimpan ID akun pelaku + salinan email/kontak/organisasi saat kejadian.
// Salinan dipakai bila akun kemudian dihapus; selama akun masih ada, data terbaru dari
// tabel users yang ditampilkan (lihat LOG_SELECT).
interface LogActor {
  id: string | null;
  name: string;
  role: string;
  email: string | null;
  phone: string | null;
  organizationName: string | null;
}

interface LogRequestContext {
  /** Mengambil akun dari cookie sesi request ini (di-cache; hanya query DB bila dibutuhkan). */
  resolveActor: () => Promise<LogActor | null>;
}

// Konteks per-request: addSystemLog() dapat mengetahui siapa yang sedang login walaupun
// pemanggilnya hanya mengirim nama tetap seperti 'Pengguna' atau 'Super Administrator'.
const logRequestContext = new AsyncLocalStorage<LogRequestContext>();

function actorFromUser(user: any): LogActor {
  const organization = user?.organizationName ?? user?.organization_name;
  return {
    id: user?.id != null && user.id !== '' ? String(user.id) : null,
    name: String(user?.name || 'Pengguna'),
    role: String(user?.role || 'mitra'),
    email: user?.email ? String(user.email) : null,
    phone: user?.phone ? String(user.phone) : null,
    organizationName: organization ? String(organization) : null,
  };
}

// Nama modul lama/tidak konsisten dipetakan ke modul standar agar filter di Logs Sistem lengkap.
const LOG_MODULE_ALIASES: Record<string, string> = {
  'Kategori Event': 'categories',
  'Sertifikasi': 'certificates',
  'users': 'system',
};
function normalizeLogModule(module: string): string {
  const value = String(module || 'system').trim().slice(0, 100) || 'system';
  return LOG_MODULE_ALIASES[value] || value;
}

const LOG_STATUSES = ['success', 'info', 'warning', 'error'] as const;

let systemLogSchemaPromise: Promise<void> | null = null;
function ensureSystemLogSchema(pool: any): Promise<void> {
  if (!systemLogSchemaPromise) {
    systemLogSchemaPromise = (async () => {
      await ensureColumn(pool, 'system_logs', 'user_id', 'VARCHAR(50) NULL');
      await ensureColumn(pool, 'system_logs', 'user_email', 'VARCHAR(255) NULL');
      await ensureColumn(pool, 'system_logs', 'user_phone', 'VARCHAR(30) NULL');
      await ensureColumn(pool, 'system_logs', 'user_organization', 'VARCHAR(255) NULL');
      const [idx] = await pool.query(
        "SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'system_logs' AND INDEX_NAME = 'idx_logs_user_id'"
      );
      if (!Number((idx as any[])[0]?.n)) await pool.query('ALTER TABLE system_logs ADD INDEX idx_logs_user_id (user_id)');

      // Backfill log lama: hubungkan ke akun hanya bila nama + peran cocok dengan TEPAT SATU akun,
      // agar log tidak salah dikaitkan ke orang lain yang kebetulan bernama sama.
      try {
        await pool.query(
          `UPDATE system_logs l
             JOIN (SELECT name, role, MIN(user_id_string) AS uid, MIN(email) AS email,
                          MIN(phone) AS phone, MIN(organization_name) AS organization
                     FROM users GROUP BY name, role HAVING COUNT(*) = 1) u
               ON u.name = l.user AND u.role = l.user_role
              SET l.user_id = u.uid, l.user_email = u.email,
                  l.user_phone = u.phone, l.user_organization = u.organization
            WHERE l.user_id IS NULL`
        );
      } catch (error) {
        console.warn('[System Log] Backfill identitas log lama dilewati:', error instanceof Error ? error.message : String(error));
      }
    })().catch((error) => {
      systemLogSchemaPromise = null; // izinkan percobaan ulang pada pemanggilan berikutnya
      throw error;
    });
  }
  return systemLogSchemaPromise;
}

/**
 * Mencatat satu aktivitas. Urutan penentuan pelaku:
 *   1) options.actor / options.userId (eksplisit, mis. saat login atau OTP yang belum punya sesi)
 *   2) akun dari cookie sesi request yang sedang berjalan
 *   3) nama/peran yang dikirim pemanggil (pengunjung, sistem)
 * Mengembalikan ID log, atau null bila gagal disimpan.
 */
async function addSystemLog(
  user: string,
  userRole: string,
  action: string,
  module: string,
  details: string,
  status: SystemLog['status'] = 'info',
  options: { actor?: LogActor | null; userId?: string | null } = {}
): Promise<string | null> {
  try {
    const pool = await getPool();
    let schemaReady = true;
    try {
      await ensureSystemLogSchema(pool);
    } catch (error) {
      schemaReady = false;
      console.error('[System Log] Gagal menyiapkan kolom identitas, log disimpan tanpa detail pelaku:', error);
    }

    let actor: LogActor | null = options.actor ?? null;
    if (!actor && options.userId) {
      const found = await getUserById(String(options.userId));
      actor = found ? actorFromUser(found) : null;
    }
    if (!actor) actor = (await logRequestContext.getStore()?.resolveActor()) ?? null;

    const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const finalUser = actor?.name || user || 'Sistem';
    const finalRole = actor?.role || userRole || 'system';
    const finalModule = normalizeLogModule(module);
    if (schemaReady) {
      await pool.query(
        `INSERT INTO system_logs
          (log_id_string, user, user_role, action, module, details, status,
           user_id, user_email, user_phone, user_organization)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, finalUser, finalRole, action, finalModule, details, status,
         actor?.id ?? null, actor?.email ?? null, actor?.phone ?? null, actor?.organizationName ?? null]
      );
    } else {
      await pool.query(
        `INSERT INTO system_logs (log_id_string, user, user_role, action, module, details, status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, finalUser, finalRole, action, finalModule, details, status]
      );
    }
    return id;
  } catch (error) {
    console.error('[System Log] error:', error);
    return null;
  }
}

// Tabel terpisah untuk jejak penghapusan. Data di tabel ini tidak pernah
// dihapus oleh endpoint Logs Sistem, termasuk saat seluruh log biasa dibersihkan.
let deletionAuditTableReady = false;
async function ensureDeletionAuditTable(pool: any) {
  if (deletionAuditTableReady) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS system_log_deletion_audit (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    audit_id VARCHAR(64) NOT NULL,
    timestamp TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actor_user_id VARCHAR(100) NULL,
    actor_name VARCHAR(255) NOT NULL,
    actor_role VARCHAR(50) NOT NULL,
    action VARCHAR(100) NOT NULL,
    target_log_id VARCHAR(50) NULL,
    deleted_count INT UNSIGNED NOT NULL DEFAULT 0,
    details TEXT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_system_log_deletion_audit_id (audit_id),
    KEY idx_system_log_deletion_audit_timestamp (timestamp)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  deletionAuditTableReady = true;
}

async function addPermanentDeletionAudit(
  pool: any,
  actor: any,
  action: string,
  targetLogId: string | null,
  deletedCount: number,
  details: string
) {
  await ensureDeletionAuditTable(pool);
  const auditId = `permanent_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  await pool.query(
    `INSERT INTO system_log_deletion_audit
      (audit_id, actor_user_id, actor_name, actor_role, action, target_log_id, deleted_count, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [auditId, actor?.id || null, actor?.name || 'Tidak diketahui', actor?.role || 'superadmin', action, targetLogId, deletedCount, details]
  );
}

async function getUserById(userId: string) {
  const pool = await getPool();
  const [rows] = await pool.query(
    `SELECT user_id_string AS id, name, email, role, phone,
            organization_name AS organizationName, organization_logo AS organizationLogo, province, city, address, avatar,
            created_at AS createdAt
     FROM users WHERE user_id_string = ? OR id = ? LIMIT 1`,
    [userId, Number(userId) || 0]
  );
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return mapDbUser(rows[0]);
}

async function requireSuperAdmin(req: express.Request, res: express.Response) {
  const sessionUserId = readSessionUserId(req);
  if (!sessionUserId) {
    res.status(401).json({ error: 'Silakan login sebagai Super Admin.' });
    return null;
  }
  const user = await getUserById(sessionUserId);
  if (!user || user.role !== 'superadmin') {
    res.status(403).json({ error: 'Logs Sistem hanya dapat diakses oleh Super Admin.' });
    return null;
  }
  return user;
}

// Audit middleware: catat setiap mutasi API setelah request berhasil diproses.
// Ini menjadi pengaman terpusat agar endpoint baru tidak lupa menulis audit log.
const auditModuleForPath = (pathname: string): string => {
  if (/\/(auth|users)/.test(pathname)) return 'auth';
  if (pathname.startsWith('/hadir')) return 'kehadiran';
  if (pathname.includes('/events')) return 'events';
  if (pathname.includes('/tpq')) return 'tpq';
  if (pathname.includes('/participants')) return 'participants';
  if (pathname.includes('/disabilities')) return 'disability';
  if (pathname.includes('/event-categories')) return 'categories';
  if (pathname.includes('/communities')) return 'communities';
  if (pathname.includes('/articles') || pathname.includes('/article-')) return 'articles';
  if (pathname.includes('/bank-soal')) return 'bank-soal';
  if (pathname.includes('/kosakata-isyarat')) return 'kosakata-isyarat';
  if (pathname.startsWith('/certificates')) return 'certificates';
  if (pathname.includes('/test/')) return 'assessment';
  if (pathname.includes('/evaluasi')) return 'evaluasi';
  if (pathname.includes('/app-settings')) return 'settings';
  return 'system';
};

const auditActionForRequest = (method: string, pathname: string): string => {
  if (/\/(approve|reject|publish)$/.test(pathname)) {
    const action = pathname.endsWith('/approve') ? 'Persetujuan' : pathname.endsWith('/reject') ? 'Penolakan' : 'Perubahan Publikasi';
    return action;
  }
  if (method === 'POST') return 'Tambah Data';
  if (method === 'DELETE') return 'Hapus Data';
  if (method === 'PUT' || method === 'PATCH') return 'Ubah Data';
  return 'Aktivitas Data';
};

// Konteks pelaku per-request untuk addSystemLog(). Harus dipasang SEBELUM middleware audit & semua route.
app.use('/api', (req, _res, next) => {
  let cached: Promise<LogActor | null> | null = null;
  const resolveActor = () => {
    if (!cached) {
      cached = (async () => {
        const sessionUserId = readSessionUserId(req);
        if (!sessionUserId) return null;
        const found = await getUserById(sessionUserId);
        return found ? actorFromUser(found) : null;
      })().catch(() => null);
    }
    return cached;
  };
  logRequestContext.run({ resolveActor }, () => next());
});

app.use('/api', (req, res, next) => {
  const method = req.method.toUpperCase();
  const pathname = req.path;
  const requestContext = logRequestContext.getStore();
  const hasDedicatedAudit =
    pathname.startsWith('/auth/') || pathname.startsWith('/users') || pathname === '/app-settings' ||
    pathname.startsWith('/event-categories') ||
    (pathname === '/events' && method === 'POST') || /\/events\/[^/]+\/(approve|reject)$/.test(pathname) ||
    /\/tpq\/[^/]+\/(approve|reject|publish)$/.test(pathname);
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) || pathname.startsWith('/logs') ||
      pathname === '/public/visit' || pathname === '/public/track' || pathname === '/test/link/info' || pathname === '/test/link/lookup' || pathname === '/evaluasi/lookup' || pathname.startsWith('/hadir/') || hasDedicatedAudit) {
    return next();
  }

  const startedAt = Date.now();
  res.once('finish', () => {
    if (res.statusCode < 200 || res.statusCode >= 400) return;
    void (async () => {
      try {
        const actor = (await requestContext?.resolveActor()) ?? null;
        const actorName = actor?.name || 'Pengunjung';
        const actorRole: string = actor?.role || 'guest';

        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const fields = Object.keys(body).filter((key) => !/password|token|otp|secret|email|phone|logo|image|file|base64/i.test(key));
        const pathParts = pathname.split('/').filter(Boolean);
        const resourceId = req.params?.id || (pathParts.length >= 2 ? pathParts[1] : '');
        const resourceName = body.namaKegiatan || body.namaProgram || body.namaLengkap || body.nama || body.name || body.title || body.applicationName || '';
        const moduleName = auditModuleForPath(pathname);
        const action = auditActionForRequest(method, pathname);
        const operation = method === 'POST' ? 'menambahkan' : method === 'DELETE' ? 'menghapus' : 'memperbarui';
        const target = resourceName ? `data "${String(resourceName).slice(0, 100)}"` : `data pada ${pathname}`;
        const changedFields = (method === 'PUT' || method === 'PATCH') && fields.length
          ? ` Kolom yang dikirim: ${fields.join(', ')}.`
          : '';
        const duration = Date.now() - startedAt;
        await addSystemLog(
          actorName,
          actorRole,
          action,
          moduleName,
          `${actorName} ${operation} ${target}${resourceId && !resourceName ? ` (ID: ${resourceId})` : ''}.${changedFields} HTTP ${method} ${res.statusCode} dalam ${duration} ms.`,
          'success',
          { actor }
        );
      } catch (error) {
        console.error('[Audit Middleware] Gagal mencatat aktivitas:', error);
      }
    })();
  });
  next();
});

// ======================== AUTH ========================

app.get('/api/auth/current', async (req, res) => {
  try {
    const sessionUserId = readSessionUserId(req);
    if (!sessionUserId) return res.json({ user: null });
    const user = await getUserById(sessionUserId);
    if (!user) clearSessionCookie(res);
    return res.json({ user: user || null });
  } catch (error) {
    console.error('[Auth Current] error:', error);
    return res.status(500).json({ error: 'Gagal membaca sesi pengguna dari MySQL.' });
  }
});

// Menyelesaikan link pendek Google Maps (maps.app.goo.gl) menjadi link lengkap agar koordinat bisa dibaca.
// Hanya host Google yang diizinkan (termasuk pada setiap redirect) untuk mencegah SSRF.
function findMapsCoordinates(raw: string): { latitude: number; longitude: number } | null {
  let text = raw;
  try { text = decodeURIComponent(decodeURIComponent(raw)); } catch { try { text = decodeURIComponent(raw); } catch { /* biarkan */ } }
  text = text.replace(/\\u003d/g, '=').replace(/\\u0026/g, '&');
  const num = '(-?\\d{1,3}\\.\\d+)';
  const patterns = [
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`@${num},${num}`),
    new RegExp(`center=${num},${num}`),
    new RegExp(`[?&](?:q|query|ll|destination)=${num},${num}`),
    new RegExp(`\\[null,null,${num},${num}\\]`),
  ];
  for (const pattern of patterns) {
    const m = text.match(pattern);
    if (!m) continue;
    const latitude = Number(m[1]);
    const longitude = Number(m[2]);
    if (latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180) return { latitude, longitude };
  }
  return null;
}

const GOOGLE_MAPS_HOST = /(^|\.)(google\.[a-z.]+|goo\.gl|g\.co)$/i;
app.get('/api/maps/resolve', async (req, res) => {
  try {
    let current = String(req.query.url || '').trim();
    if (!current) return res.status(400).json({ error: 'Link Google Maps wajib diisi.' });
    for (let hop = 0; hop < 6; hop++) {
      let parsed: URL;
      try { parsed = new URL(current); } catch { return res.status(400).json({ error: 'Link tidak valid.' }); }
      if (!/^https?:$/.test(parsed.protocol) || !GOOGLE_MAPS_HOST.test(parsed.hostname)) {
        return res.status(400).json({ error: 'Hanya link Google Maps yang diperbolehkan.' });
      }
      const response = await fetch(parsed.toString(), {
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EventForDisabilityBot/1.0)' },
      });
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        current = new URL(location, parsed).toString();
        continue;
      }
      const finalUrl = parsed.toString();
      // Cadangan: bila URL akhir tidak memuat koordinat, cari koordinat di isi halaman.
      const fromUrl = findMapsCoordinates(finalUrl);
      if (fromUrl) return res.json({ url: finalUrl, ...fromUrl });
      const html = (await response.text()).slice(0, 2_000_000);
      const fromHtml = findMapsCoordinates(html);
      return res.json({ url: finalUrl, ...(fromHtml || {}) });
    }
    return res.json({ url: current });
  } catch {
    return res.status(502).json({ error: 'Gagal membuka link Google Maps.' });
  }
});

/**
 * Memvalidasi token Cloudflare Turnstile di server.
 * Secret key hanya boleh berada di environment backend.
 */
async function verifyTurnstileToken(token: unknown, remoteIp?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret || typeof token !== 'string' || !token.trim()) {
    return false;
  }

  try {
    const form = new URLSearchParams({
      secret,
      response: token,
    });
    if (remoteIp) form.set('remoteip', remoteIp);

    const response = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!response.ok) return false;

    const result = await response.json() as { success?: boolean };
    return result.success === true;
  } catch (error) {
    console.error('[Turnstile] Validasi gagal:', error);
    return false;
  }
}

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });

    // Validasi wajib dilakukan di backend sebelum kredensial diperiksa.
    const turnstileValid = await verifyTurnstileToken(
      req.body?.turnstileToken,
      req.ip
    );
    if (!turnstileValid) {
      return res.status(403).json({
        error: 'Verifikasi keamanan gagal atau kedaluwarsa. Silakan ulangi verifikasi.',
      });
    }

    const pool = await getPool();
    const [rows] = await pool.query(
      `SELECT user_id_string AS id, name, email, password, role, phone,
              organization_name AS organizationName, organization_logo AS organizationLogo, province, city, address, avatar,
              created_at AS createdAt
       FROM users WHERE LOWER(email) = ? LIMIT 1`,
      [email]
    );
    if (!Array.isArray(rows) || rows.length === 0) return res.status(401).json({ error: 'Email Atau Password Salah.' });

    const dbUser = rows[0] as any;
    if (!dbUser.password || !(await bcrypt.compare(password, dbUser.password))) {
      // Hanya akun yang terdaftar yang dicatat agar percobaan acak tidak membanjiri tabel log.
      await addSystemLog(dbUser.name, dbUser.role, 'Login Gagal', 'auth', `Percobaan login ke akun ${dbUser.email} gagal: kata sandi salah.`, 'warning', { actor: actorFromUser(dbUser) });
      return res.status(401).json({ error: 'Kata sandi tidak valid. Periksa kembali kata sandi Anda.' });
    }

    setSessionCookie(res, String(dbUser.id));
    const { password: _password, ...safeUser } = dbUser;
    await addSystemLog(dbUser.name, dbUser.role, 'Login', 'auth', `Pengguna ${dbUser.email} berhasil login.`, 'success', { actor: actorFromUser(dbUser) });
    return res.json({ success: true, user: safeUser, message: `Selamat datang kembali, ${dbUser.name}` });
  } catch (error) {
    console.error('[Auth Login] error:', error);
    return res.status(500).json({ error: 'Terjadi kesalahan saat proses login.' });
  }
});

app.post('/api/auth/change-password', async (req, res) => {
  try {
    const { userId, currentPassword, newPassword, confirmPassword } = req.body ?? {};
    if (!userId) return res.status(400).json({ error: 'User ID wajib disertakan.' });
    if (!newPassword || String(newPassword).length < 6) return res.status(400).json({ error: 'Kata sandi baru minimal harus terdiri dari 6 karakter.' });
    if (newPassword !== confirmPassword) return res.status(400).json({ error: 'Konfirmasi kata sandi baru tidak sesuai.' });

    const pool = await getPool();
    const [rows] = await pool.query(
      `SELECT user_id_string AS id, name, role, password FROM users WHERE user_id_string = ? LIMIT 1`,
      [String(userId)]
    );
    if (!Array.isArray(rows) || rows.length === 0) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });

    const target = rows[0] as any;
    if (!currentPassword || !(await bcrypt.compare(currentPassword, target.password))) {
      return res.status(400).json({ error: 'Kata sandi saat ini tidak cocok.' });
    }

    const newHash = await bcrypt.hash(String(newPassword), 12);
    await pool.query('UPDATE users SET password = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id_string = ?', [newHash, String(userId)]);
    await addSystemLog(target.name, target.role, 'Perubahan Password', 'auth', `Password pengguna ${target.name} diperbarui.`, 'success', { userId: String(target.id) });
    return res.json({ success: true, message: `Kata sandi untuk ${target.name} berhasil diperbarui.` });
  } catch (error) {
    console.error('[Auth Change Password] error:', error);
    return res.status(500).json({ error: 'Gagal memperbarui kata sandi.' });
  }
});

// ======================== LUPA PASSWORD (OTP LEWAT EMAIL) ========================
// Alur: forgot-password (kirim OTP) -> verify-otp (kode benar -> dapat resetToken)
//       -> reset-password (resetToken + kata sandi baru).
// Keamanan: OTP & token disimpan sebagai HMAC (bukan teks asli), kedaluwarsa, dibatasi
// percobaan, sekali pakai, dan respons tidak membocorkan apakah email terdaftar.
const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_COOLDOWN_SECONDS = 60;
const OTP_MAX_PER_HOUR = 5;
const RESET_TOKEN_TTL_MINUTES = 10;
const MIN_PASSWORD_LENGTH = 6;
const OTP_PEPPER = process.env.OTP_PEPPER || process.env.GMAIL_APP_PASSWORD || 'ganti-OTP_PEPPER-di-env';
if (!process.env.OTP_PEPPER) {
  console.warn('[Auth] OTP_PEPPER belum diisi di .env. Isi dengan teks acak panjang sebelum online.');
}

const hmac = (value: string) => crypto.createHmac('sha256', OTP_PEPPER).update(value).digest('hex');
const safeEqualHex = (a: string, b: string) => {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;
const FORGOT_SENT_MESSAGE = 'Kode OTP telah dikirim ke email Anda. Periksa kotak masuk atau folder Spam.';
const EMAIL_NOT_REGISTERED_MESSAGE = 'Email tidak terdaftar. Pastikan email sama dengan yang dipakai pada akun Mitra atau Super Admin.';
const OTP_FAIL_MESSAGE = 'Kode OTP salah atau sudah kedaluwarsa. Silakan minta kode baru bila perlu.';

// Pembatas sederhana per IP (di memori; cukup untuk satu server).
const forgotIpHits = new Map<string, { count: number; resetAt: number }>();
function isIpLimited(ip: string, max = 30, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const entry = forgotIpHits.get(ip);
  if (!entry || entry.resetAt < now) {
    forgotIpHits.set(ip, { count: 1, resetAt: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

async function ensurePasswordResetTable() {
  const pool = await getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS password_resets (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NOT NULL,
      otp_hash CHAR(64) NOT NULL,
      attempts INT UNSIGNED NOT NULL DEFAULT 0,
      expires_at DATETIME NOT NULL,
      verified_at DATETIME NULL,
      reset_token_hash CHAR(64) NULL,
      token_expires_at DATETIME NULL,
      used_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_pr_user (user_id, created_at),
      KEY idx_pr_token (reset_token_hash),
      CONSTRAINT fk_pr_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function findUserByEmail(email: string) {
  const pool = await getPool();
  const [rows] = await pool.query(
    'SELECT id, user_id_string, name, email, role FROM users WHERE LOWER(email) = ? LIMIT 1',
    [email]
  );
  return Array.isArray(rows) && rows.length ? (rows[0] as any) : null;
}

// 1) Minta OTP
app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!EMAIL_PATTERN.test(email)) return res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
    // Karena sistem memberi tahu email terdaftar/tidak, batasi percobaan per IP agar daftar email tidak bisa ditebak massal.
    if (isIpLimited(`forgot:${req.ip || 'unknown'}`, 10)) {
      return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.' });
    }

    const user = await findUserByEmail(email);
    if (!user || !isRealEmail(user.email)) return res.status(404).json({ error: EMAIL_NOT_REGISTERED_MESSAGE });

    const pool = await getPool();
    const [recent] = await pool.query(
      `SELECT
         SUM(created_at > (NOW() - INTERVAL ? SECOND)) AS in_cooldown,
         SUM(created_at > (NOW() - INTERVAL 1 HOUR)) AS in_hour
       FROM password_resets WHERE user_id = ?`,
      [OTP_COOLDOWN_SECONDS, user.id]
    );
    const stat = (recent as any[])[0] || {};
    if (Number(stat.in_cooldown || 0) > 0) {
      return res.status(429).json({ error: `Kode OTP baru saja dikirim. Tunggu ${OTP_COOLDOWN_SECONDS} detik sebelum meminta lagi.` });
    }
    if (Number(stat.in_hour || 0) >= OTP_MAX_PER_HOUR) {
      return res.status(429).json({ error: 'Permintaan OTP sudah mencapai batas per jam. Coba lagi nanti.' });
    }

    const otp = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    await pool.query('UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [user.id]);
    const [inserted] = await pool.query(
      `INSERT INTO password_resets (user_id, otp_hash, expires_at)
       VALUES (?, ?, NOW() + INTERVAL ? MINUTE)`,
      [user.id, hmac(`otp:${user.id}:${otp}`), OTP_TTL_MINUTES]
    );
    const resetId = (inserted as any).insertId;

    // Kirim email dan tunggu hasilnya (maksimal 20 detik) agar pengguna tahu bila pengiriman gagal.
    try {
      await Promise.race([
        sendOtpEmail({ to: user.email, nama: user.name, otp, minutes: OTP_TTL_MINUTES }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Pengiriman email melebihi batas waktu.')), 20000)),
      ]);
    } catch (mailError: any) {
      console.error('[Forgot Password] Gagal mengirim OTP:', mailError?.message || mailError);
      await pool.query('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [resetId]);
      await addSystemLog(user.name, user.role, 'Gagal kirim OTP', 'auth', `OTP reset password untuk ${user.email} gagal dikirim.`, 'error', { userId: String(user.user_id_string) });
      return res.status(502).json({ error: 'Email OTP gagal dikirim. Coba lagi beberapa saat lagi atau hubungi administrator.' });
    }
    await addSystemLog(user.name, user.role, 'Minta OTP reset password', 'auth', `OTP reset password dikirim ke ${user.email}.`, 'info', { userId: String(user.user_id_string) });

    return res.json({ success: true, message: FORGOT_SENT_MESSAGE });
  } catch (error) {
    console.error('[Forgot Password] error:', error);
    return res.status(500).json({ error: 'Gagal memproses permintaan. Silakan coba lagi.' });
  }
});

// 2) Verifikasi OTP -> resetToken
app.post('/api/auth/verify-otp', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
    if (!EMAIL_PATTERN.test(email) || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: 'Kode OTP harus 6 digit angka.' });
    }
    if (isIpLimited(`verify:${req.ip || 'unknown'}`, 60)) {
      return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.' });
    }

    const user = await findUserByEmail(email);
    if (!user) return res.status(400).json({ error: OTP_FAIL_MESSAGE });

    const pool = await getPool();
    const [rows] = await pool.query(
      `SELECT id, otp_hash, attempts FROM password_resets
       WHERE user_id = ? AND used_at IS NULL AND verified_at IS NULL AND expires_at > NOW()
       ORDER BY id DESC LIMIT 1`,
      [user.id]
    );
    const record = Array.isArray(rows) && rows.length ? (rows[0] as any) : null;
    if (!record || Number(record.attempts) >= OTP_MAX_ATTEMPTS) {
      if (record) await pool.query('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [record.id]);
      return res.status(400).json({ error: OTP_FAIL_MESSAGE });
    }

    if (!safeEqualHex(String(record.otp_hash), hmac(`otp:${user.id}:${otp}`))) {
      const attempts = Number(record.attempts) + 1;
      await pool.query(
        'UPDATE password_resets SET attempts = ?, used_at = IF(? >= ?, NOW(), used_at) WHERE id = ?',
        [attempts, attempts, OTP_MAX_ATTEMPTS, record.id]
      );
      await addSystemLog(user.name, user.role, 'OTP salah', 'auth', `OTP reset password salah untuk ${user.email}.`, 'warning', { userId: String(user.user_id_string) });
      return res.status(400).json({ error: OTP_FAIL_MESSAGE });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    await pool.query(
      `UPDATE password_resets
       SET verified_at = NOW(), reset_token_hash = ?, token_expires_at = NOW() + INTERVAL ? MINUTE
       WHERE id = ?`,
      [hmac(`token:${user.id}:${resetToken}`), RESET_TOKEN_TTL_MINUTES, record.id]
    );
    return res.json({ success: true, resetToken });
  } catch (error) {
    console.error('[Verify OTP] error:', error);
    return res.status(500).json({ error: 'Gagal memverifikasi kode OTP.' });
  }
});

// 3) Atur kata sandi baru
app.post('/api/auth/reset-password', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const resetToken = typeof req.body?.resetToken === 'string' ? req.body.resetToken : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';
    if (!EMAIL_PATTERN.test(email) || !/^[0-9a-f]{64}$/.test(resetToken)) {
      return res.status(400).json({ error: 'Sesi reset tidak valid. Ulangi dari awal.' });
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.` });
    }
    if (newPassword !== confirmPassword) return res.status(400).json({ error: 'Konfirmasi kata sandi tidak sama.' });

    const user = await findUserByEmail(email);
    const expired = { error: 'Sesi reset sudah kedaluwarsa. Silakan minta kode OTP baru.' };
    if (!user) return res.status(400).json(expired);

    const pool = await getPool();
    const [rows] = await pool.query(
      `SELECT id, reset_token_hash FROM password_resets
       WHERE user_id = ? AND used_at IS NULL AND verified_at IS NOT NULL
         AND token_expires_at > NOW() AND reset_token_hash IS NOT NULL
       ORDER BY id DESC LIMIT 1`,
      [user.id]
    );
    const record = Array.isArray(rows) && rows.length ? (rows[0] as any) : null;
    if (!record || !safeEqualHex(String(record.reset_token_hash), hmac(`token:${user.id}:${resetToken}`))) {
      return res.status(400).json(expired);
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    await pool.query('UPDATE users SET password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [newHash, user.id]);
    await pool.query('UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [user.id]);
    await addSystemLog(user.name, user.role, 'Reset password (OTP)', 'auth', `Kata sandi ${user.email} berhasil diatur ulang lewat OTP email.`, 'success', { userId: String(user.user_id_string) });
    return res.json({ success: true, message: 'Kata sandi berhasil diperbarui. Silakan login dengan kata sandi baru.' });
  } catch (error) {
    console.error('[Reset Password] error:', error);
    return res.status(500).json({ error: 'Gagal mengatur ulang kata sandi.' });
  }
});

app.post('/api/auth/logout', async (_req, res) => {
  try {
    const actor = await logRequestContext.getStore()?.resolveActor();
    if (actor) {
      await addSystemLog(actor.name, actor.role, 'Logout', 'auth', `Pengguna ${actor.email || actor.name} keluar dari sesi.`, 'info', { actor });
    }
  } catch (error) {
    console.error('[Auth Logout] Gagal mencatat log:', error);
  }
  clearSessionCookie(res);
  return res.json({ success: true, message: 'Berhasil keluar dari sesi.' });
});

app.post('/api/auth/switch', (_req, res) => {
  // Endpoint lama memungkinkan pergantian akun hanya dengan mengirim userId.
  // Nonaktifkan agar pengguna tidak dapat menyamar sebagai akun lain.
  return res.status(403).json({ error: 'Pergantian akun melalui endpoint ini dinonaktifkan. Silakan login kembali.' });
});

// ======================== USERS ========================

app.get('/api/users', async (req, res) => {
  try {
    const pool = await getPool();
    const role = typeof req.query.role === 'string' ? req.query.role : '';
    const params: string[] = [];
    let sql = `SELECT user_id_string AS id, name, email, role, phone,
                      organization_name AS organizationName, organization_logo AS organizationLogo, province, city, address, avatar,
                      created_at AS createdAt
               FROM users`;
    if (role === 'superadmin' || role === 'mitra') {
      sql += ' WHERE role = ?';
      params.push(role);
    }
    sql += ' ORDER BY created_at DESC, id DESC';
    const [rows] = await pool.query(sql, params);
    return res.json({ users: Array.isArray(rows) ? rows.map(mapDbUser) : [] });
  } catch (error) {
    console.error('[Users GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil data pengguna dari MySQL.' });
  }
});

async function createUserAccount(req: express.Request, res: express.Response, role: User['role']) {
  try {
    const {
      name,
      email,
      phone,
      organizationName,
      organizationLogo,
      province,
      city,
      address,
    } = req.body ?? {};

    if (!name || !email) {
      return res.status(400).json({ error: 'Nama dan Email wajib diisi.' });
    }

    if (role === 'mitra' && !organizationName) {
      return res.status(400).json({ error: 'Nama lembaga mitra wajib diisi.' });
    }

    const pool = await getPool();
    const cleanEmail = String(email).trim().toLowerCase();

    const [existing] = await pool.query(
      'SELECT user_id_string FROM users WHERE LOWER(email) = ? LIMIT 1',
      [cleanEmail]
    );

    if (Array.isArray(existing) && existing.length) {
      return res.status(409).json({ error: 'Email sudah terdaftar dalam sistem.' });
    }

    const id = `usr_${role}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const hash = await bcrypt.hash('password123', 12);

    await pool.query(
      `INSERT INTO users
        (user_id_string, name, email, password, role, phone,
         organization_name, organization_logo, province, city, address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        String(name).trim(),
        cleanEmail,
        hash,
        role,
        phone ? String(phone).trim() : null,
        organizationName ? String(organizationName).trim() : null,
        organizationLogo ? String(organizationLogo) : null,
        province ? String(province).trim() : null,
        city ? String(city).trim() : null,
        address ? String(address).trim() : null,
      ]
    );

    // Sangat penting: akun Mitra harus mempunyai record quran_communities
    // agar langsung muncul pada Homepage Mitra.
    if (role === 'mitra') {
      await ensureMitraCommunity(id);
    }

    const user = await getUserById(id);

    await addSystemLog(
      'Super Administrator',
      'superadmin',
      'Tambah Pengguna',
      'system',
      `Akun ${user?.name ?? name} dibuat${role === 'mitra' ? ' dan profil Mitra Homepage disinkronkan' : ''}.`,
      'success'
    );

    return res.status(201).json({
      success: true,
      user,
      initialPassword: 'password123',
      message:
        role === 'mitra'
          ? 'Akun Mitra berhasil dibuat, profil Homepage berhasil dibuat, dan password awal adalah password123.'
          : 'Akun berhasil dibuat. Password awal: password123.',
    });
  } catch (error) {
    console.error('[Users POST] error:', error);
    return res.status(500).json({
      error: 'Gagal membuat akun pengguna di MySQL.',
      details: error instanceof Error ? error.message : String(error),
    });
  }
}

app.post('/api/users/superadmin', (req, res) => createUserAccount(req, res, 'superadmin'));
app.post('/api/users/mitra', (req, res) => createUserAccount(req, res, 'mitra'));

app.put('/api/users/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const pool = await getPool();
    const current = await getUserById(id);
    if (!current) return res.status(404).json({ error: 'User tidak ditemukan di MySQL.' });

    const body = req.body ?? {};
    const email = body.email !== undefined ? String(body.email).trim().toLowerCase() : current.email;
    const role = body.role === 'superadmin' || body.role === 'mitra' ? body.role : current.role;

    if (email && email.toLowerCase() !== (current.email || '').toLowerCase()) {
      const [dupe] = await pool.query(
        'SELECT user_id_string FROM users WHERE LOWER(email) = ? AND user_id_string <> ? LIMIT 1',
        [email, id]
      );
      if (Array.isArray(dupe) && dupe.length) return res.status(409).json({ error: 'Email sudah digunakan oleh pengguna lain.' });
    }

    const newOrgLogo = body.organizationLogo !== undefined ? body.organizationLogo : current.organizationLogo || null;

    await pool.query(
      `UPDATE users SET name=?, email=?, phone=?, organization_name=?, organization_logo=?, province=?, city=?, role=?, avatar=?, updated_at=CURRENT_TIMESTAMP
       WHERE user_id_string=?`,
      [
        body.name !== undefined ? String(body.name).trim() : current.name,
        email,
        body.phone !== undefined ? String(body.phone).trim() : current.phone || null,
        body.organizationName !== undefined ? String(body.organizationName).trim() : current.organizationName || null,
        newOrgLogo,
        body.province !== undefined ? String(body.province).trim() : current.province || null,
        body.city !== undefined ? String(body.city).trim() : current.city || null,
        role,
        body.avatar !== undefined ? body.avatar : current.avatar || null,
        id
      ]
    );

    // Sinkronkan profil Mitra ke quran_communities setelah perubahan user.
    // Ini mencakup nama lembaga, lokasi, kontak, dan logo.
    if (role === 'mitra') {
      try {
        await ensureMitraCommunity(id);
      } catch (err) {
        console.warn('[Mitra Sync] Sinkronisasi setelah update user gagal:', err);
      }
    }

    const updated = await getUserById(id);
    await addSystemLog(updated?.name || current.name, updated?.role || current.role, 'Pembaruan Data Pengguna', 'system', `Data akun ${updated?.name || current.name}${updated?.email ? ` (${updated.email})` : ''} diperbarui di MySQL.`, 'success');
    return res.json({ success: true, user: updated });
  } catch (error) {
    console.error('[Users PUT] error:', error);
    return res.status(500).json({ error: 'Gagal memperbarui pengguna di MySQL.' });
  }
});

// Dedicated endpoint for updating organization logo quickly
const handleUserLogoUpdate = async (req: express.Request, res: express.Response) => {
  try {
    const id = String(req.params.id);
    const pool = await getPool();
    const current = await getUserById(id);
    if (!current) return res.status(404).json({ error: 'Pengguna tidak ditemukan di MySQL.' });

    const rawLogo = req.body?.organizationLogo;
    const newLogo = rawLogo !== undefined && rawLogo !== null ? String(rawLogo) : '';

    await pool.query(
      'UPDATE users SET organization_logo = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id_string = ?',
      [newLogo || null, id]
    );


    // Pastikan logo juga tercermin pada profil Mitra di Homepage.
    if (current.role === 'mitra') {
      try {
        await ensureMitraCommunity(id);
      } catch (err) {
        console.warn('[Mitra Sync] Sinkronisasi logo ke community gagal:', err);
      }
    }

    const updated = await getUserById(id);
    await addSystemLog(
      'Super Administrator',
      'superadmin',
      'Pembaruan Logo Mitra',
      'users',
      `Logo untuk mitra "${current.organizationName || current.name}" berhasil ${newLogo ? 'diunggah' : 'dihapus'}.`,
      'success'
    );

    return res.json({ success: true, user: updated, logo: newLogo });
  } catch (error) {
    console.error('[Users Logo PUT] error:', error);
    return res.status(500).json({ error: 'Gagal memperbarui logo mitra di MySQL.' });
  }
};

app.put('/api/users/:id/logo', handleUserLogoUpdate);
app.patch('/api/users/:id/logo', handleUserLogoUpdate);

app.delete('/api/users/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const pool = await getPool();
    const target = await getUserById(id);
    if (!target) return res.status(404).json({ error: 'User tidak ditemukan di MySQL.' });

    if (target.role === 'superadmin') {
      const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM users WHERE role='superadmin'`);
      const count = Number((countRows as any[])[0]?.total ?? 0);
      if (count <= 1) return res.status(400).json({ error: 'Superadmin terakhir tidak boleh dihapus.' });
    }

    // Hapus profil Homepage Mitra yang dimiliki akun ini agar tidak menjadi orphan.
    if (target.role === 'mitra') {
      try {
        const [numericRows] = await pool.query(
          'SELECT id FROM users WHERE user_id_string = ? LIMIT 1',
          [id]
        );
        const numericId = Array.isArray(numericRows) ? Number((numericRows as any[])[0]?.id || 0) : 0;
        if (numericId) {
          await pool.query('DELETE FROM quran_communities WHERE user_id = ?', [numericId]);
        }
      } catch (err) {
        console.warn('[Mitra Delete] Gagal menghapus profil community:', err);
      }
    }

    await pool.query('DELETE FROM users WHERE user_id_string = ?', [id]);
    await addSystemLog('Super Administrator', 'superadmin', 'Penghapusan Pengguna', 'system', `Pengguna ${target.name} dihapus dari MySQL.`, 'warning');
    return res.json({ success: true, message: `Pengguna ${target.name} berhasil dihapus.` });
  } catch (error) {
    console.error('[Users DELETE] error:', error);
    return res.status(500).json({ error: 'Gagal menghapus pengguna dari MySQL.' });
  }
});

// ======================== APPLICATION SETTINGS ========================

const DEFAULT_APP_SETTINGS: ApplicationSettings = {
  applicationName: 'Alquran Disabilitas',
  logo: '/logo-quran.svg',
  favicon: '/favicon.svg',
  topbarColor: '#005a71',
  primaryColor: '#005a71',
  secondaryColor: '#ab3425',
  accentColor: '#d97706',
  publicRoleLabel: 'Peserta',
  institutionSubtitle: 'Kementerian Agama Republik Indonesia',
  logoSize: 'large',
  headerBgImage: '',
  headerBgOverlay: 'dark',
  logoContainerBg: 'white',
  heroTitleLine1: 'PUSAT LAYANAN INFORMASI',
  heroTitleLine2: "AL-QUR'AN BAGI DISABILITAS",
  aboutHeading: "PUSAT LAYANAN INFORMASI AL-QUR'AN BAGI DISABILITAS",
  visiText: "Mewujudkan ekosistem pembelajaran Al-Qur’an yang inklusif, mudah diakses, dan terintegrasi bagi semua kalangan.",
  misiText: "Memperluas akses informasi dan jangkauan pembelajaran Al-Qur’an Braille dan Isyarat.\nMenghubungkan peserta dengan mitra, sekolah, dan komunitas penyelenggara pelatihan.\nMengintegrasikan data dan memetakan persebaran kegiatan pembelajaran Al-Qur’an inklusif.\nMenyediakan materi, perangkat evaluasi, dan sarana pendukung pembelajaran serta perlombaan Al-Qur’an inklusif.\nMendorong koordinasi dan standardisasi penyelenggaraan kegiatan Al-Qur’an inklusif secara berkelanjutan.",
  aboutDescription: "Mendorong Pemetaan Akses Pembelajaran Al-Qur'an yang Inklusif Melalui Kolaborasi, Integrasi Data, dan Penguatan Ekosistem Pembelajaran Bagi Semua Kalangan.",
  updatedAt: new Date().toISOString(),
  updatedBy: 'Super Administrator',
};

// Membersihkan daftar FAQ; undefined berarti belum pernah diatur (frontend memakai FAQ bawaan).
function sanitizeFaqItems(input: unknown) {
  if (!Array.isArray(input)) return undefined;
  const text = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);
  return input.slice(0, 20)
    .map((item: any, index) => ({
      id: text(item?.id, 60) || `faq-${index + 1}`,
      icon: text(item?.icon, 40) || 'help',
      question: text(item?.question, 300),
      answer: text(item?.answer, 2000),
      questionEn: text(item?.questionEn, 300),
      answerEn: text(item?.answerEn, 2000),
      showMitraLink: item?.showMitraLink === true,
    }))
    .filter((item) => item.question && item.answer);
}

function parseFaqItems(value: unknown) {
  if (!value) return undefined;
  try {
    return sanitizeFaqItems(JSON.parse(String(value)));
  } catch {
    return undefined;
  }
}

function mapDbAppSettings(row: any): ApplicationSettings {
  return {
    applicationName: row.application_name ?? DEFAULT_APP_SETTINGS.applicationName,
    logo: row.logo ?? DEFAULT_APP_SETTINGS.logo,
    favicon: row.favicon ?? DEFAULT_APP_SETTINGS.favicon,
    topbarColor: row.topbar_color ?? DEFAULT_APP_SETTINGS.topbarColor,
    primaryColor: row.primary_color ?? DEFAULT_APP_SETTINGS.primaryColor,
    secondaryColor: row.secondary_color ?? DEFAULT_APP_SETTINGS.secondaryColor,
    accentColor: row.accent_color ?? DEFAULT_APP_SETTINGS.accentColor,
    publicRoleLabel: row.public_role_label ?? DEFAULT_APP_SETTINGS.publicRoleLabel,
    institutionSubtitle: row.institution_subtitle ?? DEFAULT_APP_SETTINGS.institutionSubtitle,
    logoSize: row.logo_size ?? DEFAULT_APP_SETTINGS.logoSize,
    headerBgImage: row.header_bg_image ?? DEFAULT_APP_SETTINGS.headerBgImage,
    headerBgOverlay: row.header_bg_overlay ?? DEFAULT_APP_SETTINGS.headerBgOverlay,
    logoContainerBg: row.logo_container_bg ?? DEFAULT_APP_SETTINGS.logoContainerBg,
    heroTitleLine1: row.hero_title_line1 || DEFAULT_APP_SETTINGS.heroTitleLine1,
    heroTitleLine2: row.hero_title_line2 || DEFAULT_APP_SETTINGS.heroTitleLine2,
    aboutHeading: row.about_heading || DEFAULT_APP_SETTINGS.aboutHeading,
    aboutDescription: row.about_description || DEFAULT_APP_SETTINGS.aboutDescription,
    visiText: row.visi_text || DEFAULT_APP_SETTINGS.visiText,
    misiText: row.misi_text || DEFAULT_APP_SETTINGS.misiText,
    faqItems: parseFaqItems(row.faq_items),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : DEFAULT_APP_SETTINGS.updatedAt,
    updatedBy: row.updated_by ?? DEFAULT_APP_SETTINGS.updatedBy,
  };
}

let appSettingsTextColumnsReady = false;
async function ensureAppSettingsTextColumns(pool: any) {
  if (appSettingsTextColumnsReady) return;
  const columns: Array<[string, string]> = [
    ['hero_title_line1', 'varchar(255)'],
    ['hero_title_line2', 'varchar(255)'],
    ['about_heading', 'text'],
    ['about_description', 'text'],
    ['visi_text', 'text'],
    ['misi_text', 'text'],
    ['faq_items', 'longtext'],
  ];
  for (const [name, type] of columns) {
    const [found] = await pool.query(
      "SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'application_settings' AND COLUMN_NAME = ?",
      [name]
    );
    if (!Number((found as any[])[0]?.n)) {
      await pool.query(`ALTER TABLE application_settings ADD COLUMN ${name} ${type} COLLATE utf8mb4_unicode_ci DEFAULT NULL`);
    }
  }
  appSettingsTextColumnsReady = true;
}

app.get('/api/app-settings', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureAppSettingsTextColumns(pool);
    const [rows] = await pool.query(
      `SELECT application_name, logo, favicon, topbar_color, primary_color, secondary_color,
              accent_color, public_role_label, institution_subtitle, logo_size,
              header_bg_image, header_bg_overlay, logo_container_bg, updated_by, updated_at,
              hero_title_line1, hero_title_line2, about_heading, about_description,
              visi_text, misi_text, faq_items
       FROM application_settings WHERE setting_key='global_config' LIMIT 1`
    );
    const settings = Array.isArray(rows) && rows.length ? mapDbAppSettings(rows[0]) : DEFAULT_APP_SETTINGS;
    return res.json({ settings });
  } catch (error) {
    console.error('[App Settings GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil Application Settings dari MySQL.' });
  }
});

app.post('/api/app-settings', async (req, res) => {
  try {
    const body = req.body ?? {};
    const applicationName = String(body.applicationName ?? '').trim();
    if (!applicationName) return res.status(400).json({ error: 'Nama aplikasi wajib diisi.' });

    const pool = await getPool();
    await ensureAppSettingsTextColumns(pool);
    const values = [
      applicationName,
      body.logo ?? DEFAULT_APP_SETTINGS.logo,
      body.favicon ?? DEFAULT_APP_SETTINGS.favicon,
      body.topbarColor ?? DEFAULT_APP_SETTINGS.topbarColor,
      body.primaryColor ?? DEFAULT_APP_SETTINGS.primaryColor,
      body.secondaryColor ?? DEFAULT_APP_SETTINGS.secondaryColor,
      body.accentColor ?? DEFAULT_APP_SETTINGS.accentColor,
      body.publicRoleLabel ?? DEFAULT_APP_SETTINGS.publicRoleLabel,
      body.institutionSubtitle ?? DEFAULT_APP_SETTINGS.institutionSubtitle,
      body.logoSize ?? DEFAULT_APP_SETTINGS.logoSize,
      body.headerBgImage ?? '',
      body.headerBgOverlay ?? DEFAULT_APP_SETTINGS.headerBgOverlay,
      body.logoContainerBg ?? DEFAULT_APP_SETTINGS.logoContainerBg,
      body.updatedBy ?? 'Super Administrator',
      String(body.heroTitleLine1 ?? '').trim().slice(0, 255) || null,
      String(body.heroTitleLine2 ?? '').trim().slice(0, 255) || null,
      String(body.aboutHeading ?? '').trim().slice(0, 1000) || null,
      String(body.aboutDescription ?? '').trim().slice(0, 4000) || null,
      String(body.visiText ?? '').trim().slice(0, 2000) || null,
      String(body.misiText ?? '').trim().slice(0, 6000) || null,
      Array.isArray(body.faqItems) ? JSON.stringify(sanitizeFaqItems(body.faqItems)) : null,
    ];

    await pool.query(
      `INSERT INTO application_settings
        (setting_key, application_name, logo, favicon, topbar_color, primary_color, secondary_color,
         accent_color, public_role_label, institution_subtitle, logo_size, header_bg_image,
         header_bg_overlay, logo_container_bg, updated_by,
         hero_title_line1, hero_title_line2, about_heading, about_description, visi_text, misi_text, faq_items)
       VALUES ('global_config', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
        application_name=VALUES(application_name), logo=VALUES(logo), favicon=VALUES(favicon),
        topbar_color=VALUES(topbar_color), primary_color=VALUES(primary_color),
        secondary_color=VALUES(secondary_color), accent_color=VALUES(accent_color),
        public_role_label=VALUES(public_role_label), institution_subtitle=VALUES(institution_subtitle),
        logo_size=VALUES(logo_size), header_bg_image=VALUES(header_bg_image),
        header_bg_overlay=VALUES(header_bg_overlay), logo_container_bg=VALUES(logo_container_bg),
        updated_by=VALUES(updated_by),
        hero_title_line1=VALUES(hero_title_line1), hero_title_line2=VALUES(hero_title_line2),
        about_heading=VALUES(about_heading), about_description=VALUES(about_description),
        visi_text=VALUES(visi_text), misi_text=VALUES(misi_text),
        faq_items=COALESCE(VALUES(faq_items), faq_items),
        updated_at=CURRENT_TIMESTAMP`,
      values
    );

    const [rows] = await pool.query(
      `SELECT application_name, logo, favicon, topbar_color, primary_color, secondary_color,
              accent_color, public_role_label, institution_subtitle, logo_size,
              header_bg_image, header_bg_overlay, logo_container_bg, updated_by, updated_at,
              hero_title_line1, hero_title_line2, about_heading, about_description,
              visi_text, misi_text, faq_items
       FROM application_settings WHERE setting_key='global_config' LIMIT 1`
    );
    const settings = Array.isArray(rows) && rows.length ? mapDbAppSettings(rows[0]) : DEFAULT_APP_SETTINGS;
    await addSystemLog(String(body.updatedBy || 'Super Administrator'), 'superadmin', 'Pembaruan Application Setting', 'settings', `Pengaturan aplikasi disimpan ke MySQL: ${applicationName}.`, 'success');
    return res.json({ success: true, settings });
  } catch (error) {
    console.error('[App Settings POST] error:', error);
    return res.status(500).json({ error: 'Gagal menyimpan Application Settings ke MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

// ======================== LOGS ========================

// Kolom identitas diambil dari tabel users (data terbaru) dan memakai salinan saat kejadian bila akun sudah dihapus.
const LOG_SELECT = `SELECT l.log_id_string AS id, l.timestamp, l.user, l.user_role AS userRole,
        l.action, l.module, l.details, l.status,
        l.user_id AS userId,
        COALESCE(u.email, l.user_email) AS userEmail,
        COALESCE(NULLIF(u.phone, ''), l.user_phone) AS userPhone,
        COALESCE(NULLIF(u.organization_name, ''), l.user_organization) AS userOrganization,
        (u.id IS NOT NULL) AS userExists
   FROM system_logs l
   LEFT JOIN users u ON u.user_id_string = l.user_id`;

function mapLogRow(row: any) {
  return {
    ...row,
    userId: row.userId || null,
    userEmail: row.userEmail || null,
    userPhone: row.userPhone || null,
    userOrganization: row.userOrganization || null,
    userExists: Boolean(Number(row.userExists)),
  };
}

// Super Admin melihat SEMUA aktivitas (mitra, super admin lain, pengunjung, sistem) tanpa filter kepemilikan.
app.get('/api/logs', async (req, res) => {
  try {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const pool = await getPool();
    await ensureSystemLogSchema(pool);
    const module = typeof req.query.module === 'string' ? req.query.module : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const role = typeof req.query.role === 'string' ? req.query.role : '';
    const userId = typeof req.query.userId === 'string' ? req.query.userId : '';
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
    const params: any[] = [];
    const where: string[] = [];
    if (module && module !== 'all') { where.push('l.module = ?'); params.push(module); }
    if (status && status !== 'all') { where.push('l.status = ?'); params.push(status); }
    if (role === 'mitra' || role === 'superadmin') { where.push('l.user_role = ?'); params.push(role); }
    else if (role === 'other') where.push("l.user_role NOT IN ('mitra', 'superadmin')");
    if (userId) { where.push('l.user_id = ?'); params.push(userId); }
    let sql = LOG_SELECT;
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
    sql += ' ORDER BY l.timestamp DESC LIMIT ?';
    params.push(limit);
    const [rows] = await pool.query(sql, params);

    await ensureDeletionAuditTable(pool);
    const [permanentRows] = await pool.query(
      `SELECT a.audit_id AS id, a.timestamp, a.actor_name AS user, a.actor_role AS userRole,
              a.action, 'system' AS module, a.details, 'warning' AS status,
              TRUE AS isPermanent, a.deleted_count AS deletedCount, a.target_log_id AS targetLogId,
              a.actor_user_id AS userId, u.email AS userEmail, u.phone AS userPhone,
              u.organization_name AS userOrganization, (u.id IS NOT NULL) AS userExists
         FROM system_log_deletion_audit a
         LEFT JOIN users u ON u.user_id_string = a.actor_user_id
        ORDER BY a.timestamp DESC LIMIT ?`, [limit]
    );
    const combined = [...(Array.isArray(rows) ? rows : []), ...(Array.isArray(permanentRows) ? permanentRows : [])]
      .map(mapLogRow)
      .filter((row: any) =>
        (!module || module === 'all' || row.module === module) &&
        (!status || status === 'all' || row.status === status) &&
        (!role || role === 'all' || (role === 'other' ? !['mitra', 'superadmin'].includes(row.userRole) : row.userRole === role)) &&
        (!userId || row.userId === userId))
      .sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, limit);
    return res.json({ logs: combined, total: combined.length });
  } catch (error) {
    console.error('[Logs GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil log dari MySQL.' });
  }
});

// Profil + ringkasan + riwayat terbaru satu pengguna (untuk panel detail di Logs Sistem).
app.get('/api/logs/user/:userId', async (req, res) => {
  try {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const pool = await getPool();
    await ensureSystemLogSchema(pool);
    const userId = String(req.params.userId);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 30));

    let profile: any = null;
    const [userRows] = await pool.query(
      `SELECT user_id_string AS id, name, email, role, phone, organization_name AS organization,
              province, city, created_at AS registeredAt
         FROM users WHERE user_id_string = ? LIMIT 1`,
      [userId]
    );
    if (Array.isArray(userRows) && userRows.length) {
      const u = userRows[0] as any;
      profile = {
        id: u.id, username: u.name, email: u.email || null, phone: u.phone || null, role: u.role,
        organization: u.organization || null, province: u.province || null, city: u.city || null,
        registeredAt: u.registeredAt ? new Date(u.registeredAt).toISOString() : null, exists: true,
      };
    } else {
      // Akun sudah dihapus: pakai salinan identitas dari log terakhirnya.
      const [snap] = await pool.query(
        `SELECT user, user_role, user_email, user_phone, user_organization
           FROM system_logs WHERE user_id = ? ORDER BY timestamp DESC LIMIT 1`,
        [userId]
      );
      if (Array.isArray(snap) && snap.length) {
        const l = snap[0] as any;
        profile = {
          id: userId, username: l.user, email: l.user_email || null, phone: l.user_phone || null, role: l.user_role,
          organization: l.user_organization || null, province: null, city: null, registeredAt: null, exists: false,
        };
      }
    }
    if (!profile) return res.status(404).json({ error: 'Pengguna atau log pengguna tidak ditemukan.' });

    const [statRows] = await pool.query(
      `SELECT COUNT(*) AS total, MAX(timestamp) AS lastActivity,
              MAX(CASE WHEN action = 'Login' THEN timestamp END) AS lastLogin,
              COALESCE(SUM(status = 'warning'), 0) AS warnings, COALESCE(SUM(status = 'error'), 0) AS errors
         FROM system_logs WHERE user_id = ?`, [userId]
    );
    const stat = (statRows as any[])[0] || {};
    const [moduleRows] = await pool.query(
      `SELECT module, COUNT(*) AS n FROM system_logs WHERE user_id = ? GROUP BY module ORDER BY n DESC LIMIT 8`, [userId]
    );
    const [logRows] = await pool.query(`${LOG_SELECT} WHERE l.user_id = ? ORDER BY l.timestamp DESC LIMIT ?`, [userId, limit]);

    return res.json({
      profile,
      stats: {
        total: Number(stat.total || 0),
        lastActivity: stat.lastActivity ? new Date(stat.lastActivity).toISOString() : null,
        lastLogin: stat.lastLogin ? new Date(stat.lastLogin).toISOString() : null,
        warnings: Number(stat.warnings || 0),
        errors: Number(stat.errors || 0),
        byModule: (Array.isArray(moduleRows) ? moduleRows : []).map((m: any) => ({ module: m.module, count: Number(m.n) })),
      },
      logs: (Array.isArray(logRows) ? logRows : []).map(mapLogRow),
    });
  } catch (error) {
    console.error('[Logs User GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil riwayat aktivitas pengguna.' });
  }
});

app.post('/api/logs', async (req, res) => {
  try {
    const sessionUserId = readSessionUserId(req);
    if (!sessionUserId) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    const found = await getUserById(sessionUserId);
    if (!found) return res.status(401).json({ error: 'Sesi pengguna tidak valid.' });
    const { action, module, details, status } = req.body ?? {};
    if (!action || !details) return res.status(400).json({ error: 'Action and details are required' });
    const actor = actorFromUser(found);
    const safeStatus = (LOG_STATUSES as readonly string[]).includes(status) ? status : 'info';
    const safeModule = normalizeLogModule(module || 'system');
    const logId = await addSystemLog(actor.name, actor.role, String(action).slice(0, 255), safeModule, String(details), safeStatus, { actor });
    if (!logId) return res.status(500).json({ error: 'Gagal menyimpan log ke MySQL.' });
    return res.status(201).json({
      success: true,
      log: {
        id: logId, timestamp: new Date().toISOString(), user: actor.name, userRole: actor.role,
        action, module: safeModule, details, status: safeStatus,
        userId: actor.id, userEmail: actor.email, userPhone: actor.phone, userOrganization: actor.organizationName, userExists: true,
      },
    });
  } catch (error) {
    console.error('[Logs POST] error:', error);
    return res.status(500).json({ error: 'Gagal menyimpan log ke MySQL.' });
  }
});

app.delete('/api/logs', async (req, res) => {
  try {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const pool = await getPool();
    const [countRows] = await pool.query('SELECT COUNT(*) AS total FROM system_logs');
    const deletedCount = Number((countRows as any[])?.[0]?.total || 0);
    if (deletedCount === 0) {
      return res.json({ success: true, message: 'Tidak ada log aktivitas biasa yang perlu dihapus.' });
    }
    // Simpan bukti permanen SEBELUM menghapus log biasa.
    await addPermanentDeletionAudit(
      pool, admin, 'Hapus Semua Log', null, deletedCount,
      `Super Admin ${admin.name} menghapus seluruh log aktivitas biasa. Jumlah catatan yang dihapus: ${deletedCount}. Riwayat tindakan ini bersifat permanen.`
    );
    await pool.query('DELETE FROM system_logs');
    return res.json({ success: true, message: 'Log biasa dihapus. Riwayat penghapusan permanen tetap tersimpan.' });
  } catch (error) {
    console.error('[Logs DELETE] error:', error);
    return res.status(500).json({ error: 'Gagal menghapus logs dari MySQL.' });
  }
});

app.delete('/api/logs/:id', async (req, res) => {
  try {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const pool = await getPool();
    const targetLogId = String(req.params.id);
    const [targetRows] = await pool.query(
      'SELECT log_id_string, user, user_role, action, module, details, timestamp FROM system_logs WHERE log_id_string = ? LIMIT 1',
      [targetLogId]
    );
    if (!Array.isArray(targetRows) || targetRows.length === 0) {
      // ID permanen bukan bagian dari system_logs sehingga tidak dapat dihapus.
      return res.status(404).json({ error: 'Log biasa tidak ditemukan atau merupakan riwayat permanen.' });
    }
    const target = (targetRows as any[])[0];
    await addPermanentDeletionAudit(
      pool, admin, 'Hapus Satu Log', targetLogId, 1,
      `Super Admin ${admin.name} menghapus log milik ${target.user} (${target.user_role}); aktivitas: ${target.action}; modul: ${target.module}; waktu log: ${new Date(target.timestamp).toLocaleString('id-ID')}. Salinan rincian log: ${String(target.details).slice(0, 1200)}. Riwayat penghapusan ini bersifat permanen.`
    );
    await pool.query('DELETE FROM system_logs WHERE log_id_string = ?', [targetLogId]);
    return res.json({ success: true, message: 'Log dihapus. Riwayat penghapusannya tersimpan permanen.' });
  } catch (error) {
    console.error('[Logs DELETE ID] error:', error);
    return res.status(500).json({ error: 'Gagal menghapus log dari MySQL.' });
  }
});

// ======================== EVENTS ========================

// Kolom durasi_program pada training_proposals ditambahkan otomatis sekali per proses bila database lama belum punya.
let eventDurasiColumnReady = false;
async function ensureEventDurasiColumn(pool: any) {
  if (eventDurasiColumnReady) return;
  const [cols] = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'training_proposals' AND COLUMN_NAME = 'durasi_program'"
  );
  if (!Number((cols as any[])[0]?.n)) {
    await pool.query("ALTER TABLE training_proposals ADD COLUMN durasi_program varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER waktu_selesai");
  }
  const [endDateCols] = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'training_proposals' AND COLUMN_NAME = 'tanggal_berakhir_kegiatan'"
  );
  if (!Number((endDateCols as any[])[0]?.n)) {
    await pool.query("ALTER TABLE training_proposals ADD COLUMN tanggal_berakhir_kegiatan DATE DEFAULT NULL AFTER tanggal_kegiatan");
  }
  eventDurasiColumnReady = true;
}

let eventPublicationColumnsReady = false;
async function ensureEventPublicationColumns(pool: any) {
  if (eventPublicationColumnsReady) return;
  const columns = [
    ['publish_mode', "ALTER TABLE training_proposals ADD COLUMN publish_mode ENUM('public','private') NOT NULL DEFAULT 'public'"],
    ['invitation_token', 'ALTER TABLE training_proposals ADD COLUMN invitation_token VARCHAR(80) NULL'],
  ];
  for (const [name, ddl] of columns) {
    const [rows] = await pool.query("SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='training_proposals' AND COLUMN_NAME=?", [name]);
    if (!Number((rows as any[])[0]?.n)) await pool.query(ddl);
  }
  eventPublicationColumnsReady = true;
}

async function getEventById(id: string) {
  const pool = await getPool();
  await ensureEventPublicationColumns(pool);
  const [rows] = await pool.query(
    `SELECT tp.*, u.name AS mitraName, u.organization_name AS mitraOrg, u.organization_logo AS userOrgLogo
     FROM training_proposals tp
     LEFT JOIN users u ON u.id = tp.mitra_id OR u.user_id_string = tp.mitra_id_string
     WHERE tp.proposal_id_string = ? LIMIT 1`,
    [id]
  );
  return Array.isArray(rows) && rows.length ? mapDbEvent(rows[0]) : null;
}

app.get('/api/events', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureEventPublicationColumns(pool);
    const { status, mitraId, activeOnly } = req.query;
    const params: any[] = [];
    const where: string[] = [];

    if (typeof status === 'string' && status !== 'all') { where.push('tp.status = ?'); params.push(status); }
    if (typeof mitraId === 'string' && mitraId) { where.push('tp.mitra_id_string = ?'); params.push(mitraId); }
    if (activeOnly === 'true') { where.push('tp.is_aktif = 1'); }

    let sql = `SELECT tp.*, u.name AS mitraName, u.organization_name AS mitraOrg, u.organization_logo AS userOrgLogo
               FROM training_proposals tp
               LEFT JOIN users u ON u.id = tp.mitra_id OR u.user_id_string = tp.mitra_id_string`;
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
    // Urutkan di Node, bukan di MySQL, agar tidak kena ER_OUT_OF_SORTMEMORY akibat kolom base64 besar.
    const [rawRows] = await pool.query(sql, params);
    const rows = Array.isArray(rawRows) ? [...rawRows].sort((a: any, b: any) => Number(b.id) - Number(a.id)) : rawRows;
    return res.json({ events: Array.isArray(rows) ? rows.map(mapDbEvent) : [] });
  } catch (error) {
    console.error('[Events GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil event dari MySQL.' });
  }
});

app.get('/api/events/invitation/slug/:slug', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureEventPublicationColumns(pool);
    const slugify = (value: unknown) => String(value || 'event').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const [rows] = await pool.query(
      `SELECT tp.*, u.name AS mitraName, u.organization_name AS mitraOrg, u.organization_logo AS userOrgLogo
       FROM training_proposals tp LEFT JOIN users u ON u.id=tp.mitra_id
       WHERE tp.status='disetujui' AND tp.publish_mode='private'`
    );
    const matches = Array.isArray(rows) ? rows.filter((row: any) => slugify(row.nama_kegiatan || row.namaKegiatan || row.judul) === String(req.params.slug).toLowerCase()) : [];
    if (!matches.length) return res.status(404).json({ error: 'Undangan tidak ditemukan atau event belum disetujui.' });
    if (matches.length > 1) return res.status(409).json({ error: 'Nama event menghasilkan link yang sama. Ubah nama salah satu event agar slug unik.' });
    return res.json({ event: mapDbEvent(matches[0]) });
  } catch (error) {
    console.error('[Event invitation slug] error:', error);
    return res.status(500).json({ error: 'Gagal membuka undangan.' });
  }
});

app.get('/api/events/:id', async (req, res) => {
  try {
    const event = await getEventById(String(req.params.id));
    if (!event) return res.status(404).json({ error: 'Event tidak ditemukan.' });
    return res.json({ event, proposal: event });
  } catch (error) {
    console.error('[Event GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil event dari MySQL.' });
  }
});

app.post('/api/events', async (req, res) => {
  try {
    const body = req.body ?? {};
    const required = ['namaKegiatan', 'jenisEvent', 'deskripsiPelatihan', 'lokasiDanAlamat', 'provinsi', 'kota', 'tanggalKegiatan', 'waktuMulai', 'waktuSelesai'];
    await ensureEventDurasiColumn(await getPool());
    for (const key of required) {
      if (!body[key]) return res.status(400).json({ error: `${key} wajib diisi.` });
    }

    if (String(body.waktuSelesai) <= String(body.waktuMulai)) return res.status(400).json({ error: 'Jam selesai harus setelah jam mulai.' });
    const pool = await getPool();
    const proposalId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    // Mitra hanya boleh membuat event atas namanya sendiri; Super Admin boleh memilih mitra mana pun.
    const creatorId = readSessionUserId(req);
    const creator = creatorId ? await getUserById(creatorId) : null;
    if (creator?.role === 'mitra') body.mitraId = creator.id;
    if (creator?.role === 'superadmin' && !body.mitraId) return res.status(400).json({ error: 'Pilih mitra penyelenggara untuk event ini.' });

    let mitraNumericId: number | null = null;
    let mitraIdString: string | null = body.mitraId ? String(body.mitraId) : null;
    if (mitraIdString) {
      const [uRows] = await pool.query('SELECT id, role FROM users WHERE user_id_string = ? LIMIT 1', [mitraIdString]);
      if (Array.isArray(uRows) && uRows.length) {
        if (creator?.role === 'superadmin' && (uRows as any[])[0].role !== 'mitra') return res.status(400).json({ error: 'Akun yang dipilih bukan akun mitra.' });
        mitraNumericId = Number((uRows as any[])[0].id);
      }
      else return res.status(400).json({ error: 'Mitra tidak ditemukan di MySQL.' });
    }

    const waLinkEvent = String(body.linkGrupWa ?? '').trim() || null;
    const durasiProgramEvent = String(body.durasiProgram ?? '').trim().slice(0, 100) || null;
    if (waLinkEvent && !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+/.test(waLinkEvent)) return res.status(400).json({ error: 'Link WhatsApp harus berupa https://chat.whatsapp.com/...' });

    await ensureEventDurasiColumn(pool);
    await ensureEventPublicationColumns(pool);
    const publishMode = body.publishMode === 'private' ? 'private' : 'public';
    await pool.query(
      `INSERT INTO training_proposals
       (proposal_id_string, mitra_id, mitra_id_string, nama_kegiatan, jenis_event,
        event_category_id_string, disability_id_string, deskripsi_pelatihan, benefit, persyaratan, batas_pendaftaran,
        lokasi_dan_alamat, provinsi, kota, latitude, longitude, tanggal_kegiatan, tanggal_berakhir_kegiatan, waktu_mulai, waktu_selesai,
        target_dan_kuota_peserta, kuota_disetujui, kebutuhan_peserta, foto_dokumentasi, status,
        alasan_penolakan, tanggal_persetujuan, link_pendaftaran, is_aktif, jumlah_pendaftar, link_grup_wa, durasi_program, publish_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu_persetujuan', NULL, NULL, NULL, FALSE, 0, ?, ?, ?)`,
      [
        proposalId,
        mitraNumericId,
        mitraIdString,
        body.namaKegiatan,
        body.jenisEvent,
        body.eventCategoryId ? String(body.eventCategoryId) : null,
        body.disabilityId ? String(body.disabilityId) : null,
        body.deskripsiPelatihan,
        body.benefit ?? null,
        body.persyaratan ?? null,
        body.batasPendaftaran || null,
        body.lokasiDanAlamat,
        body.provinsi,
        body.kota,
        body.latitude == null ? null : Number(body.latitude),
        body.longitude == null ? null : Number(body.longitude),
        String(body.tanggalKegiatan).split(' (')[0],
        body.tanggalBerakhirKegiatan || null,
        body.waktuMulai || body.jamMulai || null,
        body.waktuSelesai || body.jamSelesai || null,
        Number(body.targetDanKuotaPeserta || 0),
        Number(body.targetDanKuotaPeserta || 0),
        JSON.stringify(Array.isArray(body.kebutuhanPeserta) ? body.kebutuhanPeserta : []),
        JSON.stringify(Array.isArray(body.fotoDokumentasi) ? body.fotoDokumentasi : []),
        waLinkEvent,
        durasiProgramEvent,
        publishMode,
      ]
    );

    const event = await getEventById(proposalId);
    await addSystemLog('Pengguna', 'system', 'Tambah Event', 'events', `Event ${body.namaKegiatan} dibuat di MySQL.`, 'success');
    return res.status(201).json({ success: true, proposal: event, event });
  } catch (error) {
    console.error('[Events POST] error:', error);
    return res.status(500).json({ error: 'Gagal menyimpan event ke MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

// Rapikan daftar narasumber: hanya string, spasi dirapikan, tanpa duplikat (tidak peka huruf besar/kecil).
function sanitizeNarasumber(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const nama = String(item ?? '').replace(/\s+/g, ' ').trim().slice(0, 150);
    if (!nama || seen.has(nama.toLowerCase())) continue;
    seen.add(nama.toLowerCase());
    out.push(nama);
    if (out.length >= 30) break;
  }
  return out;
}

app.put('/api/events/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const current = await getEventById(id);
    if (!current) return res.status(404).json({ error: 'Event tidak ditemukan.' });
    const body = req.body ?? {};
    const pool = await getPool();
    await ensureEventDurasiColumn(pool);

    let mitraNumericId: number | null = null;
    let mitraIdString = body.mitraId !== undefined ? (body.mitraId ? String(body.mitraId) : null) : (current.mitraId ?? null);
    if (mitraIdString) {
      const [uRows] = await pool.query('SELECT id FROM users WHERE user_id_string = ? LIMIT 1', [mitraIdString]);
      if (!Array.isArray(uRows) || !uRows.length) return res.status(400).json({ error: 'Mitra tidak ditemukan di MySQL.' });
      mitraNumericId = Number((uRows as any[])[0].id);
    }

    const nextStart = body.waktuMulai ?? body.jamMulai ?? current.waktuMulai;
    const nextEnd = body.waktuSelesai ?? body.jamSelesai ?? current.waktuSelesai;
    if (nextStart && nextEnd && String(nextEnd).slice(0, 5) <= String(nextStart).slice(0, 5)) return res.status(400).json({ error: 'Jam selesai harus setelah jam mulai.' });
    const durasiProgramPut = body.durasiProgram !== undefined
      ? (String(body.durasiProgram ?? '').trim().slice(0, 100) || null)
      : (String((current as any).durasiProgram ?? '').trim() || null);
    const waLinkPut = body.linkGrupWa !== undefined ? (String(body.linkGrupWa).trim() || null) : null;
    if (waLinkPut && !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+/.test(waLinkPut)) return res.status(400).json({ error: 'Link WhatsApp harus berupa https://chat.whatsapp.com/...' });
    const newStatus = ['menunggu_persetujuan', 'disetujui', 'ditolak'].includes(body.status) ? body.status : current.status;
    const foto = body.fotoDokumentasi !== undefined ? (Array.isArray(body.fotoDokumentasi) ? body.fotoDokumentasi : [body.fotoDokumentasi]) : current.fotoDokumentasi;

    await ensureEventDurasiColumn(pool);
    await pool.query(
      `UPDATE training_proposals SET
        mitra_id=?, mitra_id_string=?, nama_kegiatan=?, jenis_event=?,
        event_category_id_string=?, disability_id_string=?, deskripsi_pelatihan=?, benefit=?, persyaratan=?, batas_pendaftaran=?,
        lokasi_dan_alamat=?, provinsi=?, kota=?, latitude=?, longitude=?, tanggal_kegiatan=?, tanggal_berakhir_kegiatan=?, waktu_mulai=?, waktu_selesai=?,
        target_dan_kuota_peserta=?, kuota_disetujui=?, kebutuhan_peserta=?, foto_dokumentasi=?, status=?,
        alasan_penolakan=?, link_pendaftaran=?, is_aktif=?, link_grup_wa=COALESCE(?, link_grup_wa), durasi_program=?, publish_mode=?, updated_at=CURRENT_TIMESTAMP
       WHERE proposal_id_string=?`,
      [
        mitraNumericId,
        mitraIdString,
        body.namaKegiatan ?? current.namaKegiatan,
        body.jenisEvent ?? current.jenisEvent,
        body.eventCategoryId !== undefined
          ? (body.eventCategoryId ? String(body.eventCategoryId) : null)
          : (current as any).eventCategoryId ?? null,
        body.disabilityId !== undefined
          ? (body.disabilityId ? String(body.disabilityId) : null)
          : (current as any).disabilityId ?? null,
        body.deskripsiPelatihan ?? current.deskripsiPelatihan,
        body.benefit !== undefined ? (body.benefit || null) : ((current as any).benefit || null),
        body.persyaratan !== undefined ? (body.persyaratan || null) : ((current as any).persyaratan || null),
        body.batasPendaftaran !== undefined ? (body.batasPendaftaran || null) : ((current as any).batasPendaftaran || null),
        body.lokasiDanAlamat ?? current.lokasiDanAlamat,
        body.provinsi ?? current.provinsi,
        body.kota ?? current.kota,
        body.latitude !== undefined ? Number(body.latitude) : current.latitude ?? null,
        body.longitude !== undefined ? Number(body.longitude) : current.longitude ?? null,
        String(body.tanggalKegiatan ?? current.tanggalKegiatan).split(' (')[0],
        body.tanggalBerakhirKegiatan !== undefined ? (body.tanggalBerakhirKegiatan || null) : ((current as any).tanggalBerakhirKegiatan || null),
        body.waktuMulai ?? body.jamMulai ?? current.waktuMulai ?? null,
        body.waktuSelesai ?? body.jamSelesai ?? current.waktuSelesai ?? null,
        body.targetDanKuotaPeserta !== undefined ? Number(body.targetDanKuotaPeserta) : current.targetDanKuotaPeserta,
        // Kuota tunggal: diatur di form event (targetDanKuotaPeserta), kuota_disetujui selalu mengikuti.
        body.targetDanKuotaPeserta !== undefined ? Number(body.targetDanKuotaPeserta) : (current.kuotaDisetujui ?? null),
        JSON.stringify(body.kebutuhanPeserta !== undefined ? body.kebutuhanPeserta : current.kebutuhanPeserta),
        JSON.stringify(foto),
        newStatus,
        newStatus === 'ditolak' ? (body.alasanPenolakan ?? current.alasanPenolakan ?? null) : null,
        body.linkPendaftaran !== undefined ? body.linkPendaftaran : current.linkPendaftaran ?? null,
        body.isAktif !== undefined ? Boolean(body.isAktif) : current.isAktif,
        waLinkPut,
        durasiProgramPut,
        body.publishMode === 'private' || body.publishMode === 'public' ? body.publishMode : ((current as any).publishMode || 'public'),
        id
      ]
    );

    if (body.namaPretest !== undefined || body.namaPostest !== undefined) {
      const uid = readSessionUserId(req);
      const actor = uid ? await getUserById(uid) : null;
      if (actor?.role === 'superadmin') {
        const sets: string[] = []; const vals: any[] = [];
        for (const [field, col, tipe] of [['namaPretest', 'nama_pretest', 'pretest'], ['namaPostest', 'nama_postest', 'postest']] as const) {
          if (body[field] === undefined) continue;
          if (!String(body[field] ?? '').trim()) continue; // kosong = tidak diubah
          const nama = await resolvePaketNama(pool, tipe, body[field]);
          if (!nama) return res.status(400).json({ error: `Nama ${tipe === 'pretest' ? 'Pretest' : 'Postest'} tidak ditemukan di Bank Soal.` });
          sets.push(`${col}=?`); vals.push(nama);
        }
        if (sets.length) await pool.query(`UPDATE training_proposals SET ${sets.join(', ')} WHERE proposal_id_string=?`, [...vals, id]);
      }
    }

    // Nama narasumber hanya boleh diubah Super Admin; kosong (array kosong) berarti daftar dikosongkan.
    if (body.narasumber !== undefined) {
      const uid = readSessionUserId(req);
      const actor = uid ? await getUserById(uid) : null;
      if (actor?.role === 'superadmin') {
        await pool.query('UPDATE training_proposals SET narasumber=? WHERE proposal_id_string=?', [JSON.stringify(sanitizeNarasumber(body.narasumber)), id]);
      }
    }

    const event = await getEventById(id);
    return res.json({ success: true, proposal: event, event });
  } catch (error) {
    console.error('[Events PUT] error:', error);
    return res.status(500).json({ error: 'Gagal memperbarui event di MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

app.delete('/api/events/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const pool = await getPool();
    const event = await getEventById(id);
    if (!event) return res.status(404).json({ error: 'Event tidak ditemukan.' });

    const [result] = await pool.query('DELETE FROM training_proposals WHERE proposal_id_string = ?', [id]);
    if ((result as any).affectedRows === 0) return res.status(404).json({ error: 'Event tidak ditemukan.' });
    return res.json({ success: true, message: `Event "${event.namaKegiatan}" berhasil dihapus`, eventId: id });
  } catch (error) {
    console.error('[Events DELETE] error:', error);
    return res.status(500).json({ error: 'Gagal menghapus event dari MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

// Nama pretest/postest event harus berupa nama paket yang ada di Bank Soal (jenis tes yang sesuai).
async function resolvePaketNama(pool: any, tipe: 'pretest' | 'postest', raw: unknown): Promise<string | null> {
  const nama = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!nama) return null;
  const [rows] = await pool.query('SELECT nama FROM bank_soal_paket WHERE tipe=? AND LOWER(nama)=LOWER(?) LIMIT 1', [tipe, nama]);
  return (rows as any[])[0]?.nama ?? null;
}

app.post('/api/events/:id/approve', async (req, res) => {
  try {
    const id = String(req.params.id);
    const event = await getEventById(id);
    if (!event) return res.status(404).json({ error: 'Permintaan pelatihan tidak ditemukan.' });

    const quota = Number(event.targetDanKuotaPeserta || req.body?.targetKuota || 0);
    const requestedPublishMode = req.body?.publishMode === 'private' ? 'private' : 'public';
    const origin = req.protocol + '://' + req.get('host');
    const frontendOrigin = String(process.env.FRONTEND_URL || req.get('origin') || origin).replace(/\/$/, '');
    const pool = await getPool();
    await ensureEventPublicationColumns(pool);
    const namaPretest = await resolvePaketNama(pool, 'pretest', req.body?.namaPretest);
    const namaPostest = await resolvePaketNama(pool, 'postest', req.body?.namaPostest);
    if (!namaPretest) return res.status(400).json({ error: 'Tentukan nama Pretest untuk event ini. Pilih dari paket yang sudah dibuat di Bank Soal.' });
    if (!namaPostest) return res.status(400).json({ error: 'Tentukan nama Postest untuk event ini. Pilih dari paket yang sudah dibuat di Bank Soal.' });
    if (requestedPublishMode === 'private') {
      const categoryId = String(event.eventCategoryId || '').trim();
      if (!categoryId) return res.status(400).json({ error: 'Event belum memiliki kategori. Lengkapi kategori event sebelum menyetujui sebagai Event Terbatas.' });
      const [categoryRows] = await pool.query('SELECT category_id_string FROM event_categories WHERE category_id_string=? AND is_aktif=1 LIMIT 1', [categoryId]);
      if (!Array.isArray(categoryRows) || !categoryRows.length) return res.status(400).json({ error: 'Kategori event tidak ditemukan atau tidak aktif. Periksa kembali kategori event sebelum persetujuan Event Terbatas.' });
    }
    const token = requestedPublishMode === 'private' ? crypto.randomBytes(24).toString('hex') : null;
    const eventSlug = String(event.namaKegiatan || 'event').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'event';
    const link = requestedPublishMode === 'private' ? `${frontendOrigin}/#undangan/${eventSlug}/` : `${frontendOrigin}/#daftar/${id}`;

    await pool.query(
      `UPDATE training_proposals
       SET status='disetujui', publish_mode=?, kuota_disetujui=?, link_pendaftaran=?, invitation_token=?,
           tanggal_persetujuan=CURRENT_TIMESTAMP, is_aktif=TRUE,
           alasan_penolakan=NULL, nama_pretest=?, nama_postest=?, updated_at=CURRENT_TIMESTAMP
       WHERE proposal_id_string=?`,
      [requestedPublishMode, quota, link, token, namaPretest, namaPostest, id]
    );
    const updated = await getEventById(id);
    await addSystemLog('Super Administrator', 'superadmin', 'Verifikasi Event Pelatihan', 'events', `Event ${updated?.namaKegiatan ?? id} disetujui.`, 'success');
    return res.json({ success: true, proposal: updated, event: updated });
  } catch (error) {
    console.error('[Events APPROVE] error:', error);
    return res.status(500).json({ error: 'Gagal menyetujui event.' });
  }
});

app.post('/api/events/:id/reject', async (req, res) => {
  try {
    const id = String(req.params.id);
    const reason = String(req.body?.alasanPenolakan ?? '').trim();
    if (!reason) return res.status(400).json({ error: 'Wajib menyertakan alasan penolakan agar mitra dapat memperbaikinya.' });

    const event = await getEventById(id);
    if (!event) return res.status(404).json({ error: 'Permintaan pelatihan tidak ditemukan.' });
    const pool = await getPool();

    await pool.query(
      `UPDATE training_proposals SET status='ditolak', alasan_penolakan=?, is_aktif=FALSE, updated_at=CURRENT_TIMESTAMP
       WHERE proposal_id_string=?`,
      [reason, id]
    );
    const updated = await getEventById(id);
    await addSystemLog('Super Administrator', 'superadmin', 'Penolakan Event Pelatihan', 'events', `Event ${event.namaKegiatan} ditolak.`, 'warning');
    return res.json({ success: true, proposal: updated, event: updated });
  } catch (error) {
    console.error('[Events REJECT] error:', error);
    return res.status(500).json({ error: 'Gagal menolak event.' });
  }
});

// ======================== PARTICIPANTS ========================

async function getParticipantById(id: string) {
  const pool = await getPool();
  const [rows] = await pool.query(
    `SELECT p.*, tp.nama_kegiatan AS eventTitle
     FROM participants p
     LEFT JOIN training_proposals tp ON tp.proposal_id_string = p.event_id_string
     WHERE p.participant_id_string = ? LIMIT 1`,
    [id]
  );
  if (!Array.isArray(rows) || !rows.length) return null;
  return (await enrichKehadiran(pool, [mapDbParticipant(rows[0])]))[0];
}

// ---- Kehadiran per hari ----
// Daftar tanggal kegiatan (mulai..berakhir, maks. 31 hari). Tanpa tanggal berakhir dianggap kegiatan 1 hari.
function eventDayList(start?: string | null, end?: string | null): string[] {
  const s = start || '';
  const e = end || s;
  if (!s) return [];
  if (!e || e < s) return [s];
  const out: string[] = [];
  const d = new Date(`${s}T12:00:00Z`);
  const last = new Date(`${e}T12:00:00Z`);
  for (let i = 0; i < 31 && d <= last; i++) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}

// Batas minimal hari hadir: nilai yang ditetapkan mitra, atau semua hari bila belum ditetapkan.
function effectiveMinHadir(min: unknown, totalHari: number): number {
  const total = Math.max(totalHari, 1);
  const n = Number(min);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, total) : total;
}

// Menambahkan hariHadir / totalHari / minHadir / rincianKehadiran pada peserta, dan menurunkan statusKehadiran:
// 'hadir' hanya bila jumlah hari hadir >= batas minimal. Status 'batal' tidak diubah.
async function enrichKehadiran(pool: any, list: Participant[]): Promise<Participant[]> {
  if (!list.length) return list;
  const eventIds = Array.from(new Set(list.map(p => p.eventId).filter(Boolean)));
  if (!eventIds.length) return list;
  await ensureKehadiranSchema(pool);
  const [evRows] = await pool.query(
    `SELECT proposal_id_string, min_hari_hadir,
            DATE_FORMAT(tanggal_kegiatan, '%Y-%m-%d') AS tgl_mulai, DATE_FORMAT(tanggal_berakhir_kegiatan, '%Y-%m-%d') AS tgl_selesai
       FROM training_proposals WHERE proposal_id_string IN (?)`, [eventIds]);
  const [attRows] = await pool.query(
    `SELECT event_id_string, participant_id_string, DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal, DATE_FORMAT(waktu_hadir, '%H:%i') AS jam
       FROM event_kehadiran WHERE event_id_string IN (?)`, [eventIds]);
  const events = new Map<string, { days: string[]; min: unknown }>();
  for (const r of evRows as any[]) events.set(String(r.proposal_id_string), { days: eventDayList(r.tgl_mulai, r.tgl_selesai), min: r.min_hari_hadir });
  const attended = new Map<string, Map<string, string | null>>();
  for (const a of attRows as any[]) {
    const key = `${a.event_id_string}|${a.participant_id_string}`;
    if (!attended.has(key)) attended.set(key, new Map());
    attended.get(key)!.set(a.tanggal, a.jam ?? null);
  }
  return list.map(p => {
    const ev = events.get(p.eventId);
    const mine = attended.get(`${p.eventId}|${p.id}`) ?? new Map<string, string | null>();
    // Kegiatan tanpa tanggal: pakai tanggal yang sudah punya absensi agar data lama tetap terbaca.
    const days = ev?.days.length ? ev.days : Array.from(mine.keys()).sort();
    const rincianKehadiran = days.map(tanggal => ({ tanggal, hadir: mine.has(tanggal), jam: mine.get(tanggal) ?? null }));
    const hariHadir = rincianKehadiran.filter(r => r.hadir).length;
    const totalHari = days.length;
    const minHadir = effectiveMinHadir(ev?.min, totalHari);
    const memenuhi = totalHari > 0 && hariHadir >= minHadir;
    const statusKehadiran = p.statusKehadiran === 'batal' ? 'batal' : (memenuhi ? 'hadir' : 'terdaftar');
    return { ...p, statusKehadiran, hariHadir, totalHari, minHadir, rincianKehadiran } as Participant;
  });
}

// Status yang seharusnya tersimpan di database untuk peserta yang sudah di-enrich.
function derivedStatusKehadiran(p: Participant): 'terdaftar' | 'hadir' {
  return (p.totalHari ?? 0) > 0 && (p.hariHadir ?? 0) >= (p.minHadir ?? 1) ? 'hadir' : 'terdaftar';
}

// Menyamakan participants.status_kehadiran seluruh peserta kegiatan dengan jumlah hari hadir & batas minimal.
async function syncEventStatus(pool: any, eventId: string) {
  const [rows] = await pool.query('SELECT * FROM participants WHERE event_id_string=?', [eventId]);
  const dbRows = rows as any[];
  const enriched = await enrichKehadiran(pool, dbRows.map(mapDbParticipant));
  for (let i = 0; i < dbRows.length; i++) {
    if (dbRows[i].status_kehadiran === 'batal') continue;
    const want = derivedStatusKehadiran(enriched[i]);
    if (dbRows[i].status_kehadiran !== want) {
      await pool.query('UPDATE participants SET status_kehadiran=?, updated_at=CURRENT_TIMESTAMP WHERE participant_id_string=?', [want, dbRows[i].participant_id_string]);
    }
  }
}

// Validasi tanggal TPQ di server agar format dan rentang tanggal konsisten.
function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}
function validateTPQDates(body: any): string | null {
  // Tanggal mulai & berakhir diisi di form pendidikan. Data lama boleh kosong, jadi validasi hanya berlaku bila diisi.
  if (!body.tanggalMulai && !body.tanggalSelesai) return null;
  if (!isIsoDate(body.tanggalMulai) || !isIsoDate(body.tanggalSelesai)) return 'Tanggal mulai dan tanggal selesai harus valid.';
  if (body.tanggalSelesai < body.tanggalMulai) return 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
  if (body.batasPendaftaran && (!isIsoDate(body.batasPendaftaran) || body.batasPendaftaran > body.tanggalMulai)) return 'Batas pendaftaran harus berupa tanggal valid dan tidak boleh melewati tanggal mulai.';
  return null;
}

// Nomor WhatsApp lembaga pendidikan (tujuan tombol "Hubungi Penyelenggara"). Kolom ditambahkan otomatis bila database lama belum punya.
let tpqContactColumnReady = false;
async function ensureTpqContactColumn(pool: any) {
  if (tpqContactColumnReady) return;
  const [cols] = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tpq_programs' AND COLUMN_NAME = 'nomor_wa_lembaga'"
  );
  if (Number((cols as any[])[0]?.n) === 0) {
    await pool.query("ALTER TABLE tpq_programs ADD COLUMN nomor_wa_lembaga varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER foto_dokumentasi");
  }
  tpqContactColumnReady = true;
}
// Normalisasi nomor ke format internasional tanpa tanda + (62812...). Mengembalikan '' bila tidak valid.
function normalizeWaNumber(value: unknown): string {
  let d = String(value ?? '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return d.length >= 9 && d.length <= 15 ? d : '';
}

// ======================== PENDIDIKAN TPQ ========================

app.get('/api/tpq', async (req, res) => {
  try {
    const pool = await getPool();
    const sessionUser = readSessionUserId(req) ? await getUserById(readSessionUserId(req)!) : null;
    const params: any[] = [];
    const where: string[] = [];
    // Permintaan "program milik mitra" tanpa sesi valid ditolak, bukan dialihkan ke katalog publik semua mitra.
    if (!sessionUser && req.query.mitraId && req.query.publicCatalog !== 'true') {
      return res.status(401).json({ error: 'Sesi login tidak valid. Silakan login ulang.' });
    }
    if (!sessionUser || req.query.publicCatalog === 'true') {
      // Katalog homepage hanya melihat program yang sudah disetujui dan aktif, juga saat Mitra login.
      where.push("LOWER(TRIM(COALESCE(tp.status, ''))) = 'disetujui'", 'CAST(COALESCE(tp.izinkan_publikasi, 0) AS UNSIGNED) = 1');
    } else if (sessionUser.role !== 'superadmin') {
      // Mitra hanya dapat membaca program miliknya, tidak berdasarkan query yang bisa dipalsukan.
      where.push('tp.mitra_id_string = ?');
      params.push(sessionUser.id);
    }
    let sql = `SELECT tp.*, u.name AS mitraName, u.organization_name AS mitraOrg, u.organization_logo AS userOrgLogo, u.phone AS mitraPhone
               FROM tpq_programs tp
               LEFT JOIN users u ON u.id = tp.mitra_id OR u.user_id_string = tp.mitra_id_string`;
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
    // Tanpa ORDER BY di MySQL: baris membawa kolom besar (logo base64, foto JSON) sehingga filesort
    // memicu ER_OUT_OF_SORTMEMORY. Urutan dibuat di Node (id auto-increment = urutan input).
    const [rawRows] = await pool.query(sql, params);
    const rows = Array.isArray(rawRows) ? [...rawRows].sort((a: any, b: any) => Number(b.id) - Number(a.id)) : rawRows;
    return res.json({ programs: Array.isArray(rows) ? rows.map((row: any) => mapDbTPQ(row)) : [] });
  } catch (error) {
    console.error('[TPQ GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil program TPQ dari MySQL.' });
  }
});

app.post('/api/tpq', async (req, res) => {
  try {
    const body = req.body ?? {};
    const sessionUser = readSessionUserId(req) ? await getUserById(readSessionUserId(req)!) : null;
    if (!sessionUser) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    if (sessionUser.role !== 'mitra' && sessionUser.role !== 'superadmin') return res.status(403).json({ error: 'Akses ditolak.' });
    // Mitra hanya boleh membuat program atas namanya sendiri, tidak bisa memakai id mitra lain dari body.
    if (sessionUser.role === 'mitra') body.mitraId = sessionUser.id;
    const required = ['namaProgram', 'jenisTPQ', 'deskripsiProgram', 'provinsi', 'kota'];
    for (const key of required) if (!body[key]) return res.status(400).json({ error: `${key} wajib diisi.` });
    if (!body.tanggalMulai || !body.tanggalSelesai) return res.status(400).json({ error: 'Tanggal mulai dan tanggal berakhir wajib diisi.' });
    const waLembaga = normalizeWaNumber(body.noWaLembaga);
    if (!waLembaga) return res.status(400).json({ error: 'Nomor WhatsApp lembaga wajib diisi dengan nomor yang valid, contoh 081234567890.' });
    const dateError = validateTPQDates(body);
    if (dateError) return res.status(400).json({ error: dateError });
    if (!['isyarat', 'braille'].includes(body.jenisTPQ)) return res.status(400).json({ error: 'Jenis TPQ harus Isyarat atau Braille.' });
    if (!Array.isArray(body.hariPertemuan) || body.hariPertemuan.length === 0) return res.status(400).json({ error: 'Hari pertemuan wajib dipilih.' });
    const pool = await getPool();
    await ensureTpqContactColumn(pool);
    const mitraIdString = body.mitraId ? String(body.mitraId) : null;
    let mitraNumericId: number | null = null;
    if (mitraIdString) {
      const [uRows] = await pool.query('SELECT id FROM users WHERE user_id_string = ? LIMIT 1', [mitraIdString]);
      if (!Array.isArray(uRows) || !uRows.length) return res.status(400).json({ error: 'Mitra tidak ditemukan di MySQL.' });
      mitraNumericId = Number((uRows as any[])[0].id);
    }
    const id = `tpq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await pool.query(`INSERT INTO tpq_programs
      (program_id_string, mitra_id, mitra_id_string, nama_program, jenis_tpq, deskripsi_program, tujuan_pembelajaran, target_peserta, kuota_peserta, materi_pembelajaran, metode_pembelajaran, kebutuhan_fasilitas, frekuensi_pertemuan, hari_pertemuan, jam_mulai, jam_selesai, tanggal_mulai, tanggal_selesai, batas_pendaftaran, benefit_program, provinsi, kota, lokasi_dan_alamat, latitude, longitude, foto_dokumentasi, nomor_wa_lembaga, status, is_aktif, jumlah_pendaftar)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu_persetujuan', 0, 0)`, [
      id, mitraNumericId, mitraIdString, body.namaProgram, body.jenisTPQ, body.deskripsiProgram, body.tujuanPembelajaran || null, body.targetPeserta || null, Number(body.kuotaPeserta || 0), body.materiPembelajaran || null, body.metodePembelajaran || null, JSON.stringify(Array.isArray(body.kebutuhanFasilitas) ? body.kebutuhanFasilitas : []), body.frekuensiPertemuan || null, JSON.stringify(body.hariPertemuan), body.jamMulai || null, body.jamSelesai || null, body.tanggalMulai, body.tanggalSelesai, body.batasPendaftaran || null, body.benefitProgram || null, body.provinsi, body.kota, body.lokasiDanAlamat, Number(body.latitude), Number(body.longitude), JSON.stringify(Array.isArray(body.fotoDokumentasi) ? body.fotoDokumentasi : []), waLembaga
    ]);
    const [rows] = await pool.query('SELECT tp.*, u.name AS mitraName, u.organization_name AS mitraOrg, u.organization_logo AS userOrgLogo, u.phone AS mitraPhone FROM tpq_programs tp LEFT JOIN users u ON u.id = tp.mitra_id WHERE tp.program_id_string=? LIMIT 1', [id]);
    return res.status(201).json({ program: mapDbTPQ((rows as any[])[0]) });
  } catch (error) {
    console.error('[TPQ POST] error:', error);
    return res.status(500).json({ error: 'Gagal menyimpan program TPQ ke MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

app.put('/api/tpq/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const body = req.body ?? {};
    const pool = await getPool();
    const sessionUser = readSessionUserId(req) ? await getUserById(readSessionUserId(req)!) : null;
    if (!sessionUser) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    const [existing] = await pool.query('SELECT * FROM tpq_programs WHERE program_id_string=? LIMIT 1', [id]);
    if (!Array.isArray(existing) || !existing.length) return res.status(404).json({ error: 'Program TPQ tidak ditemukan.' });
    const existingProgram = (existing as any[])[0];
    const isSuperadmin = sessionUser.role === 'superadmin';
    if (!isSuperadmin && String(existingProgram.mitra_id_string || '') !== String(sessionUser.id)) return res.status(403).json({ error: 'Anda hanya dapat mengubah program TPQ milik sendiri.' });
    const dateError = validateTPQDates(body);
    if (dateError) return res.status(400).json({ error: dateError });
    const waLembaga = normalizeWaNumber(body.noWaLembaga);
    if (!waLembaga) return res.status(400).json({ error: 'Nomor WhatsApp lembaga wajib diisi dengan nomor yang valid, contoh 081234567890.' });
    await ensureTpqContactColumn(pool);
    const adminEdit = isSuperadmin;
    await pool.query(`UPDATE tpq_programs SET nama_program=?, jenis_tpq=?, deskripsi_program=?, tujuan_pembelajaran=?, target_peserta=?, kuota_peserta=?, materi_pembelajaran=?, metode_pembelajaran=?, kebutuhan_fasilitas=?, frekuensi_pertemuan=?, hari_pertemuan=?, jam_mulai=?, jam_selesai=?, tanggal_mulai=?, tanggal_selesai=?, batas_pendaftaran=?, benefit_program=?, provinsi=?, kota=?, lokasi_dan_alamat=?, latitude=?, longitude=?, foto_dokumentasi=?, nomor_wa_lembaga=?, status=IF(?, status, 'menunggu_persetujuan'), is_aktif=IF(?, is_aktif, 0), izinkan_publikasi=IF(?, izinkan_publikasi, 0), updated_at=CURRENT_TIMESTAMP WHERE program_id_string=?`, [
      body.namaProgram, body.jenisTPQ, body.deskripsiProgram, body.tujuanPembelajaran || null, body.targetPeserta || null, Number(body.kuotaPeserta || 0), body.materiPembelajaran || null, body.metodePembelajaran || null, JSON.stringify(Array.isArray(body.kebutuhanFasilitas) ? body.kebutuhanFasilitas : []), body.frekuensiPertemuan || null, JSON.stringify(Array.isArray(body.hariPertemuan) ? body.hariPertemuan : []), body.jamMulai || null, body.jamSelesai || null, body.tanggalMulai || null, body.tanggalSelesai || null, body.batasPendaftaran || null, body.benefitProgram || null, body.provinsi, body.kota, body.lokasiDanAlamat, Number(body.latitude), Number(body.longitude), JSON.stringify(Array.isArray(body.fotoDokumentasi) ? body.fotoDokumentasi : []), waLembaga, adminEdit, adminEdit, adminEdit, id
    ]);
    const [rows] = await pool.query('SELECT tp.*, u.name AS mitraName, u.organization_name AS mitraOrg, u.organization_logo AS userOrgLogo, u.phone AS mitraPhone FROM tpq_programs tp LEFT JOIN users u ON u.id = tp.mitra_id WHERE tp.program_id_string=? LIMIT 1', [id]);
    return res.json({ program: mapDbTPQ((rows as any[])[0]) });
  } catch (error) {
    console.error('[TPQ PUT] error:', error);
    return res.status(500).json({ error: 'Gagal memperbarui program TPQ di MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

app.post('/api/tpq/:id/approve', async (req, res) => {
  try {
    const sessionUser = readSessionUserId(req) ? await getUserById(readSessionUserId(req)!) : null;
    if (!sessionUser || sessionUser.role !== 'superadmin') return res.status(403).json({ error: 'Hanya Superadmin yang dapat menyetujui Pendidikan TPQ.' });
    const id = String(req.params.id);
    const pool = await getPool();
    const [existing] = await pool.query('SELECT program_id_string, nama_program, status FROM tpq_programs WHERE program_id_string=? LIMIT 1', [id]);
    if (!Array.isArray(existing) || !existing.length) return res.status(404).json({ error: 'Pengajuan Pendidikan TPQ tidak ditemukan.' });
    await pool.query("UPDATE tpq_programs SET status='disetujui', is_aktif=0, izinkan_publikasi=0, alasan_penolakan=NULL, updated_at=CURRENT_TIMESTAMP WHERE program_id_string=?", [id]);
    const [rows] = await pool.query('SELECT tp.*, u.name AS mitraName, u.organization_name AS mitraOrg, u.organization_logo AS userOrgLogo, u.phone AS mitraPhone FROM tpq_programs tp LEFT JOIN users u ON u.id = tp.mitra_id OR u.user_id_string = tp.mitra_id_string WHERE tp.program_id_string=? LIMIT 1', [id]);
    const program = mapDbTPQ((rows as any[])[0]);
    await addSystemLog('Super Administrator', 'superadmin', 'Persetujuan Pendidikan TPQ', 'tpq', `Program TPQ ${program.namaProgram} disetujui.`, 'success');
    return res.json({ success: true, program });
  } catch (error) {
    console.error('[TPQ APPROVE] error:', error);
    return res.status(500).json({ error: 'Gagal menyetujui program TPQ.' });
  }
});

app.post('/api/tpq/:id/publish', async (req, res) => {
  try {
    const sessionUser = readSessionUserId(req) ? await getUserById(readSessionUserId(req)!) : null;
    if (!sessionUser || sessionUser.role !== 'superadmin') return res.status(403).json({ error: 'Hanya Superadmin yang dapat mengatur publikasi Pendidikan TPQ.' });
    const id = String(req.params.id);
    const allowed = Boolean(req.body?.izinkanPublikasi);
    const pool = await getPool();
    const [found] = await pool.query('SELECT nama_program, status FROM tpq_programs WHERE program_id_string=? LIMIT 1', [id]);
    if (!Array.isArray(found) || !found.length) return res.status(404).json({ error: 'Program TPQ tidak ditemukan.' });
    if (allowed && (found as any[])[0].status !== 'disetujui') return res.status(409).json({ error: 'Setujui program terlebih dahulu sebelum mengizinkan publikasi.' });
    await pool.query('UPDATE tpq_programs SET izinkan_publikasi=?, is_aktif=?, updated_at=CURRENT_TIMESTAMP WHERE program_id_string=?', [allowed ? 1 : 0, allowed ? 1 : 0, id]);
    await addSystemLog('Super Administrator', 'superadmin', allowed ? 'Izinkan Publikasi Pendidikan TPQ' : 'Cabut Publikasi Pendidikan TPQ', 'tpq', `Publikasi program TPQ ${(found as any[])[0].nama_program}: ${allowed ? 'diizinkan' : 'dinonaktifkan'}.`, 'success');
    return res.json({ success: true, izinkanPublikasi: allowed, isAktif: allowed });
  } catch (error) {
    console.error('[TPQ PUBLISH] error:', error);
    return res.status(500).json({ error: 'Gagal mengatur publikasi Pendidikan TPQ.' });
  }
});

app.post('/api/tpq/:id/reject', async (req, res) => {
  try {
    const sessionUser = readSessionUserId(req) ? await getUserById(readSessionUserId(req)!) : null;
    if (!sessionUser || sessionUser.role !== 'superadmin') return res.status(403).json({ error: 'Hanya Superadmin yang dapat menolak Pendidikan TPQ.' });
    const id = String(req.params.id);
    const reason = String(req.body?.alasanPenolakan ?? '').trim();
    if (!reason) return res.status(400).json({ error: 'Alasan penolakan wajib diisi.' });
    const pool = await getPool();
    const [existing] = await pool.query('SELECT program_id_string, nama_program FROM tpq_programs WHERE program_id_string=? LIMIT 1', [id]);
    if (!Array.isArray(existing) || !existing.length) return res.status(404).json({ error: 'Pengajuan Pendidikan TPQ tidak ditemukan.' });
    await pool.query("UPDATE tpq_programs SET status='ditolak', is_aktif=0, alasan_penolakan=?, updated_at=CURRENT_TIMESTAMP WHERE program_id_string=?", [reason, id]);
    const [rows] = await pool.query('SELECT tp.*, u.name AS mitraName, u.organization_name AS mitraOrg, u.organization_logo AS userOrgLogo, u.phone AS mitraPhone FROM tpq_programs tp LEFT JOIN users u ON u.id = tp.mitra_id OR u.user_id_string = tp.mitra_id_string WHERE tp.program_id_string=? LIMIT 1', [id]);
    const program = mapDbTPQ((rows as any[])[0]);
    await addSystemLog('Super Administrator', 'superadmin', 'Penolakan Pendidikan TPQ', 'tpq', `Program TPQ ${program.namaProgram} ditolak. Alasan: ${reason}`, 'warning');
    return res.json({ success: true, program });
  } catch (error) {
    console.error('[TPQ REJECT] error:', error);
    return res.status(500).json({ error: 'Gagal menolak program TPQ.' });
  }
});

// Kolom gender pada tpq_registrations ditambahkan otomatis sekali per proses bila database lama belum punya.
let tpqGenderColumnReady = false;
async function ensureTpqGenderColumn(pool: any) {
  if (tpqGenderColumnReady) return;
  const [cols] = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tpq_registrations' AND COLUMN_NAME = 'gender'"
  );
  if (!Number((cols as any[])[0]?.n)) {
    await pool.query("ALTER TABLE tpq_registrations ADD COLUMN gender varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER kategori_disabilitas");
  }
  const [addr] = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tpq_registrations' AND COLUMN_NAME = 'alamat'"
  );
  if (!Number((addr as any[])[0]?.n)) {
    await pool.query("ALTER TABLE tpq_registrations ADD COLUMN alamat text COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER gender");
  }
  tpqGenderColumnReady = true;
}

// Daftar peserta TPQ untuk dashboard. Superadmin melihat semua; Mitra hanya peserta program TPQ miliknya.
// Harus didaftarkan SEBELUM route '/api/tpq/:id/...' agar "registrations" tidak dibaca sebagai :id.
app.get('/api/tpq/registrations', async (req, res) => {
  try {
    const sessionUser = readSessionUserId(req) ? await getUserById(readSessionUserId(req)!) : null;
    if (!sessionUser) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    if (sessionUser.role !== 'mitra' && sessionUser.role !== 'superadmin') return res.status(403).json({ error: 'Akses ditolak.' });
    const pool = await getPool();
    await ensureTpqGenderColumn(pool);
    const params: any[] = [];
    let sql = `SELECT r.*, tp.nama_program AS programName, tp.mitra_id_string AS mitraId,
                      u.name AS mitraName, u.organization_name AS mitraOrg
               FROM tpq_registrations r
               JOIN tpq_programs tp ON tp.program_id_string = r.program_id_string
               LEFT JOIN users u ON u.id = tp.mitra_id OR u.user_id_string = tp.mitra_id_string`;
    if (sessionUser.role === 'mitra') {
      sql += ' WHERE tp.mitra_id_string = ?';
      params.push(sessionUser.id);
    }
    sql += ' ORDER BY r.created_at DESC, r.id DESC';
    const [rows] = await pool.query(sql, params);
    const registrations = (Array.isArray(rows) ? rows : []).map((r: any) => ({
      id: String(r.registration_id_string ?? r.id),
      programId: String(r.program_id_string ?? ''),
      programName: r.programName ?? '',
      mitraName: r.mitraOrg || r.mitraName || '',
      namaLengkap: r.nama_lengkap ?? '',
      noWa: r.no_wa ?? '',
      email: r.email ?? '',
      usia: Number(r.usia ?? 0),
      kategoriDisabilitas: r.kategori_disabilitas ?? '',
      gender: r.gender ?? '',
      alamat: r.alamat ?? '',
      catatanKhusus: r.catatan_khusus ?? '',
      waktuDaftar: r.created_at ? new Date(r.created_at).toISOString() : '',
    }));
    return res.json({ registrations });
  } catch (error) {
    console.error('[TPQ registrations GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil peserta TPQ dari MySQL.' });
  }
});

// Pendaftaran peserta TPQ: peserta tidak masuk grup WhatsApp, tetapi menghubungi penyelenggara lewat tombol WhatsApp di frontend.
app.post('/api/tpq/:id/register', async (req, res) => {
  try {
    const id = String(req.params.id);
    const body = req.body ?? {};
    const nama = String(body.namaLengkap ?? '').trim();
    const noWa = String(body.noWa ?? '').trim();
    const email = String(body.email ?? '').trim();
    const usia = Number(body.usia);
    const disabilitas = String(body.kategoriDisabilitas ?? '').trim();
    const catatan = String(body.catatanKhusus ?? '').trim();
    const gender = String(body.gender ?? '').trim();
    const alamat = String(body.alamat ?? '').trim();
    if (!nama || !noWa || !email || !disabilitas) {
      return res.status(400).json({ error: 'Nama, nomor WhatsApp, email, dan kategori peserta wajib diisi.' });
    }
    // Usia opsional di formulir; bila diisi harus 1-120. Bila kosong disimpan 0.
    const usiaFinal = body.usia === undefined || body.usia === null || String(body.usia).trim() === '' ? 0 : usia;
    if (!Number.isInteger(usiaFinal) || usiaFinal < 0 || usiaFinal > 120) {
      return res.status(400).json({ error: 'Usia harus berupa angka antara 1 dan 120 tahun.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Format email tidak valid.' });
    if (!['Tunanetra', 'Tuli', 'Tunanetra dan Tuli'].includes(disabilitas)) return res.status(400).json({ error: 'Kategori peserta harus Tunanetra, Tuli, atau Tunanetra dan Tuli.' });
    if (gender && !['Laki-laki', 'Perempuan'].includes(gender)) return res.status(400).json({ error: 'Jenis kelamin tidak valid.' });
    const pool = await getPool();
    await ensureTpqGenderColumn(pool);
    await ensureTpqContactColumn(pool);
    const [rows] = await pool.query('SELECT tp.id, tp.nama_program, tp.status, tp.izinkan_publikasi, tp.jumlah_pendaftar, tp.kuota_peserta, tp.batas_pendaftaran, tp.nomor_wa_lembaga, u.phone AS mitraPhone FROM tpq_programs tp LEFT JOIN users u ON u.id = tp.mitra_id OR u.user_id_string = tp.mitra_id_string WHERE tp.program_id_string=? LIMIT 1', [id]);
    if (!Array.isArray(rows) || !rows.length) return res.status(404).json({ error: 'Program TPQ tidak ditemukan.' });
    const program = (rows as any[])[0];
    if (program.status !== 'disetujui' || !Boolean(Number(program.izinkan_publikasi))) return res.status(409).json({ error: 'Pendaftaran program ini belum dibuka.' });
    if (program.batas_pendaftaran && String(program.batas_pendaftaran).slice(0, 10) < new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)) return res.status(409).json({ error: 'Batas pendaftaran program ini sudah lewat.' });
    const quota = Number(program.kuota_peserta || 0);
    if (quota > 0 && Number(program.jumlah_pendaftar || 0) >= quota) return res.status(409).json({ error: 'Kuota peserta program ini sudah penuh.' });
    const registrationId = `tpqr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await pool.query(`INSERT INTO tpq_registrations (registration_id_string, program_id_string, nama_lengkap, no_wa, email, usia, kategori_disabilitas, gender, alamat, catatan_khusus)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [registrationId, id, nama, noWa, email, usiaFinal, disabilitas, gender || null, alamat || null, catatan || null]);
    await pool.query('UPDATE tpq_programs SET jumlah_pendaftar=jumlah_pendaftar+1 WHERE program_id_string=?', [id]);
    return res.status(201).json({ success: true, message: 'Pendaftaran TPQ berhasil dikirim.', noWaLembaga: String(program.nomor_wa_lembaga || program.mitraPhone || '') });
  } catch (error) {
    console.error('[TPQ REGISTER] error:', error);
    return res.status(500).json({ error: 'Gagal menyimpan pendaftaran TPQ.' });
  }
});

app.delete('/api/tpq/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const sessionUser = readSessionUserId(req) ? await getUserById(readSessionUserId(req)!) : null;
    if (!sessionUser) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    const pool = await getPool();
    const isSuperadmin = sessionUser.role === 'superadmin';
    const [rows] = await pool.query('SELECT id, mitra_id_string FROM tpq_programs WHERE program_id_string = ? LIMIT 1', [id]);
    if (!Array.isArray(rows) || rows.length === 0) return res.status(404).json({ error: 'Program TPQ tidak ditemukan.' });
    if (!isSuperadmin && String((rows as any[])[0].mitra_id_string || '') !== String(sessionUser.id)) {
      return res.status(403).json({ error: 'Anda hanya dapat menghapus program TPQ milik sendiri.' });
    }
    await pool.query('DELETE FROM tpq_programs WHERE program_id_string = ?', [id]);
    return res.json({ message: 'Program TPQ berhasil dihapus.' });
  } catch (error) {
    console.error('[TPQ DELETE] error:', error);
    return res.status(500).json({ error: 'Gagal menghapus program TPQ dari MySQL.' });
  }
});

// ======================== LINK GRUP WHATSAPP EVENT ========================
// Dipakai form Kelola Event. Sengaja terpisah dari /api/events agar link tidak bocor ke halaman publik.
app.get('/api/events/:id/wa-link', async (req, res) => {
  try {
    const pool = await getPool();
    const [rows] = await pool.query(
      'SELECT link_grup_wa FROM training_proposals WHERE proposal_id_string=? LIMIT 1',
      [String(req.params.id)]
    );
    if (!Array.isArray(rows) || !rows.length) return res.status(404).json({ error: 'Event tidak ditemukan.' });
    return res.json({ waLink: (rows as any[])[0].link_grup_wa ?? '' });
  } catch (error) {
    console.error('[WA-link GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil link grup WhatsApp.' });
  }
});

app.put('/api/events/:id/wa-link', async (req, res) => {
  try {
    const id = String(req.params.id);
    const waLink = String(req.body?.waLink ?? '').trim();
    if (waLink && !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+/.test(waLink)) {
      return res.status(400).json({ error: 'Harus berupa link grup WhatsApp (https://chat.whatsapp.com/...).' });
    }

    const pool = await getPool();
    const [found] = await pool.query('SELECT id FROM training_proposals WHERE proposal_id_string=? LIMIT 1', [id]);
    if (!Array.isArray(found) || !found.length) return res.status(404).json({ error: 'Event tidak ditemukan.' });

    await pool.query('UPDATE training_proposals SET link_grup_wa=? WHERE proposal_id_string=?', [waLink || null, id]);

    // Peserta yang daftar sebelum link ada (atau emailnya gagal) dan punya email asli
    let pending: any[] = [];
    if (waLink) {
      const [rows] = await pool.query(
        `SELECT p.participant_id_string AS pid, p.nama_lengkap AS nama, p.email, tp.nama_kegiatan AS eventName
         FROM participants p
         JOIN training_proposals tp ON tp.id = p.training_proposal_id
         WHERE tp.proposal_id_string=? AND p.link_sent=0 AND p.status_kehadiran <> 'batal'
           AND p.email NOT LIKE '%@peserta.id'`,
        [id]
      );
      pending = Array.isArray(rows) ? (rows as any[]) : [];
    }

    // Balas dulu supaya form tidak menunggu; email dikirim di belakang layar.
    res.json({ success: true, antrean: pending.length });

    for (const p of pending) {
      try {
        await sendWaLinkEmail({ to: p.email, nama: p.nama, eventName: p.eventName, waLink });
        await pool.query('UPDATE participants SET link_sent=1 WHERE participant_id_string=?', [p.pid]);
      } catch (mailErr) {
        console.error('[Mail] Gagal kirim ke', p.email, mailErr);
      }
      await new Promise((resolve) => setTimeout(resolve, 1500)); // jeda agar aman dari batas kirim Gmail
    }
  } catch (error) {
    console.error('[WA-link PUT] error:', error);
    if (!res.headersSent) res.status(500).json({ error: 'Gagal menyimpan link grup WhatsApp.' });
  }
});

// Otorisasi ubah/hapus peserta: Super Admin boleh semua; Mitra hanya peserta dari event miliknya sendiri.
async function authorizeParticipantWrite(req: any, res: any, participant: { eventId?: string }, opts: { superadminOnly?: boolean } = {}): Promise<boolean> {
  const sessionUser = readSessionUserId(req) ? await getUserById(readSessionUserId(req)!) : null;
  if (!sessionUser) { res.status(401).json({ error: 'Silakan login terlebih dahulu.' }); return false; }
  if (sessionUser.role === 'superadmin') return true;
  if (sessionUser.role !== 'mitra' || opts.superadminOnly) { res.status(403).json({ error: 'Akses ditolak.' }); return false; }
  const pool = await getPool();
  const [rows] = await pool.query(
    `SELECT 1 FROM training_proposals tp
     WHERE tp.proposal_id_string = ?
       AND (tp.mitra_id_string = ? OR tp.mitra_id = (SELECT u.id FROM users u WHERE u.user_id_string = ? LIMIT 1))
     LIMIT 1`,
    [participant.eventId ?? '', sessionUser.id, sessionUser.id]
  );
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(403).json({ error: 'Anda tidak memiliki akses ke peserta event mitra lain.' });
    return false;
  }
  return true;
}

// ---- Statistik publik & pencatatan pengunjung website ----
// Tabel site_visits dibuat otomatis (CREATE TABLE IF NOT EXISTS) saat server start
// dan juga dicek lagi saat endpoint dipakai. Yang disimpan hanya ID acak anonim dari
// browser; alamat IP dan identitas pengguna TIDAK disimpan.
let siteVisitsTableReady = false;
async function ensureSiteVisitsTable(pool: any) {
  if (siteVisitsTableReady) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS site_visits (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    visitor_id varchar(64) NOT NULL,
    halaman varchar(255) DEFAULT NULL,
    user_agent varchar(255) DEFAULT NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_sv_visitor (visitor_id, created_at),
    KEY idx_sv_created (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  siteVisitsTableReady = true;
}

// Mesin pencari / robot tidak dihitung sebagai pengunjung.
const BOT_USER_AGENT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|curl|wget|python-requests|httpclient|axios|node-fetch/i;

app.post('/api/public/visit', async (req, res) => {
  try {
    const visitorId = String(req.body?.visitorId ?? '').trim();
    if (!/^[A-Za-z0-9-]{16,64}$/.test(visitorId)) {
      return res.status(400).json({ error: 'visitorId tidak valid.' });
    }
    const userAgent = String(req.headers['user-agent'] ?? '');
    if (!userAgent || BOT_USER_AGENT.test(userAgent)) {
      return res.json({ ok: true, counted: false });
    }
    if (isIpLimited(`visit:${req.ip || 'unknown'}`, 200)) {
      return res.status(429).json({ error: 'Terlalu banyak permintaan.' });
    }

    const pool = await getPool();
    await ensureSiteVisitsTable(pool);

    // Kunjungan berulang dari pengunjung yang sama dalam 30 menit dihitung satu kali.
    const [recent] = await pool.query(
      'SELECT 1 FROM site_visits WHERE visitor_id = ? AND created_at > (NOW() - INTERVAL 30 MINUTE) LIMIT 1',
      [visitorId]
    );
    if (Array.isArray(recent) && recent.length > 0) {
      return res.json({ ok: true, counted: false });
    }

    const halaman = String(req.body?.halaman ?? '/').slice(0, 255);
    await pool.query(
      'INSERT INTO site_visits (visitor_id, halaman, user_agent) VALUES (?, ?, ?)',
      [visitorId, halaman, userAgent.slice(0, 255)]
    );
    return res.json({ ok: true, counted: true });
  } catch (error) {
    console.error('[Public Visit POST] error:', error);
    return res.status(500).json({ error: 'Gagal mencatat kunjungan.' });
  }
});

// Statistik publik untuk landing page: hanya angka total, tanpa data pribadi.
//  - totalPeserta    : peserta event yang tidak berstatus batal
//  - totalPengunjung : jumlah pengunjung unik (ID browser berbeda)
//  - totalKunjungan  : jumlah kunjungan tercatat
app.get('/api/public/stats', async (_req, res) => {
  try {
    const pool = await getPool();
    const [rows] = await pool.query("SELECT COUNT(*) AS total FROM participants WHERE status_kehadiran <> 'batal'");
    const totalPeserta = Array.isArray(rows) ? Number((rows[0] as any)?.total ?? 0) : 0;

    let totalPengunjung = 0;
    let totalKunjungan = 0;
    try {
      await ensureSiteVisitsTable(pool);
      const [v] = await pool.query('SELECT COUNT(DISTINCT visitor_id) AS pengunjung, COUNT(*) AS kunjungan FROM site_visits');
      if (Array.isArray(v) && v[0]) {
        totalPengunjung = Number((v[0] as any).pengunjung ?? 0);
        totalKunjungan = Number((v[0] as any).kunjungan ?? 0);
      }
    } catch (visitError) {
      console.error('[Public Stats] site_visits error:', visitError);
    }

    res.set('Cache-Control', 'no-store');
    return res.json({ totalPeserta, totalPengunjung, totalKunjungan });
  } catch (error) {
    console.error('[Public Stats GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil statistik.' });
  }
});

// ======================== REAL-TIME VISITOR TRACKING ========================
// Pelacakan pengunjung anonim (tanpa login). Yang disimpan hanya UUID acak dari browser,
// jenis perangkat/browser, dan halaman yang dibuka. IP dan identitas TIDAK disimpan.
// Semua waktu disimpan sebagai DATETIME dalam WIB (Asia/Jakarta) agar pengelompokan
// per tanggal/minggu/bulan/tahun konsisten dan tidak bergantung zona waktu server MySQL.
const VISITOR_ONLINE_WINDOW_SEC = 90;      // online bila heartbeat terakhir <= 90 detik lalu
const VISITOR_SESSION_IDLE_MIN = 30;       // sesi baru bila tidak ada aktivitas > 30 menit

const wibDateTime = (offsetMs = 0): string =>
  new Date(Date.now() + 7 * 3600 * 1000 + offsetMs).toISOString().slice(0, 19).replace('T', ' ');
const wibToday = (): string => wibDateTime().slice(0, 10);

let visitorTablesReady = false;
async function ensureVisitorTables(pool: any) {
  if (visitorTablesReady) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS visitors (
    visitor_id varchar(64) NOT NULL,
    first_seen_at datetime NOT NULL,
    last_seen_at datetime NOT NULL,
    last_heartbeat_at datetime NOT NULL,
    current_path varchar(255) DEFAULT NULL,
    device varchar(16) DEFAULT NULL,
    browser varchar(24) DEFAULT NULL,
    PRIMARY KEY (visitor_id),
    KEY idx_v_first (first_seen_at),
    KEY idx_v_hb (last_heartbeat_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await pool.query(`CREATE TABLE IF NOT EXISTS visitor_sessions (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    visitor_id varchar(64) NOT NULL,
    started_at datetime NOT NULL,
    last_activity_at datetime NOT NULL,
    entry_path varchar(255) DEFAULT NULL,
    page_views int unsigned NOT NULL DEFAULT 0,
    is_new_visitor tinyint(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_vs_visitor (visitor_id, last_activity_at),
    KEY idx_vs_started (started_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await pool.query(`CREATE TABLE IF NOT EXISTS visitor_page_views (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    visitor_id varchar(64) NOT NULL,
    session_id bigint unsigned DEFAULT NULL,
    path varchar(255) NOT NULL,
    viewed_at datetime NOT NULL,
    PRIMARY KEY (id),
    KEY idx_vpv_time (viewed_at, visitor_id),
    KEY idx_vpv_visitor (visitor_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  visitorTablesReady = true;
}

const visitorDevice = (ua: string) =>
  /ipad|tablet/i.test(ua) ? 'Tablet' : /mobi|android|iphone|ipod/i.test(ua) ? 'Mobile' : 'Desktop';
const visitorBrowser = (ua: string) =>
  /edg\//i.test(ua) ? 'Edge' : /opr\/|opera/i.test(ua) ? 'Opera' : /firefox|fxios/i.test(ua) ? 'Firefox'
    : /chrome|crios/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : 'Lainnya';

// "/", "/#kegiatan/12" -> label halaman yang mudah dibaca Super Admin.
const visitorPageLabel = (path: string): string => {
  const p = path.toLowerCase();
  if (p === '/' || p === '' || p.startsWith('/#') && p.length <= 2) return 'Beranda';
  if (/#(event|kegiatan|undangan)/.test(p)) return 'Kegiatan';
  if (/#(tpq|pembelajaran|pendidikan)/.test(p)) return 'Pembelajaran';
  if (/#(materi|artikel|article)/.test(p) || p.includes('/materi') || p.includes('/artikel')) return 'Materi';
  if (/#(test|evaluasi|hadir)/.test(p)) return 'Tes / Evaluasi / Kehadiran';
  return 'Halaman Lain';
};

const requireSuperadmin = async (req: any, res: any): Promise<boolean> => {
  const id = readSessionUserId(req);
  const user = id ? await getUserById(id) : null;
  if (!user) { res.status(401).json({ error: 'Silakan login terlebih dahulu.' }); return false; }
  if (user.role !== 'superadmin') { res.status(403).json({ error: 'Hanya Super Admin yang dapat melihat statistik pengunjung.' }); return false; }
  return true;
};

const countOnline = async (pool: any): Promise<number> => {
  const cutoff = wibDateTime(-VISITOR_ONLINE_WINDOW_SEC * 1000);
  const [rows] = await pool.query('SELECT COUNT(*) AS n FROM visitors WHERE last_heartbeat_at >= ?', [cutoff]);
  return Number((rows as any[])[0]?.n ?? 0);
};

// Dipanggil browser: type 'pageview' saat membuka/berpindah halaman, 'heartbeat' tiap 30 detik.
// Beberapa tab dari browser yang sama memakai visitorId yang sama sehingga hanya terhitung 1 pengunjung.
app.post('/api/public/track', async (req, res) => {
  try {
    const visitorId = String(req.body?.visitorId ?? '').trim();
    if (!/^[A-Za-z0-9-]{16,64}$/.test(visitorId)) return res.status(400).json({ error: 'visitorId tidak valid.' });
    const type = req.body?.type === 'heartbeat' ? 'heartbeat' : 'pageview';
    const ua = String(req.headers['user-agent'] ?? '');
    if (!ua || BOT_USER_AGENT.test(ua)) return res.json({ ok: true, counted: false });
    if (isIpLimited(`track:${req.ip || 'unknown'}`, 600)) return res.status(429).json({ error: 'Terlalu banyak permintaan.' });

    const path = String(req.body?.path ?? '/').split('?')[0].slice(0, 255) || '/';
    const pool = await getPool();
    await ensureVisitorTables(pool);

    const now = wibDateTime();
    const idleCutoff = wibDateTime(-VISITOR_SESSION_IDLE_MIN * 60 * 1000);
    const [ins]: any = await pool.query(
      `INSERT IGNORE INTO visitors (visitor_id, first_seen_at, last_seen_at, last_heartbeat_at, current_path, device, browser)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [visitorId, now, now, now, path, visitorDevice(ua), visitorBrowser(ua)]
    );
    const isNewVisitor = Number(ins?.affectedRows) === 1;

    // Kunci baris pengunjung agar dua tab yang terbuka bersamaan tidak membuat dua sesi.
    const conn = await pool.getConnection();
    let sessionId = 0;
    let newSession = false;
    try {
      await conn.beginTransaction();
      await conn.query('SELECT visitor_id FROM visitors WHERE visitor_id = ? FOR UPDATE', [visitorId]);
      const [sess]: any = await conn.query(
        'SELECT id FROM visitor_sessions WHERE visitor_id = ? AND last_activity_at >= ? ORDER BY id DESC LIMIT 1',
        [visitorId, idleCutoff]
      );
      if (Array.isArray(sess) && sess.length > 0) {
        sessionId = Number(sess[0].id);
        await conn.query('UPDATE visitor_sessions SET last_activity_at = ? WHERE id = ?', [now, sessionId]);
      } else {
        const [created]: any = await conn.query(
          'INSERT INTO visitor_sessions (visitor_id, started_at, last_activity_at, entry_path, is_new_visitor) VALUES (?, ?, ?, ?, ?)',
          [visitorId, now, now, path, isNewVisitor ? 1 : 0]
        );
        sessionId = Number(created.insertId);
        newSession = true;
      }
      if (type === 'pageview') {
        await conn.query('INSERT INTO visitor_page_views (visitor_id, session_id, path, viewed_at) VALUES (?, ?, ?, ?)', [visitorId, sessionId, path, now]);
        await conn.query('UPDATE visitor_sessions SET page_views = page_views + 1 WHERE id = ?', [sessionId]);
      }
      await conn.query(
        'UPDATE visitors SET last_seen_at = ?, last_heartbeat_at = ?, current_path = ?, device = ?, browser = ? WHERE visitor_id = ?',
        [now, now, path, visitorDevice(ua), visitorBrowser(ua), visitorId]
      );
      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    // Untuk notifikasi anonim di homepage: sesi terbaru milik pengunjung LAIN (hanya angka, tanpa identitas).
    const [latest]: any = await pool.query(
      'SELECT COALESCE(MAX(id), 0) AS id FROM visitor_sessions WHERE visitor_id <> ?', [visitorId]
    );
    res.set('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      counted: true,
      newSession,
      online: await countOnline(pool),
      latestOtherSessionId: Number(latest?.[0]?.id ?? 0),
      heartbeatSeconds: 30,
    });
  } catch (error) {
    console.error('[Visitor Track] error:', error);
    return res.status(500).json({ error: 'Gagal mencatat aktivitas pengunjung.' });
  }
});

// Jumlah pengunjung online (publik, hanya angka).
app.get('/api/public/online', async (_req, res) => {
  try {
    const pool = await getPool();
    await ensureVisitorTables(pool);
    res.set('Cache-Control', 'no-store');
    return res.json({ online: await countOnline(pool) });
  } catch (error) {
    console.error('[Public Online] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil jumlah pengunjung online.' });
  }
});

// Detail aktivitas langsung: HANYA Super Admin. Kode pengunjung dipendekkan & anonim.
app.get('/api/admin/visitors/live', async (req, res) => {
  try {
    if (!(await requireSuperadmin(req, res))) return;
    const pool = await getPool();
    await ensureVisitorTables(pool);
    const cutoff = wibDateTime(-VISITOR_ONLINE_WINDOW_SEC * 1000);
    const [online]: any = await pool.query(
      `SELECT v.visitor_id, v.current_path, v.device, v.browser, v.last_heartbeat_at,
              s.started_at AS session_started_at, s.last_activity_at AS session_last_activity_at
       FROM visitors v
       LEFT JOIN visitor_sessions s ON s.id = (SELECT MAX(s2.id) FROM visitor_sessions s2 WHERE s2.visitor_id = v.visitor_id)
       WHERE v.last_heartbeat_at >= ? ORDER BY v.last_heartbeat_at DESC LIMIT 100`, [cutoff]);
    const [recent]: any = await pool.query(
      `SELECT s.id, s.visitor_id, s.started_at, s.entry_path, s.is_new_visitor, v.device, v.browser
       FROM visitor_sessions s LEFT JOIN visitors v ON v.visitor_id = s.visitor_id
       ORDER BY s.id DESC LIMIT 15`);
    const code = (id: string) => `#${String(id).replace(/-/g, '').slice(0, 6).toUpperCase()}`;
    // Kolom DATETIME tersimpan sebagai waktu WIB. Driver mengembalikannya sebagai objek Date (zona waktu proses Node),
    // sehingga dibaca ulang dengan getter lokal agar menjadi teks 'YYYY-MM-DD HH:mm:ss' yang sama persis dengan di database,
    // tidak bergeser oleh konversi UTC saat di-serialisasi ke JSON.
    const wibText = (v: any): string | null => {
      if (v == null) return null;
      if (v instanceof Date) {
        if (Number.isNaN(v.getTime())) return null;
        return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())} ${pad2(v.getHours())}:${pad2(v.getMinutes())}:${pad2(v.getSeconds())}`;
      }
      return String(v).replace('T', ' ').slice(0, 19);
    };
    const toMs = (v: any): number | null => {
      if (v == null) return null;
      const t = v instanceof Date ? v.getTime() : Date.parse(String(v).replace(' ', 'T'));
      return Number.isNaN(t) ? null : t;
    };
    res.set('Cache-Control', 'no-store');
    return res.json({
      onlineCount: await countOnline(pool),
      serverTimeWib: wibDateTime(),
      online: (online as any[]).map((r) => ({
        vid: r.visitor_id, code: code(r.visitor_id), path: r.current_path, page: visitorPageLabel(r.current_path || '/'),
        device: r.device, browser: r.browser,
        // Lama berada di website pada sesi berjalan (detik).
        durationSec: (() => {
          const a = toMs(r.session_started_at); const b = Math.max(toMs(r.last_heartbeat_at) ?? 0, toMs(r.session_last_activity_at) ?? 0);
          return a != null && b > 0 ? Math.max(0, Math.round((b - a) / 1000)) : 0;
        })(),
        // sessionStarted = waktu mulai sesi (Waktu Online, tetap selama sesi berjalan); lastHeartbeat = Terakhir Aktif.
        lastHeartbeat: wibText(r.last_heartbeat_at), sessionStarted: wibText(r.session_started_at),
      })),
      recent: (recent as any[]).map((r) => ({
        id: Number(r.id), vid: r.visitor_id, code: code(r.visitor_id), startedAt: wibText(r.started_at), page: visitorPageLabel(r.entry_path || '/'),
        isNewVisitor: !!r.is_new_visitor, device: r.device, browser: r.browser,
      })),
    });
  } catch (error) {
    console.error('[Admin Visitors Live] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil aktivitas pengunjung.' });
  }
});

// Detail aktivitas satu perangkat/pengunjung: HANYA Super Admin.
app.get('/api/admin/visitors/detail', async (req, res) => {
  try {
    if (!(await requireSuperadmin(req, res))) return;
    const vid = String(req.query.vid ?? '').trim();
    if (!/^[A-Za-z0-9-]{16,64}$/.test(vid)) return res.status(400).json({ error: 'Pengunjung tidak valid.' });
    const pool = await getPool();
    await ensureVisitorTables(pool);

    const [vrows]: any = await pool.query('SELECT * FROM visitors WHERE visitor_id = ? LIMIT 1', [vid]);
    const v = (vrows as any[])[0];
    if (!v) return res.status(404).json({ error: 'Data pengunjung tidak ditemukan.' });

    const toMs = (x: any): number | null => {
      if (x == null) return null;
      const t = x instanceof Date ? x.getTime() : Date.parse(String(x).replace(' ', 'T'));
      return Number.isNaN(t) ? null : t;
    };
    const wibText = (x: any): string | null => {
      if (x == null) return null;
      if (x instanceof Date) {
        if (Number.isNaN(x.getTime())) return null;
        return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())} ${pad2(x.getHours())}:${pad2(x.getMinutes())}:${pad2(x.getSeconds())}`;
      }
      return String(x).replace('T', ' ').slice(0, 19);
    };
    const secBetween = (a: number | null, b: number | null) => (a != null && b != null ? Math.max(0, Math.round((b - a) / 1000)) : 0);

    const [sessionRows]: any = await pool.query(
      `SELECT id, started_at, last_activity_at, entry_path, page_views
       FROM visitor_sessions WHERE visitor_id = ? ORDER BY id DESC LIMIT 20`, [vid]);
    const sessionIds = (sessionRows as any[]).map((r) => r.id);
    let viewRows: any[] = [];
    if (sessionIds.length) {
      const [vr]: any = await pool.query(
        'SELECT session_id, path, viewed_at FROM visitor_page_views WHERE session_id IN (?) ORDER BY viewed_at ASC, id ASC', [sessionIds]);
      viewRows = vr as any[];
    }
    const [totRows]: any = await pool.query(
      `SELECT COUNT(*) AS sessions, COALESCE(SUM(TIMESTAMPDIFF(SECOND, started_at, last_activity_at)), 0) AS secs,
              COALESCE(SUM(page_views), 0) AS views
       FROM visitor_sessions WHERE visitor_id = ?`, [vid]);
    const tot = (totRows as any[])[0] ?? {};

    const pageAgg = new Map<string, { page: string; views: number; seconds: number }>();
    const sessions = (sessionRows as any[]).map((sr) => {
      const startMs = toMs(sr.started_at);
      const endMs = toMs(sr.last_activity_at);
      const own = viewRows.filter((x) => x.session_id === sr.id);
      const pages = own.map((pv, i) => {
        const t = toMs(pv.viewed_at);
        const next = own[i + 1] ? toMs(own[i + 1].viewed_at) : endMs;
        const seconds = secBetween(t, next);
        const label = visitorPageLabel(pv.path || '/');
        const agg = pageAgg.get(label) ?? { page: label, views: 0, seconds: 0 };
        agg.views += 1; agg.seconds += seconds; pageAgg.set(label, agg);
        return { page: label, path: pv.path, viewedAt: wibText(pv.viewed_at), seconds };
      });
      return {
        id: Number(sr.id), startedAt: wibText(sr.started_at), lastActivityAt: wibText(sr.last_activity_at),
        durationSec: secBetween(startMs, endMs), entryPage: visitorPageLabel(sr.entry_path || '/'),
        pageViews: Number(sr.page_views ?? 0), pages,
      };
    });

    const hbText = wibText(v.last_heartbeat_at);
    res.set('Cache-Control', 'no-store');
    return res.json({
      code: `#${String(vid).replace(/-/g, '').slice(0, 6).toUpperCase()}`,
      device: v.device, browser: v.browser,
      isOnline: !!hbText && hbText >= wibDateTime(-VISITOR_ONLINE_WINDOW_SEC * 1000),
      currentPage: visitorPageLabel(v.current_path || '/'), currentPath: v.current_path,
      firstSeenAt: wibText(v.first_seen_at), lastSeenAt: wibText(v.last_seen_at), lastHeartbeatAt: hbText,
      serverTimeWib: wibDateTime(),
      totals: { sessions: Number(tot.sessions ?? 0), pageViews: Number(tot.views ?? 0), durationSec: Number(tot.secs ?? 0) },
      pageSummary: Array.from(pageAgg.values()).sort((a, b) => b.seconds - a.seconds || b.views - a.views),
      sessions,
    });
  } catch (error) {
    console.error('[Admin Visitors Detail] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil detail aktivitas pengunjung.' });
  }
});

const MONTH_NAMES_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const pad2 = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
const parseYmd = (s: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return ymd(d) === s ? d : null;
};
const addDaysUtc = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
const fmtIdDate = (s: string) => { const d = parseYmd(s)!; return `${d.getUTCDate()} ${MONTH_NAMES_ID[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

// Mengubah pilihan filter menjadi rentang tanggal (WIB) + cara pengelompokan grafik.
function resolveVisitorRange(q: any): { start: string; end: string; granularity: 'hour' | 'day' | 'month'; label: string } | { error: string } {
  const mode = String(q.mode || 'day');
  if (mode === 'day') {
    const d = parseYmd(String(q.date || wibToday()));
    if (!d) return { error: 'Tanggal tidak valid.' };
    return { start: ymd(d), end: ymd(d), granularity: 'hour', label: fmtIdDate(ymd(d)) };
  }
  if (mode === 'week') {
    // Format <input type="week">: 2026-W50 (ISO: Senin–Minggu). Boleh juga tanggal biasa.
    const w = /^(\d{4})-W(\d{2})$/.exec(String(q.week || ''));
    let monday: Date;
    if (w) {
      const jan4 = new Date(Date.UTC(+w[1], 0, 4));
      const week1Monday = addDaysUtc(jan4, -((jan4.getUTCDay() + 6) % 7));
      monday = addDaysUtc(week1Monday, (+w[2] - 1) * 7);
    } else {
      const d = parseYmd(String(q.date || wibToday()));
      if (!d) return { error: 'Minggu tidak valid.' };
      monday = addDaysUtc(d, -((d.getUTCDay() + 6) % 7));
    }
    const sunday = addDaysUtc(monday, 6);
    return { start: ymd(monday), end: ymd(sunday), granularity: 'day', label: `Minggu ${fmtIdDate(ymd(monday))} – ${fmtIdDate(ymd(sunday))}` };
  }
  if (mode === 'month') {
    const m = /^(\d{4})-(\d{2})$/.exec(String(q.month || wibToday().slice(0, 7)));
    if (!m || +m[2] < 1 || +m[2] > 12) return { error: 'Bulan tidak valid.' };
    const first = new Date(Date.UTC(+m[1], +m[2] - 1, 1));
    const last = new Date(Date.UTC(+m[1], +m[2], 0));
    return { start: ymd(first), end: ymd(last), granularity: 'day', label: `${MONTH_NAMES_ID[+m[2] - 1]} ${m[1]}` };
  }
  if (mode === 'year') {
    const y = Number(q.year || wibToday().slice(0, 4));
    if (!Number.isInteger(y) || y < 2000 || y > 2100) return { error: 'Tahun tidak valid.' };
    return { start: `${y}-01-01`, end: `${y}-12-31`, granularity: 'month', label: `Tahun ${y}` };
  }
  if (mode === 'range') {
    const s = parseYmd(String(q.start || '')); const e = parseYmd(String(q.end || ''));
    if (!s || !e) return { error: 'Tanggal awal dan tanggal akhir wajib diisi.' };
    if (e < s) return { error: 'Tanggal akhir tidak boleh lebih awal dari tanggal awal.' };
    if ((e.getTime() - s.getTime()) / 86400000 > 731) return { error: 'Rentang tanggal maksimal 2 tahun.' };
    const span = (e.getTime() - s.getTime()) / 86400000;
    return { start: ymd(s), end: ymd(e), granularity: span > 92 ? 'month' : 'day', label: `${fmtIdDate(ymd(s))} – ${fmtIdDate(ymd(e))}` };
  }
  return { error: 'Mode filter tidak dikenal.' };
}

type VisitorRange = { start: string; end: string; granularity: 'hour' | 'day' | 'month'; label: string };
// Menghitung statistik pengunjung satu periode (dipakai halaman statistik dan unduhan PDF).
async function computeVisitorStats(pool: any, range: VisitorRange) {
  await ensureVisitorTables(pool);
  const from = `${range.start} 00:00:00`;
  const to = `${ymd(addDaysUtc(parseYmd(range.end)!, 1))} 00:00:00`; // batas atas eksklusif

  const [[pv]]: any = await pool.query(
    'SELECT COUNT(*) AS views, COUNT(DISTINCT visitor_id) AS visitors FROM visitor_page_views WHERE viewed_at >= ? AND viewed_at < ?', [from, to]);
  const [[nv]]: any = await pool.query(
    'SELECT COUNT(*) AS n FROM visitors WHERE first_seen_at >= ? AND first_seen_at < ?', [from, to]);
  const [[ss]]: any = await pool.query(
    'SELECT COUNT(*) AS n FROM visitor_sessions WHERE started_at >= ? AND started_at < ?', [from, to]);

  const totalVisitors = Number(pv?.visitors ?? 0);
  const newVisitors = Math.min(Number(nv?.n ?? 0), totalVisitors);

  const bucketExpr = range.granularity === 'hour' ? 'HOUR(viewed_at)'
    : range.granularity === 'month' ? "DATE_FORMAT(viewed_at, '%Y-%m')" : "DATE_FORMAT(viewed_at, '%Y-%m-%d')";
  const [bucketRows]: any = await pool.query(
    `SELECT ${bucketExpr} AS b, COUNT(*) AS views, COUNT(DISTINCT visitor_id) AS visitors
     FROM visitor_page_views WHERE viewed_at >= ? AND viewed_at < ? GROUP BY b`, [from, to]);
  const byBucket = new Map<string, { views: number; visitors: number }>();
  for (const r of bucketRows as any[]) byBucket.set(String(r.b), { views: Number(r.views), visitors: Number(r.visitors) });

  // Isi bucket kosong agar grafik berisi seluruh jam / hari / bulan pada periode.
  const series: { key: string; label: string; views: number; visitors: number }[] = [];
  if (range.granularity === 'hour') {
    for (let h = 0; h < 24; h++) series.push({ key: String(h), label: `${pad2(h)}:00`, ...(byBucket.get(String(h)) ?? { views: 0, visitors: 0 }) });
  } else if (range.granularity === 'month') {
    let cur = new Date(Date.UTC(+range.start.slice(0, 4), +range.start.slice(5, 7) - 1, 1));
    const endD = parseYmd(range.end)!;
    while (cur <= endD) {
      const key = `${cur.getUTCFullYear()}-${pad2(cur.getUTCMonth() + 1)}`;
      series.push({ key, label: `${MONTH_NAMES_ID[cur.getUTCMonth()].slice(0, 3)} ${String(cur.getUTCFullYear()).slice(2)}`, ...(byBucket.get(key) ?? { views: 0, visitors: 0 }) });
      cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 1));
    }
  } else {
    const DOW = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    for (let d = parseYmd(range.start)!; d <= parseYmd(range.end)!; d = addDaysUtc(d, 1)) {
      const key = ymd(d);
      series.push({ key, label: `${d.getUTCDate()}/${d.getUTCMonth() + 1}`, ...(byBucket.get(key) ?? { views: 0, visitors: 0 }), dow: DOW[d.getUTCDay()] } as any);
    }
  }

  const [topRows]: any = await pool.query(
    `SELECT path, COUNT(*) AS views, COUNT(DISTINCT visitor_id) AS visitors FROM visitor_page_views
     WHERE viewed_at >= ? AND viewed_at < ? GROUP BY path ORDER BY views DESC LIMIT 10`, [from, to]);
  const [devRows]: any = await pool.query(
    `SELECT COALESCE(v.device, 'Desktop') AS device, COUNT(DISTINCT p.visitor_id) AS n
     FROM visitor_page_views p LEFT JOIN visitors v ON v.visitor_id = p.visitor_id
     WHERE p.viewed_at >= ? AND p.viewed_at < ? GROUP BY device`, [from, to]);

  return {
    range: { start: range.start, end: range.end, granularity: range.granularity, label: range.label, timezone: 'Asia/Jakarta' },
    cards: {
      online: await countOnline(pool),
      totalVisitors,
      newVisitors,
      returningVisitors: Math.max(totalVisitors - newVisitors, 0),
      pageViews: Number(pv?.views ?? 0),
      sessions: Number(ss?.n ?? 0),
    },
    series,
    topPages: (topRows as any[]).map((r) => ({ path: r.path, page: visitorPageLabel(r.path), views: Number(r.views), visitors: Number(r.visitors) })),
    devices: (devRows as any[]).map((r) => ({ device: r.device, visitors: Number(r.n) })),
    generatedAtWib: wibDateTime(),
  };
}

app.get('/api/admin/visitors/stats', async (req, res) => {
  try {
    if (!(await requireSuperadmin(req, res))) return;
    const range = resolveVisitorRange(req.query);
    if ('error' in range) return res.status(400).json({ error: range.error });
    const pool = await getPool();
    const stats = await computeVisitorStats(pool, range);
    res.set('Cache-Control', 'no-store');
    return res.json(stats);
  } catch (error) {
    console.error('[Admin Visitors Stats] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil statistik pengunjung.' });
  }
});

// Data lengkap untuk unduhan PDF: statistik periode + daftar pengunjung pada periode tersebut. HANYA Super Admin.
const VISITOR_REPORT_MAX_ROWS = 500;
app.get('/api/admin/visitors/report', async (req, res) => {
  try {
    if (!(await requireSuperadmin(req, res))) return;
    const range = resolveVisitorRange(req.query);
    if ('error' in range) return res.status(400).json({ error: range.error });
    const pool = await getPool();
    const stats = await computeVisitorStats(pool, range);
    const from = `${range.start} 00:00:00`;
    const to = `${ymd(addDaysUtc(parseYmd(range.end)!, 1))} 00:00:00`;

    const [rows]: any = await pool.query(
      `SELECT p.visitor_id, COUNT(*) AS views, MIN(p.viewed_at) AS first_at, MAX(p.viewed_at) AS last_at,
              v.device, v.browser, v.first_seen_at,
              (SELECT COUNT(*) FROM visitor_sessions s WHERE s.visitor_id = p.visitor_id AND s.started_at >= ? AND s.started_at < ?) AS sessions,
              (SELECT COALESCE(SUM(TIMESTAMPDIFF(SECOND, s.started_at, s.last_activity_at)), 0) FROM visitor_sessions s
                WHERE s.visitor_id = p.visitor_id AND s.started_at >= ? AND s.started_at < ?) AS secs
       FROM visitor_page_views p LEFT JOIN visitors v ON v.visitor_id = p.visitor_id
       WHERE p.viewed_at >= ? AND p.viewed_at < ?
       GROUP BY p.visitor_id, v.device, v.browser, v.first_seen_at
       ORDER BY views DESC, last_at DESC LIMIT ?`,
      [from, to, from, to, from, to, VISITOR_REPORT_MAX_ROWS]);

    const wibText = (x: any): string | null => {
      if (x == null) return null;
      if (x instanceof Date) {
        if (Number.isNaN(x.getTime())) return null;
        return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())} ${pad2(x.getHours())}:${pad2(x.getMinutes())}:${pad2(x.getSeconds())}`;
      }
      return String(x).replace('T', ' ').slice(0, 19);
    };
    const visitors = (rows as any[]).map((r) => {
      const firstSeen = wibText(r.first_seen_at);
      return {
        code: `#${String(r.visitor_id).replace(/-/g, '').slice(0, 6).toUpperCase()}`,
        device: r.device ?? 'Desktop', browser: r.browser ?? '-',
        isNew: !!firstSeen && firstSeen >= from && firstSeen < to,
        sessions: Number(r.sessions ?? 0), pageViews: Number(r.views ?? 0), durationSec: Number(r.secs ?? 0),
        firstActivityAt: wibText(r.first_at), lastActivityAt: wibText(r.last_at),
      };
    });
    res.set('Cache-Control', 'no-store');
    return res.json({ ...stats, visitors, visitorsTotal: stats.cards.totalVisitors, visitorsShown: visitors.length });
  } catch (error) {
    console.error('[Admin Visitors Report] error:', error);
    return res.status(500).json({ error: 'Gagal menyiapkan data laporan pengunjung.' });
  }
});

app.get('/api/participants', async (req, res) => {
  try {
    const pool = await getPool();
    const params: any[] = [];
    const where: string[] = [];
    const sessionUser = readSessionUserId(req) ? await getUserById(readSessionUserId(req)!) : null;
    // Jangan izinkan Mitra mengambil daftar global. Batasi hanya event milik akun tersebut.
    if (!sessionUser) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    if (sessionUser.role === 'mitra') {
      // Tabel training_proposals tidak punya kolom mitra_org; pemilik dicocokkan lewat id string atau id numerik user.
      where.push('(tp.mitra_id_string = ? OR tp.mitra_id = (SELECT u.id FROM users u WHERE u.user_id_string = ? LIMIT 1))');
      params.push(sessionUser.id, sessionUser.id);
    } else if (sessionUser.role !== 'superadmin') {
      return res.status(403).json({ error: 'Akses ditolak.' });
    }
    if (typeof req.query.eventId === 'string' && req.query.eventId) { where.push('p.event_id_string = ?'); params.push(req.query.eventId); }
    if (typeof req.query.disability === 'string' && req.query.disability) { where.push('p.kategori_disabilitas = ?'); params.push(req.query.disability); }

    let sql = `SELECT p.*, tp.nama_kegiatan AS eventTitle
               FROM participants p
               LEFT JOIN training_proposals tp ON tp.proposal_id_string=p.event_id_string`;
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
    sql += ' ORDER BY p.created_at DESC, p.id DESC';

    const [rows] = await pool.query(sql, params);
    const mapped = Array.isArray(rows) ? (rows as any[]).map(mapDbParticipant) : [];
    return res.json({ participants: await enrichKehadiran(pool, mapped) });
  } catch (error) {
    console.error('[Participants GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil peserta dari MySQL.' });
  }
});

app.post('/api/participants', async (req, res) => {
  try {
    const body = req.body ?? {};
    const { eventId, namaLengkap, noWa, email, usia, kategoriDisabilitas, kebutuhanFasilitas, catatanKhusus } = body;
    const jenisKelamin = ['Laki-laki', 'Perempuan'].includes(String(body.jenisKelamin ?? '')) ? String(body.jenisKelamin) : null;
    const alamatPeserta = String(body.alamat ?? '').trim() || null;
    if (!eventId || !namaLengkap || !noWa || !kategoriDisabilitas) {
      return res.status(400).json({ error: 'Nama lengkap, Nomor WhatsApp, dan Kategori Disabilitas wajib diisi' });
    }

    const pool = await getPool();
    const [eventRows] = await pool.query(
      `SELECT id, proposal_id_string, nama_kegiatan, COALESCE(kuota_disetujui, target_dan_kuota_peserta) AS maxQuota,
              jumlah_pendaftar, is_aktif, status, batas_pendaftaran
       FROM training_proposals WHERE proposal_id_string=? LIMIT 1`,
      [String(eventId)]
    );
    if (!Array.isArray(eventRows) || !eventRows.length) return res.status(404).json({ error: 'Event pelatihan tidak ditemukan' });

    const event = eventRows[0] as any;
    // Batas pendaftaran (hari terakhir masih buka). Dibandingkan dengan tanggal WIB (UTC+7).
    const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const batasDaftar = dateOnly(event.batas_pendaftaran);
    if (batasDaftar && batasDaftar < todayWib) {
      return res.status(409).json({ error: 'Mohon maaf, batas pendaftaran untuk pelatihan ini sudah berakhir.' });
    }
    const maxQuota = Number(event.maxQuota || 0);
    if (maxQuota > 0 && Number(event.jumlah_pendaftar || 0) >= maxQuota) {
      return res.status(400).json({ error: 'Mohon maaf, kuota pendaftaran untuk pelatihan ini sudah penuh.' });
    }

    const participantId = `pt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const fasilitas = Array.isArray(kebutuhanFasilitas) ? kebutuhanFasilitas : [];

    await pool.query(
      `INSERT INTO participants
       (participant_id_string, training_proposal_id, event_id_string, nama_lengkap, no_wa, email, usia,
        kategori_disabilitas, kebutuhan_fasilitas, catatan_khusus, jenis_kelamin, alamat, status_kehadiran)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'terdaftar')`,
      [
        participantId, Number(event.id), String(eventId), String(namaLengkap).trim(), String(noWa).trim(),
        email ? String(email).trim() : `${String(noWa).trim()}@peserta.id`,
        Number(usia || 0), String(kategoriDisabilitas), JSON.stringify(fasilitas), catatanKhusus || null, jenisKelamin, alamatPeserta
      ]
    );
    await pool.query('UPDATE training_proposals SET jumlah_pendaftar = jumlah_pendaftar + 1 WHERE id = ?', [Number(event.id)]);

    // Link grup WA hanya diberikan setelah pendaftaran berhasil, dan hanya untuk event yang disetujui & aktif.
    // Link TIDAK pernah ikut di GET /api/events (mapDbEvent memakai daftar field tetap).
    const [waRows] = await pool.query(
      `SELECT link_grup_wa FROM training_proposals
       WHERE id=? AND status='disetujui' AND is_aktif=1 LIMIT 1`,
      [Number(event.id)]
    );
    const waLink: string | null = (waRows as any[])[0]?.link_grup_wa || null;

    // Email = cadangan kalau peserta menutup halaman. Kalau gagal, pendaftaran tetap sukses.
    const cleanEmail = email ? String(email).trim() : '';
    if (waLink && isRealEmail(cleanEmail)) {
      sendWaLinkEmail({
        to: cleanEmail,
        nama: String(namaLengkap).trim(),
        eventName: String(event.nama_kegiatan),
        waLink,
      })
        .then(() => pool.query('UPDATE participants SET link_sent=1 WHERE participant_id_string=?', [participantId]))
        .catch((mailErr: unknown) => console.error('[Mail] Gagal kirim link WA:', mailErr));
    }

    const participant = await getParticipantById(participantId);
    const updatedEvent = await getEventById(String(eventId));
    return res.status(201).json({
      success: true,
      participant,
      event: updatedEvent,
      jumlahPendaftar: updatedEvent?.jumlahPendaftar ?? 0,
      waLink,
    });
  } catch (error) {
    console.error('[Participants POST] error:', error);
    return res.status(500).json({ error: 'Gagal menyimpan peserta ke MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

app.patch('/api/participants/:id/status', async (req, res) => {
  try {
    const id = String(req.params.id);
    const status = req.body?.statusKehadiran;
    if (!['terdaftar', 'hadir', 'batal'].includes(status)) return res.status(400).json({ error: 'Status kehadiran tidak valid.' });

    const pool = await getPool();
    const participant = await getParticipantById(id);
    if (!participant) return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    if (!(await authorizeParticipantWrite(req, res, participant))) return;
    // 'hadir' / 'terdaftar' tidak diset manual: ditentukan oleh jumlah hari hadir dan batas minimal kegiatan.
    const finalStatus = status === 'batal' ? 'batal' : derivedStatusKehadiran(participant);
    await pool.query('UPDATE participants SET status_kehadiran=?, updated_at=CURRENT_TIMESTAMP WHERE participant_id_string=?', [finalStatus, id]);
    return res.json({ success: true, participant: await getParticipantById(id) });
  } catch (error) {
    console.error('[Participants STATUS] error:', error);
    return res.status(500).json({ error: 'Gagal memperbarui status peserta.' });
  }
});

app.put('/api/participants/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const current = await getParticipantById(id);
    if (!current) return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    if (!(await authorizeParticipantWrite(req, res, current))) return;
    const body = req.body ?? {};
    const pool = await getPool();

    await pool.query(
      `UPDATE participants SET
        nama_lengkap=?, no_wa=?, email=?, usia=?, kategori_disabilitas=?,
        kebutuhan_fasilitas=?, catatan_khusus=?, status_kehadiran=?, jenis_kelamin=?, alamat=?, nilai_pretest=?, nilai_postest=?, updated_at=CURRENT_TIMESTAMP
       WHERE participant_id_string=?`,
      [
        body.namaLengkap ?? current.namaLengkap,
        body.noWa ?? current.noWa,
        body.email ?? current.email,
        body.usia !== undefined ? Number(body.usia) : current.usia,
        body.kategoriDisabilitas ?? current.kategoriDisabilitas,
        JSON.stringify(body.kebutuhanFasilitas !== undefined ? body.kebutuhanFasilitas : current.kebutuhanFasilitas),
        body.catatanKhusus !== undefined ? body.catatanKhusus : current.catatanKhusus,
        (body.statusKehadiran ?? current.statusKehadiran) === 'batal' ? 'batal' : derivedStatusKehadiran(current),
        body.jenisKelamin !== undefined ? (body.jenisKelamin || null) : (current.jenisKelamin || null),
        body.alamat !== undefined ? (body.alamat || null) : (current.alamat || null),
        body.nilaiPretest !== undefined ? (body.nilaiPretest === '' || body.nilaiPretest === null ? null : Number(body.nilaiPretest)) : (current.nilaiPretest ?? null),
        body.nilaiPostest !== undefined ? (body.nilaiPostest === '' || body.nilaiPostest === null ? null : Number(body.nilaiPostest)) : (current.nilaiPostest ?? null),
        id
      ]
    );
    return res.json({ success: true, participant: await getParticipantById(id) });
  } catch (error) {
    console.error('[Participants PUT] error:', error);
    return res.status(500).json({ error: 'Gagal memperbarui peserta di MySQL.' });
  }
});

app.delete('/api/participants/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const participant = await getParticipantById(id);
    if (!participant) return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
    if (!(await authorizeParticipantWrite(req, res, participant, { superadminOnly: true }))) return;

    const pool = await getPool();
    const [result] = await pool.query('DELETE FROM participants WHERE participant_id_string=?', [id]);
    if ((result as any).affectedRows) {
      await pool.query(
        `UPDATE training_proposals SET jumlah_pendaftar=GREATEST(jumlah_pendaftar - 1, 0)
         WHERE proposal_id_string=?`,
        [participant.eventId]
      );
    }
    return res.json({ success: true, message: `Peserta ${participant.namaLengkap} berhasil dihapus`, participantId: id });
  } catch (error) {
    console.error('[Participants DELETE] error:', error);
    return res.status(500).json({ error: 'Gagal menghapus peserta dari MySQL.' });
  }
});

// ======================== DISABILITIES ========================

app.get('/api/disabilities', async (req, res) => {
  try {
    const pool = await getPool();
    const [rows] = await pool.query(
      `SELECT id, disability_id_string, kode, nama, kategori_utama, deskripsi,
              metode_pembelajaran, fasilitas_rekomendasi, warna_hex, icon, is_aktif, created_at
       FROM disabilities ORDER BY created_at DESC, id DESC`
    );
    const disabilities = Array.isArray(rows) ? rows.map(mapDbDisability) : [];
    return res.json({ disabilities, data: disabilities });
  } catch (error) {
    console.error('[Disabilities GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil kategori disabilitas dari MySQL.' });
  }
});

app.post('/api/disabilities', async (req, res) => {
  try {
    const body = req.body ?? {};
    if (!body.kode || !body.nama) return res.status(400).json({ error: 'Kode dan Nama Kategori Disabilitas wajib diisi' });

    const pool = await getPool();
    const kode = String(body.kode).trim().toLowerCase().replace(/\s+/g, '_');
    const [existing] = await pool.query('SELECT id FROM disabilities WHERE LOWER(kode)=? LIMIT 1', [kode]);
    if (Array.isArray(existing) && existing.length) return res.status(409).json({ error: `Kode disabilitas "${kode}" sudah ada dalam master data` });

    const id = `dis_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await pool.query(
      `INSERT INTO disabilities
       (disability_id_string, kode, nama, kategori_utama, deskripsi, metode_pembelajaran,
        fasilitas_rekomendasi, warna_hex, icon, is_aktif)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        id, kode, String(body.nama).trim(), body.kategoriUtama || 'Sensorik',
        body.deskripsi || '', body.metodePembelajaran || 'Metode pembelajaran ramah disabilitas standar Kemenag RI',
        JSON.stringify(Array.isArray(body.fasilitasRekomendasi) ? body.fasilitasRekomendasi : []),
        body.warnaHex || '#005a71', body.icon || 'accessible'
      ]
    );
    const [rows] = await pool.query('SELECT * FROM disabilities WHERE disability_id_string=? LIMIT 1', [id]);
    const disability = Array.isArray(rows) && rows.length ? mapDbDisability(rows[0]) : null;
    return res.status(201).json({ success: true, disability, item: disability });
  } catch (error) {
    console.error('[Disabilities POST] error:', error);
    return res.status(500).json({ error: 'Gagal menyimpan kategori disabilitas ke MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

app.put('/api/disabilities/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const pool = await getPool();
    const [currentRows] = await pool.query('SELECT * FROM disabilities WHERE disability_id_string=? LIMIT 1', [id]);
    if (!Array.isArray(currentRows) || !currentRows.length) return res.status(404).json({ error: 'Data disabilitas tidak ditemukan' });

    const current = currentRows[0] as any;
    const body = req.body ?? {};
    const kode = body.kode !== undefined ? String(body.kode).trim().toLowerCase().replace(/\s+/g, '_') : current.kode;

    const [dupe] = await pool.query('SELECT id FROM disabilities WHERE LOWER(kode)=? AND disability_id_string<>? LIMIT 1', [kode, id]);
    if (Array.isArray(dupe) && dupe.length) return res.status(409).json({ error: `Kode disabilitas "${kode}" sudah digunakan.` });

    await pool.query(
      `UPDATE disabilities SET
       kode=?, nama=?, kategori_utama=?, deskripsi=?, metode_pembelajaran=?,
       fasilitas_rekomendasi=?, warna_hex=?, icon=?, is_aktif=?, updated_at=CURRENT_TIMESTAMP
       WHERE disability_id_string=?`,
      [
        kode,
        body.nama ?? current.nama,
        body.kategoriUtama ?? current.kategori_utama,
        body.deskripsi !== undefined ? body.deskripsi : current.deskripsi,
        body.metodePembelajaran ?? current.metode_pembelajaran,
        JSON.stringify(body.fasilitasRekomendasi !== undefined ? body.fasilitasRekomendasi : jsonParse<string[]>(current.fasilitas_rekomendasi, [])),
        body.warnaHex ?? current.warna_hex,
        body.icon ?? current.icon,
        body.isAktif !== undefined ? Boolean(body.isAktif) : Boolean(current.is_aktif),
        id
      ]
    );
    const [rows] = await pool.query('SELECT * FROM disabilities WHERE disability_id_string=? LIMIT 1', [id]);
    const disability = Array.isArray(rows) && rows.length ? mapDbDisability(rows[0]) : null;
    return res.json({ success: true, disability, item: disability });
  } catch (error) {
    console.error('[Disabilities PUT] error:', error);
    return res.status(500).json({ error: 'Gagal memperbarui kategori disabilitas di MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

app.delete('/api/disabilities/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const pool = await getPool();
    const [rows] = await pool.query('SELECT nama FROM disabilities WHERE disability_id_string=? LIMIT 1', [id]);
    if (!Array.isArray(rows) || !rows.length) return res.status(404).json({ error: 'Data disabilitas tidak ditemukan' });

    try {
      const [result] = await pool.query('DELETE FROM disabilities WHERE disability_id_string=?', [id]);
      if ((result as any).affectedRows === 0) return res.status(404).json({ error: 'Data disabilitas tidak ditemukan' });
      return res.json({ success: true, message: `Kategori disabilitas "${(rows[0] as any).nama}" berhasil dihapus`, id });
    } catch (dbError: any) {
      if (dbError?.code === 'ER_ROW_IS_REFERENCED_2' || dbError?.code === 'ER_ROW_IS_REFERENCED') {
        return res.status(409).json({
          error: 'Kategori disabilitas masih digunakan oleh data lain sehingga tidak dapat dihapus. Nonaktifkan kategori tersebut terlebih dahulu.',
          code: dbError.code
        });
      }
      throw dbError;
    }
  } catch (error) {
    console.error('[Disabilities DELETE] error:', error);
    return res.status(500).json({ error: 'Gagal menghapus kategori disabilitas dari MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

// ======================== EVENT CATEGORIES ========================

app.get('/api/event-categories', async (req, res) => {
  try {
    const pool = await getPool();
    const [rows] = await pool.query(
      `SELECT id, category_id_string, kode, nama, deskripsi, icon, warna_hex, is_aktif, urutan, created_at, updated_at
       FROM event_categories ORDER BY urutan ASC, id ASC`
    );
    const [evRows] = await pool.query('SELECT jenis_event, nama_kegiatan, event_category_id_string FROM training_proposals');
    const events = Array.isArray(evRows) ? evRows : [];

    const categories = Array.isArray(rows) ? rows.map(mapDbEventCategory).map((cat) => {
      const count = events.filter((e: any) => {
        const j = String(e.jenis_event || '').toLowerCase();
        const n = cat.nama.toLowerCase();
        const k = cat.kode.toLowerCase();
        return j === n || j === k || (k.length > 2 && j.includes(k)) || (cat.kode === 'Orang Umum' && j.includes('umum'));
      }).length;
      return { ...cat, eventCount: count };
    }) : [];

    return res.json({ categories, data: categories });
  } catch (error) {
    console.error('[EventCategories GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil kategori event.' });
  }
});

app.post('/api/event-categories', async (req, res) => {
  try {
    const body = req.body ?? {};
    if (!body.nama) return res.status(400).json({ error: 'Nama Kategori Event wajib diisi.' });

    const pool = await getPool();
    const rawKode = body.kode ? String(body.kode).trim() : String(body.nama).trim();
    const kode = rawKode.replace(/[^a-zA-Z0-9\s_-]/g, '').trim();

    const [existing] = await pool.query('SELECT id FROM event_categories WHERE LOWER(kode)=? LIMIT 1', [kode.toLowerCase()]);
    if (Array.isArray(existing) && existing.length) {
      return res.status(409).json({ error: `Kode/nama kategori "${kode}" sudah ada.` });
    }

    const id = `cat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const [all] = await pool.query('SELECT id FROM event_categories');
    const urutan = Number(body.urutan || (Array.isArray(all) ? all.length + 1 : 1));

    await pool.query(
      `INSERT INTO event_categories
       (category_id_string, kode, nama, deskripsi, icon, warna_hex, is_aktif, urutan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        kode,
        String(body.nama).trim(),
        body.deskripsi || '',
        body.icon || 'category',
        body.warnaHex || '#0284c7',
        body.isAktif !== undefined ? Boolean(body.isAktif) : true,
        urutan,
      ]
    );

    const [rows] = await pool.query('SELECT * FROM event_categories WHERE category_id_string=? LIMIT 1', [id]);
    const category = Array.isArray(rows) && rows.length ? mapDbEventCategory(rows[0]) : null;
    await addSystemLog('Super Admin', 'superadmin', 'Tambah Kategori Event', 'Kategori Event', `Menambahkan kategori "${body.nama}"`);
    return res.status(201).json({ success: true, category, item: category });
  } catch (error) {
    console.error('[EventCategories POST] error:', error);
    return res.status(500).json({ error: 'Gagal menambahkan kategori event.', details: error instanceof Error ? error.message : String(error) });
  }
});

app.put('/api/event-categories/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const pool = await getPool();
    const [currentRows] = await pool.query('SELECT * FROM event_categories WHERE category_id_string=? LIMIT 1', [id]);
    if (!Array.isArray(currentRows) || !currentRows.length) {
      return res.status(404).json({ error: 'Kategori event tidak ditemukan.' });
    }

    const current = currentRows[0] as any;
    const body = req.body ?? {};
    const oldName = current.nama;
    const oldKode = current.kode;
    const newName = body.nama !== undefined ? String(body.nama).trim() : oldName;
    const newKode = body.kode !== undefined ? String(body.kode).trim() : oldKode;

    // Check duplicate code if changed
    if (newKode.toLowerCase() !== oldKode.toLowerCase()) {
      const [dupe] = await pool.query(
        'SELECT id FROM event_categories WHERE LOWER(kode)=? AND category_id_string<>? LIMIT 1',
        [newKode.toLowerCase(), id]
      );
      if (Array.isArray(dupe) && dupe.length) {
        return res.status(409).json({ error: `Kode kategori "${newKode}" sudah digunakan.` });
      }
    }

    // Cascade update: If name or code changed, cascade edit to all associated events!
    if (newName && (newName !== oldName || newKode !== oldKode)) {
      try {
        await pool.query(
          'UPDATE training_proposals SET jenis_event=? WHERE jenis_event=? OR jenis_event=?',
          [newName, oldName, oldKode]
        );
      } catch (cascadeErr) {
        console.warn('[Cascade Update Warning]', cascadeErr);
      }
    }

    await pool.query(
      `UPDATE event_categories SET
       kode=?, nama=?, deskripsi=?, icon=?, warna_hex=?, is_aktif=?, urutan=?, updated_at=CURRENT_TIMESTAMP
       WHERE category_id_string=?`,
      [
        newKode,
        newName,
        body.deskripsi !== undefined ? body.deskripsi : current.deskripsi,
        body.icon ?? current.icon,
        body.warnaHex ?? current.warna_hex,
        body.isAktif !== undefined ? Boolean(body.isAktif) : Boolean(current.is_aktif),
        body.urutan !== undefined ? Number(body.urutan) : Number(current.urutan || 0),
        id,
      ]
    );

    const [rows] = await pool.query('SELECT * FROM event_categories WHERE category_id_string=? LIMIT 1', [id]);
    const category = Array.isArray(rows) && rows.length ? mapDbEventCategory(rows[0]) : null;
    await addSystemLog('Super Admin', 'superadmin', 'Edit Kategori Event', 'Kategori Event', `Memperbarui kategori "${newName}" (sinkronisasi event berhasil)`);
    return res.json({ success: true, category, item: category });
  } catch (error) {
    console.error('[EventCategories PUT] error:', error);
    return res.status(500).json({ error: 'Gagal memperbarui kategori event.', details: error instanceof Error ? error.message : String(error) });
  }
});

app.delete('/api/event-categories/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const pool = await getPool();
    const [rows] = await pool.query('SELECT nama, kode FROM event_categories WHERE category_id_string=? LIMIT 1', [id]);
    if (!Array.isArray(rows) || !rows.length) {
      return res.status(404).json({ error: 'Kategori event tidak ditemukan.' });
    }

    const oldName = (rows[0] as any).nama;
    const oldKode = (rows[0] as any).kode;

    // Putuskan relasi kategori baru agar tidak menyisakan ID kategori yang sudah dihapus.
    try {
      await pool.query(
        'UPDATE training_proposals SET event_category_id_string=NULL WHERE event_category_id_string=?',
        [id]
      );
    } catch (cascadeErr) {
      console.warn('[Cascade Delete Warning] event_category_id_string:', cascadeErr);
    }

    // Cascade legacy untuk event lama yang masih memakai jenis_event.
    try {
      await pool.query(
        'UPDATE training_proposals SET jenis_event=? WHERE jenis_event=? OR jenis_event=?',
        ['Pelatihan Al-Quran', oldName, oldKode]
      );
    } catch (cascadeErr) {
      console.warn('[Cascade Delete Warning]', cascadeErr);
    }

    await pool.query('DELETE FROM event_categories WHERE category_id_string=?', [id]);
    await addSystemLog('Super Admin', 'superadmin', 'Hapus Kategori Event', 'Kategori Event', `Menghapus kategori "${oldName}"`);
    return res.json({ success: true, message: `Kategori event "${oldName}" berhasil dihapus.`, id });
  } catch (error) {
    console.error('[EventCategories DELETE] error:', error);
    return res.status(500).json({ error: 'Gagal menghapus kategori event.', details: error instanceof Error ? error.message : String(error) });
  }
});

// ======================== COMMUNITIES ========================

app.get('/api/communities', async (req, res) => {
  try {
    const pool = await getPool();
    const params: any[] = [];
    const where: string[] = [];
    if (typeof req.query.category === 'string' && req.query.category) {
      where.push('JSON_CONTAINS(kategori_disabilitas, ?)');
      params.push(JSON.stringify(String(req.query.category)));
    }
    if (typeof req.query.province === 'string' && req.query.province) {
      where.push('LOWER(provinsi)=LOWER(?)');
      params.push(req.query.province);
    }

    let sql = `SELECT qc.*, users.organization_logo AS user_org_logo, COUNT(tp.id) AS activeEventsCount
               FROM quran_communities qc
               LEFT JOIN users ON users.id = qc.user_id
               LEFT JOIN training_proposals tp ON tp.provinsi=qc.provinsi AND tp.is_aktif=1`;
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
    sql += ` GROUP BY qc.id ORDER BY qc.created_at DESC, qc.id DESC`;

    const [rows] = await pool.query(sql, params);
    return res.json({ communities: Array.isArray(rows) ? rows.map(mapDbCommunity) : [] });
  } catch (error) {
    console.error('[Communities GET] error:', error);
    return res.status(500).json({ error: 'Gagal mengambil komunitas dari MySQL.' });
  }
});

app.post('/api/communities', async (req, res) => {
  try {
    const body = req.body ?? {};
    if (!body.namaLembaga || !body.alamatLengkap || !body.provinsi || !body.kota) {
      return res.status(400).json({ error: 'Nama Lembaga, Alamat, Provinsi, dan Kota wajib diisi' });
    }

    const pool = await getPool();
    let numericUserId: number | null = null;
    const userIdString = body.userId ? String(body.userId) : null;
    if (userIdString) {
      const [uRows] = await pool.query('SELECT id FROM users WHERE user_id_string=? LIMIT 1', [userIdString]);
      if (!Array.isArray(uRows) || !uRows.length) return res.status(400).json({ error: 'Pengguna pemilik komunitas tidak ditemukan.' });
      numericUserId = Number((uRows as any[])[0].id);
    }

    const id = `comm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await pool.query(
      `INSERT INTO quran_communities
       (community_id_string, user_id, nama_lembaga, kategori_disabilitas, provinsi, kota,
        alamat_lengkap, latitude, longitude, kontak_wa, kontak_email, jumlah_santri,
        fasilitas_tersedia, program_unggulan, deskripsi, is_verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        id, numericUserId, String(body.namaLembaga).trim(),
        JSON.stringify(Array.isArray(body.kategoriDisabilitas) ? body.kategoriDisabilitas : []),
        String(body.provinsi), String(body.kota), String(body.alamatLengkap),
        Number(body.latitude || 0), Number(body.longitude || 0),
        String(body.kontakWa || ''), body.kontakEmail || null, Number(body.jumlahSantri || 0),
        JSON.stringify(Array.isArray(body.fasilitasTersedia) ? body.fasilitasTersedia : []),
        String(body.programUnggulan || ''), String(body.deskripsi || '')
      ]
    );
    const [rows] = await pool.query('SELECT * FROM quran_communities WHERE community_id_string=? LIMIT 1', [id]);
    const community = Array.isArray(rows) && rows.length ? mapDbCommunity(rows[0]) : null;
    return res.status(201).json({ success: true, community });
  } catch (error) {
    console.error('[Communities POST] error:', error);
    return res.status(500).json({ error: 'Gagal menyimpan komunitas ke MySQL.', details: error instanceof Error ? error.message : String(error) });
  }
});

// ======================== REPORTS ========================

app.get('/api/reports/summary', async (req, res) => {
  try {
    const pool = await getPool();

    const [statsRows] = await pool.query(
      `SELECT
        (SELECT COUNT(*) FROM training_proposals) AS totalProposals,
        (SELECT COUNT(*) FROM training_proposals WHERE status='disetujui') AS approvedEvents,
        (SELECT COUNT(*) FROM training_proposals WHERE status='menunggu_persetujuan') AS pendingProposals,
        (SELECT COUNT(*) FROM training_proposals WHERE status='ditolak') AS rejectedProposals,
        (SELECT COUNT(*) FROM participants) AS totalParticipants,
        (SELECT COUNT(*) FROM quran_communities) AS totalCommunities,
        (SELECT COUNT(*) FROM users WHERE role='mitra') AS totalMitra,
        (SELECT COUNT(*) FROM users WHERE role='superadmin') AS totalSuperAdmin`
    );
    const statsRow = (statsRows as any[])[0] ?? {};

    const [participantsRows] = await pool.query(
      `SELECT p.*, tp.nama_kegiatan AS eventTitle
       FROM participants p LEFT JOIN training_proposals tp ON tp.proposal_id_string=p.event_id_string
       ORDER BY p.created_at DESC`
    );
    const reportParticipants = await enrichKehadiran(pool, Array.isArray(participantsRows) ? (participantsRows as any[]).map(mapDbParticipant) : []);

    const [eventsRows] = await pool.query(
      `SELECT tp.*, u.name AS mitraName, u.organization_name AS mitraOrg
       FROM training_proposals tp LEFT JOIN users u ON u.id=tp.mitra_id
       ORDER BY tp.created_at DESC`
    );
    const reportEvents = Array.isArray(eventsRows) ? eventsRows.map(mapDbEvent) : [];

    const [communityRows] = await pool.query(`SELECT provinsi, COUNT(*) AS total FROM quran_communities GROUP BY provinsi`);
    const regionBreakdown: Record<string, number> = {};
    for (const row of communityRows as any[]) regionBreakdown[row.provinsi] = Number(row.total);

    const disabilityRows = await pool.query(
      `SELECT kategori_disabilitas, COUNT(*) AS total FROM participants GROUP BY kategori_disabilitas`
    );
    const disabilityCounts: Record<string, number> = {};
    for (const row of disabilityRows[0] as any[]) disabilityCounts[row.kategori_disabilitas] = Number(row.total);

    const funnelStages = {
      totalPendaftar: reportParticipants.length,
      terverifikasi: reportParticipants.filter(p => p.kebutuhanFasilitas.length > 0 || Boolean(p.noWa)).length,
      assessment: reportParticipants.filter(p => p.statusKehadiran !== 'batal').length,
      pelatihanAktif: reportParticipants.filter(p => p.statusKehadiran === 'terdaftar' || p.statusKehadiran === 'hadir').length,
      // Lulus = jumlah hari hadir memenuhi batas minimal kegiatan (statusKehadiran 'hadir' diturunkan dari itu).
      lulusSertifikasi: reportParticipants.filter(p => p.statusKehadiran === 'hadir').length,
    };

    const stats: SystemStats = {
      totalProposals: Number(statsRow.totalProposals || 0),
      approvedEvents: Number(statsRow.approvedEvents || 0),
      pendingProposals: Number(statsRow.pendingProposals || 0),
      rejectedProposals: Number(statsRow.rejectedProposals || 0),
      totalParticipants: Number(statsRow.totalParticipants || 0),
      totalCommunities: Number(statsRow.totalCommunities || 0),
      totalMitra: Number(statsRow.totalMitra || 0),
      totalSuperAdmin: Number(statsRow.totalSuperAdmin || 0),
    };

    return res.json({ stats, disabilityCounts, funnelStages, regionBreakdown, participants: reportParticipants, events: reportEvents });
  } catch (error) {
    console.error('[Reports Summary] error:', error);
    return res.status(500).json({ error: 'Gagal membuat ringkasan laporan.' });
  }
});

async function ensureInitialPasswords() {
  try {
    const pool = await getPool();
    const initialHash = await bcrypt.hash('password123', 12);
    const [rows] = await pool.query(
      `SELECT user_id_string, password FROM users
       WHERE password IS NULL OR password='' OR password LIKE '%REPLACE_WITH_%' OR password NOT LIKE '$2%'`
    );
    for (const row of rows as any[]) {
      await pool.query('UPDATE users SET password=? WHERE user_id_string=?', [initialHash, row.user_id_string]);
      console.log(`[Auth] Password awal password123 diterapkan ke akun ${row.user_id_string}.`);
    }
  } catch (error) {
    console.error('[Auth] Gagal memeriksa password awal:', error);
  }
}

// ======================== SERVER & VITE INTEGRATION ========================
// ======================== SKEMA TAMBAHAN (revisi) ========================
async function ensureColumn(pool: any, table: string, column: string, ddl: string) {
  const [cols] = await pool.query(
    'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [table, column]
  );
  if (!Number((cols as any[])[0]?.n)) await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`);
}

// Pertanyaan awal evaluasi (hanya diisi bila tabel masih kosong). Super Admin dapat mengubahnya di menu Evaluasi.
async function seedEvaluasiPertanyaan(pool: any) {
  const [cnt] = await pool.query('SELECT COUNT(*) AS n FROM evaluasi_pertanyaan');
  if (Number((cnt as any[])[0]?.n)) return;
  const defaults: Record<'kegiatan' | 'narasumber', string[]> = {
    kegiatan: [
      'Tujuan dan materi kegiatan disampaikan dengan jelas.',
      'Materi kegiatan sesuai dengan kebutuhan saya.',
      'Waktu dan durasi pelaksanaan kegiatan sudah tepat.',
      'Panitia melayani peserta dengan baik dan responsif.',
      'Fasilitas dan platform kegiatan mendukung kelancaran acara.',
      'Kegiatan ini aksesibel dan ramah bagi peserta disabilitas.',
      'Secara keseluruhan, saya puas dengan kegiatan ini.',
    ],
    narasumber: [
      'Narasumber menguasai materi yang disampaikan.',
      'Narasumber menyampaikan materi dengan jelas dan mudah dipahami.',
      'Narasumber menggunakan metode dan media yang sesuai bagi peserta disabilitas.',
      'Narasumber memberi kesempatan bertanya dan menjawab dengan baik.',
      'Narasumber mengelola waktu dengan baik.',
      'Secara keseluruhan, saya puas dengan penyampaian narasumber.',
    ],
  };
  for (const jenis of ['kegiatan', 'narasumber'] as const) {
    for (let i = 0; i < defaults[jenis].length; i++) {
      await pool.query('INSERT INTO evaluasi_pertanyaan (pertanyaan_id_string, jenis, teks, urutan) VALUES (?,?,?,?)',
        [`evq_${Date.now()}_${jenis[0]}${i}_${Math.random().toString(36).slice(2, 5)}`, jenis, defaults[jenis][i], i + 1]);
    }
  }
}

// Soal lama (sebelum ada paket) dipindahkan ke paket otomatis agar tetap bisa dipakai peserta.
// Satu paket per kombinasi (jenis tes, event). Kategori awal 'isyarat'; Super Admin dapat mengubahnya lewat "Ubah Paket".
// Soal bertipe 'latihan' tidak dipindahkan (tidak dipakai di test peserta). Aman dijalankan berulang.
async function migrateLegacySoalToPaket(pool: any) {
  const [groups] = await pool.query(
    `SELECT b.tipe, b.event_id_string, tp.nama_kegiatan
       FROM bank_soal b LEFT JOIN training_proposals tp ON tp.proposal_id_string = b.event_id_string
      WHERE b.paket_id_string IS NULL AND b.tipe IN ('pretest','postest')
      GROUP BY b.tipe, b.event_id_string, tp.nama_kegiatan`);
  for (const g of groups as any[]) {
    const label = g.tipe === 'pretest' ? 'Pretest' : 'Postest';
    const nama = (g.event_id_string ? `${label} ${String(g.nama_kegiatan ?? 'Event').slice(0, 90)}` : `${label} Umum`) + ' (data lama)';
    const id = `paket_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await pool.query('INSERT INTO bank_soal_paket (paket_id_string, tipe, kategori, nama) VALUES (?,?,?,?)', [id, g.tipe, 'isyarat', nama]);
    if (g.event_id_string) await pool.query('UPDATE bank_soal SET paket_id_string=? WHERE paket_id_string IS NULL AND tipe=? AND event_id_string=?', [id, g.tipe, g.event_id_string]);
    else await pool.query("UPDATE bank_soal SET paket_id_string=? WHERE paket_id_string IS NULL AND tipe=? AND (event_id_string IS NULL OR event_id_string='')", [id, g.tipe]);
  }
}

async function ensureRevisionSchema() {
  const pool = await getPool();
  // Nama paket pretest/postest yang ditetapkan Super Admin saat menyetujui event.
  await ensureColumn(pool, 'training_proposals', 'nama_pretest', 'varchar(150) NULL');
  await ensureColumn(pool, 'training_proposals', 'nama_postest', 'varchar(150) NULL');
  // Daftar nama narasumber kegiatan (array JSON berisi string), diisi Super Admin di Kelola Kegiatan.
  await ensureColumn(pool, 'training_proposals', 'narasumber', 'text NULL');
  await ensureColumn(pool, 'participants', 'jenis_kelamin', 'varchar(20) NULL');
  await ensureColumn(pool, 'participants', 'alamat', 'text NULL');
  await ensureColumn(pool, 'participants', 'nilai_pretest', 'decimal(5,2) NULL');
  await ensureColumn(pool, 'participants', 'nilai_postest', 'decimal(5,2) NULL');
  await ensureColumn(pool, 'tpq_registrations', 'alamat', 'text NULL');
  await ensureColumn(pool, 'tpq_programs', 'jenis_pendidikan', "varchar(100) NULL");
  await pool.query(`CREATE TABLE IF NOT EXISTS bank_soal (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    soal_id_string varchar(50) NOT NULL,
    mitra_id_string varchar(50) DEFAULT NULL,
    event_id_string varchar(50) DEFAULT NULL,
    tipe enum('pretest','postest','latihan') NOT NULL DEFAULT 'latihan',
    pertanyaan text NOT NULL,
    pilihan json NOT NULL,
    jawaban_benar varchar(5) DEFAULT NULL,
    created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY soal_id_string (soal_id_string)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  // Evaluasi per kegiatan: pertanyaan survei skala Likert 1-5 (kegiatan & narasumber) + saran/kritik.
  await pool.query(`CREATE TABLE IF NOT EXISTS evaluasi_pertanyaan (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    pertanyaan_id_string varchar(50) NOT NULL,
    jenis enum('kegiatan','narasumber') NOT NULL,
    teks varchar(500) NOT NULL,
    urutan int NOT NULL DEFAULT 0,
    is_aktif tinyint(1) NOT NULL DEFAULT 1,
    created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY pertanyaan_id_string (pertanyaan_id_string), KEY idx_eval_q_jenis (jenis, urutan)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await pool.query(`CREATE TABLE IF NOT EXISTS evaluasi_respon (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    respon_id_string varchar(50) NOT NULL,
    event_id_string varchar(50) NOT NULL,
    jenis enum('kegiatan','narasumber') NOT NULL,
    email varchar(255) NOT NULL,
    jawaban json NOT NULL,
    saran text NULL,
    created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY respon_id_string (respon_id_string),
    UNIQUE KEY uq_eval_event_jenis_email (event_id_string, jenis, email)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  try { await seedEvaluasiPertanyaan(pool); } catch (e) { console.error('[Seed pertanyaan evaluasi]', e); }
  // Paket soal: Jenis Tes (pretest/postest) -> Kategori (isyarat/braille) -> Paket bernama (diisi Super Admin) -> Soal.
  await pool.query(`CREATE TABLE IF NOT EXISTS bank_soal_paket (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    paket_id_string varchar(50) NOT NULL,
    tipe enum('pretest','postest') NOT NULL,
    kategori enum('isyarat','braille') NOT NULL,
    nama varchar(150) NOT NULL,
    created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY paket_id_string (paket_id_string),
    KEY idx_paket_tipe_kategori (tipe, kategori)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await ensureColumn(pool, 'bank_soal', 'paket_id_string', 'varchar(50) NULL');
  try { await migrateLegacySoalToPaket(pool); } catch (e) { console.error('[Migrasi soal lama ke paket]', e); }
  await pool.query(`CREATE TABLE IF NOT EXISTS kosakata_isyarat (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    kata_id_string varchar(50) NOT NULL,
    kata varchar(150) NOT NULL,
    kategori varchar(100) DEFAULT NULL,
    deskripsi text,
    video_url varchar(500) DEFAULT NULL,
    created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY kata_id_string (kata_id_string)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  // Gambar kosakata: boleh berupa tautan (https://...) atau gambar kecil yang diunggah (data URL).
  await ensureColumn(pool, 'kosakata_isyarat', 'gambar_url', 'mediumtext NULL');
  // Urutan tampil (diatur Super Admin). Data lama diberi urutan awal sesuai abjad agar tampilan tidak berubah.
  await ensureColumn(pool, 'kosakata_isyarat', 'urutan', 'int NOT NULL DEFAULT 0');
  try {
    await pool.query(
      `UPDATE kosakata_isyarat k
         JOIN (SELECT id, ROW_NUMBER() OVER (ORDER BY kata ASC) AS rn FROM kosakata_isyarat) t ON k.id = t.id
          SET k.urutan = t.rn
        WHERE k.urutan = 0`
    );
  } catch {
    // Fallback untuk MySQL/MariaDB lama tanpa window function: pakai urutan pembuatan.
    await pool.query('UPDATE kosakata_isyarat SET urutan = id WHERE urutan = 0');
  }
}

async function requireStaff(req: any, res: any) {
  const uid = readSessionUserId(req);
  const user = uid ? await getUserById(uid) : null;
  if (!user) { res.status(401).json({ error: 'Silakan login terlebih dahulu.' }); return null; }
  if (user.role !== 'mitra' && user.role !== 'superadmin') { res.status(403).json({ error: 'Akses ditolak.' }); return null; }
  return user;
}

// Bank soal bersifat terpusat: hanya Super Admin yang boleh membaca/mengelola lewat dashboard.
async function requireSuperadminOnly(req: any, res: any) {
  const user = await requireStaff(req, res);
  if (!user) return null;
  if (user.role !== 'superadmin') { res.status(403).json({ error: 'Fitur ini hanya dapat dikelola Super Admin.' }); return null; }
  return user;
}

// Tabel Manajemen Artikel dibuat otomatis saat server dimulai.
// Dengan demikian, instalasi fitur artikel tidak memerlukan tabel yang dibuat manual terlebih dahulu.
async function ensureArticleTables() {
  const pool = await getPool();
  await pool.query(`CREATE TABLE IF NOT EXISTS articles (
    id VARCHAR(36) NOT NULL,
    title VARCHAR(180) NOT NULL,
    category VARCHAR(80) NOT NULL,
    excerpt VARCHAR(300) NOT NULL DEFAULT '',
    content MEDIUMTEXT NOT NULL,
    status ENUM('draft','published') NOT NULL DEFAULT 'draft',
    created_by VARCHAR(100) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    published_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_articles_status_updated (status, updated_at),
    KEY idx_articles_category (category)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  // Foto sampul artikel: ditambahkan otomatis pada tabel lama yang belum punya kolomnya.
  const [coverCol] = await pool.query(
    `SELECT COUNT(*) AS total FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'articles' AND COLUMN_NAME = 'cover_image'`
  );
  if (!Number((coverCol as any[])[0]?.total)) {
    await pool.query('ALTER TABLE articles ADD COLUMN cover_image MEDIUMTEXT NULL AFTER content');
  }
  // Nomor urut tampil di daftar materi publik (diatur Super Admin). NULL = belum diberi nomor, tampil setelah yang bernomor.
  const [orderCol] = await pool.query(
    `SELECT COUNT(*) AS total FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'articles' AND COLUMN_NAME = 'display_order'`
  );
  if (!Number((orderCol as any[])[0]?.total)) {
    await pool.query('ALTER TABLE articles ADD COLUMN display_order INT NULL AFTER status');
    await pool.query('ALTER TABLE articles ADD KEY idx_articles_display_order (display_order)');
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS article_settings (
    setting_key VARCHAR(50) NOT NULL,
    setting_value JSON NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (setting_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await pool.query(
    `INSERT INTO article_settings (setting_key, setting_value) VALUES (?, ?), (?, ?)
     ON DUPLICATE KEY UPDATE setting_key = VALUES(setting_key)`,
    [
      'categories', JSON.stringify(['Pedoman Braille', 'Panduan Braille', 'Pedoman Isyarat', 'Panduan Isyarat', 'Kosa Isyarat']),
      'fonts', JSON.stringify(['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Courier New']),
    ]
  );
  // Font hasil impor file (TTF / OTF / WOFF / WOFF2). Berkas disimpan di database agar tidak hilang
  // saat hosting memakai filesystem sementara (mis. Railway).
  await pool.query(`CREATE TABLE IF NOT EXISTS article_fonts (
    id INT NOT NULL AUTO_INCREMENT,
    family VARCHAR(60) NOT NULL,
    format VARCHAR(10) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_size INT NOT NULL,
    data LONGBLOB NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_article_fonts_family (family)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

function mapDbArticle(row: any) {
  return {
    id: String(row.id),
    title: row.title ?? '',
    category: row.category ?? '',
    excerpt: row.excerpt ?? '',
    content: row.content ?? '',
    coverImage: row.cover_image ?? '',
    status: row.status === 'published' ? 'published' : 'draft',
    displayOrder: row.display_order === null || row.display_order === undefined ? null : Number(row.display_order),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
  };
}

function sanitizeArticleHtml(value: unknown): string {
  let html = String(value ?? '');
  // Pertahanan dasar untuk konten rich-text yang disimpan oleh editor admin.
  html = html.replace(/<\s*(script|style|iframe|object|embed|form|input|button)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  html = html.replace(/<\s*(script|style|iframe|object|embed|form|input|button)\b[^>]*\/?>/gi, '');
  html = html.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/(href|src)\s*=\s*(["'])\s*javascript:[\s\S]*?\2/gi, '$1="#"');
  html = html.replace(/javascript\s*:/gi, '');
  return html;
}

function normalizeArticleInput(body: any) {
  const title = String(body?.title ?? '').trim().slice(0, 180);
  const category = String(body?.category ?? '').trim().slice(0, 80);
  const excerpt = String(body?.excerpt ?? '').trim().slice(0, 300);
  const content = sanitizeArticleHtml(body?.content);
  const status = body?.status === 'published' ? 'published' : 'draft';
  const coverImage = String(body?.coverImage ?? '').trim();
  const rawOrder = body?.displayOrder;
  const parsedOrder = rawOrder === null || rawOrder === undefined || rawOrder === '' ? NaN : Math.floor(Number(rawOrder));
  const displayOrder = Number.isFinite(parsedOrder) && parsedOrder >= 1 && parsedOrder <= 9999 ? parsedOrder : null;
  return { title, category, excerpt, content, status, coverImage, displayOrder };
}

// Foto sampul: tautan http(s) atau gambar hasil unggahan (data URL png/jpg/webp/gif), maks ~2 MB.
const ARTICLE_COVER_MAX_LENGTH = 2_800_000;
function validateArticleCover(coverImage: string): string | null {
  if (!coverImage) return null;
  if (!/^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/i.test(coverImage)) {
    return 'Foto sampul tidak valid. Gunakan file gambar PNG, JPG, WEBP, atau GIF.';
  }
  if (coverImage.length > ARTICLE_COVER_MAX_LENGTH) return 'Ukuran foto sampul terlalu besar (maksimal 2 MB).';
  return null;
}

// Jika nomor urut yang dipilih sudah dipakai artikel lain, artikel lama bernomor >= itu digeser +1 (disisipkan).
async function makeRoomForArticleOrder(pool: any, order: number | null, exceptId: string) {
  if (order === null) return;
  const [taken] = await pool.query('SELECT id FROM articles WHERE display_order = ? AND id <> ? LIMIT 1', [order, exceptId]);
  if (!(taken as any[]).length) return;
  await pool.query('UPDATE articles SET display_order = display_order + 1 WHERE display_order >= ? AND id <> ?', [order, exceptId]);
}

// Endpoint publik: hanya artikel yang benar-benar berstatus published.
app.get('/api/articles', async (req, res) => {
  try {
    const pool = await getPool();
    const category = String(req.query.category ?? '').trim();
    const [rows] = await pool.query(
      `SELECT id, title, category, excerpt, content, cover_image, status, display_order, created_at, updated_at, published_at
         FROM articles
        WHERE status = 'published' AND (? = '' OR category = ?)
        ORDER BY (display_order IS NULL) ASC, display_order ASC, COALESCE(published_at, updated_at) DESC`,
      [category, category]
    );
    return res.json({ articles: (rows as any[]).map(mapDbArticle) });
  } catch (error) {
    console.error('[Public Articles GET]', error);
    return res.status(500).json({ error: 'Gagal mengambil artikel publik.' });
  }
});

// Endpoint admin: semua artikel, termasuk draf. Hanya Super Admin.
app.get('/api/admin/articles', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const pool = await getPool();
    const [rows] = await pool.query(
      `SELECT id, title, category, excerpt, content, cover_image, status, display_order, created_at, updated_at, published_at
         FROM articles ORDER BY (display_order IS NULL) ASC, display_order ASC, updated_at DESC`
    );
    return res.json({ articles: (rows as any[]).map(mapDbArticle) });
  } catch (error) {
    console.error('[Admin Articles GET]', error);
    return res.status(500).json({ error: 'Gagal mengambil artikel dari database.' });
  }
});

app.post('/api/admin/articles', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const article = normalizeArticleInput(req.body);
    if (!article.title || !article.category || !article.content.replace(/<[^>]*>/g, '').trim()) {
      return res.status(400).json({ error: 'Judul, kategori, dan isi artikel wajib diisi.' });
    }
    const coverError = validateArticleCover(article.coverImage);
    if (coverError) return res.status(400).json({ error: coverError });
    const id = crypto.randomUUID();
    const pool = await getPool();
    await makeRoomForArticleOrder(pool, article.displayOrder, id);
    await pool.query(
      `INSERT INTO articles (id, title, category, excerpt, content, cover_image, status, display_order, created_by, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)` ,
      [id, article.title, article.category, article.excerpt, article.content, article.coverImage || null, article.status, article.displayOrder, user.id, article.status === 'published' ? new Date() : null]
    );
    const [rows] = await pool.query('SELECT * FROM articles WHERE id = ? LIMIT 1', [id]);
    return res.status(201).json({ article: mapDbArticle((rows as any[])[0]) });
  } catch (error) {
    console.error('[Admin Articles POST]', error);
    return res.status(500).json({ error: 'Gagal menyimpan artikel ke database.' });
  }
});

app.put('/api/admin/articles/:id', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const article = normalizeArticleInput(req.body);
    if (!article.title || !article.category || !article.content.replace(/<[^>]*>/g, '').trim()) {
      return res.status(400).json({ error: 'Judul, kategori, dan isi artikel wajib diisi.' });
    }
    const pool = await getPool();
    const coverError = validateArticleCover(article.coverImage);
    if (coverError) return res.status(400).json({ error: coverError });
    const [before] = await pool.query('SELECT id, published_at FROM articles WHERE id = ? LIMIT 1', [req.params.id]);
    if (!(before as any[]).length) return res.status(404).json({ error: 'Artikel tidak ditemukan.' });
    await makeRoomForArticleOrder(pool, article.displayOrder, req.params.id);
    await pool.query(
      `UPDATE articles SET title = ?, category = ?, excerpt = ?, content = ?, cover_image = ?, status = ?, display_order = ?,
       published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, CURRENT_TIMESTAMP) ELSE NULL END
       WHERE id = ?`,
      [article.title, article.category, article.excerpt, article.content, article.coverImage || null, article.status, article.displayOrder, article.status, req.params.id]
    );
    const [rows] = await pool.query('SELECT * FROM articles WHERE id = ? LIMIT 1', [req.params.id]);
    return res.json({ article: mapDbArticle((rows as any[])[0]) });
  } catch (error) {
    console.error('[Admin Articles PUT]', error);
    return res.status(500).json({ error: 'Gagal memperbarui artikel di database.' });
  }
});

app.delete('/api/admin/articles/:id', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const pool = await getPool();
    const [result] = await pool.query('DELETE FROM articles WHERE id = ?', [req.params.id]);
    if (!(result as any).affectedRows) return res.status(404).json({ error: 'Artikel tidak ditemukan.' });
    return res.json({ success: true });
  } catch (error) {
    console.error('[Admin Articles DELETE]', error);
    return res.status(500).json({ error: 'Gagal menghapus artikel dari database.' });
  }
});


// ======================== KONTAK & BANTUAN (Helpdesk) ========================
// Pesan dari formulir "Hubungi Kami" di landing page disimpan ke tabel contact_messages
// dan dikelola Super Admin lewat menu "Kontak & Bantuan".
const CONTACT_STATUSES = ['baru', 'diproses', 'selesai'] as const;
const CONTACT_ROLES = ['peserta', 'pendamping', 'mitra', 'umum'] as const;

async function ensureContactTables() {
  const pool = await getPool();
  await pool.query(`CREATE TABLE IF NOT EXISTS contact_messages (
    id VARCHAR(36) NOT NULL,
    ticket_id VARCHAR(20) NOT NULL,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(160) NOT NULL,
    phone VARCHAR(40) DEFAULT NULL,
    sender_role ENUM('peserta','pendamping','mitra','umum') NOT NULL DEFAULT 'umum',
    disability_type VARCHAR(120) DEFAULT NULL,
    topic VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    needs_accessible_format TINYINT(1) NOT NULL DEFAULT 0,
    status ENUM('baru','diproses','selesai') NOT NULL DEFAULT 'baru',
    admin_note TEXT DEFAULT NULL,
    handled_by VARCHAR(100) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_contact_ticket (ticket_id),
    KEY idx_contact_status_created (status, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  // Penanda perangkat & IP (di-hash) untuk pembatasan kiriman per perangkat.
  for (const [col, ddl] of [
    ['device_id', 'ALTER TABLE contact_messages ADD COLUMN device_id VARCHAR(64) NULL, ADD KEY idx_contact_device_created (device_id, created_at)'],
    ['ip_hash', 'ALTER TABLE contact_messages ADD COLUMN ip_hash CHAR(64) NULL, ADD KEY idx_contact_ip_created (ip_hash, created_at)'],
    ['message_hash', 'ALTER TABLE contact_messages ADD COLUMN message_hash CHAR(64) NULL'],
  ] as const) {
    const [rows] = await pool.query("SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='contact_messages' AND COLUMN_NAME=?", [col]);
    if (!Number((rows as any[])[0]?.n)) await pool.query(ddl);
  }
}

function mapDbContactMessage(row: any) {
  return {
    id: String(row.id),
    ticketId: row.ticket_id ?? '',
    name: row.name ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
    senderRole: row.sender_role ?? 'umum',
    disabilityType: row.disability_type ?? '',
    topic: row.topic ?? '',
    message: row.message ?? '',
    needsAccessibleFormat: Boolean(Number(row.needs_accessible_format)),
    status: row.status ?? 'baru',
    adminNote: row.admin_note ?? '',
    handledBy: row.handled_by ?? '',
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

// Pembatas berlapis agar formulir publik tidak dibanjiri spam / request otomatis:
//  1. Burst per IP (memori): maks 5 pesan / 10 menit.
//  2. Per perangkat (device_id dari browser, disimpan di DB): jeda 2 menit antar pesan, maks 3 pesan / 24 jam.
//  3. Per IP (di-hash di DB): maks 10 pesan / 24 jam.
//  4. Per email: maks 3 pesan / 24 jam. Pesan yang sama persis dari perangkat yang sama dalam 24 jam ditolak.
// Selain itu: kolom jebakan (honeypot) untuk bot dan batas waktu minimal pengisian formulir.
const contactRateMap = new Map<string, number[]>();
function isContactRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  if (contactRateMap.size > 5000) contactRateMap.clear();
  const recent = (contactRateMap.get(ip) || []).filter((t) => now - t < windowMs);
  if (recent.length >= 5) { contactRateMap.set(ip, recent); return true; }
  recent.push(now);
  contactRateMap.set(ip, recent);
  return false;
}
const sha256 = (v: string) => crypto.createHash('sha256').update(`contact-salt:${v}`).digest('hex');
const CONTACT_DEVICE_COOLDOWN_SEC = 120;
const CONTACT_DEVICE_PER_DAY = 3;
const CONTACT_IP_PER_DAY = 10;
const CONTACT_EMAIL_PER_DAY = 3;

// Publik: pengunjung mengirim pesan dari landing page.
app.post('/api/public/contact', async (req, res) => {
  try {
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim().slice(0, 120);
    const email = String(body.email ?? '').trim().slice(0, 160);
    const phone = String(body.phone ?? '').trim().slice(0, 40);
    const topic = String(body.topic ?? '').trim().slice(0, 200);
    const message = String(body.message ?? '').trim().slice(0, 5000);
    const disabilityType = String(body.disabilityType ?? '').trim().slice(0, 120);
    const senderRole = (CONTACT_ROLES as readonly string[]).includes(body.senderRole) ? body.senderRole : 'umum';
    const needsAccessibleFormat = body.needsAccessibleFormat ? 1 : 0;

    if (!name || !email || !topic || !message) {
      return res.status(400).json({ error: 'Nama, email, subjek, dan pesan wajib diisi.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Format email tidak valid.' });
    }
    // Bot: kolom jebakan terisi atau formulir dikirim terlalu cepat -> pura-pura sukses, tanpa menyimpan.
    const startedAt = Number(body.formStartedAt);
    if (String(body.website ?? '').trim() !== '' || (Number.isFinite(startedAt) && startedAt > 0 && Date.now() - startedAt < 3000)) {
      return res.status(201).json({ success: true, ticketId: 'CS-' + crypto.randomInt(100000, 1000000) });
    }
    const deviceId = String(body.deviceId ?? '').trim();
    if (!/^[A-Za-z0-9-]{16,64}$/.test(deviceId)) {
      return res.status(400).json({ error: 'Perangkat tidak dikenali. Muat ulang halaman lalu coba lagi.' });
    }
    const ipHash = sha256(String(req.ip || 'unknown'));
    if (isContactRateLimited(String(req.ip || 'unknown'))) {
      return res.status(429).json({ error: 'Terlalu banyak pesan dalam waktu singkat. Silakan coba lagi beberapa menit lagi.' });
    }

    await ensureContactTables();
    const pool = await getPool();
    const messageHash = sha256(`${email.toLowerCase()}|${message.toLowerCase().replace(/\s+/g, ' ')}`);
    const [dev] = await pool.query(
      `SELECT COUNT(*) AS day_count, COALESCE(MIN(TIMESTAMPDIFF(SECOND, created_at, NOW())), 999999) AS since_last
         FROM contact_messages WHERE device_id = ? AND created_at > NOW() - INTERVAL 1 DAY`, [deviceId]);
    const d0 = (dev as any[])[0] || {};
    if (Number(d0.since_last) < CONTACT_DEVICE_COOLDOWN_SEC) {
      const wait = CONTACT_DEVICE_COOLDOWN_SEC - Number(d0.since_last);
      res.setHeader('Retry-After', String(wait));
      return res.status(429).json({ error: `Pesan sudah terkirim dari perangkat ini. Tunggu ${Math.ceil(wait / 60)} menit sebelum mengirim lagi.` });
    }
    if (Number(d0.day_count) >= CONTACT_DEVICE_PER_DAY) {
      return res.status(429).json({ error: 'Batas pengiriman pesan dari perangkat ini hari ini sudah tercapai. Silakan coba lagi besok atau hubungi WhatsApp Hotline.' });
    }
    const [ipc] = await pool.query('SELECT COUNT(*) AS n FROM contact_messages WHERE ip_hash = ? AND created_at > NOW() - INTERVAL 1 DAY', [ipHash]);
    if (Number((ipc as any[])[0]?.n) >= CONTACT_IP_PER_DAY) {
      return res.status(429).json({ error: 'Batas pengiriman pesan dari jaringan ini hari ini sudah tercapai. Silakan coba lagi besok.' });
    }
    const [emc] = await pool.query('SELECT COUNT(*) AS n FROM contact_messages WHERE LOWER(email) = ? AND created_at > NOW() - INTERVAL 1 DAY', [email.toLowerCase()]);
    if (Number((emc as any[])[0]?.n) >= CONTACT_EMAIL_PER_DAY) {
      return res.status(429).json({ error: 'Email ini sudah mengirim beberapa pesan hari ini. Tim kami akan menindaklanjuti pesan sebelumnya.' });
    }
    const [dup] = await pool.query('SELECT 1 FROM contact_messages WHERE (device_id = ? OR ip_hash = ?) AND message_hash = ? AND created_at > NOW() - INTERVAL 1 DAY LIMIT 1', [deviceId, ipHash, messageHash]);
    if ((dup as any[]).length) {
      return res.status(409).json({ error: 'Pesan yang sama sudah pernah dikirim. Mohon tunggu tindak lanjut dari tim kami.' });
    }
    const id = crypto.randomUUID();
    let ticketId = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = 'CS-' + crypto.randomInt(100000, 1000000);
      const [exists] = await pool.query('SELECT id FROM contact_messages WHERE ticket_id = ? LIMIT 1', [candidate]);
      if (!(exists as any[]).length) { ticketId = candidate; break; }
    }
    if (!ticketId) return res.status(500).json({ error: 'Gagal membuat nomor tiket. Silakan coba lagi.' });

    await pool.query(
      `INSERT INTO contact_messages
         (id, ticket_id, name, email, phone, sender_role, disability_type, topic, message, needs_accessible_format, device_id, ip_hash, message_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, ticketId, name, email, phone || null, senderRole, disabilityType || null, topic, message, needsAccessibleFormat, deviceId, ipHash, messageHash]
    );
    return res.status(201).json({ success: true, ticketId });
  } catch (error) {
    console.error('[Public Contact POST]', error);
    return res.status(500).json({ error: 'Gagal mengirim pesan. Silakan coba lagi atau hubungi WhatsApp Hotline.' });
  }
});

// Admin: daftar pesan masuk + ringkasan jumlah per status.
app.get('/api/admin/contact-messages', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    await ensureContactTables();
    const pool = await getPool();
    const [rows] = await pool.query('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 1000');
    const [counts] = await pool.query('SELECT status, COUNT(*) AS total FROM contact_messages GROUP BY status');
    const summary: Record<string, number> = { baru: 0, diproses: 0, selesai: 0 };
    (counts as any[]).forEach((c) => { summary[c.status] = Number(c.total); });
    return res.json({ messages: (rows as any[]).map(mapDbContactMessage), summary });
  } catch (error) {
    console.error('[Admin Contact GET]', error);
    return res.status(500).json({ error: 'Gagal mengambil pesan kontak dari database.' });
  }
});

// Admin: ubah status dan/atau catatan penanganan.
app.patch('/api/admin/contact-messages/:id', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    await ensureContactTables();
    const pool = await getPool();
    const sets: string[] = [];
    const params: any[] = [];
    if (req.body?.status !== undefined) {
      if (!(CONTACT_STATUSES as readonly string[]).includes(req.body.status)) {
        return res.status(400).json({ error: 'Status tidak valid.' });
      }
      sets.push('status = ?'); params.push(req.body.status);
    }
    if (req.body?.adminNote !== undefined) {
      sets.push('admin_note = ?'); params.push(String(req.body.adminNote).slice(0, 5000) || null);
    }
    if (!sets.length) return res.status(400).json({ error: 'Tidak ada perubahan yang dikirim.' });
    sets.push('handled_by = ?'); params.push(user.name);
    params.push(req.params.id);
    const [result] = await pool.query(`UPDATE contact_messages SET ${sets.join(', ')} WHERE id = ?`, params);
    if (!(result as any).affectedRows) return res.status(404).json({ error: 'Pesan tidak ditemukan.' });
    const [rows] = await pool.query('SELECT * FROM contact_messages WHERE id = ? LIMIT 1', [req.params.id]);
    return res.json({ message: mapDbContactMessage((rows as any[])[0]) });
  } catch (error) {
    console.error('[Admin Contact PATCH]', error);
    return res.status(500).json({ error: 'Gagal memperbarui pesan kontak.' });
  }
});

app.delete('/api/admin/contact-messages/:id', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    await ensureContactTables();
    const pool = await getPool();
    const [result] = await pool.query('DELETE FROM contact_messages WHERE id = ?', [req.params.id]);
    if (!(result as any).affectedRows) return res.status(404).json({ error: 'Pesan tidak ditemukan.' });
    return res.json({ success: true });
  } catch (error) {
    console.error('[Admin Contact DELETE]', error);
    return res.status(500).json({ error: 'Gagal menghapus pesan kontak.' });
  }
});

// ---- Font artikel: impor file TTF / OTF / WOFF / WOFF2 ----
const ARTICLE_FONT_MAX_BYTES = 5 * 1024 * 1024;
const ARTICLE_FONT_EXTENSIONS = ['ttf', 'otf', 'woff', 'woff2'];
const ARTICLE_FONT_FORMATS: Record<string, { mime: string; css: string }> = {
  ttf: { mime: 'font/ttf', css: 'truetype' },
  otf: { mime: 'font/otf', css: 'opentype' },
  woff: { mime: 'font/woff', css: 'woff' },
  woff2: { mime: 'font/woff2', css: 'woff2' },
};

// Format ditentukan dari isi file (magic bytes), bukan dari ekstensi, agar file palsu ditolak.
function detectFontFormat(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  const sig = buf.subarray(0, 4).toString('latin1');
  if (sig === 'wOFF') return 'woff';
  if (sig === 'wOF2') return 'woff2';
  if (sig === 'OTTO') return 'otf';
  if (sig === 'true' || buf.readUInt32BE(0) === 0x00010000) return 'ttf';
  return null;
}

// Nama family dipakai di CSS, jadi hanya huruf/angka/spasi/-/_ yang diizinkan (mencegah injeksi CSS).
function sanitizeFontFamily(value: unknown): string {
  return String(value ?? '').replace(/[^\p{L}\p{N} _-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

function mapDbFont(row: any) {
  return { id: Number(row.id), family: row.family, format: row.format, fileName: row.file_name, size: Number(row.file_size) };
}

// Publik: daftar font hasil impor (tanpa isi file).
app.get('/api/article-fonts', async (_req, res) => {
  try {
    const pool = await getPool();
    const [rows] = await pool.query('SELECT id, family, format, file_name, file_size FROM article_fonts ORDER BY family ASC');
    return res.json({ fonts: (rows as any[]).map(mapDbFont) });
  } catch (error) {
    console.error('[Article Fonts GET]', error);
    return res.status(500).json({ error: 'Gagal mengambil daftar font.' });
  }
});

// Publik: stylesheet @font-face untuk semua font hasil impor. Dimuat oleh editor dan halaman artikel publik.
app.get('/api/article-fonts.css', async (_req, res) => {
  try {
    const pool = await getPool();
    const [rows] = await pool.query('SELECT id, family, format FROM article_fonts ORDER BY id ASC');
    const css = (rows as any[]).map((row) => {
      const fmt = ARTICLE_FONT_FORMATS[row.format];
      if (!fmt) return '';
      return `@font-face{font-family:"${row.family}";src:url("/api/article-fonts/${row.id}/file") format("${fmt.css}");font-weight:normal;font-style:normal;font-display:swap;}`;
    }).join('\n');
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=60');
    return res.send(css);
  } catch (error) {
    console.error('[Article Fonts CSS]', error);
    return res.status(500).type('text/css').send('');
  }
});

// Publik: berkas font. ID tidak pernah dipakai ulang, sehingga aman di-cache lama.
app.get('/api/article-fonts/:id/file', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).end();
    const pool = await getPool();
    const [rows] = await pool.query('SELECT format, data FROM article_fonts WHERE id = ? LIMIT 1', [id]);
    const row = (rows as any[])[0];
    const fmt = row && ARTICLE_FONT_FORMATS[row.format];
    if (!row || !fmt) return res.status(404).end();
    res.setHeader('Content-Type', fmt.mime);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.send(row.data);
  } catch (error) {
    console.error('[Article Fonts FILE]', error);
    return res.status(500).end();
  }
});

// Super Admin: impor font. Body JSON { family, fileName, data } dengan data berupa base64 (boleh berawalan data URL).
app.post('/api/admin/article-fonts', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const fileName = String(req.body?.fileName ?? '').trim().slice(0, 255);
    const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
    if (!ARTICLE_FONT_EXTENSIONS.includes(ext)) {
      return res.status(400).json({ error: 'Format file tidak didukung. Gunakan TTF, OTF, WOFF, atau WOFF2.' });
    }
    const family = sanitizeFontFamily(req.body?.family);
    if (!family) return res.status(400).json({ error: 'Nama font wajib diisi (huruf, angka, spasi, - atau _).' });

    const base64 = String(req.body?.data ?? '').replace(/^data:[^;]*;base64,/, '');
    const buffer = Buffer.from(base64, 'base64');
    if (!buffer.length) return res.status(400).json({ error: 'File font kosong atau tidak terbaca.' });
    if (buffer.length > ARTICLE_FONT_MAX_BYTES) return res.status(400).json({ error: 'Ukuran file font maksimal 5 MB.' });
    const format = detectFontFormat(buffer);
    if (!format) return res.status(400).json({ error: 'Isi file bukan font TTF, OTF, WOFF, atau WOFF2 yang valid.' });

    const pool = await getPool();
    const [[dup]] = await pool.query('SELECT id FROM article_fonts WHERE family = ? LIMIT 1', [family]) as any;
    if (dup) return res.status(409).json({ error: `Nama font “${family}” sudah dipakai. Gunakan nama lain.` });
    const [[count]] = await pool.query('SELECT COUNT(*) AS total FROM article_fonts') as any;
    if (Number(count.total) >= 50) return res.status(400).json({ error: 'Maksimal 50 font hasil impor.' });

    const [result] = await pool.query(
      'INSERT INTO article_fonts (family, format, file_name, file_size, data) VALUES (?, ?, ?, ?, ?)',
      [family, format, fileName, buffer.length, buffer]
    );
    return res.status(201).json({ font: { id: Number((result as any).insertId), family, format, fileName, size: buffer.length } });
  } catch (error) {
    console.error('[Article Fonts POST]', error);
    return res.status(500).json({ error: 'Gagal menyimpan font ke database.' });
  }
});

app.delete('/api/admin/article-fonts/:id', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const pool = await getPool();
    const [result] = await pool.query('DELETE FROM article_fonts WHERE id = ?', [Number(req.params.id)]);
    if (!(result as any).affectedRows) return res.status(404).json({ error: 'Font tidak ditemukan.' });
    return res.json({ success: true });
  } catch (error) {
    console.error('[Article Fonts DELETE]', error);
    return res.status(500).json({ error: 'Gagal menghapus font.' });
  }
});

app.get('/api/admin/article-settings', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const pool = await getPool();
    const [rows] = await pool.query('SELECT setting_key, setting_value FROM article_settings WHERE setting_key IN (?, ?)', ['categories', 'fonts']);
    const settings: Record<string, any> = {};
    for (const row of rows as any[]) settings[row.setting_key] = jsonParse(row.setting_value, []);
    return res.json({
      categories: Array.isArray(settings.categories) && settings.categories.length ? settings.categories : ['Pedoman Braille','Panduan Braille','Pedoman Isyarat','Panduan Isyarat','Kosa Isyarat'],
      fonts: Array.isArray(settings.fonts) && settings.fonts.length ? settings.fonts : ['Arial','Georgia','Times New Roman','Verdana','Tahoma','Trebuchet MS','Courier New'],
    });
  } catch (error) {
    console.error('[Article Settings GET]', error);
    return res.status(500).json({ error: 'Gagal mengambil pengaturan artikel.' });
  }
});

app.put('/api/admin/article-settings', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const categories = Array.isArray(req.body?.categories)
      ? [...new Set(req.body.categories.map((v: unknown) => String(v).trim()).filter(Boolean))].slice(0, 100)
      : [];
    const fonts = Array.isArray(req.body?.fonts)
      ? [...new Set(req.body.fonts.map((v: unknown) => String(v).trim()).filter(Boolean))].slice(0, 100)
      : [];
    if (!categories.length || !fonts.length) return res.status(400).json({ error: 'Minimal satu kategori dan satu font harus tersedia.' });
    const pool = await getPool();
    await pool.query(
      `INSERT INTO article_settings (setting_key, setting_value) VALUES (?, ?), (?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      ['categories', JSON.stringify(categories), 'fonts', JSON.stringify(fonts)]
    );
    return res.json({ success: true, categories, fonts });
  } catch (error) {
    console.error('[Article Settings PUT]', error);
    return res.status(500).json({ error: 'Gagal menyimpan pengaturan artikel ke database.' });
  }
});


// ---- Bank Soal ----
// Struktur: Jenis Tes (pretest/postest) -> Kategori (isyarat/braille) -> Paket (nama diisi Super Admin) -> Soal 1, 2, 3 dst.
const PAKET_TIPE = ['pretest', 'postest'];
const PAKET_KATEGORI = ['isyarat', 'braille'];
function parsePaketNama(v: unknown): string | null {
  const nama = String(v ?? '').replace(/\s+/g, ' ').trim();
  return nama.length >= 1 && nama.length <= 150 ? nama : null;
}

app.get('/api/bank-soal', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const pool = await getPool();
    const [paketRows] = await pool.query('SELECT * FROM bank_soal_paket ORDER BY id ASC');
    const [soalRows] = await pool.query('SELECT * FROM bank_soal WHERE paket_id_string IS NOT NULL ORDER BY id ASC');
    const byPaket = new Map<string, any[]>();
    for (const r of soalRows as any[]) {
      const list = byPaket.get(r.paket_id_string) ?? [];
      list.push({ id: r.soal_id_string, pertanyaan: r.pertanyaan, pilihan: jsonParse<string[]>(r.pilihan, []), jawabanBenar: r.jawaban_benar ?? '' });
      byPaket.set(r.paket_id_string, list);
    }
    return res.json({ paket: (paketRows as any[]).map(p => ({
      id: p.paket_id_string, tipe: p.tipe, kategori: p.kategori, nama: p.nama, soal: byPaket.get(p.paket_id_string) ?? [],
    })) });
  } catch (e) { console.error('[BankSoal GET]', e); return res.status(500).json({ error: 'Gagal mengambil bank soal.' }); }
});

app.post('/api/bank-soal/paket', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const b = req.body ?? {};
    if (!PAKET_TIPE.includes(b.tipe)) return res.status(400).json({ error: 'Jenis tes harus Pretest atau Postest.' });
    if (!PAKET_KATEGORI.includes(b.kategori)) return res.status(400).json({ error: 'Kategori harus Isyarat atau Braille.' });
    const nama = parsePaketNama(b.nama);
    if (!nama) return res.status(400).json({ error: 'Nama paket wajib diisi (maksimal 150 karakter).' });
    const pool = await getPool();
    const [dup] = await pool.query('SELECT 1 FROM bank_soal_paket WHERE tipe=? AND kategori=? AND LOWER(nama)=LOWER(?) LIMIT 1', [b.tipe, b.kategori, nama]);
    if ((dup as any[]).length) return res.status(409).json({ error: 'Nama paket sudah dipakai pada jenis tes dan kategori ini.' });
    const id = `paket_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await pool.query('INSERT INTO bank_soal_paket (paket_id_string, tipe, kategori, nama) VALUES (?,?,?,?)', [id, b.tipe, b.kategori, nama]);
    return res.status(201).json({ success: true, id });
  } catch (e) { console.error('[BankSoal Paket POST]', e); return res.status(500).json({ error: 'Gagal membuat paket.' }); }
});

// Ubah nama dan/atau kategori paket. Jenis tes (pretest/postest) tidak bisa diubah.
app.put('/api/bank-soal/paket/:id', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const b = req.body ?? {};
    const nama = parsePaketNama(b.nama);
    if (!nama) return res.status(400).json({ error: 'Nama paket wajib diisi (maksimal 150 karakter).' });
    if (!PAKET_KATEGORI.includes(b.kategori)) return res.status(400).json({ error: 'Kategori harus Isyarat atau Braille.' });
    const pool = await getPool();
    const id = String(req.params.id);
    const [cur] = await pool.query('SELECT tipe FROM bank_soal_paket WHERE paket_id_string=? LIMIT 1', [id]);
    if (!(cur as any[]).length) return res.status(404).json({ error: 'Paket tidak ditemukan.' });
    const [dup] = await pool.query('SELECT 1 FROM bank_soal_paket WHERE tipe=? AND kategori=? AND LOWER(nama)=LOWER(?) AND paket_id_string<>? LIMIT 1', [(cur as any[])[0].tipe, b.kategori, nama, id]);
    if ((dup as any[]).length) return res.status(409).json({ error: 'Nama paket sudah dipakai pada jenis tes dan kategori ini.' });
    const [oldRow] = await pool.query('SELECT nama FROM bank_soal_paket WHERE paket_id_string=? LIMIT 1', [id]);
    const oldNama = String((oldRow as any[])[0]?.nama ?? '');
    await pool.query('UPDATE bank_soal_paket SET nama=?, kategori=? WHERE paket_id_string=?', [nama, b.kategori, id]);
    // Event menyimpan NAMA paket. Bila nama berubah dan tidak ada paket lain (kategori lain) yang masih memakai nama lama, ikut diperbarui.
    if (oldNama && oldNama.toLowerCase() !== nama.toLowerCase()) {
      const tipe = (cur as any[])[0].tipe as 'pretest' | 'postest';
      const [still] = await pool.query('SELECT 1 FROM bank_soal_paket WHERE tipe=? AND LOWER(nama)=LOWER(?) LIMIT 1', [tipe, oldNama]);
      if (!(still as any[]).length) await pool.query(`UPDATE training_proposals SET ${tipe === 'pretest' ? 'nama_pretest' : 'nama_postest'}=? WHERE LOWER(${tipe === 'pretest' ? 'nama_pretest' : 'nama_postest'})=LOWER(?)`, [nama, oldNama]);
    }
    return res.json({ success: true });
  } catch (e) { console.error('[BankSoal Paket PUT]', e); return res.status(500).json({ error: 'Gagal mengubah paket.' }); }
});

// Hapus paket beserta seluruh soal di dalamnya (satu transaksi).
app.delete('/api/bank-soal/paket/:id', async (req, res) => {
  let conn: any = null;
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const pool = await getPool();
    const id = String(req.params.id);
    conn = await pool.getConnection();
    await conn.beginTransaction();
    await conn.query('DELETE FROM bank_soal WHERE paket_id_string=?', [id]);
    const [r] = await conn.query('DELETE FROM bank_soal_paket WHERE paket_id_string=?', [id]);
    await conn.commit();
    if (!(r as any).affectedRows) return res.status(404).json({ error: 'Paket tidak ditemukan.' });
    return res.json({ success: true });
  } catch (e) {
    if (conn) { try { await conn.rollback(); } catch { /* abaikan */ } }
    console.error('[BankSoal Paket DELETE]', e); return res.status(500).json({ error: 'Gagal menghapus paket.' });
  } finally { if (conn) conn.release(); }
});

// Pertanyaan & pilihan jawaban ditulis lewat editor teks (HTML). Server hanya meloloskan tag format teks dan
// gaya yang aman (font, ukuran, warna, sorotan, perataan); tautan hanya http(s)/mailto yang diloloskan.
const SOAL_ALLOWED_TAGS = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'strike', 'sub', 'sup', 'br', 'p', 'div', 'span', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'blockquote', 'a', 'hr', 'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'colgroup', 'col']);
const SOAL_TAG_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>=`]+))?)*)\s*\/?>/g;
const SOAL_ATTR_RE = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=`]+)))?/g;

function decodeBasicEntities(v: string): string {
  return v.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
}

function cleanSoalStyle(raw: string): string {
  const out: string[] = [];
  for (const part of decodeBasicEntities(raw).split(';')) {
    const idx = part.indexOf(':');
    if (idx < 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim().replace(/\s*!important$/i, '');
    if (!val) continue;
    if (prop === 'font-family' && /^(?:[\p{L}\p{N} _,.+&()"'-]{1,200}|inherit|initial|unset)$/u.test(val) && !/url\s*\(|expression\s*\(|javascript|@import/i.test(val)) out.push(`font-family: ${val}`);
    else if (prop === 'font-size' && /^\d{1,3}(\.\d+)?(px|pt|em|rem|%)$/.test(val)) out.push(`font-size: ${val}`);
    else if ((prop === 'color' || prop === 'background-color') && /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)|[a-z]{3,20})$/i.test(val)) out.push(`${prop}: ${val}`);
    else if (prop === 'text-align' && /^(left|right|center|justify)$/i.test(val)) out.push(`text-align: ${val.toLowerCase()}`);
    else if (['border', 'border-top', 'border-right', 'border-bottom', 'border-left'].includes(prop) && /^(?:0|none|(?:\d+(?:\.\d+)?)(?:px|pt|em|rem)\s+(?:solid|dashed|dotted|double)\s+(?:#[0-9a-f]{3,8}|[a-z]{3,20}))$/i.test(val)) out.push(`${prop}: ${val}`);
    else if (prop === 'border-collapse' && /^(collapse|separate)$/i.test(val)) out.push(`${prop}: ${val}`);
    else if (prop === 'border-spacing' && /^\d+(?:\.\d+)?(px|pt|em|rem)?$/i.test(val)) out.push(`${prop}: ${val}`);
    else if (['padding','padding-top','padding-right','padding-bottom','padding-left','width','height','min-width','max-width'].includes(prop) && /^\d+(?:\.\d+)?(px|pt|em|rem|%)?$/.test(val)) out.push(`${prop}: ${val}`);
    else if (prop === 'vertical-align' && /^(top|middle|bottom|baseline)$/i.test(val)) out.push(`${prop}: ${val}`);
    else if (prop === 'font-weight' && /^(normal|bold|bolder|lighter|[1-9]00)$/i.test(val)) out.push(`font-weight: ${val.toLowerCase()}`);
    else if (prop === 'font-style' && /^(normal|italic|oblique)$/i.test(val)) out.push(`font-style: ${val.toLowerCase()}`);
    else if ((prop === 'text-decoration' || prop === 'text-decoration-line') && /^(none|underline|line-through|underline line-through|line-through underline)$/i.test(val)) out.push(`text-decoration: ${val.toLowerCase()}`);
  }
  return out.join('; ');
}

function sanitizeSoalHtml(value: unknown): string {
  let html = String(value ?? '').replace(/\u0000/g, '');
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/<\s*(script|style|iframe|object|embed|noscript|template|svg|math|form)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  let out = '';
  let last = 0;
  const textPart = (t: string) => t.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  for (const m of html.matchAll(SOAL_TAG_RE)) {
    out += textPart(html.slice(last, m.index));
    last = (m.index ?? 0) + m[0].length;
    const closing = m[1] === '/';
    let tag = m[2].toLowerCase();
    let attrs: Record<string, string> = {};
    if (!closing) {
      for (const a of m[3].matchAll(SOAL_ATTR_RE)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    }
    if (tag === 'font') {
      // <font face/color> lama dari editor -> <span style>
      tag = 'span';
      if (!closing) {
        const parts: string[] = [];
        if (attrs.style) parts.push(decodeBasicEntities(attrs.style));
        if (attrs.face) parts.push(`font-family: "${decodeBasicEntities(attrs.face).replace(/["']/g, '')}"`);
        if (attrs.color) parts.push(`color: ${decodeBasicEntities(attrs.color)}`);
        attrs = { style: parts.join(';') };
      }
    }
    if (!SOAL_ALLOWED_TAGS.has(tag)) continue;
    if (closing) { if (tag !== 'br' && tag !== 'hr') out += `</${tag}>`; continue; }
    const style = attrs.style ? cleanSoalStyle(attrs.style) : '';
    const href = tag === 'a' ? decodeBasicEntities(attrs.href || '') : '';
    const safeHref = /^(https?:\/\/|mailto:)/i.test(href) ? ` href="${href.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"` : '';
    const styleAttr = style ? ` style="${style.replace(/"/g, '&quot;')}"` : '';
    const tableAttrs = ['td', 'th'].includes(tag)
      ? ['colspan', 'rowspan'].filter(k => /^\d{1,2}$/.test(attrs[k] || '')).map(k => ` ${k}="${Math.max(1, Math.min(50, Number(attrs[k])))}"`).join('')
      : tag === 'table' ? ['border', 'cellpadding', 'cellspacing', 'width'].filter(k => /^\d{1,4}(%|px)?$/.test(attrs[k] || '')).map(k => ` ${k}="${attrs[k]}"`).join('') : '';
    out += `<${tag}${safeHref}${styleAttr}${tableAttrs}>`;
  }
  out += textPart(html.slice(last));
  return out.trim();
}

// Teks tanpa tag, dipakai untuk memastikan pertanyaan / pilihan tidak kosong.
function soalPlainText(html: string): string {
  return decodeBasicEntities(html.replace(/<[^>]*>/g, '').replace(/\u200B/g, '').replace(/&nbsp;|&#160;/gi, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')).trim();
}

// Validasi + pembersihan satu soal. Mengembalikan pesan error (string) atau soal yang siap disimpan.
function parseSoalItem(raw: any): string | { pertanyaan: string; pilihan: string[]; jawabanBenar: string } {
  const it = raw ?? {};
  const pertanyaan = sanitizeSoalHtml(it.pertanyaan);
  if (!soalPlainText(pertanyaan)) return 'Pertanyaan wajib diisi.';
  if (pertanyaan.length > 20000) return 'Pertanyaan terlalu panjang.';

  const rawPilihan: unknown[] = Array.isArray(it.pilihan) ? it.pilihan.slice(0, 5) : [];
  const cleaned = rawPilihan.map(x => sanitizeSoalHtml(x));
  const filled = cleaned.map(x => soalPlainText(x).length > 0);
  const lastFilled = filled.lastIndexOf(true);
  if (filled.filter(Boolean).length < 2) return 'Minimal 2 pilihan jawaban wajib diisi.';
  // Huruf jawaban (A, B, C, ...) mengikuti urutan, jadi pilihan tidak boleh ada yang dilewati.
  if (filled.slice(0, lastFilled + 1).some(f => !f)) return 'Isi pilihan jawaban secara berurutan tanpa melewatkan satu pun.';
  const pilihan = cleaned.slice(0, lastFilled + 1);
  if (pilihan.some(p => p.length > 5000)) return 'Salah satu pilihan jawaban terlalu panjang.';

  const jawabanBenar = String(it.jawabanBenar ?? '').trim().toUpperCase();
  if (!/^[A-E]$/.test(jawabanBenar) || jawabanBenar.charCodeAt(0) - 65 >= pilihan.length) return 'Pilih jawaban benar yang sesuai dengan pilihan jawaban.';
  return { pertanyaan, pilihan, jawabanBenar };
}

// Tambah soal ke dalam satu paket. Body: { paketId, items: [{ pertanyaan, pilihan, jawabanBenar }, ...] }
// atau satu soal langsung di body. Jenis tes mengikuti paket. Semua soal disimpan dalam satu transaksi: semua atau tidak sama sekali.
app.post('/api/bank-soal', async (req, res) => {
  let conn: any = null;
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const b = req.body ?? {};
    const grouped = Array.isArray(b.items);
    const rawItems: any[] = grouped ? b.items : [b];
    if (rawItems.length === 0) return res.status(400).json({ error: 'Tidak ada soal untuk disimpan.' });
    if (rawItems.length > 50) return res.status(400).json({ error: 'Maksimal 50 soal sekali simpan.' });

    const clean: { pertanyaan: string; pilihan: string[]; jawabanBenar: string }[] = [];
    for (let i = 0; i < rawItems.length; i++) {
      const parsed = parseSoalItem(rawItems[i]);
      if (typeof parsed === 'string') return res.status(400).json({ error: grouped ? `Soal ke-${i + 1}: ${parsed}` : parsed });
      clean.push(parsed);
    }

    const paketId = String(b.paketId ?? '');
    if (!paketId) return res.status(400).json({ error: 'Pilih paket soal terlebih dahulu.' });
    const pool = await getPool();
    const [pk] = await pool.query('SELECT tipe FROM bank_soal_paket WHERE paket_id_string=? LIMIT 1', [paketId]);
    if (!(pk as any[]).length) return res.status(400).json({ error: 'Paket soal tidak ditemukan.' });
    const tipe = (pk as any[])[0].tipe as string;

    conn = await pool.getConnection();
    await conn.beginTransaction();
    const stamp = Date.now();
    const ids: string[] = [];
    for (let i = 0; i < clean.length; i++) {
      const it = clean[i];
      const id = `soal_${stamp}_${i}_${Math.random().toString(36).slice(2, 6)}`;
      await conn.query('INSERT INTO bank_soal (soal_id_string, mitra_id_string, event_id_string, paket_id_string, tipe, pertanyaan, pilihan, jawaban_benar) VALUES (?,?,?,?,?,?,?,?)',
        [id, String(user.id), null, paketId, tipe, it.pertanyaan, JSON.stringify(it.pilihan), it.jawabanBenar]);
      ids.push(id);
    }
    await conn.commit();
    return res.status(201).json({ success: true, id: ids[0], ids, inserted: ids.length });
  } catch (e) {
    if (conn) { try { await conn.rollback(); } catch { /* abaikan */ } }
    console.error('[BankSoal POST]', e);
    return res.status(500).json({ error: 'Gagal menyimpan soal.' });
  } finally {
    if (conn) conn.release();
  }
});

app.delete('/api/bank-soal/:id', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const pool = await getPool();
    await pool.query('DELETE FROM bank_soal WHERE soal_id_string=?', [String(req.params.id)]);
    return res.json({ success: true });
  } catch (e) { console.error('[BankSoal DELETE]', e); return res.status(500).json({ error: 'Gagal menghapus soal.' }); }
});

// ---- Test Pretest / Postest untuk peserta (publik, divalidasi lewat link unik per peserta) ----
// Kunci jawaban tidak pernah dikirim ke browser; penilaian dilakukan di server lalu disimpan ke
// participants.nilai_pretest / nilai_postest (kolom yang sama dengan yang tampil di data peserta).
const testHits = new Map<string, { n: number; reset: number }>();
function testRateLimited(req: any, res: any): boolean {
  const key = String(req.ip || 'unknown');
  const now = Date.now();
  if (testHits.size > 5000) testHits.clear();
  const cur = testHits.get(key);
  if (!cur || now > cur.reset) { testHits.set(key, { n: 1, reset: now + 60_000 }); return false; }
  cur.n += 1;
  if (cur.n > 40) { res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi dalam satu menit.' }); return true; }
  return false;
}
const parseTestTipe = (v: unknown): 'pretest' | 'postest' | null => (v === 'pretest' || v === 'postest' ? v : null);
const cleanTestEmail = (v: unknown): string => {
  const e = String(v ?? '').trim().toLowerCase();
  return e.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : '';
};

// Soal diambil dari satu paket (harus sesuai jenis tes). Soal tanpa kunci jawaban dilewati.
async function getTestQuestions(pool: any, paketId: string, tipe: 'pretest' | 'postest') {
  const [rows] = await pool.query(
    `SELECT b.soal_id_string, b.pertanyaan, b.pilihan, b.jawaban_benar
       FROM bank_soal b JOIN bank_soal_paket p ON p.paket_id_string = b.paket_id_string
      WHERE p.paket_id_string = ? AND p.tipe = ? AND b.jawaban_benar IS NOT NULL AND b.jawaban_benar <> ''
      ORDER BY b.id ASC`, [paketId, tipe]);
  return rows as any[];
}
// Paket yang bisa dikerjakan peserta: minimal punya satu soal ber-kunci jawaban.
// Paket yang boleh dikerjakan peserta event ini = paket ber-nama sama dengan yang ditetapkan Super Admin
// (bisa ada versi Isyarat dan Braille). Event lama yang belum punya penetapan (namaPaket kosong) memakai semua paket jenis tes tsb.
async function getTestPackagesForEvent(pool: any, tipe: 'pretest' | 'postest', namaPaket: string | null) {
  const all = await getTestPackages(pool, tipe);
  if (!namaPaket) return all;
  return all.filter(p => p.nama.trim().toLowerCase() === namaPaket.trim().toLowerCase());
}
async function getTestPackages(pool: any, tipe: 'pretest' | 'postest') {
  const [rows] = await pool.query(
    `SELECT p.paket_id_string, p.nama, p.kategori, COUNT(b.id) AS jumlah_soal
       FROM bank_soal_paket p JOIN bank_soal b ON b.paket_id_string = p.paket_id_string AND b.jawaban_benar IS NOT NULL AND b.jawaban_benar <> ''
      WHERE p.tipe = ? GROUP BY p.id, p.paket_id_string, p.nama, p.kategori ORDER BY p.kategori ASC, p.id ASC`, [tipe]);
  return (rows as any[]).map(r => ({ id: r.paket_id_string, nama: r.nama, kategori: r.kategori, jumlahSoal: Number(r.jumlah_soal) }));
}
const publicSoal = (r: any) => ({ id: r.soal_id_string, pertanyaan: r.pertanyaan, pilihan: jsonParse<string[]>(r.pilihan, []) });

// ---- Link Pretest / Postest per event (seperti link daftar hadir) ----
// Mitra / Super Admin membuat link per event dan per jenis test (#test/<pretest|postest>/<token>). Peserta membuka link lalu
// memasukkan email yang terdaftar di event tersebut. "Buat link baru" mengganti token, sehingga link lama langsung tidak berlaku.
async function ensureTestLinkColumns(pool: any) {
  if (testLinkColumnsReady) return;
  await ensureColumn(pool, 'training_proposals', 'pretest_token', 'varchar(80) NULL');
  await ensureColumn(pool, 'training_proposals', 'postest_token', 'varchar(80) NULL');
  testLinkColumnsReady = true;
}
let testLinkColumnsReady = false;
const testTokenCol = (tipe: 'pretest' | 'postest') => (tipe === 'pretest' ? 'pretest_token' : 'postest_token');
const newTestToken = () => crypto.randomBytes(24).toString('base64url'); // 32 karakter, tidak bisa ditebak
const isTestToken = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{32}$/.test(v);
const TEST_LINK_INVALID = 'Link tidak valid atau sudah diganti dengan link yang baru. Hubungi panitia untuk meminta link terbaru.';

// Token -> event (hanya event yang disetujui). Null bila token salah atau sudah diganti.
async function findEventByTestToken(pool: any, tipe: 'pretest' | 'postest', token: unknown) {
  if (!isTestToken(token)) return null;
  await ensureTestLinkColumns(pool);
  const [rows] = await pool.query(
    `SELECT proposal_id_string, nama_kegiatan, nama_pretest, nama_postest FROM training_proposals
      WHERE ${testTokenCol(tipe)}=? AND status='disetujui' LIMIT 1`, [token]);
  const r = (rows as any[])[0];
  if (!r) return null;
  return { eventId: String(r.proposal_id_string), namaKegiatan: String(r.nama_kegiatan ?? ''), namaPaket: ((tipe === 'pretest' ? r.nama_pretest : r.nama_postest) || null) as string | null };
}

// Peserta event ini dengan email tersebut (tanpa yang batal).
async function findTestParticipant(pool: any, eventId: string, email: string, tipe: 'pretest' | 'postest') {
  const [rows] = await pool.query(
    `SELECT nama_lengkap, nilai_pretest, nilai_postest FROM participants
      WHERE event_id_string=? AND LOWER(TRIM(email))=? AND status_kehadiran <> 'batal' ORDER BY id ASC`, [eventId, email]);
  const list = rows as any[];
  if (!list.length) return null;
  const col = tipe === 'pretest' ? 'nilai_pretest' : 'nilai_postest';
  return { nama: String(list[0].nama_lengkap ?? ''), sudahMengerjakan: list.some(r => r[col] != null) };
}

// 1) Cek link -> nama kegiatan
app.post('/api/test/link/info', async (req, res) => {
  try {
    if (testRateLimited(req, res)) return;
    const tipe = parseTestTipe(req.body?.tipe);
    if (!tipe) return res.status(400).json({ error: 'Jenis test tidak valid.' });
    const pool = await getPool();
    const ev = await findEventByTestToken(pool, tipe, req.body?.token);
    if (!ev) return res.status(404).json({ error: TEST_LINK_INVALID });
    return res.json({ namaKegiatan: ev.namaKegiatan });
  } catch (e) { console.error('[Test link info]', e); return res.status(500).json({ error: 'Gagal memuat link test. Coba lagi.' }); }
});

// 2) Validasi email peserta -> paket soal yang tersedia
app.post('/api/test/link/lookup', async (req, res) => {
  try {
    if (testRateLimited(req, res)) return;
    const tipe = parseTestTipe(req.body?.tipe);
    const email = cleanTestEmail(req.body?.email);
    if (!tipe) return res.status(400).json({ error: 'Jenis test tidak valid.' });
    if (!email) return res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
    const pool = await getPool();
    const ev = await findEventByTestToken(pool, tipe, req.body?.token);
    if (!ev) return res.status(404).json({ error: TEST_LINK_INVALID });
    const peserta = await findTestParticipant(pool, ev.eventId, email, tipe);
    if (!peserta) return res.status(404).json({ error: 'Email ini tidak terdaftar pada kegiatan tersebut. Gunakan email yang sama saat mendaftar.' });
    const paket = peserta.sudahMengerjakan ? [] : await getTestPackagesForEvent(pool, tipe, ev.namaPaket);
    return res.json({ namaPeserta: peserta.nama, namaKegiatan: ev.namaKegiatan, namaPaket: ev.namaPaket, sudahMengerjakan: peserta.sudahMengerjakan, paket });
  } catch (e) { console.error('[Test link lookup]', e); return res.status(500).json({ error: 'Gagal memeriksa email. Coba lagi.' }); }
});

// 3) Ambil soal (tanpa kunci jawaban)
app.post('/api/test/link/start', async (req, res) => {
  try {
    if (testRateLimited(req, res)) return;
    const tipe = parseTestTipe(req.body?.tipe);
    const email = cleanTestEmail(req.body?.email);
    const paketId = String(req.body?.paketId ?? '');
    if (!tipe || !email || !paketId) return res.status(400).json({ error: 'Data tidak lengkap.' });
    const pool = await getPool();
    const ev = await findEventByTestToken(pool, tipe, req.body?.token);
    if (!ev) return res.status(404).json({ error: TEST_LINK_INVALID });
    const peserta = await findTestParticipant(pool, ev.eventId, email, tipe);
    if (!peserta) return res.status(403).json({ error: 'Email ini tidak terdaftar pada kegiatan tersebut.' });
    if (peserta.sudahMengerjakan) return res.status(409).json({ error: `Anda sudah mengerjakan ${tipe === 'pretest' ? 'pretest' : 'postest'} untuk event ini.` });
    if (!(await getTestPackagesForEvent(pool, tipe, ev.namaPaket)).some(p => p.id === paketId)) return res.status(403).json({ error: 'Paket ini tidak tersedia untuk event Anda.' });
    const soal = await getTestQuestions(pool, paketId, tipe);
    if (!soal.length) return res.status(404).json({ error: 'Soal untuk paket ini belum tersedia.' });
    return res.json({ namaKegiatan: ev.namaKegiatan, soal: soal.map(publicSoal) });
  } catch (e) { console.error('[Test link start]', e); return res.status(500).json({ error: 'Gagal memuat soal. Coba lagi.' }); }
});

// 4) Kirim jawaban -> dinilai di server, nilai disimpan ke data peserta (sekali per jenis test)
app.post('/api/test/link/submit', async (req, res) => {
  try {
    if (testRateLimited(req, res)) return;
    const tipe = parseTestTipe(req.body?.tipe);
    const email = cleanTestEmail(req.body?.email);
    const paketId = String(req.body?.paketId ?? '');
    const jawaban = req.body?.jawaban && typeof req.body.jawaban === 'object' ? req.body.jawaban as Record<string, unknown> : {};
    if (!tipe || !email || !paketId) return res.status(400).json({ error: 'Data tidak lengkap.' });
    const pool = await getPool();
    const ev = await findEventByTestToken(pool, tipe, req.body?.token);
    if (!ev) return res.status(404).json({ error: TEST_LINK_INVALID });
    const peserta = await findTestParticipant(pool, ev.eventId, email, tipe);
    if (!peserta) return res.status(403).json({ error: 'Email ini tidak terdaftar pada kegiatan tersebut.' });
    if (peserta.sudahMengerjakan) return res.status(409).json({ error: 'Test ini sudah pernah dikerjakan.' });
    if (!(await getTestPackagesForEvent(pool, tipe, ev.namaPaket)).some(p => p.id === paketId)) return res.status(403).json({ error: 'Paket ini tidak tersedia untuk event Anda.' });
    const soal = await getTestQuestions(pool, paketId, tipe);
    if (!soal.length) return res.status(404).json({ error: 'Soal belum tersedia.' });
    const benar = soal.filter(r => String(jawaban[r.soal_id_string] ?? '').trim().toUpperCase() === String(r.jawaban_benar).trim().toUpperCase()).length;
    const nilai = Math.round((benar / soal.length) * 10000) / 100;
    const col = tipe === 'pretest' ? 'nilai_pretest' : 'nilai_postest';
    const [result] = await pool.query(`UPDATE participants SET ${col}=? WHERE LOWER(TRIM(email))=? AND event_id_string=? AND ${col} IS NULL`, [nilai, email, ev.eventId]);
    if (!(result as any).affectedRows) return res.status(409).json({ error: 'Test ini sudah pernah dikerjakan.' });
    return res.json({ success: true, nilai, benar, total: soal.length });
  } catch (e) { console.error('[Test link submit]', e); return res.status(500).json({ error: 'Gagal mengirim jawaban. Coba lagi.' }); }
});

// -- Pengelolaan link: Mitra (event miliknya) dan Super Admin (semua event) --
async function getManagedTestEvent(req: any, res: any, eventId: string) {
  const user = await requireStaff(req, res);
  if (!user) return null;
  const pool = await getPool();
  await ensureTestLinkColumns(pool);
  const [rows] = await pool.query('SELECT proposal_id_string, nama_kegiatan, status, pretest_token, postest_token FROM training_proposals WHERE proposal_id_string=? LIMIT 1', [eventId]);
  const ev = (rows as any[])[0];
  if (!ev) { res.status(404).json({ error: 'Kegiatan tidak ditemukan.' }); return null; }
  if (user.role !== 'superadmin') {
    const [own] = await pool.query(
      `SELECT 1 FROM training_proposals tp WHERE tp.proposal_id_string=? AND (tp.mitra_id_string=? OR tp.mitra_id=(SELECT u.id FROM users u WHERE u.user_id_string=? LIMIT 1)) LIMIT 1`,
      [eventId, user.id, user.id]);
    if (!Array.isArray(own) || !own.length) { res.status(403).json({ error: 'Anda hanya dapat mengelola link test untuk kegiatan milik sendiri.' }); return null; }
  }
  return { pool, ev, user };
}

// Daftar kegiatan (disetujui) yang boleh dikelola user yang login, beserta link test aktifnya.
app.get('/api/test-links/events', async (req, res) => {
  try {
    const user = await requireStaff(req, res); if (!user) return;
    const pool = await getPool();
    await ensureTestLinkColumns(pool);
    const params: any[] = [];
    let where = "tp.status='disetujui'";
    if (user.role !== 'superadmin') {
      where += ' AND (tp.mitra_id_string=? OR tp.mitra_id=(SELECT u.id FROM users u WHERE u.user_id_string=? LIMIT 1))';
      params.push(user.id, user.id);
    }
    const [rows] = await pool.query(
      `SELECT tp.proposal_id_string, tp.nama_kegiatan, tp.pretest_token, tp.postest_token FROM training_proposals tp WHERE ${where} ORDER BY tp.id DESC`, params);
    return res.json({ events: (rows as any[]).map(r => ({ id: r.proposal_id_string, namaKegiatan: r.nama_kegiatan, pretestToken: r.pretest_token || null, postestToken: r.postest_token || null })) });
  } catch (e) { console.error('[Test links events]', e); return res.status(500).json({ error: 'Gagal memuat daftar kegiatan.' }); }
});

// Membuat (atau mengambil) link test kegiatan. { regenerate: true } mengganti token lama, link lama langsung mati.
app.post('/api/events/:id/test-link', async (req, res) => {
  try {
    const ctx = await getManagedTestEvent(req, res, String(req.params.id)); if (!ctx) return;
    const { pool, ev } = ctx;
    if (ev.status !== 'disetujui') return res.status(400).json({ error: 'Link test hanya tersedia untuk kegiatan yang sudah disetujui.' });
    const tipe = parseTestTipe(req.body?.tipe);
    if (!tipe) return res.status(400).json({ error: 'Jenis test tidak valid.' });
    const col = testTokenCol(tipe);
    let token = ev[col] as string | null;
    if (!token || req.body?.regenerate === true) {
      token = newTestToken();
      await pool.query(`UPDATE training_proposals SET ${col}=? WHERE proposal_id_string=?`, [token, ev.proposal_id_string]);
    }
    return res.json({ token });
  } catch (e) { console.error('[Test link POST]', e); return res.status(500).json({ error: 'Gagal membuat link test.' }); }
});

// ---- Evaluasi kegiatan & narasumber ----
// Peserta (divalidasi lewat email yang terdaftar di event) mengisi survei skala Likert 1-5 + saran/kritik, satu kali per event per jenis.
// Responden bersifat anonim di sisi hasil: email tidak pernah dikirim ke dashboard.
type EvalJenis = 'kegiatan' | 'narasumber';
const parseEvalJenis = (v: unknown): EvalJenis | null => (v === 'kegiatan' || v === 'narasumber' ? v : null);

async function getEvalQuestions(pool: any, jenis: EvalJenis, onlyActive = true) {
  const [rows] = await pool.query(
    `SELECT pertanyaan_id_string, jenis, teks, urutan, is_aktif FROM evaluasi_pertanyaan WHERE jenis=? ${onlyActive ? 'AND is_aktif=1' : ''} ORDER BY urutan ASC, id ASC`, [jenis]);
  return rows as any[];
}

async function getEvalRegistrations(pool: any, email: string, jenis: EvalJenis) {
  const [rows] = await pool.query(
    `SELECT p.event_id_string, tp.nama_kegiatan
       FROM participants p JOIN training_proposals tp ON tp.proposal_id_string = p.event_id_string
      WHERE LOWER(TRIM(p.email)) = ? AND p.status_kehadiran <> 'batal' AND tp.status <> 'ditolak'
      ORDER BY p.id DESC`, [email]);
  const [done] = await pool.query('SELECT event_id_string FROM evaluasi_respon WHERE jenis=? AND email=?', [jenis, email]);
  const doneSet = new Set((done as any[]).map(r => String(r.event_id_string)));
  const byEvent = new Map<string, { eventId: string; namaKegiatan: string; sudahMengisi: boolean }>();
  for (const r of rows as any[]) {
    const id = String(r.event_id_string);
    if (!byEvent.has(id)) byEvent.set(id, { eventId: id, namaKegiatan: String(r.nama_kegiatan ?? ''), sudahMengisi: doneSet.has(id) });
  }
  return Array.from(byEvent.values());
}

app.post('/api/evaluasi/lookup', async (req, res) => {
  try {
    if (testRateLimited(req, res)) return;
    const jenis = parseEvalJenis(req.body?.jenis);
    const email = cleanTestEmail(req.body?.email);
    if (!jenis) return res.status(400).json({ error: 'Jenis evaluasi tidak valid.' });
    if (!email) return res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
    const pool = await getPool();
    const events = await getEvalRegistrations(pool, email, jenis);
    const pertanyaan = (await getEvalQuestions(pool, jenis)).map(q => ({ id: q.pertanyaan_id_string, teks: q.teks }));
    return res.json({ events, pertanyaan });
  } catch (e) { console.error('[Evaluasi lookup]', e); return res.status(500).json({ error: 'Gagal memeriksa email. Coba lagi.' }); }
});

app.post('/api/evaluasi/submit', async (req, res) => {
  try {
    if (testRateLimited(req, res)) return;
    const jenis = parseEvalJenis(req.body?.jenis);
    const email = cleanTestEmail(req.body?.email);
    const eventId = String(req.body?.eventId ?? '');
    const jawaban = req.body?.jawaban && typeof req.body.jawaban === 'object' ? req.body.jawaban as Record<string, unknown> : {};
    const saran = String(req.body?.saran ?? '').trim();
    if (!jenis || !email || !eventId) return res.status(400).json({ error: 'Data tidak lengkap.' });
    if (saran.length > 2000) return res.status(400).json({ error: 'Saran dan kritik maksimal 2000 karakter.' });
    const pool = await getPool();
    const ev = (await getEvalRegistrations(pool, email, jenis)).find(x => x.eventId === eventId);
    if (!ev) return res.status(403).json({ error: 'Email ini tidak terdaftar pada event tersebut.' });
    if (ev.sudahMengisi) return res.status(409).json({ error: 'Anda sudah mengisi evaluasi ini untuk event tersebut.' });
    const questions = await getEvalQuestions(pool, jenis);
    if (!questions.length) return res.status(404).json({ error: 'Pertanyaan evaluasi belum tersedia.' });
    const stored: { id: string; teks: string; nilai: number }[] = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const nilai = Number(jawaban[q.pertanyaan_id_string]);
      if (!Number.isInteger(nilai) || nilai < 1 || nilai > 5) return res.status(400).json({ error: `Pertanyaan ${i + 1} belum dijawab (pilih skala 1 sampai 5).` });
      stored.push({ id: q.pertanyaan_id_string, teks: q.teks, nilai });
    }
    try {
      await pool.query('INSERT INTO evaluasi_respon (respon_id_string, event_id_string, jenis, email, jawaban, saran) VALUES (?,?,?,?,?,?)',
        [`evr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, eventId, jenis, email, JSON.stringify(stored), saran || null]);
    } catch (err: any) {
      if (err?.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Anda sudah mengisi evaluasi ini untuk event tersebut.' });
      throw err;
    }
    return res.status(201).json({ success: true });
  } catch (e) { console.error('[Evaluasi submit]', e); return res.status(500).json({ error: 'Gagal mengirim evaluasi. Coba lagi.' }); }
});

// -- Pengelolaan pertanyaan: hanya Super Admin --
async function requireSuperadminEval(req: any, res: any) {
  const user = await requireStaff(req, res);
  if (!user) return null;
  if (user.role !== 'superadmin') { res.status(403).json({ error: 'Pertanyaan evaluasi hanya dapat dikelola Super Admin.' }); return null; }
  return user;
}
const mapEvalQuestion = (r: any) => ({ id: r.pertanyaan_id_string, jenis: r.jenis, teks: r.teks, urutan: Number(r.urutan), isAktif: Boolean(Number(r.is_aktif)) });

app.get('/api/evaluasi/pertanyaan', async (req, res) => {
  try {
    const user = await requireSuperadminEval(req, res); if (!user) return;
    const pool = await getPool();
    const [rows] = await pool.query('SELECT * FROM evaluasi_pertanyaan ORDER BY jenis ASC, urutan ASC, id ASC');
    return res.json({ pertanyaan: (rows as any[]).map(mapEvalQuestion) });
  } catch (e) { console.error('[Evaluasi pertanyaan GET]', e); return res.status(500).json({ error: 'Gagal memuat pertanyaan evaluasi.' }); }
});

app.post('/api/evaluasi/pertanyaan', async (req, res) => {
  try {
    const user = await requireSuperadminEval(req, res); if (!user) return;
    const jenis = parseEvalJenis(req.body?.jenis);
    const teks = String(req.body?.teks ?? '').replace(/\s+/g, ' ').trim();
    if (!jenis) return res.status(400).json({ error: 'Jenis evaluasi tidak valid.' });
    if (!teks || teks.length > 500) return res.status(400).json({ error: 'Pertanyaan wajib diisi (maksimal 500 karakter).' });
    const pool = await getPool();
    const [mx] = await pool.query('SELECT COALESCE(MAX(urutan),0) AS m FROM evaluasi_pertanyaan WHERE jenis=?', [jenis]);
    const id = `evq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await pool.query('INSERT INTO evaluasi_pertanyaan (pertanyaan_id_string, jenis, teks, urutan) VALUES (?,?,?,?)', [id, jenis, teks, Number((mx as any[])[0]?.m ?? 0) + 1]);
    return res.status(201).json({ success: true, id });
  } catch (e) { console.error('[Evaluasi pertanyaan POST]', e); return res.status(500).json({ error: 'Gagal menambah pertanyaan.' }); }
});

app.put('/api/evaluasi/pertanyaan/:id', async (req, res) => {
  try {
    const user = await requireSuperadminEval(req, res); if (!user) return;
    const teks = String(req.body?.teks ?? '').replace(/\s+/g, ' ').trim();
    if (!teks || teks.length > 500) return res.status(400).json({ error: 'Pertanyaan wajib diisi (maksimal 500 karakter).' });
    const pool = await getPool();
    const [r] = await pool.query('UPDATE evaluasi_pertanyaan SET teks=?, is_aktif=? WHERE pertanyaan_id_string=?', [teks, req.body?.isAktif === false ? 0 : 1, String(req.params.id)]);
    if (!(r as any).affectedRows) return res.status(404).json({ error: 'Pertanyaan tidak ditemukan.' });
    return res.json({ success: true });
  } catch (e) { console.error('[Evaluasi pertanyaan PUT]', e); return res.status(500).json({ error: 'Gagal mengubah pertanyaan.' }); }
});

// Jawaban yang sudah masuk menyimpan salinan teks pertanyaan, jadi menghapus pertanyaan tidak merusak hasil lama.
app.delete('/api/evaluasi/pertanyaan/:id', async (req, res) => {
  try {
    const user = await requireSuperadminEval(req, res); if (!user) return;
    const pool = await getPool();
    await pool.query('DELETE FROM evaluasi_pertanyaan WHERE pertanyaan_id_string=?', [String(req.params.id)]);
    return res.json({ success: true });
  } catch (e) { console.error('[Evaluasi pertanyaan DELETE]', e); return res.status(500).json({ error: 'Gagal menghapus pertanyaan.' }); }
});

// -- Hasil: Super Admin (semua event) dan Mitra (hanya event miliknya) --
const avg = (nums: number[]) => (nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : null);

app.get('/api/evaluasi/ringkasan', async (req, res) => {
  try {
    const user = await requireStaff(req, res); if (!user) return;
    const pool = await getPool();
    const [evs] = user.role === 'superadmin'
      ? await pool.query("SELECT proposal_id_string, nama_kegiatan, tanggal_kegiatan FROM training_proposals WHERE status='disetujui' ORDER BY id DESC")
      : await pool.query("SELECT proposal_id_string, nama_kegiatan, tanggal_kegiatan FROM training_proposals WHERE status='disetujui' AND mitra_id_string=? ORDER BY id DESC", [String(user.id)]);
    const ids = (evs as any[]).map(e => String(e.proposal_id_string));
    const stats = new Map<string, { jumlah: number; nilai: number[] }>();
    if (ids.length) {
      const [resp] = await pool.query('SELECT event_id_string, jenis, jawaban FROM evaluasi_respon WHERE event_id_string IN (?)', [ids]);
      for (const r of resp as any[]) {
        const key = `${r.event_id_string}|${r.jenis}`;
        const st = stats.get(key) ?? { jumlah: 0, nilai: [] };
        st.jumlah += 1;
        for (const a of jsonParse<any[]>(r.jawaban, [])) if (Number.isFinite(Number(a?.nilai))) st.nilai.push(Number(a.nilai));
        stats.set(key, st);
      }
    }
    const pick = (id: string, jenis: EvalJenis) => { const st = stats.get(`${id}|${jenis}`); return { jumlah: st?.jumlah ?? 0, rata: st ? avg(st.nilai) : null }; };
    return res.json({ events: (evs as any[]).map(e => ({
      eventId: String(e.proposal_id_string), namaKegiatan: e.nama_kegiatan, tanggalKegiatan: dateOnly(e.tanggal_kegiatan) || '',
      kegiatan: pick(String(e.proposal_id_string), 'kegiatan'), narasumber: pick(String(e.proposal_id_string), 'narasumber'),
    })) });
  } catch (e) { console.error('[Evaluasi ringkasan]', e); return res.status(500).json({ error: 'Gagal memuat ringkasan evaluasi.' }); }
});

app.get('/api/evaluasi/hasil/:eventId', async (req, res) => {
  try {
    const user = await requireStaff(req, res); if (!user) return;
    const pool = await getPool();
    const eventId = String(req.params.eventId);
    const [evRows] = await pool.query('SELECT nama_kegiatan, mitra_id_string FROM training_proposals WHERE proposal_id_string=? LIMIT 1', [eventId]);
    const ev = (evRows as any[])[0];
    if (!ev) return res.status(404).json({ error: 'Event tidak ditemukan.' });
    if (user.role !== 'superadmin' && String(ev.mitra_id_string ?? '') !== String(user.id)) return res.status(403).json({ error: 'Anda hanya dapat melihat evaluasi event milik sendiri.' });

    const build = async (jenis: EvalJenis) => {
      const [resp] = await pool.query('SELECT jawaban, saran, created_at FROM evaluasi_respon WHERE event_id_string=? AND jenis=? ORDER BY id DESC', [eventId, jenis]);
      const order = new Map((await getEvalQuestions(pool, jenis, false)).map(q => [q.pertanyaan_id_string as string, Number(q.urutan)]));
      const per = new Map<string, { id: string; teks: string; sebaran: number[]; nilai: number[] }>();
      const semua: number[] = [];
      const saran: { teks: string; tanggal: string }[] = [];
      for (const r of resp as any[]) {
        for (const a of jsonParse<any[]>(r.jawaban, [])) {
          const n = Number(a?.nilai);
          if (!Number.isInteger(n) || n < 1 || n > 5) continue;
          const cur = per.get(String(a.id)) ?? { id: String(a.id), teks: String(a.teks ?? ''), sebaran: [0, 0, 0, 0, 0], nilai: [] };
          cur.sebaran[n - 1] += 1; cur.nilai.push(n); semua.push(n);
          per.set(cur.id, cur);
        }
        if (r.saran) saran.push({ teks: String(r.saran), tanggal: r.created_at ? new Date(r.created_at).toISOString() : '' });
      }
      const pertanyaan = Array.from(per.values())
        .sort((a, b) => (order.get(a.id) ?? 9999) - (order.get(b.id) ?? 9999))
        .map(q => ({ id: q.id, teks: q.teks, jumlah: q.nilai.length, rata: avg(q.nilai), sebaran: q.sebaran }));
      return { jumlahResponden: (resp as any[]).length, rata: avg(semua), pertanyaan, saran };
    };
    return res.json({ namaKegiatan: ev.nama_kegiatan, kegiatan: await build('kegiatan'), narasumber: await build('narasumber') });
  } catch (e) { console.error('[Evaluasi hasil]', e); return res.status(500).json({ error: 'Gagal memuat hasil evaluasi.' }); }
});

// ---- Daftar Hadir Pelatihan ----
// Mitra/Super Admin membuat link absensi per kegiatan (#hadir/<token>). Peserta membuka link, memasukkan email yang
// terdaftar di kegiatan, lalu kehadirannya tercatat per hari. Daftar hadir di dashboard dibaca dari tabel yang sama,
// sehingga otomatis berubah begitu peserta mengisi kehadiran. Status peserta (participants.status_kehadiran) menjadi
// 'hadir' hanya bila jumlah hari hadir memenuhi batas minimal kegiatan (training_proposals.min_hari_hadir; default semua hari).
let kehadiranReady = false;
async function ensureKehadiranSchema(pool: any) {
  if (kehadiranReady) return;
  const [cols] = await pool.query("SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='training_proposals' AND COLUMN_NAME='attendance_token'");
  if (!Number((cols as any[])[0]?.n)) await pool.query('ALTER TABLE training_proposals ADD COLUMN attendance_token VARCHAR(80) NULL');
  // Batas minimal hari hadir per kegiatan (NULL = peserta harus hadir di semua hari).
  await ensureColumn(pool, 'training_proposals', 'min_hari_hadir', 'int NULL');
  await pool.query(`CREATE TABLE IF NOT EXISTS event_kehadiran (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    event_id_string varchar(50) NOT NULL,
    participant_id_string varchar(50) NOT NULL,
    tanggal date NOT NULL,
    waktu_hadir timestamp NULL DEFAULT CURRENT_TIMESTAMP,
    sumber enum('link','manual') NOT NULL DEFAULT 'link',
    PRIMARY KEY (id),
    UNIQUE KEY uq_kehadiran (event_id_string, participant_id_string, tanggal),
    KEY idx_kehadiran_event (event_id_string, tanggal)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  kehadiranReady = true;
}

const todayWib = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const cleanDate = (v: unknown): string => { const s = String(v ?? '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; };
const dateOnlyStr = (v: any): string => {
  if (!v) return '';
  if (v instanceof Date) return v.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  return cleanDate(v);
};

// Event milik mitra yang login (atau semua event bila Super Admin).
async function getOwnedEventForAttendance(req: any, res: any, eventId: string) {
  const user = await requireStaff(req, res);
  if (!user) return null;
  const pool = await getPool();
  await ensureKehadiranSchema(pool);
  const [rows] = await pool.query(
    `SELECT proposal_id_string, nama_kegiatan, status, mitra_id_string, mitra_id, attendance_token,
            DATE_FORMAT(tanggal_kegiatan, '%Y-%m-%d') AS tgl_mulai, DATE_FORMAT(tanggal_berakhir_kegiatan, '%Y-%m-%d') AS tgl_selesai
       FROM training_proposals WHERE proposal_id_string=? LIMIT 1`, [eventId]);
  const ev = (rows as any[])[0];
  if (!ev) { res.status(404).json({ error: 'Kegiatan tidak ditemukan.' }); return null; }
  if (user.role !== 'superadmin') {
    const [own] = await pool.query(
      `SELECT 1 FROM training_proposals tp WHERE tp.proposal_id_string=? AND (tp.mitra_id_string=? OR tp.mitra_id=(SELECT u.id FROM users u WHERE u.user_id_string=? LIMIT 1)) LIMIT 1`,
      [eventId, user.id, user.id]);
    if (!Array.isArray(own) || !own.length) { res.status(403).json({ error: 'Anda hanya dapat mengelola daftar hadir kegiatan milik sendiri.' }); return null; }
  }
  return { pool, ev, user };
}

// Membuat (atau mengambil) link absensi kegiatan. { regenerate: true } mengganti token lama.
app.post('/api/events/:id/hadir-link', async (req, res) => {
  try {
    const ctx = await getOwnedEventForAttendance(req, res, String(req.params.id)); if (!ctx) return;
    const { pool, ev } = ctx;
    if (ev.status !== 'disetujui') return res.status(400).json({ error: 'Link absensi hanya tersedia untuk kegiatan yang sudah disetujui.' });
    let token = ev.attendance_token as string | null;
    if (!token || req.body?.regenerate === true) {
      token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 8)}`;
      await pool.query('UPDATE training_proposals SET attendance_token=? WHERE proposal_id_string=?', [token, ev.proposal_id_string]);
    }
    return res.json({ token });
  } catch (e) { console.error('[Hadir link]', e); return res.status(500).json({ error: 'Gagal membuat link absensi.' }); }
});

// Daftar hadir: seluruh peserta kegiatan + tanggal kehadirannya.
app.get('/api/events/:id/daftar-hadir', async (req, res) => {
  try {
    const ctx = await getOwnedEventForAttendance(req, res, String(req.params.id)); if (!ctx) return;
    const { pool, ev } = ctx;
    const [people] = await pool.query(
      `SELECT participant_id_string, nama_lengkap, email, no_wa, kategori_disabilitas, status_kehadiran
         FROM participants WHERE event_id_string=? AND status_kehadiran <> 'batal' ORDER BY nama_lengkap ASC`, [ev.proposal_id_string]);
    const [att] = await pool.query(
      `SELECT participant_id_string, DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal, DATE_FORMAT(waktu_hadir, '%H:%i') AS jam, sumber
         FROM event_kehadiran WHERE event_id_string=? ORDER BY tanggal ASC`, [ev.proposal_id_string]);
    const hadirMap = new Map<string, Record<string, { jam: string; sumber: string }>>();
    const tanggalSet = new Set<string>();
    for (const a of att as any[]) {
      const pid = String(a.participant_id_string);
      if (!hadirMap.has(pid)) hadirMap.set(pid, {});
      hadirMap.get(pid)![a.tanggal] = { jam: a.jam, sumber: a.sumber };
      tanggalSet.add(a.tanggal);
    }
    // Tanggal kegiatan (mulai..selesai, maks. 31 hari) selalu ditampilkan, ditambah tanggal yang sudah ada absensinya.
    const start = ev.tgl_mulai as string | null; const end = (ev.tgl_selesai as string | null) || start;
    if (start && end && end >= start) {
      const d = new Date(`${start}T12:00:00Z`); const last = new Date(`${end}T12:00:00Z`);
      for (let i = 0; i < 31 && d <= last; i++) { tanggalSet.add(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
    }
    return res.json({
      event: { id: ev.proposal_id_string, namaKegiatan: ev.nama_kegiatan, tanggalMulai: start, tanggalSelesai: end, token: ev.attendance_token || null },
      hariIni: todayWib(),
      tanggal: Array.from(tanggalSet).sort(),
      peserta: (people as any[]).map(p => ({
        id: p.participant_id_string, nama: p.nama_lengkap, email: p.email || '', noWa: p.no_wa || '',
        kategoriDisabilitas: p.kategori_disabilitas || '', statusKehadiran: p.status_kehadiran,
        hadir: hadirMap.get(String(p.participant_id_string)) || {},
      })),
    });
  } catch (e) { console.error('[Daftar hadir GET]', e); return res.status(500).json({ error: 'Gagal memuat daftar hadir.' }); }
});

// Batas minimal hari hadir kegiatan. minHari = null mengembalikan ke default (hadir di semua hari).
app.patch('/api/events/:id/min-kehadiran', async (req, res) => {
  try {
    const ctx = await getOwnedEventForAttendance(req, res, String(req.params.id)); if (!ctx) return;
    const { pool, ev } = ctx;
    const total = Math.max(eventDayList(ev.tgl_mulai, ev.tgl_selesai).length, 1);
    const raw = req.body?.minHari;
    let value: number | null = null;
    if (raw !== null && raw !== undefined && raw !== '') {
      value = Number(raw);
      if (!Number.isInteger(value) || value < 1 || value > total) return res.status(400).json({ error: `Batas minimal hadir harus berupa angka 1 sampai ${total} hari.` });
    }
    await pool.query('UPDATE training_proposals SET min_hari_hadir=? WHERE proposal_id_string=?', [value, ev.proposal_id_string]);
    await syncEventStatus(pool, ev.proposal_id_string);
    return res.json({ success: true, minHari: value ?? total, totalHari: total });
  } catch (e) { console.error('[Min kehadiran]', e); return res.status(500).json({ error: 'Gagal menyimpan batas minimal kehadiran.' }); }
});

// Penyesuaian manual oleh mitra/admin (mis. peserta tanpa email atau lupa mengisi).
app.post('/api/events/:id/daftar-hadir/manual', async (req, res) => {
  try {
    const ctx = await getOwnedEventForAttendance(req, res, String(req.params.id)); if (!ctx) return;
    const { pool, ev } = ctx;
    const participantId = String(req.body?.participantId ?? '');
    const tanggal = cleanDate(req.body?.tanggal) || todayWib();
    const hadir = req.body?.hadir !== false;
    const [pRows] = await pool.query("SELECT participant_id_string FROM participants WHERE participant_id_string=? AND event_id_string=? LIMIT 1", [participantId, ev.proposal_id_string]);
    if (!(pRows as any[]).length) return res.status(404).json({ error: 'Peserta tidak ditemukan pada kegiatan ini.' });
    if (hadir) {
      await pool.query("INSERT IGNORE INTO event_kehadiran (event_id_string, participant_id_string, tanggal, sumber) VALUES (?,?,?, 'manual')", [ev.proposal_id_string, participantId, tanggal]);
    } else {
      await pool.query('DELETE FROM event_kehadiran WHERE event_id_string=? AND participant_id_string=? AND tanggal=?', [ev.proposal_id_string, participantId, tanggal]);
    }
    // Status hadir mengikuti jumlah hari hadir & batas minimal, bukan lagi "pernah absen sekali".
    await syncEventStatus(pool, ev.proposal_id_string);
    return res.json({ success: true });
  } catch (e) { console.error('[Daftar hadir manual]', e); return res.status(500).json({ error: 'Gagal memperbarui kehadiran.' }); }
});

// -- Publik: halaman absen peserta --
async function findEventByAttendanceToken(pool: any, token: string) {
  if (!/^[a-z0-9]{12,80}$/i.test(token)) return null;
  await ensureKehadiranSchema(pool);
  const [rows] = await pool.query(
    `SELECT proposal_id_string, nama_kegiatan, status, DATE_FORMAT(tanggal_kegiatan, '%Y-%m-%d') AS tgl_mulai, DATE_FORMAT(tanggal_berakhir_kegiatan, '%Y-%m-%d') AS tgl_selesai
       FROM training_proposals WHERE attendance_token=? AND status='disetujui' LIMIT 1`, [token]);
  return (rows as any[])[0] || null;
}

app.get('/api/hadir/:token', async (req, res) => {
  try {
    if (testRateLimited(req, res)) return;
    const pool = await getPool();
    const ev = await findEventByAttendanceToken(pool, String(req.params.token));
    if (!ev) return res.status(404).json({ error: 'Link absensi tidak valid atau sudah tidak berlaku.' });
    return res.json({ namaKegiatan: ev.nama_kegiatan, tanggalMulai: ev.tgl_mulai, tanggalSelesai: ev.tgl_selesai || ev.tgl_mulai, hariIni: todayWib() });
  } catch (e) { console.error('[Hadir GET]', e); return res.status(500).json({ error: 'Gagal memuat halaman absensi.' }); }
});

app.post('/api/hadir/:token', async (req, res) => {
  try {
    if (testRateLimited(req, res)) return;
    const email = cleanTestEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
    const pool = await getPool();
    const ev = await findEventByAttendanceToken(pool, String(req.params.token));
    if (!ev) return res.status(404).json({ error: 'Link absensi tidak valid atau sudah tidak berlaku.' });
    const today = todayWib();
    if (ev.tgl_mulai && today < ev.tgl_mulai) return res.status(403).json({ error: `Absensi baru dibuka pada tanggal kegiatan (${ev.tgl_mulai}).` });
    const akhir = ev.tgl_selesai || ev.tgl_mulai;
    if (akhir && today > akhir) return res.status(403).json({ error: 'Kegiatan sudah selesai, absensi sudah ditutup.' });
    const [rows] = await pool.query(
      `SELECT participant_id_string, nama_lengkap FROM participants
        WHERE event_id_string=? AND LOWER(TRIM(email))=? AND status_kehadiran <> 'batal' ORDER BY id ASC LIMIT 1`, [ev.proposal_id_string, email]);
    const p = (rows as any[])[0];
    if (!p) return res.status(404).json({ error: 'Email ini tidak terdaftar pada kegiatan tersebut. Gunakan email yang sama saat mendaftar.' });
    const [ins] = await pool.query("INSERT IGNORE INTO event_kehadiran (event_id_string, participant_id_string, tanggal, sumber) VALUES (?,?,?, 'link')", [ev.proposal_id_string, p.participant_id_string, today]);
    await syncEventStatus(pool, ev.proposal_id_string);
    return res.status(201).json({ success: true, sudahAbsen: !(ins as any).affectedRows, nama: p.nama_lengkap, namaKegiatan: ev.nama_kegiatan, tanggal: today });
  } catch (e) { console.error('[Hadir POST]', e); return res.status(500).json({ error: 'Gagal mencatat kehadiran. Coba lagi.' }); }
});

// ======================== SERTIFIKASI KEGIATAN & PEMBELAJARAN ========================
// Khusus Super Admin. Kartu kegiatan/pembelajaran yang sudah selesai -> sistem menyortir peserta yang memenuhi syarat ->
// sertifikat PDF dibuat otomatis dan dikirim lewat email (Gmail yang sama dengan email link grup WhatsApp).
//   - Kegiatan (event)      : syarat kehadiran mengikuti "min hari hadir" di Daftar Hadir; postest & evaluasi bisa diwajibkan.
//   - Pembelajaran (TPQ)    : belum ada sistem absensi, jadi syaratnya hanya punya email asli; Super Admin bisa menyaring manual.
type CertKind = 'event' | 'tpq';
const parseCertKind = (v: unknown): CertKind | null => (v === 'event' || v === 'tpq' ? v : null);
let certificateSchemaReady = false;
async function ensureCertificateSchema(pool: any) {
  if (certificateSchemaReady) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS certificate_settings (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    kind enum('event','tpq') NOT NULL,
    activity_id_string varchar(80) NOT NULL,
    penandatangan varchar(150) NOT NULL DEFAULT '',
    jabatan varchar(150) NOT NULL DEFAULT '',
    kota varchar(100) NOT NULL DEFAULT '',
    require_hadir tinyint(1) NOT NULL DEFAULT 1,
    require_postest tinyint(1) NOT NULL DEFAULT 0,
    require_evaluasi tinyint(1) NOT NULL DEFAULT 0,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_cert_settings (kind, activity_id_string)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await pool.query(`CREATE TABLE IF NOT EXISTS certificates (
    id bigint unsigned NOT NULL AUTO_INCREMENT,
    kind enum('event','tpq') NOT NULL,
    activity_id_string varchar(80) NOT NULL,
    participant_id_string varchar(80) NOT NULL,
    nama varchar(255) NOT NULL,
    email varchar(255) NOT NULL,
    nomor varchar(60) NOT NULL DEFAULT '',
    status enum('antrean','terkirim','gagal') NOT NULL DEFAULT 'antrean',
    error_message varchar(500) DEFAULT NULL,
    sent_at timestamp NULL DEFAULT NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_certificate (kind, activity_id_string, participant_id_string),
    KEY idx_cert_activity (kind, activity_id_string, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  for (const ddl of [
    "ALTER TABLE certificate_settings ADD COLUMN sasaran varchar(255) NOT NULL DEFAULT ''",
    "ALTER TABLE certificate_settings ADD COLUMN materi text NULL",
  ]) { try { await pool.query(ddl); } catch (e: any) { if (e?.code !== 'ER_DUP_FIELDNAME') throw e; } }
  certificateSchemaReady = true;
}

const certSending = new Set<string>(); // "kind:id" yang sedang dikirim di latar belakang
const certKey = (kind: CertKind, id: string) => `${kind}:${id}`;

interface CertActivity {
  kind: CertKind; id: string; nama: string; status: string;
  mulai: string; selesai: string; penyelenggara: string; logo: string | null; selesaiBerlangsung: boolean;
  lokasi: string;
}

async function loadCertActivity(pool: any, kind: CertKind, id: string): Promise<CertActivity | null> {
  const [rows] = kind === 'event'
    ? await pool.query(
        `SELECT tp.proposal_id_string AS id, tp.nama_kegiatan AS nama, tp.status,
                DATE_FORMAT(tp.tanggal_kegiatan, '%Y-%m-%d') AS mulai, DATE_FORMAT(tp.tanggal_berakhir_kegiatan, '%Y-%m-%d') AS selesai,
                tp.lokasi_dan_alamat AS lokasi, u.organization_name AS org, u.name AS uname, u.organization_logo AS logo
           FROM training_proposals tp LEFT JOIN users u ON u.id = tp.mitra_id OR u.user_id_string = tp.mitra_id_string
          WHERE tp.proposal_id_string=? LIMIT 1`, [id])
    : await pool.query(
        `SELECT tp.program_id_string AS id, tp.nama_program AS nama, tp.status,
                DATE_FORMAT(tp.tanggal_mulai, '%Y-%m-%d') AS mulai, DATE_FORMAT(tp.tanggal_selesai, '%Y-%m-%d') AS selesai,
                u.organization_name AS org, u.name AS uname, u.organization_logo AS logo
           FROM tpq_programs tp LEFT JOIN users u ON u.id = tp.mitra_id OR u.user_id_string = tp.mitra_id_string
          WHERE tp.program_id_string=? LIMIT 1`, [id]);
  const r = (rows as any[])[0];
  if (!r) return null;
  const mulai = String(r.mulai ?? ''); const selesai = String(r.selesai || r.mulai || '');
  return {
    kind, id: String(r.id), nama: String(r.nama ?? ''), status: String(r.status ?? ''),
    mulai, selesai, penyelenggara: String(r.org || r.uname || ''), logo: r.logo ? String(r.logo) : null,
    lokasi: kind === 'event' ? String(r.lokasi ?? '').split('\n')[0].trim() : '',
    // "Selesai" = hari terakhir kegiatan sudah lewat (tanggal WIB). Tanpa tanggal sama sekali dianggap belum selesai.
    selesaiBerlangsung: !!selesai && selesai < todayWib(),
  };
}

async function loadCertSettings(pool: any, kind: CertKind, id: string) {
  const [rows] = await pool.query('SELECT * FROM certificate_settings WHERE kind=? AND activity_id_string=? LIMIT 1', [kind, id]);
  const r = (rows as any[])[0];
  return {
    penandatangan: String(r?.penandatangan ?? ''), jabatan: String(r?.jabatan ?? ''), kota: String(r?.kota ?? ''),
    sasaran: String(r?.sasaran ?? ''), materi: String(r?.materi ?? ''),
    requireHadir: r ? Boolean(Number(r.require_hadir)) : true,
    requirePostest: r ? Boolean(Number(r.require_postest)) : false,
    requireEvaluasi: r ? Boolean(Number(r.require_evaluasi)) : false,
  };
}
type CertSettings = Awaited<ReturnType<typeof loadCertSettings>>;

// Peserta + hasil penyortiran. eligible = memenuhi semua syarat yang dipilih DAN punya email asli.
async function buildCertParticipants(pool: any, act: CertActivity, st: CertSettings) {
  const [certRows] = await pool.query('SELECT participant_id_string, nomor, status, error_message, sent_at FROM certificates WHERE kind=? AND activity_id_string=?', [act.kind, act.id]);
  const certMap = new Map<string, any>((certRows as any[]).map(c => [String(c.participant_id_string), c]));
  const certOf = (pid: string) => {
    const c = certMap.get(pid);
    return c ? { status: c.status as 'antrean' | 'terkirim' | 'gagal', nomor: String(c.nomor || ''), error: c.error_message || '', sentAt: c.sent_at ? new Date(c.sent_at).toISOString() : '' } : null;
  };

  if (act.kind === 'tpq') {
    await ensureTpqGenderColumn(pool);
    const [rows] = await pool.query('SELECT registration_id_string, nama_lengkap, email, no_wa, kategori_disabilitas FROM tpq_registrations WHERE program_id_string=? ORDER BY nama_lengkap ASC', [act.id]);
    return (rows as any[]).map(r => {
      const email = String(r.email ?? '').trim(); const hasEmail = isRealEmail(email);
      return {
        id: String(r.registration_id_string), nama: String(r.nama_lengkap ?? ''), email, noWa: String(r.no_wa ?? ''), kategori: String(r.kategori_disabilitas ?? ''),
        hasEmail, hariHadir: null as number | null, totalHari: null as number | null, minHadir: null as number | null,
        memenuhiHadir: null as boolean | null, postest: null as boolean | null, nilaiPostest: null as number | null, evaluasi: null as boolean | null,
        eligible: hasEmail, alasan: hasEmail ? [] as string[] : ['Email tidak tersedia / tidak valid'], certificate: certOf(String(r.registration_id_string)),
      };
    });
  }

  const [rows] = await pool.query("SELECT * FROM participants WHERE event_id_string=? AND status_kehadiran <> 'batal' ORDER BY nama_lengkap ASC", [act.id]);
  const list = await enrichKehadiran(pool, (rows as any[]).map(mapDbParticipant));
  const [evalRows] = await pool.query("SELECT DISTINCT LOWER(TRIM(email)) AS email FROM evaluasi_respon WHERE event_id_string=? AND jenis='kegiatan'", [act.id]);
  const evalSet = new Set((evalRows as any[]).map(r => String(r.email)));
  return list.map(p => {
    const email = String(p.email ?? '').trim(); const hasEmail = isRealEmail(email);
    const memenuhiHadir = (p.totalHari ?? 0) > 0 && (p.hariHadir ?? 0) >= (p.minHadir ?? 1);
    const postest = p.nilaiPostest != null; const evaluasi = evalSet.has(email.toLowerCase());
    const alasan: string[] = [];
    if (!hasEmail) alasan.push('Email tidak tersedia / tidak valid');
    if (st.requireHadir && !memenuhiHadir) alasan.push(`Kehadiran ${p.hariHadir ?? 0}/${p.minHadir ?? 0} hari (belum memenuhi batas)`);
    if (st.requirePostest && !postest) alasan.push('Belum mengerjakan postest');
    if (st.requireEvaluasi && !evaluasi) alasan.push('Belum mengisi evaluasi kegiatan');
    return {
      id: p.id, nama: p.namaLengkap, email, noWa: p.noWa, kategori: p.kategoriDisabilitas,
      hasEmail, hariHadir: p.hariHadir ?? 0, totalHari: p.totalHari ?? 0, minHadir: p.minHadir ?? 0,
      memenuhiHadir, postest, nilaiPostest: p.nilaiPostest ?? null, evaluasi,
      eligible: alasan.length === 0, alasan, certificate: certOf(p.id),
    };
  });
}

async function certAppBranding(pool: any) {
  try {
    const [rows] = await pool.query("SELECT application_name, logo FROM application_settings WHERE setting_key='global_config' LIMIT 1");
    const r = (rows as any[])[0];
    return { appName: String(r?.application_name || "Event For Disability to Qur'an"), appLogo: r?.logo ? String(r.logo) : null };
  } catch { return { appName: "Event For Disability to Qur'an", appLogo: null }; }
}

const certNomor = (kind: CertKind, rowId: number) => `${String(rowId).padStart(4, '0')}/SERT/${kind === 'event' ? 'KEG' : 'PBL'}/${todayWib().slice(0, 4)}`;

/** Satu materi per baris: "Judul materi | 2" (angka = jam pelajaran, default 2). */
function parseCertMateri(text: string): { judul: string; jp: number }[] {
  return String(text ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^(.*?)\s*[|;]\s*(\d+(?:[.,]\d+)?)\s*(?:JP)?$/i);
    return m ? { judul: m[1].trim(), jp: Number(m[2].replace(',', '.')) } : { judul: l.replace(/^\d+[.)]\s*/, ''), jp: 2 };
  }).filter(m => m.judul);
}

async function certPdfFor(pool: any, act: CertActivity, st: CertSettings, nama: string, nomor: string) {
  const brand = await certAppBranding(pool);
  const usable = (s: string | null) => !!s && /^data:image\/(png|jpe?g);base64,/i.test(s);
  return buildCertificatePdf({
    nomor, namaPeserta: nama, jenis: act.kind === 'event' ? 'kegiatan' : 'pembelajaran',
    namaKegiatan: act.nama, penyelenggara: act.penyelenggara || brand.appName,
    tanggalText: formatRentangTanggal(act.mulai, act.selesai), kota: st.kota, tanggalTerbit: formatTanggalIndonesia(todayWib()),
    penandatangan: st.penandatangan, jabatan: st.jabatan, namaAplikasi: brand.appName, lokasi: act.lokasi,
    sasaran: st.sasaran, materi: parseCertMateri(st.materi),
    logoDataUrl: usable(act.logo) ? act.logo : (usable(brand.appLogo) ? brand.appLogo : null),
  });
}

// Daftar kartu (kegiatan + pembelajaran yang disetujui).
app.get('/api/certificates/activities', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const pool = await getPool(); await ensureCertificateSchema(pool);
    const [ev] = await pool.query(
      `SELECT proposal_id_string AS id, nama_kegiatan AS nama, DATE_FORMAT(tanggal_kegiatan, '%Y-%m-%d') AS mulai,
              DATE_FORMAT(tanggal_berakhir_kegiatan, '%Y-%m-%d') AS selesai, mitra_id_string
         FROM training_proposals WHERE status='disetujui'`);
    const [tq] = await pool.query(
      `SELECT program_id_string AS id, nama_program AS nama, DATE_FORMAT(tanggal_mulai, '%Y-%m-%d') AS mulai,
              DATE_FORMAT(tanggal_selesai, '%Y-%m-%d') AS selesai, mitra_id_string
         FROM tpq_programs WHERE status='disetujui'`);
    const [orgs] = await pool.query("SELECT user_id_string, organization_name, name FROM users WHERE role='mitra'");
    const orgMap = new Map<string, string>((orgs as any[]).map(o => [String(o.user_id_string), String(o.organization_name || o.name || '')]));
    const [pc] = await pool.query("SELECT event_id_string AS id, COUNT(*) AS n FROM participants WHERE status_kehadiran <> 'batal' GROUP BY event_id_string");
    const [tc] = await pool.query('SELECT program_id_string AS id, COUNT(*) AS n FROM tpq_registrations GROUP BY program_id_string');
    const [cs] = await pool.query("SELECT kind, activity_id_string AS id, SUM(status='terkirim') AS sent, SUM(status='gagal') AS failed, SUM(status='antrean') AS queued FROM certificates GROUP BY kind, activity_id_string");
    const pMap = new Map<string, number>((pc as any[]).map(r => [`event:${r.id}`, Number(r.n)]));
    for (const r of tc as any[]) pMap.set(`tpq:${r.id}`, Number(r.n));
    const cMap = new Map<string, any>((cs as any[]).map(r => [`${r.kind}:${r.id}`, r]));
    const today = todayWib();
    const toCard = (kind: CertKind) => (r: any) => {
      const mulai = String(r.mulai ?? ''); const selesai = String(r.selesai || r.mulai || '');
      const c = cMap.get(`${kind}:${r.id}`);
      return {
        kind, id: String(r.id), nama: String(r.nama ?? ''), penyelenggara: orgMap.get(String(r.mitra_id_string ?? '')) ?? '',
        tanggalMulai: mulai, tanggalSelesai: selesai, selesai: !!selesai && selesai < today,
        jumlahPeserta: pMap.get(`${kind}:${r.id}`) ?? 0,
        terkirim: Number(c?.sent ?? 0), gagal: Number(c?.failed ?? 0), antrean: Number(c?.queued ?? 0),
      };
    };
    const activities = [...(ev as any[]).map(toCard('event')), ...(tq as any[]).map(toCard('tpq'))]
      .sort((a, b) => Number(b.selesai) - Number(a.selesai) || (b.tanggalSelesai || '').localeCompare(a.tanggalSelesai || ''));
    return res.json({ activities, hariIni: today });
  } catch (e) { console.error('[Sertifikat activities]', e); return res.status(500).json({ error: 'Gagal memuat daftar kegiatan dan pembelajaran.' }); }
});

// Detail satu kartu: pengaturan + peserta yang sudah disortir.
app.get('/api/certificates/:kind/:id', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const kind = parseCertKind(req.params.kind); if (!kind) return res.status(400).json({ error: 'Jenis tidak valid.' });
    const pool = await getPool(); await ensureCertificateSchema(pool);
    const act = await loadCertActivity(pool, kind, String(req.params.id));
    if (!act) return res.status(404).json({ error: 'Data tidak ditemukan.' });
    // Antrean yang macet (server sempat restart) dibuka kembali sebagai "gagal" supaya bisa dikirim ulang.
    if (!certSending.has(certKey(kind, act.id))) {
      await pool.query("UPDATE certificates SET status='gagal', error_message='Pengiriman terhenti sebelum selesai. Silakan kirim ulang.' WHERE kind=? AND activity_id_string=? AND status='antrean' AND updated_at < (NOW() - INTERVAL 10 MINUTE)", [kind, act.id]);
    }
    const settings = await loadCertSettings(pool, kind, act.id);
    const participants = await buildCertParticipants(pool, act, settings);
    return res.json({
      activity: { kind: act.kind, id: act.id, nama: act.nama, penyelenggara: act.penyelenggara, tanggalMulai: act.mulai, tanggalSelesai: act.selesai, selesai: act.selesaiBerlangsung, disetujui: act.status === 'disetujui' },
      settings, participants, sedangMengirim: certSending.has(certKey(kind, act.id)),
      punyaAbsensi: kind === 'event',
    });
  } catch (e) { console.error('[Sertifikat detail]', e); return res.status(500).json({ error: 'Gagal memuat data sertifikasi.' }); }
});

const cleanText = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

async function saveCertSettings(pool: any, kind: CertKind, id: string, body: any) {
  const penandatangan = cleanText(body?.penandatangan, 150), jabatan = cleanText(body?.jabatan, 150), kota = cleanText(body?.kota, 100);
  const flag = (v: unknown, d: boolean) => (v === undefined ? d : v ? 1 : 0);
  const cur = await loadCertSettings(pool, kind, id);
  const sasaran = body?.sasaran === undefined ? cur.sasaran : cleanText(body.sasaran, 255);
  const materi = body?.materi === undefined ? cur.materi
    : String(body.materi ?? '').split(/\r?\n/).map((l: string) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, 3000);
  await pool.query(
    `INSERT INTO certificate_settings (kind, activity_id_string, penandatangan, jabatan, kota, sasaran, materi, require_hadir, require_postest, require_evaluasi)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE penandatangan=VALUES(penandatangan), jabatan=VALUES(jabatan), kota=VALUES(kota), sasaran=VALUES(sasaran), materi=VALUES(materi),
       require_hadir=VALUES(require_hadir), require_postest=VALUES(require_postest), require_evaluasi=VALUES(require_evaluasi)`,
    [kind, id, penandatangan, jabatan, kota, sasaran, materi, flag(body?.requireHadir, cur.requireHadir), kind === 'event' ? flag(body?.requirePostest, cur.requirePostest) : 0, kind === 'event' ? flag(body?.requireEvaluasi, cur.requireEvaluasi) : 0]);
  return loadCertSettings(pool, kind, id);
}

app.put('/api/certificates/:kind/:id/settings', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const kind = parseCertKind(req.params.kind); if (!kind) return res.status(400).json({ error: 'Jenis tidak valid.' });
    const pool = await getPool(); await ensureCertificateSchema(pool);
    const act = await loadCertActivity(pool, kind, String(req.params.id));
    if (!act) return res.status(404).json({ error: 'Data tidak ditemukan.' });
    return res.json({ settings: await saveCertSettings(pool, kind, act.id, req.body) });
  } catch (e) { console.error('[Sertifikat settings]', e); return res.status(500).json({ error: 'Gagal menyimpan pengaturan sertifikat.' }); }
});

// Pratinjau PDF (nama contoh) dengan pengaturan yang tersimpan.
app.get('/api/certificates/:kind/:id/preview', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const kind = parseCertKind(req.params.kind); if (!kind) return res.status(400).json({ error: 'Jenis tidak valid.' });
    const pool = await getPool(); await ensureCertificateSchema(pool);
    const act = await loadCertActivity(pool, kind, String(req.params.id));
    if (!act) return res.status(404).json({ error: 'Data tidak ditemukan.' });
    const settings = await loadCertSettings(pool, kind, act.id);
    const nama = cleanText(req.query.nama, 80) || 'Nama Peserta';
    const pdf = await certPdfFor(pool, act, settings, nama, certNomor(kind, 0));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="pratinjau-sertifikat.pdf"');
    return res.send(pdf);
  } catch (e) { console.error('[Sertifikat preview]', e); return res.status(500).json({ error: 'Gagal membuat pratinjau sertifikat.' }); }
});

// Kirim sertifikat. Server menyortir ulang peserta sendiri; daftar dari browser hanya mempersempit pilihan.
app.post('/api/certificates/:kind/:id/send', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const kind = parseCertKind(req.params.kind); if (!kind) return res.status(400).json({ error: 'Jenis tidak valid.' });
    const pool = await getPool(); await ensureCertificateSchema(pool);
    const act = await loadCertActivity(pool, kind, String(req.params.id));
    if (!act) return res.status(404).json({ error: 'Data tidak ditemukan.' });
    if (act.status !== 'disetujui') return res.status(409).json({ error: 'Sertifikat hanya dapat dikirim untuk yang sudah disetujui.' });
    if (!act.selesaiBerlangsung) return res.status(409).json({ error: `Belum selesai. Sertifikat baru dapat dikirim setelah ${kind === 'event' ? 'kegiatan' : 'pembelajaran'} berakhir${act.selesai ? ` (${formatTanggalIndonesia(act.selesai)})` : ''}.` });
    const key = certKey(kind, act.id);
    if (certSending.has(key)) return res.status(409).json({ error: 'Pengiriman untuk kartu ini masih berjalan. Tunggu sampai selesai.' });

    // Pengaturan dari form ikut disimpan sekalian, lalu dipakai untuk penyortiran & isi sertifikat.
    const settings = req.body?.settings ? await saveCertSettings(pool, kind, act.id, req.body.settings) : await loadCertSettings(pool, kind, act.id);
    if (!settings.penandatangan) return res.status(400).json({ error: 'Nama penandatangan wajib diisi sebelum mengirim sertifikat.' });

    const all = await buildCertParticipants(pool, act, settings);
    const only = Array.isArray(req.body?.participantIds) ? new Set<string>(req.body.participantIds.map(String)) : null;
    const ulang = req.body?.ulang === true; // izinkan kirim ulang yang sudah "terkirim"
    const chosen = all.filter(p => p.eligible && (!only || only.has(p.id)));
    const targets = chosen.filter(p => p.certificate?.status !== 'antrean' && (ulang || p.certificate?.status !== 'terkirim'));
    if (!targets.length) {
      return res.status(400).json({ error: chosen.length ? 'Semua peserta yang dipilih sudah menerima sertifikat.' : 'Tidak ada peserta yang memenuhi syarat untuk dikirimi sertifikat.' });
    }

    // Siapkan baris + nomor sertifikat (nomor tetap sama kalau dikirim ulang).
    const jobs: { pid: string; nama: string; email: string; nomor: string }[] = [];
    for (const p of targets) {
      await pool.query(
        `INSERT INTO certificates (kind, activity_id_string, participant_id_string, nama, email, status) VALUES (?,?,?,?,?, 'antrean')
         ON DUPLICATE KEY UPDATE nama=VALUES(nama), email=VALUES(email), status='antrean', error_message=NULL`,
        [kind, act.id, p.id, p.nama, p.email]);
      const [r] = await pool.query('SELECT id, nomor FROM certificates WHERE kind=? AND activity_id_string=? AND participant_id_string=? LIMIT 1', [kind, act.id, p.id]);
      const row = (r as any[])[0];
      let nomor = String(row.nomor || '');
      if (!nomor) { nomor = certNomor(kind, Number(row.id)); await pool.query('UPDATE certificates SET nomor=? WHERE id=?', [nomor, row.id]); }
      jobs.push({ pid: p.id, nama: p.nama, email: p.email, nomor });
    }

    certSending.add(key);
    void addSystemLog(user.name, user.role, 'Kirim Sertifikat', 'Sertifikasi', `Mengirim ${jobs.length} sertifikat untuk ${kind === 'event' ? 'kegiatan' : 'pembelajaran'} "${act.nama}".`, 'info');
    res.json({ success: true, antrean: jobs.length, dilewati: chosen.length - targets.length });

    // Latar belakang: satu per satu dengan jeda agar aman dari batas kirim Gmail.
    let ok = 0, gagal = 0;
    try {
      for (const j of jobs) {
        try {
          const pdf = await certPdfFor(pool, act, settings, j.nama, j.nomor);
          await sendCertificateEmail({ to: j.email, nama: j.nama, namaKegiatan: act.nama, jenis: kind === 'event' ? 'kegiatan' : 'pembelajaran', nomor: j.nomor, pdf });
          await pool.query("UPDATE certificates SET status='terkirim', error_message=NULL, sent_at=CURRENT_TIMESTAMP WHERE kind=? AND activity_id_string=? AND participant_id_string=?", [kind, act.id, j.pid]);
          ok++;
        } catch (mailErr) {
          gagal++;
          console.error('[Sertifikat] Gagal kirim ke', j.email, mailErr);
          const msg = (mailErr instanceof Error ? mailErr.message : String(mailErr)).slice(0, 480);
          await pool.query("UPDATE certificates SET status='gagal', error_message=? WHERE kind=? AND activity_id_string=? AND participant_id_string=?", [msg, kind, act.id, j.pid]).catch(() => {});
        }
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
    } finally {
      certSending.delete(key);
      void addSystemLog(user.name, user.role, 'Selesai Kirim Sertifikat', 'Sertifikasi', `"${act.nama}": ${ok} terkirim, ${gagal} gagal.`, gagal ? 'warning' : 'success');
    }
  } catch (e) {
    console.error('[Sertifikat send]', e);
    if (!res.headersSent) res.status(500).json({ error: 'Gagal memproses pengiriman sertifikat.' });
  }
});

// ---- Kosakata Isyarat Keislaman (publik dibaca, hanya Super Admin yang mengelola) ----
app.get('/api/kosakata-isyarat', async (_req, res) => {
  try {
    const pool = await getPool();
    const [rows] = await pool.query('SELECT * FROM kosakata_isyarat ORDER BY urutan ASC, kata ASC');
    return res.json({ kosakata: (rows as any[]).map(r => ({
      id: r.kata_id_string,
      kata: r.kata,
      kategori: r.kategori ?? '',
      deskripsi: r.deskripsi ?? '',
      videoUrl: r.video_url ?? '',
      gambarUrl: r.gambar_url ?? '',
    })) });
  } catch (e) { console.error('[Kosakata GET]', e); return res.status(500).json({ error: 'Gagal mengambil kosakata isyarat.' }); }
});

// Validasi bersama untuk tambah & ubah kosakata.
function parseKosakataBody(b: any): { error?: string; value?: { kata: string; kategori: string | null; deskripsi: string | null; videoUrl: string; gambarUrl: string } } {
  const kata = String(b?.kata ?? '').trim();
  if (!kata) return { error: 'Kata wajib diisi.' };
  const videoUrl = String(b?.videoUrl ?? '').trim();
  if (videoUrl && !/^https?:\/\//i.test(videoUrl)) return { error: 'Tautan video harus diawali http:// atau https://' };
  // Gambar: tautan http(s) atau gambar kecil hasil unggahan (data URL). Format lain ditolak.
  const gambarUrl = String(b?.gambarUrl ?? '').trim();
  if (gambarUrl && !/^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/i.test(gambarUrl)) return { error: 'Gambar tidak valid. Gunakan file gambar atau tautan http(s).' };
  if (gambarUrl.length > 1_500_000) return { error: 'Ukuran gambar terlalu besar.' };
  return { value: { kata, kategori: String(b?.kategori ?? '').trim() || null, deskripsi: String(b?.deskripsi ?? '').trim() || null, videoUrl, gambarUrl } };
}

app.post('/api/kosakata-isyarat', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const parsed = parseKosakataBody(req.body);
    if (parsed.error || !parsed.value) return res.status(400).json({ error: parsed.error });
    const v = parsed.value;
    const pool = await getPool();
    const id = `kata_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    // Kosakata baru otomatis tampil paling akhir; Super Admin dapat memindahkannya.
    const [maxRows] = await pool.query('SELECT COALESCE(MAX(urutan), 0) AS maks FROM kosakata_isyarat');
    const urutan = Number((maxRows as any[])[0]?.maks || 0) + 1;
    await pool.query('INSERT INTO kosakata_isyarat (kata_id_string, kata, kategori, deskripsi, video_url, gambar_url, urutan) VALUES (?,?,?,?,?,?,?)',
      [id, v.kata, v.kategori, v.deskripsi, v.videoUrl || null, v.gambarUrl || null, urutan]);
    return res.status(201).json({ success: true, id });
  } catch (e) { console.error('[Kosakata POST]', e); return res.status(500).json({ error: 'Gagal menyimpan kosakata.' }); }
});

// Atur urutan tampil: hanya Super Admin. Body: { ids: [...] } = urutan baru untuk kosakata dalam satu kategori.
// Posisi (slot urutan) yang sudah dipakai kategori itu dibagikan ulang, sehingga kategori lain tidak terganggu.
app.put('/api/kosakata-isyarat/reorder', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids.map((x: unknown) => String(x)) : [];
    if (ids.length < 2 || new Set(ids).size !== ids.length) return res.status(400).json({ error: 'Daftar urutan tidak valid.' });
    const pool = await getPool();
    const [rows] = await pool.query(
      `SELECT kata_id_string AS id, urutan FROM kosakata_isyarat WHERE kata_id_string IN (${ids.map(() => '?').join(',')})`,
      ids
    );
    if ((rows as any[]).length !== ids.length) return res.status(404).json({ error: 'Sebagian kosakata tidak ditemukan.' });
    const slots = (rows as any[]).map((r) => Number(r.urutan)).sort((a, b) => a - b);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (let i = 0; i < ids.length; i++) {
        await conn.query('UPDATE kosakata_isyarat SET urutan = ? WHERE kata_id_string = ?', [slots[i], ids[i]]);
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return res.json({ success: true });
  } catch (e) { console.error('[Kosakata REORDER]', e); return res.status(500).json({ error: 'Gagal menyimpan urutan kosakata.' }); }
});

app.put('/api/kosakata-isyarat/:id', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const parsed = parseKosakataBody(req.body);
    if (parsed.error || !parsed.value) return res.status(400).json({ error: parsed.error });
    const v = parsed.value;
    const pool = await getPool();
    const [result] = await pool.query(
      'UPDATE kosakata_isyarat SET kata=?, kategori=?, deskripsi=?, video_url=?, gambar_url=? WHERE kata_id_string=?',
      [v.kata, v.kategori, v.deskripsi, v.videoUrl || null, v.gambarUrl || null, String(req.params.id)]
    );
    if (!(result as any).affectedRows) return res.status(404).json({ error: 'Kosakata tidak ditemukan.' });
    return res.json({ success: true });
  } catch (e) { console.error('[Kosakata PUT]', e); return res.status(500).json({ error: 'Gagal memperbarui kosakata.' }); }
});

app.delete('/api/kosakata-isyarat/:id', async (req, res) => {
  try {
    const user = await requireSuperadminOnly(req, res); if (!user) return;
    const pool = await getPool();
    await pool.query('DELETE FROM kosakata_isyarat WHERE kata_id_string=?', [String(req.params.id)]);
    return res.json({ success: true });
  } catch (e) { console.error('[Kosakata DELETE]', e); return res.status(500).json({ error: 'Gagal menghapus kosakata.' }); }
});

// ======================== PENDAFTARAN MITRA (publik) ========================
// Tahap 1: calon Mitra mengunduh template formulir (DOCX/PDF), mengisinya, lalu mengunggah kembali.
//  - Template diambil dari folder backend/assets/mitra-form (file terbaru yang berformat .docx / .pdf).
//    Saat fitur Super Admin dibuat nanti, cukup simpan template baru ke folder yang sama / pindahkan ke tabel.
//  - Pengajuan disimpan di tabel mitra_registrations dengan status awal 'menunggu_verifikasi'.
//    Persetujuan/penolakan oleh Super Admin belum dikerjakan pada tahap ini.
// Lokasi formulir dibuat relatif terhadap file server yang sedang dijalankan,
// bukan hanya process.cwd(), karena cwd dapat berbeda antara lokal, Docker, dan VPS.
const MITRA_FORM_FILENAME = 'Formulir_Pendaftaran_Mitra_Eventdisability.docx';
const MITRA_SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));

const MITRA_FORM_CANDIDATES = [
  path.resolve(MITRA_SERVER_DIR, 'assets/mitra-form'),
  path.resolve(MITRA_SERVER_DIR, '../assets/mitra-form'),
  path.resolve(process.cwd(), 'assets/mitra-form'),
  path.resolve(process.cwd(), 'backend/assets/mitra-form'),
];

function directoryContainsMitraTemplate(dir: string): boolean {
  try {
    return fs.existsSync(dir) && fs.readdirSync(dir).some((name) => {
      if (name.startsWith('~$') || name.startsWith('.')) return false;
      return ['.docx', '.pdf'].includes(path.extname(name).toLowerCase());
    });
  } catch {
    return false;
  }
}

const MITRA_FORM_DIR =
  MITRA_FORM_CANDIDATES.find(directoryContainsMitraTemplate) ??
  MITRA_FORM_CANDIDATES[0];

console.log('[MITRA FORM] Runtime directory:', MITRA_SERVER_DIR);
console.log('[MITRA FORM] Working directory:', process.cwd());
console.log('[MITRA FORM] Checked directories:', MITRA_FORM_CANDIDATES);
console.log('[MITRA FORM] Selected directory:', MITRA_FORM_DIR);
console.log('[MITRA FORM] Directory exists:', fs.existsSync(MITRA_FORM_DIR));

const MITRA_UPLOAD_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const MITRA_ALLOWED_EXT = ['pdf', 'docx'] as const; // format template yang boleh diunduh
const MITRA_UPLOAD_ALLOWED_EXT = ['pdf'] as const; // dokumen pengajuan wajib PDF agar dapat dipratinjau
const MITRA_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const MITRA_STATUS_LABEL: Record<string, string> = {
  menunggu_verifikasi: 'Menunggu Verifikasi',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
};

async function ensureMitraRegistrationTables() {
  const pool = await getPool();
  await pool.query(`CREATE TABLE IF NOT EXISTS mitra_registrations (
    id VARCHAR(36) NOT NULL,
    reference_code VARCHAR(20) NOT NULL,
    organization_name VARCHAR(200) NOT NULL,
    contact_email VARCHAR(160) NOT NULL,
    contact_phone VARCHAR(40) DEFAULT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_mime VARCHAR(120) NOT NULL,
    file_size INT UNSIGNED NOT NULL,
    file_data LONGBLOB NOT NULL,
    statement_accepted TINYINT(1) NOT NULL DEFAULT 0,
    status ENUM('menunggu_verifikasi','sedang_ditinjau','disetujui','ditolak') NOT NULL DEFAULT 'menunggu_verifikasi',
    admin_note TEXT DEFAULT NULL,
    verified_by VARCHAR(100) DEFAULT NULL,
    verified_at TIMESTAMP NULL DEFAULT NULL,
    device_id VARCHAR(64) DEFAULT NULL,
    ip_hash CHAR(64) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_mitra_reg_reference (reference_code),
    KEY idx_mitra_reg_status_created (status, created_at),
    KEY idx_mitra_reg_email (contact_email),
    KEY idx_mitra_reg_device_created (device_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  // Upgrade aman untuk instalasi tahap pertama tanpa menghapus data pengajuan.
  await pool.query("ALTER TABLE mitra_registrations MODIFY COLUMN status ENUM('menunggu_verifikasi','sedang_ditinjau','disetujui','ditolak') NOT NULL DEFAULT 'menunggu_verifikasi'");
  // Alamat pemohon (provinsi, kota/kabupaten, alamat lengkap) agar data mitra langsung lengkap saat disetujui.
  await ensureColumn(pool, 'mitra_registrations', 'province', 'VARCHAR(100) NULL');
  await ensureColumn(pool, 'mitra_registrations', 'city', 'VARCHAR(100) NULL');
  await ensureColumn(pool, 'mitra_registrations', 'address', 'TEXT NULL');
}

/** Template aktif = file .docx/.pdf terbaru di folder template. */
async function findMitraFormTemplate() {
  const fsPromises = await import('node:fs/promises');
  let names: string[] = [];
  try {
    names = await fsPromises.readdir(MITRA_FORM_DIR);
  } catch (error) {
    console.error('[Mitra Form Template] Tidak dapat membaca folder:', {
      directory: MITRA_FORM_DIR,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
  const candidates: Array<{ fileName: string; fullPath: string; ext: string; size: number; mtime: Date }> = [];
  for (const fileName of names) {
    if (fileName.startsWith('~$') || fileName.startsWith('.')) continue; // file sementara Word
    const ext = path.extname(fileName).slice(1).toLowerCase();
    if (!(MITRA_ALLOWED_EXT as readonly string[]).includes(ext)) continue;
    const fullPath = path.join(MITRA_FORM_DIR, fileName);
    const stat = await fsPromises.stat(fullPath);
    if (stat.isFile()) candidates.push({ fileName, fullPath, ext, size: stat.size, mtime: stat.mtime });
  }
  candidates.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
  return candidates[0] ?? null;
}

// Publik: info template formulir (nama file, format, ukuran, tanggal pembaruan).
app.get('/api/public/mitra/form-template', async (_req, res) => {
  try {
    const tpl = await findMitraFormTemplate();
    if (!tpl) return res.status(404).json({ error: 'Formulir pendaftaran Mitra belum tersedia. Silakan hubungi admin.' });
    return res.json({
      template: {
        fileName: tpl.fileName,
        format: tpl.ext.toUpperCase(),
        sizeBytes: tpl.size,
        updatedAt: tpl.mtime.toISOString(),
        downloadUrl: '/api/public/mitra/form-template/download',
      },
    });
  } catch (error) {
    console.error('[Mitra Form Template GET]', error);
    return res.status(500).json({ error: 'Gagal memuat informasi formulir.' });
  }
});

// Publik: unduh template formulir.
app.get('/api/public/mitra/form-template/download', async (_req, res) => {
  try {
    const tpl = await findMitraFormTemplate();
    if (!tpl) return res.status(404).json({ error: 'Formulir pendaftaran Mitra belum tersedia.' });
    res.setHeader('Content-Type', MITRA_MIME[tpl.ext]);
    res.setHeader('Content-Disposition', `attachment; filename="${tpl.fileName.replace(/[^\w.\- ]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(tpl.fileName)}`);
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(tpl.fullPath);
  } catch (error) {
    console.error('[Mitra Form Template Download]', error);
    return res.status(500).json({ error: 'Gagal mengunduh formulir.' });
  }
});

const mitraRegRateMap = new Map<string, number[]>();
function isMitraRegRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  if (mitraRegRateMap.size > 5000) mitraRegRateMap.clear();
  const recent = (mitraRegRateMap.get(ip) || []).filter((t) => now - t < windowMs);
  if (recent.length >= 5) { mitraRegRateMap.set(ip, recent); return true; }
  recent.push(now);
  mitraRegRateMap.set(ip, recent);
  return false;
}

// Publik: kirim pengajuan Mitra (dokumen formulir yang sudah diisi, dikirim sebagai data URL / base64).
app.post('/api/public/mitra/registrations', async (req, res) => {
  try {
    const body = req.body ?? {};
    const organizationName = String(body.organizationName ?? '').trim().slice(0, 200);
    const email = String(body.email ?? '').trim().toLowerCase().slice(0, 160);
    const phone = String(body.phone ?? '').trim().slice(0, 40);
    const province = String(body.province ?? '').trim().slice(0, 100);
    const city = String(body.city ?? '').trim().slice(0, 100);
    const address = String(body.address ?? '').trim().slice(0, 500);
    const fileName = String(body.fileName ?? '').trim().replace(/[\\/]/g, '_').slice(0, 255);

    if (!province || !city || address.length < 10) {
      return res.status(400).json({ error: 'Provinsi, kota/kabupaten, dan alamat lengkap wajib diisi.' });
    }
    if (!organizationName || !email || !fileName || !body.fileData) {
      return res.status(400).json({ error: 'Nama lembaga/pemohon, email, dan dokumen formulir wajib diisi.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Format email tidak valid.' });
    }
    if (phone && !/^[0-9+\-\s()]{6,40}$/.test(phone)) {
      return res.status(400).json({ error: 'Format nomor WhatsApp tidak valid.' });
    }
    if (body.statementAccepted !== true) {
      return res.status(400).json({ error: 'Anda harus menyetujui pernyataan kebenaran data.' });
    }

    const ext = path.extname(fileName).slice(1).toLowerCase();
    if (!(MITRA_UPLOAD_ALLOWED_EXT as readonly string[]).includes(ext)) {
      return res.status(400).json({ error: 'Format file tidak didukung. Unggah dokumen dalam format PDF saja.' });
    }
    const base64 = String(body.fileData).replace(/^data:[^;]*;base64,/, '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
      return res.status(400).json({ error: 'Data file tidak valid.' });
    }
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length === 0) return res.status(400).json({ error: 'File kosong. Pilih dokumen yang sudah diisi.' });
    if (buffer.length > MITRA_UPLOAD_MAX_BYTES) {
      return res.status(413).json({ error: 'Ukuran file melebihi batas maksimal 5 MB.' });
    }
    // Pastikan isi file sesuai ekstensinya (bukan sekadar mengganti nama file).
    const isPdf = buffer.subarray(0, 5).toString('latin1') === '%PDF-';
    if (!isPdf) {
      return res.status(400).json({ error: 'Isi file tidak sesuai dengan format PDF. Unggah dokumen PDF yang asli.' });
    }

    // Bot: kolom jebakan terisi atau dikirim terlalu cepat -> pura-pura sukses tanpa menyimpan.
    const startedAt = Number(body.formStartedAt);
    if (String(body.website ?? '').trim() !== '' || (Number.isFinite(startedAt) && startedAt > 0 && Date.now() - startedAt < 2000)) {
      return res.status(201).json({
        success: true,
        registration: { referenceCode: 'MTR-' + crypto.randomInt(100000, 1000000), status: 'menunggu_verifikasi', statusLabel: MITRA_STATUS_LABEL.menunggu_verifikasi, submittedAt: new Date().toISOString(), fileName },
      });
    }

    const deviceId = String(body.deviceId ?? '').trim();
    if (!/^[A-Za-z0-9-]{16,64}$/.test(deviceId)) {
      return res.status(400).json({ error: 'Perangkat tidak dikenali. Muat ulang halaman lalu coba lagi.' });
    }
    const ip = String(req.ip || 'unknown');
    if (isMitraRegRateLimited(ip)) {
      return res.status(429).json({ error: 'Terlalu banyak pengajuan dalam waktu singkat. Silakan coba lagi beberapa menit lagi.' });
    }

    await ensureMitraRegistrationTables();
    const pool = await getPool();

    const [existingUser] = await pool.query('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1', [email]);
    if ((existingUser as any[]).length) {
      return res.status(409).json({ error: 'Email ini sudah terdaftar sebagai akun. Silakan masuk, atau gunakan email lain.' });
    }
    const [pending] = await pool.query(
      "SELECT reference_code FROM mitra_registrations WHERE contact_email = ? AND status IN ('menunggu_verifikasi','sedang_ditinjau') LIMIT 1", [email]);
    if ((pending as any[]).length) {
      return res.status(409).json({ error: `Pengajuan dengan email ini sedang menunggu verifikasi (kode ${(pending as any[])[0].reference_code}). Mohon tunggu hasilnya.` });
    }
    const ipHash = sha256(ip);

    const id = crypto.randomUUID();
    let referenceCode = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = 'MTR-' + crypto.randomInt(100000, 1000000);
      const [exists] = await pool.query('SELECT id FROM mitra_registrations WHERE reference_code = ? LIMIT 1', [candidate]);
      if (!(exists as any[]).length) { referenceCode = candidate; break; }
    }
    if (!referenceCode) return res.status(500).json({ error: 'Gagal membuat kode pengajuan. Silakan coba lagi.' });

    await pool.query(
      `INSERT INTO mitra_registrations
         (id, reference_code, organization_name, contact_email, contact_phone, province, city, address, file_name, file_mime, file_size, file_data, statement_accepted, device_id, ip_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, referenceCode, organizationName, email, phone || null, province, city, address, fileName, MITRA_MIME[ext], buffer.length, buffer, deviceId, ipHash]
    );
    return res.status(201).json({
      success: true,
      registration: {
        referenceCode,
        status: 'menunggu_verifikasi',
        statusLabel: MITRA_STATUS_LABEL.menunggu_verifikasi,
        submittedAt: new Date().toISOString(),
        fileName,
      },
    });
  } catch (error) {
    console.error('[Mitra Registration POST]', error);
    return res.status(500).json({ error: 'Gagal mengirim pengajuan. Silakan coba lagi beberapa saat lagi.' });
  }
});


// ======================== PERSETUJUAN PENGAJUAN MITRA ========================
// Menggunakan menu Persetujuan Pengajuan yang sama; seluruh akses dibatasi Super Admin.
app.get('/api/admin/mitra/registrations', async (req, res) => {
  try {
    const admin = await requireSuperadminOnly(req, res); if (!admin) return;
    await ensureMitraRegistrationTables();
    const pool = await getPool();
    const [rows] = await pool.query(
      `SELECT id, reference_code AS referenceCode, organization_name AS organizationName,
              contact_email AS email, contact_phone AS phone, province, city, address, file_name AS fileName,
              file_mime AS fileMime, file_size AS fileSize, status, admin_note AS adminNote,
              verified_by AS verifiedBy, verified_at AS verifiedAt, created_at AS createdAt,
              updated_at AS updatedAt
         FROM mitra_registrations ORDER BY created_at DESC`
    );
    return res.json({ registrations: rows });
  } catch (error) {
    console.error('[Mitra Approval LIST]', error);
    return res.status(500).json({ error: 'Gagal memuat pengajuan Mitra.' });
  }
});

app.get('/api/admin/mitra/registrations/:id/document', async (req, res) => {
  try {
    const admin = await requireSuperadminOnly(req, res); if (!admin) return;
    const pool = await getPool();
    const [rows] = await pool.query(
      'SELECT file_name, file_mime, file_data FROM mitra_registrations WHERE id=? LIMIT 1',
      [String(req.params.id)]
    );
    const row = (rows as any[])[0];
    if (!row) return res.status(404).json({ error: 'Dokumen pengajuan tidak ditemukan.' });
    const safeName = String(row.file_name || 'dokumen').replace(/[\r\n"\\]/g, '_');
    res.setHeader('Content-Type', row.file_mime);
    res.setHeader('Content-Disposition', `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(row.file_data);
  } catch (error) {
    console.error('[Mitra Approval DOCUMENT]', error);
    return res.status(500).json({ error: 'Gagal membuka dokumen pengajuan.' });
  }
});

app.post('/api/admin/mitra/registrations/:id/decision', async (req, res) => {
  try {
    const admin = await requireSuperadminOnly(req, res); if (!admin) return;
    const decision = String(req.body?.decision || '');
    const reason = String(req.body?.reason || '').trim().slice(0, 3000);
    if (decision !== 'approve' && decision !== 'reject' && decision !== 'review') return res.status(400).json({ error: 'Keputusan tidak valid.' });
    if (decision === 'reject' && !reason) return res.status(400).json({ error: 'Alasan penolakan wajib diisi.' });
    const pool = await getPool();
    const [rows] = await pool.query('SELECT * FROM mitra_registrations WHERE id=? LIMIT 1', [String(req.params.id)]);
    const row = (rows as any[])[0];
    if (!row) return res.status(404).json({ error: 'Pengajuan Mitra tidak ditemukan.' });
    if (['disetujui', 'ditolak'].includes(row.status)) return res.status(409).json({ error: 'Pengajuan ini sudah memiliki keputusan final.' });
    if (decision === 'review') {
      await pool.query("UPDATE mitra_registrations SET status='sedang_ditinjau', verified_by=?, verified_at=NOW() WHERE id=?", [admin.name || admin.email || admin.id, row.id]);
      await addSystemLog(admin.name || 'Super Admin', 'superadmin', 'Meninjau Pengajuan Mitra', 'mitra', `Pengajuan ${row.reference_code} ditandai Sedang Ditinjau.`, 'info', { userId: admin.id });
      return res.json({ success: true, status: 'sedang_ditinjau' });
    }

    let activatedUser = false;
    if (decision === 'approve') {
      const [existing] = await pool.query('SELECT user_id_string, role FROM users WHERE LOWER(email)=? LIMIT 1', [String(row.contact_email).toLowerCase()]);
      if ((existing as any[]).length && (existing as any[])[0].role !== 'mitra') {
        return res.status(409).json({ error: 'Email sudah digunakan oleh akun dengan peran lain. Periksa data akun sebelum menyetujui pengajuan.' });
      }
      if (!(existing as any[]).length) {
        const userId = `usr_mitra_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const initialHash = await bcrypt.hash('password123', 12);
        await pool.query(
          `INSERT INTO users (user_id_string,name,email,password,role,phone,organization_name,province,city,address)
           VALUES (?,?,?,?,?,?,?,?,?,?)`,
          [userId, row.organization_name, row.contact_email, initialHash, 'mitra', row.contact_phone || null, row.organization_name, row.province || null, row.city || null, row.address || null]
        );
        await ensureMitraCommunity(userId);
        activatedUser = true;
      } else {
        await ensureMitraCommunity(String((existing as any[])[0].user_id_string));
      }
    }
    const newStatus = decision === 'approve' ? 'disetujui' : 'ditolak';
    await pool.query(
      'UPDATE mitra_registrations SET status=?, admin_note=?, verified_by=?, verified_at=NOW() WHERE id=?',
      [newStatus, decision === 'reject' ? reason : null, admin.name || admin.email || admin.id, row.id]
    );
    await addSystemLog(
      admin.name || 'Super Admin', 'superadmin',
      decision === 'approve' ? 'Menyetujui Pengajuan Mitra' : 'Menolak Pengajuan Mitra',
      'mitra',
      `Pengajuan ${row.reference_code} ${newStatus}.${decision === 'reject' ? ` Alasan: ${reason}` : ''}${activatedUser ? ' Akun Mitra dan profil komunitas dibuat melalui struktur akun yang tersedia.' : ''}`,
      decision === 'approve' ? 'success' : 'warning',
      { userId: admin.id }
    );
    let emailSent = false;
    try {
      await sendMitraDecisionEmail({
        to: row.contact_email, nama: row.organization_name, referenceCode: row.reference_code,
        approved: decision === 'approve', alasanPenolakan: reason,
      });
      emailSent = true;
    } catch (emailError) {
      console.error('[Mitra Approval EMAIL]', emailError);
    }
    return res.json({ success: true, status: newStatus, emailSent, activatedUser });
  } catch (error) {
    console.error('[Mitra Approval DECISION]', error);
    return res.status(500).json({ error: 'Gagal memproses keputusan pengajuan Mitra.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const frontendRoot = path.resolve(process.cwd(), '../frontend');
    const vite = await createViteServer({
      root: frontendRoot,
      configFile: path.join(frontendRoot, 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), '../frontend/dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', async () => {
    console.log(`Server running on http://localhost:${PORT}`);
    try {
      await getDbPool();
      await ensureArticleTables(); // dijalankan lebih dulu & terpisah: kolom cover_image harus selalu ada
    } catch (err) {
      console.error('[MySQL] ensureArticleTables gagal:', err);
    }
    try {
      await getDbPool();
      await syncAllMitraCommunities();
      await ensureInitialPasswords();
      await ensurePasswordResetTable();
      await ensureRevisionSchema();
      await ensureSiteVisitsTable(await getPool());
      await ensureVisitorTables(await getPool());
      await ensureContactTables();
      await ensureMitraRegistrationTables();
      await ensureSystemLogSchema(await getPool());
      await ensureCertificateSchema(await getPool());
      console.log('[MySQL] Database siap dan tersinkronisasi.');
    } catch (err) {
      console.error('[MySQL] Koneksi database gagal:', err);
    }
  });
}

startServer();