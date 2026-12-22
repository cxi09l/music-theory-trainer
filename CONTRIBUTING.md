# Contributing

Thanks for helping improve the trainer. This is a no-build static site with a
real test suite; the bar is "musically correct, accessible, and covered by a
test".

## Setup

```bash
npm install
npm run check     # lint + type check + content validation + tests (what CI runs)
```

Run the app with no build at all: `npm start` serves the folder at
http://127.0.0.1:8000/ (any static server works too). There is no bundler and no
transpile step - the browser loads the ES modules in `src/` directly. Opening
`index.html` from disk does not work, because browsers refuse to load modules
over `file://`.

## Ground rules

- **Be musically correct.** Correctness is the project's whole point. Build on
  the primitives in `src/music.js` rather than re-deriving pitch maths, and add a
  test for anything subtle (enharmonics, augmented/diminished intervals, minor
  forms, key signatures with many accidentals).
- **Write content in your own words.** All "why"/"what" text and explanations
  must be original prose. Do **not** copy wording from any exam board's syllabus
  or published materials. The curriculum is deliberately board-neutral - describe
  what a learner must be able to *do*, in your own phrasing.
- **Keep it deterministic.** Generators must take the seeded `rng` and use it for
  every random choice (see below). No `Math.random()` / `Date.now()` in content
  or core logic - that's what makes sessions reproducible and testable.
- **Keep it accessible.** Any prompt that includes notation must also set
  `a11yText` (a plain-text alternative). New interactive controls must be real
  `<button>`/`<select>` elements (or carry proper roles + keyboard handlers).
  Headings step down one level at a time: a card title directly under a view's
  `<h1>` is an `<h2 class="card-title">`, which keeps the smaller card size. The
  axe sweep in `test/axe-sweep.dom.test.js` fails on a skipped level.
- **No backend, no heavy dependencies.** Everything runs locally and offline.
  The exceptions are vendored, unmodified, in `src/vendor/`: the piano sound
  engine, and VexFlow for staff notation, which loads only when a staff is first
  drawn. Each is listed with its licence in `THIRD_PARTY_NOTICES.md`.

## Adding a file

Every file under `src/` (apart from `theme-boot.js`, the audio worklet and
`src/vendor/`) is an ES module:

- Import what it uses with a relative path that includes the extension
  (`import M from "../music.js";`), and call through the imported object
  (`M.scale(...)`) rather than destructuring another module's API, so tests can
  stand in for one of its members.
- Default-export the module's API as one object (`export default api;`).
- Import the new file from the module that uses it. A file nothing imports is
  never loaded; `test/modules.test.js` fails if a file under `src/` is not
  reachable from `src/main.js`.
- Add it to the `SHELL` list in `sw.js` so it works offline; the same test fails
  until it is there.
- Shipped code runs untranspiled on Safari 15, so `npm run lint` rejects newer
  syntax such as top-level `await` and regex lookbehind.

Tests reach modules through `globalThis.MTT`, a test-only aggregate built by
`test/setup.js` from `test/mtt-core.js` and `test/mtt-ui.js`. If a test needs the
new module by name, add it there.

## Adding a practice topic

Written topics live in `src/content/curriculum.js`; their question generators
live in `src/content/generators/<strand>.js` (one file per strand, matching the
strand of the objective), and pure data tables in `src/content/data/`. Aural
topics follow the same layout under `src/content/aural/`: the topic tree in
`curriculum.js`, generators in `generators/<strand>.js` (`rhythm`, `pitch`,
`harmony`, `features` for the `aural-*` strands), and shared tables and helpers
in `data.js` and `helpers.js`. The engine
(`session`, `srs`, the UI) is content-agnostic: add a topic with a `questions`
generator and it is automatically picked up into daily practice for its grade
and below.

