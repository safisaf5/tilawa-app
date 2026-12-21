/* eslint-disable @typescript-eslint/no-require-imports -- each test re-requires the modules after jest.resetModules() */
import { AppState } from "react-native";

type Reports = typeof import("../index");
type Fake = typeof import("../../../__mocks__/expo-file-system");

type Listener = (state: { isConnected: boolean }) => void;
jest.mock("expo-network", () => {
  const listeners = new Set<Listener>();
  return {
    addNetworkStateListener: (l: Listener) => {
      listeners.add(l);
      return { remove: () => listeners.delete(l) };
    },
    emit: (state: { isConnected: boolean }) => listeners.forEach((l) => l(state)),
  };
});

/** Records each part by name, as the app builds the multipart body (Node's own FormData would turn a file part into text). */
class Form {
  parts = new Map<string, unknown>();
  append(name: string, value: unknown) {
    this.parts.set(name, value);
  }
}

let reports: Reports;
let fixtureReport: typeof import("../../__fixtures__/report").fixtureReport;
let fs: Fake["fs"];
let Paths: Fake["Paths"];
const fetchMock = jest.fn();

beforeEach(() => {
  jest.resetModules();
  process.env.EXPO_PUBLIC_TILAWA_INGEST_KEY = "test-key";
  ({ fs, Paths } = require("expo-file-system") as Fake);
  fs.reset();
  reports = require("../index") as Reports;
  ({ fixtureReport } = require("../../__fixtures__/report") as typeof import("../../__fixtures__/report"));
  // After the modules load: importing Expo installs its own fetch.
  Object.defineProperty(globalThis, "fetch", { value: fetchMock, writable: true, configurable: true });
  Object.defineProperty(globalThis, "FormData", { value: Form, writable: true, configurable: true });
  fetchMock.mockReset();
  jest.useFakeTimers({ doNotFake: ["setImmediate"] });
});

afterEach(() => jest.useRealTimers());

const offline = () => fetchMock.mockRejectedValue(new TypeError("Network request failed"));
const reply = (status: number, body: object, headers: Record<string, string> = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
  headers: { get: (name: string) => headers[name] ?? null },
});
/** The id of the report an upload carries: its report.json part lives in the report's pending folder. */
const idOf = (init: RequestInit) => ((init.body as unknown as Form).parts.get("report") as { uri: string }).uri.split("/").at(-2);
/** The server's receipt: the report's id and a delete token. */
const receipt = (init: RequestInit, token: string, status = 201) => reply(status, { reportId: idOf(init), receivedAt: "x", deleteToken: token });
const online = (token = "tok") =>
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) =>
    init.method === "DELETE" ? reply(200, { deleted: true }) : receipt(init, token),
  );
const pendingFiles = (id: string) => [...fs.files.keys()].filter((k) => k.includes(id));
const settle = () => new Promise((r) => setImmediate(r));
/** Runs the clock `ms` on, then lets the work that started finish (hashing a report takes real turns of the loop). */
const wait = async (ms: number) => {
  await jest.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 20; i++) await settle();
};

test("a report waiting to be sent is kept where neither OS backs it up", async () => {
  offline();
  const r = await fixtureReport();
  expect(await reports.submit(r)).toEqual({ status: "queued" });
  expect(pendingFiles(r.reportId)).toHaveLength(2);
  expect(pendingFiles(r.reportId).every((k) => k.startsWith(Paths.cache.uri))).toBe(true);
});

test("startup drops pending files the queue doesn't know, and queue entries whose files are gone", async () => {
  offline();
  const kept = await fixtureReport();
  const lost = await fixtureReport();
  await reports.submit(kept);
  await reports.submit(lost);
  // A crash between writing a report's files and queueing it leaves files no queue entry points at.
  const dir = pendingFiles(kept.reportId)[0].replace(/\/[^/]+\/[^/]+$/, "");
  fs.files.set(`${dir}/orphan/audio.wav`, new Uint8Array(4));
  fs.dirs.add(`${dir}/orphan`);
  for (const f of pendingFiles(lost.reportId)) fs.files.delete(f);
  fetchMock.mockClear();
  online();
  reports.startReports()();
  expect([...fs.files.keys()].filter((k) => k.includes("orphan"))).toEqual([]);
  await reports.flushPending();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(reports.sentReports().map((s) => s.id)).toEqual([kept.reportId]);
});

