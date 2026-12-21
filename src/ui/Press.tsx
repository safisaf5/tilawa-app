import type { ReactNode } from "react";
import { Pressable } from "react-native";
import type { PressableProps, StyleProp, ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { motion, PRESS_EASE, SPRING } from "./motion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A button that gives under the finger: it shrinks a little on touch and springs back on release. */
export function Press({ style, children, to = 0.96, ...rest }: Omit<PressableProps, "style" | "children"> & { style?: StyleProp<ViewStyle>; children: ReactNode; to?: number }) {
  const down = useSharedValue(0);
  const dim = rest.disabled ? 0.4 : 1;
  const still = motion.reduced;
  const give = useAnimatedStyle(() => ({
    opacity: dim * (1 - down.get() * 0.14),
    transform: still ? [] : [{ scale: 1 - down.get() * (1 - to) }],
  }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        down.set(withTiming(1, { duration: 55, easing: PRESS_EASE }));
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        down.set(still ? withTiming(0, { duration: 90 }) : withSpring(0, SPRING));
        rest.onPressOut?.(e);
      }}
      style={[style, give]}
    >
      {children}
    </AnimatedPressable>
  );
}
