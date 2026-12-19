/* ui/app.js - the application orchestrator.
 *
 * Wires everything together: creates the state store and a session RNG, builds
 * the shared `ctx` the views receive, registers views with the router, and wires
 * the header controls (tabs, grade selector, sound toggle). It also handles
 * cross-cutting concerns: unlocking audio on user gestures, reflecting
 * reduced-motion preferences, and keeping the streak chip in sync with state.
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
          if (failed && fileWarning !== fileResult) refreshPersistStatus();
          setFileWarning(failed ? fileResult : null);
        }, () => {});
      },
    });
    global.MTT.audio.setEnabled(store.settings().sound);

    // Create the ARIA-live announcement region up front so it is always present.
    components.ensureLiveRegion();

    const main = doc.getElementById("main");
    global.MTT.notation.autoHydrate(main);
    const navButtons = [...doc.querySelectorAll("header.appbar [data-tab]")];
    const libraryToggle = doc.getElementById("library-toggle");
    const libraryMenu = doc.getElementById("library-menu");

    const router = global.MTT.ui.router.create({
      mainEl: main,
      navButtons,
      window: win,
      onNavigate: (name) => {
        setLibraryOpen(false);
        setLibraryCurrent(name);
      },
    });

    const gist = opts.gist !== undefined ? opts.gist : (global.MTT.gist || null);
    const midi = opts.midi || global.MTT.midiInput;

    const ctx = {
      store,
      content: global.MTT.content,
      music: global.MTT.music,
      notation: global.MTT.notation,
      audio: global.MTT.audio,
      session: global.MTT.session,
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
      syncHeader,
      refreshPersistStatus,
      syncGist,
      subscribeSync,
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

    function setLibraryOpen(open) {
      if (!libraryToggle || !libraryMenu) return;
      libraryMenu.hidden = !open;
      libraryToggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        const first = libraryMenu.querySelector("button");
        if (first) first.focus();
      }
    }

    function setLibraryCurrent(name) {
      if (!libraryToggle) return;
      const current = name === "reference" || name === "explore" || name === "play";
      libraryToggle.classList.toggle("active", current);
      if (current) libraryToggle.setAttribute("aria-current", "page");
      else libraryToggle.removeAttribute("aria-current");
    }

    navButtons.forEach((b) => b.addEventListener("click", () => {
      router.navigate(b.dataset.tab);
      if (libraryMenu && libraryMenu.contains(b)) setLibraryOpen(false);
    }));

    if (libraryToggle && libraryMenu) {
      libraryToggle.addEventListener("click", (e) => {
        e.stopPropagation();
        setLibraryOpen(libraryMenu.hidden);
      });
      doc.addEventListener("click", (e) => {
        if (!libraryMenu.hidden && !libraryMenu.contains(e.target) && e.target !== libraryToggle) setLibraryOpen(false);
      });
      doc.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !libraryMenu.hidden) {
          setLibraryOpen(false);
          libraryToggle.focus();
        }
      });
    }

    // Grade selector.
    const gradeSelect = doc.getElementById("grade-select");
    if (gradeSelect && !gradeSelect.options.length) {
      global.MTT.content.grades.forEach((g) => {
        const o = doc.createElement("option");
        o.value = String(g.grade);
        o.textContent = String(g.grade);
        gradeSelect.appendChild(o);
      });
    }
    if (gradeSelect) {
      gradeSelect.value = String(store.settings().grade);
      gradeSelect.addEventListener("change", () => {
        const newGrade = parseInt(gradeSelect.value, 10);
        // A quiz in progress (including a resumed one) has its own resume
        // snapshot; router.refresh() would silently rebuild it for the new
        // grade and overwrite that snapshot on the first question. Confirm
        // first so the learner isn't surprised into losing the session.
        if (router.getCurrent() === "quiz") {
          const ok = typeof confirm === "function"
            ? confirm("Changing grade now will end your current quiz session. Continue?")
            : true;
          if (!ok) {
            gradeSelect.value = String(store.settings().grade);
            return;
          }
          global.MTT.quizResume.clear(ctx.resumeStore);
        }
        store.setSetting("grade", newGrade);
        store.setSetting("gradeChosen", true); // changing grade is a deliberate choice
        router.refresh();
      });
    }

    // Settings menu (sound + theme live here to keep the bar light).
    const settingsToggle = doc.getElementById("settings-toggle");
    const settingsMenu = doc.getElementById("settings-menu");
    if (settingsToggle && settingsMenu) {
      const setOpen = (open) => {
        settingsMenu.hidden = !open;
        settingsToggle.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          const first = settingsMenu.querySelector("input, button, select, [tabindex]");
          if (first) first.focus();
        }
      };
      settingsToggle.addEventListener("click", (e) => {
        e.stopPropagation();
        setOpen(settingsMenu.hidden);
      });
      doc.addEventListener("click", (e) => {
        if (!settingsMenu.hidden && !settingsMenu.contains(e.target) && e.target !== settingsToggle) setOpen(false);
      });
      doc.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !settingsMenu.hidden) {
          setOpen(false);
          settingsToggle.focus();
        }
      });
    }

    // Progress view: also reachable from the settings menu (the level chip that
    // links to it in the header is hidden on narrow/mobile layouts).
    const progressMenuLink = doc.getElementById("progress-menu-link");
    if (progressMenuLink) {
      progressMenuLink.addEventListener("click", () => {
        if (settingsMenu) settingsMenu.hidden = true;
        if (settingsToggle) settingsToggle.setAttribute("aria-expanded", "false");
        router.navigate("progress");
      });
    }

    const dataMenuLink = doc.getElementById("data-menu-link");
    if (dataMenuLink) {
      dataMenuLink.addEventListener("click", () => {
        if (settingsMenu) settingsMenu.hidden = true;
        if (settingsToggle) settingsToggle.setAttribute("aria-expanded", "false");
        router.navigate("data");
      });
    }

    // Sound toggle.
    const soundToggle = doc.getElementById("sound-toggle");
    if (soundToggle) {
      soundToggle.checked = store.settings().sound;
      soundToggle.addEventListener("change", () => {
        store.setSetting("sound", soundToggle.checked);
        global.MTT.audio.setEnabled(soundToggle.checked);
      });
    }

    // Session length selector.
    const sessionLengthSelect = doc.getElementById("session-length-select");
    if (sessionLengthSelect) {
      sessionLengthSelect.value = String(store.settings().sessionLength || 10);
      sessionLengthSelect.addEventListener("change", () => {
        store.setSetting("sessionLength", parseInt(sessionLengthSelect.value, 10));
      });
    }

    wireMidi();
    function wireMidi() {
      const row = doc.getElementById("midi-row");
      const toggle = doc.getElementById("midi-toggle");
      const status = doc.getElementById("midi-status");
      if (!row || !toggle || !status || !midi.isAvailable()) return;
      row.hidden = false;
      let inputNames = "";
      let played = "";
      let error = "";

      const setStatus = (text) => {
        status.hidden = !text;
        if (status.textContent !== text) status.textContent = text;
      };
      const renderStatus = () => {
        if (error) return setStatus(error);
        if (!midi.isConnected()) return setStatus("");
        setStatus((inputNames || "No MIDI inputs found") + (played ? " · " + played : ""));
      };
      const render = () => {
        const connected = midi.isConnected();
        toggle.textContent = connected ? "Disconnect" : "Connect";
        toggle.setAttribute("aria-label", connected ? "Disconnect MIDI keyboard" : "Connect a MIDI keyboard");
        renderStatus();
      };
      midi.subscribe((e) => {
        if (e.type === "inputs") {
          inputNames = e.inputs.map((i) => i.name).join(", ");
          render();
        } else if (e.type === "noteon") {
          played = midi.held().map((n) => global.MTT.audioInput.midiToName(n)).join(" ");
          renderStatus();
        }
      });

      const connect = () => {
        error = "";
        return midi.connect().then(render, (err) => {
          store.setSetting("midi", false);
          error = "Could not connect: " + (err && err.message ? err.message : "MIDI access was refused.");
          render();
        });
      };
      toggle.addEventListener("click", () => {
        if (midi.isConnected()) {
          midi.disconnect();
          store.setSetting("midi", false);
          render();
        } else {
          store.setSetting("midi", true);
          connect();
        }
      });
      if (store.settings().midi) connect();
    }

    // Theme toggle (cycles light -> dark -> system; system follows the OS).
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

    // Keep the streak + estimated-level chips current whenever state changes.
    const streakChip = doc.getElementById("streak");
    const levelChip = doc.getElementById("level");
    const gradeStaff = doc.getElementById("grade-staff");
    const allTopics = global.MTT.session.quizableTopics(global.MTT.content);
    store.subscribe(syncHeader);
    store.subscribe(() => {
      global.MTT.audio.setEnabled(store.settings().sound);
      applyTheme();
    });

    // The brand navigates home.
    const brand = doc.querySelector(".brand");
    if (brand) {
      brand.setAttribute("role", "button");
      brand.setAttribute("tabindex", "0");
      brand.setAttribute("aria-label", "Motif - go to home");
      const goHome = () => router.navigate("home");
      brand.addEventListener("click", goHome);
      brand.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goHome(); }
      });
    }

    // The level chip opens the progress view.
    if (levelChip) {
      levelChip.setAttribute("role", "button");
      levelChip.setAttribute("tabindex", "0");
      const openProgress = () => router.navigate("progress");
      levelChip.addEventListener("click", openProgress);
      levelChip.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openProgress(); }
      });
    }

    function syncHeader() {
      const grade = store.settings().grade;
      if (gradeSelect) gradeSelect.value = String(grade);
      if (gradeStaff) {
        gradeStaff.style.setProperty("--grade-index", String(grade - 1));
        gradeStaff.dataset.grade = String(grade);
      }
      if (soundToggle) soundToggle.checked = store.settings().sound;
      if (sessionLengthSelect) sessionLengthSelect.value = String(store.settings().sessionLength || 10);
      if (streakChip) streakChip.textContent = "🔥 " + store.get().streak;
      if (levelChip) {
        const est = global.MTT.analytics.estimatedLevel(store.srsMap(), allTopics);
        levelChip.textContent = est.level ? "Lvl " + est.level : est.label;
        levelChip.title = est.detail;
        levelChip.setAttribute("aria-label", "Estimated level: " + est.label + ". " + est.detail);
      }
    }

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

    // A single banner for problems that mean progress may not be kept.
    let fileWarning = null;
    function setFileWarning(kind) {
      if (fileWarning === kind) return;
      fileWarning = kind;
      notifySync();
    }
    const saveWarningEl = doc.body ? doc.createElement("div") : null;
    if (saveWarningEl) {
      saveWarningEl.className = "save-warning";
      saveWarningEl.setAttribute("role", "alert");
      saveWarningEl.hidden = true;
      doc.body.appendChild(saveWarningEl);
    }
    function saveWarningText() {
      if (store.readOnly) return global.MTT.storage.NEWER_VERSION_MESSAGE + " Changes made here won't be saved.";
      if (store.storageOK && !store.saveOK) return "Your latest progress couldn't be saved in this browser (storage may be full or blocked). Make a backup before you close the app.";
      if (fileWarning === FILE_WRITE.NEEDS_PERMISSION) return "Your linked save file needs permission again before it can be updated.";
      if (fileWarning === FILE_WRITE.ERROR) return "Your linked save file couldn't be updated.";
      if (gist && gist.isConnected() && gist.getStatus().authError) return "GitHub sync has stopped: the token was rejected. Connect again with a new token.";
      return "";
    }
    function renderSaveWarning() {
      if (!saveWarningEl) return;
      const text = saveWarningText();
      saveWarningEl.hidden = !text;
      if (!text || saveWarningEl.dataset.text === text) return;
      saveWarningEl.dataset.text = text;
      components.clear(saveWarningEl);
      const p = doc.createElement("span");
      p.textContent = text + " ";
      saveWarningEl.appendChild(p);
      if (!store.readOnly) saveWarningEl.appendChild(components.button("Your data", () => router.navigate("data"), { className: "ghost" }));
    }
    store.subscribe(renderSaveWarning);
    subscribeSync(renderSaveWarning);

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

    function refreshPersistStatus() {
      return persist.init().then((status) => {
        ctx.persistStatus = Object.assign({}, status);
        return ctx.persistStatus;
      }).catch(() => ctx.persistStatus);
    }

    applyTheme();
    syncHeader();
    router.fromHash(); // open the page named in the URL hash (or home)

    renderSaveWarning();

    // After first paint: request durable storage, reconcile local copies, then
    // sync with the GitHub Gist if the user is connected.
    Promise.resolve().then(async () => {
      try {
        ctx.persistStatus = await persist.init();
        const best = await persist.readBest(store.get());
        if (best && store.hydrate(best)) afterAdopt();
        else if (router.getCurrent() === "home") global.MTT.ui.views.home.paintSaveStatus(main, ctx);
      } catch { /* persistence is best-effort */ }
      reconciled = true;
      syncQuietly();
    });

    return { router, store, ctx };
  }

  const api = { boot };

  global.MTT = global.MTT || {};
  global.MTT.app = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
