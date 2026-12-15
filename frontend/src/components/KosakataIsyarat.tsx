import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon.tsx';
import { User } from '../types.ts';
import { VideoPlayer } from './KosakataVideo.tsx';
import { sortKosakataByNomor } from '../utils/kosakataOrder.ts';

interface Kata { id: string; kata: string; kategori: string; deskripsi: string; videoUrl: string; gambarUrl: string; }

const KATEGORI = ['Ibadah', 'Al-Qur’an', 'Akhlak', 'Aqidah', 'Doa Harian', 'Lainnya'];

export const KosakataIsyarat: React.FC<{ currentUser?: User | null }> = ({ currentUser }) => {
  const canManage = currentUser?.role === 'superadmin'; // pengelolaan kosakata khusus Super Admin
  const [items, setItems] = useState<Kata[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState('Semua');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [kata, setKata] = useState('');
  const [kategori, setKategori] = useState(KATEGORI[0]);
  const [deskripsi, setDeskripsi] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [gambarUrl, setGambarUrl] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const isSuperAdmin = currentUser?.role === 'superadmin';

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await fetch('/api/kosakata-isyarat');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memuat kosakata.');
      setItems(sortKosakataByNomor(Array.isArray(data.kosakata) ? (data.kosakata as Kata[]) : []));
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal memuat kosakata.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(i => (kategoriFilter === 'Semua' || i.kategori === kategoriFilter) && (!q || `${i.kata} ${i.deskripsi}`.toLowerCase().includes(q)));
  }, [items, search, kategoriFilter]);

  // Gambar diperkecil di browser (maks. 800px) agar ringan disimpan dan dimuat.
  const pilihGambar = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('File harus berupa gambar.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 800 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        setGambarUrl(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => setError('Gambar tidak dapat dibaca.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setError('');
    try {
      const res = await fetch(editingId ? `/api/kosakata-isyarat/${encodeURIComponent(editingId)}` : '/api/kosakata-isyarat', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kata, kategori, deskripsi, videoUrl, gambarUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan kosakata.');
      resetForm(); setShowForm(false); await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menyimpan kosakata.'); }
    finally { setSaving(false); }
  };

  const resetForm = () => {
    setEditingId(null); setKata(''); setKategori(KATEGORI[0]); setDeskripsi(''); setVideoUrl(''); setGambarUrl('');
  };

  const startEdit = (item: Kata) => {
    setEditingId(item.id);
    setKata(item.kata);
    setKategori(item.kategori || KATEGORI[KATEGORI.length - 1]);
    setDeskripsi(item.deskripsi);
    setVideoUrl(item.videoUrl);
    setGambarUrl(item.gambarUrl);
    setError('');
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleForm = () => {
    if (showForm) { resetForm(); setShowForm(false); } else { resetForm(); setShowForm(true); }
  };

  // Urutan kustom hanya bisa diubah Super Admin, per kategori (pilih kategori dulu, tanpa pencarian).
  const canReorder = isSuperAdmin && kategoriFilter !== 'Semua' && !search.trim();

  const move = async (item: Kata, direction: -1 | 1) => {
    if (reordering) return;
    const group = items.filter(i => i.kategori === item.kategori);
    const from = group.findIndex(i => i.id === item.id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= group.length) return;
    const reordered = [...group];
    [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
    // Perbarui tampilan lebih dulu; posisi kategori lain tidak berubah.
    const positions = items.map((it, idx) => (it.kategori === item.kategori ? idx : -1)).filter(idx => idx >= 0);
    const next = [...items];
    positions.forEach((pos, k) => { next[pos] = reordered[k]; });
    setItems(next);
    setReordering(true); setError('');
    try {
      const res = await fetch('/api/kosakata-isyarat/reorder', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: reordered.map(i => i.id) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan urutan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan urutan.');
      await load();
    } finally { setReordering(false); }
  };

  const remove = async (item: Kata) => {
    if (!window.confirm(`Hapus kosakata “${item.kata}”?`)) return;
    try {
      const res = await fetch(`/api/kosakata-isyarat/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus kosakata.');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menghapus kosakata.'); }
  };

  const inputCls = 'w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-[13px] bg-white focus:outline-none focus:ring-1 focus:ring-primary';

  return (
    <div className="space-y-5 p-4 md:p-7">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">Kosaisyarat Keislaman</h1>
          <p className="text-sm text-slate-600 mt-1.5">Perbendaharaan kosakata bahasa isyarat untuk istilah-istilah keislaman.</p>
        </div>
        {canManage && (
          <button onClick={toggleForm} className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-on-primary rounded-xl text-[13px] font-semibold cursor-pointer">
            <Icon name="add_circle" className="text-[18px]" />{showForm ? 'Tutup Form' : 'Tambah Kosakata'}
          </button>
        )}
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}

      {canManage && showForm && (
        <form onSubmit={submit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-[13px]">
          <h2 className="text-base font-bold text-slate-900">{editingId ? 'Edit Kosakata' : 'Tambah Kosakata'}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className="block font-semibold mb-1">Kata / Istilah *</label><input required value={kata} onChange={e => setKata(e.target.value)} className={inputCls} placeholder="Contoh: Wudhu" /></div>
            <div><label className="block font-semibold mb-1">Kategori</label><select value={kategori} onChange={e => setKategori(e.target.value)} className={inputCls}>{(KATEGORI.includes(kategori) ? KATEGORI : [...KATEGORI, kategori]).map(k => <option key={k}>{k}</option>)}</select></div>
          </div>
          <div><label className="block font-semibold mb-1">Cara Isyarat / Keterangan</label><textarea rows={3} value={deskripsi} onChange={e => setDeskripsi(e.target.value)} className={inputCls} placeholder="Jelaskan gerakan isyarat" /></div>
          <div>
            <label className="block font-semibold mb-1">Gambar</label>
            <input type="file" accept="image/*" onChange={e => pilihGambar(e.target.files?.[0])} className={inputCls} />
            {gambarUrl && (
              <div className="mt-2 flex items-center gap-3">
                <img src={gambarUrl} alt="Pratinjau gambar" className="h-20 rounded-lg border border-slate-200" />
                <button type="button" onClick={() => setGambarUrl('')} className="text-[12px] font-semibold text-rose-700 hover:underline">Hapus gambar</button>
              </div>
            )}
          </div>
          <div><label className="block font-semibold mb-1">Tautan Video (YouTube)</label><input type="url" value={videoUrl} onChange={e => setVideoUrl(e.target.value)} className={inputCls} placeholder="https://www.youtube.com/watch?v=..." /></div>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => { resetForm(); setShowForm(false); }} className="px-5 py-2.5 rounded-xl font-semibold hover:bg-slate-100">Batal</button>
            <button disabled={saving} type="submit" className="px-6 py-2.5 bg-primary text-on-primary rounded-xl font-semibold disabled:opacity-50">{saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan'}</button>
          </div>
        </form>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari kosakata…" className={`${inputCls} flex-1`} />
        <select value={kategoriFilter} onChange={e => setKategoriFilter(e.target.value)} className={`${inputCls} sm:w-56`}>
          <option>Semua</option>{KATEGORI.map(k => <option key={k}>{k}</option>)}
        </select>
      </div>

      {isSuperAdmin && (
        <p className="text-[12px] text-slate-500 -mt-2">
          {canReorder
            ? 'Urutan kustom: gunakan tombol ▲ ▼ pada kartu untuk memindahkan kosakata dalam kategori ini. Urutan yang sama dipakai di halaman publik.'
            : 'Untuk mengatur urutan tampil, pilih satu kategori pada filter di atas (kosongkan kolom pencarian).'}
        </p>
      )}

      {loading ? <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-slate-500">Memuat kosakata…</div>
        : shown.length === 0 ? <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-slate-500">Belum ada kosakata.</div>
        : <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {shown.map(i => (
            <article key={i.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-lg font-bold text-slate-900" style={{ overflowWrap: 'anywhere' }}>{i.kata}</h3>
                <span className="rounded-full bg-emerald-50 text-emerald-800 px-2.5 py-1 text-[11px] font-bold shrink-0">{i.kategori || 'Lainnya'}</span>
              </div>
              {i.deskripsi && <p className="text-[13px] text-slate-600 whitespace-pre-line" style={{ overflowWrap: 'anywhere' }}>{i.deskripsi}</p>}
              {i.gambarUrl && <img src={i.gambarUrl} alt={i.kata} loading="lazy" className="w-full max-h-48 object-contain rounded-xl bg-slate-50 border border-slate-100" />}
              {i.videoUrl && <VideoPlayer url={i.videoUrl} title={`${i.kata} (isyarat)`} />}
              {canManage && (
                <div className="flex items-center gap-3 mt-auto pt-2">
                  {canReorder && (() => {
                    const group = items.filter(x => x.kategori === i.kategori);
                    const pos = group.findIndex(x => x.id === i.id);
                    return (
                      <div className="flex items-center gap-1" role="group" aria-label={`Urutan ${i.kata}`}>
                        <button type="button" disabled={reordering || pos <= 0} onClick={() => void move(i, -1)} aria-label={`Naikkan ${i.kata}`} title="Naikkan" className="h-7 w-7 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-30 cursor-pointer">▲</button>
                        <button type="button" disabled={reordering || pos >= group.length - 1} onClick={() => void move(i, 1)} aria-label={`Turunkan ${i.kata}`} title="Turunkan" className="h-7 w-7 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-30 cursor-pointer">▼</button>
                        <span className="ml-1 text-[11px] text-slate-500">#{pos + 1}</span>
                      </div>
                    );
                  })()}
                  <div className="ml-auto flex items-center gap-4">
                    <button onClick={() => startEdit(i)} className="text-[12px] font-semibold text-sky-700 hover:underline">Edit</button>
                    <button onClick={() => void remove(i)} className="text-[12px] font-semibold text-rose-700 hover:underline">Hapus</button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>}
    </div>
  );
};