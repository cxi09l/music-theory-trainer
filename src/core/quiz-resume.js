/* core/quiz-resume.js - a stored snapshot for resuming an interrupted quiz.
 *
 * A quiz session's state (topic pool, progress, running score) lives only in
 * ui/views/quiz.js's render closure, so a refresh or back-navigation normally
 * loses it outright. This module persists just enough to reconstruct the exact
 * same session deterministically: the RNG seed, a snapshot of the SRS map
 * frozen at session start (so later answers, which update the live SRS map,
 * can't change topic selection if the session is rebuilt on resume), and the
 * learner's progress - all under a single localStorage key.
 *
 * localStorage rather than sessionStorage, because iOS routinely kills
 * backgrounded tabs and home-screen apps, which clears sessionStorage. A
 * snapshot older than MAX_AGE_MS is dropped, so "resume where I left off"
 * never resurrects a session from last week.
 *
 * The store is injected (defaults to the global localStorage) so tests can use
 * a fake. slot(key) gives the same save/load/clear under another key, for
 * another kind of session.
 *
 * Default export: the module's API object.
 */

const KEY = "mtt.quiz-resume.v1";
const MOCK_KEY = "mtt.mock-resume.v1";
const AURAL_TEST_KEY = "mtt.aural-test-resume.v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function getStore(store) {
  if (store) return store;
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function slot(key) {
  function save(snapshot, store) {
    const s = getStore(store);
    if (!s) return false;
    try {
      s.setItem(key, JSON.stringify(snapshot));
      return true;
    } catch {
      return false;
    }
  }

  // `now` drops a snapshot whose `savedAt` is more than MAX_AGE_MS old.
  function load(store, now) {
    const s = getStore(store);
    if (!s) return null;
    let raw;
    try {
      raw = JSON.parse(s.getItem(key));
    } catch {
      return null; // corruption-safe
    }
    if (!raw || typeof raw !== "object") return null;
    if (now != null && !(Number.isFinite(raw.savedAt) && now - raw.savedAt <= MAX_AGE_MS)) {
      clear(store);
      return null;
    }
    return raw;
  }

  function clear(store) {
    const s = getStore(store);
    if (!s) return;
    try { s.removeItem(key); } catch { /* ok */ }
  }

  return { KEY: key, save, load, clear };
}

const api = Object.assign({ MAX_AGE_MS, MOCK_KEY, AURAL_TEST_KEY, slot }, slot(KEY));

export default api;
