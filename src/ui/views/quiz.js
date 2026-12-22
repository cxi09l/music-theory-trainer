/* ui/views/quiz.js - the practice loop.
 *
 * Assembles a session (core/session.js), then walks the learner through it. Each
 * answer:
 *   - is timed (response time feeds the SRS),
 *   - is recorded against the question's learning-objective SRS card,
 *   - reveals the correct choice plus an explanation, and - on a wrong answer -
 *     a DIAGNOSTIC hint about the likely confusion (core/diagnose.js),
 *   - is announced via ARIA-live for screen-reader users.
 *
 * How a question is answered (choices, building on a staff, singing, clapping,
 * tapping) belongs to its answer mode (ui/quiz/answer-modes.js): the mode
 * renders the answer controls and supplies the mode-specific record fields
 * and feedback wording; this loop owns everything around them.
 *
 * Fully keyboard-operable: choices are buttons (Tab + Enter/Space), number keys
 * 1-9 select a choice, and focus moves to the feedback then the Next button.
 * Rendering each question is guarded so one bad item can never kill the session.
 *
 * Default export: the module's API object.
 */
import audio from "../../audio.js";
import audioPiano from "../../audio-piano.js";
import notation from "../../notation.js";
import srs from "../../core/srs.js";
import labs from "../../labs.js";
import autoGrade from "../auto-grade.js";
import gradeSuggestion from "../grade-suggestion.js";
import labApi from "../lab.js";
import microLesson from "../micro-lesson.js";
import attempts from "../quiz/attempts.js";
import modes from "../quiz/answer-modes.js";
import takes from "../quiz/takes.js";
import "../quiz/choice.js";
import "../quiz/build.js";
import "../quiz/mic-sequence.js";
import "../quiz/multi-echo.js";
import "../quiz/pulse-tap.js";
import "../quiz/clap.js";
import "../quiz/extract.js";
import "../quiz/describe.js";
import explainerView from "./explainer.js";

function silence(ctx) { return takes.silence(ctx); }

// --- Slower replay ---------------------------------------------------------

// Factor by which a "Replay slower" press stretches note timing.
const SLOW_REPLAY_FACTOR = 1.5;

// Argument indices (per method) that carry a timing value in seconds/beats -
// step, dur, or beatSec - rather than a note list or gain. Aural content
// calls the engines through their API objects at call time (audio.js or
// audio-piano.js), so wrapping these methods on both engines for the
// duration of one playback call is enough to stretch a fixed q.audio()
// closure's timing without either engine or the closure itself knowing about
// "slow" mode.
const TIMING_ARG_INDICES = {
  sequence: [1, 2],        // (notes, step, dur, velocities)
  sequenceRhythm: [2],     // (notes, durations, beatSec, velocities)
  sequencePair: [2, 3],    // (notes1, notes2, step, dur)
  sequenceAt: [2, 3],      // (notes, gain, step, dur)
  note: [1],               // (n, dur)
  chord: [1],              // (notes, dur)
  events: [1],             // (list, beatSec)
};

// Run `fn` with every engine's timing methods temporarily scaled by `factor`,
// then restore the originals - even if fn throws. A phase scheduled with
// after() fires once the originals are back, so its delay is stretched and the
// phase itself re-enters stretched mode when it runs.
function withStretchedAudio(factor, fn) {
  const engines = [audio, audioPiano].filter(Boolean);
  const restores = [];
  engines.forEach(function (engine) {
    if (typeof engine.after === "function") {
      const origAfter = engine.after;
      engine.after = function (phase, ms) {
        return origAfter.call(engine, function () { withStretchedAudio(factor, phase); }, ms * factor);
      };
      restores.push(function () { engine.after = origAfter; });
    }
    Object.keys(TIMING_ARG_INDICES).forEach(function (name) {
      const orig = engine[name];
      if (typeof orig !== "function") return;
      engine[name] = function (...args) {
        TIMING_ARG_INDICES[name].forEach(function (i) {
          if (typeof args[i] === "number") args[i] = args[i] * factor;
        });
        return orig.apply(engine, args);
      };
      restores.push(function () { engine[name] = orig; });
    });
  });
  try { fn(); } finally { restores.forEach(function (r) { r(); }); }
}

// --- Resume support ---------------------------------------------------

