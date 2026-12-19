/* ui/grade-suggestion.js - the "move to Grade N?" prompt.
 *
 * Renders analytics.gradeSuggestion as a card the learner accepts or declines;
 * the working grade only changes on an explicit tap. Declining records the
 * from>to pair, so the session-end nudge stays quiet until the evidence points
 * somewhere new, while the Progress view can still show it on request.
 *
 * Public surface: global `MTT.ui.gradeSuggestion`.
 */
(function (global) {
  "use strict";

  /**
   * @param {object} ctx app context
   * @param {{ respectDismissal?: boolean, onAccept?: function }} [opts]
   * @returns {HTMLElement|null}
   */
  function card(ctx, opts) {
    const o = opts || {};
    const C = ctx.C;
    const store = ctx.store;
    const settings = store.settings();
    const topics = ctx.session.quizableTopics(ctx.content);
    const s = ctx.analytics.gradeSuggestion(store.srsMap(), topics, settings.grade);
    if (!s) return null;
    if (o.respectDismissal && settings.gradeSuggestionDismissed === s.key) return null;

    const title = s.direction === "up" ? `Ready for Grade ${s.grade}?` : `Step back to Grade ${s.grade}?`;
    const el = C.el(`<div class="card grade-suggestion" data-direction="${s.direction}">`
      + `<h3 style="margin-top:0"></h3><p class="muted" style="margin-top:0"></p>`
      + `<div class="grade-suggestion-actions" style="display:flex;gap:10px;flex-wrap:wrap"></div></div>`);
    el.querySelector("h3").textContent = title;
    el.querySelector("p").textContent = s.reason + " Your grade sets what daily practice leads with; you can change it any time.";
    const actions = el.querySelector(".grade-suggestion-actions");

    actions.appendChild(C.button(`Switch to Grade ${s.grade}`, () => {
      store.setSetting("grade", s.grade);
      store.setSetting("gradeChosen", true);
      store.setSetting("gradeSuggestionDismissed", null);
      if (ctx.syncHeader) ctx.syncHeader();
      C.announce(`Grade set to ${s.grade}.`, true);
      if (o.onAccept) { o.onAccept(s); return; }
      C.clear(el);
      el.appendChild(C.el(`<p style="margin:0"></p>`)).textContent = `Done: you're now working at Grade ${s.grade}.`;
    }));
    actions.appendChild(C.button(`Stay on Grade ${s.from}`, () => {
      store.setSetting("gradeSuggestionDismissed", s.key);
      C.announce(`Staying on Grade ${s.from}.`);
      el.remove();
    }, { className: "ghost" }));
    return el;
  }

  const api = { card };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.gradeSuggestion = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
