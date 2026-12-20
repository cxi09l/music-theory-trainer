/* ui/quiz/build.js - the constructed-answer mode.
 *
 * Answers a q.buildTask question by building the notes on an interactive
 * staff, placed with the mouse, the keyboard, or a piano. The placement
 * diagnostic reuses the staff panel through `renderBuildTask` in ui/views/quiz.js.
 *
 * Registers answer mode "build" in ui/quiz/answer-modes.js; ui/views/quiz.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import staffEditor from "../../staff-editor.js";
import staffCheck from "../../staff-check.js";
import answerModes from "./answer-modes.js";
import pianoCapture from "./piano-capture.js";
import takes from "./takes.js";

const { pianoInput } = pianoCapture;
const { IDK_TEXT } = answerModes;

// Constructed-answer questions (q.buildTask): the learner builds the answer on
// an interactive staff instead of choosing from a list.
// `onResult(correct, detail, attempt)` is called when they press "Check
// answer", with the learner's staff as a notation.js spec, and
// only then are the notes marked right or wrong: marking them as they move
// would give the answer away. A task with a `check` spec is graded by
// staff-check.js, which marks where each error is; one without is graded
// note by note against `target`. `opts.quiet` (a mock paper) marks nothing
// and has no button: `onResult(correct, null, snapshot)` follows every edit,
// with the editor's snapshot, and `opts.restore` takes a snapshot up again.
// Returns a teardown that destroys the editor.
function renderBuildTask(view, q, C, ctx, onResult, lockPlayback, opts) {
  const task = q.buildTask;
  const quiet = !!(opts && opts.quiet);

  const panel = C.el(`<div class="build-panel"></div>`);
  const editor = staffEditor.create(Object.assign({}, task, quiet ? {
    restore: opts.restore,
    onChange: (notes) => {
      const snapshot = editor.snapshot();
      onResult(judge(task, snapshot, notes).correct, null, snapshot);
    },
  } : {}));
  panel.appendChild(editor.el);

  let checkBtn = null;
  if (!quiet) {
    const actionRow = C.el(`<div class="build-actions"></div>`);
    checkBtn = C.button("Check answer", function () {
      const notes = editor.getNotes();
      const verdict = judge(task, editor.getModel(), notes);
      if (!task.check) editor.setValidity(staffEditor.slotValidity(notes, task.target, gradeOptions(task)));
      else editor.setMarks(verdict.correct ? null : verdict.marks, verdict.message);
      onResult(verdict.correct, verdict.message || null, editor.getStaffSpec());
    });
    actionRow.appendChild(checkBtn);
    if (task.playAttempt) {
      actionRow.appendChild(C.playButton("Hear your bar", function () {
        takes.silence(ctx);
        try { task.playAttempt(editor.getModel()); } catch { /* audio unavailable */ }
      }));
    }
    panel.appendChild(actionRow);
  }
  const stopPiano = task.piano === false ? function () {} : buildFromPiano(panel, editor, task, C, ctx);
  view.appendChild(panel);
  editor.focusFirst();

  return function () {
    stopPiano();
    if (checkBtn) checkBtn.disabled = true;
    try { editor.destroy(); } catch { /* ok */ }
  };
}

function gradeOptions(task) {
  return { spelling: task.spelling, ignoreOctave: task.ignoreOctave, ordered: task.ordered };
}

// Grades a staff answer from the editor's getModel() (or snapshot()) and
// getNotes(). A task with a `check` spec gives staff-check.js's
// { correct, marks, message }; one without gives { correct }.
function judge(task, model, notes) {
  if (task.check) return staffCheck.check(task.check, model);
  return { correct: staffEditor.grade(notes, task.target, gradeOptions(task)) };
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
      timer = globalThis.setTimeout(function () {
        timer = null;
        const notes = editor.takesChord ? struck.concat(source.held()) : struck;
        struck = [];
        editor.play(notes);
      }, CHORD_WINDOW_MS);
    });
    const stopSubscription = unsubscribe;
    unsubscribe = function () { if (timer) globalThis.clearTimeout(timer); stopSubscription(); };
  }
  box.appendChild(hint);
  box.appendChild(piano.host);
  panel.appendChild(box);
  return function () {
    if (unsubscribe) unsubscribe();
    unsubscribe = null;
    box.hidden = true;
  };
}

const mode = answerModes.register({
  id: "build",
  rank: 10,
  claims: function (q) { return !!q.buildTask; },
  render: renderBuildTask,
  mount: function (view, q, C, ctx, reveal) {
    let attempt = null;
    const stop = renderBuildTask(view, q, C, ctx, function (correct, detail, staff) {
      attempt = staff;
      reveal(correct ? "correct" : "wrong", null, detail || null);
    });
    const idkBtn = document.createElement("button");
    idkBtn.className = "idk-btn";
    idkBtn.type = "button";
    idkBtn.textContent = "I don't know - show me";
    idkBtn.addEventListener("click", () => reveal("idk", null));
    view.appendChild(idkBtn);
    return { stop, choiceButtons: [], idkBtn, keep: view.querySelector(".build-panel"), attempt: () => attempt };
  },
  slowReplay: false,
  numberKeys: false,
  countsChoices: false,
  unscoredConfidence: null,
  yourAnswer: function (kind, pickedBtn, detail) {
    if (kind === "idk") return IDK_TEXT;
    return detail || "(built the wrong notes)";
  },
  correctAnswer: function (q) {
    return q.buildTask.answerText || "(constructed on the staff)";
  },
  verdict: function (kind, q, detail) {
    return kind === "wrong"
      ? `<span class="no">✗ Not quite.</span>` + (detail ? ` ${detail}` : "")
      : `<span class="idk-label">Here's how it's built.</span>`;
  },
  missAnnouncement: function (q, detail) { return "Not quite. " + (detail ? detail + " " : ""); },
  revealHtml: function () { return ""; },
});

export default mode;
