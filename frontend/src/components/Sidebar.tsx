import React from 'react';
import { Icon } from './Icon.tsx';
import { User, ApplicationSettings } from '../types.ts';
import { QuranEmblemLogo } from './QuranEmblemLogo.tsx';

interface SidebarProps {
  activeView:
    | 'map'
    | 'events'
    | 'mitra'
    | 'superadmin'
    | 'laravel_docs'
    | 'users'
    | 'reports'
    | 'manage_events'
    | 'manage_tpq'
    | 'bank_soal'
    | 'kosakata'
    | 'approvals'
    | 'participants'
    | 'disabilities'
    | 'settings'
    | 'articles';
  currentUser: User | null;
  appSettings?: ApplicationSettings;
  onNavigate: (view: any) => void;
  onOpenLogs?: () => void;
  onOpenChangePassword?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  currentUser,
  appSettings,
  onNavigate,
  onOpenLogs,
  onOpenChangePassword,
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const roleName = currentUser?.role === 'superadmin' ? 'Super Admin' : currentUser ? 'Mitra' : 'Peserta';

  const handleItemClick = (action: () => void) => {
    action();
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  const isItemActive = (viewKey: string) => {
    if (viewKey === 'dashboard') {
      return activeView === 'superadmin' || activeView === 'mitra';
    }
    return activeView === viewKey;
  };

  const navItemClass = (isActive: boolean) =>
    `w-full flex items-center justify-center group-hover:justify-start gap-3 px-0 group-hover:px-4 py-2.5 rounded-xl text-[13px] transition-all text-left cursor-pointer ${
      isActive
        ? 'bg-[#e0f2fe] text-[#0369a1] font-bold shadow-xs'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium'
    }`;

  const renderContent = (isMobile = false) => (
    <div className="flex flex-col justify-between h-full bg-white select-none">
      {/* Top Brand & Profiles */}
      <div className="overflow-y-auto pr-1">
        {/* Brand Header matching the image */}
        <div className="flex items-center justify-center group-hover:justify-between gap-2.5 px-3 py-4 mb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            {appSettings?.logo ? (
              <img
                src={appSettings.logo}
                alt={appSettings.applicationName || 'Logo'}
                className="w-8 h-8 object-contain rounded-lg shrink-0"
              />
            ) : (
              <QuranEmblemLogo size="sm" />
            )}
            <div className="flex flex-col min-w-0 sidebar-brand-text opacity-0 w-0 overflow-hidden whitespace-nowrap group-hover:opacity-100 group-hover:w-auto">
              <span className="text-[13.5px] font-bold text-slate-900 tracking-tight leading-tight truncate">
                {appSettings?.applicationName || "Event For Disability to Qur'an"}
              </span>
              <span className="text-[11px] text-slate-500 font-semibold flex items-center gap-1.5 mt-0.5">
                <span>{roleName}</span>
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              </span>
            </div>
          </div>

          {/* Mobile Close Button */}
          {isMobile && onCloseMobile && (
            <button
              onClick={onCloseMobile}
              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors shrink-0 cursor-pointer"
              aria-label="Tutup Menu"
            >
              <Icon name="close" className="text-[20px]" />
            </button>
          )}
        </div>

        {/* Nav Items - Pure Text Only (No Icons) */}
        <nav className="space-y-1 px-1.5">
          {/* Dashboard Utama */}
          {currentUser && (
            <button
              onClick={() => handleItemClick(() => onNavigate(currentUser.role === 'superadmin' ? 'superadmin' : 'mitra'))}
              className={navItemClass(isItemActive('dashboard'))}
            >
              <Icon name="home" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Dashboard Utama</span>
            </button>
          )}

