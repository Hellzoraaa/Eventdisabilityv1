import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon.tsx';
import { User } from '../types.ts';

type Jenis = 'kegiatan' | 'narasumber';
const JENIS_LIST: Jenis[] = ['kegiatan', 'narasumber'];
const JENIS_LABEL: Record<Jenis, string> = { kegiatan: 'Evaluasi Kegiatan', narasumber: 'Evaluasi Narasumber' };

interface Ringkasan { eventId: string; namaKegiatan: string; tanggalKegiatan: string; kegiatan: { jumlah: number; rata: number | null }; narasumber: { jumlah: number; rata: number | null } }
interface HasilJenis { jumlahResponden: number; rata: number | null; pertanyaan: { id: string; teks: string; jumlah: number; rata: number | null; sebaran: number[] }[]; saran: { teks: string; tanggal: string }[] }
interface Hasil { namaKegiatan: string; kegiatan: HasilJenis; narasumber: HasilJenis }
interface Pertanyaan { id: string; jenis: Jenis; teks: string; urutan: number; isAktif: boolean }

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Terjadi kesalahan. Silakan coba lagi.');
  return data as T;
}
const jsonInit = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const fmt = (n: number | null) => (n == null ? '–' : n.toFixed(2).replace('.', ','));
const fmtDate = (iso: string) => { const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }) : ''; };

