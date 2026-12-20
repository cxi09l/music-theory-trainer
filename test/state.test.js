import { describe, it, expect } from "vitest";

const { state } = globalThis.MTT;

function fakeStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

const DAY = 86400000;

describe("state - store", () => {
  it("records answers into SRS cards and totals, and persists", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    store.recordAnswer("g1-notes", { correct: true, responseMs: 1200, now: 0 });
    expect(store.get().totalAnswered).toBe(1);
    expect(store.cardFor("g1-notes").box).toBe(1);
    expect(store.cardFor("g1-notes").avgMs).toBe(1200);
  });

  it("feeds an answer's grade into that grade's recent results", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    store.recordAnswer("g1-notes", { correct: true, now: 0 });
    expect(store.get().gradeHistory).toEqual({});
    store.recordAnswer("g1-notes", { correct: true, now: 0, grade: 2 });
    store.recordAnswer("g1-notes", { correct: false, now: 0, grade: 2 });
    expect(store.get().gradeHistory).toEqual({ 2: [1, 0] });
  });

  it("applies a grade change and undoes it by wiping the evidence behind it", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    store.restore({ gradeHistory: { 2: [1], 3: [1] }, settings: { grade: 2, gradeChosen: false } });
    const up = { direction: "up", from: 2, to: 3 };
    store.applyGradeChange(up);
    expect(store.settings()).toMatchObject({ grade: 3, gradeChosen: true });
    store.undoGradeChange(up);
    expect(store.settings().grade).toBe(2);
    expect(store.get().gradeHistory).toEqual({ 2: [1] });
    store.undoGradeChange({ direction: "down", from: 2, to: 1 });
    expect(store.get().gradeHistory).toEqual({});
  });

  it("forwards graded quality to the SRS card: a partial take holds the box instead of promoting", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    store.recordAnswer("g1-notes", { correct: true, quality: 0.6, now: 0 });
    expect(store.cardFor("g1-notes").box).toBe(0);
  });

  it("forwards confidence so self-reported aural evidence is weighted conservatively", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    store.recordAnswer("aural-pitch.echo.perform.g1", { correct: true, confidence: 0.5, now: 0 });
    expect(store.cardFor("aural-pitch.echo.perform.g1").evidence).toBe(0.5);
    expect(store.cardFor("aural-pitch.echo.perform.g1").box).toBe(0);
  });

  it("forwards the choice count so a two-choice first correct can't be promoted on a lucky guess", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    store.recordAnswer("g1-notes", { correct: true, responseMs: 1200, choices: 2, now: 0 });
    expect(store.cardFor("g1-notes").box).toBe(0);
    store.recordAnswer("g1-notes", { correct: true, responseMs: 1200, choices: 2, now: 0 });
    expect(store.cardFor("g1-notes").box).toBe(1);
  });

  it("advances the streak across consecutive days only once per day", () => {
    const store = state.create({ storage: fakeStore() });
    expect(store.recordSessionDay(0)).toBe(true);
    expect(store.get().streak).toBe(1);
    expect(store.recordSessionDay(1000)).toBe(false); // same day
    expect(store.get().streak).toBe(1);
    expect(store.recordSessionDay(DAY)).toBe(true); // next day
    expect(store.get().streak).toBe(2);
    expect(store.recordSessionDay(DAY * 3)).toBe(true); // gap -> reset
    expect(store.get().streak).toBe(1);
    expect(store.get().bestStreak).toBe(2);
  });

  it("notifies subscribers on change", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    let calls = 0;
    store.subscribe(() => calls++);
    store.recordAnswer("x", { correct: true, now: 0 });
    expect(calls).toBe(1);
  });

  it("restore replaces state and normalizes it", () => {
    const store = state.create({ storage: fakeStore() });
    store.restore({ streak: 9, settings: { grade: 3 }, srs: {} });
    expect(store.get().streak).toBe(9);
    expect(store.settings().grade).toBe(3);
    expect(store.get().stateVersion).toBeDefined();
  });

  it("persisted state survives a reload through the same store", () => {
    const shared = fakeStore();
    const a = state.create({ storage: shared, now: () => 0 });
    a.recordAnswer("g1-notes", { correct: true, now: 0 });
    a.recordSessionDay(0);
    const b = state.create({ storage: shared, now: () => 0 });
    expect(b.get().totalAnswered).toBe(1);
    expect(b.get().streak).toBe(1);
    expect(b.cardFor("g1-notes").box).toBe(1);
  });

  it("never replaces newer local progress with an older synced copy", () => {
    const store = state.create({ storage: fakeStore(), now: () => 100 });
    store.restore({ totalAnswered: 12, settings: { grade: 4 }, srs: {} });

    const changed = store.hydrate({ savedAt: 99, totalAnswered: 3, settings: { grade: 2 }, srs: {} });

    expect(changed).toBe(false);
    expect(store.get().totalAnswered).toBe(12);
    expect(store.settings().grade).toBe(4);
  });

  it("credits the day once 5 answers are recorded, even without finish() ever running (issue #52)", () => {
    const store = state.create({ storage: fakeStore() });
    for (let i = 0; i < 4; i++) store.recordAnswer("g1-notes", { correct: true, now: 0 });
    expect(store.get().streak).toBe(0); // not yet - only 4 recorded
    expect(store.get().lastDay).toBeNull();
    store.recordAnswer("g1-notes", { correct: true, now: 0 }); // 5th answer
    expect(store.get().streak).toBe(1);
    expect(store.get().lastDay).toBe(state.dayStr(0));
    // A 6th answer the same day must not credit again.
    store.recordAnswer("g1-notes", { correct: false, now: 0 });
    expect(store.get().streak).toBe(1);
  });

  it("a session that finishes after the day was already credited by recorded answers does not double-count", () => {
    const store = state.create({ storage: fakeStore() });
    for (let i = 0; i < 5; i++) store.recordAnswer("g1-notes", { correct: true, now: 0 });
    expect(store.get().streak).toBe(1); // credited by the 5th recorded answer
    // finish() calls recordSessionDay directly; it must be a no-op for a day
    // already credited.
    expect(store.recordSessionDay(0)).toBe(false);
    expect(store.get().streak).toBe(1);
    expect(store.get().bestStreak).toBe(1);
  });

  it("resets the daily answer count on a new day so the next day needs its own 5 answers", () => {
    const store = state.create({ storage: fakeStore() });
    for (let i = 0; i < 5; i++) store.recordAnswer("g1-notes", { correct: true, now: 0 });
    expect(store.get().streak).toBe(1);
    for (let i = 0; i < 4; i++) store.recordAnswer("g1-notes", { correct: true, now: DAY });
    expect(store.get().streak).toBe(1); // still only 4 answers on the new day
    store.recordAnswer("g1-notes", { correct: true, now: DAY });
    expect(store.get().streak).toBe(2);
  });
});

