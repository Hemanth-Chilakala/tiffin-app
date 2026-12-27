import { globSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { expect, it } from "vitest";

it("the app imports only its own files, since scripts, tests and eval are left out of the live build", () => {
  const src = resolve("src");
  const outside = globSync("src/**/*.{ts,tsx}").flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?\s*"(\.[^"]+)"/g)]
      .map((m) => m[1]!)
      .filter((path) => relative(src, resolve(dirname(file), path)).startsWith(".."))
      .map((path) => `${file}: ${path}`));
  expect(outside).toEqual([]);
});
