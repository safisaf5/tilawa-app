/**
 * The one card above the mic: what the reader needs to know now, derived from the recitation state, highest first.
 * The take's own status (starting, failed, paused), a Teacher mode hold, a new mistake, then in Teacher mode where the
 * tracker has the reader; once stopped, a Teacher take that never found the reader, then the summary's marks.
 */
import type { ErrorClass } from "@tilawa/core";
import type { Quran } from "../quran";
import { isSkip, W, wordFlags } from "../recite/state";
import type { Hold, ReciteState } from "../recite/state";

export type Slot = "status" | "hold" | "alert" | "place" | "notFound" | "marks";

/** `marks`: the summary led the reader to its marked words. `notFound`: the last take stopped without finding them. */
export function slotOf(s: ReciteState, ui: { marks: boolean; notFound: boolean }): Slot | null {
  if (s.status === "loading" || s.status === "error" || s.status === "paused") return "status";
  if (s.status === "listening" || s.status === "stopping") {
    if (s.hold && s.mistakes.has(s.hold.id)) return "hold";
    if (s.alert && s.mistakes.has(s.alert.id)) return "alert";
    return s.status === "listening" && s.teacher ? "place" : null;
  }
  if (ui.notFound) return "notFound";
  return ui.marks ? "marks" : null;
}

/**
 * Where the tracker has the reader. Until its first lock it is finding them; after, it has them at their last word,
 * unless it has lost them since. An ambiguous moment, or a new session warming up (a rollover, a handover), keeps the
 * last place: the reader didn't move.
 */
export type Place = { found: false; again: boolean } | { found: true; g: number };

export const placeOf = (s: ReciteState): Place =>
  s.current === undefined ? { found: false, again: false } : s.tracker === "lost" ? { found: false, again: true } : { found: true, g: s.current };

/** A Teacher take that started listening but never found the reader: the stop says so instead of an empty summary. */
export const neverFound = (s: ReciteState) => s.teacher && s.tracker !== undefined && s.said.size === 0;

/** Words the hold card shows either side of the held one, at most, within its āyah. */
const BEFORE = 2;
const AFTER = 1;

/**
 * The hold card's phrase: the held word with a few words of its āyah around it, and the word to start again from. A
 * skip goes back to the first skipped word; any other mistake starts a little before it, so the tracker steps back and
 * hears the word in its context. Hide mode shows only words it already shows (said, hinted, or carrying a mistake):
 * the phrase stops at the first hidden one either side, so it never gives away a word still to recite.
 */
export function holdPhrase(s: ReciteState, hold: Hold, errorClass: ErrorClass, quran: Pick<Quran, "ayahOfG" | "ayahEndG">) {
  const ayah = quran.ayahOfG(hold.g);
  const first = Math.max(ayah.g0, hold.g - BEFORE);
  const last = Math.min(quran.ayahEndG(ayah), hold.g + AFTER);
  const shows = (g: number) => g === hold.g || !(wordFlags(s, g) & W.hidden);
  let from = hold.g;
  while (from > first && shows(from - 1)) from--;
  let to = hold.g;
  while (to < last && shows(to + 1)) to++;
  const words = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return { words, restart: isSkip(errorClass) ? hold.g : from };
}
