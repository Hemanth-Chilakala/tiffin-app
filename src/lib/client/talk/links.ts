import { TalkCreateResponse } from "../../contracts";
import { tabStore } from "../told";
export { tokenFromHash } from "../links";

const key = "tiffin.talk";
const lifetime = 2 * 60 * 60 * 1000;
let inMemory: (TalkCreateResponse & { until: number }) | null = null;

export function talkLink(origin: string, talkId: string, token: string) {
  return `${origin}/talk/${encodeURIComponent(talkId)}#${encodeURIComponent(token)}`;
}

export function youngLink(origin: string, talk: TalkCreateResponse) {
  return talkLink(origin, talk.talkId, talk.youngToken);
}

export function elderLink(origin: string, talk: TalkCreateResponse) {
  return talk.inviteToken ? `${origin}/talk/${encodeURIComponent(talk.talkId)}/join#${encodeURIComponent(talk.inviteToken)}` : null;
}

export function savedTalk(): TalkCreateResponse | null {
  if (inMemory && inMemory.until <= Date.now()) inMemory = null;
  if (inMemory) return TalkCreateResponse.parse(inMemory);
  try {
    const saved = JSON.parse(tabStore()?.getItem(key) ?? "null");
    if (!(saved?.until > Date.now())) {
      tabStore()?.removeItem(key);
      return null;
    }
    return TalkCreateResponse.safeParse(saved).data ?? null;
  } catch {
    return null;
  }
}

export function saveTalk(talk: TalkCreateResponse) {
  const saved = { ...talk, until: Date.now() + lifetime };
  inMemory = saved;
  try {
    const store = tabStore();
    if (!store) return;
    store.setItem(key, JSON.stringify(saved));
    inMemory = null;
  } catch {
    // Keep the invitation available across client navigation if storage is disabled.
  }
}

export function forgetTalk(talkId: string) {
  try {
    if (savedTalk()?.talkId === talkId) {
      inMemory = null;
      tabStore()?.removeItem(key);
    }
  } catch {
    // Storage may be blocked.
  }
}

const elderKey = (id: string) => `tiffin.talk.elder.${id}`;
type Claim = { token: string; until: number; pending: boolean };
const claims = new Map<string, Claim>();

export function elderClaim(talkId: string): Claim | null {
  const cached = claims.get(talkId);
  if (cached && cached.until > Date.now()) return cached;
  claims.delete(talkId);
  try {
    const saved = JSON.parse(localStorage.getItem(elderKey(talkId)) ?? "null");
    if (saved?.until > Date.now() && typeof saved.token === "string") return saved;
    localStorage.removeItem(elderKey(talkId));
  } catch {
    // Storage may be disabled inside a messaging app.
  }
  return null;
}

export function elderToken(talkId: string): string | null {
  const claim = elderClaim(talkId);
  return claim && !claim.pending ? claim.token : null;
}

export function rememberElder(talkId: string, token: string | null, pending = false) {
  const claim = token && { token, until: Date.now() + lifetime, pending };
  if (claim) claims.set(talkId, claim);
  else claims.delete(talkId);
  try {
    if (claim) localStorage.setItem(elderKey(talkId), JSON.stringify(claim));
    else localStorage.removeItem(elderKey(talkId));
    claims.delete(talkId);
  } catch {
    // A retry during this visit still uses the original token.
  }
}
