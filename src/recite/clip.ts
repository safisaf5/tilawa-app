/**
 * Dev only: streams a public reciter's WAV (tools/fetch-clip.mjs → .dev-clips/, served by Metro, see metro.config.js)
 * through the same `pushAudio` path as the microphone, in real time, so the simulator can recite.
 */
import Constants from "expo-constants";
import type { AudioSource } from "./audio";

const CHUNK_MS = 100;

/** 16-bit PCM WAV → mono float samples. */
export function decodeWav(buf: ArrayBuffer): { samples: Float32Array; sampleRate: number } {
  const v = new DataView(buf);
  let off = 12;
  let rate = 0;
  let channels = 1;
  while (off + 8 <= v.byteLength) {
    const id = String.fromCharCode(v.getUint8(off), v.getUint8(off + 1), v.getUint8(off + 2), v.getUint8(off + 3));
    const size = v.getUint32(off + 4, true);
    if (id === "fmt ") {
      channels = v.getUint16(off + 10, true);
      rate = v.getUint32(off + 12, true);
      if (v.getUint16(off + 22, true) !== 16) throw new Error("Only 16-bit PCM WAV clips are supported");
    } else if (id === "data") {
      const frames = Math.floor(size / 2 / channels);
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) samples[i] = v.getInt16(off + 8 + i * 2 * channels, true) / 32768;
      return { samples, sampleRate: rate };
    }
    off += 8 + size + (size & 1);
  }
  throw new Error("No data chunk in WAV");
}

export const clipUrl = (name: string) => `http://${Constants.expoConfig?.hostUri ?? "localhost:8081"}/dev-clips/${name}`;

export function clipSource(name: string): AudioSource {
  let timer: ReturnType<typeof setInterval> | undefined;
  let clip: ReturnType<typeof decodeWav> | undefined;
  let at = 0;
  return {
    /** Like the mic's: once `signal` aborts, the start takes no further step, so a late download feeds nothing. */
    async start(sink, _onLost, signal) {
      if (!clip) {
        const res = await fetch(clipUrl(name), { signal });
        if (!res.ok) throw new Error(`${res.status} fetching clip ${name}: run node tools/fetch-clip.mjs`);
        clip = decodeWav(await res.arrayBuffer());
      }
      if (signal?.aborted) throw new Error("The clip start was cancelled");
      const { samples, sampleRate } = clip;
      const step = Math.round((sampleRate * CHUNK_MS) / 1000);
      // A restart after a pause carries on where the clip stopped.
      timer = setInterval(() => {
        if (at >= samples.length) return clearInterval(timer);
        sink(samples.slice(at, at + step), sampleRate);
        at += step;
      }, CHUNK_MS);
    },
    async stop() {
      clearInterval(timer);
    },
  };
}
