/* core/storage.js - versioned persistence, migration and backup/restore.
 *
 * Persisted state lives under a single localStorage key. A `stateVersion` field
 * lets the app evolve the shape over time without losing a returning learner's
 * progress: on load, legacy data is run forward through a migration pipeline to
 * the current shape. Anything unreadable falls back to clean defaults rather
 * than crashing.
 *
 * Backup/restore is local-file based (no server): exportJSON serialises state;
 * importJSON validates and migrates an uploaded file, with clear errors.
 *
 * The localStorage key is intentionally unchanged from v1 ("mtt.v1") so existing
 * users' saved progress is found and migrated, not orphaned.
 *
 * `localStorage` is injected (defaults to the global) so tests can use a fake.
 *
 * Default export: the module's API object.
 */
import srs from "./srs.js";
import legacyTopicObjectives from "./legacy-topic-objectives.js";
import mock from "./mock.js";
import auralTest from "./aural-test.js";
import autoGrade from "./auto-grade.js";
import practiceDays from "./practice-days.js";

const KEY = "mtt.v1";
const PROBE = "mtt.probe";
const CURRENT_VERSION = 3;
const MISCONCEPTION_LOG_MAX = 40;
// Recent-misses history is deliberately small: a glance-back list for
// deliberate review, not a full answer log.
const MISS_LOG_MAX = 20;
const MOCK_LOG_MAX = 20;
const AURAL_TEST_LOG_MAX = 20;
const NEWER_VERSION_MESSAGE = "This progress was saved by a newer version of Motif. Reload the app to update it.";

function defaultState() {
  return {
    stateVersion: CURRENT_VERSION,
    streak: 0,
    bestStreak: 0,
    daysPracticed: 0,
    lastDay: null,
    practiceDays: [], // recent credited days, newest first (see core/practice-days.js)
    totalAnswered: 0,
    answersToday: 0,
    answersTodayDay: null,
    misses: [],
    misconceptionLog: [],
    // Finished mock papers, newest first (see core/mock.js record). Kept
    // apart from the SRS so a mock never counts as practice.
    mocks: [],
    // Finished aural test simulations, newest first (see core/aural-test.js
    // record), likewise kept apart from the SRS.
    auralTests: [],
    srs: {}, // objectiveId -> Card (see core/srs.js)
    // grade -> recent scheduled-theory results, oldest first (see core/auto-grade.js).
    gradeHistory: {},
    legacyTopicSrs: {},
    labNotes: {},
    // Guided teaching (core/teach.js): what was taught -> when, and the
    // grades whose intro the learner has put away.
    taught: {},
    introsHidden: [],
    // gradeChosen: false marks a brand-new learner, so the home screen can show
    // a first-run grade picker instead of a cold dashboard.
    settings: { sound: true, grade: 4, reducedMotion: false, theme: "system", gradeChosen: false, sessionLength: 10, midi: false, autoGrade: true, gradeSuggestionDismissed: null },
  };
}

