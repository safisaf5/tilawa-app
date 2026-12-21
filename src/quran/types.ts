/** Shapes of assets/quran/*.json. `g` is the global index of an SDK word (ref-v2 order, 0-based). */

export type Surah = {
  n: number;
  nameAr: string;
  nameEn: string;
  ayahs: number;
  /** The page of āyah 1. */
  startPage: number;
  revelation: "meccan" | "medinan";
};

/** `words[word - 1]` is the display text of SDK word `word` (1-based); its `g` is `g0 + word - 1`. */
export type Ayah = { s: number; a: number; page: number; juz: number; g0: number; words: string[] };

export type QuranData = { surahs: Surah[]; ayahs: Ayah[]; juzStartPage: number[] };

/** A token ≥ 0 is a word's `g`. A token < 0 is the āyah-end marker of the āyah whose last word is `~token`. */
export type Line =
  | { kind: "surah"; surah: number }
  | { kind: "basmala" }
  | { kind: "text"; centered?: true; tokens: number[] };

export type LayoutData = { pages: { lines: Line[] }[] };
