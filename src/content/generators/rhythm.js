/* content/generators/rhythm.js - question generators for the rhythm strand:
 * note values, dots, tuplets, time signatures, metre and bar completion.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import N from "../../notation.js";
import curriculum from "../../core/curriculum-manifest.js";
import RM from "../../rhythm-model.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import rhythmBuild from "./rhythm-build.js";
import timeSignaturesData from "../data/time-signatures.js";

const { pick, pickAdded, choices, tieredChoices, taggedChoices, tagsOn, withNotes, staffBlock, a11y } = helpers;
const { pickInScope } = buildTasks;
const { TIMES } = timeSignaturesData;
const SCOPE = curriculum.WRITTEN_SCOPE;

// Lengths by value name, longest first.
const LENGTH = Object.fromEntries(Object.keys(RM.VALUE_NAME).sort((a, b) => RM.valueTicks(b, 0) - RM.valueTicks(a, 0))
  .map((duration) => [RM.VALUE_NAME[duration], RM.valueTicks(duration, 0)]));
/** @type {[string, number][]} */
const DOTS = [["double-dotted ", 1.75], ["dotted ", 1.5], ["", 1]];
function lengthOf(name) {
  const [prefix, factor] = DOTS.find(([d]) => name.startsWith(d));
  return LENGTH[name.slice(prefix.length)] * factor;
}
const VALUE_NAMES = DOTS.map(([d]) => d).reverse().flatMap((d) => Object.keys(LENGTH).map((name) => d + name));
const nameOfLength = (ticks) => VALUE_NAMES.find((name) => lengthOf(name) === ticks);

const FRACTION = { 0: "", 0.25: "¼", 0.5: "½", 0.75: "¾" };
// "3", "1½" or "½"; null for a count that is no whole number of quarters.
function mixed(count) {
  const part = FRACTION[count % 1];
  return part === undefined ? null : `${Math.floor(count) || (part ? "" : 0)}${part}`;
}
const plural = (count, noun) => `${mixed(count)} ${noun}${count > 1 ? "s" : ""}`;

// How long a value picked by name lasts, counted in `unit`s.
function valueNote(name, unit) {
  if (name === unit) return `A <b>${name}</b> is only one of them.`;
  const count = lengthOf(name) / LENGTH[unit];
  return count < 1 ? `A <b>${name}</b> is shorter than a single ${unit}.`
    : mixed(count) && `A <b>${name}</b> lasts as long as ${plural(count, unit)}.`;
}
// What a picked count of `unit`s adds up to, beside the value asked about.
function countNote(count, unit, whole) {
  const ticks = count * LENGTH[unit];
  const name = nameOfLength(ticks);
  return `${count} ${unit}${count > 1 ? "s" : ""} ${count > 1 ? "last" : "lasts"} `
    + (name ? `as long as a <b>${name}</b>.` : `${ticks > lengthOf(whole) ? "longer" : "less time"} than a ${whole}.`);
}

