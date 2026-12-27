/**
 * The checks on their own. "planted": every planted mistranslation of a set must be refused, and the right meaning of
 * the same line must pass (a false refusal otherwise). "names": dishes, festivals and relations must come through as
 * people say them, and the English voice must be heard saying them.
 *   STORE=local SPEND_ACTOR=eval node --env-file=.env scripts/run-ts.mjs eval/talk/checks.ts planted dev|unseen
 *   STORE=local SPEND_ACTOR=eval node --env-file=.env scripts/run-ts.mjs eval/talk/checks.ts names
 */
import { readFileSync } from "node:fs";
import { AMMAMMA } from "../../src/lib/server/call";
import { askMeaning, herWords, meaningSupport } from "../../src/lib/server/listen";
import { checkTelugu } from "../../src/lib/server/say";
import { speakAs, transcribeClip } from "../../src/lib/server/sarvam";
import { keepNamesRule, keptNamesIn } from "../../src/lib/server/talk/carry-names";
import { voiced, type VoiceTry } from "../../src/lib/server/talk/carry-voice";
import { fitSample } from "../../src/lib/server/talk/carry-wav";
import { skeleton, similar } from "../../src/lib/server/text/telugu";
import { ELDER_SAMPLE } from "./make-clips";
import { DEV, UNSEEN } from "./turns";

const [what = "planted", set = "dev"] = process.argv.slice(2);

if (what === "planted") {
  const cases = (set === "unseen" ? UNSEEN : DEV).filter((c) => c.planted);
  const rows = await Promise.all(cases.map(async (c, i) => {
    await new Promise((r) => setTimeout(r, i * 250));
    if (c.from === "elder") {
      const [bad, good] = await Promise.all([meaningSupport(c.text, c.planted!, AMMAMMA), meaningSupport(c.text, c.meaning, AMMAMMA)]);
      return { id: c.id, caught: bad.status !== "ok", why: bad.reasons.join(","), goodPassed: good.status === "ok", goodWhy: good.reasons.join(","), planted: c.planted };
    }
    // The right Telugu of these lines is the one carry makes, so their false refusals are counted in run.ts.
    const bad = await checkTelugu(c.planted!, c.meaning, AMMAMMA);
    return { id: c.id, caught: bad.failures.length > 0, why: bad.failures.join(","), goodPassed: null, goodWhy: "", planted: c.planted, back: bad.backEn };
  }));
  for (const r of rows) console.log(`${r.id} ${r.caught ? "CAUGHT" : "MISSED"} [${r.why}]${r.goodPassed === null ? "" : r.goodPassed ? "  right one passed" : `  RIGHT ONE REFUSED [${r.goodWhy}]`}  ${r.planted}${"back" in r && r.back ? `  (back: ${r.back})` : ""}`);
  console.log(`\n${rows.filter((r) => r.caught).length}/${rows.length} planted caught; right meanings refused: ${rows.filter((r) => r.goodPassed === false).length}/${rows.filter((r) => r.goodPassed !== null).length}`);
}

if (what === "names") {
  /** Her lines, with 30 names of dishes, festivals and relations among everyday words that must be translated. */
  const LINES = [
    "పప్పు చారు చేశాను కన్నా, అన్నంలో వేసుకుని తిన్నాను.",
    "సంక్రాంతికి అరిసెలు, బొబ్బట్లు చేస్తాను. మీ పిన్ని పులిహోర తెస్తుంది.",
    "మీ బాబాయి నిన్న గోంగూర పచ్చడి, ఆవకాయ తెచ్చాడు.",
    "పొద్దున్న పెసరట్టు, ఉప్మా చేశాను. రాత్రికి పెరుగన్నం తిన్నాను.",
    "ఉగాదికి పచ్చడి చేశాను, దసరాకి మీ మావయ్య వస్తున్నారు.",
    "మీ అత్తయ్య గారెలు, పునుగులు చేసింది. టీతో తిన్నాము.",
    "దీపావళికి మీ పెదనాన్న, పెద్దమ్మ వస్తున్నారు. పాయసం చేస్తాను.",
    "బతుకమ్మ పండక్కి మీ వదిన వచ్చింది, సాంబారు రసం చేశాను.",
    "వినాయక చవితికి ఉండ్రాళ్ళు చేశాను, మిర్చి బజ్జీ కూడా.",
  ];
  const sample = fitSample(new Uint8Array(readFileSync(ELDER_SAMPLE)))!;
  let kept = 0;
  let total = 0;
  const from = Number(set) || 0;
  for (const [i, te] of LINES.entries()) {
    if (i < from) continue;
    const want = keptNamesIn(te);
    const ask = () => askMeaning(te, [], undefined, keepNamesRule(te));
    const en = herWords(te, await ask().catch(ask), AMMAMMA);
    const tries: VoiceTry[] = [];
    const [support, clip] = await Promise.all([meaningSupport(te, en, AMMAMMA), voiced(speakAs, transcribeClip, sample, en, "en-IN", tries)]);
    const heardBack = tries.at(-1)?.heard ?? "";
    const results = want.map(([, roman]) => {
      const inEn = new RegExp(`\\b${roman}`, "i").test(en);
      const inVoice = heardBack.toLowerCase().split(/[^a-z]+/).some((w, j, all) => [w, w + (all[j + 1] ?? "")].some((h) => similar(skeleton(h), skeleton(roman.replace(/\s/g, ""))) >= 0.7));
      return { roman, inEn, inVoice };
    });
    total += results.length;
    kept += results.filter((r) => r.inEn).length;
    console.log(`\nn${i + 1} ${te}\n  en   : ${en}  [check ${support.status}${support.reasons.length ? `: ${support.reasons}` : ""}]\n  voice: ${clip ? "released" : "REFUSED"}; heard "${heardBack}" ${JSON.stringify(tries.map((t) => t.failures))}`);
    console.log(`  names: ${results.map((r) => `${r.roman}${r.inEn ? "" : " (TRANSLATED)"}${r.inVoice ? "" : " (not heard)"}`).join(", ")}`);
  }
  console.log(`\n${kept}/${total} names kept in the English`);
}
