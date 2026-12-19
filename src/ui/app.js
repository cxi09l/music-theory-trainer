/* ui/app.js - the application orchestrator.
 *
 * Creates the state store and a session RNG, builds the shared `ctx` the views
 * receive, registers views with the router, and hands the DOM-facing concerns
 * to the controllers in ui/app/ (header, MIDI row, theme, Gist sync, save
 * warning, audio gestures and reduced motion). Each controller takes the
 * collaborators it needs explicitly.
 *
 * `boot(opts)` returns the live app object, so DOM tests can drive it with an
 * injected document, storage and seed.
 *
 * Public surface: global `MTT.app`.
 */
(function (global) {
  "use strict";

  function boot(opts) {
    opts = opts || {};
    const doc = opts.document || global.document;
    const components = global.MTT.ui.components;

    // Durable persistence: mirrors every save to IndexedDB + an optional linked
    // file, and reconciles the newest copy on load. Injectable for tests.
    const persist = opts.persist || global.MTT.persist.create({
      serialize: (s) => global.MTT.storage.exportJSON(s),
    });
    const win = opts.window || global;
    const FILE_WRITE = global.MTT.persist.FILE_WRITE;

    const store = global.MTT.state.create({
      storage: opts.storage || null,
      now: opts.now,
      onPersist: (s) => {
        Promise.resolve(persist.mirror(s)).then((r) => {
          const fileResult = r && r.file;
          const failed = fileResult === FILE_WRITE.NEEDS_PERMISSION || fileResult === FILE_WRITE.ERROR;
          if (failed && saveWarning.getFileWarning() !== fileResult) refreshPersistStatus();
          saveWarning.setFileWarning(failed ? fileResult : null);
        }, () => {});
      },
    });
    global.MTT.audio.setEnabled(store.settings().sound);

    // Create the ARIA-live announcement region up front so it is always present.
    components.ensureLiveRegion();

    const main = doc.getElementById("main");
    global.MTT.notation.autoHydrate(main);
    const navButtons = [...doc.querySelectorAll("header.appbar [data-tab]")];

    const router = global.MTT.ui.router.create({
      mainEl: main,
      navButtons,
      window: win,
      onNavigate: (name) => {
        header.setLibraryOpen(false);
        header.setLibraryCurrent(name);
      },
    });

    const gist = opts.gist !== undefined ? opts.gist : (global.MTT.gist || null);
    const midi = opts.midi || global.MTT.midiInput;

    const header = global.MTT.ui.controllers.header.create({
      doc, store, router, navButtons, getResumeStore: () => ctx.resumeStore,
    });
    global.MTT.ui.controllers.midi.create({ doc, store, midi });
    const theme = global.MTT.ui.controllers.theme.create({ doc, store });

    // Keep the streak + estimated-level chips current whenever state changes.
    store.subscribe(header.syncHeader);
    store.subscribe(() => {
      global.MTT.audio.setEnabled(store.settings().sound);
      theme.applyTheme();
    });

    const sync = global.MTT.ui.controllers.sync.create({ doc, win, store, gist, router });
    const saveWarning = global.MTT.ui.controllers.saveWarning.create({
      doc, store, gist, router, subscribeSync: sync.subscribeSync, notifySync: sync.notifySync,
    });
    global.MTT.ui.controllers.environment.create({ doc, store });

    const ctx = {
      store,
      content: global.MTT.content,
      music: global.MTT.music,
      notation: global.MTT.notation,
      audio: global.MTT.audio,
      session: global.MTT.session,
      topics: global.MTT.topics,
      diagnose: global.MTT.diagnose,
      analytics: global.MTT.analytics,
      storage: global.MTT.storage,
      persist,
      gist,
      midi,
      rng: global.MTT.rng,
      router,
      C: components,
      now: opts.now || (() => Date.now()),
      seed: opts.seed, // fixed seed in tests; undefined => time-seeded in production
      quizResume: global.MTT.quizResume,
      resumeStore: opts.resumeStorage || null, // injectable for tests; null => quizResume uses the global localStorage
      persistStatus: { supported: false, fileSupported: false, fileLinked: false },
      syncHeader: header.syncHeader,
      refreshPersistStatus,
      syncGist: sync.syncGist,
      subscribeSync: sync.subscribeSync,
    };
    router.setContext(ctx);

    router.register("data", global.MTT.ui.views.data.render);
    router.register("home", global.MTT.ui.views.home.render);
    router.register("learn", global.MTT.ui.views.learn.render);
    router.register("aural", global.MTT.ui.views.aural.render);
    router.register("explore", global.MTT.ui.views.explainer.render);
    router.register("play", global.MTT.ui.views.playground.render);
    router.register("quiz", global.MTT.ui.views.quiz.render);
    router.register("progress", global.MTT.ui.views.progress.render);
    router.register("placement", global.MTT.ui.views.placement.render);
    router.register("reference", global.MTT.ui.views.reference.render);
    function refreshPersistStatus() {
      return persist.init().then((status) => {
        ctx.persistStatus = Object.assign({}, status);
        return ctx.persistStatus;
      }).catch(() => ctx.persistStatus);
    }

    theme.applyTheme();
    header.syncHeader();
    router.fromHash(); // open the page named in the URL hash (or home)

    saveWarning.renderSaveWarning();

    // After first paint: request durable storage, reconcile local copies, then
    // sync with the GitHub Gist if the user is connected.
    Promise.resolve().then(async () => {
      try {
        ctx.persistStatus = await persist.init();
        const best = await persist.readBest(store.get());
        if (best && store.hydrate(best)) sync.afterAdopt();
        else if (router.getCurrent() === "home") global.MTT.ui.views.home.paintSaveStatus(main, ctx);
      } catch { /* persistence is best-effort */ }
      sync.markReconciled();
      sync.syncQuietly();
    });

    return { router, store, ctx };
  }

  const api = { boot };

  global.MTT = global.MTT || {};
  global.MTT.app = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);