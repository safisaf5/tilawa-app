import { entriesOf, spanOf } from "../timing";
import type { Entry } from "../timing";

const FOUR: Entry[] = [[0, 1, 50, 510], [1, 2, 520, 1180], [2, 3, 1190, 2340], [3, 4, 2350, 4480]];

test("a word timed on its own is its entry", () => {
  expect(spanOf(FOUR, 4, 2)).toEqual({ from: 0.52, to: 1.18, alone: true });
});

test("an entry over several words plays them together for each of them", () => {
  const entries: Entry[] = [[0, 1, 0, 500], [1, 3, 510, 1700], [3, 4, 1710, 2500]];
  for (const word of [2, 3]) expect(spanOf(entries, 4, word)).toEqual({ from: 0.51, to: 1.7, alone: false });
  expect(spanOf(entries, 4, 4)).toMatchObject({ alone: true });
});

test("timings that don't cover exactly the app's words, in order, place no word", () => {
  // The recording counts one word fewer than the app (بَعْدَ مَا in 2:181), or more.
  expect(spanOf(FOUR, 5, 2)).toBeNull();
  expect(spanOf(FOUR, 3, 2)).toBeNull();
  // A word left out, an āyah that starts late, times that go backwards, no timings at all.
  expect(spanOf([FOUR[0], FOUR[2], FOUR[3]], 4, 1)).toBeNull();
  expect(spanOf(FOUR.slice(1), 4, 2)).toBeNull();
  expect(spanOf([[0, 1, 900, 1200], [1, 2, 100, 800]], 2, 1)).toBeNull();
  expect(spanOf([], 4, 1)).toBeNull();
  expect(spanOf(entriesOf([[0, 1, 0], "x"]), 2, 1)).toBeNull();
});

test("a word too short to make out plays with its neighbours", () => {
  const entries: Entry[] = [[0, 1, 0, 700], [1, 2, 710, 750], [2, 3, 760, 1500], [3, 4, 1510, 1500]];
  expect(spanOf(entries, 4, 2)).toEqual({ from: 0, to: 1.5, alone: false });
  expect(spanOf(entries, 4, 4)).toEqual({ from: 0.76, to: 1.5, alone: false });
});

test("numbers sent as strings are read as numbers", () => {
  expect(entriesOf([["0", "1", "380", "730"]])).toEqual([[0, 1, 380, 730]]);
  expect(entriesOf(undefined)).toEqual([]);
});
