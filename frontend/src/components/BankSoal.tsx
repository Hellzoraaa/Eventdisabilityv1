import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.tsx';
import { Maximize2, Minimize2 } from 'lucide-react';
import { RichEditorProvider, RichField, RichToolbar } from './RichTextEditor.tsx';
import { RichContent } from './RichContent.tsx';
import { TrainingProposal, User } from '../types.ts';
import { isRichEmpty } from '../utils/richText.ts';

type Tipe = 'pretest' | 'postest';
type Kategori = 'isyarat' | 'braille';

interface Soal { id: string; pertanyaan: string; pilihan: string[]; jawabanBenar: string }
/** Paket soal: Jenis Tes -> Kategori -> Paket (nama diisi Super Admin) -> Soal 1, 2, 3 dst. */
interface Paket { id: string; tipe: Tipe; kategori: Kategori; nama: string; soal: Soal[] }

// Props lama dipertahankan agar pemanggil di App.tsx tidak perlu diubah; bank soal kini tidak terikat event.
interface Props {
  currentUser?: User;
  events?: TrainingProposal[];
}

/** Satu soal di dalam form. Beberapa soal dalam satu form disimpan sekaligus ke dalam paket yang dipilih. */
interface Draft { key: string; pertanyaan: string; pilihan: string[]; jawabanBenar: string }
const MAX_DRAFTS = 50;
const newDraft = (): Draft => ({ key: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, pertanyaan: '', pilihan: ['', '', '', ''], jawabanBenar: 'A' });

