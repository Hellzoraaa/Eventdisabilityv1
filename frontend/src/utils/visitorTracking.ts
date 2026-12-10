import { useEffect, useState } from 'react';

// ---- Visitor ID anonim (UUID) -------------------------------------------------
// Memakai kunci yang sama dengan penghitung lama agar pengunjung lama tidak terhitung ganda.
const VISITOR_KEY = 'aqd_visitor_id';
const VALID_ID = /^[A-Za-z0-9-]{16,64}$/;
let memoryId: string | null = null; // cadangan bila localStorage diblokir

export const getVisitorId = (): string => {
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing && VALID_ID.test(existing)) return existing;
  } catch { /* localStorage bisa diblokir */ }
  if (memoryId) return memoryId;
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  memoryId = id;
  try { localStorage.setItem(VISITOR_KEY, id); } catch { /* abaikan */ }
  return id;
};

// ---- Gerbang aktif/nonaktif ---------------------------------------------------
// App.tsx memanggil setVisitorTrackingEnabled(true) hanya di halaman publik tanpa login,
// sehingga aktivitas Super Admin / Mitra di dashboard tidak mengotori statistik pengunjung.
let enabled = false;
const listeners = new Set<() => void>();
export const setVisitorTrackingEnabled = (value: boolean) => {
  if (enabled === value) return;
  enabled = value;
  listeners.forEach((fn) => fn());
};

export interface VisitorPresenceState {
  online: number | null;
  /** Naik setiap ada pengunjung LAIN yang baru membuka website (anonim, hanya penanda). */
  newVisitorTick: number;
}

const HEARTBEAT_MS = 30_000;

/**
 * Mengirim pageview + heartbeat ke backend dan mengembalikan jumlah pengunjung online.
 * - pageview: saat website dibuka dan setiap berpindah halaman (perubahan hash/URL)
 * - heartbeat: tiap 30 detik; segera saat tab kembali terlihat atau koneksi pulih
 * - koneksi putus: heartbeat dihentikan, otomatis lanjut saat online lagi
 * - browser ditutup: tidak ada heartbeat lagi -> status offline setelah 90 detik
 */
export const useVisitorPresence = (): VisitorPresenceState => {
  const [active, setActive] = useState(enabled);
  const [state, setState] = useState<VisitorPresenceState>({ online: null, newVisitorTick: 0 });

  useEffect(() => {
    const sync = () => setActive(enabled);
    listeners.add(sync);
    sync();
    return () => { listeners.delete(sync); };
  }, []);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let lastSeenOther: number | null = null;
    let lastPath = '';

    const currentPath = () => `${window.location.pathname}${window.location.hash}`;

    const send = async (type: 'pageview' | 'heartbeat') => {
      if (stopped || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      try {
        const res = await fetch('/api/public/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitorId: getVisitorId(), type, path: currentPath() }),
          keepalive: true,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (stopped || !data?.ok || data.counted === false) return;
        const other = Number(data.latestOtherSessionId ?? 0);
        setState((prev) => {
          let tick = prev.newVisitorTick;
          // Pemanggilan pertama hanya menjadi acuan; notifikasi baru muncul untuk aktivitas sesudahnya.
          if (lastSeenOther !== null && other > lastSeenOther) tick += 1;
          return { online: Number.isFinite(Number(data.online)) ? Number(data.online) : prev.online, newVisitorTick: tick };
        });
        lastSeenOther = lastSeenOther === null ? other : Math.max(lastSeenOther, other);
      } catch { /* jaringan putus: coba lagi pada heartbeat berikutnya */ }
    };

    const pageview = () => {
      const path = currentPath();
      if (path === lastPath) return;
      lastPath = path;
      void send('pageview');
    };

    pageview();
    const timer = window.setInterval(() => void send('heartbeat'), HEARTBEAT_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void send('heartbeat'); };
    const onOnline = () => void send('heartbeat'); // jaringan pulih / berpindah jaringan
    window.addEventListener('hashchange', pageview);
    window.addEventListener('popstate', pageview);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener('hashchange', pageview);
      window.removeEventListener('popstate', pageview);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [active]);

  return state;
};
