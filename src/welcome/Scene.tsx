/**
 * The welcome's scenery: a city at fajr, drawn in depth layers behind the pages. As the pages are swiped the sky goes
 * from night to dawn, and the whole city answers to it: the layers slide at their own speeds (the nearer, the
 * faster), the stars fade, the moon sets, mist gathers and lights up, the windows go dark one by one, and on the last
 * page the sun clears the mosque. Every layer is drawn once; the swipe only moves and fades them.
 */
import { memo, useEffect, useMemo } from "react";
import { I18nManager, StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming } from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { motion, SPRING } from "../ui/motion";
import { Glow, SkyFill } from "../ui/Sky";
import { buildScene, crescent, glint, LANTERN, mistBanks, SPEED, STARS } from "./skyline";
import type { Layer, Light } from "./skyline";

/** Each layer's colour at night and at dawn: far things pale into the haze as the light comes, near things stay dark. */
const TINT = {
  hills: ["#0F1527", "#ADB1C0"],
  far: ["#0B0F1C", "#898FA3"],
  mid: ["#060912", "#505871"],
  near: ["#030409", "#222940"],
} as const;
/** How far a layer has turned from its night colour to its dawn one, along the swipe. */
const TURN = { at: [0, 1, 2], to: [0, 0.32, 1] };
const WINDOW = "#FFC96B";
const STAR_TINTS = ["#F4EEDC", "#FFE2B0", "#D9EEF5"];
/** How far below the horizon each layer's foot is drawn, hidden by the ground. */
const SINK = 10;

/** A layer's slide across the swipe. Under Reduce Motion nothing travels. */
function useParallax(sky: SharedValue<number>, speed: number, width: number) {
  const still = motion.reduced;
  return useAnimatedStyle(() => ({ transform: [{ translateX: still ? 0 : -sky.get() * speed * width }] }));
}

/** A slow back-and-forth from 0 to 1, or 0 held still under Reduce Motion. */
function useLoop(ms: number, reverse = true) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (motion.reduced) return;
    t.set(withRepeat(withTiming(1, { duration: ms, easing: reverse ? Easing.inOut(Easing.sin) : Easing.linear }), -1, reverse));
    return () => cancelAnimation(t);
  }, [t, ms, reverse]);
  return t;
}