describe("state - local calendar days", () => {
  const at = (y, m, d, h, min) => new Date(y, m - 1, d, h, min || 0).getTime();
  const practiseDay = (store, now) => {
    for (let i = 0; i < 5; i++) store.recordAnswer("g1-notes", { correct: true, now: now + i });
  };

  it("keys days by the local date, not the UTC one", () => {
    expect(state.dayStr(at(2026, 5, 12, 23, 30))).toBe("2026-05-12");
    expect(state.dayStr(at(2026, 5, 13, 0, 30))).toBe("2026-05-13");
  });

  it("credits a streak for a late evening then an earlier evening the next local day", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    practiseDay(store, at(2026, 5, 11, 21));
    practiseDay(store, at(2026, 5, 12, 18));
    expect(store.get().streak).toBe(2);
    expect(store.get().daysPracticed).toBe(2);
  });

  it("treats two sessions on the same local day as one, even across UTC midnight", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    practiseDay(store, at(2026, 5, 12, 9));
    practiseDay(store, at(2026, 5, 12, 22));
    expect(store.get().daysPracticed).toBe(1);
    expect(store.doneToday(at(2026, 5, 12, 23, 59))).toBe(true);
    expect(store.doneToday(at(2026, 5, 13, 0, 1))).toBe(false);
  });

  it("keeps the streak across the short day of a DST change", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    practiseDay(store, at(2026, 3, 8, 12));
    practiseDay(store, at(2026, 3, 9, 0, 30));
    expect(store.get().streak).toBe(2);
  });
});

describe("state - recent misses log (issue #54)", () => {
  it("starts empty and records a miss newest-first", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    expect(store.get().misses).toEqual([]);
    store.recordMiss({ topicId: "g1-notes", topicTitle: "Notes", grade: 1, prompt: "Name this note", yourAnswer: "D", correctAnswer: "C", at: 0 });
    store.recordMiss({ topicId: "g1-keys", topicTitle: "Keys", grade: 1, prompt: "Name this key", yourAnswer: "G major", correctAnswer: "F major", at: 1 });
    const misses = store.get().misses;
    expect(misses.length).toBe(2);
    expect(misses[0].topicId).toBe("g1-keys"); // most recent first
    expect(misses[1].topicId).toBe("g1-notes");
    expect(misses[0].yourAnswer).toBe("G major");
    expect(misses[0].correctAnswer).toBe("F major");
  });

  it("caps the log at 20 entries, dropping the oldest", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    for (let i = 0; i < 25; i++) {
      store.recordMiss({ topicId: "t" + i, topicTitle: "T", grade: 1, prompt: "p", yourAnswer: "a", correctAnswer: "b", at: i });
    }
    const misses = store.get().misses;
    expect(misses.length).toBe(20);
    expect(misses[0].topicId).toBe("t24"); // newest kept
    expect(misses[19].topicId).toBe("t5"); // oldest surviving entry
  });

  it("survives a reload through the same underlying store", () => {
    const shared = fakeStore();
    const a = state.create({ storage: shared, now: () => 0 });
    a.recordMiss({ topicId: "g1-notes", topicTitle: "Notes", grade: 1, prompt: "p", yourAnswer: "D", correctAnswer: "C", at: 0 });
    const b = state.create({ storage: shared, now: () => 0 });
    expect(b.get().misses.length).toBe(1);
    expect(b.get().misses[0].topicId).toBe("g1-notes");
  });

  it("reset() clears the miss log along with the rest of progress", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    store.recordMiss({ topicId: "g1-notes", topicTitle: "Notes", grade: 1, prompt: "p", yourAnswer: "D", correctAnswer: "C", at: 0 });
    store.reset();
    expect(store.get().misses).toEqual([]);
  });
});

