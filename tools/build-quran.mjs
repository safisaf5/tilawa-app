#!/usr/bin/env node
// Builds assets/quran/quran.json and assets/quran/layout.json. Sources and licenses: assets/quran/SOURCES.md.
// Downloads are cached in .cache/; delete it to refetch.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, ".cache");
const OUT = join(ROOT, "assets/quran");

const SDK_VERSION = "1.0.0-rc.1";
const LAYOUT_ID = 21; // QUL "Digital Khatt (KFGQPC V2 1421H print) layout"
const layoutUrl = (page) => `https://qul.tarteel.ai/resources/mushaf-layout/${LAYOUT_ID}?page=${page}`;
const TANZIL_URL = "https://tanzil.net/res/text/metadata/quran-data.js";
const PAGES = 604;
const fail = (msg) => { throw new Error(`build-quran: ${msg}`); };
const key = (s, a) => `${s}:${a}`;
const FONT = {
  url: "https://github.com/DigitalKhatt/typesetting/releases/download/fonts-v0.1.0/DigitalKhattNewMadina-VF.ttf",
  sha256: "9daf0806fc7f1b79acdfbd23f3e3ec5c31b6e006329117590e7f239b9a62753b",
  file: join(ROOT, "assets/fonts/DigitalKhatt-NewMadina.ttf"),
};

async function cached(name, url) {
  const file = join(CACHE, name);
  if (existsSync(file)) return readFileSync(file, "utf8");
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { "user-agent": "tilawa-app build-quran" } });
    if (res.ok) {
      const text = await res.text();
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
      return text;
    }
    if (attempt === 4) fail(`${url}: HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
}

/** The DigitalKhatt New Madina TTF, pinned by sha256. */
async function font() {
  if (!existsSync(FONT.file)) {
    const res = await fetch(FONT.url);
    if (!res.ok) fail(`${FONT.url}: HTTP ${res.status}`);
    mkdirSync(dirname(FONT.file), { recursive: true });
    writeFileSync(FONT.file, Buffer.from(await res.arrayBuffer()));
  }
  const sha = createHash("sha256").update(readFileSync(FONT.file)).digest("hex");
  if (sha !== FONT.sha256) fail(`${FONT.file}: sha256 ${sha}, expected ${FONT.sha256}`);
}

/** ref-v2.json exactly as the pinned SDK ships it. */
function sdkReference() {
  const file = join(CACHE, `tilawa-core-${SDK_VERSION}/package/assets/ref-v2.json`);
  if (!existsSync(file)) {
    const dir = dirname(dirname(dirname(file)));
    mkdirSync(dir, { recursive: true });
    const tgz = execFileSync("npm", ["pack", `@tilawa/core@${SDK_VERSION}`, "--silent"], { cwd: dir, encoding: "utf8" }).trim();
    execFileSync("tar", ["xzf", tgz, "package/assets/ref-v2.json"], { cwd: dir });
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Tanzil quran-data.js: surah metadata and juz starts. */
async function tanzil() {
  const js = await cached("tanzil-quran-data.js", TANZIL_URL);
  return new Function(`${js}; return QuranData;`)();
}

/** One QUL layout page → its lines, in order, with trailing empty lines (pages 1 and 2) dropped. */
function parsePage(html, page) {
  const lines = [];
  const parts = html.split(/<div class="line-container" data-line="(\d+)">/);
  for (let i = 1; i < parts.length; i += 2) {
    const body = parts[i + 1];
    const cls = body.match(/<div class="line ([^"]*)"/)?.[1] ?? "";
    const surah = body.match(/surah(\d{3})\s*</);
    if (surah) lines.push({ kind: "surah", surah: Number(surah[1]) });
    else if (cls.includes("line--bismillah")) lines.push({ kind: "basmala" });
    else {
      const words = [...body.matchAll(/class="char\s+char-(\w+)\s*"[^>]*?data-location="(\d+):(\d+):(\d+)"[\s\S]*?<a [^>]*>\s*([\s\S]*?)\s*<\/a>/g)].map((m) => ({
        type: m[1], s: Number(m[2]), a: Number(m[3]), p: Number(m[4]), t: m[5],
      }));
      lines.push({ kind: "text", centered: cls.includes("line--center"), words });
    }
  }
  while (lines.at(-1)?.kind === "text" && !lines.at(-1).words.length) lines.pop();
  if (!lines.length) fail(`page ${page}: no lines parsed`);
  return lines;
}

async function qulPages() {
  const pages = new Array(PAGES);
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < PAGES) {
      const i = next++;
      pages[i] = parsePage(await cached(`qul-layout-${LAYOUT_ID}/${i + 1}.html`, layoutUrl(i + 1)), i + 1);
    }
  }));
  return pages;
}

/** Letter skeleton for checking that a QUL word and an SDK word are the same word: base letters, seats folded. */
const FOLD = { "ٱ": "ا", "أ": "ا", "إ": "ا", "آ": "ا", "ٲ": "ا", "ى": "ي", "ئ": "ي", "ی": "ي", "ؤ": "و", "ة": "ه", "ۀ": "ه" };
const skeleton = (w) => [...w.normalize("NFC")].map((c) => FOLD[c] ?? c).filter((c) => /[\u0621-\u064A]/.test(c) && c !== "ء" && c !== "ـ").join("");

/** The ayah-end mark the font draws: U+06DD followed by the number in Arabic-Indic digits. */
const ayahMarker = (a) => `\u06DD${String(a).replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)))}`;

await font();
const ref = sdkReference();
const QuranData = await tanzil();
const qulLayout = await qulPages();

// g: 0-based index over ref-v2's words in Quran order. SDK word w (1-based) of an ayah is g0 + w - 1.
let g = 0;
const ayahs = ref.ayahs.map((r) => {
  const ayah = { s: r.s, a: r.a, page: 0, juz: 0, g0: g, words: [] };
  g += r.w.length;
  return ayah;
});
const ayahOf = new Map(ayahs.map((a, i) => [key(a.s, a.a), i]));
const totalWords = g;

// Layout tokens: a word token is its g; an ayah-end marker is ~g of its ayah's last word. A QUL word maps to the next
// SDK word of its ayah. A QUL word whose text holds a space (37:130 إِلْ يَاسِينَ) is split there, one token per SDK
// word. Every token must match its SDK word's letter skeleton.
const exceptions = [];
const headerPage = new Map();
const pages = qulLayout.map((lines, pi) => ({
  lines: lines.map((line) => {
    if (line.kind === "surah") { headerPage.set(line.surah, pi + 1); return line; }
    if (line.kind === "basmala") return line;
    const tokens = [];
    for (const w of line.words) {
      const i = ayahOf.get(key(w.s, w.a)) ?? fail(`page ${pi + 1}: token ${w.s}:${w.a}:${w.p} has no SDK ayah`);
      const ayah = ayahs[i];
      const r = ref.ayahs[i];
      ayah.page ||= pi + 1;
      if (w.type === "end") {
        if (ayah.words.length !== r.w.length) fail(`${w.s}:${w.a}: ayah marker after ${ayah.words.length} of ${r.w.length} SDK words`);
        const last = ayah.g0 + r.w.length - 1;
        if (w.t !== ayahMarker(w.a)) fail(`${w.s}:${w.a}: marker text "${w.t}" is not ${ayahMarker(w.a)}`);
        tokens.push(~last);
        continue;
      }
      if (w.type !== "word") fail(`${w.s}:${w.a}:${w.p}: unknown token type ${w.type}`);
      const parts = w.t.split(/\s+/);
      if (parts.length > 1) exceptions.push(`${w.s}:${w.a}: QUL word ${w.p} "${w.t}" split into SDK words ${ayah.words.length + 1}-${ayah.words.length + parts.length}`);
      for (const t of parts) {
        const n = ayah.words.length;
        if (n >= r.w.length) fail(`${w.s}:${w.a}:${w.p}: token "${t}" past the ayah's ${r.w.length} SDK words`);
        if (skeleton(t) !== skeleton(r.w[n])) fail(`${w.s}:${w.a}: token "${t}" does not match SDK word ${n + 1} "${r.w[n]}"`);
        ayah.words.push(t);
        tokens.push(ayah.g0 + n);
      }
    }
    return line.centered ? { kind: "text", centered: true, tokens } : { kind: "text", tokens };
  }),
}));

