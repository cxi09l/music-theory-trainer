/* Standalone content validator (run via `npm run validate-content`).
 *
 * Imports the app modules and asserts: the whole curriculum is structurally valid,
 * and a large sample of generated questions from every generator passes the
 * Question schema under a fixed seed. Exits non-zero on any failure, so CI fails
 * fast on malformed content.
 */
import content from "../src/content/index.js";
import validate from "../src/core/validate.js";
import T from "../src/core/topics.js";
import rng from "../src/core/rng.js";
import excerpts from "../src/content/aural/excerpts.js";

await excerpts.load();

let failures = 0;
function fail(msg) { failures++; console.error("FAIL:", msg); }

// 1. Curriculum structure.
const cv = validate.validateContent(content);
if (!cv.ok) cv.errors.forEach((e) => fail(e));

// 2. Every quizable generator: 60 questions each under a fixed seed.
const SAMPLES = 60;
const topics = T.list(content, { quizable: true });
let totalChecked = 0;
for (const t of topics) {
  const r = rng.create("validate-" + t.id);
  for (let i = 0; i < SAMPLES; i++) {
    let q;
    try {
      q = t.questions(r);
    } catch (err) {
      fail(`${t.id}: generator threw: ${err.message}`);
      break;
    }
    const res = validate.validateQuestion(q);
    if (!res.ok) {
      fail(`${t.id} #${i}: ${res.errors.join("; ")}`);
      break;
    }
    totalChecked++;
  }
}

if (failures) {
  console.error(`\n${failures} content validation failure(s).`);
  process.exit(1);
}
console.log(`OK: curriculum valid; ${totalChecked} generated questions across ${topics.length} generators passed.`);
