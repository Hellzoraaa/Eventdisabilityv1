import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon.tsx';

type Mode = 'day' | 'week' | 'month' | 'year' | 'range';

interface Filter {
  mode: Mode;
  date: string;   // YYYY-MM-DD
  week: string;   // YYYY-Www
  month: string;  // YYYY-MM
  year: string;   // YYYY
  start: string;
  end: string;
}

interface StatsResponse {
  range: { start: string; end: string; granularity: 'hour' | 'day' | 'month'; label: string };
  cards: { online: number; totalVisitors: number; newVisitors: number; returningVisitors: number; pageViews: number; sessions: number };
  series: { key: string; label: string; views: number; visitors: number }[];
  topPages: { path: string; page: string; views: number; visitors: number }[];
  devices: { device: string; visitors: number }[];
  generatedAtWib: string;
}

interface LiveResponse {
  onlineCount: number;
  serverTimeWib: string;
  online: { vid: string; code: string; page: string; path: string; device: string; browser: string; lastHeartbeat: string; sessionStarted: string; durationSec: number }[];
  recent: { id: number; vid: string; code: string; startedAt: string; page: string; isNewVisitor: boolean; device: string; browser: string }[];
}

interface DetailResponse {
  code: string; device: string; browser: string; isOnline: boolean;
  currentPage: string; currentPath: string | null;
  firstSeenAt: string | null; lastSeenAt: string | null; lastHeartbeatAt: string | null; serverTimeWib: string;
  totals: { sessions: number; pageViews: number; durationSec: number };
  pageSummary: { page: string; views: number; seconds: number }[];
  sessions: {
    id: number; startedAt: string | null; lastActivityAt: string | null; durationSec: number; entryPage: string; pageViews: number;
    pages: { page: string; path: string; viewedAt: string | null; seconds: number }[];
  }[];
}

// Tanggal "hari ini" menurut WIB (bukan zona waktu perangkat admin).
const wibToday = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const isoWeekOf = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;             // Senin = 0
  d.setUTCDate(d.getUTCDate() - day + 3);          // Kamis pada minggu tersebut
  const week1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
};
const defaultFilter = (): Filter => {
  const t = wibToday();
  return { mode: 'month', date: t, week: isoWeekOf(t), month: t.slice(0, 7), year: t.slice(0, 4), start: `${t.slice(0, 7)}-01`, end: t };
};

const fmt = (n: number) => new Intl.NumberFormat('id-ID').format(n);
// Durasi dalam bahasa Indonesia: "45 detik", "12 menit 30 detik", "1 jam 5 menit".
const fmtDur = (sec?: number | null) => {
  const t = Math.max(0, Math.round(Number(sec) || 0));
  if (t < 60) return `${t} detik`;
  const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const d = t % 60;
  if (h > 0) return m > 0 ? `${h} jam ${m} menit` : `${h} jam`;
  return d > 0 ? `${m} menit ${d} detik` : `${m} menit`;
};
const dateTimeId = (s?: string | null) => {
  if (!s) return '-';
  const t = String(s).replace('T', ' ');
  return `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)} ${t.slice(11, 16)}`;
};
const loadImageDataUrl = async (url: string): Promise<string | null> => {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch { return null; }
};
const timeOnly = (s?: string) => (s ? String(s).replace('T', ' ').slice(11, 16) : '-');

const MODES: { value: Mode; label: string }[] = [
  { value: 'day', label: 'Per Tanggal' },
  { value: 'week', label: 'Per Minggu' },
  { value: 'month', label: 'Per Bulan' },
  { value: 'year', label: 'Per Tahun' },
  { value: 'range', label: 'Rentang Tanggal' },
];

const inputCls = 'px-3 py-2 rounded-lg border border-outline-variant/50 bg-white text-[12px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30';

