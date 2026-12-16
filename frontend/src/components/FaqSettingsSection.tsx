import React from 'react';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from 'lucide-react';

import type { FaqItem } from '../types.ts';
import { DEFAULT_FAQ_ITEMS } from '../utils/faq.ts';

const ICON_OPTIONS = [
  { value: 'help', label: 'Tanda tanya' },
  { value: 'volunteer_activism', label: 'Hati' },
  { value: 'sign_language', label: 'Jempol' },
  { value: 'domain_add', label: 'Koper' },
];

const inputClass =
  'w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20';
const iconButtonClass =
  'rounded-lg border border-gray-200 p-2 text-gray-600 hover:bg-gray-50 disabled:opacity-40';

interface Props {
  items: FaqItem[];
  onChange: (items: FaqItem[]) => void;
}

export const FaqSettingsSection: React.FC<Props> = ({ items, onChange }) => {
  const update = (index: number, patch: Partial<FaqItem>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  const move = (index: number, step: -1 | 1) => {
    const next = [...items];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    onChange(next);
  };

  const add = () =>
    onChange([...items, { id: `faq-${Date.now()}`, icon: 'help', question: '', answer: '' }]);

  const field = (
    index: number,
    key: 'question' | 'answer' | 'questionEn' | 'answerEn',
    label: string,
    multiline = false,
  ) => (
    <label className="block text-xs font-bold text-gray-700">
      {label}
      {multiline ? (
        <textarea
          rows={3}
          maxLength={2000}
          value={items[index][key] || ''}
          onChange={(e) => update(index, { [key]: e.target.value })}
          className={`${inputClass} mt-1 font-normal`}
        />
      ) : (
        <input
          type="text"
          maxLength={300}
          value={items[index][key] || ''}
          onChange={(e) => update(index, { [key]: e.target.value })}
          className={`${inputClass} mt-1 font-normal`}
        />
      )}
    </label>
  );

  return (
    <section className="rounded-2xl border border-gray-200 bg-white shadow-sm xl:col-span-2">
      <div className="border-b border-gray-100 px-5 py-4">
        <h2 className="font-bold text-gray-800">FAQ (Pertanyaan Populer)</h2>
        <p className="text-xs text-gray-500">
          Tanya jawab di halaman depan. Perubahan berlaku setelah disimpan. Jika semua
          dihapus, bagian FAQ disembunyikan.
        </p>
      </div>

      <div className="space-y-4 p-5">
        {items.map((item, index) => (
          <div key={item.id} className="space-y-3 rounded-xl border border-gray-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-gray-800">Pertanyaan {index + 1}</p>
              <div className="flex gap-1.5">
                <button type="button" className={iconButtonClass} disabled={index === 0}
                  onClick={() => move(index, -1)} aria-label="Naikkan urutan">
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button type="button" className={iconButtonClass} disabled={index === items.length - 1}
                  onClick={() => move(index, 1)} aria-label="Turunkan urutan">
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button type="button" className={`${iconButtonClass} text-red-600`}
                  onClick={() => onChange(items.filter((_, i) => i !== index))} aria-label="Hapus pertanyaan">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {field(index, 'question', 'Pertanyaan')}
            {field(index, 'answer', 'Jawaban', true)}

            <details>
              <summary className="cursor-pointer text-xs font-semibold text-gray-600">
                Versi bahasa Inggris (opsional)
              </summary>
              <div className="mt-3 space-y-3">
                {field(index, 'questionEn', 'Question')}
                {field(index, 'answerEn', 'Answer', true)}
              </div>
            </details>

            <div className="flex flex-wrap items-center gap-4 text-xs text-gray-700">
              <label className="flex items-center gap-2 font-bold">
                Ikon
                <select value={item.icon} onChange={(e) => update(index, { icon: e.target.value })}
                  className="rounded-lg border border-gray-200 px-3 py-2 font-normal">
                  {ICON_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!!item.showMitraLink}
                  onChange={(e) => update(index, { showMitraLink: e.target.checked })} />
                Tampilkan tautan “Daftar Menjadi Mitra”
              </label>
            </div>
          </div>
        ))}

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={add} disabled={items.length >= 20}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">
            <Plus className="h-4 w-4" /> Tambah Pertanyaan
          </button>
          <button type="button" onClick={() => onChange(DEFAULT_FAQ_ITEMS.map((item) => ({ ...item })))}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            <RotateCcw className="h-4 w-4" /> Kembalikan FAQ Bawaan
          </button>
        </div>
      </div>
    </section>
  );
};
