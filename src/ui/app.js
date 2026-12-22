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
 * Default export: the module's API object.
 */
import rng from "../core/rng.js";
import music from "../music.js";
import topics from "../core/topics.js";
import diagnose from "../core/diagnose.js";
import notation from "../notation.js";
import audio from "../audio.js";
import midiInput from "../midi-input.js";
import analytics from "../core/analytics.js";
import storage from "../core/storage.js";
import quizResume from "../core/quiz-resume.js";
import persistApi from "../core/persist.js";
import gistApi from "../core/gist.js";
import content from "../content/index.js";
import excerpts from "../content/aural/excerpts.js";
import session from "../core/session.js";
import state from "../core/state.js";
import componentsApi from "./components.js";
import routerApi from "./router.js";
import dataView from "./views/data.js";
import homeView from "./views/home.js";
import learnView from "./views/learn.js";
import quizView from "./views/quiz.js";
import teachView from "./views/teach.js";
import placementView from "./views/placement.js";
import mockView from "./views/mock.js";
import auralTestView from "./views/aural-test.js";
import explainerView from "./views/explainer.js";
import playgroundView from "./views/playground.js";
import progressView from "./views/progress.js";
import referenceView from "./views/reference.js";
import auralView from "./views/aural.js";
import examsView from "./views/exams.js";
import headerController from "./app/header.js";
import midiController from "./app/midi.js";
import themeController from "./app/theme.js";
import syncController from "./app/sync.js";
import saveWarningController from "./app/save-warning.js";
import environmentController from "./app/environment.js";

// Sessions are built synchronously from a seed, so a view that builds one
// waits for the excerpt data to settle (load or fail) before rendering.
function afterExcerpts(render) {
  return (main, ctx, arg) => {
    if (excerpts.settled()) return render(main, ctx, arg);
    main.innerHTML = '<h2 tabindex="-1">Loading…</h2>';
    let left = false;
    let cleanup = null;
    excerpts.load().then(() => {
      if (left) return;
      ctx.C.clear(main);
      const c = render(main, ctx, arg);
      cleanup = typeof c === "function" ? c : null;
      const heading = main.querySelector("h1, h2");
      if (heading) ctx.C.focus(heading);
    });
    return () => { left = true; if (cleanup) cleanup(); };
  };
}

function boot(opts) {
  opts = opts || {};
  const doc = opts.document || globalThis.document;
  const components = componentsApi;

  // Durable persistence: mirrors every save to IndexedDB + an optional linked
  // file, and reconciles the newest copy on load. Injectable for tests.
  const persist = opts.persist || persistApi.create({
    serialize: (s) => storage.exportJSON(s),
  });
  const win = opts.window || globalThis;
  const FILE_WRITE = persistApi.FILE_WRITE;

  const store = state.create({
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
  audio.setEnabled(store.settings().sound);

  // Create the ARIA-live announcement region up front so it is always present.
  components.ensureLiveRegion();

  const main = doc.getElementById("main");
  notation.autoHydrate(main);
  const navButtons = [...doc.querySelectorAll("header.appbar [data-tab]")];

  const router = routerApi.create({
    mainEl: main,
    navButtons: [...doc.querySelectorAll("header.appbar [data-tab], header.appbar [data-routes]")],
    window: win,
    onNavigate: (name) => {
      components.closeModals();
      header.setLibraryOpen(false);
    },
  });

  const gist = opts.gist !== undefined ? opts.gist : (gistApi || null);
  const midi = opts.midi || midiInput;

  const header = headerController.create({
    doc, store, router, navButtons, getResumeStore: () => ctx.resumeStore,
  });
  midiController.create({ doc, store, midi });
  const theme = themeController.create({ doc, store });

  // Keep the streak + estimated-level chips current whenever state changes.
  store.subscribe(header.syncHeader);
  store.subscribe(() => {
    audio.setEnabled(store.settings().sound);
    theme.applyTheme();
  });

  const sync = syncController.create({ doc, win, store, gist, router });
  const saveWarning = saveWarningController.create({
    doc, store, gist, router, subscribeSync: sync.subscribeSync, notifySync: sync.notifySync,
  });
  environmentController.create({ doc, store });

  const ctx = {
    store,
    content: content,
    music: music,
    notation: notation,
    audio: audio,
    session: session,
    topics: topics,
    diagnose: diagnose,
    analytics: analytics,
    storage: storage,
    persist,
    gist,
    midi,
    rng: rng,
    router,
    C: components,
    now: opts.now || (() => Date.now()),
    seed: opts.seed, // fixed seed in tests; undefined => time-seeded in production
    quizResume: quizResume,
    excerpts,
    mockResume: quizResume.slot(quizResume.MOCK_KEY),
    auralTestResume: quizResume.slot(quizResume.AURAL_TEST_KEY),
    resumeStore: opts.resumeStorage || null, // injectable for tests; null => quizResume uses the global localStorage
    persistStatus: { supported: false, fileSupported: false, fileLinked: false },
    syncHeader: header.syncHeader,
    refreshPersistStatus,
    syncGist: sync.syncGist,
    subscribeSync: sync.subscribeSync,
  };
  router.setContext(ctx);

  router.register("data", dataView.render);
  router.register("home", homeView.render);
  router.register("learn", learnView.render);
  router.register("teach", afterExcerpts(teachView.render));
  router.register("aural", auralView.render);
  router.register("explore", explainerView.render);
  router.register("play", playgroundView.render);
  router.register("quiz", afterExcerpts(quizView.render));
  router.register("progress", progressView.render);
  router.register("placement", afterExcerpts(placementView.render));
  router.register("mock", afterExcerpts(mockView.render));
  router.register("aural-test", afterExcerpts(auralTestView.render));
  router.register("exams", afterExcerpts(examsView.render));
  router.register("reference", referenceView.render);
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
  excerpts.load();

  // After first paint: request durable storage, reconcile local copies, then
  // sync with the GitHub Gist if the user is connected.
  Promise.resolve().then(async () => {
    try {
      ctx.persistStatus = await persist.init();
      const best = await persist.readBest(store.get());
      if (best && store.hydrate(best)) sync.afterAdopt();
      else if (router.getCurrent() === "home") homeView.paintSaveStatus(main, ctx);
    } catch { /* persistence is best-effort */ }
    sync.markReconciled();
    sync.syncQuietly();
  });

  return { router, store, ctx };
}

const api = { boot };

export default api;