export const Scene = memo(function Scene({ sky, width, horizon, top }: { sky: SharedValue<number>; width: number; horizon: number; top: number }) {
  const k = Math.min(1.3, Math.max(0.85, width / 402));
  const scene = useMemo(() => buildScene(width, k), [width, k]);
  const twinkle = useLoop(5400, false);
  const drift = useLoop(17000);

  const stars = useAnimatedStyle(() => ({ opacity: interpolate(sky.get(), [0, 1, 1.6], [1, 0.4, 0], "clamp") }));
  const starsMove = useParallax(sky, SPEED.stars, width);

  // The moon sets: from high on the first page to low over the city on the last, paling as it goes.
  const still = motion.reduced;
  const moonR = 15 * k;
  const moonFrom = { x: width * 0.2, y: top + 24 };
  const moonTo = { x: width * 0.13, y: horizon - 170 * k };
  const moon = useAnimatedStyle(() => ({
    opacity: interpolate(sky.get(), [0, 1, 2], [1, 0.85, 0.5]),
    transform: still ? [] : [{ translateX: interpolate(sky.get(), [0, 2], [0, moonTo.x - moonFrom.x]) }, { translateY: interpolate(sky.get(), [0, 2], [0, moonTo.y - moonFrom.y]) }],
  }));
  const moonGlow = useAnimatedStyle(() => ({ opacity: interpolate(sky.get(), [0, 1.4], [1, 0], "clamp") }));

  // The sun: its light swells from behind the horizon, then on the last page its disc comes up behind the mosque.
  const glow = Math.min(width * 1.4, 680);
  const disc = 30 * k;
  const sunY = horizon - 128 * k;
  const sunGlow = useAnimatedStyle(() => ({
    opacity: interpolate(sky.get(), [0, 1, 2], [0.4, 0.85, 1]),
    transform: [{ scale: interpolate(sky.get(), [0, 1, 2], [0.55, 0.85, 1.2]) }],
  }));
  const sun = useAnimatedStyle(() => ({
    opacity: interpolate(sky.get(), [1, 1.45], [0, 1], "clamp"),
    transform: still ? [] : [{ translateY: interpolate(sky.get(), [1, 2], [120 * k, 0], "clamp") }],
  }));

  return (
    <View style={[StyleSheet.absoluteFill, styles.ltr, I18nManager.isRTL && styles.mirror]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Sky sky={sky} width={width} height={horizon + 26} />

      <Animated.View style={[styles.layer, stars]}>
        <Animated.View style={starsMove}>
          <StarField twinkle={twinkle} width={Math.ceil(width * (1 + 2 * SPEED.stars))} height={horizon} />
        </Animated.View>
      </Animated.View>

      <Animated.View style={[styles.layer, { left: moonFrom.x - moonR * 5, top: moonFrom.y - moonR * 5 }, moon]}>
        <Animated.View style={[styles.layer, moonGlow]}>
          <Glow size={moonR * 10} color="#DEE1E9" core={0.32} />
        </Animated.View>
        <Svg width={moonR * 10} height={moonR * 10}>
          <G x={moonR * 5} y={moonR * 5} rotation={-28}>
            <Circle r={moonR * 0.98} fill="#A1A5B4" opacity={0.12} />
            <Path d={crescent(moonR)} fill="#F6F0DD" />
          </G>
        </Svg>
      </Animated.View>

      <Animated.View style={[styles.layer, { left: (width - glow) / 2, top: horizon - glow / 2 }, sunGlow]}>
        <Glow size={glow} />
      </Animated.View>
      <Animated.View
        style={[
          styles.layer,
          {
            left: width / 2 - disc * 2,
            top: sunY - disc * 2,
            width: disc * 4,
            height: disc * 4,
            backgroundImage: "radial-gradient(circle closest-side at 50% 50%, #FFE9B8 47%, #FFDB92 50%, rgba(255,213,138,0.35) 56%, rgba(255,213,138,0) 100%)",
          },
          sun,
        ]}
      />

      <Silhouette layer={scene.hills} tint={TINT.hills} sky={sky} speed={SPEED.hills} width={width} horizon={horizon} />
      <Mist sky={sky} drift={drift} speed={SPEED.mistFar} sway={22} width={width} y={horizon - 58 * k} height={40 * k} seed={1} />
      <Silhouette layer={scene.far} tint={TINT.far} sky={sky} speed={SPEED.far} width={width} horizon={horizon} />
      <Silhouette layer={scene.mid} tint={TINT.mid} sky={sky} speed={SPEED.mid} width={width} horizon={horizon} />
      <Mist sky={sky} drift={drift} speed={SPEED.mistNear} sway={-34} width={width} y={horizon - 30 * k} height={34 * k} seed={2} />
      <Silhouette layer={scene.near} tint={TINT.near} sky={sky} speed={SPEED.near} width={width} horizon={horizon} />
    </View>
  );
});

/** The three skies, cross-faded along the swipe. */
function Sky({ sky, width, height }: { sky: SharedValue<number>; width: number; height: number }) {
  const first = useAnimatedStyle(() => ({ opacity: interpolate(sky.get(), [0, 1], [0, 1], "clamp") }));
  const dawn = useAnimatedStyle(() => ({ opacity: interpolate(sky.get(), [1, 2], [0, 1], "clamp") }));
  return (
    <>
      <SkyFill sky="night" width={width} height={height} />
      <Animated.View style={[styles.layer, first]}>
        <SkyFill sky="first" width={width} height={height} />
      </Animated.View>
      <Animated.View style={[styles.layer, dawn]}>
        <SkyFill sky="dawn" width={width} height={height} />
      </Animated.View>
    </>
  );
}

/** The stars in two sets that brighten and dim out of step, over a faint band of the galaxy. */
function StarField({ twinkle, width, height }: { twinkle: SharedValue<number>; width: number; height: number }) {
  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="band" cx="50%" cy="50%" r="50%">
            <Stop offset={0} stopColor="#D2D6E3" stopOpacity={0.11} />
            <Stop offset={1} stopColor="#D2D6E3" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <G rotation={-24} origin={`${width * 0.55}, ${height * 0.3}`}>
          <Rect x={-width * 0.2} y={height * 0.3 - 46} width={width * 1.5} height={92} fill="url(#band)" />
        </G>
      </Svg>
      {[0, 1].map((set) => (
        <Twinkle key={set} set={set} twinkle={twinkle} width={width} height={height} />
      ))}
    </View>
  );
}

