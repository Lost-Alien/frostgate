import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "dist/lambda");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, "policies"), { recursive: true });

await build({
  entryPoints: [path.resolve(__dirname, "src/lambda.ts")],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outfile: path.join(outDir, "index.cjs"),
  sourcemap: false,
  minify: false,
  external: [],
  banner: {
    js: "// FrostGate AWS Lambda Bundle — Author: Dev Kumar Sharma <devkumar31478@gmail.com>",
  },
  logLevel: "info",
});

// Copy Cedar WASM binary & holiday_freeze.cedar right next to index.cjs
const wasmSrc = path.resolve(__dirname, "node_modules/@cedar-policy/cedar-wasm/nodejs/cedar_wasm_bg.wasm");
fs.copyFileSync(wasmSrc, path.join(outDir, "cedar_wasm_bg.wasm"));
fs.copyFileSync(
  path.resolve(__dirname, "policies/holiday_freeze.cedar"),
  path.join(outDir, "policies/holiday_freeze.cedar")
);

// Also provide a thin index.js wrapper and CommonJS package marker so Lambda handler "index.handler" resolves cleanly
fs.writeFileSync(
  path.join(outDir, "package.json"),
  JSON.stringify({ type: "commonjs" }, null, 2) + "\n",
  "utf8"
);
fs.writeFileSync(
  path.join(outDir, "index.js"),
  'module.exports = require("./index.cjs");\n',
  "utf8"
);

// Check packaged sizes
const files = fs.readdirSync(outDir, { recursive: true });
console.log("Packaged Lambda files:", files);
