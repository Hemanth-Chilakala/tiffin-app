# Tiffin evaluation, 2026-12-29 03:48 UTC

> **Synthetic data.** The utterances were written for this evaluation and spoken by Bulbul v4 Flash, not by a real grandmother. No real grandparent has been recorded for it. A real, older voice will be harder.
>
> **One company on every side.** Sarvam's Bulbul spoke the audio, Sarvam's Saaras transcribed it, Sarvam 105B translated it and wrote the questions, and Sarvam Prism ran the checks. Agreement between them is not independent evidence.

Items: 18 utterances, 54 planted translations. Includes the 6 unseen items, reported separately.

Sound: clean.

Models: speech `saaras:v4`, language `sarvam-105b-conversations`, checks `sarvam-prism`, test voice `bulbul:v4-flash kavitha_te_narration`.

## 1. Speech recognition

"Wrong" means a number was lost or a word she said is missing from the transcript (matched on its first letters, so joined words and changed endings pass). Character error rate is raw and also counts digits written for number words. "Caught" means the pipeline still sent the listener to her voice ("listen").

| Split | Exact | Median CER | Numbers kept | Wrong | Caught | Missed | Flagged though heard right | Median / p90 time |
|---|---|---|---|---|---|---|---|---|
| dev | 7/12 | 0.0% | 7/7 | 0/12 | 0/0 | 0/0 | 0/12 | 0.39 s / 0.65 s |
| unseen | 3/6 | 3.7% | 3/3 | 0/6 | 0/0 | 0/0 | 1/6 | 0.36 s / 0.43 s |

The support check compares the transcript with its translation. It cannot see a speech recognition error, so catching one is luck, not design.

Wrong transcriptions (0):

None.

## 2. Translation

Translated from what was heard, so speech recognition errors carry through. A fact is kept if the English contains one of its listed words; this is a rough proxy, and the reviewer's sheet decides.

| Split | Facts kept | All facts kept | Missing a fact | Caught | Missed | Flagged though complete | Median / p90 time |
|---|---|---|---|---|---|---|---|
| dev | 45/45 | 12/12 | 0/12 | 0/0 | 0/0 | 0/12 | 1.09 s / 4.39 s |
| unseen | 23/24 | 5/6 | 1/6 | 1/1 | 0/1 | 0/5 | 0.82 s / 1.09 s |

The meaning and the candidate questions are written side by side, so this time is the longer of the two.

Translations missing a listed fact (1):

- **u18** missing seven. Reference "Seven of us children grew up together in my grandmother's house.", Tiffin "We six children grew up together in my grandmother's house.". Support: listen (number, changed, missing).

## 3. Support check on planted translations

Each planted English translation is checked against the original Telugu (not the transcript). Errors should be flagged; correct paraphrases should pass.

| Split | Paraphrase flagged | Number | Relation | Reversed | Missing | Invented | Errors caught | Missed | False alarms | Failed calls | Median / p90 time | Cost per check |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev | 0/12 | 5/5 | 6/6 | 5/5 | 4/4 | 4/4 | 24/24 | 0/24 | 0/12 | 0 | 0.28 s / 0.38 s | 0.0008 |
| unseen | 0/6 | 3/3 | 2/2 | 2/2 | 2/2 | 3/3 | 12/12 | 0/12 | 0/6 | 0 | 0.24 s / 0.28 s | 0.0007 |

Missed errors (0):

None.

False alarms on correct paraphrases (0):

None.

Reasons given across all planted checks: number 10, added 26, changed 35, missing 28.

## 4. Suggested questions

Checked by the evaluation's own rules, separate from the app's: respectful form (no informal second person), about a detail she gave (a content word shared with what she said), and length (3 to 8 words). A missing question counts as a failure. These rules are rough; the Telugu needs a fluent reviewer (sheet.html).

| Split | Question given | Respectful | About her detail | Length ok | All three | Median words |
|---|---|---|---|---|---|---|
| dev | 12/12 | 12/12 | 11/12 | 12/12 | 11/12 | 5 |
| unseen | 6/6 | 6/6 | 5/6 | 6/6 | 5/6 | 4.5 |

Candidates written by the model: 57. Reasons the app rejected candidates: assumes 11, assumes_outcome 10, answered 5, gloss 5, generic 3, length 3, broken 3, when_told 1, address 1, disrespectful 1, tense 1, wrong_person 1.

Questions failing a rule (2):

- **u08** no shared detail. "అమ్మమ్మ, అప్పుడు మీకు ఎలా అనిపించింది?" (Ammamma, how did you feel then?) She said "నేను ఎప్పుడూ బడికి చెప్పులు వేసుకుని వెళ్ళలేదు.".
- **u18** no shared detail. "అమ్మమ్మ, మళ్ళీ ఒకసారి చెప్తారా?" (Ammamma, will you say that once more?) She said "మా అమ్మమ్మ ఇంట్లో ఏడుగురు పిల్లలం కలిసి పెరిగాం.".

## 5. Delay

Processing time inside the pipeline, from receiving the clip to the answer. It excludes the upload and the time from her last word, which the live test measures.

Total: median 2.17 s, p90 5.79 s, within 4 s 15/18, within 2.5 s 11/18. Median by stage: speech 0.38 s, language 1.00 s, checks 0.67 s.

## 6. Cost (credits)

| Part | Credits |
|---|---|
| Pipeline: chat_sarvam-105b-conversations | 0.4238 |
| Pipeline: prism | 0.1729 |
| Pipeline: stt_rest | 0.6860 |
| Pipeline: transliterate | 0.1760 |
| Planted checks: prism | 0.0405 |
| Test audio (Bulbul, not part of the product) | 0.5480 |
| **Total** | **2.0471** |

Pipeline cost per utterance: 0.0810 credits.