function getStore(store) {
  if (store) return store;
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

// Does persistence actually work here? (Some browsers refuse to persist for
// file:// pages, which would silently lose streaks.)
function probe(store) {
  const s = getStore(store);
  if (!s) return false;
  try {
    s.setItem(PROBE, "1");
    s.removeItem(PROBE);
    return true;
  } catch {
    return false;
  }
}

// --- Migration pipeline --------------------------------------------------
// Each step takes the previous-shape object and returns the next-shape object.

const MIGRATIONS = {
  // v1 (no stateVersion): { boxes:{id:int}, lastSeen:{id:ts}, ... } ->
  // v2: { srs:{ id: Card }, stateVersion:2 }.
  1: function migrateV1toV2(old) {
    const S = srs;
    const next = Object.assign(defaultState(), {
      streak: old.streak || 0,
      bestStreak: old.bestStreak || 0,
      daysPracticed: old.daysPracticed || 0,
      lastDay: old.lastDay || null,
      totalAnswered: old.totalAnswered || 0,
    });
    next.settings = Object.assign(defaultState().settings, old.settings || {});
    next.srs = {};
    const boxes = old.boxes || {};
    const lastSeen = old.lastSeen || {};
    Object.keys(boxes).forEach((id) => {
      const box = S.clampBox(boxes[id] || 0);
      const card = S.defaultCard();
      card.box = box;
      // Legacy data tracked only box + lastSeen; approximate the rest so the
      // box (the meaningful Leitner progress) and scheduling survive.
      card.seen = Math.max(1, box);
      card.correct = box;
      card.evidence = card.seen;
      card.earned = card.correct;
      card.lastSeen = lastSeen[id] || null;
      card.dueAt = card.lastSeen ? S.dueFrom(card.lastSeen, box) : null;
      next.srs[id] = card;
    });
    next.stateVersion = 2;
    return next;
  },
  2: function migrateV2toV3(old) {
    const S = srs;
    const next = Object.assign(defaultState(), old, { stateVersion: 3, srs: {} });
    const oldCards = old.srs && typeof old.srs === "object" ? old.srs : {};
    next.legacyTopicSrs = Object.assign({}, old.legacyTopicSrs || {}, oldCards);

    Object.keys(oldCards).forEach((topicId) => {
      const card = S.normalizeCard(oldCards[topicId]);
      const objectives = Object.prototype.hasOwnProperty.call(legacyTopicObjectives, topicId)
        ? legacyTopicObjectives[topicId] : [];
      if (objectives.length === 1) {
        next.srs[objectives[0]] = card;
        return;
      }
      if (objectives.length > 1 && card.seen > 0) {
        const sharedEvidence = Math.min(0.5, S.evidence(card) / objectives.length);
        const accuracy = S.accuracy(card) || 0;
        objectives.forEach((objectiveId) => {
          next.srs[objectiveId] = Object.assign(S.defaultCard(), {
            evidence: sharedEvidence,
            earned: sharedEvidence * accuracy,
            avgMs: card.avgMs,
            lastSeen: card.lastSeen,
            migratedFromTopic: topicId,
          });
        });
      }
    });
    return next;
  },
};

// Run raw stored data forward to the current version.
function migrate(raw) {
  if (!isPlainObject(raw)) return defaultState();
  let data = stripUnsafeKeys(raw);
  let version = versionOf(data);
  let guard = 0;
  while (version < CURRENT_VERSION && guard++ < 20) {
    const step = MIGRATIONS[version];
    if (!step) break;
    data = step(data);
    version = data.stateVersion || version + 1;
  }
  const out = normalizeClean(data);
  if (!Number.isFinite(out.savedAt) && Number.isFinite(raw.savedAt)) out.savedAt = raw.savedAt;
  return out;
}

// JSON.parse keeps "__proto__" as an own key, and Object.assign would then
// replace the target's prototype; drop such keys anywhere in the tree.
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
function stripUnsafeKeys(value) {
  if (Array.isArray(value)) return value.map(stripUnsafeKeys);
  if (!value || typeof value !== "object") return value;
  const out = {};
  Object.keys(value).forEach((k) => { if (!UNSAFE_KEYS.has(k)) out[k] = stripUnsafeKeys(value[k]); });
  return out;
}

function isPlainObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function count(v) {
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

function dayOrNull(v) {
  return srs.isDayKey(v) ? v : null;
}

function str(v) {
  if (typeof v === "string") return v;
  return v == null ? "" : String(v);
}

function gradeOrNull(v) {
  return Number.isInteger(v) && v >= 1 && v <= 8 ? v : null;
}

// A miss keeps the staves it showed, so the review list can draw them again.
// Each is a notation.js spec; one that is not a plain object or is
// implausibly large is dropped rather than drawn.
const MISS_STAVES_MAX = 3;
const MISS_STAFF_CHARS_MAX = 8000;

function staffSpecOrNull(spec) {
  if (!isPlainObject(spec)) return null;
  try {
    return JSON.stringify(spec).length <= MISS_STAFF_CHARS_MAX ? spec : null;
  } catch { return null; }
}

function normalizeMiss(m) {
  if (!isPlainObject(m)) return null;
  return {
    topicId: str(m.topicId),
    topicTitle: str(m.topicTitle),
    objectiveId: str(m.objectiveId),
    objectiveTitle: str(m.objectiveTitle),
    grade: gradeOrNull(m.grade),
    prompt: str(m.prompt),
    yourAnswer: str(m.yourAnswer),
    correctAnswer: str(m.correctAnswer),
    staves: Array.isArray(m.staves) ? m.staves.map(staffSpecOrNull).filter(Boolean).slice(0, MISS_STAVES_MAX) : [],
    attempt: staffSpecOrNull(m.attempt),
    at: Number.isFinite(m.at) ? m.at : null,
  };
}

function normalizeMisconception(m) {
  if (!isPlainObject(m) || typeof m.id !== "string" || !m.id) return null;
  return { id: m.id, objectiveId: str(m.objectiveId), at: Number.isFinite(m.at) ? m.at : null };
}

const MOCK_ITEMS_MAX = mock.TOTAL_MARKS;
const MOCK_PARTS_MAX = 12;

function texts(list) {
  return Array.isArray(list) ? list.slice(0, MOCK_PARTS_MAX).map(str) : [];
}

function picks(list) {
  return Array.isArray(list) ? list.slice(0, MOCK_PARTS_MAX).map((t) => (t == null ? null : str(t))) : [];
}

// A stored mock record (core/mock.js record), or null if it is unusable. An
// item's `value` is its worth in real marks, fractional when a section's
// marks do not divide evenly between its questions.
function normalizeMock(m) {
  if (!isPlainObject(m) || !Number.isFinite(m.seed) || !Array.isArray(m.items)) return null;
  const grade = gradeOrNull(m.grade);
  if (grade == null) return null;
  return {
    seed: m.seed,
    grade,
    startedAt: Number.isFinite(m.startedAt) ? m.startedAt : null,
    finishedAt: Number.isFinite(m.finishedAt) ? m.finishedAt : null,
    limitMin: count(m.limitMin),
    timedOut: m.timedOut === true,
    earned: Math.min(count(m.earned), count(m.marks)),
    marks: count(m.marks),
    items: m.items.slice(0, MOCK_ITEMS_MAX).filter(isPlainObject).map((it) => ({
      objectiveId: str(it.objectiveId),
      topicId: str(it.topicId),
      section: str(it.section),
      value: Number.isFinite(it.value) && it.value > 0 ? Math.min(it.value, mock.TOTAL_MARKS) : 0,
      marks: count(it.marks),
      earned: Math.min(count(it.earned), count(it.marks)),
      picks: picks(it.picks),
      answers: texts(it.answers),
    })),
  };
}

const AURAL_ITEMS_MAX = 40;
const unit = (x) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);
const capped = (x, max) => (Number.isFinite(x) ? Math.min(max, Math.max(0, x)) : 0);
const stringOrNull = (x) => (x == null ? null : str(x));

// A stored aural test record (core/aural-test.js record), or null if it is
// unusable.
function normalizeAuralTest(t) {
  if (!isPlainObject(t) || !Number.isFinite(t.seed) || !Array.isArray(t.items)) return null;
  const grade = Number.isInteger(t.grade) && t.grade >= 0 && t.grade <= 8 ? t.grade : null;
  if (grade == null) return null;
  const mark = Math.min(count(t.mark), auralTest.TOTAL_MARKS);
  return {
    grade,
    seed: t.seed,
    startedAt: Number.isFinite(t.startedAt) ? t.startedAt : null,
    finishedAt: Number.isFinite(t.finishedAt) ? t.finishedAt : null,
    mark,
    band: auralTest.bandOf(mark).name,
    tests: (Array.isArray(t.tests) ? t.tests : []).filter(isPlainObject).map((row) => {
      const outOf = capped(row.outOf, auralTest.TOTAL_MARKS);
      return { id: str(row.id), title: str(row.title), marks: capped(row.marks, outOf), outOf };
    }),
    items: t.items.slice(0, AURAL_ITEMS_MAX).filter(isPlainObject).map((it) => ({
      test: str(it.test),
      task: str(it.task),
      category: auralTest.CATEGORIES.includes(it.category) ? it.category : auralTest.CATEGORIES[0],
      objectiveId: str(it.objectiveId),
      topicId: str(it.topicId),
      prompt: str(it.prompt),
      given: stringOrNull(it.given),
      answer: str(it.answer),
      credit: unit(it.credit),
      self: it.self === true,
      plays: count(it.plays),
      again: it.again === true,
    })),
  };
}

// Merge onto defaults so a partial or hand-edited object never has missing
// keys, and coerce every field the views interpolate into HTML to its
// expected type: restored files and synced copies are untrusted input.
function normalize(data) {
  return normalizeClean(isPlainObject(data) ? stripUnsafeKeys(data) : {});
}

function normalizeClean(data) {
  const out = Object.assign(defaultState(), data);
  const settings = isPlainObject(data.settings) ? data.settings : {};
  out.settings = Object.assign(defaultState().settings, settings);
  out.srs = isPlainObject(data.srs) ? data.srs : {};
  Object.keys(out.srs).forEach((id) => { out.srs[id] = srs.normalizeCard(isPlainObject(out.srs[id]) ? out.srs[id] : {}); });
  out.legacyTopicSrs = isPlainObject(data.legacyTopicSrs) ? data.legacyTopicSrs : {};
  out.gradeHistory = autoGrade.normalize(data.gradeHistory);
  out.labNotes = {};
  if (isPlainObject(data.labNotes)) {
    Object.keys(data.labNotes).forEach((id) => {
      const n = data.labNotes[id];
      if (isPlainObject(n)) out.labNotes[id] = { prediction: str(n.prediction), observation: str(n.observation) };
    });
  }
  out.taught = {};
  if (isPlainObject(data.taught)) {
    Object.keys(data.taught).forEach((id) => { if (Number.isFinite(data.taught[id])) out.taught[id] = data.taught[id]; });
  }
  out.introsHidden = Array.isArray(data.introsHidden) ? [...new Set(data.introsHidden.filter((g) => gradeOrNull(g)))] : [];
  ["streak", "bestStreak", "daysPracticed", "totalAnswered", "answersToday"].forEach((k) => { out[k] = count(out[k]); });
  out.lastDay = dayOrNull(out.lastDay);
  out.practiceDays = practiceDays.normalize(data.practiceDays, out.streak, out.lastDay);
  out.answersTodayDay = dayOrNull(out.answersTodayDay);
  out.misses = Array.isArray(data.misses) ? data.misses.map(normalizeMiss).filter(Boolean).slice(0, MISS_LOG_MAX) : [];
  out.mocks = Array.isArray(data.mocks) ? data.mocks.map(normalizeMock).filter(Boolean).slice(0, MOCK_LOG_MAX) : [];
  out.auralTests = Array.isArray(data.auralTests) ? data.auralTests.map(normalizeAuralTest).filter(Boolean).slice(0, AURAL_TEST_LOG_MAX) : [];
  out.misconceptionLog = Array.isArray(data.misconceptionLog) ? data.misconceptionLog.map(normalizeMisconception).filter(Boolean).slice(0, MISCONCEPTION_LOG_MAX) : [];
  if (!Number.isFinite(out.savedAt)) delete out.savedAt;
  if (!Number.isFinite(out.resetAt)) delete out.resetAt;
  out.stateVersion = CURRENT_VERSION;
  if (![1, 2, 3, 4, 5, 6, 7, 8].includes(out.settings.grade)) out.settings.grade = 4;
  delete out.settings.mode; // saves from versions with a practice-mode toggle carry one
  if (!["light", "dark", "system"].includes(out.settings.theme)) out.settings.theme = "system";
  if (![5, 10, 20].includes(out.settings.sessionLength)) out.settings.sessionLength = 10;
  ["sound", "reducedMotion", "midi", "autoGrade"].forEach((k) => {
    if (typeof out.settings[k] !== "boolean") out.settings[k] = defaultState().settings[k];
  });
  const dismissed = out.settings.gradeSuggestionDismissed;
  const isGrade = (g) => [1, 2, 3, 4, 5, 6, 7, 8].includes(g);
  out.settings.gradeSuggestionDismissed = isPlainObject(dismissed) && isGrade(dismissed.from) && isGrade(dismissed.to)
    ? { from: dismissed.from, to: dismissed.to } : null;
  // A returning learner with any history has effectively already chosen a grade,
  // so they never see the first-run picker even if the flag is absent (legacy).
  if (typeof out.settings.gradeChosen !== "boolean") out.settings.gradeChosen = hasHistory(out);
  return out;
}

function hasHistory(s) {
  return !!s && (count(s.totalAnswered) > 0 || !!s.lastDay || count(s.streak) > 0
    || (isPlainObject(s.srs) && Object.keys(s.srs).length > 0)
    || (Array.isArray(s.misses) && s.misses.length > 0)
    || (Array.isArray(s.mocks) && s.mocks.length > 0)
    || (Array.isArray(s.auralTests) && s.auralTests.length > 0)
    || (isPlainObject(s.taught) && Object.keys(s.taught).length > 0)
    || (isPlainObject(s.labNotes) && Object.keys(s.labNotes).length > 0));
}

// A copy with no history that was never deliberately reset is what a fresh
// or evicted browser starts from; its savedAt says nothing about progress.
function isBlank(s) {
  return !hasHistory(s) && !Number.isFinite(s && s.resetAt);
}

// Valid progress worth asking about before it is overwritten.
function holdsProgress(s) {
  return !validateImport(s) && !isBlank(s);
}

function savedAtOf(s) {
  return s && Number.isFinite(s.savedAt) ? s.savedAt : 0;
}

// Should `candidate` replace `current`? A blank copy never replaces one with
// history; otherwise the newer save wins.
function outranks(candidate, current) {
  if (!candidate) return false;
  if (!current) return true;
  const blankCandidate = isBlank(candidate);
  if (blankCandidate !== isBlank(current)) return !blankCandidate;
  return savedAtOf(candidate) > savedAtOf(current);
}

function versionOf(raw) {
  return raw && Number.isInteger(raw.stateVersion) ? raw.stateVersion : 1;
}

function isFromNewerVersion(raw) {
  return versionOf(raw) > CURRENT_VERSION;
}

// The stored copy as parsed JSON, before migration (null if absent or corrupt).
function readRaw(store) {
  const s = getStore(store);
  if (!s) return null;
  try {
    const raw = JSON.parse(s.getItem(KEY));
    return isPlainObject(raw) ? raw : null;
  } catch {
    return null;
  }
}

function load(store) {
  const raw = readRaw(store);
  return raw ? migrate(raw) : defaultState();
}

function save(state, store) {
  const s = getStore(store);
  if (!s) return false;
  try {
    s.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

// --- Backup / restore ----------------------------------------------------

function exportJSON(state) {
  return JSON.stringify(state, null, 2);
}

// Minimal structural check that an uploaded object is plausibly our state.
function validateImport(obj) {
  if (!isPlainObject(obj)) return "Not a JSON object.";
  const looksLikeState =
    "srs" in obj || "boxes" in obj || "streak" in obj || "settings" in obj;
  if (!looksLikeState) return "This file doesn't look like saved progress.";
  if (isFromNewerVersion(obj)) return NEWER_VERSION_MESSAGE;
  return null;
}

/**
 * Parse + validate + migrate an uploaded backup.
 * @returns {{ ok: true, state: object } | { ok: false, error: string }}
 */
function importJSON(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }
  const err = validateImport(parsed);
  if (err) return { ok: false, error: err };
  try {
    return { ok: true, state: migrate(parsed) };
  } catch {
    return { ok: false, error: "That backup couldn't be restored (unexpected shape)." };
  }
}

const api = {
  KEY, CURRENT_VERSION, MIGRATIONS, NEWER_VERSION_MESSAGE, MISCONCEPTION_LOG_MAX, MISS_LOG_MAX, normalizeMiss, MOCK_LOG_MAX,
  AURAL_TEST_LOG_MAX, defaultState, probe, migrate, normalize, normalizeMock, normalizeAuralTest, load, readRaw, save,
  exportJSON, importJSON, validateImport,
  isBlank, holdsProgress, outranks, isFromNewerVersion,
};

export default api;
