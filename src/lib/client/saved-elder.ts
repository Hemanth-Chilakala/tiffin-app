import type { Story } from "../contracts";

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

export function saveElder(elder: Elder): void {
  try {
    localStorage.setItem(ELDER_KEY, JSON.stringify(elder));
  } catch {
    // Not remembered; still works for this visit.
  }
}
