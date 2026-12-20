/* ui/views/aural-test.js - a grade's aural tests sat as a practical exam
 * gives them.
 *
 * The landing page sets the tests apart from Aural practice, picks the grade,
 * lists that grade's tests and lists past results. A sitting shows the tests
 * from content/aural/exam.js one part at a time, in order and with no way
 * back, as an examiner gives them. Each part's music plays only as often as
 * the specification allows; a further hearing or attempt, where it allows
 * one, is asked for and counted. Sung, clapped and tapped answers are taken
 * once without showing how they went, and nothing is marked until the end.
 * The result (core/aural-test.js) is stored with store.recordAuralTest and
 * reviewed part by part.
 *
 * How often each part's music plays is said once, from the part's `plays`,
 * `together` and `again`, in the same words on the landing page and in the
 * test, and the count of playings left follows from the same fields. Where
 * the answer mode plays the music and then listens, its playings all come
 * when the answer is started, so there is one way to begin listening.
 * Starting checks the microphone, and a mode under exam conditions opens it
 * before playing, so a microphone that fails spends no playing; without one,
 * sung and clapped answers are reported by the learner. Moving on from a part
 * with a question unanswered asks first.
 *
 * The sitting is saved under its own resume key after every answer and before
 * every hearing, so a reload carries on with the hearings already spent.
 *
 * Routed as `#aural-test`; `{ resume: true }` carries on the saved sitting and
 * `{ review: i }` opens past result i (newest first).
 *
 * Default export: the module's API object.
 */
import auralTest from "../../core/aural-test.js";
import audioInput from "../../audio-input.js";
import modes from "../quiz/answer-modes.js";
import takes from "../quiz/takes.js";
import leadIn from "../quiz/lead-in.js";
import "../quiz/mic-sequence.js";
import "../quiz/multi-echo.js";
import "../quiz/clap.js";
import "../quiz/pulse-tap.js";
import "../quiz/describe.js";
import describe from "../../content/aural/describe.js";

const { AGAIN } = auralTest;
// The pause between playings that run on from each other.
const REPEAT_GAP_MS = 900;

const isValidSitting = (s, exam) => !!(s && Number.isFinite(s.seed) && Number.isInteger(s.grade) && exam.TESTS[s.grade]
  && Number.isFinite(s.startedAt) && Number.isInteger(s.at) && s.at >= 0
  && Array.isArray(s.responses) && Array.isArray(s.chances));

function screensOf(tests) {
  const out = [];
  tests.forEach((t, ti) => t.parts.forEach((p, pi) => out.push({ ti, pi, test: t, part: p })));
  return out;
}

// Phrases in a set of echoes, each played on its own; one for any other part.
const phrasesOf = (part) => Math.max(1, ...part.items.map((q) => (q.micTask && q.micTask.phrases ? q.micTask.phrases.length : 1)));
const times = (n) => ({ 1: "once", 2: "twice" })[n] || `${n} times`;

// How often a part's music plays and the further chance it allows, in a few
// words.
function playsText(part) {
  if (part.plays === 0) return "about the music just heard";
  const again = { [AGAIN.REPLAY]: "one more hearing if needed", [AGAIN.ATTEMPT]: "played again for a second attempt if needed" }[part.again];
  return [`${phrasesOf(part) > 1 ? "each phrase " : ""}played ${times(part.plays)}`, again].filter(Boolean).join(", ");
}
const rulesText = (part) => [playsText(part), part.prepare ? "time to prepare" : ""].filter(Boolean).join(", ");
const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1) + ".";

const MIC_PROBLEM = {
  blocked: "The browser has blocked the microphone for this site.",
  missing: "No microphone was found.",
  other: "The microphone could not be opened.",
};

const performedItem = (q) => !!q.micTask;
// Modes that play the music themselves while the answer is taken.
const playsItself = (q) => !!q.micTask && (q.micTask.type === "pulse" || q.micTask.type === "multiEcho");
// Modes that play the music and then listen, so the last hearing comes with
// the answer.
const listensAfter = (q) => !!q.micTask && Number.isFinite(q.micTask.autoPlayAndRespondMs);

