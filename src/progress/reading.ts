/** Reading time, pages read and last read, from the page in view in the reader. */
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { addTime, markPages, setLastRead } from ".";

/** A page counts as read after this long in view; time on one page is capped so an idle screen doesn't count. */
const READ_MS = 8_000;
const PAGE_CAP_MS = 180_000;

/**
 * The clock runs only while the reader is the screen in front and the app is active: another screen pushed over the
 * reader (blur) and the background both stop it, and reading time never counts while reciting.
 */
export function useReadingTime(page: number, reciting: boolean) {
  /** The page in view, and since when it has been read (null while the clock is stopped). */
  const since = useRef<{ page: number; at: number | null }>({ page, at: null });
  const focused = useRef(false);
  /** Records the time on the page so far, then carries on with `page`, running or stopped. */
  const flush = useCallback(
    (page: number, running: boolean) => {
      const { page: prev, at } = since.current;
      const ms = at === null ? 0 : Math.min(Date.now() - at, PAGE_CAP_MS);
      if (!reciting && ms > 0) {
        addTime("read", ms);
        if (ms >= READ_MS) markPages([prev], false);
      }
      since.current = { page, at: running ? Date.now() : null };
    },
    [reciting],
  );
  useEffect(() => {
    flush(page, since.current.at !== null);
    if (!reciting) setLastRead(page);
  }, [page, flush, reciting]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      // "unknown" (early at launch) counts as in front: the reader is the screen on show.
      flush(since.current.page, AppState.currentState !== "background" && AppState.currentState !== "inactive");
      return () => {
        focused.current = false;
        flush(since.current.page, false);
      };
    }, [flush]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => flush(since.current.page, s === "active" && focused.current));
    return () => sub.remove();
  }, [flush]);
}
