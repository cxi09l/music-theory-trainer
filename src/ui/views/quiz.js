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
 * Fully keyboard-operable: choices are buttons (Tab + Enter/Space), number keys
 * 1-9 select a choice, and focus moves to the feedback then the Next button.
 * Rendering each question is guarded so one bad item can never kill the session.
 *
 * Mic-input questions (q.micTask): the standard choice buttons are replaced by a
 * pitch-detection panel that auto-detects success. Self-report buttons are shown
 * as a fallback (for when microphone access is unavailable or detection fails).
 *
 * Public surface: global `MTT.ui.views.quiz`.
 */
(function (global) {
  "use strict";

  // Fraction of a sung phrase's notes that must match (with the final note
  // landing) for the take to count as correct - graded credit so near-success
  // is rewarded rather than scored identically to singing nothing.
  const PASS_FRACTION = 0.8;

  function SG() { return global.MTT.singGrade; }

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

  // A recovery-oriented message for a getUserMedia failure, keyed on the DOM
  // exception name so the user is told what to actually do.
  function micErrorMessage(err) {
    const name = err && err.name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      return "Microphone blocked — allow mic access for this site in your browser settings, then try again. You can also self-report below.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "No microphone found — connect one, or use self-report below.";
    }
    return "Could not access the microphone — use self-report below.";
  }

  // The microphone can't tell the learner from sound in the room, so a take
  // that overlapped app playback or (for singing) a piano note is not scored.
  const BLEED_TEXT = {
    playback: "The app played sound while the mic was listening, so this take can't be scored. Try again and let the mic hear only you.",
    piano: "The piano sounded while the mic was listening, so this take can't be scored as singing. Find the notes first, then sing without playing.",
  };

  // Calls onBleed("playback" | "piano") the first time the app starts a sound,
  // or, with watchPiano, a connected MIDI piano plays a note. Returns a stop
  // function.
  function watchBleed(ctx, watchPiano, onBleed) {
    const stops = [];
    let fired = false;
    function bleed(reason) {
      if (fired) return;
      fired = true;
      onBleed(reason);
    }
    if (ctx.audio && ctx.audio.onSound) stops.push(ctx.audio.onSound(function () { bleed("playback"); }));
    const midi = watchPiano && connectedPiano(ctx);
    if (midi) stops.push(midi.subscribe(function (e) { if (e.type === "noteon") bleed("piano"); }));
    return function () { stops.forEach(function (stop) { stop(); }); };
  }

  function silence(ctx) {
    if (ctx.audio && ctx.audio.cancel) { try { ctx.audio.cancel(); } catch { /* ok */ } }
  }

  // --- Slower replay ---------------------------------------------------------

  // Factor by which a "Replay slower" press stretches note timing.
  const SLOW_REPLAY_FACTOR = 1.5;

  // Argument indices (per method) that carry a timing value in seconds/beats -
  // step, dur, or beatSec - rather than a note list or gain. aural-content.js
  // resolves the audio engine live at call time (`global.MTT.audio` or
  // `global.MTT.audioPiano`), so wrapping these methods on both engines for the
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
    const engines = [global.MTT && global.MTT.audio, global.MTT && global.MTT.audioPiano].filter(Boolean);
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

  // --- Mic task panel -------------------------------------------------------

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
  // Segmentation and scoring live in MTT.singGrade. When task.durations is set
  // (echo and memory tasks, where the phrase was heard), rhythm is graded
  // alongside pitch; sight-singing tasks are graded on pitch only.
  //
  // task.targets = [{midi, name, staffHtml}, ...]
  function renderMicSequence(view, q, C, ctx, onResult, lockPlayback) {
    const task = q.micTask;
    const targets = task.targets;
    const N = targets.length;
    const ai = global.MTT && global.MTT.audioInput;
    const hasAutoPlay = !!(task.autoPlayAndRespondMs && q.audio);

    const SILENCE_READINGS = 15; // ~1.2 s at POLL_MS/poll, so a breath mid-phrase doesn't end the take
    const POLL_MS = 80;          // pitch detector polling interval in milliseconds (matches audio-input.js)
    const MIN_CLARITY = 0.78;
    const MAX_LISTEN_MS = 20000; // hard stop so an open mic can't stay live forever
    const PIANO_QUIET_MS = 2000;

    let stopDetector = null;
    let stopBleedWatch = null;
    let openTimer = null;
    let maxTimer = null; // auto-stop watchdog
    let listening = false; // gated: ignore readings during playback
    let hasSang = false;
    let finished = false;
    let silenceCount = 0;
    let readings = [];

    const panel = C.el(`<div class="mic-panel mic-sequence-panel"></div>`);
    const meter = C.pitchMeter("–", { levelOnly: true });
    const statusEl = C.el(`<p class="mic-status" aria-live="polite" aria-atomic="true"></p>`);
    const resultEl = C.el(`<div class="mic-seq-result"></div>`);
    resultEl.hidden = true;
    const clefButtons = [];

    if (task.notation && global.MTT.notation) {
      const picker = C.el(`<fieldset class="clef-picker"><legend>Read this phrase in</legend></fieldset>`);
      const controls = C.el(`<div class="seg" role="group" aria-label="Choose notation clef"></div>`);
      const staff = C.el(`<div class="staff-wrap sight-sing-staff"></div>`);
      const clefs = task.notation.clefs || ["treble"];

      function selectClef(clef) {
        staff.innerHTML = global.MTT.notation.staffHTML({
          clef: clef,
          keySignature: task.notation.keySignature || null,
          notes: task.notation.notes,
        });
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

    function stopMic() {
      if (openTimer) { clearTimeout(openTimer); openTimer = null; }
      if (maxTimer) { clearTimeout(maxTimer); maxTimer = null; }
      if (stopBleedWatch) { stopBleedWatch(); stopBleedWatch = null; }
      if (stopDetector) { try { stopDetector(); } catch { /* ok */ } stopDetector = null; }
      lockTake(false);
    }

    // While a take is running nothing else may sound: the question's replay
    // buttons and the piano practice button are disabled.
    let practiceBtn = null;
    function lockTake(locked) {
      if (lockPlayback) lockPlayback(locked);
      if (practiceBtn) practiceBtn.disabled = locked;
    }

    // End the take and score whatever was captured. Called on trailing silence,
    // or by the watchdog if the singer never stops (or never starts).
    function finishAttempt() {
      if (finished) return;
      finished = true;
      stopMic();
      startBtn.classList.remove("mic-singing");
      startBtn.textContent = "🎤 Done";
      statusEl.textContent = "";
      showResult(SG().segment(readings, N, { hopMs: POLL_MS, minClarity: MIN_CLARITY }));
    }

    function noteLabel(midi) {
      return global.MTT.music.midiToName(Math.round(midi), task.useFlats);
    }

    const tolerance = task.toleranceSemitones != null ? task.toleranceSemitones : SG().DEFAULT_TOLERANCE;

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

    // Playing the phrase on the piano is a practice step only: aural exams ask
    // for it to be sung, so a piano take is shown but never scored.
    const piano = pianoInput(ctx, C, keyboardRange(targets.map(function (t) { return t.midi; })));
    let cancelPiano = null;
    function pianoPracticeEl() {
      const box = C.el(`<div class="piano-practice"></div>`);
      box.appendChild(C.el(`<p class="muted piano-practice-note">Practice step: find the phrase on the piano, then sing it. Only singing is scored, as in the exam.</p>`));
      const status = C.el(`<p class="mic-status" aria-live="polite" aria-atomic="true"></p>`);
      const result = C.el(`<div class="mic-seq-result piano-practice-result"></div>`);
      result.hidden = true;
      const label = hasAutoPlay ? "🎹 Hear & find it on the piano" : "🎹 Play it on the piano";
      const btn = practiceBtn = C.button(label, async function () {
        if (cancelPiano) cancelPiano();
        btn.disabled = true;
        result.hidden = true;
        if (hasAutoPlay) {
          if (!(await soundReady(ctx, status))) { btn.disabled = false; return; }
          status.textContent = "Listen carefully…";
          try { q.audio(); } catch { /* ignore */ }
        }
        cancelPiano = capturePiano(piano.source(), {
          delayMs: hasAutoPlay ? task.autoPlayAndRespondMs : 0,
          quietMs: PIANO_QUIET_MS,
          maxMs: MAX_LISTEN_MS,
          onStart: function () { status.textContent = "Play the phrase, then stop."; },
          onNote: function (e, n) { status.textContent = `${n} of ${N} notes…`; },
          onDone: function (take) {
            cancelPiano = null;
            btn.disabled = false;
            status.textContent = "";
            const played = take.notes.length ? take.notes : null;
            const g = SG().grade(played, {
              midis: targets.map(function (t) { return t.midi; }),
              durations: task.durations,
              tolerance: 0,
            }, { passFraction: PASS_FRACTION });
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
      box.appendChild(result);
      return box;
    }
    panel.appendChild(pianoPracticeEl());

    function teardown() {
      finished = true;
      stopMic();
      if (cancelPiano) cancelPiano();
    }

    function showResult(seg) {
      const detected = seg.notes;
      const g = SG().grade(detected, {
        midis: targets.map(function (t) { return t.midi; }),
        durations: task.durations,
        tolerance: tolerance,
      }, { passFraction: PASS_FRACTION });

      const noTakeText = detected ? null : NO_TAKE_TEXT[seg.reason];
      let html = compareHTML("You sang", detected, g, noTakeText);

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
        const tolText = `within ${Math.round(tolerance * 100)} cents`;
        const rhythmText = g.rhythm ? "; rhythm judged relative to your own tempo" : "";
        html += `<p class="muted" style="font-size:.8em;margin:.3em 0 0">Pitch graded ${tolText}, in any octave${rhythmText}.</p>`;
      }

      resultEl.innerHTML = html;
      resultEl.hidden = false;

      // Graded credit: near-success earns the same "correct" the mastery model
      // records for a perfect take, so a 4-of-5 attempt promotes rather than
      // being punished like singing nothing.
      const pass = g.pass;
      let scoreDetail = null;
      if (!pass) scoreDetail = detected ? summaryParts.join(", ") + ". " + g.feedback : noTakeText;
      const actRow = retryRow();
      actRow.appendChild(C.button("Score it", function () {
        stopMic();
        // Report the actual match result, not an automatic "correct" — the reveal
        // step compares this against q.answer to grade the question. On a wrong
        // result also pass the component scores so the reveal can explain
        // *why* it was wrong instead of echoing the self-report sentinel answer.
        onResult(pass ? q.answer : q.choices.find(function (c) { return c !== q.answer; }), scoreDetail, g.quality);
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
        finished = false;
        silenceCount = 0;
        listening = false;
        startBtn.disabled = false;
        lockClefChoice(false);
        startBtn.textContent = hasAutoPlay ? "▶ Hear & respond" : "🎤 Sing again";
        statusEl.textContent = hasAutoPlay ? "" : "Press start, then sing the full phrase.";
      }));
      return actRow;
    }

    // A take the mic shared with other sound: show why and offer a retry, but
    // no "Score it".
    function voidTake(reason) {
      if (finished) return;
      finished = true;
      stopMic();
      startBtn.classList.remove("mic-singing");
      startBtn.textContent = "🎤 Done";
      statusEl.textContent = "";
      resultEl.innerHTML = `<p class="seq-score bad">${BLEED_TEXT[reason]}</p>`;
      resultEl.hidden = false;
      panel.appendChild(retryRow());
    }

    if (!ai || !ai.isAvailable()) {
      panel.appendChild(C.el(`<p class="muted" style="font-size:.9em">Microphone not available — use self-report below.</p>`));
      view.appendChild(panel);
      return teardown;
    }

    const startBtn = document.createElement("button");
    startBtn.className = "btn mic-start-btn";
    startBtn.type = "button";
    startBtn.textContent = hasAutoPlay ? "▶ Hear & respond" : "🎤 Start singing";
    statusEl.textContent = hasAutoPlay ? "" : "Press start, then sing the full phrase.";

    // Detector callback: the meter always updates; readings are only collected
    // once `listening` is true (i.e. after playback, when the mic is open).
    function onPitch({ midi, cents, clarity }) {
      if (finished) return;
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
      if (maxTimer) clearTimeout(maxTimer);
      maxTimer = setTimeout(finishAttempt, MAX_LISTEN_MS);
    }

    // Open the mic (getUserMedia). Returns true on success, false if denied.
    async function beginListening() {
      try {
        const stopTake = await ai.startPitchDetection(onPitch);
        if (finished) { stopTake(); return false; }
        stopDetector = stopTake;
        return true;
      } catch (err) {
        lockTake(false);
        startBtn.disabled = false;
        lockClefChoice(false);
        startBtn.textContent = hasAutoPlay ? "▶ Hear & respond" : "🎤 Start singing";
        statusEl.textContent = micErrorMessage(err);
        return false;
      }
    }

    function startListening() {
      listening = true;
      stopBleedWatch = watchBleed(ctx, true, voidTake);
      armWatchdog();
    }

    startBtn.addEventListener("click", async function () {
      startBtn.disabled = true;
      lockClefChoice(true);
      lockTake(true);
      if (cancelPiano) cancelPiano();
      silence(ctx);
      readings = [];
      hasSang = false;
      finished = false;
      silenceCount = 0;
      listening = false;

      if (hasAutoPlay) {
        if (!(await soundReady(ctx, statusEl))) return;
        // Phase 1: play the phrase with the mic CLOSED. On Android, getUserMedia
        // switches the OS audio session to communication mode, which ducks/cuts
        // any sound currently playing — even on a separate AudioContext — so the
        // melody must finish sounding before the mic opens.
        startBtn.textContent = "▶ Playing…";
        statusEl.textContent = "Listen carefully…";
        try { q.audio(); } catch { /* ignore */ }

        // Phase 2: after playback completes, open the mic during the silence.
        openTimer = global.setTimeout(async function () {
          openTimer = null;
          if (finished) return;
          startBtn.textContent = "🎤 Opening mic…";
          if (!(await beginListening())) return;
          readings = [];
          hasSang = false;
          silenceCount = 0;
          startListening();
          startBtn.textContent = "🎤 Sing now!";
          startBtn.classList.add("mic-singing");
          statusEl.textContent = "Sing the phrase — stop when done.";
        }, task.autoPlayAndRespondMs);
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
        stopPractice = renderMicSequence(panel, phraseQuestion(idx), C, ctx, function () {}, lockPlayback);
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

      activeStop = renderMicSequence(panel, phraseQuestion(idx), C, ctx, function (phraseAnswer, scoreDetail, quality) {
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
          const correct = phraseResults.filter(function (r) { return r.correct; }).length;
          const allGood = correct === N;
          // Graded credit across phrases: enough of them correct (with the last
          // one landing) counts, rather than demanding every phrase be perfect.
          const lastCorrect = phraseResults.length === N && phraseResults[N - 1].correct;
          const pass = N > 0 && (correct / N) >= PASS_FRACTION && lastCorrect;
          const quality = phraseResults.reduce(function (s, r) { return s + r.quality; }, 0) / N;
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

  // A monotonic millisecond clock for tap/onset timing, independent of the
  // injected ctx.now (which tests may stub to Date.now).
  // Timed tasks open their response window a fixed time after the prompt
  // starts, so they must not start it while the piano is still loading.
  // Resolves false if the wait is cancelled (the view went away).
  function soundReady(ctx, statusEl) {
    if (!ctx.audio || !ctx.audio.ready) return Promise.resolve(true);
    statusEl.textContent = "Loading piano sound…";
    return ctx.audio.ready();
  }

  // Both audio players schedule a sequence's first note this far after the call.
  const SEQUENCE_LEAD_MS = 40;

  function nowMs() {
    return (global.performance && global.performance.now) ? global.performance.now() : Date.now();
  }

  function connectedPiano(ctx) {
    const midi = ctx && ctx.midi;
    return midi && midi.isConnected() ? midi : null;
  }

  // The piano a task listens to: the connected MIDI keyboard, or else an
  // on-screen keyboard that pops up in `host` the first time source() is
  // called. Place `host` where the keyboard should appear.
  function pianoInput(ctx, C, range) {
    const midi = connectedPiano(ctx);
    const host = C.el(`<div class="piano-kb-host"></div>`);
    if (midi) return { host, onScreen: false, source: () => midi };
    let keyboard = null;
    return {
      host,
      onScreen: true,
      source() {
        if (!keyboard) {
          keyboard = global.MTT.ui.keyboard.create({ from: range.from, to: range.to, sound: true, label: "On-screen piano" });
          host.appendChild(keyboard.el);
        }
        return keyboard.source();
      },
    };
  }

  // At least two octaves, from the C at or below the lowest note to a C at
  // or above the highest, so the keyboard begins and ends on white keys.
  function keyboardRange(midis) {
    const from = 12 * Math.floor(Math.min.apply(null, midis) / 12);
    const to = Math.max(from + 24, 12 * Math.ceil(Math.max.apply(null, midis) / 12));
    return { from, to };
  }

  // Record a take from the piano. Recording starts after `delayMs` (the prompt
  // plays first, as with the mic) and ends `quietMs` after the last note-on, or
  // at `maxMs`. Returns a cancel function.
  function capturePiano(piano, opts) {
    let stopRecord = null, unsubscribe = null, quietTimer = null, maxTimer = null, count = 0, done = false;
    const startTimer = global.setTimeout(function () {
      stopRecord = piano.record();
      unsubscribe = piano.subscribe(function (e) {
        if (e.type !== "noteon") return;
        count++;
        if (opts.onNote) opts.onNote(e, count);
        clearTimeout(quietTimer);
        quietTimer = global.setTimeout(finish, opts.quietMs);
      });
      maxTimer = global.setTimeout(finish, opts.maxMs);
      if (opts.onStart) opts.onStart();
    }, opts.delayMs || 0);
    function cleanup() {
      done = true;
      clearTimeout(startTimer); clearTimeout(quietTimer); clearTimeout(maxTimer);
      if (unsubscribe) unsubscribe();
    }
    function finish() {
      if (done) return;
      cleanup();
      opts.onDone(stopRecord());
    }
    return function cancel() {
      if (done) return;
      cleanup();
      if (stopRecord) stopRecord();
    };
  }

  // Tap-the-pulse variant (type "pulse"): a steady pulse plays and the learner
  // taps along on every beat, marking the strong (first) beat of each bar. Grades
  // tempo stability, tempo accuracy against the played pulse, and accent
  // placement via MTT.rhythmGrade.gradeTaps. Needs no microphone; taps come from
  // the keyboard (Space for a beat, A for the strong beat) or the two buttons.
  //
  // task = { type:"pulse", beatMs, totalBeats, beatsPerBar, playFn }
  function renderPulseTap(view, q, C, ctx, onResult) {
    const task = q.micTask;
    const grader = global.MTT && global.MTT.rhythmGrade;
    const beatMs = task.beatMs;
    const playMs = beatMs * task.totalBeats;
    const gradeAccents = task.gradeAccents !== false;

    const piano = connectedPiano(ctx);
    let taps = [];
    let accents = [];
    let velocities = [];
    let t0 = 0;
    let capturing = false;
    let finished = false;
    let endTimer = null;
    let keyHandler = null;
    let unsubscribePiano = null;

    const panel = C.el(`<div class="mic-panel mic-pulse-panel"></div>`);
    const statusEl = C.el(`<p class="mic-status" aria-live="polite" aria-atomic="true"></p>`);
    const countEl = C.el(`<p class="pulse-count muted" style="font-size:.9em;margin:.3em 0" aria-hidden="true"></p>`);
    const resultEl = C.el(`<div class="mic-seq-result"></div>`);
    resultEl.hidden = true;

    const startBtn = document.createElement("button");
    startBtn.className = "btn mic-start-btn";
    startBtn.type = "button";
    startBtn.textContent = "▶ Play pulse & tap along";

    const tapRow = C.el(`<div class="pulse-tap-row" style="display:flex;gap:10px;flex-wrap:wrap;margin:10px 0"></div>`);
    const beatBtn = tapButton("● Tap (Space)", false);
    const accentBtn = tapButton("◆ Strong beat (A)", true, "ghost");

    // Timed from the touch, not the lift: a click fires on release, which adds
    // contact time and makes longer-held accents land late. Keyboard activation
    // arrives as a detail-0 click, so it is handled there.
    function tapButton(label, isAccent, className) {
      const btn = C.button(label, function (e) { if (e.detail === 0) registerTap(isAccent); }, { className: className });
      btn.addEventListener("pointerdown", function (e) { if (!e.button) registerTap(isAccent); });
      return btn;
    }
    beatBtn.disabled = true;
    accentBtn.disabled = true;
    tapRow.appendChild(beatBtn);
    if (gradeAccents) tapRow.appendChild(accentBtn);

    function detachKeys() {
      if (keyHandler) { document.removeEventListener("keydown", keyHandler); keyHandler = null; }
    }

    function stop() {
      if (endTimer) { clearTimeout(endTimer); endTimer = null; }
      detachKeys();
      if (unsubscribePiano) { unsubscribePiano(); unsubscribePiano = null; }
      capturing = false;
    }

    function registerTap(isAccent, velocity, time) {
      if (!capturing || finished) return;
      taps.push((time != null ? time : nowMs()) - t0);
      accents.push(!!isAccent);
      velocities.push(velocity != null ? velocity : null);
      const strong = accents.filter(Boolean).length;
      countEl.textContent = `Taps: ${taps.length}` + (strong ? ` (${strong} strong)` : "");
      const btn = isAccent ? accentBtn : beatBtn;
      btn.classList.add("tap-flash");
      global.setTimeout(function () { btn.classList.remove("tap-flash"); }, 90);
    }

    async function begin() {
      startBtn.disabled = true;
      if (!(await soundReady(ctx, statusEl))) return;
      startBtn.textContent = "🥁 Tapping…";
      taps = []; accents = []; velocities = []; finished = false; capturing = true;
      countEl.textContent = "Taps: 0";
      resultEl.hidden = true;
      beatBtn.disabled = false;
      if (gradeAccents) accentBtn.disabled = false;
      statusEl.textContent = gradeAccents
        ? "Tap every beat, and press ◆ / A on the first beat of each bar."
        : "Tap every beat and keep the gaps even.";
      if (piano) {
        statusEl.textContent += gradeAccents
          ? " Or tap any piano key, harder on the first beat of each bar."
          : " Or tap any piano key.";
        unsubscribePiano = piano.subscribe(function (e) {
          if (e.type === "noteon") registerTap(false, e.velocity, e.time);
        });
      }
      t0 = nowMs();
      try { task.playFn(); } catch { /* ignore */ }
      keyHandler = function (e) {
        if (e.repeat) return;
        if (e.code === "Space" || e.key === " ") { e.preventDefault(); registerTap(false); }
        else if (gradeAccents && (e.key === "a" || e.key === "A")) { e.preventDefault(); registerTap(true); }
      };
      document.addEventListener("keydown", keyHandler);
      endTimer = global.setTimeout(finishAttempt, playMs + 500);
    }

    function finishAttempt() {
      if (finished) return;
      finished = true;
      stop();
      beatBtn.disabled = true; accentBtn.disabled = true;
      startBtn.disabled = false;
      startBtn.textContent = "▶ Play again & tap";
      statusEl.textContent = "";
      showResult(grader ? grader.gradeTaps({
        taps: taps,
        accents: gradeAccents ? accentsWithTouch(accents, velocities) : null,
        targetBeatMs: beatMs,
        startMs: SEQUENCE_LEAD_MS,
        beatsPerBar: gradeAccents ? task.beatsPerBar : null,
      }) : null);
    }

    function pct(x) { return Math.round((x || 0) * 100); }

    function showResult(res) {
      if (!res) { onResult(q.answer); return; }
      const rows = [`<div class="seq-row"><span class="seq-row-label">Steadiness</span><span class="seq-note ${res.ok.stability ? "match" : "miss"}">${pct(res.tempoStability)}%</span></div>`];
      if (res.tempoAccuracy != null) rows.push(`<div class="seq-row"><span class="seq-row-label">Tempo</span><span class="seq-note ${res.ok.tempo ? "match" : "miss"}">${pct(res.tempoAccuracy)}%</span></div>`);
      if (res.accent != null) rows.push(`<div class="seq-row"><span class="seq-row-label">Strong beat</span><span class="seq-note ${res.ok.accent ? "match" : "miss"}">${pct(res.accent)}%</span></div>`);
      const bpm = res.bpm ? ` · ~${Math.round(res.bpm)} bpm` : "";
      resultEl.innerHTML = `<div class="seq-compare">${rows.join("")}</div>`
        + `<p class="seq-score ${res.pass ? "ok" : "bad"}">${res.feedback}${bpm}</p>`;
      resultEl.hidden = false;

      const detail = res.pass ? null : res.feedback;
      const actRow = C.el(`<div class="seq-btn-row"></div>`);
      actRow.appendChild(C.button("↺ Try again", function () {
        resultEl.hidden = true; actRow.remove(); countEl.textContent = "";
        startBtn.textContent = "▶ Play pulse & tap along";
      }));
      actRow.appendChild(C.button("Score it", function () {
        stop();
        onResult(res.pass ? q.answer : q.choices.find(function (c) { return c !== q.answer; }), detail);
      }, { className: res.pass ? "" : "ghost" }));
      panel.appendChild(actRow);
    }

    startBtn.addEventListener("click", begin);

    panel.appendChild(statusEl);
    panel.appendChild(startBtn);
    panel.appendChild(tapRow);
    panel.appendChild(countEl);
    panel.appendChild(resultEl);
    view.appendChild(panel);
    return stop;
  }

  // Piano taps take their strong-beat marking from touch; taps from the
  // buttons or keyboard keep their explicit marking.
  function accentsWithTouch(accents, velocities) {
    const strong = global.MTT.rhythmGrade.strongByVelocity(velocities);
    return accents.map(function (a, i) { return velocities[i] == null ? a : strong[i]; });
  }

  // Clap-back variant (type "clap"): play a target rhythm, then open the mic and
  // grade the clapped-back rhythm against the target inter-onset intervals via
  // energy-envelope onset detection (MTT.audioInput.startOnsetDetection feeding
  // MTT.rhythmGrade.detectOnsets/gradeClap). When the mic is unavailable the panel
  // steps aside and the self-report choices act as a match-the-notation fallback.
  //
  // task = { type:"clap", targetIOIs, beatsPerBar, autoPlayAndRespondMs }; the
  // rhythm plays via the question's top-level q.audio.
  function renderClap(view, q, C, ctx, onResult, lockPlayback) {
    const task = q.micTask;
    const ai = global.MTT && global.MTT.audioInput;
    const grader = global.MTT && global.MTT.rhythmGrade;

    const SILENCE_MS = 900;       // trailing silence that ends the take
    const MAX_LISTEN_MS = 12000;  // hard cap so an open mic can't stay live forever
    // A held note inside the pattern is silent for its whole length, so the
    // take must wait longer than the longest gap before calling it finished.
    const quietMs = Math.max(SILENCE_MS, Math.max.apply(null, task.targetIOIs.concat([0])) * 1.5);

    let stopDetector = null;
    let stopBleedWatch = null;
    let openTimer = null;
    let maxTimer = null;
    let finished = false;
    let listening = false;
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

    function stopMic() {
      if (openTimer) { clearTimeout(openTimer); openTimer = null; }
      if (maxTimer) { clearTimeout(maxTimer); maxTimer = null; }
      if (stopBleedWatch) { stopBleedWatch(); stopBleedWatch = null; }
      if (stopDetector) { try { stopDetector(); } catch { /* ok */ } stopDetector = null; }
      listening = false;
      lockTake(false);
    }

    let pianoTap = null;
    function lockTake(locked) {
      if (lockPlayback) lockPlayback(locked);
      if (pianoTap) pianoTap.disabled = locked;
    }

    // Piano taps through the speakers are the rhythm itself, so only app
    // playback voids a clap take.
    function voidTake(reason) {
      if (finished) return;
      finished = true;
      stopMic();
      startBtn.disabled = false;
      startBtn.textContent = "▶ Hear & clap back";
      pulseDot.classList.remove("clap-pulse-hit");
      statusEl.textContent = "";
      resultEl.innerHTML = `<p class="seq-score bad">${BLEED_TEXT[reason]}</p>`;
      resultEl.hidden = false;
    }

    function teardown() {
      finished = true;
      stopMic();
      if (cancelPiano) { cancelPiano(); cancelPiano = null; }
    }

    // Tapping the rhythm on a piano key exercises the same skill as clapping it,
    // so a piano take is graded and scored like a clapped one.
    function pianoTapBtn() {
      const btn = pianoTap = C.button("🎹 Hear & tap it on the piano", async function () {
        if (cancelPiano) cancelPiano();
        btn.disabled = true;
        resultEl.hidden = true;
        if (!(await soundReady(ctx, statusEl))) { btn.disabled = false; return; }
        statusEl.textContent = "Listen carefully…";
        silence(ctx);
        try { q.audio(); } catch { /* ignore */ }
        cancelPiano = capturePiano(piano.source(), {
          delayMs: task.autoPlayAndRespondMs || 1500,
          quietMs: quietMs,
          maxMs: MAX_LISTEN_MS,
          onStart: function () { statusEl.textContent = "Tap the rhythm on any key, then stop."; },
          onNote: function () { statusEl.textContent = "Tapping…"; },
          onDone: function (take) {
            cancelPiano = null;
            btn.disabled = false;
            statusEl.textContent = "";
            showResult(grader ? grader.gradeClap(task.targetIOIs, take.onsets) : null);
          },
        });
      }, { className: "ghost" });
      const wrap = C.el(`<div class="piano-tap"></div>`);
      wrap.appendChild(btn);
      wrap.appendChild(piano.host);
      return wrap;
    }

    if (!ai || !ai.isAvailable()) {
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
      if (!listening || finished) return;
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
      if (finished) return;
      finished = true;
      stopMic();
      startBtn.disabled = false;
      startBtn.textContent = "▶ Play again & clap";
      pulseDot.classList.remove("clap-pulse-hit");
      statusEl.textContent = "";
      const hopMs = ai.ONSET_HOP_MS || 16;
      const onsets = grader ? grader.detectOnsets(frames, { hopMs: hopMs }) : [];
      showResult(grader ? grader.gradeClap(task.targetIOIs, onsets) : null);
    }

    async function beginListening() {
      try {
        const stopTake = await ai.startOnsetDetection(onFrame);
        if (finished) { stopTake(); return false; }
        stopDetector = stopTake;
        return true;
      } catch (err) {
        lockTake(false);
        startBtn.disabled = false;
        startBtn.textContent = "▶ Hear & clap back";
        statusEl.textContent = micErrorMessage(err);
        return false;
      }
    }

    startBtn.addEventListener("click", async function () {
      startBtn.disabled = true;
      lockTake(true);
      if (cancelPiano) { cancelPiano(); cancelPiano = null; }
      finished = false; listening = false; hasClapped = false;
      maxEnergy = 0; frames = []; lastLoudT = 0;
      resultEl.hidden = true;
      if (!(await soundReady(ctx, statusEl))) return;
      startBtn.textContent = "▶ Playing…";
      statusEl.textContent = "Listen carefully…";
      silence(ctx);
      try { q.audio(); } catch { /* ignore */ }

      // Open the mic only after playback ends: on Android getUserMedia ducks any
      // sound currently playing, even on a separate context.
      openTimer = global.setTimeout(async function () {
        openTimer = null;
        if (finished) return;
        startBtn.textContent = "🎤 Opening mic…";
        if (!(await beginListening())) return;
        frames = []; hasClapped = false; maxEnergy = 0;
        listening = true;
        stopBleedWatch = watchBleed(ctx, false, voidTake);
        maxTimer = global.setTimeout(finishAttempt, MAX_LISTEN_MS);
        startBtn.textContent = "👏 Clap now!";
        statusEl.textContent = "Clap the rhythm back, then stop.";
      }, task.autoPlayAndRespondMs || 1500);
    });

    function showResult(res) {
      if (!res) { onResult(q.answer); return; }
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
        onResult(res.pass ? q.answer : q.choices.find(function (c) { return c !== q.answer; }), detail);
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

  // --- Build task panel -----------------------------------------------------

  // Constructed-answer questions (q.buildTask): the learner builds the answer on
  // an interactive staff instead of choosing from a list. `onResult(correct)` is
  // called when they press "Check answer". With task.liveValidate on, each note
  // outside the target set is flagged red as it is placed - the real-time
  // feedback loop from issue #21. Returns a teardown that destroys the editor.
  function renderBuildTask(view, q, C, ctx, onResult) {
    const task = q.buildTask;
    const SE = global.MTT.staffEditor;
    const gradeOpts = { spelling: task.spelling, ignoreOctave: task.ignoreOctave, ordered: task.ordered };

    const panel = C.el(`<div class="build-panel"></div>`);
    const editor = SE.create({
      clef: task.clef,
      keySignature: task.keySignature || null,
      columns: task.columns,
      editableCols: task.editableCols,
      range: task.range,
      allowAccidentals: task.allowAccidentals,
      label: task.label,
      onChange: task.liveValidate
        ? function (notes) { editor.setValidity(SE.slotValidity(notes, task.target, gradeOpts)); }
        : null,
    });
    panel.appendChild(editor.el);
    const stopPiano = buildFromPiano(panel, editor, task, C, ctx);

    const actionRow = C.el(`<div class="build-actions"></div>`);
    const checkBtn = C.button("Check answer", function () {
      onResult(SE.grade(editor.getNotes(), task.target, gradeOpts));
    });
    actionRow.appendChild(checkBtn);
    panel.appendChild(actionRow);
    view.appendChild(panel);
    editor.focusFirst();

    return function () {
      stopPiano();
      checkBtn.disabled = true;
      try { editor.destroy(); } catch { /* ok */ }
    };
  }

  // Notes struck within this window are one chord.
  const CHORD_WINDOW_MS = 60;

  // Lets a build task be answered by playing: on a connected MIDI keyboard,
  // or on an on-screen keyboard behind a "Show piano" toggle. The piano gives
  // only pitch; the learner still checks the spelling.
  function buildFromPiano(panel, editor, task, C, ctx) {
    const range = task.clef === "bass" ? { from: 36, to: 60 } : { from: 60, to: 84 };
    const piano = pianoInput(ctx, C, range);
    const box = C.el(`<div class="build-piano"></div>`);
    const hint = C.el(`<p class="muted build-piano-hint"></p>`);
    const respell = task.allowAccidentals === false ? "" : " The piano can't tell F♯ from G♭, so check each spelling (R or ⇄ respells).";
    let unsubscribe = null;

    if (piano.onScreen) {
      hint.textContent = (editor.takesChord ? "Tap a key to add or remove that note." : "Tap a key to place the selected note.") + respell;
      hint.hidden = true;
      const toggleBtn = C.button("🎹 Show piano", function () {
        const showing = !!unsubscribe;
        if (!showing) {
          unsubscribe = piano.source().subscribe(function (e) {
            if (e.type !== "noteon") return;
            if (editor.takesChord) editor.toggle(e.midi); else editor.play([e.midi]);
          });
        } else {
          unsubscribe();
          unsubscribe = null;
        }
        piano.host.hidden = showing;
        hint.hidden = showing;
        toggleBtn.textContent = showing ? "🎹 Show piano" : "🎹 Hide piano";
        toggleBtn.setAttribute("aria-expanded", String(!showing));
      }, { className: "ghost" });
      toggleBtn.setAttribute("aria-expanded", "false");
      box.appendChild(toggleBtn);
    } else {
      hint.textContent = (editor.takesChord ? "🎹 Play the chord on your piano, all notes together, to place it." : "🎹 Play a note on your piano to place it.") + respell;
      const source = piano.source();
      let struck = [];
      let timer = null;
      unsubscribe = source.subscribe(function (e) {
        if (e.type !== "noteon") return;
        struck.push(e.midi);
        if (timer) return;
        timer = global.setTimeout(function () {
          timer = null;
          const notes = editor.takesChord ? struck.concat(source.held()) : struck;
          struck = [];
          editor.play(notes);
        }, CHORD_WINDOW_MS);
      });
      const stopSubscription = unsubscribe;
      unsubscribe = function () { if (timer) global.clearTimeout(timer); stopSubscription(); };
    }
    box.appendChild(hint);
    box.appendChild(piano.host);
    panel.appendChild(box);
    return function () {
      if (unsubscribe) unsubscribe();
      unsubscribe = null;
      box.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      piano.host.hidden = true;
      hint.hidden = true;
    };
  }

  // Dispatches to the appropriate mic handler based on task type.
  // lockPlayback(locked) disables the question's own replay buttons while a
  // microphone take is open.
  function renderMicTask(view, q, C, ctx, onResult, lockPlayback) {
    if (q.micTask.type === "multiEcho") return renderMultiEcho(view, q, C, ctx, onResult, lockPlayback);
    if (q.micTask.type === "pulse") return renderPulseTap(view, q, C, ctx, onResult);
    if (q.micTask.type === "clap") return renderClap(view, q, C, ctx, onResult, lockPlayback);
    return renderMicSequence(view, q, C, ctx, onResult, lockPlayback);
  }

  // --- Resume support ---------------------------------------------------

  // A resumable snapshot needs at least these to rebuild the session and pick
  // up where the learner left off; anything else missing/malformed just means
  // no lower-grade or single-topic context, which build()/buildSingle() handle.
  function isValidSnapshot(s) {
    return !!(s && typeof s === "object"
      && typeof s.seed === "number"
      && typeof s.idx === "number"
      && typeof s.score === "number"
      && s.settings && typeof s.settings === "object");
  }

  function findTopicById(ctx, id) {
    const all = ctx.session.quizableTopics(ctx.content).concat(ctx.session.auralTopics(ctx.content));
    return all.find((t) => t.id === id) || null;
  }

  // --- Main render ----------------------------------------------------------

  function render(main, ctx, arg) {
    const C = ctx.C;
    const saved = (arg && arg.resume) ? ctx.quizResume.load(ctx.resumeStore, ctx.now()) : null;
    const resuming = isValidSnapshot(saved);

    let single = null;
    if (resuming && saved.singleId) {
      single = findTopicById(ctx, saved.singleId);
      if (!single) {
        // The saved topic no longer exists (e.g. content changed) - the
        // snapshot can't be honoured, so drop it and start a fresh session.
        ctx.quizResume.clear(ctx.resumeStore);
        return render(main, ctx, {});
      }
    } else if (!resuming) {
      single = arg && arg.single;
    }

    const settings = resuming ? saved.settings : ctx.store.settings();
    const seed = resuming ? saved.seed : (ctx.seed != null ? ctx.seed : undefined);
    const rng = ctx.rng.create(seed);
    const now = resuming ? saved.now : ctx.now();

    const sessionLength = settings.sessionLength || ctx.session.SESSION_LEN;
    // Frozen at session start (or restored from the snapshot) so answers
    // recorded mid-session - which update the live SRS map immediately - can't
    // change topic selection if the session is rebuilt here on resume.
    const srsSnapshot = resuming ? (saved.srsMap || {}) : JSON.parse(JSON.stringify(ctx.store.srsMap()));
    const session = single
      ? ctx.session.buildSingle(Object.assign({}, single), rng, sessionLength)
      : ctx.session.build({ content: ctx.content, settings, srsMap: srsSnapshot, rng, now, length: sessionLength });

    function playQuestionAudio(q, slower) {
      if (ctx.audio && ctx.audio.cancel) {
        // Best-effort only: replay should still continue if a stale audio graph
        // can't be cancelled cleanly during rapid replays or view switches.
        try { ctx.audio.cancel(); } catch { /* ok */ }
      }
      if (slower) withStretchedAudio(SLOW_REPLAY_FACTOR, function () { safe(q.audio); });
      else safe(q.audio);
    }

    function findLearnTopic(topicId) {
      for (const grade of ctx.content.grades || []) {
        const lesson = grade.topics && grade.topics.find((t) => t.id === topicId);
        if (lesson) return lesson;
      }
      return null;
    }

    // A button that opens the topic's "Why" explainer in a modal, falling back
    // to its Learn page lesson. Returns null if the topic has neither (e.g. an
    // aural topic with no matching theory lesson).
    function makeDigDeeperButton(topic, label) {
      if (topic.explainer) {
        const ex = (ctx.content.explainers || []).find((e) => e.id === topic.explainer);
        if (ex) {
          const lab = topic.lab && global.MTT.labs.byId(topic.lab);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "dig-deeper";
          btn.innerHTML = `${lab ? "Try lab: " + lab.title : label + ": " + ex.title} <span aria-hidden="true">→</span>`;
          btn.addEventListener("click", () => {
            const m = ctx.C.openExplainerModal(btn);
            if (lab) {
              m.body.appendChild(global.MTT.ui.lab.render(lab, ctx));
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
            global.MTT.ui.views.explainer.render(m.body, modalCtx, topic.explainer);
          });
          return btn;
        }
      }
      const lesson = findLearnTopic(topic.id);
      if (lesson) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "dig-deeper";
        btn.innerHTML = `${label}: ${lesson.title} <span aria-hidden="true">→</span>`;
        btn.addEventListener("click", () => ctx.router.navigate("learn", lesson.id));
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

    const sessionLabel = single ? single.title : `Grade ${settings.grade} ${settings.mode === "path" ? "learning path" : "daily mix"}`;

    let idx = resuming ? Math.min(Math.max(0, saved.idx | 0), session.length) : 0;
    let score = resuming ? Math.max(0, saved.score | 0) : 0;
    let questionStart = ctx.now();
    let activeStopMic = null; // teardown for the current question's mic, if any
    let activeKeyHandler = null; // document keydown listener for number-key answers
    // True while there's a live, resumable session to protect - cleared once
    // finish() runs (it clears the resume snapshot itself), so the leaving cue
    // never fires for a completed session's summary screen.
    let sessionLive = true;
    const tally = (resuming && saved.tally && typeof saved.tally === "object") ? Object.assign({}, saved.tally) : {};

    // A small toast confirming the interrupted session is safe to resume -
    // shown on navigating away mid-quiz, since the resume mechanism (issue
    // #14) otherwise protects silently and the learner has no way to know.
    // Appended to the document body (not `main`) because the router clears
    // `main` immediately after this view's teardown runs.
    function showLeavingSavedCue() {
      const doc = global.document;
      if (!doc || !doc.body) return;
      const toast = doc.createElement("div");
      toast.className = "session-saved-toast";
      toast.setAttribute("role", "status");
      toast.textContent = "✓ Progress saved — resume from Home within a day.";
      doc.body.appendChild(toast);
      global.setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 4000);
    }

    function detachKeyHandler() {
      if (activeKeyHandler) { document.removeEventListener("keydown", activeKeyHandler); activeKeyHandler = null; }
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
        singleId: single ? single.id : null,
        settings: { grade: settings.grade, mode: settings.mode, sessionLength },
        srsMap: single ? null : srsSnapshot,
        now,
        idx: atIdx,
        score,
        tally,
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
      const { topic, q } = session[idx];
      let answered = false;
      let newTopicBanner = null;
      questionStart = ctx.now();
      let stopMic = null; // cleanup function for mic sessions

      const view = C.el(`<div class="view"></div>`);

      const dots = session.map((_, i) =>
        `<span class="${i < idx ? "done" : i === idx ? "now" : ""}"></span>`).join("");
      view.appendChild(C.el(
        `<div class="progress-row" role="img" aria-label="Question ${idx + 1} of ${session.length}">`
        + `<div class="progress-dots" aria-hidden="true">${dots}</div>`
        + `<span class="progress-count">${idx + 1} / ${session.length}</span></div>`));
      const gradeName = topic.grade === 0 ? "Initial Grade" : `Grade ${topic.grade}`;
      view.appendChild(C.el(`<div class="topic-label">${gradeName} · ${topic.title}</div>`));

      // First-ever exposure to this topic (no recorded attempts yet): a bare
      // exam-style question is demoralising as an introduction, so show a
      // primer above it. Repeat exposures (card already has attempts) skip
      // this so the pretesting effect isn't lost.
      if (global.MTT.srs.evidence(ctx.store.cardFor(q.meta.objectiveId)) === 0) {
        newTopicBanner = C.el(`
          <div class="why-box new-topic-banner" role="note">
            <p style="margin:0 0 8px"><strong>New topic</strong>${topic.why ? " — " + topic.why : ""}</p>
          </div>`);
        const bannerRow = C.el(`<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"></div>`);
        const lessonBtn = makeDigDeeperButton(topic, "Read the lesson first");
        if (lessonBtn) bannerRow.appendChild(lessonBtn);
        bannerRow.appendChild(C.button("Dismiss", () => { if (newTopicBanner) newTopicBanner.remove(); newTopicBanner = null; }, { className: "ghost" }));
        newTopicBanner.appendChild(bannerRow);
        view.appendChild(newTopicBanner);
      }

      const prompt = C.el(`<div class="quiz-prompt"></div>`);
      try {
        prompt.innerHTML = q.prompt;
      } catch {
        // Bad prompt markup: skip this question rather than break the session.
        idx++;
        return nextQuestion();
      }
      // Screen-reader text alternative for notation-bearing prompts.
      if (q.a11yText) {
        prompt.setAttribute("aria-label", q.a11yText);
        prompt.setAttribute("role", "group");
      }
      view.appendChild(prompt);

      const replayButtons = [];
      if (q.audio) {
        const ab = C.playButton("Hear it", () => playQuestionAudio(q));
        ab.setAttribute("aria-label", "Replay the sound for this question");
        view.appendChild(ab);
        replayButtons.push(ab);
        // Singing/memory tasks (micTask) are where a slower repeat is most
        // requested - the learner is trying to capture exact pitches/rhythm,
        // not just recognise a sound.
        if (q.micTask) {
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

      // Mic-task: pitch-detection panel instead of numbered choice buttons.
      // Self-report ghost buttons shown as fallback below the meter.
      const choiceButtons = [];
      let idkBtn = null;

      if (q.buildTask) {
        stopMic = renderBuildTask(view, q, C, ctx, function (correct) {
          if (!answered) reveal(correct ? "correct" : "wrong", null);
        });
        activeStopMic = stopMic;
        idkBtn = document.createElement("button");
        idkBtn.className = "idk-btn";
        idkBtn.type = "button";
        idkBtn.textContent = "I don't know - show me";
        idkBtn.addEventListener("click", () => reveal("idk", null));
        view.appendChild(idkBtn);
      } else if (q.micTask) {
        stopMic = renderMicTask(view, q, C, ctx, function (detected, scoreDetail, quality) {
          if (!answered) reveal(detected === q.answer ? "correct" : "wrong", null, scoreDetail, quality);
        }, function (locked) {
          replayButtons.forEach(function (b) { b.disabled = locked; });
        });
        activeStopMic = stopMic;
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
            if (!answered) reveal(choice === q.answer ? "correct" : "wrong", null);
          });
          selfReport.appendChild(sb);
        });
        view.appendChild(selfReport);
      } else {
        const wrap = C.el(`<div class="choices" role="group" aria-label="Answer choices" style="margin-top:16px"></div>`);

        q.choices.forEach((choice, i) => {
          const btn = document.createElement("button");
          btn.className = "choice";
          btn.type = "button";
          // Number prefix doubles as a keyboard shortcut hint.
          btn.innerHTML = `<span class="choice-key" aria-hidden="true">${i + 1}</span> ${choice}`;
          btn._choice = choice;
          btn.addEventListener("click", () => reveal(choice === q.answer ? "correct" : "wrong", btn));
          wrap.appendChild(btn);
          choiceButtons.push(btn);
        });
        view.appendChild(wrap);

        idkBtn = document.createElement("button");
        idkBtn.className = "idk-btn";
        idkBtn.type = "button";
        idkBtn.textContent = "I don't know - explain";
        idkBtn.addEventListener("click", () => reveal("idk", null));
        view.appendChild(idkBtn);
      }

      main.appendChild(view);

      // Move focus to the question so keyboard/screen-reader users land on the
      // new content each time (the prior focus target was just cleared away).
      prompt.setAttribute("tabindex", "-1");
      C.focus(prompt);

      // Keyboard shortcuts: 1-9 pick a choice while unanswered (only for standard
      // choice questions). The listener lives on `document`, not the view element,
      // because focus is rarely on the view — a listener there would never fire.
      function onKeydown(e) {
        if (answered) return;
        if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= choiceButtons.length) {
          e.preventDefault();
          const btn = choiceButtons[n - 1];
          reveal(btn._choice === q.answer ? "correct" : "wrong", btn);
        }
      }
      if (!q.micTask && !q.buildTask) {
        activeKeyHandler = onKeydown;
        document.addEventListener("keydown", onKeydown);
      }

      function reveal(kind, pickedBtn, scoreDetail, quality) {
        if (answered) return;
        answered = true;
        if (newTopicBanner) { newTopicBanner.remove(); newTopicBanner = null; }
        detachKeyHandler();
        if (stopMic) { try { stopMic(); } catch { /* ok */ } stopMic = null; activeStopMic = null; }
        const correct = kind === "correct";
        if (correct) score++;
        const responseMs = ctx.now() - questionStart;
        // `quality` (sung takes) grades a partial attempt; `choices` feeds the
        // guess guard so a lucky answer on a two-way question is treated warily.
        // Mic tasks are graded by pitch, not the two-option self-report sentinel,
        // so their choice count would misfire the guard - omit it there.
        const answerRecord = { correct, responseMs, now: ctx.now() };
        if (!q.micTask && !q.buildTask && q.choices) answerRecord.choices = q.choices.length;
        if (typeof quality === "number") answerRecord.quality = quality;
        if (q.micTask && typeof quality !== "number") answerRecord.confidence = 0.5;
        ctx.store.recordAnswer(q.meta.objectiveId, answerRecord);

        // Log a miss for the Progress view's "recent misses" review list. Mic
        // tasks are graded by pitch/rhythm rather than a literal answer choice
        // (see the verdict text below), so "your answer"/"correct answer" fall
        // back to the note/interval score detail rather than the self-report
        // sentinel.
        if (!correct) {
          const yourAnswer = q.micTask
            ? (scoreDetail || "(self-reported miss)")
            : q.buildTask
              ? (kind === "idk" ? "(said I don't know)" : "(built the wrong notes)")
              : (kind === "idk" ? "(said I don't know)" : stripTags(pickedBtn ? pickedBtn._choice : ""));
          const correctAnswerText = q.micTask
            ? "(sung/tapped task)"
            : q.buildTask
              ? (q.buildTask.answerText || "(constructed on the staff)")
              : stripTags(q.answer);
          ctx.store.recordMiss({
            topicId: topic.id,
            topicTitle: topic.title,
            objectiveId: q.meta.objectiveId,
            objectiveTitle: (topic.objectives || []).find((objective) => objective.id === q.meta.objectiveId)?.title || topic.title,
            grade: topic.grade,
            prompt: stripTags(q.prompt) || "(notation-based question)",
            yourAnswer,
            correctAnswer: correctAnswerText,
            at: ctx.now(),
          });
        }

        const t = tally[topic.id] || (tally[topic.id] = { title: topic.title, grade: topic.grade, correct: 0, total: 0 });
        t.total++;
        if (correct) t.correct++;
        persistProgress(idx + 1);

        choiceButtons.forEach((c) => {
          c.disabled = true;
          if (c._choice === q.answer) c.classList.add("correct");
          else if (c === pickedBtn) c.classList.add("wrong");
        });
        if (idkBtn) idkBtn.disabled = true;

        // Mic tasks grade against a self-report sentinel ("I sang the phrase"),
        // not a real answer choice, so it reads as nonsense to echo it back
        // ("the answer is I sang the phrase"). Show the actual note/interval
        // score instead when we have one (from the sung attempt); the plain
        // self-report buttons carry no such detail, so fall back to a bare
        // "Not quite" there.
        const verdict = correct
          ? `<span class="ok">✓ Correct</span>`
          : kind === "wrong"
            ? q.micTask
              ? `<span class="no">✗ Not quite</span>${scoreDetail ? ` - ${scoreDetail}.` : ""}`
              : q.buildTask
                ? `<span class="no">✗ Not quite.</span>`
                : `<span class="no">✗ Not quite</span> - the answer is <b>${q.answer}</b>.`
            : q.buildTask
              ? `<span class="idk-label">Here's how it's built.</span>`
              : `<span class="idk-label">The answer is <b>${q.answer}</b>.</span>`;
        const diag = !correct ? safeDiagnose(q, pickedBtn ? pickedBtn._choice : null) : null;
        const why = q.explanation ? `<div class="why-line">${q.explanation}</div>` : "";
        const diagLine = diag ? `<div class="why-line diag-line">${diag}</div>` : "";
        // Echo/memory tasks hide the notation during the test (it's an ear test);
        // reveal it now so the learner can see what they were meant to sing.
        const micStaff = (q.micTask && q.micTask.revealStaffHtml)
          ? `<div class="why-line">Here's what it was:${q.micTask.revealStaffHtml}</div>` : "";
        const cls = correct ? "good" : kind === "wrong" ? "bad" : "idk";
        // Not a live region: C.announce below speaks the verdict once.
        const revealEl = C.el(`<div class="reveal ${cls}">${verdict}${diagLine}${why}${micStaff}</div>`);
        // Dig deeper: prefer the matching "Why" explainer, otherwise fall back to
        // the topic's Learn page when this is a drillable theory topic.
        const dig = makeDigDeeperButton(topic, "Dig deeper");
        if (dig) revealEl.appendChild(dig);
        view.appendChild(revealEl);

        C.announce(
          (correct
            ? "Correct. "
            : q.micTask
              ? "Not quite. " + (scoreDetail ? scoreDetail + ". " : "")
              : q.buildTask
                ? "Not quite. "
                : "Not quite. The answer is " + q.answer + ". ")
          + (q.explanation ? stripTags(q.explanation) : ""),
        );

        const last = idx === session.length - 1;
        const next = C.button(last ? "Finish" : "Next", () => { idx++; nextQuestion(); });
        next.style.marginTop = "16px";
        view.appendChild(next);
        C.focus(next);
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
      view.appendChild(C.el(`
        <div class="card finish-card">
          <div class="finish-score"><b>${score}</b><span>/ ${session.length}</span></div>
          <h1 style="margin:6px 0 2px">Nice work</h1>
          <p class="muted" style="margin:0">${streakLine}</p>
        </div>`));

      // Per-topic breakdown closes the loop: where you were strong / shaky.
      const rows = Object.values(tally).sort((a, b) => a.grade - b.grade || a.title.localeCompare(b.title));
      if (rows.length) {
        const card = C.el(`<div class="card"><h3 style="margin-top:0">By topic</h3></div>`);
        const list = C.el(`<div class="breakdown"></div>`);
        rows.forEach((r) => {
          const all = r.correct === r.total;
          const mark = all ? "✓" : r.correct === 0 ? "✗" : "•";
          const cls = all ? "ok" : r.correct === 0 ? "bad" : "part";
          const item = C.el(`<div class="breakdown-row ${cls}">`
            + `<span class="breakdown-mark" aria-hidden="true">${mark}</span>`
            + `<span class="breakdown-title">${r.title}</span>`
            + `<span class="breakdown-score">${r.correct}/${r.total}</span></div>`);
          list.appendChild(item);
        });
        card.appendChild(list);
        // Point weak topics at their next practice.
        const weak = rows.filter((r) => r.correct < r.total);
        if (weak.length) {
          card.appendChild(C.el(`<p class="muted" style="font-size:.86rem;margin:12px 0 0">Those came back into the rotation - they'll resurface sooner in your next session.</p>`));
        }
        view.appendChild(card);
      }

      const row = C.el(`<div style="display:flex;gap:10px;flex-wrap:wrap"></div>`);
      row.appendChild(C.button("Practise again", () => render(main, ctx, single ? { single } : undefined)));
      row.appendChild(C.button("Back home", () => ctx.router.navigate("home"), { className: "ghost" }));
      view.appendChild(row);
      main.appendChild(view);
      C.announce(`Session complete. You scored ${score} out of ${session.length}.`, true);
    }

    function safe(fn) {
      try { fn(); } catch { /* audio/render failures must not break the quiz */ }
    }
    function safeDiagnose(q, picked) {
      try { return ctx.diagnose.feedback(q, picked); } catch { return null; }
    }
    function stripTags(html) {
      return String(html).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    }
  }

  const api = { render, renderBuildTask };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.views = global.MTT.ui.views || {};
  global.MTT.ui.views.quiz = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
