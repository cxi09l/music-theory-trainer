/* core/strands.js - the strands the Learn, Aural and Progress views group by.
 *
 * Every skill belongs to one strand; a topic is listed under each strand its
 * skills belong to. DOM-free.
 *
 * Default export: the module's API object.
 */
import analytics from "./analytics.js";

const THEORY = [
  { id: "notation", label: "Notation & clefs" },
  { id: "rhythm", label: "Rhythm & metre" },
  { id: "keys", label: "Keys & scales" },
  { id: "intervals", label: "Intervals" },
  { id: "harmony", label: "Harmony & analysis" },
  { id: "terminology", label: "Terms & instruments" },
];

const AURAL = [
  { id: "pulse-rhythm", label: "Pulse & rhythm" },
  { id: "pitch-memory", label: "Pitch & memory" },
  { id: "sight-singing", label: "Singing from notation" },
  { id: "harmony-tonality", label: "Harmony & tonality" },
  { id: "musical-features", label: "Musical features" },
];

const AURAL_STRAND_OF = {
  "aural-rhythm": "pulse-rhythm",
  "aural-pitch": "pitch-memory",
  "aural-harmony": "harmony-tonality",
  "aural-features": "musical-features",
};

/** The id of the strand a written or aural objective belongs to. */
function ofObjective({ id, strand }) {
  if (/\.sight-sing/.test(id)) return "sight-singing";
  if (/\.tonality\./.test(id)) return "harmony-tonality";
  return AURAL_STRAND_OF[strand] || strand;
}

// The topics without objectives are the open-ended writing ones.
function ofTopic(topic) {
  const objectives = topic.objectives || [];
  return objectives.length ? [...new Set(objectives.map(ofObjective))] : ["harmony"];
}

/** Skill counts for all of `topics`' practisable skills, and for each of `strands` with any. */
function progress(strands, srsMap, topics, now) {
  const skills = analytics.uniqueObjectives(topics.filter((topic) => typeof topic.questions === "function"));
  return {
    all: analytics.skillCounts(srsMap, skills, now),
    strands: strands
      .map((strand) => ({ ...strand, counts: analytics.skillCounts(srsMap, skills.filter((skill) => ofObjective(skill) === strand.id), now) }))
      .filter((strand) => strand.counts.total > 0),
  };
}

const api = { THEORY, AURAL, ofObjective, ofTopic, progress };

export default api;
