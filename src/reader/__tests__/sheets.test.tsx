import { fireEvent, render, screen } from "@testing-library/react-native";
import type { Mistake } from "../../recite/state";
import { setSettings } from "../../ui/settings";
import { MistakeSheet, SummarySheet } from "../sheets";

jest.mock("react-native-svg", () => ({ __esModule: true, default: () => null, Circle: () => null, Path: () => null }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const mistake = (m: Partial<Mistake>): Mistake => ({ id: "s:1", sessionId: "s", checkerId: "1", g: 2, state: "confirmed", errorClass: "wrong_word", timeMs: 0, ...m });

beforeEach(() => setSettings({ lang: "en" }));

test("a letter slip names the letter expected and the letter heard, explains it, and never shows the phoneme strings", async () => {
  const onDispute = jest.fn();
  const note = mistake({ errorClass: "consonant_qaf_kaf", expected: "قaاl", observed: "كaاl" });
  await render(<MistakeSheet mistake={note} onClose={() => {}} onDispute={onDispute} />);
  expect(screen.getByText("Pronunciation note")).toBeTruthy();
  expect(screen.getByText("Letter sound")).toBeTruthy();
  expect(screen.getByText("ق")).toBeTruthy();
  expect(screen.getByText("ك")).toBeTruthy();
  expect(screen.getByText(/^ق comes from the very back of the tongue/)).toBeTruthy();
  expect(screen.queryByText(/قaاl|كaاl/)).toBeNull();
  await fireEvent.press(screen.getByText("That wasn't a mistake"));
  expect(onDispute).toHaveBeenCalledWith(note);
});

test("a short vowel slip shows each vowel by its mark and name, in Arabic too", async () => {
  setSettings({ lang: "ar" });
  await render(<MistakeSheet mistake={mistake({ errorClass: "short_vowel", expected: "بiسم", observed: "بaسم" })} onClose={() => {}} onDispute={() => {}} />);
  expect(screen.getByText("كسرة")).toBeTruthy();
  expect(screen.getByText("فتحة")).toBeTruthy();
  expect(screen.getByText("الحركة")).toBeTruthy();
});

test.each(["en", "ar"] as const)("an omitted vowel names the missing mark and letter in %s", async (lang) => {
  setSettings({ lang });
  const note = mistake({ errorClass: "short_vowel", expected: "كaتaبa", observed: "كaتبa" });
  await render(<MistakeSheet mistake={note} onClose={() => {}} onDispute={() => {}} />);
  expect(screen.getByText(lang === "en" ? /fatḥa on ت sounded missing/ : /الفتحة على حرف ت/)).toBeTruthy();
  expect(screen.queryByText(/كaتaبa|كaتبa/)).toBeNull();
});

test("a tajweed note explains the rule without the SDK's class names", async () => {
  await render(<MistakeSheet mistake={mistake({ errorClass: "tafkheem", expected: "mofakham", observed: "moraqaq" })} onClose={() => {}} onDispute={() => {}} />);
  expect(screen.getByText("Tafkhīm")).toBeTruthy();
  expect(screen.getByText(/heavy letter sounded light/)).toBeTruthy();
  expect(screen.queryByText(/mofakham|moraqaq/)).toBeNull();
});

test("a madd length note shows expected vs held counts and whether it was too short", async () => {
  const note = mistake({
    errorClass: "madd_natural",
    madd: { held: 2, expected: { min: 4, max: 5 }, direction: "short", rule: "muttasil" },
  });
  await render(<MistakeSheet mistake={note} onClose={() => {}} onDispute={() => {}} />);
  expect(screen.getByText("Madd length")).toBeTruthy();
  expect(screen.getByText("4–5")).toBeTruthy();
  expect(screen.getByText("~2")).toBeTruthy();
  expect(screen.getByText("Too short. Held about 2 counts; Ḥafṣ calls for 4–5.")).toBeTruthy();
});

test("a memorization mistake keeps its plain sheet", async () => {
  await render(<MistakeSheet mistake={mistake({})} onClose={() => {}} onDispute={() => {}} />);
  expect(screen.getByText("A different word")).toBeTruthy();
  expect(screen.queryByText("Pronunciation note")).toBeNull();
});

test("the summary counts mistakes apart from pronunciation notes, and lists the notes by group", async () => {
  const summary = { words: 20, mistakes: 4, hints: 0, review: 0, pages: [7], hide: true, pronunciation: { total: 3, byGroup: { madd: 2, ghunna: 1 } } };
  await render(<SummarySheet summary={summary} onClose={() => {}} onReportMissed={() => {}} onShow={() => {}} />);
  expect(screen.getByText("4")).toBeTruthy(); // mistakes: memorization only
  expect(screen.getByText("3")).toBeTruthy(); // notes
  expect(screen.getByText("Madd · 2")).toBeTruthy();
  expect(screen.getByText("Ghunna · 1")).toBeTruthy();
});

test("a take without Pronunciation Mode has no notes line", async () => {
  await render(<SummarySheet summary={{ words: 5, mistakes: 0, hints: 0, review: 0, pages: [1], hide: true, pronunciation: undefined }} onClose={() => {}} onReportMissed={() => {}} onShow={() => {}} />);
  expect(screen.queryByText("Pronunciation notes")).toBeNull();
});

test("the mistakes count and each group of notes lead to their words on the page", async () => {
  const onShow = jest.fn();
  const summary = { words: 20, mistakes: 1, hints: 0, review: 0, pages: [373], hide: true, pronunciation: { total: 9, byGroup: { madd: 7, ghunna: 2 } } };
  await render(<SummarySheet summary={summary} onClose={() => {}} onReportMissed={() => {}} onShow={onShow} />);
  await fireEvent.press(screen.getByText("Mistakes"));
  await fireEvent.press(screen.getByText("Madd · 7"));
  expect(onShow.mock.calls).toEqual([["mistake"], ["madd"]]);
});

test("a take without mistakes has no count to follow", async () => {
  await render(<SummarySheet summary={{ words: 5, mistakes: 0, hints: 0, review: 0, pages: [1], hide: true, pronunciation: undefined }} onClose={() => {}} onReportMissed={() => {}} onShow={() => {}} />);
  expect(screen.queryAllByRole("button").map((b) => b.props.accessibilityHint)).not.toContain("Shows them on the page.");
});

test("words skipped in Teacher mode show as a count to review, which leads to them", async () => {
  const onShow = jest.fn();
  await render(<SummarySheet summary={{ words: 20, mistakes: 3, hints: 0, review: 2, pages: [7], hide: false, pronunciation: undefined }} onClose={() => {}} onReportMissed={() => {}} onShow={onShow} />);
  await fireEvent.press(screen.getByText("To review"));
  expect(onShow.mock.calls).toEqual([["review"]]);
  await render(<SummarySheet summary={{ words: 5, mistakes: 0, hints: 0, review: 0, pages: [1], hide: true, pronunciation: undefined }} onClose={() => {}} onReportMissed={() => {}} onShow={() => {}} />);
  expect(screen.queryByText("To review")).toBeNull();
});
