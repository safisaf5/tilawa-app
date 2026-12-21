#!/usr/bin/env node
// Dev only: fetches a public reciter's āyāt from everyayah.com and joins them into a 16 kHz mono WAV in
// .dev-clips/ (gitignored, never committed) for the in-app clip feed. Needs ffmpeg.
//   node tools/fetch-clip.mjs [surah=1] [fromAyah=1] [toAyah=7] [reciter=Alafasy_128kbps] [skip=āyah,...]
// `skip` leaves those āyāt out, so the clip carries a skipped-passage mistake for the checker.
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [surah = 1, from = 1, to = 7] = process.argv.slice(2, 5).map(Number);
const reciter = process.argv[5] ?? "Alafasy_128kbps";
const skip = new Set((process.argv[6] ?? "").split(",").filter(Boolean).map(Number));
const pad = (n) => String(n).padStart(3, "0");
const out = join(dirname(fileURLToPath(import.meta.url)), "../.dev-clips");
const name = `${reciter.split("_")[0].toLowerCase()}-${pad(surah)}-${pad(from)}-${pad(to)}${skip.size ? `-skip-${[...skip].join("-")}` : ""}.wav`;

const work = await mkdtemp(join(tmpdir(), "tilawa-clip-"));
try {
  const parts = [];
  for (let a = from; a <= to; a++) {
    if (skip.has(a)) continue;
    const url = `https://everyayah.com/data/${reciter}/${pad(surah)}${pad(a)}.mp3`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} fetching ${url}`);
    const file = join(work, `${a}.mp3`);
    await writeFile(file, new Uint8Array(await res.arrayBuffer()));
    parts.push(`file '${file}'`);
  }
  await writeFile(join(work, "list.txt"), parts.join("\n"));
  await mkdir(out, { recursive: true });
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(work, "list.txt"), "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", join(out, name)]);
  console.log(join(".dev-clips", name));
} finally {
  await rm(work, { recursive: true, force: true });
}