/** @type {[string, string, number][]} */
const VALUE_PAIRS = [
  ["semibreve", "minims", 2], ["minim", "crotchets", 2], ["crotchet", "quavers", 2], ["quaver", "semiquavers", 2],
  ["semibreve", "crotchets", 4], ["minim", "quavers", 4], ["crotchet", "semiquavers", 4], ["semibreve", "quavers", 8],
];
// The shorter end of the tree (demisemiquaver) and the longer (breve), used by
// the grades that introduce them. Counts stop at 16: the written paper asks
// how many crotchets make a breve, not how many semiquavers.
const VALUE_PAIRS_DEMI = [
  ["semiquaver", "demisemiquavers", 2], ["dotted semiquaver", "demisemiquavers", 3], ["quaver", "demisemiquavers", 4],
  ["dotted quaver", "demisemiquavers", 6], ["crotchet", "demisemiquavers", 8], ["minim", "demisemiquavers", 16],
];
const VALUE_PAIRS_BREVE = [
  ["breve", "semibreves", 2], ["breve", "minims", 4], ["breve", "crotchets", 8], ["breve", "quavers", 16],
];
const COUNTS = ["1", "2", "3", "4", "6", "8", "12", "16"];
// Asked both ways round: how many short notes fill a long one, and which long
// note a run of short ones adds up to. Wrong names come from the same pairs,
// so no grade meets a value it has not learned.
function noteValueQuestion(rng, pairs) {
  const set = pairs || VALUE_PAIRS;
  const [big, small, n] = pick(rng, set);
  const smallSingular = small.replace(/s$/, "");
  const explanation = `A ${big} lasts <b>${n} ${small}</b>. ${N.glyph(big)} = ${n} × ${N.glyph(smallSingular)}`;
  if (rng.bool()) {
    const names = [...new Set(set.flatMap(([b, s]) => [b, s.replace(/s$/, "")]))];
    // With one long value in the set, asking for it would always have the
    // same answer, so ask for the short one instead.
    if (set.every(([b]) => b === big)) {
      return withNotes({
        prompt: `Which note fits exactly <b>${n}</b> times into a <b>${N.signValues(big)}</b>?`,
        choices: choices(rng, smallSingular, names.filter((v) => v !== big)),
        answer: smallSingular,
        explanation,
        meta: { type: "noteValue", ask: "short" },
      }, (c) => (lengthOf(c) > lengthOf(big) ? `A <b>${c}</b> is longer than a ${big}.`
        : `<b>${plural(lengthOf(big) / lengthOf(c), c)}</b> fit into a ${big}.`));
    }
    return withNotes({
      prompt: `Which single note lasts as long as <b>${n} ${N.signValues(small)}</b>?`,
      choices: choices(rng, big, names.filter((v) => v !== smallSingular)),
      answer: big,
      explanation,
      meta: { type: "noteValue", ask: "long" },
    }, (c) => valueNote(c, smallSingular));
  }
  const { choices: list, distractors } = taggedChoices(rng, String(n),
    [String(n * 2), String(n / 2)].filter((c) => COUNTS.includes(c)).map((c) => [c, "value-halving"]), COUNTS);
  return withNotes({
    prompt: `How many <b>${N.signValues(small)}</b> fit in a <b>${N.signValues(big)}</b>?`,
    choices: list,
    answer: String(n),
    explanation,
    meta: { type: "noteValue", ask: "count", n, big, small, distractors },
  }, (c) => countNote(Number(c), smallSingular, big));
}
const TIME_CATS = ["simple duple", "simple triple", "simple quadruple", "compound duple", "compound triple", "compound quadruple"];
function timeClassifyQuestion(rng, grade = 3) {
  const sig = pickInScope(rng, grade, "timeSignatures");
  const t = TIMES.find((x) => x.sig === sig);
  const [kind, count] = t.cat.split(" ");
  const top = Number(t.sig.split("/")[0]);
  const tagged = [];
  if (kind === "compound") tagged.push([`simple ${count}`, "compound-grouping"]);
  else if (top % 3 === 0) tagged.push([`compound ${count}`, "compound-top-number"]);
  const { choices: list, distractors } = taggedChoices(rng, t.cat, tagged, TIME_CATS);
  return withNotes({
    prompt: `How is the time signature <b>${t.sig}</b> described?`,
    choices: list,
    answer: t.cat,
    explanation: `<b>${t.sig}</b> is <b>${t.cat}</b>: ${t.why}.`,
    meta: { type: "metre", sig: t.sig, distractors },
  }, (c) => {
    const [kindOf, countOf] = c.split(" ");
    const beats = { duple: "two", triple: "three", quadruple: "four" }[countOf];
    return `<b>${helpers.cap(c)}</b> means ${beats} beats in a bar, each dividing into ${kindOf === "compound" ? "three" : "two"}.`;
  });
}
// A dot adds half, so each plain pair holding 2 or 4 holds 3 or 6 when dotted.
const DOTTED_PAIRS = VALUE_PAIRS.filter(([, , n]) => n <= 4).map(([b, s, n]) => [b, s, (n * 3) / 2]);
// Each pair as a dotted note, and as a dotted rest where Grade 2 names one.
const DOTTED_ITEMS = DOTTED_PAIRS.flatMap(([base, small, n]) => [false, true]
  .map((rest) => ({ base, small, n, rest, whole: `dotted ${base}${rest ? " rest" : ""}` }))
  .filter(({ rest, whole }) => !rest || SCOPE[2].rests.includes(whole)));
