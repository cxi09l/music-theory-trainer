/* ui/quiz/clap.js - the clap-back answer mode.
 *
 * Answers a q.micTask of type "clap" by clapping a heard rhythm into the
 * microphone, or tapping it on a piano key.
 *
 * Registers answer mode "clap" in ui/quiz/answer-modes.js; ui/views/quiz.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import audioInput from "../../audio-input.js";
import RG from "../../rhythm-grade.js";
import answerModes from "./answer-modes.js";
import pianoCapture from "./piano-capture.js";
import takes from "./takes.js";
import performedMode from "./performed.js";

const { pianoInput, capturePiano } = pianoCapture;
const { BLEED_TEXT, watchBleed, silence, soundReady, micTake, micOff, reportMicError, micFirst, playMusic, verdict, recordQuietly } = takes;

// Clap-back variant (type "clap"): play a target rhythm, then open the mic and
// grade the clapped-back rhythm against the target inter-onset intervals via
// energy-envelope onset detection (audio-input.js's startOnsetDetection feeding
// rhythm-grade.js's detectOnsets/gradeClap). When the mic is unavailable the panel
// steps aside and the self-report choices act as a match-the-notation fallback.
//
// task = { type:"clap", targetIOIs, beatsPerBar, autoPlayAndRespondMs }; the
// rhythm plays via the question's top-level q.audio. opts.quiet (exam
// conditions) records the first take without showing it; opts.noMic does
// without the microphone; opts.onMicError takes a microphone failure
// (takes.micFirst).
function renderClap(view, q, C, ctx, onResult, lockPlayback, opts) {
  const quiet = !!(opts && opts.quiet);
  const task = q.micTask;
  const ai = audioInput;

  const SILENCE_MS = 900;       // trailing silence that ends the take
  const MAX_LISTEN_MS = 12000;  // hard cap so an open mic can't stay live forever
  // A held note inside the pattern is silent for its whole length, so the
  // take must wait longer than the longest gap before calling it finished.
  const quietMs = Math.max(SILENCE_MS, Math.max.apply(null, task.targetIOIs.concat([0])) * 1.5);

  let listening = false;
  const take = micTake(lockPlayback, function () { listening = false; });
  let hasClapped = false;
  let lastLoudT = 0;
  let maxEnergy = 0;
  let frames = [];

  const panel = C.el(`<div class="mic-panel mic-clap-panel"></div>`);
  const statusEl = C.el(`<p class="mic-status" aria-live="polite" aria-atomic="true"></p>`);
  const pulseDot = C.el(`<div class="clap-pulse" aria-hidden="true"></div>`);
  const resultEl = C.el(`<div class="mic-seq-result"></div>`);
  resultEl.hidden = true;

  const piano = pianoInput(ctx, C, { from: 60, to: 72 });
  let cancelPiano = null;
  let startBtn = null;

  function voidTake(reason) {
    if (!take.end()) return;
    startBtn.disabled = false;
    startBtn.textContent = "▶ Hear & clap back";
    pulseDot.classList.remove("clap-pulse-hit");
    statusEl.textContent = "";
    resultEl.innerHTML = `<p class="seq-score bad">${BLEED_TEXT[reason]}</p>`;
    resultEl.hidden = false;
  }

  function teardown() {
    take.teardown();
    if (cancelPiano) { cancelPiano(); cancelPiano = null; }
  }

  // Tapping the rhythm on a piano key exercises the same skill as clapping it,
  // so a piano take is graded and scored like a clapped one.
  function pianoTapBtn() {
    const btn = take.pianoButton = C.button("🎹 Hear & tap it on the piano", async function () {
      if (cancelPiano) cancelPiano();
      btn.disabled = true;
      resultEl.hidden = true;
      if (!(await soundReady(ctx, statusEl))) { btn.disabled = false; return; }
      statusEl.textContent = "Listen carefully…";
      silence(ctx);
      const leadMs = playMusic(q);
      cancelPiano = capturePiano(piano.source(), {
        delayMs: (task.autoPlayAndRespondMs || 1500) + leadMs,
        quietMs: quietMs,
        maxMs: MAX_LISTEN_MS,
        onStart: function () { statusEl.textContent = "Tap the rhythm on any key, then stop."; },
        onNote: function () { statusEl.textContent = "Tapping…"; },
        onDone: function (take) {
          cancelPiano = null;
          btn.disabled = false;
          statusEl.textContent = "";
          showResult(RG.gradeClap(task.targetIOIs, take.onsets));
        },
      });
    }, { className: "ghost" });
    const wrap = C.el(`<div class="piano-tap"></div>`);
    wrap.appendChild(btn);
    wrap.appendChild(piano.host);
    return wrap;
  }

  if (micOff(opts)) {
    panel.appendChild(C.el(`<p class="muted" style="font-size:.9em">Microphone not available, so tap it on the piano or pick the matching rhythm below instead.</p>`));
    panel.appendChild(pianoTapBtn());
    panel.appendChild(statusEl);
    panel.appendChild(resultEl);
    view.appendChild(panel);
    return teardown;
  }

  startBtn = document.createElement("button");
  startBtn.className = "btn mic-start-btn";
  startBtn.type = "button";
  startBtn.textContent = "▶ Hear & clap back";

  function onFrame(f) {
    if (!listening || take.finished) return;
    frames.push(f.energy);
    if (f.energy > maxEnergy) maxEnergy = f.energy;
    const loud = f.energy >= Math.max(0.02, maxEnergy * 0.1);
    if (loud !== pulseDot.classList.contains("clap-pulse-hit")) pulseDot.classList.toggle("clap-pulse-hit", loud);
    if (loud) {
      if (!hasClapped) statusEl.textContent = "Clapping…";
      hasClapped = true;
      lastLoudT = f.t;
    } else if (hasClapped && f.t - lastLoudT >= quietMs) { finishAttempt(); }
  }

  function finishAttempt() {
    if (!take.end()) return;
    startBtn.disabled = false;
    startBtn.textContent = "▶ Play again & clap";
    pulseDot.classList.remove("clap-pulse-hit");
    statusEl.textContent = "";
    const hopMs = ai.ONSET_HOP_MS || 16;
    const onsets = RG.detectOnsets(frames, { hopMs: hopMs });
    showResult(RG.gradeClap(task.targetIOIs, onsets));
  }

  function beginListening() {
    return take.listen(function () { return ai.startOnsetDetection(onFrame); }, function (err) {
      startBtn.disabled = false;
      startBtn.textContent = "▶ Hear & clap back";
      reportMicError(opts, statusEl, err);
    });
  }

  startBtn.addEventListener("click", async function () {
    startBtn.disabled = true;
    take.lock(true);
    if (cancelPiano) { cancelPiano(); cancelPiano = null; }
    take.finished = false; listening = false; hasClapped = false;
    maxEnergy = 0; frames = []; lastLoudT = 0;
    resultEl.hidden = true;
    if (!(await soundReady(ctx, statusEl)) || !(await micFirst(opts, statusEl))) {
      startBtn.disabled = false;
      take.lock(false);
      return;
    }
    startBtn.textContent = "▶ Playing…";
    statusEl.textContent = "Listen carefully…";
    silence(ctx);
    const leadMs = playMusic(q);

    // Open the mic only after playback ends: on Android getUserMedia ducks any
    // sound currently playing, even on a separate context.
    take.openTimer = globalThis.setTimeout(async function () {
      take.openTimer = null;
      if (take.finished) return;
      startBtn.textContent = "🎤 Opening mic…";
      if (!(await beginListening())) return;
      frames = []; hasClapped = false; maxEnergy = 0;
      listening = true;
      // Piano taps through the speakers are the rhythm itself, so only app
      // playback voids a clap take.
      take.stopBleedWatch = watchBleed(ctx, false, voidTake);
      take.maxTimer = globalThis.setTimeout(finishAttempt, MAX_LISTEN_MS);
      startBtn.textContent = "👏 Clap now!";
      statusEl.textContent = "Clap the rhythm back, then stop.";
    }, (task.autoPlayAndRespondMs || 1500) + leadMs);
  });

  function showResult(res) {
    if (quiet) {
      teardown();
      if (take.pianoButton) take.pianoButton.disabled = true;
      recordQuietly(resultEl, startBtn, () => onResult(verdict(q, res.pass), res.feedback, res.total ? res.matched / res.total : (res.pass ? 1 : 0)));
      return;
    }
    let html = `<p class="seq-score ${res.pass ? "ok" : res.matched > 0 ? "part" : "bad"}">${res.feedback}</p>`;
    if (res.total > 0) {
      html += `<p class="muted" style="font-size:.8em">${res.matched} of ${res.total} inter-clap gaps in time · ${res.detectedOnsets} claps detected.</p>`;
    }
    resultEl.innerHTML = html;
    resultEl.hidden = false;

    const detail = res.pass ? null : res.feedback;
    const actRow = C.el(`<div class="seq-btn-row"></div>`);
    actRow.appendChild(C.button("↺ Try again", function () {
      resultEl.hidden = true; actRow.remove();
      if (startBtn) startBtn.textContent = "▶ Hear & clap back";
      statusEl.textContent = "";
    }));
    actRow.appendChild(C.button("Score it", function () {
      teardown();
      onResult(verdict(q, res.pass), detail);
    }, { className: res.pass ? "" : "ghost" }));
    panel.appendChild(actRow);
  }

  panel.appendChild(startBtn);
  panel.appendChild(pianoTapBtn());
  panel.appendChild(pulseDot);
  panel.appendChild(statusEl);
  panel.appendChild(resultEl);
  view.appendChild(panel);
  return teardown;
}

const mode = answerModes.register(performedMode({
  id: "clap",
  rank: 20,
  claims: function (q) { return !!q.micTask && q.micTask.type === "clap"; },
  render: renderClap,
}));

export default mode;
