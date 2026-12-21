/// <reference types="node" />
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Runs OnnxruntimeC.podspec with its mirrors swapped for local file:// URLs, so no test touches the network.
const plugin = join(__dirname, "..", "onnxruntime-c.rb");
const podspec = (cache: string, mirrors: string[]) =>
  execFileSync(
    "ruby",
    [
      "-e",
      `require ${JSON.stringify(plugin)}
       OnnxruntimeC.send(:remove_const, :MIRRORS)
       OnnxruntimeC.const_set(:MIRRORS, ${JSON.stringify(mirrors)})
       puts OnnxruntimeC.podspec(${JSON.stringify(join(cache, "build"))})`,
    ],
    { env: { ...process.env, TILAWA_ORT_CACHE: cache }, stdio: "pipe" },
  ).toString();

let cache: string;
beforeEach(() => (cache = mkdtempSync(join(tmpdir(), "ort-cache-"))));
afterEach(() => rmSync(cache, { recursive: true, force: true }));

test("a corrupt cached archive stops pod install when no mirror serves the pinned bytes", () => {
  writeFileSync(join(cache, "pod-archive-onnxruntime-c-1.24.3.zip"), "not the archive");
  expect(() => podspec(cache, [`file://${join(cache, "missing.zip")}`])).toThrow(/no mirror served the pinned archive/);
  expect(existsSync(join(cache, "build", "onnxruntime-c.podspec.json"))).toBe(false);
});

test("a mirror serving the wrong bytes leaves no partial file behind", () => {
  const wrong = join(cache, "wrong.zip");
  writeFileSync(wrong, "wrong bytes");
  expect(() => podspec(cache, [`file://${wrong}`])).toThrow(/wrong\.zip: sha256/);
  expect(readdirSync(cache).filter((f: string) => f.includes("part"))).toEqual([]);
});
