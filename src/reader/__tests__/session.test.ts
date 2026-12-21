/* eslint-disable @typescript-eslint/no-require-imports -- a jest.mock factory reaches the store lazily */
import type { CheckerEvent } from "@tilawa/core";
import { notificationAsync } from "expo-haptics";
import { days } from "../../progress";
import { beep, chime } from "../../recite/chime";
import { reciteStore } from "../../recite/store";
import { setSettings } from "../../ui/settings";
import { startTake } from "../../recite/take";
import { GROUP_CLASSES } from "../../recite/pronunciation";
import { startRecitation, stopRecitation } from "../session";

jest.mock("expo-haptics", () => ({ notificationAsync: jest.fn(async () => {}), NotificationFeedbackType: { Error: "error" } }));
jest.mock("expo-keep-awake", () => ({ activateKeepAwakeAsync: async () => {}, deactivateKeepAwake: () => {} }));
jest.mock("expo-network", () => ({ addNetworkStateListener: () => ({ remove() {} }) }));
jest.mock("../../recite/engine", () => ({ MODEL_LABEL: "lite 1-int8" }));
jest.mock("../../recite/take", () => ({
  startTake: jest.fn(),
  stopTake: async () => (require("../../recite/store") as typeof import("../../recite/store")).reciteStore.dispatch({ type: "stopped" }),
  playAttempt: async () => {},
}));
jest.mock("../../recite/chime", () => ({ beep: jest.fn(), chime: jest.fn() }));

const TZ = process.env.TZ;
beforeAll(() => (process.env.TZ = "America/New_York"));
afterAll(() => (process.env.TZ = TZ));
afterEach(() => jest.useRealTimers());

const at = (d: number, h: number, min: number) => new Date(2026, 10, d, h, min).getTime();

test("a take paused across midnight credits each day only the time it was recited", async () => {
  reciteStore.dispatch({ type: "start", at: at(27, 23, 50) });
  reciteStore.dispatch({ type: "listening" });
  reciteStore.dispatch({ type: "pause", reason: "background", at: at(27, 23, 55) });
  reciteStore.dispatch({ type: "resume", at: at(28, 0, 5) });
  jest.useFakeTimers({ now: at(28, 0, 10) });
  await stopRecitation();
  const byDay = days("2026-11-27");
  expect(byDay.get("2026-11-27")?.reciteMs).toBe(5 * 60_000);
  expect(byDay.get("2026-11-28")?.reciteMs).toBe(5 * 60_000);
});

test("a mistake or confirmed v5 pronunciation note buzzes once when it first shows", () => {
  const e = (id: string, state: CheckerEvent["state"], extra: Partial<CheckerEvent> = {}): CheckerEvent =>
    ({ type: "checker", v: 1, id, timeMs: 0, state, errorClass: "omitted_word", location: { surah: 1, ayah: 1, word: 1 }, confidence: 1, ...extra });
  reciteStore.dispatch({ type: "start", at: 0, pronunciation: true });
  reciteStore.dispatch({ type: "listening" });
  reciteStore.dispatch({ type: "checker", sessionId: "s", event: e("1", "suspected"), g: 4 });
  expect(notificationAsync).not.toHaveBeenCalled();
  reciteStore.dispatch({ type: "checker", sessionId: "s", event: e("1", "suspected", { due: true }), g: 4 });
  reciteStore.dispatch({ type: "checker", sessionId: "s", event: e("1", "confirmed"), g: 4 });
  reciteStore.dispatch({ type: "checker", sessionId: "s", event: e("2", "confirmed", { errorClass: "ghunna" }), g: 6 });
  expect(notificationAsync).toHaveBeenCalledTimes(2);
});

test("Teacher mode beeps at a skip it holds, whatever the sound setting, in place of the chime", () => {
  const e = (id: string, errorClass: CheckerEvent["errorClass"], extra: Partial<CheckerEvent> = {}): CheckerEvent =>
    ({ type: "checker", v: 1, id, timeMs: 0, state: "confirmed", errorClass, location: { surah: 1, ayah: 1, word: 1 }, confidence: 1, ...extra });
  const show = (event: CheckerEvent, g: number) => reciteStore.dispatch({ type: "checker", sessionId: "t", event, g });
  setSettings({ sound: true });
  reciteStore.dispatch({ type: "start", at: 0, teacher: true });
  reciteStore.dispatch({ type: "listening" });
  show(e("1", "omitted_word", { state: "suspected", due: true }), 4);
  expect([jest.mocked(beep).mock.calls.length, jest.mocked(chime).mock.calls.length]).toEqual([1, 0]);
  reciteStore.dispatch({ type: "skip" });
  // A wrong word gets the chime (the sound is on), and no beep.
  show(e("2", "wrong_word"), 8);
  expect([jest.mocked(beep).mock.calls.length, jest.mocked(chime).mock.calls.length]).toEqual([1, 1]);
  reciteStore.dispatch({ type: "skip" });
  setSettings({ sound: false });
  show(e("3", "skipped_passage", { state: "suspected", due: true }), 12);
  expect([jest.mocked(beep).mock.calls.length, jest.mocked(chime).mock.calls.length]).toEqual([2, 1]);
  reciteStore.dispatch({ type: "stopped" });
});

test.each([
  ["easy", { confirm: { after: "delay", ms: 2000 }, pronunciation: false }],
  ["normal", { confirm: { after: "next-word" }, pronunciation: { classes: [...GROUP_CLASSES.letters, ...GROUP_CLASSES.vowels, ...GROUP_CLASSES.madd] } }],
  ["strict", { confirm: { after: "next-word" }, pronunciation: { slipNeed: 5.5, articulatoryBelow: 0.25, gemProbBelow: 0.28 } }],
] as const)("starting a recitation passes the %s policy to the engine", async (checkingLevel, policy) => {
  setSettings({ checkingLevel, contributor: "test" });
  await startRecitation(1);
  expect(startTake).toHaveBeenLastCalledWith(expect.objectContaining({ policy }));
});
