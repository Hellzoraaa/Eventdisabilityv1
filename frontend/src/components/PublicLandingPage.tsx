import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Icon } from './Icon.tsx';
import { TrainingProposal, Participant, QuranCommunity, DisabilityMaster, EventCategory, User, ApplicationSettings, TPQProgram } from '../types.ts';
import { QuranEmblemLogo } from './QuranEmblemLogo.tsx';
import { PetaPersebaran } from './PetaPersebaran.tsx';
import { isEventVisibleToPublic, isEventFinished, compareEventsByDate } from '../utils/eventVisibility.ts';
import { PartnerLogo } from './PartnerLogo.tsx';
import { AnimatedCounter } from './AnimatedCounter.tsx';
import { VerifiedBadge } from './VerifiedBadge.tsx';
import { isRegistrationDeadlinePassed } from '../utils/registrationStatus.ts';
import { EventDetailModal } from './EventDetailModal.tsx';
import { openEventPage } from './EventDetailPage.tsx';
import { TpqNavMenu, TPQ_MENU } from './TpqNavMenu.tsx';
import { QuranNavMenu, QuranJenis } from './QuranNavMenu.tsx';
import { TPQHomeSection, openTPQPage, isTPQPublished, tpqToMapItem, isTPQMapId, tpqIdFromMapId } from './TPQHomeSection.tsx';
import { ArticlesPage, parseArticleHash, ARTIKEL_MENU, articleHref } from './ArticlesPage.tsx';
import { MitraIntroSection, MitraBenefitsSection, MitraRequirementsSection } from './MitraInfoSections.tsx';
import { MitraRegistrationPage, parseMitraRegistrationHash, MITRA_REGISTRATION_HASH } from './MitraRegistrationPage.tsx';

interface PublicLandingPageProps {
  events: TrainingProposal[];
  tpqPrograms?: TPQProgram[];
  communities: QuranCommunity[];
  disabilities?: DisabilityMaster[];
  eventCategories?: EventCategory[];
  users?: User[];
  currentUser: User | null;
  appSettings?: ApplicationSettings;
  onOpenLogin: (roleHint?: 'mitra' | 'superadmin') => void;
  onRegisterSuccess: (participant: Participant) => void;
  onNavigateToDashboard?: () => void;
  onLogAction?: (action: string, module: string, detail: string, status?: 'info' | 'success' | 'warning' | 'error') => void;
  selectedEventIdFromMap?: string | null;
  onClearSelectedEventId?: () => void;
  onAddNewCommunity?: (comm: Partial<QuranCommunity>) => void | Promise<void>;
}

// Crisp SVG Flag Components matching Screenshot 259
const IndonesiaFlag: React.FC<{ className?: string }> = ({ className = "w-[20px] h-[13.5px]" }) => (
  <span className={`${className} inline-flex rounded-[2px] shadow-2xs border border-slate-300/80 overflow-hidden shrink-0 flex-col leading-none`}>
    <span className="w-full h-1/2 bg-[#dc2626]" />
    <span className="w-full h-1/2 bg-[#ffffff]" />
  </span>
);


const SingaporeFlag: React.FC<{ className?: string }> = ({ className = "w-[20px] h-[13.5px]" }) => (
  <svg className={`${className} inline-block rounded-[2px] shadow-2xs border border-slate-300/80 overflow-hidden shrink-0`} viewBox="0 0 24 16" fill="none">
    <rect width="24" height="8" fill="#dc2626" />
    <rect y="8" width="24" height="8" fill="#ffffff" />
    {/* Crescent */}
    <circle cx="4.2" cy="4" r="2.6" fill="#ffffff" />
    <circle cx="5" cy="4" r="2.2" fill="#dc2626" />
    {/* 5 Stars */}
    <circle cx="5.2" cy="2.5" r="0.45" fill="#ffffff" />
    <circle cx="6.4" cy="3.3" r="0.45" fill="#ffffff" />
    <circle cx="6.1" cy="4.8" r="0.45" fill="#ffffff" />
    <circle cx="4.7" cy="4.8" r="0.45" fill="#ffffff" />
    <circle cx="4.4" cy="3.3" r="0.45" fill="#ffffff" />
  </svg>
);

const EnglandFlag: React.FC<{ className?: string }> = ({ className = "w-[20px] h-[13.5px]" }) => (
  <svg className={`${className} inline-block rounded-[2px] shadow-2xs border border-slate-300/80 overflow-hidden shrink-0`} viewBox="0 0 60 36" fill="none">
    <rect width="60" height="36" fill="#012169" />
    <path d="M0 0 L60 36 M60 0 L0 36" stroke="#ffffff" strokeWidth="7" />
    <path d="M0 0 L60 36 M60 0 L0 36" stroke="#C8102E" strokeWidth="4" />
    <path d="M30 0 v36 M0 18 h60" stroke="#ffffff" strokeWidth="11" />
    <path d="M30 0 v36 M0 18 h60" stroke="#C8102E" strokeWidth="7" />
  </svg>
);

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

// ===== Dropdown navbar "Event": Training Of Trainer / Pelatihan / Lomba Umum =====
type TipeEvent = 'semua' | 'tot' | 'pelatihan' | 'lomba';

const EVENT_TIPE_MENU: { key: Exclude<TipeEvent, 'semua'>; id: string; en: string }[] = [
  { key: 'tot', id: 'Training Of Trainer', en: 'Training of Trainers' },
  { key: 'pelatihan', id: 'Pelatihan', en: 'Training' },
  { key: 'lomba', id: 'Lomba Umum', en: 'Public Competition' },
];

// Cocokkan teks (jenis event + nama kegiatan + nama kategori) dengan tipe yang dipilih
const cocokTipeEvent = (tipe: TipeEvent, teks: string): boolean => {
  if (tipe === 'semua') return true;
  const isTot = /training\s*of\s*trainer|\btot\b/i.test(teks);
  if (tipe === 'tot') return isTot;
  const isLomba = /lomba|kompetisi|musabaqah|mtq/i.test(teks);
  if (tipe === 'lomba') return isLomba;
  // pelatihan: semua yang bukan ToT dan bukan lomba
  return !isTot && !isLomba && /pelatihan|training/i.test(teks);
};

// Qur’an Isyarat -> kategori peserta "Tuli", Qur’an Braille -> "Tunanetra".
// Dicari di master Kelola Disabilitas (nama / kode), lalu dipakai sebagai nilai filter "Kategori Peserta".
const QURAN_JENIS_RE: Record<QuranJenis, RegExp> = {
  braille: /braille|tuna[\s_-]*netra|netra|low[\s_-]*vision/i,
  isyarat: /isyarat|tuli|rungu|bisu|wicara|\bjbi\b|bisindo/i,
};
const QURAN_JENIS_EXACT: Record<QuranJenis, RegExp> = {
  braille: /^tuna[\s_-]*netra$/i,
  isyarat: /^tuli$/i,
};
const cariDisabilitasQuran = (jenis: QuranJenis, list: any[]): any | undefined => {
  const lain = QURAN_JENIS_RE[jenis === 'braille' ? 'isyarat' : 'braille'];
  const teks = (d: any) => `${d.nama || ''} ${d.kode || ''}`;
  return (
    list.find(d => QURAN_JENIS_EXACT[jenis].test(String(d.nama || '').trim()) || QURAN_JENIS_EXACT[jenis].test(String(d.kode || '').trim())) ??
    list.find(d => QURAN_JENIS_RE[jenis].test(teks(d)) && !lain.test(teks(d))) ??
    list.find(d => QURAN_JENIS_RE[jenis].test(teks(d)))
  );
};

// Ambil bagian YYYY-MM-DD dari sebuah string tanggal (abaikan jam / keterangan setelahnya).
const ambilYMD = (value?: string | null): string => {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(value ?? '').trim());
  return m ? m[1] : '';
};

// "2026-10-24" -> "24 Oktober 2026". Format yang tidak dikenali dikembalikan apa adanya.
const formatTanggalPanjang = (value?: string | null): string => {
  if (!value) return '';
  const ymd = ambilYMD(value);
  if (!ymd) return String(value);
  const [y, m, d] = ymd.split('-').map(Number);
  return `${d} ${NAMA_BULAN[m - 1] ?? ''} ${y}`.replace(/\s+/g, ' ').trim();
};

