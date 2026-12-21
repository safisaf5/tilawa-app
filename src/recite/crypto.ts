/**
 * The app's report ids need `crypto.randomUUID`, which React Native's Hermes doesn't provide. This fills only what's
 * missing from expo-crypto. `subtle.digest` gives @tilawa/core/report native SHA-256 for the audio, faster than the
 * SDK's plain-JS fallback. See docs/sdk-findings.md.
 */
import { CryptoDigestAlgorithm, digest, getRandomValues, randomUUID } from "expo-crypto";

const algorithms: Record<string, CryptoDigestAlgorithm> = { "SHA-256": CryptoDigestAlgorithm.SHA256 };

const g = globalThis as { crypto?: Partial<Crypto> };
const c = (g.crypto ??= {}) as Record<string, unknown>;
c.getRandomValues ??= getRandomValues;
c.randomUUID ??= randomUUID;
c.subtle ??= {
  digest(algorithm: string | { name: string }, data: BufferSource) {
    const name = typeof algorithm === "string" ? algorithm : algorithm.name;
    const alg = algorithms[name.toUpperCase()];
    if (!alg) return Promise.reject(new Error(`Unsupported digest ${name}`));
    return digest(alg, data);
  },
};
