export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function call(path: string, session: string, body?: unknown) {
  const res = await fetch(`${API}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Authorization: `Bearer ${session}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? "Request failed");
  return data;
}

// Requests a LiveKit token. If the host runs a waiting room, polls until admitted.
export async function requestToken(
  session: string,
  body: unknown,
  onWaiting?: () => void,
) {
  const d = await call("/api/token", session, body);
  if (!d.pending) return d;
  onWaiting?.();
  for (;;) {
    await new Promise((r) => setTimeout(r, 2500));
    const w = await call(`/api/wait/${d.pending}`, "");
    if (w.status === "admitted") return w;
    if (w.status === "denied") throw new Error("The host did not admit you.");
  }
}