export const EvaluasiManagement: React.FC<{ currentUser: User }> = ({ currentUser }) => {
  const isSuperadmin = currentUser.role === 'superadmin';
  const [tab, setTab] = useState<'hasil' | 'pertanyaan'>('hasil');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // ---------- Hasil ----------
  const [ringkasan, setRingkasan] = useState<Ringkasan[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [hasil, setHasil] = useState<Hasil | null>(null);
  const [hasilLoading, setHasilLoading] = useState(false);
  const [hasilJenis, setHasilJenis] = useState<Jenis>('kegiatan');

  const loadRingkasan = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api<{ events: Ringkasan[] }>('/api/evaluasi/ringkasan');
      setRingkasan(Array.isArray(d.events) ? d.events : []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal memuat evaluasi.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadRingkasan(); }, [loadRingkasan]);

  const openEvent = async (eventId: string) => {
    setSelected(eventId); setHasil(null); setHasilLoading(true); setError(''); setHasilJenis('kegiatan');
    try { setHasil(await api<Hasil>(`/api/evaluasi/hasil/${encodeURIComponent(eventId)}`)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Gagal memuat hasil evaluasi.'); }
    finally { setHasilLoading(false); }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ringkasan.filter(r => !q || r.namaKegiatan.toLowerCase().includes(q));
  }, [ringkasan, search]);

  // ---------- Pertanyaan (Super Admin) ----------
  const [pertanyaan, setPertanyaan] = useState<Pertanyaan[]>([]);
  const [newTeks, setNewTeks] = useState<Record<Jenis, string>>({ kegiatan: '', narasumber: '' });
  const [editId, setEditId] = useState<string | null>(null);
  const [editTeks, setEditTeks] = useState('');

  const loadPertanyaan = useCallback(async () => {
    if (!isSuperadmin) return;
    try {
      const d = await api<{ pertanyaan: Pertanyaan[] }>('/api/evaluasi/pertanyaan');
      setPertanyaan(Array.isArray(d.pertanyaan) ? d.pertanyaan : []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal memuat pertanyaan.'); }
  }, [isSuperadmin]);
  useEffect(() => { if (tab === 'pertanyaan') void loadPertanyaan(); }, [tab, loadPertanyaan]);

  const addQuestion = async (jenis: Jenis) => {
    setError(''); setNotice('');
    if (!newTeks[jenis].trim()) { setError('Isi teks pertanyaan terlebih dahulu.'); return; }
    try {
      await api('/api/evaluasi/pertanyaan', jsonInit('POST', { jenis, teks: newTeks[jenis] }));
      setNewTeks(p => ({ ...p, [jenis]: '' })); setNotice('Pertanyaan ditambahkan.'); await loadPertanyaan();
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal menambah pertanyaan.'); }
  };
  const saveQuestion = async (q: Pertanyaan, patch: Partial<Pick<Pertanyaan, 'teks' | 'isAktif'>>) => {
    setError(''); setNotice('');
    try {
      await api(`/api/evaluasi/pertanyaan/${encodeURIComponent(q.id)}`, jsonInit('PUT', { teks: patch.teks ?? q.teks, isAktif: patch.isAktif ?? q.isAktif }));
      setEditId(null); await loadPertanyaan();
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal mengubah pertanyaan.'); }
  };
  const deleteQuestion = async (q: Pertanyaan) => {
    if (!window.confirm('Hapus pertanyaan ini? Jawaban yang sudah masuk tetap tersimpan di hasil evaluasi.')) return;
    setError(''); setNotice('');
    try { await api(`/api/evaluasi/pertanyaan/${encodeURIComponent(q.id)}`, { method: 'DELETE' }); await loadPertanyaan(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Gagal menghapus pertanyaan.'); }
  };

  const inputCls = 'w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-[13px] bg-white focus:outline-none focus:ring-1 focus:ring-primary';
  const tabCls = (a: boolean) => `px-4 py-2 text-[13px] font-semibold rounded-full whitespace-nowrap cursor-pointer ${a ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`;

  const renderHasil = (j: HasilJenis, jenis: Jenis) => (
    j.jumlahResponden === 0
      ? <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-slate-500 text-sm">Belum ada peserta yang mengisi {JENIS_LABEL[jenis]}.</div>
      : <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white border border-slate-200 p-4"><div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Responden</div><div className="text-3xl font-bold text-slate-900 mt-1">{j.jumlahResponden}</div></div>
            <div className="rounded-2xl bg-white border border-slate-200 p-4"><div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Rata-rata (skala 1–5)</div><div className="text-3xl font-bold text-emerald-700 mt-1">{fmt(j.rata)}</div></div>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 divide-y divide-slate-100">
            {j.pertanyaan.map((q, i) => (
              <div key={q.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[13px] font-semibold text-slate-900 flex gap-1.5"><span className="shrink-0">{i + 1}.</span><span>{q.teks}</span></p>
                  <span className="shrink-0 rounded-full bg-emerald-50 text-emerald-800 px-2.5 py-1 text-[12px] font-bold">{fmt(q.rata)}</span>
                </div>
                <div className="space-y-1" aria-label={`Sebaran jawaban pertanyaan ${i + 1}`}>
                  {[5, 4, 3, 2, 1].map(n => {
                    const c = q.sebaran[n - 1];
                    const pct = q.jumlah ? Math.round((c / q.jumlah) * 100) : 0;
                    return (
                      <div key={n} className="flex items-center gap-2 text-[11px] text-slate-600">
                        <span className="w-4 shrink-0 text-right font-bold">{n}</span>
                        <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} /></div>
                        <span className="w-16 shrink-0 text-right">{c} ({pct}%)</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-4">
            <h3 className="text-[14px] font-bold text-slate-900">Saran dan Kritik ({j.saran.length})</h3>
            {j.saran.length === 0 ? <p className="text-[13px] text-slate-500 mt-2">Tidak ada saran atau kritik.</p>
              : <ul className="mt-3 space-y-2">{j.saran.map((s, i) => (
                  <li key={i} className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[13px] text-slate-800 whitespace-pre-wrap break-words">
                    {s.teks}
                    {s.tanggal && <span className="block text-[11px] text-slate-500 mt-1">{new Date(s.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })}</span>}
                  </li>))}</ul>}
          </div>
        </div>
  );

  return (
    <div className="space-y-5 p-4 md:p-7">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-slate-900">Evaluasi</h1>
        <p className="text-sm text-slate-600 mt-1.5">Hasil survei peserta per kegiatan: evaluasi kegiatan dan evaluasi narasumber (skala 1–5, 5 = sangat setuju) beserta saran dan kritik. Peserta mengisi lewat tautan di dashboard.</p>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {isSuperadmin && (
        <div className="flex gap-2" role="tablist">
          <button role="tab" aria-selected={tab === 'hasil'} onClick={() => setTab('hasil')} className={tabCls(tab === 'hasil')}>Hasil Evaluasi</button>
          <button role="tab" aria-selected={tab === 'pertanyaan'} onClick={() => { setTab('pertanyaan'); setError(''); setNotice(''); }} className={tabCls(tab === 'pertanyaan')}>Pertanyaan Survei</button>
        </div>
      )}

      {tab === 'hasil' && !selected && (
        <>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari nama kegiatan…" aria-label="Cari kegiatan" className={`${inputCls} max-w-md`} />
          {loading ? <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-slate-500">Memuat evaluasi…</div>
            : filtered.length === 0 ? <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-slate-500">Belum ada kegiatan yang disetujui.</div>
            : <ul className="space-y-3">{filtered.map(r => (
                <li key={r.eventId}>
                  <button type="button" onClick={() => void openEvent(r.eventId)} className="w-full text-left bg-white rounded-2xl border border-slate-200 hover:border-primary p-5 flex flex-wrap items-center justify-between gap-4 cursor-pointer">
                    <span className="min-w-0">
                      <span className="block text-[15px] font-bold text-slate-900">{r.namaKegiatan}</span>
                      {r.tanggalKegiatan && <span className="block text-[12px] text-slate-500 mt-0.5">{fmtDate(r.tanggalKegiatan)}</span>}
                    </span>
                    <span className="flex gap-3 text-[12px]">
                      {JENIS_LIST.map(j => (
                        <span key={j} className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-center">
                          <span className="block font-semibold text-slate-600">{j === 'kegiatan' ? 'Kegiatan' : 'Narasumber'}</span>
                          <span className="block font-bold text-emerald-700 text-[14px]">{fmt(r[j].rata)}</span>
                          <span className="block text-slate-500">{r[j].jumlah} responden</span>
                        </span>
                      ))}
                    </span>
                  </button>
                </li>))}</ul>}
        </>
      )}

      {tab === 'hasil' && selected && (
        <div className="space-y-4">
          <button type="button" onClick={() => { setSelected(null); setHasil(null); setError(''); }} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline cursor-pointer"><Icon name="arrow_back" className="text-[18px]" />Semua kegiatan</button>
          {hasilLoading || !hasil ? <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-slate-500">{hasilLoading ? 'Memuat hasil…' : ''}</div> : (
            <>
              <h2 className="text-xl font-bold text-slate-900">{hasil.namaKegiatan}</h2>
              <div className="flex gap-2" role="tablist" aria-label="Jenis evaluasi">
                {JENIS_LIST.map(j => <button key={j} role="tab" aria-selected={hasilJenis === j} onClick={() => setHasilJenis(j)} className={tabCls(hasilJenis === j)}>{JENIS_LABEL[j]} <span className="opacity-70">({hasil[j].jumlahResponden})</span></button>)}
              </div>
              {renderHasil(hasil[hasilJenis], hasilJenis)}
            </>
          )}
        </div>
      )}

      {tab === 'pertanyaan' && isSuperadmin && (
        <div className="space-y-6">
          <p className="text-[13px] text-slate-600">Pertanyaan berlaku untuk semua kegiatan dan dijawab dengan skala 1–5. Saran dan kritik otomatis disediakan di akhir setiap survei. Nonaktifkan pertanyaan agar tidak tampil tanpa menghapus hasil lama.</p>
          {JENIS_LIST.map(jenis => {
            const list = pertanyaan.filter(q => q.jenis === jenis);
            return (
              <section key={jenis} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-base font-bold text-slate-900">{JENIS_LABEL[jenis]}</h2>
                {list.length === 0 && <p className="text-[13px] text-slate-500">Belum ada pertanyaan.</p>}
                <ol className="space-y-2">
                  {list.map((q, i) => (
                    <li key={q.id} className="flex flex-wrap items-start gap-2 rounded-xl border border-slate-200 p-3">
                      <span className="w-6 shrink-0 pt-2 text-[13px] font-bold text-slate-600">{i + 1}.</span>
                      {editId === q.id ? (
                        <>
                          <input value={editTeks} maxLength={500} onChange={e => setEditTeks(e.target.value)} aria-label={`Teks pertanyaan ${i + 1}`} className={`${inputCls} min-w-0 flex-1`} />
                          <button onClick={() => void saveQuestion(q, { teks: editTeks })} className="px-3 py-2 rounded-lg bg-primary text-on-primary text-[12px] font-semibold cursor-pointer">Simpan</button>
                          <button onClick={() => setEditId(null)} className="px-3 py-2 rounded-lg text-[12px] font-semibold hover:bg-slate-100 cursor-pointer">Batal</button>
                        </>
                      ) : (
                        <>
                          <span className={`min-w-0 flex-1 pt-2 text-[13px] ${q.isAktif ? 'text-slate-900' : 'text-slate-400 line-through'}`}>{q.teks}</span>
                          <button onClick={() => { setEditId(q.id); setEditTeks(q.teks); }} className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-[12px] font-semibold hover:bg-slate-50 cursor-pointer">Ubah</button>
                          <button onClick={() => void saveQuestion(q, { isAktif: !q.isAktif })} className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-[12px] font-semibold hover:bg-slate-50 cursor-pointer">{q.isAktif ? 'Nonaktifkan' : 'Aktifkan'}</button>
                          <button onClick={() => void deleteQuestion(q)} className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-[12px] font-semibold hover:bg-rose-50 cursor-pointer">Hapus</button>
                        </>
                      )}
                    </li>
                  ))}
                </ol>
                <div className="flex gap-2 pt-1">
                  <input value={newTeks[jenis]} maxLength={500} onChange={e => setNewTeks(p => ({ ...p, [jenis]: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void addQuestion(jenis); } }} placeholder="Tulis pertanyaan baru (pernyataan yang dijawab setuju/tidak setuju)…" aria-label={`Pertanyaan baru ${JENIS_LABEL[jenis]}`} className={inputCls} />
                  <button onClick={() => void addQuestion(jenis)} className="inline-flex shrink-0 items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-on-primary text-[13px] font-semibold cursor-pointer"><Icon name="add_circle" className="text-[18px]" />Tambah</button>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
