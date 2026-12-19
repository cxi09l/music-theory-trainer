/* main.js - browser entry point.
 *
 * The page's one module script: importing the app pulls in every other module
 * through static imports. Once the document is ready it boots the app (which
 * replaces the fallback message in <main>) and registers the offline service
 * worker. Tests never load this file for its side effects; they call
 * `app.boot()` directly with an injected document.
 */
import app from "./ui/app.js";

function start() {
  app.boot();
}

function registerServiceWorker(nav, loc) {
  if (!nav.serviceWorker || !/^https?:$/.test(loc.protocol)) return;
  nav.serviceWorker.register("sw.js").catch(() => {});
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
  globalThis.addEventListener("load", () => registerServiceWorker(globalThis.navigator, globalThis.location));
}

export default { registerServiceWorker };
