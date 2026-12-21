import { addTime, days, lastDays } from "..";

// A zone with daylight saving: 2026-03-08 is 23 hours long and 2026-11-01 is 25.
const TZ = process.env.TZ;
beforeAll(() => (process.env.TZ = "America/New_York"));
afterAll(() => (process.env.TZ = TZ));

const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min).getTime();

test("time that runs past midnight is split between the two days", () => {
  addTime("recite", 20 * 60_000, at(2026, 11, 28, 0, 10)); // 23:50 → 00:10
  const byDay = days("2026-11-27");
  expect(byDay.get("2026-11-27")?.reciteMs).toBe(10 * 60_000);
  expect(byDay.get("2026-11-28")?.reciteMs).toBe(10 * 60_000);
});

test("the calendar steps one civil date at a time across daylight saving changes", () => {
  const spring = lastDays(4, new Date(2026, 2, 9, 0, 30));
  expect(spring).toEqual(["2026-03-06", "2026-03-07", "2026-03-08", "2026-03-09"]);
  const fall = lastDays(4, new Date(2026, 10, 2, 23, 30));
  expect(fall).toEqual(["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
});
