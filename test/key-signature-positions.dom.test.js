// @vitest-environment jsdom
import { describe, it, expect } from "vitest";

const { notation: N, music: M } = globalThis.MTT;

// VexFlow engraves a key signature itself; the signs a learner writes are
// judged against keySignatureNotes, so the two must agree in every clef.
describe("key signature positions", () => {
  it.each(["treble", "bass", "alto", "tenor"])("%s: matches the signature VexFlow draws", (clef) => {
    const VF = globalThis.VexFlow;
    ["C#", "Cb"].forEach((key) => {
      const stave = new VF.Stave(0, 0, 300);
      stave.addClef(clef);
      const ks = new VF.KeySignature(key);
      ks.setStave(stave);
      ks.format();
      const lines = ks.accList ? ks.accList.map((a) => a.line) : ks.getAccidentals?.();
      const top = M.diatonic({ treble: M.spelled("F", 0, 5), bass: M.spelled("A", 0, 3), alto: M.spelled("G", 0, 4), tenor: M.spelled("E", 0, 4) }[clef]);
      const mine = N.keySignatureNotes(M.keySignature(key, "major"), clef).map((n) => (top - M.diatonic(n)) / 2);
      expect(mine).toEqual(lines);
    });
  });
});
