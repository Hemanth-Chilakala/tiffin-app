# Tiffin evaluation, 2026-12-26 08:52 UTC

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
| dev | 7/12 | 0.0% | 7/7 | 0/12 | 0/0 | 0/0 | 0/12 | 0.34 s / 0.50 s |

The support check compares the transcript with its translation. It cannot see a speech recognition error, so catching one is luck, not design.

Wrong transcriptions (0):

None.

## 2. Translation

Translated from what was heard, so speech recognition errors carry through. A fact is kept if the English contains one of its listed words; this is a rough proxy, and the reviewer's sheet decides.

| Split | Facts kept | All facts kept | Missing a fact | Caught | Missed | Flagged though complete | Median / p90 time |
|---|---|---|---|---|---|---|---|
| dev | 45/45 | 12/12 | 0/12 | 0/0 | 0/0 | 0/12 | 0.97 s / 1.78 s |

The meaning and the candidate questions are written side by side, so this time is the longer of the two.

Translations missing a listed fact (0):

None.

## 3. Support check on planted translations

Each planted English translation is checked against the original Telugu (not the transcript). Errors should be flagged; correct paraphrases should pass.

| Split | Paraphrase flagged | Number | Relation | Reversed | Missing | Invented | Errors caught | Missed | False alarms | Failed calls | Median / p90 time | Cost per check |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev | 0/12 | 5/5 | 6/6 | 5/5 | 4/4 | 4/4 | 24/24 | 0/24 | 0/12 | 0 | 0.22 s / 0.58 s | 0.0008 |

Missed errors (0):

None.

False alarms on correct paraphrases (0):

None.

Reasons given across all planted checks: number 7, added 17, changed 22, missing 18.

## 4. Suggested questions

Checked by the evaluation's own rules, separate from the app's: respectful form (no informal second person), about a detail she gave (a content word shared with what she said), and length (3 to 8 words). A missing question counts as a failure. These rules are rough; the Telugu needs a fluent reviewer (sheet.html).

| Split | Question given | Respectful | About her detail | Length ok | All three | Median words |
|---|---|---|---|---|---|---|
| dev | 12/12 | 12/12 | 10/12 | 12/12 | 10/12 | 5.5 |

Candidates written by the model: 41. Reasons the app rejected candidates: assumes 10, assumes_outcome 7, disrespectful 6, answered 3, length 3, generic 3, gloss 1.

Questions failing a rule (2):

- **u06** no shared detail. "అమ్మమ్మ, మీకు 16 ఏళ్ళు ఉన్నప్పుడు ఎక్కడ ఉండేవారు?" (Where did you live when you were 16?) She said "పెళ్ళప్పుడు నాకు పదహారేళ్ళు, మీ తాతయ్యకి ఇరవై రెండు.".
- **u10** no shared detail. "అమ్మమ్మ, దాని గురించి ఇంకా చెప్తారా?" (Ammamma, will you tell me more about that?) She said "మా చెల్లెలు సుశీల పట్నంలో టీచర్‌గా పనిచేసింది.".

## 5. Delay

Processing time inside the pipeline, from receiving the clip to the answer. It excludes the upload and the time from her last word, which the live test measures.

Total: median 2.23 s, p90 2.73 s, within 4 s 12/12, within 2.5 s 8/12. Median by stage: speech 0.34 s, language 0.97 s, checks 0.46 s.

## 6. Cost (credits)

| Part | Credits |
|---|---|
| Pipeline: chat_sarvam-105b-conversations | 0.3128 |
| Pipeline: prism | 0.1179 |
| Pipeline: stt_rest | 0.4737 |
| Pipeline: transliterate | 0.0680 |
| Planted checks: prism | 0.0271 |
| Test audio (Bulbul, not part of the product) | 0.0000 |
| **Total** | **0.9994** |

Pipeline cost per utterance: 0.0810 credits.

