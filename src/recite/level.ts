/** How loud the reciter is right now, 0 to 1, for the mic's glow. Nothing is kept: each buffer replaces the last. */
const listeners = new Set<(level: number) => void>();

export function onLevel(listener: (level: number) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Hears one PCM buffer. The square root lifts quiet speech, so a soft voice still shows. */
export function hearLevel(pcm: Float32Array) {
  if (!listeners.size || !pcm.length) return;
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
  const level = Math.min(1, Math.sqrt(Math.sqrt(sum / pcm.length)) * 2.2);
  for (const l of listeners) l(level);
}
