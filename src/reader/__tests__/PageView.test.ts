import { inView, offsetOf } from "../follow";
import { pageMetrics } from "../PageView";

jest.mock("react-native-svg", () => ({ __esModule: true, default: () => null, Circle: () => null, Path: () => null }));

const BARS = { top: 90, bottom: 106 };

test("an upright page fits the screen", () => {
  const m = pageMetrics({ width: 1032, height: 1376, ...BARS }, 15);
  expect(m.height).toBe(1376);
  expect(15 * m.rowH).toBeLessThan(1376 - BARS.top - BARS.bottom);
});

test("a wide page fills its lines with larger text and grows to scroll", () => {
  const upright = pageMetrics({ width: 1032, height: 1376, ...BARS }, 15);
  const wide = pageMetrics({ width: 1376, height: 1032, ...BARS }, 15);
  // A printed line is 17 font sizes wide; anything smaller spreads its words apart.
  expect(wide.size * 17).toBeCloseTo(wide.width);
  expect(wide.size).toBeGreaterThan(upright.size);
  expect(wide.height).toBeGreaterThanOrEqual(15 * wide.rowH + BARS.top + BARS.bottom);
});

test("the current word scrolls only once it leaves the upper part of the screen", () => {
  const viewport = { height: 1000, top: 90 };
  expect(inView(400, viewport)).toBe(true);
  expect(inView(700, viewport)).toBe(false);
  expect(offsetOf(1200, viewport)).toBe(900);
  expect(offsetOf(20, viewport)).toBe(0);
});
