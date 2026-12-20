/* ui/quiz/mic-sequence.js - the sung-phrase answer mode.
 *
 * Answers a q.micTask question (type "sequence", and any micTask type no other
 * mode claims) by singing a phrase into the microphone, scored by pitch
 * detection. A connected or on-screen piano offers an unscored practice take,
 * or, where micTask.mayPlay says the exam lets the phrase be played back, a
 * piano take scored the same way as a sung one.
 *
 * Registers answer mode "sequence" in ui/quiz/answer-modes.js; ui/views/quiz.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import music from "../../music.js";
import notation from "../../notation.js";
import audioInput from "../../audio-input.js";
import SG from "../../sing-grade.js";
import answerModes from "./answer-modes.js";
import pianoCapture from "./piano-capture.js";
import takes from "./takes.js";
import performedMode from "./performed.js";

const { pianoInput, keyboardRange, capturePiano } = pianoCapture;
const { BLEED_TEXT, watchBleed, silence, soundReady, micTake, micOff, reportMicError, micFirst, playMusic, verdict, recordQuietly } = takes;

// Fraction of a sung phrase's notes that must match (with the final note
// landing) for the take to count as correct - graded credit so near-success
// is rewarded rather than scored identically to singing nothing.
const PASS_FRACTION = 0.8;

function exactMidi(midi, cents) { return midi + (cents || 0) / 100; }

const NO_TAKE_TEXT = {
  silent: "No singing detected. Check the microphone and sing a little louder.",
  unclear: "Heard sound but no steady pitch. Sing each note on a clear \"la\", closer to the mic.",
  short: "Only caught part of the phrase. Sing every note, then pause.",
};
const TIMING_CELL = {
  ok: { cls: "match", label: "✓" },
  long: { cls: "miss", label: "long" },
  short: { cls: "miss", label: "short" },
};
// The last note's length is not judged, so its cell stays blank.
const UNTIMED_CELL = { cls: "exp", label: "–" };
// Below this combined score a failed take is shown as a clear miss rather
// than a partial one.
const PARTIAL_SCORE_MIN = 0.3;

// Sequence variant: play phrase → listen → score.
//
// If task.autoPlayAndRespondMs is set (echo tasks): one "Hear & respond" button
// plays q.audio() then opens the mic automatically after playback ends. The mic
// is requested on the button click (user-gesture context) and gated by a
// `listening` flag; readings collected during playback are discarded so speaker
// bleed from the piano doesn't pollute the buffer.
//
// If not set (sight-singing): a plain "Start singing" button opens the mic.
//
// Segmentation and scoring live in sing-grade.js. When task.durations is set
// (echo, memory and metred sight-singing tasks), rhythm is graded alongside
// pitch; free-time sight-singing is graded on pitch only.
//
// task.targets = [{midi, name, staffHtml}, ...]
// task.reading (see content/aural/helpers.js clefReadings), where present,
// shows the phrase written out in a clef the learner picks, and swaps in that
// clef's targets.
//
// opts.quiet (exam conditions) records the first take without showing it,
// and leaves out the piano practice step (but not a piano answer).
// opts.noMic does without the microphone; opts.onMicError takes a
// microphone failure (takes.micFirst).
function renderMicSequence(view, q, C, ctx, onResult, lockPlayback, opts) {
  const quiet = !!(opts && opts.quiet);
  const task = q.micTask;
  const mayPlay = !!task.mayPlay;
  let targets = task.targets;
  const N = targets.length;
  const hasAutoPlay = !!(task.autoPlayAndRespondMs && q.audio);

  const SILENCE_READINGS = 15; // ~1.2 s at POLL_MS/poll, so a breath mid-phrase doesn't end the take
  const POLL_MS = 80;          // pitch detector polling interval in milliseconds (matches audio-input.js)
  const MIN_CLARITY = 0.78;
  const MAX_LISTEN_MS = 20000; // hard stop so an open mic can't stay live forever
  const PIANO_QUIET_MS = 2000;

  const take = micTake(lockPlayback);
  let listening = false; // gated: ignore readings during playback
  let hasSang = false;
  let silenceCount = 0;
  let readings = [];
  let startBtn = null;

  const panel = C.el(`<div class="mic-panel mic-sequence-panel"></div>`);
  const meter = C.pitchMeter("–", { levelOnly: true });
  const statusEl = C.el(`<p class="mic-status" aria-live="polite" aria-atomic="true"></p>`);
  const resultEl = C.el(`<div class="mic-seq-result"></div>`);
  resultEl.hidden = true;
  const clefButtons = [];
  // Where the exam lets the phrase be played back, a piano take answers the
  // question; otherwise playing it is a practice step only, shown but never
  // scored.
  const piano = pianoInput(ctx, C, function () { return keyboardRange(targets.map(function (t) { return t.midi; })); });
  let cancelPiano = null;

  if (task.reading && notation) {
    const picker = C.el(`<fieldset class="clef-picker"><legend>Read this phrase in</legend></fieldset>`);
    const controls = C.el(`<div class="seg" role="group" aria-label="Choose notation clef"></div>`);
    const staff = C.el(`<div class="staff-wrap sight-sing-staff"></div>`);
    const written = task.reading.written;
    const clefs = written.clefs;

    function selectClef(clef) {
      task.reading.clef = clef;
      const reading = task.reading.byClef[clef];
      const shown = Object.assign({}, written, { clef: clef, keySignature: written.keySignature || null, notes: reading.notes });
      delete shown.clefs;
      if (reading.targets !== targets) {
        targets = reading.targets;
        piano.reset();
      }
      staff.innerHTML = notation.staffHTML(shown);
      clefButtons.forEach(function (button) {
        const selected = button.dataset.clef === clef;
        button.classList.toggle("on", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
    }

    clefs.forEach(function (clef) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.clef = clef;
      button.textContent = clef.charAt(0).toUpperCase() + clef.slice(1);
      button.addEventListener("click", function () { selectClef(clef); });
      controls.appendChild(button);
      clefButtons.push(button);
    });
    picker.appendChild(controls);
    picker.appendChild(staff);
    panel.appendChild(picker);
    selectClef(clefs[0]);
  }

  function lockClefChoice(locked) {
    clefButtons.forEach(function (button) { button.disabled = locked; });
  }

  // End the take and score whatever was captured. Called on trailing silence,
  // or by the watchdog if the singer never stops (or never starts).
  function finishAttempt() {
    if (!take.end()) return;
    startBtn.classList.remove("mic-singing");
    startBtn.textContent = "🎤 Done";
    statusEl.textContent = "";
    const seg = SG.segment(readings, N, { hopMs: POLL_MS, minClarity: MIN_CLARITY });
    showResult(seg.notes, seg.notes ? null : NO_TAKE_TEXT[seg.reason], false);
  }

  function noteLabel(midi) {
    return music.midiToName(Math.round(midi), task.useFlats);
  }

  const tolerance = task.toleranceSemitones != null ? task.toleranceSemitones : SG.DEFAULT_TOLERANCE;

  function compareHTML(label, detected, g, noTakeText) {
    let html = `<div class="seq-compare">`;
    html += `<div class="seq-row"><span class="seq-row-label">Expected</span>`;
    targets.forEach(function (t, i) {
      html += `<span class="seq-note exp">${t.name}</span>`;
      if (i < targets.length - 1) html += `<span class="seq-arrow">→</span>`;
    });
    html += `</div><div class="seq-row"><span class="seq-row-label">${label}</span>`;
    if (!detected) {
      html += `<span class="muted" style="font-style:italic">${noTakeText}</span>`;
    } else {
      detected.forEach(function (note, i) {
        const cls = g.perNote[i] ? g.perNote[i].pitch : "miss";
        html += `<span class="seq-note ${cls}">${noteLabel(note.midi)}</span>`;
        if (i < detected.length - 1) html += `<span class="seq-arrow">→</span>`;
      });
    }
    html += `</div>`;
    if (detected && g.rhythm) {
      html += `<div class="seq-row seq-rhythm-row"><span class="seq-row-label">Rhythm</span>`;
      g.perNote.forEach(function (p, i) {
        const cell = TIMING_CELL[p.timing] || UNTIMED_CELL;
        html += `<span class="seq-note ${cell.cls}">${cell.label}</span>`;
        if (i < g.perNote.length - 1) html += `<span class="seq-arrow">→</span>`;
      });
      html += `</div>`;
    }
    return html + `</div>`;
  }

  // Where the exam lets the phrase be played back, the examiner names the key
  // and the first note.
  const PIANO_TEXT = mayPlay ? {
    note: `You may play it back on the piano instead of singing, as the exam allows.${task.key ? ` It is in ${task.key} and starts on ${targets[0].pitchName}.` : ""}`,
    hear: "🎹 Hear & play it back",
    noMic: "Microphone not available, so play it on the piano or report how it went below.",
  } : {
    note: "Practice step: find the phrase on the piano, then sing it. Only singing is scored, as in the exam.",
    hear: "🎹 Hear & find it on the piano",
    noMic: "Microphone not available — use self-report below.",
  };
  function pianoEl() {
    const box = C.el(`<div class="piano-practice"></div>`);
    box.appendChild(C.el(`<p class="muted piano-practice-note">${PIANO_TEXT.note}</p>`));
    const status = C.el(`<p class="mic-status" aria-live="polite" aria-atomic="true"></p>`);
    const result = mayPlay ? null : C.el(`<div class="mic-seq-result piano-practice-result" hidden></div>`);
    const label = hasAutoPlay ? PIANO_TEXT.hear : "🎹 Play it on the piano";
    const btn = take.pianoButton = C.button(label, async function () {
      if (cancelPiano) cancelPiano();
      btn.disabled = true;
      lockClefChoice(true);
      if (result) result.hidden = true;
      else clearResult();
      let leadMs = 0;
      if (hasAutoPlay) {
        if (!(await soundReady(ctx, status))) { btn.disabled = false; lockClefChoice(false); return; }
        status.textContent = "Listen carefully…";
        leadMs = playMusic(q);
      }
      cancelPiano = capturePiano(piano.source(), {
        delayMs: hasAutoPlay ? task.autoPlayAndRespondMs + leadMs : 0,
        quietMs: PIANO_QUIET_MS,
        maxMs: MAX_LISTEN_MS,
        onStart: function () { status.textContent = "Play the phrase, then stop."; },
        onNote: function (e, n) { status.textContent = `${n} of ${N} notes…`; },
        onDone: function (take) {
          cancelPiano = null;
          btn.disabled = false;
          lockClefChoice(false);
          status.textContent = "";
          const played = take.notes.length ? take.notes : null;
          if (mayPlay) {
            showResult(played, played ? null : "No notes played.", true);
            return;
          }
          const g = gradeTake(played);
          let html = compareHTML("You played", played, g, "No notes played.");
          if (played) html += `<p class="seq-feedback">${g.feedback}</p>`;
          html += `<p class="muted" style="font-size:.8em;margin:.3em 0 0">Practice only. Now sing it to score the question.</p>`;
          result.innerHTML = html;
          result.hidden = false;
        },
      });
    }, { className: "ghost" });
    box.appendChild(btn);
    box.appendChild(piano.host);
    box.appendChild(status);
    if (result) box.appendChild(result);
    return box;
  }
  if (mayPlay || !quiet) panel.appendChild(pianoEl());

  function teardown() {
    take.teardown();
    if (cancelPiano) cancelPiano();
  }

  function gradeTake(notes) {
    return SG.grade(notes, {
      midis: targets.map(function (t) { return t.midi; }),
      durations: task.durations,
      tolerance: tolerance,
    }, { passFraction: PASS_FRACTION });
  }

  // A take not yet scored leaves its result and buttons behind; a new take
  // clears them.
  function clearResult() {
    resultEl.hidden = true;
    const row = panel.querySelector(".seq-btn-row");
    if (row) row.remove();
  }

  function showResult(detected, noTakeText, played) {
    const g = gradeTake(detected);
    let html = compareHTML(played ? "You played" : "You sang", detected, g, noTakeText);

    // Plain-text score summary, reused both in the panel and (on a wrong
    // result) in the question's reveal feedback.
    const summaryParts = [];
    if (detected) {
      const n = g.pitch.total;
      summaryParts.push(g.pitch.matched === n ? `All ${n} notes correct` : `${g.pitch.matched} of ${n} notes matched`);
      if (g.intervals.total > 0) summaryParts.push(`${g.intervals.matched}/${g.intervals.total} intervals correct`);
      if (g.rhythm) summaryParts.push(`${g.rhythm.matched}/${g.rhythm.total} note lengths in time`);
      let cls = "bad";
      if (g.pass) cls = "ok";
      else if (g.combined > PARTIAL_SCORE_MIN) cls = "part";
      html += `<p class="seq-score ${cls}">${summaryParts.join(" · ")}</p>`;
      html += `<p class="seq-feedback">${g.feedback}</p>`;
      const tolText = played ? "" : ` within ${Math.round(tolerance * 100)} cents,`;
      const rhythmText = g.rhythm ? "; rhythm judged relative to your own tempo" : "";
      html += `<p class="muted" style="font-size:.8em;margin:.3em 0 0">Pitch graded${tolText} in any octave${rhythmText}.</p>`;
    }

    // Graded credit: near-success earns the same "correct" the mastery model
    // records for a perfect take, so a 4-of-5 attempt promotes rather than
    // being punished like singing nothing.
    const pass = g.pass;
    let scoreDetail = null;
    if (!pass) scoreDetail = detected ? summaryParts.join(", ") + ". " + g.feedback : noTakeText;
    if (quiet) {
      teardown();
      if (take.pianoButton) take.pianoButton.disabled = true;
      recordQuietly(resultEl, startBtn, () => onResult(verdict(q, pass), scoreDetail || summaryParts.join(", "), g.quality));
      return;
    }
    resultEl.innerHTML = html;
    resultEl.hidden = false;
    const actRow = retryRow();
    actRow.appendChild(C.button("Score it", function () {
      teardown();
      // Report the actual match result, not an automatic "correct" — the reveal
      // step compares this against q.answer to grade the question. On a wrong
      // result also pass the component scores so the reveal can explain
      // *why* it was wrong instead of echoing the self-report sentinel answer.
      onResult(verdict(q, pass), scoreDetail, g.quality);
    }, { className: pass ? "" : "ghost" }));
    panel.appendChild(actRow);
  }

  function retryRow() {
    const actRow = C.el(`<div class="seq-btn-row"></div>`);
    actRow.appendChild(C.button("↺ Try again", function () {
      resultEl.hidden = true;
      actRow.remove();
      readings = [];
      hasSang = false;
      take.finished = false;
      silenceCount = 0;
      listening = false;
      if (!startBtn) return;
      startBtn.disabled = false;
      lockClefChoice(false);
      startBtn.textContent = hasAutoPlay ? "▶ Hear & respond" : "🎤 Sing again";
      statusEl.textContent = hasAutoPlay ? "" : "Press start, then sing the full phrase.";
    }));
    return actRow;
  }

  function voidTake(reason) {
    if (!take.end()) return;
    startBtn.classList.remove("mic-singing");
    startBtn.textContent = "🎤 Done";
    statusEl.textContent = "";
    resultEl.innerHTML = `<p class="seq-score bad">${BLEED_TEXT[reason]}</p>`;
    resultEl.hidden = false;
    panel.appendChild(retryRow());
  }

  if (micOff(opts)) {
    panel.appendChild(C.el(`<p class="muted" style="font-size:.9em">${PIANO_TEXT.noMic}</p>`));
    panel.appendChild(resultEl);
    view.appendChild(panel);
    return teardown;
  }

  startBtn = document.createElement("button");
  startBtn.className = "btn mic-start-btn";
  startBtn.type = "button";
  startBtn.textContent = hasAutoPlay ? "▶ Hear & respond" : "🎤 Start singing";
  statusEl.textContent = hasAutoPlay ? "" : "Press start, then sing the full phrase.";

  // Detector callback: the meter always updates; readings are only collected
  // once `listening` is true (i.e. after playback, when the mic is open).
  function onPitch({ midi, cents, clarity }) {
    if (take.finished) return;
    meter.update({ midi, cents, clarity });
    if (!listening) return;
    readings.push({ midi: midi == null ? null : exactMidi(midi, cents), clarity: clarity || 0 });
    const clear = midi != null && (clarity || 0) >= MIN_CLARITY;
    if (clear) {
      hasSang = true;
      silenceCount = 0;
      statusEl.textContent = "Singing…";
    } else if (hasSang) {
      silenceCount++;
      const secLeft = Math.ceil((SILENCE_READINGS - silenceCount) * POLL_MS / 1000);
      statusEl.textContent = secLeft > 0
        ? `Pause detected — scoring in ${secLeft}s…`
        : "Scoring…";
      if (silenceCount >= SILENCE_READINGS) finishAttempt();
    }
  }

  // Start the watchdog once the mic is actually open, so an unresponsive or
  // silent session can't leave the stream running indefinitely.
  function armWatchdog() {
    if (take.maxTimer) clearTimeout(take.maxTimer);
    take.maxTimer = setTimeout(finishAttempt, MAX_LISTEN_MS);
  }

  // Open the mic (getUserMedia). Returns true on success, false if denied.
  function resetStart() {
    startBtn.disabled = false;
    lockClefChoice(false);
    startBtn.textContent = hasAutoPlay ? "▶ Hear & respond" : "🎤 Start singing";
  }

  function beginListening() {
    return take.listen(function () { return audioInput.startPitchDetection(onPitch); }, function (err) {
      resetStart();
      reportMicError(opts, statusEl, err);
    });
  }

  function startListening() {
    listening = true;
    take.stopBleedWatch = watchBleed(ctx, true, voidTake);
    armWatchdog();
  }

  startBtn.addEventListener("click", async function () {
    startBtn.disabled = true;
    clearResult();
    lockClefChoice(true);
    take.lock(true);
    if (cancelPiano) { cancelPiano(); cancelPiano = null; }
    silence(ctx);
    readings = [];
    hasSang = false;
    take.finished = false;
    silenceCount = 0;
    listening = false;

    if (hasAutoPlay) {
      if (!(await soundReady(ctx, statusEl)) || !(await micFirst(opts, statusEl))) {
        resetStart();
        take.lock(false);
        return;
      }
      // Phase 1: play the phrase with the mic CLOSED. On Android, getUserMedia
      // switches the OS audio session to communication mode, which ducks/cuts
      // any sound currently playing — even on a separate AudioContext — so the
      // melody must finish sounding before the mic opens.
      startBtn.textContent = "▶ Playing…";
      statusEl.textContent = "Listen carefully…";
      const leadMs = playMusic(q);

      // Phase 2: after playback completes, open the mic during the silence.
      take.openTimer = globalThis.setTimeout(async function () {
        take.openTimer = null;
        if (take.finished) return;
        startBtn.textContent = "🎤 Opening mic…";
        if (!(await beginListening())) return;
        readings = [];
        hasSang = false;
        silenceCount = 0;
        startListening();
        startBtn.textContent = "🎤 Sing now!";
        startBtn.classList.add("mic-singing");
        statusEl.textContent = "Sing the phrase — stop when done.";
      }, task.autoPlayAndRespondMs + leadMs);
    } else {
      if (!(await beginListening())) return;
      startListening();
      statusEl.textContent = "Sing the whole phrase, then pause — it will score automatically.";
    }
  });

  panel.appendChild(meter);
  panel.appendChild(startBtn);
  panel.appendChild(statusEl);
  panel.appendChild(resultEl);
  view.appendChild(panel);
  return teardown;
}

const mode = answerModes.register(performedMode({
  id: "sequence",
  rank: 30,
  claims: function (q) { return !!q.micTask; },
  render: renderMicSequence,
  passFraction: PASS_FRACTION,
}));

export default mode;
