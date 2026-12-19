import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(root, p), "utf8");
const require = createRequire(import.meta.url);
const { registerServiceWorker } = require(path.join(root, "src", "main.js"));

const SCOPE = "https://example.test/app/";

class FakeCache {
  constructor() { this.entries = new Map(); }
  key(req) { return typeof req === "string" ? req : req.url; }
  async addAll(requests) { for (const r of requests) this.entries.set(this.key(r), new Response("precached " + this.key(r))); }
  async put(req, res) { this.entries.set(this.key(req), res); }
  async match(req) { const r = this.entries.get(this.key(req)); return r ? r.clone() : undefined; }
  async keys() { return [...this.entries.keys()].map((url) => new Request(url)); }
  async delete(req) { return this.entries.delete(this.key(req)); }
}

function loadWorker() {
  const stores = new Map();
  const caches = {
    async open(name) { if (!stores.has(name)) stores.set(name, new FakeCache()); return stores.get(name); },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
  };
  const handlers = {};
  const network = { online: true, fetch: vi.fn() };
  network.fetch.mockImplementation(async (req) => {
    if (!network.online) throw new TypeError("Failed to fetch");
    return new Response("fresh " + req.url);
  });
  const self = {
    location: { href: SCOPE + "sw.js" },
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
  };
  const context = vm.createContext({ self, caches, fetch: network.fetch, URL, Request, Response, Set, Promise });
  vm.runInContext(read("sw.js"), context);

  async function lifecycle(type) {
    let done;
    handlers[type]({ waitUntil: (p) => { done = p; } });
    await done;
  }
  async function request(url, init) {
    let response;
    handlers.fetch({ request: new Request(url, init), respondWith: (p) => { response = p; } });
    return response ? (await response).text() : undefined;
  }
  return { stores, network, self, lifecycle, request };
}

async function installedWorker() {
  const w = loadWorker();
  await w.lifecycle("install");
  await w.lifecycle("activate");
  return w;
}

function precachedPaths(worker) {
  return [...worker.stores.get("motif-shell-v1").entries.keys()].map((url) => url.slice(SCOPE.length));
}

function listFiles(dir) {
  return readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.posix.join(dir, e.name);
    return e.isDirectory() ? listFiles(rel) : [rel];
  });
}

describe("service worker precache", () => {
  it("covers every app file the page or a lazy loader can request", async () => {
    const cached = new Set(precachedPaths(await installedWorker()));
    const linked = [...read("index.html").matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map((m) => m[1]);
    const shipped = listFiles("src").filter((f) => f.endsWith(".js"));
    for (const file of [...linked, ...shipped, ...listFiles("icons")]) expect(cached, file).toContain(file);
  });

  it("names only files that exist", async () => {
    for (const file of precachedPaths(await installedWorker())) expect(existsSync(path.join(root, file)), file).toBe(true);
  });

  it("takes control on first install", async () => {
    const w = await installedWorker();
    expect(w.self.skipWaiting).toHaveBeenCalled();
    expect(w.self.clients.claim).toHaveBeenCalled();
  });
});

describe("service worker fetch", () => {
  it("serves the network copy when online and keeps it for later", async () => {
    const w = await installedWorker();
    expect(await w.request(SCOPE + "src/music.js")).toBe("fresh " + SCOPE + "src/music.js");
    w.network.online = false;
    expect(await w.request(SCOPE + "src/music.js")).toBe("fresh " + SCOPE + "src/music.js");
  });

  it("falls back to the precache offline, including lazily loaded vendor files", async () => {
    const w = await installedWorker();
    w.network.online = false;
    expect(await w.request(SCOPE + "src/vendor/piano-fluidr3.js")).toBe("precached " + SCOPE + "src/vendor/piano-fluidr3.js");
  });

  it("answers the scope root and any hash or query with index.html offline", async () => {
    const w = await installedWorker();
    w.network.online = false;
    const page = "precached " + SCOPE + "index.html";
    expect(await w.request(SCOPE)).toBe(page);
    expect(await w.request(SCOPE + "?utm=x#learn/g4-key-signatures")).toBe(page);
  });

  it("leaves other origins, other paths and non-GET requests to the browser", async () => {
    const w = await installedWorker();
    expect(await w.request("https://api.github.com/gists")).toBeUndefined();
    expect(await w.request("https://example.test/other-app/index.html")).toBeUndefined();
    expect(await w.request(SCOPE + "index.html", { method: "POST", body: "x" })).toBeUndefined();
  });

  it("rejects offline requests it has no copy of", async () => {
    const w = loadWorker();
    w.network.online = false;
    await expect(w.request(SCOPE + "styles.css")).rejects.toThrow("Failed to fetch");
  });
});

describe("service worker activate", () => {
  it("drops older app caches and stray entries but leaves other caches alone", async () => {
    const w = loadWorker();
    w.stores.set("motif-shell-v0", new FakeCache());
    w.stores.set("another-app", new FakeCache());
    await w.lifecycle("install");
    await w.stores.get("motif-shell-v1").put(SCOPE + "removed.js", new Response(""));
    await w.lifecycle("activate");
    expect([...w.stores.keys()].sort()).toEqual(["another-app", "motif-shell-v1"]);
    expect(precachedPaths(w)).not.toContain("removed.js");
  });
});

describe("web app manifest", () => {
  it("installs at the app root with icons that exist", () => {
    const manifest = JSON.parse(read("manifest.webmanifest"));
    expect(manifest).toMatchObject({ start_url: "./", scope: "./", display: "standalone" });
    for (const icon of manifest.icons) expect(existsSync(path.join(root, icon.src)), icon.src).toBe(true);
  });
});

describe("registerServiceWorker", () => {
  const nav = () => ({ serviceWorker: { register: vi.fn(() => Promise.resolve()) } });

  it("registers over http(s)", () => {
    const n = nav();
    registerServiceWorker(n, { protocol: "https:" });
    expect(n.serviceWorker.register).toHaveBeenCalledWith("sw.js");
  });

  it("skips file:// and browsers without service workers", () => {
    const n = nav();
    registerServiceWorker(n, { protocol: "file:" });
    expect(n.serviceWorker.register).not.toHaveBeenCalled();
    expect(() => registerServiceWorker({}, { protocol: "https:" })).not.toThrow();
  });

  it("swallows a failed registration", async () => {
    const failing = { serviceWorker: { register: vi.fn(() => Promise.reject(new Error("blocked"))) } };
    registerServiceWorker(failing, { protocol: "https:" });
    await new Promise((r) => setTimeout(r, 0));
  });
});
