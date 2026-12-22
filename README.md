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

Locally, serve the folder: `npm start` runs a small dependency-free server
(`scripts/serve.mjs`, Node built-ins only) at http://127.0.0.1:8000/ (pass another port as
`npm start -- 8080`). Any static server works too. Opening `index.html` straight from disk
does not work: the app is made of ES modules, which browsers refuse to load from
`file://`, so the page shows a note pointing to the hosted site or `npm start` instead.

## Developing

```bash
npm install
npm start            # serve the app at http://127.0.0.1:8000/
npm run check        # lint + type check + content validation + tests (exactly what CI runs)

npm test             # vitest (watch: npm run test:watch)
npm run lint         # eslint
npm run typecheck    # tsc --checkJs over src/ (JSDoc types; nothing is emitted)
npm run validate-content   # schema-check the curriculum + 60 questions/generator
npm run coverage     # test coverage report
```

No build step is required to *run* the app, only a static server; the tooling above is
only for development.

## Architecture

The app is split into small native ES modules under `src/`, which the browser loads
directly: `index.html` has a single module script, `src/main.js`, and every other module
arrives through `import` statements with explicit relative paths
(`import M from "../music.js";`). There is no bundler and no transpile step, and the
test suite and Node scripts import the exact same files.

Each module default-exports one API object; callers import it and call through it
(`M.scale(...)`), so the dependency graph is written down in each file's imports rather
than in a hand-kept script order. Modules that exist to register themselves are imported
by their owner: `ui/views/quiz.js` imports every answer mode in `ui/quiz/`, and
`ui/views/explainer.js` imports every explainer page in `ui/explainers/`.

Three things stay outside the import graph: `src/theme-boot.js`, a classic script in
`<head>` that stamps the saved theme before first paint; `src/audio-capture-worklet.js`,
loaded by `audioWorklet.addModule`; and the vendored libraries in `src/vendor/`, injected
with a script tag the first time they are needed. `test/modules.test.js` checks that every
other file under `src/` is reachable from `main.js` and that the `sw.js` precache lists
every file the page can load.

```
index.html ── <script src="src/theme-boot.js">          theme before first paint (classic)
│             <script type="module" src="src/main.js">  the one module entry
│
├── src/main.js                       browser entry: boots the app, registers sw.js
├── src/core/rng.js                   seeded PRNG (deterministic randomness)
├── src/music.js                      theory model: notes, intervals, scales,
│                                     key sigs, triads, transposition, inversion
├── src/core/topics.js                topic list + lookup across both curricula
├── src/core/objectives.js            learning-objective metadata for questions
├── src/core/validate.js              Topic + Question schema contracts
├── src/core/diagnose.js              diagnostic feedback (likely-confusion hints)
├── src/notation.js                   staff placeholders + text description;
│                                     draws them with VexFlow (lazy-loaded)
├── src/staff-editor.js               interactive, keyboard-first music staff
├── src/audio.js                      Web Audio synth (autoplay-safe lifecycle)
├── src/audio-piano.js                sampled piano audio (lazy-loaded)
├── src/audio-input.js                microphone pitch and onset detection
├── src/audio-capture-worklet.js      AudioWorklet that frames mic audio (addModule)
├── src/midi-input.js                 MIDI keyboard input via Web MIDI
├── src/rhythm-grade.js               pure timing analysis for pulse and clap tasks
├── src/sing-grade.js                 pure analysis of a sung phrase
├── src/core/srs.js                   Leitner spaced repetition + response signals
├── src/core/curriculum-manifest.js   written and listening objectives by stage
├── src/core/analytics.js             local-only weak-area analytics
├── src/core/storage.js               versioned persistence + migration + backup
├── src/core/quiz-resume.js           snapshot for resuming an interrupted quiz
├── src/core/persist.js               durable: persist()+IndexedDB+linked file
├── src/core/gives-away.js            whether a worked example would answer a question
├── src/core/gist.js                  optional private GitHub Gist sync
├── src/labs.js                       deterministic music-lab models + evidence
├── src/content/                      written and aural curricula, split by kind
│   ├── helpers.js         Q/QM objective wiring; rng-threaded choice, staff, a11y helpers
│   ├── data/*.js          pure data tables (clef ranges, metres, terms, signs, instruments, chords)
│   ├── build-tasks.js     constructed-answer (interactive staff) task authoring
│   ├── generators/*.js    question generators, one file per strand; *-forms.js ask in exam forms
│   ├── exam-forms.js      which skills also ask which exam question forms
│   ├── curriculum.js      the written topic tree (prose + Q wiring), explainer index + links
│   ├── example-shorthand.js  notes-as-text helpers for writing lesson staves
│   ├── micro-lessons.js   one short teaching point per written objective
│   ├── vocabulary.js      each grade's new terms and signs, in small groups to learn
│   ├── reference.js       Reference tab look-up tables
│   ├── aural/             the aural curriculum (Initial Grade to Grade 8)
│   │   ├── melody-engine.js  seeded, spec-constrained melody generator
│   │   ├── data.js        melody specs, sung-pitch tolerance, clap-back rhythms
│   │   ├── helpers.js     playback routing, mic-task targets, click tracks, choices
│   │   ├── generators/*.js  question generators, one file per aural strand
│   │   ├── listening-notes.js  what each wrong pick would sound like
│   │   └── curriculum.js  the aural topic tree
│   └── index.js           assembles the content tree the rest of the app reads
├── src/core/session.js               session assembly (filter, order, validate)
├── src/core/placement.js             adaptive onboarding placement diagnostic
├── src/core/teach.js                 grade intros: chapters, steps and progress
├── src/core/mock.js                  mock papers: per-grade exam blueprint, seeded papers
├── src/core/practice-days.js         the last fortnight of credited practice days
├── src/core/strands.js               the strands skills are grouped by, and progress in each
├── src/core/state.js                 central state store (DOM-free)
├── src/ui/grade-intro.js             ways into a grade intro (Home, Learn, moving up)
├── src/ui/icons.js                   category glyphs for topic tiles
├── src/ui/components.js              reusable, accessible DOM primitives
├── src/ui/keyboard.js                on-screen piano keyboard
├── src/ui/curriculum-dashboard.js    shared Learn and Aural navigator
├── src/ui/progress-visuals.js        skill bars, secure rings and the practice-day grid
├── src/ui/grade-suggestion.js        "move to Grade N?" prompt (quiz end, Progress)
├── src/ui/lab-visuals.js             responsive diagrams for music-lab results
├── src/ui/lab.js                     shared four-stage lab + optional note
├── src/ui/lesson-example.js          a lesson's stave, caption and Hear it button
├── src/ui/micro-lesson.js            short lesson above the first question on a skill
├── src/ui/router.js                  view routing + focus/announce on change
├── src/ui/views/*.js                 home, learn, teach, aural, quiz, placement, mock,
│                                     explainer, playground, progress, reference, data
├── src/ui/quiz/answer-modes.js       answer-mode registry
├── src/ui/quiz/attempts.js           hints and further tries after a wrong answer
├── src/ui/quiz/question.js           a question's prompt, sound and feedback
├── src/ui/quiz/*.js                  answer modes, one per file: choice, build,
│                                     sung phrase, multi-echo, pulse tap, clap;
│                                     plus shared piano capture and mic takes
├── src/ui/explainers/registry.js     explainer page registry
├── src/ui/explainers/*.js            one page per explainer id
├── src/ui/app/*.js                   header, MIDI, theme, sync, save-warning, environment
├── src/ui/app.js                     orchestrator: wires store + router + header
├── src/theme-boot.js                 stamps the saved theme before first paint (classic)
└── src/vendor/                       VexFlow, WebAudioFont player, piano soundfont
                                      (unmodified; injected on first use)
```

