import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CORE_MODULES, UI_MODULES } from "../scripts/app-modules.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

// theme-boot.js and main.js touch the DOM as they load; DOM tests boot the app
// themselves. VexFlow is not in index.html (notation.load injects it).
const BROWSER_ONLY = ["theme-boot.js", "main.js"];
const MODULES = [...CORE_MODULES, ...UI_MODULES];

describe("scripts/app-modules.mjs", () => {
  it("lists the same scripts as index.html, in the same order", () => {
    const page = [...read("index.html").matchAll(/<script src="src\/([^"]+)"/g)]
      .map((m) => m[1])
      .filter((p) => !BROWSER_ONLY.includes(p));
    expect(MODULES).toEqual(page);
  });

  it("lists the same scripts as the sw.js precache, in the same order", () => {
    const shell = [...read("sw.js").matchAll(/"src\/([^"]+\.js)"/g)]
      .map((m) => m[1])
      .filter((p) => MODULES.includes(p));
    expect(shell).toEqual(MODULES);
  });
});
