import type { Story } from "../contracts";
import { ApiError } from "./api";

/** The family link's own control on the owner's page: what it is doing, kept apart from playback and other errors. */
export type FamilyAction = "open" | "close";
export type FamilyControl =
  | { state: "idle" }
  | { state: "pending"; action: FamilyAction }
  | { state: "done"; action: FamilyAction }
  /** `uncertain`: the connection failed, so the change may have happened anyway. Offer to check again. */
  | { state: "failed"; action: FamilyAction; message: string; uncertain: boolean };

/** The story as it is once the server has said yes, without waiting for another look. */
export function familyAfter(story: Story, action: FamilyAction): Story {
  return { ...story, family: action === "open" ? "on" : "off" };
}

export function familyFailed(action: FamilyAction, error: unknown): FamilyControl {
  const code = error instanceof ApiError ? error.code : "network";
  const uncertain = code === "network" || code === "timeout" || code === "cancelled";
  const what = action === "open" ? "made a family link" : "turned the family link off";
  const message = uncertain
    ? `Tiffin could not tell whether it ${what}. Check again.`
    : code === "unauthorised" || code === "not_found"
      ? "This story is no longer here. It may have been deleted."
      : action === "open"
        ? "The family link could not be made. Try again."
        : "The family link is still on. Try turning it off again.";
  return { state: "failed", action, message, uncertain };
}
