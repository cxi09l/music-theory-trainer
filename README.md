# Motif - a music theory trainer

> ⚠️ **Disclaimer.** This is a personal toy project I built to help my own revision,
> shared as-is with **absolutely no warranty**. It is not affiliated with or endorsed by
> any examination board, it is not guaranteed to be correct, and it must not be relied on
> for exam preparation - if you use it and an exam goes badly, that's on the exam, not on
> this. Use entirely at your own risk.

A clean, self-contained web app for a few minutes of music-theory practice each day.
This is graded music *theory* (the written side). Set any grade from 1 to 8 and the
daily session follows. Every topic is grounded in *why* (where equal temperament comes
from, why minor has three forms, modes beyond major/minor) as well as *what*.

It is a **no-build, no-server static site**: the browser loads the source directly, with
no bundler and no transpile step. It also has a real automated test suite and CI.

It runs in current Chrome, Edge and Firefox, and in Safari from 15 (iPadOS 15 on iPad).
Because nothing is transpiled, `npm run lint` rejects JavaScript syntax and built-ins
that Safari 15 can't run.

## Running it

Live at **https://pinin4fjords.github.io/music-theory-trainer/** - no install needed.
After one visit it also works offline, and "Add to Home Screen" installs it as an app.
`sw.js` precaches every file the app loads and answers network-first, so an online visit
always gets the deployed build; a new file under `src/` must be added to its `SHELL` list
(a test fails until it is).

Locally, just open `index.html` in a browser (`open index.html` on macOS), or serve the
folder: `npm start` runs a small dependency-free server (`scripts/serve.mjs`, Node
built-ins only) at http://127.0.0.1:8000/, and any static server works too. The hosted/served version is preferable because browsers
persist `localStorage` reliably over `http(s)://` but not always over `file://` (the app
detects this and offers a file backup).

## Developing

```bash
npm install
npm start            # serve the app at http://127.0.0.1:8000/
npm run check        # lint + content validation + tests (exactly what CI runs)

npm test             # vitest (watch: npm run test:watch)
npm run lint         # eslint
npm run validate-content   # schema-check the curriculum + 60 questions/generator
npm run coverage     # test coverage report
```

No build step is required to *run* the app; the tooling above is only for development.

## Architecture

The app is split into small modules, each a classic browser script that attaches its API
to a single global `MTT` namespace and also exports via `module.exports` so the test
runner can load it. `index.html` loads them in dependency order; there is no bundler.
Node tooling (the test setup, `validate-content`) takes the same order from
`scripts/app-modules.mjs`, and `test/load-order.test.js` keeps that list, `index.html`
and the `sw.js` precache in step: a new module goes into all three.

