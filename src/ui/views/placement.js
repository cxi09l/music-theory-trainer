/* ui/views/placement.js - the optional onboarding placement check.
 *
 * Offered at first run alongside the manual grade picker. The question order,
 * stopping rule and suggestion all come from core/placement.js; this view only
 * renders each step, records the outcome and shows the evidence at the end.
 * The learner can accept the suggestion or pick any grade.
 *
 * Rendered directly (not via a hash route) as a transient onboarding step; on
 * finish it sets the grade and hands back to the router.
 *
 * Public surface: global `MTT.ui.views.placement`.
 */
(function (global) {
  "use strict";

  const STATUS_TEXT = { secure: "Secure", uncertain: "Unclear", failed: "Not yet" };
  const STATUS_CLASS = { secure: "ok", uncertain: "part", failed: "bad" };
  const STATUS_MARK = { secure: "✓", uncertain: "~", failed: "✗" };

  function render(main, ctx) {
    const C = ctx.C;
    const store = ctx.store;
    const session = ctx.session;
    const P = global.MTT.placement;
    const quizView = global.MTT.ui.views.quiz;
    const canBuild = !!(quizView && quizView.renderBuildTask && global.MTT.staffEditor);
    const rng = ctx.rng.create(ctx.seed != null ? ctx.seed : undefined);
    const bands = P.plan(ctx.content);
    const answers = [];
    const seen = new Set();
    let activeKeyHandler = null;
    let teardownBuild = null;

    advance();

    function detach() {
      if (activeKeyHandler) { document.removeEventListener("keydown", activeKeyHandler); activeKeyHandler = null; }
      if (teardownBuild) { teardownBuild(); teardownBuild = null; }
    }

    function generate(anchor) {
      const unit = Object.assign({}, anchor.topic, { scheduledObjectiveId: anchor.objectiveId });
      const picks = session.assemble([unit], 1, rng, seen);
      const q = picks.length ? picks[0].q : null;
      if (!q || q.micTask || (q.buildTask && !canBuild)) return null;
      return q;
    }

    function advance() {
      for (;;) {
        const step = P.next(bands, answers);
        if (!step) return showSuggestion();
        const q = generate(step.anchor);
        if (q) return renderQuestion(step, q);
        answers.push({ grade: step.anchor.grade, anchorIndex: step.anchor.index, phase: step.phase,
          strand: step.anchor.strand, outcome: "unavailable" });
      }
    }

    function renderQuestion(step, q) {
      detach();
      C.clear(main);
      const anchor = step.anchor;
      const questionStart = ctx.now();
      const asked = answers.filter((a) => a.outcome !== "unavailable").length;
      const remaining = P.remainingEstimate(bands, answers);
      let answered = false;

      const view = C.el(`<div class="view placement-view"></div>`);
      view.appendChild(C.el(`
        <div class="hero">
          <h1 tabindex="-1">Placement check</h1>
          <p>A quick sense of where to start. Answer what you can, and say so when you haven't met something yet.</p>
        </div>`));
      view.appendChild(C.el(
        `<div class="topic-label">Grade ${anchor.grade} · ${anchor.topic.title}`
        + `<span class="muted placement-progress"> (question ${asked + 1} of about ${asked + remaining})</span></div>`));

      const prompt = C.el(`<div class="quiz-prompt"></div>`);
      prompt.innerHTML = q.prompt;
      if (q.a11yText) { prompt.setAttribute("aria-label", q.a11yText); prompt.setAttribute("role", "group"); }
      view.appendChild(prompt);

      const choiceButtons = [];
      if (q.buildTask) {
        teardownBuild = quizView.renderBuildTask(view, q, C, ctx, (correct) => answer(correct ? "correct" : "wrong", null));
      } else {
        const wrap = C.el(`<div class="choices" role="group" aria-label="Answer choices" style="margin-top:16px"></div>`);
        q.choices.forEach((choice, i) => {
          const btn = document.createElement("button");
          btn.className = "choice";
          btn.type = "button";
          btn.innerHTML = `<span class="choice-key" aria-hidden="true">${i + 1}</span> ${choice}`;
          btn._choice = choice;
          btn.addEventListener("click", () => answer(choice === q.answer ? "correct" : "wrong", btn));
          wrap.appendChild(btn);
          choiceButtons.push(btn);
        });
        view.appendChild(wrap);
      }

      const skipBtn = C.button("I haven't learnt this yet", () => answer("skipped", null), { className: "ghost" });
      skipBtn.classList.add("placement-skip");
      view.appendChild(skipBtn);

      main.appendChild(view);
      prompt.setAttribute("tabindex", "-1");
      if (!q.buildTask) C.focus(view.querySelector("h1"));

      if (choiceButtons.length) {
        activeKeyHandler = function (e) {
          if (answered) return;
          if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
          const n = parseInt(e.key, 10);
          if (n >= 1 && n <= choiceButtons.length) {
            e.preventDefault();
            const b = choiceButtons[n - 1];
            answer(b._choice === q.answer ? "correct" : "wrong", b);
          }
        };
        document.addEventListener("keydown", activeKeyHandler);
      }

      function answer(outcome, pickedBtn) {
        if (answered) return;
        answered = true;
        detach();
        answers.push({
          grade: anchor.grade, anchorIndex: anchor.index, phase: step.phase, strand: anchor.strand, outcome,
          objectiveId: q.meta.objectiveId, responseMs: ctx.now() - questionStart, now: ctx.now(),
          choices: q.buildTask ? undefined : q.choices.length,
        });

        choiceButtons.forEach((c) => {
          c.disabled = true;
          if (c._choice === q.answer) c.classList.add("correct");
          else if (c === pickedBtn) c.classList.add("wrong");
        });
        skipBtn.disabled = true;
        view.querySelectorAll(".build-actions button").forEach((b) => { b.disabled = true; });

        const answerText = q.buildTask ? q.buildTask.answerText : q.answer;
        const verdict = outcome === "correct"
          ? `<span class="ok">✓ Correct</span>`
          : outcome === "skipped"
            ? `<span class="muted">Not learnt yet, that's fine.</span> The answer is <b>${answerText}</b>.`
            : `<span class="no">✗ Not quite</span>. The answer is <b>${answerText}</b>.`;
        const why = q.explanation ? `<div class="why-line">${q.explanation}</div>` : "";
        const tone = outcome === "correct" ? "good" : outcome === "skipped" ? "" : "bad";
        view.appendChild(C.el(`<div class="reveal ${tone}" role="status">${verdict}${why}</div>`));

        const next = C.button("Next", advance);
        next.style.marginTop = "16px";
        view.appendChild(next);
        C.focus(next);
      }
    }

    function recordEvidence(res) {
      P.recordable(answers, res).forEach((a) => {
        const record = { correct: a.outcome === "correct", responseMs: a.responseMs, now: a.now };
        if (typeof a.choices === "number") record.choices = a.choices;
        store.recordAnswer(a.objectiveId, record);
      });
    }

    function bandRow(b) {
      const parts = [];
      if (b.correct) parts.push(`${b.correct} correct`);
      if (b.wrong) parts.push(`${b.wrong} wrong`);
      if (b.skipped) parts.push(`${b.skipped} not learnt yet`);
      const strands = Object.keys(b.strands).map((s) => {
        const st = b.strands[s];
        const mark = st.missed ? (st.correct ? "~" : "✗") : "✓";
        const said = st.missed ? (st.correct ? "mixed" : "missed") : "correct";
        return `<span class="placement-strand"><span aria-hidden="true">${mark}</span> ${P.strandLabel(s)}`
          + `<span class="sr-only">: ${said}</span></span>`;
      }).join("");
      return C.el(`<div class="breakdown-row ${STATUS_CLASS[b.status]}">`
        + `<span class="breakdown-mark" aria-hidden="true">${STATUS_MARK[b.status]}</span>`
        + `<span class="breakdown-title">Grade ${b.grade}: ${STATUS_TEXT[b.status]}`
        + `<span class="placement-strands">${strands}</span></span>`
        + `<span class="breakdown-score">${parts.join(", ")}</span></div>`);
    }

    function showSuggestion() {
      detach();
      C.clear(main);
      const res = P.result(bands, answers);
      recordEvidence(res);
      const suggested = res.grade;

      const view = C.el(`<div class="view placement-result"></div>`);
      const intro = C.el(`
        <div class="card center onboard-card">
          <h1 tabindex="-1" style="margin-top:0">We suggest Grade ${suggested}</h1>
          <p class="placement-summary"></p>
          <p class="muted">A grade counts as secure after at least two correct answers. This sets your daily session, and you can change it any time in the header.</p>
        </div>`);
      intro.querySelector(".placement-summary").textContent = P.summary(res);
      view.appendChild(intro);

      if (res.bands.length) {
        const recap = C.el(`<div class="card"><h2 style="margin-top:0">The evidence</h2></div>`);
        const list = C.el(`<div class="breakdown"></div>`);
        res.bands.forEach((b) => list.appendChild(bandRow(b)));
        recap.appendChild(list);
        view.appendChild(recap);
      }

      const accept = C.el(`<div class="card center start-card"></div>`);
      accept.appendChild(C.button(`Start at Grade ${suggested}`, () => choose(suggested)));
      accept.appendChild(C.el(`<p class="muted" style="margin:14px 0 6px">Or choose a different grade:</p>`));
      const picker = C.el(`<div class="grade-picker" role="group" aria-label="Choose a different grade"></div>`);
      ctx.content.grades.forEach((g) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "grade-pick" + (g.grade === suggested ? " on" : "");
        b.textContent = String(g.grade);
        b.setAttribute("aria-label", "Grade " + g.grade);
        b.addEventListener("click", () => choose(g.grade));
        picker.appendChild(b);
      });
      accept.appendChild(picker);
      view.appendChild(accept);

      main.appendChild(view);
      C.focus(view.querySelector("h1"));
    }

    function choose(grade) {
      store.setSetting("grade", grade);
      store.setSetting("gradeChosen", true);
      ctx.syncHeader();
      ctx.router.navigate("home", undefined, { force: true });
    }
  }

  const api = { render };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.views = global.MTT.ui.views || {};
  global.MTT.ui.views.placement = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
