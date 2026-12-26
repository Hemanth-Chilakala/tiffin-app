# Tiffin

**Every call home starts with "Tinnava?" Too many end there.**

"Tinnava?" is Telugu for "Have you eaten?" It is how many of our grandparents say they are thinking of us. Then the
call goes quiet. They speak Telugu, we half understand it, and nobody knows what to say next.

Tiffin helps you keep that conversation going. **It does not talk for you. It helps you talk.** An interpreter could speak
in your place, but a grandparent rang to hear *you*. So the last word on every screen is yours to say.

### [Call Ammamma now](https://tiffin-516836776248.asia-south1.run.app/call)

No sign-up, no Telugu keyboard, nobody to disturb. She is a made-up grandmother, but the call is live: she hears your
Telugu, answers in her own voice, and Tiffin helps you ask her the next question.

![The practice call, from her words to your question](docs/call.png)

## Three gaps, three answers

| The gap between us | What Tiffin does |
| --- | --- |
| I don't fully understand them | Shows what they said in English, and tells you when it is not sure |
| I don't know what to ask | Suggests one question that follows from what they just said |
| I can't say it properly | Writes the Telugu in English letters, reads it out slowly, and lets you practise |

It is for people who grew up hearing Telugu and never learned to read it. So nothing important is ever shown only in
Telugu script.

## Five ways to use it