**Responsibilities are kept separate:** theory maths lives only in `music.js`, notation
rendering only in `notation.js`, the audio engine only in `audio.js`, and the curriculum
only in `src/content/`. The quiz engine is content-agnostic - growing `src/content/` grows
the app with no changes elsewhere. The content files import what they need from each other directly: each
default-exports the names it contributes (a data table, a strand's generators, a topic
tree), and only `content/index.js` assembles the content tree the rest of the app reads.
That tree carries the written and aural topic trees as `grades` and `auralGrades`; code
that lists topics or finds one by id uses `core/topics.js` (`list`, `find`, `locate`),
which walks both and gives each topic its grade and session domain.

The practice loop (`ui/views/quiz.js`) is likewise
agnostic about how a question is answered: it asks the answer-mode registry
(`ui/quiz/answer-modes.js`) which mode handles the question, and that mode renders the
answer controls and supplies the mode-specific feedback wording.

Critical data shapes (`SpelledNote`, `Interval`, `KeySig`, `Question`, `Card`) are
documented as JSDoc typedefs in their modules.

### Why native modules and no build?

Every browser the app supports (Safari 15 included) loads ES modules natively, so the
dependency graph can live in each file's `import` lines with nothing to build: what the
browser runs is what the tests import, with no bundle or second copy. The price is that
browsers refuse to load modules from `file://`, so the app has to be opened from the
hosted site or a local server (`npm start`); `index.html` carries a short note in
`<main>` that says so, which boot replaces.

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
| **v3 (current)** | `{ stateVersion:3, savedAt, srs: {objectiveId: Card}, legacyTopicSrs, labNotes, misses, misconceptionLog, streak, bestStreak, daysPracticed, lastDay, practiceDays, totalAnswered, answersToday, settings:{sound,grade,mode,reducedMotion,theme,gradeChosen,sessionLength,midi} }` | per-topic cards move to `legacyTopicSrs` and seed one card per objective (a topic with several objectives shares its evidence between them). New settings default in when state is loaded, so older v3 data needs no separate migration |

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
- **Automated rule sweep** - `test/axe-sweep.dom.test.js` runs axe-core over every
  route, a question of each answer mode, the menus and the explainer modal, for a
  new and a returning learner. A new view or answer mode is swept without a new test.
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
  counts more than self-report. Weak and overdue objectives come first in review, and a
  missed one alternates with new material, so it comes back within days even while a
  grade still has plenty you haven't met.
