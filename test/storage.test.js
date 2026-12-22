import { describe, it, expect } from "vitest";

const { storage, srs } = globalThis.MTT;

function fakeStore() {
  const m = new Map();
  return {
    _m: m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

const legacyV1 = {
  boxes: { "g1-notes": 3, "g4-degree-names": 1 },
  lastSeen: { "g1-notes": 500 },
  streak: 5, bestStreak: 7, daysPracticed: 9, totalAnswered: 42,
  settings: { sound: false, grade: 2 },
};

describe("storage - legacy migration (no progress lost)", () => {
  it("preserves totals and settings", () => {
    const s = storage.migrate(legacyV1);
    expect(s.stateVersion).toBe(storage.CURRENT_VERSION);
    expect(s.streak).toBe(5);
    expect(s.bestStreak).toBe(7);
    expect(s.daysPracticed).toBe(9);
    expect(s.totalAnswered).toBe(42);
    expect(s.settings.grade).toBe(2);
    expect(s.settings.sound).toBe(false);
    expect(s.settings.sessionLength).toBe(10); // default added
  });

  it("archives topic cards and distributes their evidence conservatively", () => {
    const s = storage.migrate(legacyV1);
    expect(s.legacyTopicSrs["g1-notes"].box).toBe(3);
    expect(s.legacyTopicSrs["g1-notes"].lastSeen).toBe(500);
    expect(s.legacyTopicSrs["g1-notes"].dueAt).toBe(srs.dueFrom(500, 3));
    expect(s.srs["notation.note.read"].box).toBe(0);
    expect(s.srs["notation.note.construct"].box).toBe(0);
    expect(srs.evidence(s.srs["notation.note.read"])).toBe(0.5);
    expect(srs.isConfirmed(s.srs["notation.note.read"])).toBe(false);
    expect(s.srs["keys.scale-degree.names"].box).toBe(1);
    expect(s.srs["keys.scale-degree.names"].dueAt).toBe(null);
    expect(s.boxes).toBeUndefined(); // legacy shape gone
  });

  it("is idempotent on already-current state", () => {
    const once = storage.migrate(legacyV1);
    const twice = storage.migrate(once);
    expect(twice.stateVersion).toBe(storage.CURRENT_VERSION);
    expect(twice.srs["notation.note.read"].evidence).toBe(0.5);
    expect(twice.legacyTopicSrs["g1-notes"].box).toBe(3);
  });
});

describe("storage - load / save / corruption", () => {
  it("round-trips through a store", () => {
    const store = fakeStore();
    const s = storage.migrate(legacyV1);
    expect(storage.save(s, store)).toBe(true);
    const loaded = storage.load(store);
    expect(loaded.srs["notation.note.read"].evidence).toBe(0.5);
    expect(loaded.streak).toBe(5);
  });

  it("loads + migrates legacy raw data found under the key", () => {
    const store = fakeStore();
    store.setItem(storage.KEY, JSON.stringify(legacyV1));
    const loaded = storage.load(store);
    expect(loaded.stateVersion).toBe(storage.CURRENT_VERSION);
    expect(loaded.legacyTopicSrs["g1-notes"].box).toBe(3);
  });

  it("falls back to defaults on corrupt JSON", () => {
    const store = fakeStore();
    store.setItem(storage.KEY, "{not valid json");
    const loaded = storage.load(store);
    expect(loaded.stateVersion).toBe(storage.CURRENT_VERSION);
    expect(loaded.streak).toBe(0);
  });

  it("returns defaults when no storage is available", () => {
    const s = storage.load({ getItem: () => { throw new Error("nope"); } });
    expect(s.streak).toBe(0);
  });

  it("probe reports whether a store works", () => {
    expect(storage.probe(fakeStore())).toBe(true);
    expect(storage.probe({ setItem: () => { throw new Error("blocked"); } })).toBe(false);
  });
});

describe("storage - backup / restore", () => {
  it("exports and re-imports state", () => {
    const s = storage.migrate(legacyV1);
    const json = storage.exportJSON(s);
    const result = storage.importJSON(json);
    expect(result.ok).toBe(true);
    expect(result.state.srs["notation.note.read"].evidence).toBe(0.5);
    expect(result.state.legacyTopicSrs["g1-notes"].box).toBe(3);
  });

  it("imports + migrates a legacy backup file", () => {
    const result = storage.importJSON(JSON.stringify(legacyV1));
    expect(result.ok).toBe(true);
    expect(result.state.stateVersion).toBe(storage.CURRENT_VERSION);
  });

  it("adds empty per-lab notes to current state", () => {
    const migrated = storage.migrate({ stateVersion: 2, srs: {} });
    expect(migrated.labNotes).toEqual({});
  });

  it("rejects invalid JSON with a clear message", () => {
    const result = storage.importJSON("not json at all");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/JSON/);
  });

  it("rejects a JSON file that isn't saved progress", () => {
    const result = storage.importJSON(JSON.stringify({ hello: "world" }));
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/saved progress/);
  });

  it("normalize repairs out-of-range settings", () => {
    const s = storage.normalize({ settings: { grade: 99, mode: "path" } });
    expect(s.settings.grade).toBe(4);
    expect(s.settings).not.toHaveProperty("mode");
  });

  it("normalize keeps a clean, bounded per-grade results history", () => {
    const long = Array(30).fill(1);
    const h = storage.normalize({ gradeHistory: { 2: [1, 0, "1", 2], 3: long, 9: [1], x: [1], 4: "1" } }).gradeHistory;
    expect(h).toEqual({ 2: [1, 0, 0, 0], 3: long.slice(-globalThis.MTT.autoGrade.WINDOW) });
    expect(storage.normalize({ gradeHistory: [1] }).gradeHistory).toEqual({});
  });

  it("automatic grading defaults on and is coerced to a boolean", () => {
    expect(storage.normalize({}).settings.autoGrade).toBe(true);
    expect(storage.normalize({ settings: { autoGrade: false } }).settings.autoGrade).toBe(false);
    expect(storage.normalize({ settings: { autoGrade: "no" } }).settings.autoGrade).toBe(true);
  });

  it("normalize keeps a well-formed declined grade suggestion and drops anything else", () => {
    expect(storage.normalize({ settings: { gradeSuggestionDismissed: { from: 4, to: 5, x: 1 } } }).settings.gradeSuggestionDismissed)
      .toEqual({ from: 4, to: 5 });
    [{ from: 9, to: 1 }, { from: "4", to: 5 }, "4>5", 45, {}].forEach((bad) => {
      expect(storage.normalize({ settings: { gradeSuggestionDismissed: bad } }).settings.gradeSuggestionDismissed).toBeNull();
    });
    expect(storage.normalize({}).settings.gradeSuggestionDismissed).toBeNull();
  });
});