const TIPE_LABEL: Record<Tipe, string> = { pretest: 'Pretest', postest: 'Postest' };
const KATEGORI_LABEL: Record<Kategori, string> = { isyarat: 'Isyarat', braille: 'Braille' };
const TIPE_LIST: Tipe[] = ['pretest', 'postest'];
const KATEGORI_LIST: Kategori[] = ['isyarat', 'braille'];
const HURUF = ['A', 'B', 'C', 'D', 'E'];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Terjadi kesalahan. Silakan coba lagi.');
  return data as T;
}
const jsonInit = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const BankSoal: React.FC<Props> = () => {
  const [paket, setPaket] = useState<Paket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tipe, setTipe] = useState<Tipe>('pretest');
  const [kategori, setKategori] = useState<Kategori>('isyarat');

  // Form buat paket
  const [showPaketForm, setShowPaketForm] = useState(false);
  const [paketNama, setPaketNama] = useState('');
  const [paketTipe, setPaketTipe] = useState<Tipe>('pretest');
  const [paketKategori, setPaketKategori] = useState<Kategori>('isyarat');
  const [paketSaving, setPaketSaving] = useState(false);

  // Ubah paket (nama + kategori)
  const [editId, setEditId] = useState<string | null>(null);
  const [editNama, setEditNama] = useState('');
  const [editKategori, setEditKategori] = useState<Kategori>('isyarat');

  // Daftar soal yang sedang dibuka, dan paket yang sedang diberi soal baru
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [formMaximized, setFormMaximized] = useState(false);
  const [saving, setSaving] = useState(false);
  // Pertanyaan dan pilihan disimpan sebagai HTML hasil editor teks.
  const [drafts, setDrafts] = useState<Draft[]>(() => [newDraft()]);
  const focusKey = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await api<{ paket: Paket[] }>('/api/bank-soal');
      setPaket(Array.isArray(data.paket) ? data.paket : []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal memuat bank soal.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  // ---------- Paket ----------
  const openPaketForm = () => {
    setPaketTipe(tipe); setPaketKategori(kategori); setPaketNama('');
    setShowPaketForm(v => !v); setError(''); setNotice('');
  };

  const createPaket = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setNotice('');
    if (!paketNama.trim()) { setError('Nama paket wajib diisi.'); return; }
    setPaketSaving(true);
    try {
      await api('/api/bank-soal/paket', jsonInit('POST', { tipe: paketTipe, kategori: paketKategori, nama: paketNama }));
      setNotice(`Paket "${paketNama.trim()}" berhasil dibuat. Klik "Tambah Soal" pada paket tersebut untuk mengisi soal.`);
      setTipe(paketTipe); setKategori(paketKategori);
      setPaketNama(''); setShowPaketForm(false);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal membuat paket.'); }
    finally { setPaketSaving(false); }
  };

  const startEdit = (p: Paket) => { setEditId(p.id); setEditNama(p.nama); setEditKategori(p.kategori); setError(''); setNotice(''); };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editId) return;
    setError(''); setNotice('');
    if (!editNama.trim()) { setError('Nama paket wajib diisi.'); return; }
    try {
      await api(`/api/bank-soal/paket/${encodeURIComponent(editId)}`, jsonInit('PUT', { nama: editNama, kategori: editKategori }));
      setKategori(editKategori); setEditId(null);
      setNotice('Paket berhasil diperbarui.');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal mengubah paket.'); }
  };

  const removePaket = async (p: Paket) => {
    const msg = p.soal.length > 0
      ? `Hapus paket "${p.nama}" beserta ${p.soal.length} soal di dalamnya? Tindakan ini tidak dapat dibatalkan.`
      : `Hapus paket "${p.nama}"?`;
    if (!window.confirm(msg)) return;
    setError(''); setNotice('');
    try {
      await api(`/api/bank-soal/paket/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      if (addingTo === p.id) closeSoalForm();
      setNotice('Paket berhasil dihapus.');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menghapus paket.'); }
  };

  const toggleOpen = (id: string) => setOpenIds(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // ---------- Soal ----------
  const resetDrafts = () => setDrafts([newDraft()]);
  const closeSoalForm = () => { resetDrafts(); setAddingTo(null); setFormMaximized(false); };

  const startAddSoal = (p: Paket) => {
    if (addingTo === p.id) { closeSoalForm(); return; }
    resetDrafts(); setFormMaximized(false); setError(''); setNotice('');
    setAddingTo(p.id);
    setOpenIds(prev => new Set(prev).add(p.id));
  };

  const patchDraft = (key: string, fn: (d: Draft) => Draft) => setDrafts(prev => prev.map(d => d.key === key ? fn(d) : d));

  const addDraft = () => {
    if (drafts.length >= MAX_DRAFTS) { setError(`Maksimal ${MAX_DRAFTS} soal sekali simpan.`); return; }
    const d = newDraft();
    focusKey.current = d.key;
    setError('');
    setDrafts(prev => [...prev, d]);
  };

  const removeDraft = (key: string) => {
    const d = drafts.find(x => x.key === key);
    const hasContent = d && (!isRichEmpty(d.pertanyaan) || d.pilihan.some(p => !isRichEmpty(p)));
    if (hasContent && !window.confirm('Hapus soal ini dari form?')) return;
    setDrafts(prev => prev.length > 1 ? prev.filter(x => x.key !== key) : prev);
  };

  // Soal yang baru ditambahkan langsung diberi fokus pada kolom pertanyaannya.
  useEffect(() => {
    const key = focusKey.current;
    if (!key) return;
    focusKey.current = null;
    const el = document.getElementById(`soal-${key}-pertanyaan`);
    el?.focus();
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [drafts]);

  // Validasi di browser (server memvalidasi ulang). Mengembalikan pesan error atau null.
  const validateDraft = (d: Draft): string | null => {
    if (isRichEmpty(d.pertanyaan)) return 'Pertanyaan wajib diisi.';
    const filled = d.pilihan.map(p => !isRichEmpty(p));
    const lastFilled = filled.lastIndexOf(true);
    if (filled.filter(Boolean).length < 2) return 'Isi minimal 2 pilihan jawaban.';
    if (filled.slice(0, lastFilled + 1).some(f => !f)) return 'Isi pilihan jawaban secara berurutan (A, B, C, D) tanpa melewatkan satu pun.';
    if (HURUF.indexOf(d.jawabanBenar) > lastFilled) return 'Jawaban benar harus salah satu pilihan yang terisi.';
    return null;
  };

  const submitSoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingTo) return;
    setError(''); setNotice('');
    for (let i = 0; i < drafts.length; i++) {
      const problem = validateDraft(drafts[i]);
      if (problem) { setError(drafts.length > 1 ? `Soal ${i + 1}: ${problem}` : problem); return; }
    }
    setSaving(true);
    try {
      const items = drafts.map(d => {
        const lastFilled = d.pilihan.map(p => !isRichEmpty(p)).lastIndexOf(true);
        return { pertanyaan: d.pertanyaan, pilihan: d.pilihan.slice(0, lastFilled + 1), jawabanBenar: d.jawabanBenar };
      });
      const data = await api<{ inserted?: number }>('/api/bank-soal', jsonInit('POST', { paketId: addingTo, items }));
      const total = Number(data.inserted) || items.length;
      setNotice(total > 1 ? `${total} soal berhasil ditambahkan.` : 'Soal berhasil ditambahkan.');
      closeSoalForm(); await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menyimpan soal.'); }
    finally { setSaving(false); }
  };

  const removeSoal = async (item: Soal) => {
    if (!window.confirm('Hapus soal ini?')) return;
    try {
      await api(`/api/bank-soal/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menghapus soal.'); }
  };

  const countOf = (t: Tipe, k?: Kategori) => paket.filter(p => p.tipe === t && (!k || p.kategori === k)).length;
  const shown = paket.filter(p => p.tipe === tipe && p.kategori === kategori);
  const inputCls = 'w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-[13px] bg-white focus:outline-none focus:ring-1 focus:ring-primary';

  const tabCls = (active: boolean) => `px-4 py-2 text-[13px] font-semibold rounded-full whitespace-nowrap cursor-pointer ${active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`;
  const subTabCls = (active: boolean) => `px-4 py-1.5 text-[13px] font-semibold rounded-lg whitespace-nowrap cursor-pointer border ${active ? 'border-primary bg-primary/10 text-primary' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`;

  return (
    <div className="space-y-5 p-4 md:p-7">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">Bank Soal</h1>
          <p className="text-sm text-slate-600 mt-1.5">Soal dikelompokkan per jenis tes (Pretest / Postest), kategori (Isyarat / Braille), lalu paket bernama. Peserta memilih paket di menu Pendidikan, lalu Test.</p>
        </div>
        <button onClick={openPaketForm} className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-on-primary rounded-xl text-[13px] font-semibold cursor-pointer">
          <Icon name="add_circle" className="text-[18px]" />{showPaketForm ? 'Tutup Form' : 'Tambah Paket'}
        </button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {showPaketForm && (
        <form onSubmit={createPaket} className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 space-y-4 text-[13px]">
          <h2 className="text-base font-bold text-slate-900">Paket Soal Baru</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div><label className="block font-semibold mb-1" htmlFor="paket-tipe">Jenis Tes *</label>
              <select id="paket-tipe" value={paketTipe} onChange={e => setPaketTipe(e.target.value as Tipe)} className={inputCls}>
                {TIPE_LIST.map(t => <option key={t} value={t}>{TIPE_LABEL[t]}</option>)}
              </select></div>
            <div><label className="block font-semibold mb-1" htmlFor="paket-kategori">Kategori *</label>
              <select id="paket-kategori" value={paketKategori} onChange={e => setPaketKategori(e.target.value as Kategori)} className={inputCls}>
                {KATEGORI_LIST.map(k => <option key={k} value={k}>{KATEGORI_LABEL[k]}</option>)}
              </select></div>
            <div><label className="block font-semibold mb-1" htmlFor="paket-nama">Nama Paket *</label>
              <input id="paket-nama" value={paketNama} maxLength={150} onChange={e => setPaketNama(e.target.value)} placeholder={`mis. ${TIPE_LABEL[paketTipe]} 1`} className={inputCls} /></div>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setShowPaketForm(false)} className="px-5 py-2.5 rounded-xl font-semibold hover:bg-slate-100 cursor-pointer">Batal</button>
            <button disabled={paketSaving} type="submit" className="px-6 py-2.5 bg-primary text-on-primary rounded-xl font-semibold disabled:opacity-50 cursor-pointer">{paketSaving ? 'Menyimpan...' : 'Buat Paket'}</button>
          </div>
        </form>
      )}

      {/* Tingkat 1: Jenis tes */}
      <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Jenis tes">
        {TIPE_LIST.map(t => (
          <button key={t} role="tab" aria-selected={tipe === t} onClick={() => setTipe(t)} className={tabCls(tipe === t)}>
            {TIPE_LABEL[t]} <span className="opacity-70">({countOf(t)})</span>
          </button>
        ))}
      </div>
      {/* Tingkat 2: Kategori */}
      <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Kategori">
        {KATEGORI_LIST.map(k => (
          <button key={k} role="tab" aria-selected={kategori === k} onClick={() => setKategori(k)} className={subTabCls(kategori === k)}>
            {KATEGORI_LABEL[k]} <span className="opacity-70">({countOf(tipe, k)})</span>
          </button>
        ))}
      </div>

      {/* Tingkat 3: Paket */}
      <div className="space-y-3">
        {loading ? <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-slate-500">Memuat bank soal…</div>
          : shown.length === 0 ? <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-slate-500">Belum ada paket {TIPE_LABEL[tipe]} {KATEGORI_LABEL[kategori]}. Klik "Tambah Paket" untuk membuatnya.</div>
          : shown.map(p => {
            const isOpen = openIds.has(p.id);
            const isAdding = addingTo === p.id;
            return (
              <article key={p.id} className="bg-white rounded-2xl border border-slate-200 p-5">
                {editId === p.id ? (
                  <form onSubmit={saveEdit} className="grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-3 items-end text-[13px]">
                    <div><label className="block font-semibold mb-1" htmlFor={`edit-nama-${p.id}`}>Nama Paket *</label>
                      <input id={`edit-nama-${p.id}`} value={editNama} maxLength={150} onChange={e => setEditNama(e.target.value)} className={inputCls} /></div>
                    <div><label className="block font-semibold mb-1" htmlFor={`edit-kat-${p.id}`}>Kategori *</label>
                      <select id={`edit-kat-${p.id}`} value={editKategori} onChange={e => setEditKategori(e.target.value as Kategori)} className={inputCls}>
                        {KATEGORI_LIST.map(k => <option key={k} value={k}>{KATEGORI_LABEL[k]}</option>)}
                      </select></div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setEditId(null)} className="px-4 py-2.5 rounded-xl font-semibold hover:bg-slate-100 cursor-pointer">Batal</button>
                      <button type="submit" className="px-5 py-2.5 bg-primary text-on-primary rounded-xl font-semibold cursor-pointer">Simpan</button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <button type="button" onClick={() => toggleOpen(p.id)} aria-expanded={isOpen} className="min-w-0 flex-1 text-left cursor-pointer">
                      <div className="flex flex-wrap gap-2 mb-1.5">
                        <span className="rounded-full bg-sky-50 text-sky-800 px-2.5 py-1 text-[11px] font-bold">{TIPE_LABEL[p.tipe]}</span>
                        <span className="rounded-full bg-slate-100 text-slate-700 px-2.5 py-1 text-[11px] font-semibold">{KATEGORI_LABEL[p.kategori]}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Icon name={isOpen ? 'expand_less' : 'expand_more'} className="text-[20px] text-slate-500" />
                        <span className="text-[15px] font-bold text-slate-900 break-words">{p.nama}</span>
                        <span className="text-[12px] text-slate-500 shrink-0">{p.soal.length} soal</span>
                      </div>
                    </button>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button onClick={() => startAddSoal(p)} className="px-3 py-1.5 rounded-lg border border-primary text-primary text-[12px] font-semibold hover:bg-primary/5 cursor-pointer">{isAdding ? 'Tutup Form' : 'Tambah Soal'}</button>
                      <button onClick={() => startEdit(p)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-[12px] font-semibold hover:bg-slate-50 cursor-pointer">Ubah Paket</button>
                      <button onClick={() => void removePaket(p)} className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-[12px] font-semibold hover:bg-rose-50 cursor-pointer">Hapus Paket</button>
                    </div>
                  </div>
                )}

                {isAdding && (
                  <RichEditorProvider>
                    <form onSubmit={submitSoal} className={`${formMaximized ? 'fixed inset-3 z-[100] overflow-y-auto shadow-2xl ring-1 ring-slate-300' : 'relative mt-4'} bg-white rounded-2xl border border-slate-200 p-5 md:p-7 space-y-5 text-[13px]`}>
                      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div><h2 className="text-base font-bold text-slate-900">Tambah Soal ke "{p.nama}"</h2><p className="text-xs text-slate-500 mt-0.5">{TIPE_LABEL[p.tipe]} · {KATEGORI_LABEL[p.kategori]}</p></div>
                        <button type="button" onClick={() => setFormMaximized(v => !v)} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer" aria-label={formMaximized ? 'Kembalikan ukuran editor' : 'Maksimalkan editor'}>
                          {formMaximized ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                          {formMaximized ? 'Kembalikan' : 'Layar penuh'}
                        </button>
                      </div>

                      {/* Satu toolbar untuk semua kolom: berlaku di kolom yang sedang diklik (pertanyaan atau pilihan jawaban). */}
                      <RichToolbar className="sticky top-2 z-10" />

                      {drafts.map((d, n) => (
                        <fieldset key={d.key} className="rounded-xl border border-slate-200 p-4 space-y-3">
                          <legend className="px-2 text-[13px] font-bold text-slate-800">Soal {p.soal.length + n + 1}</legend>
                          {drafts.length > 1 && (
                            <div className="flex justify-end -mt-2">
                              <button type="button" onClick={() => removeDraft(d.key)} className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-[12px] font-semibold hover:bg-rose-50 cursor-pointer">Hapus Soal {p.soal.length + n + 1}</button>
                            </div>
                          )}
                          <div>
                            <span className="block font-semibold mb-1">Pertanyaan *</span>
                            <RichField id={`soal-${d.key}-pertanyaan`} label={`Soal ${p.soal.length + n + 1}: Pertanyaan`} value={d.pertanyaan} placeholder="Ketik pertanyaan di sini…" minHeight={120} required
                              onChange={html => patchDraft(d.key, x => ({ ...x, pertanyaan: html }))} />
                          </div>

                          <div className="space-y-3">
                            <span className="block font-semibold">Pilihan Jawaban * <span className="font-normal text-slate-500">(minimal 2, isi berurutan)</span></span>
                            {d.pilihan.map((pl, i) => (
                              <div key={i} className="flex items-start gap-2">
                                <span className="w-6 pt-2.5 font-bold text-slate-600 shrink-0">{HURUF[i]}.</span>
                                <div className="min-w-0 flex-1">
                                  <RichField id={`soal-${d.key}-pilihan-${i}`} label={`Soal ${p.soal.length + n + 1}: Pilihan ${HURUF[i]}`} value={pl} placeholder={`Pilihan ${HURUF[i]}`} minHeight={76}
                                    onChange={html => patchDraft(d.key, x => ({ ...x, pilihan: x.pilihan.map((v, j) => j === i ? html : v) }))} />
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="max-w-xs"><label className="block font-semibold mb-1" htmlFor={`soal-${d.key}-kunci`}>Jawaban Benar *</label>
                            <select id={`soal-${d.key}-kunci`} value={d.jawabanBenar} onChange={e => patchDraft(d.key, x => ({ ...x, jawabanBenar: e.target.value }))} className={inputCls}>
                              {d.pilihan.map((_, i) => <option key={i} value={HURUF[i]}>{HURUF[i]}</option>)}
                            </select></div>
                        </fieldset>
                      ))}

                      <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-slate-100">
                        <button type="button" onClick={closeSoalForm} className="px-5 py-2.5 rounded-xl font-semibold hover:bg-slate-100 cursor-pointer">Batal</button>
                        <button type="button" onClick={addDraft} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-primary text-primary font-semibold hover:bg-primary/5 cursor-pointer">
                          <Icon name="add_circle" className="text-[18px]" />Tambah Soal Lagi
                        </button>
                        <button disabled={saving} type="submit" className="px-6 py-2.5 bg-primary text-on-primary rounded-xl font-semibold disabled:opacity-50 cursor-pointer">
                          {saving ? 'Menyimpan...' : drafts.length > 1 ? `Simpan ${drafts.length} Soal` : 'Simpan Soal'}
                        </button>
                      </div>
                    </form>
                  </RichEditorProvider>
                )}

                {isOpen && (
                  <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
                    {p.soal.length === 0 ? <p className="text-[13px] text-slate-500">Paket ini belum berisi soal.</p>
                      : p.soal.map((s, idx) => (
                        <div key={s.id} className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex gap-1.5 font-semibold text-slate-900">
                              <span className="shrink-0">Soal {idx + 1}.</span>
                              <RichContent html={s.pertanyaan} className="min-w-0 flex-1" />
                            </div>
                            <ul className="mt-2 space-y-1 text-[13px]">
                              {s.pilihan.map((pl, i) => (
                                <li key={i} className={`flex gap-1.5 ${HURUF[i] === s.jawabanBenar ? 'font-bold text-emerald-700' : 'text-slate-600'}`}>
                                  <span className="shrink-0">{HURUF[i]}.</span>
                                  <RichContent html={pl} className="min-w-0" />
                                  {HURUF[i] === s.jawabanBenar && <span aria-label="jawaban benar">✓</span>}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <button onClick={() => void removeSoal(s)} className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-[12px] font-semibold hover:bg-rose-50 shrink-0 cursor-pointer">Hapus</button>
                        </div>
                      ))}
                  </div>
                )}
              </article>
            );
          })}
      </div>
    </div>
  );
};
