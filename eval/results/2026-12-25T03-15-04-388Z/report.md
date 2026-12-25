# Tiffin evaluation, 2026-12-25 03:15 UTC

> **Synthetic data.** The utterances were written for this evaluation and spoken by Bulbul v4 Flash, not by a real grandmother. A real, older voice on a phone speaker will be harder. These numbers are replaced once the real recording arrives (26 December).
>
> **One company on every side.** Sarvam's Bulbul spoke the audio, Sarvam's Saaras transcribed it, Sarvam 105B translated it and wrote the questions, and Sarvam Prism ran the checks. Agreement between them is not independent evidence.

Items: 12 utterances, 36 planted translations. The 6 unseen items were not run; they are scored only in the final run.

Models: speech `saaras:v4`, language `sarvam-105b-conversations`, checks `sarvam-prism`, test voice `bulbul:v4-flash mounika_te_narration`.

## 1. Speech recognition

"Wrong" means a number was lost or a word she said is missing from the transcript (matched on its first letters, so joined words and changed endings pass). Character error rate is raw and also counts digits written for number words. "Caught" means the pipeline still sent the listener to her voice ("listen").

| Split | Exact | Median CER | Numbers kept | Wrong | Caught | Missed | Flagged though heard right | Median / p90 time |
|---|---|---|---|---|---|---|---|---|
| dev | 6/12 | 2.6% | 7/7 | 1/12 | 0/1 | 1/1 | 0/11 | 0.24 s / 0.34 s |

The support check compares the transcript with its translation. It cannot see a speech recognition error, so catching one is luck, not design.

Wrong transcriptions (1):

- **u09** (dev) CER 5.1%, missed నాన్నమ్మ. Said "మా నాన్నమ్మ చేసిన పులిహోర రుచి ఇంకా గుర్తుంది.", heard "మా నానమ్మ చేసిన పులిహోర రుచి ఇంకా గుర్తుంది.". Support: ok.

## 2. Translation

Translated from what was heard, so speech recognition errors carry through. A fact is kept if the English contains one of its listed words; this is a rough proxy, and the reviewer's sheet decides.

| Split | Facts kept | All facts kept | Missing a fact | Caught | Missed | Flagged though complete | Median / p90 time |
|---|---|---|---|---|---|---|---|
| dev | 45/45 | 12/12 | 0/12 | 0/0 | 0/0 | 0/11 | 0.45 s / 0.50 s |

The language step also writes the candidate questions in the same request, so its time and cost cover both.

Translations missing a listed fact (0):

None.

## 3. Support check on planted translations

Each planted English translation is checked against the original Telugu (not the transcript). Errors should be flagged; correct paraphrases should pass.

| Split | Paraphrase flagged | Number | Relation | Reversed | Missing | Invented | Errors caught | Missed | False alarms | Failed calls | Median / p90 time | Cost per check |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev | 4/12 | 5/5 | 6/6 | 5/5 | 4/4 | 4/4 | 24/24 | 0/24 | 4/12 | 0 | 0.16 s / 0.68 s | 0.0007 |

Missed errors (0):

None.

False alarms on correct paraphrases (4):

- **u01** flagged number: "Our village had just one school, and it only went up to class five." (Telugu: మా ఊర్లో ఒకటే బడి ఉండేది, అది కూడా ఐదో తరగతి వరకే.)
- **u03** flagged number: "Every day my mother woke at four and brought water." (Telugu: మా అమ్మ రోజూ నాలుగింటికే లేచి నీళ్ళు తెచ్చేది.)
- **u04** flagged number: "My older brother was in the army for fifteen years." (Telugu: మా అన్నయ్య సైన్యంలో పదిహేనేళ్ళు పనిచేశాడు.)
- **u06** flagged number: "When we married I was sixteen and your grandfather was twenty-two." (Telugu: పెళ్ళప్పుడు నాకు పదహారేళ్ళు, మీ తాతయ్యకి ఇరవై రెండు.)

Reasons given across all planted checks: number 12, added 18, changed 24, missing 20.

## 4. Suggested questions

Checked by the evaluation's own rules, separate from the app's: respectful form (no informal second person), about a detail she gave (a content word shared with what she said), and length (3 to 8 words). A missing question counts as a failure. These rules are rough; the Telugu needs a fluent reviewer (sheet.html).

| Split | Question given | Respectful | About her detail | Length ok | All three | Median words |
|---|---|---|---|---|---|---|
| dev | 10/12 | 10/12 | 9/12 | 10/12 | 9/12 | 5 |

Candidates written by the model: 36. Reasons the app rejected candidates: generic 13, gloss 3, wrong_fact 2, assumes 2.

Questions failing a rule (3):

- **u02** no question. She said "మీ తాతయ్యని నేను మొదటిసారి పెళ్ళిలోనే చూశాను.".
- **u06** no question. She said "పెళ్ళప్పుడు నాకు పదహారేళ్ళు, మీ తాతయ్యకి ఇరవై రెండు.".
- **u09** no shared detail. "అమ్మమ్మ, అది ఎప్పుడు చేశారు?" (When did you make it, Ammamma?) She said "మా నాన్నమ్మ చేసిన పులిహోర రుచి ఇంకా గుర్తుంది.".

## 5. Delay

Processing time inside the pipeline, from receiving the clip to the answer. It excludes the upload and the time from her last word, which the live test measures.

Total: median 1.47 s, p90 2.11 s, within 4 s 12/12, within 2.5 s 12/12. Median by stage: speech 0.24 s, language 0.45 s, checks 0.74 s.

## 6. Cost (credits)

| Part | Credits |
|---|---|
| Pipeline: chat_sarvam-105b-conversations | 0.1282 |
| Pipeline: prism | 0.0515 |
| Pipeline: stt_rest | 0.4737 |
| Pipeline: transliterate | 0.8420 |
| Planted checks: prism | 0.0270 |
| Test audio (Bulbul, not part of the product) | 1.1700 |
| **Total** | **2.6924** |

Pipeline cost per utterance: 0.1246 credits.

