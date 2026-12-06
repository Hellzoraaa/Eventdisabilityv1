import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon.tsx';

// Daftar hadir pelatihan untuk mitra / Super Admin.
// - Membuat & menyalin link absensi (#hadir/<token>) yang dibagikan ke peserta.
// - Menampilkan daftar hadir per tanggal; otomatis menyegarkan diri agar peserta yang baru mengisi langsung muncul.
// - Mitra dapat menandai/menghapus kehadiran secara manual (mis. peserta tanpa email).

interface Peserta {
  id: string; nama: string; email: string; noWa: string; kategoriDisabilitas: string; statusKehadiran: string;
  hadir: Record<string, { jam: string; sumber: string }>;
}
interface DaftarHadirData {
  event: { id: string; namaKegiatan: string; tanggalMulai: string | null; tanggalSelesai: string | null; token: string | null };
  hariIni: string; tanggal: string[]; peserta: Peserta[];
}

interface Props { eventId: string; eventName: string; canGenerate: boolean; onClose: () => void }

const POLL_MS = 15000;
const formatTanggal = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
};
const csvCell = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export const DaftarHadirModal: React.FC<Props> = ({ eventId, eventName, canGenerate, onClose }) => {
  const [data, setData] = useState<DaftarHadirData | null>(null);
  const [error, setError] = useState('');
  const [tanggal, setTanggal] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (silent = false) => {
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/daftar-hadir`, { credentials: 'include' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as any).error || 'Gagal memuat daftar hadir.');
      const next = json as DaftarHadirData;
      setData(next);
      setToken(prev => next.event.token || prev);
      setTanggal(prev => prev || (next.tanggal.includes(next.hariIni) ? next.hariIni : next.tanggal[next.tanggal.length - 1] || next.hariIni));
      if (!silent) setError('');
    } catch (e) { if (!silent) setError(e instanceof Error ? e.message : 'Gagal memuat daftar hadir.'); }
  }, [eventId]);

  useEffect(() => { void load(); const t = window.setInterval(() => void load(true), POLL_MS); return () => window.clearInterval(t); }, [load]);

  const link = token ? `${window.location.origin}${window.location.pathname}#hadir/${token}` : '';

  const generate = async (regenerate = false) => {
    if (regenerate && !window.confirm('Buat link baru? Link lama tidak akan bisa dipakai lagi.')) return;
    setBusy(true); setNotice('');
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/hadir-link`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ regenerate }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as any).error || 'Gagal membuat link absensi.');
      setToken((json as any).token);
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Gagal membuat link absensi.'); }
    finally { setBusy(false); }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setNotice('Link absensi berhasil disalin.'); }
    catch { window.prompt('Salin link berikut:', link); }
  };

  const toggleManual = async (p: Peserta, hadir: boolean) => {
    setNotice('');
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/daftar-hadir/manual`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ participantId: p.id, tanggal, hadir }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as any).error || 'Gagal memperbarui kehadiran.');
      await load(true);
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Gagal memperbarui kehadiran.'); }
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.peserta || []).filter(p => !q || p.nama.toLowerCase().includes(q) || p.email.toLowerCase().includes(q));
  }, [data, search]);
  const hadirCount = (data?.peserta || []).filter(p => p.hadir[tanggal]).length;
  const total = data?.peserta.length || 0;

  const exportCsv = () => {
    if (!data) return;
    const header = ['No', 'Nama', 'Email', 'No WhatsApp', 'Jenis Disabilitas', ...data.tanggal.map(formatTanggal), 'Total Hadir'];
    const lines = [header.map(csvCell).join(',')];
    data.peserta.forEach((p, i) => {
      const cells = data.tanggal.map(t => (p.hadir[t] ? `Hadir ${p.hadir[t].jam}` : '-'));
      lines.push([String(i + 1), p.nama, p.email, p.noWa, p.kategoriDisabilitas, ...cells, String(Object.keys(p.hadir).length)].map(csvCell).join(','));
    });
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `daftar-hadir-${eventName.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`; a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-start justify-center p-0 sm:p-5 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Daftar hadir">
      <div className="bg-white text-slate-800 rounded-none sm:rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full min-h-screen sm:min-h-0 my-0">
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 px-5 sm:px-7 py-4 bg-white/95 backdrop-blur border-b border-slate-200 sm:rounded-t-2xl">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Daftar Hadir</p>
            <h3 className="text-[17px] font-bold text-slate-900 truncate">{eventName}</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border px-3 py-2 text-sm font-semibold cursor-pointer">Tutup</button>
        </div>

        <div className="p-5 sm:p-7 space-y-5">
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h4 className="flex items-center gap-2 text-[14px] font-bold text-slate-900"><Icon name="link" className="text-[18px] text-emerald-700" />Link Absensi Peserta</h4>
            <p className="text-[12px] text-slate-600 mt-1">Bagikan link ini ke peserta. Peserta mengisi email yang terdaftar, lalu daftar hadir di bawah otomatis terisi.</p>
            {token ? (
              <div className="mt-3 space-y-2">
                <input readOnly value={link} onFocus={e => e.currentTarget.select()} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-[12px] bg-white" aria-label="Link absensi" />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-[12px] font-semibold text-white hover:bg-emerald-800 cursor-pointer"><Icon name="content_copy" className="text-[15px]" />Salin Link</button>
                  <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-[12px] font-semibold hover:bg-white">Buka <Icon name="open_in_new" className="text-[15px]" /></a>
                  {canGenerate && <button type="button" disabled={busy} onClick={() => void generate(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-[12px] font-semibold hover:bg-white cursor-pointer disabled:opacity-50">Buat Link Baru</button>}
                </div>
              </div>
            ) : (
              <button type="button" disabled={busy || !canGenerate} onClick={() => void generate(false)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-[12px] font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50">
                <Icon name="add_link" className="text-[16px]" />{busy ? 'Membuat link…' : 'Buat Link Absensi'}
              </button>
            )}
            {!canGenerate && !token && <p className="text-[12px] text-amber-800 mt-2">Link absensi hanya bisa dibuat untuk kegiatan yang sudah disetujui.</p>}
          </section>

          {notice && <div role="status" className="rounded-lg border border-slate-200 bg-white p-3 text-[13px] text-slate-700">{notice}</div>}
          {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-[13px] text-rose-800">{error}</div>}

          {data && (
            <section>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label htmlFor="hadir-tanggal" className="block text-[12px] font-semibold text-slate-600 mb-1">Tanggal</label>
                    <select id="hadir-tanggal" value={tanggal} onChange={e => setTanggal(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-[13px] bg-white">
                      {(data.tanggal.length ? data.tanggal : [data.hariIni]).map(t => <option key={t} value={t}>{formatTanggal(t)}{t === data.hariIni ? ' (hari ini)' : ''}</option>)}
                    </select>
                  </div>
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari nama atau email…" aria-label="Cari peserta" className="px-3 py-2 border border-slate-200 rounded-lg text-[13px] bg-white" />
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[13px] font-bold text-emerald-800">{hadirCount} / {total} hadir</span>
                  <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-[12px] font-semibold hover:bg-slate-50 cursor-pointer"><Icon name="download" className="text-[15px]" />Ekspor CSV</button>
                </div>
              </div>

              <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-slate-50 text-[12px] text-slate-600">
                    <tr><th className="px-3 py-2.5 w-10">No</th><th className="px-3 py-2.5">Nama</th><th className="px-3 py-2.5">Email</th><th className="px-3 py-2.5">Kehadiran</th><th className="px-3 py-2.5 text-right">Aksi</th></tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-500">{total === 0 ? 'Belum ada peserta terdaftar pada kegiatan ini.' : 'Tidak ada peserta yang cocok.'}</td></tr>}
                    {rows.map((p, i) => {
                      const h = p.hadir[tanggal];
                      return (
                        <tr key={p.id} className="border-t border-slate-100">
                          <td className="px-3 py-2.5 text-slate-500">{i + 1}</td>
                          <td className="px-3 py-2.5 font-semibold text-slate-900">{p.nama}</td>
                          <td className="px-3 py-2.5 text-slate-600 break-all">{p.email || '-'}</td>
                          <td className="px-3 py-2.5">
                            {h
                              ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[12px] font-bold text-emerald-800"><Icon name="check_circle" className="text-[14px]" />Hadir {h.jam}{h.sumber === 'manual' ? ' (manual)' : ''}</span>
                              : <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[12px] font-semibold text-slate-600">Belum hadir</span>}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button type="button" onClick={() => void toggleManual(p, !h)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-[12px] font-semibold hover:bg-slate-50 cursor-pointer">{h ? 'Batalkan' : 'Tandai Hadir'}</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500 mt-2">Daftar diperbarui otomatis setiap {POLL_MS / 1000} detik. Peserta berstatus batal tidak ditampilkan.</p>
            </section>
          )}
          {!data && !error && <p className="text-[13px] text-slate-600">Memuat daftar hadir…</p>}
        </div>
      </div>
    </div>
  );
};
