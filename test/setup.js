/**
 * Loads the app's classic-script modules onto `globalThis` in the same
 * dependency order the browser uses (the lists live in scripts/app-modules.mjs).
 * Each module attaches its API to `globalThis.MTT.<name>` and also sets
 * `module.exports`, so requiring them here mirrors the real runtime exactly -
 * no bundler, no ESM rewrite.
 *
 * `main.js` is deliberately excluded: it is the only module that touches the
 * DOM at load time (auto-boot). DOM tests call `MTT.app.boot()` themselves.
 */
import { CORE_MODULES, UI_MODULES, loadModule, loadModules } from "../scripts/app-modules.mjs";

loadModules(CORE_MODULES);

// UI modules are loaded only when a DOM is present (jsdom test files).
if (typeof document !== "undefined") {
  // jsdom has no canvas, so VexFlow gets fixed text metrics: SVG structure can
  // be asserted, layout cannot.
  const VexFlow = loadModule("vendor/vexflow-bravura.js");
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

  loadModules(UI_MODULES);
}
