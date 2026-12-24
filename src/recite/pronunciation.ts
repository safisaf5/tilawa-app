/**
 * Pronunciation Mode (v6 models): what the reader chose to check, as the SDK's `SessionPolicy`, and
 * how a pronunciation finding reads. The reader never sees the SDK's individual classes: they pick from six groups.
 */
import type { ErrorClass, PronunciationErrorClass, SessionPolicy } from "@tilawa/core";

/** The checks a reader turns on and off. */
export const GROUPS = ["letters", "vowels", "madd", "tafkheem", "ghunna", "qalqalah"] as const;
export type PronGroup = (typeof GROUPS)[number];

export type CheckingLevel = "easy" | "normal" | "strict";

export const CHECKING_PRESETS = {
  easy: { confirm: { after: "delay", ms: 2000 }, groups: [] },
  normal: { confirm: { after: "next-word" }, groups: ["letters", "vowels", "madd"] },
  strict: { confirm: { after: "next-word" }, groups: GROUPS },
} as const satisfies Record<CheckingLevel, { confirm: SessionPolicy["confirm"]; groups: readonly PronGroup[] }>;

export function applyCheckingLevel(checkingLevel: CheckingLevel) {
  const pronunciationGroups = [...CHECKING_PRESETS[checkingLevel].groups];
  return { checkingLevel, pronunciation: pronunciationGroups.length > 0, pronunciationGroups };
}

export function sessionPolicyForLevel(level: CheckingLevel, on: boolean, groups: readonly string[]): SessionPolicy {
  return { confirm: CHECKING_PRESETS[level].confirm, pronunciation: pronunciationPolicy(on, groups) };
}

export const GROUP_CLASSES: Record<PronGroup, readonly PronunciationErrorClass[]> = {
  letters: [
    "consonant_qaf_kaf",
    "consonant_sad_sin",
    "consonant_dad_dal",
    "consonant_ta_ta",
    "consonant_h_ha",
    "consonant_ain_hamza",
    "consonant_dhal_zay",
    "consonant_tha_sin",
    "consonant_zha_dhal",
    "consonant_kha_ha",
    "consonant_shin_sin",
    "consonant_other",
  ],
  vowels: ["short_vowel", "long_vowel", "vowel_length", "missing_shadda"],
  madd: ["madd_natural"],
  tafkheem: ["tafkheem"],
  ghunna: ["ghunna"],
  qalqalah: ["qalqalah"],
};

const GROUP_OF = new Map<ErrorClass, PronGroup>(GROUPS.flatMap((g) => GROUP_CLASSES[g].map((c) => [c, g] as const)));

/** The reader's group for a pronunciation class; undefined for a memorization one. */
export const groupOf = (c: ErrorClass): PronGroup | undefined => GROUP_OF.get(c);
export const isPronunciation = (c: ErrorClass) => GROUP_OF.has(c);

/** The groups that are on, in their fixed order; anything unknown in storage is dropped. */
export const enabledGroups = (stored: readonly string[]): PronGroup[] => GROUPS.filter((g) => stored.includes(g));

/** The session's `pronunciation` policy: off, or exactly the classes of the chosen groups at the SDK's calibrated thresholds. */
export function pronunciationPolicy(on: boolean, groups: readonly string[]): SessionPolicy["pronunciation"] {
  const chosen = enabledGroups(groups);
  if (!on || !chosen.length) return false;
  if (chosen.length === GROUPS.length) return true;
  return { classes: chosen.flatMap((g) => GROUP_CLASSES[g]) };
}

/** The SDK's short and long vowels in its phoneme strings, as the marks/letters they are written with. */
export const VOWELS = { a: "َ", i: "ِ", u: "ُ", A: "ا", I: "ي", U: "و" } as const;
export type Vowel = keyof typeof VOWELS;
const ARABIC_LETTER = /^[ء-ي]$/;

/** v6 phonemes that aren't written the way the reader knows them: long vowels, heavy lam/ra, hidden noon, qalqalah letters, non-speech. */
const V6: Record<string, string> = {
  "ā": "A", "ī": "I", "ū": "U", "ɫ": "ل", "ʀ": "ر", "ŋ": "ن", "ɱ": "ن", Q: "ق", T: "ط", B: "ب", J: "ج", D: "د", "§": "",
};
export const readable = (sounds: string) => sounds.replace(/[āīūɫʀŋɱQTBJD§]/g, (p) => V6[p]);

/** Identify a single omitted internal short vowel. Never display an SDK phoneme string. */
export function omittedVowel(expectedSounds?: string, observedSounds?: string) {
  const expected = expectedSounds && readable(expectedSounds);
  const observed = observedSounds && readable(observedSounds);
  if (!expected || !observed || expected.length !== observed.length + 1) return null;
  const i = [...expected].findIndex((ch, index) => ch !== observed[index]);
  if (i <= 0 || i === expected.length - 1 || !ARABIC_LETTER.test(expected[i - 1])) return null;
  if (!"aiu".includes(expected[i]) || expected.slice(i + 1) !== observed.slice(i)) return null;
  return { letter: expected[i - 1], vowel: expected[i] };
}

/** A single letter or vowel substitution that the reader can display. */
export function slipOf(expectedSounds?: string, observedSounds?: string): { expected: string; heard: string } | null {
  const expected = expectedSounds && readable(expectedSounds);
  const observed = observedSounds && readable(observedSounds);
  if (!expected || !observed || expected.length !== observed.length) return null;
  const at = [...expected].flatMap((p, i) => (p !== observed[i] ? [i] : []));
  if (at.length !== 1) return null;
  const e = expected[at[0]];
  const h = observed[at[0]];
  const ok = (p: string) => ARABIC_LETTER.test(p) || p in VOWELS;
  return ok(e) && ok(h) ? { expected: e, heard: h } : null;
}
