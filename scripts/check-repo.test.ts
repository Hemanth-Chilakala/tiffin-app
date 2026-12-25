import { describe, expect, it } from "vitest";
import { checkFile } from "./check-repo.mjs";

// Fake secrets are assembled at run time so this file does not trip the check itself.
const fakeSarvamKey = ["sk", "abcd1234", "AbCdEfGhIjKlMnOpQrSt"].join("_");
const fakeGoogleKey = "AIza" + "B".repeat(35);

describe("checkFile", () => {
  it("refuses private folders and environment files", () => {
    expect(checkFile("reference/PLAN.md", "")).toContain("private folder");
    expect(checkFile(".scratch/C/notes.md", "")).toContain("private folder");
    expect(checkFile(".data/ledger.json", "")).toContain("private folder");
    expect(checkFile(".env", "")).toContain("environment file");
    expect(checkFile("app/.env.local", "")).toContain("environment file");
    expect(checkFile("subagent-usage.xlsx", null)).toContain("private file type");
  });

  it("allows the example environment file and ordinary sources", () => {
    expect(checkFile(".env.example", "SARVAM_API_KEY=\nSTORE=local\n")).toEqual([]);
    expect(checkFile("src/app/page.tsx", "export default function Home() {}")).toEqual([]);
  });

  it("refuses audio outside public/ only", () => {
    expect(checkFile("eval/clips/u01.wav", null)).toContain("audio outside public/");
    expect(checkFile("tests/e2e/fixture.webm", null)).toContain("audio outside public/");
    expect(checkFile("public/demo/story.mp3", null)).toEqual([]);
    expect(checkFile("tests/unit/fixtures/tone-chrome.webm", null)).toEqual([]);
    expect(checkFile("tests/unit/fixtures/tone-chrome.mp4", null)).toEqual([]);
    expect(checkFile("tests/unit/fixtures/voice.webm", null)).toContain("audio outside public/");
    expect(checkFile("other/tests/unit/fixtures/tone-chrome.webm", null)).toContain("audio outside public/");
  });

  it("finds key patterns inside files", () => {
    expect(checkFile("src/x.ts", `const k = "${fakeSarvamKey}";`)).toContain("Sarvam-style API key");
    expect(checkFile("docs/a.md", `key ${fakeGoogleKey}`)).toContain("Google API key");
    expect(checkFile("k.txt", "-----BEGIN " + "PRIVATE KEY-----")).toContain("private key");
    expect(checkFile("deploy.sh", "SARVAM_API_KEY=" + "x7".repeat(10))).toContain("assigned secret");
    expect(checkFile("infra/env.sh", "export SECRET=tiffin-sarvam-key")).toEqual([]);
    expect(checkFile("a.sh", "SPEND_KILL_SWITCH=true")).toEqual([]);
  });

  it("refuses private terms from the local list, ignoring case", () => {
    expect(checkFile("README.md", "We tried Secret-Model today", ["secret-model"])).toContain("private term");
    expect(checkFile("README.md", "Nothing here", ["secret-model"])).toEqual([]);
  });
});
