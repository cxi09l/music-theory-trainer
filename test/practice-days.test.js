import { describe, it, expect } from "vitest";
import { fakeStore } from "./app-harness.js";

const { practiceDays, state, storage } = globalThis.MTT;
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();

describe("practice days", () => {
  it("lists each credited day once, including across a gap", () => {
    const store = state.create({ storage: fakeStore() });
    [at(2026, 5, 1), at(2026, 5, 1, 20), at(2026, 5, 2), at(2026, 5, 5)].forEach((t) => store.recordSessionDay(t));
    expect(store.get().practiceDays).toEqual(["2026-05-05", "2026-05-02", "2026-05-01"]);
  });

  it("fills in the days a saved streak implies, across a month and a clock change", () => {
    const saved = storage.migrate({ stateVersion: 3, streak: 4, lastDay: "2026-04-01", srs: {} });
    expect(saved.practiceDays).toEqual(["2026-04-01", "2026-03-31", "2026-03-30", "2026-03-29"]);
  });

  it("keeps a bounded list of valid days from untrusted saves", () => {
    expect(practiceDays.normalize(["<b>", 3, null, "2026-05-01", "2026-05-01"], 0, null)).toEqual(["2026-05-01"]);
    expect(practiceDays.normalize("2026-05-01", 0, null)).toEqual([]);
    expect(practiceDays.normalize([], 1e9, "2026-05-20")).toHaveLength(practiceDays.WINDOW);
  });

  it("shows at most the fortnight ending today, oldest first", () => {
    const days = practiceDays.recent(["2026-05-20", "2026-05-07", "2026-05-06"], at(2026, 5, 20, 23));
    expect(days.map((d) => d.practised)).toEqual([true, ...Array(12).fill(false), true]);
  });

  it("starts at the first day on record, so unknown days are never shown as missed", () => {
    expect(practiceDays.recent(["2026-05-18"], at(2026, 5, 20)).map((d) => d.practised)).toEqual([true, false, false]);
    expect(practiceDays.recent([], at(2026, 5, 20))).toEqual([]);
  });

  it("a reset clears them", () => {
    const store = state.create({ storage: fakeStore(), now: () => at(2026, 5, 1) });
    store.recordSessionDay();
    store.reset();
    expect(store.get().practiceDays).toEqual([]);
  });
});
