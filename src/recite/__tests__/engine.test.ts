/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories build their values lazily */
import { File } from "expo-file-system";
import { pathOf } from "../assets";

const { fs } =
  require("expo-file-system") as typeof import("../../../__mocks__/expo-file-system");

const mockModel = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
const mockRef = new Uint8Array([9, 9, 9, 9]);
const mockVerifier = new Uint8Array([5, 5, 5, 5, 5, 5]);
const mockSha = (b: Uint8Array) =>
  (require("node:crypto") as typeof import("node:crypto"))
    .createHash("sha256")
    .update(b)
    .digest("hex");

jest.mock("@tilawa/core", () => ({
  MODEL_REGISTRY: {
    tiers: [
      {
        tier: "lite",
        id: "lite",
        version: "1-int8",
        bytes: 8,
        sha256: mockSha(mockModel),
        manifest: { file: "model.onnx" },
      },
    ],
    verifier: {
      id: "tilawa-v5-word-microscope-int8",
      version: "1",
      file: "model.onnx",
      bytes: 6,
      sha256: mockSha(mockVerifier),
    },
  },
  verifierKey: (v: { id: string; version: string; file: string }) => `${v.id}@${v.version}/${v.file}`,
  REFERENCE: { path: "ref-v2.json", bytes: 4, sha256: mockSha(mockRef) },
}));
// ORT refuses a model whose bytes are wrong, as it would a zero-filled file.
let lastCreateOptions: Record<string, unknown> | undefined;
jest.mock(
  "@tilawa/core/react-native",
  () => ({
    createTilawa: jest.fn(
      async (opts: {
        storage: { get: (k: string) => Promise<Uint8Array | null> };
        telemetry?: unknown;
      }) => {
        lastCreateOptions = opts;
        const model = await opts.storage.get("lite@1-int8/model.onnx");
        if (!model || model.every((x) => x === 0))
          throw new Error("ORT: invalid model");
        return { model: "lite" };
      },
    ),
  }),
  { virtual: true },
);
jest.mock("expo-asset", () => ({
  Asset: {
    loadAsync: async (m: number) => [{ localUri: `file:///bundle/${m}` }],
  },
}));
jest.mock("../../../assets/models/lite.onnx", () => 7, { virtual: true });
jest.mock("../../../assets/models/reference.bin", () => 8, { virtual: true });
jest.mock("../../../assets/models/word-verifier.onnx", () => 9, { virtual: true });

beforeEach(() => {
  fs.reset();
  fs.dirs.add("file:///bundle");
  fs.files.set("file:///bundle/7", mockModel);
  fs.files.set("file:///bundle/8", mockRef);
  fs.files.set("file:///bundle/9", mockVerifier);
});

/** The engine as a fresh launch loads it. */
const loadEngine = () => {
  let load!: typeof import("../engine").loadEngine;
  jest.isolateModules(
    () =>
      ({ loadEngine: load } =
        require("../engine") as typeof import("../engine")),
  );
  return load();
};

test("a cached model corrupted at the same size is reinstalled from the bundle, checked in full, and loads", async () => {
  await loadEngine(); // first launch: installed and marked verified
  new File(pathOf("lite@1-int8/model.onnx")).writeSync(
    new Uint8Array(mockModel.length),
  ); // the same size, all zeros
  const digests = fs.digests;
  await expect(loadEngine()).resolves.toMatchObject({ model: "lite" });
  expect(fs.files.get(pathOf("lite@1-int8/model.onnx"))).toEqual(mockModel);
  expect(fs.digests).toBeGreaterThan(digests);
});

test("a launch with intact files hashes nothing and keeps telemetry off", async () => {
  lastCreateOptions = undefined;
  await loadEngine();
  expect(lastCreateOptions).toMatchObject({ telemetry: false });
  expect(fs.files.get(pathOf("tilawa-v5-word-microscope-int8@1/model.onnx"))).toEqual(mockVerifier);
  const digests = fs.digests;
  await loadEngine();
  expect(fs.digests).toBe(digests);
});
