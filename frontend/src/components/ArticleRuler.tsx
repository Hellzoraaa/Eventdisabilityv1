import React, { useEffect, useState } from 'react';

const CM = 96 / 2.54; // px per cm (standar CSS)
const BLOCKS = 'p,div,h1,h2,h3,li,blockquote';
const snap = (cm: number) => Math.round(cm * 4) / 4; // kelipatan 0,25 cm, seperti Word

type Marker = 'first' | 'left' | 'right';
interface Indent { left: number; first: number; right: number }

/** Paragraf yang tersentuh kursor / blok teks di dalam editor. */
function selectedBlocks(root: HTMLElement): HTMLElement[] {
  const sel = window.getSelection();
  if (!sel?.rangeCount || !root.contains(sel.anchorNode)) return [];
  const range = sel.getRangeAt(0);
  const all = Array.from(root.querySelectorAll<HTMLElement>(BLOCKS));
  const hit = all.filter((el) => range.intersectsNode(el));
  return hit.filter((el) => !hit.some((other) => other !== el && el.contains(other)));
}

const toCm = (value: string) => {
  const n = parseFloat(value) || 0;
  if (value.endsWith('cm')) return n;
  if (value.endsWith('pt')) return (n * 96) / 72 / CM;
  return n / CM;
};
const readIndent = (el?: HTMLElement): Indent => ({
  left: toCm(el?.style.marginLeft || ''),
  first: toCm(el?.style.textIndent || ''),
  right: toCm(el?.style.marginRight || ''),
});

