#!/usr/bin/env node
// Dev only: a local stand-in for the report endpoint, so the app's send path can be tested without touching
// production. It parses the multipart upload, validates it with @tilawa/core/report, and answers like the server,
// including DELETE /reports/:id with the X-Delete-Token it handed out.
//   node tools/report-sink.mjs [port=8099]
//   EXPO_PUBLIC_TILAWA_REPORT_ENDPOINT=http://localhost:8099/reports npx expo start --dev-client
import { createServer } from "node:http";
import { validateReport } from "@tilawa/core/report";

const port = Number(process.argv[2] ?? 8099);

/** The parts of a multipart/form-data body, by field name. */
function parts(body, boundary) {
  const out = {};
  const sep = Buffer.from(`--${boundary}`);
  let at = body.indexOf(sep);
  while (at !== -1) {
    const next = body.indexOf(sep, at + sep.length);
    if (next === -1) break;
    const chunk = body.subarray(at + sep.length + 2, next - 2);
    const split = chunk.indexOf("\r\n\r\n");
    const head = chunk.subarray(0, split).toString();
    const name = /name="([^"]+)"/.exec(head)?.[1];
    if (name) out[name] = { head, data: chunk.subarray(split + 4) };
    at = next;
  }
  return out;
}

createServer((req, res) => {
  if (req.method === "DELETE") {
    const id = /^\/reports\/([\w-]+)$/.exec(req.url ?? "")?.[1];
    const ok = !!id && req.headers["x-delete-token"] === "local-sink";
    console.log(`DELETE ${req.url} token=${ok ? "ok" : "refused"}`);
    res.writeHead(ok ? 200 : 403, { "content-type": "application/json" });
    return void res.end(JSON.stringify(ok ? { reportId: id, deleted: true } : { error: "forbidden" }));
  }
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", async () => {
    const body = Buffer.concat(chunks);
    const boundary = /boundary=([^;]+)/.exec(req.headers["content-type"] ?? "")?.[1];
    const p = boundary ? parts(body, boundary) : {};
    const auth = req.headers.authorization ? "Bearer <set>" : "none";
    if (!p.report || !p.audio) {
      console.log(`${req.method} ${req.url} auth=${auth} ${body.length} bytes: missing report or audio part`);
      return void res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: "invalid" }));
    }
    const json = p.report.data.toString("utf8");
    const result = await validateReport(json, new Uint8Array(p.audio.data));
    const report = JSON.parse(json);
    console.log(
      `${req.method} ${req.url} auth=${auth} report=${p.report.data.length}B audio=${p.audio.data.length}B ` +
        `valid=${result.ok}${result.ok ? "" : ` errors=${result.errors.join("; ")}`} id=${report.reportId} ` +
        `kind=${report.incidents?.map((i) => i.kind).join(",")} consent=${report.consent?.policy}/${report.consent?.version} ` +
        `audioMs=${report.audio?.durationMs} source=${report.source}`,
    );
    res.writeHead(result.ok ? 201 : 400, { "content-type": "application/json" });
    res.end(JSON.stringify(result.ok ? { reportId: report.reportId, receivedAt: new Date().toISOString(), deleteToken: "local-sink" } : { error: "invalid" }));
  });
}).listen(port, () => console.log(`report sink on http://localhost:${port}/reports`));
