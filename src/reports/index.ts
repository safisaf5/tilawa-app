/**
 * Reports to the Tilawa team, built with @tilawa/core/report. Nothing leaves the phone unless the reader taps Send
 * on a report sheet, or said yes to sharing flagged moments.
 *
 * A report is written as a pending report (`report.json` + `audio.wav`, the SDK's `encodeReport`) in the cache
 * directory, which neither OS backs up, uploaded, and deleted once the server has it. That is the only audio ever
 * written. A report counts as sent only once the server's receipt (the report id and its delete token) is in hand,
 * and the receipt is kept before the files go, so every sent report can be deleted from Settings. The upload doesn't
 * use the SDK's `sendReport`, which sends from memory: the two files go up from disk as file parts, so a report
 * survives a restart, with the same validation and the same success and retry rules. See docs/sdk-findings.md.
 *
 * Uploads go out one at a time, app-wide. Any failure that may pass (5xx, 429, a reply with no receipt, a timeout, a
 * network error) backs off, doubling from 10 s, or for as long as a 429's Retry-After asks; nothing is sent meanwhile,
 * and a timer retries at the end. The server's deadline is kept across restarts. A network error's is lifted by any
 * retry of the queue (the network or the app coming back).
 */
import "../recite/crypto";
import { encodeReport, ReportSendError, validateReport } from "@tilawa/core/report";
import type { IncidentKind, ReportConsent, TilawaReport } from "@tilawa/core/report";
import { Directory, File, Paths } from "expo-file-system";
import { addNetworkStateListener } from "expo-network";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { db } from "../progress/db";
import { getSettings, setSettings } from "../ui/settings";

/** tilawa.dev's collection endpoint; a self-hosted build (or tools/report-sink.mjs in development) can point elsewhere. */
export const REPORT_ENDPOINT = process.env.EXPO_PUBLIC_TILAWA_REPORT_ENDPOINT || "https://tilawa.dev/help/api/v2/reports";
const KEY = process.env.EXPO_PUBLIC_TILAWA_INGEST_KEY;

/** False in a build without an ingest key: the report UI says reports are unavailable. */
export const reportsAvailable = !!KEY;

/** The wording the reader sees on the report sheet is policy `tilawa-help-report`, version `2026-11-report-1`. */
export const consentFor = (training: boolean): ReportConsent => ({
  policy: "tilawa-help-report",
  version: "2026-11-report-1",
  send: true,
  training,
  publicDataset: false,
});

export type Submitted = { status: "sent"; deleteToken: string } | { status: "queued" };

/** A report the server has: what Settings lists, and what deletes it. */
export type SentReport = { id: string; kind: IncidentKind; at: number; deleteToken: string | null };

const pendingRoot = new Directory(Paths.cache, "reports");
const pendingDir = (id: string) => new Directory(pendingRoot, id);

/** How long an upload may take, reply included, before it counts as a failure to retry. */
const UPLOAD_MS = 60_000;
/** The first wait after a failure the server answered; each failure in a row doubles it, up to the cap. */
const BACKOFF_MS = 10_000;
const BACKOFF_CAP_MS = 15 * 60_000;

const listeners = new Set<() => void>();
/** The sent list as last read, so the hook hands React a new array only when it changed. */
let sent: SentReport[] | null = null;
const changed = () => {
  sent = null;
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** A send that didn't land but may next time, after at least `waitMs` (a 429's Retry-After). `network`: no reply came
 * (DNS, a reset connection). The server may still have received it, and its dedup by report id makes the retry safe.
 * Any other failure (`ReportSendError`) is refused for good. */
class NotYet extends Error {
  constructor(
    message: string,
    readonly waitMs = 0,
    readonly network = false,
  ) {
    super(message);
  }
}

/** Retry-After in ms: seconds, or an HTTP date. */
function retryAfter(value: string | null | undefined): number {
  if (!value) return 0;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? seconds * 1000 : Math.max(0, Date.parse(value) - Date.now()) || 0;
}

/** Writes the report's files under a staging name, then queues it. A crash part-way leaves files `reconcile` removes. */
async function keep(report: TilawaReport) {
  const { json, wav } = encodeReport(report);
  const staging = new Directory(pendingRoot, `${report.reportId}.part`);
  if (staging.exists) staging.delete();
  staging.create({ intermediates: true });
  await new File(staging, "report.json").write(json);
  await new File(staging, "audio.wav").write(wav);
  const dir = pendingDir(report.reportId);
  if (dir.exists) dir.delete();
  await staging.move(dir);
  db.runSync("INSERT OR REPLACE INTO pending_reports (id, dir, at) VALUES (?, ?, ?)", report.reportId, dir.uri, Date.now());
}