Content files import what they use from each other directly. Each one
default-exports the names it contributes as its `api` object, and a file that
uses them imports that object and destructures it
(`import helpers from "../helpers.js";` then `const { pick, choices } = helpers;`).
So a generator the curriculum uses goes in its file's `api` list, and
`curriculum.js` imports that generator file. A new content file is imported by
the file that uses it (see "Adding a file").

```js
{
  id: "g5-my-topic",                 // unique, kebab-case, grade-prefixed
  title: "My topic",
  why:  "One sentence on why this matters.",   // the hook
  what: "<p>The concise lesson (HTML).</p>",   // the teaching
  questions: Q(
    "strand.objective.operation.g5", "Objective title", "strand",
    "recognise", 5, (rng) => myGenerator(rng),
  ),                                           // or null for a non-drillable topic
}
```

The staves a lesson shows live in `src/content/lesson-examples.js`, keyed by
topic id: `example(caption, spec)` draws a stave and plays it, and a third
argument of `null` makes it silent. Put a rule the stave shows in its caption
rather than in `what`. Every drillable written topic needs at least one, apart
from the terms and instruments lists; `test/lesson-examples.test.js` checks this.

Every written objective also needs a point in `src/content/micro-lessons.js`,
under its topic id: at most 45 words giving the rule or method its questions
need, then the example that shows it, if any. A number picks one of the topic's
own examples. The learner sees it above their first question on that objective.

A generator returns a **Question**:

```js
{
  prompt: "What is ...?",            // HTML; may embed a staff via staffBlock(spec)
  choices: ["a", "b", "c", "d"],     // 2+ unique, non-empty strings, including the answer
  answer: "b",                       // must be one of choices
  explanation: "Because ...",        // optional, instructional
  audio: () => audio.sequence(notes),   // optional; import audio from "../../audio.js"
  a11yText: "Plain text ...",        // REQUIRED when the prompt embeds notation
  meta: {
    objectiveId: "intervals.quality.identify.g5",
    taskKind: "calculate",
    strand: "intervals",
    difficulty: 5,
    type: "interval", number: 6, quality: "major",
  },
}
```

Helpers in `src/content/helpers.js` (`choices(rng, correct, distractors)`,
`pick(rng, arr)`, `staffBlock(spec)`) keep generators short. `meta.type` (one of
`interval`, `keysig`, `inversion`, `chordQuality`) lets `core/diagnose.js` explain
the *likely confusion* behind a wrong answer - add it where it applies.
`meta.about` lists what the question tests (a term, a sign, a key) and
`meta.shows` anything else its music gives away, so that a mock paper neither
tests one thing twice nor prints what a staff question asks for. Set them when
differently worded questions could test the same thing. The `Q`
wrapper supplies the required objective ID, task kind, strand, and difficulty.

For written theory, also update `src/core/curriculum-manifest.js`. The
manifest records the stage, strand, required task forms, prerequisites,
implementation status, the specification points it covers, and review date.
Link each implemented task form to its `Q` objective ID. `SPECIFICATION` lists
every numbered item of the written-theory specification as neutral point names,
and each objective cites its points as `"stage.item/point"`; the tests fail if a
point is cited by no objective. Keep source descriptions neutral and original;
the manifest must not reproduce a publisher's syllabus wording.

What a written topic may draw on at each grade (the major and minor keys, time
signatures and clefs) lives in `WRITTEN_SCOPE` in the same file, and nowhere
else. Read a grade's pool from it (import `curriculum` from
`src/core/curriculum-manifest.js`, then `curriculum.WRITTEN_SCOPE[3].minorKeys`,
or `.added.minorKeys` for only the keys new at that grade) rather than writing
the list out. A topic that deliberately drills less than its grade's scope, or
in a different order, keeps its own named pool next to its use. Generators draw
by index with a seeded rng, so a list's order is part of its behaviour.
`test/curriculum-alignment.test.js` samples every written generator and fails
if a question's key, metre or clef (from its meta, its prompt or its staff) is
outside its grade's scope.