const toQuery = (f: Filter) => {
  const q = new URLSearchParams({ mode: f.mode });
  if (f.mode === 'day') q.set('date', f.date);
  if (f.mode === 'week') q.set('week', f.week);
  if (f.mode === 'month') q.set('month', f.month);
  if (f.mode === 'year') q.set('year', f.year);
  if (f.mode === 'range') { q.set('start', f.start); q.set('end', f.end); }
  return q.toString();
};

const StatCard: React.FC<{ label: string; value: number; icon: string; hint: string; live?: boolean }> = ({ label, value, icon, hint, live }) => (
  <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/30 shadow-sm flex flex-col">
    <div className="flex items-center justify-between mb-1">
      <span className="text-on-surface-variant text-[12px] font-medium">{label}</span>
      <Icon name={icon} className="text-primary text-[18px]" />
    </div>
    <span className="text-[30px] font-bold text-on-surface leading-tight flex items-center gap-2">
      {fmt(value)}
      {live && <span className="relative flex w-2.5 h-2.5" aria-hidden="true"><span className="absolute inline-flex w-full h-full rounded-full bg-emerald-400 opacity-60 animate-ping" /><span className="relative inline-flex w-2.5 h-2.5 rounded-full bg-emerald-500" /></span>}
    </span>
    <span className="text-[11px] text-on-surface-variant mt-1">{hint}</span>
  </div>
);

const BarChart: React.FC<{ series: StatsResponse['series'] }> = ({ series }) => {
  const W = 720; const H = 220; const padL = 36; const padB = 26; const padT = 10;
  const max = Math.max(1, ...series.flatMap((s) => [s.views, s.visitors]));
  const niceMax = Math.max(1, Math.ceil(max / 4) * 4);
  const innerW = W - padL - 6; const innerH = H - padB - padT;
  const slot = innerW / series.length;
  const bw = Math.max(2, Math.min(14, slot * 0.36));
  const every = Math.ceil(series.length / 12);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Grafik jumlah kunjungan halaman dan pengunjung unik pada periode terpilih">
      {[0, 1, 2, 3, 4].map((i) => {
        const y = padT + innerH - (innerH * i) / 4;
        return (
          <g key={i}>
            <line x1={padL} x2={W - 6} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" />
            <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#64748b">{Math.round((niceMax * i) / 4)}</text>
          </g>
        );
      })}
      {series.map((s, i) => {
        const cx = padL + slot * i + slot / 2;
        const hv = (s.views / niceMax) * innerH;
        const hu = (s.visitors / niceMax) * innerH;
        return (
          <g key={s.key}>
            <title>{`${s.label}: ${s.views} kunjungan halaman, ${s.visitors} pengunjung unik`}</title>
            <rect x={cx - bw - 1} y={padT + innerH - hv} width={bw} height={hv} rx="2" fill="#005a71" />
            <rect x={cx + 1} y={padT + innerH - hu} width={bw} height={hu} rx="2" fill="#10b981" />
            {i % every === 0 && <text x={cx} y={H - 8} textAnchor="middle" fontSize="9" fill="#64748b">{s.label}</text>}
          </g>
        );
      })}
    </svg>
  );
};

