import { createHash } from "node:crypto";
import { File, Paths } from "expo-file-system";
import { install, pathOf, prune, storage } from "../assets";

// The in-memory double in __mocks__, as the code under test sees it.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- the double, as the code under test sees it
const { fs } = require("expo-file-system") as typeof import("../../../__mocks__/expo-file-system");

jest.mock("expo-asset", () => ({ Asset: { loadAsync: jest.fn(async (m: number) => [{ localUri: `file:///bundle/${m}` }]) } }));

const KEY = "lite@1-int8/model.onnx";
const MODEL = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const bundled = () => ({ key: KEY, module: 7, bytes: MODEL.length, sha256: sha(MODEL) });

beforeEach(() => {
  fs.reset();
  fs.dirs.add("file:///bundle");
  fs.files.set("file:///bundle/7", MODEL);
});

const installed = () => fs.files.get(pathOf(KEY));

test("get() returns the stored bytes", async () => {
  await install(bundled());
  expect(await storage().get(KEY)).toEqual(MODEL);
});

test("a same-size copy that was never verified is replaced by the bundled file", async () => {
  // A torn or foreign copy: the right size, the wrong bytes.
  const torn = new File(pathOf(KEY));
  torn.parentDirectory.create({ intermediates: true });
  torn.writeSync(new Uint8Array(MODEL.length));
  await install(bundled());
  expect(installed()).toEqual(MODEL);
});

test("an installed version is hashed once, not on every launch", async () => {
  await install(bundled());
  const after = fs.digests;
  await install(bundled());
  expect(fs.digests).toBe(after);
});

test("a bundled file that fails its digest leaves nothing behind", async () => {
  fs.files.set("file:///bundle/7", new Uint8Array(MODEL.length));
  await expect(install(bundled())).rejects.toThrow(/sha256/);
  expect(installed()).toBeUndefined();
  expect(await storage().keys()).toEqual([]);
  expect([...fs.files.keys()].filter((k) => k.includes(".part"))).toEqual([]);
});

test("the model is kept where neither OS backs it up", async () => {
  await install(bundled());
  expect(pathOf(KEY).startsWith(Paths.cache.uri)).toBe(true);
});

test("an update to a new model and reference replaces the old files instead of keeping them beside the new ones", async () => {
  const REF = "reference/ref-v3.json";
  const v2 = { key: "tilawa-v2-lite@1/model.onnx", module: 1, bytes: 4, sha256: sha(new Uint8Array([9, 9, 9, 9])) };
  const oldRef = { key: REF, module: 2, bytes: 3, sha256: sha(new Uint8Array([1, 1, 1])) };
  fs.files.set("file:///bundle/1", new Uint8Array([9, 9, 9, 9]));
  fs.files.set("file:///bundle/2", new Uint8Array([1, 1, 1]));
  await install(v2);
  await install(oldRef);

  // The next app version: a v3 model under a new key, and the same reference key at a new size and hash.
  const REF3 = new Uint8Array([2, 2, 2, 2, 2]);
  fs.files.set("file:///bundle/3", REF3);
  const newRef = { key: REF, module: 3, bytes: REF3.length, sha256: sha(REF3) };
  for (const b of [bundled(), newRef]) await install(b);
  prune([bundled(), newRef]);

  expect((await storage().keys()).sort()).toEqual([KEY, REF].sort());
  expect(await storage().get(REF)).toEqual(REF3);
  const marks = [...fs.files.keys()].filter((k) => k.includes("/verified/")).map((k) => k.split("/").pop());
  expect(marks.sort()).toEqual([sha(MODEL), sha(REF3)].sort());
});
