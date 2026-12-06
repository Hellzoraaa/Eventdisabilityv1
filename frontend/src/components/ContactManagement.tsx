import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Inbox, Mail, MessageCircle, Phone, RefreshCw, Search, Trash2, X, Accessibility } from 'lucide-react';

type ContactStatus = 'baru' | 'diproses' | 'selesai';

type ContactMessage = {
  id: string;
  ticketId: string;
  name: string;
  email: string;
  phone: string;
  senderRole: 'peserta' | 'pendamping' | 'mitra' | 'umum';
  disabilityType: string;
  topic: string;
  message: string;
  needsAccessibleFormat: boolean;
  status: ContactStatus;
  adminNote: string;
  handledBy: string;
  createdAt: string;
  updatedAt: string;
};

type Feedback = { type: 'success' | 'error'; text: string } | null;

const API_BASE = (import.meta as any).env?.VITE_API_URL || '';
const API = `${API_BASE}/api`;

const STATUS_LABEL: Record<ContactStatus, string> = {
  baru: 'Baru',
  diproses: 'Diproses',
  selesai: 'Selesai',
};

const STATUS_STYLE: Record<ContactStatus, string> = {
  baru: 'bg-amber-100 text-amber-800',
  diproses: 'bg-sky-100 text-sky-800',
  selesai: 'bg-emerald-100 text-emerald-800',
};

const ROLE_LABEL: Record<string, string> = {
  peserta: 'Peserta',
  pendamping: 'Pendamping',
  mitra: 'Mitra',
  umum: 'Umum',
};

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

function toWaNumber(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  return digits;
}

