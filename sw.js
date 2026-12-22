/* sw.js - offline support.
 *
 * Precaches the whole app on install, then answers app requests network-first
 * so an online visit always gets the deployed build and an offline one gets
 * the last copy that loaded. Requests outside SHELL (GitHub sync, other
 * sites) are left to the browser.
 */
"use strict";

const CACHE_PREFIX = "motif-shell-";
const CACHE = CACHE_PREFIX + "v2";

const SHELL = [
  "index.html",
  "styles.css",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "src/theme-boot.js",
  "src/core/rng.js",
  "src/music.js",
  "src/core/topics.js",
  "src/core/objectives.js",
  "src/core/validate.js",
  "src/core/practice-days.js",
  "src/core/gives-away.js",
  "src/core/diagnose.js",
  "src/notation.js",
  "src/rhythm-model.js",
  "src/staff-sound.js",
  "src/staff-check.js",
  "src/staff-editor.js",
  "src/audio.js",
  "src/audio-piano.js",
  "src/audio-input.js",
  "src/audio-capture-worklet.js",
  "src/midi-input.js",
  "src/rhythm-grade.js",
  "src/sing-grade.js",
  "src/core/srs.js",
  "src/core/legacy-topic-objectives.js",
  "src/core/curriculum-manifest.js",
  "src/core/analytics.js",
  "src/core/auto-grade.js",
  "src/core/storage.js",
  "src/core/quiz-resume.js",
  "src/core/persist.js",
  "src/core/gist.js",
  "src/labs.js",
  "src/content/helpers.js",
  "src/content/data/notation.js",
  "src/content/data/time-signatures.js",
  "src/content/data/ornaments.js",
  "src/content/data/terms.js",
  "src/content/data/signs.js",
  "src/content/data/instruments.js",
  "src/content/data/chords.js",
  "src/content/build-tasks.js",
  "src/content/generators/notation.js",
  "src/content/generators/rhythm.js",
  "src/content/generators/rhythm-build.js",
  "src/content/generators/pitch-build.js",
  "src/content/generators/keys.js",
  "src/content/generators/intervals.js",
  "src/content/generators/terminology.js",
  "src/content/generators/harmony.js",
  "src/content/generators/extract.js",
  "src/content/generators/rhythm-forms.js",
  "src/content/generators/pitch-forms.js",
  "src/content/generators/keys-forms.js",
  "src/content/generators/harmony-forms.js",
  "src/content/generators/terminology-forms.js",
  "src/content/exam-forms.js",
  "src/content/generators/extract-real.js",
  "src/content/example-shorthand.js",
  "src/content/lesson-examples.js",
  "src/content/micro-lessons.js",
  "src/content/vocabulary.js",
  "src/content/curriculum.js",
  "src/content/reference.js",
  "src/content/aural/melody-engine.js",
  "src/content/aural/data.js",
  "src/content/aural/helpers.js",
  "src/content/aural/listening-notes.js",
  "src/content/aural/performance.js",
  "src/content/aural/phrase-engine.js",
  "src/content/aural/excerpts-data.js",
  "src/content/aural/excerpts-analysed.js",
  "src/content/aural/excerpts.js",
  "src/content/aural/stimulus.js",
  "src/content/aural/generators/rhythm.js",
  "src/content/aural/generators/pitch.js",
  "src/content/aural/generators/harmony.js",
  "src/content/aural/generators/features.js",
  "src/content/aural/curriculum.js",
  "src/content/aural/exam.js",
  "src/content/aural/describe.js",
  "src/content/index.js",
  "src/core/session.js",
  "src/core/teach.js",
  "src/core/mock.js",
  "src/core/aural-test.js",
  "src/core/placement.js",
  "src/core/state.js",
  "src/ui/icons.js",
  "src/ui/components.js",
  "src/core/strands.js",
  "src/ui/progress-visuals.js",
  "src/ui/keyboard.js",
  "src/ui/curriculum-dashboard.js",
  "src/ui/auto-grade.js",
  "src/ui/grade-suggestion.js",
  "src/ui/lab-visuals.js",
  "src/ui/lab.js",
  "src/ui/lesson-example.js",
  "src/ui/micro-lesson.js",
  "src/ui/grade-intro.js",
  "src/ui/router.js",
  "src/ui/views/data.js",
  "src/ui/views/home.js",
  "src/ui/views/learn.js",
  "src/ui/views/teach.js",
  "src/ui/quiz/answer-modes.js",
  "src/ui/quiz/attempts.js",
  "src/ui/quiz/question.js",
  "src/ui/quiz/piano-capture.js",
  "src/ui/quiz/takes.js",
  "src/ui/quiz/performed.js",
  "src/ui/quiz/choice.js",
  "src/ui/quiz/build.js",
  "src/ui/quiz/mic-sequence.js",
  "src/ui/quiz/multi-echo.js",
  "src/ui/quiz/pulse-tap.js",
  "src/ui/quiz/clap.js",
  "src/ui/quiz/extract.js",
  "src/ui/quiz/lead-in.js",
  "src/ui/quiz/describe.js",
  "src/ui/views/quiz.js",
  "src/ui/views/mock.js",
  "src/ui/views/aural-test.js",
  "src/ui/views/placement.js",
  "src/ui/explainers/registry.js",
  "src/ui/explainers/circle-of-fifths.js",
  "src/ui/explainers/temperament.js",
  "src/ui/explainers/harmonic-series.js",
  "src/ui/explainers/three-minors.js",
  "src/ui/explainers/build-triads.js",
  "src/ui/explainers/modes.js",
  "src/ui/explainers/note-values.js",
  "src/ui/explainers/four-clefs.js",
  "src/ui/explainers/keyboard.js",
  "src/ui/views/explainer.js",
  "src/ui/views/playground.js",
  "src/ui/views/progress.js",
  "src/ui/views/reference.js",
  "src/ui/views/aural.js",
  "src/ui/views/exams.js",
  "src/ui/app/header.js",
  "src/ui/app/midi.js",
  "src/ui/app/theme.js",
  "src/ui/app/sync.js",
  "src/ui/app/save-warning.js",
  "src/ui/app/environment.js",
  "src/ui/app.js",
  "src/main.js",
  "src/vendor/vexflow-bravura.js",
  "src/vendor/webaudiofont-player.js",
  "src/vendor/piano-fluidr3.js",
];

