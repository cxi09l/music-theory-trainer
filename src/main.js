/* main.js - browser entry point.
 *
 * The only module that touches the DOM at load time: it boots the app once the
 * document is ready and registers the offline service worker. Tests never load
 * this file for its side effects; they call MTT.app.boot() directly with an
 * injected document.
 */
(function (global) {
  "use strict";

  function start() {
    if (global.MTT && global.MTT.app) global.MTT.app.boot();
  }

  // Service workers need http(s); over file:// the app runs uncached.
  function registerServiceWorker(nav, loc) {
    if (!nav || !nav.serviceWorker || !/^https?:$/.test(loc.protocol)) return;
    nav.serviceWorker.register("sw.js").catch(() => {});
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
    } else {
      start();
    }
    global.addEventListener("load", () => registerServiceWorker(global.navigator, global.location));
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { registerServiceWorker };
})(typeof globalThis !== "undefined" ? globalThis : this);
