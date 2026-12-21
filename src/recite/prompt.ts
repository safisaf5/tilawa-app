/**
 * Hide mode's prompt: when the reader stalls, the next word appears as a hint. A stall is no progress for STALL_MS and
 * no voice for QUIET_MS, so a prompt never lands while the reader is still saying a long word or working one out aloud.
 * After a prompt the reader gets another STALL_MS before the next.
 */
export const STALL_MS = 5_000;
export const QUIET_MS = 2_500;
/**
 * ponytail: a mic level (0 to 1, see level.ts) above this counts as voice. A quiet room sits near 0.1, soft speech
 * near 0.3. A calibration knob: raise it if a noisy room keeps the prompt from ever firing.
 */
export const VOICE = 0.2;

/** Whether the reader has stalled at `now`: `moved` is when the position last moved (or the last prompt), `voiced` the last voiced buffer. */
export const stalled = (now: number, moved: number, voiced: number) => now - moved >= STALL_MS && now - voiced >= QUIET_MS;
