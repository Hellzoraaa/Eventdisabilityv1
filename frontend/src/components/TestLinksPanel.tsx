import React from 'react';
import { Icon } from './Icon.tsx';

type TestLink = { label: string; href: string; description: string };

const getTestLinks = (): TestLink[] => {
  const base = `${window.location.origin}${window.location.pathname}`;
  return [
    {
      label: 'Link Pretest',
      href: `${base}#test/pretest`,
      description: 'Peserta mengisi pretest sebelum mengikuti pelatihan.',
    },
    {
      label: 'Link Posttest',
      href: `${base}#test/postest`,
      description: 'Peserta mengisi posttest setelah mengikuti pelatihan.',
    },
    {
      label: 'Link Evaluasi Kegiatan',
      href: `${base}#evaluasi/kegiatan`,
      description: 'Peserta menilai kegiatan (skala 1-5) dan memberi saran/kritik.',
    },
    {
      label: 'Link Evaluasi Narasumber',
      href: `${base}#evaluasi/narasumber`,
      description: 'Peserta menilai narasumber (skala 1-5) dan memberi saran/kritik.',
    },
  ];
};

export const TestLinksPanel: React.FC = () => {
  const links = getTestLinks();

  const copyLink = async (href: string) => {
    try {
      await navigator.clipboard.writeText(href);
      window.alert('Link berhasil disalin.');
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
          Bagikan tautan ini kepada peserta. Peserta masuk menggunakan email yang terdaftar pada event.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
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