For aural topics, add the objective to `LISTENING` in the same file with the
parameters the practical specification fixes (phrase count, note count, range,
metres, permitted answers or chords). `test/curriculum-alignment.test.js`
samples each generator and holds it to those parameters.

Non-drillable, open-ended topics (composition, harmonisation) should set
`questions: null` and `tags: ["comingNext"]`; the UI shows a clear "coming next"
note instead of a broken practice button.

## Adding an answer mode

An answer mode is a file in `src/ui/quiz/` that imports the registry
(`import answerModes from "./answer-modes.js";`), registers its mode object with
`answerModes.register({ id, rank, claims, ... })` (the fields are documented at
the top of `answer-modes.js`) and default-exports the registered mode. Modes for
sung or played answers wrap their definition in `performedMode(def)` from
`performed.js`. Nothing imports a mode for its exports, so add a side-effect
import to `src/ui/views/quiz.js` (`import "../quiz/my-mode.js";`) next to the
others. Modes are asked in ascending `rank`, and modes with equal rank in the
order `quiz.js` imports them, so put the import where that order is right.

## Adding an explainer page

An explainer page is a file in `src/ui/explainers/` that defines
`build(host, env)`, registers it under its explainer id with
`explainers.register("my-id", build)` (importing `explainers` from
`./registry.js`), and default-exports `{ build }`. Add a side-effect import to
`src/ui/views/explainer.js` (`import "../explainers/my-id.js";`) next to the
others, and list the explainer in the `explainers` index in
`src/content/curriculum.js` so it appears in the Explainers grid.

## Testing your topic

Content is validated automatically:

```bash
npm run validate-content   # 60 generated questions per generator + schema checks
npm test                   # full suite
npm test -- test/grade-coverage.test.js # curriculum objective and task-form audit
```

`test/generators.test.js` already checks every generator produces 60 valid,
deterministic questions, and `test/properties.test.js` checks each objective from
arbitrary seeds, so a new generator is covered the moment it's added. Add
focused unit tests for any new music theory in `test/music.test.js`.

A separate CI job checks `src/music.js` against
[music21](https://github.com/cuthbertLab/music21), an independent Python
implementation, whenever `src/music.js` changes: intervals, inversions, key
signatures, scales, diatonic triads and transpositions. To run it locally
(Python 3.10 or later):

```bash
pip install -r scripts/requirements-crosscheck.txt
node scripts/dump-theory.mjs theory.json
python scripts/crosscheck_music21.py theory.json
```

music21 is only a test-time oracle and never ships with the app.

The real-music excerpts that aural questions play are generated by the
scripts in `scripts/excerpts/`. Its README records the sources, the licence
and attribution rules, how Mutopia's LilyPond sources are read, and the
steps to rebuild the data.

## Browser tests

The Vitest suite runs in Node and jsdom, which have no Web Audio, microphone,
layout or service worker. `e2e/` holds Playwright tests that run the served app
in headless Chromium, so the real sampled piano, audio scheduling,
microphone worklet, VexFlow layout and offline cache are exercised. CI runs them
in their own job.

```bash
npx playwright install chromium   # once
npm run test:e2e
```

Audio is real and only recorded: `window.__e2e.audio` reports how many sources
were started and how many are still sounding or scheduled to. The microphone
and Web MIDI are replaced at the API boundary (`e2e/boundary.js`), because CI
has neither: `__e2e.mic.sing(hz)` and `__e2e.mic.silence()` drive the stream
`getUserMedia` returns, `__e2e.mic.mode` makes it fail as a denied or missing
microphone does, and `__e2e.midi.press(note)` plays the one MIDI input. GitHub
calls are answered by `page.route`, never sent. No browser permission is
granted; the only launch flag lets sound start before a click.

## Pull requests

- `npm run check` and `npm run test:e2e` must pass (CI runs both).
- Keep PRs focused and the change complete.
- Match the surrounding code style; comments explain *why*, not *what*.
