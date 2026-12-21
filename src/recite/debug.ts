/**
 * Debug view's data: what each stage of the engine said, on one clock (take ms), so a wrong mark can be traced to the
 * stage that went wrong. The listener's phonemes (`heard`), the tracker's position (`pos`, one entry per change of state
 * or word) and every checker event (`chk`). Filled by the take only while the Debug setting is on.
 */
import { useSyncExternalStore } from "react";
import type { CheckerState, ErrorClass, PhonemeEvidence, TrackerState } from "@tilawa/core";

export type DebugEntry =
  | { kind: "heard"; t: number; p: string; conf: number }
  | { kind: "pos"; t: number; state: TrackerState; g: number | null; expected: number | null; confidence: number }
  | {
      kind: "chk";
      t: number;
      id: string;
      state: CheckerState;
      errorClass: ErrorClass;
      g: number | null;
      expected?: string;
      observed?: string;
      confidence: number;
      due?: boolean;
    }
  | { kind: "session"; t: number; mode: "memorization" | "free"; passage?: string };

/** ponytail: fixed cap, oldest dropped; a long take's start falls off (raise it, or page to disk, if that matters). */
const CAP = 3000;

let entries: readonly DebugEntry[] = [];
const listeners = new Set<() => void>();
let queued = false;

/** Listeners hear at most once per frame: the listener emits ~25 phonemes a second. */
function notify() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    for (const l of listeners) l();
  });
}

export const debugStore = {
  get: () => entries,
  add(...e: DebugEntry[]) {
    if (!e.length) return;
    const next = entries.concat(e);
    entries = next.length > CAP ? next.slice(next.length - CAP) : next;
    notify();
  },
  clear() {
    entries = [];
    notify();
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

export const useDebug = () => useSyncExternalStore(debugStore.subscribe, debugStore.get);

/** The listener's decoded phonemes in `evidence`, on the take clock (`at` is the session's 0). */
export const heardOf = (evidence: readonly PhonemeEvidence[], at: number): DebugEntry[] =>
  evidence.flatMap((e) => e.phonemes.map((ph) => ({ kind: "heard" as const, t: at + ph.start * e.frameMs, p: ph.p, conf: ph.conf })));
