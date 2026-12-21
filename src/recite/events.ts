import type { EngineEvent, WordRef } from "@tilawa/core";
import type { ReciteAction } from "./state";

/**
 * Maps one engine event to a state action. A position counts while `locked`, at the most recently recited word.
 *
 * In a memorization session it also counts while `ambiguous` if the best candidate lies in the declared passage's
 * opening (`passage`, first and last `g`; its first OPENING words): the SDK keeps a passage's opening ambiguous when its
 * words repeat elsewhere in the Quran (Al-Fātiḥah 1:1 to 1:3:1 never lock), though the reader declared where they are.
 * Further in, an ambiguous candidate is a guess: a take rolling into Al-Baqarah on the tail of Al-Fātiḥah's audio got
 * `ambiguous 2:17:7`, three pages on. See docs/sdk-findings.md.
 */
const OPENING = 16;

export function actionOf(
  e: EngineEvent,
  gOf: (ref: WordRef) => number | null,
  sessionId: string,
  passage?: readonly [number, number],
): ReciteAction | null {
  if (e.type === "position") {
    const best = e.observed[0];
    if (!best) return null;
    const g = gOf(best.word);
    if (g === null) return null;
    const opening = !!passage && g >= passage[0] && g <= Math.min(passage[1], passage[0] + OPENING - 1);
    if (e.state !== "locked" && !(e.state === "ambiguous" && opening)) return null;
    return { type: "locked", g, from: gOf(best.span.start) ?? undefined };
  }
  if (e.type === "checker") {
    const g = gOf(e.location);
    return g === null ? null : { type: "checker", sessionId, event: e, g };
  }
  return null;
}
