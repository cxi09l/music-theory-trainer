/* ui/app/theme.js - colour theme toggle (light, dark, system).
 *
 * Cycles the saved theme setting from the header toggle and applies it to the
 * document, re-resolving "system" when the OS preference changes. Returns
 * `applyTheme` for callers that need to re-apply after state changes.
 *
 * Public surface: global `MTT.ui.controllers.theme` (a factory: create(deps)).
 */
(function (global) {
  "use strict";

  function create({ doc, store }) {
    const themeToggle = doc.getElementById("theme-toggle");
    const THEME_ICON = { light: "☀️", dark: "🌙", system: "🌗" };
    const THEME_NEXT = { light: "dark", dark: "system", system: "light" };
    if (themeToggle) {
      themeToggle.addEventListener("click", () => {
        const next = THEME_NEXT[store.settings().theme] || "light";
        store.setSetting("theme", next);
        applyTheme();
      });
    }
    function applyTheme() {
      const setting = store.settings().theme || "system";
      let resolved = setting;
      if (setting === "system") {
        let dark = false;
        try { dark = global.matchMedia && global.matchMedia("(prefers-color-scheme: dark)").matches; } catch { /* ignore */ }
        resolved = dark ? "dark" : "light";
      }
      const docEl = doc.documentElement;
      if (docEl) docEl.setAttribute("data-theme", resolved);
      if (themeToggle) {
        themeToggle.textContent = THEME_ICON[setting] || "🌗";
        themeToggle.setAttribute("aria-label", "Colour theme: " + setting + " (click to change)");
      }
    }
    // Re-resolve "system" when the OS preference changes.
    try {
      const mq = global.matchMedia && global.matchMedia("(prefers-color-scheme: dark)");
      if (mq && mq.addEventListener) mq.addEventListener("change", () => { if (store.settings().theme === "system") applyTheme(); });
    } catch { /* ignore */ }

    return { applyTheme };
  }

  const api = { create };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.controllers = global.MTT.ui.controllers || {};
  global.MTT.ui.controllers.theme = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
