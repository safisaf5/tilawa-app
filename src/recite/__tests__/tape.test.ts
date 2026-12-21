import type { EngineEvent, TilawaSession } from "@tilawa/core";
import { AudioExpired, createTape } from "../tape";

/** Just enough of a session for the tape to log its events. */
function fakeSession(id = "s") {
  const listeners = new Set<(e: EngineEvent) => void>();
  const session = { id, state: "active", subscribe: (l: (e: EngineEvent) => void) => (listeners.add(l), () => void listeners.delete(l)) };
  return { session: session as unknown as TilawaSession & { state: string }, emit: (e: object) => listeners.forEach((l) => l(e as EngineEvent)), listeners };
}
const position = (timeMs: number) => ({ type: "position", timeMs, state: "locked" });
const checker = (id: string, timeMs: number, state = "confirmed") => ({ type: "checker", id, timeMs, state });

test("the tape lets go of events older than its audio, except a mistake that still reaches into it", () => {
  const tape = createTape({ source: "test" });
  const { session, emit } = fakeSession();
  const track = tape.join(session, 0);
  emit(checker("gone", 2_000));
  for (let ms = 0; ms < 330_000; ms += 100) {
    if (ms % 1_000 === 0) emit(position(ms));
    if (ms === 20_000) emit(checker("early", ms, "suspected")); // suspected before the tape's start…
    if (ms === 35_000) emit(checker("early", ms)); // …and confirmed inside it
    tape.write(new Float32Array(1_600));
  }
  // The tape now holds 0:30 to 5:30.
  const kept = track.events.map((e) => (e.type === "checker" ? `${e.id}@${e.timeMs}` : e.timeMs));
  expect(kept.filter((k) => typeof k === "number" && k < 25_000)).toEqual([]);
  expect(kept.filter((k) => typeof k === "string")).toEqual(["early@20000", "early@35000"]);
});

test("a session is let go once all its audio has left the tape and it has drained", async () => {
  const tape = createTape({ source: "test" });
  const done = fakeSession("done");
  const draining = fakeSession("draining");
  tape.join(done.session, 0);
  tape.join(draining.session, 0);
  for (let ms = 0; ms < 10_000; ms += 100) tape.write(new Float32Array(1_600));
  done.emit(checker("1", 9_000));
  tape.leave(done.session);
  tape.leave(draining.session);
  done.session.state = "ended";
  draining.session.state = "ending"; // still placing its last audio: its verdicts may yet come
  const live = fakeSession("live");
  tape.join(live.session, 10_000);
  for (let ms = 0; ms < 320_000; ms += 100) tape.write(new Float32Array(1_600));
  expect(done.listeners.size).toBe(0);
  expect(draining.listeners.size).toBe(1);
  expect(live.listeners.size).toBe(1);
  const consent = { policy: "p", version: "v", send: true as const, training: false, publicDataset: false };
  await expect(tape.around("done", "1", "false_warning", consent)).rejects.toBeInstanceOf(AudioExpired);
});

test("Teacher mode's attempt runs from the word before the mistake to the word after it", () => {
  const tape = createTape({ source: "test" });
  const { session, emit } = fakeSession();
  tape.join(session, 1_000); // the session's clock starts 1 s into the take
  // Each 100 ms buffer carries its take time in ms, so the cut can be read back.
  for (let ms = 0; ms < 10_000; ms += 100) tape.write(new Float32Array(1_600).fill(ms / 32_768));
  const lock = (timeMs: number, word: number) => emit({ type: "position", timeMs, state: "locked", observed: [{ word: { surah: 67, ayah: 2, word } }] });
  lock(1_000, 1);
  lock(2_000, 2);
  lock(3_000, 3); // the word said wrong
  emit(checker("w", 3_500, "suspected"));
  lock(4_000, 4);
  lock(5_000, 5);
  emit(checker("w", 5_500));
  const gOf = (w: { word: number }) => w.word;
  const pcm = tape.attempt("s", "w", 3, gOf);
  expect(pcm.length).toBe(2 * 16_000); // take ms 3000 to 5000
  expect(Math.round(pcm[0] * 32_768)).toBe(3_000);
  expect(Math.round(pcm[pcm.length - 1] * 32_768)).toBe(4_900);
  expect(tape.attempt("s", "unknown", 3, gOf).length).toBe(0);
});
