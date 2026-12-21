import type { PositionEvent, WordRef } from "@tilawa/core";
import { actionOf } from "../events";

// A tiny Quran: surah 1 has two āyāt of 4 and 3 words, so g runs 0..6.
const gOf = (r: WordRef) => (r.surah === 1 && r.ayah === 1 ? r.word - 1 : r.surah === 1 && r.ayah === 2 ? 3 + r.word : null);
const at = (ayah: number, word: number): WordRef => ({ surah: 1, ayah, word });
const position = (state: PositionEvent["state"], word: WordRef, start = word): PositionEvent => ({
  type: "position",
  v: 1,
  timeMs: 0,
  referenceVersion: "ref-v2",
  expected: null,
  observed: [{ word, span: { start, end: word }, confidence: 0.9, cost: 0, per: 0 }],
  state,
});

test("a locked position maps to its most recent word and where its span starts", () => {
  expect(actionOf(position("locked", at(2, 2), at(1, 3)), gOf, "s")).toEqual({ type: "locked", g: 5, from: 2 });
});

test("acquiring and lost positions don't move the highlight", () => {
  expect(actionOf(position("acquiring", at(1, 2)), gOf, "s")).toBeNull();
  expect(actionOf(position("lost", at(1, 2)), gOf, "s", [0, 6])).toBeNull();
});

test("an ambiguous position counts only inside the declared passage", () => {
  expect(actionOf(position("ambiguous", at(1, 2)), gOf, "s")).toBeNull();
  expect(actionOf(position("ambiguous", at(1, 2)), gOf, "s", [0, 6])).toMatchObject({ type: "locked", g: 1 });
  expect(actionOf(position("ambiguous", at(2, 3)), gOf, "s", [0, 3])).toBeNull();
});

test("an ambiguous position deep inside a long passage is a guess, not the reader's place", () => {
  // A whole-surah passage starting at g 0: its opening counts, a candidate 16 words or more in doesn't.
  const far = (g: number) => (r: WordRef) => (r.surah === 2 ? g : null);
  const ambiguousAt = (g: number) => actionOf(position("ambiguous", { surah: 2, ayah: 17, word: 7 }), far(g), "s", [0, 6000]);
  expect(ambiguousAt(15)).toMatchObject({ type: "locked", g: 15 });
  expect(ambiguousAt(16)).toBeNull();
  expect(ambiguousAt(120)).toBeNull();
});

test("positions outside the data are dropped", () => {
  expect(actionOf(position("locked", { surah: 9, ayah: 1, word: 1 }), gOf, "s")).toBeNull();
});
