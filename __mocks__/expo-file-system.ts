/// <reference types="node" />
/**
 * Test double for expo-file-system's File, Directory and Paths, in memory. Jest uses it for every test (a root
 * `__mocks__` next to node_modules), so no test touches the real disk. `fs.files` and `fs.digests` are exposed
 * for assertions.
 */
import { createHash } from "node:crypto";

type Disk = {
  files: Map<string, Uint8Array>;
  dirs: Set<string>;
  digests: number;
  reset(): void;
};
/** The disk outlives a module reload (`jest.isolateModules`), as a real one outlives an app launch. */
const g = globalThis as { fakeDisk?: Disk };
export const fs: Disk = (g.fakeDisk ??= {
  files: new Map<string, Uint8Array>(),
  dirs: new Set<string>(["file:///cache", "file:///document"]),
  /** How many digests were computed, so a test can tell a hash was skipped. */
  digests: 0,
  reset() {
    this.files.clear();
    this.dirs = new Set(["file:///cache", "file:///document"]);
    this.digests = 0;
  },
});

type Part = string | Entry;
const join = (parts: Part[]) => {
  const path = parts.map((p) => (typeof p === "string" ? p : p.uri).replace(/^file:\/\//, "")).join("/");
  return `file://${`/${path}`.replace(/\/+/g, "/").replace(/(.)\/$/, "$1")}`;
};
const parentOf = (uri: string) => uri.slice(0, uri.lastIndexOf("/"));

abstract class Entry {
  uri: string;
  constructor(...parts: Part[]) {
    this.uri = join(parts);
  }
  get name() {
    return this.uri.slice(this.uri.lastIndexOf("/") + 1);
  }
  get parentDirectory() {
    return new Directory(parentOf(this.uri));
  }
}

const mustHaveParent = (uri: string) => {
  if (!fs.dirs.has(parentOf(uri))) throw new Error(`No directory ${parentOf(uri)}`);
};

export class File extends Entry {
  get exists() {
    return fs.files.has(this.uri);
  }
  get size() {
    return fs.files.get(this.uri)?.length ?? 0;
  }
  writeSync(content: string | Uint8Array) {
    mustHaveParent(this.uri);
    fs.files.set(this.uri, typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content));
  }
  async write(content: string | Uint8Array) {
    this.writeSync(content);
  }
  private read() {
    const b = fs.files.get(this.uri);
    if (!b) throw new Error(`No file ${this.uri}`);
    return b;
  }
  async bytes() {
    return new Uint8Array(this.read());
  }
  async text() {
    return new TextDecoder().decode(this.read());
  }
  textSync() {
    return new TextDecoder().decode(this.read());
  }
  async digest(algorithm: string) {
    if (algorithm !== "SHA-256") throw new Error(`Unsupported ${algorithm}`);
    fs.digests++;
    return createHash("sha256").update(this.read()).digest("hex");
  }
  create() {
    mustHaveParent(this.uri);
    if (fs.files.has(this.uri)) throw new Error(`${this.uri} exists`);
    fs.files.set(this.uri, new Uint8Array());
  }
  delete() {
    if (!fs.files.delete(this.uri)) throw new Error(`No file ${this.uri}`);
  }
  async copy(dest: File) {
    mustHaveParent(dest.uri);
    if (fs.files.has(dest.uri)) throw new Error(`${dest.uri} exists`);
    fs.files.set(dest.uri, new Uint8Array(this.read()));
  }
  async move(dest: File) {
    await this.copy(dest);
    fs.files.delete(this.uri);
    this.uri = dest.uri;
  }
}

export class Directory extends Entry {
  get exists() {
    return fs.dirs.has(this.uri);
  }
  create(o: { intermediates?: boolean; idempotent?: boolean } = {}) {
    if (fs.dirs.has(this.uri)) {
      if (o.idempotent) return;
      throw new Error(`${this.uri} exists`);
    }
    if (!o.intermediates) mustHaveParent(this.uri);
    for (let d = this.uri; d.length > "file://".length && !fs.dirs.has(d); d = parentOf(d)) fs.dirs.add(d);
  }
  delete() {
    if (!fs.dirs.has(this.uri)) throw new Error(`No directory ${this.uri}`);
    const inside = (u: string) => u === this.uri || u.startsWith(`${this.uri}/`);
    for (const f of [...fs.files.keys()]) if (inside(f)) fs.files.delete(f);
    for (const d of [...fs.dirs]) if (inside(d)) fs.dirs.delete(d);
  }
  list(): (File | Directory)[] {
    const kids = (all: Iterable<string>) => [...all].filter((u) => parentOf(u) === this.uri);
    return [...kids(fs.dirs).map((u) => new Directory(u)), ...kids(fs.files.keys()).map((u) => new File(u))];
  }
  async move(dest: Directory) {
    mustHaveParent(dest.uri);
    if (fs.dirs.has(dest.uri)) throw new Error(`${dest.uri} exists`);
    const from = this.uri;
    const re = (u: string) => dest.uri + u.slice(from.length);
    for (const [f, b] of [...fs.files]) if (f.startsWith(`${from}/`)) (fs.files.delete(f), fs.files.set(re(f), b));
    for (const d of [...fs.dirs]) if (d === from || d.startsWith(`${from}/`)) (fs.dirs.delete(d), fs.dirs.add(re(d)));
    this.uri = dest.uri;
  }
}

export const Paths = {
  get cache() {
    return new Directory("file:///cache");
  },
  get document() {
    return new Directory("file:///document");
  },
};
