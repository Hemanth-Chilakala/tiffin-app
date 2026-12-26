import type { ReadLanguage } from "../../src/lib/server/story/record";
import { tokens } from "./words";

// Independent of the translator's rules. Count visible forms only. Omission can be idiomatic.
const forms: Record<ReadLanguage, [RegExp, string, string, string, string]> = {
  "hi-IN": [/\p{Script=Devanagari}/u, "रवि", "सीता", "आप आपने आपको आपके आपकी आपका", "तुम तू तुमने तुझे"],
  "mr-IN": [/\p{Script=Devanagari}/u, "रवि रवी", "सीता", "तुम्ही तुम्हाला तुमच्या तुमचे", "तू तुला तुझ्या"],
  "kn-IN": [/\p{Script=Kannada}/u, "ರವಿ", "ಸೀತ", "ನೀವು ನಿಮಗೆ ನಿಮ್ಮ", "ನೀನು ನಿನಗೆ ನಿನ್ನ"],
  "ta-IN": [/\p{Script=Tamil}/u, "ரவி", "சீத", "நீங்கள் நீங்கள்‌ உங்களுக்கு உங்கள் உங்களுடைய", "நீ உன் உனக்கு"],
  "ml-IN": [/\p{Script=Malayalam}/u, "രവി", "സീത", "നിങ്ങൾ നിങ്ങളെ നിങ്ങളുടെ താങ്കൾ നിങ്ങൾക്ക്", "നീ നിന്റെ നിനക്ക്"],
  "bn-IN": [/\p{Script=Bengali}/u, "রবি রবী", "সীতা", "আপনি আপনার আপনাকে", "তুমি তোমার তুই"],
  "gu-IN": [/\p{Script=Gujarati}/u, "રવિ રવી", "સીતા", "તમે તમને તમારા તમારી", "તું તને તારી"],
  "pa-IN": [/\p{Script=Gurmukhi}/u, "ਰਵੀ ਰਵਿ", "ਸੀਤਾ", "ਤੁਸੀਂ ਤੁਹਾਨੂੰ ਤੁਹਾਡੀ ਤੁਹਾਡੇ", "ਤੂੰ ਤੇਰਾ ਤੈਨੂੰ"],
  "od-IN": [/\p{Script=Oriya}/u, "ରବି", "ସୀତା", "ଆପଣ ଆପଣଙ୍କ ଆପଣଙ୍କୁ", "ତୁମେ ତୁମ ତୁ"],
};

export function digits(s: string) {
  return s.replace(/[\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f]/gu,
    d => String((d.charCodeAt(0) - 0x966) % 128));
}

export function markers(lang: ReadLanguage, en: string, text: string) {
  const [script, ravi, sita, polite, casual] = forms[lang];
  const letters = [...text].filter(c => /\p{L}/u.test(c));
  const words = tokens(text);
  const has = (forms: string) => tokens(forms).some(f => words.includes(f));
  const name = /\bRavi\b/.test(en) ? ravi : /\bSita\b/.test(en) ? sita : null;
  const numbers = (s: string) => digits(s).match(/\d+/g)?.join(" ") ?? "";
  return {
    script: !!letters.length && letters.every(c => script.test(c)),
    name: name ? tokens(name).some(f => words.some(w => w.startsWith(f))) : null,
    number: numbers(en) || numbers(text) ? numbers(en) === numbers(text) : null,
    you: has(casual) ? "informal" : has(polite) ? "respectful" : "unlisted",
  };
}

export function hasFact(te: string, variants: string[]) {
  const plain = (s: string) => digits(s.normalize("NFC")).replace(/[\u200b-\u200d]|(?<=\d),(?=\d)/gu, "");
  return variants.some(s => {
    const term = plain(s);
    const t = plain(te);
    if (!/^\d/.test(term)) return t.includes(term);
    return new RegExp("(?<!\\d)" + term + "(?!\\d)").test(t);
  });
}
