/* ui/app/environment.js - audio unlock gestures, piano loading notice and reduced motion.
 *
 * Resumes audio on every user gesture, shows a status notice while piano
 * samples load, and applies the reduced-motion preference to the body class.
 *
 * Default export: a factory, `{ create(deps) }`.
 */
import audio from "../../audio.js";

function create({ doc, store }) {
  // Every gesture resumes audio: iOS only lets a context start inside one, and
  // the piano's context may be created (to decode its samples) after the first.
  const unlock = () => audio.unlock();
  doc.addEventListener("pointerdown", unlock);
  doc.addEventListener("keydown", unlock);

  if (audio.onLoadingChange && doc.body) {
    const loadingNotice = doc.createElement("p");
    loadingNotice.className = "audio-loading";
    loadingNotice.setAttribute("role", "status");
    loadingNotice.textContent = "Loading piano sound…";
    loadingNotice.hidden = true;
    doc.body.appendChild(loadingNotice);
    audio.onLoadingChange((loading) => { loadingNotice.hidden = !loading; });
  }

  applyReducedMotion();
  function applyReducedMotion() {
    let reduce = !!store.settings().reducedMotion;
    try {
      if (globalThis.matchMedia && globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches) reduce = true;
    } catch { /* matchMedia may be absent */ }
    if (doc.body) doc.body.classList.toggle("reduce-motion", reduce);
  }
}

const api = { create };

export default api;
