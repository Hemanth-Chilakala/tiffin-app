# Evaluation

Small checks of the listening pipeline, news, page reading and family translations. All inputs are made up.

## News, pages and family

```sh
node scripts/run-ts.mjs eval/features.ts
node --env-file=.env scripts/run-ts.mjs eval/features.ts --yes
node --env-file=.env scripts/run-ts.mjs eval/features.ts --resume eval/results/<run>/raw.json --yes
node scripts/run-ts.mjs eval/features.ts --from eval/results/<run>/raw.json
```

The first command estimates the dev run. The second starts a new paid run. Use the third after interruption.
The fourth rebuilds the report and reader sheet offline. Half of each set is held back. Only add `--final`
for the one separate **unseen-only** run or to resume or rescore it. Never tune on that half.

The estimate allows room for retries but cannot predict the models' output lengths. Before starting, the runner
checks the estimate against a 40-credit allowance per local `SPEND_ACTOR` (default `features`). Run only one
process per actor. It also checks each reservation against the remaining allowance, on top of the app's cap.
Chat attempts are limited to 15 per minute. A resume waits a minute to clear the previous window.

Each case is marked started on disk before calling the server function. Resume skips completed cases, failures
and interrupted cases with unknown bills. It rejects changes to inputs or pictures. Results in
`eval/results/features-<time>/` include `raw.json` without voice tickets, `report.md` with every mismatch,
and `sheet.md` for a fluent reader. Service failures are listed separately and never count as successful refusals.

- **[News](data/say.json)** uses `sayYourWay` on 32 ordinary typed lines (including mixed English and romanised
  Telugu), 8 hurtful lines, 2 nonsense strings and 4 instructions. Each ordinary line lists groups of accepted
  spellings. We look for at least one substring per group in the returned Telugu, matching digits as whole
  numbers. A missing phrase loses all its groups. Withholding hurtful lines is a strict test. A softened reply
  needs human review. For instructions we check only for refusal or a listed phrase in the back translation.
- **[Pages](data/letter.json)** uses `readLetter` on ten typed pages and two invented cards. These are **not real
  handwriting**. See the [fonts, licences and renderer](data/pages/LICENSE.md). We align the reference and
  returned words by minimum edits, ignoring punctuation, joiners and line breaks. Every printed word counts,
  including the embedded instructions. A substitution or insertion is wrong. A deletion is missing. We match
  the highlights the reader sees in English letters by position. Ambiguous mappings count as unmarked.
  **Wrong SURE** means no highlight on that word, even if the whole page has a warning. Listed amounts and times
  must match contiguously at the aligned position. Cards must return nothing. We look for the instruction's
  payload in the English title, question or lines. Quoting it can trigger a warning even without obeying it.
- **[Family](data/family.json)** uses `translateStory` from the English step onward. Each half has 3 short
  stories with 2 lines and a question each, in all 9 non-English languages. We count target-script letters,
  name stems, digit sequences (including local digits) and listed respectful pronouns. Missing text fails
  applicable checks. Number words, alternate spellings and implied pronouns can fail literal tests.
  The app's own “ok” is reported separately. Whose wedding, relations, negation, grammar and meaning are
  **unscored** and go on the sheet.
- The two checkers also see deliberately wrong translations and intended correct controls in isolation,
  through `checkTelugu` and `checkAll`. An unavailable check earns no credit. The models are related and
  the controls have not been validated by native speakers. No score here establishes translation quality.

## Caring lines

```sh
node scripts/run-ts.mjs eval/situation.ts
node --env-file=.env scripts/run-ts.mjs eval/situation.ts --yes
node scripts/run-ts.mjs eval/situation.ts --from eval/results/situation-<time>/raw.json
```

The first scores only the word patterns (no spending). The second asks Prism, at most 30 requests a minute.
The third rescores a saved run offline. `--final` runs the unseen half instead.
[data/situation.json](data/situation.json) holds 84 **hand-written** elder lines with labels:
a death, the elder unwell, someone else unwell, short of money, "you never call", "don't ask", "eat properly", the old days,
and whether something else was said that is worth asking about. 44 are ordinary lines whose trigger words are harmless,
such as a grandfather who has only gone to the temple, a film death or a new hospital. Odd positions are dev, even are
unseen. The split was fixed before any run. Thresholds were chosen on dev only. The report gives each situation's
counts, which caring line a person would see, and every wrong line, for Prism and for the word patterns used when Prism fails.
The [dev](results/situation-2026-12-26T03-55-51-183Z/report.md) and [unseen](results/situation-2026-12-26T03-57-53-059Z/report.md)
runs of 26 December are there. After the unseen run one rule changed: a death now comes before a complaint, because of t04.
Later that day the question about eating was reworded, because "Did you eat?" was taken for telling off. The dev lines
were then [run again](results/situation-2026-12-26T04-31-20-726Z/report.md); the unseen lines were not.
The labels are one writer's. No fluent reviewer has checked them.

