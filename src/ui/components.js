/* ui/components.js - reusable UI primitives.
 *
 * Small, dependency-free DOM helpers shared by the views. The accessibility
 * behaviours live here so every view inherits them: an ARIA-live region for
 * announcements, keyboard-operable "card" buttons, and focus helpers.
 *
 * Default export: the module's API object.
 */
import music from "../music.js";
import notationApi from "../notation.js";

// For any value interpolated into el(): progress is restored from files and
// synced copies, so even fields expected to be numbers are untrusted.
function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function el(html) {
  const d = document.createElement("div");
  d.innerHTML = String(html).trim();
  return d.firstChild;
}

function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

// A single persistent ARIA-live region used for all announcements (answer
// feedback, view changes). polite by default; assertive for urgent updates.
let liveRegion = null;
function ensureLiveRegion() {
  if (liveRegion && document.body.contains(liveRegion)) return liveRegion;
  liveRegion = document.getElementById("a11y-live");
  if (!liveRegion) {
    liveRegion = el(`<div id="a11y-live" class="sr-only" aria-live="polite" aria-atomic="true"></div>`);
    document.body.appendChild(liveRegion);
  }
  return liveRegion;
}

function announce(message, assertive) {
  const region = ensureLiveRegion();
  region.setAttribute("aria-live", assertive ? "assertive" : "polite");
  // Clear then set on the next frame so repeated identical messages re-announce.
  region.textContent = "";
  const set = () => { region.textContent = message; };
  if (globalThis.requestAnimationFrame) globalThis.requestAnimationFrame(set);
  else set();
}

function focus(node, options) {
  if (!node) return;
  if (!node.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(node.tagName)) {
    node.setAttribute("tabindex", "-1");
  }
  try { node.focus(options); } catch { /* focus can throw on detached nodes */ }
}

function page() { return document.scrollingElement || document.documentElement; }

function scrollToTop() { page().scrollTop = 0; }

// The part of the window that sticky and fixed bars leave uncovered: the
// header at the top and, on a phone, the tab bar at the bottom.
function visibleBand() {
  const height = globalThis.innerHeight || 0;
  let top = 0, bottom = height;
  document.querySelectorAll("header.appbar, nav.tabs").forEach((bar) => {
    const r = bar.getBoundingClientRect();
    if (!r.height) return;
    if (r.top < height / 2) top = Math.max(top, r.bottom);
    else bottom = Math.min(bottom, r.top);
  });
  return { top: top + 8, bottom: bottom - 8 };
}

// Scrolls down just far enough to show `start` through `end`, without pushing
// `keep` (the learner's answer) above the visible band, unless that would
// leave the beginning of `start` hidden.
function scrollToShow(start, end, keep) {
  const band = visibleBand();
  const s = start.getBoundingClientRect();
  const needed = end.getBoundingClientRect().bottom - band.bottom;
  if (needed <= 0) return;
  const room = keep.getBoundingClientRect().top - band.top;
  const glimpse = s.top + Math.min(s.height, 96) - band.bottom;
  const delta = Math.max(Math.min(needed, room), glimpse);
  if (delta > 0) page().scrollTop += delta;
}

// A clickable card rendered as a real <button>, so it is keyboard-operable and
// announced as a button. (Plain clickable <div>s are not reachable by keyboard.)
function cardButton(innerHtml, onClick, extraClass) {
  const b = document.createElement("button");
  b.className = "card topic as-button" + (extraClass ? " " + extraClass : "");
  b.type = "button";
  b.innerHTML = innerHtml;
  b.addEventListener("click", onClick);
  return b;
}

function button(label, onClick, opts) {
  opts = opts || {};
  const b = document.createElement("button");
  b.className = "btn" + (opts.className ? " " + opts.className : "");
  b.type = "button";
  b.textContent = label;
  if (opts.ariaLabel) b.setAttribute("aria-label", opts.ariaLabel);
  b.addEventListener("click", onClick);
  return b;
}

// Asks in a browser dialog; `fallback` answers where there is none.
function ask(message, fallback) {
  return typeof confirm === "function" ? !!confirm(message) : !!fallback;
}

