import { describe, it, expect, vi, afterEach } from "vitest";

const { persist } = globalThis.MTT;

function fakeIdb() {
  const m = new Map();
  return {
    _m: m,
    available: () => true,
    get: (k) => Promise.resolve(m.has(k) ? m.get(k) : null),
    set: (k, v) => { m.set(k, v); return Promise.resolve(true); },
    del: (k) => { m.delete(k); return Promise.resolve(true); },
  };
}

// `onDisk` is what the file holds before it is linked.
function fakeFile(onDisk) {
  let content = onDisk == null ? null : JSON.stringify(onDisk), linked = false, perm = "granted", name = null;
  return {
    supported: () => true,
    setPerm: (p) => { perm = p; },
    getHandle: () => Promise.resolve(linked ? { name } : null),
    link: async () => { linked = true; name = "progress.json"; return { name, content: content ? JSON.parse(content) : null }; },
    preload: (text) => { linked = true; name = "progress.json"; content = text; },
    unlink: async () => { linked = false; content = null; name = null; },
    read: async (request) => {
      if (!linked) return { state: null, linked: false };
      if (perm !== "granted" && !request) return { state: null, linked: true, name, needsPermission: true };
      if (request) perm = "granted";
      return { state: content ? JSON.parse(content) : null, linked: true, name };
    },
    write: async (text) => {
      if (!linked) return "unlinked";
      if (perm !== "granted") return "needsPermission";
      content = text;
      return "ok";
    },
  };
}

function make(over) {
  return persist.create(Object.assign({ persistFn: async () => true }, over));
}

// A stored copy with history, as reconciliation only adopts real progress.
const saved = (savedAt, extra) => Object.assign({ savedAt, totalAnswered: 3, srs: {}, settings: {} }, extra);

describe("persist - newest-wins reconciliation", () => {
  it("pickBest chooses the highest savedAt among copies alike", () => {
    expect(persist.pickBest([{ savedAt: 1 }, { savedAt: 9 }, { savedAt: 3 }])).toEqual({ savedAt: 9 });
    expect(persist.pickBest([null, undefined])).toBeNull();
    expect(persist.pickBest([{ x: 1 }, { savedAt: 2 }])).toEqual({ savedAt: 2 });
  });

  it("pickBest never lets a newer blank copy beat one with history", () => {
    const fresh = { savedAt: 99, totalAnswered: 0, srs: {}, settings: { grade: 3 } };
    const real = saved(10);
    expect(persist.pickBest([fresh, real])).toBe(real);
    expect(persist.pickBest([real, fresh])).toBe(real);
  });

  it("a deliberate reset outranks older history", () => {
    const reset = { savedAt: 99, resetAt: 99, totalAnswered: 0, srs: {}, settings: {} };
    expect(persist.pickBest([saved(10), reset])).toBe(reset);
  });

  it("returns a newer IndexedDB copy over a stale local one", async () => {
    const idb = fakeIdb();
    await idb.set("state", saved(9, { who: "idb" }));
    const p = make({ idb, file: fakeFile() });
    const best = await p.readBest(saved(1, { who: "local" }));
    expect(best.who).toBe("idb");
  });

  it("returns null when the local copy is the newest", async () => {
    const idb = fakeIdb();
    await idb.set("state", { savedAt: 2 });
    const p = make({ idb, file: fakeFile() });
    expect(await p.readBest({ savedAt: 5 })).toBeNull();
  });

  it("prefers the linked file when it is newest", async () => {
    const idb = fakeIdb();
    const file = fakeFile();
    file.preload(JSON.stringify(saved(20, { who: "file" })));
    const p = make({ idb, file });
    const best = await p.readBest(saved(5));
    expect(best.who).toBe("file");
  });

  it("ignores a stored copy that isn't progress, however new", async () => {
    const idb = fakeIdb();
    await idb.set("state", { savedAt: 1e15 });
    const p = make({ idb, file: fakeFile() });
    expect(await p.readBest(saved(5))).toBeNull();
  });
});