test("a report sent from the queue keeps its delete receipt", async () => {
  offline();
  const r = await fixtureReport("warning");
  await reports.submit(r);
  online("queued-token");
  await reports.flushPending();
  expect(reports.sentReports()).toEqual([expect.objectContaining({ id: r.reportId, kind: "warning", deleteToken: "queued-token" })]);
  expect(pendingFiles(r.reportId)).toEqual([]);
});

test("a report sent at once keeps its delete receipt", async () => {
  online("now-token");
  const r = await fixtureReport();
  expect(await reports.submit(r)).toEqual({ status: "sent", deleteToken: "now-token" });
  expect(reports.sentReports()).toEqual([expect.objectContaining({ id: r.reportId, deleteToken: "now-token" })]);
});

test("deleting a sent report asks the server with its delete token, then forgets it", async () => {
  online("tok");
  const r = await fixtureReport();
  await reports.submit(r);
  await reports.deleteSent(r.reportId);
  expect(fetchMock).toHaveBeenLastCalledWith(
    `${reports.REPORT_ENDPOINT}/${r.reportId}`,
    expect.objectContaining({ method: "DELETE", headers: { "X-Delete-Token": "tok" } }),
  );
  expect(reports.sentReports()).toEqual([]);
});

test("a delete the server refuses keeps the receipt", async () => {
  online("tok");
  const r = await fixtureReport();
  await reports.submit(r);
  fetchMock.mockResolvedValue(reply(503, {}));
  await expect(reports.deleteSent(r.reportId)).rejects.toThrow();
  expect(reports.sentReports()).toHaveLength(1);
});

test("pending reports are retried when the app comes back to the foreground or the network returns", async () => {
  const onChange = jest.spyOn(AppState, "addEventListener");
  offline();
  const first = await fixtureReport();
  await reports.submit(first);
  const stop = reports.startReports();
  await wait(0);
  online();
  const [, handler] = onChange.mock.calls.find(([type]) => type === "change")!;
  (handler as (s: string) => void)("active");
  await wait(0);
  expect(reports.sentReports().map((s) => s.id)).toEqual([first.reportId]);

  offline();
  const second = await fixtureReport();
  await reports.submit(second);
  online();
  (require("expo-network") as { emit: (e: { isConnected: boolean }) => void }).emit({ isConnected: true });
  await wait(0);
  expect(reports.sentReports().map((s) => s.id).sort()).toEqual([first.reportId, second.reportId].sort());
  stop();
});

describe("a report counts as sent only with its receipt", () => {
  test("a success whose reply can't be read stays pending, and the retry's receipt (a fresh token) sends it", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 201, text: async () => Promise.reject(new Error("connection reset")), headers: { get: () => null } });
    const r = await fixtureReport();
    expect(await reports.submit(r)).toEqual({ status: "queued" });
    expect(pendingFiles(r.reportId)).toHaveLength(2);
    expect(reports.sentReports()).toEqual([]);
    // The server has it: an identical retry gets 200 and a new delete token.
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => receipt(init, "fresh", 200));
    await wait(10_000);
    expect(reports.sentReports()).toEqual([expect.objectContaining({ id: r.reportId, deleteToken: "fresh" })]);
    expect(pendingFiles(r.reportId)).toEqual([]);
  });

  test("a reply for another report, or without a delete token, isn't a receipt", async () => {
    const r = await fixtureReport();
    fetchMock.mockResolvedValueOnce(reply(201, { reportId: "another", deleteToken: "tok" }));
    expect(await reports.submit(r)).toEqual({ status: "queued" });
    fetchMock.mockImplementationOnce(async (_url: string, init: RequestInit) => reply(201, { reportId: idOf(init) }));
    await wait(10_000);
    expect(reports.sentReports()).toEqual([]);
    expect(pendingFiles(r.reportId)).toHaveLength(2);
  });
});

