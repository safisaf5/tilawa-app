import { heatmap, heatOf, recordMemorization } from "..";

test("a page whose only result is a skipped āyah's mistake is tested, and not clean", () => {
  expect(heatOf(1, 0)).toBe("many");
  recordMemorization([{ page: 3, words: 0, mistakes: 1 }]);
  expect(heatmap()[2]).toBe("many");
});

test("a page recited without mistakes is clean; one never tested stays so", () => {
  recordMemorization([{ page: 4, words: 120, mistakes: 0 }]);
  expect(heatmap()[3]).toBe("clean");
  expect(heatmap()[4]).toBe("never");
});
