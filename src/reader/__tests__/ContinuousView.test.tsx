import { act, render, screen } from "@testing-library/react-native";
import { createRef } from "react";
import { arabicDigits } from "../../quran";
import { palettes } from "../../ui/theme";
import { ContinuousView } from "../ContinuousView";
import type { PagerHandle } from "../PageView";

jest.mock("react-native-svg", () => ({ __esModule: true, default: () => null, Circle: () => null, Path: () => null }));

/** The page numbers continuous mode draws at the start of each Mushaf page, in list order. */
const folios = () => screen.getAllByText(/^[٠-٩]+$/).map((e) => e.props.children);

test("an explicit jump lands on its page even when that page is already loaded", async () => {
  const pager = createRef<PagerHandle>();
  const noop = () => {};
  const onPage = jest.fn();
  await render(
    <ContinuousView ref={pager} page={10} frame={{ width: 400, height: 800, top: 0, bottom: 0 }} size={28} c={palettes.light} onPage={onPage} onTap={noop} onMistake={noop} />,
  );
  expect(folios()[0]).toBe(arabicDigits(10));
  await act(async () => pager.current!.jump(12));
  expect(folios()[0]).toBe(arabicDigits(12));
  expect(onPage).toHaveBeenLastCalledWith(12);
});
