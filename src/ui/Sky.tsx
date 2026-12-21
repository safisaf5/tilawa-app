/**
 * The Fajr sky, drawn in three states that cross-fade: night, first light, dawn. It is the app's one piece of scenery:
 * the welcome, the khatma panel and About. Everything here is decoration and stays out of the accessibility tree.
 */
import { memo, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { motion } from "./motion";

/** Colours from the top of the sky down to the horizon, as [offset, colour]. */
export const SKIES = {
  night: [
    [0, "#030408"],
    [0.55, "#0A0F24"],
    [1, "#182250"],
  ],
  first: [
    [0, "#0C1330"],
    [0.5, "#35427C"],
    [0.82, "#B9AFBC"],
    [1, "#F1CB8E"],
  ],
  dawn: [
    [0, "#3F5096"],
    [0.45, "#A6B2DA"],
    [0.8, "#F1E2BE"],
    [1, "#FCE7C0"],
  ],
} as const;

export type SkyName = keyof typeof SKIES;

/** The dawn light itself, for glows and the sun. */
export const SUN = "#F6C777";

const SKY_GRADIENT: Record<SkyName, string> = {
  night: `linear-gradient(to bottom, ${SKIES.night.map(([o, c]) => `${c} ${Math.round(o * 100)}%`).join(", ")})`,
  first: `linear-gradient(to bottom, ${SKIES.first.map(([o, c]) => `${c} ${Math.round(o * 100)}%`).join(", ")})`,
  dawn: `linear-gradient(to bottom, ${SKIES.dawn.map(([o, c]) => `${c} ${Math.round(o * 100)}%`).join(", ")})`,
};

function hexRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function SkyFill({ sky, width, height }: { sky: SkyName; width: number; height: number }) {
  return <View style={{ width, height, backgroundImage: SKY_GRADIENT[sky] }} />;
}

/** A fixed scatter of stars over the upper sky, in unit coordinates: the same sky every time, thinning toward the horizon. */
const STARS = (() => {
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 46 }, () => {
    const y = next() ** 1.7;
    return { x: next(), y: y * 0.86, r: 0.5 + next() * 0.9, o: (0.25 + next() * 0.65) * (1 - y * 0.6) };
  });
})();

/** The stars, in two sets that brighten and dim against each other, slowly: the sky is never quite still. */
export const Stars = memo(function Stars({ width, height }: { width: number; height: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (motion.reduced) return;
    t.set(withRepeat(withTiming(1, { duration: 2800, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(t);
  }, [t]);
  const one = useAnimatedStyle(() => ({ opacity: 0.5 + 0.5 * t.get() }));
  const other = useAnimatedStyle(() => ({ opacity: 1 - 0.5 * t.get() }));
  return (
    <View style={{ width, height }}>
      {[one, other].map((style, set) => (
        <Animated.View key={set} style={[{ position: "absolute" }, style]}>
          <Svg width={width} height={height}>
            {STARS.map((s, i) => (i % 2 === set ? <Circle key={i} cx={s.x * width} cy={s.y * height} r={s.r} fill="#F4EEDC" opacity={s.o} /> : null))}
          </Svg>
        </Animated.View>
      ))}
    </View>
  );
});

/** The sun's disc. Whatever it sits behind (the ground, a panel's edge) cuts it to a rising half. */
export function Sun({ r }: { r: number }) {
  return <View style={{ width: r * 2, height: r * 2, borderRadius: r, backgroundColor: "#FFE3A6" }} />;
}

/** A round light that falls off to nothing: the sun behind the horizon, the glow under a listening mic. */
export function Glow({ size, color = SUN, core = 0.9 }: { size: number; color?: string; core?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        backgroundImage: `radial-gradient(circle closest-side at 50% 50%, ${hexRgba(color, core)} 0%, ${hexRgba(color, core * 0.45)} 35%, ${hexRgba(color, core * 0.12)} 70%, ${hexRgba(color, 0)} 100%)`,
      }}
    />
  );
}

/**
 * The sky at a point between night (0) and dawn (1), with the sun rising behind its lower edge. It starts at night
 * and comes up to `at` when it appears. Fills its parent, which clips it.
 */
export const SkyAt = memo(function SkyAt({ at, width, height }: { at: number; width: number; height: number }) {
  const to = Math.min(1, Math.max(0, at));
  const f = useSharedValue(motion.reduced ? to : 0);
  useEffect(() => {
    f.set(motion.reduced ? to : withDelay(80, withTiming(to, { duration: 380 + 380 * to, easing: Easing.out(Easing.cubic) })));
  }, [to, f]);
  const glow = width * 1.2;
  const disc = Math.min(width * 0.11, 56);
  const first = useAnimatedStyle(() => ({ opacity: Math.min(1, f.get() * 2) }));
  const dawn = useAnimatedStyle(() => ({ opacity: Math.max(0, f.get() * 2 - 1) }));
  const stars = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - f.get() * 1.6) }));
  // The glow's centre climbs from below the edge to just above it, and it widens as it comes.
  const light = useAnimatedStyle(() => ({
    opacity: 0.35 + f.get() * 0.65,
    transform: [{ translateY: (0.5 - f.get()) * height * 0.5 }, { scale: (0.7 + f.get() * 0.5) / 1.2 }],
  }));
  // The disc clears the lower edge only in the second half of the way.
  const sun = useAnimatedStyle(() => ({ opacity: Math.max(0, f.get() * 2 - 1), transform: [{ translateY: (1 - f.get()) * 2 * disc }] }));
  return (
    <View style={{ position: "absolute", top: 0, left: 0, width, height }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SkyFill sky="night" width={width} height={height} />
      <Animated.View style={[styles.layer, first]}>
        <SkyFill sky="first" width={width} height={height} />
      </Animated.View>
      <Animated.View style={[styles.layer, dawn]}>
        <SkyFill sky="dawn" width={width} height={height} />
      </Animated.View>
      <Animated.View style={[styles.layer, stars]}>
        <Stars width={width} height={height} />
      </Animated.View>
      <Animated.View style={[styles.layer, { left: (width - glow) / 2, top: height - glow / 2 }, light]}>
        <Glow size={glow} />
      </Animated.View>
      <Animated.View style={[styles.layer, { left: width / 2 - disc, top: height - disc }, sun]}>
        <Sun r={disc} />
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({ layer: { position: "absolute", top: 0, left: 0 } });
