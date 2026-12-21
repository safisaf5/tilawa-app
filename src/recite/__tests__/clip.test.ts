import { clipSource } from "../clip";

jest.mock("expo-constants", () => ({ expoConfig: { hostUri: "localhost:8081" } }));

/** A 16 kHz mono 16-bit WAV of `ms` of silence. */
function wav(ms: number): ArrayBuffer {
  const frames = 16 * ms;
  const v = new DataView(new ArrayBuffer(44 + frames * 2));
  const text = (off: number, s: string) => [...s].forEach((c, i) => v.setUint8(off + i, c.charCodeAt(0)));
  text(0, "RIFF");
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16_000, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, frames * 2, true);
  return v.buffer;
}

beforeEach(() => jest.useFakeTimers({ doNotFake: ["setImmediate"] }));
afterEach(() => jest.useRealTimers());

test("a clip start cancelled while the clip downloads never starts feeding", async () => {
  let respond!: () => void;
  const fetchMock = jest.fn(() => new Promise((r) => (respond = () => r({ ok: true, arrayBuffer: async () => wav(1000) }))));
  Object.defineProperty(globalThis, "fetch", { value: fetchMock, writable: true, configurable: true });
  const source = clipSource("x.wav");
  const abort = new AbortController();
  const heard = jest.fn();
  const started = source.start(heard, undefined, abort.signal).catch((e: Error) => e);
  abort.abort(); // Stop while the clip downloads
  await source.stop();
  respond();
  expect(await started).toBeInstanceOf(Error);
  jest.advanceTimersByTime(1_000);
  expect(heard).not.toHaveBeenCalled();
});

test("a clip resumes where it stopped", async () => {
  Object.defineProperty(globalThis, "fetch", { value: async () => ({ ok: true, arrayBuffer: async () => wav(1000) }), writable: true, configurable: true });
  const source = clipSource("x.wav");
  const heard: Float32Array[] = [];
  await source.start((pcm) => heard.push(pcm), undefined, new AbortController().signal);
  jest.advanceTimersByTime(300);
  await source.stop();
  await source.start((pcm) => heard.push(pcm), undefined, new AbortController().signal);
  jest.advanceTimersByTime(1_000);
  expect(heard.reduce((n, p) => n + p.length, 0)).toBe(16_000);
});
