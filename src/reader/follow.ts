import type { ComponentRef } from "react";
import type { View } from "react-native";

type WordView = ComponentRef<typeof View>;
type Listener = ((word: WordView, g: number) => void) | null;

/** A view that scrolls its text registers a follower; the current word `g` hands it its own view after each move. */
let follower: Listener = null;

export const setFollower = (f: Listener) => {
  follower = f;
};

export const follow = (word: WordView, g: number) => follower?.(word, g);

/** The same view registers a revealer; a word the summary sent the reader to hands it its view, to scroll to. */
let revealer: Listener = null;

export const setRevealer = (r: Listener) => {
  revealer = r;
};

export const reveal = (word: WordView, g: number) => revealer?.(word, g);

type Viewport = { height: number; top: number };

/** Whether a word at window height `y` is in the upper part of the screen, where the reader follows it. */
export const inView = (y: number, { height, top }: Viewport) => y >= top + 60 && y <= height * 0.6;

/** The scroll offset that puts a word at content height `y` there. */
export const offsetOf = (y: number, { height }: Viewport) => Math.max(0, y - height * 0.3);
