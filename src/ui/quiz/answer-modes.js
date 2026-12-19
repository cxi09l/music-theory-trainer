/** ui/quiz/answer-modes.js - the registry of ways to answer a practice question.
 *
 * Each answer mode lives in its own file under src/ui/quiz/ and registers
 * itself here. The practice loop (ui/views/quiz.js) asks forQuestion(q) which
 * mode answers a question and defers to it for everything that depends on how
 * the learner answers. A mode is an object with:
 *
 *   id         unique name: "choice", "build", "sequence", "multiEcho",
 *              "pulse", "clap"
 *   rank       modes are asked in ascending rank, so a narrow mode claims a
 *              question ahead of a broader one
 *   claims(q)  true if this mode answers q
 *   mount(view, q, C, ctx, reveal, lockPlayback)
 *              renders the answer controls into view. They report through
 *              reveal(kind, pickedBtn, scoreDetail, quality), kind being
 *              "correct", "wrong" or "idk". lockPlayback(locked) disables the
 *              question's replay buttons. Returns { stop, choiceButtons,
 *              idkBtn }: stop tears the controls down (or is null);
 *              choiceButtons are picked by number keys and marked on reveal;
 *              idkBtn (or null) is disabled on reveal.
 *   render(view, q, C, ctx, onResult, lockPlayback)
 *              every mode but "choice": the answer panel alone, reporting
 *              through the mode's own onResult signature. Returns a teardown.
 *   slowReplay          offer "Replay slower" next to "Hear it"
 *   numberKeys          keys 1-9 pick a choice button
 *   countsChoices       record the number of choices with the answer
 *   unscoredConfidence  confidence recorded when an answer carries no
 *                       quality, or null
 *   yourAnswer(kind, pickedBtn, scoreDetail), correctAnswer(q)
 *              plain text logged with a miss
 *   verdict(kind, q, scoreDetail)
 *              reveal HTML for a "wrong" or "idk" answer
 *   missAnnouncement(q, scoreDetail)
 *              screen-reader text opening the feedback for an answer that was
 *              not correct
 *   revealHtml(q)       extra HTML at the end of the reveal
 *
 * Default export: the module's API object.
 *
 * @typedef {HTMLButtonElement & { _choice?: string }} ChoiceButton
 */

const modes = [];

function register(mode) {
  modes.push(mode);
  modes.sort(function (a, b) { return a.rank - b.rank; });
  return mode;
}

function forQuestion(q) {
  return modes.find(function (mode) { return mode.claims(q); }) || null;
}

function byId(id) {
  return modes.find(function (mode) { return mode.id === id; }) || null;
}

function stripTags(html) {
  return String(html).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

const IDK_TEXT = "(said I don't know)";

// A numbered button per choice (keys 1-9 pick them) and an "I don't know"
// button, appended to `view`. onPick(choice, button) gets null for both when
// the learner doesn't know.
function choiceControls(view, C, choices, onPick) {
  const wrap = C.el(`<div class="choices" role="group" aria-label="Answer choices" style="margin-top:16px"></div>`);
  const buttons = choices.map((choice, i) => {
    const btn = /** @type {ChoiceButton} */ (document.createElement("button"));
    btn.className = "choice";
    btn.type = "button";
    btn.innerHTML = `<span class="choice-key" aria-hidden="true">${i + 1}</span> ${choice}`;
    btn._choice = choice;
    btn.addEventListener("click", () => onPick(choice, btn));
    wrap.appendChild(btn);
    return btn;
  });
  view.appendChild(wrap);
  const idkBtn = document.createElement("button");
  idkBtn.className = "idk-btn";
  idkBtn.type = "button";
  idkBtn.textContent = "I don't know - explain";
  idkBtn.addEventListener("click", () => onPick(null, null));
  view.appendChild(idkBtn);
  return { buttons, idkBtn };
}

// Reveal wording for a picked answer that was wrong, or for "I don't know".
function missVerdict(kind, answer) {
  return kind === "wrong"
    ? `<span class="no">✗ Not quite</span> - the answer is <b>${answer}</b>.`
    : `<span class="idk-label">The answer is <b>${answer}</b>.</span>`;
}

const api = { register, forQuestion, byId, stripTags, choiceControls, missVerdict, IDK_TEXT };

export default api;
