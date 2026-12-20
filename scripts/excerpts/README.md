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
| `select_excerpts.py` | Chooses the excerpts: whole test pieces for each pair of features first, then rich excerpts, then each use's quota. |
| `mutopia.py` | Finds the Mutopia Project's CC0 Baroque sources (`survey`), reads them through LilyPond (`dump`), and turns LilyPond's output into what `build.py` reads (`read`, `jobs`). |
| `ly_events.ly` | A LilyPond engraver that logs every note, slur, articulation, dynamic, hairpin, text, tempo, bar line, repeat sign, first- and second-time bracket, key and movement heading, with its moment, to a `.events` file. |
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
  70). The work must also have been published before 1931 (US). A song set
  or quartet by a composer who died after 1930 needs an entry, with its
  first publication, in `rules.LATE_COMPOSER_WORKS`. See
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
  composers whose whole output in the corpora sits in one period.
  Debussy's and Satie's songs span 1882 to 1923, so only the sets that are
  twentieth century by both date and style are labelled, by work, in
  `rules.PERIOD_OF_WORK`: Debussy's *Trois Chansons de France* (1904),
  Satie's *Socrate*, *Quatre petites mélodies* and *Ludions* (1917-23) and
  Webern's Op. 3 and Op. 4 songs (1908-09). Satie's cabaret songs are left
  unlabelled: they are twentieth century by date but not by style. So are
  Warlock and Butterworth, whose modal, tonal songs could be heard as
  Romantic, and the songs of Elgar, Delius, Ives and Berg in the corpus,
  which are late Romantic by composers who lived well into the twentieth
  century.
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

# 4. Scan everything and write the data files (about 8 minutes on 8 cores).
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

## Facts from the marks

The tests check these against the marks stored with each excerpt.

- **Dynamics (`rules.dynamics_fact`).** The marks are read as a listener
  hears them (`rules.written_once`). A mark repeated on another staff within
  a beat counts once. A level mark that restates the level in force doesn't
  count. Crescendos (or diminuendos) starting within a beat of each other
  are one change. An excerpt that opens on an accent (sf, fz) keeps the
  level in force before it. A crescendo or diminuendo may pass level marks
  only in its own direction.
- **Character (`rules.tempo_headings`).** A character word counts only in a
  heading: a tempo mark, the movement's title, or a text in the melody's
  part at the start of a bar. A *scherzando* partway through a phrase, or
  *cantabile* in one inner part, describes only that line.
- **Articulation (`build.melody_articulation`).** Each excerpt with an
  articulation fact stores one mark per melody onset (slurred, staccato,
  both or neither), and the test recomputes the fact from them. Where a
  song's voice rests for the whole excerpt (an introduction, interlude or
  postlude), the piano's right hand is the melody. It never is while the
  voice sings: the app plays only the melody detached, so a sung line would
  sound staccato.
- **Cadence approach (`build.approach_chord`).** An analysed cadence also
  stores the chord before it, when that chord is in the cadence's key,
  sounds as analysed and leads straight into it. The Grade 8 questions that
  name all three chords of a cadential progression use the real cadences
  whose three chords form one of the progressions they ask about.

## Facts the notes decide

Most facts come from the composer's marks. Three are read from the notes and
are checked against them again by `test/excerpts.test.js`.

- **Key (`rules.key_fact`).** An excerpt has a key, and with it a tonality
  answer, only when its notes close with a perfect cadence in the key its
  signature names. The final bar must open on a root-position tonic triad
  with its mode's third and not the other one. The bass before it must be
  the dominant, under a dominant chord with its leading note. The music must
  start on the tonic or dominant chord, and at least 90% of the sounding time
  must be in the key's scale. No note may be the raised 4th or, in major,
  the raised 5th: those notes are what make a passage head for the dominant
  or cadence in a minor key's relative major. Checked against When in
  Rome's analyses of the same songs, the rule named the analyst's key in 59
  of 61 windows. The two misses are four bars that cadence in a minor key's
  relative major with nothing of the minor key in them, so they sound major.
  Without the raised-4th and raised-5th check it missed 9 of 168. The
  analysed excerpts take their key from the analysis instead.
- **Structure (`rules.form_of`).** A passage of two to four sections of 4
  or 8 bars (16 bars at most, and under 50 seconds) is AB, ABA or AABA when
  its melody says so. Each A must share at least 75% of its notes (onset and
  pitch) with the first. Each B must share at most 30% with every A at any
  transposition, so a sequence or a transposed restatement doesn't count as
  a contrast. Each section's melody must sound through it. An AB must also
  close with a perfect cadence in its key, with no A just before or after
  it, so no return of A is cut off. Of overlapping passages with one form,
  only the first is kept. Passages under first- and second-time brackets
  are left out, since the written order isn't the order they're played in.
  `ly_events.ly` logs the Mutopia sources' brackets, and `mutopia.read`
  turns them into the bars they span.
- **Tempo change (`rules.tempo_change_fact`).** A rit. or accel. must come a
  quarter to three quarters of the way in. A repeat of the same mark (on
  another staff, say) is fine. Any other text from there on must be a
  playing direction (dynamics, arco, pizz., espress. and so on), so nothing
  returns to tempo or sets a new one.

## Known gaps

Issue #219 tracks sources that could fill these.

- **Twentieth century.** Excerpts come from Ravel's, Janáček's and Bartók's
  quartets, Lili Boulanger's and Webern's songs, and the Debussy and Satie
  sets labelled by work. Few other composers are both public domain and
  squarely twentieth century (see the period rule above).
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
- **Structure with a tempo change.** Only one passage in the corpora has a
  form and a rit. or accel. in its middle, so that pair of features is
  asked only of composed music.
- **Lieder articulation.** A sung line carries a syllable on most notes
  rather than slurs, so songs give articulation facts mostly where the
  voice rests and the piano plays alone.
