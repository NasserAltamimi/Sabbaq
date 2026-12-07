import type { Answer, Payload, TrackedEvent } from "./persona/types";
export function createSession() {
  const session_id = crypto.randomUUID();
  const started = Date.now();
  const events: TrackedEvent[] = [];
  let answers: Answer[] = [];
  let ended = false;
  let storageAvailable = true;
  function snapshot() {
    return { session_id, answers, events };
  }
  function track(type: string, screen: string, payload: Payload = {}) {
    if (ended) return;
    const entry = {
      session_id,
      seq: events.length + 1,
      ts: new Date().toISOString(),
      type,
      screen,
      payload,
    };
    events.push(entry);
    try {
      localStorage.setItem(
        "sabbaq.session." + session_id,
        JSON.stringify(snapshot()),
      );
    } catch {
      storageAvailable = false;
    }
    if (import.meta.env.VITE_SEND_EVENTS === "true")
      void fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
        keepalive: true,
      }).catch(() => {});
  }
  function end(screen: string) {
    track("session_end", screen, {
      seconds: Math.round((Date.now() - started) / 1000),
    });
    ended = true;
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(snapshot(), null, 2)], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "sabbaq-" + session_id + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return {
    session_id,
    events,
    track,
    end,
    download,
    setAnswers: (a: Answer[]) => {
      answers = a;
    },
    get storageAvailable() {
      return storageAvailable;
    },
  };
}