          {/* Application Setting (Super Admin) */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('settings'))}
              className={navItemClass(isItemActive('settings'))}
            >
              <Icon name="settings" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Application Setting</span>
            </button>
          )}

          {/* KATALOG & PETA Group */}
          <div className="pt-3 pb-1">
            <span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto  text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3">
              Katalog & Peta
            </span>
          </div>

          {/* Event Pelatihan */}
          <button
            onClick={() => handleItemClick(() => onNavigate('events'))}
            className={navItemClass(isItemActive('events'))}
          >
            <Icon name="calendar" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Event Pelatihan</span>
          </button>

          {/* Peta Mitra & Yayasan */}
          <button
            onClick={() => handleItemClick(() => {
              if (activeView === 'events') {
                document.getElementById('peta-lokasi')?.scrollIntoView({ behavior: 'smooth' });
              } else {
                onNavigate('events');
                setTimeout(() => {
                  document.getElementById('peta-lokasi')?.scrollIntoView({ behavior: 'smooth' });
                }, 100);
              }
            })}
            className={navItemClass(isItemActive('map'))}
          >
            <Icon name="map-pin" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Peta Mitra & Yayasan</span>
          </button>

          {/* KELOLA & MASTER Group */}
          <div className="pt-3 pb-1">
            <span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto  text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3">
              Kelola & Master
            </span>
          </div>

          {/* Persetujuan Pengajuan (Super Admin only) */}
          {currentUser?.role === 'superadmin' && (
            <button onClick={() => handleItemClick(() => onNavigate('approvals'))} className={navItemClass(isItemActive('approvals'))}>
              <Icon name="check-circle" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Persetujuan Pengajuan</span>
            </button>
          )}

          {/* Kelola Event */}
          {currentUser && (currentUser.role === 'superadmin' || currentUser.role === 'mitra') && (
            <button
              onClick={() => handleItemClick(() => onNavigate('manage_events'))}
              className={navItemClass(isItemActive('manage_events'))}
            >
              <Icon name="briefcase" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Kelola Event</span>
            </button>
          )}

          {/* Kelola Pendidikan TPQ */}
          {currentUser && (currentUser.role === 'superadmin' || currentUser.role === 'mitra') && (
            <button
              onClick={() => handleItemClick(() => onNavigate('manage_tpq'))}
              className={navItemClass(isItemActive('manage_tpq'))}
            >
              <Icon name="book-open" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Kelola Pendidikan</span>
            </button>
          )}

          {/* Manajemen Artikel (Super Admin only) */}
          {currentUser && currentUser.role === 'superadmin' && (
            <button onClick={() => handleItemClick(() => onNavigate('articles'))} className={navItemClass(isItemActive('articles'))}>
              <Icon name="file-text" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Manajemen Artikel</span>
            </button>
          )}

          {/* Bank Soal (terpusat, hanya Super Admin) */}
          {currentUser && currentUser.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('bank_soal'))}
              className={navItemClass(isItemActive('bank_soal'))}
            >
              <Icon name="edit" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Bank Soal</span>
            </button>
          )}

          {/* Kosakata Isyarat Keislaman */}
          <button
            onClick={() => handleItemClick(() => onNavigate('kosakata'))}
            className={navItemClass(isItemActive('kosakata'))}
          >
            <Icon name="book" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Kosakata Isyarat Keislaman</span>
          </button>

          {/* Data Peserta (Super Admin: semua peserta; Mitra: hanya peserta event/program miliknya) */}
          {currentUser && (currentUser.role === 'superadmin' || currentUser.role === 'mitra') && (
            <button
              onClick={() => handleItemClick(() => onNavigate('participants'))}
              className={navItemClass(isItemActive('participants'))}
            >
              <Icon name="users" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Data Peserta</span>
            </button>
          )}

          {/* Kelola Disabilitas (Superadmin only) */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('disabilities'))}
              className={navItemClass(isItemActive('disabilities'))}
            >
              <Icon name="heart" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Kelola Disabilitas</span>
            </button>
          )}

          {/* Manajemen Pengguna (Superadmin only) */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('users'))}
              className={navItemClass(isItemActive('users'))}
            >
              <Icon name="user" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Manajemen Pengguna</span>
            </button>
          )}

          {/* Laporan & Statistik (Superadmin only) */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('reports'))}
              className={navItemClass(isItemActive('reports'))}
            >
              <Icon name="bar-chart" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Laporan & Statistik</span>
            </button>
          )}

          {/* Ganti Password */}
          {currentUser && onOpenChangePassword && (
            <button
              onClick={() => handleItemClick(onOpenChangePassword)}
              className="w-full flex items-center px-4 py-2.5 rounded-xl text-[13px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all text-left cursor-pointer"
            >
              <Icon name="lock" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Ganti Password</span>
            </button>
          )}

          {/* Logs Sistem */}
          {currentUser && onOpenLogs && (
            <button
              onClick={() => handleItemClick(onOpenLogs)}
              className="w-full flex items-center px-4 py-2.5 rounded-xl text-[13px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all text-left cursor-pointer"
            >
              <Icon name="activity" className="text-[18px] shrink-0" /><span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto ">Logs Sistem</span>
            </button>
          )}
        </nav>
      </div>

      {/* Footer Side Nav */}
      <div className="border-t border-slate-200 p-3 shrink-0">
        <div className="px-1 group-hover:px-3.5 py-2.5 flex items-center justify-center group-hover:justify-between text-slate-600 bg-slate-50 rounded-xl border border-slate-200/80">
          <span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto  text-[12px] font-semibold text-slate-700">Logo Sistem</span>
          <span className="sidebar-label opacity-0 w-0 overflow-hidden whitespace-nowrap transition-all duration-200 group-hover:opacity-100 group-hover:w-auto  text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 font-bold text-emerald-800">
            Aktif
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="group peer fixed top-0 left-0 h-screen w-16 hover:w-64 focus-within:w-64 z-50 bg-white border-r border-slate-200 flex flex-col justify-between hidden md:flex shadow-xs overflow-hidden transition-[width] duration-300 ease-in-out">
        {renderContent(false)}
      </aside>

      {/* Mobile Slide-over Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
            onClick={onCloseMobile}
            aria-label="Tutup Overlay"
          />
          {/* Drawer Box */}
          <aside className="group relative z-10 h-screen w-72 max-w-[85vw] bg-white border-r border-slate-200 flex flex-col justify-between shadow-2xl animate-in slide-in-from-left duration-200">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
