/** How every practice call begins. Her line is recorded ahead of time; everything after it is live. */
export const CALL_OPENING = {
  her: { te: "హలో కన్నా! తిన్నావా?", roman: "Hello kannaa! Tinnava?", en: "Hello, dear! Have you eaten?", audioUrl: "/demo/call-hello.mp3" },
  suggestion: {
    te: "తిన్నాను, అమ్మమ్మా. మీరు ఏం వండారు?",
    roman: "Tinnaanu, Ammamma. Meeru em vandaaru?",
    en: "I have, Ammamma. What did you cook?",
    ticket: "",
  },
  /** For the rare line that leaves nothing better to ask. */
  more: { te: "ఇంకా చెప్పండి, అమ్మమ్మా.", roman: "Inkaa cheppandi, Ammamma.", en: "Tell me more, Ammamma.", ticket: "" },
} as const;
