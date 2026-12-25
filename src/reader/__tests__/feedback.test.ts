import type { CheckerEvent } from "@tilawa/core";
import { quran } from "../../quran/data";
import { initialState, reduce } from "../../recite/state";
import type { ReciteAction, ReciteState } from "../../recite/state";
import { holdPhrase, neverFound, placeOf, slotOf } from "../feedback";

const run = (actions: ReciteAction[], from: ReciteState = initialState) => actions.reduce(reduce, from);
const checker = (id: string, state: CheckerEvent["state"], extra: Partial<CheckerEvent> = {}): CheckerEvent => ({
  type: "checker",
  v: 1,
  id,
  timeMs: 1000,
  state,
  errorClass: "wrong_word",
  location: { surah: 2, ayah: 2, word: 1 },
  confidence: 0.9,
  ...extra,
});
const at = (event: CheckerEvent, g: number): ReciteAction => ({ type: "checker", sessionId: "s", event, g });
const lock = (g: number, from?: number): ReciteAction => ({ type: "locked", g, from });
const none = { marks: false, notFound: false };

// Al-Baqarah 2:2, seven words; g0 is its first.
const a = quran.ayahAt(2, 2)!;
const g0 = a.g0;
const teacher = (hide = false): ReciteAction[] => [{ type: "hide", on: hide }, { type: "start", at: 0, teacher: true }, { type: "listening" }];

describe("the one feedback slot", () => {
  test("the take's own status comes first, then a hold, a new mistake, and Teacher mode's place", () => {
    expect(slotOf(run([{ type: "start", at: 0, teacher: true }]), none)).toBe("status");
    const listening = run(teacher());
    expect(slotOf(listening, none)).toBe("place");
    const alerted = run([lock(g0 - 3, g0 - 5), at(checker("x", "confirmed", { errorClass: "ghunna" }), g0)], run([{ type: "start", at: 0 }, { type: "listening" }]));
    expect(slotOf(alerted, none)).toBe("alert");
    const held = run([lock(g0 + 3, g0), at(checker("w", "confirmed"), g0 + 2)], listening);
    expect(slotOf(held, none)).toBe("hold");
    expect(slotOf(reduce(held, { type: "pause", reason: "interrupted", at: 1 }), none)).toBe("status");
  });

  test("outside Teacher mode, listening shows nothing until there is news", () => {
    expect(slotOf(run([{ type: "start", at: 0 }, { type: "listening" }, lock(g0, g0)]), none)).toBeNull();
  });

  test("once stopped, a take that never found the reader comes before the summary's marks", () => {
    const idle = run([...teacher(), { type: "stop" }, { type: "stopped" }]);
    expect(slotOf(idle, { marks: true, notFound: true })).toBe("notFound");
    expect(slotOf(idle, { marks: true, notFound: false })).toBe("marks");
    expect(slotOf(idle, none)).toBeNull();
    // The not-found card never shows over a live take.
    expect(slotOf(run(teacher()), { marks: false, notFound: true })).toBe("place");
  });
});

describe("Teacher mode's place", () => {
  test("finding until the first lock, then the reader's word; lost after it is finding again", () => {
    let s = run([...teacher(), { type: "tracker", state: "acquiring" }]);
    expect(placeOf(s)).toEqual({ found: false, again: false });
    s = run([{ type: "tracker", state: "locked" }, lock(g0 + 1, g0)], s);
    expect(placeOf(s)).toEqual({ found: true, g: g0 + 1 });
    expect(placeOf(reduce(s, { type: "tracker", state: "lost" }))).toEqual({ found: false, again: true });
  });

  test("an ambiguous moment, or a new session warming up, keeps the last place", () => {
    const s = run([...teacher(), lock(g0 + 1, g0)]);
    expect(placeOf(reduce(s, { type: "tracker", state: "ambiguous" }))).toEqual({ found: true, g: g0 + 1 });
    expect(placeOf(reduce(s, { type: "tracker", state: "acquiring" }))).toEqual({ found: true, g: g0 + 1 });
  });

  test("Teacher reports no position after listening, including silence, but not after cancelling startup", () => {
    const stop: ReciteAction[] = [{ type: "stop" }, { type: "stopped" }];
    expect(neverFound(run([...teacher(), ...stop]))).toBe(true);
    expect(neverFound(run([...teacher(), { type: "tracker", state: "lost" }, ...stop]))).toBe(true);
    expect(neverFound(run([...teacher(), { type: "tracker", state: "locked" }, lock(g0, g0), ...stop]))).toBe(false);
    // Stopped while the engine was still loading: nothing was heard to find.
    expect(neverFound(run([{ type: "start", at: 0, teacher: true }, ...stop]))).toBe(false);
    // Outside Teacher mode the stop is unchanged.
    expect(neverFound(run([{ type: "start", at: 0 }, { type: "listening" }, { type: "tracker", state: "lost" }, ...stop]))).toBe(false);
  });
});

describe("the hold's phrase", () => {
  const held = (actions: ReciteAction[], errorClass: CheckerEvent["errorClass"], g: number) => {
    const event = errorClass === "omitted_word" ? checker("m", "suspected", { errorClass, due: true }) : checker("m", "confirmed", { errorClass });
    const s = run([...actions, at(event, g)]);
    return { s, phrase: holdPhrase(s, s.hold!, errorClass, quran) };
  };

  test("a wrong word shows two words before it and one after, and starts again from the first", () => {
    const { phrase } = held([...teacher(), lock(g0 + 4, g0)], "wrong_word", g0 + 3);
    expect(phrase).toEqual({ words: [g0 + 1, g0 + 2, g0 + 3, g0 + 4], restart: g0 + 1 });
  });

  test("the phrase keeps to the held word's āyah", () => {
    const { phrase } = held([...teacher(), lock(g0 + 2, g0)], "wrong_word", g0);
    expect(phrase).toEqual({ words: [g0, g0 + 1], restart: g0 });
  });

  test("a skip goes back to the first skipped word itself", () => {
    const { phrase } = held([...teacher(), lock(g0 + 1, g0), lock(g0 + 6)], "omitted_word", g0 + 3);
    expect(phrase.restart).toBe(g0 + 3);
    expect(phrase.words).toEqual([g0 + 1, g0 + 2, g0 + 3, g0 + 4]);
  });

  test("hide mode never shows a word still hidden: only what was said, and the held word", () => {
    // Said up to g0 + 2, the held word is g0 + 3; g0 + 4 is still to recite.
    const wrong = held([...teacher(true), lock(g0 + 2, g0)], "wrong_word", g0 + 3);
    expect(wrong.phrase).toEqual({ words: [g0 + 1, g0 + 2, g0 + 3], restart: g0 + 1 });
    // A skip: the skipped word shows (the page uncovers it), the words skipped after it stay hidden.
    const skip = held([...teacher(true), lock(g0 + 1, g0)], "omitted_word", g0 + 2);
    expect(skip.phrase).toEqual({ words: [g0, g0 + 1, g0 + 2], restart: g0 + 2 });
    // A hint shows its word, so the phrase may too.
    const hinted = reduce(wrong.s, { type: "hint", from: g0 + 4, last: quran.wordCount - 1 });
    expect(holdPhrase(hinted, hinted.hold!, "wrong_word", quran).words).toEqual([g0 + 1, g0 + 2, g0 + 3, g0 + 4]);
  });
});
