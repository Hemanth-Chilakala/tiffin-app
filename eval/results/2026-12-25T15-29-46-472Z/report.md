# Tiffin evaluation, 2026-12-25 15:29 UTC

> **Synthetic data.** The utterances were written for this evaluation and spoken by Bulbul v4 Flash, not by a real grandmother. No real grandparent has been recorded for it. A real, older voice will be harder.
>
> **One company on every side.** Sarvam's Bulbul spoke the audio, Sarvam's Saaras transcribed it, Sarvam 105B translated it and wrote the questions, and Sarvam Prism ran the checks. Agreement between them is not independent evidence.

Items: 12 utterances, 0 planted translations. The 6 unseen items were not run; they are scored only in the final run.

Sound: phone call on speaker, quiet room.

Models: speech `saaras:v4`, language `sarvam-105b-conversations`, checks `sarvam-prism`, test voice `bulbul:v4-flash kavitha_te_narration`.

## 1. Speech recognition

"Wrong" means a number was lost or a word she said is missing from the transcript (matched on its first letters, so joined words and changed endings pass). Character error rate is raw and also counts digits written for number words. "Caught" means the pipeline still sent the listener to her voice ("listen").

| Split | Exact | Median CER | Numbers kept | Wrong | Caught | Missed | Flagged though heard right | Median / p90 time |
|---|---|---|---|---|---|---|---|---|
| dev | 4/12 | 6.4% | 7/7 | 1/12 | 0/1 | 1/1 | 1/11 | 0.20 s / 0.26 s |

The support check compares the transcript with its translation. It cannot see a speech recognition error, so catching one is luck, not design.

Wrong transcriptions (1):

- **u09** (dev) CER 5.1%, missed నాన్నమ్మ. Said "మా నాన్నమ్మ చేసిన పులిహోర రుచి ఇంకా గుర్తుంది.", heard "మా నానమ్మ చేసిన పులిహోర రుచి ఇంకా గుర్తుంది.". Support: ok.

## 2. Translation

Translated from what was heard, so speech recognition errors carry through. A fact is kept if the English contains one of its listed words; this is a rough proxy, and the reviewer's sheet decides.

| Split | Facts kept | All facts kept | Missing a fact | Caught | Missed | Flagged though complete | Median / p90 time |
|---|---|---|---|---|---|---|---|
| dev | 45/45 | 12/12 | 0/12 | 0/0 | 0/0 | 1/11 | 0.63 s / 1.11 s |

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
| dev | 12/12 | 12/12 | 10/12 | 12/12 | 10/12 | 5 |

Candidates written by the model: 42. Reasons the app rejected candidates: broken 6, assumes_outcome 5, answered 4, mirrored 3, generic 3, assumes 3, disrespectful 3, wrong_fact 2, gloss 2, length 2, number 1, not_anchored 1.

Questions failing a rule (2):

- **u02** no shared detail. "అమ్మమ్మ, అప్పుడు మీకు ఎలా అనిపించింది?" (Ammamma, how did you feel then?) She said "మీ తాతయ్యని నేను మొదటిసారి పెళ్ళిలోనే చూశాను.".
- **u10** no shared detail. "అమ్మమ్మ, అప్పుడు మీకు ఎలా అనిపించింది?" (Ammamma, how did you feel then?) She said "మా చెల్లెలు సుశీల పట్నంలో టీచర్‌గా పనిచేసింది.".

## 5. Delay

Processing time inside the pipeline, from receiving the clip to the answer. It excludes the upload and the time from her last word, which the live test measures.

Total: median 1.18 s, p90 1.56 s, within 4 s 12/12, within 2.5 s 12/12. Median by stage: speech 0.20 s, language 0.63 s, checks 0.27 s.

## 6. Cost (credits)

| Part | Credits |
|---|---|
| Pipeline: chat_sarvam-105b-conversations | 0.8032 |
| Pipeline: prism | 0.2858 |
| Pipeline: stt_rest | 1.1842 |
| Test audio (Bulbul, not part of the product) | 0.0000 |
| **Total** | **2.2732** |

Pipeline cost per utterance: 0.1894 credits.