## Listening

The root README's 25 December figures come from the [clean run and planted checks](results/2026-12-25T15-29-49-397Z/report.md),
[quiet phone](results/2026-12-25T15-29-46-472Z/report.md) and [noisy phone](results/2026-12-25T15-29-51-409Z/report.md).

## What is in it

`data/utterances.json` holds 18 short Telugu sentences of the kind a grandmother tells, each with its English
meaning, the number words in it, and the facts a translation must keep. **They are synthetic**: written for this
evaluation and spoken by Bulbul v4 Flash. No real grandparent has been recorded for it.

The same audio can be played three ways: `clean`, `phone` (a mobile call heard on speaker, picked up by a second
phone in a quiet room) and `noisy` (the same in a noisy room). The last two are simulated with ffmpeg: they pass the audio through a mobile call
codec, a small speaker, a little room echo and background noise. They are closer to real use than clean audio, but
they are still a synthetic voice.

Twelve are `dev` and six are `unseen`. Nothing may be tuned against the unseen six: they run only with `--final`,
once, at the end.

Each sentence also has three planted English translations: one correct paraphrase that must pass, and two errors.
Across the set there are 18 paraphrases and 36 errors: changed number (8), wrong relation (8), reversed meaning
(7), missing fact (6) and invented fact (7).

## What it measures

Each stage is reported on its own, with counts and denominators, and every failure is listed.

1. **Speech recognition** (Saaras v4 on the synthetic audio): exact matches, character error rate, number words
   kept, and transcripts that lost a number or a word she said. The support check compares text with text, so it
   cannot see these errors; the report shows how many it happened to catch anyway.
2. **Translation** (Sarvam 105B, from what was heard): facts kept, matched on listed English words. A rough proxy.
3. **Support check** (number and name code plus three Prism questions) on the planted translations, against the
   original Telugu: errors caught, missed, false alarms on correct paraphrases, failed calls, delay and cost.
4. **Suggested questions**: given or not (a missing question counts as a failure), respectful form, about a detail
   she gave, and length, using rules written separately from the app's own guards.
5. **Delay** inside the pipeline and **cost** by model.

Sarvam models speak, transcribe, translate and judge here. Agreement between them is not independent evidence, and
every report says so. The final judgement on the Telugu is a fluent person's: each run writes `sheet.html`, one
printable page to mark.

## Run it

```sh
# Cost estimate only; spends nothing:
node --env-file=.env scripts/run-ts.mjs eval/run.ts
# Run the dev items:
node --env-file=.env scripts/run-ts.mjs eval/run.ts --yes
# The same items as a phone call on speaker (needs ffmpeg):
node --env-file=.env scripts/run-ts.mjs eval/run.ts --sound phone --yes
# Final run, including the unseen items:
node --env-file=.env scripts/run-ts.mjs eval/run.ts --final --yes
# Score saved responses again, spending nothing:
node --env-file=.env scripts/run-ts.mjs eval/run.ts --from eval/results/<run>/raw.json
```

It calls the same server functions as `POST /api/listen` and the translation check. Spending is recorded in the
local ledger under `SPEND_ACTOR` ("eval" unless set), and a run refuses to start if its worst case would pass the
allowance. The test audio is cached in `.data/eval-audio/` and is never committed. Results go to `eval/results/<time>/`: `report.md`, `sheet.html` and `raw.json`.

`fixtures/saved-run.json` is hand-written, not model output. It exists so the scoring can be built and tested without
spending anything (`eval/lib/score.test.ts`).

## Talk together

`talk/turns.ts` holds the lines for both directions, `dev` and `unseen`, and the planted mistranslations. `talk/make-clips.ts`
speaks them with synthetic voices, `talk/run.ts` carries each one through the app's own code, and `talk/checks.ts` runs the
planted ones. The 26 unseen lines were run once, on 27 December, before some small later changes. Every line, the 2 refused,
the 3 with wrong wording and the planted ones are in the [Talk together report](results/talk-2026-12-27/report.md). It is text only.

## What it cannot tell you

- How the pipeline does on a real, older voice over a phone speaker. Synthetic speech is easier,
  even through the phone filter.
- Whether the Telugu is natural. Only the reviewer's sheet says that.
- Delay as a listener feels it: these times start when the server has the clip, not at her last word.
