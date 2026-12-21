import { QUIET_MS, STALL_MS, stalled } from "../prompt";

test("a stall is no progress for STALL_MS and no voice for QUIET_MS", () => {
  expect(stalled(STALL_MS, 0, 0)).toBe(true);
  expect(stalled(STALL_MS - 1, 0, 0)).toBe(false); // still moving recently
  expect(stalled(STALL_MS, 0, STALL_MS - QUIET_MS + 1)).toBe(false); // still speaking
  expect(stalled(STALL_MS * 2, 0, STALL_MS)).toBe(true); // stopped speaking long ago, nothing moved
});

test("after a prompt (counted as a move) the next waits another STALL_MS", () => {
  const prompted = STALL_MS;
  expect(stalled(prompted + STALL_MS - 1, prompted, 0)).toBe(false);
  expect(stalled(prompted + STALL_MS, prompted, 0)).toBe(true);
});
