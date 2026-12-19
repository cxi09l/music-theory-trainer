/* ui/views/explainer.js - the interactive "why" explainers.
 *
 * The index grid of explainers and labs, deep-link handling, and the page
 * shell around an opened explainer. The pages themselves live in
 * ui/explainers/, one file per explainer id, looked up in `MTT.ui.explainers`
 * and handed the shared components and helpers as `env`. Each grounds a "why"
 * in sound and notation rather than prose alone.
 *
 * Public surface: global `MTT.ui.views.explainer`.
 */
(function (global) {
  "use strict";

  function render(main, ctx, arg) {
    const C = ctx.C;
    const M = ctx.music;
    const N = ctx.notation;
    const A = ctx.audio;
    const SE = global.MTT.staffEditor;
    const TREBLE_RANGE = { minMidi: M.noteToMidi("A3"), maxMidi: M.noteToMidi("C6") };
    const byPitch = M.byPitch;

    const playBtn = (label, fn) => C.playButton(label, () => { try { fn(); } catch { /* ignore */ } });
    const controls = () => C.el(`<div class="explainer-controls"></div>`);
    const lessonCard = (html) => C.el(`<div class="card lesson">${html}</div>`);

    const env = { C, M, N, A, SE, TREBLE_RANGE, byPitch, playBtn, controls, lessonCard };

    // Deep-link: open a specific explainer directly (from the hash, or a
    // "dig deeper" link). arg is the explainer id (string) or { open: id }.
    const openId = typeof arg === "string" ? arg : (arg && arg.open) || null;
    if (openId) {
      const target = ctx.content.explainers.find((e) => e.id === openId);
      if (target) { openExplainer(target); return; }
    }

    const view = C.el(`<div class="view"><h1 tabindex="-1">Explainers &amp; labs</h1><p class="muted">Explore the mechanism, history and practice behind the theory. Labs let you predict, listen and compare the result without affecting mastery.</p></div>`);
    main.appendChild(view);
    const grid = C.el(`<div class="grid" style="margin-top:18px"></div>`);
    ctx.content.explainers.forEach((e) => {
      const icon = global.MTT.ui.icons.iconHtml(e.id);
      const hasLab = global.MTT.labs.forExplainer(e.id).length > 0;
      const badge = hasLab ? `<span class="pill outline">lab</span>` : "";
      grid.appendChild(C.cardButton(`<div class="topic-head">${icon}<h3>${e.title}</h3>${badge}</div><div class="why">${e.blurb}</div>`, () => ctx.router.navigate("explore", e.id)));
    });
    view.appendChild(grid);

    function openExplainer(e) {
      C.clear(main);
      const v = C.el(`<div class="view"></div>`);
      v.appendChild(C.button("← Back", () => ctx.router.navigate("explore"), { className: "ghost" }));
      v.appendChild(C.el(`<h1 tabindex="-1" style="margin-top:14px">${e.title}</h1>`));
      const labs = global.MTT.labs.forExplainer(e.id);
      if (labs.length) {
        labs.forEach((lab) => v.appendChild(global.MTT.ui.lab.render(lab, ctx)));
      } else {
        (global.MTT.ui.explainers.get(e.id) || ((host) => host.appendChild(C.el(`<div class="card"><p class="muted">Coming soon.</p></div>`))))(v, env);
      }
      main.appendChild(v);
      C.focus(v.querySelector("h1"));
    }
  }

  const api = { render };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.views = global.MTT.ui.views || {};
  global.MTT.ui.views.explainer = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
