import React, { useEffect, useState } from 'react';
import { Icon } from './Icon.tsx';
import { goHome, leaveEventPage } from './EventDetailPage.tsx';

// ---------------------------------------------------------------------------
// Halaman absensi mandiri untuk peserta pelatihan, dibuka lewat link yang dibuat dari dashboard:
//   #hadir/<token>
// Alur: peserta memasukkan email yang dipakai saat mendaftar -> kehadiran hari ini tercatat -> daftar hadir
// di dashboard mitra/superadmin otomatis berubah.
// ---------------------------------------------------------------------------

export type HadirRoute = { token: string };

export function parseHadirRoute(hash: string): HadirRoute | null {
  const match = hash.match(/^#hadir\/([A-Za-z0-9]{12,80})\/?$/);
  return match ? { token: match[1] } : null;
}

interface Props {
  token: string;
  appSettings?: { logo?: string; applicationName?: string; institutionSubtitle?: string; topbarColor?: string };
}

interface EventInfo { namaKegiatan: string; tanggalMulai?: string | null; tanggalSelesai?: string | null; hariIni: string }

const formatTanggal = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('id-ID', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
};

export const HadirPage: React.FC<Props> = ({ token, appSettings }) => {
  const [info, setInfo] = useState<EventInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ nama: string; sudahAbsen: boolean } | null>(null);

  const darkBar = !!appSettings?.topbarColor && appSettings.topbarColor !== '#ffffff';

  useEffect(() => {
    let cancelled = false;
    setInfo(null); setLoadError(''); setDone(null); setError('');
    fetch(`/api/hadir/${encodeURIComponent(token)}`)
      .then(async res => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error((data as { error?: string }).error || 'Link absensi tidak valid.');
        return data as EventInfo;
      })
      .then(data => { if (!cancelled) setInfo(data); })
      .catch(err => { if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Link absensi tidak valid.'); });
    return () => { cancelled = true; };
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await fetch(`/api/hadir/${encodeURIComponent(token)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error || 'Gagal mencatat kehadiran.');
      setDone({ nama: (data as any).nama, sudahAbsen: Boolean((data as any).sudahAbsen) });
      window.scrollTo(0, 0);
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal mencatat kehadiran.'); }
    finally { setBusy(false); }
  };

  const inputCls = 'w-full px-4 py-3 border border-slate-200 rounded-xl text-[14px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600';
  const primaryBtn = 'inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[14px] font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

  const topBar = (
    <nav className="sticky top-0 z-40 w-full border-b shadow-2xs" style={{ backgroundColor: appSettings?.topbarColor || '#ffffff', borderColor: darkBar ? 'rgba(255,255,255,0.15)' : '#f1f5f9', color: darkBar ? '#ffffff' : '#1e293b' }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between">
        <button type="button" onClick={goHome} className="flex items-center gap-3 text-left cursor-pointer" aria-label="Ke beranda">
          {appSettings?.logo
            ? <img src={appSettings.logo} alt={appSettings.applicationName || 'Logo Aplikasi'} className="w-10 h-10 object-contain" />
            : <Icon name="menu_book" className="text-4xl text-teal-700" />}
          <span className="flex flex-col">
            <span className={`font-bold text-[16px] sm:text-[19px] tracking-tight leading-tight ${darkBar ? 'text-white' : 'text-slate-900'}`}>{appSettings?.applicationName || "Event for Disability to Qur'an"}</span>
            <span className={`text-[11px] font-medium hidden sm:inline ${darkBar ? 'text-white/80' : 'text-slate-500'}`}>{appSettings?.institutionSubtitle || 'Platform Pelatihan & Pemberdayaan Sahabat Disabilitas'}</span>
          </span>
        </button>
        <button type="button" onClick={leaveEventPage} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${darkBar ? 'text-white hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'}`}>
          <Icon name="arrow_back" className="text-[20px]" /><span>Kembali</span>
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen w-full bg-slate-50">
      {topBar}
      <main className="max-w-2xl mx-auto px-4 py-10 sm:py-14">
        <div className="text-center mb-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 text-emerald-800 px-3 py-1 text-[12px] font-bold"><Icon name="how_to_reg" className="text-[16px]" />Daftar Hadir</span>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-3">Isi Kehadiran</h1>
        </div>

        {loadError && (
          <div role="alert" className="bg-white rounded-2xl border border-rose-200 p-6 sm:p-8 text-center shadow-sm">
            <Icon name="link_off" className="text-[44px] text-rose-500" />
            <p className="mt-2 text-[14px] font-semibold text-slate-900">{loadError}</p>
            <p className="mt-1 text-[13px] text-slate-600">Hubungi penyelenggara kegiatan untuk mendapatkan link absensi yang benar.</p>
          </div>
        )}

        {!loadError && !info && <p className="text-center text-[14px] text-slate-600">Memuat halaman absensi…</p>}

        {info && !done && (
          <form onSubmit={submit} className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-5 shadow-sm">
            <div>
              <p className="text-[12px] font-semibold text-slate-500">Kegiatan</p>
              <p className="text-[17px] font-bold text-slate-900">{info.namaKegiatan}</p>
              <p className="text-[13px] text-slate-600 mt-1">{formatTanggal(info.hariIni)}</p>
            </div>
            <p className="text-[14px] text-slate-600">Masukkan email yang Anda gunakan saat mendaftar di kegiatan ini untuk mencatat kehadiran hari ini.</p>
            <div>
              <label htmlFor="hadir-email" className="block text-[13px] font-semibold text-slate-800 mb-1.5">Email Peserta *</label>
              <input id="hadir-email" type="email" required autoComplete="email" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} placeholder="nama@email.com" className={inputCls} />
            </div>
            {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-[13px] text-rose-800">{error}</div>}
            <button type="submit" disabled={busy || !email.trim()} className={`${primaryBtn} w-full`}>{busy ? 'Mencatat kehadiran…' : 'Saya Hadir'}</button>
          </form>
        )}

        {info && done && (
          <div className="bg-white rounded-2xl border border-emerald-200 p-6 sm:p-8 text-center space-y-3 shadow-sm" role="status">
            <Icon name="check_circle" className="text-[56px] text-emerald-600" />
            <h2 className="text-xl font-bold text-slate-900">{done.sudahAbsen ? 'Kehadiran sudah tercatat' : 'Kehadiran berhasil dicatat'}</h2>
            <p className="text-[13px] text-slate-600"><b>{done.nama}</b> tercatat hadir pada <b>{info.namaKegiatan}</b>, {formatTanggal(info.hariIni)}.</p>
            <div className="pt-2"><button type="button" onClick={goHome} className="px-5 py-3 rounded-xl border border-slate-200 text-[14px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">Ke Beranda</button></div>
          </div>
        )}
      </main>
    </div>
  );
};
