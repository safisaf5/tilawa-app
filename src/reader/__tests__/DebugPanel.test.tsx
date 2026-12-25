import { arabicOf, groupDebug, issuesOf } from "../DebugPanel";

test("a word starts with the sound the tracker named it on, and a late verdict stays on its word's first reading", () => {
  const pos = { kind: "pos", state: "locked", g: 0, expected: 0, confidence: 1 } as const;
  const check = { kind: "chk", id: "a", g: 0, errorClass: "wrong_word", confidence: 0.9 } as const;
  const heard = (t: number, p: string) => ({ kind: "heard", t, p, conf: 1 }) as const;
  const { rows, recent } = groupDebug([
    heard(5, "ب"),
    { ...pos, t: 10 },
    heard(12, "i"),
    heard(15, "ن"),
    { ...pos, t: 16, g: 1 },
    heard(17, "u"),
    { ...pos, t: 18, g: 1, state: "ambiguous" },
    { ...check, t: 28, state: "suspected" },
    heard(29, "م"),
    { ...pos, t: 30 },
    heard(31, "a"),
    { ...check, t: 40, state: "confirmed" },
  ]);
  expect(rows.map((row) => [row.g, row.heard.map((h) => h.p).join(""), Array.from(row.checks.values(), (c) => c.state)])).toEqual([
    [null, "", []],
    [0, "بi", ["confirmed"]],
    [1, "نu", []],
    [1, "", []],
    [0, "مa", []],
  ]);
  expect(recent).toBe("بِ نُ مَ");
});

test("the listener's phonemes read as vowelled Arabic", () => {
  expect(arabicOf("يūQiنūن")).toBe("يُوقِنُون");
  expect(arabicOf("aللa")).toBe("اَللَ");
});

test("issues are the shown marks and each time the tracker loses the reader", () => {
  const pos = (t: number, g: number, state: "locked" | "lost") => ({ kind: "pos", t, g, expected: g, state, confidence: 1 }) as const;
  const chk = (t: number, id: string, state: "suspected" | "confirmed" | "resolved") => ({ kind: "chk", t, id, g: 1, state, errorClass: "wrong_word", confidence: 1 }) as const;
  const { rows } = groupDebug([pos(10, 1, "locked"), chk(11, "a", "confirmed"), chk(12, "b", "resolved"), pos(20, 2, "lost"), pos(30, 3, "lost")]);
  expect(issuesOf(rows).map((i) => (i.mark ? i.mark.id : `lost after ${i.after}`))).toEqual(["a", "lost after 1"]);
});