function playButton(label, fn) {
  const b = document.createElement("button");
  b.className = "audio-btn";
  b.type = "button";
  b.innerHTML = "▶ " + label;
  b.addEventListener("click", fn);
  return b;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const openModals = new Set();

// Everything behind a modal, minus the live region so announcements still land.
function makeBackgroundInert(overlay) {
  const inerted = [...document.body.children]
    .filter((node) => node !== overlay && !node.hasAttribute("inert") && !node.hasAttribute("aria-live"));
  for (const node of inerted) node.setAttribute("inert", "");
  return () => { for (const node of inerted) node.removeAttribute("inert"); };
}

// Open an explainer in a floating panel without leaving the current view.
// Returns { body, close } where `body` is the container to render into and
// `close()` tears down the overlay and returns focus to the opener.
function openExplainerModal(trigger) {
  const opener = trigger || document.activeElement;
  const overlay = document.createElement("div");
  overlay.className = "explainer-modal-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Explainer");

  const panel = document.createElement("div");
  panel.className = "explainer-modal-panel";

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "explainer-modal-close btn ghost";
  closeBtn.setAttribute("aria-label", "Close explainer");
  closeBtn.textContent = "✕";

  const body = document.createElement("div");
  body.className = "explainer-modal-body";

  panel.appendChild(closeBtn);
  panel.appendChild(body);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  const restoreBackground = makeBackgroundInert(overlay);
  // The overlay sits outside <main>, whose observer draws staves and signs.
  const notation = notationApi;
  const drawing = notation ? notation.autoHydrate(body) : null;

  function close() {
    if (!openModals.delete(close)) return;
    if (drawing) drawing.disconnect();
    document.removeEventListener("keydown", onKeydown);
    overlay.remove();
    restoreBackground();
    if (opener) { try { opener.focus(); } catch { /* ignore */ } }
  }

  // Tab is trapped within the panel (wrap-around); Escape lives on `document`
  // for the modal's whole lifetime so it fires no matter where focus has drifted.
  function onKeydown(e) {
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    if (e.key !== "Tab") return;
    const items = /** @type {NodeListOf<HTMLElement>} */ (panel.querySelectorAll(FOCUSABLE_SELECTOR));
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  closeBtn.addEventListener("click", close);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  document.addEventListener("keydown", onKeydown);
  openModals.add(close);

  closeBtn.focus();

  return { body, close };
}

function closeModals() {
  for (const close of [...openModals].reverse()) close();
}

/** @typedef {HTMLDivElement & { update: (frame: { midi: number|null, cents: number, clarity: number }) => void,
 *   setTarget: (name?: string) => void }} PitchMeter */

// A pitch meter for aural singing tasks. Shows target note, a needle that
// tracks detected pitch, and colour feedback (on/off pitch).
// Call meter.update({ midi, cents, clarity }) on each detector frame.
// Call meter.setTarget(noteName) to label what the user should sing.
// Pass options.levelOnly=true for sequence mode where no single target exists:
// the ♭/♯ labels are hidden and the meter acts as a plain recording-level bar.
function pitchMeter(targetName, options) {
  const levelOnly = options && options.levelOnly;
  const wrap = /** @type {PitchMeter} */ (document.createElement("div"));
  wrap.className = "pitch-meter" + (levelOnly ? " pitch-meter-level" : "");
  wrap.setAttribute("aria-label", levelOnly ? "Recording level" : "Pitch meter");
  const lowLabel  = levelOnly ? "" : "♭ too low";
  const highLabel = levelOnly ? "" : "too high ♯";
  const centerLabel = levelOnly ? "Level" : (targetName || "?");
  wrap.innerHTML =
    `<div class="pitch-meter-labels"><span class="pitch-low">${lowLabel}</span><span class="pitch-target-label">${centerLabel}</span><span class="pitch-high">${highLabel}</span></div>`
    + `<div class="pitch-bar" role="meter" aria-label="${levelOnly ? "Recording level" : "Pitch accuracy in cents"}" aria-valuemin="-50" aria-valuemax="50" aria-valuenow="0">`
    + `  <div class="pitch-zone good"></div>`
    + `  <div class="pitch-needle" aria-hidden="true"></div>`
    + `</div>`
    + `<div class="pitch-reading">–</div>`;

  const bar = /** @type {HTMLElement} */ (wrap.querySelector(".pitch-bar"));
  const needle = /** @type {HTMLElement} */ (wrap.querySelector(".pitch-needle"));
  const reading = /** @type {HTMLElement} */ (wrap.querySelector(".pitch-reading"));

  wrap.update = function ({ midi, cents }) {
    if (midi == null) {
      needle.className = "pitch-needle";
      needle.style.left = "50%";
      reading.textContent = "–";
      bar.setAttribute("aria-valuenow", "0");
      return;
    }
    const clamped = Math.max(-50, Math.min(50, cents));
    const pct = 50 + (clamped / 50) * 46;
    needle.style.left = pct + "%";
    const onPitch = Math.abs(cents) < 25;
    needle.className = "pitch-needle" + (onPitch ? " on-pitch" : " off-pitch");
    const midiName = music.midiToName(midi);
    reading.textContent = midiName + (cents >= 0 ? "+" : "") + cents + "¢";
    bar.setAttribute("aria-valuenow", String(clamped));
  };

  wrap.setTarget = function (name) {
    wrap.querySelector(".pitch-target-label").textContent = name || "?";
  };

  return wrap;
}

// One row of a score breakdown: ✓ all right, ✗ none right, • some.
function scoreRow(title, got, total) {
  const all = got === total;
  const mark = all ? "✓" : got === 0 ? "✗" : "•";
  const cls = all ? "ok" : got === 0 ? "bad" : "part";
  return el(`<div class="breakdown-row ${cls}"><span class="breakdown-mark" aria-hidden="true">${mark}</span>`
    + `<span class="breakdown-title">${title}</span><span class="breakdown-score">${got}/${total}</span></div>`);
}

// Where the learner is in a run of questions or steps; `at` counts from 0.
function progressRow(noun, at, total) {
  const dots = Array.from({ length: total }, (_, i) => `<span class="${i < at ? "done" : i === at ? "now" : ""}"></span>`).join("");
  return el(`<div class="progress-row" role="img" aria-label="${noun} ${at + 1} of ${total}">`
    + `<div class="progress-dots" aria-hidden="true">${dots}</div><span class="progress-count">${at + 1} / ${total}</span></div>`);
}

// A button per grade; `selected`, if given, stands out.
function gradePicker(grades, { label, selected, onPick }) {
  const group = el(`<div class="grade-picker" role="group" aria-label="${label}"></div>`);
  grades.forEach(({ grade }) => {
    const b = button(String(grade), () => onPick(grade), { ariaLabel: gradeLabel(grade) });
    b.className = "grade-pick" + (grade === selected ? " on" : "");
    if (grade === selected) b.setAttribute("aria-current", "true");
    group.appendChild(b);
  });
  return group;
}

// A note offering to pick up an interrupted session. `actions` are
// [label, onClick, className?] triples, laid out in one row.
function resumeBox(heading, line, actions) {
  const panel = el(`<div class="why-box resume-box" role="note">
      <p style="margin:0 0 8px"><strong>▶ ${heading}</strong></p>
      <p style="margin:0 0 10px">${line}</p>
    </div>`);
  const row = el(`<div class="button-row"></div>`);
  actions.forEach(([label, onClick, className]) => row.appendChild(button(label, onClick, { className: className || "" })));
  panel.appendChild(row);
  return panel;
}

// The learner's own staff for a written answer, labelled with what they said.
function attemptStaff(spec, yourAnswer) {
  return notationApi.staff(Object.assign({}, spec, { label: "Your answer: " + yourAnswer }));
}

function gradeLabel(grade) {
  return grade === 0 ? "Initial Grade" : `Grade ${grade}`;
}

const api = { el, escapeHtml, gradeLabel, attemptStaff, clear, announce, ensureLiveRegion, focus, scrollToTop, scrollToShow, cardButton, button, ask, playButton, openExplainerModal, closeModals, pitchMeter, scoreRow, progressRow, gradePicker, resumeBox };

export default api;
