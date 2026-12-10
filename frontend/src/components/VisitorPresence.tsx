import React, { useEffect, useRef, useState } from 'react';
import { useVisitorPresence } from '../utils/visitorTracking.ts';

/**
 * Lencana "pengunjung online" + notifikasi anonim di halaman publik.
 * Tidak menampilkan nama/identitas apa pun; detail aktivitas hanya ada di Statistik Pengunjung Website (Super Admin).
 */
export const VisitorPresence: React.FC = () => {
  const { online, newVisitorTick } = useVisitorPresence();
  const [showNotice, setShowNotice] = useState(false);
  const lastTick = useRef(0);
  const lastShownAt = useRef(0);
  // Halaman tes/absensi/evaluasi/undangan dibiarkan bersih; pelacakan tetap berjalan di latar belakang.
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (newVisitorTick === lastTick.current) return;
    lastTick.current = newVisitorTick;
    const now = Date.now();
    if (now - lastShownAt.current < 20_000) return; // jangan mengganggu: maksimal 1 notifikasi / 20 detik
    lastShownAt.current = now;
    setShowNotice(true);
    const t = window.setTimeout(() => setShowNotice(false), 6000);
    return () => window.clearTimeout(t);
  }, [newVisitorTick]);

  if (online === null || /^#(test|hadir|evaluasi|undangan)/.test(hash)) return null;

  return (
    <div className="fixed bottom-4 left-4 z-40 flex flex-col items-start gap-2 pointer-events-none print:hidden">
      {showNotice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto max-w-[280px] bg-white text-slate-800 border border-emerald-200 shadow-lg rounded-xl px-3.5 py-2.5 text-[12px] leading-snug flex items-start gap-2 animate-in fade-in slide-in-from-bottom-2"
        >
          <span className="mt-1 w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
          <span>Ada pengunjung baru yang sedang mengakses Event Disability.</span>
        </div>
      )}
      <div
        className="pointer-events-auto inline-flex items-center gap-2 bg-slate-900/90 text-white rounded-full pl-2.5 pr-3 py-1.5 text-[11px] font-semibold shadow-md"
        aria-label={`${online} pengunjung sedang online`}
      >
        <span className="relative flex w-2 h-2" aria-hidden="true">
          <span className="absolute inline-flex w-full h-full rounded-full bg-emerald-400 opacity-60 animate-ping" />
          <span className="relative inline-flex w-2 h-2 rounded-full bg-emerald-400" />
        </span>
        {online} pengunjung online
      </div>
    </div>
  );
};
