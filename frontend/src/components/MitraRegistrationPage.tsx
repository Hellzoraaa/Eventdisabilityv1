import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IndonesiaLocationFields } from './IndonesiaLocationFields.tsx';
import { Icon } from './Icon.tsx';
import { ApplicationSettings } from '../types.ts';
import { SiteFooter } from './SiteFooter.tsx';

/* ------------------------------------------------------------------ */
/* Routing berbasis hash: #mitra/daftar                                */
/* Dipakai PublicLandingPage (navbar dibagi bersama, seperti Artikel).  */
/* ------------------------------------------------------------------ */
export const MITRA_REGISTRATION_HASH = '#mitra/daftar';

export const parseMitraRegistrationHash = (hash: string): boolean => /^#mitra\/daftar\/?$/.test(hash);

/** Buka halaman pendaftaran Mitra (menambah riwayat browser, tombol Back berfungsi). */
export const openMitraRegistrationPage = () => {
  window.location.hash = MITRA_REGISTRATION_HASH;
};

/* ------------------------------------------------------------------ */
/* Konstanta & utilitas                                                */
/* ------------------------------------------------------------------ */
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB (sama dengan batas di server)
const ALLOWED_EXT = ['pdf'] as const;
const API_BASE: string = (import.meta as any).env?.VITE_API_URL || '';

interface FormTemplate {
  fileName: string;
  format: string;
  sizeBytes: number;
  updatedAt: string;
  downloadUrl: string;
}

interface SubmissionResult {
  referenceCode: string;
  status: string;
  statusLabel: string;
  submittedAt: string;
  fileName: string;
}

// Format Indonesia: desimal memakai koma (34,5 KB).
const formatBytes = (bytes: number) => {
  const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${fmt(bytes / 1024)} KB`;
  return `${fmt(bytes / (1024 * 1024))} MB`;
};

const formatTanggal = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
};

const getExt = (name: string) => (name.split('.').pop() || '').toLowerCase();

// ID perangkat acak yang disimpan di browser; server memakainya untuk membatasi pengajuan berulang.
const getDeviceId = () => {
  const KEY = 'contact_device_id';
  try {
    let id = window.localStorage.getItem(KEY) || '';
    if (!/^[A-Za-z0-9-]{16,64}$/.test(id)) {
      id = window.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
      window.localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return `tmp-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  }
};

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file. Silakan pilih ulang dokumen Anda.'));
    reader.readAsDataURL(file);
  });