const G2_ADDED_VALUES = [...SCOPE[2].added.noteValues, ...SCOPE[2].added.rests];
const G2_DOTTED_ADDED = DOTTED_ITEMS.filter(({ whole }) => G2_ADDED_VALUES.includes(whole));
function dottedPairQuestion(rng) {
  const { base, small, n, rest, whole } = pickAdded(rng, DOTTED_ITEMS, G2_DOTTED_ADDED);
  const plainValue = rest ? `${base} rest` : base;
  const explanation = `A ${plainValue} lasts ${(n * 2) / 3} ${small}, and the dot adds half as much again (${n / 3} more), so a ${whole} lasts <b>${n} ${small}</b>.`
    + (rest ? " Rests take dots exactly as notes do." : "");
  const plain = (n * 2) / 3;
  if (!rest && rng.bool()) {
    const answer = `dotted ${base}`;
    const list = tieredChoices(rng, answer, [[base, ...DOTTED_PAIRS.map(([b]) => `dotted ${b}`)], VALUE_PAIRS.map(([b]) => b)]);
    return withNotes({
      prompt: `Which note lasts as long as <b>${n} ${N.signValues(small)}</b>?`,
      choices: list,
      answer,
      explanation,
      meta: { type: "dotted", ask: "name", base, plain, value: whole, distractors: tagsOn(list, answer, [[base, "dot-ignored"]]) },
    }, (c) => valueNote(c, small.replace(/s$/, "")));
  }
  const { choices: list, distractors } = taggedChoices(rng, String(n),
    [[String(plain), "dot-ignored"], [String(plain * 2), "dot-doubles"]], ["2", "3", "4", "6", "8", "12"]);
  return withNotes({
    prompt: `How many <b>${N.signValues(small)}</b> fill a <b>${N.signValues(whole)}</b>?`,
    choices: list,
    answer: String(n),
    explanation,
    meta: { type: "dotted", ask: "count", plain, value: whole, distractors },
  }, (c) => countNote(Number(c), small.replace(/s$/, ""), whole.replace(" rest", "")));
}
// A double dot adds half and then a
// quarter, so a count comes out whole only in a unit a quarter of the note or
// shorter, and the paper goes no shorter than an eighth: every answer is 7
// or 14 units.
const DOUBLE_DOTTED = SCOPE[4].noteValues.filter((v) => v.startsWith("double-dotted ")).map((v) => v.split(" ")[1]);
const DOUBLE_DOT_UNITS = DOUBLE_DOTTED.flatMap((name) => Object.keys(LENGTH)
  .filter((unit) => [4, 8].includes(LENGTH[name] / LENGTH[unit])).map((unit) => [name, unit]));
