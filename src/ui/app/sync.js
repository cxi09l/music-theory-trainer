/* ui/app/sync.js - GitHub Gist sync and cross-tab progress adoption.
 *
 * Owns the sync state (in-flight pull/push, listeners) and the triggers that
 * run it: debounced pushes after state changes, visibility and online events,
 * and `storage` events from other tabs of the app. Returns the functions the
 * rest of the app needs.
 *
 * Public surface: global `MTT.ui.controllers.sync` (a factory: create(deps)).
 */
(function (global) {
  "use strict";

  function create({ doc, win, store, gist, router }) {
    // Gist sync always pulls before it pushes, so a stale tab can't overwrite
    // newer progress from another device, and it pushes only a change the Gist
    // doesn't already hold. It waits for the boot reconcile, so a fresh or
    // evicted browser never pushes its empty state over a real backup.
    let reconciled = false;
    let syncing = null;
    let syncAgain = false;
    const syncListeners = [];
    function subscribeSync(fn) {
      syncListeners.push(fn);
      return () => {
        const i = syncListeners.indexOf(fn);
        if (i >= 0) syncListeners.splice(i, 1);
      };
    }
    function notifySync() {
      syncListeners.slice().forEach((fn) => { try { fn(); } catch { /* listener errors stay local */ } });
    }

    function syncGist() {
      if (!gist || !gist.isConnected() || !reconciled || store.readOnly) return Promise.resolve(false);
      if (syncing) { syncAgain = true; return syncing; }
      syncing = (async () => {
        try {
          const remote = await gist.pull();
          if (remote && global.MTT.storage.isFromNewerVersion(remote)) {
            throw new Error(global.MTT.storage.NEWER_VERSION_MESSAGE);
          }
          if (remote && store.hydrate(remote)) afterAdopt();
          if (gist.needsPush(store.get())) await gist.push(store.get());
          return true;
        } finally {
          syncing = null;
          notifySync();
          if (syncAgain) { syncAgain = false; syncGist().catch(() => {}); }
        }
      })();
      return syncing;
    }
    const syncQuietly = () => { syncGist().catch(() => {}); };

    if (gist) {
      let pushTimer = null;
      store.subscribe(() => {
        if (!gist.isConnected() || !gist.needsPush(store.get())) return;
        clearTimeout(pushTimer);
        pushTimer = setTimeout(syncQuietly, 5000);
      });
      // Leaving: flush a pending change now, as the page may be frozen next.
      // Returning: pick up whatever other devices synced meanwhile.
      doc.addEventListener("visibilitychange", () => {
        clearTimeout(pushTimer);
        if (doc.visibilityState === "hidden" && !(gist.isConnected() && gist.needsPush(store.get()))) return;
        syncQuietly();
      });
      if (win.addEventListener) win.addEventListener("online", syncQuietly);
    }

    // Another tab of this app (e.g. the home-screen app and a Safari tab)
    // wrote progress: adopt it so this tab's next save doesn't overwrite it.
    if (win.addEventListener) {
      win.addEventListener("storage", (e) => {
        if (e.key !== global.MTT.storage.KEY || !e.newValue) return;
        let incoming = null;
        try { incoming = JSON.parse(e.newValue); } catch { return; }
        if (store.hydrate(incoming, { alreadyStored: true })) afterAdopt();
      });
    }

    // Progress adopted from elsewhere updates what's on screen without
    // rebuilding a live quiz, which would lose the learner's place.
    function afterAdopt() {
      const current = router.getCurrent();
      if (current === "home" || current === "progress") router.refresh();
    }

    const markReconciled = () => { reconciled = true; };

    return { subscribeSync, notifySync, syncGist, syncQuietly, afterAdopt, markReconciled };
  }

  const api = { create };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.controllers = global.MTT.ui.controllers || {};
  global.MTT.ui.controllers.sync = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
