/* The app's classic-script modules in the dependency order the browser loads
 * them, for Node tooling (test/setup.js, scripts/validate-content.mjs).
 *
 * index.html and sw.js carry the same lists as literal entries, because the
 * app ships without a build step; test/load-order.test.js holds them to this
 * file. Each module attaches its API to `globalThis.MTT.<name>` and also sets
 * `module.exports`, so requiring them here mirrors the real runtime exactly.
 *
 * Left out: `theme-boot.js` and `main.js`, which touch the DOM as they load,
 * and the vendored libraries, which the app loads lazily.
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const srcDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

/** DOM-free modules, paths relative to `src/`. */
export const CORE_MODULES = [
  "core/rng.js",
  "music.js",
  "core/topics.js",
  "core/objectives.js",
  "core/validate.js",
  "core/diagnose.js",
  "notation.js",
  "staff-editor.js",
  "audio.js",
  "audio-piano.js",
  "audio-input.js",
  "midi-input.js",
  "rhythm-grade.js",
  "sing-grade.js",
  "core/srs.js",
  "core/curriculum-manifest.js",
  "core/analytics.js",
  "core/storage.js",
  "core/quiz-resume.js",
  "core/persist.js",
  "core/gist.js",
  "labs.js",
  "content/helpers.js",
  "content/data/notation.js",
  "content/data/time-signatures.js",
  "content/data/ornaments.js",
  "content/data/terms.js",
  "content/data/signs.js",
  "content/data/instruments.js",
  "content/data/chords.js",
  "content/build-tasks.js",
  "content/generators/notation.js",
  "content/generators/rhythm.js",
  "content/generators/keys.js",
  "content/generators/intervals.js",
  "content/generators/terminology.js",
  "content/generators/harmony.js",
  "content/curriculum.js",
  "content/reference.js",
  "content/aural/melody-engine.js",
  "content/aural/data.js",
  "content/aural/helpers.js",
  "content/aural/generators/rhythm.js",
  "content/aural/generators/pitch.js",
  "content/aural/generators/harmony.js",
  "content/aural/generators/features.js",
  "content/aural/curriculum.js",
  "content/index.js",
  "core/session.js",
  "core/placement.js",
  "core/state.js",
];

/** UI modules, loaded after CORE_MODULES and only where a DOM exists. */
export const UI_MODULES = [
  "ui/icons.js",
  "ui/components.js",
  "ui/keyboard.js",
  "ui/curriculum-dashboard.js",
  "ui/grade-suggestion.js",
  "ui/lab-visuals.js",
  "ui/lab.js",
  "ui/router.js",
  "ui/views/data.js",
  "ui/views/home.js",
  "ui/views/learn.js",
  "ui/quiz/answer-modes.js",
  "ui/quiz/piano-capture.js",
  "ui/quiz/takes.js",
  "ui/quiz/performed.js",
  "ui/quiz/choice.js",
  "ui/quiz/build.js",
  "ui/quiz/mic-sequence.js",
  "ui/quiz/multi-echo.js",
  "ui/quiz/pulse-tap.js",
  "ui/quiz/clap.js",
  "ui/views/quiz.js",
  "ui/views/placement.js",
  "ui/explainers/registry.js",
  "ui/explainers/circle-of-fifths.js",
  "ui/explainers/temperament.js",
  "ui/explainers/harmonic-series.js",
  "ui/explainers/three-minors.js",
  "ui/explainers/build-triads.js",
  "ui/explainers/modes.js",
  "ui/explainers/note-values.js",
  "ui/explainers/four-clefs.js",
  "ui/explainers/keyboard.js",
  "ui/views/explainer.js",
  "ui/views/playground.js",
  "ui/views/progress.js",
  "ui/views/reference.js",
  "ui/views/aural.js",
  "ui/app/header.js",
  "ui/app/midi.js",
  "ui/app/theme.js",
  "ui/app/sync.js",
  "ui/app/save-warning.js",
  "ui/app/environment.js",
  "ui/app.js",
];

/** Require one module by its path relative to `src/`. */
export const loadModule = (p) => require(path.join(srcDir, p));

/** Require each module in order; a module reads its dependencies from globalThis.MTT at load. */
export function loadModules(list) {
  for (const p of list) loadModule(p);
}
