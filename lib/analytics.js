const CLIENT_ID_KEY = "chartrank-client-id";

function getClientId() {
  if (typeof window === "undefined") return null;
  let id = localStorage.getItem(CLIENT_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(CLIENT_ID_KEY, id);
  }
  return id;
}

/* Fire-and-forget anonymous usage event. Never throws, never blocks the UI. */
export function track(event, extra = {}) {
  if (typeof window === "undefined") return;
  const client_id = getClientId();
  fetch("/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id, event, ...extra }),
    keepalive: true,
  }).catch(() => { /* analytics is best-effort */ });
}
