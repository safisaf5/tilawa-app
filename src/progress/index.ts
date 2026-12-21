/** Reading and recitation progress, bookmarks and memorization results, all in the local sqlite database. */
import { useSyncExternalStore } from "react";
import { db } from "./db";
import { getSettings, setSettings } from "../ui/settings";

export const PAGES = 604;

const listeners = new Set<() => void>();
let version = 0;
const changed = () => {
  version++;
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** Re-renders a component whenever progress changes; read the data with the functions below. */
export const useProgressVersion = () => useSyncExternalStore(subscribe, () => version);

/** Local calendar day, `YYYY-MM-DD`. */
export const dayOf = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// --- Last read --------------------------------------------------------------------------------------------

export const lastRead = (): { page: number } | null => (getSettings().lastPage ? { page: getSettings().lastPage } : null);

export const setLastRead = (page: number) => {
  if (getSettings().lastPage !== page) setSettings({ lastPage: page });
};

// --- Time ---------------------------------------------------------------------------------------------------

/** The local midnight that starts the day after `t` (a civil date, so a 23- or 25-hour day is still one day). */
const nextMidnight = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
};

/** Adds reading or reciting time that ended at `at`, split at local midnight between the days it covers. */
export function addTime(kind: "read" | "recite", ms: number, at = Date.now()) {
  if (ms <= 0) return;
  const col = kind === "read" ? "read_ms" : "recite_ms";
  for (let from = at - ms; from < at; ) {
    const to = Math.min(at, nextMidnight(from));
    db.runSync(
      `INSERT INTO progress_days (day, ${col}) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET ${col} = ${col} + excluded.${col}`,
      dayOf(from),
      Math.round(to - from),
    );
    from = to;
  }
  changed();
}

/** The last `n` local calendar days up to `today`, oldest first. */
export const lastDays = (n: number, today = new Date()) =>
  Array.from({ length: n }, (_, i) => dayOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - (n - 1) + i).getTime()));

export type Day = { day: string; readMs: number; reciteMs: number };

export function days(since: string): Map<string, Day> {
  const rows = db.getAllSync<{ day: string; read_ms: number; recite_ms: number }>("SELECT * FROM progress_days WHERE day >= ?", since);
  return new Map(rows.map((r) => [r.day, { day: r.day, readMs: r.read_ms, reciteMs: r.recite_ms }]));
}

// --- Khatma ------------------------------------------------------------------------------------------------

const khatma = () => getSettings().khatma;

export function markPages(pages: number[], recited: boolean) {
  const k = khatma();
  const at = Date.now();
  for (const p of pages)
    db.runSync(
      "INSERT INTO pages_seen (khatma, page, recited, at) VALUES (?, ?, ?, ?) ON CONFLICT(khatma, page) DO UPDATE SET recited = MAX(recited, excluded.recited), at = excluded.at",
      k,
      p,
      recited ? 1 : 0,
      at,
    );
  changed();
}

/** Pages read or recited in the current khatma. */
export function khatmaPages(): number {
  return db.getFirstSync<{ n: number }>("SELECT COUNT(*) AS n FROM pages_seen WHERE khatma = ?", khatma())?.n ?? 0;
}

export function startNewKhatma() {
  setSettings({ khatma: khatma() + 1 });
  changed();
}

// --- Memorization ------------------------------------------------------------------------------------------

export type Heat = "clean" | "few" | "many" | "never";

/**
 * A hide-mode result's colour class: a mistake rate per word, so a long page isn't punished for its length. A page
 * with mistakes but no words recited (its āyāt were skipped) is "many".
 */
export function heatOf(mistakes: number, words: number): Heat {
  if (mistakes === 0) return words > 0 ? "clean" : "never";
  return mistakes <= 2 && mistakes / words <= 0.05 ? "few" : "many";
}

/** The latest hide-mode result per page tested: words recited and confirmed mistakes on it. */
export function recordMemorization(results: { page: number; words: number; mistakes: number }[]) {
  const at = Date.now();
  for (const r of results)
    if (r.words > 0 || r.mistakes > 0)
      db.runSync("INSERT OR REPLACE INTO memorization_results (page, mistakes, words, at) VALUES (?, ?, ?, ?)", r.page, r.mistakes, r.words, at);
  changed();
}

export function heatmap(): Heat[] {
  const out: Heat[] = Array(PAGES).fill("never");
  for (const r of db.getAllSync<{ page: number; mistakes: number; words: number }>("SELECT page, mistakes, words FROM memorization_results"))
    out[r.page - 1] = heatOf(r.mistakes, r.words);
  return out;
}

// --- Bookmarks ---------------------------------------------------------------------------------------------

export const bookmarks = (): number[] => db.getAllSync<{ page: number }>("SELECT page FROM bookmarks ORDER BY at DESC").map((r) => r.page);

export const isBookmarked = (page: number) => !!db.getFirstSync("SELECT 1 FROM bookmarks WHERE page = ?", page);

/** Whether `page` is bookmarked, re-rendering when it changes (a plain read after useProgressVersion can be memoized). */
export const useBookmarked = (page: number) => useSyncExternalStore(subscribe, () => isBookmarked(page));

export function toggleBookmark(page: number) {
  if (isBookmarked(page)) db.runSync("DELETE FROM bookmarks WHERE page = ?", page);
  else db.runSync("INSERT INTO bookmarks (page, at) VALUES (?, ?)", page, Date.now());
  changed();
}