function render(main, ctx, arg) {
  const C = ctx.C;
  const exam = ctx.content.auralExam;
  const slot = ctx.auralTestResume;
  let teardown = null;
  const stop = () => { if (teardown) { teardown(); teardown = null; } };

  const saved = arg && arg.resume ? savedSitting(ctx) : null;
  const past = arg && Number.isInteger(arg.review) ? ctx.store.get().auralTests[arg.review] : null;
  if (saved) sit(saved);
  else if (past) review(past);
  else landing();
  return stop;

  function show(view) {
    stop();
    C.clear(main);
    main.appendChild(view);
    const h = view.querySelector("h1");
    if (h) C.focus(h);
  }

  // --- Landing -------------------------------------------------------------

  function landing() {
    const grades = exam.grades();
    const wanted = ctx.store.settings().grade;
    let grade = grades.includes(wanted) ? wanted : grades[grades.length - 1];

    const view = C.el(`
      <div class="view aural-test-view">
        <header class="page-heading">
          <p class="eyebrow">Exam practice</p>
          <h1 tabindex="-1">Aural tests</h1>
          <p>A grade's aural tests in the order and form a practical exam gives them, marked at the end.</p>
        </header>
        <div class="mock-compare">
          <div class="card"><h2 class="card-title">Aural practice</h2><ul>
            <li>One skill at a time, as often as you like.</li>
            <li>Replay the music and retry as much as you want.</li>
            <li>Each answer is marked and explained straight away, and shapes what comes up next.</li>
          </ul></div>
          <div class="card mock-compare-mock"><h2 class="card-title">Aural tests</h2><ul>
            <li>Every test for the grade, in order, with no going back.</li>
            <li>The music plays only as often as the exam allows. A further hearing or attempt, where the exam allows one, is yours to ask for and is noted.</li>
            <li>Singing and clapping are taken once, without showing how they went.</li>
            <li>An estimated mark out of ${auralTest.TOTAL_MARKS} at the end, with the exam's result bands.</li>
            <li>The result is kept on its own and never changes your Aural practice.</li>
          </ul></div>
        </div>
        <div id="aural-test-resume"></div>
        <div class="card start-card mock-start">
          <p class="muted mock-label">Grade</p>
          <div class="grade-picker mock-grades" role="group" aria-label="Grade of the tests"></div>
          <div class="aural-test-rules"></div>
          <p class="muted aural-test-mic"></p>
          <div class="start-action"></div>
        </div>
        <div id="aural-test-history"></div>
      </div>`);

    view.prepend(C.button("← Exams", () => ctx.router.navigate("exams"), { className: "ghost back-link", ariaLabel: "Back to Exams" }));
    const gradeRow = view.querySelector(".mock-grades");
    const rules = view.querySelector(".aural-test-rules");
    grades.forEach((g) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "grade-pick";
      b.dataset.value = String(g);
      b.textContent = g === 0 ? "Initial" : String(g);
      b.setAttribute("aria-label", C.gradeLabel(g));
      b.addEventListener("click", () => { grade = g; paint(); });
      gradeRow.appendChild(b);
    });
    function paint() {
      gradeRow.querySelectorAll("button").forEach((b) => {
        const on = Number(b.dataset.value) === grade;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
      });
      const { tests } = exam.build(grade, 1);
      rules.innerHTML = `<p class="muted">${C.gradeLabel(grade)}: ${tests.length} tests.</p><ol class="aural-test-list">`
        + tests.map((t) => `<li><b>Test ${t.id}: ${t.title}.</b> `
          + t.parts.map((p) => `${p.task} (${rulesText(p)})`).join("; ") + ".</li>").join("") + "</ol>";
    }
    paint();
    // The microphone is tried before anything plays, while the learner can
    // still put it right or choose to go without it.
    const micNote = view.querySelector(".aural-test-mic");
    const startRow = view.querySelector(".start-action");
    micNote.textContent = audioInput.isAvailable()
      ? "Singing and clapping use the microphone, which is checked before the tests start. From Grade 4, test A can be played back on the piano instead of sung. Otherwise, without a microphone, you report how each went yourself."
      : "This browser gives no access to a microphone. From Grade 4, test A can be played back on the piano instead of sung; otherwise you report how your singing and clapping went yourself.";
    const begin = (mic) => { slot.clear(ctx.resumeStore); start(grade, ctx.seed, mic); };
    const startBtn = C.button("Start the tests", async () => {
      if (!audioInput.isAvailable()) { begin(false); return; }
      startBtn.disabled = true;
      micNote.textContent = "Checking the microphone…";
      const err = await audioInput.probe();
      if (!startBtn.isConnected) return;
      if (!err) { begin(true); return; }
      startBtn.disabled = false;
      startBtn.textContent = "Check again and start";
      micNote.textContent = `${MIC_PROBLEM[takes.micErrorKind(err)]} Put it right and check again, or start without it and report how your singing and clapping went yourself.`;
      if (!startRow.querySelector(".aural-test-nomic")) {
        startRow.appendChild(C.button("Start without the microphone", () => begin(false), { className: "ghost aural-test-nomic" }));
      }
    });
    startRow.appendChild(startBtn);

    const sitting = savedSitting(ctx);
    if (sitting) view.querySelector("#aural-test-resume").appendChild(resumePanel(ctx, sitting, () => sit(sitting)));

    const records = ctx.store.get().auralTests;
    if (records.length) {
      const card = C.el(`<div class="card"><h2 class="card-title">Past results</h2><div class="breakdown"></div></div>`);
      const list = card.querySelector(".breakdown");
      records.forEach((rec, i) => {
        const when = rec.finishedAt ? new Date(rec.finishedAt).toLocaleDateString() : "";
        const row = C.el(`<div class="breakdown-row mock-past">`
          + `<span class="breakdown-title">${C.gradeLabel(rec.grade)} · ${rec.band}${when ? " · " + C.escapeHtml(when) : ""}</span>`
          + `<span class="breakdown-score">${rec.mark}/${auralTest.TOTAL_MARKS}</span></div>`);
        const actions = C.el(`<span class="mock-past-actions"></span>`);
        actions.appendChild(C.button("Review", () => review(rec), { className: "ghost", ariaLabel: `Review ${C.gradeLabel(rec.grade)} result ${i + 1}` }));
        row.appendChild(actions);
        list.appendChild(row);
      });
      view.querySelector("#aural-test-history").appendChild(card);
    }
    show(view);
  }

  // --- Sitting -------------------------------------------------------------

  function start(grade, seed, mic) {
    const built = exam.build(grade, seed);
    sit({ seed: built.seed, corpus: ctx.excerpts.version(), grade, mic, startedAt: ctx.now(), at: 0, responses: [], chances: [] }, built.tests);
  }

  function sit(sitting, built) {
    const tests = built || exam.build(sitting.grade, sitting.seed).tests;
    const screens = screensOf(tests);
    if (sitting.at > screens.length) { slot.clear(ctx.resumeStore); landing(); return; }
    const responses = tests.map((t, ti) => t.parts.map((p, pi) => p.items.map((q, ii) => {
      const r = sitting.responses[ti] && sitting.responses[ti][pi] && sitting.responses[ti][pi][ii];
      if (!r || !Number.isFinite(r.credit)) return null;
      const kept = { given: String(r.given == null ? "" : r.given), credit: r.credit, self: !!r.self };
      return r.picks && typeof r.picks === "object" ? Object.assign(kept, { picks: r.picks }) : kept;
    })));
    const chances = tests.map((t, ti) => t.parts.map((p, pi) => {
      const c = sitting.chances[ti] && sitting.chances[ti][pi];
      return { plays: c && Number.isInteger(c.plays) ? c.plays : 0, again: !!(c && c.again) };
    }));
    let at = sitting.at;
    let leave = null;
    let micProblem = "";
    const micOn = () => !takes.micOff({ noMic: sitting.mic === false });

    stop();
    teardown = () => { if (leave) { leave(); leave = null; } };

    function save() {
      slot.save(Object.assign({}, sitting, { savedAt: ctx.now(), at, responses, chances }), ctx.resumeStore);
    }

    // A microphone that fails during the sitting is set aside for the rest
    // of it, and the part shown again without it.
    function micFailed(err) {
      sitting.mic = false;
      micProblem = MIC_PROBLEM[takes.micErrorKind(err)];
      save();
      paint();
    }

    function finish() {
      stop();
      if (ctx.audio && ctx.audio.cancel) ctx.audio.cancel();
      slot.clear(ctx.resumeStore);
      const rec = auralTest.record(Object.assign({}, sitting, { finishedAt: ctx.now() }), tests, responses, chances);
      review(ctx.store.recordAuralTest(rec) || rec, true);
    }

    function next() {
      at += 1;
      save();
      if (at >= screens.length) finish(); else paint();
    }

    function paint() {
      if (leave) { leave(); leave = null; }
      if (ctx.audio && ctx.audio.cancel) ctx.audio.cancel();
      const shown = partScreen(screens[at]);
      leave = shown.cleanup;
      C.clear(main);
      main.appendChild(shown.view);
      C.focus(shown.view.querySelector("h1"));
    }

    function partScreen({ ti, pi, test, part }) {
      const used = chances[ti][pi];
      // How many of the part's playings one hearing sounds.
      const each = part.together ? part.plays : 1;
      const allowed = () => part.plays * phrasesOf(part) + (used.again ? each : 0);
      const left = () => Math.max(0, allowed() - used.plays);
      const stops = [];
      const view = C.el(`<div class="view mock-sitting aural-test-sitting"></div>`);
      const where = `Test ${test.id}${test.parts.length > 1 ? `, part ${pi + 1} of ${test.parts.length}` : ""}`;
      view.appendChild(C.el(`<div class="mock-bar"><span class="mock-where"><b>${C.gradeLabel(sitting.grade)} aural</b> · ${where}</span>`
        + `<span class="muted">${at + 1} of ${screens.length}</span></div>`));
      view.appendChild(C.el(`<header class="page-heading"><p class="eyebrow">Test ${test.id}: ${test.title}</p>`
        + `<h1 tabindex="-1">${part.task}</h1></header>`));
      if (micProblem && part.items.some(performedItem)) {
        view.appendChild(C.el(`<p class="why-box aural-test-nomic-note" role="note">${micProblem} Report how each sung or clapped answer went yourself.</p>`));
      }
      if (part.features) {
        view.appendChild(C.el(`<p class="why-box aural-test-features" role="note">The questions will be about `
          + `<b>${part.features.map((f) => exam.FEATURE_NAMES[f].toLowerCase()).join("</b> and then <b>")}</b>.</p>`));
      }
      if (part.prepare) {
        view.appendChild(C.el(`<p class="why-box" role="note">Take a moment to look the music over, and try it aloud if you like, before you sing it for the examiner.</p>`));
      }

      // Every playing of the part's music goes through here, so it is
      // counted and saved before it sounds: `hearings` hearings of `play`,
      // one after another `gapMs` apart. The lead comes before the first,
      // and { leadMs } tells a mode that listens afterwards how long to wait
      // beyond one hearing.
      function hear(play, hearings = 1, gapMs = 0) {
        const n = Math.min(hearings, Math.floor(left() / each));
        if (n <= 0) return null;
        const first = used.plays === 0;
        used.plays += n * each;
        save();
        paintHearings();
        const leadMs = first && part.lead && lead ? leadIn.play(ctx.audio, lead) : 0;
        for (let k = 0; k < n; k++) {
          const delay = leadMs + k * gapMs;
          if (delay) ctx.audio.after(play, delay); else play();
        }
        return { leadMs: leadMs + (n - 1) * gapMs };
      }
      const lead = part.items.map((q) => q.lead).find(Boolean);
      const audioOf = (q) => (q.micTask ? q.audio : part.audio);
      // With the microphone, a mode that plays and then listens is the one
      // way to hear its part's music.
      const answerPlays = micOn() && part.items.some(listensAfter);

      const playsEl = C.el(`<p class="aural-test-plays">${sentence(part.plays === 0 ? `This question is ${playsText(part)}` : playsText(part))}</p>`);
      view.appendChild(playsEl);
      const hearingsEl = C.el(`<p class="aural-test-hearings muted" aria-live="polite"></p>`);
      const playBtn = C.button("▶ Play", () => {
        const play = audioOf(part.items[0]);
        if (play) hear(() => play());
      });
      const againBtn = part.again === AGAIN.REPLAY ? C.button("Ask to hear it again", () => {
        used.again = true;
        save();
        paintHearings();
        C.announce("One more hearing allowed.");
      }, { className: "ghost" }) : null;
      function paintHearings() {
        const n = left();
        if (answerPlays) hearingsEl.textContent = n ? "The music plays when you start your answer, then your answer is taken." : "No playings left.";
        else hearingsEl.textContent = n ? `${n} ${n === 1 ? "playing" : "playings"} left.` : "No playings left.";
        playBtn.disabled = n < each;
        if (againBtn) againBtn.hidden = used.again || n > 0;
      }
      const offerPlay = part.plays > 0 && !answerPlays && !part.items.some(playsItself) && part.items.some(audioOf);
      if (offerPlay) {
        const row = C.el(`<div class="button-row aural-test-play"></div>`);
        row.appendChild(playBtn);
        if (againBtn) row.appendChild(againBtn);
        row.appendChild(hearingsEl);
        view.appendChild(row);
      } else if (answerPlays) {
        view.appendChild(hearingsEl);
      }

      part.items.forEach((q, ii) => {
        let area = choiceArea;
        if (performedItem(q)) area = performedArea;
        else if (q.describe) area = describeArea;
        view.appendChild(area(q, ii));
      });

      function respond(ii, r) {
        responses[ti][pi][ii] = r;
        save();
      }

      function choiceArea(q, ii) {
        const box = C.el(`<div class="aural-test-item"></div>`);
        const prompt = C.el(`<div class="quiz-prompt"></div>`);
        prompt.innerHTML = q.prompt;
        box.appendChild(prompt);
        const current = responses[ti][pi][ii];
        const buttons = modes.choiceButtons(box, C, q.choices, (choice, b) => select(b));
        const mark = (picked) => buttons.forEach((b) => {
          b.classList.toggle("selected", b === picked);
          b.setAttribute("aria-pressed", String(b === picked));
        });
        function select(b) {
          mark(b);
          respond(ii, auralTest.chose(q, b._choice));
        }
        buttons.forEach((b) => b.classList.add("mock-choice"));
        mark(buttons.find((b) => current && b._choice === current.given) || null);
        if (part.items.length === 1) stops.push(modes.numberKeys(buttons, select));
        return box;
      }

      // Nothing is marked until the end, so each change is kept as it reads.
      function describeArea(q, ii) {
        const box = C.el(`<div class="aural-test-item"></div>`);
        const prompt = C.el(`<div class="quiz-prompt"></div>`);
        prompt.innerHTML = q.prompt;
        box.appendChild(prompt);
        const current = responses[ti][pi][ii];
        const stopMode = modes.forQuestion(q).render(box, q, C, ctx, (picks) => {
          const marked = describe.mark(q.describe, picks);
          respond(ii, auralTest.described(marked, describe.summary(marked), picks));
        }, null,
          { quiet: true, saved: current && current.picks });
        stops.push(stopMode);
        return box;
      }

      // The microphone panel, with a self-report under it for when the
      // microphone cannot take the answer.
      function performedArea(q, ii) {
        const box = C.el(`<div class="aural-test-item"></div>`);
        const prompt = C.el(`<div class="quiz-prompt"></div>`);
        prompt.innerHTML = q.prompt;
        box.appendChild(prompt);
        const host = C.el(`<div></div>`);
        box.appendChild(host);
        const status = C.el(`<p class="muted aural-test-taken" aria-live="polite"></p>`);
        box.appendChild(status);
        const self = C.el(`<details class="aural-test-self"><summary>Report how it went yourself</summary></details>`);
        self.open = !micOn();
        modes.choiceButtons(self, C, q.choices, (choice) => {
          respond(ii, auralTest.selfReported(q, choice));
          taken();
        });
        box.appendChild(self);

        let stopMode = null;
        function mount() {
          if (stopMode) stopMode();
          C.clear(host);
          stopMode = modes.forQuestion(q).render(host, limited(q), C, ctx, (detected, detail, quality) => {
            respond(ii, auralTest.performed(q, detected, detail, quality));
            taken();
          }, null, {
            quiet: true,
            noMic: !micOn(),
            onMicError: micFailed,
            onProgress: (detected, detail, quality) => respond(ii, auralTest.performed(q, detected, detail, quality)),
          });
        }
        function taken() {
          status.textContent = "Answer recorded.";
          self.hidden = true;
          if (part.again === AGAIN.ATTEMPT && !used.again) {
            const ask = C.button("Ask for a second attempt", () => {
              used.again = true;
              save();
              ask.remove();
              status.textContent = "";
              self.hidden = false;
              paintHearings();
              mount();
            }, { className: "ghost aural-test-again" });
            status.appendChild(document.createTextNode(" "));
            status.appendChild(ask);
          }
        }
        if (responses[ti][pi][ii]) {
          host.appendChild(C.el(`<p class="muted">Your answer here is recorded.</p>`));
          taken();
        } else mount();
        stops.push(() => { if (stopMode) stopMode(); });
        return box;
      }

      // The question as its answer mode sees it, with its music played
      // through hear(): a mode that listens afterwards gets every playing
      // left, one after another.
      function limited(q) {
        const out = Object.assign({}, q);
        if (q.audio) {
          out.audio = listensAfter(q)
            ? () => hear(() => q.audio(), Infinity, q.micTask.autoPlayAndRespondMs + REPEAT_GAP_MS)
            : () => hear(() => q.audio());
        }
        if (q.micTask && q.micTask.phrases) {
          out.micTask = Object.assign({}, q.micTask, {
            phrases: q.micTask.phrases.map((ph) => Object.assign({}, ph, { audioFn: () => hear(() => ph.audioFn()) })),
          });
        }
        return out;
      }

      paintHearings();
      const nav = C.el(`<div class="button-row mock-nav"></div>`);
      const last = at === screens.length - 1;
      const unanswered = () => part.items.some((q, ii) => !responses[ti][pi][ii]);
      function navigation() {
        C.clear(nav);
        nav.appendChild(C.button(last ? "Finish the tests" : "Next →", () => (unanswered() ? confirmLeave() : next()), { className: "mock-next" }));
      }
      // There is no way back, so leaving a question unanswered is asked first.
      function confirmLeave() {
        C.clear(nav);
        const text = "There is no going back, and an unanswered question scores nothing.";
        const ask = C.el(`<p class="mock-confirm" tabindex="-1"><b>${last ? "Finish" : "Move on"} without answering?</b> ${text}</p>`);
        nav.appendChild(ask);
        nav.appendChild(C.button(last ? "Yes, finish" : "Yes, move on", next));
        nav.appendChild(C.button("Stay", () => { navigation(); C.focus(nav.querySelector("button")); }, { className: "ghost" }));
        C.focus(ask);
        C.announce(`${last ? "Finish" : "Move on"} without answering? ${text}`);
      }
      navigation();
      view.appendChild(nav);
      return { view, cleanup: () => stops.forEach((f) => { try { f(); } catch { /* ok */ } }) };
    }

    if (at >= screens.length) { finish(); return; }
    save();
    paint();
  }

  // --- Review --------------------------------------------------------------

  function review(rec, justFinished) {
    const band = auralTest.bandOf(rec.mark);
    const view = C.el(`<div class="view mock-review"></div>`);
    const bands = `<p class="mock-bands">${auralTest.BANDS.map((b) => {
      const text = `${b.name} ${b.min}-${b.max}`;
      return b.name === band.name ? `<b>${text}</b>` : text;
    }).join(" · ")}</p>`;
    view.appendChild(C.el(`
      <div class="card finish-card">
        <div class="finish-score"><b>${rec.mark}</b><span>/ ${auralTest.TOTAL_MARKS}</span></div>
        <h1 tabindex="-1" class="mock-review-title">${C.gradeLabel(rec.grade)} aural: ${band.name}</h1>
        ${bands}
        <p class="muted mock-review-note">An estimate only: examiners mark the aural tests as a whole, and a further hearing or attempt may lower the mark. Here each test is worth an equal share of the ${auralTest.TOTAL_MARKS} marks and earns it for how well its questions went; a question left unanswered earns nothing. This result is kept apart from your Aural practice.</p>
      </div>`));

    if (rec.tests.length) {
      const byTest = C.el(`<div class="card"><h2 class="card-title">By test</h2><div class="breakdown"></div></div>`);
      rec.tests.forEach((t) => byTest.querySelector(".breakdown")
        .appendChild(C.scoreRow(`Test ${C.escapeHtml(t.id)}: ${C.escapeHtml(t.title)}`, t.marks, t.outOf)));
      view.appendChild(byTest);
    }

    const list = C.el(`<div class="card"><h2 class="card-title">Your answers</h2></div>`);
    rec.items.forEach((it) => list.appendChild(reviewItem(it)));
    view.appendChild(list);

    const row = C.el(`<div class="button-row"></div>`);
    row.appendChild(C.button("Aural tests", landing));
    row.appendChild(C.button("Aural practice", () => ctx.router.navigate("aural"), { className: "ghost" }));
    view.appendChild(row);
    show(view);
    if (justFinished) C.announce(`Tests finished. Estimated mark ${rec.mark} out of ${auralTest.TOTAL_MARKS}: ${band.name}.`, true);
  }

  function reviewItem(it) {
    const right = it.credit >= 1;
    const chancesText = [it.plays ? `heard ${times(it.plays)}` : "", it.again ? "further chance used" : "", it.self ? "self-reported" : ""]
      .filter(Boolean).join(", ");
    const box = C.el(`<section class="mock-item ${right ? "ok" : "bad"}"></section>`);
    box.appendChild(C.el(`<h3 class="mock-item-head"><span>Test ${C.escapeHtml(it.test)} · ${C.escapeHtml(it.task)}</span>`
      + `<span class="breakdown-score">${Math.round(it.credit * 100)}%</span></h3>`));
    box.appendChild(C.el(`<p class="mock-item-prompt">${C.escapeHtml(it.prompt)}</p>`));
    box.appendChild(C.el(`<p class="mock-part-answer"><span aria-hidden="true">${right ? "✓" : "✗"}</span>`
      + `<span class="sr-only">${right ? "Right." : "Not right."}</span> Your answer: ${it.given == null ? "<span class=\"muted\">(none)</span>" : C.escapeHtml(it.given)}`
      + `${right ? "" : ` · Answer: <b>${C.escapeHtml(it.answer)}</b>`}</p>`));
    if (chancesText) box.appendChild(C.el(`<p class="muted aural-test-chances">${chancesText}</p>`));
    const found = ctx.topics.locate(ctx.content, it.topicId, { quizable: true });
    if (!right && found) {
      const unit = ctx.session.objectiveUnit(found.topic, it.objectiveId);
      if (unit) {
        const study = C.el(`<div class="mock-study"></div>`);
        study.appendChild(C.button(`Practise: ${unit.scheduledObjective.title}`,
          () => ctx.router.navigate("quiz", { single: unit }), { className: "ghost" }));
        box.appendChild(study);
      }
    }
    return box;
  }
}

/** A panel offering to carry on the saved sitting `saved`. */
function resumePanel(ctx, saved, onResume) {
  const C = ctx.C;
  const panel = C.resumeBox("Carry on your aural tests", `${C.gradeLabel(saved.grade)} · part ${saved.at + 1}.`, [
    ["Carry on", onResume],
    ["Abandon", () => { ctx.auralTestResume.clear(ctx.resumeStore); panel.remove(); }, "ghost"],
  ]);
  panel.classList.add("mock-resume");
  return panel;
}

/** "Grade 4: 14/18, Merit" for the newest finished sitting, or null before the first. */
function lastResult(ctx) {
  const C = ctx.C;
  const rec = ctx.store.get().auralTests[0];
  return rec ? `${C.gradeLabel(rec.grade)}: ${rec.mark}/${auralTest.TOTAL_MARKS}, ${rec.band}` : null;
}

/** The saved sitting, or null when there is none worth carrying on. */
function savedSitting(ctx) {
  const saved = ctx.auralTestResume.load(ctx.resumeStore, ctx.now());
  return isValidSitting(saved, ctx.content.auralExam) && saved.corpus === ctx.excerpts.version() ? saved : null;
}

const api = { render, resumePanel, savedSitting, lastResult };

export default api;
