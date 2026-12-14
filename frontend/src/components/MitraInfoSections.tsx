import React from 'react';
import { Icon } from './Icon.tsx';

/* ------------------------------------------------------------------ */
/* Bagian informasi Mitra untuk homepage:                              */
/* Pengenalan, Mengapa Harus Menjadi Mitra?, dan Persyaratan.          */
/* ------------------------------------------------------------------ */

const INTRO_CARDS: Array<{ icon: string; title: string; body: React.ReactNode }> = [
  {
    icon: 'info',
    title: 'Apa itu Mitra ?',
    body: (
      <p>
        Mitra Qur'an Inklusif adalah individu atau lembaga yang bergabung dengan platform untuk memublikasikan kegiatan dan
        program pembelajaran Al-Qur’an inklusif, khususnya Al-Qur’an Braille dan Isyarat, serta berkolaborasi memperluas
        layanan bagi penyandang disabilitas di Indonesia.
      </p>
    ),
  },
  {
    icon: 'users',
    title: 'Siapa yang dapat menjadi Mitra?',
    body: (
      <ul className="list-disc pl-5 space-y-1">
        <li>Yayasan, pesantren, dan rumah Qur’an</li>
        <li>Majelis taklim, komunitas, dan organisasi disabilitas</li>
        <li>Lembaga pendidikan dan lembaga sosial</li>
        <li>Individu penyelenggara kegiatan yang relevan</li>
      </ul>
    ),
  },
  {
    icon: 'briefcase',
    title: 'Peran dan tanggung jawab Mitra',
    body: (
      <ul className="list-disc pl-5 space-y-1">
        <li>Mengelola profil lembaga dan data kegiatan dengan benar</li>
        <li>Memublikasikan kegiatan sesuai ketentuan Quran Inklusif</li>
        <li>Menyediakan layanan yang ramah dan aksesibel bagi peserta</li>
        <li>Menjaga data peserta dan menyampaikan informasi yang akurat</li>
      </ul>
    ),
  },
  {
    icon: 'calendar',
    title: 'Kegiatan yang dapat dipublikasikan',
    body: (
      <ul className="list-disc pl-5 space-y-1">
        <li>Pelatihan dan Training of Trainer (ToT)</li>
        <li>Pembelajaran Al-Qur’an Braille dan Isyarat</li>
        <li>Lomba, seminar, dan kegiatan komunitas</li>
        <li>Program pendidikan Al-Qur’an inklusif</li>
      </ul>
    ),
  },
];

const BENEFITS: Array<{ icon: string; title: string; body: string }> = [
  { icon: 'globe', title: 'Memperluas jangkauan informasi', body: 'Kegiatan Anda dapat ditemukan oleh peserta dan pendamping dari berbagai daerah di Indonesia.' },
  { icon: 'calendar', title: 'Mempublikasikan kegiatan dan program', body: 'Publikasikan event dan program pembelajaran lewat panel Mitra yang mudah digunakan.' },
  { icon: 'users', title: 'Membangun kolaborasi', body: 'Terhubung dengan berbagai lembaga untuk saling mendukung dan berbagi praktik baik.' },
  { icon: 'book-open', title: 'Mendukung Al-Qur’an Braille dan Isyarat', body: 'Ikut mendukung pembelajaran Al-Qur’an bagi tunanetra dan tuli melalui layanan yang inklusif.' },
  { icon: 'heart', title: 'Mendukung lingkungan yang inklusif', body: 'Berkontribusi menciptakan ruang belajar dan beribadah yang ramah bagi semua.' },
];

const REQUIREMENTS: string[] = [
  'Memiliki identitas individu atau lembaga.',
  'Memiliki alamat dan kontak yang dapat dihubungi.',
  'Memiliki kegiatan atau program yang relevan.',
  'Bersedia mengikuti ketentuan Quran Inklusif.',
  'Mengisi formulir dengan data yang benar.',
  'Bersedia mendukung kegiatan yang inklusif.',
];


const sectionHeading = (title: string, desc: string, id: string) => (
  <header className="max-w-3xl mb-8 sm:mb-10">
    <h2 id={id} className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">{title}</h2>
    <p className="text-[15px] text-slate-600 mt-2 leading-relaxed">{desc}</p>
  </header>
);

/** 1. Pengenalan: Mengenal Mitra Quran Inklusif. `id` dipakai sebagai jangkar menu "Mitra". */
export const MitraIntroSection: React.FC<{ id?: string }> = ({ id = 'mitra' }) => (
  <section id={id} aria-labelledby="h-pengenalan" className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full border-t border-slate-100 scroll-mt-24">
    {sectionHeading('Mengenal Mitra Quran Inklusif', 'Pahami peran Mitra dan jenis kegiatan yang dapat dipublikasikan sebelum mendaftar.', 'h-pengenalan')}
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {INTRO_CARDS.map((c) => (
        <article key={c.title} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs">
          <div className="flex items-start gap-4">
            <span className="w-11 h-11 shrink-0 rounded-xl bg-emerald-50 text-[#006316] inline-flex items-center justify-center">
              <Icon name={c.icon} className="text-[22px]" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[18px] font-bold text-slate-900 mb-2">{c.title}</h3>
              <div className="text-[15px] text-slate-600 leading-relaxed">{c.body}</div>
            </div>
          </div>
        </article>
      ))}
    </div>
  </section>
);

/** 2. Mengapa Harus Menjadi Mitra? */
export const MitraBenefitsSection: React.FC = () => (
  <section id="mitra-keuntungan" aria-labelledby="h-keuntungan" className="w-full bg-[#F4F8F3] border-y border-emerald-100 scroll-mt-24">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      {sectionHeading('Mengapa Harus Menjadi Mitra?', 'Manfaat yang Anda peroleh dengan bergabung bersama Quran Inklusif.', 'h-keuntungan')}
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {BENEFITS.map((b) => (
          <li key={b.title} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs hover:shadow-md transition-shadow">
            <span className="w-12 h-12 rounded-xl bg-[#006316] text-white inline-flex items-center justify-center mb-4">
              <Icon name={b.icon} className="text-[24px]" />
            </span>
            <h3 className="text-[17px] font-bold text-slate-900 mb-1.5">{b.title}</h3>
            <p className="text-[14.5px] text-slate-600 leading-relaxed">{b.body}</p>
          </li>
        ))}
      </ul>
    </div>
  </section>
);

/** 3. Persyaratan Menjadi Mitra */
export const MitraRequirementsSection: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <section id="mitra-persyaratan" aria-labelledby="h-persyaratan" className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full scroll-mt-24">
    {sectionHeading('Persyaratan Menjadi Mitra', 'Pastikan Anda memenuhi persyaratan berikut sebelum mengajukan.', 'h-persyaratan')}
    <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {REQUIREMENTS.map((r, i) => (
        <li key={r} className="flex items-start gap-4 bg-white border border-slate-200 rounded-2xl p-5">
          <span className="w-9 h-9 shrink-0 rounded-full bg-emerald-50 text-[#006316] inline-flex items-center justify-center" aria-hidden="true">
            <Icon name="check-circle" className="text-[20px]" />
          </span>
          <p className="text-[15.5px] text-slate-700 leading-relaxed pt-1">
            <span className="sr-only">Persyaratan {i + 1}: </span>{r}
          </p>
        </li>
      ))}
    </ul>
    {children && <div className="mt-10 flex justify-center">{children}</div>}
  </section>
);
