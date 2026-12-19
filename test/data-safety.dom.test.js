// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const { app, storage, quizResume } = globalThis.MTT;

const NOW = 1700000000000;

function scaffold() {
  document.body.innerHTML = `
    <header class="appbar">
      <nav class="tabs"><button type="button" data-tab="home" class="active">Home</button></nav>
      <select id="grade-select"></select>
      <span id="level">·</span>
      <span id="streak">🔥 0</span>
    </header>
    <main id="main" tabindex="-1"></main>`;
}

function fakeStore(seedState) {
  const m = new Map();
  if (seedState) m.set(storage.KEY, JSON.stringify(seedState));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function fakePersist(best) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  return {
    release: () => release(),
    init: async () => ({}),
    readBest: async () => { await gate; return best || null; },
    mirror: async () => ({ file: "unlinked" }),
  };
}

function fakeGist(remote) {
  let held = remote;
  let synced = remote ? remote.savedAt : null;
  return {
    pushes: [],
    isConnected: () => true,
    getStatus: () => ({ connected: true, lastSuccess: null, error: null, authError: false }),
    pull: vi.fn(async () => { synced = held ? held.savedAt : null; return held; }),
    push: vi.fn(async function (s) { this.pushes.push(s); held = JSON.parse(JSON.stringify(s)); synced = s.savedAt; }),
    needsPush: (s) => s.savedAt !== synced,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const RETURNING = { stateVersion: 3, savedAt: 100, totalAnswered: 3, srs: {}, settings: { grade: 4, gradeChosen: true } };

function boot(over) {
  scaffold();
  return app.boot(Object.assign({ document, now: () => NOW, seed: "safety", persist: fakePersist(), gist: null }, over));
}

beforeEach(() => {
  window.location.hash = "";
  localStorage.removeItem(quizResume.KEY);
});

afterEach(() => { vi.useRealTimers(); });

describe("data safety - Gist sync", () => {
  it("a stale tab adopts newer progress instead of pushing its old copy", async () => {
    const gist = fakeGist({ savedAt: 500, totalAnswered: 43, srs: {}, settings: { grade: 4 } });
    const persist = fakePersist();
    const inst = boot({ storage: fakeStore(RETURNING), persist, gist });
    persist.release();
    await flush(); await flush();

    document.dispatchEvent(new Event("visibilitychange"));
    await flush(); await flush();

    expect(inst.store.get().totalAnswered).toBe(43);
    expect(gist.pushes).toHaveLength(0);
  });

  it("a fresh browser never pushes before reconciling, then adopts the backup", async () => {
    const gist = fakeGist({ savedAt: 50, totalAnswered: 50, srs: {}, settings: { grade: 6, gradeChosen: true } });
    const persist = fakePersist();
    const inst = boot({ storage: fakeStore(), persist, gist });

    inst.store.setSetting("grade", 2);
    inst.store.setSetting("gradeChosen", true);
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(gist.pull).not.toHaveBeenCalled();

    persist.release();
    await flush(); await flush(); await flush();
    expect(inst.store.get().totalAnswered).toBe(50);
    expect(gist.pushes).toHaveLength(0);
  });

  it("pushes local progress the Gist doesn't hold, carrying its own savedAt", async () => {
    const gist = fakeGist({ savedAt: 50, totalAnswered: 1, srs: {}, settings: {} });
    const persist = fakePersist();
    boot({ storage: fakeStore(RETURNING), persist, gist });
    persist.release();
    await flush(); await flush(); await flush();

    expect(gist.pushes).toHaveLength(1);
    expect(gist.pushes[0].savedAt).toBe(100);
  });

  it("a background adopt updates the header without restarting a live quiz", async () => {
    const persist = fakePersist({ savedAt: NOW + 1000, totalAnswered: 60, streak: 4, srs: {}, settings: { grade: 4, gradeChosen: true } });
    const inst = boot({ storage: fakeStore(RETURNING), persist });
    inst.router.navigate("quiz");
    document.querySelector(".choice").click();
    [...document.querySelectorAll("#main .btn")].pop().click();
    expect(document.querySelector(".progress-count").textContent).toMatch(/^2 \//);

    persist.release();
    await flush(); await flush();

    expect(inst.store.get().totalAnswered).toBe(60);
    expect(document.querySelector("#streak").textContent).toBe("🔥 4");
    expect(document.querySelector(".progress-count").textContent).toMatch(/^2 \//);
  });
});

describe("data safety - other tabs and devices", () => {
  it("adopts progress another tab wrote, so its next save can't overwrite it", () => {
    const inst = boot({ storage: fakeStore(RETURNING) });
    const newer = Object.assign({}, RETURNING, { savedAt: 200, totalAnswered: 23 });
    window.dispatchEvent(new StorageEvent("storage", { key: storage.KEY, newValue: JSON.stringify(newer) }));
    expect(inst.store.get().totalAnswered).toBe(23);

    inst.store.setSetting("sound", false);
    expect(inst.store.get().totalAnswered).toBe(23);
  });

  it("asks before replacing either copy when connecting a second device", async () => {
    const remote = { savedAt: 50, totalAnswered: 40, srs: {}, settings: { grade: 6 } };
    const gist = fakeGist(remote);
    let connected = false;
    gist.isConnected = () => connected;
    gist.connect = async () => { connected = true; return { username: "learner" }; };
    const persist = fakePersist();
    const inst = boot({ storage: fakeStore(RETURNING), persist, gist });
    persist.release();
    await flush();

    inst.router.navigate("data");
    inst.ctx.gist = gist;
    inst.router.navigate("data", undefined, { force: true });
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const input = document.querySelector("#pat-input");
    input.value = "ghp_0123456789";
    input.dispatchEvent(new Event("input"));
    document.querySelector("#pat-connect").click();
    await flush(); await flush(); await flush();

    expect(confirmSpy).toHaveBeenCalledOnce();
    expect(confirmSpy.mock.calls[0][0]).toMatch(/40 questions answered/);
    expect(inst.store.get().totalAnswered).toBe(40);
    confirmSpy.mockRestore();
  });
});

describe("data safety - untrusted progress and failed saves", () => {
  it("renders a malicious saved copy as inert text", () => {
    const evil = "<img src=x id=pwned onerror=alert(1)>";
    boot({ storage: fakeStore(Object.assign({}, RETURNING, { streak: evil, totalAnswered: evil, misses: [{ grade: evil, prompt: evil }] })) });
    expect(document.querySelector("#pwned")).toBeNull();
    expect(document.querySelector("#streak").textContent).toBe("🔥 0");
  });

  it("shows a warning when a save fails", () => {
    const shared = fakeStore(RETURNING);
    const inst = boot({ storage: shared });
    shared.setItem = () => { throw new Error("QuotaExceededError"); };
    inst.store.setSetting("sound", false);
    const banner = document.querySelector(".save-warning");
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toMatch(/couldn't be saved/);
  });
});

describe("data safety - quiz resume", () => {
  it("a reload after answering resumes at the next question without re-recording", () => {
    const shared = fakeStore(RETURNING);
    const inst = boot({ storage: shared });
    inst.router.navigate("quiz");
    document.querySelector(".choice").click();
    const answered = inst.store.get().totalAnswered;

    const reloaded = boot({ storage: shared });
    [...document.querySelectorAll("#main button")].find((b) => b.textContent === "Resume").click();

    expect(document.querySelector(".progress-count").textContent).toMatch(/^2 \//);
    expect(reloaded.store.get().totalAnswered).toBe(answered);
  });

  it("drops a snapshot older than a day", () => {
    const store = fakeStore();
    quizResume.save({ savedAt: NOW, idx: 1 }, store);
    expect(quizResume.load(store, NOW + 1000)).toBeTruthy();
    expect(quizResume.load(store, NOW + quizResume.MAX_AGE_MS + 1)).toBeNull();
    expect(quizResume.load(store, NOW)).toBeNull();
  });
});
