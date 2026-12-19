/* ui/quiz/multi-echo.js - the multi-phrase echo answer mode.
 *
 * Answers a q.micTask of type "multiEcho": several phrases, each heard then
 * sung back through the sung-phrase mode, scored together.
 *
 * Registers answer mode "multiEcho" in `MTT.ui.answerModes`.
 */
(function (global) {
  "use strict";

  function sequenceMode() { return global.MTT.ui.answerModes.byId("sequence"); }

  function SG() { return global.MTT.singGrade; }

  // Multi-echo variant: presents q.micTask.phrases (an array of phrase
  // descriptors) one at a time, each played then sung back. After all phrases
  // are scored the learner sees an overall result and a single "Score it" button
  // that advances the quiz with the combined outcome.
  //
  // Each phrase descriptor: { targets, durations, audioFn, autoPlayAndRespondMs,
  //   toleranceSemitones, useFlats, revealStaffHtml }
  function renderMultiEcho(view, q, C, ctx, onResult, lockPlayback) {
    const phrases = q.micTask.phrases;
    const N = phrases.length;
    const ai = global.MTT && global.MTT.audioInput;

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

    if (!ai || !ai.isAvailable()) {
      // Without a mic the phrases can still be practised on the piano in turn;
      // self-report below scores the question.
      let stopPractice = null;
      const practise = function (idx) {
        if (stopPractice) stopPractice();
        panel.innerHTML = "";
        panel.appendChild(phraseCounter(idx));
        stopPractice = sequenceMode().render(panel, phraseQuestion(idx), C, ctx, function () {}, lockPlayback);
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
          const { correct, pass, quality } = SG().gradePhrases(phraseResults, { passFraction: sequenceMode().passFraction });
          const allGood = correct === N;
          panel.appendChild(C.el(
            `<p class="seq-score ${allGood ? "ok" : correct > 0 ? "part" : "bad"}">${correct} of ${N} phrases correct</p>`
          ));
          const details = phraseResults
            .map(function (r, i) { return r.scoreDetail ? ("Phrase " + (i + 1) + ": " + r.scoreDetail) : null; })
            .filter(Boolean).join("; ");
          row.appendChild(C.button("Score it", function () {
            onResult(
              pass ? q.answer : q.choices.find(function (c) { return c !== q.answer; }),
              details || null,
              quality
            );
          }, { className: pass ? "" : "ghost" }));
        }

        if (!actRow) panel.appendChild(row);
      }, lockPlayback);
    }

    showPhrase(0);
    return stopActive;
  }

  const mode = global.MTT.ui.answerModes.register(global.MTT.ui.performedMode({
    id: "multiEcho",
    rank: 20,
    claims: function (q) { return !!q.micTask && q.micTask.type === "multiEcho"; },
    render: renderMultiEcho,
  }));

  if (typeof module !== "undefined" && module.exports) module.exports = mode;
})(typeof globalThis !== "undefined" ? globalThis : this);