for (const [i, a] of ayahs.entries()) if (a.words.length !== ref.ayahs[i].w.length) fail(`${a.s}:${a.a}: ${ref.ayahs[i].w.length - a.words.length} SDK words have no layout token`);

// Juz from Tanzil (QuranData.Juz[1..30] = [surah, ayah] starts).
const juzStart = QuranData.Juz.slice(1, 31).map(([s, a]) => ayahOf.get(key(s, a)));
for (const [i, a] of ayahs.entries()) a.juz = juzStart.findLastIndex((start) => start <= i) + 1;
const juzStartPage = juzStart.map((i) => ayahs[i].page);

// The print puts a few surah headers on the last line of the previous page; startPage is where ayah 1 is.
const headerNotes = [];
const surahs = QuranData.Sura.slice(1, 115).map(([, count, , , nameAr, nameEn, , type], i) => {
  const n = i + 1;
  const startPage = ayahs[ayahOf.get(key(n, 1))].page;
  if (headerPage.get(n) !== startPage) headerNotes.push(`surah ${n}: header ends page ${headerPage.get(n)}, ayah 1 opens page ${startPage}`);
  return { n, nameAr, nameEn, ayahs: count, startPage, revelation: type.toLowerCase() };
});

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "quran.json"), JSON.stringify({ surahs, ayahs, juzStartPage }));
writeFileSync(join(OUT, "layout.json"), JSON.stringify({ pages }));
console.log(`build-quran: ${surahs.length} surahs, ${ayahs.length} ayahs, ${totalWords} SDK words, ${pages.length} pages`);
for (const e of exceptions) console.log(`  mapping exception: ${e}`);
for (const n of headerNotes) console.log(`  ${n}`);