function dottedValueQuestion(rng) {
  const [name, unit] = pick(rng, DOUBLE_DOT_UNITS);
  const base = LENGTH[name] / LENGTH[unit];
  const dd = base + base / 2 + base / 4;
  const explanation = `A ${name} is ${base} ${unit}s. The first dot adds half (${base / 2}), the second dot adds half again (${base / 4}): ${base} + ${base / 2} + ${base / 4} = <b>${dd}</b>.`;
  if (rng.bool()) {
    const answer = `double-dotted ${name}`;
    const list = tieredChoices(rng, answer, [[name, `dotted ${name}`], DOUBLE_DOTTED.map((v) => `double-dotted ${v}`)]);
    return withNotes({
      prompt: `Which note lasts as long as <b>${dd} ${N.signValues(unit + "s")}</b>?`,
      choices: list,
      answer,
      meta: { type: "doubleDotted", ask: "name", plain: name, distractors: tagsOn(list, answer, [[name, "dot-ignored"]]) },
      explanation,
    }, (c) => valueNote(c, unit));
  }
  const { choices: list, distractors } = taggedChoices(rng, String(dd),
    [[String(base), "dot-ignored"], [String(base + base / 2), "double-dot-one-dot"], [String(base * 2), "double-dot-halves"]], [String(dd + 1)]);
  return withNotes({
    prompt: `A <b>${N.signValues(`double-dotted ${name}`)}</b> lasts how many ${N.signValues(unit + "s")}?`,
    choices: list,
    answer: String(dd),
    meta: { type: "doubleDotted", plain: base, distractors },
    explanation,
  }, (c) => countNote(Number(c), unit, `double-dotted ${name}`));
}
// `fills` maps each value to the note one group of it lasts, then two groups.
const TUPLETS = {
  triplet: {
    played: 3, normal: 2,
    a: "3 notes in the time of 2", d: {
      "2 notes in the time of 3": "A triplet is named for how many notes it has.",
      "3 notes in the time of 4": "Three quavers in the time of four would fill two crotchet beats. A quaver triplet fills one.",
      "3 notes in the time of 1": "Three quavers in the time of one would fill half a crotchet beat. A quaver triplet fills a whole one.",
    },
    why: "it fits three equal notes into the time of two, so it appears in simple time",
    fills: { semiquaver: ["quaver", "crotchet"], quaver: ["crotchet", "minim"], crotchet: ["minim", "semibreve"], minim: ["semibreve"] },
  },
  duplet: {
    played: 2, normal: 3,
    a: "2 notes in the time of 3", d: {
      "3 notes in the time of 2": "A duplet is named for how many notes it has.",
      "2 notes in the time of 4": "Two quavers in the time of four would last longer than one dotted-crotchet beat. A quaver duplet fills exactly one.",
      "4 notes in the time of 3": "A duplet is named for how many notes it has.",
    },
    why: "it squeezes two equal notes into a space that normally holds three, so it appears in compound time",
    fills: { semiquaver: ["dotted quaver", "dotted crotchet"], quaver: ["dotted crotchet", "dotted minim"], crotchet: ["dotted minim"] },
  },
};
// `groups` tuplets of the named value on one line, beamed where it beams.
function tupletSpec(value, played, normal, groups = 1) {
  const duration = Object.keys(RM.VALUE_NAME).find((d) => RM.VALUE_NAME[d] === value);
  const spans = Array.from({ length: groups }, (_, g) => [g * played, (g + 1) * played - 1]);
  return {
    clef: "treble", tuplets: spans.map(([a, b]) => [a, b, normal]),
    beams: RM.beamable({ duration }) ? spans : [],
    notes: Array.from({ length: groups * played }, () => ({ letter: "A", accidental: 0, octave: 4, duration })),
  };
}
const SPAN_NAMES = ["semibreve", "minim", "crotchet", "quaver", "dotted minim", "dotted crotchet", "dotted quaver"];
function tupletQuestion(rng, kind) {
  const t = TUPLETS[kind];
  const form = rng.int(0, 2);
  if (form === 0) {
    return withNotes({
      prompt: `What does <b>a ${kind}</b> mean?`,
      choices: choices(rng, t.a, Object.keys(t.d)),
      answer: t.a,
      explanation: `A ${kind} means <b>${t.a}</b> - ${t.why}.`,
    }, (c) => t.d[c]);
  }
  const v = pick(rng, Object.keys(t.fills));
  const groups = rng.int(1, t.fills[v].length);
  const target = t.fills[v][groups - 1];
  const explanation = `A ${kind} plays <b>${t.played}</b> ${v}s in the time of <b>${t.normal}</b> ordinary ones, which together make a <b>${t.fills[v][0]}</b>.`
    + (groups > 1 ? ` Two groups make a <b>${target}</b>.` : "");
  if (form === 1) {
    const group = groups > 1 ? `Two ${kind}s of ${v}s, one after the other,` : `A ${kind} of ${t.played} ${v}s`;
    const ask = `${group} last${groups > 1 ? "" : "s"} as long as which single note?`;
    const spec = tupletSpec(v, t.played, t.normal, groups);
    return withNotes({
      prompt: ask + staffBlock(spec),
      a11yText: a11y(ask, spec),
      choices: choices(rng, target, SPAN_NAMES.filter((n) => n !== v)),
      answer: target,
      explanation,
    }, (c) => valueNote(c, v));
  }
  const n = String(t.played * groups);
  return withNotes({
    prompt: `How many ${kind} <b>${N.signValues(v + "s")}</b> fill a <b>${N.signValues(target)}</b>?`,
    choices: choices(rng, n, ["1", "2", "3", "4", "6", "8"]),
    answer: n,
    explanation,
  }, (c) => {
    const picked = Number(c);
    if (picked % t.played) return `${kind[0].toUpperCase() + kind.slice(1)}s come in whole groups, and ${c} does not make a whole number of them.`;
    const made = picked / t.played;
    const name = nameOfLength(made * t.normal * LENGTH[v]);
    return `${c} of them make ${plural(made, kind)}, ${name ? `lasting as long as a <b>${name}</b>` : `which is too many for a ${target}`}.`;
  });
}
// Grade 4 also drills the breve (the longest common value) by value.
function breveValueQuestion(rng) {
  return noteValueQuestion(rng, VALUE_PAIRS_BREVE);
}