export const ArticleRuler: React.FC<{ editorRef: React.RefObject<HTMLDivElement | null> }> = ({ editorRef }) => {
  const [box, setBox] = useState({ offset: 0, width: 0, padLeft: 0, padRight: 0 });
  const [indent, setIndent] = useState<Indent>({ left: 0, first: 0, right: 0 });

  useEffect(() => {
    const root = editorRef.current;
    if (!root) return;
    const measure = () => {
      const style = getComputedStyle(root);
      setBox({
        offset: root.offsetLeft - (root.parentElement?.offsetLeft ?? 0),
        width: root.offsetWidth,
        padLeft: parseFloat(style.paddingLeft) + root.clientLeft,
        padRight: parseFloat(style.paddingRight) + root.clientLeft,
      });
    };
    const follow = () => {
      const blocks = selectedBlocks(root);
      if (blocks.length) setIndent(readIndent(blocks[0]));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    if (root.parentElement) observer.observe(root.parentElement);
    measure();
    document.addEventListener('selectionchange', follow);
    return () => { observer.disconnect(); document.removeEventListener('selectionchange', follow); };
  }, [editorRef]);

  const textCm = Math.max(0, (box.width - box.padLeft - box.padRight) / CM);

  /** Paragraf sasaran; teks yang belum berada dalam paragraf dibungkus dulu. */
  const targets = () => {
    const root = editorRef.current;
    if (!root) return [];
    let blocks = selectedBlocks(root);
    if (!blocks.length && root.contains(window.getSelection()?.anchorNode ?? null)) {
      document.execCommand('formatBlock', false, 'p');
      blocks = selectedBlocks(root);
    }
    return blocks;
  };

  const apply = (blocks: HTMLElement[], marker: Marker, position: number, start: Indent) => {
    const next = { ...start };
    if (marker === 'first') next.first = snap(position - start.left);
    if (marker === 'left') next.left = snap(position);
    if (marker === 'right') next.right = snap(textCm - position);
    next.left = Math.min(Math.max(next.left, 0), textCm - next.right - 1);
    next.right = Math.min(Math.max(next.right, 0), textCm - next.left - 1);
    next.first = Math.min(Math.max(next.first, -next.left), textCm - next.left - next.right - 1);
    const set = (el: HTMLElement, prop: string, cm: number) =>
      cm ? el.style.setProperty(prop, `${cm}cm`) : el.style.removeProperty(prop);
    blocks.forEach((el) => {
      set(el, 'margin-left', next.left);
      set(el, 'margin-right', next.right);
      set(el, 'text-indent', next.first);
    });
    setIndent(next);
  };

  const positionOf = (marker: Marker) =>
    marker === 'first' ? indent.left + indent.first : marker === 'right' ? textCm - indent.right : indent.left;

  const handle = (marker: Marker, label: string, top: number, height: number, clip: string) => (
    <button
      type="button"
      title={`${label}: ${(marker === 'first' ? indent.first : marker === 'left' ? indent.left : indent.right).toFixed(2)} cm`}
      aria-label={label}
      className="absolute w-3 -translate-x-1/2 cursor-ew-resize touch-none bg-blue-500 focus-visible:bg-blue-800"
      style={{ left: box.padLeft + positionOf(marker) * CM, top, height, clipPath: clip }}
      onPointerDown={(e) => {
        e.preventDefault(); // seleksi di editor tidak hilang
        const blocks = targets();
        if (!blocks.length) return;
        const button = e.currentTarget;
        const originX = e.clientX;
        const origin = positionOf(marker);
        const start = readIndent(blocks[0]);
        button.setPointerCapture(e.pointerId);
        button.onpointermove = (move) => apply(blocks, marker, origin + (move.clientX - originX) / CM, start);
        button.onlostpointercapture = () => { button.onpointermove = null; };
      }}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowLeft' ? -0.25 : e.key === 'ArrowRight' ? 0.25 : 0;
        if (!step) return;
        e.preventDefault();
        const blocks = targets();
        if (blocks.length) apply(blocks, marker, positionOf(marker) + step, readIndent(blocks[0]));
      }}
    />
  );

  /** Geser area abu-abu untuk mengubah margin halaman, seperti di Google Docs. */
  const marginArea = (side: 'left' | 'right') => (
    <div
      title={side === 'left' ? 'Margin kiri' : 'Margin kanan'}
      className="absolute top-1 h-4 cursor-ew-resize touch-none bg-slate-200"
      style={side === 'left' ? { left: 0, width: box.padLeft } : { right: 0, width: box.padRight }}
      onPointerDown={(e) => {
        e.preventDefault();
        const root = editorRef.current;
        if (!root) return;
        const area = e.currentTarget;
        const originX = e.clientX;
        const style = getComputedStyle(root);
        const prop = side === 'left' ? 'paddingLeft' : 'paddingRight';
        const origin = parseFloat(style[prop]);
        const other = parseFloat(side === 'left' ? style.paddingRight : style.paddingLeft);
        area.setPointerCapture(e.pointerId);
        area.onpointermove = (move) => {
          const delta = (move.clientX - originX) * (side === 'left' ? 1 : -1);
          const px = snap((origin + delta) / CM) * CM;
          root.style[prop] = `${Math.min(Math.max(px, 0), root.clientWidth - other - 4 * CM)}px`;
        };
        area.onlostpointercapture = () => { area.onpointermove = null; };
      }}
    />
  );

  const first = -Math.floor(box.padLeft / CM);
  const last = Math.floor((box.width - box.padLeft) / CM);
  const ticks = [];
  for (let q = first * 4; q <= last * 4; q++) {
    const x = box.padLeft + (q / 4) * CM;
    ticks.push(
      q % 4 === 0 && q !== 0 ? (
        <span key={q} className="absolute top-1.5 -translate-x-1/2 text-[10px] leading-3 text-slate-600" style={{ left: x }}>{Math.abs(q / 4)}</span>
      ) : (
        <span key={q} className="absolute w-px bg-slate-400" style={{ left: x, top: q % 2 === 0 ? 9 : 11, height: q % 2 === 0 ? 6 : 2 }} />
      ),
    );
  }

  return (
    <div className="relative h-7 select-none overflow-hidden" style={{ marginLeft: box.offset, width: box.width || '100%' }}>
      <div className="absolute inset-x-0 top-1 h-4 bg-white" />
      {marginArea('left')}
      {marginArea('right')}
      <div className="pointer-events-none absolute inset-0">{ticks}</div>
      {handle('first', 'Indentasi baris pertama', 2, 5, 'none')}
      {handle('left', 'Indentasi kiri', 8, 8, 'polygon(0 0,100% 0,50% 100%)')}
      {handle('right', 'Indentasi kanan', 8, 8, 'polygon(0 0,100% 0,50% 100%)')}
    </div>
  );
};
