import React, { useEffect, useState } from 'react';
import { Icon } from './Icon.tsx';
import { goHome, leaveEventPage } from './EventDetailPage.tsx';

// ---------------------------------------------------------------------------
// Halaman evaluasi mandiri untuk peserta, dibuka melalui tautan dari dashboard.
//   #evaluasi/kegiatan  |  #evaluasi/narasumber
// Alur: isi email -> sistem mengecek event yang diikuti -> pilih event -> isi survei (skala 1-5 + saran/kritik).
// Setiap peserta hanya dapat mengisi satu kali per event untuk tiap jenis evaluasi.
// ---------------------------------------------------------------------------

export type EvaluasiJenis = 'kegiatan' | 'narasumber';
export type EvaluasiRoute = { jenis: EvaluasiJenis };

export function parseEvaluasiRoute(hash: string): EvaluasiRoute | null {
  const match = hash.match(/^#evaluasi\/(kegiatan|narasumber)\/?$/);
  return match ? { jenis: match[1] as EvaluasiJenis } : null;
}

interface EvalEvent { eventId: string; namaKegiatan: string; sudahMengisi: boolean }
interface EvalQuestion { id: string; teks: string }

interface Props {
  jenis: EvaluasiJenis;
  appSettings?: { logo?: string; applicationName?: string; institutionSubtitle?: string; topbarColor?: string };
}

const LABEL: Record<EvaluasiJenis, string> = { kegiatan: 'Evaluasi Kegiatan', narasumber: 'Evaluasi Narasumber' };
const SKALA = [
  { nilai: 1, teks: 'Sangat tidak setuju' },
  { nilai: 2, teks: 'Tidak setuju' },
  { nilai: 3, teks: 'Netral' },
  { nilai: 4, teks: 'Setuju' },
  { nilai: 5, teks: 'Sangat setuju' },
];
const MAX_SARAN = 2000;

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Terjadi kesalahan. Silakan coba lagi.');
  return data as T;
}

