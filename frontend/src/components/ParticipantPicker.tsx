import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon.tsx';
import { Participant, TPQProgram, TrainingProposal } from '../types.ts';

// Pemilih kegiatan / pembelajaran untuk halaman Data Peserta.
// Menampilkan semua kegiatan (event) atau pembelajaran (TPQ) yang ada sebagai kartu; klik salah satu untuk
// membuka daftar peserta yang terdaftar pada kegiatan tersebut.

export interface PickerItem {
  id: string;
  title: string;
  subtitle: string;
  meta?: string;
  total: number;
  hadir?: number;
  kategori?: string;
}

const formatTanggal = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
};

interface GridProps {
  items: PickerItem[];
  emptyText: string;
  searchPlaceholder: string;
  icon: string;
  onSelect: (item: PickerItem) => void;
}

const PickerGrid: React.FC<GridProps> = ({ items, emptyText, searchPlaceholder, icon, onSelect }) => {
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter(i => `${i.title} ${i.subtitle} ${i.kategori || ''}`.toLowerCase().includes(q)) : items;
  }, [items, query]);

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className="w-full pl-9 pr-4 py-2 text-[13px] bg-surface-container-lowest border border-outline-variant/40 rounded-xl text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <Icon name="search" className="absolute left-3 top-2.5 text-[18px] text-on-surface-variant" />
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-12 text-center text-on-surface-variant">
          <Icon name={icon} className="text-[40px] text-outline mb-2" />
          <p className="text-[14px] font-medium">{items.length === 0 ? emptyText : 'Tidak ada yang cocok dengan pencarian.'}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {shown.map(item => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item)}
                className="group w-full h-full text-left rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 shadow-sm hover:border-primary hover:shadow-md transition-all cursor-pointer flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-container text-on-primary-container">
                    <Icon name={icon} className="text-[22px]" />
                  </span>
                  <Icon name="arrow_forward" className="text-[20px] text-outline group-hover:text-primary transition-colors" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-bold text-on-surface leading-snug line-clamp-2">{item.title}</h3>
                  <p className="text-[12px] text-on-surface-variant mt-1 line-clamp-2">{item.subtitle}</p>
                  {item.meta && <p className="text-[12px] text-outline mt-1">{item.meta}</p>}
                </div>
                <div className="mt-auto flex items-center gap-3 pt-3 border-t border-outline-variant/20 text-[12px]">
                  <span className="font-bold text-on-surface">{item.total} peserta</span>
                  {item.hadir !== undefined && <span className="font-semibold text-emerald-700">{item.hadir} hadir</span>}
                  {item.kategori && <span className="ml-auto rounded-md bg-surface-container px-2 py-0.5 text-[10px] font-bold uppercase text-on-surface-variant">{item.kategori}</span>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/* ------------------------------ Kegiatan (event) ------------------------------ */

interface EventPickerProps {
  events: TrainingProposal[];
  participants: Participant[];
  onSelect: (eventId: string) => void;
}

export const EventPicker: React.FC<EventPickerProps> = ({ events, participants, onSelect }) => {
  const items = useMemo<PickerItem[]>(() => {
    const stats = new Map<string, { total: number; hadir: number; title: string }>();
    participants.forEach(p => {
      const s = stats.get(p.eventId) || { total: 0, hadir: 0, title: p.eventTitle || '' };
      s.total += 1;
      if (p.statusKehadiran === 'hadir') s.hadir += 1;
      if (!s.title && p.eventTitle) s.title = p.eventTitle;
      stats.set(p.eventId, s);
    });
    const list: PickerItem[] = [];
    const seen = new Set<string>();
    events.filter(ev => ev.status === 'disetujui' || stats.has(ev.id)).forEach(ev => {
      seen.add(ev.id);
      const s = stats.get(ev.id);
      list.push({
        id: ev.id,
        title: ev.namaKegiatan,
        subtitle: ev.mitraOrg || ev.mitraName || '',
        meta: formatTanggal(ev.tanggalKegiatan) ? `Mulai ${formatTanggal(ev.tanggalKegiatan)}` : undefined,
        total: s?.total || 0,
        hadir: s?.hadir || 0,
      });
    });
    // Peserta dari event yang tidak ada di daftar event (mis. sudah dihapus) tetap bisa diakses.
    stats.forEach((s, id) => { if (!seen.has(id)) list.push({ id, title: s.title || id, subtitle: '', total: s.total, hadir: s.hadir }); });
    return list.sort((a, b) => b.total - a.total || a.title.localeCompare(b.title, 'id'));
  }, [events, participants]);

  return (
    <PickerGrid
      items={items}
      icon="event"
      emptyText="Belum ada kegiatan yang disetujui."
      searchPlaceholder="Cari kegiatan atau mitra…"
      onSelect={item => onSelect(item.id)}
    />
  );
};

/* --------------------------- Pembelajaran (pendidikan TPQ) --------------------------- */

interface TpqPickerProps {
  programs: TPQProgram[];
  onSelect: (programId: string) => void;
}

export const TpqProgramPicker: React.FC<TpqPickerProps> = ({ programs, onSelect }) => {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/tpq/registrations')
      .then(async res => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error((data as any).error || 'Gagal memuat jumlah peserta.');
        return data as { registrations?: { programId: string; programName?: string }[] };
      })
      .then(data => {
        if (cancelled) return;
        const c: Record<string, number> = {}; const n: Record<string, string> = {};
        (data.registrations || []).forEach(r => { c[r.programId] = (c[r.programId] || 0) + 1; if (r.programName) n[r.programId] = r.programName; });
        setCounts(c); setNames(n);
      })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : 'Gagal memuat jumlah peserta.'); });
    return () => { cancelled = true; };
  }, []);

  const items = useMemo<PickerItem[]>(() => {
    const list: PickerItem[] = [];
    const seen = new Set<string>();
    programs.filter(p => p.status === 'disetujui' || counts[String(p.id)]).forEach(p => {
      const id = String(p.id); seen.add(id);
      list.push({
        id,
        title: p.namaProgram,
        subtitle: p.mitraOrg || p.mitraName || '',
        meta: [p.kota, p.provinsi].filter(Boolean).join(', ') || undefined,
        total: counts[id] || 0,
        kategori: p.jenisTPQ === 'braille' ? 'Braille' : 'Isyarat',
      });
    });
    Object.keys(counts).forEach(id => { if (!seen.has(id)) list.push({ id, title: names[id] || id, subtitle: '', total: counts[id] }); });
    return list.sort((a, b) => b.total - a.total || a.title.localeCompare(b.title, 'id'));
  }, [programs, counts, names]);

  return (
    <div className="space-y-3">
      {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-[13px] text-rose-800">{error}</div>}
      <PickerGrid
        items={items}
        icon="school"
        emptyText="Belum ada program pembelajaran yang disetujui."
        searchPlaceholder="Cari pembelajaran atau lembaga…"
        onSelect={item => onSelect(item.id)}
      />
    </div>
  );
};
