# Real-music excerpts

These scripts cut the short excerpts of real music that the aural questions
play, and write `src/content/aural/excerpts-data.js` and
`src/content/aural/excerpts-analysed.js`. Every fact they write (metre,
dynamics, cadence, period and so on) is checked again against the excerpt's
own notes by `test/excerpts.test.js`. The scripts only propose facts.

| File | Role |
| --- | --- |
| `build.py` | Scans every source, cuts candidate excerpts with their facts, chooses a balanced set and writes both data files. |
| `rules.py` | The rules that turn score markings into facts, the licence and period tables, and the quotas. |
| `select_excerpts.py` | Chooses the excerpts: whole test pieces first, then rich excerpts, then each use's quota. |
| `mutopia.py` | Finds the Mutopia Project's CC0 Baroque sources (`survey`), reads them through LilyPond (`dump`), and turns LilyPond's output into what `build.py` reads (`read`, `jobs`). |
| `ly_events.ly` | A LilyPond engraver that logs every note, slur, articulation, dynamic, hairpin, text, tempo, bar line, key and movement heading, with its moment, to a `.events` file. |
| `mutopia.json` | The Mutopia sources `survey` accepted. It is generated, but kept in the repo so changes to it show up in review. |

## Sources

| Source | Revision | Licence | What it gives |
| --- | --- | --- | --- |
| [OpenScore Lieder](https://github.com/OpenScore/Lieder) | `38c5db51` | CC0 1.0 | Songs (MusicXML) |
| [OpenScore String Quartets](https://github.com/OpenScore/StringQuartets) | `2614b0b2` | CC0 1.0 | String quartets (MusicXML) |
| [When in Rome](https://github.com/MarkGotham/When-in-Rome) | `1c61fe41` | CC BY-SA 4.0 | Roman-numeral analyses of the songs, the source of the cadence, key and modulation facts |
| [Mutopia Project](https://github.com/MutopiaProject/MutopiaProject) | `ced93cfb` | CC0 1.0, per source | Baroque pieces (LilyPond) |

The full revisions and credits are in `THIRD_PARTY_NOTICES.md`. Learners see
the credits in two places: each excerpt's explanation names and links its
edition and licence (and the analysis, where one is used), and the home
page's "About this project" note lists the sources.

### Licence and attribution rules

- **Public domain.** A composer must have died in 1955 or earlier (UK, life +
  70). The work must also have been published before 1931 (US). Songs by a
  composer who died after 1930 are left out; a quartet by one needs an
  entry, with its first publication, in `rules.LATE_COMPOSER_WORKS`. See
  `rules.public_domain`.
- **Analyses need their own licence.** When in Rome's CC BY-SA covers its
  own analyses; ones it imported keep their upstream terms. Only the
  OpenScore Lieder analyses and Néstor Nápoles López's Haydn Op. 20
  analyses (Apache-2.0, credited per excerpt) are used
  (`rules.QUARTET_ANALYSES`). Tymoczko's Op. 74 analyses have no stated
  licence, and the DCML corpora are NonCommercial.
- **CC0 only in `excerpts-data.js`.** A Mutopia source is accepted only when
  every LilyPond file in its folder states `license = "CC0-1.0"`. Facts taken
  from When in Rome go only into `excerpts-analysed.js`, which is CC BY-SA 4.0
  as a whole.
- **The composer's own version.** `mutopia.py` leaves out transpositions,
  transcriptions, arrangements and reconstructions. It checks the path, title,
  subtitle, opus and instrument fields (`TRANSCRIBED`).
- **No doubtful attributions.** It also leaves out catalogue appendix (Anh.)
  numbers, works marked "attributed", the Anna Magdalena notebook songs BWV
  508-518, and any source whose composer header names someone other than the
  folder's composer, or names them jointly (`DOUBTFUL`, `not_only_by`).
  BWV 508 (*Bist du bei mir*) is by Stölzel, and BWV Anh. 114 (the G major
  Minuet) is attributed to Petzold.
- **Period labels must not be arguable.** `rules.PERIOD` holds only
  composers whose whole output in the corpora sits in one period. Debussy
  and Satie are left out: their songs and Debussy's quartet span 1885 to
  1920. So are Warlock and Butterworth, whose modal, tonal songs could be
  heard as Romantic.
- **Lyrics are not taken.**

### Sources checked and not used

- **NonCommercial, single-user or unlicensed:** Craig Sapp's kern editions
  (including the Bach chorales), the Essen folksong collection, most of the
  music21 bundled corpus, all DCML corpora, MuseData, the Nottingham and
  O'Neill ABC collections, Chorale-Corpus, ASAP, the Josquin Research Project.
- **The Session:** its licence bans processing by language models.
- **CPDL:** its licence is copyleft over any derived work.
- **PDMX** (public-domain MuseScore uploads, CC BY 4.0 as a dataset): each
  score's licence is only what its uploader declared, and marked uploads
  often carry editorial marks from unnamed modern editions. Even after
  strict filtering by composer, licence, title words and upload
  description, about half of a random sample of the Baroque and
  twentieth-century survivors were arrangements, single parts, doubtful
  works or late publications. Usable only as a hand-picked list of scores,
  checked one by one.
- **Optical music recognition of public-domain scans** (issue #218): no-go
  for a pipeline. homr reads solo lines and letter dynamics well, but misses
  *cresc.*, *rit.*, tempo and character words; IMSLP scans can only be
  fetched by hand; and every excerpt needs checking by a person. A scanned
  edition also qualifies only if its editors and revisers, not just its
  composer, died by 1955, since editorial marks are the editor's own work.

## Why Mutopia goes through LilyPond

music21 cannot read LilyPond. Mutopia's MIDI files carry the notes, but they
drop the slurs, staccatos and tempo headings, so an excerpt taken from MIDI
can't answer questions about those. python-ly's MusicXML export lost most of
a test sonata. So LilyPond itself reads each source.

`mutopia.py dump` copies the source folder, updates it with LilyPond's
`convert-ly`, and applies `FIXES`: syntax that LilyPond 2.24 dropped and
`convert-ly` misses (`-|` for staccatissimo, `\partcombine`,
`\fermataMarkup`, `\compressFullBarRests`, nested `#'a #'b` override paths).
It then runs LilyPond with `-dinclude-settings=ly_events.ly`, so no source is
edited by hand.

**A source LilyPond reports any error in is left out**, because LilyPond's
error recovery can drop or misread notes.

`mutopia.read` turns one movement (one `\score`) of a `.events` file into
what `build.py` takes from a music21 score:
- tied notes merged
- a tablature staff that repeats another staff dropped
- the first staff as the melody and the last as the bass
- an anacrusis as bar 0

`mutopia.jobs` names each movement by its `piece` header. A movement with no
heading, or only a number, is called "movement N", as is a heading that
repeats within the source. Where Mutopia has several sources for one
movement, `jobs` keeps the original instrument, then the full score over a
single part, then the shorter path.

## Rebuilding

The steps were last run on macOS. They need Python 3.12 and music21 10.5.2
(`pip install -r scripts/excerpts/requirements.txt`), plus the LilyPond 2.24
binary release from <https://lilypond.org/download.html>. The 2.24.4
`darwin-x86_64` build runs on Apple silicon.

```bash
# 1. Clone Lieder, StringQuartets and When-in-Rome at the revisions above
#    into one folder, $CORPORA. Clone the Mutopia repository at its revision
#    into $MUTOPIA (a --filter=blob:none clone with a sparse checkout of the
#    composer folders in mutopia.COMPOSERS is enough). Unpack LilyPond 2.24
#    into $LILYPOND.

# 2. List the accepted Mutopia sources (rewrites mutopia.json; review the diff).
python scripts/excerpts/mutopia.py survey --src $MUTOPIA

# 3. Read each through LilyPond into $CORPORA/mutopia (skips files already
#    dumped; prints each source left out and why).
python scripts/excerpts/mutopia.py dump --src $MUTOPIA \
  --lilypond $LILYPOND/bin/lilypond --out $CORPORA/mutopia

# 4. Scan everything and write the data files (about 6 minutes on 8 cores).
#    --candidates caches the scan, so the selection can be retuned without
#    scanning again; delete the cache after changing what a scan finds.
python scripts/excerpts/build.py --corpora $CORPORA --candidates candidates.json

# 5. Check.
npm run check
```

Selection is deterministic: candidates are sorted by id before choosing.

## Reading the OpenScore scores

music21 cannot read a metronome mark with an empty beat unit, which some
MuseScore files contain; `build.read_score` strips those marks and keeps the
tempo word. It also drops ornaments and articulations hidden from print
(`<notations print-object="no">`): they are not marks a reader sees, and
music21 fails on a hidden turn's accidental. A staff with under 1% of the
busiest staff's notes (a divisi or ossia staff) is dropped. Each movement of
a multi-movement file is scanned separately, split where the bar numbers
start again.

## Reading the analyses

`build.load_analysis` drops a stray colon after a bar number (`m13: I`) and
takes each chord's bar from the measure that holds it (see its comments).

## Known gaps

Issue #219 tracks sources that could fill these.

- **Twentieth century.** Excerpts come from Ravel's, Janáček's and Bartók's
  quartets and Lili Boulanger's songs. Few other composers are both public
  domain and squarely twentieth century (see the period rule above).
  Mutopia's CC0 twentieth-century sources add only early Debussy and the
  Gymnopédies.
- **Baroque marks.** Few Mutopia Baroque sources mark dynamics or
  articulation. Those that do include Corelli's Op. 6 No. 8, Bach's violin
  concertos and cello suites, Vivaldi's RV 540 and Telemann's duets. Most
  Baroque marks are editorial anyway.
- **Analysed excerpts.** Interrupted and plagal cadences and modulations
  stay scarce: no other licence-clear analysis aligns with a CC0 score.
  The modulation rule (a related key confirmed by a perfect cadence within
  five bars) rarely fires.
