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
 * Public surface: global `MTT.storage`.
 */
(function (global) {
  "use strict";

  const KEY = "mtt.v1";
  const PROBE = "mtt.probe";
  const CURRENT_VERSION = 3;

  const srs = () => global.MTT.srs;

  function defaultState() {
    return {
      stateVersion: CURRENT_VERSION,
      streak: 0,
      bestStreak: 0,
      daysPracticed: 0,
      lastDay: null,
      totalAnswered: 0,
      srs: {}, // objectiveId -> Card (see core/srs.js)
      legacyTopicSrs: {},
      labNotes: {},
      // gradeChosen: false marks a brand-new learner, so the home screen can show
      // a first-run grade picker instead of a cold dashboard.
      settings: { sound: true, grade: 4, mode: "daily", reducedMotion: false, theme: "system", gradeChosen: false, sessionLength: 10, midi: false },
    };
  }

  function getStore(store) {
    if (store) return store;
    try {
      return global.localStorage || null;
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
      const S = srs();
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
        card.dueAt = card.lastSeen ? card.lastSeen + S.intervalMs(box) : null;
        next.srs[id] = card;
      });
      next.stateVersion = 2;
      return next;
    },
    2: function migrateV2toV3(old) {
      const S = srs();
      const next = Object.assign(defaultState(), old, { stateVersion: 3, srs: {} });
      const oldCards = old.srs && typeof old.srs === "object" ? old.srs : {};
      next.legacyTopicSrs = Object.assign({}, old.legacyTopicSrs || {}, oldCards);

      Object.keys(oldCards).forEach((topicId) => {
        const card = S.normalizeCard(oldCards[topicId]);
        const objectives = global.MTT.objectives
          ? global.MTT.objectives.forTopic(global.MTT.content, topicId) : [];
        if (objectives.length === 1) {
          next.srs[objectives[0].id] = card;
          return;
        }
        if (objectives.length > 1 && card.seen > 0) {
          const sharedEvidence = Math.min(0.5, S.evidence(card) / objectives.length);
          const accuracy = S.accuracy(card) || 0;
          objectives.forEach((objective) => {
            next.srs[objective.id] = Object.assign(S.defaultCard(), {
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
    if (!raw || typeof raw !== "object") return defaultState();
    let data = raw;
    let version = Number.isInteger(data.stateVersion) ? data.stateVersion : 1;
    let guard = 0;
    while (version < CURRENT_VERSION && guard++ < 20) {
      const step = MIGRATIONS[version];
      if (!step) break;
      data = step(data);
      version = data.stateVersion || version + 1;
    }
    return normalize(data);
  }

  // Merge onto defaults so a partial or hand-edited object never has missing keys.
  function normalize(data) {
    const out = Object.assign(defaultState(), data || {});
    out.settings = Object.assign(defaultState().settings, (data && data.settings) || {});
    out.srs = (data && typeof data.srs === "object" && data.srs) || {};
    Object.keys(out.srs).forEach((id) => { out.srs[id] = srs().normalizeCard(out.srs[id]); });
    out.legacyTopicSrs = (data && typeof data.legacyTopicSrs === "object" && !Array.isArray(data.legacyTopicSrs) && data.legacyTopicSrs) || {};
    out.labNotes = (data && typeof data.labNotes === "object" && !Array.isArray(data.labNotes) && data.labNotes) || {};
    out.stateVersion = CURRENT_VERSION;
    if (![1, 2, 3, 4, 5, 6, 7, 8].includes(out.settings.grade)) out.settings.grade = 4;
    if (out.settings.mode !== "path") out.settings.mode = "daily";
    if (!["light", "dark", "system"].includes(out.settings.theme)) out.settings.theme = "system";
    if (![5, 10, 20].includes(out.settings.sessionLength)) out.settings.sessionLength = 10;
    if (typeof out.settings.midi !== "boolean") out.settings.midi = false;
    // A returning learner with any history has effectively already chosen a grade,
    // so they never see the first-run picker even if the flag is absent (legacy).
    if (typeof out.settings.gradeChosen !== "boolean") {
      const hasHistory = (out.totalAnswered > 0) || !!out.lastDay || (out.streak > 0)
        || Object.keys(out.srs).length > 0;
      out.settings.gradeChosen = hasHistory;
    }
    return out;
  }

  function load(store) {
    const s = getStore(store);
    if (!s) return defaultState();
    try {
      const raw = JSON.parse(s.getItem(KEY));
      if (!raw) return defaultState();
      return migrate(raw);
    } catch {
      return defaultState(); // corruption-safe
    }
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
    if (!obj || typeof obj !== "object") return "Not a JSON object.";
    const looksLikeState =
      "srs" in obj || "boxes" in obj || "streak" in obj || "settings" in obj;
    if (!looksLikeState) return "This file doesn't look like saved progress.";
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
    KEY, CURRENT_VERSION, MIGRATIONS,
    defaultState, probe, migrate, normalize, load, save,
    exportJSON, importJSON, validateImport,
  };

  global.MTT = global.MTT || {};
  global.MTT.storage = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