// A resumable snapshot needs these to rebuild the session and pick up where
// the learner left off, including what it drew from: drilled units or a
// curriculum.
function isValidSnapshot(s) {
  return !!(s && typeof s === "object"
    && typeof s.seed === "number"
    && typeof s.idx === "number"
    && typeof s.score === "number"
    && s.settings && typeof s.settings === "object"
    && (Array.isArray(s.drill) || PRACTICE_LABEL[s.curriculum]));
}

const LESSON_VIEW = { written: "learn", aural: "aural" };
const PRACTICE_LABEL = { written: "theory", aural: "aural" };

// --- Main render ----------------------------------------------------------

function render(main, ctx, arg) {
  const C = ctx.C;
  const saved = (arg && arg.resume) ? ctx.quizResume.load(ctx.resumeStore, ctx.now()) : null;
  const resuming = isValidSnapshot(saved) && saved.corpus === ctx.excerpts.version();

  // `single` is what a drill session draws from: a topic, an objective unit,
  // or an array of units; null for a scheduled session.
  let single = null;
  if (resuming && saved.drill) {
    single = saved.drill.map((ref) => ctx.session.unitFor(ctx.content, ref));
    if (single.some((unit) => !unit)) {
      // Content changed since the snapshot, so it can't be honoured.
      ctx.quizResume.clear(ctx.resumeStore);
      return render(main, ctx, {});
    }
  } else if (!resuming && arg && arg.single) {
    single = [].concat(arg.single);
  }

  // Which curriculum a scheduled session practises.
  const curriculum = (resuming ? saved.curriculum : arg && arg.curriculum) || "written";
  // The working grade is a theory grade, so only scheduled theory sessions
  // stretch above it or count towards moving it.
  const movesGrade = !single && curriculum === "written";

  const settings = resuming ? saved.settings : ctx.store.settings();
  const seed = resuming ? saved.seed : (ctx.seed != null ? ctx.seed : undefined);
  const rng = ctx.rng.create(seed);
  const now = resuming ? saved.now : ctx.now();

  const sessionLength = settings.sessionLength || ctx.session.SESSION_LEN;
  // Frozen at session start (or restored from the snapshot) so answers
  // recorded mid-session - which update the live SRS map immediately - can't
  // change topic selection if the session is rebuilt here on resume.
  const stretch = !movesGrade ? 0 : resuming ? (Number(saved.stretch) || 0) : autoGrade.stretch(ctx);
  const srsSnapshot = resuming ? (saved.srsMap || {}) : JSON.parse(JSON.stringify(ctx.store.srsMap()));
  const session = single
    ? ctx.session.buildSingle(single, rng, sessionLength)
    : ctx.session.build({ content: ctx.content, settings, srsMap: srsSnapshot, rng, now, length: sessionLength, stretch, curriculum });

  function playQuestionAudio(q, slower) {
    silence(ctx);
    if (slower) withStretchedAudio(SLOW_REPLAY_FACTOR, function () { safe(q.audio); });
    else safe(q.audio);
  }

  function findLesson(topicId) {
    const found = ctx.topics.locate(ctx.content, topicId);
    return found ? { view: LESSON_VIEW[found.curriculum], lesson: found.topic } : null;
  }

  // A button that opens the topic's "Why" explainer in a modal, falling back
  // to its lesson page. Returns null if the topic has neither.
  function makeDigDeeperButton(topic, label) {
    if (topic.explainer) {
      const ex = (ctx.content.explainers || []).find((e) => e.id === topic.explainer);
      if (ex) {
        const lab = topic.lab && labs.byId(topic.lab);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "dig-deeper";
        btn.innerHTML = `${lab ? "Try lab: " + lab.title : label + ": " + ex.title} <span aria-hidden="true">→</span>`;
        btn.addEventListener("click", () => {
          const m = ctx.C.openExplainerModal(btn);
          if (lab) {
            m.body.appendChild(labApi.render(lab, ctx));
            return;
          }
          const modalCtx = Object.assign({}, ctx, {
            router: Object.assign({}, ctx.router, {
              navigate: function (view, arg) {
                m.close();
                if (view !== "explore" || arg) ctx.router.navigate(view, arg);
              },
            }),
          });
          explainerView.render(m.body, modalCtx, topic.explainer);
        });
        return btn;
      }
    }
    const found = findLesson(topic.id);
    if (found) {
      const { view, lesson } = found;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dig-deeper";
      btn.innerHTML = `${label}: ${lesson.title} <span aria-hidden="true">→</span>`;
      btn.addEventListener("click", () => ctx.router.navigate(view, lesson.id));
      return btn;
    }
    return null;
  }

  if (!session.length) {
    if (resuming) ctx.quizResume.clear(ctx.resumeStore);
    main.appendChild(C.el(`
        <div class="view center card">
          <div style="font-size:2rem" aria-hidden="true">🎼</div>
          <h1>No drills for Grade ${settings.grade} yet</h1>
          <p class="muted">Practice questions for this grade are still being authored. Try a lower grade, or explore the lessons.</p>
        </div>`));
    const back = C.button("Browse lessons", () => ctx.router.navigate("learn"), { className: "" });
    main.querySelector(".view").appendChild(back);
    return;
  }

  const sessionLabel = single ? ctx.session.drillLabel(single) : `Grade ${settings.grade} ${PRACTICE_LABEL[curriculum]}`;

  let idx = resuming ? Math.min(Math.max(0, saved.idx | 0), session.length) : 0;
  let score = resuming ? Math.max(0, saved.score | 0) : 0;
  let questionStart = ctx.now();
  let activeStopMic = null; // teardown for the current question's mic, if any
  let activeKeyHandler = null; // detaches the number-key listener
  // True while there's a live, resumable session to protect - cleared once
  // finish() runs (it clears the resume snapshot itself), so the leaving cue
  // never fires for a completed session's summary screen.
  let sessionLive = true;
  const tally = (resuming && saved.tally && typeof saved.tally === "object") ? Object.assign({}, saved.tally) : {};
  const missed = (resuming && saved.missed && typeof saved.missed === "object") ? Object.assign({}, saved.missed) : {};
  // Each wrong answer, by question index, for the summary's review list.
  const missedQuestions = (resuming && Array.isArray(saved.missedQuestions) ? saved.missedQuestions : [])
    .filter((m) => m && Number.isInteger(m.idx) && m.idx >= 0 && m.idx < session.length);

  // A small toast confirming the interrupted session is safe to resume -
  // shown on navigating away mid-quiz, since the resume mechanism (issue
  // #14) otherwise protects silently and the learner has no way to know.
  // Appended to the document body (not `main`) because the router clears
  // `main` immediately after this view's teardown runs.
  function showLeavingSavedCue() {
    const doc = globalThis.document;
    if (!doc || !doc.body) return;
    const toast = doc.createElement("div");
    toast.className = "session-saved-toast";
    toast.setAttribute("role", "status");
    toast.textContent = "✓ Progress saved — resume from Home within a day.";
    doc.body.appendChild(toast);
    globalThis.setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 4000);
  }

  function detachKeyHandler() {
    if (activeKeyHandler) { activeKeyHandler(); activeKeyHandler = null; }
  }

  // Saved at the start of each question and again as soon as an answer is
  // recorded, pointing past it, so a reload during the reveal can't ask and
  // record the same question twice.
  let savedIdx = -1;
  function persistProgress(atIdx) {
    if (atIdx === savedIdx) return;
    savedIdx = atIdx;
    ctx.quizResume.save({
      v: 1,
      savedAt: ctx.now(),
      seed: rng.seed,
      corpus: ctx.excerpts.version(),
      drill: single ? single.map(ctx.session.unitRef) : null,
      missed,
      curriculum: single ? null : curriculum,
      settings: { grade: settings.grade, sessionLength },
      srsMap: single ? null : srsSnapshot,
      stretch,
      now,
      idx: atIdx,
      score,
      tally,
      missedQuestions,
      label: sessionLabel,
      total: session.length,
    }, ctx.resumeStore);
  }

  nextQuestion();

  // Router calls this before navigating away: stop any open mic, remove the
  // document-level key listener so it can't outlive the view, and (for a
  // still-live session) reassure the learner their place was saved.
  return function teardown() {
    if (activeStopMic) { try { activeStopMic(); } catch { /* ok */ } activeStopMic = null; }
    detachKeyHandler();
    if (sessionLive) showLeavingSavedCue();
  };

  function nextQuestion() {
    if (idx >= session.length) return finish();
    persistProgress(idx);
    detachKeyHandler();
    C.clear(main);
    const { topic, q, stretch: isStretch } = session[idx];
    const mode = modes.forQuestion(q);
    let intro = null; // the lesson or note shown above a first meeting
    questionStart = ctx.now();
    let stopMic = null; // cleanup function for mic sessions
    const dropIntro = () => { if (intro) intro.remove(); intro = null; };

    const view = C.el(`<div class="view"></div>`);

    const dots = session.map((_, i) =>
      `<span class="${i < idx ? "done" : i === idx ? "now" : ""}"></span>`).join("");
    view.appendChild(C.el(
      `<div class="progress-row" role="img" aria-label="Question ${idx + 1} of ${session.length}">`
      + `<div class="progress-dots" aria-hidden="true">${dots}</div>`
      + `<span class="progress-count">${idx + 1} / ${session.length}</span></div>`));
    view.appendChild(C.el(`<div class="topic-label">${C.gradeLabel(topic.grade)} · ${topic.title}`
      + `${isStretch ? ` <span class="stretch-tag">stretch</span>` : ""}</div>`));

    // A bare exam-style question is demoralising as an introduction, so the
    // first meeting teaches first: a written skill with its own short lesson,
    // anything else with its topic's reason. Later meetings leave it out, so
    // recall is still tested.
    const lesson = (topic.microLessons || {})[q.meta.objectiveId];
    if (lesson ? unseen(q.meta.objectiveId) : topicUnseen(topic, q)) {
      intro = lesson
        ? microLesson.card(ctx, { lesson, title: objectiveTitle(topic, q), question: q, open: !!single || topic.grade >= settings.grade })
        : C.el(`<div class="why-box new-topic-banner" role="note"><p class="new-topic-why"><strong>New topic</strong>${topic.why ? " - " + topic.why : ""}</p></div>`);
      const actions = C.el(`<div class="new-topic-actions"></div>`);
      const lessonBtn = makeDigDeeperButton(topic, "Read the lesson first");
      if (lessonBtn) actions.appendChild(lessonBtn);
      actions.appendChild(C.button("Dismiss", dropIntro, { className: "ghost" }));
      intro.appendChild(actions);
      view.appendChild(intro);
    }

    let prompt;
    try {
      prompt = promptEl(q);
    } catch {
      // Bad prompt markup: skip this question rather than break the session.
      idx++;
      return nextQuestion();
    }
    view.appendChild(prompt);

    const replayButtons = [];
    if (q.audio) {
      const ab = C.playButton("Hear it", () => playQuestionAudio(q));
      ab.setAttribute("aria-label", "Replay the sound for this question");
      view.appendChild(ab);
      replayButtons.push(ab);
      if (mode.slowReplay) {
        const slowBtn = C.playButton("Replay slower", () => playQuestionAudio(q, true));
        slowBtn.setAttribute("aria-label", "Replay the sound more slowly");
        slowBtn.style.marginLeft = "8px";
        view.appendChild(slowBtn);
        replayButtons.push(slowBtn);
      }
      if (ctx.audio.isEnabled()) {
        playQuestionAudio(q);
      } else {
        // Sound is off — this is a listening task, so say so and offer one-tap
        // enable rather than leaving a silent, unusable question.
        const notice = C.el(`<div class="sound-off-note" role="status" style="margin-top:10px;font-size:.9em"></div>`);
        notice.appendChild(C.el(`<span class="muted">🔇 Sound is off — this is a listening task. </span>`));
        notice.appendChild(C.button("Turn sound on", () => {
          ctx.audio.setEnabled(true);
          ctx.store.setSetting("sound", true);
          ctx.audio.unlock();
          notice.remove();
          playQuestionAudio(q);
        }, { className: "ghost" }));
        view.appendChild(notice);
      }
    }

    let missCounts = {}; // how often this miss's misconceptions have come up lately
    const reveal = attempts.start({
      q, mode, ctx, view,
      point: lesson && lesson.point,
      controls: () => answer,
      onFirst: record,
      onHint: (hintEl) => {
        dropIntro();
        C.scrollToShow(hintEl, hintEl, answer.keep || prompt);
      },
      onDone: showAnswer,
    });
    const answer = mode.mount(view, q, C, ctx, reveal, function (locked) {
      replayButtons.forEach(function (b) { b.disabled = locked; });
    });
    if (answer.stop) {
      stopMic = answer.stop;
      activeStopMic = stopMic;
    }
    const choiceButtons = answer.choiceButtons;
    const idkBtn = answer.idkBtn;

    main.appendChild(view);

    // Move focus to the question so keyboard/screen-reader users land on the
    // new content each time (the prior focus target was just cleared away).
    prompt.setAttribute("tabindex", "-1");
    C.focus(prompt, { preventScroll: true });
    C.scrollToTop();

    // Keyboard shortcuts: 1-9 pick a choice while unanswered (only for standard
    // choice questions). The listener lives on `document`, not the view element,
    // because focus is rarely on the view — a listener there would never fire.
    if (mode.numberKeys) {
      activeKeyHandler = modes.numberKeys(choiceButtons, (btn) => reveal(btn._choice === q.answer ? "correct" : "wrong", btn));
    }

    // Runs on the first answer only: getting there on a later try is still a miss.
    function record(kind, pickedBtn, scoreDetail, quality) {
      const correct = kind === "correct";
      if (correct) score++;
      const responseMs = ctx.now() - questionStart;
      // `quality` (sung takes) grades a partial attempt; `choices` feeds the
      // guess guard so a lucky answer on a two-way question is treated warily.
      const answerRecord = { correct, responseMs, now: ctx.now() };
      if (mode.countsChoices && q.choices) answerRecord.choices = q.choices.length;
      if (typeof quality === "number") answerRecord.quality = quality;
      if (mode.unscoredConfidence != null && typeof quality !== "number") answerRecord.confidence = mode.unscoredConfidence;
      if (movesGrade) answerRecord.grade = topic.grade;
      ctx.store.recordAnswer(q.meta.objectiveId, answerRecord);

      // Log a miss for the Progress view's "recent misses" review list.
      const diag = kind === "wrong" ? safeDiagnose(q, pickedBtn ? pickedBtn._choice : null) : null;
      if (!correct) {
        const yourAnswer = mode.yourAnswer(kind, pickedBtn, scoreDetail);
        const correctAnswerText = mode.correctAnswer(q);
        const attempt = answer.attempt ? answer.attempt() : null;
        const staves = notation.staffSpecs(q.prompt);
        missedQuestions.push({ idx, yourAnswer, correctAnswer: correctAnswerText, attempt });
        missCounts = ctx.store.recordMiss({
          topicId: topic.id,
          topicTitle: topic.title,
          objectiveId: q.meta.objectiveId,
          objectiveTitle: objectiveTitle(topic, q),
          grade: topic.grade,
          prompt: stripTags(q.prompt, staves.length > 0) || "(notation-based question)",
          staves,
          attempt,
          yourAnswer,
          correctAnswer: correctAnswerText,
          at: ctx.now(),
          misconceptions: diag ? diag.ids : [],
        });
      }

      const t = tally[topic.id] || (tally[topic.id] = { title: topic.title, grade: topic.grade, correct: 0, total: 0 });
      t.total++;
      if (correct) t.correct++;
      else {
        const m = missed[q.meta.objectiveId] || (missed[q.meta.objectiveId] = { topicId: topic.id, count: 0 });
        m.count++;
      }
      persistProgress(idx + 1);
    }

    function showAnswer(kind, pickedBtn, scoreDetail, tries, firstBtn) {
      dropIntro();
      detachKeyHandler();
      if (stopMic) { try { stopMic(); } catch { /* ok */ } stopMic = null; activeStopMic = null; }
      const correct = kind === "correct";
      const slip = firstBtn ? firstBtn._choice : null;
      const diag = safeDiagnose(q, slip);
      let diagHtml = diag ? diag.html : (q.meta.choiceNotes || {})[slip] || "";
      if (diagHtml && tries > 1) diagHtml = `<b>Your first answer:</b> ${diagHtml}`;
      if (diag) {
        const repeated = diag.ids.map((id) => ctx.diagnose.repeatNote(id, missCounts[id] || 0)).filter(Boolean);
        if (repeated.length) diagHtml += `<p class="diag-repeat">${repeated.join(" ")}</p>`;
      }

      choiceButtons.forEach((c) => {
        c.disabled = true;
        if (c._choice === q.answer) c.classList.add("correct");
      });
      if (idkBtn) idkBtn.disabled = true;

      const late = correct && tries > 1;
      const lateText = `Got it on try ${tries}. This still counts as a miss, so it will come back.`;
      const verdict = correct
        ? `<span class="ok">✓ ${late ? lateText : "Correct"}</span>`
        : mode.verdict(kind, q, scoreDetail);
      const why = q.explanation ? `<div class="why-line">${q.explanation}</div>` : "";
      const diagLine = diagHtml ? `<div class="why-line diag-line">${diagHtml}</div>` : "";
      const modeExtra = mode.revealHtml(q);
      const cls = correct ? "good" : kind === "wrong" ? "bad" : "idk";
      // Not a live region: C.announce below speaks the verdict once.
      const revealEl = C.el(`<div class="reveal feedback ${cls}">${verdict}${diagLine}${why}${modeExtra}</div>`);
      // Dig deeper: prefer the matching "Why" explainer, otherwise fall back to
      // the topic's Learn page when this is a drillable theory topic.
      const dig = makeDigDeeperButton(topic, "Dig deeper");
      if (dig) revealEl.appendChild(dig);
      view.appendChild(revealEl);

      C.announce(
        (correct
          ? (late ? lateText : "Correct.") + " "
          : mode.missAnnouncement(q, scoreDetail))
        + (q.explanation ? stripTags(q.explanation) : ""),
      );

      const last = idx === session.length - 1;
      const next = C.button(last ? "Finish" : "Next", () => { idx++; nextQuestion(); });
      next.style.marginTop = "16px";
      view.appendChild(next);
      C.focus(next, { preventScroll: true });
      C.scrollToShow(revealEl, next, answer.keep || prompt);
    }
  }

  function finish() {
    sessionLive = false; // nothing left to protect - the leaving cue would be noise here
    ctx.quizResume.clear(ctx.resumeStore);
    // Any completed session of a few questions counts toward the daily streak,
    // aural and single-topic ones included — recordSessionDay is idempotent per
    // day, so it can't be farmed by replaying.
    const first = session.length >= 5 && ctx.store.recordSessionDay(ctx.now());
    C.clear(main);
    const st = ctx.store.get();
    const streakLine = `🔥 ${C.escapeHtml(st.streak)}-day streak` + (first ? " (counted today)" : "");

    const view = C.el(`<div class="view"></div>`);
    const verdict = finishVerdict(score, session.length);
    const finishCard = view.appendChild(C.el(`
        <div class="card finish-card">
          <div class="finish-score"><b>${score}</b><span>/ ${session.length}</span></div>
          <h1 style="margin:6px 0 2px">${verdict.title}</h1>
          <p class="finish-note">${verdict.note}</p>
          <p class="muted" style="margin:0">${streakLine}</p>
        </div>`));
    const review = missedQuestions.length ? missReview() : null;
    if (review) {
      const n = missedQuestions.length;
      finishCard.appendChild(C.button(`Review the ${n === 1 ? "question" : n + " questions"} you missed`, () => {
        C.focus(review.querySelector("h2"));
      }, { className: "ghost finish-review-link" }));
    }

    // Per-topic breakdown closes the loop: where you were strong / shaky.
    const rows = Object.values(tally).sort((a, b) => a.grade - b.grade || a.title.localeCompare(b.title));
    if (rows.length) {
      const card = C.el(`<div class="card"><h2 class="card-title">By topic</h2></div>`);
      const list = C.el(`<div class="breakdown"></div>`);
      rows.forEach((r) => list.appendChild(C.scoreRow(r.title, r.correct, r.total)));
      card.appendChild(list);
      // Point weak topics at their next practice.
      const weak = rows.filter((r) => r.correct < r.total);
      if (weak.length) {
        card.appendChild(C.el(`<p class="muted" style="font-size:.86rem;margin:12px 0 0">Those came back into the rotation - they'll resurface sooner in your next session.</p>`));
      }
      view.appendChild(card);
    }

    if (review) view.appendChild(review);

    const missedUnits = Object.entries(missed)
      .map(([objectiveId, m]) => ({ unit: ctx.session.unitFor(ctx.content, { topicId: m.topicId, objectiveId }), count: m.count }))
      .filter((m) => m.unit);
    if (missedUnits.length) {
      const card = C.el(`<div class="card drill-again-card"><h2 class="card-title">Skills you missed</h2></div>`);
      missedUnits.forEach(({ unit, count }) => {
        const title = unit.scheduledObjective.title;
        const row = C.el(`<div class="miss-row"><div class="miss-row-head"><span>${C.gradeLabel(unit.grade)} · ${C.escapeHtml(title)}</span>`
          + `<span class="muted">${count} missed</span></div></div>`);
        row.appendChild(C.button("Drill again", () => ctx.router.navigate("quiz", { single: unit }),
          { className: "ghost", ariaLabel: `Drill again: ${title}` }));
        card.appendChild(row);
      });
      view.appendChild(card);
    }

    if (movesGrade) {
      const gradeCard = autoGrade.on(ctx)
        ? autoGrade.afterSession(ctx, session.filter((p) => p.stretch).length)
        : gradeSuggestion.card(ctx, { respectDismissal: true });
      if (gradeCard) view.appendChild(gradeCard);
    }

    const row = C.el(`<div style="display:flex;gap:10px;flex-wrap:wrap"></div>`);
    row.appendChild(C.button("Practise again", () => render(main, ctx, single ? { single } : { curriculum })));
    row.appendChild(C.button("Back home", () => ctx.router.navigate("home"), { className: "ghost" }));
    view.appendChild(row);
    main.appendChild(view);
    C.announce(`Session complete. You scored ${score} out of ${session.length}.`, true);
  }

  // Every missed question as it was asked, with the learner's answer (their
  // staff too, for a written one) and the correct one.
  function missReview() {
    const card = C.el(`<section class="card miss-review" aria-labelledby="miss-review-heading">`
      + `<h2 class="card-title" id="miss-review-heading" tabindex="-1">Questions you missed</h2></section>`);
    missedQuestions.forEach((m) => {
      const { topic, q } = session[m.idx];
      const grade = C.gradeLabel(topic.grade);
      const item = C.el(`<details class="miss-review-item"><summary>Question ${m.idx + 1} · ${grade} · ${objectiveTitle(topic, q)}</summary></details>`);
      // Filled on first opening, so closed items draw no staves.
      item.addEventListener("toggle", () => {
        if (!item.open || item.querySelector(".miss-review-body")) return;
        const body = C.el(`<div class="miss-review-body"></div>`);
        body.appendChild(promptEl(q));
        if (q.audio) body.appendChild(C.playButton("Hear it", () => playQuestionAudio(q)));
        body.appendChild(C.el(`<p class="miss-answers">You said: <b>${C.escapeHtml(m.yourAnswer)}</b></p>`));
        if (m.attempt) body.appendChild(C.attemptStaff(m.attempt, m.yourAnswer));
        body.appendChild(C.el(`<p class="miss-answers">Correct: <b>${C.escapeHtml(m.correctAnswer)}</b></p>`));
        if (q.explanation) body.appendChild(C.el(`<div class="why-line">${q.explanation}</div>`));
        item.appendChild(body);
      });
      card.appendChild(item);
    });
    return card;
  }

  function safe(fn) {
    try { fn(); } catch { /* audio/render failures must not break the quiz */ }
  }
  function safeDiagnose(q, picked) {
    try { return ctx.diagnose.diagnose(q, picked); } catch { return null; }
  }
  function stripTags(html, skipStaves) {
    return modes.stripTags(html, skipStaves);
  }
  // The question's prompt, with its text alternative for screen readers.
  function promptEl(q) {
    const prompt = C.el(`<div class="quiz-prompt"></div>`);
    prompt.innerHTML = q.prompt;
    if (q.a11yText) {
      prompt.setAttribute("aria-label", q.a11yText);
      prompt.setAttribute("role", "group");
    }
    return prompt;
  }
  function unseen(objectiveId) {
    return srs.evidence(ctx.store.cardFor(objectiveId)) === 0;
  }
  function topicUnseen(topic, q) {
    return (topic.objectives || []).map((o) => o.id).concat(q.meta.objectiveId).every(unseen);
  }
  function objectiveTitle(topic, q) {
    const objective = (topic.objectives || []).find((o) => o.id === q.meta.objectiveId);
    return (objective || topic).title;
  }
}

// A heading and a line for the summary that match how the session went.
function finishVerdict(score, total) {
  const ratio = total ? score / total : 0;
  if (ratio === 1) return { title: "Full marks", note: "Every answer right." };
  if (ratio >= 0.8) return { title: "Strong session", note: "Most of this is secure." };
  if (ratio >= 0.5) return { title: "Getting there", note: "Some of this is secure and some needs more work." };
  return { title: "A tough session", note: "Most of these need more work, which is what practice is for." };
}

// The placement diagnostic asks build questions with the same staff panel.
function renderBuildTask(view, q, C, ctx, onResult) {
  return modes.byId("build").render(view, q, C, ctx, onResult);
}

const api = { render, renderBuildTask, isValidSnapshot };

export default api;