/** Validasi format, ukuran, dan isi file (cek tanda tangan file agar bukan sekadar ganti ekstensi). */
async function validateFile(file: File): Promise<string | null> {
  const ext = getExt(file.name);
  if (!(ALLOWED_EXT as readonly string[]).includes(ext)) {
    return 'Format file tidak didukung. Unggah dokumen dalam format PDF saja.';
  }
  if (file.size === 0) return 'File kosong. Pilih dokumen formulir yang sudah Anda isi.';
  if (file.size > MAX_FILE_BYTES) {
    return `Ukuran file melebihi batas maksimal ${formatBytes(MAX_FILE_BYTES)}. Perkecil ukuran dokumen lalu coba lagi.`;
  }
  try {
    const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    const isPdf = String.fromCharCode(...head) === '%PDF-';
    if (!isPdf) {
      return 'Isi file tidak sesuai dengan format PDF. Unggah dokumen PDF yang asli.';
    }
  } catch {
    return 'File tidak dapat dibaca. Silakan pilih ulang dokumen Anda.';
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Konten statis                                                       */
/* ------------------------------------------------------------------ */
const FILL_STEPS: string[] = [
  'Unduh formulir lalu buka dengan Microsoft Word atau aplikasi pengolah kata lain.',
  'Ganti seluruh teks dalam tanda kurung siku, misalnya [Isi Nama Lembaga], dengan data yang benar dan lengkap.',
  'Pada Pernyataan Kesediaan Replikasi Inovasi Pelayanan Publik, isi nama, NIP (kosongkan jika tidak ada), jabatan, dan unit kerja.',
  'Lengkapi tempat, tanggal, tanda tangan, dan stempel lembaga. Nomor surat diisi sesuai penomoran lembaga Anda.',
  'Simpan dokumen dalam format PDF (maksimal 5 MB), lalu unggah pada bagian di bawah.',
];

const SECTION_LINKS: Array<{ id: string; label: string }> = [
  { id: 'mitra-unduh', label: 'Unduh Formulir' },
  { id: 'mitra-unggah', label: 'Unggah Formulir' },
];

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-[15px] text-slate-900 placeholder:text-slate-400 ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#006316] focus-visible:border-[#006316] ' +
  'aria-[invalid=true]:border-red-500 aria-[invalid=true]:ring-red-200';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#006316]';

/* ------------------------------------------------------------------ */
/* Komponen                                                            */
/* ------------------------------------------------------------------ */
interface MitraRegistrationPageProps {
  appSettings?: ApplicationSettings;
  /** Navbar landing page, dipakai bersama agar tampilan konsisten. */
  navbar: React.ReactNode;
  /** Dipakai footer bersama (tautan Login Khusus Mitra & Super Admin). */
  onOpenLogin: (roleHint?: 'mitra' | 'superadmin') => void;
}

export const MitraRegistrationPage: React.FC<MitraRegistrationPageProps> = ({ appSettings, navbar, onOpenLogin }) => {
  // --- template formulir ---
  const [template, setTemplate] = useState<FormTemplate | null>(null);
  const [templateState, setTemplateState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [templateError, setTemplateError] = useState('');

  const loadTemplate = useCallback(async () => {
    setTemplateState('loading');
    setTemplateError('');
    try {
      const res = await fetch(`${API_BASE}/api/public/mitra/form-template`, { headers: { Accept: 'application/json' } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.template) throw new Error(data.error || 'Formulir belum tersedia.');
      setTemplate(data.template as FormTemplate);
      setTemplateState('ready');
    } catch (err) {
      setTemplateError(err instanceof Error ? err.message : 'Gagal memuat informasi formulir.');
      setTemplateState('error');
    }
  }, []);

  useEffect(() => { void loadTemplate(); }, [loadTemplate]);

  // --- form unggah ---
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [province, setProvince] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [errors, setErrors] = useState<{ organizationName?: string; email?: string; phone?: string; province?: string; city?: string; address?: string; accepted?: string; file?: string }>({});
  const [result, setResult] = useState<SubmissionResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const startedAt = useRef<number>(Date.now());
  const successRef = useRef<HTMLHeadingElement>(null);

  // Judul halaman & posisi awal
  useEffect(() => {
    const prevTitle = document.title;
    document.title = `Daftar Menjadi Mitra • ${appSettings?.applicationName || 'Quran Inklusif'}`;
    window.scrollTo({ top: 0 });
    return () => { document.title = prevTitle; };
  }, [appSettings?.applicationName]);

  // Pindahkan fokus ke notifikasi saat pengajuan berhasil (untuk pembaca layar & pengguna keyboard)
  useEffect(() => {
    if (!result) return;
    successRef.current?.focus({ preventScroll: true });
    scrollToSection('mitra-unggah', false);
  }, [result]);

  const scrollToSection = (id: string, moveFocus = true) => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    if (moveFocus) el.focus({ preventScroll: true });
  };

  const acceptFile = async (picked: File | null | undefined) => {
    if (!picked) return;
    const problem = await validateFile(picked);
    if (problem) {
      setFile(null);
      setFileError(problem);
      return;
    }
    setFile(picked);
    setFileError('');
    setErrors((prev) => ({ ...prev, file: undefined }));
  };

  const removeFile = () => {
    setFile(null);
    setFileError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validateForm = () => {
    const next: typeof errors = {};
    if (!organizationName.trim()) next.organizationName = 'Nama lembaga atau pemohon wajib diisi.';
    if (!email.trim()) next.email = 'Email aktif wajib diisi.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Format email tidak valid.';
    if (phone.trim() && !/^[0-9+\-\s()]{6,40}$/.test(phone.trim())) next.phone = 'Format nomor WhatsApp tidak valid.';
    if (!province.trim()) next.province = 'Provinsi wajib dipilih.';
    if (!city.trim()) next.city = 'Kota/kabupaten wajib dipilih.';
    if (!address.trim()) next.address = 'Alamat lengkap wajib diisi.';
    else if (address.trim().length < 10) next.address = 'Alamat terlalu singkat. Tulis nama jalan, nomor, desa/kelurahan, dan kecamatan.';
    if (!file) next.file = 'Unggah dokumen formulir yang sudah diisi dalam format PDF.';
    if (!accepted) next.accepted = 'Centang pernyataan kebenaran data untuk melanjutkan.';
    setErrors(next);
    return next;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError('');
    const found = validateForm();
    const firstKey = (['organizationName', 'email', 'phone', 'province', 'city', 'address', 'file', 'accepted'] as const).find((k) => found[k]);
    if (firstKey) {
      const target: Record<string, string> = {
        organizationName: 'mitra-nama', email: 'mitra-email', phone: 'mitra-wa', province: 'mitra-lokasi-provinsi', city: 'mitra-lokasi-kota', address: 'mitra-alamat', file: 'mitra-file-trigger', accepted: 'mitra-pernyataan',
      };
      document.getElementById(target[firstKey])?.focus();
      return;
    }
    if (!file) return;

    setSubmitting(true);
    try {
      const fileData = await readAsDataUrl(file);
      const res = await fetch(`${API_BASE}/api/public/mitra/registrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          organizationName: organizationName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          province: province.trim(),
          city: city.trim(),
          address: address.trim(),
          fileName: file.name,
          fileData,
          statementAccepted: true,
          deviceId: getDeviceId(),
          formStartedAt: startedAt.current,
          website: honeypot,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.registration) {
        throw new Error(data.error || 'Pengajuan gagal dikirim. Silakan coba lagi.');
      }
      setResult(data.registration as SubmissionResult);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Pengajuan gagal dikirim. Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  const templateMeta = useMemo(() => {
    if (!template) return [];
    return [
      { label: 'Nama file', value: template.fileName },
      { label: 'Format', value: template.format },
      { label: 'Ukuran', value: formatBytes(template.sizeBytes) },
      { label: 'Terakhir diperbarui', value: formatTanggal(template.updatedAt) },
    ];
  }, [template]);

  const sectionHeading = (eyebrow: string, title: string, desc?: string, id?: string) => (
    <header className="max-w-3xl mb-8 sm:mb-10">
      <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#006316] mb-2">{eyebrow}</p>
      <h2 id={id} className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">{title}</h2>
      {desc && <p className="text-[15px] text-slate-600 mt-2 leading-relaxed">{desc}</p>}
    </header>
  );

  return (
    <div className="min-h-screen w-full flex flex-col font-sans text-slate-800 bg-white">
      {navbar}

      {/* Lewati ke konten utama untuk pengguna keyboard/pembaca layar */}
      <a
        href="#mitra-konten"
        onClick={(e) => { e.preventDefault(); scrollToSection('mitra-konten'); }}
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:text-[#006316] focus:font-bold focus:px-4 focus:py-2 focus:rounded-lg focus:shadow-lg"
      >
        Lewati ke konten
      </a>

      {/* Breadcrumb */}
      <div className="w-full border-b border-slate-200">
        <nav aria-label="Breadcrumb" className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3.5 flex items-center gap-2 text-[14px] text-slate-500">
          <a href="#" className="hover:text-[#006316]">Beranda</a>
          <Icon name="chevron-right" className="text-[14px]" />
          <a href="#mitra" className="hover:text-[#006316]">Mitra</a>
          <Icon name="chevron-right" className="text-[14px]" />
          <span className="text-slate-900 font-medium" aria-current="page">Daftar Menjadi Mitra</span>
        </nav>
      </div>

      {/* Hero */}
      <section className="w-full bg-[#F4F8F3] border-b border-emerald-100">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <p className="inline-flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.14em] text-[#006316] mb-3">
            <Icon name="user-plus" className="text-[16px]" /> Kemitraan
          </p>
          <h1 className="text-3xl sm:text-[42px] font-extrabold text-slate-900 tracking-tight leading-tight max-w-3xl">
            Daftar Menjadi Mitra Quran Inklusif
          </h1>
          <p className="text-[16px] sm:text-[17px] text-slate-600 mt-4 max-w-2xl leading-relaxed">
            Bergabunglah bersama kami memperluas layanan Al-Qur’an Braille dan Isyarat serta menghadirkan kegiatan yang inklusif.
            Pendaftaran cukup tiga langkah: unduh formulir, isi, lalu unggah kembali.
          </p>
          <ol className="mt-6 flex flex-wrap gap-3 text-[14px] font-semibold text-slate-700" aria-label="Langkah pendaftaran">
            {['Unduh formulir', 'Isi formulir', 'Unggah & kirim'].map((s, i) => (
              <li key={s} className="inline-flex items-center gap-2 bg-white border border-emerald-200 rounded-full pl-1.5 pr-4 py-1.5">
                <span className="w-6 h-6 rounded-full bg-[#006316] text-white text-[12px] font-bold inline-flex items-center justify-center">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={() => scrollToSection('mitra-unduh')} className={`inline-flex items-center gap-2 bg-[#006316] hover:bg-[#00510f] text-white font-bold text-[15px] px-6 py-3 rounded-xl transition-colors cursor-pointer ${focusRing}`}>
              <Icon name="download" className="text-[18px]" /> Mulai Mendaftar
            </button>
          </div>
        </div>
      </section>

      {/* Navigasi bagian (sticky) */}
      <nav aria-label="Bagian halaman" className="sticky top-20 z-30 w-full bg-white/95 backdrop-blur border-b border-slate-200">
        <ul className="max-w-[1280px] mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto py-2 text-[14px] font-semibold text-slate-600">
          {SECTION_LINKS.map((l) => (
            <li key={l.id} className="shrink-0">
              <button type="button" onClick={() => scrollToSection(l.id)} className={`px-3.5 py-2 rounded-lg hover:bg-emerald-50 hover:text-[#006316] transition-colors cursor-pointer ${focusRing}`}>
                {l.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <main id="mitra-konten" tabIndex={-1} className="flex-1 w-full focus:outline-none">
        {/* 1. Download formulir */}
        <section id="mitra-unduh" tabIndex={-1} aria-labelledby="h-unduh" className="w-full bg-[#F4F8F3] border-y border-emerald-100 scroll-mt-36 focus:outline-none">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-14 sm:py-16">
            {sectionHeading('Langkah 1', 'Unduh Formulir Pendaftaran', 'Unduh formulir, isi dengan lengkap di perangkat Anda, lalu unggah kembali pada langkah berikutnya.', 'h-unduh')}
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-6">
              {/* Kartu file */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs flex flex-col">
                <div className="flex items-center gap-3 mb-5">
                  <span className="w-12 h-12 rounded-xl bg-emerald-50 text-[#006316] inline-flex items-center justify-center">
                    <Icon name="file-text" className="text-[24px]" />
                  </span>
                  <div>
                    <h3 className="text-[17px] font-bold text-slate-900">Formulir Pendaftaran Mitra</h3>
                    <p className="text-[13px] text-slate-500">Disediakan oleh Super Admin Quran Inklusif</p>
                  </div>
                </div>

                <div aria-live="polite" className="flex-1">
                  {templateState === 'loading' && (
                    <p className="text-[14px] text-slate-500 flex items-center gap-2" role="status">
                      <Icon name="loader" className="text-[16px] animate-spin motion-reduce:animate-none" /> Memuat informasi formulir…
                    </p>
                  )}
                  {templateState === 'error' && (
                    <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-4 text-[14px] text-red-800">
                      <p className="font-semibold flex items-center gap-2"><Icon name="alert-circle" className="text-[18px]" /> Formulir belum dapat dimuat</p>
                      <p className="mt-1">{templateError}</p>
                      <button type="button" onClick={() => void loadTemplate()} className={`mt-3 inline-flex items-center gap-2 font-bold text-red-800 underline cursor-pointer rounded ${focusRing}`}>
                        <Icon name="rotate-cw" className="text-[14px]" /> Coba lagi
                      </button>
                    </div>
                  )}
                  {templateState === 'ready' && (
                    <dl className="divide-y divide-slate-100 text-[14.5px]">
                      {templateMeta.map((m) => (
                        <div key={m.label} className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4 py-2.5">
                          <dt className="text-slate-500">{m.label}</dt>
                          <dd className="font-semibold text-slate-900 sm:text-right break-all">{m.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>

                {templateState === 'ready' && template ? (
                  <a
                    href={`${API_BASE}${template.downloadUrl}`}
                    download={template.fileName}
                    className={`mt-6 inline-flex items-center justify-center gap-2 bg-[#006316] hover:bg-[#00510f] text-white font-bold text-[15px] px-6 py-3.5 rounded-xl transition-colors ${focusRing}`}
                  >
                    <Icon name="download" className="text-[18px]" />
                    Download Formulir Pendaftaran
                    <span className="sr-only"> ({template.format}, {formatBytes(template.sizeBytes)})</span>
                  </a>
                ) : (
                  <button type="button" disabled className="mt-6 inline-flex items-center justify-center gap-2 bg-slate-200 text-slate-500 font-bold text-[15px] px-6 py-3.5 rounded-xl cursor-not-allowed">
                    <Icon name="download" className="text-[18px]" /> Download Formulir Pendaftaran
                  </button>
                )}
              </div>

              {/* Petunjuk pengisian */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
                <h3 className="text-[17px] font-bold text-slate-900 mb-4 flex items-center gap-2">
                  <Icon name="edit-3" className="text-[20px] text-[#006316]" /> Petunjuk Pengisian Formulir
                </h3>
                <ol className="space-y-3.5">
                  {FILL_STEPS.map((s, i) => (
                    <li key={s} className="flex gap-3.5 text-[14.5px] text-slate-700 leading-relaxed">
                      <span className="w-6 h-6 shrink-0 rounded-full bg-emerald-50 text-[#006316] text-[12.5px] font-bold inline-flex items-center justify-center mt-0.5" aria-hidden="true">{i + 1}</span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        {/* 5 & 6. Upload formulir + notifikasi */}
        <section id="mitra-unggah" tabIndex={-1} aria-labelledby="h-unggah" className={`max-w-[900px] mx-auto w-full px-4 sm:px-6 py-14 sm:py-16 scroll-mt-36 focus:outline-none ${result ? 'min-h-[calc(100vh-15rem)]' : ''}`}>
          {result ? (
            <div className="bg-white border border-emerald-200 rounded-3xl p-6 sm:p-10 shadow-lg text-center" role="status" aria-live="polite">
              <span className="w-16 h-16 mx-auto rounded-full bg-emerald-50 text-[#006316] inline-flex items-center justify-center mb-5">
                <Icon name="check-circle" className="text-[34px]" />
              </span>
              <h2 id="h-unggah" ref={successRef} tabIndex={-1} className="text-2xl sm:text-3xl font-extrabold text-slate-900 focus:outline-none">
                Pengajuan Berhasil Dikirim!
              </h2>
              <p className="text-[16px] text-slate-700 mt-3 font-semibold">Terima kasih telah mendaftar sebagai Mitra Quran Inklusif.</p>
              <p className="text-[15px] text-slate-600 mt-3 leading-relaxed max-w-xl mx-auto">
                Dokumen pendaftaran Anda telah berhasil kami terima dan sedang menunggu proses verifikasi.
              </p>
              <p className="text-[15px] text-slate-600 mt-3 leading-relaxed max-w-xl mx-auto">
                Mohon menunggu proses pemeriksaan  paling lambat 2 hari kerja. Informasi hasil verifikasi akan disampaikan melalui email yang telah didaftarkan.
              </p>

              <div className="mt-7 inline-flex items-center gap-2 rounded-full bg-amber-50 border border-amber-300 text-amber-900 font-bold text-[14px] px-4 py-2">
                <Icon name="clock" className="text-[16px]" />
                <span>Status: {result.statusLabel}</span>
              </div>

              <dl className="mt-7 text-left max-w-md mx-auto divide-y divide-slate-100 text-[14.5px] bg-slate-50 rounded-2xl px-5 py-2">
                <div className="flex justify-between gap-4 py-2.5"><dt className="text-slate-500">Kode pengajuan</dt><dd className="font-bold text-slate-900">{result.referenceCode}</dd></div>
                <div className="flex justify-between gap-4 py-2.5"><dt className="text-slate-500">Dokumen</dt><dd className="font-semibold text-slate-900 text-right break-all">{result.fileName}</dd></div>
                <div className="flex justify-between gap-4 py-2.5"><dt className="text-slate-500">Dikirim pada</dt><dd className="font-semibold text-slate-900 text-right">{new Date(result.submittedAt).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' })}</dd></div>
              </dl>
              <p className="text-[13px] text-slate-500 mt-4">Simpan kode pengajuan untuk keperluan korespondensi.</p>

              <a href="#" className={`mt-7 inline-flex items-center gap-2 border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold text-[15px] px-6 py-3 rounded-xl transition-colors ${focusRing}`}>
                <Icon name="home" className="text-[18px]" /> Kembali ke Beranda
              </a>
            </div>
          ) : (
            <>
              {sectionHeading('Langkah 2', 'Unggah Formulir', 'Unggah formulir yang sudah Anda isi, lalu kirim pengajuan.', 'h-unggah')}
              <form onSubmit={handleSubmit} noValidate aria-describedby={submitError ? 'mitra-submit-error' : undefined} className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-8 shadow-2xs space-y-6">
                {/* Honeypot anti-bot: tidak terlihat oleh pengguna */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label>Jangan diisi<input type="text" name="website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} /></label>
                </div>

                <fieldset className="space-y-5">
                  <legend className="text-[16px] font-bold text-slate-900 mb-1">Kontak untuk informasi verifikasi</legend>
                  <div>
                    <label htmlFor="mitra-nama" className="block text-[14px] font-semibold text-slate-800 mb-1.5">Nama lembaga / pemohon <span className="text-red-600" aria-hidden="true">*</span></label>
                    <input id="mitra-nama" type="text" value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} maxLength={200} autoComplete="organization" required aria-required="true" aria-invalid={!!errors.organizationName} aria-describedby={errors.organizationName ? 'err-nama' : undefined} className={inputClass} placeholder="Contoh: Yayasan Maju Bersama" />
                    {errors.organizationName && <p id="err-nama" role="alert" className="text-[13px] text-red-700 mt-1.5">{errors.organizationName}</p>}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label htmlFor="mitra-email" className="block text-[14px] font-semibold text-slate-800 mb-1.5">Email aktif <span className="text-red-600" aria-hidden="true">*</span></label>
                      <input id="mitra-email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} autoComplete="email" required aria-required="true" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'err-email' : 'hint-email'} className={inputClass} placeholder="nama@lembaga.org" />
                      {errors.email ? <p id="err-email" role="alert" className="text-[13px] text-red-700 mt-1.5">{errors.email}</p> : <p id="hint-email" className="text-[12.5px] text-slate-500 mt-1.5">Hasil verifikasi dikirim ke email ini.</p>}
                    </div>
                    <div>
                      <label htmlFor="mitra-wa" className="block text-[14px] font-semibold text-slate-800 mb-1.5">Nomor WhatsApp <span className="text-slate-400 font-normal">(opsional)</span></label>
                      <input id="mitra-wa" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} autoComplete="tel" aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'err-wa' : undefined} className={inputClass} placeholder="08xxxxxxxxxx" />
                      {errors.phone && <p id="err-wa" role="alert" className="text-[13px] text-red-700 mt-1.5">{errors.phone}</p>}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <IndonesiaLocationFields
                      variant="public"
                      idPrefix="mitra-lokasi"
                      province={province}
                      city={city}
                      invalidProvince={!!errors.province}
                      invalidCity={!!errors.city}
                      onProvinceChange={(value) => { setProvince(value); setCity(''); setErrors((prev) => ({ ...prev, province: undefined })); }}
                      onCityChange={(value) => { setCity(value); setErrors((prev) => ({ ...prev, city: undefined })); }}
                    />
                    {(errors.province || errors.city) && <p role="alert" className="sm:col-span-2 text-[13px] text-red-700 -mt-3">{errors.province || errors.city}</p>}
                  </div>
                  <div>
                    <label htmlFor="mitra-alamat" className="block text-[14px] font-semibold text-slate-800 mb-1.5">Alamat lengkap <span className="text-red-600" aria-hidden="true">*</span></label>
                    <textarea id="mitra-alamat" rows={3} value={address} onChange={(e) => { setAddress(e.target.value); setErrors((prev) => ({ ...prev, address: undefined })); }} maxLength={500} autoComplete="street-address" required aria-required="true" aria-invalid={!!errors.address} aria-describedby={errors.address ? 'err-alamat' : 'hint-alamat'} className={inputClass} placeholder="Nama jalan, nomor, RT/RW, desa/kelurahan, kecamatan" />
                    {errors.address ? <p id="err-alamat" role="alert" className="text-[13px] text-red-700 mt-1.5">{errors.address}</p> : <p id="hint-alamat" className="text-[12.5px] text-slate-500 mt-1.5">Alamat lembaga/pemohon, dipakai untuk melengkapi data mitra.</p>}
                  </div>
                </fieldset>

                {/* Upload file */}
                <div>
                  <p id="mitra-file-label" className="text-[14px] font-semibold text-slate-800 mb-1.5">Dokumen formulir yang sudah diisi <span className="text-red-600" aria-hidden="true">*</span></p>
                  <input
                    ref={fileInputRef}
                    id="mitra-file"
                    type="file"
                    accept=".pdf,application/pdf"
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(e) => { void acceptFile(e.target.files?.[0]); e.target.value = ''; }}
                  />

                  {!file ? (
                    <button
                      id="mitra-file-trigger"
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={(e) => { e.preventDefault(); setIsDragging(false); void acceptFile(e.dataTransfer.files?.[0]); }}
                      aria-labelledby="mitra-file-label"
                      aria-describedby={`mitra-file-hint${fileError || errors.file ? ' mitra-file-err' : ''}`}
                      className={`w-full rounded-2xl border-2 border-dashed px-5 py-9 text-center transition-colors cursor-pointer ${focusRing} ${isDragging ? 'border-[#006316] bg-emerald-50' : fileError || errors.file ? 'border-red-400 bg-red-50/40' : 'border-slate-300 bg-slate-50 hover:border-[#006316] hover:bg-emerald-50/60'}`}
                    >
                      <Icon name="upload-cloud" className="text-[36px] text-[#006316] mx-auto mb-2" />
                      <span className="block text-[15.5px] font-bold text-slate-900">Klik untuk memilih file, atau seret dan lepas di sini</span>
                      <span id="mitra-file-hint" className="block text-[13px] text-slate-500 mt-1">Hanya menerima file PDF, maksimal {formatBytes(MAX_FILE_BYTES)}</span>
                    </button>
                  ) : (
                    <div className="rounded-2xl border border-emerald-300 bg-emerald-50/60 p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="w-11 h-11 shrink-0 rounded-xl bg-white border border-emerald-200 text-[#006316] inline-flex items-center justify-center">
                          <Icon name="file-text" className="text-[22px]" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 text-[14.5px] break-all" id="mitra-file-name">{file.name}</p>
                          <p className="text-[12.5px] text-slate-500">{getExt(file.name).toUpperCase()} • {formatBytes(file.size)}</p>
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <button type="button" onClick={() => fileInputRef.current?.click()} aria-label={`Ganti file ${file.name}`} className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[14px] font-bold text-slate-800 cursor-pointer ${focusRing}`}>
                          <Icon name="refresh-cw" className="text-[15px]" /> Ganti
                        </button>
                        <button type="button" onClick={removeFile} aria-label={`Hapus file ${file.name}`} className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-[14px] font-bold text-red-700 cursor-pointer ${focusRing}`}>
                          <Icon name="trash-2" className="text-[15px]" /> Hapus
                        </button>
                      </div>
                    </div>
                  )}
                  <div aria-live="polite">
                    {(fileError || errors.file) && !file && (
                      <p id="mitra-file-err" role="alert" className="text-[13px] text-red-700 mt-2 flex items-start gap-1.5">
                        <Icon name="alert-circle" className="text-[15px] mt-0.5" /> <span>{fileError || errors.file}</span>
                      </p>
                    )}
                    {file && <p className="text-[13px] text-emerald-800 mt-2 flex items-center gap-1.5"><Icon name="check-circle" className="text-[15px]" /> File siap dikirim.</p>}
                  </div>
                </div>

                {/* Pernyataan */}
                <div>
                  <div className="flex items-start gap-3">
                    <input id="mitra-pernyataan" type="checkbox" checked={accepted} onChange={(e) => { setAccepted(e.target.checked); if (e.target.checked) setErrors((p) => ({ ...p, accepted: undefined })); }} aria-required="true" aria-invalid={!!errors.accepted} aria-describedby={errors.accepted ? 'err-pernyataan' : undefined} className="mt-1 w-5 h-5 shrink-0 accent-[#006316] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006316]" />
                    <label htmlFor="mitra-pernyataan" className="text-[14.5px] text-slate-700 leading-relaxed cursor-pointer">
                      Saya menyatakan bahwa seluruh data dan dokumen yang saya sampaikan adalah benar, serta bersedia mengikuti ketentuan Quran Inklusif.
                    </label>
                  </div>
                  {errors.accepted && <p id="err-pernyataan" role="alert" className="text-[13px] text-red-700 mt-1.5 ml-8">{errors.accepted}</p>}
                </div>

                {submitError && (
                  <div id="mitra-submit-error" role="alert" className="rounded-xl bg-red-50 border border-red-200 p-4 text-[14px] text-red-800 flex items-start gap-2">
                    <Icon name="alert-circle" className="text-[18px] mt-0.5" /> <span>{submitError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  aria-busy={submitting}
                  className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[#006316] hover:bg-[#00510f] disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-[15.5px] px-8 py-3.5 rounded-xl transition-colors cursor-pointer ${focusRing}`}
                >
                  {submitting ? (
                    <><Icon name="loader" className="text-[18px] animate-spin motion-reduce:animate-none" /> Mengirim…</>
                  ) : (
                    <><Icon name="send" className="text-[18px]" /> Kirim Pengajuan</>
                  )}
                </button>
              </form>
            </>
          )}
        </section>
      </main>

      <SiteFooter appSettings={appSettings} onOpenLogin={onOpenLogin} />
    </div>
  );
};

export default MitraRegistrationPage;