describe("sending without a storm", () => {
  test("the send at once and the retry loop upload a report once between them", async () => {
    const answers: (() => void)[] = [];
    fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((done) => answers.push(() => done(receipt(init, "tok")))));
    const r = await fixtureReport();
    const sent = reports.submit(r);
    await wait(0);
    const flushed = reports.flushPending();
    await wait(0);
    answers.forEach((a) => a());
    expect(await sent).toEqual({ status: "sent", deleteToken: "tok" });
    await flushed;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("a server error backs off, doubling each time, whatever asks for a retry meanwhile", async () => {
    fetchMock.mockResolvedValue(reply(503, {}));
    await reports.submit(await fixtureReport());
    for (let i = 0; i < 5; i++) await reports.flushPending(); // the network flapping, the app coming back
    await reports.submit(await fixtureReport()); // a new report waits its turn too
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await wait(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await wait(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await wait(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  test("a 429 waits as long as its Retry-After says", async () => {
    fetchMock.mockResolvedValue(reply(429, { error: "rate_limited" }, { "Retry-After": "120" }));
    expect(await reports.submit(await fixtureReport())).toEqual({ status: "queued" });
    await wait(119_000);
    await reports.flushPending();
    await wait(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await wait(1_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("a retry 1 ms before a 429's deadline, with the clock ticking over it mid-check, still leaves a retry armed", async () => {
    fetchMock.mockResolvedValue(reply(429, { error: "rate_limited" }, { "Retry-After": "120" }));
    await reports.submit(await fixtureReport());
    await wait(119_999);
    const t = Date.now();
    let reads = 0;
    const clock = jest.spyOn(Date, "now").mockImplementation(() => t + Math.min(reads++, 1));
    try {
      await reports.flushPending();
    } finally {
      clock.mockRestore();
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await wait(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("one upload at a time: a report queued behind a 429 waits out its Retry-After too", async () => {
    let answer!: () => void;
    fetchMock
      .mockImplementationOnce(() => new Promise((done) => (answer = () => done(reply(429, { error: "rate_limited" }, { "Retry-After": "120" })))))
      .mockResolvedValue(reply(503, {}));
    const first = reports.submit(await fixtureReport());
    await wait(0);
    const second = reports.submit(await fixtureReport());
    await wait(0);
    expect(fetchMock).toHaveBeenCalledTimes(1); // the second waits for the first's answer
    answer();
    expect(await Promise.all([first, second])).toEqual([{ status: "queued" }, { status: "queued" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await wait(119_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await wait(1_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("a restart still waits out a 429's Retry-After", async () => {
    fetchMock.mockResolvedValue(reply(429, { error: "rate_limited" }, { "Retry-After": "120" }));
    await reports.submit(await fixtureReport());
    await wait(30_000);
    // The app restarts: its timers die (clearAllTimers also rewinds the clock), and new modules load over the same
    // database and files.
    const now = Date.now();
    jest.clearAllTimers();
    jest.setSystemTime(now);
    const kept = require("../../progress/db");
    jest.resetModules();
    jest.doMock("../../progress/db", () => kept);
    try {
      reports = require("../index") as Reports;
      Object.defineProperty(globalThis, "fetch", { value: fetchMock, writable: true, configurable: true });
      fetchMock.mockClear();
      online();
      reports.startReports();
      await wait(89_000);
      expect(fetchMock).not.toHaveBeenCalled();
      await wait(1_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(reports.sentReports()).toHaveLength(1);
    } finally {
      jest.dontMock("../../progress/db");
    }
  });

  test("a network failure (DNS, a reset connection) retries on a timer, and at once when the network returns", async () => {
    const stop = reports.startReports();
    offline();
    await reports.submit(await fixtureReport());
    fetchMock.mockClear();
    await wait(10_000); // the device thinks it is online, so no network event comes: the timer retries
    expect(fetchMock).toHaveBeenCalledTimes(1);
    online();
    (require("expo-network") as { emit: (e: { isConnected: boolean }) => void }).emit({ isConnected: true });
    await wait(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(reports.sentReports()).toHaveLength(1);
    stop();
  });

  test("an upload that never answers times out after a minute and stays pending", async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) => new Promise((_, fail) => init.signal?.addEventListener("abort", () => fail(new Error("aborted")))),
    );
    const r = await fixtureReport();
    const sent = reports.submit(r);
    await wait(0);
    await wait(60_000);
    expect(await sent).toEqual({ status: "queued" });
    expect(pendingFiles(r.reportId)).toHaveLength(2);
  });
});
