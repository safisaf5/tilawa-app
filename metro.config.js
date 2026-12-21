// Learn more https://docs.expo.dev/guides/customizing-metro
const fs = require("node:fs");
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// The bundled model (.onnx) and reference (.bin) ship as asset files, not JS.
config.resolver.assetExts.push("onnx", "bin");

// Dev only: the clip feed (src/recite/clip.ts) fetches public reciter WAVs from .dev-clips/ through Metro.
// Metro never runs in a release build, so this route doesn't exist there.
const clips = path.join(__dirname, ".dev-clips");
const enhance = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const next = enhance ? enhance(middleware, server) : middleware;
  return (req, res, fallthrough) => {
    const m = /^\/dev-clips\/([\w.-]+\.wav)$/.exec(req.url.split("?")[0]);
    if (!m) return next(req, res, fallthrough);
    const file = path.join(clips, m[1]);
    if (!fs.existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": "audio/wav" });
    fs.createReadStream(file).pipe(res);
  };
};

module.exports = config;
