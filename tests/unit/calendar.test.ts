import { describe, expect, it } from "vitest";
import { POST } from "../../src/app/calendar/route";
import { nextSunday, reminder } from "../../src/lib/server/calendar";

const unfold = (s: string) => s.replace(/\r\n /g, "");
const post = (fields: Record<string, string>, headers: Record<string, string> = {}) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return POST(new Request("http://localhost/calendar", { method: "POST", body: form, headers: { host: "tiffin.test", "x-forwarded-proto": "https", ...headers } }));
};

describe("a reminder to call", () => {
  it("falls on a Sunday that is still ahead in every time zone", () => {
    expect(nextSunday(new Date("2026-12-26T06:00:00Z"))).toBe("20261227");
    expect(nextSunday(new Date("2026-12-26T21:00:00Z"))).toBe("20270103");
    // Already Sunday somewhere: the week after.
    expect(nextSunday(new Date("2026-12-27T00:30:00Z"))).toBe("20270103");
    expect(nextSunday(new Date("2026-12-28T10:00:00Z"))).toBe("20270103");
  });

  it("names the person and carries the line to start with", () => {
    const ics = reminder({ who: "Ammamma", say: { roman: "Maavayya emannaaru, Ammamma?", en: "What did uncle say; or, did he laugh?" } }, "https://tiffin.test", new Date("2026-12-26T06:00:00Z"), "u1");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("SUMMARY:Call Ammamma\r\n");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=SU");
    expect(unfold(ics)).toContain("Start with: Maavayya emannaaru\\, Ammamma?\\n(What did uncle say\\; or\\, did he laugh?)\\n\\nHelp during the call: https://tiffin.test/listen");
  });

  it("keeps every line within 75 bytes, also in Telugu, and never splits a character", () => {
    const long = "అమ్మమ్మ ".repeat(30).trim();
    const ics = reminder({ who: "Ammamma", say: { roman: long, en: long } }, "https://tiffin.test", new Date(), "u2");
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(unfold(ics)).toContain(long);
    expect(ics).not.toContain("\uFFFD");
  });

  it("cannot be made to add lines of its own to the calendar file", async () => {
    const res = await post({ who: "A\r\nATTENDEE:x", roman: "r\nBEGIN:VEVENT", en: "e" });
    const body = unfold(await res.text());
    expect(body.match(/^BEGIN:VEVENT/gm)).toHaveLength(1);
    expect(body).not.toMatch(/^ATTENDEE/m);
  });

  it("is a calendar file, is never cached, and works with no name and no line", async () => {
    const res = await post({});
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = unfold(await res.text());
    expect(body).toContain("SUMMARY:Call home");
    expect(body).toContain("https://tiffin.test/listen");
    expect(body).not.toContain("Start with");
  });

  it("refuses another site's form and words that are too long", async () => {
    expect((await POST(new Request("http://localhost/calendar", { method: "POST", body: "not a form" }))).status).toBe(400);
    expect((await post({}, { "sec-fetch-site": "cross-site" })).status).toBe(400);
    expect((await post({ roman: "a".repeat(401), en: "b" })).status).toBe(400);
  });
});
