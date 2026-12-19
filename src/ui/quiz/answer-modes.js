/* ui/quiz/answer-modes.js - the registry of ways to answer a practice question.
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
 * Public surface: global `MTT.ui.answerModes`.
 */
(function (global) {
  "use strict";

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

  const api = { register, forQuestion, byId, stripTags };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.answerModes = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
