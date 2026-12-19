/* Dump the theory model's answers as JSON for an independent cross-check
 * (scripts/crosscheck_music21.py). Usage: node scripts/dump-theory.mjs [out.json]
 *
 * Notes are { letter, accidental, octave } with accidental -2..2, so the
 * checker builds its own pitch names rather than parsing the app's spelling.
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.dirname(fileURLToPath(import.meta.url));
const M = require(path.join(root, "..", "src", "music.js"));

const ACCIDENTALS = [-2, -1, 0, 1, 2];
const note = (n) => ({ letter: n.letter, accidental: n.accidental, octave: n.octave });

const MAJOR_KEYS = Object.keys(M.MAJOR_SIGNATURES);
const MINOR_KEYS = MAJOR_KEYS.map((k) => M.relativeMinorOf(k));

// Every ordered pair of spelled notes up to a double octave, lower note in octave 4.
function intervals() {
  const out = [];
  for (const letter of M.LETTERS) {
    for (const accidental of ACCIDENTALS) {
      const low = M.spelled(letter, accidental, 4);
      for (let step = 0; step < 15; step++) {
        const top = M.fromDiatonic(M.diatonic(low) + step);
        for (const acc of ACCIDENTALS) {
          const high = M.spelled(top.letter, acc, top.octave);
          const iv = M.interval(low, high);
          out.push({ low: note(low), high: note(high), number: iv.number, semitones: iv.semitones, quality: iv.quality });
        }
      }
    }
  }
  return out;
}

const PERFECT_QUALITIES = ["doubly diminished", "diminished", "perfect", "augmented", "doubly augmented"];
const MAJOR_QUALITIES = ["doubly diminished", "diminished", "minor", "major", "augmented", "doubly augmented"];
const qualitiesFor = (number) => ([1, 4, 5, 8].includes(M.simpleNumber(number)) ? PERFECT_QUALITIES : MAJOR_QUALITIES);

function inversions() {
  const out = [];
  for (let number = 1; number <= 8; number++) {
    for (const quality of qualitiesFor(number)) {
      const inv = M.invertInterval(number, quality);
      out.push({ number, quality, inverted: { number: inv.number, quality: inv.quality } });
    }
  }
  return out;
}

function keySignatures() {
  return [
    ...MAJOR_KEYS.map((tonic) => ({ tonic, mode: "major", count: M.keySignature(tonic, "major").count })),
    ...MINOR_KEYS.map((tonic) => ({ tonic, mode: "minor", count: M.keySignature(tonic, "minor").count })),
  ];
}

const SCALE_TYPES = { major: MAJOR_KEYS, naturalMinor: MINOR_KEYS, harmonicMinor: MINOR_KEYS, melodicMinorAsc: MINOR_KEYS };

function scales() {
  return Object.entries(SCALE_TYPES).flatMap(([type, tonics]) =>
    tonics.map((tonic) => ({ tonic, type, notes: M.scale(tonic, type).map(note) })));
}

function triads() {
  const out = [];
  for (const [mode, tonics] of [["major", MAJOR_KEYS], ["minor", MINOR_KEYS]]) {
    for (const tonic of tonics) {
      for (let degree = 1; degree <= 7; degree++) {
        const notes = M.triad(tonic, mode, degree);
        out.push({ tonic, mode, degree, notes: notes.map(note), quality: M.triadQuality(notes) });
      }
    }
  }
  return out;
}

// Roots with up to one accidental, every interval quality up to a 13th, both directions.
function transpositions() {
  const out = [];
  for (const letter of M.LETTERS) {
    for (const accidental of [-1, 0, 1]) {
      const rootNote = M.spelled(letter, accidental, 4);
      for (let number = 1; number <= 13; number++) {
        for (const quality of qualitiesFor(number)) {
          for (const dir of [1, -1]) {
            if (number === 1 && dir === -1) continue;
            const result = M.transpose(rootNote, number, quality, dir);
            out.push({ root: note(rootNote), number, quality, dir, result: note(result) });
          }
        }
      }
    }
  }
  return out;
}

const facts = {
  intervals: intervals(),
  inversions: inversions(),
  keySignatures: keySignatures(),
  scales: scales(),
  triads: triads(),
  transpositions: transpositions(),
};

const json = JSON.stringify(facts);
const out = process.argv[2];
if (out) writeFileSync(out, json);
else process.stdout.write(json);
const counts = Object.entries(facts).map(([k, v]) => `${k} ${v.length}`).join(", ");
console.error(`dumped ${counts}${out ? ` to ${out}` : ""}`);
