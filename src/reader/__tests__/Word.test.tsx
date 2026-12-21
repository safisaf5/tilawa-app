import type { CheckerEvent } from "@tilawa/core";
import { act, render, screen } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";
import { reciteStore } from "../../recite/store";
import { palettes } from "../../ui/theme";
import { Word } from "../Word";

jest.mock("react-native-svg", () => ({ __esModule: true, default: () => null, Circle: () => null, Path: () => null }));

const LABEL = "A mistake on a hidden word";
const word = () => <Word g={5} text="raheem" size={28} lineHeight={60} c={palettes.light} onMistake={() => {}} hiddenMistake={LABEL} />;
const visible = { includeHiddenElements: false };

test("hide mode takes a hidden word out of what a screen reader can reach, keeping its place", async () => {
  reciteStore.dispatch({ type: "hide", on: true });
  await render(word());
  expect(screen.queryByText("raheem", visible)).toBeNull();
  expect(screen.getByText("raheem", { includeHiddenElements: true })).toBeTruthy(); // still laid out

  await act(async () => reciteStore.dispatch({ type: "hide", on: false }));
  expect(screen.getByText("raheem", visible)).toBeTruthy();
});

test("hide mode uncovers a word with a mistake, in the checker colour, so the reader sees what they missed", async () => {
  const e: CheckerEvent = { type: "checker", v: 1, id: "1", timeMs: 0, state: "confirmed", errorClass: "skipped_passage", location: { surah: 1, ayah: 3, word: 1 }, confidence: 1 };
  reciteStore.dispatch({ type: "hide", on: true });
  reciteStore.dispatch({ type: "start", at: 0 });
  reciteStore.dispatch({ type: "checker", sessionId: "s", event: e, g: 5 });
  await render(word());
  const text = screen.getByText("raheem", visible);
  expect(StyleSheet.flatten(text.props.style).color).toBe(palettes.light.checker);
  expect(screen.getByRole("button", visible)).toBeTruthy();
});

test("on Android, word text flanks the word with non-breaking guard spaces and negative margin so overhanging glyphs are not clipped", async () => {
  const prev = Platform.OS;
  Platform.OS = "android";
  try {
    reciteStore.dispatch({ type: "hide", on: false });
    await render(word());
    const text = screen.getByLabelText("raheem");
    const flat = Object.assign({}, ...(Array.isArray(text.props.style) ? text.props.style : [text.props.style]));
    expect(flat.marginHorizontal).toBeLessThanOrEqual(-28 * 0.28);
    expect(flat.backgroundColor).toBeUndefined();
  } finally {
    Platform.OS = prev;
  }
});

test("a pronunciation note is a button that says it is a note", async () => {
  const e: CheckerEvent = { type: "checker", v: 1, id: "n", timeMs: 0, state: "confirmed", errorClass: "ghunna", location: { surah: 1, ayah: 1, word: 1 }, confidence: 1 };
  reciteStore.dispatch({ type: "hide", on: false });
  reciteStore.dispatch({ type: "start", at: 0, pronunciation: true });
  reciteStore.dispatch({ type: "checker", sessionId: "s", event: e, g: 5 });
  const onMistake = jest.fn();
  await render(<Word g={5} text="raheem" size={28} lineHeight={60} c={palettes.light} onMistake={onMistake} noteHint="Pronunciation note" />);
  const button = screen.getByRole("button");
  expect(button.props.accessibilityHint).toBe("Pronunciation note");
  await act(async () => button.props.onPress());
  expect(onMistake).toHaveBeenCalledWith(5);
});
