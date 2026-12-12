import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon.tsx';
import type { Participant } from '../types.ts';
import {
  KEHADIRAN_STATUS_LABEL,
  formatJamHadir,
  formatTanggalSingkat,
  kehadiranStatus,
  kehadiranText,
  memenuhiBatasHadir,
} from '../utils/kehadiran.ts';

// Badge kehadiran "X/N" (hijau = penuh, kuning = sebagian, abu-abu = belum hadir).
// Diklik membuka rincian kecil per tanggal kegiatan.

const BADGE_CLASS = {
  penuh: 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200',
  sebagian: 'bg-amber-100 text-amber-800 hover:bg-amber-200',
  belum: 'bg-slate-100 text-slate-600 hover:bg-slate-200',
  batal: 'bg-slate-100 text-slate-600 hover:bg-slate-200',
} as const;

const POPOVER_W = 272;
const GAP = 6;

export const KehadiranBadge: React.FC<{ participant: Participant }> = ({ participant }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const popId = useId();

  const total = participant.totalHari ?? 0;
  const hadir = participant.hariHadir ?? 0;
  const status = kehadiranStatus(participant);
  const rincian = participant.rincianKehadiran ?? [];
  const text = kehadiranText(participant);
  const ariaLabel = total > 0
    ? `Kehadiran ${hadir} dari ${total} hari, ${KEHADIRAN_STATUS_LABEL[status].toLowerCase()}. Buka rincian per tanggal.`
    : 'Tanggal kegiatan belum diatur';

  const close = (returnFocus = false) => {
    setOpen(false);
    if (returnFocus) btnRef.current?.focus();
  };

  // Posisi popover (fixed) mengikuti badge; tidak terpotong oleh area tabel yang bisa digulir.
  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const h = popRef.current?.offsetHeight ?? 0;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - POPOVER_W - 8));
    const below = r.bottom + GAP;
    const top = h && below + h > window.innerHeight - 8 ? Math.max(8, r.top - GAP - h) : below;
    setPos({ top, left });
  }, [open, rincian.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(true); };
    const onResize = () => close();
    // Menggulir daftar di dalam popover tidak boleh menutupnya; gulir halaman/tabel menutupnya.
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && popRef.current?.contains(e.target)) return;
      close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  if (total <= 0) {
    return <span className="text-outline text-[11px]" title="Tanggal kegiatan belum diatur">-</span>;
  }

  const memenuhi = memenuhiBatasHadir(participant);
  const min = participant.minHadir ?? total;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => { setPos(null); setOpen(o => !o); }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        aria-label={ariaLabel}
        title="Lihat rincian per tanggal"
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-bold tabular-nums transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${BADGE_CLASS[status]}`}
      >
        {text}
      </button>
      {open && createPortal(
        <div
          ref={popRef}
          id={popId}
          role="dialog"
          aria-label={`Rincian kehadiran ${participant.namaLengkap}`}
          style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: POPOVER_W, zIndex: 60 }}
          className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-3 text-[12px] text-on-surface shadow-xl"
        >
          <div className="mb-2 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold leading-tight break-words">Rincian Kehadiran</p>
              <p className="text-[11px] text-on-surface-variant break-words">{participant.namaLengkap}</p>
            </div>
            <button
              type="button"
              onClick={() => close(true)}
              aria-label="Tutup rincian"
              className="shrink-0 rounded p-0.5 text-on-surface-variant hover:bg-surface-container cursor-pointer"
            >
              <Icon name="x" className="text-[16px]" />
            </button>
          </div>
          <ul className="max-h-60 space-y-1 overflow-y-auto pr-0.5">
            {rincian.map((r, i) => (
              <li key={r.tanggal} className="flex items-center justify-between gap-2 rounded-lg bg-surface-container-low px-2.5 py-1.5">
                <span className="min-w-0">
                  <span className="font-semibold">Hari {i + 1}</span>
                  <span className="block text-[10px] text-on-surface-variant">{formatTanggalSingkat(r.tanggal)}</span>
                </span>
                {r.hadir ? (
                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-700">
                    <Icon name="check-circle" className="text-[14px]" />
                    Hadir{r.jam ? ` ${formatJamHadir(r.jam)}` : ''}
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 text-on-surface-variant">
                    <Icon name="x-circle" className="text-[14px]" />
                    Tidak hadir
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2 border-t border-outline-variant/30 pt-2 text-[11px] text-on-surface-variant">
            Batas minimal: {min} dari {total} hari —{' '}
            <span className={memenuhi ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
              {memenuhi ? 'terpenuhi' : 'belum terpenuhi'}
            </span>
          </p>
        </div>,
        document.body,
      )}
    </>
  );
};
