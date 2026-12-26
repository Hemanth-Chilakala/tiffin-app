/**
 * "I miss you" is said the other way round in Telugu: మీరు గుర్తొస్తున్నారు, "you come to my mind". The model sometimes
 * keeps English's order, మిమ్మల్ని గుర్తొస్తున్నారు, which is broken. Seen in testing (26 Dec), in a line people use often.
 */
export function missYouRight(te: string): string {
  const more = "((?:\\s+(?:కూడా|చాలా|బాగా|ఎంతో))*)";
  const verb = "\\s+(గుర్తొ|గుర్తుకొ|గుర్తుకు\\s?వ)స్త(?:ున్నాను|ున్నారు|ున్నావు|ోంది)";
  return te
    .replace(new RegExp(`మిమ్మల్ని${more}${verb}`, "gu"), "మీరు$1 $2స్తున్నారు")
    .replace(new RegExp(`నిన్ను${more}${verb}`, "gu"), "నువ్వు$1 $2స్తున్నావు");
}
