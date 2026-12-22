/* ui/quiz/question.js - the parts of a question every practising view shows:
 * its prompt, its sound, and the feedback once it has been answered.
 *
 * Default export: the module's API object.
 *   promptEl(C, q)                  the prompt, with its text alternative
 *   playAudio(ctx, q, slower)       plays its sound, cutting off any other
 *   playback(ctx, view, q, mode)    adds its play buttons to `view` and plays it
 *        once; with sound off, offers to turn it on. Returns the buttons.
 *   slip(ctx, q, picked) -> { ids, html }: what a wrong choice gets wrong, from
 *        its diagnosis (with its misconception ids) or else its own note
 *   reveal({ C, q, mode, answer, kind, tries, scoreDetail, slipHtml, lateNote })
 *        locks the answer controls and returns the feedback element.
 *        `slipHtml` explains the first answer, and `lateNote` follows "Got it
 *        on try 2."
 */
import audio from "../../audio.js";
import audioPiano from "../../audio-piano.js";
import modes from "./answer-modes.js";
import takes from "./takes.js";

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

function safe(fn) {
  try { fn(); } catch { /* audio failures must not break the question */ }
}

function playAudio(ctx, q, slower) {
  takes.silence(ctx);
  if (slower) withStretchedAudio(SLOW_REPLAY_FACTOR, function () { safe(q.audio); });
  else safe(q.audio);
}

function promptEl(C, q) {
  const prompt = C.el(`<div class="quiz-prompt"></div>`);
  prompt.innerHTML = q.prompt;
  if (q.a11yText) {
    prompt.setAttribute("aria-label", q.a11yText);
    prompt.setAttribute("role", "group");
  }
  return prompt;
}

function playback(ctx, view, q, mode) {
  const C = ctx.C;
  if (!q.audio) return [];
  const play = C.playButton("Hear it", () => playAudio(ctx, q));
  play.setAttribute("aria-label", "Replay the sound for this question");
  view.appendChild(play);
  const buttons = [play];
  if (mode.slowReplay) {
    const slow = C.playButton("Replay slower", () => playAudio(ctx, q, true));
    slow.setAttribute("aria-label", "Replay the sound more slowly");
    slow.style.marginLeft = "8px";
    view.appendChild(slow);
    buttons.push(slow);
  }
  if (ctx.audio.isEnabled()) {
    playAudio(ctx, q);
    return buttons;
  }
  // Sound is off — this is a listening task, so say so and offer one-tap
  // enable rather than leaving a silent, unusable question.
  const notice = C.el(`<div class="sound-off-note" role="status" style="margin-top:10px;font-size:.9em"></div>`);
  notice.appendChild(C.el(`<span class="muted">🔇 Sound is off — this is a listening task. </span>`));
  notice.appendChild(C.button("Turn sound on", () => {
    ctx.audio.setEnabled(true);
    ctx.store.setSetting("sound", true);
    ctx.audio.unlock();
    notice.remove();
    playAudio(ctx, q);
  }, { className: "ghost" }));
  view.appendChild(notice);
  return buttons;
}

function slip(ctx, q, picked) {
  let diag = null;
  try { diag = ctx.diagnose.diagnose(q, picked); } catch { /* feedback goes on without it */ }
  return diag || { ids: [], html: (q.meta.choiceNotes || {})[picked] || "" };
}

function reveal({ C, q, mode, answer, kind, tries, scoreDetail, slipHtml, lateNote = "" }) {
  answer.choiceButtons.forEach((c) => {
    c.disabled = true;
    if (c._choice === q.answer) c.classList.add("correct");
  });
  if (answer.idkBtn) answer.idkBtn.disabled = true;

  const correct = kind === "correct";
  const lateText = correct && tries > 1 ? [`Got it on try ${tries}.`, lateNote].filter(Boolean).join(" ") : "";
  const verdict = correct ? `<span class="ok">✓ ${lateText || "Correct"}</span>` : mode.verdict(kind, q, scoreDetail);
  const slipLine = slipHtml ? `<div class="why-line diag-line">${tries > 1 ? "<b>Your first answer:</b> " : ""}${slipHtml}</div>` : "";
  const why = q.explanation ? `<div class="why-line">${q.explanation}</div>` : "";
  const cls = correct ? "good" : kind === "wrong" ? "bad" : "idk";
  C.announce((correct ? (lateText || "Correct.") + " " : mode.missAnnouncement(q, scoreDetail))
    + (q.explanation ? modes.stripTags(q.explanation) : ""));
  // Not a live region: the announcement speaks the verdict once.
  return C.el(`<div class="reveal feedback ${cls}">${verdict}${slipLine}${why}${mode.revealHtml(q)}</div>`);
}

const api = { promptEl, playAudio, playback, slip, reveal };

export default api;
