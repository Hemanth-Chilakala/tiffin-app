import { expect, test, vi } from "vitest";

const { chatJson, decide } = vi.hoisted(() => ({ chatJson: vi.fn(), decide: vi.fn() }));
vi.mock("../../src/lib/server/sarvam", async (original) => ({ ...(await original<object>()), chatJson, decide }));

import type { Segment } from "../../src/lib/contracts";
import { writeQuestions } from "../../src/lib/server/story/language";

const line = (id: string, te: string, en: string, status: "ok" | "listen") =>
  ({ id, startMs: 0, endMs: 1000, te, en, support: { status, reasons: [] } }) as unknown as Segment;

test("the question writer is told every line, but may only ask about lines whose English is sure", async () => {
  chatJson.mockRejectedValue(new Error("stop here"));
  await writeQuestions(
    [line("s1", "మా నాన్న సైకిల్ కొనిచ్చారు.", "My father bought me a bicycle.", "ok"), line("s2", "అది ఎర్ర సైకిల్.", "It was red.", "listen")],
    { te: "అమ్మమ్మ", roman: "Ammamma" } as never,
  );
  const sent = chatJson.mock.calls[0]![0].messages.at(-1).content as string;
  expect(sent).toContain("s2 English: It was red.");
  expect(sent).toContain("Ask only about these lines: s1.");
});

test("a request to leave the topic alone also rules out the open fallback", async () => {
  const lines = [line("s1", "ఆ గొడవ గురించి అడగకు.", "Don't ask about the quarrel.", "ok")];
  expect(await writeQuestions(lines, { te: "అమ్మమ్మ", roman: "Ammamma" }, true)).toEqual([]);
});
