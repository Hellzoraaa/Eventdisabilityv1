export type UserRole = 'superadmin' | 'mitra';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  organizationName?: string;
  organizationLogo?: string;
  province?: string;
  city?: string;
  createdAt: string;
  avatar?: string;
  bio?: string;
  isLocked?: boolean;
  isVerified?: boolean;
}

export interface FaqItem {
  id: string;
  icon: string;
  question: string;
  answer: string;
  /** Opsional; bila kosong memakai teks Indonesia */
  questionEn?: string;
  answerEn?: string;
  /** Tampilkan tautan "Daftar Menjadi Mitra" di bawah jawaban */
  showMitraLink?: boolean;
}

export interface ApplicationSettings {
  applicationName: string;
  logo: string;
  favicon: string;
  topbarColor: string;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  publicRoleLabel?: string;
  institutionSubtitle?: string;
  logoSize?: string;
  headerBgImage?: string;
  aboutBgImage?: string;
  headerBgOverlay?: 'dark' | 'light' | 'none';
  logoContainerBg?: 'white' | 'transparent' | 'glass';
  /** Teks halaman depan (diedit di Application Settings) */
  heroTitleLine1?: string;
  heroTitleLine2?: string;
  aboutHeading?: string;
  aboutDescription?: string;
  visiText?: string;
  misiText?: string;
  /** FAQ halaman depan. Tidak diisi = FAQ bawaan; [] = bagian FAQ disembunyikan */
  faqItems?: FaqItem[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface SystemLog {
  id: string;
  timestamp: string;
  user: string;
  userRole: UserRole | 'system' | 'guest';
  action: string;
  module: 'profile' | 'settings' | 'events' | 'disability' | 'participants' | 'auth' | 'system' | 'support' | string;
  details: string;
  status: 'success' | 'warning' | 'info' | 'error';
  isPermanent?: boolean | number;
  deletedCount?: number;
  targetLogId?: string | null;
  /** ID akun pelaku (null untuk pengunjung/sistem atau log lama yang tidak dapat dipastikan pemiliknya). */
  userId?: string | null;
  userEmail?: string | null;
  userPhone?: string | null;
  userOrganization?: string | null;
  /** false bila akun pelaku sudah dihapus (email/kontak berasal dari salinan saat kejadian). */
  userExists?: boolean;
}

export interface LogUserProfile {
  id: string;
  /** Nama akun yang dipakai sebagai username di aplikasi ini (tabel users tidak memiliki kolom username terpisah). */
  username: string;
  email: string | null;
  phone: string | null;
  role: string;
  organization: string | null;
  province: string | null;
  city: string | null;
  registeredAt: string | null;
  exists: boolean;
}

export interface LogUserActivity {
  profile: LogUserProfile;
  stats: {
    total: number;
    lastActivity: string | null;
    lastLogin: string | null;
    warnings: number;
    errors: number;
    byModule: { module: string; count: number }[];
  };
  logs: SystemLog[];
}

export type DisabilityType =
  | 'tunanetra'
  | 'tuli'
  | 'tunadaksa'
  | 'intelektual_autisme'
  | 'pendamping_umum'
  | 'umum'
  | 'multi'
  | string;

export interface EventCategory {
  id: string;
  kode: string;
  nama: string;
  deskripsi?: string;
  icon?: string;
  warnaHex?: string;
  isAktif?: boolean;
  urutan?: number;
  eventCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface TrainingProposal {
  id: string;
  mitraId: string;
  mitraIdString?: string;
  mitraName: string;
  mitraOrg: string;
  namaKegiatan: string;
  jenisEvent: string;
  /** ID/string referensi kategori event dari master kategori */
  eventCategoryIdString?: string | null;
  eventCategoryId?: string | null;
  /** ID/string referensi jenis disabilitas dari master disabilitas */
  disabilityIdString?: string | null;
  disabilityId?: string | null;
  /** Waktu mulai event, format HH:mm */
  jamMulai?: string | null;
  /** Waktu selesai event, format HH:mm */
  jamSelesai?: string | null;
  waktuMulai?: string | null;
  waktuSelesai?: string | null;
  deskripsiPelatihan: string;
  lokasiDanAlamat: string;
  provinsi: string;
  kota: string;
  latitude: number;
  longitude: number;
  tanggalKegiatan: string;
  tanggalBerakhirKegiatan?: string;
  targetDanKuotaPeserta: number;
  targetPeserta?: string;
  kategoriDisabilitasUtama?: string;
  kategoriDisabilitas?: string;
  metodeBelajar?: string;
  alurSeleksi?: string;
  batasPendaftaran?: string;
  benefit?: string;
  persyaratan?: string;
  /** Lama keseluruhan program, mis. "3 Bulan". */
  durasiProgram?: string;
  batch?: string;
  kebutuhanPeserta: string[];
  status: 'menunggu_persetujuan' | 'disetujui' | 'ditolak';
  alasanPenolakan?: string;
  tanggalPersetujuan?: string;
  linkPendaftaran?: string;
  publishMode?: 'public' | 'private';
  invitationToken?: string;
  /** Nama paket Pretest/Postest (Bank Soal) yang ditetapkan Super Admin saat persetujuan, mis. "Pretest 1". */
  namaPretest?: string;
  namaPostest?: string;
  /** Daftar nama narasumber kegiatan, diisi Super Admin di Kelola Kegiatan. */
  narasumber?: string[];
  linkGrupWa?: string;
  kuotaDisetujui?: number;
  isAktif: boolean;
  createdAt: string;
  jumlahPendaftar: number;
  fotoDokumentasi?: string[];
  mitraLogo?: string;
  logoUrl?: string;
  updatedAt?: string;
}

export interface TPQProgram {
  id: string;
  mitraId: string;
  mitraName: string;
  mitraOrg: string;
  mitraPhone?: string;
  noWaLembaga?: string;
  mitraLogo?: string;
  namaProgram: string;
  jenisTPQ: 'isyarat' | 'braille';
  deskripsiProgram: string;
  tujuanPembelajaran?: string;
  targetPeserta?: string;
  kuotaPeserta: number;
  materiPembelajaran?: string;
  metodePembelajaran?: string;
  kebutuhanFasilitas: string[];
  frekuensiPertemuan?: string;
  fotoDokumentasi?: string[];
  hariPertemuan: string[];
  jamMulai?: string | null;
  jamSelesai?: string | null;
  tanggalMulai?: string | null;
  tanggalSelesai?: string | null;
  batasPendaftaran?: string | null;
  benefitProgram?: string;
  provinsi: string;
  kota: string;
  lokasiDanAlamat: string;
  latitude: number;
  longitude: number;
  status: 'menunggu_persetujuan' | 'disetujui' | 'ditolak';
  alasanPenolakan?: string;
  isAktif: boolean;
  izinkanPublikasi?: boolean;
  jumlahPendaftar: number;
  createdAt: string;
  updatedAt?: string;
}

export interface DisabilityMaster {
  id: string;
  kode: string;
  nama: string;
  kategoriUtama: 'Sensorik' | 'Fisik' | 'Intelektual & Mental' | 'Ganda' | 'Pendamping';
  deskripsi: string;
  metodePembelajaran: string;
  fasilitasRekomendasi: string[];
  warnaHex: string;
  icon: string;
  isAktif: boolean;
  createdAt: string;
}

export interface Participant {
  id: string;
  eventId: string;
  eventTitle?: string;
  namaLengkap: string;
  noWa: string;
  email: string;
  usia: number;
  kategoriDisabilitas: DisabilityType;
  kebutuhanFasilitas: string[];
  catatanKhusus: string;
  statusKehadiran: 'terdaftar' | 'hadir' | 'batal';
  jenisKelamin?: string;
  alamat?: string;
  nilaiPretest?: number | null;
  nilaiPostest?: number | null;
  waktuDaftar: string;
  /** Jumlah hari peserta tercatat hadir (dihitung server dari event_kehadiran). */
  hariHadir?: number;
  /** Total hari kegiatan (tanggal mulai s.d. berakhir). */
  totalHari?: number;
  /** Batas minimal hari hadir agar dianggap hadir/lulus (default: semua hari). */
  minHadir?: number;
  /** Rincian per tanggal kegiatan. */
  rincianKehadiran?: KehadiranHari[];
}

export interface KehadiranHari {
  tanggal: string;
  hadir: boolean;
  jam?: string | null;
}

export interface QuranCommunity {
  id: string;
  userId?: string | number;
  mitraId?: string;
  namaMitra?: string;
  namaYayasan?: string;
  namaLembaga: string;
  kategoriDisabilitas: DisabilityType[];
  provinsi: string;
  kota: string;
  alamatLengkap: string;
  latitude: number;
  longitude: number;
  kontakWa: string;
  kontakEmail?: string;
  jumlahSantri: number;
  fasilitasTersedia: string[];
  programUnggulan: string;
  deskripsi: string;
  verified: boolean;
  activeEventsCount?: number;
  logo?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SystemStats {
  totalProposals: number;
  approvedEvents: number;
  pendingProposals: number;
  rejectedProposals: number;
  totalParticipants: number;
  totalCommunities: number;
  totalMitra: number;
  totalSuperAdmin: number;
}