function drop(id: string) {
  db.runSync("DELETE FROM pending_reports WHERE id = ?", id);
  const dir = pendingDir(id);
  if (dir.exists) dir.delete();
}

/**
 * Uploads one pending report and returns its delete token. Keeps the receipt, then deletes the files; also deletes
 * them once the server refuses the report for good. Throws `NotYet` when it may land on a later try.
 */
async function upload(id: string): Promise<string> {
  const dir = pendingDir(id);
  const json = new File(dir, "report.json");
  const wav = new File(dir, "audio.wav");
  if (!json.exists || !wav.exists) {
    drop(id);
    throw new ReportSendError("The pending report's files are gone", 410);
  }
  const text = await json.text();
  const valid = await validateReport(text, await wav.bytes());
  if (!valid.ok || !valid.report) {
    drop(id);
    throw new ReportSendError(`Refusing to send an invalid report: ${valid.errors.join("; ")}`, 422);
  }
  // Expo's fetch reads an expo-file-system File part straight from disk, named after the file.
  const body = new FormData();
  body.append("report", json as unknown as Blob);
  body.append("audio", wav as unknown as Blob);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), UPLOAD_MS);
  let res: Response;
  let reply: string | null;
  try {
    try {
      res = await fetch(REPORT_ENDPOINT, { method: "POST", body, headers: { Authorization: `Bearer ${KEY}` }, signal: abort.signal });
    } catch (e) {
      if (abort.signal.aborted) throw new NotYet("The upload timed out");
      throw new NotYet(`Network error sending report: ${e instanceof Error ? e.message : e}`, 0, true);
    }
    reply = await res.text().catch(() => null);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    if (res.status === 429 || res.status >= 500) throw new NotYet(`Report upload failed with HTTP ${res.status}`, retryAfter(res.headers?.get("Retry-After")));
    drop(id);
    throw new ReportSendError(`Report upload failed with HTTP ${res.status}`, res.status, reply ?? undefined);
  }
  // The server has it, but without the receipt it couldn't be deleted: a retry gets the same report a fresh token.
  const receipt = (() => {
    try {
      return JSON.parse(reply ?? "") as { reportId?: unknown; deleteToken?: unknown };
    } catch {
      return null;
    }
  })();
  if (receipt?.reportId !== id || typeof receipt.deleteToken !== "string") throw new NotYet("The server's reply had no receipt for this report");
  db.runSync(
    "INSERT OR REPLACE INTO sent_reports (id, kind, at, delete_token) VALUES (?, ?, ?, ?)",
    id,
    valid.report.incidents[0]?.kind ?? "other",
    Date.now(),
    receipt.deleteToken,
  );
  drop(id);
  changed();
  return receipt.deleteToken;
}

/** Transient failures in a row. */
let failures = 0;
/** No upload goes out before this; the server's deadline is in settings, so a restart keeps it. */
let notBefore = getSettings().reportsNotBefore;
/** Whether `notBefore` comes from a network error, which the network or the app coming back lifts. */
let offline = false;
let retry: ReturnType<typeof setTimeout> | undefined;
/** The upload in flight, or the last one: the next waits for it. */
let line: Promise<unknown> = Promise.resolve();
/** Uploads in flight or waiting their turn, by report id. */
const sending = new Map<string, Promise<string>>();

/** Sets when the next upload may go out, and a retry for then; `now` is the clock reading the caller decided on. */
function holdUntil(at: number, network: boolean, now = Date.now()) {
  notBefore = at;
  offline = network;
  const kept = network ? 0 : at;
  if (getSettings().reportsNotBefore !== kept) setSettings({ reportsNotBefore: kept });
  clearTimeout(retry);
  if (at > now) retry = setTimeout(() => void flushPending(), at - now);
}

/** The one way a report goes up: one upload at a time, app-wide, none before `notBefore`. A second caller for the same
 * report joins the upload in flight. */
