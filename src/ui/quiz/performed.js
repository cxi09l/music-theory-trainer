/* ui/quiz/performed.js - what the performed answer modes have in common.
 *
 * A q.micTask question is answered by performing: singing, clapping or
 * tapping. Its mode's panel grades the take and reports
 * onResult(answer, scoreDetail, quality), where answer is q.answer for a pass
 * and any other choice for a miss. Below the panel, the question's choices
 * become self-report buttons, the fallback for when the microphone or tapping
 * isn't working. performedMode(def) completes a mode definition ({ id, rank,
 * claims, render }) with this shared behaviour.
 *
 * Public surface: global `MTT.ui.performedMode`.
 */
(function (global) {
  "use strict";

  function performedMode(def) {
    return Object.assign({
      mount: function (view, q, C, ctx, reveal, lockPlayback) {
        const stop = this.render(view, q, C, ctx, function (detected, scoreDetail, quality) {
          reveal(detected === q.answer ? "correct" : "wrong", null, scoreDetail, quality);
        }, lockPlayback);
        const selfReport = C.el(`<div class="mic-self-report"></div>`);
        selfReport.appendChild(C.el(`<span class="muted" style="font-size:.88em;display:block;margin-bottom:6px">Self-report (if the mic or tapping isn't working) - your answer affects which topics the app revisits, so be honest:</span>`));
        q.choices.forEach((choice) => {
          // innerHTML (not textContent) so choices carrying notation markup (the
          // clap task's rhythm patterns) render as glyphs, not literal tags.
          const sb = document.createElement("button");
          sb.type = "button";
          sb.className = "btn ghost";
          sb.innerHTML = choice;
          sb.addEventListener("click", () => {
            reveal(choice === q.answer ? "correct" : "wrong", null);
          });
          selfReport.appendChild(sb);
        });
        view.appendChild(selfReport);
        return { stop, choiceButtons: [], idkBtn: null };
      },
      // Singing/memory tasks (micTask) are where a slower repeat is most
      // requested - the learner is trying to capture exact pitches/rhythm,
      // not just recognise a sound.
      slowReplay: true,
      numberKeys: false,
      // Mic tasks are graded by pitch, not the two-option self-report sentinel,
      // so their choice count would misfire the guard - omit it there.
      countsChoices: false,
      unscoredConfidence: 0.5,
      // Mic tasks are graded by pitch/rhythm rather than a literal answer choice
      // (see the verdict text below), so "your answer"/"correct answer" fall
      // back to the note/interval score detail rather than the self-report
      // sentinel.
      yourAnswer: function (kind, pickedBtn, scoreDetail) {
        return scoreDetail || "(self-reported miss)";
      },
      correctAnswer: function () { return "(sung/tapped task)"; },
      // Mic tasks grade against a self-report sentinel ("I sang the phrase"),
      // not a real answer choice, so it reads as nonsense to echo it back
      // ("the answer is I sang the phrase"). Show the actual note/interval
      // score instead when we have one (from the sung attempt); the plain
      // self-report buttons carry no such detail, so fall back to a bare
      // "Not quite" there.
      verdict: function (kind, q, scoreDetail) {
        return kind === "wrong"
          ? `<span class="no">✗ Not quite</span>${scoreDetail ? ` - ${scoreDetail}.` : ""}`
          : `<span class="idk-label">The answer is <b>${q.answer}</b>.</span>`;
      },
      missAnnouncement: function (q, scoreDetail) {
        return "Not quite. " + (scoreDetail ? scoreDetail + ". " : "");
      },
      // Echo/memory tasks hide the notation during the test (it's an ear test);
      // reveal it now so the learner can see what they were meant to sing.
      revealHtml: function (q) {
        return q.micTask.revealStaffHtml
          ? `<div class="why-line">Here's what it was:${q.micTask.revealStaffHtml}</div>` : "";
      },
    }, def);
  }

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.performedMode = performedMode;
  if (typeof module !== "undefined" && module.exports) module.exports = performedMode;
})(typeof globalThis !== "undefined" ? globalThis : this);
