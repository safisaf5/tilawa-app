import type { PronunciationErrorClass } from "@tilawa/core";
import { enabledGroups, GROUP_CLASSES, GROUPS, groupOf, isPronunciation, pronunciationPolicy, sessionPolicyForLevel, slipOf } from "../pronunciation";

/** Every class `@tilawa/core` can report in Pronunciation Mode. */
const ALL: PronunciationErrorClass[] = [
  "short_vowel",
  "long_vowel",
  "vowel_length",
  "consonant_h_ha",
  "consonant_ain_hamza",
  "consonant_sad_sin",
  "consonant_dad_dal",
  "consonant_ta_ta",
  "consonant_qaf_kaf",
  "consonant_dhal_zay",
  "consonant_tha_sin",
  "consonant_zha_dhal",
  "consonant_kha_ha",
  "consonant_shin_sin",
  "consonant_other",
  "missing_shadda",
  "madd_natural",
  "tafkheem",
  "ghunna",
  "qalqalah",
];

test("every SDK pronunciation class belongs to exactly one group, and memorization classes to none", () => {
  const grouped = GROUPS.flatMap((g) => GROUP_CLASSES[g]);
  expect([...grouped].sort()).toEqual([...ALL].sort());
  for (const c of ALL) expect(isPronunciation(c)).toBe(true);
  for (const c of ["wrong_word", "omitted_word", "added_word", "skipped_passage"] as const) {
    expect(isPronunciation(c)).toBe(false);
    expect(groupOf(c)).toBeUndefined();
  }
  expect(groupOf("consonant_qaf_kaf")).toBe("letters");
  expect(groupOf("missing_shadda")).toBe("vowels");
});

test("the policy is off unless the switch is on and a group is chosen", () => {
  expect(pronunciationPolicy(false, [...GROUPS])).toBe(false);
  expect(pronunciationPolicy(true, [])).toBe(false);
  expect(pronunciationPolicy(true, ["nonsense"])).toBe(false);
});

test("every group on is the SDK's calibrated default; a subset names exactly its classes", () => {
  expect(pronunciationPolicy(true, [...GROUPS])).toBe(true);
  expect(pronunciationPolicy(true, ["ghunna", "vowels", "stale-group"])).toEqual({
    classes: ["short_vowel", "long_vowel", "vowel_length", "missing_shadda", "ghunna"],
  });
});

test("stored groups keep their fixed order and drop anything unknown", () => {
  expect(enabledGroups(["qalqalah", "letters", "old"])).toEqual(["letters", "qalqalah"]);
});

test("a slip is the one letter or vowel that differs, never the phoneme strings", () => {
  expect(slipOf("قaاl", "كaاl")).toEqual({ expected: "ق", heard: "ك" });
  expect(slipOf("بiسم", "بuسم")).toEqual({ expected: "i", heard: "u" });
  expect(slipOf("بiسم", "بuسن")).toBeNull(); // two differences
  expect(slipOf("بiسم", "بiسم")).toBeNull();
  expect(slipOf("بiسم", "بiس")).toBeNull();
  expect(slipOf("بAسم", "بIسم")).toEqual({ expected: "A", heard: "I" });
  expect(slipOf("Qāɫ", "كāɫ")).toEqual({ expected: "ق", heard: "ك" }); // v6 symbols
  expect(slipOf("بāسم", "بīسم")).toEqual({ expected: "A", heard: "I" });
  expect(slipOf(undefined, "ك")).toBeNull();
});

test("Strict retains thresholds for custom groups and respects disabled checks", () => {
  expect(sessionPolicyForLevel("strict", true, ["ghunna"])).toEqual({
    confirm: { after: "next-word" },
    pronunciation: { classes: ["ghunna"] },
  });
  expect(sessionPolicyForLevel("strict", false, GROUPS).pronunciation).toBe(false);
  expect(sessionPolicyForLevel("strict", true, []).pronunciation).toBe(false);
  expect(sessionPolicyForLevel("easy", true, ["madd"])).toEqual({
    confirm: { after: "delay", ms: 2000 }, pronunciation: { classes: ["madd_natural"] },
  });
});
