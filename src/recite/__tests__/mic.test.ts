import { native } from "../../../__mocks__/react-native-audio-api";
import { microphone } from "../audio";
import { beep, chime } from "../chime";

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};

beforeEach(() => {
  Object.assign(native, { active: false, focus: false, recording: null, hold: false, held: [], frozen: false, player: null, tones: 0 });
  jest.useFakeTimers({ doNotFake: ["setImmediate"] });
});
afterEach(() => jest.useRealTimers());

test("a start aborted while the audio session activates is undone when the activation lands late", async () => {
  native.hold = true;
  const mic = microphone();
  const abort = new AbortController();
  const started = mic.start(() => {}, undefined, abort.signal).catch((e: Error) => e);
  await flush();
  abort.abort();
  const stopped = mic.stop(); // the take releases the mic at once
  native.hold = false;
  native.land(); // the native activation completes after the release
  expect(await started).toBeInstanceOf(Error);
  await stopped;
  expect(native).toMatchObject({ active: false, focus: false, recording: null });
});

test("the next start waits for an earlier start's stalled activation and release, then keeps its session and recording", async () => {
  native.hold = true;
  const first = microphone();
  const abort = new AbortController();
  const late = first.start(() => {}, undefined, abort.signal).catch((e: Error) => e);
  await flush();
  abort.abort(); // Stop while the activation stalls
  void first.stop();
  native.hold = false;

  const heard: Float32Array[] = [];
  const second = microphone();
  let on = false;
  const started = second.start((pcm) => heard.push(pcm), undefined, new AbortController().signal).then(() => (on = true));
  await jest.advanceTimersByTimeAsync(10_000);
  expect(on).toBe(false); // the new start waits for the first one's release, however long it takes

  native.land(); // the first start's activation lands at last, and its release follows
  expect(await late).toBeInstanceOf(Error);
  await started;
  await flush();
  expect(native).toMatchObject({ active: true, focus: true });
  native.recording?.feed();
  expect(heard).toHaveLength(1);

  await second.stop();
  expect(native).toMatchObject({ active: false, focus: false, recording: null });
});

test("a start cancelled before it owned the mic has nothing to release, so its stop settles at once without native work", async () => {
  native.hold = true;
  const mic = microphone();
  // An earlier take's activation is stalled, so the next start waits for its release.
  const first = new AbortController();
  const late = mic.start(() => {}, undefined, first.signal).catch((e: Error) => e);
  await flush();
  first.abort();
  void mic.stop();

  // A resume, cancelled (the app went to the background) while it waits: it never owned the mic.
  const resume = new AbortController();
  const cancelled = mic.start(() => {}, undefined, resume.signal).catch((e: Error) => e);
  resume.abort();
  let settled = false;
  void mic.stop().then(() => (settled = true));
  await flush();
  expect(settled).toBe(true); // no queued native cleanup that could later run against a newer start

  native.hold = false;
  while (native.held.length) native.land();
  expect(await late).toBeInstanceOf(Error);
  expect(await cancelled).toBeInstanceOf(Error);
  await flush();
  expect(native).toMatchObject({ active: false, focus: false, recording: null, frozen: false });
});

test("silence before the reader starts reciting is not an interruption, even exact digital silence", async () => {
  const mic = microphone();
  const lost = jest.fn();
  await mic.start(() => {}, lost, new AbortController().signal);
  // Ten seconds of buffers that arrive on time and carry nothing: a quiet room on an input with no noise floor.
  for (let i = 0; i < 100; i++) {
    native.recording?.feed(0);
    await jest.advanceTimersByTimeAsync(100);
  }
  expect(lost).not.toHaveBeenCalled();
  await mic.stop();
});

test("with the mistake sound on, its player starts before the recorder (iOS restarts the shared engine for a player) and stops with the mic", async () => {
  const mic = microphone({ sound: true });
  await mic.start(() => {}, undefined, new AbortController().signal);
  expect(native.player).toMatchObject({ state: "running", recorded: false });
  expect(native.recording).not.toBeNull();
  chime();
  expect(native.tones).toBe(1);
  await mic.stop();
  expect(native).toMatchObject({ player: null, active: false });
  chime(); // no player: nothing plays, and the mic is not silenced
  expect(native.tones).toBe(1);
});

test("in Teacher mode the mic opens the player too, for the beep at a skip, whatever the sound setting", async () => {
  const mic = microphone({ playback: true });
  await mic.start(() => {}, undefined, new AbortController().signal);
  expect(native.player).toMatchObject({ state: "running", recorded: false });
  beep();
  expect(native.tones).toBe(2);
  await mic.stop();
  expect(native.player).toBeNull();
});

test("with the mistake sound off, the mic opens no player", async () => {
  const mic = microphone();
  await mic.start(() => {}, undefined, new AbortController().signal);
  expect(native.player).toBeNull();
  await mic.stop();
});
