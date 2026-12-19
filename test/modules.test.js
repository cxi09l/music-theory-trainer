import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

// Shipped outside the import graph: theme-boot.js is a classic script that runs
// in <head> before first paint; the worklet is loaded by audioWorklet.addModule.
const OUTSIDE = ["src/theme-boot.js", "src/audio-capture-worklet.js"];
const ENTRY = "src/main.js";

const shipped = fs.readdirSync(path.join(root, "src"), { recursive: true })
  .map((f) => path.posix.join("src", f.split(path.sep).join("/")))
  .filter((f) => f.endsWith(".js") && !f.startsWith("src/vendor/"));

const IMPORT = /^\s*import\s+(?:[\w$]+\s+from\s+)?"([^"]+)";?\s*$/gm;
const DYNAMIC_IMPORT = /\bimport\("(\.{1,2}\/[^"]+)"\)/g;
const specifiers = (file) => [...read(file).matchAll(IMPORT), ...read(file).matchAll(DYNAMIC_IMPORT)].map((m) => m[1]);
const resolve = (from, spec) => path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));

function importGraph() {
  const graph = new Map();
  const visit = (file) => {
    if (graph.has(file)) return;
    const deps = specifiers(file).map((s) => resolve(file, s));
    graph.set(file, deps);
    deps.forEach(visit);
  };
  visit(ENTRY);
  return graph;
}

// Files a module asks for by path at runtime (vendor scripts it injects, the
// worklet it adds), written as "src/..." relative to index.html.
function onDemand(files) {
  return [...new Set(files.flatMap((f) => [...read(f).matchAll(/"(src\/[^"]+\.js)"/g)].map((m) => m[1])))];
}

const shell = () => [...read("sw.js").matchAll(/^\s*"([^"]+)",$/gm)].map((m) => m[1]);

describe("index.html", () => {
  it("loads theme-boot.js as a classic script in <head> and main.js as the one module entry", () => {
    const html = read("index.html");
    const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
    expect(scripts).toEqual([
      '<script src="src/theme-boot.js">',
      '<script type="module" src="src/main.js">',
    ]);
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toContain('<script src="src/theme-boot.js">');
    expect(head).not.toContain("src/main.js");
  });

  it("shows a message in <main> for a page whose modules never load", () => {
    const main = read("index.html").match(/<main id="main"[^>]*>([\s\S]*?)<\/main>/)[1];
    expect(main).toMatch(/class="[^"]*\bboot-fallback\b/);
    expect(main).toMatch(/npm start/);
  });
});

describe("module graph", () => {
  it("imports by relative path with the .js extension, to files that exist", () => {
    for (const file of shipped.filter((f) => !OUTSIDE.includes(f))) {
      for (const spec of specifiers(file)) {
        expect(spec, `${file}: ${spec}`).toMatch(/^\.\.?\/.*\.js$/);
        expect(fs.existsSync(path.join(root, resolve(file, spec))), `${file}: ${spec}`).toBe(true);
      }
    }
  });

  it("reaches every file under src/ from main.js, apart from theme-boot.js and the worklet", () => {
    const reachable = new Set(importGraph().keys());
    for (const file of shipped) {
      if (OUTSIDE.includes(file)) expect(reachable.has(file), file).toBe(false);
      else expect(reachable.has(file), `${file} is not imported by anything reachable from ${ENTRY}`).toBe(true);
    }
  });

  it("keeps theme-boot.js and the worklet free of imports and exports", () => {
    for (const file of OUTSIDE) {
      expect(read(file), file).not.toMatch(/^\s*(import|export)\b/m);
    }
  });

  it("wires modules with imports, never through a global MTT namespace", () => {
    for (const file of shipped) {
      expect(read(file), file).not.toMatch(/\bMTT\b/);
      expect(read(file), file).not.toMatch(/\bmodule\.exports\b|\brequire\(/);
    }
  });
});

describe("sw.js precache", () => {
  it("lists every module reachable from main.js and every file loaded on demand", () => {
    const listed = new Set(shell());
    const modules = [...importGraph().keys()];
    const lazy = onDemand(modules);
    expect(lazy).toEqual(expect.arrayContaining(["src/vendor/vexflow-bravura.js", "src/audio-capture-worklet.js"]));
    for (const file of [...modules, ...lazy, ...OUTSIDE]) expect(listed.has(file), `${file} missing from SHELL`).toBe(true);
  });

  it("names only files that exist", () => {
    for (const file of shell()) expect(fs.existsSync(path.join(root, file)), file).toBe(true);
  });
});
