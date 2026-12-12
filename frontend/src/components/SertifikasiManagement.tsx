import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon.tsx';

type Kind = 'event' | 'tpq';
type KindFilter = 'semua' | Kind;
type StatusFilter = 'semua' | 'selesai' | 'belum';

interface Card {
  kind: Kind; id: string; nama: string; penyelenggara: string;
  tanggalMulai: string; tanggalSelesai: string; selesai: boolean;
  jumlahPeserta: number; terkirim: number; gagal: number; antrean: number;
}
interface CertState { status: 'antrean' | 'terkirim' | 'gagal'; nomor: string; error: string; sentAt: string }
interface Peserta {
  id: string; nama: string; email: string; noWa: string; kategori: string; hasEmail: boolean;
  hariHadir: number | null; totalHari: number | null; minHadir: number | null; memenuhiHadir: boolean | null;
  postest: boolean | null; nilaiPostest: number | null; evaluasi: boolean | null;
  eligible: boolean; alasan: string[]; certificate: CertState | null;
}
interface Settings { penandatangan: string; jabatan: string; kota: string; sasaran: string; materi: string; requireHadir: boolean; requirePostest: boolean; requireEvaluasi: boolean }
interface Detail {
  activity: { kind: Kind; id: string; nama: string; penyelenggara: string; tanggalMulai: string; tanggalSelesai: string; selesai: boolean; disetujui: boolean };
  settings: Settings; participants: Peserta[]; sedangMengirim: boolean; punyaAbsensi: boolean;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Terjadi kesalahan. Silakan coba lagi.');
  return data as T;
}
const jsonInit = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const fmtDate = (iso: string) => {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
};
const fmtRange = (a: string, b: string) => (!a ? '' : !b || a === b ? fmtDate(a) : `${fmtDate(a)} – ${fmtDate(b)}`);
const KIND_LABEL: Record<Kind, string> = { event: 'Kegiatan', tpq: 'Pembelajaran' };

/** Editor tabel "Rincian materi" (halaman 2 sertifikat). Disimpan sebagai teks: satu baris "Judul | JP". */
interface MateriRow { judul: string; jp: string }
const parseMateri = (text: string): MateriRow[] =>
  String(text ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^(.*?)\s*\|\s*(\d+(?:[.,]\d+)?)\s*$/);
    return m ? { judul: m[1], jp: m[2].replace(',', '.') } : { judul: l, jp: '2' };
  });
const serializeMateri = (rows: MateriRow[]) =>
  rows.filter(r => r.judul.trim()).map(r => `${r.judul.replace(/\s+/g, ' ').replace(/\|/g, '/').trim()} | ${Number(r.jp) > 0 ? r.jp : '0'}`).join('\n');

function MateriTableEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [rows, setRows] = useState<MateriRow[]>(() => parseMateri(value));
  const update = (next: MateriRow[]) => { setRows(next); onChange(serializeMateri(next)); };
  const total = rows.reduce((a, r) => a + (r.judul.trim() ? Number(r.jp) || 0 : 0), 0);
  const cell = 'border border-slate-800 align-middle';
  const field = 'w-full bg-transparent px-2 py-2 text-[13px] focus:outline-none focus:bg-emerald-50/60';
  return (
    <div className="text-[12px] font-semibold text-slate-700">
      <div className="flex items-center justify-between gap-2">
        <span>Rincian materi (halaman 2 sertifikat, opsional)</span>
        <button type="button" onClick={() => update([...rows, { judul: '', jp: '2' }])} className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-white px-2.5 py-1.5 text-[12px] font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer">
          <Icon name="plus" className="text-[14px]" />Tambah materi
        </button>
      </div>
      <div className="mt-1.5 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse bg-white text-[13px] font-normal">
          <thead>
            <tr style={{ backgroundColor: '#1B4D3E' }} className="text-white">
              <th className={`${cell} w-12 px-2 py-2.5 text-center font-bold`}>No.</th>
              <th className={`${cell} px-3 py-2.5 text-left font-bold`}>Materi / Topik Pelatihan</th>
              <th className={`${cell} w-24 px-2 py-2.5 text-center font-bold`}>Alokasi Waktu</th>
              <th className="w-9" aria-label="Hapus" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={3} className={`${cell} px-3 py-4 text-center text-slate-500`}>Belum ada materi. Klik “Tambah materi”. Jika dikosongkan, sertifikat hanya 1 halaman.</td><td /></tr>
            )}
            {rows.map((r, i) => (
              <tr key={i} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>
                <td className={`${cell} text-center`}>{i + 1}.</td>
                <td className={cell}>
                  <textarea value={r.judul} rows={2} maxLength={200} placeholder="Judul materi / topik pelatihan"
                    onChange={e => update(rows.map((x, k) => (k === i ? { ...x, judul: e.target.value.replace(/\n/g, ' ') } : x)))} className={`${field} resize-none`} />
                </td>
                <td className={cell}>
                  <div className="flex items-center justify-center gap-1 px-1">
                    <input type="number" min={0} step="0.5" value={r.jp} aria-label={`JP materi ${i + 1}`}
                      onChange={e => update(rows.map((x, k) => (k === i ? { ...x, jp: e.target.value } : x)))} className={`${field} !w-14 text-center`} />
                    <span>JP</span>
                  </div>
                </td>
                <td className="pl-1.5">
                  <button type="button" title="Hapus materi" aria-label={`Hapus materi ${i + 1}`} onClick={() => update(rows.filter((_, k) => k !== i))} className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer">
                    <Icon name="trash" className="text-[16px]" />
                  </button>
                </td>
              </tr>
            ))}
            <tr style={{ backgroundColor: '#F1EFE9' }} className="font-bold" >
              <td className={cell} />
              <td className={`${cell} px-3 py-2.5 text-right`} style={{ color: '#1B4D3E' }}>Total Jam Pelajaran</td>
              <td className={`${cell} px-2 py-2.5 text-center`} style={{ color: '#1B4D3E' }}>{total} JP</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <span className="mt-1 block text-[11px] font-normal text-slate-500">Tambah, ubah, atau hapus baris sesuai kebutuhan. Total JP dihitung otomatis. Kosongkan semua baris jika tidak perlu halaman rincian materi.</span>
    </div>
  );
}

const inputCls = 'w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-[13px] bg-white focus:outline-none focus:ring-1 focus:ring-primary';
const tabCls = (a: boolean) => `px-4 py-2 text-[13px] font-semibold rounded-full whitespace-nowrap cursor-pointer ${a ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`;

