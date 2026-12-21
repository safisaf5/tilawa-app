import type { WordRef } from "@tilawa/core";
import type { Ayah, LayoutData, QuranData } from "./types";

export type { Ayah, Line, LayoutData, QuranData, Surah } from "./types";

/** Largest i with key(i) <= x, over a sorted array; -1 when x is before the first. */
function floorIndex(n: number, key: (i: number) => number, x: number): number {
  let lo = 0;
  let hi = n - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (key(mid) <= x) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export const arabicDigits = (n: number) => String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]);

/** A layout token's `g`, word or marker. */
export const tokenG = (token: number) => (token < 0 ? ~token : token);

export type Quran = ReturnType<typeof indexQuran>;

/** Lookups between SDK word positions, global word indexes, āyāt and pages. Pages are 1-based like the Mushaf. */
export function indexQuran(data: QuranData, layout: LayoutData) {
  const { surahs, ayahs } = data;
  const surahFirstAyah: number[] = [];
  ayahs.forEach((a, i) => {
    if (a.a === 1) surahFirstAyah[a.s] = i;
  });
  const pageCount = layout.pages.length;
  const pageWords = layout.pages.map((p) => p.lines.flatMap((l) => (l.kind === "text" ? l.tokens.filter((t) => t >= 0) : [])));
  const pageFirstG = pageWords.map((w) => w[0]);
  const last = ayahs[ayahs.length - 1];
  const wordCount = last.g0 + last.words.length;

  const ayahIndexOfG = (g: number) => floorIndex(ayahs.length, (i) => ayahs[i].g0, g);
  const ayahOfG = (g: number): Ayah => ayahs[ayahIndexOfG(g)];
  const ayahAt = (surah: number, ayah: number): Ayah | undefined => {
    const a = ayahs[(surahFirstAyah[surah] ?? Number.NaN) + ayah - 1];
    return a?.s === surah && a.a === ayah ? a : undefined;
  };

  return {
    surahs,
    ayahs,
    layout,
    pageCount,
    wordCount,
    juzStartPage: data.juzStartPage,
    ayahAt,
    ayahOfG,
    /** Display text of a word. */
    wordText: (g: number) => {
      const a = ayahOfG(g);
      return a.words[g - a.g0];
    },
    /** The āyah-end rosette: U+06DD and the āyah number, which the Mushaf font draws as one glyph. */
    markerText: (g: number) => `۝${arabicDigits(ayahOfG(g).a)}`,
    /** SDK word position (1-based `word`) of `g`. */
    refOf(g: number): WordRef | null {
      if (g < 0 || g >= wordCount) return null;
      const a = ayahOfG(g);
      return { surah: a.s, ayah: a.a, word: g - a.g0 + 1 };
    },
    /** `g` of an SDK word position, or null when it isn't in the data. */
    gOf(ref: WordRef): number | null {
      const a = ayahAt(ref.surah, ref.ayah);
      if (!a || ref.word < 1 || ref.word > a.words.length) return null;
      return a.g0 + ref.word - 1;
    },
    /** First and last word `g` laid out on a page. */
    pageRange: (page: number): [number, number] => {
      const w = pageWords[page - 1];
      return [w[0], w[w.length - 1]];
    },
    pageOfG: (g: number) => Math.max(1, floorIndex(pageCount, (p) => pageFirstG[p], g) + 1),
    /** Where reciting from this page starts: the first āyah that begins on it, else the one running through it. */
    firstAyahOnPage(page: number): Ayah {
      const words = pageWords[page - 1];
      return ayahOfG(words.find((g) => ayahOfG(g).g0 === g) ?? words[0]);
    },
    juzOfPage: (page: number) => ayahOfG(pageFirstG[page - 1]).juz,
    surahOfPage: (page: number) => surahs[ayahOfG(pageFirstG[page - 1]).s - 1],
    /** The last `g` of an āyah. */
    ayahEndG: (a: Ayah) => a.g0 + a.words.length - 1,
  };
}
