import React from 'react';
import { QuranEmblemLogo } from './QuranEmblemLogo.tsx';
import { ApplicationSettings } from '../types.ts';

interface SiteFooterProps {
  appSettings?: ApplicationSettings;
  onOpenLogin: (roleHint?: 'mitra' | 'superadmin') => void;
}

/**
 * Footer situs publik. Dipakai bersama oleh PublicLandingPage dan MitraRegistrationPage
 * agar isi footer (brand, media sosial, navigasi, layanan bantuan) selalu sama.
 */
export const SiteFooter: React.FC<SiteFooterProps> = ({ appSettings, onOpenLogin }) => {
  return (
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
              {["Al-Qur'an Braille", "Al-Qur'an Isyarat", "Al-Qur'an Komunikasi Total"].map((label) => (
                <li key={label}>
                  <a
                    href="https://quran.kemenag.go.id/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white transition-colors"
                  >
                    {label}
                  </a>
                </li>
              ))}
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
              <li>
                <a
                  href="https://maps.app.goo.gl/jLPrYYdnJfBdi1zKA"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white transition-colors"
                >
                  Alamat Sekretariat Layanan Inklusif
                </a>
              </li>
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
            © 2026 Disability AL-QUR'AN INKLUSIF INDONESIA. Seluruh hak cipta dilindungi.
          </div>
        </div>
      </div>
    </footer>
  );
};

export default SiteFooter;
