import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon.tsx';
import { SystemLog, LogUserActivity } from '../types.ts';

interface LogsModalProps {
  isOpen: boolean;
  onClose: () => void;
  logs: SystemLog[];
  onRefreshLogs?: () => void;
  onClearLogs?: () => void;
  onDeleteLogItem?: (id: string) => void;
}

type RoleFilter = 'all' | 'mitra' | 'superadmin' | 'other';

const MODULE_FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'support', label: 'Pesan / Kontak' },
  { id: 'profile', label: 'Profil' },
  { id: 'settings', label: 'Settings' },
  { id: 'events', label: 'Event' },
  { id: 'tpq', label: 'Pendidikan TPQ' },
  { id: 'participants', label: 'Peserta' },
  { id: 'kehadiran', label: 'Kehadiran' },
  { id: 'certificates', label: 'Sertifikat' },
  { id: 'assessment', label: 'Pre/Post Test' },
  { id: 'evaluasi', label: 'Evaluasi' },
  { id: 'disability', label: 'Disabilitas' },
  { id: 'categories', label: 'Kategori' },
  { id: 'communities', label: 'Komunitas' },
  { id: 'articles', label: 'Artikel' },
  { id: 'bank-soal', label: 'Bank Soal' },
  { id: 'kosakata-isyarat', label: 'Kosakata Isyarat' },
  { id: 'auth', label: 'Autentikasi' },
  { id: 'system', label: 'Sistem' },
];

const ROLE_FILTERS: { id: RoleFilter; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'mitra', label: 'Mitra' },
  { id: 'superadmin', label: 'Super Admin' },
  { id: 'other', label: 'Pengunjung / Sistem' },
];

const MODULE_BADGES: Record<string, { label: string; color: string }> = {
  profile: { label: 'Profil', color: 'bg-purple-100 text-purple-800' },
  settings: { label: 'Settings', color: 'bg-cyan-100 text-cyan-800' },
  events: { label: 'Event', color: 'bg-emerald-100 text-emerald-800' },
  disability: { label: 'Disabilitas', color: 'bg-indigo-100 text-indigo-800' },
  participants: { label: 'Peserta', color: 'bg-amber-100 text-amber-800' },
  auth: { label: 'Autentikasi', color: 'bg-rose-100 text-rose-800' },
  support: { label: 'Bantuan / Kontak', color: 'bg-teal-100 text-teal-800' },
  tpq: { label: 'Pendidikan TPQ', color: 'bg-lime-100 text-lime-800' },
  categories: { label: 'Kategori', color: 'bg-orange-100 text-orange-800' },
  communities: { label: 'Komunitas', color: 'bg-cyan-100 text-cyan-800' },
  articles: { label: 'Artikel', color: 'bg-fuchsia-100 text-fuchsia-800' },
  'bank-soal': { label: 'Bank Soal', color: 'bg-violet-100 text-violet-800' },
  'kosakata-isyarat': { label: 'Kosakata Isyarat', color: 'bg-pink-100 text-pink-800' },
  kehadiran: { label: 'Kehadiran', color: 'bg-sky-100 text-sky-800' },
  certificates: { label: 'Sertifikat', color: 'bg-yellow-100 text-yellow-800' },
  assessment: { label: 'Pre/Post Test', color: 'bg-blue-100 text-blue-800' },
  evaluasi: { label: 'Evaluasi', color: 'bg-stone-100 text-stone-700' },
};

const getModuleBadge = (mod: string) =>
  MODULE_BADGES[mod] ?? { label: !mod || mod === 'system' ? 'Sistem' : mod, color: 'bg-gray-100 text-gray-700' };

const getRoleBadge = (role: string) => {
  switch (role) {
    case 'mitra':
      return { label: 'Mitra', color: 'bg-sky-100 text-sky-800 border-sky-200' };
    case 'superadmin':
      return { label: 'Super Admin', color: 'bg-rose-100 text-rose-800 border-rose-200' };
    case 'guest':
      return { label: 'Pengunjung', color: 'bg-gray-100 text-gray-700 border-gray-200' };
    default:
      return { label: 'Sistem', color: 'bg-gray-100 text-gray-700 border-gray-200' };
  }
};

const getStatusBadge = (status: SystemLog['status']) => {
  switch (status) {
    case 'success':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'warning':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'error':
      return 'bg-red-100 text-red-800 border-red-200';
    default:
      return 'bg-blue-100 text-blue-800 border-blue-200';
  }
};