const base = new URL("./", self.location.href);
const shellUrls = new Set(SHELL.map((path) => new URL(path, base).href));
const indexUrl = new URL("index.html", base).href;

// The app routes by hash, so the scope root and index.html are one page.
function cacheKey(request) {
  const url = new URL(request.url);
  url.hash = "";
  url.search = "";
  if (url.href === base.href) return indexUrl;
  return shellUrls.has(url.href) ? url.href : null;
}

async function store(cache, key, response) {
  const etag = response.headers.get("etag");
  const stored = etag && await cache.match(key);
  if (stored && stored.headers.get("etag") === etag) return;
  await cache.put(key, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll([...shellUrls].map((url) => new Request(url, { cache: "no-cache" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE)
      .map((name) => caches.delete(name)));
    const cache = await caches.open(CACHE);
    const entries = await cache.keys();
    await Promise.all(entries
      .filter((request) => !shellUrls.has(request.url))
      .map((request) => cache.delete(request)));
    await self.clients.claim();
  })());
});

// Long enough for a slow but working connection; short enough that a stalled
// one does not hold up each step of the module import chain.
const NETWORK_TIMEOUT_MS = 1500;

async function respond(network, cache, key) {
  let timer;
  const stalled = new Promise((resolve) => { timer = setTimeout(resolve, NETWORK_TIMEOUT_MS, null); });
  const first = await Promise.race([network, stalled]).catch((error) => error);
  clearTimeout(timer);
  if (first instanceof Response && first.ok) return first;
  const cached = await cache.then((c) => c.match(key), () => undefined);
  if (cached) return cached;
  return first instanceof Response ? first : network;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const key = cacheKey(request);
  if (!key) return;
  const cache = caches.open(CACHE);
  // Revalidate rather than trust the HTTP cache: a mix of files from two
  // deploys breaks the module graph, and would then be stored for offline use.
  const network = fetch(request, { cache: "no-cache" });
  event.waitUntil(network
    .then((response) => {
      if (!response.ok) return undefined;
      const copy = response.clone();
      return cache.then((c) => store(c, key, copy));
    })
    .catch(() => {}));
  event.respondWith(respond(network, cache, key));
});