// Grade 1: a time signature is two stacked numbers, not a fraction. The top
// counts the beats in a bar; the bottom names the beat (by how many fit a
// semibreve: 2 = minim, 4 = crotchet, 8 = quaver).
const SIMPLE_BEAT_UNIT = { 2: M.BEAT_UNIT[2], 4: M.BEAT_UNIT[4], 8: M.BEAT_UNIT[8] };
// Time-signature choices led by the answer the other number would give.
function timesigChoices(rng, sig, ask, answer, pool) {
  const [top, bottom] = sig.split("/").map(Number);
  const swapped = ask === "beats" ? String(bottom) : M.BEAT_UNIT[top];
  const tagged = top !== bottom && pool.includes(swapped) ? [[swapped, "timesig-top-bottom"]] : [];
  const { choices: list, distractors } = taggedChoices(rng, answer, tagged, pool);
  return { choices: list, answer, meta: { type: "timesig", sig, ask, distractors } };
}

const beatsNote = (beats, bottom) => `A bar of ${beats} of these beats would be written <b>${beats}/${bottom}</b>.`;
const unitNote = (unit) => `A <b>${unit}</b> beat is shown by a bottom number of ${LENGTH.semibreve / LENGTH[unit]}.`;

function simpleTimeQuestion(rng, grade = 1) {
  const sig = pickInScope(rng, grade, "timeSignatures");
  const [top, bottom] = sig.split("/").map(Number);
  if (rng.bool()) {
    return withNotes({
      prompt: `How many beats are in each bar of <b>${sig}</b>?`,
      ...timesigChoices(rng, sig, "beats", String(top), ["2", "3", "4", "6"]),
      explanation: `A time signature is two numbers stacked, not a fraction. The <b>top</b> number counts the beats in a bar and the <b>bottom</b> names the beat, so <b>${sig}</b> has <b>${top}</b> beats per bar. The bar-line falls after every ${top} beats.`,
    }, (c) => beatsNote(c, bottom));
  }
  const unit = SIMPLE_BEAT_UNIT[bottom];
  const mapStr = Object.entries(SIMPLE_BEAT_UNIT)
    .map(([b, u]) => (Number(b) === bottom ? `<b>${b} = ${u}</b>` : `${b} = ${u}`))
    .join(", ");
  return withNotes({
    prompt: `In <b>${sig}</b>, which note value gets one beat?`,
    ...timesigChoices(rng, sig, "unit", unit, ["crotchet", "minim", "quaver", "semibreve"]),
    explanation: `The bottom number names the beat by how many fill a semibreve: ${mapStr}. So in <b>${sig}</b> the beat is a <b>${unit}</b>. (The bottom is a power of two because every note value is reached by halving the semibreve.)`,
  }, unitNote);
}

// Grade 1 bar completion: a notated bar with one value missing. Lengths are
// in quavers. A gap sits only where that value is idiomatic: a minim on beat
// 1 or 3 of 4/4 (beat 1 or 2 of 3/4, notes only), a crotchet on any beat, a
// quaver sharing its beat with a written quaver.
const BAR_VALUES = {
  semibreve: { len: 8, duration: "w" },
  "dotted minim": { len: 6, duration: "h", dots: 1 },
  minim: { len: 4, duration: "h" },
  crotchet: { len: 2, duration: "q" },
  quaver: { len: 1, duration: "8" },
  semiquaver: { len: 0.5, duration: "16" },
};
const BAR_PITCHES = M.scale("C", "major");

function minimFits(barLen, p) { return barLen === 8 ? p % 4 === 0 : p === 0 || p === 2; }