- **Estimated level** - a constant header badge estimates the highest grade you've
  *demonstrated* (enough of the grade's curriculum objectives confirmed by repeated
  evidence, high enough mastery, all lower grades solid too), computed locally from your
  practice (`analytics.estimatedLevel`). Objectives the app has no questions for count
  as not yet demonstrated, so the badge stops at the highest grade the app can assess
  and shows higher grades as building blocks ("Grade 6 building
  blocks: 3 of 4"). It's an estimate, not an assessment.
- **Lower-grade interleaving** - a higher-grade session always mixes in a diagnostic slice
  of lower-grade questions, so the app can see what you *do* know even when the
  grade-level questions are hard.
- **Grade intros** (Grades 1-8) - everything new at a grade as short chapters: a
  lesson on one skill, then a question to try, with hints. Unscored, saved step by
  step, and open to any grade.
- **Writing, not just choosing** - where two objectives are equally due, a session
  alternates one you answer by writing on the staff with one you answer by choosing,
  so a new learner's theory session at any of Grades 1-5 is at least half
  written answers.
- **A fair turn for every kind of question** - new skills are taken from the strands in
  turn, so terms, signs and score reading start alongside notes and rhythm.
- **Questions on a printed extract** for Grades 1-5 match the music-in-context
  section in size and form: five one-mark parts at Grades 1-3 and ten at Grades 4-5,
  mixing true-or-false statements, sentence completions, single choices and numbers
  to find, on a melody, a passage for a named instrument or (Grade 5) a two-stave
  piano piece.
- **Separate theory and aural practice**: each has its own start button and one adaptive
  session, built from the current grade and those beneath it. Theory never contains a
  listening question, and aural is there from the first day. Only theory results move
  your grade automatically, and it moves up only once every skill in the grade has
  come up.
- **Mock papers** for Grades 1-5, under the Exams tab with the Aural tests, work
  like the online exam instead. Each grade's
  paper follows the exam's blueprint: seven sections in the exam's order and with
  its titles, staff-writing and choice mixed, and a set of one-mark questions on
  one printed extract for music in context. Choice questions on keys, intervals,
  and terms and signs are worth one mark each, so one slip costs little; the other
  questions in the first six sections are worth five. A topic belongs to one
  section, and is shared with the extract only when a section would otherwise have
  too few. No question appears twice, and questions are chosen so that none gives
  away what another asks you to write. The paper is timed to
  the exam's limit (1 hour 30 minutes for Grades 1-3, 2 hours for Grades 4-5)
  with a countdown on every screen, or sat untimed. Move back and forth, change
  any answer, flag questions, and check the overview of answered, blank and
  flagged questions before handing in. Nothing is marked until then. Each
  section is marked as its share of the section's real marks, so the result is
  out of 75 with the exam's bands (Distinction 65-75, Merit 60-64, Pass 50-59,
  Below Pass 0-49); the review shows every answer and explanation and links
  each lost mark to its lesson. A paper is rebuilt from its seed, so a reload
  carries on with its answers, flags and place, and a past paper can be reviewed
  or sat again. Results are kept apart from practice and never change the
  spaced-repetition schedule.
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
- **Progress tab**: estimated level, overall accuracy, tappable weak-area
  shortcuts, and how many skills are secure in each grade and strand.
- **Reference tab**: every fact in look-up form (key signatures, clefs, intervals,
  scales & modes, chord types, cadences, figured bass, time signatures, tuplets, a
  large tempo/dynamics/articulation/expression glossary incl. French & German,
  instruments & transposing) - a grouped menu plus a search box that filters across
  all of it, for finding things directly, not only via practice.
- **Linkable pages**: hash routing (`#reference/keys`, `#explore/harmonic-series`,
  `#learn/g4-key-signatures`) makes individual pages bookmarkable/shareable and the
  back/forward buttons work - with no server-side routing (fine on GitHub Pages).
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
- an axe-core rule sweep of every view, answer mode and menu state (not colour
  contrast, which needs a real browser)

## Roadmap

- Operationalise the Grade 6-8 open-ended topics with guided, checkable steps
  (figured-bass realisation, melody continuation, harmonisation) rather than free text.
- Notation for the Grade 6-7 harmony questions that are asked in words only: Grade 6
  figured-bass symbols, dominant 7th positions named from a figure, and modulation;
  Grade 7 suspension figures and the quality and figuring of secondary 7ths. The other
  Grade 6-8 chord questions already draw the chord on a stave, including diminished
  7ths, Neapolitan and augmented 6ths and secondary dominants, apart from forms that
  ask you to pick a chord's spelling.
- Audio-first ear-training drills (interval/chord recognition by sound alone).
- Richer analytics view (progress over time per grade).

## License

GPL-3.0-or-later - see `LICENSE`. Vendored component provenance and licence
details are in `THIRD_PARTY_NOTICES.md`.
