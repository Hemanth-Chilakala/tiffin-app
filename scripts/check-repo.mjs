#!/usr/bin/env node
// Fails when a file that must stay private is tracked: private folders, secrets, keys, or audio outside public/.
//   node scripts/check-repo.mjs          checks tracked files (what CI sees)
//   node scripts/check-repo.mjs --all    also checks untracked files that are not ignored (what the next commit could add)
// Extra words to refuse can be listed one per line in a git-ignored file named by PRIVATE_TERMS_FILE
// (default .scratch/private-terms.txt). That list is never written into the repository.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

const PRIVATE_PATHS = [
  [/^(reference|\.scratch|\.data)\//, "private folder"],
  [/(^|\/)\.env(\.(?!example$)[^/]*)?$/, "environment file"],
  [/\.(xlsx|pem|p12|key)$/i, "private file type"],
  [/(^|\/)(credentials|service-account)[^/]*\.json$/i, "credentials file"],
];

const AUDIO = /\.(wav|mp3|mp4|m4a|aac|ogg|oga|opus|webm|flac|pcm|amr|3gp|wma)$/i;
/** Audio allowed outside public/, by exact path only: generated test tones with no voice in them. */
const ALLOWED_AUDIO = new Set(["tests/unit/fixtures/tone-chrome.webm", "tests/unit/fixtures/tone-chrome.mp4"]);

const SECRET_PATTERNS = [
  [/\bsk_[a-z0-9]{6,}_[A-Za-z0-9]{16,}\b/, "Sarvam-style API key"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "Google API key"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/"private_key_id"\s*:/, "service account key"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key"],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, "GitHub token"],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, "Slack token"],
  // A value of 16+ key characters with at least one digit and one letter; names like "tiffin-sarvam-key" pass.
  [/^\s*(export\s+)?[A-Z0-9_]*(API_KEY|SECRET|TOKEN|PASSWORD)\s*=\s*['"]?(?=[A-Za-z_+/=]*\d)(?=[0-9_+/=]*[A-Za-z])[A-Za-z0-9_+/=]{16,}(['"\s]|$)/m, "assigned secret"],
];

const MAX_SCAN_BYTES = 2_000_000;

/** Returns problems for one file. `content` is null for binary or unreadable files. */
export function checkFile(path, content, privateTerms = []) {
  const problems = [];
  for (const [pattern, label] of PRIVATE_PATHS) if (pattern.test(path)) problems.push(label);
  if (AUDIO.test(path) && !path.startsWith("public/") && !ALLOWED_AUDIO.has(path)) problems.push("audio outside public/");
  if (content !== null) {
    for (const [pattern, label] of SECRET_PATTERNS) if (pattern.test(content)) problems.push(label);
    const lower = content.toLowerCase();
    for (const term of privateTerms) if (lower.includes(term.toLowerCase())) problems.push("private term");
  }
  return problems;
}

function listFiles(all) {
  const args = all ? ["ls-files", "-z", "--cached", "--others", "--exclude-standard"] : ["ls-files", "-z"];
  return execFileSync("git", args, { encoding: "utf8" }).split("\0").filter(Boolean);
}

function readText(path) {
  try {
    if (statSync(path).size > MAX_SCAN_BYTES) return null;
    const buffer = readFileSync(path);
    return buffer.includes(0) ? null : buffer.toString("utf8");
  } catch {
    return null;
  }
}

function loadPrivateTerms() {
  const file = process.env.PRIVATE_TERMS_FILE || ".scratch/private-terms.txt";
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split(/\r?\n/).map((t) => t.trim()).filter((t) => t && !t.startsWith("#"));
}

function main() {
  const all = process.argv.includes("--all");
  const terms = loadPrivateTerms();
  const files = listFiles(all);
  if (files.length === 0) {
    console.error("git listed no files, so nothing was checked.");
    process.exit(1);
  }
  let failures = 0;
  for (const path of files) {
    if (!existsSync(path)) continue;
    const problems = checkFile(path, readText(path), terms);
    if (problems.length) {
      failures++;
      console.error(`${path}: ${[...new Set(problems)].join(", ")}`);
    }
  }
  const scope = all ? "tracked and untracked" : "tracked";
  const extra = terms.length ? `, plus ${terms.length} private terms` : "";
  if (failures) {
    console.error(`\n${failures} of ${files.length} ${scope} files must not be committed${extra}.`);
    process.exit(1);
  }
  console.log(`Checked ${files.length} ${scope} files${extra}: nothing private found.`);
}

if (process.argv[1]?.replaceAll("\\", "/").endsWith("scripts/check-repo.mjs")) main();