function Twinkle({ set, twinkle, width, height }: { set: number; twinkle: SharedValue<number>; width: number; height: number }) {
  const style = useAnimatedStyle(() => ({ opacity: 0.62 + 0.38 * Math.sin((twinkle.get() + set / 2) * Math.PI * 2) }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={width} height={height}>
        {STARS.map((s, i) => {
          if (i % 2 !== set) return null;
          const fill = STAR_TINTS[s.tint];
          const x = s.x * width;
          const y = s.y * height;
          if (s.r < 1.5) return <Circle key={i} cx={x} cy={y} r={s.r} fill={fill} opacity={s.o} />;
          return (
            <G key={i} x={x} y={y}>
              <Circle r={s.r * 3.2} fill={fill} opacity={0.12} />
              <Path d={glint(s.r * 3.4)} fill={fill} opacity={0.85} />
              <Circle r={s.r * 0.75} fill="#FFFFFF" />
            </G>
          );
        })}
      </Svg>
    </Animated.View>
  );
}

/**
 * One depth layer of the city: drawn in its night colour, with its dawn colour fading in over it, and its lit
 * windows on top.
 */
function Silhouette({ layer, tint, sky, speed, width, horizon }: { layer: Layer; tint: readonly [string, string]; sky: SharedValue<number>; speed: number; width: number; horizon: number }) {
  const move = useParallax(sky, speed, width);
  const day = useAnimatedStyle(() => ({ opacity: interpolate(sky.get(), TURN.at, TURN.to, "clamp") }));
  // Windows that go out at about the same moment share one fading group.
  const groups = useMemo(() => {
    const by = new Map<number, Light[]>();
    for (const l of layer.lights) {
      const at = Math.round(l.out * 4) / 4;
      by.set(at, [...(by.get(at) ?? []), l]);
    }
    return [...by.entries()];
  }, [layer.lights]);
  return (
    <Animated.View style={[styles.layer, { top: horizon + SINK - layer.height, width: layer.width, height: layer.height }, move]}>
      <Shape layer={layer} fill={tint[0]} />
      <Animated.View style={[StyleSheet.absoluteFill, day]}>
        <Shape layer={layer} fill={tint[1]} />
      </Animated.View>
      {groups.map(([out, lights]) => (
        <Lights key={out} out={out} lights={lights} sky={sky} />
      ))}
    </Animated.View>
  );
}

function Shape({ layer, fill }: { layer: Layer; fill: string }) {
  return (
    <Svg width={layer.width} height={layer.height}>
      {layer.d.map((d, i) => (
        <Path key={i} d={d} fill={fill} />
      ))}
    </Svg>
  );
}

/** Windows lit before dawn: each group goes dark as the swipe passes its moment. */
function Lights({ out, lights, sky }: { out: number; lights: Light[]; sky: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: interpolate(sky.get(), [out - 0.1, out], [1, 0], "clamp") }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      {lights.map((l, i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            left: l.x,
            top: l.y,
            width: l.w,
            height: l.h,
            backgroundColor: WINDOW,
            borderTopLeftRadius: l.arch ? l.w / 2 : l.w / 3,
            borderTopRightRadius: l.arch ? l.w / 2 : l.w / 3,
            borderBottomLeftRadius: l.arch ? 0 : l.w / 3,
            borderBottomRightRadius: l.arch ? 0 : l.w / 3,
          }}
        />
      ))}
    </Animated.View>
  );
}

/** Long soft banks of mist that drift slowly and catch the light as it comes: pale blue at night, warm at dawn. */
function Mist({ sky, drift, speed, sway, width, y, height, seed }: { sky: SharedValue<number>; drift: SharedValue<number>; speed: number; sway: number; width: number; y: number; height: number; seed: number }) {
  const w = Math.ceil(width * (1 + 2 * speed)) + Math.abs(sway) * 2;
  const still = motion.reduced;
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: still ? 0 : -sky.get() * speed * width + (drift.get() - 0.5) * sway * 2 }] }));
  const night = useAnimatedStyle(() => ({ opacity: interpolate(sky.get(), [0, 1, 2], [0.75, 0.6, 0], "clamp") }));
  const dawn = useAnimatedStyle(() => ({ opacity: interpolate(sky.get(), [0.4, 1, 2], [0, 0.65, 0.85], "clamp") }));
  const banks = useMemo(() => mistBanks(w, height, seed), [w, height, seed]);
  const band = (color: string, id: string) => (
    <Svg width={w} height={height}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset={0} stopColor={color} stopOpacity={0.75} />
          <Stop offset={0.6} stopColor={color} stopOpacity={0.3} />
          <Stop offset={1} stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      {banks.map((b, i) => (
        <Rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} fill={`url(#${id})`} />
      ))}
    </Svg>
  );
  return (
    <Animated.View style={[styles.layer, { left: -Math.abs(sway), top: y, width: w, height }, move]}>
      <Animated.View style={[StyleSheet.absoluteFill, night]}>{band("#AFB6CE", `mist-n${seed}`)}</Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, dawn]}>{band("#FFF0D8", `mist-d${seed}`)}</Animated.View>
    </Animated.View>
  );
}