```
index.html ── loads, in order:
│
├── src/core/rng.js                   seeded PRNG (deterministic randomness)         MTT.rng
├── src/music.js                      theory model: notes, intervals, scales,        MTT.music
│                                     key sigs, triads, transposition, inversion
├── src/core/topics.js                topic list + lookup across both curricula      MTT.topics
├── src/core/objectives.js            learning-objective metadata for questions      MTT.objectives
├── src/core/validate.js              Topic + Question schema contracts              MTT.validate
├── src/core/diagnose.js              diagnostic feedback (likely-confusion hints)   MTT.diagnose
├── src/notation.js                   staff placeholders + text description;         MTT.notation
│                                     draws them with VexFlow (lazy-loaded)
├── src/staff-editor.js               interactive, keyboard-first music staff        MTT.staffEditor
├── src/audio.js                      Web Audio synth (autoplay-safe lifecycle)      MTT.audio
├── src/audio-piano.js                sampled piano audio (lazy-loaded)              MTT.audioPiano
├── src/audio-input.js                microphone pitch and onset detection           MTT.audioInput
├── src/midi-input.js                 MIDI keyboard input via Web MIDI               MTT.midiInput
├── src/rhythm-grade.js               pure timing analysis for pulse and clap tasks  MTT.rhythmGrade
├── src/sing-grade.js                 pure analysis of a sung phrase                 MTT.singGrade
├── src/core/srs.js                   Leitner spaced repetition + response signals   MTT.srs
├── src/core/curriculum-manifest.js   written and listening objectives by stage      MTT.curriculum
├── src/core/analytics.js             local-only weak-area analytics                 MTT.analytics
├── src/core/storage.js               versioned persistence + migration + backup     MTT.storage
├── src/core/quiz-resume.js           snapshot for resuming an interrupted quiz      MTT.quizResume
├── src/core/persist.js               durable: persist()+IndexedDB+linked file       MTT.persist
├── src/core/gist.js                  optional private GitHub Gist sync              MTT.gist
├── src/labs.js                       deterministic music-lab models + evidence      MTT.labs
├── src/content/                      written and aural curricula, split by kind     MTT.content
│   ├── helpers.js         Q/QM objective wiring; rng-threaded choice, staff, a11y helpers
│   ├── data/*.js          pure data tables (clef ranges, metres, terms, signs, instruments, chords)
│   ├── build-tasks.js     constructed-answer (interactive staff) task authoring
│   ├── generators/*.js    question generators, one file per strand
│   ├── curriculum.js      the written topic tree (prose + Q wiring), explainer index + links
│   ├── reference.js       Reference tab look-up tables
│   ├── aural/             the aural curriculum (Initial Grade to Grade 8)
│   │   ├── melody-engine.js  seeded, spec-constrained melody generator   MTT.auralGen
│   │   ├── data.js        melody specs, sung-pitch tolerance, clap-back rhythms
│   │   ├── helpers.js     playback routing, mic-task targets, click tracks, choices
│   │   ├── generators/*.js  question generators, one file per aural strand
│   │   └── curriculum.js  the aural topic tree
│   └── index.js           assembles and publishes MTT.content
├── src/core/session.js               session assembly (filter, order, validate)     MTT.session
├── src/core/placement.js             adaptive onboarding placement diagnostic       MTT.placement
├── src/core/state.js                 central state store (DOM-free)                 MTT.state
├── src/ui/icons.js                   category glyphs for topic tiles                MTT.ui.icons
├── src/ui/components.js              reusable, accessible DOM primitives            MTT.ui.components
├── src/ui/keyboard.js                on-screen piano keyboard                       MTT.ui.keyboard
├── src/ui/curriculum-dashboard.js    shared Learn and Aural navigator               MTT.ui.curriculumDashboard
├── src/ui/lab-visuals.js             responsive diagrams for music-lab results      MTT.ui.labVisuals
├── src/ui/lab.js                     shared four-stage lab + optional note          MTT.ui.lab
├── src/ui/router.js                  view routing + focus/announce on change        MTT.ui.router
├── src/ui/views/*.js                 home, learn, quiz, explainer, playground       MTT.ui.views.*
├── src/ui/quiz/*.js                  answer modes, one per file: choice, build,     MTT.ui.answerModes
│                                     sung phrase, multi-echo, pulse tap, clap;
│                                     plus shared piano capture and mic takes
├── src/ui/explainers/*.js            one page per explainer id + registry           MTT.ui.explainers
├── src/ui/app/*.js                   header, MIDI, theme, sync, save-warning        MTT.ui.controllers.*
├── src/ui/app.js                     orchestrator: wires store + router + header    MTT.app
└── src/main.js                       browser entry (auto-boot on DOMContentLoaded)
```

**Responsibilities are kept separate:** theory maths lives only in `music.js`, notation
rendering only in `notation.js`, the audio engine only in `audio.js`, and the curriculum
only in `src/content/`. The quiz engine is content-agnostic - growing `src/content/` grows
the app with no changes elsewhere. The content files share pieces with each other through
one internal namespace, `MTT.contentParts` (buckets `helpers`, `data`, `generators`,
`curriculum`, `reference`); only `content/index.js` publishes `MTT.content`. It carries
the written and aural topic trees as `grades` and `auralGrades`; code that lists topics or
finds one by id uses `MTT.topics` (`list`, `find`, `locate`), which walks both and gives
each topic its grade and session domain.

The practice loop (`ui/views/quiz.js`) is likewise
agnostic about how a question is answered: it asks the answer-mode registry
(`ui/quiz/answer-modes.js`) which mode handles the question, and that mode renders the
answer controls and supplies the mode-specific feedback wording.

Critical data shapes (`SpelledNote`, `Interval`, `KeySig`, `Question`, `Card`) are
documented as JSDoc typedefs in their modules.

### Why classic scripts and not ES modules?

ES modules don't load over `file://` in most browsers (CORS), which would break the
"just open `index.html`" promise. So each module is a small IIFE attaching to `MTT`. The
same files set `module.exports` when required by Node, so the test suite loads the *exact
same source* the browser runs - no bundler, no second copy.

## Deterministic generation & testing