function barCompletionQuestion(rng) {
  const sig = pick(rng, SCOPE[1].timeSignatures);
  const barLen = Number(sig.split("/")[0]) * 2;
  const isRest = rng.bool();
  const answers = ["crotchet", "quaver"];
  if (barLen === 8 || (barLen === 6 && !isRest)) answers.push("minim");
  const value = pick(rng, answers);
  const gapLen = BAR_VALUES[value].len;

  let gapAt;
  if (value === "minim") gapAt = pick(rng, [0, 2, 4].filter((p) => p + 4 <= barLen && minimFits(barLen, p)));
  else if (value === "crotchet") gapAt = 2 * rng.int(0, barLen / 2 - 1);
  else gapAt = rng.int(0, barLen - 1);

  const pitch = () => Object.assign({}, pick(rng, BAR_PITCHES));
  const note = (name) => Object.assign(pitch(), { duration: BAR_VALUES[name].duration, dots: BAR_VALUES[name].dots || 0 });
  const columns = [];
  const beams = [];
  function fill(from, to) {
    let p = from;
    while (p < to) {
      const options = ["crotchet", "quavers"];
      if (p + 4 <= to && minimFits(barLen, p)) options.push("minim");
      if (p === 0 && barLen === 8 && to - p >= 6) options.push("dotted minim");
      const choice = pick(rng, options);
      if (choice === "quavers") {
        beams.push([columns.length, columns.length + 1]);
        columns.push(note("quaver"), note("quaver"));
        p += 2;
      } else {
        columns.push(note(choice));
        p += BAR_VALUES[choice].len;
      }
    }
  }
  const gap = { gap: true, duration: BAR_VALUES[value].duration };
  if (value === "quaver") {
    const beat = gapAt - (gapAt % 2);
    fill(0, beat);
    if (gapAt % 2) columns.push(note("quaver"), gap); else columns.push(gap, note("quaver"));
    fill(beat + 2, barLen);
  } else {
    fill(0, gapAt);
    columns.push(gap);
    fill(gapAt + gapLen, barLen);
  }

  const kind = isRest ? "rest" : "note";
  const label = (name) => (isRest ? name + " rest" : name);
  const pool = Object.keys(BAR_VALUES).filter((v) => v !== (isRest ? "dotted minim" : "semiquaver"));
  const answer = label(value);
  const spec = { clef: "treble", timeSignature: sig, beams, notes: columns };
  const filledAt = columns.findIndex((c) => c.gap);
  const filled = columns.slice();
  filled[filledAt] = isRest ? { rest: true, duration: gap.duration } : Object.assign(pitch(), { duration: gap.duration });
  const beats = (len) => (len === 1 ? "half a beat" : `${len / 2} beat${len === 2 ? "" : "s"}`);
  return withNotes({
    prompt: `Which single <b>${kind}</b> completes this bar of <b>${sig}</b>?` + staffBlock(spec),
    a11yText: a11y(`Which single ${kind} completes this bar of ${sig}?`, spec),
    choices: choices(rng, answer, pool.map(label)),
    answer,
    explanation: `<b>${sig}</b> holds ${barLen / 2} crotchet beats. The written values fill ${beats(barLen - gapLen)}, so the gap is ${beats(gapLen)}: a <b>${answer}</b>.`
      + staffBlock(Object.assign({}, spec, { notes: filled })),
  }, (c) => {
    const total = (barLen - gapLen + BAR_VALUES[c.replace(" rest", "")].len) / 2;
    return `A <b>${c}</b> would make the bar add up to ${plural(total, "crotchet beat")}.`;
  });
}

// Grade 5: irregular (asymmetric) metre. A prime top number won't split into
// equal 2s or 3s, so the bar falls into unequal groups - the lopsided lilt of
// Balkan folk dance and a lot of 20th-century music.
const IRREGULAR_TIMES = [
  { sig: "5/4", beats: 5, unit: "crotchet", group: "2+3 or 3+2" },
  { sig: "7/8", beats: 7, unit: "quaver", group: "2+2+3" },
  { sig: "5/8", beats: 5, unit: "quaver", group: "3+2 or 2+3" },
  { sig: "7/4", beats: 7, unit: "crotchet", group: "4+3 or 3+4" },
];
function irregularTimeQuestion(rng) {
  const t = pick(rng, IRREGULAR_TIMES);
  const form = rng.int(0, 2);
  if (form === 0) {
    return withNotes({
      prompt: `How many ${N.signValues(t.unit)} beats are in a bar of <b>${t.sig}</b>?`,
      ...timesigChoices(rng, t.sig, "beats", String(t.beats), ["4", "5", "6", "7", "8"]),
      explanation: `<b>${t.sig}</b> holds <b>${t.beats}</b> ${t.unit}s per bar. Because ${t.beats} won't divide evenly into 2s or 3s, the beats clump into unequal groups (often ${t.group}) - the source of irregular metre's off-balance drive.`,
    }, (c) => beatsNote(c, t.sig.split("/")[1]));
  }
  if (form === 1) {
    return withNotes({
      prompt: `In <b>${t.sig}</b>, which note value is counted as one beat?`,
      ...timesigChoices(rng, t.sig, "unit", t.unit, ["minim", "crotchet", "quaver", "semiquaver"]),
      explanation: `In irregular time the bottom number names the note value counted, so <b>${t.sig}</b> counts in <b>${t.unit}s</b>; the top number says there are ${t.beats} of them, grouped unevenly (often ${t.group}).`,
    }, unitNote);
  }
  return withNotes({
    prompt: `Which of these is an <b>irregular</b> (asymmetric) time signature?`,
    choices: choices(rng, t.sig, ["2/4", "3/4", "4/4", "6/8", "9/8", "12/8"]),
    answer: t.sig,
    explanation: `<b>${t.sig}</b> is irregular: its beats group unevenly (${t.group}). The others divide cleanly into twos (simple/compound duple), threes (triple) or fours. Holst put 'Mars' in five and Brubeck's 'Take Five' is in 5/4.`,
  }, (c) => `The beats of <b>${c}</b> fall into equal groups: it is ${TIMES.find((x) => x.sig === c).cat} time.`);
}

