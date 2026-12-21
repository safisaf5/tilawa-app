/**
 * A take's tape: the last five minutes of its audio in memory, and each SDK session's events on that session's clock,
 * so a report can cut the clip around any moment of the take, across the sessions a take rolls through. Nothing here
 * touches disk; the tape is dropped when the next take starts.
 *
 * The SDK's `createRecorder` records one session, and what it keeps is tied to the clip it cuts: its take mode keeps
 * the first five minutes, and its ring keeps only a few seconds past one clip (docs/sdk-findings.md, 8). So the app cuts its own
 * clips and builds each report itself, with the SDK's `encodeWav`, and `decodeReport` validates every one.
 */
import "./crypto";
import type { CapabilityEvent, CheckerEvent, PositionEvent, TilawaSession, WordRef } from "@tilawa/core";
import { decodeReport, encodeWav, REPORT_SCHEMA, reportAudio } from "@tilawa/core/report";
import type { IncidentKind, ReportConsent, ReportEngine, TilawaReport } from "@tilawa/core/report";

/** Samples per ms: everything on the tape is 16 kHz. */
const PER_MS = 16;
/** How much audio the tape keeps, and the longest clip it cuts. */
export const TAPE_MS = 300_000;
/** A clip around a checker event: this much before it and after it. */
const BEFORE_MS = 10_000;
const AFTER_MS = 5_000;
/** The longest attempt Teacher mode plays back: the end of it, when the tracker's locks are far apart. */
const ATTEMPT_MS = 4_000;

/** One SDK session's place on the tape: its clock's 0 is take ms `at`; `end` is set when it stops taking audio. */
export type Track = { session: TilawaSession; at: number; end: number | null; events: (PositionEvent | CheckerEvent)[]; unsubscribe: () => void };

/**
 * Reports cut from the tape, and the take ms they cover together. `expired` turns true once the moment they are about
 * has left the tape since: they must not be sent then, as if they had been cut too late.
 */
export type Clip = { reports: TilawaReport[]; fromMs: number; toMs: number; expired: () => boolean };

/** The moment a report is about is older than the audio the tape still holds: there is nothing of it to send. */
export class AudioExpired extends Error {
  constructor() {
    super("This moment's audio is no longer kept");
  }
}

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/** The SDK's own mapping from a capabilities event (it doesn't export `engineOf`). */
function engineOf(caps: CapabilityEvent): ReportEngine {
  const at = caps.modelVersion.lastIndexOf("@");
  const engine: ReportEngine = {
    sdkVersion: caps.sdkVersion ?? "unknown",
    modelId: at > 0 ? caps.modelVersion.slice(0, at) : caps.modelVersion,
    modelVersion: caps.modelRelease ?? (at > 0 ? caps.modelVersion.slice(at + 1) : "unknown"),
    modelSha256: caps.modelSha256 ?? null,
    referenceVersion: caps.referenceVersion,
    eventSchema: 1,
  };
  if (caps.tier !== undefined) engine.tier = caps.tier;
  if (caps.backend !== undefined) engine.backend = caps.backend;
  return engine;
}