describe("state - lab notes", () => {
  it("saves one note per lab without changing answers or SRS mastery", () => {
    const shared = fakeStore();
    const store = state.create({ storage: shared, now: () => 1234 });
    store.saveLabNote("beating", {
      prediction: "Four pulses",
      observation: "The wobble slowed",
    });
    expect(store.get().labNotes.beating.prediction).toBe("Four pulses");
    expect(store.get().totalAnswered).toBe(0);
    expect(store.srsMap()).toEqual({});

    const reloaded = state.create({ storage: shared, now: () => 2000 });
    expect(reloaded.get().labNotes.beating.observation).toBe("The wobble slowed");
  });

  it("updates a lab note in place and keeps notes for other labs", () => {
    const store = state.create({ storage: fakeStore(), now: () => 0 });
    store.saveLabNote("beating", { prediction: "first", observation: "" });
    store.saveLabNote("metre", { prediction: "three", observation: "grouped" });
    store.saveLabNote("beating", { prediction: "second", observation: "slower" });
    expect(Object.keys(store.get().labNotes)).toHaveLength(2);
    expect(store.get().labNotes.beating.prediction).toBe("second");
    expect(store.get().labNotes.metre.observation).toBe("grouped");
  });

  it("leaves unchanged notes alone and removes an empty note", () => {
    const shared = fakeStore();
    const store = state.create({ storage: shared, now: () => 0 });
    store.saveLabNote("beating", { prediction: "first", observation: "" });
    const savedNotes = store.get().labNotes;
    store.saveLabNote("beating", { prediction: "first", observation: "" });
    expect(store.get().labNotes).toBe(savedNotes);
    store.saveLabNote("beating", { prediction: "", observation: "" });
    expect(store.get().labNotes.beating).toBeUndefined();
  });
});

describe("state - reconciling copies", () => {
  const S = globalThis.MTT.storage;
  const withHistory = (savedAt, n) => ({ savedAt, totalAnswered: n, srs: {}, settings: { grade: 5 } });

  it("migrates a v2 copy and rejects one that isn't progress", () => {
    const store = state.create({ storage: fakeStore(), now: () => 1 });
    expect(store.hydrate({ savedAt: 2 })).toBe(false);
    expect(store.hydrate({ stateVersion: 2, savedAt: 5, totalAnswered: 4, srs: {}, settings: {} })).toBe(true);
    expect(store.get().stateVersion).toBe(S.CURRENT_VERSION);
    expect(store.get().totalAnswered).toBe(4);
    expect(store.get().savedAt).toBe(5);
  });

  it("a fresh browser's newer save never beats a copy with history", () => {
    const store = state.create({ storage: fakeStore(), now: () => 1000 });
    store.setSetting("grade", 3); // picked on the first-run screen before reconcile
    expect(store.hydrate(withHistory(10, 50))).toBe(true);
    expect(store.get().totalAnswered).toBe(50);
  });

  it("an older copy with history never replaces a deliberate reset", () => {
    const store = state.create({ storage: fakeStore(), now: () => 1000 });
    store.restore(withHistory(0, 9));
    store.reset();
    expect(store.hydrate(withHistory(500, 9))).toBe(false);
    expect(store.get().totalAnswered).toBe(0);
  });

  it("rejects a copy written by a newer version", () => {
    const store = state.create({ storage: fakeStore(), now: () => 1 });
    expect(store.hydrate(Object.assign(withHistory(5, 3), { stateVersion: 99 }))).toBe(false);
  });

  it("only restamps savedAt when something changed", () => {
    let t = 10;
    const store = state.create({ storage: fakeStore(), now: () => t });
    store.setSetting("sound", false);
    t = 20;
    store.setSetting("sound", false);
    expect(store.get().savedAt).toBe(10);
  });

  it("opens data from a newer version read-only and never writes it back", () => {
    const shared = fakeStore();
    shared.setItem(S.KEY, JSON.stringify({ stateVersion: 99, totalAnswered: 7, srs: {} }));
    const store = state.create({ storage: shared, now: () => 1 });
    store.recordAnswer("g1-notes", { correct: true, now: 0 });
    expect(store.readOnly).toBe(true);
    expect(JSON.parse(shared.getItem(S.KEY)).stateVersion).toBe(99);
  });

  it("reports a save that fails after startup", () => {
    const shared = fakeStore();
    const store = state.create({ storage: shared, now: () => 1 });
    expect(store.saveOK).toBe(true);
    shared.setItem = () => { throw new Error("QuotaExceededError"); };
    store.recordAnswer("g1-notes", { correct: true, now: 0 });
    expect(store.saveOK).toBe(false);
  });
});
