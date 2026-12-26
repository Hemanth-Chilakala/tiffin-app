import type { Elder } from "./saved-elder";

/**
 * "I have told them about Sarvam" belongs to one call with one person. It is kept for this tab only (sessionStorage),
 * for the person it was said about, and for a few hours at most, so a later call, or a call to someone else, asks again.
 */
export const TOLD_KEY = "tiffin.listen.told";
export const TOLD_FOR_MS = 3 * 60 * 60 * 1000;

export type ToldStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Told = { te: string; roman: string; at: number };

const same = (a: Pick<Elder, "te" | "roman">, b: Pick<Elder, "te" | "roman">) => a.te === b.te && a.roman === b.roman;

export function wasTold(store: ToldStore | null, elder: Elder | null, now: number): boolean {
  if (!store || !elder) return false;
  try {
    const t = JSON.parse(store.getItem(TOLD_KEY) ?? "null") as Partial<Told> | null;
    if (!t || typeof t.te !== "string" || typeof t.roman !== "string" || typeof t.at !== "number") return false;
    return same({ te: t.te, roman: t.roman }, elder) && now >= t.at && now - t.at < TOLD_FOR_MS;
  } catch {
    return false;
  }
}

export function rememberTold(store: ToldStore | null, elder: Elder, now: number): void {
  try {
    store?.setItem(TOLD_KEY, JSON.stringify({ te: elder.te, roman: elder.roman, at: now } satisfies Told));
  } catch {
    // Not remembered; asked again next time.
  }
}

export function forgetTold(store: ToldStore | null): void {
  try {
    store?.removeItem(TOLD_KEY);
  } catch {
    // Nothing kept to forget.
  }
}

/** The tab's own storage, or null where storage is blocked. */
export function tabStore(): ToldStore | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}
