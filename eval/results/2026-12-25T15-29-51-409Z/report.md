# Tiffin evaluation, 2026-12-25 15:29 UTC

> **Synthetic data.** The utterances were written for this evaluation and spoken by Bulbul v4 Flash, not by a real grandmother. No real grandparent has been recorded for it. A real, older voice will be harder.
>
> **One company on every side.** Sarvam's Bulbul spoke the audio, Sarvam's Saaras transcribed it, Sarvam 105B translated it and wrote the questions, and Sarvam Prism ran the checks. Agreement between them is not independent evidence.

Items: 12 utterances, 0 planted translations. The 6 unseen items were not run; they are scored only in the final run.

Sound: phone call on speaker, noisy room.

Models: speech `saaras:v4`, language `sarvam-105b-conversations`, checks `sarvam-prism`, test voice `bulbul:v4-flash kavitha_te_narration`.

## 1. Speech recognition

"Wrong" means a number was lost or a word she said is missing from the transcript (matched on its first letters, so joined words and changed endings pass). Character error rate is raw and also counts digits written for number words. "Caught" means the pipeline still sent the listener to her voice ("listen").

| Split | Exact | Median CER | Numbers kept | Wrong | Caught | Missed | Flagged though heard right | Median / p90 time |
|---|---|---|---|---|---|---|---|---|
| dev | 5/12 | 6.4% | 7/7 | 2/12 | 1/2 | 1/2 | 0/10 | 0.24 s / 0.33 s |

The support check compares the transcript with its translation. It cannot see a speech recognition error, so catching one is luck, not design.

Wrong transcriptions (2):

- **u05** (dev) CER 22.6%, missed అణాలు. Said "ఆ రోజుల్లో సినిమా టికెట్ రెండు అణాలు.", heard "ఆ రోజుల్లో సినిమా టికెట్ 2 అనాలి.". Support: listen.
- **u09** (dev) CER 5.1%, missed నాన్నమ్మ. Said "మా నాన్నమ్మ చేసిన పులిహోర రుచి ఇంకా గుర్తుంది.", heard "మా నానమ్మ చేసిన పులిహోర రుచి ఇంకా గుర్తుంది.". Support: ok.

## 2. Translation

Translated from what was heard, so speech recognition errors carry through. A fact is kept if the English contains one of its listed words; this is a rough proxy, and the reviewer's sheet decides.

| Split | Facts kept | All facts kept | Missing a fact | Caught | Missed | Flagged though complete | Median / p90 time |
|---|---|---|---|---|---|---|---|
| dev | 45/45 | 12/12 | 0/12 | 0/0 | 0/0 | 0/10 | 0.61 s / 0.83 s |

The language step also writes the candidate questions in the same request, so its time and cost cover both.

Translations missing a listed fact (0):

None.

## 3. Support check on planted translations

Each planted English translation is checked against the original Telugu (not the transcript). Errors should be flagged; correct paraphrases should pass.

| Split | Paraphrase flagged | Number | Relation | Reversed | Missing | Invented | Errors caught | Missed | False alarms | Failed calls | Median / p90 time | Cost per check |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0 | n/a / n/a | 0.0000 |

Missed errors (0):

None.

False alarms on correct paraphrases (0):

None.

Reasons given across all planted checks: none.

## 4. Suggested questions

Checked by the evaluation's own rules, separate from the app's: respectful form (no informal second person), about a detail she gave (a content word shared with what she said), and length (3 to 8 words). A missing question counts as a failure. These rules are rough; the Telugu needs a fluent reviewer (sheet.html).

| Split | Question given | Respectful | About her detail | Length ok | All three | Median words |
|---|---|---|---|---|---|---|
| dev | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 5 |

Candidates written by the model: 36. Reasons the app rejected candidates: assumes 4, answered 4, wrong_fact 3, assumes_outcome 3, broken 3, mirrored 3, gloss 1, generic 1.

Questions failing a rule (0):

None.

## 5. Delay

Processing time inside the pipeline, from receiving the clip to the answer. It excludes the upload and the time from her last word, which the live test measures.

Total: median 1.24 s, p90 1.61 s, within 4 s 12/12, within 2.5 s 12/12. Median by stage: speech 0.24 s, language 0.61 s, checks 0.33 s.

## 6. Cost (credits)

| Part | Credits |
|---|---|
| Pipeline: chat_sarvam-105b-conversations | 0.6739 |
| Pipeline: prism | 0.2533 |
| Pipeline: stt_rest | 1.0862 |
| Test audio (Bulbul, not part of the product) | 0.0000 |
| **Total** | **2.0133** |

Pipeline cost per utterance: 0.1678 credits.

