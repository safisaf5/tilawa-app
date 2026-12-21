import { GROUPS } from "../../recite/pronunciation";
import { strings } from "../i18n";
import { setSettings } from "../settings";

const table = (lang: "en" | "ar") => (setSettings({ lang }), strings());

/** Every key path down to a string or a function. */
const paths = (o: object, at = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? paths(v, `${at}${k}.`) : [`${at}${k}`]));

const en = table("en");
const ar = table("ar");

test("Arabic and English hold exactly the same strings", () => {
  expect(paths(ar).sort()).toEqual(paths(en).sort());
});

test("every pronunciation group, note and confusable letter has its words in both languages", () => {
  const letters = [..."قكصسضدطتحهعءذزث"];
  const notes = ["letters", "short_vowel", "missing_shadda", "madd_natural", "tafkheem", "ghunna", "qalqalah"];
  for (const t of [en, ar]) {
    for (const g of GROUPS) expect(t.groups[g].name && t.groups[g].about).toBeTruthy();
    for (const k of notes) expect(t.noteTitle[k] && t.noteAbout[k]).toBeTruthy();
    for (const l of letters) expect(t.letterTips[l]).toBeTruthy();
    for (const v of ["a", "i", "u"]) expect(t.vowelNames[v]).toBeTruthy();
  }
});

test("each English letter tip is about its own letter", () => {
  for (const [l, tip] of Object.entries(en.letterTips)) expect(tip.startsWith(l)).toBe(true);
});

test("Arabic pronunciation copy has no Latin letters", () => {
  const texts = [...Object.values(ar.groups).flatMap((g) => [g.name, g.about]), ...Object.values(ar.noteTitle), ...Object.values(ar.noteAbout), ...Object.values(ar.letterTips), ar.practiceNote, ar.noteEyebrow];
  for (const s of texts) expect(s).not.toMatch(/[A-Za-z]/);
});

test("checking levels and descriptions are localized", () => {
  expect(en.levels).toEqual({ easy: "Easy", normal: "Normal", strict: "Strict" });
  expect(ar.levels).toEqual({ easy: "مبسّط", normal: "متوازن", strict: "دقيق" });
  for (const level of ["easy", "normal", "strict"] as const) {
    expect(en.levelHelp[level]).toMatch(/[a-z]/);
    expect(ar.levelHelp[level]).toMatch(/[ء-ي]/);
    expect(ar.levelHelp[level]).not.toMatch(/[A-Za-z]/);
  }
});