// Hitung tanggal berakhir dari tanggal mulai + durasi (mis. "3 Hari"), untuk event lama
// yang kolom tanggal berakhirnya belum terisi. Durasi "Jam" berarti masih di hari yang sama.
const hitungTanggalAkhir = (startYMD: string, durasi?: string | null): string => {
  const match = String(durasi ?? '').trim().match(/^(\d+)\s*(jam|hari|minggu|bulan)$/i);
  if (!startYMD || !match) return '';
  const n = Math.max(1, Number(match[1]));
  const satuan = match[2].toLowerCase();
  if (satuan === 'jam') return startYMD;
  const date = new Date(`${startYMD}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  if (satuan === 'hari') date.setDate(date.getDate() + n - 1);
  else if (satuan === 'minggu') date.setDate(date.getDate() + n * 7 - 1);
  else { date.setMonth(date.getMonth() + n); date.setDate(date.getDate() - 1); }
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

// Lebih dari 1 hari -> "24 Oktober 2026 - 26 Oktober 2026"; 1 hari -> "26 Oktober 2026".
const formatRentangTanggal = (ev: {
  tanggalKegiatan?: string | null;
  tanggalBerakhirKegiatan?: string | null;
  durasiProgram?: string | null;
}): string => {
  const start = ambilYMD(ev.tanggalKegiatan);
  if (!start) return String(ev.tanggalKegiatan ?? '');
  const end = ambilYMD(ev.tanggalBerakhirKegiatan) || hitungTanggalAkhir(start, ev.durasiProgram);
  if (end && end > start) return `${formatTanggalPanjang(start)} - ${formatTanggalPanjang(end)}`;
  return formatTanggalPanjang(start);
};

// ID acak anonim per browser (disimpan di localStorage) untuk menghitung pengunjung unik.
const ambilVisitorId = (): string => {
  const KEY = 'aqd_visitor_id';
  try {
    const existing = localStorage.getItem(KEY);
    if (existing && /^[A-Za-z0-9-]{16,64}$/.test(existing)) return existing;
  } catch { /* localStorage bisa diblokir; lanjut dengan ID baru */ }
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  try { localStorage.setItem(KEY, id); } catch { /* abaikan */ }
  return id;
};

// Catat kunjungan ke server (maksimal satu kali per sesi tab browser).
const catatKunjungan = async (): Promise<void> => {
  const FLAG = 'aqd_visit_logged';
  try {
    if (sessionStorage.getItem(FLAG)) return;
    sessionStorage.setItem(FLAG, '1');
  } catch { /* sessionStorage diblokir: server tetap menyaring duplikat */ }
  await fetch('/api/public/visit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: ambilVisitorId(), halaman: window.location.pathname }),
  });
};

// Kartu statistik dengan angka yang menghitung naik dari 0
const DEFAULT_VISI_TEXT =
  "Mewujudkan ekosistem pembelajaran Al-Qur’an yang inklusif, mudah diakses, dan terintegrasi bagi semua kalangan.";
const DEFAULT_MISI_TEXT = [
  "Memperluas akses informasi dan jangkauan pembelajaran Al-Qur’an Braille dan Isyarat.",
  "Menghubungkan peserta dengan mitra, sekolah, dan komunitas penyelenggara pelatihan.",
  "Mengintegrasikan data dan memetakan persebaran kegiatan pembelajaran Al-Qur’an inklusif.",
  "Menyediakan materi, perangkat evaluasi, dan sarana pendukung pembelajaran serta perlombaan Al-Qur’an inklusif.",
  "Mendorong koordinasi dan standardisasi penyelenggaraan kegiatan Al-Qur’an inklusif secara berkelanjutan.",
].join('\n');

const StatCard: React.FC<{ value: number; label: string; className?: string }> = ({ value, label, className = '' }) => (
  <div className={`bg-white border border-[#DCE8DE] rounded-2xl p-6 text-center shadow-sm ${className}`}>
    <AnimatedCounter
      value={value}
      className="block text-4xl sm:text-5xl font-extrabold text-[#006316] leading-none mb-3"
    />
    <span className="block text-[13px] font-medium text-slate-600 leading-normal">{label}</span>
  </div>
);

export const PublicLandingPage: React.FC<PublicLandingPageProps> = ({
  events,
  tpqPrograms = [],
  communities,
  disabilities = [],
  eventCategories = [],
  users = [],
  currentUser,
  appSettings,
  onOpenLogin,
  onRegisterSuccess,
  onNavigateToDashboard,
  onLogAction,
  selectedEventIdFromMap,
  onClearSelectedEventId,
  onAddNewCommunity,
}) => {
  // Program TPQ yang sudah disetujui + diizinkan publikasi (tampil di homepage dan peta)
  const publishedTPQ = useMemo(() => tpqPrograms.filter(isTPQPublished), [tpqPrograms]);
  const mapEvents = useMemo(
    () => [...events, ...publishedTPQ.filter(p => Number(p.latitude) && Number(p.longitude)).map(tpqToMapItem)],
    [events, publishedTPQ]
  );

  // Hitung cakupan provinsi dari data yang menjadi sumber Peta Lokasi.
  // Hanya lokasi dengan koordinat dan nama provinsi yang valid yang dihitung.
  // Nama provinsi dinormalisasi agar variasi spasi/huruf tidak dihitung ganda.
  const cakupanProvinsiPeta = useMemo(() => {
    const provinsi = mapEvents
      .filter(item => Number(item.latitude) && Number(item.longitude))
      .map(item => String(item.provinsi || '').trim().replace(/\\s+/g, ' ').toLowerCase())
      .filter(Boolean);

    return new Set(provinsi).size;
  }, [mapEvents]);
  const openTPQFromMap = (mapId: string) => {
    const found = publishedTPQ.find(p => p.id === tpqIdFromMapId(mapId));
    if (found) openTPQPage(found.id);
  };

  // Dynamic Event Categories
  const [categoriesList, setCategoriesList] = useState<EventCategory[]>(eventCategories || []);

  useEffect(() => {
    if (eventCategories && eventCategories.length > 0) {
      setCategoriesList(eventCategories);
    }
  }, [eventCategories]);

  useEffect(() => {
    if (!eventCategories || eventCategories.length === 0) {
      fetch('/api/event-categories')
        .then(res => res.json())
        .then(data => {
          const items = data.categories || data.data || [];
          if (items.length > 0) setCategoriesList(items);
        })
        .catch(console.error);
    }
  }, []);

  // Statistik publik: catat kunjungan lebih dulu, lalu ambil angka terbaru dari database
  const [totalPeserta, setTotalPeserta] = useState(0);
  const [totalPengunjung, setTotalPengunjung] = useState(0);
  useEffect(() => {
    let batal = false;
    (async () => {
      try { await catatKunjungan(); } catch (err) { console.error(err); }
      try {
        const res = await fetch('/api/public/stats');
        const data = res.ok ? await res.json() : null;
        if (batal || !data) return;
        const peserta = Number(data.totalPeserta);
        const pengunjung = Number(data.totalPengunjung);
        if (Number.isFinite(peserta)) setTotalPeserta(peserta);
        if (Number.isFinite(pengunjung)) setTotalPengunjung(pengunjung);
      } catch (err) {
        console.error(err);
      }
    })();
    return () => { batal = true; };
  }, []);

  const activeEventCategories = useMemo(() => {
    const active = categoriesList.filter(c => c.isAktif !== false);
    if (active.length > 0) return active;
    return [
    ];
  }, [categoriesList]);
  const activeEvents = useMemo(() => {
    return events
      .filter(e => (e.isAktif || e.status === 'disetujui') && isEventVisibleToPublic(e))
      .map(ev => {
        // Resolve latest user data (organizationLogo and organizationName)
        const matchedUser = users.find(
          u =>
            (u.id && (u.id === ev.mitraId || u.id === ev.mitraIdString)) ||
            (u.organizationName && ev.mitraOrg && u.organizationName.toLowerCase() === ev.mitraOrg.toLowerCase()) ||
            (u.name && ev.mitraName && u.name.toLowerCase() === ev.mitraName.toLowerCase())
        );

        const enrichedLogo = matchedUser?.organizationLogo || ev.mitraLogo || ev.logoUrl;
        const enrichedOrg = matchedUser?.organizationName || ev.mitraOrg || ev.mitraName;

        return {
          ...ev,
          mitraLogo: enrichedLogo,
          logoUrl: enrichedLogo,
          mitraOrg: enrichedOrg,
        };
      });
  }, [events, users]);

  // Jumlah seluruh Event aktif/disetujui + Pendidikan TPQ yang sudah
  // disetujui dan diizinkan untuk dipublikasikan.
  // Kedua jenis kegiatan dijumlahkan agar 1 Event + 1 TPQ = 2.
  const totalKegiatanBerlangsung = useMemo(() => {
    return activeEvents.length + publishedTPQ.length;
  }, [activeEvents, publishedTPQ]);

  // Search & Filter States
  const [heroSearch, setHeroSearch] = useState('');
  const [heroLocation, setHeroLocation] = useState('');

  const [filterKeyword, setFilterKeyword] = useState('');
  const [filterCategory, setFilterCategory] = useState('Semua');
  const [filterDisability, setFilterDisability] = useState('Semua');
  const [filterCity, setFilterCity] = useState('Semua');
  const EVENTS_CATALOG_PER_PAGE = 6;
  const [eventCatalogCurrentPage, setEventCatalogCurrentPage] = useState(1);

  const [facilityJBI, setFacilityJBI] = useState(false);
  const [facilityWheelchair, setFacilityWheelchair] = useState(false);
  const [facilityBraille, setFacilityBraille] = useState(false);
  const [facilityOnline, setFacilityOnline] = useState(false);

  // Dropdown navbar Event (ToT / Pelatihan / Lomba Umum)
  const [eventTipe, setEventTipe] = useState<TipeEvent>('semua');
  const [isEventDropdownOpen, setIsEventDropdownOpen] = useState(false);
  const eventDropdownRef = useRef<HTMLDivElement>(null);
  const [isMobileEventOpen, setIsMobileEventOpen] = useState(false);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (eventDropdownRef.current && !eventDropdownRef.current.contains(e.target as Node)) {
        setIsEventDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Dropdown navbar Artikel (Braille / Isyarat > Pedoman / Panduan / Kosa Isyarat)
  const [isArtikelDropdownOpen, setIsArtikelDropdownOpen] = useState(false);
  const [expandedArtikelGroup, setExpandedArtikelGroup] = useState<string | null>(null);
  const [isMobileArtikelOpen, setIsMobileArtikelOpen] = useState(false);
  const [expandedMobileArtikelGroup, setExpandedMobileArtikelGroup] = useState<string | null>(null);
  const artikelDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideArtikel = (e: MouseEvent) => {
      if (artikelDropdownRef.current && !artikelDropdownRef.current.contains(e.target as Node)) {
        setIsArtikelDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideArtikel);
    return () => document.removeEventListener('mousedown', handleOutsideArtikel);
  }, []);

  // Map Filter state
  const [mapSearch, setMapSearch] = useState('');
  const [mapCategory, setMapCategory] = useState<'all' | 'tunanetra' | 'tuli' | 'tunadaksa' | 'intelektual'>('all');

  // Enhanced Contact Form State
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactTopic, setContactTopic] = useState('Informasi Pendaftaran Kegiatan');
  const [contactSenderRole, setContactSenderRole] = useState<'peserta' | 'pendamping' | 'mitra' | 'umum'>('peserta');
  const [contactDisabilityType, setContactDisabilityType] = useState('Semua / Umum');
  const [contactMessage, setContactMessage] = useState('');
  const [contactDisabilityFormat, setContactDisabilityFormat] = useState(false);
  const [contactSuccess, setContactSuccess] = useState(false);
  const [contactLoading, setContactLoading] = useState(false);
  // Anti-spam: honeypot (harus tetap kosong) dan waktu formulir mulai diisi.
  const [contactHoneypot, setContactHoneypot] = useState('');
  const contactStartedAt = useRef<number>(Date.now());
  const [contactTicketId, setContactTicketId] = useState('');
  const [copiedContactItem, setCopiedContactItem] = useState<string | null>(null);
  const [activeContactFaq, setActiveContactFaq] = useState<number | null>(null);

  // Halaman Artikel (#artikel, #artikel/braille, #artikel/isyarat/kosa-isyarat, #artikel/<slug>)
  const [articleRoute, setArticleRoute] = useState(() => parseArticleHash(window.location.hash));
  // Halaman Pendaftaran Mitra (#mitra/daftar)
  const [mitraRegOpen, setMitraRegOpen] = useState(() => parseMitraRegistrationHash(window.location.hash));
  useEffect(() => {
    const onHashChange = () => {
      setArticleRoute(parseArticleHash(window.location.hash));
      setMitraRegOpen(parseMitraRegistrationHash(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Setelah kembali dari halaman artikel ke landing page, gulir ke section sesuai hash (#kontak-kami, dll.)
  useEffect(() => {
    if (articleRoute.open || mitraRegOpen) return;
    const target = window.location.hash.slice(1);
    if (!target) return;
    const t = setTimeout(() => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth' }), 80);
    return () => clearTimeout(t);
  }, [articleRoute.open, mitraRegOpen]);

  // Penanda menu navbar sesuai bagian yang sedang dilihat (scroll spy)
  const [activeSection, setActiveSection] = useState<string>('beranda');
  useEffect(() => {
    if (articleRoute.open || mitraRegOpen) return;
    const sectionIds = ['tentang-kami', 'katalog-event', 'program-tpq', 'peta-lokasi', 'mitra', 'kontak-kami'];
    const OFFSET = 140; // tinggi navbar (80px) + sedikit ruang
    let frame = 0;

    const update = () => {
      frame = 0;
      let current = '';
      for (const sid of sectionIds) {
        const el = document.getElementById(sid);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= OFFSET && rect.bottom > OFFSET) current = sid;
      }
      // Masih di atas bagian pertama (hero): tandai Beranda
      if (!current) {
        const pertama = document.getElementById('tentang-kami');
        if (pertama && pertama.getBoundingClientRect().top > OFFSET) current = 'beranda';
      }
      // Mentok di dasar halaman: tandai bagian Kontak
      if (!current && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        const kontak = document.getElementById('kontak-kami');
        if (kontak && kontak.getBoundingClientRect().top < window.innerHeight) current = 'kontak-kami';
      }
      setActiveSection(prev => (prev === current ? prev : current));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [articleRoute.open, mitraRegOpen]);

  // Registration & Detail Modal State
  const [activeModalEvent, setActiveModalEvent] = useState<TrainingProposal | null>(null);
  const [modalStep, setModalStep] = useState<'detail' | 'form' | 'finished_status'>('detail');
  const [regName, setRegName] = useState('');
  const [regWa, setRegWa] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regAge, setRegAge] = useState('');
  const [regDisability, setRegDisability] = useState<string>('tunanetra');
  const [regFacilities, setRegFacilities] = useState<string[]>([]);
  const [regNotes, setRegNotes] = useState('');
  const [isSubmittingReg, setIsSubmittingReg] = useState(false);
  const [lastRegistered, setLastRegistered] = useState<Participant | null>(null);

  // Scroll to top visibility state
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 280);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Language Switcher State (Indonesian & English)
  const [currentLang, setCurrentLang] = useState<'id' | 'en'>('id');
  const [isLangDropdownOpen, setIsLangDropdownOpen] = useState(false);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (langDropdownRef.current && !langDropdownRef.current.contains(e.target as Node)) {
        setIsLangDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Mobile Nav Drawer
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  // Pilih tipe event dari dropdown navbar: saring katalog lalu gulir ke section katalog
  const handleSelectEventTipe = (tipe: TipeEvent, quranJenis: QuranJenis | null = null) => {
    setEventTipe(tipe);
    // Dari menu Qur’an Isyarat / Qur’an Braille: isi juga filter "Kategori Peserta" (Tuli / Tunanetra)
    if (quranJenis) {
      const dis = cariDisabilitasQuran(quranJenis, activeDisabilities);
      if (dis) setFilterDisability(dis.kode);
    }
    setIsEventDropdownOpen(false);
    setIsMobileEventOpen(false);
    setIsMobileNavOpen(false);
    const dariArtikel = parseArticleHash(window.location.hash).open || parseMitraRegistrationHash(window.location.hash);
    if (dariArtikel) window.location.hash = 'katalog-event';
    setTimeout(
      () => document.getElementById('katalog-event')?.scrollIntoView({ behavior: 'smooth' }),
      dariArtikel ? 250 : 50
    );
  };

  // Filter Program TPQ dari menu navbar (Tunanetra / tuli / Tunanetra Dan tuli)
  const [tpqPesertaRequest, setTpqPesertaRequest] = useState<{ label: string; n: number } | null>(null);
  const handleTpqSelect = (jenisPeserta: string) => {
    setTpqPesertaRequest(prev => ({ label: jenisPeserta, n: (prev?.n ?? 0) + 1 }));
    const dariArtikel = parseArticleHash(window.location.hash).open || parseMitraRegistrationHash(window.location.hash);
    if (dariArtikel) window.location.hash = 'program-tpq';
    setTimeout(() => document.getElementById('program-tpq')?.scrollIntoView({ behavior: 'smooth' }), dariArtikel ? 250 : 50);
  };

  // Qur’an Isyarat / Qur’an Braille > Pendidikan: saring Program TPQ sesuai jenis peserta (Tuli / Tunanetra)
  const handleQuranPendidikan = (jenis: QuranJenis) => {
    const group = TPQ_MENU.find(g => g.select?.jenis === jenis || g.children?.some(c => c.jenis === jenis));
    setIsMobileNavOpen(false);
    if (group) handleTpqSelect(group.label);
  };


  // Mitra Feature States
  const [selectedMitraDetail, setSelectedMitraDetail] = useState<QuranCommunity | null>(null);
  // Master kategori disabilitas dari Dashboard Admin
  const [disabilityCategories, setDisabilityCategories] = useState<any[]>([]);
  


  useEffect(() => {
    const loadDisabilityCategories = async () => {
      try {
        const response = await fetch('/api/disabilities');

        if (!response.ok) {
          throw new Error('Gagal mengambil kategori disabilitas');
        }

        const data = await response.json();

        const categories = Array.isArray(data.disabilities)
          ? data.disabilities
          : Array.isArray(data.data)
            ? data.data
            : [];

        // Hanya kategori yang aktif yang ditampilkan di halaman publik
        setDisabilityCategories(
          categories.filter((item: any) => item.isAktif !== false)
        );
      } catch (error) {
        console.error('Gagal memuat kategori disabilitas:', error);
        setDisabilityCategories([]);
      }
    };

    loadDisabilityCategories();
  }, []);



  // Active disabilities list from master data (props or fetched from dashboard/database)
  const activeDisabilities = useMemo(() => {
    if (disabilities && disabilities.length > 0) {
      return disabilities.filter(d => d.isAktif !== false);
    }
    if (disabilityCategories && disabilityCategories.length > 0) {
      return disabilityCategories.filter(d => d.isAktif !== false);
    }
    return [];
  }, [disabilities, disabilityCategories]);

  // Mitra communities are displayed directly without landing-page filters.
  const filteredMitra = communities;
  const MITRA_PER_PAGE = 6;
  const [mitraCurrentPage, setMitraCurrentPage] = useState(1);
  const mitraTotalPages = Math.max(1, Math.ceil(filteredMitra.length / MITRA_PER_PAGE));
  const paginatedMitra = filteredMitra.slice(
    (mitraCurrentPage - 1) * MITRA_PER_PAGE,
    mitraCurrentPage * MITRA_PER_PAGE
  );

  useEffect(() => {
    setMitraCurrentPage(1);
  }, [communities]);

  // Keep regDisability in sync with available active disabilities
  React.useEffect(() => {
    if (activeDisabilities.length > 0 && !activeDisabilities.some(d => d.kode === regDisability)) {
      setRegDisability(activeDisabilities[0].kode);
    }
  }, [activeDisabilities, regDisability]);

  // If event selected from outside
  React.useEffect(() => {
    if (selectedEventIdFromMap) {
      const target = activeEvents.find(e => e.id === selectedEventIdFromMap);
      if (target) {
        openEventPage(target.id, 'detail');
        setActiveModalEvent(null);
        setModalStep('detail');
        if (onClearSelectedEventId) onClearSelectedEventId();
      }
    }
  }, [selectedEventIdFromMap, activeEvents, onClearSelectedEventId]);

  // Cities extracted
  const cities = useMemo(() => {
    const cityMap = new Map<string, string>();

    activeEvents.forEach(event => {
      const rawCity = String(event.kota || '').trim();

      if (!rawCity) return;

      const normalizedCity = rawCity
        .replace(/\s+/g, ' ')
        .toLowerCase();

      if (!cityMap.has(normalizedCity)) {
        cityMap.set(normalizedCity, rawCity);
      }
    });

    return [
      'Semua',
      ...Array.from(cityMap.values()).sort((a, b) =>
        a.localeCompare(b, 'id')
      ),
    ];
  }, [activeEvents]);

  // Keep filterCategory in sync if a category was deleted or renamed by Super Admin
  useEffect(() => {
    if (filterCategory !== 'Semua' && activeEventCategories.length > 0) {
      const exists = activeEventCategories.some(
        c => c.kode.toLowerCase() === filterCategory.toLowerCase() ||
          c.nama.toLowerCase() === filterCategory.toLowerCase()
      );
      if (!exists) {
        setFilterCategory('Semua');
      }
    }
  }, [activeEventCategories, filterCategory]);

  // Filtered Events logic
  const filteredEvents = useMemo(() => {
    return activeEvents.filter(ev => {
      // Hero search
      if (heroSearch.trim()) {
        const query = heroSearch.toLowerCase();
        const matchesHero = ev.namaKegiatan.toLowerCase().includes(query) ||
          ev.deskripsiPelatihan.toLowerCase().includes(query) ||
          ev.jenisEvent.toLowerCase().includes(query);
        if (!matchesHero) return false;
      }
      if (heroLocation.trim()) {
        const loc = heroLocation.toLowerCase();
        const matchesLoc = ev.kota.toLowerCase().includes(loc) ||
          ev.lokasiDanAlamat.toLowerCase().includes(loc);
        if (!matchesLoc) return false;
      }

      // Filter box keyword
      if (filterKeyword.trim()) {
        const query = filterKeyword.toLowerCase();
        const matchesKw = ev.namaKegiatan.toLowerCase().includes(query) ||
          ev.deskripsiPelatihan.toLowerCase().includes(query);
        if (!matchesKw) return false;
      }

      // Filter category berdasarkan ID kategori event dari database
      if (filterCategory !== 'Semua') {
        const selectedCat = activeEventCategories.find(
          c =>
            String(c.kode || '').toLowerCase() === filterCategory.toLowerCase() ||
            String(c.nama || '').toLowerCase() === filterCategory.toLowerCase() ||
            String(c.id || '') === filterCategory
        );

        if (selectedCat) {
          const eventCategoryId = String(
            (ev as any).eventCategoryId ||
            (ev as any).eventCategoryIdString ||
            ''
          ).trim();

          const selectedCategoryId = String(
            selectedCat.id || ''
          ).trim();

          // Event hanya boleh lolos jika ID kategori event
          // sama persis dengan ID kategori yang dipilih.
          if (
            !eventCategoryId ||
            !selectedCategoryId ||
            eventCategoryId !== selectedCategoryId
          ) {
            return false;
          }
        } else {
          return false;
        }
      }

      // Filter disability berdasarkan ID master disabilitas di database
      if (filterDisability !== 'Semua') {
        const selectedDis = activeDisabilities.find(
          d =>
            String(d.kode || '').toLowerCase() === filterDisability.toLowerCase() ||
            String(d.nama || '').toLowerCase() === filterDisability.toLowerCase() ||
            String(d.id || '') === filterDisability
        );

        if (selectedDis) {
          // Event menyimpan relasi langsung ke master disabilities
          // melalui training_proposals.disability_id_string
          const eventDisabilityId = String((ev as any).disabilityId || '').trim();
          const selectedDisabilityId = String(selectedDis.id || '').trim();

          // Untuk kategori disabilitas tertentu:
          // HARUS cocok berdasarkan ID, bukan berdasarkan kata di deskripsi.
          if (eventDisabilityId !== selectedDisabilityId) {
            return false;
          }
        } else {
          return false;
        }
      }

      // Filter city berdasarkan field kota event dari database
      if (filterCity !== 'Semua') {
        const eventCity = String(ev.kota || '')
          .trim()
          .replace(/\s+/g, ' ')
          .toLowerCase();

        const selectedCity = String(filterCity || '')
          .trim()
          .replace(/\s+/g, ' ')
          .toLowerCase();

        if (!eventCity || eventCity !== selectedCity) {
          return false;
        }
      }

      // Filter tipe event dari dropdown navbar (ToT / Pelatihan / Lomba)
      if (eventTipe !== 'semua') {
        const kat = activeEventCategories.find(
          c => String(c.id || '') === String((ev as any).eventCategoryId || (ev as any).eventCategoryIdString || '')
        );
        const teks = `${ev.jenisEvent || ''} ${ev.namaKegiatan || ''} ${kat?.nama || ''}`;
        if (!cocokTipeEvent(eventTipe, teks)) return false;
      }

      // Checkbox facilities
      if (facilityJBI) {
        const hasJBI = ev.kebutuhanPeserta.some(k => k.toLowerCase().includes('isyarat') || k.toLowerCase().includes('jbi'));
        if (!hasJBI) return false;
      }
      if (facilityWheelchair) {
        const hasWheelchair = ev.kebutuhanPeserta.some(k => k.toLowerCase().includes('kursi roda') || k.toLowerCase().includes('ramp'));
        if (!hasWheelchair) return false;
      }
      if (facilityBraille) {
        const hasBraille = ev.kebutuhanPeserta.some(k => k.toLowerCase().includes('braille') || k.toLowerCase().includes('netra'));
        if (!hasBraille) return false;
      }
      if (facilityOnline) {
        const isOnline = ev.lokasiDanAlamat.toLowerCase().includes('online') || ev.lokasiDanAlamat.toLowerCase().includes('daring') || ev.namaKegiatan.toLowerCase().includes('online');
        if (!isOnline) return false;
      }

      return true;
    }).sort((a, b) => compareEventsByDate(a, b));
  }, [
    activeEvents,
    heroSearch,
    heroLocation,
    filterKeyword,
    filterCategory,
    filterDisability,
    filterCity,
    eventTipe,
    activeDisabilities,
    activeEventCategories,
    facilityJBI,
    facilityWheelchair,
    facilityBraille,
    facilityOnline,
  ]);

  // Pagination Katalog Event: maksimal 6 kartu (3 kolom x 2 baris).
  // Diletakkan setelah filteredEvents dideklarasikan agar tidak terjadi TS2448/TS2454.
  const eventCatalogTotalPages = Math.max(1, Math.ceil(filteredEvents.length / EVENTS_CATALOG_PER_PAGE));
  const paginatedCatalogEvents = filteredEvents.slice(
    (eventCatalogCurrentPage - 1) * EVENTS_CATALOG_PER_PAGE,
    eventCatalogCurrentPage * EVENTS_CATALOG_PER_PAGE
  );

  // Kembali ke halaman pertama setiap kali pencarian atau filter berubah.
  useEffect(() => {
    setEventCatalogCurrentPage(1);
  }, [heroSearch, heroLocation, filterKeyword, filterCategory, filterDisability, filterCity, facilityJBI, facilityWheelchair, facilityBraille, facilityOnline, eventTipe, activeEvents]);

  const handleOpenDetailModal = (ev: TrainingProposal, step: 'detail' | 'form' = 'detail') => {
    openEventPage(ev.id, step);
    setActiveModalEvent(null);
    setModalStep(step);
    setLastRegistered(null);
    setRegName('');
    setRegWa('');
    setRegEmail('');
    setRegAge('');
    setRegNotes('');
    setRegFacilities([]);
  };

  const toggleRegFacility = (facility: string) => {
    setRegFacilities(prev =>
      prev.includes(facility) ? prev.filter(f => f !== facility) : [...prev, facility]
    );
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeModalEvent || !regName.trim() || !regWa.trim()) return;

    setIsSubmittingReg(true);
    try {
      const response = await fetch('/api/participants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: activeModalEvent.id,
          namaLengkap: regName.trim(),
          noWa: regWa.trim(),
          email: regEmail.trim(),
          usia: regAge ? parseInt(regAge, 10) : undefined,
          kategoriDisabilitas: regDisability,
          kebutuhanFasilitas: regFacilities,
          catatanKhusus: regNotes.trim(),
        }),
      });

      if (!response.ok) {
        throw new Error('Gagal mendaftarkan peserta.');
      }

      const resData = await response.json();
      const newParticipant: Participant = resData.participant || resData;
      setLastRegistered(newParticipant);
      onRegisterSuccess(newParticipant);

      // Instantly update active modal event quota so popup counter increases
      if (activeModalEvent) {
        setActiveModalEvent(prev => prev ? {
          ...prev,
          jumlahPendaftar: (Number(prev.jumlahPendaftar) || 0) + 1,
        } : null);
      }
      setModalStep('finished_status');

      if (onLogAction) {
        onLogAction(
          'Pendaftaran Mandiri Peserta',
          'participants',
          `Peserta "${newParticipant.namaLengkap}" berhasil mendaftar pada kegiatan "${activeModalEvent.namaKegiatan}".`,
          'success'
        );
      }
    } catch (err) {
      console.error(err);
      alert('Terjadi kesalahan saat mengirim pendaftaran. Silakan coba kembali.');
    } finally {
      setIsSubmittingReg(false);
    }
  };

  const handleCopyContact = (text: string, label: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedContactItem(label);
      setTimeout(() => setCopiedContactItem(null), 2500);
    }
  };

  const isOfficeOpenNow = useMemo(() => {
    // Operational hours: Mon-Fri 08:00 - 17:00 WIB (UTC+7)
    const now = new Date();
    const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
    const wibDate = new Date(utc + (3600000 * 7));
    const day = wibDate.getDay(); // 0 = Sun, 6 = Sat
    const hour = wibDate.getHours();
    return day >= 1 && day <= 5 && hour >= 8 && hour < 17;
  }, []);

  const [contactError, setContactError] = useState('');

  // ID perangkat acak yang disimpan di browser; server membatasi jumlah pesan per perangkat.
  const getDeviceId = () => {
    const KEY = 'contact_device_id';
    try {
      let id = window.localStorage.getItem(KEY) || '';
      if (!/^[A-Za-z0-9-]{16,64}$/.test(id)) {
        id = (window.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);
        window.localStorage.setItem(KEY, id);
      }
      return id;
    } catch {
      return `tmp-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactLoading) return;
    // Jeda di sisi browser: 2 menit antar pesan (server tetap memeriksa ulang).
    try {
      const last = Number(window.localStorage.getItem('contact_last_sent') || 0);
      const wait = 120000 - (Date.now() - last);
      if (last && wait > 0) { setContactError(`Pesan sudah terkirim dari perangkat ini. Tunggu ${Math.ceil(wait / 60000)} menit sebelum mengirim lagi.`); return; }
    } catch { /* abaikan */ }
    setContactLoading(true);
    setContactError('');
    try {
      const apiBase = (import.meta as any).env?.VITE_API_URL || '';
      const response = await fetch(`${apiBase}/api/public/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName,
          email: contactEmail,
          phone: contactPhone,
          topic: contactTopic,
          senderRole: contactSenderRole,
          disabilityType: contactDisabilityType,
          message: contactMessage,
          needsAccessibleFormat: contactDisabilityFormat,
          deviceId: getDeviceId(),
          formStartedAt: contactStartedAt.current,
          website: contactHoneypot,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ticketId) {
        throw new Error(data.error || 'Pesan gagal dikirim. Silakan coba lagi.');
      }
      try { window.localStorage.setItem('contact_last_sent', String(Date.now())); } catch { /* abaikan */ }
      setContactTicketId(data.ticketId);
      setContactSuccess(true);
    } catch (error) {
      setContactError(error instanceof Error ? error.message : 'Pesan gagal dikirim. Silakan coba lagi.');
    } finally {
      setContactLoading(false);
    }
  };

  const handleResetContactForm = () => {
    setContactSuccess(false);
    setContactError('');
    setContactName('');
    setContactEmail('');
    setContactPhone('');
    setContactMessage('');
    setContactDisabilityFormat(false);
  };

  // Penanda menu aktif: garis di bawah menu (putih bila navbar berwarna, hijau bila navbar putih)
  const activeNav = articleRoute.open ? 'artikel' : mitraRegOpen ? 'mitra' : activeSection;
  const navIsColored = !!appSettings?.topbarColor && appSettings.topbarColor !== '#ffffff';
  const navUnderline = navIsColored ? 'border-white' : 'border-[#006316]';
  const navItemClass = (key: string) =>
    `hover:opacity-80 transition-opacity pb-1 border-b-2 ${activeNav === key ? navUnderline : 'border-transparent'}`;
  const navMobileClass = (key: string) =>
    `px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors ${activeNav === key ? 'bg-emerald-50 text-[#006316] font-bold' : ''}`;

  // Beranda: kembali ke landing page (jika sedang di halaman artikel) dan gulir ke paling atas
  const goBeranda = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsMobileNavOpen(false);
    if (window.location.hash) {
      history.pushState(null, '', window.location.pathname + window.location.search);
    }
    setArticleRoute(parseArticleHash(''));
    setMitraRegOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Navbar dipakai bersama oleh landing page dan halaman Artikel agar tampilannya identik
  const navbar = (
      <nav
        className="sticky top-0 z-40 w-full border-b transition-colors shadow-2xs"
        style={{
          backgroundColor: appSettings?.topbarColor || '#ffffff',
          borderColor: appSettings?.topbarColor && appSettings.topbarColor !== '#ffffff' ? 'rgba(255,255,255,0.15)' : '#f1f5f9',
          color: appSettings?.topbarColor && appSettings.topbarColor !== '#ffffff' ? '#ffffff' : '#1e293b',
        }}
      >
        <div className="w-full px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
          {/* Logo & Brand Name: klik untuk kembali ke beranda */}
          <button
            type="button"
            onClick={goBeranda}
            aria-label="Kembali ke beranda"
            title="Kembali ke beranda"
            className="pub-nav-brand flex items-center gap-3 text-left cursor-pointer hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-lg"
          >
            {appSettings?.logo ? (
              <img
                src={appSettings.logo}
                alt={appSettings.applicationName || 'Logo Aplikasi'}
                className="w-10 h-10 object-contain"
              />
            ) : (
              <QuranEmblemLogo size="md" />
            )}
            <div className="flex flex-col">
              <span
                className={`pub-nav-title font-bold text-[17px] sm:text-[19px] tracking-tight leading-tight ${appSettings?.topbarColor && appSettings.topbarColor !== '#ffffff' ? 'text-white' : 'text-slate-900'
                  }`}
              >
                {appSettings?.applicationName || "Event for Disability to Qur'an"}
              </span>
              <span
                className={`text-[11px] font-medium hidden sm:inline ${appSettings?.topbarColor && appSettings.topbarColor !== '#ffffff' ? 'text-white/80' : 'text-slate-500'
                  }`}
              >
                {appSettings?.institutionSubtitle || "Platform Pelatihan & Pemberdayaan Sahabat Disabilitas"}
              </span>
            </div>
          </button>

          {/* Nav Items & Action Buttons */}
          <div className="pub-nav-right flex items-center gap-3 sm:gap-6">
            <div
              className={`pub-nav-menu hidden min-[1300px]:flex items-center gap-6 text-[14px] font-medium ${appSettings?.topbarColor && appSettings.topbarColor !== '#ffffff' ? 'text-white/90' : 'text-slate-600'
                }`}
            >
              <a href="#tentang-kami" className={navItemClass('tentang-kami')}>
                {currentLang === 'id' ? 'Tentang Kami' : 'About Us'}
              </a>

              {/* Dropdown Qur’an Isyarat & Qur’an Braille: jalan pintas ke Event, Pendidikan, dan Artikel */}
              <QuranNavMenu
                jenis="isyarat"
                label={currentLang === 'id' ? 'Qur’an Isyarat' : 'Sign Language Qur’an'}
                lang={currentLang}
                className={navItemClass('quran-isyarat')}
                onSelectEvent={(jenis, tipe) => handleSelectEventTipe(tipe, jenis)}
                onSelectPendidikan={handleQuranPendidikan}
              />
              <QuranNavMenu
                jenis="braille"
                label={currentLang === 'id' ? 'Qur’an Braille' : 'Braille Qur’an'}
                lang={currentLang}
                className={navItemClass('quran-braille')}
                onSelectEvent={(jenis, tipe) => handleSelectEventTipe(tipe, jenis)}
                onSelectPendidikan={handleQuranPendidikan}
              />

              {/* Dropdown Event: Training Of Trainer / Pelatihan / Lomba Umum */}
              <div ref={eventDropdownRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsEventDropdownOpen(prev => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={isEventDropdownOpen}
                  className={`${navItemClass('katalog-event')} inline-flex items-center gap-1 cursor-pointer`}
                >
                  <span>{currentLang === 'id' ? 'Kegiatan' : 'Find Events'}</span>
                  <Icon
                    name="keyboard_arrow_down"
                    className="text-[18px] leading-none transition-transform duration-200"
                    style={{ transform: isEventDropdownOpen ? 'rotate(180deg)' : 'none' }}
                    aria-hidden="true"
                  />
                </button>

                {isEventDropdownOpen && (
                  <div
                    role="menu"
                    aria-label="Pilihan Event"
                    className="absolute left-0 top-full mt-3 w-60 max-h-[min(70vh,32rem)] overflow-y-auto overscroll-contain bg-white rounded-2xl p-2 shadow-2xl border border-slate-100 z-50 animate-in fade-in-50 zoom-in-95 text-slate-800"
                  >
                    {EVENT_TIPE_MENU.map(item => (
                      <button
                        key={item.key}
                        type="button"
                        role="menuitem"
                        onClick={() => handleSelectEventTipe(item.key)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13.5px] font-semibold text-left transition-colors cursor-pointer ${
                          eventTipe === item.key ? 'bg-emerald-50 text-[#006316]' : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>{currentLang === 'id' ? item.id : item.en}</span>
                      </button>
                    ))}

                  </div>
                )}
              </div>

              <div className={navItemClass('program-tpq')}>
                <TpqNavMenu
                  variant="desktop"
                  label={currentLang === 'id' ? 'Pembelajaran' : 'Education'}
                  onSelect={handleTpqSelect}
                />
              </div>
              <a href="#peta-lokasi" className={navItemClass('peta-lokasi')}>
                {currentLang === 'id' ? 'Peta Lokasi' : 'Location Map'}
              </a>
              <a
                href="#mitra"
                onClick={(e) => {
                  e.preventDefault();
                  // Dari halaman pendaftaran Mitra: kembali ke landing page lalu gulir ke bagian Mitra
                  if (mitraRegOpen) { window.location.hash = 'mitra'; return; }
                  document.getElementById('mitra')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={navItemClass('mitra')}
              >
                {currentLang === 'id' ? 'Mitra' : 'Partners'}
              </a>
              <a href="#kontak-kami" className={navItemClass('kontak-kami')}>
                {currentLang === 'id' ? 'Kontak' : 'Contact'}
              </a>

              {/* Dropdown Artikel: Braille / Isyarat > Pedoman / Panduan / Kosa Isyarat */}
              <div ref={artikelDropdownRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsArtikelDropdownOpen(prev => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={isArtikelDropdownOpen}
                  className={`${navItemClass('artikel')} inline-flex items-center gap-1 cursor-pointer`}
                >
                  <span>{currentLang === 'id' ? 'Materi' : 'Articles'}</span>
                  <Icon
                    name="keyboard_arrow_down"
                    className="text-[18px] leading-none transition-transform duration-200"
                    style={{ transform: isArtikelDropdownOpen ? 'rotate(180deg)' : 'none' }}
                    aria-hidden="true"
                  />
                </button>

                {isArtikelDropdownOpen && (
                  <div
                    role="menu"
                    aria-label="Menu Materi"
                    className="absolute left-0 top-full mt-3 w-60 max-h-[min(70vh,32rem)] overflow-y-auto overscroll-contain bg-white rounded-2xl p-2 shadow-2xl border border-slate-100 z-50 animate-in fade-in-50 zoom-in-95 text-slate-800"
                  >
                    <a
                      href={articleHref()}
                      role="menuitem"
                      onClick={() => setIsArtikelDropdownOpen(false)}
                      className="block px-3 py-2.5 rounded-xl text-[13.5px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      {currentLang === 'id' ? 'Semua Materi' : 'All Articles'}
                    </a>
                    {ARTIKEL_MENU.map(g => (
                      <div key={g.jenis} className="mt-1">
                        <button
                          type="button"
                          role="menuitem"
                          aria-expanded={expandedArtikelGroup === g.jenis}
                          onClick={() => setExpandedArtikelGroup(prev => prev === g.jenis ? null : g.jenis)}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-[13.5px] font-bold text-[#006316] hover:bg-emerald-50 transition-colors ${expandedArtikelGroup === g.jenis ? 'bg-emerald-50' : ''}`}
                        >
                          <span>{g.label}</span>
                          <Icon name={expandedArtikelGroup === g.jenis ? 'expand_less' : 'expand_more'} className="text-[18px]" />
                        </button>
                        {expandedArtikelGroup === g.jenis && (
                          <div className="ml-3 pl-2 border-l-2 border-emerald-100">
                            {g.bagian.map(b => (
                              <a
                                key={b.key}
                                href={articleHref(g.jenis, b.key)}
                                role="menuitem"
                                onClick={() => setIsArtikelDropdownOpen(false)}
                                className="block px-3 py-2 rounded-xl text-[13px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                              >
                                {b.label}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Language Flag Dropdown */}
            <div ref={langDropdownRef} className="relative flex items-center">
              {/* Language Trigger */}
              <button
                type="button"
                onClick={() => setIsLangDropdownOpen((prev) => !prev)}
                className="flex items-center gap-1.5 py-1 px-1.5 rounded-md hover:bg-white/10 transition-colors cursor-pointer text-white select-none group"
                aria-label="Pilih Bahasa / Select Language"
                aria-expanded={isLangDropdownOpen}
                aria-haspopup="menu"
              >
                {currentLang === 'id' ? (
                  <IndonesiaFlag className="w-[21px] h-[14px]" />
                ) : (
                  <EnglandFlag className="w-[21px] h-[14px]" />
                )}

                <span className="font-extrabold text-[13.5px] text-white tracking-tight">
                  {currentLang === 'id' ? 'ID' : 'EN'}
                </span>

                <Icon name="keyboard_arrow_down" className="text-[18px] text-white/90 leading-none transition-transform duration-200" style={{
                    transform: isLangDropdownOpen ? 'rotate(180deg)' : 'none',
                  }} aria-hidden="true" />
              </button>

              {/* Language Selection Popup */}
              {isLangDropdownOpen && (
                <div
                  className="absolute left-0 sm:right-0 sm:left-auto top-full mt-2 w-60 bg-white rounded-2xl p-4 shadow-2xl border border-slate-100 z-50 animate-in fade-in-50 zoom-in-95 text-slate-800"
                  role="menu"
                  aria-label="Pilihan Bahasa"
                >
                  <div className="text-[14px] font-bold text-slate-900 mb-3 px-1">
                    Select Language
                  </div>

                  <div className="space-y-1">
                    {/* Bahasa Indonesia */}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setCurrentLang('id');
                        setIsLangDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[13.5px] font-bold transition-colors cursor-pointer ${currentLang === 'id'
                        ? 'text-[#005a36] bg-emerald-50/60'
                        : 'text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <IndonesiaFlag className="w-[21px] h-[14px]" />
                        <span>Bahasa Indonesia</span>
                      </div>

                      {currentLang === 'id' && (
                        <span
                          className="text-[#005a36] font-extrabold text-[15px]"
                          aria-label="Bahasa Indonesia dipilih"
                        >
                          ✓
                        </span>
                      )}
                    </button>

                    {/* English */}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setCurrentLang('en');
                        setIsLangDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[13.5px] font-bold transition-colors cursor-pointer ${currentLang === 'en'
                        ? 'text-[#005a36] bg-emerald-50/60'
                        : 'text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <EnglandFlag className="w-[21px] h-[14px]" />
                        <span>English</span>
                      </div>

                      {currentLang === 'en' && (
                        <span
                          className="text-[#005a36] font-extrabold text-[15px]"
                          aria-label="English dipilih"
                        >
                          ✓
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>


            {/* Tombol Login (hanya tampil jika belum login).
                Saat sudah login, kembali ke dashboard lewat tombol "Kembali ke Dashboard" di bar atas. */}
            {!currentUser && (
              <button
                onClick={() => onOpenLogin()}
                className={`px-5 py-2.5 rounded-xl text-[13px] sm:text-[14px] font-semibold transition-all cursor-pointer shadow-2xs border ${appSettings?.topbarColor && appSettings.topbarColor !== '#ffffff'
                  ? 'bg-white text-slate-900 border-white hover:bg-slate-100'
                  : 'bg-white border-slate-300 hover:border-slate-400 text-slate-800 hover:bg-slate-50'
                  }`}
              >
                Login
              </button>
            )}

            {/* Mobile Hamburger Menu Toggle */}
            <button
              type="button"
              onClick={() => setIsMobileNavOpen(!isMobileNavOpen)}
              className="min-[1300px]:hidden p-2 rounded-xl border border-slate-200/50 hover:bg-black/5 transition-colors cursor-pointer flex items-center justify-center text-slate-800"
              aria-label="Menu"
            >
              <Icon name={isMobileNavOpen ? 'close' : 'menu'} className="text-[24px]" />
            </button>
          </div>
        </div>

        {/* Mobile Navigation Dropdown Menu */}
        {isMobileNavOpen && (
          <div className="pub-mobile-nav-scroll min-[1300px]:hidden border-t border-slate-100 bg-white/95 backdrop-blur-md px-4 py-4 space-y-3 shadow-lg text-slate-800">
            <div className="flex flex-col space-y-1 text-[14px] font-medium text-slate-700">
              <a
                href="#tentang-kami"
                onClick={() => setIsMobileNavOpen(false)}
                className={navMobileClass('tentang-kami')}
              >
                Tentang Kami
              </a>

              {/* Dropdown Qur’an Isyarat & Qur’an Braille (mobile) */}
              <QuranNavMenu
                variant="mobile"
                jenis="isyarat"
                label="Qur’an Isyarat"
                className={navMobileClass('quran-isyarat')}
                onSelectEvent={(jenis, tipe) => handleSelectEventTipe(tipe, jenis)}
                onSelectPendidikan={handleQuranPendidikan}
                onNavigate={() => setIsMobileNavOpen(false)}
              />
              <QuranNavMenu
                variant="mobile"
                jenis="braille"
                label="Qur’an Braille"
                className={navMobileClass('quran-braille')}
                onSelectEvent={(jenis, tipe) => handleSelectEventTipe(tipe, jenis)}
                onSelectPendidikan={handleQuranPendidikan}
                onNavigate={() => setIsMobileNavOpen(false)}
              />

              {/* Dropdown Event (mobile) */}
              <div>
                <button
                  type="button"
                  onClick={() => setIsMobileEventOpen(prev => !prev)}
                  aria-expanded={isMobileEventOpen}
                  className={`w-full flex items-center justify-between cursor-pointer ${navMobileClass('katalog-event')}`}
                >
                  <span>Kegiatan</span>
                  <Icon name={isMobileEventOpen ? 'expand_less' : 'expand_more'} className="text-[20px]" />
                </button>
                {isMobileEventOpen && (
                  <div className="ml-3 mt-1 pl-3 border-l-2 border-emerald-100 flex flex-col space-y-1">
                    {EVENT_TIPE_MENU.map(item => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleSelectEventTipe(item.key)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-left text-[13.5px] cursor-pointer ${
                          eventTipe === item.key ? 'bg-emerald-50 text-[#006316] font-bold' : 'hover:bg-slate-100'
                        }`}
                      >
                        <span>{item.id}</span>
                      </button>
                    ))}

                  </div>
                )}
              </div>

              <TpqNavMenu
                variant="mobile"
                label="Pembelajaran"
                onSelect={handleTpqSelect}
                onNavigate={() => setIsMobileNavOpen(false)}
              />
              <a
                href="#peta-lokasi"
                onClick={() => setIsMobileNavOpen(false)}
                className={navMobileClass('peta-lokasi')}
              >
                Peta Lokasi
              </a>
              <a
                href="#mitra"
                onClick={(e) => {
                  setIsMobileNavOpen(false);
                  if (mitraRegOpen) { e.preventDefault(); window.location.hash = 'mitra'; return; }
                  document.getElementById('mitra')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={navMobileClass('mitra')}
              >
                Mitra
              </a>
              <a
                href="#kontak-kami"
                onClick={() => setIsMobileNavOpen(false)}
                className={navMobileClass('kontak-kami')}
              >
                Kontak
              </a>

              {/* Dropdown Artikel (mobile) */}
              <div>
                <button
                  type="button"
                  onClick={() => setIsMobileArtikelOpen(prev => !prev)}
                  aria-expanded={isMobileArtikelOpen}
                  className={`w-full flex items-center justify-between cursor-pointer ${navMobileClass('artikel')}`}
                >
                  <span>Materi</span>
                  <Icon name={isMobileArtikelOpen ? 'expand_less' : 'expand_more'} className="text-[20px]" />
                </button>
                {isMobileArtikelOpen && (
                  <div className="ml-3 mt-1 pl-3 border-l-2 border-emerald-100 flex flex-col space-y-1">
                    <a
                      href={articleHref()}
                      onClick={() => setIsMobileNavOpen(false)}
                      className="px-3 py-2 rounded-lg text-[13.5px] hover:bg-slate-100"
                    >
                      Semua Materi
                    </a>
                    {ARTIKEL_MENU.map(g => (
                      <div key={g.jenis}>
                        <button
                          type="button"
                          aria-expanded={expandedMobileArtikelGroup === g.jenis}
                          onClick={() => setExpandedMobileArtikelGroup(prev => prev === g.jenis ? null : g.jenis)}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-[13.5px] font-bold text-[#006316] hover:bg-emerald-50 ${expandedMobileArtikelGroup === g.jenis ? 'bg-emerald-50' : ''}`}
                        >
                          <span>{g.label}</span>
                          <Icon name={expandedMobileArtikelGroup === g.jenis ? 'expand_less' : 'expand_more'} className="text-[18px]" />
                        </button>
                        {expandedMobileArtikelGroup === g.jenis && (
                          <div className="ml-3 pl-2 border-l-2 border-emerald-100 flex flex-col">
                            {g.bagian.map(b => (
                              <a
                                key={b.key}
                                href={articleHref(g.jenis, b.key)}
                                onClick={() => setIsMobileNavOpen(false)}
                                className="px-3 py-2 rounded-lg text-[13px] hover:bg-slate-100"
                              >
                                {b.label}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
              {/* Mobile Language Switcher */}
              <div className="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-xl text-xs font-bold text-slate-700">
                <span className="text-slate-500">Pilih Bahasa / Language:</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCurrentLang('id')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all cursor-pointer ${currentLang === 'id' ? 'bg-[#005a36] text-white shadow-2xs' : 'bg-white text-slate-700 border border-slate-200'
                      }`}
                  >
                    <IndonesiaFlag className="w-[18px] h-[12px]" />
                    <span>ID</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentLang('en')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all cursor-pointer ${currentLang === 'en' ? 'bg-[#005a36] text-white shadow-2xs' : 'bg-white text-slate-700 border border-slate-200'
                      }`}
                  >
                    <EnglandFlag className="w-[18px] h-[12px]" />
                    <span>EN</span>
                  </button>
                </div>
              </div>


            </div>
          </div>
        )}
      </nav>
  );

  // Halaman Artikel: tampil menggantikan landing page saat hash = #artikel atau #artikel/...
  if (articleRoute.open) {
    return (
      <ArticlesPage
        slug={articleRoute.slug}
        jenis={articleRoute.jenis}
        bagian={articleRoute.bagian}
        currentLang={currentLang}
        appSettings={appSettings}
        navbar={navbar}
      />
    );
  }

  // Halaman Pendaftaran Mitra: tampil menggantikan landing page saat hash = #mitra/daftar
  if (mitraRegOpen) {
    return <MitraRegistrationPage appSettings={appSettings} navbar={navbar} />;
  }

  return (
    <div className="min-h-screen w-full flex flex-col font-sans bg-white text-slate-800">
      {/* 1. TOP NAVBAR (juga dipakai di halaman Artikel) */}
      {navbar}

      {/* 2. HERO SECTION - With dynamic background support when set in ApplicationSettings */}
      <div
        className={`w-full relative transition-all min-h-[calc(100vh-5rem)] flex items-center ${appSettings?.headerBgImage ? 'py-12 md:py-16' : 'pt-12 pb-16'
          }`}

        style={
          appSettings?.headerBgImage
            ? {
              backgroundImage: `url(${appSettings.headerBgImage})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }
            : undefined
        }
      >
        {/* Overlay Layer when Background Photo is active */}
        {appSettings?.headerBgImage && (
          <div
            className={`absolute inset-0 pointer-events-none transition-all ${appSettings.headerBgOverlay === 'none'
              ? 'bg-black/35'
              : appSettings.headerBgOverlay === 'light'
                ? 'bg-white/85 backdrop-blur-[2px]'
                : 'bg-gradient-to-t from-slate-950/90 via-slate-950/75 to-slate-900/65 backdrop-blur-[1px]'
              }`}
          />
        )}

        <section className="relative z-10 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto text-center flex flex-col items-center">
          {/* Logo Hero Component */}
          <div className="flex flex-col items-center justify-center mb-6">
            {appSettings?.logo ? (
              <img
                src={appSettings.logo}
                alt={appSettings.applicationName || 'Logo Aplikasi'}
                className="w-38 h-38 sm:w-48 sm:h-48 object-contain"
              />
            ) : (
              <div className="p-3.5 bg-white/95 backdrop-blur-xs rounded-2xl shadow-md border border-slate-200/80 inline-flex items-center justify-center hover:scale-105 transition-transform">
                <QuranEmblemLogo size="lg" />
              </div>
            )}
          </div>

          {/* Large Bold Headline */}
        <h1
          className={`w-full max-w-full px-4 sm:px-0 mx-auto text-center sm:text-left
            text-[1.6rem] min-[375px]:text-[1.85rem] sm:text-5xl md:text-[54px]
            font-extrabold tracking-tight
            leading-[1.3] sm:leading-[1.15]
            mb-5 break-words text-balance ${
              appSettings?.headerBgImage && appSettings.headerBgOverlay !== 'light'
                ? 'text-white drop-shadow-md'
                : 'text-slate-900'
            }`}
        >
          <span className="block">{appSettings?.heroTitleLine1?.trim() || 'PUSAT LAYANAN INFORMASI'}</span>
          <span
            className={`block mt-1.5 sm:mt-0 ${
              appSettings?.headerBgImage && appSettings.headerBgOverlay !== 'light'
                ? 'text-amber-300'
                : 'text-slate-900'
            }`}
          >
            {appSettings?.heroTitleLine2?.trim() || "AL-QUR'AN BAGI DISABILITAS"}
          </span>
        </h1>

          {/* Subtitle */}
          <h2
            className={`text-[14px] sm:text-[16px] max-w-3xl leading-relaxed mb-4 ${appSettings?.headerBgImage && appSettings.headerBgOverlay !== 'light'
              ? 'text-slate-100 drop-shadow-xs font-medium'
              : 'text-slate-600'
              }`}
          >
           Platform yang Menghubungkan Peserta dengan Penyelenggara Pembelajaran Al-Qur'an Braille dan Isyarat, Menyediakan Informasi Kegiatan Pelatihan, Pendidikan dan Materi Pembelajaran.
          </h2>
        </section>
      </div>

      {/* 3. SECTION: TENTANG DISABILITY EVENT PLATFORM */}
      <section
        id="tentang-kami"
        className="w-full bg-[#F4F8F3] border-t border-[#DCE8DE]"
      >
        <div className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">

          {/* Section Pill Badge */}
          <div className="mb-4">
            <span className="inline-block px-3.5 py-1 rounded-full bg-white/10 text-white text-[12px] font-semibold tracking-wide border border-white/20">
              Tentang Disability Event Platform
            </span>
          </div>

          {/* Headline & Description */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start mb-12">

            <div className="lg:col-span-7">
              <h1 className="text-2xl sm:text-4xl font-extrabold text-[#006316] tracking-tight leading-tight">
                {appSettings?.aboutHeading?.trim() || "PUSAT LAYANAN INFORMASI AL-QUR'AN BAGI DISABILITAS"}
              </h1>
            </div>

            <div className="lg:col-span-5 flex flex-col justify-between h-full">
              <h2 className="text-[14px] sm:text-[15px] text-[#006316] leading-relaxed mb-4">
                {appSettings?.aboutDescription?.trim() || "Mendorong Pemetaan Akses Pembelajaran Al-Qur'an yang Inklusif Melalui Kolaborasi, Integrasi Data, dan Penguatan Ekosistem Pembelajaran Bagi Semua Kalangan."}
              </h2>

              <div className="flex flex-wrap items-center gap-3">
                <a
                  href="#katalog-event"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#006316] text-white hover:bg-[#004D11] text-[13px] font-semibold transition-all shadow-sm"
                >
                  <span>Jelajahi Event Pelatihan</span>
                </a>
                <a
                  href="#program-tpq"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#006316] border border-[#006316]/40 hover:bg-emerald-50 text-[13px] font-semibold transition-all"
                >
                  <span>Lihat Katalog Pendidikan</span>
                </a>
              </div>
            </div>

          </div>

          {/* Counter Metrics: 6 kartu (3 kartu per baris) */}
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-4 sm:gap-6 mb-12">
            <StatCard
              className="sm:col-span-2"
              value={activeEvents.length}
              label="Event Terdaftar"
            />
            <StatCard
              className="sm:col-span-2"
              value={publishedTPQ.length}
              label="Pembelajaran Terdaftar"
            />
            <StatCard
              className="sm:col-span-2"
              value={cakupanProvinsiPeta}
              label="Cakupan Provinsi Event & Pembelajaran"
            />
            <StatCard
              className="sm:col-span-2"
              value={totalPeserta}
              label="Peserta yang telah Bergabung"
            />
            <StatCard
              className="sm:col-span-2"
              value={communities.length}
              label="Mitra yang telah Bergabung"
            />
            <StatCard
              className="sm:col-span-2"
              value={totalPengunjung}
              label="Total Pengunjung Website"
            />
          </div>

          {/* Two Cards: Visi Kami & Misi Kami */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">

            {/* Visi Kami */}
            <div className="bg-white border border-white/20 rounded-3xl p-6 sm:p-8 shadow-sm">

              <div className="flex items-center gap-2.5 mb-4">


                <h3 className="text-[19px] sm:text-[21px] font-bold text-slate-900">
                  Visi Kami
                </h3>
              </div>

              <p className="text-[14px] text-slate-600 leading-relaxed">
                {appSettings?.visiText?.trim() || DEFAULT_VISI_TEXT}
              </p>

            </div>

            {/* Misi Kami */}
            <div className="bg-white border border-white/20 rounded-3xl p-6 sm:p-8 shadow-sm">

              <div className="flex items-center gap-2.5 mb-4">

                <h3 className="text-[19px] sm:text-[21px] font-bold text-slate-900">
                  Misi Kami
                </h3>
              </div>

              <ul className="space-y-3 text-[14px] text-slate-600 leading-relaxed">
                {(appSettings?.misiText?.trim() || DEFAULT_MISI_TEXT)
                  .split(/\r?\n/)
                  .map(line => line.trim().replace(/^\d+[.)]\s*/, ''))
                  .filter(Boolean)
                  .map((line, index) => (
                    <li key={index} className="flex items-start gap-2.5">
                      <span>{index + 1}. {line}</span>
                    </li>
                  ))}
              </ul>

            </div>

          </div>

        </div>
      </section>

      

      {/* 5. SECTION: EKSPLORASI PELATIHAN INKLUSIF - KATALOG EVENT */}
      <section id="katalog-event" className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="mb-6">
          <span className="text-[11px] font-extrabold uppercase tracking-widest text-slate-400 block mb-1">
            TELUSURI KEGIATAN AL-QUR’AN INKLUSIF
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-2">
            Katalog Kegiatan
          </h2>
          <p className="text-[14px] text-slate-600">
            Temukan kegiatan yang sesuai dengan minat dan kebutuhan Anda.
          </p>
        </div>

              {/* Filter Card: "Saring Berdasarkan Kebutuhan" */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 shadow-xs mb-8">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2">
            <Icon name="tune" className="text-slate-700 text-[20px]" />
            <h3 className="text-[15px] font-bold text-slate-900">
              Saring Berdasarkan Kebutuhan & Sasaran
            </h3>
          </div>

          <button
            type="button"
            onClick={() => {
              setFilterKeyword('');
              setFilterCategory('Semua');
              setFilterDisability('Semua');
              setFilterCity('Semua');
              setFacilityJBI(false);
              setFacilityWheelchair(false);
              setFacilityBraille(false);
              setFacilityOnline(false);
              setHeroSearch('');
              setHeroLocation('');
              setEventTipe('semua');
            }}
            className="px-3.5 py-2 text-[12px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            Reset
          </button>
        </div>

        {/* Penanda tipe event yang aktif dari dropdown navbar */}
        {eventTipe !== 'semua' && (
          <div className="mb-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-[12px] font-semibold text-[#006316]">
            <Icon name="filter_alt" className="text-[16px]" />
            <span>
              Tipe Event: {EVENT_TIPE_MENU.find(m => m.key === eventTipe)?.id}
            </span>
            <button
              type="button"
              onClick={() => setEventTipe('semua')}
              aria-label="Hapus filter tipe event"
              className="ml-1 hover:text-emerald-900 cursor-pointer"
            >
              <Icon name="close" className="text-[16px]" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

          {/* Kata Kunci */}
          <div>
            <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
              Kata Kunci
            </label>

            <input
              type="text"
              value={filterKeyword}
              onChange={e => setFilterKeyword(e.target.value)}
              placeholder="Judul pelatihan..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-800"
            />
          </div>

          {/* Kategori Event */}
          <div>
            <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
              Kategori Kegiatan
            </label>

            <select
              value={filterCategory}
              onChange={e => setFilterCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[13px] text-slate-800 focus:outline-none focus:border-slate-800"
            >
              <option value="Semua">
                Semua Kategori ({activeEventCategories.length})
              </option>

              {activeEventCategories.map(cat => (
                <option key={cat.id || cat.kode} value={cat.kode || cat.nama}>
                  {cat.nama}
                </option>
              ))}
            </select>
          </div>

          {/* Kategori Sasaran / Peserta */}
          <div>
            <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
              Kategori Peserta
            </label>

            <select
              value={filterDisability}
              onChange={e => setFilterDisability(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[13px] text-slate-800 focus:outline-none focus:border-slate-800"
            >
              <option value="Semua">
                Semua
              </option>

              {activeDisabilities.map(dis => (
                <option key={dis.id || dis.kode} value={dis.kode}>
                  {dis.nama}
                </option>
              ))}
            </select>
          </div>

          {/* Kota / Pelaksanaan */}
          <div>
            <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
              Kota / Pelaksanaan
            </label>

            <select
              value={filterCity}
              onChange={e => setFilterCity(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[13px] text-slate-800 focus:outline-none focus:border-slate-800"
            >
              {cities.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

        </div>
      </div>
        {/* Found Count text */}
        <div className="mb-6 flex items-center justify-between">
          <span className="text-[13px] font-semibold text-slate-600">
            Ditemukan <strong className="text-slate-900">{filteredEvents.length}</strong> event pelatihan
          </span>
        </div>

        {/* Event Cards List (Horizontal Layout matching Screenshot 1) */}
        {filteredEvents.length === 0 ? (
          <div className="bg-slate-50 border border-slate-200 rounded-3xl p-12 text-center">
            <Icon name="event_busy" className="text-[48px] text-slate-400 mb-3" />
            <h4 className="text-[16px] font-bold text-slate-800">Tidak ada event yang sesuai</h4>
            <p className="text-[13px] text-slate-500 mt-1 max-w-sm mx-auto">
              Coba sesuaikan kata kunci pencarian atau ubah pilihan filter fasilitas.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {paginatedCatalogEvents.map(event => (
              <div
                key={event.id}
                className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs hover:shadow-md transition-all flex flex-col items-start gap-4 group h-full"
              >
                {/* Left: Partner / Event Logo Container - Perfectly Fitted */}
                <div className="w-24 sm:w-28 h-20 sm:h-22 shrink-0 flex items-center justify-center p-1.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden group-hover:border-blue-400 group-hover:shadow-xs transition-all">
                  <PartnerLogo
                    name={event.mitraOrg || event.mitraName}
                    logoUrl={event.mitraLogo || event.logoUrl}
                    size="md"
                    className="w-full h-full object-contain border-0 shadow-none p-0"
                  />
                </div>

                {/* Center: Event Details */}
                <div className="flex-1 min-w-0">
                  {/* Status Badge */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {isEventFinished(event) ? (
                      <span className="inline-block px-3 py-0.5 rounded-full bg-slate-700 text-white text-[11px] font-bold tracking-wide">
                        Sudah Selesai
                      </span>
                    ) : isRegistrationDeadlinePassed(event.batasPendaftaran) ? (
                      <span className="inline-block px-3 py-0.5 rounded-full bg-slate-500 text-white text-[11px] font-bold tracking-wide">
                        Pendaftaran Berakhir
                      </span>
                    ) : (
                      <span className="inline-block px-3 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold tracking-wide">
                        Buka
                      </span>
                    )}
                  </div>

                  {/* Title */}
                  <h3
                    onClick={() => handleOpenDetailModal(event, 'detail')}
                    className="text-[16px] sm:text-[17.5px] font-bold text-slate-900 leading-snug tracking-tight hover:text-blue-600 transition-colors cursor-pointer mt-0.5"
                  >
                    {event.namaKegiatan}
                  </h3>

                  {/* Subtitle / Category with Verified Blue Checkmark */}
                  <div className="text-[13px] text-slate-600 font-medium mb-3 flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-slate-800">{event.mitraOrg || event.mitraName || 'Akademi Quran Disabilitas'}</span>
                    <VerifiedBadge size="xs" />
                    <span className="text-slate-400">•</span>
                    <span className="text-slate-600 font-normal">({event.jenisEvent})</span>
                  </div>

                  {/* Meta Row 1 */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-slate-600">
                    <span className="flex items-center gap-1.5">
                      <Icon name="calendar_month" className="text-[16px] text-slate-400" />
                      <span>{formatRentangTanggal(event)}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Icon name="menu_book" className="text-[16px] text-slate-400" />
                      <span>{event.jenisEvent} – {event.kategoriDisabilitasUtama || 'Tahfidz & Tahsin'}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Icon name="location_on" className="text-[16px] text-slate-400" />
                      <span>{event.kota || event.provinsi || '-'}</span>
                    </span>
                  </div>

                  {/* Meta Row 2 */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-slate-600 mt-2">
                    <span className="flex items-center gap-1.5">
                      <Icon name="domain" className="text-[16px] text-slate-400" />
                      <span className="font-semibold text-slate-700">{event.mitraOrg || event.mitraName}</span>
                      <VerifiedBadge size="xs" />
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] border border-slate-200/80 font-medium">
                      <Icon name="info" className="text-[14px] text-slate-500" />
                      <span>Batas Pendaftaran {formatTanggalPanjang(event.batasPendaftaran) || 'Belum ditentukan'}</span>
                    </span>
                  </div>
                </div>

                {/* Right: Action Button */}
                <div className="shrink-0 w-full mt-auto">
                  <button
                    onClick={() => handleOpenDetailModal(event, 'detail')}
                    className="w-full px-6 py-2.5 rounded-full bg-[#006316] hover:bg-[#004D11] text-white text-[13px] font-bold tracking-wide transition-all shadow-xs cursor-pointer whitespace-nowrap"
                  >
                    Lihat Detail
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {filteredEvents.length > 0 && (
          <nav aria-label="Navigasi halaman katalog event" className="flex flex-wrap items-center justify-center gap-2 pt-6">
            <button type="button" onClick={() => setEventCatalogCurrentPage(page => Math.max(1, page - 1))} disabled={eventCatalogCurrentPage === 1} aria-label="Halaman sebelumnya" className="w-9 h-9 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">‹</button>
            {Array.from({ length: eventCatalogTotalPages }, (_, index) => index + 1).map(page => (
              <button key={page} type="button" onClick={() => setEventCatalogCurrentPage(page)} aria-label={`Halaman ${page}`} aria-current={eventCatalogCurrentPage === page ? 'page' : undefined} className={`w-9 h-9 rounded-full border text-[12px] font-semibold transition-colors ${eventCatalogCurrentPage === page ? 'bg-[#006316] border-[#006316] text-white shadow-sm' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{page}</button>
            ))}
            <button type="button" onClick={() => setEventCatalogCurrentPage(page => Math.min(eventCatalogTotalPages, page + 1))} disabled={eventCatalogCurrentPage === eventCatalogTotalPages} aria-label="Halaman berikutnya" className="w-9 h-9 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">›</button>
          </nav>
        )}
      </section>

      {/* 5b. SECTION: PROGRAM PENDIDIKAN TPQ (hanya yang disetujui + diizinkan publikasi) */}
      <TPQHomeSection
        programs={tpqPrograms}
        pesertaRequest={tpqPesertaRequest}
        onOpenDetail={(p) => openTPQPage(p.id)}
      />

      {/* 6. SECTION: PETA LOKASI EVENT PELATIHAN QURAN DISABILITAS */}
      <section id="peta-lokasi" className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full border-t border-slate-100">
        <div className="mb-8">
          <div className="inline-block px-3.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[12px] font-semibold mb-3">
            Peta Persebaran Lokasi Kegiatan dan Pembelajaran Al-Quran Inklusif
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-2">
            Peta Lokasi
          </h2>
          <p className="text-[14px] text-slate-600 max-w-3xl">
            Temukan titik persebaran kegiatan dan pembelajaran Al-Quran Inklusif. Filter kegiatan dan pembelajaran berdasarkan ragam disabilitas, provinsi, kota, dan kata kunci. Klik penanda lokasi pada peta untuk melihat detail agenda.
          </p>
        </div>

        {/* Embedded Interactive Map System (Exclusively Displaying Events) */}
        <PetaPersebaran
          events={mapEvents}
          disabilities={disabilities}
          isEmbedded={true}
          hideAddButton={true}
          isSuperAdmin={currentUser?.role === 'superadmin'}
          onOpenEventDetail={ev => {
            if (isTPQMapId(ev.id)) return openTPQFromMap(ev.id);
            handleOpenDetailModal(ev, 'detail');
          }}
          onSelectEventForRegister={eventId => {
            if (isTPQMapId(eventId)) return openTPQFromMap(eventId);
            const ev = activeEvents.find(e => e.id === eventId);
            if (ev) handleOpenDetailModal(ev, 'form');
          }}
        />
      </section>

      {/* 7a. Pengenalan Mitra (jangkar menu "Mitra"), 7b. Mengapa Harus Menjadi Mitra?, 7c. Persyaratan */}
      <MitraIntroSection id="mitra" />
      <MitraBenefitsSection />
      <MitraRequirementsSection>
        {!currentUser && (
          <a
            href={MITRA_REGISTRATION_HASH}
            className="inline-flex items-center justify-center gap-2 bg-[#006316] hover:bg-[#00510f] text-white font-bold text-[15px] px-7 py-3.5 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#006316]"
          >
            <Icon name="user-plus" className="text-[18px]" />
            Daftar Menjadi Mitra
          </a>
        )}
      </MitraRequirementsSection>

      {/* 7d. SECTION: FITUR & DIREKTORI MITRA QURAN DISABILITAS */}
      <section id="mitra-direktori" className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full border-t border-slate-100">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Mitra Penyelenggara Kegiatan dan Pembelajaran
            </h2>
            <p className="text-[14px] text-slate-600 max-w-2xl mt-1.5 leading-relaxed">
              Jaringan pesantren inklusif, majelis taklim, komunitas, dan yayasan mitra resmi penyelenggara kegiatan dan pembelajaran Al-Quran Inklusif.
            </p>
          </div>
        </div>


        {/* Mitra Cards Grid */}
        {filteredMitra.length === 0 ? (
          <div className="text-center py-16 bg-slate-50 rounded-3xl border border-slate-200 p-8">
            <Icon name="domain_disabled" className="text-[48px] text-slate-300 mx-auto mb-2" />
            <h4 className="text-[16px] font-bold text-slate-800 mb-1">
              Belum Ada Data Mitra
            </h4>
            <p className="text-[13px] text-slate-500 max-w-sm mx-auto">
              Data mitra dan yayasan Al-Quran inklusif belum tersedia.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {paginatedMitra.map(comm => {
              const activeEventsForThisMitra = activeEvents.filter(
                e => (e.mitraOrg || '').toLowerCase() === comm.namaLembaga.toLowerCase() ||
                  (e.lokasiDanAlamat || '').toLowerCase().includes(comm.namaLembaga.toLowerCase())
              );

              // Lookup matched user or community logo
              const matchedUser = users.find(
                u => (u.organizationName && u.organizationName.toLowerCase() === comm.namaLembaga.toLowerCase()) ||
                  (comm.mitraId && u.id === comm.mitraId) ||
                  (comm.kontakEmail && u.email.toLowerCase() === comm.kontakEmail.toLowerCase())
              );
              const partnerLogoUrl = comm.logo || matchedUser?.organizationLogo;

              return (
                <div
                  key={comm.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md hover:border-emerald-300 transition-all flex flex-col justify-between"
                >
                  <div>
                    {/* Card Top: Badges */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {comm.kategoriDisabilitas?.map(k => (
                          <span
                            key={k}
                            className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 text-[11px] font-bold border border-emerald-200/60 uppercase"
                          >
                            {k}
                          </span>
                        ))}
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0284c7] bg-sky-50 px-2.5 py-0.5 rounded-full border border-sky-200/80 shrink-0 shadow-2xs">
                        <VerifiedBadge size="xs" />
                        <span>Mitra Resmi</span>
                      </span>
                    </div>

                    {/* Organization Logo & Header - Fitted Container */}
                    <div className="flex items-start gap-3 mb-2.5">
                      <div className="w-14 h-14 rounded-xl bg-white border border-slate-200/90 p-1 flex items-center justify-center shrink-0 shadow-2xs overflow-hidden hover:border-blue-400 transition-colors">
                        <PartnerLogo
                          name={comm.namaLembaga}
                          logoUrl={partnerLogoUrl}
                          size="sm"
                          className="w-full h-full object-contain p-0 border-0 shadow-none"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[15.5px] font-bold text-slate-900 leading-snug line-clamp-1 flex items-center gap-1.5" title={comm.namaLembaga}>
                          <span className="truncate">{comm.namaLembaga}</span>
                          <VerifiedBadge size="xs" />
                        </h3>
                        <p className="text-[12px] text-slate-600 flex items-center gap-1 font-medium mt-0.5">
                          <Icon name="location_on" className="text-[14px] text-slate-400" />
                          <span className="truncate">{comm.kota}, {comm.provinsi}</span>
                        </p>
                      </div>
                    </div>

                    {/* Program Unggulan */}
                    {comm.programUnggulan && (
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[12px] text-slate-700 mb-3">
                        <span className="font-bold text-slate-900 block text-[11px] uppercase tracking-wider mb-0.5 text-emerald-800">
                          Program Unggulan:
                        </span>
                        <p className="line-clamp-2 leading-relaxed">{comm.programUnggulan}</p>
                      </div>
                    )}

                    {/* Facilities Chips */}
                    {comm.fasilitasTersedia && comm.fasilitasTersedia.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-3">
                        {comm.fasilitasTersedia.slice(0, 3).map((f, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-medium"
                          >
                            {f}
                          </span>
                        ))}
                        {comm.fasilitasTersedia.length > 3 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-medium">
                            +{comm.fasilitasTersedia.length - 3} lainnya
                          </span>
                        )}
                      </div>
                    )}

                    
                  </div>

                  {/* Card Actions */}
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => setSelectedMitraDetail(comm)}
                      className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[12px] font-semibold transition-colors cursor-pointer text-center"
                    >
                      Detail Profil
                    </button>
                    {comm.kontakWa ? (
                      <a
                        href={`https://wa.me/${comm.kontakWa.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[12px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1 shadow-2xs"
                      >
                        <Icon name="chat" className="text-[15px]" />
                        <span>WhatsApp</span>
                      </a>
                    ) : (
                      <button
                        onClick={() => {
                          document.getElementById('peta-lokasi')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-[12px] font-semibold transition-colors cursor-pointer text-center"
                      >
                        Lihat di Peta
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {filteredMitra.length > 0 && (
          <nav
            aria-label="Navigasi halaman Mitra dan Yayasan"
            className="flex flex-wrap items-center justify-center gap-2 pt-6"
          >
            <button
              type="button"
              onClick={() => setMitraCurrentPage(page => Math.max(1, page - 1))}
              disabled={mitraCurrentPage === 1}
              aria-label="Halaman mitra sebelumnya"
              className="w-9 h-9 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              ‹
            </button>
            {Array.from({ length: mitraTotalPages }, (_, index) => index + 1).map(page => (
              <button
                key={page}
                type="button"
                onClick={() => setMitraCurrentPage(page)}
                aria-label={`Halaman mitra ${page}`}
                aria-current={mitraCurrentPage === page ? 'page' : undefined}
                className={`w-9 h-9 rounded-full border text-[12px] font-semibold transition-colors ${
                  mitraCurrentPage === page
                    ? 'bg-[#006316] border-[#006316] text-white shadow-sm'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {page}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMitraCurrentPage(page => Math.min(mitraTotalPages, page + 1))}
              disabled={mitraCurrentPage === mitraTotalPages}
              aria-label="Halaman mitra berikutnya"
              className="w-9 h-9 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              ›
            </button>
          </nav>
        )}
      </section>
      {/* 3. Bottom Accordion: Frequently Asked Questions (FAQ) */}
        <div className="mt-12 pt-12 border-t border-slate-200/80">
          <div className="text-center max-w-2xl mx-auto mb-8">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold uppercase tracking-wider mb-2">
              <span>{currentLang === 'id' ? 'Pertanyaan Populer' : 'Frequently Asked Questions'}</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              {currentLang === 'id' ? 'Tanya Jawab Seputar Layanan Al-Qur’an Inklusif' : 'Quick Answers to Common Inquiries'}
            </h3>
            <p className="text-[13px] text-slate-500 mt-1">
              {currentLang === 'id'
                ? 'Temukan jawaban cepat mengenai pendaftaran, fasilitas ramah disabilitas, dan keikutsertaan mitra.'
                : 'Find instant answers regarding registration, accessibility facilities, and partner participation.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-5xl mx-auto">
            {[
              {
                q: currentLang === 'id'
                  ? 'Apakah seluruh pelatihan Al-Quran di platform ini gratis?'
                  : 'Are all Quran training programs on this platform free?',
                a: currentLang === 'id'
                  ? 'Ya! Seluruh kegiatan pelatihan yang terdaftar dari Mitra resmi di platform ini 100% Gratis dan tidak dipungut biaya bagi peserta disabilitas yang memenuhi syarat.'
                  : 'Yes! All disability-inclusive Quran training programs hosted by verified partners are 100% free of charge.',
                icon: 'volunteer_activism',
              },
              {
                q: currentLang === 'id'
                  ? 'Bagaimana jika peserta memerlukan Juru Bahasa Isyarat (JBI) atau Al-Quran Braille?'
                  : 'How can participants request sign language (JBI) or Braille materials?',
                a: currentLang === 'id'
                  ? 'Setiap form pendaftaran event menyediakan opsi checklist fasilitas (JBI BISINDO, Modul Braille, Akses Kursi Roda). Mitra kami akan menyiapkan fasilitas dan relawan pendamping sesuai pilihan Anda.'
                  : 'Each event form has accessibility checkboxes (BISINDO, Braille, Wheelchair). Partners will prepare materials and volunteers accordingly.',
                icon: 'sign_language',
              },
              {
                q: currentLang === 'id'
                  ? 'Bagaimana yayasan / rumah Qur\'an kami mendaftar sebagai Mitra Penyelenggara?'
                  : 'How can our organization register as an Event Organizer Partner?',
                a: (
                  <>
                    {currentLang === 'id'
                      ? 'Buka halaman pendaftaran Mitra, unduh formulir, isi, lalu unggah kembali. Setelah diverifikasi Admin (1–24 jam), hasilnya dikirim melalui email dan Anda dapat mempublikasikan kegiatan pelatihan. '
                      : 'Open the partner registration page, download the form, fill it in, and upload it back. Once verified by an Admin (1–24 hours), the result is sent by email and you can publish events. '}
                    <a href={MITRA_REGISTRATION_HASH} className="font-bold text-[#006316] underline">
                      {currentLang === 'id' ? 'Daftar Menjadi Mitra' : 'Register as a Partner'}
                    </a>
                  </>
                ),
                icon: 'domain_add',
              },
            ].map((faq, idx) => {
              const isOpen = activeContactFaq === idx;
              return (
                <div
                  key={idx}
                  className={`border rounded-2xl transition-all overflow-hidden ${isOpen
                    ? 'bg-emerald-50/50 border-emerald-300/80 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveContactFaq(isOpen ? null : idx)}
                    className="w-full p-4 text-left flex items-start justify-between gap-3 cursor-pointer"
                    aria-expanded={isOpen}
                  >
                    <div className="flex items-start gap-2.5">
                      <Icon name={faq.icon} className="text-[#006316] text-[20px] shrink-0 mt-0.5" />
                      <span className="text-[13.5px] font-bold text-slate-800 leading-snug">
                        {faq.q}
                      </span>
                    </div>
                    <Icon name={isOpen ? 'expand_less' : 'expand_more'} className="text-slate-400 text-[20px] shrink-0 transition-transform" />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 pt-1 text-[13px] text-slate-600 leading-relaxed border-t border-emerald-100/80">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      
      

      {/* 8. SECTION: HUBUNGI TIM DISABILITY EVENT (PROFESSIONAL, CLEAN & ACCESSIBLE) */}
      <section id="kontak-kami" className="relative py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full border-t border-slate-200/80 scroll-mt-12">
        {/* Subtle Ambient Background Lighting */}
        <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-full max-w-5xl h-96 bg-gradient-to-r from-emerald-100/30 via-teal-50/20 to-emerald-50/30 blur-3xl opacity-60 -z-10 rounded-full" />

        {/* Main 2-Column Grid: Left (Info & Photo) & Right (Form) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start mb-16">

          {/* Left Column: Heading with Accent Bar, Descriptive Text, Visual Photo & Quick Support Cards */}
          <div className="lg:col-span-5 space-y-6">

            
            {/* Heading with Vertical Accent Line */}
            <div className="flex items-start gap-3.5">
              <div className="w-1.5 self-stretch bg-[#006316] rounded-full shrink-0 min-h-[50px]" />
              <div>
                <h2 className="text-2xl sm:text-3xl lg:text-[32px] font-extrabold text-slate-900 tracking-tight leading-tight">
                  {currentLang === 'id' ? 'Butuh Bantuan Atau Ada Pertanyaan?' : 'Need Assistance or Have Questions?'}
                </h2>
              </div>
            </div>

            {/* Description Text */}
            <div className="text-slate-600 text-[14px] sm:text-[15px] leading-relaxed space-y-2">
              <p>
                {currentLang === 'id'
                  ? 'Kami akan segera membantu Anda.'
                  : 'We will assist you promptly, usually within a few hours.'}
              </p>
            </div>

            {/* Visual Banner Card: ukuran 4:3 sama seperti foto sebelumnya, banner dipas utuh (tanpa terpotong) */}
            <div className="relative rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-200/90 shadow-md group bg-[#1d3a0c]">
              <div className="relative aspect-[4/3] w-full overflow-hidden">
                {/* Latar: banner yang sama, diperbesar & diburamkan agar area kosong menyatu */}
                <img
                  src="/assets/contact-support-banner.jpg"
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover object-center scale-125 blur-2xl opacity-90"
                  loading="lazy"
                />
                {/* Banner utuh di tengah */}
                <img
                  src="/assets/contact-support-banner.jpg"
                  alt={currentLang === 'id' ? "Sentra Konsultasi Al-Qur'an Inklusif" : 'Inclusive Quran Consultation Center'}
                  width={1600}
                  height={582}
                  className="relative w-full h-full object-contain object-center group-hover:scale-[1.03] transition-transform duration-500"
                  loading="lazy"
                />
              </div>
            </div>

            {/* Quick Official Contact Highlights (WhatsApp & Email Info) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <a
                href="https://wa.me/628111997125?text=Halo%20Tim%20Disability%20Event,%20saya%20ingin%20berkonsultasi"
                target="_blank"
                rel="noopener noreferrer"
                className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-[#006316]/50 shadow-2xs hover:shadow-xs transition-all flex items-center gap-3 group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#006316] group-hover:bg-[#006316] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                  <Icon name="chat" className="text-[20px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-semibold text-slate-500 block">WhatsApp Hotline</span>
                  <span className="text-[13px] font-bold text-slate-900 group-hover:text-[#006316] transition-colors truncate block">+628111997125</span>
                </div>
              </a>

              <a
                href="https://mail.google.com/mail/?view=cm&fs=1&to=lajnah@kemenag.go.id&su=Bantuan%20Layanan%20Al-Qur%27an%20Inklusif"
                target="_blank"
                rel="noopener noreferrer"
                className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-[#006316]/50 shadow-2xs hover:shadow-xs transition-all flex items-center gap-3 group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#006316] group-hover:bg-[#006316] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                  <Icon name="mail" className="text-[20px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-semibold text-slate-500 block">Email Bantuan</span>
                  <span className="text-[13px] font-bold text-slate-900 group-hover:text-[#006316] transition-colors truncate block">lajnah@kemenag.go.id</span>
                </div>
              </a>
            </div>

            {/* Operational Hours & Status */}
            <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 text-[12px] text-slate-600 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Icon name="schedule" className="text-[16px] text-[#006316]" />
                  <span>{currentLang === 'id' ? 'Jam Operasional Layanan:' : 'Operating Hours:'}</span>
                </span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${isOfficeOpenNow ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${isOfficeOpenNow ? 'bg-[#006316]' : 'bg-slate-500'}`} />
                  <span>{isOfficeOpenNow ? (currentLang === 'id' ? 'Buka Sekarang' : 'Open Now') : (currentLang === 'id' ? 'Tutup' : 'Closed')}</span>
                </span>
              </div>
              <p className="text-slate-600 text-[11.5px] leading-relaxed">
                Senin – Kamis (08.00 – 15.00 WIB) • Hotline Darurat WhatsApp Aktif
              </p>
            </div>

          </div>

          {/* Right Column: Modern Contact Form */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xl shadow-slate-200/40 relative overflow-hidden">
            {/* Top Subtle Brand Accent Line */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#006316] via-emerald-500 to-[#006316]" />

            {/* Form Top Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-slate-100 mb-6">
              <div>
                <h3 className="text-[18px] sm:text-[20px] font-bold text-slate-900 flex items-center gap-2">
                  <span>{currentLang === 'id' ? 'Formulir Hubungi Kami' : 'Contact & Inquiry Form'}</span>
                </h3>
                <p className="text-[12px] sm:text-[13px] text-slate-500 mt-0.5">
                  {currentLang === 'id'
                    ? 'Sampaikan pertanyaan, permintaan informasi, atau konsultasi.'
                    : 'Submit questions, training info requests, or accessibility consultation.'}
                </p>
              </div>
            </div>

            {contactSuccess ? (
              /* Success Receipt View */
              <div className="py-8 px-4 text-center space-y-5 animate-fadeIn">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#006316] flex items-center justify-center mx-auto shadow-inner">
                  <Icon name="check_circle" className="text-[36px]" />
                </div>
                <div>
                  <span className="inline-block px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[#006316] text-[12px] font-bold tracking-wider mb-2">
                    TIKET #{contactTicketId}
                  </span>
                  <h4 className="text-[20px] font-bold text-slate-900">
                    {currentLang === 'id' ? 'Pesan Anda Telah Berhasil Terkirim!' : 'Your Message Has Been Sent!'}
                  </h4>
                  <p className="text-[13px] text-slate-600 mt-2 max-w-md mx-auto leading-relaxed">
                    {currentLang === 'id' ? (
                      <>
                        Terima kasih, <strong>{contactName}</strong>. Tim helpdesk kami akan segera memproses pesan Anda terkait <em>"{contactTopic}"</em> dan segera menghubungi Anda.
                      </>
                    ) : (
                      <>
                        Thank you, <strong>{contactName}</strong>. Our team will review your inquiry regarding <em>"{contactTopic}"</em> promptly.
                      </>
                    )}
                  </p>
                </div>

                {/* Quick Info Box */}
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-left max-w-md mx-auto text-[12px] text-slate-600 space-y-1.5">

                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">{currentLang === 'id' ? 'Estimasi Balasan:' : 'Est. Response:'}</span>
                    <span className="font-semibold text-[#006316]">{currentLang === 'id' ? '< 2 Jam pada Jam Kerja' : '< 2 Business Hours'}</span>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleResetContactForm}
                    className="w-full sm:w-auto px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    {currentLang === 'id' ? 'Kirim Pesan Lain' : 'Send Another Message'}
                  </button>
                  <a
                    href={`https://wa.me/628111997125?text=Halo%20Tim%20Disability%20Event,%20saya%20telah%20mengirim%20tiket%20%23${contactTicketId}%20atas%20nama%20${encodeURIComponent(contactName)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto px-5 py-2.5 bg-[#006316] hover:bg-[#004d11] text-white rounded-xl text-[13px] font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <Icon name="chat" className="text-[17px]" />
                    <span>{currentLang === 'id' ? 'Buka WhatsApp Hotline' : 'Open WhatsApp Hotline'}</span>
                  </a>
                </div>
              </div>
            ) : (
              /* Active Form */
              <form onSubmit={handleContactSubmit} className="space-y-4">
                {/* Kolom jebakan untuk bot: disembunyikan dari pengguna, pembaca layar, dan pengisi otomatis. */}
                <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                  <label>Jangan diisi<input type="text" name="website" tabIndex={-1} autoComplete="off" value={contactHoneypot} onChange={(e) => setContactHoneypot(e.target.value)} /></label>
                </div>

                {/* Row 1: Nama & Email */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                      {currentLang === 'id' ? 'Nama *' : 'Name *'}
                    </label>
                    <div className="relative">
                      <Icon name="person" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]" />
                      <input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder={currentLang === 'id' ? 'Nama lengkap Anda' : 'Your full name'}
                        className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[13px] text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006316]/20 focus:border-[#006316] transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                      {currentLang === 'id' ? 'Email *' : 'Email *'}
                    </label>
                    <div className="relative">
                      <Icon name="mail" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]" />
                      <input
                        type="email"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="nama@email.com"
                        className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[13px] text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006316]/20 focus:border-[#006316] transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* Row 2: Subjek * */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[12px] font-semibold text-slate-700">
                      {currentLang === 'id' ? 'Subjek *' : 'Subject *'}
                    </label>
                    <span className="text-[11px] text-slate-400">Pilih cepat atau ketik sendiri</span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={contactTopic}
                      onChange={(e) => setContactTopic(e.target.value)}
                      placeholder={currentLang === 'id' ? 'Tuliskan subjek atau topik pesan Anda...' : 'Write your subject...'}
                      className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[13px] text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006316]/20 focus:border-[#006316] transition-all"
                    />
                  </div>
                  {/* Quick Subject Pills */}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[
                      { label: 'Pendaftaran Kegiatan', full: 'Informasi Pendaftaran Kegiatan' },
                      { label: 'Konsultasi Aksesibilitas', full: 'Konsultasi Fasilitas Aksesibilitas' },
                      { label: 'Kemitraan Lembaga', full: 'Kolaborasi Mitra Penyelenggara' },
                      { label: 'Bantuan Teknis', full: 'Bantuan Teknis Platform' },
                    ].map((top) => {
                      const isSelected = contactTopic === top.full;
                      return (
                        <button
                          key={top.full}
                          type="button"
                          onClick={() => setContactTopic(top.full)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border ${isSelected
                              ? 'bg-[#006316] text-white border-[#006316] shadow-2xs'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                        >
                          {top.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Row 3: Optional WhatsApp & Ragam Disabilitas */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                      {currentLang === 'id' ? 'Nomor WhatsApp / HP' : 'WhatsApp / Phone Number'}
                    </label>
                    <div className="relative">
                      <Icon name="phone" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]" />
                      <input
                        type="text"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="081234567890"
                        className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[13px] text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006316]/20 focus:border-[#006316] transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                      {currentLang === 'id' ? 'Disabilitas' : 'Disability Category / Need'}
                    </label>
                    <div className="relative">
                      <select
                        value={contactDisabilityType}
                        onChange={(e) => setContactDisabilityType(e.target.value)}
                        className="w-full pl-9 pr-8 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[13px] text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006316]/20 focus:border-[#006316] transition-all appearance-none cursor-pointer"
                      >
                        {activeDisabilities.length > 0 ? (
                          activeDisabilities.map((item) => (
                            <option key={item.id || item.kode} value={item.nama || item.name}>
                              {item.nama || item.name}
                            </option>
                          ))
                        ) : (
                          <>
                            <option value="Disabilitas Netra">
                              {currentLang === 'id' ? 'Disabilitas Netra (Braille / Audio)' : 'Blind / Low Vision'}
                            </option>
                            <option value="Disabilitas Rungu / Tuli">
                              {currentLang === 'id' ? 'Disabilitas Rungu / Tuli (BISINDO)' : 'Deaf / Hard of Hearing'}
                            </option>
                            <option value="Disabilitas Daksa & Fisik">
                              {currentLang === 'id' ? 'Disabilitas Daksa & Fisik (Kursi Roda)' : 'Physical Disability'}
                            </option>
                            <option value="Disabilitas Intelektual / Autisme">
                              {currentLang === 'id' ? 'Disabilitas Intelektual / Autisme' : 'Intellectual / Neurodivergent'}
                            </option>
                          </>
                        )}
                      </select>
                      <Icon name="expand_more" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none text-[18px]" />
                    </div>
                  </div>
                </div>

                {/* Row 4: Pesan Textarea */}
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    {currentLang === 'id' ? 'Pesan *' : 'Message *'}
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder={
                      currentLang === 'id'
                        ? 'Tulis pesan di sini...'
                        : 'Write your message here...'
                    }
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[13px] text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006316]/20 focus:border-[#006316] transition-all leading-relaxed"
                  />
                </div>

                {contactError && (
                  <div role="alert" className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[12.5px]">
                    {contactError}
                  </div>
                )}

                {/* SUBMIT BUTTON - GREEN #006316 */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={contactLoading}
                    className="w-full sm:w-auto min-w-[140px] py-3 px-8 bg-[#006316] hover:bg-[#004d11] text-white rounded-xl text-[14px] font-bold transition-all shadow-sm hover:shadow-md active:scale-[0.99] cursor-pointer flex items-center justify-center gap-2"
                  >
                    {contactLoading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                        <span>{currentLang === 'id' ? 'Mengirim...' : 'Sending...'}</span>
                      </>
                    ) : (
                      <>
                        <span>{currentLang === 'id' ? 'Kirim' : 'Submit'}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        
      </section>

      {/* 8. FOOTER - Exactly matching the image */}
      <footer
        className="relative overflow-hidden text-white pt-16 pb-10 border-t border-white/10 bg-cover bg-center bg-no-repeat"
        style={
          appSettings?.headerBgImage
            ? {
              backgroundImage: `url(${appSettings.headerBgImage})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }
            : {
              backgroundColor: '#162033',
            }
        }
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-slate-800">
            {/* Brand column (span 2) */}
            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center gap-3">
                {appSettings?.logo ? (
                  <img
                    src={appSettings.logo}
                    alt={appSettings.applicationName || 'Logo Aplikasi'}
                    className="w-10 h-10 object-contain"
                  />
                ) : (
                  <QuranEmblemLogo size="md" />
                )}
                <span className="text-[18px] font-bold text-white tracking-tight">
                  {appSettings?.applicationName || "Event for Disability to Qur'an"}
                </span>
              </div>
              <p className="text-[13px] text-slate-400 leading-relaxed max-w-sm">
                Platform yang Menghubungkan Peserta dengan Penyelenggara Pembelajaran Al-Qur'an Braille dan Isyarat, Menyediakan Informasi Kegiatan Pelatihan, Pendidikan dan Materi Pembelajaran.
              </p>
              <div className="flex items-center gap-4 pt-1">
                {/* Facebook */}
                <a
                  href="https://web.facebook.com/LPMQKemenagRI/?_rdc=1&_rdr#"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  className="text-slate-300 hover:text-white transition-colors"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="w-5 h-5"
                  >
                    <path d="M13.5 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.6 1.6-1.6h1.7V3.8c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3V10H7.3v3h2.8v8h3.4Z" />
                  </svg>
                </a>

                {/* Twitter / X */}
                <a
                  href="https://x.com/lpmqkemenagri"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Twitter / X"
                  className="text-slate-300 hover:text-white transition-colors"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="w-5 h-5"
                  >
                    <path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L2.4 2h6.5l4.4 5.8L18.9 2Zm-1.1 17.8h1.7L7.8 4H6L17.8 19.8Z" />
                  </svg>
                </a>

                {/* YouTube */}
                <a
                  href="https://www.youtube.com/channel/UCmMeumAq7JlVHlL7-4MUIAQ"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="YouTube"
                  className="text-slate-300 hover:text-white transition-colors"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="w-5 h-5"
                  >
                    <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
                  </svg>
                </a>

                {/* Instagram */}
                <a
                  href="https://www.instagram.com/lpmq_kemenag_ri/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  className="text-slate-300 hover:text-white transition-colors"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className="w-5 h-5"
                  >
                    <rect x="3" y="3" width="18" height="18" rx="5" />
                    <circle cx="12" cy="12" r="4" />
                    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
                  </svg>
                </a>
              </div>
            </div>

            {/* Column 1: Navigasi Utama */}
            <div>
              <h4 className="text-[12px] font-bold uppercase tracking-wider text-slate-300 mb-4">
                NAVIGASI UTAMA
              </h4>
              <ul className="space-y-2.5 text-[13px] text-slate-400">
                <li><a href="#tentang-kami" className="hover:text-white transition-colors">Tentang Kami</a></li>
                <li><a href="#katalog-event" className="hover:text-white transition-colors">Cari Kegiatan</a></li>
                <li><a href="#program-tpq" className="hover:text-white transition-colors">Pembelajaran Al-Qur'an Inklusif</a></li>
                <li><a href="#peta-lokasi" className="hover:text-white transition-colors">Peta Persebaran Lokasi</a></li>
                <li><a href="#mitra" className="hover:text-white transition-colors">Mitra Penyelenggara</a></li>
                <li><a href="#artikel" className="hover:text-white transition-colors">Materi</a></li>
                <li><a href="#kontak-kami" className="hover:text-white transition-colors">Kontak & Bantuan Layanan</a></li>
              </ul>
            </div>

            {/* Column 2: Aksesibilitas */}
            <div>
              <h4 className="text-[12px] font-bold uppercase tracking-wider text-slate-300 mb-4">
                Al-Qur'an Inklusif
              </h4>
              <ul className="space-y-2.5 text-[13px] text-slate-400">
                <li>Al-Qur'an Braille </li>
                <li>
                  <a
                    href="https://quran.kemenag.go.id"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white transition-colors"
                  >
                    Al-Qur'an Isyarat
                  </a>
                </li>
                <li>Al-Qur'an Komunikasi Total </li>
              </ul>
            </div>

            {/* Column 3: Layanan Bantuan */}
            <div>
              <h4 className="text-[12px] font-bold uppercase tracking-wider text-slate-300 mb-4">
                LAYANAN BANTUAN
              </h4>
              <ul className="space-y-2.5 text-[13px] text-slate-400">
                <li>
                  <a
                    href="https://wa.me/628111997125?text=Halo%20Tim%20Disability%20Event,%20saya%20ingin%20berkonsultasi"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white transition-colors"
                  >
                    WhatsApp Hotline
                  </a>
                </li>
                <li><a href="https://mail.google.com/mail/?view=cm&fs=1&to=lajnah@kemenag.go.id&su=Bantuan%20Layanan%20Al-Qur%27an%20Inklusif" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">Email Dukungan</a></li>
                <li>Alamat Sekretariat Layanan Inklusif</li>
                <li>
                  <button
                    onClick={() => onOpenLogin()}
                    className="text-sky-400 hover:underline cursor-pointer"
                  >
                    Login Khusus Mitra & Super Admin
                  </button>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[12px] text-slate-400">
            <div>
              © 2026 Disability Event Platform Indonesia. Seluruh hak cipta dilindungi.
            </div>
          </div>
        </div>
      </footer>

      {/* 10. DETAIL & REGISTRATION MODAL (Matching Screenshot 2) */}
      {activeModalEvent && (
        <EventDetailModal
          event={activeModalEvent}
          appSettings={appSettings}
          initialStep={modalStep === 'form' ? 'form' : 'detail'}
          disabilities={disabilities}
          isSubmitting={isSubmittingReg}
          onClose={() => setActiveModalEvent(null)}
          onRegisterSubmit={async (formData) => {
            setIsSubmittingReg(true);
            try {
              const response = await fetch('/api/participants', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  eventId: activeModalEvent.id,
                  namaLengkap: formData.namaLengkap,
                  noWa: formData.noWa,
                  email: formData.email,
                  usia: formData.usia,
                  kategoriDisabilitas: formData.kategoriDisabilitas,
                  catatanKhusus: formData.catatanKhusus,
                }),
              });
              const result = await response.json();
              if (result.success && result.participant) {
                onRegisterSuccess(result.participant);
              }
            } catch (err) {
              console.error('Error submitting participant registration:', err);
            } finally {
              setIsSubmittingReg(false);
            }
          }}
        />
      )}

      {/* 11. DETAIL PROFIL MITRA MODAL */}
      {selectedMitraDetail && (() => {
        const detailLogo = selectedMitraDetail.logo || users.find(u =>
          (u.organizationName && u.organizationName.toLowerCase() === selectedMitraDetail.namaLembaga.toLowerCase()) ||
          (selectedMitraDetail.mitraId && u.id === selectedMitraDetail.mitraId) ||
          (selectedMitraDetail.kontakEmail && u.email.toLowerCase() === selectedMitraDetail.kontakEmail.toLowerCase())
        )?.organizationLogo;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-8 shadow-2xl border border-slate-200 my-6 animate-in zoom-in-95 max-h-[92vh] overflow-y-auto">
              {/* Header */}
              <div className="flex items-start justify-between pb-4 border-b border-slate-100 mb-5">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                    <PartnerLogo
                      name={selectedMitraDetail.namaLembaga}
                      logoUrl={detailLogo}
                      size="md"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-[#0284c7] border border-sky-200 text-[10px] font-bold uppercase tracking-wider">
                        <VerifiedBadge size="xs" />
                        <span>Mitra Resmi Terverifikasi Kemenag</span>
                      </span>
                    </div>
                    <h3 className="text-[18px] sm:text-[20px] font-bold text-slate-900 mt-0.5 leading-snug flex items-center gap-1.5">
                      <span>{selectedMitraDetail.namaLembaga}</span>
                      <VerifiedBadge size="sm" />
                    </h3>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedMitraDetail(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 shrink-0 cursor-pointer"
                >
                  <Icon name="close" className="text-[20px]" />
                </button>
              </div>

              {/* Content */}
              <div className="space-y-4">
                {/* Lokasi & Wilayah */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 text-[13px] text-slate-700">
                  <div className="flex items-start gap-2.5">
                    <Icon name="location_on" className="text-[18px] text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-slate-900">Alamat Sentra:</strong>
                      <span>{selectedMitraDetail.alamatLengkap}, {selectedMitraDetail.kota}, {selectedMitraDetail.provinsi}</span>
                    </div>
                  </div>

                 
                </div>

                {/* Kategori Disabilitas Binaan */}
                <div>
                  <h4 className="text-[12px] font-bold text-slate-900 uppercase tracking-wider mb-2">
                    Kategori Disabilitas Binaan
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedMitraDetail.kategoriDisabilitas?.map((k, i) => (
                      <span
                        key={i}
                        className="px-3 py-1 rounded-xl bg-emerald-50 text-emerald-800 text-[12px] font-bold border border-emerald-200 uppercase"
                      >
                        {k}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Program Unggulan */}
                {selectedMitraDetail.programUnggulan && (
                  <div>
                    <h4 className="text-[12px] font-bold text-slate-900 uppercase tracking-wider mb-1.5">
                      Program Pelatihan Unggulan
                    </h4>
                    <p className="text-[13px] text-slate-700 p-3 rounded-xl bg-slate-50 border border-slate-200 leading-relaxed">
                      {selectedMitraDetail.programUnggulan}
                    </p>
                  </div>
                )}

                {/* Fasilitas Ramah Disabilitas */}
                {selectedMitraDetail.fasilitasTersedia && selectedMitraDetail.fasilitasTersedia.length > 0 && (
                  <div>
                    <h4 className="text-[12px] font-bold text-slate-900 uppercase tracking-wider mb-1.5">
                      Fasilitas Aksesibel
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedMitraDetail.fasilitasTersedia.map((f, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-medium flex items-center gap-1"
                        >
                          <Icon name="check" className="text-[14px] text-emerald-600" />
                          <span>{f}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Deskripsi */}
                {selectedMitraDetail.deskripsi && (
                  <div>
                    <h4 className="text-[12px] font-bold text-slate-900 uppercase tracking-wider mb-1.5">
                      Profil Singkat Lembaga
                    </h4>
                    <p className="text-[13px] text-slate-600 leading-relaxed">
                      {selectedMitraDetail.deskripsi}
                    </p>
                  </div>
                )}

                {/* Pelatihan Aktif dari Mitra ini */}
                {(() => {
                  const activeEventsForThisMitra = activeEvents.filter(
                    e => (e.mitraOrg || '').toLowerCase() === selectedMitraDetail.namaLembaga.toLowerCase() ||
                      (e.lokasiDanAlamat || '').toLowerCase().includes(selectedMitraDetail.namaLembaga.toLowerCase())
                  );
                  if (activeEventsForThisMitra.length === 0) return null;
                  return (
                    <div>
                      <h4 className="text-[12px] font-bold text-slate-900 uppercase tracking-wider mb-2">
                        Event Pelatihan Tersedia ({activeEventsForThisMitra.length})
                      </h4>
                      <div className="space-y-2">
                        {activeEventsForThisMitra.map(ev => (
                          <div
                            key={ev.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3"
                          >
                            <div>
                              <h5 className="font-bold text-[13px] text-slate-900">{ev.namaKegiatan}</h5>
                              <span className="text-[11px] text-slate-500">{formatRentangTanggal(ev)} • {ev.kota}</span>
                            </div>
                            <button
                              onClick={() => {
                                setSelectedMitraDetail(null);
                                handleOpenDetailModal(ev, 'form');
                              }}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shrink-0 cursor-pointer shadow-xs"
                            >
                              Daftar Pelatihan
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Action Buttons */}
                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedMitraDetail(null)}
                    className="px-4 py-2 text-[13px] font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Tutup
                  </button>
                  <div className="flex items-center gap-2">
                    {selectedMitraDetail.kontakWa && (
                      <a
                        href={`https://wa.me/${selectedMitraDetail.kontakWa.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[13px] font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                      >
                        <Icon name="chat" className="text-[17px]" />
                        <span>Chat WhatsApp</span>
                      </a>
                    )}
                    {selectedMitraDetail.kontakEmail && (
                      <a
                        href={`mailto:${selectedMitraDetail.kontakEmail}`}
                        className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-[13px] font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                      >
                        <Icon name="mail" className="text-[17px]" />
                        <span>Email</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* FLOATING ACTION BUTTONS: WHATSAPP HOTLINE & SCROLL TO TOP */}
      <div className="fixed bottom-8 right-8 sm:bottom-9 sm:right-9 z-40 flex flex-col items-end gap-2.5 pointer-events-auto">
        {/* WhatsApp Floating Button with 'Kontak Kami' Badge */}
        <a
          href="https://wa.me/628111997125?text=Halo%20Tim%20Disability%20Event,%20saya%20ingin%20bertanya%20seputar%20pelatihan%20Al-Quran%20inklusif"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Kontak Kami via WhatsApp"
          className="group relative flex items-center justify-center bg-[#25D366] hover:bg-[#20bd5a] text-white w-12 h-12 sm:w-13 sm:h-13 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 hover:scale-105 cursor-pointer"
        >
          {/* Label Tooltip */}
          <span className="hidden sm:inline-flex items-center absolute right-full mr-2.5 px-3 py-1.5 bg-white text-slate-800 text-[12px] font-bold rounded-xl shadow-md border border-slate-100 whitespace-nowrap opacity-95 group-hover:opacity-100 transition-opacity pointer-events-none">
            Kontak Kami
          </span>
          {/* WhatsApp SVG Icon */}
          <svg className="w-6 h-6 sm:w-7 sm:h-7 fill-white" viewBox="0 0 24 24">
            <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.861.174.086.275.073.376-.044.101-.116.433-.506.549-.68.116-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.045.072.045.419-.099.824zm-3.423-14.416c-6.627 0-12 5.373-12 12 0 2.158.572 4.182 1.573 5.928l-1.573 5.736 5.892-1.545c1.674.914 3.593 1.439 5.635 1.439 6.627 0 12-5.373 12-12s-5.373-12-12-12zm0 22c-1.848 0-3.57-.504-5.048-1.385l-.362-.215-3.751.984.999-3.649-.235-.374c-.958-1.523-1.469-3.298-1.469-5.129 0-5.405 4.395-9.8 9.8-9.8 5.405 0 9.8 4.395 9.8 9.8 0 5.405-4.395 9.8-9.8 9.8z" />
          </svg>
        </a>

        {/* Scroll To Top Button (matching screenshot blue button with up arrow) */}
        {showScrollTop && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Kembali ke atas"
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#0284c7] hover:bg-[#0369a1] text-white shadow-lg hover:shadow-xl transition-all duration-200 hover:scale-105 cursor-pointer flex items-center justify-center animate-fadeIn"
          >
            <Icon name="arrow_upward" className="text-[24px]" />
          </button>
        )}
      </div>

    </div>
  );
};