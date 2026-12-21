import { role, turnSheet } from "../PageTurn";

test.each([402, 430, 360])("a turn of a %i-wide page starts at 0, ends at w, and fades in and out cleanly", (w) => {
  const start = turnSheet(0, w);
  expect(start.x).toBe(0);
  expect(start.edge).toBe(0);

  const mid = turnSheet(0.5, w);
  expect(mid.x).toBeCloseTo(w / 2);
  expect(mid.edge).toBe(1);

  const end = turnSheet(1, w);
  expect(end.x).toBe(w);
  expect(end.edge).toBe(0);

  let last = -Infinity;
  for (let d = 0; d <= 1.0001; d += 0.05) {
    const s = turnSheet(d, w);
    expect(s.x).toBeGreaterThan(last);
    expect(s.edge).toBeGreaterThanOrEqual(0);
    expect(s.edge).toBeLessThanOrEqual(1);
    last = s.x;
  }
});

test("role identifies only the turning leaf (+d) and the page beneath (-d)", () => {
  expect(role(301.4, 301, 604)).toBeCloseTo(0.4);
  expect(role(301.4, 302, 604)).toBeCloseTo(-0.6);
  expect(role(301.4, 300, 604)).toBe(0);
  expect(role(301.4, 303, 604)).toBe(0);
  // Rest and overscroll return 0.
  expect(role(301, 301, 604)).toBe(0);
  expect(role(-0.2, 0, 604)).toBe(0);
  expect(role(603.2, 603, 604)).toBe(0);
});
