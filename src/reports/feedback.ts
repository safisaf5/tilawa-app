/** A note the reader writes to the Tilawa team: text only, sent when they tap Send. */
import Constants from "expo-constants";
import { Platform } from "react-native";
import type { Lang } from "../ui/i18n";
import { REPORT_ENDPOINT } from ".";

/** On the same server as reports, so a self-hosted build gets its own notes. */
const FEEDBACK_ENDPOINT = new URL("/api/v1/feedback", REPORT_ENDPOINT).toString();
/** The server refuses longer notes. */
export const MAX_FEEDBACK = 4000;
const SEND_MS = 20_000;

/** Throws when the server doesn't confirm it. Sending the same `id` again replaces the note, so a retry is safe. */
export async function sendFeedback(id: string, message: string, lang: Lang): Promise<void> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), SEND_MS);
  try {
    const res = await fetch(FEEDBACK_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, message, appVersion: Constants.expoConfig?.version ?? "unknown", os: `${Platform.OS} ${Platform.Version}`, lang }),
      signal: abort.signal,
    });
    if (!res.ok) throw new Error(`Feedback failed with HTTP ${res.status}`);
  } finally {
    clearTimeout(timer);
  }
}
