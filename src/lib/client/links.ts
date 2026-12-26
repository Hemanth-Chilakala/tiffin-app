import type { Story } from "../contracts";

/** Tokens travel after "#", so they never reach a server log or a referrer. */
export const recordLink = (origin: string, id: string, recordToken: string) =>
  `${origin}/record/${encodeURIComponent(id)}#${recordToken}`;

export const storyLink = (origin: string, id: string, ownerToken: string) =>
  `${origin}/story/${encodeURIComponent(id)}#${ownerToken}`;

export const familyLink = (origin: string, id: string, familyToken: string) =>
  `${origin}/family/${encodeURIComponent(id)}#${familyToken}`;

export function tokenFromHash(hash: string): string | null {
  const token = decodeURIComponent(hash.replace(/^#/, "")).trim();
  return token.length > 0 ? token : null;
}

export type SavedStory = { id: string; ownerToken: string; elder: Story["elder"]; savedAt: string };

const KEY = "tiffin.stories";

export function savedStories(): SavedStory[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? (raw as SavedStory[]).filter((s) => typeof s?.id === "string" && typeof s?.ownerToken === "string") : [];
  } catch {
    return [];
  }
}

export function saveStory(story: SavedStory): void {
  const rest = savedStories().filter((s) => s.id !== story.id);
  localStorage.setItem(KEY, JSON.stringify([story, ...rest]));
}

export function forgetStory(id: string): void {
  localStorage.setItem(KEY, JSON.stringify(savedStories().filter((s) => s.id !== id)));
}

export function ownerTokenFor(id: string): string | null {
  return savedStories().find((s) => s.id === id)?.ownerToken ?? null;
}

/** WhatsApp wants digits only, with the country code. Indian ten-digit numbers get 91 in front. */
export function whatsappNumber(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : null;
}

export function telHref(phone: string): string | null {
  const cleaned = phone.replace(/[^\d+]/g, "");
  return cleaned.replace(/\D/g, "").length >= 6 ? `tel:${cleaned}` : null;
}
