import { decodeReport, encodeWav, REPORT_SCHEMA } from "@tilawa/core/report";
import type { IncidentKind, TilawaReport } from "@tilawa/core/report";

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** A valid report with one second of silence, checked by the SDK's own validator. */
export async function fixtureReport(kind: IncidentKind = "false_warning"): Promise<TilawaReport> {
  const wav = encodeWav(new Int16Array(16_000));
  const report: TilawaReport = {
    schema: REPORT_SCHEMA,
    reportId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    createdAt: new Date(0).toISOString(),
    source: "tilawa-app",
    engine: { sdkVersion: "test", modelId: "test", modelVersion: "1", modelSha256: null, referenceVersion: "ref-v2", eventSchema: 1 },
    session: { mode: "free", passage: null, policy: {}, startedAt: new Date(0).toISOString(), vad: false },
    audio: {
      format: "pcm_s16le",
      sampleRate: 16000,
      channels: 1,
      startMs: 0,
      durationMs: 1000,
      sha256: hex(await crypto.subtle.digest("SHA-256", new Uint8Array(wav))),
      requested: { startMs: 0, endMs: 1000 },
      truncatedStart: false,
      truncatedEnd: false,
    },
    incidents: [{ id: crypto.randomUUID(), kind, startMs: 500, endMs: 500, eventIds: [], markedAt: { sessionMs: 1000, wallMs: 0 }, claim: { answer: null } }],
    observations: { events: [] },
    consent: { policy: "tilawa-help-report", version: "2026-11-report-1", send: true, training: false, publicDataset: false },
  };
  return decodeReport(JSON.stringify(report), wav);
}