function send(id: string): Promise<string> {
  let p = sending.get(id);
  if (p) return p;
  p = line
    .then(async () => {
      const now = Date.now();
      if (now < notBefore) {
        holdUntil(notBefore, offline, now); // makes sure a retry comes then (after a restart, nothing else set one)
        throw new NotYet("Waiting to retry");
      }
      try {
        const token = await upload(id);
        failures = 0;
        holdUntil(0, false);
        return token;
      } catch (e) {
        if (e instanceof NotYet) holdUntil(Date.now() + Math.max(e.waitMs, Math.min(BACKOFF_MS * 2 ** failures++, BACKOFF_CAP_MS)), e.network);
        throw e;
      }
    })
    .finally(() => sending.delete(id));
  line = p.catch(() => {});
  sending.set(id, p);
  return p;
}

/** Sends a report now, or keeps it pending when the network or server isn't there. A refused report throws. */
export async function submit(report: TilawaReport): Promise<Submitted> {
  if (!KEY) throw new Error("Reports are unavailable in this build");
  await keep(report);
  try {
    const deleteToken = await send(report.reportId);
    void flushPending();
    return { status: "sent", deleteToken };
  } catch (e) {
    if (__DEV__) console.warn("[tilawa] report not sent:", e instanceof Error ? e.message : e);
    if (e instanceof NotYet) return { status: "queued" };
    throw e;
  }
}

let flushing: Promise<void> | null = null;

/**
 * Retries pending reports, oldest first, until one fails for lack of network or the server asks to wait. It is the
 * retry (the network or the app came back, or the timer), so it lifts a network error's wait, never the server's.
 */
export function flushPending(): Promise<void> {
  if (!KEY) return Promise.resolve();
  if (offline) notBefore = 0;
  flushing ??= (async () => {
    for (const { id } of db.getAllSync<{ id: string }>("SELECT id FROM pending_reports ORDER BY at")) {
      try {
        await send(id);
      } catch (e) {
        if (__DEV__) console.warn("[tilawa] pending report not sent:", e instanceof Error ? e.message : e);
        if (e instanceof NotYet) break;
      }
    }
  })().finally(() => (flushing = null));
  return flushing;
}

const queuedIds = () => new Set(db.getAllSync<{ id: string }>("SELECT id FROM pending_reports").map((r) => r.id));
const complete = (dir: Directory) => new File(dir, "report.json").exists && new File(dir, "audio.wav").exists;

/**
 * Makes the files and the queue agree: files nothing queues (a crash mid-write) go, and so do entries without files.
 * It runs without a pause, so a report saved meanwhile isn't mistaken for one.
 */
function reconcile() {
  const queued = queuedIds();
  for (const e of pendingRoot.exists ? pendingRoot.list() : []) if (!queued.has(e.name)) e.delete();
  for (const id of queued) if (!complete(pendingDir(id))) drop(id);
}

/**
 * Call once at startup, before any report is built: reconciles the queue, sends what's pending, and retries whenever
 * the app comes back to the foreground or the network comes back. Returns the unsubscribe.
 */
export function startReports(): () => void {
  const retry = () => void flushPending();
  const app = AppState.addEventListener("change", (s) => s === "active" && retry());
  const net = addNetworkStateListener((s) => s.isConnected && retry());
  try {
    reconcile();
  } catch (e) {
    if (__DEV__) console.warn("[tilawa] report queue reconcile failed", e);
  }
  retry();
  return () => {
    app.remove();
    net.remove();
  };
}

/** Sent reports, newest first. */
export const sentReports = (): SentReport[] =>
  db
    .getAllSync<{ id: string; kind: IncidentKind; at: number; delete_token: string | null }>("SELECT * FROM sent_reports ORDER BY at DESC")
    .map((r) => ({ id: r.id, kind: r.kind, at: r.at, deleteToken: r.delete_token }));

/** Sent reports, newest first, re-rendering the component whenever they change. */
export const useSentReports = (): SentReport[] => useSyncExternalStore(subscribe, () => (sent ??= sentReports()));

/** Asks the server to delete a sent report (DELETE …/reports/:id with its token), then forgets the receipt. */
export async function deleteSent(id: string): Promise<void> {
  const token = db.getFirstSync<{ delete_token: string | null }>("SELECT delete_token FROM sent_reports WHERE id = ?", id)?.delete_token;
  if (!token) throw new Error("This report has no delete code");
  const res = await fetch(`${REPORT_ENDPOINT}/${id}`, { method: "DELETE", headers: { "X-Delete-Token": token } });
  // 404: the server no longer has it, which is what deleting asked for.
  if (!res.ok && res.status !== 404) throw new ReportSendError(`Delete failed with HTTP ${res.status}`, res.status);
  db.runSync("DELETE FROM sent_reports WHERE id = ?", id);
  changed();
}
