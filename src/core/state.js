/* core/state.js - the central state store.
 *
 * A small, DOM-free model the UI talks to. It owns the loaded state object and
 * the only paths that mutate it: recording an answer (updates the SRS card and
 * totals) and recording a day of practice (advances the streak). It persists
 * through core/storage.js and notifies subscribers so the UI can refresh.
 *
 * Storage and the clock are injectable, so tests drive it deterministically with
 * a fake store and a fixed `now`.
 *
 * Default export: a factory; the app creates one instance.
 *   const store = state.create({ storage, now });
 */
import srs from "./srs.js";
import storage from "./storage.js";
import autoGrade from "./auto-grade.js";
import practiceDays from "./practice-days.js";

// Answers needed in a day before the streak is credited, whether or not a
// session ever calls finish().
const DAY_CREDIT_THRESHOLD = 5;

function dayStr(ms) {
  return srs.dayKey(ms);
}

function create(opts) {
  opts = opts || {};
  const store = opts.storage || null; // null => storage uses the global localStorage
  const clock = opts.now || (() => Date.now());
  const listeners = [];

  const raw = storage.readRaw(store);
  let state = raw ? storage.migrate(raw) : storage.defaultState();
  const storageOK = storage.probe(store);
  // Data written by a newer build can't be safely relabelled as this
  // version's shape, so this tab works in memory and never writes it back.
  const readOnly = storage.isFromNewerVersion(raw);
  let saveOK = true;

  // Stamp each change so the persistence layer can reconcile copies across
  // localStorage / IndexedDB / a linked file / the Gist. `onPersist` mirrors
  // to the sturdy sinks (set up by the app).
  function persist() {
    state.savedAt = clock();
    writeThrough();
  }

  function writeThrough() {
    if (readOnly) return;
    saveOK = storage.save(state, store);
    if (opts.onPersist) {
      try { opts.onPersist(state); } catch { /* mirroring must never break a save */ }
    }
  }

  // Adopt a copy from another sink, tab or device when it outranks ours (see
  // storage.outranks). It goes through the same validation and migration as a
  // restored backup, and keeps its own savedAt. `alreadyStored` is for a copy
  // another tab has just written everywhere itself.
  function hydrate(candidate, opts) {
    if (storage.validateImport(candidate)) return false;
    if (candidate.savedAt === state.savedAt && candidate.resetAt === state.resetAt) return false;
    const next = storage.migrate(candidate);
    if (!storage.outranks(next, state)) return false;
    state = next;
    if (!(opts && opts.alreadyStored)) writeThrough();
    notify();
    return true;
  }

  function notify() {
    listeners.forEach((fn) => {
      try { fn(state); } catch { /* a listener error must not break the store */ }
    });
  }

  function subscribe(fn) {
    listeners.push(fn);
    return () => {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  function get() { return state; }
  function settings() { return state.settings; }
  function srsMap() { return state.srs; }
  function cardFor(objectiveId) { return state.srs[objectiveId] || srs.defaultCard(); }

  function setSetting(key, value) {
    if (state.settings[key] === value) return;
    state.settings[key] = value;
    persist();
    notify();
  }

  // The learner's own choice of working grade outranks earlier results: evidence that would move
  // them off it at the end of the next session is dropped, to build up afresh.
  function chooseGrade(grade) {
    const from = state.settings.grade;
    if (grade !== from) state.gradeHistory = autoGrade.clear(state.gradeHistory, grade < from ? grade + 1 : grade);
    Object.assign(state.settings, { grade, gradeChosen: true });
    persist();
    notify();
  }

  /**
   * Record one answer. now defaults to the injected clock.
   * @param {string} objectiveId
   * `grade`, given for answers in a scheduled theory session, also feeds that
   * grade's recent-results window (core/auto-grade.js).
   * @param {{ correct: boolean, responseMs?: number, now?: number,
   *   quality?: number, choices?: number, confidence?: number, grade?: number }} result
   */
  function recordAnswer(objectiveId, result) {
    const now = result.now != null ? result.now : clock();
    /** @type {{ correct: boolean, responseMs?: number, now: number, quality?: number, choices?: number, confidence?: number }} */
    const update = { correct: result.correct, responseMs: result.responseMs, now };
    if (typeof result.quality === "number") update.quality = result.quality;
    if (typeof result.choices === "number") update.choices = result.choices;
    if (typeof result.confidence === "number") update.confidence = result.confidence;
    state.srs[objectiveId] = srs.update(state.srs[objectiveId], update);
    state.totalAnswered = (state.totalAnswered || 0) + 1;
    if (Number.isInteger(result.grade) && result.grade >= 1) {
      state.gradeHistory = autoGrade.record(state.gradeHistory, result.grade, result.correct);
    }

    // Streak credit for the day is earned as answers are recorded, not only
    // by finishing a session - so quitting after enough answers still
    // counts. recordSessionDay() is idempotent per day, so a session that
    // later does call finish() cannot double-count today's credit.
    const today = dayStr(now);
    state.answersToday = state.answersTodayDay === today ? (state.answersToday || 0) + 1 : 1;
    state.answersTodayDay = today;
    const creditToday = state.answersToday >= DAY_CREDIT_THRESHOLD;

    persist();
    notify();

    if (creditToday) recordSessionDay(now);
  }

  // Advance the daily streak. Returns true if this is the first session today.
  function recordSessionDay(now) {
    const t = now != null ? now : clock();
    const today = dayStr(t);
    if (state.lastDay === today) return false;
    const yesterday = dayStr(srs.startOfDay(t, -1));
    state.streak = state.lastDay === yesterday ? (state.streak || 0) + 1 : 1;
    state.bestStreak = Math.max(state.bestStreak || 0, state.streak);
    state.daysPracticed = (state.daysPracticed || 0) + 1;
    state.lastDay = today;
    state.practiceDays = practiceDays.normalize(state.practiceDays, state.streak, today);
    persist();
    notify();
    return true;
  }

  function doneToday(now) {
    return state.lastDay === dayStr(now != null ? now : clock());
  }

  // Replace the entire state (restore from backup). Already migrated/validated.
  function restore(newState) {
    state = storage.normalize(newState);
    persist();
    notify();
  }

  // Wipe progress back to defaults while keeping preferences (grade, theme,
  // sound). resetAt marks the empty state as deliberate, so it outranks older
  // copies with history instead of losing to them as a fresh browser would.
  function reset() {
    const keptSettings = Object.assign({}, state.settings);
    state = storage.defaultState();
    state.settings = Object.assign(state.settings, keptSettings);
    state.resetAt = clock();
    persist();
    notify();
  }

  // Append one wrong-answer record to a small bounded history (newest
  // first), for the Progress view's "recent misses" review list. Diagnosed
  // misconceptions go to their own longer log; returns how often each of
  // this answer's now appears there.
  function recordMiss(entry) {
    const record = storage.normalizeMiss(Object.assign({}, entry, { at: entry.at != null ? entry.at : clock() }));
    state.misses = [record].concat(state.misses || []).slice(0, storage.MISS_LOG_MAX);
    const ids = entry.misconceptions || [];
    const counts = {};
    if (ids.length) {
      const logged = ids.map((id) => ({ id, objectiveId: record.objectiveId || "", at: record.at }));
      state.misconceptionLog = logged.concat(state.misconceptionLog || []).slice(0, storage.MISCONCEPTION_LOG_MAX);
      state.misconceptionLog.forEach((e) => { if (ids.includes(e.id)) counts[e.id] = (counts[e.id] || 0) + 1; });
    }
    persist();
    notify();
    return counts;
  }

  // Keep a finished mock paper (core/mock.js record), newest first. It
  // touches neither the SRS nor the answer totals.
  function recordMock(entry) {
    const record = storage.normalizeMock(entry);
    if (!record) return;
    state.mocks = [record].concat(state.mocks).slice(0, storage.MOCK_LOG_MAX);
    persist();
    notify();
  }

  // Keep a finished aural test simulation (core/aural-test.js record),
  // newest first, apart from the SRS like a mock paper.
  function recordAuralTest(entry) {
    const record = storage.normalizeAuralTest(entry);
    if (!record) return null;
    state.auralTests = [record].concat(state.auralTests).slice(0, storage.AURAL_TEST_LOG_MAX);
    persist();
    notify();
    return record;
  }

  function saveLabNote(labId, note) {
    const prediction = (note.prediction || "").trim();
    const observation = (note.observation || "").trim();
    const current = (state.labNotes || {})[labId];
    if (current && current.prediction === prediction && current.observation === observation) return;
    if (!current && !prediction && !observation) return;

    const labNotes = Object.assign({}, state.labNotes || {});
    if (prediction || observation) labNotes[labId] = { prediction, observation };
    else delete labNotes[labId];
    state.labNotes = labNotes;
    persist();
    notify();
  }

  function markTaught(ids) {
    state.taught = Object.assign({}, state.taught, Object.fromEntries(ids.map((id) => [id, clock()])));
    persist();
    notify();
  }

  function hideIntro(grade) {
    if (state.introsHidden.includes(grade)) return;
    state.introsHidden = state.introsHidden.concat(grade);
    persist();
    notify();
  }

  // Move the working grade as autoGrade.decide called for, or put it back.
  // Undoing wipes the window that triggered the move, so the move has to be
  // earned again rather than fire at the end of the next session.
  function applyGradeChange(change) {
    state.settings.grade = change.to;
    state.settings.gradeChosen = true;
    persist();
    notify();
  }

  function undoGradeChange(change) {
    state.settings.grade = change.from;
    state.gradeHistory = autoGrade.clear(state.gradeHistory, change.direction === "up" ? change.to : change.from);
    persist();
    notify();
  }

  function exportJSON() {
    return storage.exportJSON(state);
  }

  return {
    get, settings, srsMap, cardFor, subscribe,
    setSetting, chooseGrade, recordAnswer, recordSessionDay, doneToday, recordMiss, recordMock, recordAuralTest, saveLabNote, markTaught, hideIntro,
    applyGradeChange, undoGradeChange,
    restore, reset, hydrate, exportJSON,
    get storageOK() { return storageOK; },
    get saveOK() { return saveOK; },
    get readOnly() { return readOnly; },
  };
}

const api = { create, dayStr };

export default api;
