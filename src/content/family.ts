import type { FamilyLanguage } from "@/lib/contracts";

type Words = {
  /** The language in its own letters. */
  name: string;
  play: string;
  pause: string;
  goOn: string;
  loading: string;
  /** Shown while the story is put into this language. */
  opening: string;
  lines: string;
  tapLine: string;
  doubt: string;
  /** In place of a line that has no reading in this language. */
  justListen: string;
  ask: string;
  askMore: string;
};

/** The few words a relative needs, in the language they read. Everything else on the page is the story. */
export const FAMILY_WORDS: Record<FamilyLanguage, Words> = {
  "en-IN": {
    name: "English", play: "Play the story", pause: "Pause", goOn: "Go on", loading: "Loading the voice", opening: "Opening the story",
    lines: "The story, line by line", tapLine: "Tap a line to hear it in their own voice.", doubt: "These words may be wrong. Trust the voice.",
    justListen: "Just listen to this part.",
    ask: "Ask this on your next call", askMore: "It is Telugu, written in letters you can read.",
  },
  "hi-IN": {
    name: "हिन्दी", play: "कहानी सुनें", pause: "रोकें", goOn: "आगे सुनें", loading: "आवाज़ आ रही है", opening: "कहानी खुल रही है",
    lines: "पूरी कहानी", tapLine: "किसी भी पंक्ति को छूकर उन्हीं की आवाज़ में सुनें।", doubt: "ये शब्द ग़लत हो सकते हैं। आवाज़ पर भरोसा करें।",
    justListen: "यह हिस्सा बस सुनिए।",
    ask: "अगली बार फ़ोन पर यह पूछें", askMore: "यह तेलुगु है, हिन्दी अक्षरों में।",
  },
  "ta-IN": {
    name: "தமிழ்", play: "கதையைக் கேளுங்கள்", pause: "நிறுத்து", goOn: "தொடரவும்", loading: "குரல் வருகிறது", opening: "கதை திறக்கிறது",
    lines: "முழுக் கதை", tapLine: "ஒரு வரியைத் தொட்டால் அவர்கள் குரலிலேயே கேட்கலாம்.", doubt: "இந்த வார்த்தைகள் தவறாக இருக்கலாம். குரலை நம்புங்கள்.",
    justListen: "இந்தப் பகுதியைக் கேளுங்கள்.",
    ask: "அடுத்த முறை பேசும்போது இதைக் கேளுங்கள்", askMore: "இது தெலுங்கு, நீங்கள் படிக்கக்கூடிய எழுத்துகளில்.",
  },
  "kn-IN": {
    name: "ಕನ್ನಡ", play: "ಕಥೆ ಕೇಳಿ", pause: "ನಿಲ್ಲಿಸಿ", goOn: "ಮುಂದುವರಿಸಿ", loading: "ಧ್ವನಿ ಬರುತ್ತಿದೆ", opening: "ಕಥೆ ತೆರೆಯುತ್ತಿದೆ",
    lines: "ಪೂರ್ತಿ ಕಥೆ", tapLine: "ಒಂದು ಸಾಲನ್ನು ಒತ್ತಿ, ಅವರದೇ ಧ್ವನಿಯಲ್ಲಿ ಕೇಳಿ.", doubt: "ಈ ಪದಗಳು ತಪ್ಪಿರಬಹುದು. ಧ್ವನಿಯನ್ನು ನಂಬಿ.",
    justListen: "ಈ ಭಾಗವನ್ನು ಕೇಳಿ.",
    ask: "ಮುಂದಿನ ಸಲ ಫೋನ್ ಮಾಡಿದಾಗ ಇದನ್ನು ಕೇಳಿ", askMore: "ಇದು ತೆಲುಗು, ಕನ್ನಡ ಅಕ್ಷರಗಳಲ್ಲಿ.",
  },
  "ml-IN": {
    name: "മലയാളം", play: "കഥ കേൾക്കൂ", pause: "നിർത്തൂ", goOn: "തുടരൂ", loading: "ശബ്ദം വരുന്നു", opening: "കഥ തുറക്കുന്നു",
    lines: "മുഴുവൻ കഥ", tapLine: "ഒരു വരിയിൽ തൊട്ടാൽ അവരുടെ ശബ്ദത്തിൽ തന്നെ കേൾക്കാം.", doubt: "ഈ വാക്കുകൾ തെറ്റായിരിക്കാം. ശബ്ദത്തെ വിശ്വസിക്കൂ.",
    justListen: "ഈ ഭാഗം കേട്ടാൽ മതി.",
    ask: "അടുത്ത തവണ വിളിക്കുമ്പോൾ ഇത് ചോദിക്കൂ", askMore: "ഇത് തെലുങ്കാണ്, നിങ്ങൾക്ക് വായിക്കാവുന്ന അക്ഷരങ്ങളിൽ.",
  },
  "mr-IN": {
    name: "मराठी", play: "गोष्ट ऐका", pause: "थांबवा", goOn: "पुढे ऐका", loading: "आवाज येत आहे", opening: "गोष्ट उघडत आहे",
    lines: "पूर्ण गोष्ट", tapLine: "एखाद्या ओळीला स्पर्श करा आणि त्यांच्याच आवाजात ऐका.", doubt: "हे शब्द चुकीचे असू शकतात. आवाजावर विश्वास ठेवा.",
    justListen: "हा भाग फक्त ऐका.",
    ask: "पुढच्या वेळी फोनवर हे विचारा", askMore: "हे तेलुगू आहे, मराठी अक्षरांत.",
  },
  "bn-IN": {
    name: "বাংলা", play: "গল্পটা শুনুন", pause: "থামান", goOn: "আবার চালান", loading: "গলা আসছে", opening: "গল্পটা খুলছে",
    lines: "পুরো গল্প", tapLine: "যে কোনো লাইনে ছুঁলে তাঁর নিজের গলায় শুনতে পাবেন।", doubt: "এই কথাগুলো ভুল হতে পারে। গলার উপর ভরসা রাখুন।",
    justListen: "এই অংশটা শুধু শুনুন।",
    ask: "পরের বার ফোনে এটা জিজ্ঞেস করুন", askMore: "এটা তেলুগু, আপনার পড়তে পারা অক্ষরে।",
  },
  "gu-IN": {
    name: "ગુજરાતી", play: "વાર્તા સાંભળો", pause: "રોકો", goOn: "આગળ સાંભળો", loading: "અવાજ આવી રહ્યો છે", opening: "વાર્તા ખુલી રહી છે",
    lines: "આખી વાર્તા", tapLine: "કોઈ પણ લીટીને અડીને એમના જ અવાજમાં સાંભળો.", doubt: "આ શબ્દો ખોટા હોઈ શકે. અવાજ પર ભરોસો રાખો.",
    justListen: "આ ભાગ બસ સાંભળો.",
    ask: "હવે ફોન કરો ત્યારે આ પૂછો", askMore: "આ તેલુગુ છે, તમે વાંચી શકો એવા અક્ષરોમાં.",
  },
  "pa-IN": {
    name: "ਪੰਜਾਬੀ", play: "ਕਹਾਣੀ ਸੁਣੋ", pause: "ਰੋਕੋ", goOn: "ਅੱਗੇ ਸੁਣੋ", loading: "ਆਵਾਜ਼ ਆ ਰਹੀ ਹੈ", opening: "ਕਹਾਣੀ ਖੁੱਲ੍ਹ ਰਹੀ ਹੈ",
    lines: "ਪੂਰੀ ਕਹਾਣੀ", tapLine: "ਕਿਸੇ ਵੀ ਸਤਰ ਨੂੰ ਛੂਹ ਕੇ ਉਨ੍ਹਾਂ ਦੀ ਆਪਣੀ ਆਵਾਜ਼ ਵਿੱਚ ਸੁਣੋ।", doubt: "ਇਹ ਸ਼ਬਦ ਗ਼ਲਤ ਹੋ ਸਕਦੇ ਹਨ। ਆਵਾਜ਼ 'ਤੇ ਭਰੋਸਾ ਕਰੋ।",
    justListen: "ਇਹ ਹਿੱਸਾ ਬੱਸ ਸੁਣੋ।",
    ask: "ਅਗਲੀ ਵਾਰ ਫ਼ੋਨ 'ਤੇ ਇਹ ਪੁੱਛੋ", askMore: "ਇਹ ਤੇਲਗੂ ਹੈ, ਤੁਹਾਡੇ ਪੜ੍ਹਨ ਵਾਲੇ ਅੱਖਰਾਂ ਵਿੱਚ।",
  },
  "od-IN": {
    name: "ଓଡ଼ିଆ", play: "କାହାଣୀ ଶୁଣନ୍ତୁ", pause: "ରଖନ୍ତୁ", goOn: "ଆଗକୁ ଶୁଣନ୍ତୁ", loading: "ସ୍ୱର ଆସୁଛି", opening: "କାହାଣୀ ଖୋଲୁଛି",
    lines: "ପୂରା କାହାଣୀ", tapLine: "ଯେକୌଣସି ଧାଡ଼ିକୁ ଛୁଇଁ ତାଙ୍କ ନିଜ ସ୍ୱରରେ ଶୁଣନ୍ତୁ।", doubt: "ଏହି ଶବ୍ଦଗୁଡ଼ିକ ଭୁଲ ହୋଇପାରେ। ସ୍ୱରକୁ ବିଶ୍ୱାସ କରନ୍ତୁ।",
    justListen: "ଏହି ଅଂଶଟି କେବଳ ଶୁଣନ୍ତୁ।",
    ask: "ପରବର୍ତ୍ତୀ ଥର ଫୋନରେ ଏହା ପଚାରନ୍ତୁ", askMore: "ଏହା ତେଲୁଗୁ, ଆପଣ ପଢ଼ିପାରୁଥିବା ଅକ୍ଷରରେ।",
  },
};

export const FAMILY_LANGUAGES = Object.keys(FAMILY_WORDS) as FamilyLanguage[];
