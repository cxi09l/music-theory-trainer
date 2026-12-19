"""Cross-check the app's theory model against music21, an independent implementation.

Usage: python scripts/crosscheck_music21.py theory.json
(theory.json comes from `node scripts/dump-theory.mjs theory.json`.)

Exits non-zero and lists every fact where the two disagree. music21 is a
test-time oracle only: nothing from it ships with the app.

Conventions that are the app's own choice, not errors:
- Interval qualities stop at "doubly"; past that the app gives no quality, so
  the check is that music21 needs a triply (or larger) prefix there.
- A unison is measured from its first note, so C up to C-flat is diminished.
"""

import json
import re
import sys

from music21 import chord, interval, key, pitch, scale
from music21.exceptions21 import Music21Exception

QUALITY_ABBR = {
    "perfect": "P",
    "major": "M",
    "minor": "m",
    "augmented": "A",
    "diminished": "d",
    "doubly augmented": "AA",
    "doubly diminished": "dd",
}

FAMILIES = ["interval", "inversion", "key signature", "scale", "triad", "transposition"]

MINOR_SCALES = {
    "naturalMinor": scale.MinorScale,
    "harmonicMinor": scale.HarmonicMinorScale,
    "melodicMinorAsc": scale.MelodicMinorScale,
}


def interval_name(quality, number):
    return f"{QUALITY_ABBR[quality]}{number}"


def pitch_name(n, octave=True):
    acc = "#" * n["accidental"] if n["accidental"] > 0 else "-" * -n["accidental"]
    return n["letter"] + acc + (str(n["octave"]) if octave else "")


def tonic_name(app_name):
    return app_name.replace("b", "-") if len(app_name) > 1 else app_name


class Report:
    def __init__(self):
        self.checked = {}
        self.skipped = {}
        self.disagreements = []

    def check(self, family, ok, message):
        self.checked[family] = self.checked.get(family, 0) + 1
        if not ok:
            self.disagreements.append(f"{family}: {message}")

    def skip(self, family):
        self.skipped[family] = self.skipped.get(family, 0) + 1


def check_intervals(facts, report):
    for fact in facts:
        low, high = pitch_name(fact["low"]), pitch_name(fact["high"])
        try:
            iv = interval.Interval(
                noteStart=pitch.Pitch(low), noteEnd=pitch.Pitch(high)
            )
            specifier = re.fullmatch(r"([A-Za-z]+)\d+", iv.name).group(1)
        except Music21Exception:
            report.skip("interval")
            continue
        label = f"{low} to {high}"
        report.check(
            "interval",
            iv.generic.undirected == fact["number"],
            f"{label} number: app {fact['number']}, music21 {iv.generic.undirected}",
        )
        report.check(
            "interval",
            iv.chromatic.semitones == fact["semitones"],
            f"{label} semitones: app {fact['semitones']}, music21 {iv.chromatic.semitones}",
        )
        if fact["quality"] is None:
            report.check(
                "interval",
                len(specifier) >= 3,
                f"{label}: app leaves it unnamed, music21 names it {iv.name}",
            )
        else:
            report.check(
                "interval",
                QUALITY_ABBR[fact["quality"]] == specifier,
                f"{label} quality: app {fact['quality']}, music21 {iv.niceName}",
            )


def check_inversions(facts, report):
    for fact in facts:
        name = interval_name(fact["quality"], fact["number"])
        complement = interval.Interval(name).complement
        expected = interval_name(
            fact["inverted"]["quality"], fact["inverted"]["number"]
        )
        report.check(
            "inversion",
            complement.name == expected,
            f"{name}: app inverts to {expected}, music21 to {complement.name}",
        )


def check_key_signatures(facts, report):
    for fact in facts:
        tonic = tonic_name(fact["tonic"])
        k = key.Key(tonic.lower() if fact["mode"] == "minor" else tonic)
        report.check(
            "key signature",
            k.sharps == fact["count"],
            f"{fact['tonic']} {fact['mode']}: app {fact['count']}, music21 {k.sharps}",
        )


def check_scales(facts, report):
    for fact in facts:
        cls = (
            scale.MajorScale if fact["type"] == "major" else MINOR_SCALES[fact["type"]]
        )
        start = pitch_name(fact["notes"][0])
        expected = [
            str(p)
            for p in cls(tonic_name(fact["tonic"])).getPitches(
                start, pitch_name(fact["notes"][-1])
            )
        ]
        actual = [pitch_name(n) for n in fact["notes"]]
        # The app's scale stops on the 7th degree; music21's range is inclusive.
        report.check(
            "scale",
            expected[: len(actual)] == actual,
            f"{fact['tonic']} {fact['type']}: app {' '.join(actual)}, music21 {' '.join(expected)}",
        )


def check_triads(facts, report):
    for fact in facts:
        tonic = tonic_name(fact["tonic"])
        sc = (
            scale.MajorScale(tonic)
            if fact["mode"] == "major"
            else scale.HarmonicMinorScale(tonic)
        )
        degrees = [((fact["degree"] - 1 + step) % 7) + 1 for step in (0, 2, 4)]
        expected = [sc.pitchFromDegree(d).name for d in degrees]
        actual = [pitch_name(n, octave=False) for n in fact["notes"]]
        label = f"{fact['tonic']} {fact['mode']} degree {fact['degree']}"
        report.check(
            "triad",
            expected == actual,
            f"{label} notes: app {' '.join(actual)}, music21 {' '.join(expected)}",
        )
        quality = chord.Chord([pitch_name(n) for n in fact["notes"]]).quality
        report.check(
            "triad",
            quality == fact["quality"],
            f"{label} quality: app {fact['quality']}, music21 {quality}",
        )


def check_transpositions(facts, report):
    for fact in facts:
        name = ("-" if fact["dir"] < 0 else "") + interval_name(
            fact["quality"], fact["number"]
        )
        root = pitch_name(fact["root"])
        try:
            expected = str(pitch.Pitch(root).transpose(name))
        except Music21Exception:
            report.skip("transposition")
            continue
        actual = pitch_name(fact["result"])
        report.check(
            "transposition",
            expected == actual,
            f"{root} by {name}: app {actual}, music21 {expected}",
        )


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: crosscheck_music21.py theory.json")
    with open(sys.argv[1], encoding="utf-8") as fh:
        facts = json.load(fh)
    report = Report()
    check_intervals(facts["intervals"], report)
    check_inversions(facts["inversions"], report)
    check_key_signatures(facts["keySignatures"], report)
    check_scales(facts["scales"], report)
    check_triads(facts["triads"], report)
    check_transpositions(facts["transpositions"], report)

    for family in FAMILIES:
        count, skipped = report.checked.get(family, 0), report.skipped.get(family, 0)
        print(
            f"{family}: {count} checks"
            + (f", {skipped} facts music21 could not compute" if skipped else "")
        )
        if not count:
            report.disagreements.append(f"{family}: nothing was compared")
    if report.disagreements:
        print(f"\n{len(report.disagreements)} disagreements with music21:")
        for line in report.disagreements:
            print("  " + line)
        sys.exit(1)
    print("\nNo disagreements with music21.")


if __name__ == "__main__":
    main()
