import { useSyncExternalStore } from "react";
import { initialState, reduce, wordFlags } from "./state";
import type { ReciteAction, ReciteState } from "./state";

let state: ReciteState = initialState;
const listeners = new Set<() => void>();

export const reciteStore = {
  get: () => state,
  dispatch(a: ReciteAction) {
    const next = reduce(state, a);
    if (next === state) return;
    state = next;
    for (const l of listeners) l();
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

export const useRecite = <T>(select: (s: ReciteState) => T): T =>
  useSyncExternalStore(reciteStore.subscribe, () => select(state));

/** One word's flags: a position change re-renders only the words whose flags changed. */
export const useWordFlags = (g: number, marker?: boolean): number =>
  useSyncExternalStore(reciteStore.subscribe, () => wordFlags(state, g, marker));
