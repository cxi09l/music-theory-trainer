/**
 * Builds `globalThis.MTT`, the test-only aggregate of the app's modules under
 * the names tests use (test/mtt-core.js, test/mtt-ui.js). The modules
 * themselves never read it: they import each other, so these are the same
 * instances the app wires together.
 *
 * `main.js` is not loaded here: it boots the app as it evaluates. DOM tests
 * call `MTT.app.boot()` themselves.
 */
import { createRequire } from "node:module";
import core from "./mtt-core.js";
import excerpts from "../src/content/aural/excerpts.js";

const require = createRequire(import.meta.url);

globalThis.MTT = { ...core };
await excerpts.load();

// UI modules are loaded only when a DOM is present (jsdom test files).
if (typeof document !== "undefined") {
  // jsdom has no canvas, so VexFlow gets fixed text metrics: SVG structure can
  // be asserted, layout cannot.
  const VexFlow = require("../src/vendor/vexflow-bravura.js");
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

  Object.assign(globalThis.MTT, (await import("./mtt-ui.js")).default);
}