/** Shared sway loop and swipe trail for all welcome pages' lanterns so we run one loop instead of three. */
export function useLanternMotion(sky: SharedValue<number>) {
  const sway = useLoop(4200, false);
  const trail = useSharedValue(0);
  const still = motion.reduced;
  useAnimatedReaction(
    () => sky.get(),
    (now, before) => {
      if (still || before === null) return;
      const delta = now - before;
      if (Math.abs(delta) < 0.0005) return;
      trail.set(Math.max(-10, Math.min(10, delta * 160 * DIR)));
      trail.set(withSpring(0, SPRING));
    },
  );
  return { sway, trail };
}

/**
 * Two lanterns hung on long chains beside the demo card, on each page. They sway a little, trail behind as the pages
 * are swiped (by how fast, not how far), and their light goes out as the day comes.
 */
export const Lanterns = memo(function Lanterns({
  sky,
  sway,
  trail,
  width,
  cardTop,
  cardHeight,
  cardWidth,
}: {
  sky: SharedValue<number>;
  sway: SharedValue<number>;
  trail: SharedValue<number>;
  width: number;
  cardTop: number;
  cardHeight: number;
  cardWidth: number;
}) {
  const gutter = (width - cardWidth) / 2;
  const s = Math.min(1.25, Math.max(0.75, (gutter - 6) / 24));
  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Lantern sky={sky} trail={trail} sway={sway} phase={0} x={gutter / 2} bottom={cardTop + cardHeight * 0.58} s={s} />
      <Lantern sky={sky} trail={trail} sway={sway} phase={0.37} x={width - gutter / 2} bottom={cardTop + cardHeight * 0.3} s={s * 0.86} />
    </View>
  );
});

/** Which way the pages travel as `sky` grows. */
const DIR = I18nManager.isRTL ? 1 : -1;

function Lantern({ sky, trail, sway, phase, x, bottom, s }: { sky: SharedValue<number>; trail: SharedValue<number>; sway: SharedValue<number>; phase: number; x: number; bottom: number; s: number }) {
  const w = LANTERN.width * s;
  const h = LANTERN.height * s;
  const still = motion.reduced;
  const swing = useAnimatedStyle(() => ({ transform: still ? [] : [{ rotate: `${1.5 * Math.sin((sway.get() + phase) * Math.PI * 2) + trail.get()}deg` }] }));
  const lit = useAnimatedStyle(() => ({ opacity: interpolate(sky.get(), [0, 1, 1.8], [1, 0.8, 0], "clamp") }));
  const chain = Math.max(0, bottom - h);
  const glow = 130 * s;
  return (
    <Animated.View style={[styles.layer, { left: x - w / 2, width: w, height: bottom, transformOrigin: "top" }, swing]}>
      <Svg width={w} height={chain + 4} style={styles.layer}>
        <Line x1={w / 2} y1={0} x2={w / 2} y2={chain + 2} stroke="#3A3020" strokeWidth={1.3} strokeDasharray="2.6 1.4" />
      </Svg>
      <Animated.View style={[styles.layer, { left: w / 2 - glow / 2, top: chain + h * 0.5 - glow / 2 }, lit]}>
        <Glow size={glow} core={0.55} />
      </Animated.View>
      <View style={[styles.layer, { top: chain }]}>
        <LanternBody s={s} lit={false} />
      </View>
      <Animated.View style={[styles.layer, { top: chain }, lit]}>
        <LanternBody s={s} lit />
      </Animated.View>
    </Animated.View>
  );
}

function LanternBody({ s, lit }: { s: number; lit: boolean }) {
  const id = lit ? "glass-lit" : "glass-dim";
  return (
    <Svg width={LANTERN.width * s} height={LANTERN.height * s} viewBox={`0 0 ${LANTERN.width} ${LANTERN.height}`}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <Stop offset={0} stopColor={lit ? "#E8962E" : "#6E5A35"} />
          <Stop offset={0.5} stopColor={lit ? "#FFE7AE" : "#A48C5C"} />
          <Stop offset={1} stopColor={lit ? "#E8962E" : "#6E5A35"} />
        </LinearGradient>
      </Defs>
      <Path d={LANTERN.glass} fill={`url(#${id})`} />
      <Path d={LANTERN.metal} fill="#3A3020" fillRule="evenodd" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", top: 0, left: 0 },
  ltr: { direction: "ltr" },
  mirror: { transform: [{ scaleX: -1 }] },
  clip: { overflow: "hidden" },
});
