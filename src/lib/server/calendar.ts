/** "Call Ammamma", every Sunday, as a calendar file any phone can open. Nothing is stored: it is made and handed over. */
export interface Reminder {
  /** What the family calls them, in English letters. Null when Tiffin does not know who it is. */
  who: string | null;
  /** The next thing to say, in English letters, and what it means. */
  say: { roman: string; en: string } | null;
}

const CRLF = "\r\n";

/** iCalendar text: the four characters it reserves, and line breaks. */
function text(s: string): string {
  return s
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/\p{Cc}/gu, " ");
}

/** A line may hold 75 bytes; longer ones go on after a space on the next. Never splits a character. */
function fold(line: string): string {
  const out: string[] = [];
  let now = "";
  let size = 0;
  for (const ch of line) {
    const bytes = Buffer.byteLength(ch);
    if (size + bytes > 74) {
      out.push(now);
      now = "";
      size = 0;
    }
    now += ch;
    size += bytes;
  }
  return [...out, now].join(`${CRLF} `);
}

/** At UTC+14, Sunday at 10 am is already here at 8 pm UTC on Saturday. */
export function nextSunday(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  while (d.getUTCDay() !== 0) d.setUTCDate(d.getUTCDate() + 1);
  if (d.getTime() - 4 * 3_600_000 <= now.getTime()) d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString().slice(0, 10).replaceAll("-", "");
}

export function reminder({ who, say }: Reminder, origin: string, now: Date, uid: string): string {
  const title = who ? `Call ${who}` : "Call home";
  const notes = [say ? `Start with: ${say.roman}\n(${say.en})` : null, `Help during the call: ${origin}/listen`].filter(Boolean).join("\n\n");
  const day = nextSunday(now);
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Tiffin//Call home//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${uid}@tiffin`,
      `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, "")}`,
      // No time zone on purpose: ten in the morning wherever the phone is.
      `DTSTART:${day}T100000`,
      `DTEND:${day}T103000`,
      "RRULE:FREQ=WEEKLY;BYDAY=SU",
      `SUMMARY:${text(title)}`,
      `DESCRIPTION:${text(notes)}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${text(title)}`,
      "TRIGGER:PT0M",
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .map(fold)
      .join(CRLF) + CRLF
  );
}
