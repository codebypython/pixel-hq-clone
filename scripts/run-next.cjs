"use strict";

const { spawnSync } = require("node:child_process");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const wasmDir = path.join(rootDir, "node_modules", "@next", "swc-wasm-nodejs");
const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next");
const args = process.argv.slice(2);

const res = spawnSync(process.execPath, [nextBin, ...args], {
  cwd: rootDir,
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_TEST_WASM_DIR: process.env.NEXT_TEST_WASM_DIR || wasmDir,
  },
});

process.exit(res.status === null ? 1 : res.status);
