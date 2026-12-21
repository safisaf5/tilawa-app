import { arabicOf, groupDebug, issuesOf } from "../DebugPanel";

test("a heard word goes to the row showing when it ends, and a late verdict stays on its word's first reading", () => {
  const pos = { kind: "pos", state: "locked", g: 0, expected: 0, confidence: 1 } as const;
  const check = { kind: "chk", id: "a", g: 0, errorClass: "wrong_word", confidence: 0.9 } as const;
  const heard = (t: number, p: string) => ({ kind: "heard", t, p, conf: 1 }) as const;
  const { rows } = groupDebug([
    { ...pos, t: 10 },
    heard(12, "ب"),
    heard(13, "|"),
    heard(15, "i"),
    { ...pos, t: 16, g: 1 },
    heard(17, "ن"),
    heard(18, "|"),
    { ...check, t: 28, state: "suspected" },
    { ...pos, t: 30 },
    heard(31, "a"),
    { ...check, t: 40, state: "confirmed" },
  ]);
  expect(rows.map((row) => [row.g, row.heard.map((h) => h.p).join(""), Array.from(row.checks.values(), (c) => c.state)])).toEqual([
    [0, "ب", ["confirmed"]],
    [1, "iن", []],
    [0, "a", []],
  ]);
});

test("the listener's phonemes read as vowelled Arabic", () => {
  expect(arabicOf("هuمu|يUقiنUن")).toBe("هُمُ يُوقِنُون");
  expect(arabicOf("~aللa")).toBe("… اَللَ");
});

test("issues are the shown marks and each time the tracker loses the reader", () => {
  const pos = (t: number, g: number, state: "locked" | "lost") => ({ kind: "pos", t, g, expected: g, state, confidence: 1 }) as const;
  const chk = (t: number, id: string, state: "suspected" | "confirmed" | "resolved") => ({ kind: "chk", t, id, g: 1, state, errorClass: "wrong_word", confidence: 1 }) as const;
  const { rows } = groupDebug([pos(10, 1, "locked"), chk(11, "a", "confirmed"), chk(12, "b", "resolved"), pos(20, 2, "lost"), pos(30, 3, "lost")]);
  expect(issuesOf(rows).map((i) => (i.mark ? i.mark.id : `lost after ${i.after}`))).toEqual(["a", "lost after 1"]);
});
