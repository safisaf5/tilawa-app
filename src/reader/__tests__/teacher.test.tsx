/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories build their stand-ins with require() */
import type { CheckerEvent } from "@tilawa/core";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import Reader from "../../../app/index";
import { quran } from "../../quran/data";
import type { ReciteAction } from "../../recite/state";
import { reciteStore } from "../../recite/store";
import { setSettings } from "../../ui/settings";
import { stopRecitation } from "../session";

// The reader's card above the mic, with the page, the bars and the sheets standing in.
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, useLocalSearchParams: () => ({}) }));
jest.mock("../PageView", () => ({ PageView: () => null }));
jest.mock("../ContinuousView", () => ({ ContinuousView: () => null }));
jest.mock("../DebugPanel", () => ({ DebugPanel: () => null }));
jest.mock("../Chrome", () => {
  const { Pressable, Text } = require("react-native");
  return {
    TOP_BAR: 56,
    TopBar: () => null,
    BottomBar: ({ onStop }: { onStop: () => void }) => (
      <Pressable onPress={onStop} accessibilityRole="button">
        <Text>Stop (test)</Text>
      </Pressable>
    ),
  };
});
jest.mock("../sheets", () => {
  const { Text } = require("react-native");
  return { MistakeSheet: () => null, DisplaySheet: () => null, SummarySheet: ({ summary }: { summary: unknown }) => (summary ? <Text>Summary (test)</Text> : null) };
});
jest.mock("../../reports/ReportSheet", () => ({ ReportSheet: () => null, ShareAskSheet: () => null }));
jest.mock("../../reports", () => ({ reportsAvailable: false }));
jest.mock("../../progress/reading", () => ({ useReadingTime: () => {} }));
jest.mock("../session", () => ({ DEV_CLIPS: {}, startRecitation: jest.fn(), resumeRecitation: jest.fn(), stopRecitation: jest.fn() }));

const a = quran.ayahAt(2, 2)!;
const g0 = a.g0;
const word = (g: number) => quran.wordText(g);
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
const dispatch = (...actions: ReciteAction[]) => act(() => actions.forEach((x) => reciteStore.dispatch(x)));
const at = (event: CheckerEvent, g: number): ReciteAction => ({ type: "checker", sessionId: "s", event, g });

/** Resets the store to a fresh Teacher take, listening, in `lang`. */
async function teacherTake(lang: "en" | "ar", hide = false) {
  setSettings({ lang, mode: "page", debug: false });
  await render(<Reader />);
  await dispatch({ type: "stop" }, { type: "stopped" }, { type: "hide", on: hide }, { type: "start", at: 0, teacher: true, pronunciation: true }, { type: "listening" });
}

// The dev-only cold-start log reads React Native's startup timing, which jest has none of.
beforeAll(() => Object.defineProperty(performance, "rnStartupTiming", { value: {}, configurable: true }));
afterEach(() => act(() => void reciteStore.dispatch({ type: "start", at: 0 })));

test.each([
  ["en", "Finding your place…", "Al-Baqara, āyah 2", "Lost your place. Go back a little and carry on."],
  ["ar", "يبحث عن موضعك…", "البقرة، الآية ٢", "فُقد موضعك. ارجع قليلًا وتابع."],
] as const)("Teacher mode says whether it has found the reader, then the āyah it has them in (%s)", async (lang, finding, found, again) => {
  await teacherTake(lang);
  await dispatch({ type: "tracker", state: "acquiring" });
  expect(screen.getByText(finding)).toBeTruthy();
  await dispatch({ type: "tracker", state: "locked" }, { type: "locked", g: g0 + 1, from: g0 });
  expect(screen.getByText(found)).toBeTruthy();
  await dispatch({ type: "tracker", state: "lost" });
  expect(screen.getByText(again)).toBeTruthy();
});

