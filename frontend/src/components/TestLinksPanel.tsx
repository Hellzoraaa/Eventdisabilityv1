import React, { useEffect, useState } from 'react';
import { Icon } from './Icon.tsx';

// Link Pretest / Posttest dibuat per kegiatan (seperti link daftar hadir). "Buat Link Baru" mengganti token,
// sehingga link lama langsung tidak berlaku. Peserta tetap masuk dengan email yang terdaftar pada kegiatan.

type Tipe = 'pretest' | 'postest';
interface EventOption { id: string; namaKegiatan: string; pretestToken: string | null; postestToken: string | null }

const TIPE_LABEL: Record<Tipe, string> = { pretest: 'Pretest', postest: 'Posttest' };
const TIPE_DESC: Record<Tipe, string> = {
  pretest: 'Peserta mengisi pretest sebelum mengikuti pelatihan.',
  postest: 'Peserta mengisi posttest setelah mengikuti pelatihan.',
};

const baseUrl = () => `${window.location.origin}${window.location.pathname}`;
const testUrl = (tipe: Tipe, token: string) => `${baseUrl()}#test/${tipe}/${token}`;

const evaluasiLinks = () => [
  { label: 'Link Evaluasi Kegiatan', href: `${baseUrl()}#evaluasi/kegiatan`, description: 'Peserta menilai kegiatan (skala 1-5) dan memberi saran/kritik.' },
  { label: 'Link Evaluasi Narasumber', href: `${baseUrl()}#evaluasi/narasumber`, description: 'Peserta menilai narasumber (skala 1-5) dan memberi saran/kritik.' },
];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: 'include', ...init });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error || 'Terjadi kesalahan. Silakan coba lagi.');
  return json as T;
}

