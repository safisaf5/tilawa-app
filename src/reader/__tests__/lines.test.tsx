import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { quran } from "../../quran/data";
import { palettes } from "../../ui/theme";
import { JustifiedLine } from "../lines";

jest.mock("react-native-svg", () => ({ __esModule: true, default: () => null, Circle: () => null, Path: () => null }));

const TOKENS = [0, 1, 2, 3];
const ink = { size: 22, lineHeight: 40, c: palettes.light };
const layout = async (width: number) => {
  for (const g of TOKENS) await fireEvent(screen.getByText(quran.wordText(g)).parent!, "layout", { nativeEvent: { layout: { width } } });
};
const scale = () => (StyleSheet.flatten((screen.toJSON() as unknown as { props: { style: object } }).props.style) as { transform: { scaleX: number }[] }).transform[0].scaleX;

test("a tight line keeps its width when its words only round to other pixels, and refits when they really change", async () => {
  const { rerender } = await render(<JustifiedLine tokens={TOKENS} ink={ink} width={90} height={40} />);
  await layout(25);
  expect(scale()).toBeCloseTo(0.9);
  await layout(25.5); // one pixel at the 2x density Jest reports
  expect(scale()).toBeCloseTo(0.9);
  await layout(30);
  expect(scale()).toBeCloseTo(0.75);
  await rerender(<JustifiedLine tokens={TOKENS} ink={ink} width={60} height={40} />); // the words only move
  await layout(30);
  expect(scale()).toBeCloseTo(0.5);
});

test("a line far too wide shrinks as a whole, so its letters lose at most 5% of their width", async () => {
  await render(<JustifiedLine tokens={TOKENS} ink={ink} width={80} height={40} />);
  await layout(25);
  const [{ scaleX }, { scaleY }] = (StyleSheet.flatten((screen.toJSON() as unknown as { props: { style: object } }).props.style) as unknown as { transform: [{ scaleX: number }, { scaleY: number }] }).transform;
  expect(scaleX).toBeCloseTo(0.8);
  expect(scaleX / scaleY).toBeCloseTo(0.95);
});