describe("storage - untrusted progress files", () => {
  const S = globalThis.MTT.storage;
  const payload = "<img src=x onerror=alert(1)>";

  it("coerces counters and miss fields that the views interpolate", () => {
    const s = S.normalize({
      streak: payload, bestStreak: -3, daysPracticed: 2.7, totalAnswered: "12",
      lastDay: payload, misses: [{ grade: payload, prompt: 5 }, "junk"], srs: { x: { box: payload, seen: "9" } },
    });
    expect(s.streak).toBe(0);
    expect(s.bestStreak).toBe(0);
    expect(s.daysPracticed).toBe(2);
    expect(s.totalAnswered).toBe(0);
    expect(s.lastDay).toBeNull();
    expect(s.misses).toHaveLength(1);
    expect(s.misses[0].grade).toBeNull();
    expect(s.misses[0].prompt).toBe("5");
    expect(s.srs.x.box).toBe(0);
    expect(s.srs.x.seen).toBe(0);
  });

  it("caps an imported misses list at the in-app history length", () => {
    const misses = Array.from({ length: 500 }, (_, i) => ({ prompt: "q" + i }));
    const s = S.normalize({ misses });
    expect(s.misses).toHaveLength(S.MISS_LOG_MAX);
    expect(s.misses[0].prompt).toBe("q0");
  });

  it("keeps a miss's staves only as plain, bounded specs", () => {
    const spec = { clef: "treble", notes: [{ letter: "C", accidental: 0, octave: 4 }] };
    const huge = { clef: "treble", label: "x".repeat(20000) };
    const [m] = S.normalize({ misses: [{ staves: [spec, "junk", huge, spec, spec], attempt: payload }] }).misses;
    expect(m.staves).toEqual([spec, spec, spec]);
    expect(m.attempt).toBeNull();
    expect(S.normalize({ misses: [{ staves: "junk", attempt: spec }] }).misses[0]).toMatchObject({ staves: [], attempt: spec });
  });

  it("keeps only well-formed misconception log entries", () => {
    const s = S.normalize({ misconceptionLog: [{ id: "dot-ignored", objectiveId: 7, at: "x" }, { id: "" }, "junk", null] });
    expect(s.misconceptionLog).toEqual([{ id: "dot-ignored", objectiveId: "7", at: null }]);
    expect(S.normalize({ misconceptionLog: "junk" }).misconceptionLog).toEqual([]);
    const long = Array.from({ length: 100 }, () => ({ id: "dot-ignored" }));
    expect(S.normalize({ misconceptionLog: long }).misconceptionLog).toHaveLength(S.MISCONCEPTION_LOG_MAX);
  });

  it("drops __proto__ keys instead of replacing the state's prototype", () => {
    const r = S.importJSON('{"srs":{},"__proto__":{"polluted":true},"settings":{"__proto__":{"polluted":true}}}');
    expect(r.ok).toBe(true);
    expect(Object.getPrototypeOf(r.state)).toBe(Object.prototype);
    expect(r.state.polluted).toBeUndefined();
    expect(r.state.settings.polluted).toBeUndefined();
  });

  it("refuses a backup written by a newer version", () => {
    const r = S.importJSON(JSON.stringify({ stateVersion: S.CURRENT_VERSION + 1, srs: {} }));
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/newer version/);
  });

  it("keeps a copy's savedAt through migration", () => {
    expect(S.migrate({ boxes: { a: 2 }, savedAt: 77 }).savedAt).toBe(77);
  });
});
