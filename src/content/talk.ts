import type { Doing, Trouble } from "@/components/talk/phone";
import type { TalkTurn } from "@/lib/contracts";

type Reason = NonNullable<TalkTurn["reason"]>;

/** First things to say to the made-up Ammamma, for someone who does not know where to begin. */
export const STARTERS = ["I just got home from work. What did you cook today?", "It has been raining here all day. How is it there?", "I tried to cook like you yesterday. It did not come out like yours."] as const;

export const YOUNG = {
  trouble: {
    denied: "The microphone is blocked for this page. Allow it in your browser's settings, then try again.",
    no_mic: "The microphone could not start. Another app may be using it.",
    too_short: "That was very short. Keep holding the lid while you talk.",
    no_speech: "Nothing was heard. Hold the phone a little closer.",
    line_not_heard: "Tiffin did not hear the whole line. Read it once more, with the two words at the end.",
    not_clear: "The recording was too faint or too noisy to copy. Try a quieter spot, closer to the phone.",
    offline: "The internet dropped. Tiffin keeps trying.",
    busy: "Tiffin is busy right now. Try again in a moment.",
    budget: "Live talks are resting for now.",
    failed: "That did not go through. Please try again.",
  } satisfies Record<Trouble, string>,
  again: {
    not_heard: "Tiffin could not make out the words. Try again, a little closer to the phone.",
    not_sure: "Tiffin was not sure the Telugu said the same thing, so it said nothing. Try shorter or plainer words.",
    unkind: "Tiffin does not pass on words meant to hurt.",
    failed: "Something went wrong on the way. Please say it again.",
  } satisfies Record<Reason, string>,
};