const DetailModal: React.FC<{ vid: string; onClose: () => void }> = ({ vid, onClose }) => {
  const [data, setData] = useState<DetailResponse | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/visitors/detail?vid=${encodeURIComponent(vid)}`, { credentials: 'same-origin' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Gagal memuat detail aktivitas.');
      setData(json); setErr('');
    } catch (e: any) {
      setErr(e?.message || 'Gagal memuat detail aktivitas.');
    } finally { setLoading(false); }
  }, [vid]);

  useEffect(() => {
    setLoading(true); setData(null); void load();
    const t = window.setInterval(() => void load(), 10_000);
    return () => window.clearInterval(t);
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const maxSec = Math.max(1, ...(data?.pageSummary ?? []).map((p) => p.seconds));
  const currentSession = data?.sessions[0];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-start justify-center p-3 sm:p-6 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Detail aktivitas pengunjung" onClick={onClose}>
      <div className="w-full max-w-3xl bg-surface-container-lowest rounded-2xl shadow-xl border border-outline-variant/30 my-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 p-5 border-b border-outline-variant/30">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-[16px] font-bold text-on-surface">Detail Aktivitas Perangkat <span className="font-mono">{data?.code ?? ''}</span></h3>
              {data && (data.isOnline
                ? <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">Online</span>
                : <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">Offline</span>)}
            </div>
            {data && <p className="text-[12px] text-on-surface-variant mt-0.5">{data.device} · {data.browser}{data.isOnline ? <> · Sedang membuka <strong className="text-on-surface">{data.currentPage}</strong></> : <> · Terakhir aktif {dateTimeId(data.lastHeartbeatAt)} WIB</>}</p>}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant" aria-label="Tutup detail"><Icon name="close" className="text-[18px]" /></button>
        </div>

        <div className="p-5 space-y-5">
          {loading && !data && <p className="text-[13px] text-on-surface-variant">Memuat detail aktivitas...</p>}
          {err && <p role="alert" className="text-[12px] text-red-600 font-medium">{err}</p>}
          {data && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { l: 'Durasi Sesi Ini', v: fmtDur(currentSession?.durationSec), h: currentSession ? `Mulai ${timeOnly(currentSession.startedAt ?? '')} WIB` : '-' },
                  { l: 'Total Waktu di Website', v: fmtDur(data.totals.durationSec), h: 'Semua sesi tercatat' },
                  { l: 'Jumlah Sesi', v: fmt(data.totals.sessions), h: `Pertama terlihat ${dateTimeId(data.firstSeenAt)}` },
                  { l: 'Halaman Dibuka', v: fmt(data.totals.pageViews), h: 'Seluruh sesi' },
                ].map((c) => (
                  <div key={c.l} className="rounded-xl border border-outline-variant/30 p-3">
                    <p className="text-[11px] text-on-surface-variant font-medium">{c.l}</p>
                    <p className="text-[16px] font-bold text-on-surface leading-tight mt-0.5">{c.v}</p>
                    <p className="text-[10px] text-on-surface-variant mt-0.5">{c.h}</p>
                  </div>
                ))}
              </div>

              <div>
                <h4 className="text-[13px] font-semibold text-on-surface mb-2">Waktu per Halaman</h4>
                {data.pageSummary.length === 0 ? <p className="text-[12px] text-on-surface-variant">Belum ada halaman tercatat.</p> : (
                  <ul className="space-y-2">
                    {data.pageSummary.map((p) => (
                      <li key={p.page} className="text-[12px]">
                        <div className="flex justify-between gap-3"><span className="font-semibold text-on-surface">{p.page} <span className="font-normal text-on-surface-variant">({fmt(p.views)}×)</span></span><span className="text-on-surface-variant">{fmtDur(p.seconds)}</span></div>
                        <div className="h-1.5 rounded-full bg-surface-container mt-1"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.max(2, (p.seconds / maxSec) * 100)}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="text-[13px] font-semibold text-on-surface mb-2">Riwayat Sesi &amp; Aktivitas <span className="font-normal text-on-surface-variant">(20 sesi terakhir)</span></h4>
                {data.sessions.length === 0 ? <p className="text-[12px] text-on-surface-variant">Belum ada sesi tercatat.</p> : (
                  <div className="space-y-3">
                    {data.sessions.map((ss, idx) => (
                      <details key={ss.id} open={idx === 0} className="rounded-xl border border-outline-variant/30">
                        <summary className="cursor-pointer px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                          <span className="font-semibold text-on-surface">{dateTimeId(ss.startedAt)} WIB{idx === 0 && data.isOnline && <span className="ml-2 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">Berjalan</span>}</span>
                          <span className="text-on-surface-variant">Masuk lewat {ss.entryPage} · {fmt(ss.pageViews)} halaman · {fmtDur(ss.durationSec)}</span>
                        </summary>
                        <div className="px-3 pb-3 overflow-x-auto">
                          <table className="w-full text-[12px] text-left">
                            <thead><tr className="text-on-surface-variant border-b border-outline-variant/30"><th className="py-1.5 pr-3">Jam</th><th className="py-1.5 pr-3">Halaman</th><th className="py-1.5 pr-3">Alamat</th><th className="py-1.5">Lama</th></tr></thead>
                            <tbody>
                              {ss.pages.length === 0 && <tr><td colSpan={4} className="py-2 text-on-surface-variant">Tidak ada halaman tercatat pada sesi ini.</td></tr>}
                              {ss.pages.map((pg, i) => (
                                <tr key={`${ss.id}-${i}`} className="border-b border-outline-variant/10">
                                  <td className="py-1 pr-3 whitespace-nowrap">{timeOnly(pg.viewedAt ?? '')}</td>
                                  <td className="py-1 pr-3 font-semibold">{pg.page}</td>
                                  <td className="py-1 pr-3 text-on-surface-variant max-w-[220px] truncate" title={pg.path}>{pg.path}</td>
                                  <td className="py-1 whitespace-nowrap">{fmtDur(pg.seconds)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </details>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-[10px] text-on-surface-variant">Lama per halaman dihitung dari selisih waktu ke halaman berikutnya; halaman terakhir dihitung sampai aktivitas terakhir. Kode bersifat anonim; IP dan identitas pribadi tidak disimpan. Diperbarui otomatis tiap 10 detik.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const VisitorStatistics: React.FC = () => {
  const [draft, setDraft] = useState<Filter>(defaultFilter);
  const [applied, setApplied] = useState<Filter>(defaultFilter);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [live, setLive] = useState<LiveResponse | null>(null);
  const [error, setError] = useState('');
  const [filterError, setFilterError] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailVid, setDetailVid] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const loadStats = useCallback(async (f: Filter, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/admin/visitors/stats?${toQuery(f)}`, { credentials: 'same-origin' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Gagal memuat statistik pengunjung.');
      setStats(json); setError('');
    } catch (e: any) {
      setError(e?.message || 'Gagal memuat statistik pengunjung.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadLive = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/visitors/live', { credentials: 'same-origin' });
      if (res.ok) setLive(await res.json());
    } catch { /* abaikan; coba lagi pada siklus berikutnya */ }
  }, []);

  useEffect(() => { void loadStats(applied); }, [applied, loadStats]);

  // Real-time: panel online diperbarui tiap 10 detik, angka laporan tiap 30 detik (tanpa memunculkan loading).
  useEffect(() => {
    void loadLive();
    const a = window.setInterval(() => void loadLive(), 10_000);
    const b = window.setInterval(() => void loadStats(applied, true), 30_000);
    return () => { window.clearInterval(a); window.clearInterval(b); };
  }, [applied, loadLive, loadStats]);

  const applyFilter = () => {
    if (draft.mode === 'range') {
      if (!draft.start || !draft.end) return setFilterError('Isi tanggal awal dan tanggal akhir.');
      if (draft.end < draft.start) return setFilterError('Tanggal akhir tidak boleh lebih awal dari tanggal awal.');
    }
    if (draft.mode === 'day' && !draft.date) return setFilterError('Pilih tanggal.');
    if (draft.mode === 'week' && !draft.week) return setFilterError('Pilih minggu.');
    if (draft.mode === 'month' && !draft.month) return setFilterError('Pilih bulan.');
    if (draft.mode === 'year' && !/^\d{4}$/.test(draft.year)) return setFilterError('Isi tahun 4 digit.');
    setFilterError('');
    setApplied({ ...draft });
  };
  const resetFilter = () => { const d = defaultFilter(); setFilterError(''); setDraft(d); setApplied(d); };

  // Unduh PDF mengikuti periode yang sedang diterapkan (hari / minggu / bulan / tahun / rentang).
  const downloadPdf = async () => {
    setPdfLoading(true); setPdfError('');
    try {
      const res = await fetch(`/api/admin/visitors/report?${toQuery(applied)}`, { credentials: 'same-origin' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Gagal menyiapkan data laporan.');
      const [{ buildVisitorReportPdf, visitorReportFileName }, logo] = await Promise.all([
        import('../utils/visitorReportPdf.ts'),
        loadImageDataUrl('/logo-quran.png'),
      ]);
      const doc = await buildVisitorReportPdf(json, { mode: applied.mode, logoDataUrl: logo });
      doc.save(visitorReportFileName(applied.mode, json.range, applied));
    } catch (e: any) {
      setPdfError(e?.message || 'Gagal membuat PDF.');
    } finally {
      setPdfLoading(false);
    }
  };

  const cards = stats?.cards;
  const online = live?.onlineCount ?? cards?.online ?? 0;
  const totalDev = useMemo(() => (stats?.devices ?? []).reduce((a, d) => a + d.visitors, 0), [stats]);
  const emptyPeriod = !!stats && stats.cards.pageViews === 0;

  return (
    <section id="statistik-pengunjung-website" className="space-y-4 scroll-mt-6" aria-labelledby="judul-statistik-pengunjung">
      <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Icon name="activity" className="text-primary text-[20px]" />
              <h2 id="judul-statistik-pengunjung" className="text-[16px] font-bold text-on-surface">Statistik Pengunjung Website</h2>
            </div>
            <p className="text-[12px] text-on-surface-variant mt-0.5">
              Pengunjung anonim (tanpa login) pada halaman publik. Zona waktu WIB (Asia/Jakarta).
              {stats && <> Periode: <strong className="text-on-surface">{stats.range.label}</strong>.</>}
            </p>
          </div>
          <div className="flex flex-col items-start md:items-end gap-1">
            <button
              type="button"
              onClick={() => void downloadPdf()}
              disabled={pdfLoading || !stats}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-[12px] font-semibold hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Icon name="download" className="text-[16px]" />
              {pdfLoading ? 'Menyiapkan PDF...' : 'Unduh PDF'}
            </button>
            <span className="text-[10px] text-on-surface-variant">PDF sesuai periode yang diterapkan{stats ? `: ${stats.range.label}` : ''}</span>
            {pdfError && <span role="alert" className="text-[11px] text-red-600 font-medium">{pdfError}</span>}
          </div>
        </div>

        {/* Filter periode */}
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-on-surface-variant">
            Jenis Periode
            <select className={inputCls} value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as Mode })}>
              {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>
          {draft.mode === 'day' && (
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-on-surface-variant">Tanggal
              <input type="date" className={inputCls} value={draft.date} max={wibToday()} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            </label>
          )}
          {draft.mode === 'week' && (
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-on-surface-variant">Minggu (Senin–Minggu)
              <input type="week" className={inputCls} value={draft.week} onChange={(e) => setDraft({ ...draft, week: e.target.value })} />
            </label>
          )}
          {draft.mode === 'month' && (
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-on-surface-variant">Bulan & Tahun
              <input type="month" className={inputCls} value={draft.month} onChange={(e) => setDraft({ ...draft, month: e.target.value })} />
            </label>
          )}
          {draft.mode === 'year' && (
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-on-surface-variant">Tahun
              <input type="number" min={2000} max={2100} className={`${inputCls} w-28`} value={draft.year} onChange={(e) => setDraft({ ...draft, year: e.target.value })} />
            </label>
          )}
          {draft.mode === 'range' && (
            <>
              <label className="flex flex-col gap-1 text-[11px] font-semibold text-on-surface-variant">Dari Tanggal
                <input type="date" className={inputCls} value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-semibold text-on-surface-variant">Sampai Tanggal
                <input type="date" className={inputCls} value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} />
              </label>
            </>
          )}
          <button onClick={applyFilter} className="px-4 py-2 bg-primary hover:opacity-90 text-white rounded-lg text-[12px] font-semibold cursor-pointer">Terapkan Filter</button>
          <button onClick={resetFilter} className="px-4 py-2 border border-outline-variant/60 hover:bg-surface-container text-on-surface rounded-lg text-[12px] font-semibold cursor-pointer">Reset Filter</button>
        </div>
        {filterError && <p role="alert" className="text-[12px] text-red-600 font-medium">{filterError}</p>}
        {error && <p role="alert" className="text-[12px] text-red-600 font-medium">{error}</p>}
      </div>

      {loading && !stats ? (
        <div className="p-8 text-center text-[13px] text-on-surface-variant">Memuat statistik pengunjung...</div>
      ) : stats && cards && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <StatCard label="Pengunjung Online" value={online} icon="activity" hint="Heartbeat dalam 90 detik terakhir" live />
            <StatCard label="Total Pengunjung" value={cards.totalVisitors} icon="groups" hint="Pengunjung unik pada periode" />
            <StatCard label="Pengunjung Baru" value={cards.newVisitors} icon="user-plus" hint="Pertama kali mengakses website" />
            <StatCard label="Pengunjung Kembali" value={cards.returningVisitors} icon="repeat" hint="Sudah pernah berkunjung sebelumnya" />
            <StatCard label="Total Kunjungan (Page Views)" value={cards.pageViews} icon="eye" hint="Seluruh halaman yang dibuka" />
            <StatCard label="Total Sesi Kunjungan" value={cards.sessions} icon="clock" hint="Sesi baru setelah 30 menit tanpa aktivitas" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-[14px] font-semibold text-on-surface">
                  Tren Kunjungan {stats.range.granularity === 'hour' ? 'per Jam' : stats.range.granularity === 'month' ? 'per Bulan' : 'per Hari'}
                </h3>
                <div className="flex items-center gap-3 text-[11px] text-on-surface-variant">
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: '#005a71' }} />Page views</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: '#10b981' }} />Pengunjung unik</span>
                </div>
              </div>
              {emptyPeriod && <p className="text-[12px] text-on-surface-variant mb-2">Belum ada kunjungan tercatat pada periode ini.</p>}
              <BarChart series={stats.series} />
              <details className="mt-3">
                <summary className="text-[12px] text-primary font-semibold cursor-pointer">Lihat sebagai tabel</summary>
                <div className="overflow-x-auto max-h-64 mt-2">
                  <table className="w-full text-[12px] text-left">
                    <thead><tr className="text-on-surface-variant border-b border-outline-variant/30"><th className="py-1.5 pr-3">Waktu</th><th className="py-1.5 pr-3">Page views</th><th className="py-1.5">Pengunjung unik</th></tr></thead>
                    <tbody>{stats.series.map((s) => (
                      <tr key={s.key} className="border-b border-outline-variant/10"><td className="py-1 pr-3">{s.label}</td><td className="py-1 pr-3">{fmt(s.views)}</td><td className="py-1">{fmt(s.visitors)}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              </details>
            </div>

            <div className="lg:col-span-4 space-y-4">
              <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-5 shadow-sm">
                <h3 className="text-[14px] font-semibold text-on-surface mb-3">Halaman Terpopuler</h3>
                {stats.topPages.length === 0 ? <p className="text-[12px] text-on-surface-variant">Belum ada data.</p> : (
                  <ul className="space-y-2">
                    {stats.topPages.slice(0, 6).map((p) => (
                      <li key={p.path} className="flex items-center justify-between gap-3 text-[12px]">
                        <span className="min-w-0"><span className="font-semibold text-on-surface">{p.page}</span><span className="block truncate text-[10px] text-on-surface-variant">{p.path}</span></span>
                        <span className="shrink-0 text-on-surface-variant">{fmt(p.views)}×</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-5 shadow-sm">
                <h3 className="text-[14px] font-semibold text-on-surface mb-3">Perangkat</h3>
                {totalDev === 0 ? <p className="text-[12px] text-on-surface-variant">Belum ada data.</p> : (
                  <ul className="space-y-2">
                    {stats.devices.map((d) => (
                      <li key={d.device} className="text-[12px]">
                        <div className="flex justify-between"><span className="text-on-surface font-semibold">{d.device}</span><span className="text-on-surface-variant">{fmt(d.visitors)} ({Math.round((d.visitors / totalDev) * 100)}%)</span></div>
                        <div className="h-1.5 rounded-full bg-surface-container mt-1"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(d.visitors / totalDev) * 100}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Aktivitas langsung: hanya Super Admin */}
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[14px] font-semibold text-on-surface">Aktivitas Pengunjung Langsung</h3>
              <span className="text-[11px] text-on-surface-variant">Diperbarui otomatis · {live ? `${timeOnly(live.serverTimeWib)} WIB` : '…'}</span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div>
                <p className="text-[12px] font-semibold text-on-surface-variant mb-2">Sedang online ({live?.online.length ?? 0})</p>
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-[12px] text-left">
                    <thead><tr className="text-on-surface-variant border-b border-outline-variant/30"><th className="py-1.5 pr-3">Kode</th><th className="py-1.5 pr-3">Halaman</th><th className="py-1.5 pr-3">Perangkat</th><th className="py-1.5 pr-3">Waktu Online</th><th className="py-1.5">Detail</th></tr></thead>
                    <tbody>
                      {(live?.online ?? []).length === 0 && <tr><td colSpan={5} className="py-3 text-on-surface-variant">Tidak ada pengunjung online saat ini.</td></tr>}
                      {(live?.online ?? []).map((v) => (
                        <tr key={v.vid || v.code} className="border-b border-outline-variant/10">
                          <td className="py-1 pr-3 font-mono">{v.code}</td>
                          <td className="py-1 pr-3">{v.page}</td>
                          <td className="py-1 pr-3">{v.device} · {v.browser}</td>
                          <td className="py-1 pr-3" title={`Mulai ${timeOnly(v.sessionStarted)} WIB · Terakhir aktif ${timeOnly(v.lastHeartbeat)} WIB`}>
                            <span className="font-semibold">{fmtDur(v.durationSec)}</span>
                            <span className="block text-[10px] text-on-surface-variant">Mulai {timeOnly(v.sessionStarted)} · aktif {timeOnly(v.lastHeartbeat)} WIB</span>
                          </td>
                          <td className="py-1"><button type="button" onClick={() => setDetailVid(v.vid)} className="px-2.5 py-1 rounded-lg bg-primary text-white text-[11px] font-semibold hover:opacity-90">Detail</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div>
                <p className="text-[12px] font-semibold text-on-surface-variant mb-2">Sesi terbaru</p>
                <ul className="space-y-1.5 max-h-64 overflow-y-auto">
                  {(live?.recent ?? []).length === 0 && <li className="text-[12px] text-on-surface-variant">Belum ada sesi tercatat.</li>}
                  {(live?.recent ?? []).map((r) => (
                    <li key={r.id} className="text-[12px] flex items-center justify-between gap-3">
                      <span><span className="font-mono">{r.code}</span> membuka <strong>{r.page}</strong> <span className="text-on-surface-variant">({r.device})</span>{r.isNewVisitor && <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">Baru</span>}</span>
                      <span className="shrink-0 flex items-center gap-2 text-on-surface-variant">{timeOnly(r.startedAt)}<button type="button" onClick={() => setDetailVid(r.vid)} className="px-2 py-0.5 rounded-lg border border-primary text-primary text-[11px] font-semibold hover:bg-primary/10">Detail</button></span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="text-[10px] text-on-surface-variant mt-3">Kode pengunjung bersifat anonim; alamat IP dan identitas pribadi tidak disimpan.</p>
          </div>
        </>
      )}
      {detailVid && <DetailModal vid={detailVid} onClose={() => setDetailVid(null)} />}
    </section>
  );
};