const TestLinkCards: React.FC<{ onCopy: (href: string, msg: string) => Promise<void> }> = ({ onCopy }) => {
  const [events, setEvents] = useState<EventOption[]>([]);
  const [eventId, setEventId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Tipe | ''>('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api<{ events: EventOption[] }>('/api/test-links/events')
      .then(d => { if (!cancelled) setEvents(d.events); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : 'Gagal memuat kegiatan.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const current = events.find(e => e.id === eventId) || null;

  const generate = async (tipe: Tipe, regenerate: boolean) => {
    if (!current) return;
    if (regenerate && !window.confirm(`Buat link ${TIPE_LABEL[tipe]} baru? Link lama tidak akan bisa dipakai lagi.`)) return;
    setBusy(tipe); setError('');
    try {
      const d = await api<{ token: string }>(`/api/events/${encodeURIComponent(current.id)}/test-link`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipe, regenerate }),
      });
      setEvents(prev => prev.map(e => e.id === current.id ? { ...e, [tipe === 'pretest' ? 'pretestToken' : 'postestToken']: d.token } : e));
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal membuat link.'); }
    finally { setBusy(''); }
  };

  return (
    <>
      <div className="md:col-span-2">
        <label className="block text-[12px] font-semibold text-on-surface">
          Pilih kegiatan untuk Link Pretest & Posttest
          <select
            value={eventId}
            onChange={e => { setEventId(e.target.value); setError(''); }}
            disabled={loading}
            className="mt-1 w-full rounded-lg border border-outline-variant/50 bg-surface-container-lowest px-3 py-2 text-[13px] font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="">{loading ? 'Memuat kegiatan…' : events.length ? '— Pilih kegiatan —' : 'Belum ada kegiatan yang disetujui'}</option>
            {events.map(ev => <option key={ev.id} value={ev.id}>{ev.namaKegiatan}</option>)}
          </select>
        </label>
        {error && <div role="alert" className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-800">{error}</div>}
      </div>

      {(['pretest', 'postest'] as const).map(tipe => {
        const token = current ? (tipe === 'pretest' ? current.pretestToken : current.postestToken) : null;
        const href = token ? testUrl(tipe, token) : '';
        return (
          <div key={tipe} className="rounded-xl border border-outline-variant/30 bg-surface p-4">
            <div className="mb-1 text-[14px] font-semibold text-on-surface">Link {TIPE_LABEL[tipe]}</div>
            <p className="mb-3 text-[12px] text-on-surface-variant">{TIPE_DESC[tipe]}</p>
            {!current ? (
              <p className="text-[12px] text-on-surface-variant">Pilih kegiatan terlebih dahulu.</p>
            ) : !token ? (
              <button
                type="button" disabled={busy === tipe} onClick={() => void generate(tipe, false)}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-[12px] font-semibold text-on-primary hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
              ><Icon name="add" className="text-[15px]" /> {busy === tipe ? 'Membuat…' : 'Buat Link'}</button>
            ) : (
              <>
                <div className="mb-3 break-all rounded-lg bg-surface-container px-3 py-2 text-[11px] text-on-surface-variant">{href}</div>
                <div className="flex flex-wrap items-center gap-2">
                  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-[12px] font-semibold text-on-primary hover:bg-primary/90">
                    Buka Link <Icon name="open_in_new" className="text-[15px]" />
                  </a>
                  <button type="button" onClick={() => void onCopy(href, `Link ${TIPE_LABEL[tipe]} berhasil disalin.`)} className="inline-flex items-center gap-2 rounded-lg border border-outline-variant/50 px-3 py-2 text-[12px] font-semibold text-on-surface hover:bg-surface-container cursor-pointer">
                    <Icon name="content_copy" className="text-[15px]" /> Salin Link
                  </button>
                  <button type="button" disabled={busy === tipe} onClick={() => void generate(tipe, true)} className="inline-flex items-center gap-2 rounded-lg border border-outline-variant/50 px-3 py-2 text-[12px] font-semibold text-on-surface hover:bg-surface-container disabled:opacity-50 cursor-pointer">
                    <Icon name="refresh" className="text-[15px]" /> {busy === tipe ? 'Membuat…' : 'Buat Link Baru'}
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
    </>
  );
};

export const TestLinksPanel: React.FC = () => {
  const links = evaluasiLinks();

  const copyLink = async (href: string, msg = 'Link berhasil disalin.') => {
    try {
      await navigator.clipboard.writeText(href);
      window.alert(msg);
    } catch {
      window.prompt('Salin link berikut:', href);
    }
  };

  return (
    <section className="mb-6 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 sm:p-6 shadow-sm">
      <div className="mb-4 flex flex-col gap-1">
        <h2 className="flex items-center gap-2 text-[17px] font-semibold text-on-surface">
          <Icon name="link" className="text-[20px] text-primary" />
          Link Test & Evaluasi Peserta
        </h2>
        <p className="text-[13px] text-on-surface-variant">
          Bagikan tautan ini kepada peserta. Peserta masuk menggunakan email yang terdaftar pada event. Link Pretest & Posttest bisa dibuat baru kapan saja, link lama langsung tidak berlaku.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <TestLinkCards onCopy={copyLink} />
        {links.map((item) => (
          <div key={item.label} className="rounded-xl border border-outline-variant/30 bg-surface p-4">
            <div className="mb-1 text-[14px] font-semibold text-on-surface">{item.label}</div>
            <p className="mb-3 text-[12px] text-on-surface-variant">{item.description}</p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-[12px] font-semibold text-on-primary hover:bg-primary/90"
              >
                Buka Link <Icon name="open_in_new" className="text-[15px]" />
              </a>
              <button
                type="button"
                onClick={() => void copyLink(item.href)}
                className="inline-flex items-center gap-2 rounded-lg border border-outline-variant/50 px-3 py-2 text-[12px] font-semibold text-on-surface hover:bg-surface-container"
              >
                <Icon name="content_copy" className="text-[15px]" /> Salin Link
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
