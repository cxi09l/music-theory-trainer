/* content/aural/describe.js - reading and marking a description of the
 * music in the learner's own words, feature by feature.
 *
 * A described question (q.describe, built in generators/features.js) offers
 * categories, one per feature. Each category has its possible answers
 * (`values`, labels such as "Loud (forte)") and the right one. The learner
 * answers a category by picking a value or by typing words, which interpret()
 * reads against VOCABULARY: every word or phrase that names a value,
 * including the words of its own label.
 *
 * A category is answered when it reads as exactly one value. A change
 * ("getting quieter") outranks a level ("loud") it is heard with, as in "loud,
 * then getting quieter", and likewise a tempo change outranks "steady".
 * Two values otherwise make the answer unclear, as does a negation ("not
 * fast"), since an examiner wants to hear what the music did.
 *
 * mark() gives each category right or wrong and the credit: the share of
 * categories right when every category is asked for, or, when the learner
 * picks which to describe, the right ones over the larger of the number
 * required and the number described, so a wrong extra feature costs as much
 * as a missing one and guessing at every category does not pay.
 *
 * Default export: the module's API object.
 */

// Words and phrases, in the learner's likely vocabulary, for each value
// label. A label's own words count too (see wordsOf).
const VOCABULARY = {
  "Loud (forte)": ["loud", "forte", "f", "ff", "fortissimo", "strong", "powerful", "bold"],
  "Quiet (piano)": ["quiet", "soft", "piano", "p", "pp", "pianissimo", "gentle", "hushed", "delicate"],
  "Getting louder (crescendo)": ["louder", "crescendo", "cresc", "growing", "builds", "building", "swelling", "swells"],
  "Getting quieter (diminuendo)": ["quieter", "softer", "diminuendo", "dim", "decrescendo", "fading", "fades", "dying away"],
  "Suddenly louder (subito forte)": ["suddenly louder", "suddenly loud", "sudden forte", "subito f", "suddenly got louder", "suddenly became loud", "jumps to loud", "jumped to loud", "suddenly forte"],
  "Suddenly quieter (subito piano)": ["suddenly quieter", "suddenly quiet", "suddenly soft", "suddenly softer", "sudden piano", "subito p", "suddenly got quieter", "suddenly got softer", "suddenly became quiet", "drops to quiet", "dropped to quiet", "suddenly piano"],
  "Smooth (legato)": ["smooth", "legato", "joined", "connected", "slurred"],
  "Detached (staccato)": ["detached", "staccato", "short", "spiky", "separated", "bouncy", "crisp", "clipped"],
  "Getting faster": ["faster", "quicker", "accelerando", "accel", "speeds up", "speeding up", "pushes on", "hurries"],
  "Getting slower": ["slower", "ritardando", "rit", "rallentando", "rall", "slows down", "slowing down", "broadens", "holds back"],
  "Staying the same": ["steady", "same", "constant", "unchanged", "no change", "didnt change", "doesnt change", "kept the same"],
  "Major": ["major"],
  "Minor": ["minor"],
  "march-like": ["march", "marching", "march like", "military", "stately", "striding"],
  "playful": ["playful", "light hearted", "jolly", "cheeky", "skipping", "frisky", "humorous", "teasing"],
  "songful": ["songful", "song like", "singing", "lyrical", "cantabile", "tender", "expressive"],
  "solemn": ["solemn", "grave", "serious", "mournful", "sombre", "somber", "funeral", "dignified"],
  "Baroque": ["baroque"],
  "Classical": ["classical"],
  "Romantic": ["romantic"],
  "Twentieth century": ["twentieth century", "20th century", "1900s", "modern"],
  "A single melodic line": ["single line", "one line", "monophonic", "unaccompanied", "solo line", "unison", "just the tune", "melody only"],
  "A melody with chordal accompaniment": ["accompanied", "accompaniment", "homophonic", "tune with chords", "melody with chords", "chordal"],
  "Two independent moving lines": ["two lines", "two parts", "contrapuntal", "counterpoint", "polyphonic", "independent lines", "imitative"],
  "AB (binary)": ["binary", "ab", "two sections", "two part form"],
  "ABA (ternary)": ["ternary", "aba", "three sections", "three part form"],
  "AABA (song form)": ["song form", "aaba", "32 bar", "thirty two bar"],
};

