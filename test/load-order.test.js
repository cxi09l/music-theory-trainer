import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

// theme-boot.js and main.js touch the DOM as they load; DOM tests boot the app
// themselves. VexFlow is not in index.html (notation.load injects it).
const BROWSER_ONLY = ["theme-boot.js", "main.js"];

describe("test/setup.js", () => {
  it("loads the same scripts as index.html, in the same order", () => {
    const page = [...read("index.html").matchAll(/<script src="src\/([^"]+)"/g)]
      .map((m) => m[1])
      .filter((p) => !BROWSER_ONLY.includes(p));
    const setup = [...read("test/setup.js").matchAll(/\bsrc\("([^"]+)"\)/g)]
      .map((m) => m[1])
      .filter((p) => !p.startsWith("vendor/"));
    expect(setup).toEqual(page);
  });
});
