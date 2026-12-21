#!/usr/bin/env node
// Puts the pinned lite model and its reference into assets/models/ (gitignored), sha256-checked, so the
// app bundles them and never touches the network for recitation. Run after `npm ci`: `npm run fetch:model`.
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "assets/models");
const require = createRequire(import.meta.url);
const sdk = dirname(require.resolve("@tilawa/core/package.json"));
const { DEFAULTS, REFERENCE } = await import(join(sdk, "dist/defaults.js"));
const { MODEL_REGISTRY } = await import(join(sdk, "dist/registry.js"));
const lite = MODEL_REGISTRY.tiers.find((t) => t.tier === "lite");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const ok = async (path, bytes, digest) => {
  const s = await stat(path).catch(() => null);
  return s?.size === bytes && sha256(await readFile(path)) === digest;
};

async function place(name, bytes, digest, fill) {
  const path = join(out, name);
  if (await ok(path, bytes, digest)) return console.log(`ok      ${name}`);
  const tmp = `${path}.part`;
  await fill(tmp);
  if (!(await ok(tmp, bytes, digest))) throw new Error(`${name}: size or sha256 mismatch (want ${bytes} bytes, ${digest})`);
  await rename(tmp, path);
  console.log(`fetched ${name}`);
}

await mkdir(out, { recursive: true });
await place("lite.onnx", lite.bytes, lite.sha256, async (tmp) => {
  const url = new URL(lite.base + lite.manifest.file, DEFAULTS.assetBase).href;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} fetching ${url}`);
  await writeFile(tmp, new Uint8Array(await res.arrayBuffer()));
});
if (MODEL_REGISTRY.verifier) {
  const v = MODEL_REGISTRY.verifier;
  await place("word-verifier.onnx", v.bytes, v.sha256, async (tmp) => {
    const url = new URL(v.base + v.file, DEFAULTS.assetBase).href;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} fetching ${url}`);
    await writeFile(tmp, new Uint8Array(await res.arrayBuffer()));
  });
}
// `.bin`, not `.json`: Metro bundles it as an asset file instead of parsing 8.5 MB into the JS bundle.
await place("reference.bin", REFERENCE.bytes, REFERENCE.sha256, (tmp) => copyFile(join(sdk, "assets", REFERENCE.path.split("/").pop()), tmp));