const statusDot = (status: SystemLog['status']) =>
  status === 'success' ? 'bg-emerald-500' : status === 'warning' ? 'bg-amber-500' : status === 'error' ? 'bg-red-500' : 'bg-blue-500';

const formatShort = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString('id-ID', {
        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
      })
    : '-';

const formatLong = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString('id-ID', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
      })
    : '-';

/** Nomor lokal Indonesia (08xx) / 62xx / 8xx diubah ke format wa.me. */
const toWhatsAppNumber = (phone?: string | null): string | null => {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
};

const InfoRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[110px_1fr] gap-2 py-1.5 border-b border-gray-100 last:border-b-0">
    <dt className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide pt-0.5">{label}</dt>
    <dd className="text-[13px] text-gray-900 break-words min-w-0">{children}</dd>
  </div>
);

const Missing: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <span className="text-gray-400 italic">{children ?? 'Tidak tersedia'}</span>
);

interface LogDetailPanelProps {
  log: SystemLog;
  onClose: () => void;
  onFilterUser: (userId: string) => void;
}

const LogDetailPanel: React.FC<LogDetailPanelProps> = ({ log, onClose, onFilterUser }) => {
  const [activity, setActivity] = useState<LogUserActivity | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    setActivity(null);
    setError('');
    if (!log.userId) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    fetch(`/api/logs/user/${encodeURIComponent(log.userId)}?limit=15`, { signal: controller.signal })
      .then(async res => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || 'Gagal memuat riwayat pengguna.');
        return data as LogUserActivity;
      })
      .then(data => setActivity(data))
      .catch(err => {
        if (err?.name !== 'AbortError') setError(err instanceof Error ? err.message : 'Gagal memuat riwayat pengguna.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [log.userId]);

  // Data profil terbaru dari server dipakai bila sudah termuat; sebelum itu pakai data yang menempel di log.
  const profile = activity?.profile;
  const username = profile?.username ?? log.user;
  const role = getRoleBadge(profile?.role ?? log.userRole);
  const email = profile?.email ?? log.userEmail ?? null;
  const phone = profile?.phone ?? log.userPhone ?? null;
  const organization = profile?.organization ?? log.userOrganization ?? null;
  const accountDeleted = profile ? !profile.exists : Boolean(log.userId) && log.userExists === false;
  const waNumber = toWhatsAppNumber(phone);
  const mod = getModuleBadge(log.module);
  const isAccountRole = log.userRole === 'mitra' || log.userRole === 'superadmin';

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/40" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-detail-title"
        className="w-full max-w-md h-full bg-white shadow-2xl border-l border-gray-200 flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Icon name="person_search" className="text-[20px]" />
            </div>
            <h4 id="log-detail-title" className="text-[15px] font-bold text-gray-900 truncate">Detail Log & Pelaku</h4>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup detail log"
            className="p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200 transition-colors cursor-pointer"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Identitas pelaku */}
          <section aria-label="Identitas pelaku">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-11 h-11 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[16px] font-bold shrink-0" aria-hidden="true">
                {(username || '?').trim().charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-gray-900 leading-tight break-words">{username}</p>
                <span className={`inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${role.color}`}>{role.label}</span>
              </div>
            </div>

            {accountDeleted && (
              <p className="mb-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Akun ini sudah dihapus. Email dan kontak di bawah adalah salinan saat aktivitas terjadi.
              </p>
            )}
            {!log.userId && (
              <p className="mb-2 text-[11px] text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
                {isAccountRole
                  ? 'Email dan kontak tidak tersedia: log ini dicatat sebelum detail pelaku aktif dan namanya tidak cocok dengan tepat satu akun.'
                  : 'Aktivitas ini tidak terkait akun login (pengunjung atau proses sistem).'}
              </p>
            )}

            <dl>
              <InfoRow label="Username">{username || <Missing />}</InfoRow>
              <InfoRow label="Email">
                {email ? (
                  <a href={`mailto:${email}`} className="text-primary hover:underline">{email}</a>
                ) : <Missing />}
              </InfoRow>
              <InfoRow label="Kontak">
                {phone ? (
                  <span className="flex items-center gap-2 flex-wrap">
                    <a href={`tel:${phone.replace(/\s+/g, '')}`} className="text-primary hover:underline">{phone}</a>
                    {waNumber && (
                      <a
                        href={`https://wa.me/${waNumber}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5 hover:bg-emerald-100"
                      >
                        <Icon name="whatsapp" className="text-[12px]" />
                        WhatsApp
                      </a>
                    )}
                  </span>
                ) : <Missing />}
              </InfoRow>
              {(isAccountRole || organization) && (
                <InfoRow label="Lembaga">{organization || <Missing />}</InfoRow>
              )}
              {(profile?.city || profile?.province) && (
                <InfoRow label="Lokasi">{[profile.city, profile.province].filter(Boolean).join(', ')}</InfoRow>
              )}
              {profile?.registeredAt && <InfoRow label="Terdaftar">{formatLong(profile.registeredAt)}</InfoRow>}
              {log.userId && <InfoRow label="ID Akun"><code className="text-[12px] text-gray-600">{log.userId}</code></InfoRow>}
            </dl>
          </section>

          {/* Rincian aktivitas */}
          <section aria-label="Rincian aktivitas">
            <h5 className="text-[12px] font-bold text-gray-700 uppercase tracking-wide mb-1">Rincian Aktivitas</h5>
            <dl>
              <InfoRow label="Aksi"><span className="font-semibold">{log.action}</span></InfoRow>
              <InfoRow label="Modul">
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${mod.color}`}>{mod.label}</span>
              </InfoRow>
              <InfoRow label="Status">
                <span className={`text-[10px] font-bold px-2 py-0.5 border rounded ${getStatusBadge(log.status)}`}>{log.status.toUpperCase()}</span>
                {Boolean(log.isPermanent) && (
                  <span className="ml-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">RIWAYAT PERMANEN</span>
                )}
              </InfoRow>
              <InfoRow label="Waktu">{formatLong(log.timestamp)}</InfoRow>
              <InfoRow label="ID Log"><code className="text-[12px] text-gray-600 break-all">{log.id}</code></InfoRow>
            </dl>
            <p className="mt-2 text-[12px] text-gray-700 leading-relaxed bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 whitespace-pre-wrap break-words">
              {log.details}
            </p>
          </section>

          {/* Riwayat pengguna */}
          {log.userId && (
            <section aria-label="Riwayat aktivitas pengguna" aria-live="polite">
              <h5 className="text-[12px] font-bold text-gray-700 uppercase tracking-wide mb-2">Riwayat Aktivitas Pengguna Ini</h5>
              {loading && <p className="text-[12px] text-gray-500">Memuat riwayat pengguna…</p>}
              {error && <p className="text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
              {activity && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-2">
                      <p className="text-[10px] text-gray-500">Total aktivitas</p>
                      <p className="text-[15px] font-bold text-gray-900">{activity.stats.total}</p>
                    </div>
                    <div className="rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-2">
                      <p className="text-[10px] text-gray-500">Terakhir aktif</p>
                      <p className="text-[11px] font-semibold text-gray-900 leading-tight">{formatShort(activity.stats.lastActivity)}</p>
                    </div>
                    <div className="rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-2">
                      <p className="text-[10px] text-gray-500">Login terakhir</p>
                      <p className="text-[11px] font-semibold text-gray-900 leading-tight">{formatShort(activity.stats.lastLogin)}</p>
                    </div>
                  </div>

                  {(activity.stats.warnings > 0 || activity.stats.errors > 0) && (
                    <p className="text-[11px] text-gray-600">
                      Peringatan: <strong>{activity.stats.warnings}</strong> · Error: <strong>{activity.stats.errors}</strong>
                    </p>
                  )}

                  {activity.stats.byModule.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {activity.stats.byModule.map(m => {
                        const badge = getModuleBadge(m.module);
                        return (
                          <span key={m.module} className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${badge.color}`}>
                            {badge.label}: {m.count}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <ul className="space-y-1.5">
                    {activity.logs.map(item => (
                      <li
                        key={item.id}
                        className={`rounded-lg border px-3 py-2 ${item.id === log.id ? 'border-primary/40 bg-primary/5' : 'border-gray-100 bg-white'}`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${statusDot(item.status)}`} aria-hidden="true" />
                          <span className="text-[12px] font-semibold text-gray-900 truncate">{item.action}</span>
                          {item.id === log.id && <span className="text-[9px] font-bold text-primary">LOG INI</span>}
                        </div>
                        <p className="text-[11px] text-gray-500 mt-0.5 pl-4">{formatShort(item.timestamp)}</p>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => onFilterUser(log.userId as string)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-white text-[12px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Icon name="filter_list" className="text-[16px]" />
                    Tampilkan semua log pengguna ini
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      </aside>
    </div>
  );
};

export const LogsModal: React.FC<LogsModalProps> = ({
  isOpen,
  onClose,
  logs,
  onRefreshLogs,
  onClearLogs,
  onDeleteLogItem,
}) => {
  const [selectedModule, setSelectedModule] = useState<string>('all');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [userFilter, setUserFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [detailLog, setDetailLog] = useState<SystemLog | null>(null);

  useEffect(() => {
    if (!isOpen) setDetailLog(null);
  }, [isOpen]);

  const closeDetail = useCallback(() => setDetailLog(null), []);

  // Daftar pelaku unik (berdasarkan ID akun) untuk filter per-orang.
  const actorOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; role: string; email: string | null }>();
    logs.forEach(log => {
      if (log.userId && !map.has(log.userId)) {
        map.set(log.userId, { id: log.userId, name: log.user, role: log.userRole, email: log.userEmail ?? null });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter(log => {
      const matchesModule = selectedModule === 'all' || log.module === selectedModule;
      const matchesRole =
        roleFilter === 'all' ||
        (roleFilter === 'other' ? log.userRole !== 'mitra' && log.userRole !== 'superadmin' : log.userRole === roleFilter);
      const matchesUser = userFilter === 'all' || log.userId === userFilter;
      const matchesSearch =
        q === '' ||
        [log.action, log.details, log.user, log.userEmail, log.userPhone, log.userOrganization].some(value =>
          String(value ?? '').toLowerCase().includes(q)
        );
      return matchesModule && matchesRole && matchesUser && matchesSearch;
    });
  }, [logs, selectedModule, roleFilter, userFilter, searchQuery]);

  const hasActiveFilter = selectedModule !== 'all' || roleFilter !== 'all' || userFilter !== 'all' || searchQuery !== '';
  const resetFilters = () => {
    setSelectedModule('all');
    setRoleFilter('all');
    setUserFilter('all');
    setSearchQuery('');
  };

  if (!isOpen) return null;

  const chipClass = (active: boolean) =>
    `px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
      active ? 'bg-primary text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden border border-gray-200">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Icon name="history" className="text-[22px]" />
            </div>
            <div>
              <h3 className="text-[17px] font-bold text-gray-900 leading-tight">
                Logs Aktivitas Sistem
              </h3>
              <p className="text-[12px] text-gray-500">
                Audit riwayat aksi seluruh pengguna (Mitra dan Super Admin) beserta identitas pelakunya. Klik satu log untuk melihat detail.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onRefreshLogs && (
              <button
                onClick={onRefreshLogs}
                title="Muat Ulang Data Logs"
                aria-label="Muat ulang data logs"
                className="p-2 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-200 transition-colors cursor-pointer"
              >
                <Icon name="refresh" className="text-[20px]" />
              </button>
            )}
            {onClearLogs && logs.some(log => !Boolean(log.isPermanent)) && (
              <button
                onClick={() => {
                  if (confirm('Apakah Anda yakin ingin menghapus semua log aktivitas biasa? Riwayat siapa yang menghapus dan kapan akan tetap tersimpan permanen dan tidak dapat dihapus.')) {
                    onClearLogs();
                  }
                }}
                title="Hapus Semua Riwayat Logs"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 text-[12px] font-semibold transition-colors cursor-pointer"
              >
                <Icon name="delete_sweep" className="text-[17px]" />
                <span>Hapus Semua Log</span>
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Tutup logs"
              className="p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200 transition-colors cursor-pointer"
            >
              <Icon name="close" className="text-[20px]" />
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="px-6 py-3 border-b border-gray-100 space-y-2.5 bg-white">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Module Chips */}
            <div className="flex items-center gap-1.5 flex-wrap text-[12px]">
              <span className="text-gray-500 font-medium mr-1">Modul:</span>
              {MODULE_FILTERS.map(m => (
                <button
                  key={m.id}
                  onClick={() => setSelectedModule(m.id)}
                  aria-pressed={selectedModule === m.id}
                  className={chipClass(selectedModule === m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Search box */}
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Cari aksi, nama, email, kontak…"
                aria-label="Cari log berdasarkan aksi, nama, email, atau kontak"
                className="pl-8 pr-3 py-1.5 border border-gray-300 rounded-lg text-[12px] w-full sm:w-64 focus:outline-none focus:border-primary"
              />
              <Icon name="search" className="absolute left-2.5 top-2 text-[15px] text-gray-400" />
            </div>
          </div>

          {/* Pelaku */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 text-[12px]">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-gray-500 font-medium mr-1">Pelaku:</span>
              {ROLE_FILTERS.map(r => (
                <button
                  key={r.id}
                  onClick={() => setRoleFilter(r.id)}
                  aria-pressed={roleFilter === r.id}
                  className={chipClass(roleFilter === r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 sm:ml-auto min-w-0">
              <label htmlFor="log-user-filter" className="text-gray-500 font-medium shrink-0">Pengguna:</label>
              <select
                id="log-user-filter"
                value={userFilter}
                onChange={e => setUserFilter(e.target.value)}
                className="border border-gray-300 rounded-lg px-2 py-1.5 text-[12px] max-w-[16rem] min-w-0 bg-white focus:outline-none focus:border-primary"
              >
                <option value="all">Semua pengguna</option>
                {actorOptions.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({getRoleBadge(a.role).label}){a.email ? ` — ${a.email}` : ''}
                  </option>
                ))}
              </select>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="shrink-0 px-2.5 py-1.5 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-100 font-medium cursor-pointer"
                >
                  Reset filter
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Logs List Container */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {filteredLogs.length === 0 ? (
            <div className="text-center py-12 text-gray-400">
              <Icon name="manage_search" className="text-[40px] mb-2 text-gray-300" />
              <p className="text-[13px]">Tidak ada rekaman logs yang sesuai dengan kriteria filter.</p>
            </div>
          ) : (
            filteredLogs.map(log => {
              const mod = getModuleBadge(log.module);
              const role = getRoleBadge(log.userRole);

              return (
                <div
                  key={log.id}
                  className="rounded-xl border border-gray-100 hover:border-gray-200 bg-white hover:bg-gray-50/70 transition-all flex items-stretch shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => setDetailLog(log)}
                    aria-label={`Lihat detail log ${log.action} oleh ${log.user}`}
                    className="flex-1 min-w-0 text-left p-3.5 flex items-start gap-3 rounded-xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    <span className="mt-1.5 shrink-0">
                      <span className={`inline-block w-2.5 h-2.5 rounded-full ${statusDot(log.status)}`} />
                    </span>

                    <span className="space-y-1 min-w-0 flex-1">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-bold text-gray-900">{log.action}</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${mod.color}`}>
                          {mod.label}
                        </span>
                        {Boolean(log.isPermanent) && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                            RIWAYAT PERMANEN
                          </span>
                        )}
                        <span className={`text-[10px] font-bold px-2 py-0.2 border rounded ${getStatusBadge(log.status)}`}>
                          {log.status.toUpperCase()}
                        </span>
                      </span>

                      <span className="block text-[12px] text-gray-600 leading-snug line-clamp-2">{log.details}</span>

                      <span className="flex items-center gap-x-3 gap-y-1 flex-wrap text-[11px] text-gray-500 pt-0.5">
                        <span className="flex items-center gap-1">
                          <Icon name="person" className="text-[13px]" />
                          <span className="font-medium text-gray-700">{log.user}</span>
                          <span className={`text-[9px] font-bold px-1.5 py-px rounded-full border ${role.color}`}>{role.label}</span>
                        </span>
                        {log.userEmail && (
                          <span className="flex items-center gap-1 min-w-0">
                            <Icon name="mail" className="text-[13px]" />
                            <span className="truncate max-w-[14rem]">{log.userEmail}</span>
                          </span>
                        )}
                        {log.userPhone && (
                          <span className="flex items-center gap-1">
                            <Icon name="call" className="text-[13px]" />
                            <span>{log.userPhone}</span>
                          </span>
                        )}
                        <span className="flex items-center gap-1 text-gray-400">
                          <Icon name="schedule" className="text-[13px]" />
                          <span>{formatShort(log.timestamp)}</span>
                        </span>
                      </span>
                    </span>

                    <Icon name="chevron_right" className="text-[18px] text-gray-300 self-center shrink-0" />
                  </button>

                  {onDeleteLogItem && !Boolean(log.isPermanent) && (
                    <button
                      onClick={() => {
                        if (confirm(`Hapus catatan log "${log.action}"?`)) {
                          if (detailLog?.id === log.id) setDetailLog(null);
                          onDeleteLogItem(log.id);
                        }
                      }}
                      title="Hapus log ini"
                      aria-label={`Hapus log ${log.action}`}
                      className="self-center mr-2 p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                    >
                      <Icon name="delete" className="text-[18px]" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-gray-100 bg-gray-50 flex items-center justify-between text-[12px] text-gray-500">
          <span>Menampilkan {filteredLogs.length} dari {logs.length} catatan audit log</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-lg font-medium text-[12px] transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>

      {detailLog && (
        <LogDetailPanel
          log={detailLog}
          onClose={closeDetail}
          onFilterUser={userId => {
            setUserFilter(userId);
            setSelectedModule('all');
            setRoleFilter('all');
            setSearchQuery('');
            setDetailLog(null);
          }}
        />
      )}
    </div>
  );
};