// Values that win over others heard with them in one answer.
const OUTRANKS = {
  "Getting louder (crescendo)": ["Loud (forte)", "Quiet (piano)"],
  "Getting quieter (diminuendo)": ["Loud (forte)", "Quiet (piano)"],
  "Suddenly louder (subito forte)": ["Loud (forte)", "Quiet (piano)", "Getting louder (crescendo)"],
  "Suddenly quieter (subito piano)": ["Loud (forte)", "Quiet (piano)", "Getting quieter (diminuendo)"],
  "Getting faster": ["Staying the same"],
  "Getting slower": ["Staying the same"],
};

const NEGATIONS = ["not", "never", "isnt", "wasnt", "didnt", "doesnt", "neither", "nor"];

// A word's ending that changes nothing about what it names: "quietly",
// "smoothly", "solemnly".
const stem = (word) => (word.length > 4 && word.endsWith("ly") ? word.slice(0, -2) : word);

// Section letters, which a learner may space or hyphenate ("A B A", "a-b-a").
const SECTIONS = /^[ab]+$/;

// Lower case words and numbers, apostrophes dropped, with neighbouring
// section letters joined into one word.
function normalize(text) {
  const words = String(text == null ? "" : text).toLowerCase().replace(/['’]/g, "")
    .split(/[^a-z0-9]+/).filter(Boolean);
  const out = [];
  words.forEach((w, i) => {
    if (i > 0 && SECTIONS.test(w) && SECTIONS.test(words[i - 1])) out[out.length - 1] += w;
    else out.push(SECTIONS.test(w) ? w : stem(w));
  });
  return out;
}

// The words that name a value: its vocabulary, and its label with any
// parenthetical read on its own ("Loud (forte)" gives "loud" and "forte").
function wordsOf(label) {
  const own = String(label).split(/[()]/).map((s) => s.trim()).filter(Boolean);
  return [...new Set(own.concat(VOCABULARY[label] || []).map((p) => normalize(p).join(" ")).filter(Boolean))];
}

const contains = (tokens, phrase) => ` ${tokens.join(" ")} `.includes(` ${phrase} `);

/**
 * What `text` says, read against `values` (labels): { status, value, heard }.
 * status is "empty", "unknown", "unclear" or "ok" with `value` the label;
 * an unclear reading has `reason` "negated" or "ambiguous". `heard` lists
 * every value it named.
 */
function interpret(text, values) {
  const tokens = normalize(text);
  if (!tokens.length) return { status: "empty", value: null, heard: [] };
  const hits = values.map((v) => ({ v, phrases: wordsOf(v).filter((p) => contains(tokens, p)) })).filter((h) => h.phrases.length);
  const heard = hits.map((h) => h.v);
  const negated = tokens.some((t) => NEGATIONS.includes(t) && !hits.some((h) => h.phrases.some((p) => p.split(" ").includes(t))));
  if (negated) return { status: "unclear", reason: "negated", value: null, heard };
  if (!heard.length) return { status: "unknown", value: null, heard };
  const top = heard.filter((v) => !heard.some((w) => (OUTRANKS[w] || []).includes(v)));
  return top.length === 1 ? { status: "ok", value: top[0], heard } : { status: "unclear", reason: "ambiguous", value: null, heard };
}

/**
 * Marks `picks` (category id -> the value label it reads as, or null) against
 * a described question's `spec` (q.describe): { categories, described,
 * right, out, credit }, `out` being what the right ones are counted out of,
 * each category with what was given and whether it was right.
 */
function mark(spec, picks) {
  const categories = spec.categories.map((c) => {
    const given = (picks && picks[c.id]) || null;
    return { id: c.id, label: c.label, given, answer: c.answer, right: given === c.answer };
  });
  const described = categories.filter((c) => c.given).length;
  const right = categories.filter((c) => c.right).length;
  const out = spec.open ? Math.max(spec.require, described) : categories.length;
  return { categories, described, right, out, credit: out ? right / out : 0 };
}

/** One line per category described: "Dynamics: Loud (forte)". */
function summary(marked) {
  return marked.categories.filter((c) => c.given).map((c) => `${c.label}: ${c.given}`).join("; ");
}

const api = { VOCABULARY, normalize, wordsOf, interpret, mark, summary };

export default api;
