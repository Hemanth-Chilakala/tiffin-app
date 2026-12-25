# Tiffin evaluation, 2026-12-25 00:00 UTC

> **Fixture run.** These responses were written by hand to build the scoring. They are not model output and measure nothing.

> **Synthetic data.** The utterances were written for this evaluation and spoken by Bulbul v4 Flash, not by a real grandmother. A real, older voice on a phone speaker will be harder. These numbers are replaced once the real recording arrives (26 December).
>
> **One company on every side.** Sarvam's Bulbul spoke the audio, Sarvam's Saaras transcribed it, Sarvam 105B translated it and wrote the questions, and Sarvam Prism ran the checks. Agreement between them is not independent evidence.

Items: 3 utterances, 9 planted translations. The 6 unseen items were not run; they are scored only in the final run.

Models: speech `saaras:v4`, language `sarvam-105b-conversations`, checks `sarvam-prism`.

## 1. Speech recognition

"Wrong" means a number was lost or more than 10.0% of characters differ. "Caught" means the pipeline still sent the listener to her voice ("listen").

| Split | Exact | Median CER | Numbers kept | Wrong | Caught | Missed | Flagged though heard right | Median / p90 time |
|---|---|---|---|---|---|---|---|---|
| dev | 1/3 | 5.1% | 1/2 | 1/3 | 1/1 | 0/1 | 0/2 | 0.70 s / 0.72 s |

The support check compares the transcript with its translation. It cannot see a speech recognition error, so catching one is luck, not design.

Wrong transcriptions (1):

- **u03** (dev) CER 12.8%, lost నాలుగింటికే. Said "మా అమ్మ రోజూ నాలుగింటికే లేచి నీళ్ళు తెచ్చేది.", heard "మా అమ్మ రోజూ ఆరింటికే లేచి నీళ్ళు తెచ్చేది.". Support: listen.

## 2. Translation

Translated from what was heard, so speech recognition errors carry through. A fact is kept if the English contains one of its listed words; this is a rough proxy, and the reviewer's sheet decides.

| Split | Facts kept | All facts kept | Missing a fact | Caught | Missed | Flagged though complete | Median / p90 time |
|---|---|---|---|---|---|---|---|
| dev | 10/11 | 2/3 | 1/3 | 1/1 | 0/1 | 0/2 | 1.40 s / 1.50 s |

The language step also writes the candidate questions in the same request, so its time and cost cover both.

Translations missing a listed fact (1):

- **u03** missing four. Reference "My mother used to get up at four every day and fetch water.", Tiffin "My mother used to get up at six every day and fetch water.". Support: listen (number).

## 3. Support check on planted translations

Each planted English translation is checked against the original Telugu (not the transcript). Errors should be flagged; correct paraphrases should pass.

| Split | Paraphrase flagged | Number | Relation | Reversed | Missing | Invented | Errors caught | Missed | False alarms | Failed calls | Median / p90 time | Cost per check |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dev | 1/3 | 2/2 | 1/1 | 0/0 | 0/1 | 1/1 | 4/5 | 1/5 | 1/3 | 1 | 0.93 s / 1.00 s | 0.0010 |

Missed errors (1):

- **u01** missing: "There was only one school in our village." (Telugu: మా ఊర్లో ఒకటే బడి ఉండేది, అది కూడా ఐదో తరగతి వరకే.)

False alarms on correct paraphrases (1):

- **u02** flagged added: "The first time I ever saw your grandfather was at our wedding." (Telugu: మీ తాతయ్యని నేను మొదటిసారి పెళ్ళిలోనే చూశాను.)

Failed calls (1), not counted as passes or failures:

- **u02** reversed: SarvamError: Sarvam answered 503

Reasons given across all planted checks: number 1, changed 3, added 2.

## 4. Suggested questions

Checked by the evaluation's own rules, separate from the app's: respectful form (no informal second person), about a detail she gave (a content word shared with what she said), and length (3 to 8 words). A missing question counts as a failure. These rules are rough; the Telugu needs a fluent reviewer (sheet.html).

| Split | Question given | Respectful | About her detail | Length ok | All three | Median words |
|---|---|---|---|---|---|---|
| dev | 2/3 | 2/3 | 2/3 | 2/3 | 2/3 | 4.5 |

Candidates written by the model: 4. Reasons the app rejected candidates: informal 1, not_a_question 1, praise 1, not_anchored 1.

Questions failing a rule (1):

- **u02** no question. She said "మీ తాతయ్యని నేను మొదటిసారి పెళ్ళిలోనే చూశాను.".

## 5. Delay

Processing time inside the pipeline, from receiving the clip to the answer. It excludes the upload and the time from her last word, which the live test measures.

Total: median 3.05 s, p90 4.22 s, within 4 s 2/3, within 2.5 s 0/3. Median by stage: speech 0.70 s, language 1.40 s, checks 0.90 s.

## 6. Cost (credits)

| Part | Credits |
|---|---|
| Pipeline: chat_sarvam-105b-conversations | 0.0600 |
| Pipeline: prism | 0.0100 |
| Pipeline: stt_rest | 0.1020 |
| Pipeline: transliterate | 0.1200 |
| Planted checks: prism | 0.0094 |
| Test audio (Bulbul, not part of the product) | 0.1000 |
| **Total** | **0.4014** |

Pipeline cost per utterance: 0.0973 credits.