// Grade 5: irregular divisions of simple time values. Note values only halve,
// so a beat splits naturally into 2, 4 or 8. A group of 5 or 6 has no note
// value of its own; it borrows the next smaller value and is played in the
// time of four of them, with the count written over the group.
const IRREGULAR_GROUPS = SCOPE[5].added.tuplets.map((name) => ({ name, count: rhythmBuild.TUPLET_KINDS[name].notes }));
const DIVISION_VALUES = [
  { name: "semiquaver", duration: "16", whole: "crotchet", crotchets: 1 },
  { name: "quaver", duration: "8", whole: "minim", crotchets: 2 },
  { name: "demisemiquaver", duration: "32", whole: "quaver", crotchets: 0.5 },
];
const GAP_NAMES = { 1: "crotchet", 2: "minim", 3: "dotted minim" };
const DIVISION_BARS = DIVISION_VALUES.slice(0, 2).map((value) => {
  const options = [];
  [2, 3, 4].forEach((bar) => [0, 1].forEach((fillers) => {
    const gap = bar - value.crotchets - fillers;
    if (GAP_NAMES[gap]) options.push({ bar, fillers, gap });
  }));
  return { value, options };
});
const beatCount = (n) => (n === 1 ? "one beat" : n + " beats");
function irregularDivisionQuestion(rng) {
  const group = pick(rng, IRREGULAR_GROUPS);
  if (rng.bool(0.4)) {
    const value = pick(rng, DIVISION_VALUES);
    const asCount = rng.bool();
    const answer = asCount ? "4" : value.whole;
    const ask = `In simple time, a ${group.name} of ${value.name}s `
      + (asCount ? `is played in the time of how many ${value.name}s?` : "lasts as long as which single note?");
    const prompt = ask.replace(group.name, `<b>${group.name}</b>`);
    const spec = tupletSpec(value.name, group.count, 4);
    return withNotes({
      // A sextuplet's bracket is printed 6:4, which would answer the count.
      ...(asCount ? { prompt: N.signValues(prompt) } : { prompt: prompt + staffBlock(spec), a11yText: a11y(ask, spec) }),
      choices: asCount
        ? choices(rng, answer, ["2", "3", "8", ...IRREGULAR_GROUPS.map((g) => String(g.count))])
        : choices(rng, answer, ["semiquaver", "quaver", "crotchet", "minim", "semibreve"]),
      answer,
      explanation: `A ${group.name} squeezes <b>${group.count}</b> ${value.name}s into the time of <b>4</b>, so the group lasts one <b>${value.whole}</b>. Note values only halve, giving groups of 2, 4 or 8; a group of 5 or 6 fits none of those, so it borrows the next value down and the small ${group.count} over it tells the player to fit them evenly into that space.`,
    }, (c) => {
        if (!asCount) return valueNote(c, value.name);
        return Number(c) === group.count ? `${c} is how many are played, not how many they replace.` : countNote(Number(c), value.name, value.whole);
      });
  }
  const { value, options } = pick(rng, DIVISION_BARS);
  const { bar, fillers, gap } = pick(rng, options);
  const sig = `${bar}/4`;
  const start = rng.int(2, 6);
  const dir = start > 4 ? -1 : 1;
  const tuplet = Array.from({ length: group.count }, (_, i) =>
    Object.assign(M.fromDiatonic(4 * 7 + start + dir * i), { duration: value.duration }));
  const filler = Array.from({ length: fillers }, () => ({ letter: "G", accidental: 0, octave: 4, duration: "q" }));
  const gapName = GAP_NAMES[gap];
  const gapValue = BAR_VALUES[gapName];
  const last = group.count - 1;
  const spec = {
    clef: "treble", timeSignature: sig, tuplets: [[0, last, 4]], beams: [[0, last]],
    notes: [...tuplet, ...filler, { gap: true, duration: gapValue.duration, dots: gapValue.dots || 0 }],
  };
  const used = value.crotchets + fillers;
  return withNotes({
    prompt: `Which single <b>note</b> completes this bar of <b>${sig}</b>?` + staffBlock(spec),
    a11yText: a11y(`Which single note completes this bar of ${sig}?`, spec),
    choices: choices(rng, gapName, ["quaver", "crotchet", "minim", "dotted minim", "semibreve"]),
    answer: gapName,
    explanation: `The ${group.name} plays ${group.count} ${value.name}s in the time of 4, so it lasts one ${value.whole}. That uses ${beatCount(used)} of ${bar}, leaving ${beatCount(gap)}: a <b>${gapName}</b>.`,
  }, (c) => `A <b>${c}</b> would make the bar add up to ${plural(used + lengthOf(c) / LENGTH.crotchet, "crotchet beat")}.`);
}