All randomness flows through a single seeded PRNG (`src/core/rng.js`, Mulberry32). Every
question generator takes an `rng` argument and uses it for every choice; session assembly,
card ordering and shuffling all thread the same instance. Production seeds from the clock
(sessions vary); **tests pass a fixed seed, so a generator's output is exactly
reproducible** and can be asserted on.

`test/generators.test.js` and `npm run validate-content` generate 60 questions from every
generator under a fixed seed and assert each one is schema-valid; a malformed question
fails the build. At runtime, the session builder revalidates each generated question and
**skips** any invalid one (logging a structured warning with the topic id and reason), so
one bad generator can never crash practice.

`test/properties.test.js` uses [fast-check](https://github.com/dubzzz/fast-check) to assert
laws over thousands of generated inputs: interval arithmetic, scale spelling, staff-editor
grading, SRS box moves, and that every objective builds a valid question with distinct
choices from any seed. It runs from a fixed seed so CI is reproducible; set `FC_SEED` to
explore others. A failure prints the seed and the shrunk counterexample.

## Persistence & migration

Progress, settings and optional per-lab notes are stored locally,
**per-browser and per-device**. There is no server, by design - so every visitor gets their
own private progress.

Durability without a backend (`src/core/persist.js`):

- **`navigator.storage.persist()`** is requested on load, asking the browser not to evict
  the data under storage pressure.
- An **IndexedDB mirror** (sturdier and larger than `localStorage`) is written on every
  change, so a cleared `localStorage` can recover.
- An optional **linked save-file** (File System Access API): pick a file once and every
  change auto-saves to it. Point it at a Drive/Dropbox folder and progress follows you
  across devices - no accounts, no server. Chromium-only; other browsers fall back to the
  manual **Back up / Restore** file (still available everywhere).
- Optional **GitHub Gist sync**: connect once with a token carrying the `gist` scope and
  every change syncs to one private progress Gist. The token stays in this browser's
  `localStorage` so sync continues across visits. GitHub's scope covers every Gist in the
  account, and any script on the app's origin can read local storage, so the Data page
  explains the trade-off before connection. See [SECURITY.md](SECURITY.md).

On load, the **newest** copy across `localStorage` / IndexedDB / the linked file / GitHub
Gist wins (each save stamps `savedAt`), reconciled after first paint so the UI stays
instant.

State is **versioned** (`stateVersion`). On load, legacy data is run forward through a
migration pipeline to the current shape, so a returning learner never loses progress:

| Version | Shape | Migration |
| --- | --- | --- |
| v1 (legacy, no `stateVersion`) | `{ boxes: {id:int}, lastSeen: {id:ts}, streak, settings:{sound,grade} }` | → v2 |
| v2 | `{ stateVersion:2, srs: {topicId: Card}, streak, bestStreak, daysPracticed, totalAnswered, settings }` | the Leitner box and `lastSeen` become an SRS `Card`; box (the real progress) and scheduling are preserved → v3 |
| **v3 (current)** | `{ stateVersion:3, savedAt, srs: {objectiveId: Card}, legacyTopicSrs, labNotes, misses, misconceptionLog, streak, bestStreak, daysPracticed, lastDay, totalAnswered, answersToday, settings:{sound,grade,mode,reducedMotion,theme,gradeChosen,sessionLength,midi} }` | per-topic cards move to `legacyTopicSrs` and seed one card per objective (a topic with several objectives shares its evidence between them). New settings default in when state is loaded, so older v3 data needs no separate migration |

Resilience: corrupt or unreadable stored data falls back to clean defaults; imported
backups are parsed, validated (clear error messages on a bad file) and migrated; partial
or hand-edited state is merged onto defaults so no key is ever missing.

## Accessibility

- **Full keyboard operability** - every control is a real `<button>`/`<select>`;
  clickable cards are buttons, not divs. Quiz answers also accept number-key shortcuts.
- **ARIA-live announcements** for answer feedback and session changes.
- **Text alternatives for notation** - every rendered staff carries an `aria-label`
  describing it, and notation-bearing prompts set a plain-text `a11yText`.
- **Visible focus** via `:focus-visible`, plus a skip-to-content link.
- **Reduced motion** - animations/transitions are disabled under
  `prefers-reduced-motion` (and a stored setting).
- **Light / dark theme** - a header toggle cycles light → dark → system; "system"
  follows (and live-updates with) the OS `prefers-color-scheme`. All colours are CSS
  custom-property tokens themed for both modes.

## Pedagogy

- **Diagnostic feedback**: a wrong answer explains the *likely confusion* (e.g. "right
  number, wrong quality: a major 6th vs a minor 6th differ by a semitone"), not just
  "wrong".
- **Spaced repetition** tracks independent learning objectives inside each topic, so
  cadence choice can be weak while chord recognition is strong. Measured performance
  counts more than self-report, and weak or overdue objectives resurface first.
- **Estimated level** - a constant header badge estimates the highest grade you've
  *demonstrated* (enough of the grade's curriculum objectives confirmed by repeated
  evidence, high enough mastery, all lower grades solid too), computed locally from your
  practice (`analytics.estimatedLevel`). Objectives the app has no questions for count
  as not yet demonstrated, so the badge stops at the highest grade the app can assess
  and shows higher grades as building blocks ("Grade 6 building
  blocks: 3 of 4"). It's an estimate, not an assessment.
- **Lower-grade interleaving** - a higher-grade session always mixes in a diagnostic slice
  of lower-grade questions, so the app can see what you *do* know even when the
  grade-level questions are hard. "Learning path" mode still leads with the current grade.
- **Two modes**: *Daily mix* (spaced review across the current grade and below) and a
  *Learning path* that leads with the current grade's new material.
- **Music labs**, tied into practice: five shared predict, manipulate/listen,
  observe and explain experiments cover frequency and cents, beating, harmonic
  spectra and missing-fundamental pitch, stretched strings, and metric
  entrainment. Every lab distinguishes calculated results, perceptual inference
  and musical convention. One optional note per lab is saved automatically and
  never counts toward spaced-repetition mastery.
- **Interactive explainers** cover the monochord, harmonic series, consonance, cents,
  timbre, circle of fifths, temperament, minor forms, modes, keyboard semitones,
  triads, clefs, note values and metre. Lessons and answer feedback link
  directly to a relevant lab or explainer.
- **First-run onboarding** (a one-step grade picker) and a per-topic **finish-screen
  breakdown** so a session opens and closes with structure.
- **Progress view** (open the header level chip): estimated level, overall accuracy,
  per-grade mastery bars, and tappable weak-area shortcuts.
- **Reference tab**: every fact in look-up form (key signatures, clefs, intervals,
  scales & modes, chord types, cadences, figured bass, time signatures, tuplets, a
  large tempo/dynamics/articulation/expression glossary incl. French & German,
  instruments & transposing) - a grouped menu plus a search box that filters across
  all of it, for finding things directly, not only via practice.
- **Linkable pages**: hash routing (`#reference/keys`, `#explore/harmonic-series`,
  `#learn/g4-key-signatures`) makes individual pages bookmarkable/shareable and the
  back/forward buttons work - with no server (fine on GitHub Pages and file://).
- **Grades 1-6** carry full practice drills; **Grades 7-8** carry the drillable
  identification items (chromatic chords, augmented sixths, secondary dominants) plus
  clearly-flagged "coming next" topics for the open-ended composition/analysis work that
  isn't suited to multiple-choice drilling.

## Testing

The suite (`test/`, Vitest + jsdom) covers:

- music primitives (intervals incl. compound/inversion, scales, key sigs, enharmonics, roundtrip invariants)
- SRS behaviour (promotion/demotion/due/priority/weakness)
- property-based laws for the theory model, grading and generators (fast-check)
- aural grading boundaries (pitch, interval, clap, pulse and multi-phrase tolerances)
- session assembly (grade filtering, foundational review, determinism, invalid-content skipping)
- deterministic RNG
- schema validation + whole-curriculum validity
- developer-only curriculum coverage by objective, task form, stage and prerequisite
- content generators (60 questions/generator, determinism, diagnostic meta)
- storage migration + backup/restore + corruption fallback
- the state store (answers, streaks, lab notes, persistence)
- deterministic lab calculations, shared lab DOM, lesson/feedback links and mastery separation
- DOM quiz flow (boot, navigation, answering, feedback, streak)
- accessibility (live region, staff labels, button choices, number-key select, focus)

## Roadmap

- Operationalise the Grade 6-8 open-ended topics with guided, checkable steps
  (figured-bass realisation, melody continuation, harmonisation) rather than free text.
- Notation-rendered cadences/chords for Grade 6+ (currently description-based for the
  more advanced chromatic chords).
- Audio-first ear-training drills (interval/chord recognition by sound alone).
- Richer analytics view (progress over time per grade).

## License

GPL-3.0-or-later - see `LICENSE`. Vendored component provenance and licence
details are in `THIRD_PARTY_NOTICES.md`.
