# Tiffin

**Every call home starts with "Tinnava?" Too many end there.**

"Tinnava?" is Telugu for "Have you eaten?" It is how many of our grandparents say they are thinking of us. Then the
call goes quiet. They speak Telugu, we half understand it, and nobody knows what to say next.

**Talk today in your language. Tomorrow, a little more in theirs.** With Tiffin you speak English and they hear you in
Telugu, in your own voice. They speak Telugu and you hear them in English, in theirs. A stranger's voice reading out a
translation is not a call home. After they reply in Telugu, Tiffin can suggest one question to ask back in Telugu, yourself.
When you do, they hear you, not a copy.

### [Hear yourself speak Telugu](https://tiffin-516836776248.asia-south1.run.app/talk)

Press "Try it alone". Read one line aloud, say something in English, and hear yourself say it in Telugu. A made-up
Ammamma answers. No sign-up, and nobody else is needed.

**[Watch the demo video](https://drive.google.com/file/d/12J0jYNi4ZrN1zoBEtLXkLC7Sf-VHvcvU/view?usp=sharing)** (72 seconds)

Or [practise with her in Telugu](https://tiffin-516836776248.asia-south1.run.app/call): the call is live, and Tiffin helps you ask her the next question.

![The practice call, from her words to your question](docs/call.png)

## Talk together

1. **You make a talk** and send one WhatsApp link. It opens in Telugu on their phone. No app, no account.
2. **Each of you reads one line aloud.** It is the yes to copying your voice, and the voice sample, in one. It ends with two
   words that change every time, so a recording made earlier does not fit.
3. **Hold the lid, talk, let go.** The other phone speaks a few seconds later, in the other language and in your voice.
   The words are on the screen, and their own Telugu is one tap away.
4. **End it, and Tiffin deletes its copies**: samples, recordings and words. If nobody ends it, that happens after two hours.
   Sarvam, which does the speech work, may keep what it was sent for some time.

Tiffin tries hard not to guess in someone's voice. Every line is translated and checked by code and Prism. Before a copied
voice plays, Tiffin *listens back* and compares it with the translation. If the checks fail, the speaker is asked to say it
again. If only her copied voice comes out wrong, you hear her own Telugu and read the English. A mistake can still get
through, so the words are always on both screens.
Only the first browser to join can use the invitation, so send it privately to the person you want to talk to.

## Three gaps, three answers

| The gap between us | What Tiffin does |
| --- | --- |
| I don't fully understand them | Shows what they said in English, and tells you when it is not sure |
| I don't know what to ask | Suggests one question that follows from what they just said |
| I can't say it properly | Writes the Telugu in English letters, reads it out slowly, and lets you practise |

It is for people who grew up hearing Telugu and never learned to read it. So nothing important is ever shown only in
Telugu script.

## Six ways to use it

| | | |
| --- | --- | --- |
| [**Talk together**](https://tiffin-516836776248.asia-south1.run.app/talk) | instead of a call that goes quiet | Each of you talks in your own language and is heard in the other, in your own voice. |
| [**Practise a call**](https://tiffin-516836776248.asia-south1.run.app/call) | before the call | Talk to a made-up Ammamma until asking feels easy. |
| [**Get help on a real call**](https://tiffin-516836776248.asia-south1.run.app/listen) | during the call | Put the call on speaker and open Tiffin on a second device. Hold the button while they talk, let go, and get one question to ask back. |
| [**Say your own news**](https://tiffin-516836776248.asia-south1.run.app/say) | any time | Type "I got a new job!" and get Telugu you can say, in English letters, with what it really says underneath. |
| [**Ask for a story**](https://tiffin-516836776248.asia-south1.run.app/start) | between calls | They record a voice note from one link, with nothing to install. You hear it in their own voice, line by line with the meaning, and get up to two questions for the next call. |
| [**Read their handwriting**](https://tiffin-516836776248.asia-south1.run.app/letter) | when you find an old page | Photograph a recipe or letter. Tiffin reads it line by line, marks the words it is unsure of, and gives you something to ask about it. |

**One story can reach the whole family.** If the elder says yes, their voice note can be shared with relatives who read
Hindi, Marathi, Kannada, Tamil, Malayalam, Bengali, Gujarati, Punjabi, Odia or English. They hear the same voice, read it
in their own language, and get a Telugu question for a call of their own.
[Open a sample in ten languages](https://tiffin-516836776248.asia-south1.run.app/family/sample).

**And then the next call.** After practice, call them with your opening line ready, or save a weekly Sunday reminder
with that line in the notes. After a solo talk, invite them to talk with you.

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
| **Instant Voice Cloning** | Says what you said in the other language, in your voice, when you talk together. |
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

**On 29 December we ran six sentences it had never seen**, kept aside since the first day, as clean audio. The English kept 23 of 24
facts. The one mistake was "six children" for "seven": Tiffin's own check caught it, and it suggested asking her to say that once
more. All 12 planted mistakes were caught, none of the 6 correct ones was flagged, and all six questions were respectful.

On 26 December we tested the newer parts on inputs we made up:

| | |
| --- | --- |
| Your news in Telugu: news keywords matched, over 16 messages | 40 of 40 |
| Mistakes we planted in that Telugu, caught by the check | 27 of 28, with none of the 12 correct ones flagged |
| Words read correctly from five printed pages, blurred and tilted | 167 of 186, and 6 of the 179 words shown were wrong without a warning mark |

Bad news needs care instead of curiosity, so Tiffin also checks what a line is about: a death, an illness, a money worry.
On 42 lines we wrote and kept aside while building it, it chose the right kind of answer for 40. We have since added a rule for each of the two misses.

The pages in the table use a handwriting-style font. Real handwriting is harder.

On 27 December we tested "Talk together" on 26 lines we wrote and kept aside while building it, spoken by synthetic
voices and carried across in a copy of those voices:

| | |
| --- | --- |
| Ready to play | 24 of 26, including three where the speaker's own recording was played. The other 2 were heard correctly but refused, so the speaker is asked to say them again |
| Of those 24, lines with something wrong in the wording | 3, all from English to Telugu. "Guess what" became "What is it, ma" |
| Mistranslations we planted, refused | 13 of 13, with none of 8 correct ones refused |
| Time from letting go to a voice that is ready to play | about 3 seconds, 7 at the slowest, without the time on the network |

We have since added a rule for "What is it, ma". The other two would still get through. Every line, with what was heard
and said, is in the [Talk together report](eval/results/talk-2026-12-27/report.md).

**What these numbers are not.** The voice is synthetic, the set is small, and we tuned Tiffin on these sentences. No
real grandparent has been recorded or tested yet, and a real, older voice will be harder. See the methods and published
results in [`eval/`](eval/README.md), and you can [try to fool the check yourself](https://tiffin-516836776248.asia-south1.run.app/checks).

## Privacy

- **They know, and they decide.** On a real call nothing is heard unless you hold the button, and Tiffin asks you to tell
  them first. A voice note is processed only after its owner presses send (or you confirm that they agreed), and sharing
  it with relatives needs a separate yes. Anyone with the family link can listen until you turn it off.
- **What Tiffin keeps.** Voice notes, with their words and questions, until you delete them. Talks only until they end, or for two hours.
  Not live clips, practice calls, typed news or page photos. Your browser may remember a name, a number, your language and your private links.
- **What leaves Tiffin.** Audio, typed messages and page photos go to Sarvam, which may keep them for some time. The pages say
  so. Deleting a story cannot remove those copies, or ones that someone saved.
- **Copied voices, only with a yes.** Voices are copied in "Talk together" and nowhere else, only after that person has read the
  consent line aloud, and only to say what they said themselves. The sample is sent with each line instead of being saved as a voice
  at Sarvam, and Tiffin deletes it when the talk ends. Ammamma and the slow readings are synthetic voices.

## What it cannot do yet

- The person who tells the story speaks Telugu, and so do the calls. Other languages are only for reading a shared story.
- Difficult handwriting is still misread. Marked words are guesses, and an unmarked word can be wrong too.
- Translations into the nine other languages have not been checked by native speakers.
- It has not been tested with real elders, or on many different phones.
- In "Talk together", a line can reach them with a word that is a little off, so the words are always on both screens, and you can play their own Telugu.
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