test("a pronunciation note stays quiet in Teacher mode: the place card stays, no note card", async () => {
  await teacherTake("en");
  await dispatch({ type: "tracker", state: "locked" }, { type: "locked", g: g0 + 1, from: g0 }, at(checker("n", "confirmed", { errorClass: "ghunna" }), g0 + 1));
  expect(screen.getByText("Al-Baqara, āyah 2")).toBeTruthy();
  expect(screen.queryByText("Ghunna")).toBeNull();
});

test("a hold shows the word in a few words of its āyah, and the word to start again from", async () => {
  await teacherTake("en");
  await dispatch({ type: "locked", g: g0 + 4, from: g0 }, at(checker("w", "confirmed"), g0 + 3));
  // Its attempt plays back first.
  expect(screen.getByText("What you recited")).toBeTruthy();
  await dispatch({ type: "heard", id: "s:w" });
  expect(screen.getByText("Start again from")).toBeTruthy();
  const phrase = screen.getByLabelText(`Start again from ${word(g0 + 1)}. The word to get right: ${word(g0 + 3)}.`);
  for (const g of [g0 + 1, g0 + 2, g0 + 3, g0 + 4]) expect(screen.getByText(word(g), { exact: false })).toBeTruthy();
  expect(phrase).toBeTruthy();
  expect(screen.getByText("Skip")).toBeTruthy();
});

test("in hide mode the hold's phrase gives away no word still to recite", async () => {
  await teacherTake("ar", true);
  await dispatch({ type: "locked", g: g0 + 2, from: g0 }, at(checker("w", "confirmed"), g0 + 3), { type: "heard", id: "s:w" });
  expect(screen.getByText("أعد من")).toBeTruthy();
  expect(screen.getByText(word(g0 + 3), { exact: false })).toBeTruthy();
  for (const g of [g0 + 4, g0 + 5, g0 + 6]) expect(screen.queryByText(word(g), { exact: false })).toBeNull();
});

test("a skip still sends the reader back to the first skipped word", async () => {
  await teacherTake("en");
  await dispatch({ type: "locked", g: g0 + 1, from: g0 }, { type: "locked", g: g0 + 6 }, at(checker("o", "suspected", { errorClass: "omitted_word", due: true }), g0 + 3));
  expect(screen.getByText("You skipped ahead. Go back to")).toBeTruthy();
  expect(screen.getByLabelText(`Start again from ${word(g0 + 3)}`)).toBeTruthy();
});

test("a Teacher take stopped without ever finding the reader says so, instead of an empty summary", async () => {
  await teacherTake("en", true);
  await dispatch({ type: "tracker", state: "lost" });
  jest.mocked(stopRecitation).mockImplementation(async () => {
    reciteStore.dispatch({ type: "stop" });
    reciteStore.dispatch({ type: "stopped" });
    return { words: 0, mistakes: 0, hints: 0, review: 0, pages: [], hide: true, pronunciation: { total: 0, byGroup: {} } };
  });
  await fireEvent.press(screen.getByText("Stop (test)"));
  expect(screen.getByText("Couldn't find where you were reciting")).toBeTruthy();
  expect(screen.queryByText("Summary (test)")).toBeNull();
});

test("a hide-mode take that found the reader still ends on its summary", async () => {
  await teacherTake("en", true);
  await dispatch({ type: "tracker", state: "locked" }, { type: "locked", g: g0 + 1, from: g0 });
  jest.mocked(stopRecitation).mockImplementation(async () => {
    reciteStore.dispatch({ type: "stop" });
    reciteStore.dispatch({ type: "stopped" });
    return { words: 2, mistakes: 0, hints: 0, review: 0, pages: [2], hide: true, pronunciation: undefined };
  });
  await fireEvent.press(screen.getByText("Stop (test)"));
  expect(screen.getByText("Summary (test)")).toBeTruthy();
  expect(screen.queryByText("Couldn't find where you were reciting")).toBeNull();
});
