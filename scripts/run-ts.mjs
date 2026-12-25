#!/usr/bin/env node
// Bundles a TypeScript script and runs it. Usage: node --env-file=.env scripts/run-ts.mjs <entry.ts> [args]
import { build } from "rolldown";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const entry = process.argv[2];
if (!entry) {
  console.error("Usage: node scripts/run-ts.mjs <entry.ts> [args]");
  process.exit(2);
}
const outDir = path.resolve(".scratch/run-ts");
mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, path.basename(entry).replace(/\.ts$/, ".mjs"));
await build({
  input: path.resolve(entry),
  platform: "node",
  write: true,
  output: { file: out, format: "esm" },
  logLevel: "silent",
  external: [/^@google-cloud\//, /^rolldown/],
  resolve: { alias: { "@": path.resolve("src") } },
});
process.argv.splice(2, 1);
await import(pathToFileURL(out).href);
