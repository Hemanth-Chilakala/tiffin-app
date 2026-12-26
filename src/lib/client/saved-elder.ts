import type { Story } from "../contracts";
import { forgetTold, tabStore } from "./told";

export type Elder = Story["elder"];

const ELDER_KEY = "tiffin.elder";

/** Who this browser last talked with, so nobody is asked twice. */
export function savedElder(): Elder | null {
  try {
    const saved = JSON.parse(localStorage.getItem(ELDER_KEY) ?? "null") as Elder | null;
    return saved?.te && saved.roman ? { te: saved.te, roman: saved.roman } : null;
  } catch {
    return null;
  }
}

/** Remembers who is being called. A different person drops "I have told them": they have not been told. */
export function saveElder(elder: Elder): void {
  const before = savedElder();
  if (!before || before.te !== elder.te || before.roman !== elder.roman) forgetTold(tabStore());
  try {
    localStorage.setItem(ELDER_KEY, JSON.stringify(elder));
  } catch {
    // Not remembered; still works for this visit.
  }
}
