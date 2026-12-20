/* ui/quiz/takes.js - shared plumbing for timed takes in answer modes.
 *
 * Waiting for the piano sound to load, cancelling playback, watching for sound
 * that would spoil a microphone take, explaining microphone failures, and the
 * microphone take lifecycle (micTake) shared by the sung and clapped modes.
 *
 * Default export: the module's API object.
 */
import audioInput from "../../audio-input.js";
import pianoCapture from "./piano-capture.js";

const { connectedPiano } = pianoCapture;

// Why getUserMedia failed, keyed on the DOM exception name: "blocked",
// "missing" or "other".
function micErrorKind(err) {
  const name = err && err.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "blocked";
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return "missing";
  return "other";
}

// A recovery-oriented message for a getUserMedia failure, so the user is told
// what to actually do.
const MIC_ERROR_TEXT = {
  blocked: "Microphone blocked — allow mic access for this site in your browser settings, then try again. You can also self-report below.",
  missing: "No microphone found — connect one, or use self-report below.",
  other: "Could not access the microphone — use self-report below.",
};
function micErrorMessage(err) {
  return MIC_ERROR_TEXT[micErrorKind(err)];
}

// The microphone can't tell the learner from sound in the room, so a take
// that overlapped app playback or (for singing) a piano note is not scored.
const BLEED_TEXT = {
  playback: "The app played sound while the mic was listening, so this take can't be scored. Try again and let the mic hear only you.",
  piano: "The piano sounded while the mic was listening, so this take can't be scored as singing. Find the notes first, then sing without playing.",
};

// Calls onBleed("playback" | "piano") whenever the app starts a sound or,
// with watchPiano, a connected MIDI piano plays a note. Returns a stop
// function.
function watchBleed(ctx, watchPiano, onBleed) {
  const stops = [];
  if (ctx.audio && ctx.audio.onSound) stops.push(ctx.audio.onSound(function () { onBleed("playback"); }));
  const midi = watchPiano && connectedPiano(ctx);
  if (midi) stops.push(midi.subscribe(function (e) { if (e.type === "noteon") onBleed("piano"); }));
  return function () { stops.forEach(function (stop) { stop(); }); };
}

// Best-effort: a stale audio graph that can't be cancelled cleanly during
// rapid replays or view switches must not stop the next sound.
function silence(ctx) {
  if (ctx.audio && ctx.audio.cancel) { try { ctx.audio.cancel(); } catch { /* ok */ } }
}

// Timed tasks open their response window a fixed time after the prompt
// starts, so they must not start it while the piano is still loading.
// Resolves false if the wait is cancelled (the view went away).
function soundReady(ctx, statusEl) {
  if (!ctx.audio || !ctx.audio.ready) return Promise.resolve(true);
  statusEl.textContent = "Loading piano sound…";
  return ctx.audio.ready();
}

// The microphone side of one sung or clapped take: the timers, bleed watch
// and detector it holds open, and the lock on the question's replay buttons
// and the mode's piano button (`pianoButton`) while it runs. The mode resets
// `finished` to start a new take. onStop runs once the take's devices are
// closed, before the controls unlock.
function micTake(lockPlayback, onStop) {
  const take = {
    finished: false,
    pianoButton: null,
    openTimer: null,
    maxTimer: null,
    stopBleedWatch: null,
    stopDetector: null,
  };

  take.lock = function (locked) {
    if (lockPlayback) lockPlayback(locked);
    if (take.pianoButton) take.pianoButton.disabled = locked;
  };

  take.stop = function () {
    if (take.openTimer) { clearTimeout(take.openTimer); take.openTimer = null; }
    if (take.maxTimer) { clearTimeout(take.maxTimer); take.maxTimer = null; }
    if (take.stopBleedWatch) { take.stopBleedWatch(); take.stopBleedWatch = null; }
    if (take.stopDetector) { try { take.stopDetector(); } catch { /* ok */ } take.stopDetector = null; }
    if (onStop) onStop();
    take.lock(false);
  };

  // Ends the take; false if it had already ended.
  take.end = function () {
    if (take.finished) return false;
    take.finished = true;
    take.stop();
    return true;
  };

  take.teardown = function () {
    take.finished = true;
    take.stop();
  };

  // Opens the mic with start(), which resolves to the detector's stop
  // function. Resolves true once listening, or false if the take ended
  // meanwhile or access failed (onError(err) runs after the unlock).
  take.listen = async function (start, onError) {
    try {
      const stopTake = await start();
      if (take.finished) { stopTake(); return false; }
      take.stopDetector = stopTake;
      return true;
    } catch (err) {
      take.lock(false);
      onError(err);
      return false;
    }
  };

  return take;
}

// Whether a mode must do without the microphone: the browser has none, or
// opts.noMic says it is not to be used.
function micOff(opts) {
  return !audioInput.isAvailable() || !!(opts && opts.noMic);
}

// Reports a microphone failure to opts.onMicError(err) where the caller
// takes it, otherwise as a message in statusEl.
function reportMicError(opts, statusEl, err) {
  if (opts && opts.onMicError) opts.onMicError(err);
  else statusEl.textContent = micErrorMessage(err);
}

// Resolves true when a take may go on to play its music. A caller that
// counts playings takes opts.onMicError, and for it the microphone is opened
// first, so a failure costs no playing.
async function micFirst(opts, statusEl) {
  if (!(opts && opts.onMicError)) return true;
  const err = await audioInput.probe();
  if (err) reportMicError(opts, statusEl, err);
  return !err;
}

// Plays q.audio and returns how long its music is held back by a lead-in
// (the exam simulation's q.audio returns { leadMs }), so a take waits for it.
function playMusic(q) {
  try {
    const r = q.audio();
    return r && Number.isFinite(r.leadMs) ? r.leadMs : 0;
  } catch {
    return 0;
  }
}

// What a performed answer reports: the answer when it passed, otherwise the
// other self-report choice.
function verdict(q, pass) {
  return pass ? q.answer : q.choices.find(function (c) { return c !== q.answer; });
}

// Under exam conditions a take is not shown or retried: it is recorded as it
// stands.
function recordQuietly(resultEl, startBtn, report) {
  resultEl.innerHTML = `<p class="seq-score">Take recorded.</p>`;
  resultEl.hidden = false;
  if (startBtn) startBtn.disabled = true;
  report();
}

const api = { micErrorKind, micErrorMessage, BLEED_TEXT, watchBleed, silence, soundReady, micTake, micOff, reportMicError, micFirst, playMusic, verdict, recordQuietly };

export default api;
