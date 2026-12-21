/**
 * The Tilawa engine, fully offline: the lite model and its reference ship inside the app (tools/fetch-model.mjs). The first
 * load installs them as files (./assets), which `createTilawa` reads through `storage`; ORT opens the model by path
 * (`pathOf`), so the network is never touched.
 */
import { MODEL_REGISTRY, REFERENCE, verifierKey } from "@tilawa/core";
import { createTilawa } from "@tilawa/core/react-native";
import type { Tilawa } from "@tilawa/core/react-native";
import { forget, install, pathOf, prune, storage } from "./assets";
import type { Bundled } from "./assets";
import liteModel from "../../assets/models/lite.onnx";
import reference from "../../assets/models/reference.bin";
import wordVerifierModel from "../../assets/models/word-verifier.onnx";

const LITE = MODEL_REGISTRY.tiers.find((t) => t.tier === "lite")!;
const VERIFIER = MODEL_REGISTRY.verifier;
const MODEL_KEY = `${LITE.id}@${LITE.version}/${LITE.manifest.file}`;
/** The bundled model, for reports and the About screen. */
export const MODEL_LABEL = VERIFIER ? `${LITE.id} ${LITE.version} + ${VERIFIER.id} ${VERIFIER.version}` : `${LITE.id} ${LITE.version}`;

const BUNDLED: Bundled[] = [
  { key: MODEL_KEY, module: liteModel, bytes: LITE.bytes, sha256: LITE.sha256 },
  { key: REFERENCE.path, module: reference, bytes: REFERENCE.bytes, sha256: REFERENCE.sha256 },
  ...(VERIFIER ? [{ key: verifierKey(VERIFIER), module: wordVerifierModel, bytes: VERIFIER.bytes, sha256: VERIFIER.sha256 }] : []),
];

/**
 * Installs the files and creates the engine. A launch doesn't hash 30 MB, so a file damaged in place at its own size
 * gets this far: when the engine fails on the installed files, they are reinstalled from the bundle, hashed in full,
 * and the engine gets one more try.
 */
async function load(record: boolean): Promise<Tilawa> {
  try {
    return await create(record);
  } catch (e) {
    if (__DEV__) console.warn("[tilawa] engine failed on the installed files; reinstalling them", e);
    for (const b of BUNDLED) forget(b);
    return create(record);
  }
}

async function create(record: boolean): Promise<Tilawa> {
  const t0 = Date.now();
  for (const b of BUNDLED) await install(b);
  prune(BUNDLED);
  const t1 = Date.now();
  const heap = () => {
    const m = (performance as unknown as { memory?: { usedJSHeapSize?: number; totalJSHeapSize?: number } }).memory;
    return `JS heap ${Math.round((m?.usedJSHeapSize ?? 0) / 1e6)} MB used of ${Math.round((m?.totalJSHeapSize ?? 0) / 1e6)} MB`;
  };
  if (__DEV__) console.log(`[perf] before createTilawa: ${heap()}`);
  // Fully offline app: never touch the network except for user-initiated reports.
  const tilawa = await createTilawa({ tier: "lite", storage: storage(), pathOf, telemetry: false, recordEvidence: record });
  if (__DEV__) console.log(`[perf] after createTilawa: ${heap()}`);
  if (__DEV__) console.log(`[tilawa] engine ready: install ${t1 - t0} ms, createTilawa ${Date.now() - t1} ms`, tilawa.model);
  return tilawa;
}

let loading: Promise<Tilawa> | null = null;
let recording = false;

/**
 * The one engine, loaded once. A failed load is retried on the next call. `record` keeps the listener's evidence for
 * the Debug view; a change reloads the engine, so call it only between takes (the last take's sessions are gone).
 */
export function loadEngine(record = false): Promise<Tilawa> {
  if (loading && record !== recording) {
    void loading.then((t) => t.dispose()).catch(() => {});
    loading = null;
  }
  recording = record;
  loading ??= load(record).catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}
