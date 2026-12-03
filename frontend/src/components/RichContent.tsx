import React, { useEffect, useMemo } from 'react';
import { loadArticleFonts } from '../utils/articleFonts.ts';
import { renderRichHtml } from '../utils/richText.ts';

/**
 * Menampilkan teks soal / pilihan jawaban hasil editor (HTML yang sudah dibersihkan).
 * Juga memuat font hasil unggah agar tampil sama seperti di editor, termasuk di halaman test peserta.
 */
export const RichContent: React.FC<{ html: string; className?: string }> = ({ html, className = '' }) => {
  useEffect(() => { loadArticleFonts(); }, []);
  const safe = useMemo(() => renderRichHtml(html), [html]);
  return <div className={`rich-content [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_td]:border [&_td]:border-slate-400 [&_td]:p-2 [&_th]:border [&_th]:border-slate-400 [&_th]:bg-slate-100 [&_th]:p-2 ${className}`} dangerouslySetInnerHTML={{ __html: safe }} />;
};