export function createTape(o: { source: string; contributor?: string; keepMs?: number; now?: () => number }) {
  const keepMs = o.keepMs ?? TAPE_MS;
  const now = o.now ?? Date.now;
  /** 100 ms buffers as they arrived, oldest first, each starting at take ms `at`. */
  const chunks: { at: number; pcm: Int16Array }[] = [];
  let endMs = 0;
  let rolling = false;
  let waiters: { ms: number; resolve: () => void }[] = [];
  const tracks: Track[] = [];
  /** Buffers dropped off the front since the last prune. */
  let dropped = 0;

  const startMs = () => chunks[0]?.at ?? endMs;

  /**
   * Lets go of what no report can use: events older than the tape's audio, except the reports of a mistake whose last
   * one is still inside it, and whole sessions whose audio has all left the tape, once they have drained (no verdict
   * can come). The reader keeps showing every mistake from its own state.
   */
  function prune() {
    const start = startMs();
    for (const t of tracks.filter((t) => t.end !== null && t.end <= start && (t.session.state === "ended" || t.session.state === "disposed"))) {
      t.unsubscribe();
      tracks.splice(tracks.indexOf(t), 1);
    }
    for (const t of tracks) {
      const inside = (e: PositionEvent | CheckerEvent) => t.at + e.timeMs >= start;
      const kept = new Set(t.events.filter((e) => e.type === "checker" && inside(e)).map((e) => (e as CheckerEvent).id));
      t.events = t.events.filter((e) => inside(e) || (e.type === "checker" && kept.has(e.id)));
    }
  }

  /** Int16 samples for take ms [from, to), clamped to what the tape still holds. */
  function read(from: number, to: number): { pcm: Int16Array; from: number; to: number } {
    from = Math.max(from, startMs());
    to = Math.min(to, endMs);
    const pcm = new Int16Array(Math.max(0, Math.round((to - from) * PER_MS)));
    for (const c of chunks) {
      const a = Math.round((Math.max(from, c.at) - c.at) * PER_MS);
      const b = Math.min(c.pcm.length, Math.round((to - c.at) * PER_MS));
      if (b > a) pcm.set(c.pcm.subarray(a, b), Math.round((c.at - from) * PER_MS) + a);
    }
    return { pcm, from, to: from + pcm.length / PER_MS };
  }

  async function build(
    track: Track,
    want: { from: number; to: number },
    incident: { kind: IncidentKind; from: number; to: number; eventIds: string[] },
    consent: ReportConsent,
  ): Promise<TilawaReport> {
    const s = track.session;
    // What was asked of this session: its clock starts at 0, so nothing before it was ever its audio.
    const asked = { from: Math.max(want.from, track.at), to: want.to };
    const { pcm, from, to } = read(asked.from, Math.min(asked.to, track.end ?? endMs));
    if (!pcm.length) throw new Error("This moment's audio is no longer kept");
    const wav = encodeWav(pcm);
    const local = (ms: number) => ms - track.at;
    const linked = new Set(incident.eventIds);
    const events = track.events.filter((e) => (e.type === "checker" && linked.has(e.id)) || (e.timeMs >= local(from) && e.timeMs <= local(to)));
    const passage = s.passage;
    const report: TilawaReport = {
      schema: REPORT_SCHEMA,
      reportId: crypto.randomUUID(),
      sessionId: s.id,
      createdAt: new Date(now()).toISOString(),
      source: o.source,
      ...(o.contributor ? { contributor: o.contributor } : {}),
      engine: engineOf(s.capabilities),
      session: {
        mode: s.mode,
        passage: passage && { surah: passage.surah, fromAyah: passage.fromAyah, toAyah: passage.toAyah },
        policy: { ...s.policy },
        startedAt: s.startedAt ?? new Date(now()).toISOString(),
        vad: s.vad,
      },
      audio: {
        format: "pcm_s16le",
        sampleRate: 16000,
        channels: 1,
        startMs: local(from),
        durationMs: to - from,
        sha256: hex(await crypto.subtle.digest("SHA-256", new Uint8Array(wav))),
        requested: { startMs: local(asked.from), endMs: local(asked.to) },
        truncatedStart: from > asked.from,
        truncatedEnd: to < asked.to,
      },
      incidents: [
        {
          id: crypto.randomUUID(),
          kind: incident.kind,
          startMs: local(incident.from),
          endMs: local(incident.to),
          eventIds: incident.eventIds,
          markedAt: { sessionMs: local(track.end ?? endMs), wallMs: now() },
          claim: { answer: null },
        },
      ],
      observations: { events: [s.capabilities, ...events] },
      consent,
    };
    return decodeReport(JSON.stringify(report), wav);
  }

  return {
    /** Take ms of audio written so far. */
    get endMs() {
      return endMs;
    },

    /** Appends 16 kHz audio. */
    write(pcm: Float32Array) {
      const out = new Int16Array(pcm.length);
      for (let i = 0; i < pcm.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32768)));
      chunks.push({ at: endMs, pcm: out });
      endMs += pcm.length / PER_MS;
      while (chunks.length > 1 && chunks[1].at <= endMs - keepMs) {
        chunks.shift();
        if (++dropped >= 50) {
          dropped = 0;
          prune();
        }
      }
      const due = waiters.filter((w) => w.ms <= endMs);
      waiters = waiters.filter((w) => w.ms > endMs);
      for (const w of due) w.resolve();
    },

    /** Float samples for take ms [from, to): what a new session is handed when it takes over from another. */
    since(from: number, to = endMs): Float32Array {
      const { pcm } = read(from, to);
      return Float32Array.from(pcm, (x) => x / 32768);
    },

    /** While the mic runs, `until` waits for audio still to come; once it stops, there is none. */
    setRolling(on: boolean) {
      rolling = on;
      if (on) return;
      for (const w of waiters) w.resolve();
      waiters = [];
    },

    /**
     * Teacher mode: the reader's attempt at word `g`, the site of checker event `checkerId` of session `sessionId`, as
     * float samples. A lock lands as its word begins, so the attempt runs from the last lock on a word before `g`, up to
     * the event's first report, to the next lock on a word after `g` (the audio so far if none yet), at most ATTEMPT_MS:
     * the word before it and what was said in its place. Empty when the tape no longer holds it.
     */
    attempt(sessionId: string, checkerId: string, g: number, gOf: (w: WordRef) => number | null): Float32Array {
      const track = tracks.find((t) => t.session.id === sessionId);
      const first = track?.events.find((e) => e.type === "checker" && e.id === checkerId);
      if (!track || !first) return new Float32Array(0);
      const locks = track.events.flatMap((e) => {
        const w = e.type === "position" && e.state === "locked" ? e.observed[0]?.word : undefined;
        const at = w && gOf(w);
        return at == null ? [] : [{ g: at, ms: track.at + e.timeMs }];
      });
      const from = locks.findLast((l) => l.g < g && l.ms <= track.at + first.timeMs)?.ms;
      if (from === undefined) return new Float32Array(0);
      const to = locks.find((l) => l.g > g && l.ms > from)?.ms ?? endMs;
      return this.since(Math.max(from, to - ATTEMPT_MS), to);
    },

    /** Starts logging a session's events; its clock's 0 is take ms `at`. */
    join(session: TilawaSession, at: number): Track {
      const track: Track = { session, at, end: null, events: [], unsubscribe: () => {} };
      track.unsubscribe = session.subscribe((e) => {
        if (e.type !== "capabilities") track.events.push(e);
      });
      tracks.push(track);
      return track;
    },

    /** The session takes no more audio from here. */
    leave(session: TilawaSession) {
      const t = tracks.find((x) => x.session === session);
      if (t && t.end === null) t.end = endMs;
    },

    /**
     * The clip around checker event `checkerId` of session `sessionId`, as the SDK's recorder cuts one: from 10 s
     * before it was first reported (suspected) to 5 s after its last report (confirmed), waiting for that after-context
     * while the mic runs. One report, from the session that owns the event. `AudioExpired` once the event's moment has
     * left the tape: the audio after it alone isn't the moment.
     */
    async around(sessionId: string, checkerId: string, kind: IncidentKind, consent: ReportConsent): Promise<Clip> {
      // Every session of the take is on the tape, and every checker event on its track, until prune() lets them go with
      // their audio.
      const track = tracks.find((t) => t.session.id === sessionId);
      if (!track) throw new AudioExpired();
      const times = track.events.filter((x) => x.type === "checker" && x.id === checkerId).map((x) => track.at + x.timeMs);
      if (!times.length || Math.max(...times) < startMs()) throw new AudioExpired();
      const [first, last] = [Math.min(...times), Math.max(...times)];
      if (rolling && endMs < last + AFTER_MS) await new Promise<void>((resolve) => waiters.push({ ms: last + AFTER_MS, resolve }));
      const r = await build(track, { from: first - BEFORE_MS, to: last + AFTER_MS }, { kind, from: first, to: last, eventIds: [checkerId] }, consent);
      return { reports: [r], fromMs: track.at + r.audio.startMs, toMs: track.at + r.audio.startMs + r.audio.durationMs, expired: () => last < startMs() };
    },

    /** The last `TAPE_MS` of the take, one report per session it spans: what a missed mistake sends. */
    async recent(kind: IncidentKind, consent: ReportConsent): Promise<Clip> {
      const from = Math.max(startMs(), endMs - keepMs);
      // A handover gives the next session the old one's last moments too: each part ends where the next begins.
      const parts = tracks
        .map((t, i) => ({ t, from: Math.max(from, t.at), to: Math.min(endMs, t.end ?? endMs, tracks[i + 1]?.at ?? endMs) }))
        .filter((p) => p.to - p.from >= 1);
      if (!parts.length) throw new Error("Nothing was recorded for this report");
      const reports = await Promise.all(parts.map((p) => build(p.t, p, { kind, from: p.from, to: p.to, eventIds: [] }, consent)));
      const toMs = parts[parts.length - 1].to;
      return { reports, fromMs: parts[0].from, toMs, expired: () => toMs < startMs() };
    },

    /** Stops logging and drops the audio. */
    dispose() {
      for (const t of tracks) t.unsubscribe();
      tracks.length = 0;
      chunks.length = 0;
      this.setRolling(false);
    },
  };
}

export type Tape = ReturnType<typeof createTape>;

/** The same reports with another consent: what the reader chose on the sheet before tapping Send. */
export const withConsent = (clip: Clip, consent: ReportConsent): Promise<TilawaReport[]> =>
  Promise.all(clip.reports.map((r) => decodeReport(JSON.stringify({ ...r, consent }), reportAudio(r)!)));
