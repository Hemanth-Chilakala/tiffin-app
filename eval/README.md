# Evaluation

A small, honest check of the hold-to-listen pipeline and the translation check. It is not a benchmark.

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

## What it cannot tell you

- How the pipeline does on a real, older voice over a phone speaker. Synthetic speech is easier,
  even through the phone filter.
- Whether the Telugu is natural. Only the reviewer's sheet says that.
- Delay as a listener feels it: these times start when the server has the clip, not at her last word.
