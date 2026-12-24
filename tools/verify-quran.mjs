#!/usr/bin/env node
// Checks assets/quran/quran.json and layout.json against each other and against the reference the app ships (the installed SDK's ref-v6-45).
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const { surahs, ayahs, juzStartPage } = read("assets/quran/quran.json");
const { pages } = read("assets/quran/layout.json");

const refPath = "node_modules/@tilawa/core/assets/ref-v6-45.json";
if (!existsSync(join(ROOT, refPath))) throw new Error("verify-quran: no ref-v6-45.json; run npm install");
const ref = read(refPath);
const refAyahs = ref.ayahs ?? ref.packedAyahs.map(([s, a, ws]) => ({ s, a, w: ws }));

const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };

check(surahs.length === 114, `${surahs.length} surahs, expected 114`);
check(ayahs.length === 6236, `${ayahs.length} ayahs, expected 6236`);
check(pages.length === 604, `${pages.length} pages, expected 604`);
check(juzStartPage.length === 30, `juzStartPage has ${juzStartPage.length} entries, expected 30`);
check(refAyahs.length === ayahs.length, `ref-v6-45 has ${refAyahs.length} ayahs`);

// quran.json: ayahs in Quran order, g contiguous, one display word per SDK word.
let g = 0;
const lastG = new Set();
ayahs.forEach((a, i) => {
  const r = refAyahs[i];
  check(r && a.s === r.s && a.a === r.a, `ayah ${i}: ${a.s}:${a.a}, ref has ${r?.s}:${r?.a}`);
  check(a.g0 === g, `${a.s}:${a.a}: g0 ${a.g0}, expected ${g}`);
  check(a.words.length === r?.w.length && a.words.every((w) => w.length), `${a.s}:${a.a}: ${a.words.length} display words for ${r?.w.length} SDK words`);
  check(a.page >= 1 && a.page <= 604 && a.page >= (ayahs[i - 1]?.page ?? 1), `${a.s}:${a.a}: page ${a.page}`);
  check(a.juz >= 1 && a.juz <= 30 && a.juz >= (ayahs[i - 1]?.juz ?? 1), `${a.s}:${a.a}: juz ${a.juz}`);
  g += a.words.length;
  lastG.add(g - 1);
});
const totalWords = g;
surahs.forEach((s, i) => {
  const first = ayahs.findIndex((a) => a.s === s.n);
  check(s.n === i + 1 && ayahs.filter((a) => a.s === s.n).length === s.ayahs, `surah ${s.n}: ${s.ayahs} ayahs listed`);
  check(s.startPage === ayahs[first]?.page, `surah ${s.n}: startPage ${s.startPage}, ayah 1 on page ${ayahs[first]?.page}`);
  check(s.nameAr && s.nameEn && (s.revelation === "meccan" || s.revelation === "medinan"), `surah ${s.n}: incomplete metadata`);
});
juzStartPage.forEach((p, j) => check(p === ayahs.find((a) => a.juz === j + 1)?.page, `juz ${j + 1}: starts page ${p}`));

// layout.json: 15 lines a page (8 on pages 1 and 2), every SDK word exactly once and in order, one marker per ayah.
const ayahOfG = new Array(totalWords);
ayahs.forEach((a) => a.words.forEach((_, w) => (ayahOfG[a.g0 + w] = a)));
let next = 0, markers = 0, headers = 0, basmalas = 0, tokens = 0;
pages.forEach(({ lines }, pi) => {
  const page = pi + 1;
  check(lines.length === (page <= 2 ? 8 : 15), `page ${page}: ${lines.length} lines`);
  lines.forEach((line, li) => {
    const at = `page ${page} line ${li + 1}`;
    if (line.kind === "surah") { headers++; check(line.surah === headers, `${at}: surah ${line.surah} header out of order`); return; }
    if (line.kind === "basmala") { basmalas++; return; }
    check(line.kind === "text" && line.tokens.length, `${at}: bad line`);
    for (const t of line.tokens) {
      tokens++;
      const tg = t < 0 ? ~t : t;
      check(Number.isInteger(t) && tg >= 0 && tg < totalWords, `${at}: token ${t} out of range`);
      if (t < 0) { markers++; check(lastG.has(tg) && tg === next - 1, `${at}: marker for g ${tg} is not right after its ayah's last word`); continue; }
      check(t === next, `${at}: word g ${t}, expected ${next}`);
      if (ayahOfG[t].g0 === t) check(ayahOfG[t].page === page, `${at}: ${ayahOfG[t].s}:${ayahOfG[t].a} starts here, quran.json says page ${ayahOfG[t].page}`);
      next = t + 1;
    }
  });
});
check(next === totalWords, `layout covers SDK words 0..${next - 1} of ${totalWords}`);
check(markers === 6236, `${markers} ayah markers, expected 6236`);
check(headers === 114, `${headers} surah headers, expected 114`);
check(basmalas === 112, `${basmalas} basmala lines, expected 112`);

if (errors.length) {
  for (const e of errors.slice(0, 50)) console.error(`  ${e}`);
  console.error(`verify-quran: FAILED, ${errors.length} errors`);
  process.exit(1);
}
console.log(`verify-quran: ok
  quran.json: ${surahs.length} surahs, ${ayahs.length} ayahs, ${totalWords} SDK words (ref ${refPath}), ${juzStartPage.length} juz
  layout.json: ${pages.length} pages (602 x 15 lines, pages 1-2 x 8), ${tokens} tokens: every SDK word once in Quran order, ${markers} ayah markers, ${headers} surah headers, ${basmalas} basmala lines`);
