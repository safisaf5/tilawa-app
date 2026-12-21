import type { ComponentRef } from "react";
import type { View } from "react-native";

/** Continuous mode registers a follower; the current word reports its window y to it after each move. */
let follower: ((windowY: number) => void) | null = null;

export const setFollower = (f: typeof follower) => {
  follower = f;
};

export const follow = (windowY: number) => follower?.(windowY);

/** Continuous mode registers a revealer; a word the summary sent the reader to hands it its view, to scroll to. */
let revealer: ((word: ComponentRef<typeof View>) => void) | null = null;

export const setRevealer = (r: typeof revealer) => {
  revealer = r;
};

export const reveal = (word: ComponentRef<typeof View>) => revealer?.(word);
