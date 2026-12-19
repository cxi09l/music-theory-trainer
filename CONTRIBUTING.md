# Contributing

Thanks for helping improve the trainer. This is a no-build static site with a
real test suite; the bar is "musically correct, accessible, and covered by a
test".

## Setup

```bash
npm install
npm run check     # lint + content validation + tests (what CI runs)
```

Run the app with no build at all: open `index.html` in a browser, or serve the
folder. There is no bundler and no transpile step - the browser loads the source
files in `src/` directly as classic scripts.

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
- **No backend, no heavy dependencies.** Everything runs locally and offline.
  The exceptions are vendored, unmodified, in `src/vendor/`: the piano sound
  engine, and VexFlow for staff notation, which loads only when a staff is first
  drawn. Each is listed with its licence in `THIRD_PARTY_NOTICES.md`.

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

The content files share pieces through the internal `MTT.contentParts`
namespace. Each file reads what it uses from the buckets of files loaded before
it (`const { pick, choices } = P.helpers;`) and adds the names other files need
to its own bucket (`P.generators` for a generator), so a generator used by the
curriculum goes in its file's `api` list. A new content file goes into
`index.html`, `scripts/app-modules.mjs` and the `sw.js` precache, after the
files it reads from; `test/load-order.test.js` checks the three agree.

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

A generator returns a **Question**:

```js
{
  prompt: "What is ...?",            // HTML; may embed a staff via staffBlock(spec)
  choices: ["a", "b", "c", "d"],     // 2+ unique, non-empty strings, including the answer
  answer: "b",                       // must be one of choices
  explanation: "Because ...",        // optional, instructional
  audio: () => MTT.audio.sequence(notes), // optional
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
the *likely confusion* behind a wrong answer - add it where it applies. The `Q`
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
else. Read a grade's pool from it (`MTT.curriculum.WRITTEN_SCOPE[3].minorKeys`,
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

## Pull requests

- `npm run check` must pass (CI runs the same).
- Keep PRs focused and the change complete.
- Match the surrounding code style; comments explain *why*, not *what*.