/** The elder's phone. Every line needs a check by a fluent speaker. */
export const ELDER = {
  loading: "ఒక్క క్షణం",
  invite: (young: string) => `${young} మీతో మాట్లాడాలనుకుంటున్నారు.`,
  begin: "మాట్లాడదాం",
  used: "ఈ లింక్ ఇప్పటికే వాడారు. పంపినవాళ్లని కొత్త లింక్ అడగండి.",
  closed: "ఈ లింక్ ఇప్పుడు పని చేయడం లేదు. పంపినవాళ్లని కొత్త లింక్ అడగండి.",
  broken: "లింక్ సరిగ్గా రాలేదు. మళ్లీ పంపమని అడగండి.",
  offline: "ఇప్పుడు కలవడం కుదరలేదు. కాసేపయ్యాక మళ్లీ నొక్కండి.",
  how: "మీరు తెలుగులోనే మాట్లాడండి. మీ మాటలు ఇంగ్లీషులో, మీ గొంతులాగే వినిపిస్తాయి.",
  before: "మీ రికార్డింగులు సర్వం (Sarvam) అనే కంపెనీకి వెళ్తాయి. వాళ్లు కొంతకాలం ఉంచుకోవచ్చు. ఇష్టం లేకపోతే ఈ పేజీ మూసేయండి.",
  readFirst: "ముందు ఇది పైకి చదవండి",
  hearFirst: "ముందు వినండి",
  read: "చదవడం మొదలెట్టండి",
  stop: "అయిపోయింది",
  notice: [
    "మీరు ఇది చదివితే, ఈసారి మాట్లాడటానికి మాత్రమే మీ గొంతును కాపీ చేయొచ్చని ఒప్పుకున్నట్టే. మీ మాటల్ని ఇంగ్లీషులో చెప్పేటప్పుడు ఒక్కోసారి పొరపాటు జరగొచ్చు.",
    "మీ రికార్డింగులు సర్వం (Sarvam) అనే కంపెనీకి వెళ్తాయి. వాళ్లు వాటిని కొంతకాలం ఉంచుకోవచ్చు. మీలో ఎవరైనా ఆపేసినప్పుడు, లేదా రెండు గంటలు కాగానే, టిఫిన్‌లో ఉన్న మీ మాటల్ని, రికార్డింగుల్ని తీసేస్తాం.",
    "మీకు ఇష్టం లేకపోతే చదవక్కర్లేదు. కింద ‘ఆపేయండి’ నొక్కండి. ఏం పర్లేదు.",
  ],
  noticeEn:
    "Reading the line aloud is your yes to copying your voice, for this talk only. The English can contain mistakes. Your recordings go to Sarvam, a speech company, which may keep them for some time. Tiffin removes your words and recordings when either of you ends the talk, or after two hours. If you would rather not, do not read it: press the button below to end the talk.",
  allowMic: "మైక్ వాడొచ్చా అని ఫోన్ అడిగితే, ‘Allow’ నొక్కండి.",
  checking: "వింటున్నాం, ఒక్క క్షణం",
  waiting: (young: string) => `${young} ఇంకా సిద్ధం కాలేదు. కాస్త ఆగండి.`,
  start: "ఏదైనా చెప్పండి",
  hold: "నొక్కి పట్టుకుని మాట్లాడండి",
  listening: "చెప్పండి, వింటున్నాం.",
  letGo: "అయ్యాక వదిలేయండి",
  sending: "మీ మాటలు పంపుతున్నాం.",
  theyTalk: (young: string) => `${young} మాటలు వస్తున్నాయి.`,
  heard: "మీ మాటలు పంపాం.",
  playAgain: "మళ్లీ వినండి",
  play: "వినండి",
  sendAgain: "మళ్లీ పంపండి",
  end: "ఆపేయండి",
  endSure: "ఇక్కడితో ఆపేద్దామా?",
  endYes: "అవును, ఆపేయండి",
  endNo: "ఇంకా మాట్లాడతాను",
  over: "మాటలు ముగిశాయి.",
  overMore: "ఇప్పుడు ఈ పేజీ మూసేయొచ్చు.",
  removed: "మీ మాటల్ని, మీ గొంతు కాపీని టిఫిన్ నుంచి తీసేశాం.",
  left: (s: number) => (s === 1 ? "ఇంకా ఒక్క సెకను" : `ఇంకా ${s} సెకన్లు`),
  again: {
    not_heard: "సరిగ్గా వినిపించలేదు. ఇంకోసారి చెప్పండి.",
    not_sure: "ఇది సరిగ్గా అర్థం కాలేదు. కొంచెం వేరేలా చెప్పండి.",
    unkind: "ఇది చెప్పలేం. వేరేలా చెప్పండి.",
    failed: "అది వెళ్లలేదు. ఇంకోసారి చెప్పండి.",
  } satisfies Record<Reason, string>,
  trouble: {
    denied: "మైక్ వాడటానికి అనుమతి కావాలి. ఎలా ఇవ్వాలో తెలియకపోతే ఎవరినైనా అడగండి.",
    no_mic: "మైక్ పని చేయడం లేదు. మరోసారి ప్రయత్నించండి.",
    too_short: "కాసేపే వినిపించింది. నొక్కి పట్టుకుని ఇంకోసారి చెప్పండి.",
    no_speech: "ఏమీ వినిపించలేదు. ఫోన్ కాస్త దగ్గరగా పెట్టుకోండి.",
    line_not_heard: "మాటలన్నీ వినిపించలేదు. మొత్తం ఇంకోసారి చదవండి.",
    not_clear: "సరిగ్గా వినిపించలేదు. చప్పుడు లేని చోట, ఫోన్ దగ్గరగా పెట్టుకుని చదవండి.",
    offline: "ఇప్పుడు కలవడం కుదరలేదు. మళ్లీ ప్రయత్నిస్తున్నాం.",
    busy: "ఇప్పుడు కుదరడం లేదు. కాసేపాగి మళ్లీ ప్రయత్నించండి.",
    budget: "ప్రస్తుతానికి ఇక్కడ మాట్లాడటం కుదరదు. తర్వాత మళ్లీ ప్రయత్నించండి.",
    failed: "కుదరలేదు. ఇంకోసారి ప్రయత్నించండి.",
  } satisfies Record<Trouble, string>,
};

/** A clip of the line that was too short. Reading is tapped, not held. */
export const SHORT_LINE = {
  en: "That was very short. Read the whole line, then press the lid to stop.",
  te: "కాసేపే వినిపించింది. నెమ్మదిగా మొత్తం చదివి, అయ్యాక ‘అయిపోయింది’ నొక్కండి.",
};

/** While this phone records or sends, nothing else may be pressed. */
export const BUSY: ReadonlySet<Doing> = new Set<Doing>(["recording", "sending", "reading", "checking_voice"]);
