/* ui/quiz/multi-echo.js - the multi-phrase echo answer mode.
 *
 * Answers a q.micTask of type "multiEcho": several phrases, each heard then
 * sung back through the sung-phrase mode, scored together.
 *
 * Registers answer mode "multiEcho" in ui/quiz/answer-modes.js; ui/views/quiz.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import SG from "../../sing-grade.js";
import answerModes from "./answer-modes.js";
import takes from "./takes.js";
import performedMode from "./performed.js";

function sequenceMode() { return answerModes.byId("sequence"); }

// Multi-echo variant: presents q.micTask.phrases (an array of phrase
// descriptors) one at a time, each played then sung back. After all phrases
// are scored the learner sees an overall result and a single "Score it" button
// that advances the quiz with the combined outcome.
//
// Each phrase descriptor: { targets, durations, audioFn, autoPlayAndRespondMs,
//   toleranceSemitones, useFlats, revealStaffHtml }
//
// opts.quiet (exam conditions) records each phrase's first take without
// showing it and moves straight on to the next phrase; until the last,
// opts.onProgress(answer, detail, quality) reports the set so far, the
// phrases still to come counting as missed. Other opts go to the sung-phrase
// mode.
function renderMultiEcho(view, q, C, ctx, onResult, lockPlayback, opts) {
  const quiet = !!(opts && opts.quiet);
  const phrases = q.micTask.phrases;
  const N = phrases.length;

  const panel = C.el(`<div class="mic-panel mic-multi-echo-panel"></div>`);
  view.appendChild(panel);

  // Sub-question for one phrase: wire audioFn as the question audio so that
  // renderMicSequence's "Hear & respond" auto-play path works normally.
  function phraseQuestion(idx) {
    const phrase = phrases[idx];
    return Object.assign({}, q, {
      audio: phrase.audioFn,
      micTask: {
        type: "sequence",
        targets: phrase.targets,
        autoPlayAndRespondMs: phrase.autoPlayAndRespondMs,
        toleranceSemitones: phrase.toleranceSemitones,
        durations: phrase.durations,
        useFlats: phrase.useFlats,
        revealStaffHtml: phrase.revealStaffHtml,
      },
    });
  }

  function phraseCounter(idx) {
    return C.el(`<p class="mic-echo-counter muted" style="font-size:.85em;margin:0 0 .4em">Phrase ${idx + 1} of ${N}</p>`);
  }

  if (takes.micOff(opts)) {
    // Without a mic the phrases can still be practised on the piano in turn;
    // self-report below scores the question.
    let stopPractice = null;
    const practise = function (idx) {
      if (stopPractice) stopPractice();
      panel.innerHTML = "";
      panel.appendChild(phraseCounter(idx));
      stopPractice = sequenceMode().render(panel, phraseQuestion(idx), C, ctx, function () {}, lockPlayback, { noMic: true });
      if (idx < N - 1) {
        const row = C.el(`<div class="seq-btn-row"></div>`);
        row.appendChild(C.button(`Phrase ${idx + 2} of ${N} →`, function () { practise(idx + 1); }, { className: "ghost" }));
        panel.appendChild(row);
      }
    };
    practise(0);
    return function () { if (stopPractice) stopPractice(); };
  }

  let activeStop = null;
  const phraseResults = []; // { correct: bool, scoreDetail: string|null, quality: number }

  function stopActive() {
    if (activeStop) { try { activeStop(); } catch { /* ok */ } activeStop = null; }
  }

  function showPhrase(idx) {
    stopActive();
    panel.innerHTML = "";

    panel.appendChild(phraseCounter(idx));

    activeStop = sequenceMode().render(panel, phraseQuestion(idx), C, ctx, function (phraseAnswer, scoreDetail, quality) {
      phraseResults.push({
        correct: phraseAnswer === q.answer,
        scoreDetail: scoreDetail || null,
        quality: typeof quality === "number" ? quality : (phraseAnswer === q.answer ? 1 : 0),
      });
      stopActive();

      if (quiet) {
        const missed = phrases.slice(phraseResults.length).map(function () { return { correct: false, scoreDetail: "not sung", quality: 0 }; });
        const all = phraseResults.concat(missed);
        const { pass, quality } = SG.gradePhrases(all, { passFraction: sequenceMode().passFraction });
        const details = all.map(function (r, i) { return "Phrase " + (i + 1) + ": " + (r.scoreDetail || "matched"); }).join("; ");
        if (idx < N - 1) {
          if (opts.onProgress) opts.onProgress(takes.verdict(q, pass), details, quality);
          showPhrase(idx + 1);
          return;
        }
        onResult(takes.verdict(q, pass), details, quality);
        return;
      }

      // Replace the "Score it / Try again" row with a navigation button.
      const actRow = panel.querySelector(".seq-btn-row");
      if (actRow) actRow.innerHTML = "";
      const row = actRow || C.el(`<div class="seq-btn-row"></div>`);

      if (idx < N - 1) {
        row.appendChild(C.button(`Phrase ${idx + 2} of ${N} →`, function () {
          showPhrase(idx + 1);
        }));
      } else {
        // All phrases done — show summary and final "Score it".
        const { correct, pass, quality } = SG.gradePhrases(phraseResults, { passFraction: sequenceMode().passFraction });
        const allGood = correct === N;
        panel.appendChild(C.el(
          `<p class="seq-score ${allGood ? "ok" : correct > 0 ? "part" : "bad"}">${correct} of ${N} phrases correct</p>`
        ));
        const details = phraseResults
          .map(function (r, i) { return r.scoreDetail ? ("Phrase " + (i + 1) + ": " + r.scoreDetail) : null; })
          .filter(Boolean).join("; ");
        row.appendChild(C.button("Score it", function () {
          onResult(
            takes.verdict(q, pass),
            details || null,
            quality
          );
        }, { className: pass ? "" : "ghost" }));
      }

      if (!actRow) panel.appendChild(row);
    }, lockPlayback, opts);
  }

  showPhrase(0);
  return stopActive;
}

const mode = answerModes.register(performedMode({
  id: "multiEcho",
  rank: 20,
  claims: function (q) { return !!q.micTask && q.micTask.type === "multiEcho"; },
  render: renderMultiEcho,
}));

export default mode;
