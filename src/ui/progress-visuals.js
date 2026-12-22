/* ui/progress-visuals.js - small progress graphics shared by the views.
 *
 * Each one says in text what it shows, so none relies on colour: a bar of
 * skills by how well they are known, with its key, a ring for the share that is secure,
 * and a grid of recent practice days.
 *
 * Default export: the module's API object.
 */
import C from "./components.js";
import practiceDays from "../core/practice-days.js";

// Drawn and listed in this order, from the counts analytics.skillCounts gives.
const LEVELS = ["secure", "learning", "unseen"];

/** A bar split by how well skills are known, with each part's count listed beneath it. */
function skillBar(name, counts) {
  const parts = LEVELS.filter((level) => counts[level] > 0).map((level) => ({ level, text: `${counts[level]} ${level}` }));
  return C.el(`<div class="skill-bar">
      <div class="skill-bar-track" role="img" aria-label="${C.escapeHtml(name)} skills: ${parts.map((p) => p.text).join(", ")}">${
    parts.map((p) => `<span class="skill-${p.level}" style="flex-grow:${counts[p.level]}"></span>`).join("")}</div>
      <div class="skill-key" aria-hidden="true">${
    parts.map((p) => `<span><i class="skill-${p.level}"></i>${p.text}</span>`).join("")}</div>
    </div>`);
}

/** Inline HTML for a ring and "3/8", read out as "3 of 8 skills secure". */
function secureRing(counts) {
  const share = Math.round((counts.secure / counts.total) * 100);
  return `<span class="secure-ring" aria-hidden="true" style="--share:${share}%"></span>`
    + `<span class="secure-count" aria-hidden="true">${counts.secure}/${counts.total}</span>`
    + `<span class="sr-only">, ${counts.secure} of ${counts.total} skills secure</span>`;
}

/** The last fortnight's days, ticked where practice was credited; null before the first. */
function dayGrid(days, now) {
  const recent = practiceDays.recent(days, now);
  if (!recent.length) return null;
  const total = recent.filter((day) => day.practised).length;
  const span = recent.length === 1 ? "Practised today" : `${total} of the last ${recent.length} days`;
  const today = recent[recent.length - 1].practised ? "today included" : "not yet today";
  const cells = recent.map((day) => `<span class="day${day.practised ? " done" : ""}">`
    + `<i>${day.practised ? "✓" : ""}</i>${"SMTWTFS"[new Date(day.at).getDay()]}</span>`).join("");
  return C.el(`<div class="card day-grid-card">
      <p><b>${span}</b>${recent.length === 1 ? "" : ` practised, ${today}`}</p>
      <div class="day-grid" aria-hidden="true">${cells}</div>
    </div>`);
}

const api = { skillBar, secureRing, dayGrid };

export default api;