describe("persist - mirroring & linking", () => {
  it("mirror writes through to IndexedDB and the linked file", async () => {
    const idb = fakeIdb();
    const file = fakeFile();
    file.preload("{}");
    const p = make({ idb, file });
    expect(await p.mirror({ savedAt: 100, n: 7 })).toEqual({ file: "ok" });
    expect(await idb.get("state")).toEqual({ savedAt: 100, n: 7 });
    const fromFile = await file.read(false);
    expect(fromFile.state.n).toBe(7);
  });

  it("init reports capabilities and link state", async () => {
    const file = fakeFile();
    const p = make({ idb: fakeIdb(), file });
    let status = await p.init();
    expect(status.persisted).toBe(true);
    expect(status.fileSupported).toBe(true);
    expect(status.fileLinked).toBe(false);
    await p.linkFile({ savedAt: 100 });
    status = await p.init();
    expect(status.fileLinked).toBe(true);
    expect(status.fileName).toBe("progress.json");
  });

  it("reconnectFile re-grants permission and reads", async () => {
    const file = fakeFile();
    file.preload(JSON.stringify({ savedAt: 30 }));
    file.setPerm("prompt");
    const p = make({ idb: fakeIdb(), file });
    const status = await p.init();
    expect(status.needsPermission).toBe(true);
    const r = await p.reconnectFile();
    expect(r.state).toEqual({ savedAt: 30 });
  });

  it("degrades to no-ops when no backends are available", async () => {
    const none = { available: () => false, get: async () => null, set: async () => false, del: async () => false };
    const noFile = { supported: () => false, read: async () => ({ state: null, linked: false }), write: async () => false, link: async () => ({}), unlink: async () => {}, getHandle: async () => null };
    const p = make({ idb: none, file: noFile });
    await expect(p.mirror({ savedAt: 1 })).resolves.toEqual({ file: "unlinked" });
    expect(await p.readBest({ savedAt: 1 })).toBeNull();
  });
});

describe("persist - linking a file that already holds progress", () => {
  it("writes this device's progress into a new or empty file", async () => {
    const file = fakeFile();
    const p = make({ idb: fakeIdb(), file });
    const r = await p.linkFile(saved(7, { who: "device" }));
    expect(r.existing).toBeUndefined();
    expect((await file.read(false)).state.who).toBe("device");
  });

  it("returns the file's progress untouched instead of overwriting it", async () => {
    const file = fakeFile(saved(40, { totalAnswered: 43, who: "file" }));
    const p = make({ idb: fakeIdb(), file });
    const r = await p.linkFile({ savedAt: 90, totalAnswered: 0, srs: {}, settings: {} });
    expect(r.existing.totalAnswered).toBe(43);
    expect((await file.read(false)).state.who).toBe("file");
  });

  it("refuses a file written by a newer version and unlinks it", async () => {
    const file = fakeFile(saved(40, { stateVersion: 99 }));
    const p = make({ idb: fakeIdb(), file });
    await expect(p.linkFile(saved(7))).rejects.toThrow("newer version");
    expect((await file.read(false)).linked).toBe(false);
  });

  it("reports a linked file whose permission has lapsed", async () => {
    const file = fakeFile();
    file.preload("{}");
    file.setPerm("prompt");
    const p = make({ idb: fakeIdb(), file });
    expect(await p.mirror(saved(1))).toEqual({ file: "needsPermission" });
  });
});

describe("persist - IndexedDB backend", () => {
  function stubIndexedDB() {
    const data = new Map();
    const opened = [];
    const indexedDB = {
      open() {
        const db = {
          closed: false,
          close() { this.closed = true; },
          transaction() {
            if (this.closed) throw new DOMException("The database connection is closing.", "InvalidStateError");
            const t = {};
            const run = (result) => { const r = { result }; queueMicrotask(() => t.oncomplete()); return r; };
            t.objectStore = () => ({
              get: (k) => run(data.get(k)),
              put: (v, k) => run(data.set(k, v)),
              delete: (k) => run(data.delete(k)),
            });
            return t;
          },
        };
        opened.push(db);
        const req = {};
        queueMicrotask(() => { req.result = db; req.onsuccess(); });
        return req;
      },
    };
    return { indexedDB, opened };
  }

  afterEach(() => vi.unstubAllGlobals());

  it("reuses one connection across reads and writes", async () => {
    const stub = stubIndexedDB();
    vi.stubGlobal("indexedDB", stub.indexedDB);
    const idb = persist.makeIdbBackend();
    await Promise.all([idb.set("a", 1), idb.set("b", 2)]);
    expect(await idb.get("a")).toBe(1);
    expect(stub.opened).toHaveLength(1);
  });

  it("reopens a connection the browser closed without telling it", async () => {
    const stub = stubIndexedDB();
    vi.stubGlobal("indexedDB", stub.indexedDB);
    const idb = persist.makeIdbBackend();
    await idb.set("a", 1);
    stub.opened[0].closed = true;
    expect(await idb.get("a")).toBe(1);
    expect(stub.opened).toHaveLength(2);
  });

  it("closes for another tab's upgrade and reopens on the next call", async () => {
    const stub = stubIndexedDB();
    vi.stubGlobal("indexedDB", stub.indexedDB);
    const idb = persist.makeIdbBackend();
    await idb.set("a", 1);
    stub.opened[0].onversionchange();
    expect(stub.opened[0].closed).toBe(true);
    expect(await idb.get("a")).toBe(1);
    expect(stub.opened).toHaveLength(2);
  });
});
