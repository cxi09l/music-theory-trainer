import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import main from "../src/main.js";

const root = path.join(__dirname, "..");
const read = (p) => readFileSync(path.join(root, p), "utf8");
const { registerServiceWorker } = main;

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
  const context = vm.createContext({
    self, caches, fetch: network.fetch, URL, Request, Response,
    setTimeout: (...a) => setTimeout(...a), clearTimeout: (id) => clearTimeout(id),
  });
  vm.runInContext(read("sw.js"), context);

  async function lifecycle(type) {
    let done;
    handlers[type]({ waitUntil: (p) => { done = p; } });
    await done;
  }
  async function request(url, init) {
    let response;
    const pending = [];
    handlers.fetch({ request: new Request(url, init), respondWith: (p) => { response = p; }, waitUntil: (p) => pending.push(p) });
    if (!response) return undefined;
    const text = await (await response).text();
    await Promise.all(pending);
    return text;
  }
  const cacheName = vm.runInContext("CACHE", context);
  return { stores, network, self, cacheName, lifecycle, request };
}

async function installedWorker() {
  const w = loadWorker();
  await w.lifecycle("install");
  await w.lifecycle("activate");
  return w;
}

function precachedPaths(worker) {
  return [...worker.stores.get(worker.cacheName).entries.keys()].map((url) => url.slice(SCOPE.length));
}

const listFiles = (dir) => readdirSync(path.join(root, dir), { recursive: true }).map((f) => path.posix.join(dir, f));

describe("service worker precache", () => {
  it("covers every app file the page or a lazy loader can request", async () => {
    const cached = new Set(precachedPaths(await installedWorker()));
    const linked = [...read("index.html").matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map((m) => m[1])
      .filter((url) => !/^https?:\/\//.test(url));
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

  it("skips rewriting a cached file whose ETag has not changed", async () => {
    const w = await installedWorker();
    const cache = w.stores.get(w.cacheName);
    const url = SCOPE + "src/music.js";
    await cache.put(url, new Response("kept", { headers: { etag: '"v1"' } }));
    const put = vi.spyOn(cache, "put");
    w.network.fetch.mockResolvedValueOnce(new Response("same", { headers: { etag: '"v1"' } }));
    await w.request(url);
    expect(put).not.toHaveBeenCalled();
    w.network.fetch.mockResolvedValueOnce(new Response("changed", { headers: { etag: '"v2"' } }));
    await w.request(url);
    w.network.online = false;
    expect(await w.request(url)).toBe("changed");
  });

  it("revalidates with the server instead of trusting the HTTP cache", async () => {
    const w = await installedWorker();
    await w.request(SCOPE + "src/music.js");
    expect(w.network.fetch).toHaveBeenCalledWith(expect.any(Request), { cache: "no-cache" });
  });

  it("prefers the cached copy over a server error, and passes the error on without one", async () => {
    const w = loadWorker();
    await w.lifecycle("install");
    w.network.fetch.mockResolvedValueOnce(new Response("down", { status: 503 }));
    expect(await w.request(SCOPE + "src/music.js")).toBe("precached " + SCOPE + "src/music.js");
    const bare = loadWorker();
    bare.network.fetch.mockResolvedValueOnce(new Response("down", { status: 503 }));
    expect(await bare.request(SCOPE + "styles.css")).toBe("down");
  });

  describe("when the network stalls", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    function stall(w) {
      const late = {};
      w.network.fetch.mockImplementationOnce(() => new Promise((resolve) => { late.reply = resolve; }));
      return late;
    }

    it("serves the cached copy, then keeps the late reply", async () => {
      const w = await installedWorker();
      const url = SCOPE + "src/music.js";
      const late = stall(w);
      const pending = w.request(url);
      await vi.advanceTimersByTimeAsync(1500);
      late.reply(new Response("late"));
      expect(await pending).toBe("precached " + url);
      w.network.online = false;
      expect(await w.request(url)).toBe("late");
    });

    it("keeps waiting when there is no cached copy", async () => {
      const w = loadWorker();
      const late = stall(w);
      const pending = w.request(SCOPE + "styles.css");
      await vi.advanceTimersByTimeAsync(1500);
      late.reply(new Response("late"));
      expect(await pending).toBe("late");
    });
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
    await w.stores.get(w.cacheName).put(SCOPE + "removed.js", new Response(""));
    await w.lifecycle("activate");
    expect([...w.stores.keys()].sort()).toEqual(["another-app", w.cacheName]);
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
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    registerServiceWorker(failing, { protocol: "https:" });
    await new Promise((r) => setTimeout(r, 0));
    process.off("unhandledRejection", unhandled);
    expect(failing.serviceWorker.register).toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();
  });
});
