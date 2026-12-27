import type { TalkState } from "../../contracts";
import { failureCode, getTalk, type TalkAccess } from "./api";

type Events = {
  update: (state: TalkState | null) => void;
  offline: () => void;
  gone: () => void;
};

export function pollTalk(access: TalkAccess, events: Events) {
  let rev: number | undefined;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout>;
  let current: AbortController | null = null;
  let stopped = false;

  function schedule() {
    if (stopped) return;
    const delay = Math.max(document.hidden ? 12_000 : 1500, failures ? Math.min(30_000, 1500 * 2 ** failures) : 0);
    timer = setTimeout(refresh, delay);
  }

  async function refresh() {
    if (stopped) return;
    clearTimeout(timer);
    current?.abort();
    const controller = current = new AbortController();
    try {
      if (navigator.onLine === false) throw new Error("offline");
      const state = await getTalk(access, rev, controller.signal);
      if (controller.signal.aborted) return;
      if (state && rev !== undefined && state.rev < rev) return;
      if (state) rev = state.rev;
      failures = 0;
      events.update(state);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (["not_found", "unauthorised"].includes(failureCode(error))) {
        stop();
        return events.gone();
      }
      failures++;
      events.offline();
    } finally {
      if (!controller.signal.aborted) schedule();
    }
  }

  function visibility() {
    if (!document.hidden) void refresh();
    else {
      clearTimeout(timer);
      current?.abort();
      schedule();
    }
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    current?.abort();
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("online", refresh);
    window.removeEventListener("offline", refresh);
    window.removeEventListener("pageshow", refresh);
  }

  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("online", refresh);
  window.addEventListener("offline", refresh);
  window.addEventListener("pageshow", refresh);
  void refresh();
  return { refresh, stop };
}
