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
    | 'evaluasi'
    | 'sertifikasi'
    | 'kosakata'
    | 'approvals'
    | 'participants'
    | 'disabilities'
    | 'settings'
    | 'articles'
    | 'contacts'
    | 'logs';
  currentUser: User | null;
  appSettings?: ApplicationSettings;
  onNavigate: (view: any) => void;
  onOpenChangePassword?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  isDesktopExpanded?: boolean;
  onDesktopExpandedChange?: (expanded: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  currentUser,
  appSettings,
  onNavigate,
  onOpenChangePassword,
  isMobileOpen = false,
  onCloseMobile,
  isDesktopExpanded = false,
  onDesktopExpandedChange,
}) => {
  const roleName = currentUser?.role === 'superadmin' ? 'Super Admin' : currentUser ? 'Mitra' : 'Peserta';

  const mobileCloseRef = React.useRef<HTMLButtonElement>(null);
  const touchStartRef = React.useRef<{ x: number; y: number } | null>(null);
  const isDraggingRef = React.useRef(false);
  const [dragX, setDragX] = React.useState(0);

  React.useEffect(() => {
    if (!isMobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    // Pindahkan fokus ke tombol tutup setelah drawer mulai bergeser masuk.
    const focusTimer = window.setTimeout(() => mobileCloseRef.current?.focus({ preventScroll: true }), 50);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseMobile?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      // Kembalikan fokus ke tombol hamburger saat drawer ditutup.
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, [isMobileOpen, onCloseMobile]);

  // Geser ke kiri pada drawer untuk menutupnya (gestur umum di mobile).
  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
    isDraggingRef.current = false;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    if (!start) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (!isDraggingRef.current) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5) isDraggingRef.current = true;
      else return;
    }
    setDragX(Math.min(0, dx));
  };
  const handleTouchEnd = () => {
    const shouldClose = isDraggingRef.current && dragX < -72;
    touchStartRef.current = null;
    isDraggingRef.current = false;
    setDragX(0);
    if (shouldClose) onCloseMobile?.();
  };

  const handleDesktopPointerEnter = () => {
    if (window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) {
      onDesktopExpandedChange?.(true);
    }
  };

  const handleDesktopPointerLeave = () => {
    if (window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) {
      onDesktopExpandedChange?.(false);
    }
  };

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

  const renderContent = (isMobile = false) => {
  // Di drawer mobile menu selalu tampil penuh (ikon + teks, rata kiri).
  const expanded = isMobile || isDesktopExpanded;

  const navItemClass = (isActive: boolean) =>
    `relative w-full flex items-center gap-3 ${expanded ? 'px-4 justify-start' : 'px-2 justify-center'} py-2.5 rounded-xl ${
      isMobile ? 'text-[14px] min-h-12' : 'text-[13px] min-h-11'
    } transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
      isActive
        ? 'bg-[#e0f2fe] text-[#0369a1] font-bold before:absolute before:left-0 before:top-2.5 before:bottom-2.5 before:w-[3px] before:rounded-full before:bg-[#0369a1]'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 active:bg-slate-200/70 font-medium'
    }`;

  return (
    <div data-expanded={(isMobile || isDesktopExpanded) ? "true" : "false"} className="group flex flex-col justify-between h-full min-h-0 w-full min-w-0 bg-white select-none">
      {/* Top Brand & Profiles */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {/* Brand Header matching the image */}
        <div className={`flex items-center ${expanded ? "justify-between gap-2.5 px-3" : "justify-center px-1"} ${isMobile ? 'py-3.5 px-4' : 'py-3 sm:py-4'} mb-2 border-b border-slate-200 min-h-[64px]`}>
          <div className={`flex items-center ${expanded ? "gap-2.5" : "justify-center"} min-w-0`}>
            {appSettings?.logo ? (
              <img
                src={appSettings.logo}
                alt={appSettings.applicationName || 'Logo'}
                className="w-8 h-8 object-contain rounded-lg shrink-0"
              />
            ) : (
              <QuranEmblemLogo size="sm" />
            )}
            <div className={`flex flex-col min-w-0 ${expanded ? "" : "md:hidden"}`}>
              <span className={`text-[13.5px] font-bold text-slate-900 tracking-tight leading-tight ${isMobile ? 'line-clamp-2' : 'truncate'}`}>
                {appSettings?.applicationName || "Event For Disability to Qur'an"}
              </span>
              <span className="text-[11px] text-slate-500 font-semibold flex items-center gap-1.5 mt-0.5">
                <span>{roleName}</span>
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              </span>
            </div>
          </div>

          {/* Desktop touch/tablet toggle; mouse users can also hover the sidebar. */}
          {!isMobile && onDesktopExpandedChange && (
            <button
              type="button"
              onClick={() => onDesktopExpandedChange(!isDesktopExpanded)}
              className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              aria-label={isDesktopExpanded ? "Kecilkan sidebar" : "Perbesar sidebar"}
              aria-expanded={isDesktopExpanded}
              title={isDesktopExpanded ? "Kecilkan sidebar" : "Perbesar sidebar"}
            >
              <Icon name={isDesktopExpanded ? "chevron-left" : "chevron-right"} className="text-[18px]" />
            </button>
          )}

          {/* Mobile Close Button */}
          {isMobile && onCloseMobile && (
            <button
              ref={mobileCloseRef}
              type="button"
              onClick={onCloseMobile}
              className="inline-flex items-center justify-center w-10 h-10 -mr-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 active:bg-slate-200 rounded-full transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              aria-label="Tutup menu navigasi"
            >
              <Icon name="close" className="text-[20px]" />
            </button>
          )}
        </div>

        {/* Nav Items - Pure Text Only (No Icons) */}
        <nav className={`space-y-1 pb-3 ${isMobile ? 'px-3' : 'px-1.5'}`} aria-label="Menu">
          {/* Dashboard Utama */}
          {currentUser && (
            <button
              onClick={() => handleItemClick(() => onNavigate(currentUser.role === 'superadmin' ? 'superadmin' : 'mitra'))}
              className={navItemClass(isItemActive('dashboard'))}
            >
              <Icon name="home" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Dashboard Utama</span>
            </button>
          )}

          {/* Application Setting (Super Admin) */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('settings'))}
              className={navItemClass(isItemActive('settings'))}
            >
              <Icon name="settings" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Application Setting</span>
            </button>
          )}

          {/* KATALOG & PETA Group */}
          <div className="pt-3 pb-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 group-data-[expanded=false]:hidden">
              Katalog & Peta
            </span>
          </div>

          {/* Event Pelatihan */}
          <button
            onClick={() => handleItemClick(() => onNavigate('events'))}
            className={navItemClass(isItemActive('events'))}
          >
            <Icon name="calendar" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Kegiatan</span>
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
            <Icon name="map-pin" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Peta Mitra</span>
          </button>

          {/* KELOLA & MASTER Group */}
          <div className="pt-3 pb-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 group-data-[expanded=false]:hidden">
              Kelola & Master
            </span>
          </div>

          {/* Persetujuan Pengajuan (Super Admin only) */}
          {currentUser?.role === 'superadmin' && (
            <button onClick={() => handleItemClick(() => onNavigate('approvals'))} className={navItemClass(isItemActive('approvals'))}>
              <Icon name="check-circle" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Persetujuan Pengajuan</span>
            </button>
          )}

          {/* Kelola Event */}
          {currentUser && (currentUser.role === 'superadmin' || currentUser.role === 'mitra') && (
            <button
              onClick={() => handleItemClick(() => onNavigate('manage_events'))}
              className={navItemClass(isItemActive('manage_events'))}
            >
              <Icon name="briefcase" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Kelola Kegiatan</span>
            </button>
          )}

          {/* Kelola Pendidikan TPQ */}
          {currentUser && (currentUser.role === 'superadmin' || currentUser.role === 'mitra') && (
            <button
              onClick={() => handleItemClick(() => onNavigate('manage_tpq'))}
              className={navItemClass(isItemActive('manage_tpq'))}
            >
              <Icon name="book-open" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Kelola Pembelajaran</span>
            </button>
          )}

          {/* Manajemen Artikel (Super Admin only) */}
          {currentUser && currentUser.role === 'superadmin' && (
            <button onClick={() => handleItemClick(() => onNavigate('articles'))} className={navItemClass(isItemActive('articles'))}>
              <Icon name="file-text" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Manajemen Materi</span>
            </button>
          )}

          {/* Kontak & Bantuan (Super Admin only) */}
          {currentUser && currentUser.role === 'superadmin' && (
            <button onClick={() => handleItemClick(() => onNavigate('contacts'))} className={navItemClass(isItemActive('contacts'))}>
              <Icon name="chat" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Kontak & Bantuan</span>
            </button>
          )}

          {/* Bank Soal (terpusat, hanya Super Admin) */}
          {currentUser && currentUser.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('bank_soal'))}
              className={navItemClass(isItemActive('bank_soal'))}
            >
              <Icon name="edit" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Bank Soal</span>
            </button>
          )}

          {/* Evaluasi kegiatan & narasumber (Super Admin: semua event; Mitra: hanya event miliknya) */}
          {currentUser && (currentUser.role === 'superadmin' || currentUser.role === 'mitra') && (
            <button
              onClick={() => handleItemClick(() => onNavigate('evaluasi'))}
              className={navItemClass(isItemActive('evaluasi'))}
            >
              <Icon name="star" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Evaluasi</span>
            </button>
          )}

          {/* Sertifikasi Kegiatan & Pembelajaran (khusus Super Admin, tidak tampil di dashboard Mitra) */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('sertifikasi'))}
              className={navItemClass(isItemActive('sertifikasi'))}
            >
              <Icon name="award" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Sertifikasi</span>
            </button>
          )}

          {/* Kosaisyarat Keislaman (khusus Super Admin) */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('kosakata'))}
              className={navItemClass(isItemActive('kosakata'))}
            >
              <Icon name="book" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Kosaisyarat Keislaman</span>
            </button>
          )}

          {/* Data Peserta (Super Admin: semua peserta; Mitra: hanya peserta event/program miliknya) */}
          {currentUser && (currentUser.role === 'superadmin' || currentUser.role === 'mitra') && (
            <button
              onClick={() => handleItemClick(() => onNavigate('participants'))}
              className={navItemClass(isItemActive('participants'))}
            >
              <Icon name="users" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Data Peserta</span>
            </button>
          )}

          {/* Kelola Disabilitas (Superadmin only) */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('disabilities'))}
              className={navItemClass(isItemActive('disabilities'))}
            >
              <Icon name="heart" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Kelola Disabilitas</span>
            </button>
          )}

          {/* Manajemen Pengguna (Superadmin only) */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('users'))}
              className={navItemClass(isItemActive('users'))}
            >
              <Icon name="user" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Manajemen Pengguna</span>
            </button>
          )}

          {/* Statistik Pengunjung Website (Superadmin only) */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('reports'))}
              className={navItemClass(isItemActive('reports'))}
            >
              <Icon name="bar-chart" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Statistik Pengunjung Website</span>
            </button>
          )}

          {/* Ganti Password */}
          {currentUser && onOpenChangePassword && (
            <button
              onClick={() => handleItemClick(onOpenChangePassword)}
              className={navItemClass(false)}
            >
              <Icon name="lock" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Ganti Password</span>
            </button>
          )}

          {/* Logs Sistem */}
          {currentUser?.role === 'superadmin' && (
            <button
              onClick={() => handleItemClick(() => onNavigate('logs'))}
              className={navItemClass(isItemActive('logs'))}
              aria-current={isItemActive('logs') ? 'page' : undefined}
            >
              <Icon name="activity" className="text-[18px] shrink-0" /><span className="group-data-[expanded=false]:hidden">Logs Sistem</span>
            </button>
          )}
        </nav>
      </div>

      {/* Footer Side Nav */}
      <div className="border-t border-slate-200 p-3 shrink-0 group-data-[expanded=false]:hidden">
        <div className="px-3.5 py-2.5 flex items-center justify-between text-slate-600 bg-slate-50 rounded-xl border border-slate-200/80">
          <span className="text-[12px] font-semibold text-slate-700">Logo Sistem</span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 font-bold text-emerald-800">
            Aktif
          </span>
        </div>
      </div>
    </div>
  );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        onMouseEnter={handleDesktopPointerEnter}
        onMouseLeave={handleDesktopPointerLeave}
        className={`peer fixed inset-y-0 left-0 z-40 hidden md:flex flex-col bg-white border-r border-slate-200 shadow-sm overflow-hidden transition-[width] duration-200 ease-out ${
          isDesktopExpanded ? 'w-64' : 'w-16'
        }`}
        aria-label="Navigasi utama"
      >
        {renderContent(false)}
      </aside>

      {/* Mobile Slide-over Drawer: selalu ter-render supaya bisa beranimasi saat buka & tutup */}
      <div
        className={`fixed inset-0 z-[60] md:hidden transition-[visibility] duration-300 ${
          isMobileOpen ? 'visible' : 'invisible pointer-events-none'
        }`}
        role="presentation"
        aria-hidden={!isMobileOpen}
        {...({ inert: !isMobileOpen } as Record<string, unknown>)}
      >
        {/* Backdrop */}
        <button
          type="button"
          tabIndex={-1}
          className={`absolute inset-0 bg-slate-950/50 backdrop-blur-[2px] motion-reduce:transition-none ${
            dragX === 0 ? 'transition-opacity duration-300 ease-out' : ''
          } ${isMobileOpen ? 'opacity-100' : 'opacity-0'}`}
          style={dragX !== 0 ? { opacity: Math.max(0, 1 + dragX / 320) } : undefined}
          onClick={onCloseMobile}
          aria-label="Tutup menu navigasi"
        />
        {/* Drawer Box */}
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          style={dragX !== 0 ? { transform: `translateX(${dragX}px)`, transition: 'none' } : undefined}
          className={`absolute inset-y-0 left-0 h-dvh w-[min(20rem,86vw)] bg-white rounded-r-3xl flex flex-col overflow-hidden shadow-[8px_0_32px_-8px_rgba(15,23,42,0.35)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] will-change-transform transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
            isMobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderContent(true)}
        </aside>
      </div>
    </>
  );
};
