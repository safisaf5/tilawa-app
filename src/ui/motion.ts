import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";
import { Easing, withTiming } from "react-native-reanimated";

/** The system's Reduce Motion setting, kept current: animation that isn't needed to follow the reciter reads it. */
export const motion = { reduced: false };
const listeners = new Set<() => void>();
const setReduced = (on: boolean) => {
  if (motion.reduced === on) return;
  motion.reduced = on;
  for (const l of listeners) l();
};
AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Reactive Reduce Motion flag so components mounted before the initial async query resolves still update. */
export const useReducedMotion = () => useSyncExternalStore(subscribe, () => motion.reduced);

/** An arrival: quick out of the gate, a clean settle without a long dead tail. */
export const EASE = Easing.bezier(0.2, 0.9, 0.25, 1);
/** An exit: starts moving immediately instead of easing in slowly. */
export const EXIT_EASE = Easing.out(Easing.cubic);
/** Tactile press-down: instant give under the finger. */
export const PRESS_EASE = Easing.out(Easing.quad);
/** What follows a finger or answers a press: critically damped (no bounce), crisp settle. */
export const SPRING = { damping: 38, stiffness: 420, mass: 0.85 };

/** Enter by fading in over a short slide from `dy` points away (negative: from above). */
export const rise = (dy: number) => () => {
  "worklet";
  const offset = motion.reduced ? 0 : dy;
  return {
    initialValues: { opacity: 0, transform: [{ translateY: offset }] },
    animations: {
      opacity: withTiming(1, { duration: 130 }),
      transform: [{ translateY: withTiming(0, { duration: offset ? 190 : 0, easing: EASE }) }],
    },
  };
};

/** Leave the way `rise` came, faster. */
export const sink = (dy: number) => () => {
  "worklet";
  const offset = motion.reduced ? 0 : dy;
  return {
    initialValues: { opacity: 1, transform: [{ translateY: 0 }] },
    animations: {
      opacity: withTiming(0, { duration: 100 }),
      transform: [{ translateY: withTiming(offset, { duration: offset ? 130 : 0, easing: EXIT_EASE }) }],
    },
  };
};