export const ContactManagement: React.FC = () => {
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [summary, setSummary] = useState<Record<ContactStatus, number>>({ baru: 0, diproses: 0, selesai: 0 });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [statusFilter, setStatusFilter] = useState<'semua' | ContactStatus>('semua');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${API}${path}`, {
      ...init,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Permintaan gagal (${response.status})`);
    return data;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await request('/admin/contact-messages');
      setMessages(data.messages || []);
      setSummary({ baru: 0, diproses: 0, selesai: 0, ...(data.summary || {}) });
    } catch (error) {
      setFeedback({ type: 'error', text: error instanceof Error ? error.message : 'Gagal memuat pesan.' });
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  const selected = useMemo(() => messages.find((m) => m.id === selectedId) || null, [messages, selectedId]);

  useEffect(() => { setNoteDraft(selected?.adminNote || ''); }, [selected?.id]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return messages.filter((m) => {
      if (statusFilter !== 'semua' && m.status !== statusFilter) return false;
      if (!q) return true;
      return [m.ticketId, m.name, m.email, m.topic, m.message].some((v) => v.toLowerCase().includes(q));
    });
  }, [messages, statusFilter, query]);

  const applyUpdate = (updated: ContactMessage) => {
    setMessages((prev) => {
      const next = prev.map((m) => (m.id === updated.id ? updated : m));
      const counts: Record<ContactStatus, number> = { baru: 0, diproses: 0, selesai: 0 };
      next.forEach((m) => { counts[m.status] += 1; });
      setSummary(counts);
      return next;
    });
  };

  const patch = async (id: string, body: Partial<Pick<ContactMessage, 'status' | 'adminNote'>>, okText: string) => {
    setSaving(true);
    try {
      const data = await request(`/admin/contact-messages/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      applyUpdate(data.message);
      setFeedback({ type: 'success', text: okText });
    } catch (error) {
      setFeedback({ type: 'error', text: error instanceof Error ? error.message : 'Gagal menyimpan perubahan.' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (m: ContactMessage) => {
    if (!window.confirm(`Hapus pesan tiket ${m.ticketId} dari ${m.name}? Tindakan ini tidak dapat dibatalkan.`)) return;
    try {
      await request(`/admin/contact-messages/${m.id}`, { method: 'DELETE' });
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
      setSummary((prev) => ({ ...prev, [m.status]: Math.max(0, prev[m.status] - 1) }));
      setSelectedId(null);
      setFeedback({ type: 'success', text: `Pesan tiket ${m.ticketId} dihapus.` });
    } catch (error) {
      setFeedback({ type: 'error', text: error instanceof Error ? error.message : 'Gagal menghapus pesan.' });
    }
  };

  const openMessage = (m: ContactMessage) => {
    setSelectedId(m.id);
    // Membuka pesan baru otomatis menandainya sebagai "Diproses".
    if (m.status === 'baru') patch(m.id, { status: 'diproses' }, `Tiket ${m.ticketId} ditandai Diproses.`);
  };

  const cards: { key: 'semua' | ContactStatus; label: string; value: number; tone: string }[] = [
    { key: 'semua', label: 'Semua Pesan', value: messages.length, tone: 'text-slate-900' },
    { key: 'baru', label: 'Baru', value: summary.baru, tone: 'text-amber-700' },
    { key: 'diproses', label: 'Diproses', value: summary.diproses, tone: 'text-sky-700' },
    { key: 'selesai', label: 'Selesai', value: summary.selesai, tone: 'text-emerald-700' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <Inbox size={22} className="text-[#006316]" /> Kontak & Bantuan
          </h2>
          <p className="text-sm text-slate-500">Pesan yang masuk dari formulir “Hubungi Kami” di halaman depan.</p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Muat Ulang
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm ${
            feedback.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" aria-label="Tutup pemberitahuan" onClick={() => setFeedback(null)}><X size={16} /></button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setStatusFilter(c.key)}
            className={`rounded-xl border bg-white p-4 text-left transition hover:shadow-sm ${
              statusFilter === c.key ? 'border-[#006316] ring-2 ring-[#006316]/15' : 'border-slate-200'
            }`}
          >
            <div className="text-xs font-semibold text-slate-500">{c.label}</div>
            <div className={`mt-1 text-2xl font-extrabold ${c.tone}`}>{c.value}</div>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Daftar pesan */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 p-3">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari tiket, nama, email, subjek..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-[#006316] focus:outline-none focus:ring-2 focus:ring-[#006316]/20"
              />
            </div>
          </div>
          <ul className="max-h-[65vh] divide-y divide-slate-100 overflow-y-auto">
            {loading && <li className="p-6 text-center text-sm text-slate-500">Memuat pesan...</li>}
            {!loading && filtered.length === 0 && (
              <li className="p-6 text-center text-sm text-slate-500">Belum ada pesan yang cocok.</li>
            )}
            {filtered.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => openMessage(m)}
                  className={`w-full p-3 text-left transition hover:bg-slate-50 ${selectedId === m.id ? 'bg-emerald-50/60' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold text-slate-900">{m.name}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[m.status]}`}>
                      {STATUS_LABEL[m.status]}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[13px] font-medium text-slate-700">{m.topic}</div>
                  <div className="mt-0.5 flex items-center justify-between text-[11.5px] text-slate-500">
                    <span>#{m.ticketId} • {ROLE_LABEL[m.senderRole] || 'Umum'}</span>
                    <span>{formatDate(m.createdAt)}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Detail pesan */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5">
          {!selected ? (
            <div className="flex h-full min-h-[200px] items-center justify-center text-sm text-slate-500">
              Pilih satu pesan di sebelah kiri untuk melihat detailnya.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold tracking-wider text-[#006316]">TIKET #{selected.ticketId}</div>
                  <h3 className="text-lg font-bold text-slate-900">{selected.topic}</h3>
                  <div className="text-xs text-slate-500">Diterima {formatDate(selected.createdAt)}</div>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[selected.status]}`}>
                  {STATUS_LABEL[selected.status]}
                </span>
              </div>

              <div className="grid gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
                <div><span className="text-slate-500">Nama:</span> <strong>{selected.name}</strong></div>
                <div><span className="text-slate-500">Peran:</span> {ROLE_LABEL[selected.senderRole] || 'Umum'}</div>
                <div className="flex items-center gap-1.5 break-all"><Mail size={14} className="shrink-0 text-slate-400" />{selected.email}</div>
                <div className="flex items-center gap-1.5"><Phone size={14} className="shrink-0 text-slate-400" />{selected.phone || '-'}</div>
                <div><span className="text-slate-500">Ragam disabilitas:</span> {selected.disabilityType || '-'}</div>
                {selected.needsAccessibleFormat && (
                  <div className="flex items-center gap-1.5 font-semibold text-[#006316]">
                    <Accessibility size={14} /> Membutuhkan balasan format aksesibel
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1 text-xs font-semibold text-slate-500">Pesan</div>
                <p className="whitespace-pre-wrap rounded-lg border border-slate-200 p-3 text-sm leading-relaxed text-slate-800">
                  {selected.message}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href={`mailto:${selected.email}?subject=${encodeURIComponent(`Re: ${selected.topic} [#${selected.ticketId}]`)}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-200"
                >
                  <Mail size={15} /> Balas via Email
                </a>
                {toWaNumber(selected.phone) && (
                  <a
                    href={`https://wa.me/${toWaNumber(selected.phone)}?text=${encodeURIComponent(`Halo ${selected.name}, kami dari Tim Disability Event menanggapi tiket #${selected.ticketId} (${selected.topic}).`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#006316] px-3 py-2 text-sm font-semibold text-white hover:bg-[#004d11]"
                  >
                    <MessageCircle size={15} /> Balas via WhatsApp
                  </a>
                )}
              </div>

              <div>
                <label htmlFor="contact-admin-note" className="mb-1 block text-xs font-semibold text-slate-500">
                  Catatan penanganan (hanya terlihat admin)
                </label>
                <textarea
                  id="contact-admin-note"
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-sm focus:border-[#006316] focus:outline-none focus:ring-2 focus:ring-[#006316]/20"
                  placeholder="Contoh: sudah dihubungi via WhatsApp, menunggu dokumen dari peserta."
                />
                {selected.handledBy && (
                  <div className="mt-1 text-[11.5px] text-slate-500">
                    Terakhir ditangani oleh {selected.handledBy} • {formatDate(selected.updatedAt)}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving || noteDraft === selected.adminNote}
                    onClick={() => patch(selected.id, { adminNote: noteDraft }, 'Catatan disimpan.')}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Simpan Catatan
                  </button>
                  {selected.status !== 'diproses' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => patch(selected.id, { status: 'diproses' }, `Tiket ${selected.ticketId} ditandai Diproses.`)}
                      className="rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      Tandai Diproses
                    </button>
                  )}
                  {selected.status !== 'selesai' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => patch(selected.id, { status: 'selesai' }, `Tiket ${selected.ticketId} ditandai Selesai.`)}
                      className="rounded-lg bg-[#006316] px-3 py-2 text-sm font-semibold text-white hover:bg-[#004d11] disabled:opacity-50"
                    >
                      Tandai Selesai
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => remove(selected)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                >
                  <Trash2 size={15} /> Hapus
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ContactManagement;
