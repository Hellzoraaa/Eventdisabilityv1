/**
 * Urutan kosakata isyarat berdasarkan nomor di awal judul (mis. "1. Al-Fatihah" ... "114. An-Nas").
 * - Judul berawalan angka diurutkan naik: 1, 2, 3, ... 114 (angka dibaca sebagai bilangan, jadi 2 sebelum 10).
 * - Judul tanpa angka tetap di bawah, dengan urutan aslinya dari server (sort stabil).
 * Contoh judul yang dikenali: "1. Al-Fatihah", "001 Al-Fatihah", "1 - Al-Fatihah", "(1) Al-Fatihah", "No. 1 Al-Fatihah".
 */
export const kosakataNomor = (kata: string): number | null => {
  const m = String(kata ?? '').trim().match(/^(?:no\.?\s*|surah\s*|surat\s*)?[(\[]?\s*(\d{1,3})(?!\d)/i);
  return m ? Number(m[1]) : null;
};

export const sortKosakataByNomor = <T extends { kata: string }>(list: T[]): T[] =>
  list
    .map((item, index) => ({ item, index, nomor: kosakataNomor(item.kata) }))
    .sort((a, b) => {
      if (a.nomor !== null && b.nomor !== null) return a.nomor - b.nomor || a.index - b.index;
      if (a.nomor !== null) return -1;
      if (b.nomor !== null) return 1;
      return a.index - b.index;
    })
    .map(x => x.item);