| | | |
| --- | --- | --- |
| [**Practise a call**](https://tiffin-516836776248.asia-south1.run.app/call) | before the call | Talk to a made-up Ammamma until asking feels easy. |
| [**Get help on a real call**](https://tiffin-516836776248.asia-south1.run.app/listen) | during the call | Put the call on speaker and open Tiffin on a second device. Hold the button while they talk, let go, and get one question to ask back. |
| [**Say your own news**](https://tiffin-516836776248.asia-south1.run.app/say) | any time | Type "I got a new job!" and get Telugu you can say, in English letters, with what it really says underneath. |
| [**Ask for a story**](https://tiffin-516836776248.asia-south1.run.app/start) | between calls | They record a voice note from one link, with nothing to install. You hear it in their own voice, line by line with the meaning, and get up to two questions for the next call. |
| [**Read their handwriting**](https://tiffin-516836776248.asia-south1.run.app/letter) | when you find an old page | Photograph a recipe or letter. Tiffin reads it line by line, marks the words it is unsure of, and gives you something to ask about it. |

**One story can reach the whole family.** If the elder says yes, their voice note can be shared with relatives who read
Hindi, Marathi, Kannada, Tamil, Malayalam, Bengali, Gujarati, Punjabi, Odia or English. They hear the same voice, read it
in their own language, and get a Telugu question for a call of their own.
[Open a sample in ten languages](https://tiffin-516836776248.asia-south1.run.app/family/sample).

**And then the next call.** Every path ends at their phone number, with one line ready to say. One tap gives you a
calendar reminder for every Sunday, with that line in the notes.

## What happens when you let go of the button

```mermaid
flowchart LR
  A["Her words<br/>(a few seconds)"] --> B["Saaras v4<br/>speech to text"]
  B --> C["Sarvam 105B<br/>meaning in English"]
  B --> D["Sarvam 105B<br/>three possible questions"]
  C --> E["Code + Prism<br/>is the meaning right?"]
  D --> F["Code + Prism<br/>is the question right?"]
  E --> G["Meaning, or<br/>'listen again'"]
  F --> H["One question,<br/>in English letters"]
  H --> I["Bulbul v4 Flash<br/>says it slowly"]
```

The models write. **Code and Prism decide what you see.** A wrong question to a grandparent is worse than no
question, so every question the model suggests is checked for these first:

- **Respect.** Only the respectful forms used with elders. Anything informal is thrown away.
- **Her own words.** The detail it asks about must be in what she said, not in what the model imagined.
- **Nothing assumed.** "How did he get out of the well?" is blocked if she only said that he fell in.
- **Not already answered**, and not already asked in this call.
- **Loss.** If they mention that someone has died, questions about why, when or how are blocked.
- **Real Telugu.** Broken grammar is blocked, and the English must ask the same thing as the Telugu.

If none of the three survive, the model gets one more try with the reasons. If that fails too, Tiffin offers a simple
question written by hand, such as "What else do you remember?". Bad news gets a caring line, also written by hand. These checks catch a lot, but not everything.

The meaning is checked in the same way. Numbers and names are compared by code, then Prism is asked separately
whether anything was added, changed or missed. When it is not sure, Tiffin says so, and
during a call the question it gives you is "Ammamma, will you say that once more?"

## Sarvam models used

| Model | Where |
| --- | --- |
| **Saaras v4** | Hears elders, learners and the practice call. Batch jobs with word times for voice notes. |
| **Sarvam 105B** | Ammamma's replies, the English meaning, the questions, your own news in Telugu, tidying a handwritten page, and stories in nine more languages. |
| **Sarvam Prism** | Checks meanings, questions and translations, and decides whether your practice attempt asked the right thing. |
| **Bulbul v4 Flash** | Ammamma's voice, and the slow reading of each question. |
| **Document AI** | Reads the handwriting. A page is read twice, unless the second reading is too slow, and words where the two differ are marked. |
| **Mayura** | Second translator, for your own news or a story line that failed its check. |
| **Transliteration** | Backup reading in English letters when the main one fails its check. |

All calls go through one place: [`src/lib/server/sarvam`](src/lib/server/sarvam). Every paid call reserves its
estimated worst-case price first, and is refused once the limit is reached.

## Does it work?

Measured on 25 December, on 12 short Telugu sentences, as clean audio and again through a simulated
phone call heard on speaker.

| | Clean | Phone, quiet room | Phone, noisy room |
| --- | --- | --- | --- |
| Facts kept in the English meaning | 44 of 45 | 45 of 45 | 45 of 45 |
| Numbers heard correctly | 7 of 7 | 7 of 7 | 7 of 7 |
| Sentences where a word was misheard | 1 of 12 | 1 of 12 | 2 of 12 |
| Questions that were respectful, short and about her words | 12 of 12 | 10 of 12 | 12 of 12 |

We also planted 24 mistakes in translations. The check caught all 24, and flagged none of the 12 correct ones.

On 26 December we tested the newer parts on inputs we made up:

| | |
| --- | --- |
| Your news in Telugu: facts kept, over 16 messages | 40 of 40 |
| Mistakes we planted in that Telugu, caught by the check | 27 of 28, with none of the 12 correct ones flagged |
| Words read correctly from five printed pages, blurred and tilted | 167 of 186, and 6 of the 179 words shown were wrong without a warning mark |

Bad news needs care instead of curiosity, so Tiffin also checks what a line is about: a death, an illness, a money worry.
On 42 lines we wrote and kept aside while building it, it chose the right kind of answer for 40. We have since added a rule for each of the two misses.

The pages in the table use a handwriting-style font. Real handwriting is harder.

**What these numbers are not.** The voice is synthetic, the set is small, and we tuned Tiffin on these sentences. No
real grandparent has been recorded or tested yet, and a real, older voice will be harder. The method, the raw results
and every failure are in [`eval/`](eval/README.md), and you can [try to fool the check yourself](https://tiffin-516836776248.asia-south1.run.app/checks).

## Privacy

- **They know, and they decide.** On a real call nothing is heard unless you hold the button, and Tiffin asks you to tell
  them first. A voice note is processed only after its owner presses send (or you confirm that they agreed), and sharing
  it with relatives needs a separate yes. Anyone with the family link can listen until you turn it off.
- **What Tiffin keeps.** Voice notes, with their words and questions, until you delete them. Not live clips, practice calls,
  typed news or page photos. Your browser may remember a name, a number, your language and your private links.
- **What leaves Tiffin.** Audio, typed messages and page photos go to Sarvam, which may keep them for some time. The pages say
  so. Deleting a story cannot remove those copies, or ones that someone saved.
- **No copied voices.** The practice Ammamma and the slow readings are synthetic, and no real person's voice is imitated.

## What it cannot do yet

- The person who tells the story speaks Telugu, and so do the calls. Other languages are only for reading a shared story.
- Difficult handwriting is still misread. Marked words are guesses, and an unmarked word can be wrong too.
- Translations into the nine other languages have not been checked by native speakers.
- It has not been tested with real elders, or on many different phones.
- It can still mishear. That is why their own voice is always the thing to trust.

## Run it yourself

You need Node 24 and a Sarvam API key.

```sh
npm ci
cp .env.example .env     # add your key; everything else can stay as it is
npm run dev              # http://localhost:3000, data stays in .data/ on your machine
npm test                 # no key needed
```

Next.js on Cloud Run, with Firestore, Cloud Storage and Cloud Tasks for voice notes. Setup is in [`infra/`](infra/README.md).

---

Built for the Sarvam Year-End Hackathon, 25 to 29 December 2026, in the Call Family More track.
