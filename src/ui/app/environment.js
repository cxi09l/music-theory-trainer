/* ui/app/environment.js - audio unlock gestures, piano loading notice and reduced motion.
 *
 * Resumes audio on every user gesture, shows a status notice while piano
 * samples load, and applies the reduced-motion preference to the body class.
 *
 * Public surface: global `MTT.ui.controllers.environment` (a factory: create(deps)).
 */
(function (global) {
  "use strict";

  function create({ doc, store }) {
    // Every gesture resumes audio: iOS only lets a context start inside one, and
    // the piano's context may be created (to decode its samples) after the first.
    const unlock = () => global.MTT.audio.unlock();
    doc.addEventListener("pointerdown", unlock);
    doc.addEventListener("keydown", unlock);

    if (global.MTT.audio.onLoadingChange && doc.body) {
      const loadingNotice = doc.createElement("p");
      loadingNotice.className = "audio-loading";
      loadingNotice.setAttribute("role", "status");
      loadingNotice.textContent = "Loading piano sound…";
      loadingNotice.hidden = true;
      doc.body.appendChild(loadingNotice);
      global.MTT.audio.onLoadingChange((loading) => { loadingNotice.hidden = !loading; });
    }

    applyReducedMotion();
    function applyReducedMotion() {
      let reduce = !!store.settings().reducedMotion;
      try {
        if (global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches) reduce = true;
      } catch { /* matchMedia may be absent */ }
      if (doc.body) doc.body.classList.toggle("reduce-motion", reduce);
    }
  }

  const api = { create };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.controllers = global.MTT.ui.controllers || {};
  global.MTT.ui.controllers.environment = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