export const EvaluasiPage: React.FC<Props> = ({ jenis, appSettings }) => {
  const [step, setStep] = useState<'email' | 'events' | 'form' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [events, setEvents] = useState<EvalEvent[]>([]);
  const [questions, setQuestions] = useState<EvalQuestion[]>([]);
  const [activeEvent, setActiveEvent] = useState<EvalEvent | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [saran, setSaran] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const label = LABEL[jenis];
  const darkBar = !!appSettings?.topbarColor && appSettings.topbarColor !== '#ffffff';

  // Pindah antara evaluasi kegiatan <-> narasumber dari menu: mulai dari awal.
  useEffect(() => {
    setStep('email'); setEvents([]); setQuestions([]); setActiveEvent(null); setAnswers({}); setSaran(''); setError('');
    window.scrollTo(0, 0);
  }, [jenis]);

  const checkEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const data = await postJson<{ events: EvalEvent[]; pertanyaan: EvalQuestion[] }>('/api/evaluasi/lookup', { jenis, email });
      if (!data.events.length) {
        setError('Email ini belum terdaftar di event/pelatihan mana pun. Pastikan email sama dengan yang Anda gunakan saat mendaftar.');
        return;
      }
      setEvents(data.events); setQuestions(data.pertanyaan); setStep('events');
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal memeriksa email.'); }
    finally { setBusy(false); }
  };

  const chooseEvent = (ev: EvalEvent) => { setActiveEvent(ev); setAnswers({}); setSaran(''); setError(''); setStep('form'); window.scrollTo(0, 0); };

  const answered = questions.filter(q => answers[q.id]).length;
  const complete = questions.length > 0 && answered === questions.length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent) return;
    if (!complete) { setError('Mohon jawab semua pertanyaan (pilih skala 1 sampai 5).'); return; }
    setBusy(true); setError('');
    try {
      await postJson('/api/evaluasi/submit', { jenis, email, eventId: activeEvent.eventId, jawaban: answers, saran });
      setEvents(prev => prev.map(x => x.eventId === activeEvent.eventId ? { ...x, sudahMengisi: true } : x));
      setStep('done'); window.scrollTo(0, 0);
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal mengirim evaluasi.'); }
    finally { setBusy(false); }
  };

  const inputCls = 'w-full px-4 py-3 border border-slate-200 rounded-xl text-[14px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600';
  const primaryBtn = 'inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[14px] font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
  const errorBox = error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-[13px] text-rose-800">{error}</div>;

  const topBar = (
    <nav className="sticky top-0 z-40 w-full border-b shadow-2xs" style={{ backgroundColor: appSettings?.topbarColor || '#ffffff', borderColor: darkBar ? 'rgba(255,255,255,0.15)' : '#f1f5f9', color: darkBar ? '#ffffff' : '#1e293b' }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between">
        <button type="button" onClick={goHome} className="flex items-center gap-3 text-left cursor-pointer" aria-label="Ke beranda">
          {appSettings?.logo
            ? <img src={appSettings.logo} alt={appSettings.applicationName || 'Logo Aplikasi'} className="w-10 h-10 object-contain" />
            : <Icon name="menu_book" className="text-4xl text-teal-700" />}
          <span className="flex flex-col">
            <span className={`font-bold text-[16px] sm:text-[19px] tracking-tight leading-tight ${darkBar ? 'text-white' : 'text-slate-900'}`}>{appSettings?.applicationName || "Event for Disability to Qur'an"}</span>
            <span className={`text-[11px] font-medium hidden sm:inline ${darkBar ? 'text-white/80' : 'text-slate-500'}`}>{appSettings?.institutionSubtitle || 'Platform Pelatihan & Pemberdayaan Sahabat Disabilitas'}</span>
          </span>
        </button>
        <button type="button" onClick={leaveEventPage} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${darkBar ? 'text-white hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'}`}>
          <Icon name="arrow_back" className="text-[20px]" /><span>Kembali</span>
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen w-full bg-slate-50">
      {topBar}
      <main className="max-w-2xl mx-auto px-4 py-10 sm:py-14">
        <div className="text-center mb-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 text-emerald-800 px-3 py-1 text-[12px] font-bold"><Icon name="star" className="text-[16px]" />{label}</span>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-3">{label}</h1>
        </div>

        {step === 'email' && (
          <form onSubmit={checkEmail} className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-5 shadow-sm">
            <p className="text-[14px] text-slate-600">Masukkan email yang Anda gunakan saat mendaftar di event/pelatihan. Sistem akan memeriksa event apa saja yang Anda ikuti.</p>
            <div>
              <label htmlFor="eval-email" className="block text-[13px] font-semibold text-slate-800 mb-1.5">Email Peserta *</label>
              <input id="eval-email" type="email" required autoComplete="email" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} placeholder="nama@email.com" className={inputCls} />
            </div>
            {errorBox}
            <button type="submit" disabled={busy || !email.trim()} className={`${primaryBtn} w-full`}>{busy ? 'Memeriksa email…' : 'Periksa Email'}</button>
          </form>
        )}

        {step === 'events' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-slate-500">Email terverifikasi</p>
                  <p className="text-[14px] font-bold text-slate-900 truncate">{email.trim().toLowerCase()}</p>
                </div>
                <button type="button" onClick={() => { setStep('email'); setEvents([]); setError(''); }} className="text-[13px] font-semibold text-emerald-700 hover:underline cursor-pointer shrink-0">Ganti email</button>
              </div>
              <p className="text-[13px] text-slate-600 mt-3">{events.length === 1 ? `Anda terdaftar di 1 event. Pilih event untuk mengisi ${label}.` : `Anda terdaftar di ${events.length} event. Pilih event yang ingin dievaluasi.`}</p>
            </div>
            {errorBox}
            {questions.length === 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-[13px] text-amber-900">Pertanyaan {label} belum tersedia.</div>}
            <ul className="space-y-3">
              {events.map(ev => {
                const unavailable = ev.sudahMengisi || questions.length === 0;
                return (
                  <li key={ev.eventId}>
                    <button type="button" disabled={unavailable} onClick={() => chooseEvent(ev)}
                      className={`w-full text-left bg-white rounded-2xl border p-5 flex items-center justify-between gap-4 transition-colors ${unavailable ? 'border-slate-200 opacity-70 cursor-not-allowed' : 'border-slate-200 hover:border-emerald-600 hover:bg-emerald-50/40 cursor-pointer'}`}>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-bold text-slate-900">{ev.namaKegiatan}</span>
                        <span className="block text-[12px] text-slate-500 mt-1">{ev.sudahMengisi ? `${label} sudah diisi` : `${questions.length} pertanyaan`}</span>
                      </span>
                      {ev.sudahMengisi ? <Icon name="check_circle" className="text-[24px] text-emerald-600 shrink-0" /> : !unavailable && <Icon name="arrow_forward" className="text-[22px] text-emerald-700 shrink-0" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {step === 'form' && activeEvent && (
          <form onSubmit={submit} className="space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <p className="text-[12px] font-semibold text-slate-500">{label} untuk event</p>
              <p className="text-[16px] font-bold text-slate-900">{activeEvent.namaKegiatan}</p>
              <p className="text-[12px] text-slate-500 mt-1">{answered} dari {questions.length} pertanyaan terjawab</p>
              <p className="text-[12px] text-slate-600 mt-3 rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                Skala penilaian: <b>1</b> = Sangat tidak setuju, <b>2</b> = Tidak setuju, <b>3</b> = Netral, <b>4</b> = Setuju, <b>5</b> = Sangat setuju.
              </p>
            </div>

            {questions.map((q, idx) => (
              <fieldset key={q.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <legend className="sr-only">Pertanyaan {idx + 1}</legend>
                <p className="flex gap-1.5 text-[14px] font-semibold text-slate-900"><span className="text-emerald-700 shrink-0">{idx + 1}.</span><span className="min-w-0">{q.teks}</span></p>
                <div className="mt-3 grid grid-cols-5 gap-2" role="radiogroup" aria-label={`Penilaian pertanyaan ${idx + 1}`}>
                  {SKALA.map(s => {
                    const checked = answers[q.id] === s.nilai;
                    return (
                      <label key={s.nilai} title={s.teks} className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2.5 text-center cursor-pointer transition-colors ${checked ? 'border-emerald-600 bg-emerald-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                        <input type="radio" name={`eval-${q.id}`} value={s.nilai} checked={checked} onChange={() => { setAnswers(prev => ({ ...prev, [q.id]: s.nilai })); setError(''); }} className="accent-emerald-700" aria-label={`${s.nilai} - ${s.teks}`} />
                        <span className="text-[15px] font-bold text-slate-800">{s.nilai}</span>
                        <span className="text-[10px] leading-tight text-slate-500 hidden sm:block">{s.teks}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <label htmlFor="eval-saran" className="block text-[14px] font-semibold text-slate-900">Saran dan Kritik <span className="font-normal text-slate-500">(opsional)</span></label>
              <textarea id="eval-saran" value={saran} maxLength={MAX_SARAN} rows={5} onChange={e => setSaran(e.target.value)} placeholder={jenis === 'kegiatan' ? 'Tuliskan saran dan kritik Anda untuk kegiatan ini…' : 'Tuliskan saran dan kritik Anda untuk narasumber…'} className={`${inputCls} mt-2`} />
              <p className="text-[11px] text-slate-500 mt-1 text-right">{saran.length}/{MAX_SARAN}</p>
            </div>

            {errorBox}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
              <button type="button" disabled={busy} onClick={() => { if (answered === 0 && !saran || window.confirm('Keluar dari evaluasi? Jawaban Anda belum tersimpan.')) { setStep('events'); setActiveEvent(null); setAnswers({}); setSaran(''); setError(''); } }} className="px-5 py-3 rounded-xl text-[14px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">Batal</button>
              <button type="submit" disabled={busy || !complete} className={primaryBtn}>{busy ? 'Mengirim…' : `Kirim ${label}`}</button>
            </div>
          </form>
        )}

        {step === 'done' && activeEvent && (
          <div className="bg-white rounded-2xl border border-emerald-200 p-6 sm:p-8 text-center space-y-4 shadow-sm">
            <Icon name="check_circle" className="text-[56px] text-emerald-600" />
            <h2 className="text-xl font-bold text-slate-900">Terima kasih!</h2>
            <p className="text-[13px] text-slate-600">{label} untuk <b>{activeEvent.namaKegiatan}</b> berhasil dikirim.</p>
            <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
              {events.some(x => !x.sudahMengisi) && <button type="button" onClick={() => { setStep('events'); setActiveEvent(null); }} className={primaryBtn}>Isi Event Lain</button>}
              <button type="button" onClick={goHome} className="px-5 py-3 rounded-xl border border-slate-200 text-[14px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">Ke Beranda</button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