export const SertifikasiManagement: React.FC = () => {
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('semua');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('semua');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<{ kind: Kind; id: string } | null>(null);

  const loadCards = useCallback(async () => {
    try {
      const d = await api<{ activities: Card[] }>('/api/certificates/activities');
      setCards(Array.isArray(d.activities) ? d.activities : []);
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal memuat data.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadCards(); }, [loadCards]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter(c =>
      (kindFilter === 'semua' || c.kind === kindFilter) &&
      (statusFilter === 'semua' || (statusFilter === 'selesai' ? c.selesai : !c.selesai)) &&
      (!q || c.nama.toLowerCase().includes(q) || c.penyelenggara.toLowerCase().includes(q)));
  }, [cards, kindFilter, statusFilter, search]);

  const counts = useMemo(() => ({
    semua: cards.length, event: cards.filter(c => c.kind === 'event').length, tpq: cards.filter(c => c.kind === 'tpq').length,
  }), [cards]);

  return (
    <div className="space-y-5 p-4 md:p-7">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-slate-900">Sertifikasi Kegiatan & Pembelajaran</h1>
        <p className="text-sm text-slate-600 mt-1.5 max-w-3xl">
          Pusat pengiriman sertifikat. Pilih kegiatan atau pembelajaran yang sudah selesai, sistem akan menyortir peserta yang memenuhi syarat, lalu sertifikat PDF dikirim otomatis ke email masing-masing peserta.
        </p>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Jenis">
          {([['semua', 'Semua'], ['event', 'Kegiatan'], ['tpq', 'Pembelajaran']] as [KindFilter, string][]).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={kindFilter === k} onClick={() => setKindFilter(k)} className={tabCls(kindFilter === k)}>
              {label} <span className="opacity-70">({counts[k]})</span>
            </button>
          ))}
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as StatusFilter)} aria-label="Filter status" className={`${inputCls} !w-auto`}>
          <option value="semua">Semua status</option>
          <option value="selesai">Sudah selesai</option>
          <option value="belum">Belum selesai</option>
        </select>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari nama atau penyelenggara…" aria-label="Cari" className={`${inputCls} max-w-xs`} />
      </div>

      {loading ? <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-slate-500">Memuat data…</div>
        : filtered.length === 0 ? <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-slate-500">Tidak ada kegiatan atau pembelajaran yang cocok.</div>
        : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map(c => {
              const disabled = !c.selesai;
              const done = c.jumlahPeserta > 0 && c.terkirim >= c.jumlahPeserta;
              return (
                <li key={`${c.kind}:${c.id}`}>
                  <button
                    type="button" disabled={disabled} onClick={() => setOpen({ kind: c.kind, id: c.id })}
                    className={`w-full h-full text-left rounded-2xl border p-5 flex flex-col gap-3 transition-colors ${disabled ? 'bg-slate-50 border-slate-200 cursor-not-allowed' : 'bg-white border-slate-200 hover:border-primary hover:shadow-sm cursor-pointer'}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${c.kind === 'event' ? 'bg-sky-100 text-sky-800' : 'bg-violet-100 text-violet-800'}`}>{KIND_LABEL[c.kind]}</span>
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${c.selesai ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{c.selesai ? 'Selesai' : 'Belum selesai'}</span>
                    </span>
                    <span className="block min-w-0">
                      <span className={`block text-[15px] font-bold leading-snug ${disabled ? 'text-slate-500' : 'text-slate-900'}`}>{c.nama}</span>
                      {c.penyelenggara && <span className="block text-[12px] text-slate-500 mt-0.5">{c.penyelenggara}</span>}
                    </span>
                    <span className="flex items-center gap-1.5 text-[12px] text-slate-600"><Icon name="calendar" className="text-[14px] shrink-0" />{fmtRange(c.tanggalMulai, c.tanggalSelesai) || 'Tanggal belum diisi'}</span>
                    <span className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-slate-600">
                      <span className="inline-flex items-center gap-1.5"><Icon name="users" className="text-[14px]" />{c.jumlahPeserta} peserta</span>
                      {c.selesai && (
                        <span className={`inline-flex items-center gap-1.5 font-semibold ${done ? 'text-emerald-700' : 'text-slate-600'}`}>
                          <Icon name="award" className="text-[14px]" />{c.terkirim} sertifikat terkirim
                        </span>
                      )}
                      {c.gagal > 0 && <span className="font-semibold text-rose-700">{c.gagal} gagal</span>}
                      {c.antrean > 0 && <span className="font-semibold text-amber-700">{c.antrean} mengirim…</span>}
                    </span>
                    {disabled && <span className="text-[12px] text-amber-800">Dapat diproses setelah {c.kind === 'event' ? 'kegiatan' : 'pembelajaran'} berakhir{c.tanggalSelesai ? ` (${fmtDate(c.tanggalSelesai)})` : ''}.</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

      {open && <SertifikatDialog kind={open.kind} id={open.id} onClose={() => { setOpen(null); void loadCards(); }} />}
    </div>
  );
};

// ---------------------------------------------------------------------------------------------------------------------

const SertifikatDialog: React.FC<{ kind: Kind; id: string; onClose: () => void }> = ({ kind, id, onClose }) => {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const initialised = useRef(false);

  const defaultSelection = (list: Peserta[]) => new Set(list.filter(p => p.eligible && p.certificate?.status !== 'terkirim' && p.certificate?.status !== 'antrean').map(p => p.id));

  const load = useCallback(async (resetSelection: boolean) => {
    try {
      const d = await api<Detail>(`/api/certificates/${kind}/${encodeURIComponent(id)}`);
      setDetail(d);
      if (!initialised.current) { setForm(d.settings); initialised.current = true; }
      if (resetSelection) setSelected(defaultSelection(d.participants));
      else {
        // Saat polling: pertahankan pilihan, tapi buang yang kini sedang dikirim / tidak lagi memenuhi syarat.
        setSelected(prev => { const ok = new Set(d.participants.filter(p => p.eligible && p.certificate?.status !== 'antrean').map(p => p.id)); return new Set([...prev].filter(x => ok.has(x))); });
      }
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal memuat data.'); }
  }, [kind, id]);

  useEffect(() => { initialised.current = false; void load(true); }, [load]);

  const sending = !!detail && (detail.sedangMengirim || detail.participants.some(p => p.certificate?.status === 'antrean'));
  useEffect(() => {
    if (!sending) return;
    const t = window.setInterval(() => void load(false), 3000);
    return () => window.clearInterval(t);
  }, [sending, load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const eligible = useMemo(() => (detail?.participants ?? []).filter(p => p.eligible), [detail]);
  const notEligible = useMemo(() => (detail?.participants ?? []).filter(p => !p.eligible), [detail]);
  const q = search.trim().toLowerCase();
  const match = (p: Peserta) => !q || p.nama.toLowerCase().includes(q) || p.email.toLowerCase().includes(q);
  const eligibleShown = eligible.filter(match);
  const notEligibleShown = notEligible.filter(match);

  const sentCount = eligible.filter(p => p.certificate?.status === 'terkirim').length;
  const failedCount = eligible.filter(p => p.certificate?.status === 'gagal').length;
  const selectedList = eligible.filter(p => selected.has(p.id));
  const resendCount = selectedList.filter(p => p.certificate?.status === 'terkirim').length;

  const toggle = (pid: string) => setSelected(prev => { const n = new Set(prev); if (n.has(pid)) n.delete(pid); else n.add(pid); return n; });
  const selectable = (p: Peserta) => p.certificate?.status !== 'antrean';
  const allShownSelected = eligibleShown.filter(selectable).length > 0 && eligibleShown.filter(selectable).every(p => selected.has(p.id));
  const toggleAll = () => setSelected(prev => {
    const n = new Set(prev);
    const rows = eligibleShown.filter(selectable);
    if (allShownSelected) rows.forEach(p => n.delete(p.id)); else rows.forEach(p => n.add(p.id));
    return n;
  });

  const setF = (patch: Partial<Settings>) => setForm(f => (f ? { ...f, ...patch } : f));

  // Mengubah syarat -> simpan lalu sortir ulang oleh server.
  const changeRequirement = async (patch: Partial<Settings>) => {
    if (!form) return;
    const next = { ...form, ...patch }; setForm(next); setError(''); setNotice('');
    try {
      await api(`/api/certificates/${kind}/${encodeURIComponent(id)}/settings`, jsonInit('PUT', next));
      await load(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal menyimpan syarat.'); }
  };

  const preview = async () => {
    if (!form) return;
    setError(''); setNotice('');
    const win = window.open('', '_blank'); // dibuka dulu supaya tidak diblokir popup blocker
    try {
      await api(`/api/certificates/${kind}/${encodeURIComponent(id)}/settings`, jsonInit('PUT', form));
      const url = `/api/certificates/${kind}/${encodeURIComponent(id)}/preview?nama=${encodeURIComponent(eligible[0]?.nama || 'Nama Peserta')}&t=${Date.now()}`;
      if (win) win.location.href = url; else window.location.href = url;
    } catch (e) { win?.close(); setError(e instanceof Error ? e.message : 'Gagal membuat pratinjau.'); }
  };

  const send = async (only?: string[]) => {
    if (!form || !detail) return;
    setError(''); setNotice('');
    if (!form.penandatangan.trim()) { setError('Isi nama penandatangan terlebih dahulu.'); return; }
    const ids = only ?? selectedList.map(p => p.id);
    if (!ids.length) { setError('Pilih minimal satu peserta.'); return; }
    const ulang = eligible.some(p => ids.includes(p.id) && p.certificate?.status === 'terkirim');
    const msg = `Kirim sertifikat ke ${ids.length} peserta melalui email?${ulang ? '\n\nSebagian peserta sudah pernah menerima sertifikat dan akan dikirimi lagi.' : ''}\n\nEmail dikirim satu per satu (±1,5 detik per peserta).`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    try {
      const r = await api<{ antrean: number; dilewati: number }>(`/api/certificates/${kind}/${encodeURIComponent(id)}/send`, jsonInit('POST', { participantIds: ids, ulang, settings: form }));
      setNotice(`${r.antrean} sertifikat sedang dikirim. Status tiap peserta diperbarui otomatis.`);
      await load(false);
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal mengirim sertifikat.'); }
    finally { setBusy(false); }
  };

  const retryFailed = () => void send(eligible.filter(p => p.certificate?.status === 'gagal').map(p => p.id));

  const statusChip = (p: Peserta) => {
    const c = p.certificate;
    if (!c) return <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5 text-[11px] font-semibold">Belum dikirim</span>;
    if (c.status === 'terkirim') return <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[11px] font-bold" title={c.nomor}>Terkirim</span>;
    if (c.status === 'antrean') return <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[11px] font-bold">Mengirim…</span>;
    return <span className="rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[11px] font-bold" title={c.error}>Gagal</span>;
  };

  const a = detail?.activity;
  const hasRequirementToggles = kind === 'event';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-start justify-center p-0 sm:p-5 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Kirim sertifikat">
      <div className="bg-white text-slate-800 rounded-none sm:rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full min-h-screen sm:min-h-0">
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 px-5 sm:px-7 py-4 bg-white/95 backdrop-blur border-b border-slate-200 sm:rounded-t-2xl">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Kirim Sertifikat · {KIND_LABEL[kind]}</p>
            <h3 className="text-[17px] font-bold text-slate-900 truncate">{a?.nama || 'Memuat…'}</h3>
            {a && <p className="text-[12px] text-slate-500">{fmtRange(a.tanggalMulai, a.tanggalSelesai)}{a.penyelenggara ? ` · ${a.penyelenggara}` : ''}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border px-3 py-2 text-sm font-semibold cursor-pointer">Tutup</button>
        </div>

        <div className="p-5 sm:p-7 space-y-5">
          {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
          {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
          {!detail || !form ? (!error && <div className="p-10 text-center text-slate-500">Memuat peserta…</div>) : (
            <>
              {/* Pengaturan sertifikat */}
              <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <h4 className="flex items-center gap-2 text-[14px] font-bold text-slate-900"><Icon name="award" className="text-[18px] text-emerald-700" />Isi Sertifikat</h4>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-[12px] font-semibold text-slate-700">Nama penandatangan *
                    <input value={form.penandatangan} maxLength={150} onChange={e => setF({ penandatangan: e.target.value })} placeholder="mis. Dr. H. Ahmad Fauzi, M.Pd." className={`${inputCls} mt-1 font-normal`} />
                  </label>
                  <label className="text-[12px] font-semibold text-slate-700">Jabatan
                    <input value={form.jabatan} maxLength={150} onChange={e => setF({ jabatan: e.target.value })} placeholder="mis. Ketua Penyelenggara" className={`${inputCls} mt-1 font-normal`} />
                  </label>
                  <label className="text-[12px] font-semibold text-slate-700">Kota penerbitan
                    <input value={form.kota} maxLength={100} onChange={e => setF({ kota: e.target.value })} placeholder="mis. Bandung" className={`${inputCls} mt-1 font-normal`} />
                  </label>
                </div>
                {kind === 'event' && (
                  <div className="grid gap-3">
                    <label className="text-[12px] font-semibold text-slate-700">Sasaran peserta (tampil di bawah nama kegiatan, opsional)
                      <input value={form.sasaran ?? ''} maxLength={255} onChange={e => setF({ sasaran: e.target.value })} placeholder="mis. Bagi Penyuluh Agama dan Penghulu Kantor Kementerian Agama Kabupaten Bantul" className={`${inputCls} mt-1 font-normal`} />
                    </label>
                    <MateriTableEditor value={form.materi ?? ''} onChange={v => setF({ materi: v })} />
                  </div>
                )}
                <button type="button" onClick={() => void preview()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[12px] font-semibold hover:bg-slate-50 cursor-pointer"><Icon name="eye" className="text-[15px]" />Pratinjau Sertifikat (PDF)</button>
              </section>

              {/* Syarat */}
              <section className="rounded-xl border border-slate-200 p-4 space-y-2">
                <h4 className="text-[14px] font-bold text-slate-900">Syarat mendapat sertifikat</h4>
                {hasRequirementToggles ? (
                  <div className="space-y-1.5 text-[13px]">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={form.requireHadir} onChange={e => void changeRequirement({ requireHadir: e.target.checked })} />Kehadiran memenuhi batas minimal hari hadir (sesuai Daftar Hadir)</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={form.requirePostest} onChange={e => void changeRequirement({ requirePostest: e.target.checked })} />Sudah mengerjakan postest</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={form.requireEvaluasi} onChange={e => void changeRequirement({ requireEvaluasi: e.target.checked })} />Sudah mengisi evaluasi kegiatan</label>
                    <p className="text-[12px] text-slate-500 pt-1">Peserta wajib memiliki email asli. Peserta berstatus batal tidak ikut diproses.</p>
                  </div>
                ) : (
                  <p className="text-[13px] text-slate-600">Pembelajaran belum memiliki sistem absensi, jadi semua peserta terdaftar yang punya email asli dipilih otomatis. Hilangkan centang pada peserta yang tidak berhak menerima sertifikat.</p>
                )}
              </section>

              {/* Ringkasan */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { l: 'Total peserta', v: detail.participants.length, c: 'text-slate-900' },
                  { l: 'Memenuhi syarat', v: eligible.length, c: 'text-emerald-700' },
                  { l: 'Belum memenuhi', v: notEligible.length, c: 'text-amber-700' },
                  { l: 'Sertifikat terkirim', v: sentCount, c: 'text-sky-700' },
                ].map(s => (
                  <div key={s.l} className="rounded-2xl bg-white border border-slate-200 p-3.5"><div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{s.l}</div><div className={`text-2xl font-bold mt-1 ${s.c}`}>{s.v}</div></div>
                ))}
              </div>

              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari nama atau email peserta…" aria-label="Cari peserta" className={`${inputCls} max-w-md`} />

              {/* Memenuhi syarat */}
              <section className="rounded-2xl border border-emerald-200 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 px-4 py-3">
                  <h4 className="text-[14px] font-bold text-emerald-900">Memenuhi syarat ({eligible.length})</h4>
                  {eligible.length > 0 && (
                    <label className="flex items-center gap-2 text-[12px] font-semibold text-emerald-900 cursor-pointer">
                      <input type="checkbox" checked={allShownSelected} onChange={toggleAll} />Pilih semua
                    </label>
                  )}
                </div>
                {eligibleShown.length === 0 ? <p className="p-5 text-center text-[13px] text-slate-500">{eligible.length === 0 ? 'Belum ada peserta yang memenuhi syarat.' : 'Tidak ada peserta yang cocok dengan pencarian.'}</p> : (
                  <ul className="divide-y divide-slate-100">
                    {eligibleShown.map(p => (
                      <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                        <input type="checkbox" aria-label={`Pilih ${p.nama}`} checked={selected.has(p.id)} disabled={!selectable(p)} onChange={() => toggle(p.id)} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold text-slate-900 truncate">{p.nama}</span>
                          <span className="block text-[12px] text-slate-500 truncate">{p.email}{p.kategori ? ` · ${p.kategori}` : ''}</span>
                          {p.certificate?.status === 'gagal' && p.certificate.error && <span className="block text-[11px] text-rose-700 truncate" title={p.certificate.error}>{p.certificate.error}</span>}
                        </span>
                        {p.totalHari != null && <span className="hidden sm:inline text-[11px] text-slate-500 shrink-0">Hadir {p.hariHadir}/{p.totalHari} hari</span>}
                        <span className="shrink-0">{statusChip(p)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Belum memenuhi */}
              {notEligible.length > 0 && (
                <section className="rounded-2xl border border-amber-200 overflow-hidden">
                  <div className="bg-amber-50 px-4 py-3"><h4 className="text-[14px] font-bold text-amber-900">Belum memenuhi syarat ({notEligible.length})</h4></div>
                  {notEligibleShown.length === 0 ? <p className="p-5 text-center text-[13px] text-slate-500">Tidak ada peserta yang cocok dengan pencarian.</p> : (
                    <ul className="divide-y divide-slate-100">
                      {notEligibleShown.map(p => (
                        <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                          <Icon name="alert-triangle" className="text-[16px] text-amber-600 shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-semibold text-slate-900 truncate">{p.nama}</span>
                            <span className="block text-[12px] text-amber-800">{p.alasan.join(' · ')}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {/* Aksi */}
              <div className="sticky bottom-0 -mx-5 sm:-mx-7 px-5 sm:px-7 py-3.5 bg-white/95 backdrop-blur border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 sm:rounded-b-2xl">
                <p className="text-[12px] text-slate-600">
                  {sending ? 'Sedang mengirim… jangan tutup server sampai selesai.' : `${selectedList.length} peserta dipilih${resendCount ? ` (${resendCount} kirim ulang)` : ''}.`}
                  {failedCount > 0 && !sending && <> <button type="button" onClick={retryFailed} className="font-semibold text-rose-700 underline cursor-pointer">Kirim ulang {failedCount} yang gagal</button></>}
                </p>
                <button
                  type="button" disabled={busy || sending || selectedList.length === 0 || !a?.selesai} onClick={() => void send()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-[13px] font-semibold shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Icon name={sending || busy ? 'loader' : 'send'} className="text-[16px]" />{sending || busy ? 'Mengirim…' : `Kirim Sertifikat (${selectedList.length})`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
