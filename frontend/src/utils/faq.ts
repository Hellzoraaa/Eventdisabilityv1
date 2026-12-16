import type { FaqItem } from '../types.ts';

export const DEFAULT_FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-gratis',
    icon: 'volunteer_activism',
    question: 'Apakah seluruh pelatihan Al-Quran di platform ini gratis?',
    answer: 'Ya! Seluruh kegiatan pelatihan yang terdaftar dari Mitra resmi di platform ini 100% Gratis dan tidak dipungut biaya bagi peserta disabilitas yang memenuhi syarat.',
    questionEn: 'Are all Quran training programs on this platform free?',
    answerEn: 'Yes! All disability-inclusive Quran training programs hosted by verified partners are 100% free of charge.',
  },
  {
    id: 'faq-jbi-braille',
    icon: 'sign_language',
    question: 'Bagaimana jika peserta memerlukan Juru Bahasa Isyarat (JBI) atau Al-Quran Braille?',
    answer: 'Setiap form pendaftaran event menyediakan opsi checklist fasilitas (JBI BISINDO, Modul Braille, Akses Kursi Roda). Mitra kami akan menyiapkan fasilitas dan relawan pendamping sesuai pilihan Anda.',
    questionEn: 'How can participants request sign language (JBI) or Braille materials?',
    answerEn: 'Each event form has accessibility checkboxes (BISINDO, Braille, Wheelchair). Partners will prepare materials and volunteers accordingly.',
  },
  {
    id: 'faq-mitra',
    icon: 'domain_add',
    question: "Bagaimana yayasan / rumah Qur'an kami mendaftar sebagai Mitra Penyelenggara?",
    answer: 'Buka halaman pendaftaran Mitra, unduh formulir, isi, lalu unggah kembali. Setelah diverifikasi Admin (1–24 jam), hasilnya dikirim melalui email dan Anda dapat mempublikasikan kegiatan pelatihan.',
    questionEn: 'How can our organization register as an Event Organizer Partner?',
    answerEn: 'Open the partner registration page, download the form, fill it in, and upload it back. Once verified by an Admin (1–24 hours), the result is sent by email and you can publish events.',
    showMitraLink: true,
  },
];
