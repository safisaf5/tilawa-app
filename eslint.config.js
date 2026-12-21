// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  { ignores: ["dist/*", "ios/*", "android/*", ".dev-clips/*"] },
  // The bundled model and reference are Metro assets, which the import resolver can't follow.
  { rules: { "import/no-unresolved": ["error", { ignore: ["\\.(onnx|bin)$"] }] } },
]);
