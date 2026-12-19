/**
 * Loads the app's classic-script modules onto `globalThis` in the same
 * dependency order the browser uses (see index.html). Each module attaches its
 * API to `globalThis.MTT.<name>` and also sets `module.exports`, so requiring
 * them here mirrors the real runtime exactly - no bundler, no ESM rewrite.
 *
 * `main.js` is deliberately excluded: it is the only module that touches the
 * DOM at load time (auto-boot). DOM tests call `MTT.app.boot()` themselves.
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.dirname(fileURLToPath(import.meta.url));
const src = (p) => require(path.join(root, "..", "src", p));

// Order matters: a module reads its dependencies from globalThis.MTT at load.
src("core/rng.js");
src("music.js");
src("core/objectives.js");
src("core/validate.js");
src("core/diagnose.js");
src("notation.js");
src("staff-editor.js");
src("audio.js");
src("audio-piano.js");
src("audio-input.js");
src("midi-input.js");
src("rhythm-grade.js");
src("sing-grade.js");
src("core/srs.js");
src("core/curriculum-manifest.js");
src("core/analytics.js");
src("core/storage.js");
src("core/quiz-resume.js");
src("core/persist.js");
src("core/gist.js");
src("labs.js");
src("content.js");
src("aural-generators.js");
src("aural-content.js");
src("core/session.js");
src("core/placement.js");
src("core/state.js");

// UI modules are loaded only when a DOM is present (jsdom test files).
if (typeof document !== "undefined") {
  // jsdom has no canvas, so VexFlow gets fixed text metrics: SVG structure can
  // be asserted, layout cannot.
  const VexFlow = src("vendor/vexflow-bravura.js");
  VexFlow.Element.setTextMeasurementCanvas({
    getContext: () => ({
      font: "",
      measureText: (t) => ({
        width: 8 * String(t).length,
        actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2,
        fontBoundingBoxAscent: 10, fontBoundingBoxDescent: 2,
      }),
    }),
  });
  globalThis.VexFlow = VexFlow;
  await globalThis.MTT.notation.load();

  src("ui/icons.js");
  src("ui/components.js");
  src("ui/keyboard.js");
  src("ui/curriculum-dashboard.js");
  src("ui/lab-visuals.js");
  src("ui/lab.js");
  src("ui/router.js");
  src("ui/views/data.js");
  src("ui/views/home.js");
  src("ui/views/learn.js");
  src("ui/quiz/answer-modes.js");
  src("ui/quiz/piano-capture.js");
  src("ui/quiz/takes.js");
  src("ui/quiz/performed.js");
  src("ui/quiz/choice.js");
  src("ui/quiz/build.js");
  src("ui/quiz/mic-sequence.js");
  src("ui/quiz/multi-echo.js");
  src("ui/quiz/pulse-tap.js");
  src("ui/quiz/clap.js");
  src("ui/views/quiz.js");
  src("ui/views/placement.js");
  src("ui/explainers/registry.js");
  src("ui/explainers/circle-of-fifths.js");
  src("ui/explainers/temperament.js");
  src("ui/explainers/harmonic-series.js");
  src("ui/explainers/three-minors.js");
  src("ui/explainers/build-triads.js");
  src("ui/explainers/modes.js");
  src("ui/explainers/note-values.js");
  src("ui/explainers/four-clefs.js");
  src("ui/explainers/keyboard.js");
  src("ui/views/explainer.js");
  src("ui/views/playground.js");
  src("ui/views/progress.js");
  src("ui/views/reference.js");
  src("ui/views/aural.js");
  src("ui/app/header.js");
  src("ui/app/midi.js");
  src("ui/app/theme.js");
  src("ui/app/sync.js");
  src("ui/app/save-warning.js");
  src("ui/app/environment.js");
  src("ui/app.js");
}