// --- The whole-bar rest ---------------------------------------------------

// The rests that add up to a bar, which a silent bar does not use.
const COUNTED_OUT = { "2/4": ["a minim rest", "two crotchet rests"], "3/4": ["a minim rest and a crotchet rest", "three crotchet rests"],
  "4/4": ["two minim rests", "four crotchet rests"] };

// Grade 1: which rest a silent bar takes, or how long the semibreve rest in
// a silent bar lasts.
function wholeBarRestQuestion(rng) {
  const sig = pick(rng, SCOPE[1].timeSignatures);
  const beats = RM.metre(sig).bar / RM.TICKS_PER_CROTCHET;
  const why = rhythmBuild.WHOLE_BAR_REST_WHY;
  if (rng.bool()) {
    return withNotes({
      prompt: `A whole bar of <b>${sig}</b> is silent. Which rest is written in it?`,
      choices: tieredChoices(rng, "a semibreve rest", [COUNTED_OUT[sig], ["a minim rest", "a crotchet rest"]]),
      answer: "a semibreve rest",
      explanation: why,
      meta: { type: "wholeBarRest", ask: "sign", sig },
    }, (c) => (COUNTED_OUT[sig].includes(c) ? `${helpers.cap(c)} would add up to the bar, but a silent bar is not counted out in beats.`
      : `${helpers.cap(c)} always lasts ${/minim/.test(c) ? "two crotchet beats" : "one crotchet beat"}, so it cannot fill this bar.`));
  }
  const { flat, silent, audio } = rhythmBuild.wholeBarRestMelody(rng, sig, 2);
  const spec = rhythmBuild.staffOf(sig, flat);
  const ask = `How many crotchet beats does the rest in bar ${silent + 1} of this melody in ${sig} last?`;
  return withNotes({
    prompt: ask.replace(sig, `<b>${sig}</b>`) + staffBlock(spec),
    a11yText: a11y(ask, spec),
    choices: choices(rng, String(beats), ["1", "2", "3", "4"].filter((c) => c !== String(beats))),
    answer: String(beats),
    explanation: `${why} So the semibreve rest here lasts the whole bar: <b>${beats}</b> crotchet beats in ${sig}.`,
    audio,
    meta: { type: "wholeBarRest", ask: "length", sig },
  }, (c) => ({ 1: "1 beat is a crotchet rest.", 4: "4 beats is what this rest lasts in 4/4. Alone in a bar, its length depends on the time signature." }[c]
    || `${c} beats would fill a bar of ${c}/4.`));
}

const api = { VALUE_PAIRS_DEMI, wholeBarRestQuestion, noteValueQuestion, timeClassifyQuestion, dottedPairQuestion,
  dottedValueQuestion, tupletQuestion, breveValueQuestion, simpleTimeQuestion,
  barCompletionQuestion, irregularTimeQuestion, irregularDivisionQuestion };

export default api;
