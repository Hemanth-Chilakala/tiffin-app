# Tiffin evaluation, 2026-12-25 15:29 UTC

> **Synthetic data.** The utterances were written for this evaluation and spoken by Bulbul v4 Flash, not by a real grandmother. No real grandparent has been recorded for it. A real, older voice will be harder.
>
> **One company on every side.** Sarvam's Bulbul spoke the audio, Sarvam's Saaras transcribed it, Sarvam 105B translated it and wrote the questions, and Sarvam Prism ran the checks. Agreement between them is not independent evidence.

Items: 12 utterances, 36 planted translations. The 6 unseen items were not run; they are scored only in the final run.

Sound: clean.

Models: speech `saaras:v4`, language `sarvam-105b-conversations`, checks `sarvam-prism`, test voice `bulbul:v4-flash kavitha_te_narration`.

## 1. Speech recognition

"Wrong" means a number was lost or a word she said is missing from the transcript (matched on its first letters, so joined words and changed endings pass). Character error rate is raw and also counts digits written for number words. "Caught" means the pipeline still sent the listener to her voice ("listen").

| Split | Exact | Median CER | Numbers kept | Wrong | Caught | Missed | Flagged though heard right | Median / p90 time |
|---|---|---|---|---|---|---|---|---|
| dev | 6/12 | 2.6% | 7/7 | 1/12 | 0/1 | 1/1 | 0/11 | 0.26 s / 0.37 s |

The support check compares the transcript with its translation. It cannot see a speech recognition error, so catching one is luck, not design.

Wrong transcriptions (1):

- **u09** (dev) CER 5.1%, missed నాన్నమ్మ. Said "మా నాన్నమ్మ చేసిన పులిహోర రుచి ఇంకా గుర్తుంది.", heard "మా నానమ్మ చేసిన పులిహోర రుచి ఇంకా గుర్తుంది.". Support: ok.

## 2. Translation

Translated from what was heard, so speech recognition errors carry through. A fact is kept if the English contains one of its listed words; this is a rough proxy, and the reviewer's sheet decides.

| Split | Facts kept | All facts kept | Missing a fact | Caught | Missed | Flagged though complete | Median / p90 time |
|---|---|---|---|---|---|---|---|
| dev | 44/45 | 11/12 | 1/12 | 0/1 | 1/1 | 0/11 | 0.56 s / 0.98 s |

The language step also writes the candidate questions in the same request, so its time and cost cover both.

Translations missing a listed fact (1):

- **u09** missing taste. Reference "I still remember the taste of the pulihora my grandmother made.", Tiffin "I still remember how delicious the pulihora my grandmother made was.". Support: ok.

## 3. Support check on planted translations

Each planted English translation is checked against the original Telugu (not the transcript). Errors should be flagged; correct paraphrases should pass.

| Split | Paraphrase flagged | Number | Relation | Reversed | Missing | Invented | Errors caught | Missed | False alarms | Failed calls | Median / p90 time | Cost per check |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev | 0/12 | 5/5 | 6/6 | 5/5 | 4/4 | 4/4 | 24/24 | 0/24 | 0/12 | 0 | 0.12 s / 0.21 s | 0.0195 |

Missed errors (0):

None.

False alarms on correct paraphrases (0):

None.

Reasons given across all planted checks: number 7, added 18, changed 22, missing 18.

## 4. Suggested questions

Checked by the evaluation's own rules, separate from the app's: respectful form (no informal second person), about a detail she gave (a content word shared with what she said), and length (3 to 8 words). A missing question counts as a failure. These rules are rough; the Telugu needs a fluent reviewer (sheet.html).

| Split | Question given | Respectful | About her detail | Length ok | All three | Median words |
|---|---|---|---|---|---|---|
| dev | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 5 |

Candidates written by the model: 42. Reasons the app rejected candidates: answered 8, gloss 7, assumes 4, assumes_outcome 4, broken 3, generic 3, mirrored 3, wrong_fact 1.

Questions failing a rule (0):

None.

## 5. Delay

Processing time inside the pipeline, from receiving the clip to the answer. It excludes the upload and the time from her last word, which the live test measures.

Total: median 1.17 s, p90 1.64 s, within 4 s 12/12, within 2.5 s 12/12. Median by stage: speech 0.26 s, language 0.56 s, checks 0.25 s.

## 6. Cost (credits)

| Part | Credits |
|---|---|
| Pipeline: chat_sarvam-105b-conversations | 0.7656 |
| Pipeline: prism | 0.2032 |
| Pipeline: stt_rest | 1.1433 |
| Planted checks: chat_sarvam-105b-conversations | 0.3643 |
| Planted checks: prism | 0.1342 |
| Planted checks: stt_rest | 0.2042 |
| Test audio (Bulbul, not part of the product) | 0.0000 |
| **Total** | **2.8149** |

Pipeline cost per utterance: 0.1760 credits.

