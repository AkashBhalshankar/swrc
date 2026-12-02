"use client";

import { useCallback, useEffect, useState } from "react";
import { API } from "@/lib/api";

export type PollState = {
  id: number;
  question: string;
  options: string[];
  open: boolean;
  counts: number[];
  mine: number | null;
} | null;

async function lk(token: string, path: string, body?: unknown) {
  const res = await fetch(`${API}/api/poll${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.detail ?? "Failed");
  return d;
}

export function usePoll(token: string) {
  const [poll, setPoll] = useState<PollState>(null);
  const refresh = useCallback(
    () =>
      lk(token, "")
        .then((d) => setPoll(d.poll))
        .catch(() => {}),
    [token],
  );
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [refresh]);
  return { poll, refresh };
}

export function PollPanel({
  token,
  canCreate,
  poll,
  refresh,
}: {
  token: string;
  canCreate: boolean;
  poll: PollState;
  refresh: () => void;
}) {
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [err, setErr] = useState("");

  async function create() {
    setErr("");
    try {
      await lk(token, "", { question: q, options: opts.filter((o) => o.trim()) });
      setQ("");
      setOpts(["", ""]);
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    }
  }
  async function vote(i: number) {
    await lk(token, "/vote", { option: i }).catch((e) => setErr(e.message));
    refresh();
  }
  async function close() {
    await lk(token, "/close", {});
    refresh();
  }

  const btn = "rounded-lg bg-[#1F4D3A] px-3 py-1.5 text-sm text-white hover:bg-[#3E8B67]";
  const field =
    "w-full rounded border border-white/20 bg-[#161A18] px-2 py-1 text-sm text-white placeholder:text-neutral-400";
  const total = poll ? poll.counts.reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="space-y-3 text-sm">
      {poll ? (
        <div className="space-y-2">
          <p className="font-semibold text-[#F2E3B3]">{poll.question}</p>
          {poll.options.map((o, i) => {
            const pct = total ? Math.round((poll.counts[i] / total) * 100) : 0;
            return (
              <button
                key={i}
                disabled={!poll.open}
                onClick={() => vote(i)}
                className={`relative block w-full overflow-hidden rounded-lg border px-3 py-2 text-left ${
                  poll.mine === i ? "border-[#7FC4A0]" : "border-white/20"
                }`}
              >
                <span
                  className="absolute inset-y-0 left-0 bg-[#3E8B67]/50"
                  style={{ width: `${pct}%` }}
                />
                <span className="relative flex justify-between">
                  <span>
                    {poll.mine === i && "✓ "}
                    {o}
                  </span>
                  <span>
                    {poll.counts[i]} · {pct}%
                  </span>
                </span>
              </button>
            );
          })}
          <p className="text-xs text-neutral-400">
            {total} vote{total === 1 ? "" : "s"} · {poll.open ? "open" : "closed"}
          </p>
          {canCreate && poll.open && (
            <button className={btn} onClick={close}>
              Close poll
            </button>
          )}
        </div>
      ) : (
        <p className="text-neutral-400">No active poll.</p>
      )}

      {canCreate && (
        <div className="space-y-2 border-t border-white/10 pt-3">
          <p className="font-semibold text-[#7FC4A0]">New poll</p>
          <input className={field} placeholder="Question" value={q} onChange={(e) => setQ(e.target.value)} />
          {opts.map((o, i) => (
            <input
              key={i}
              className={field}
              placeholder={`Option ${i + 1}`}
              value={o}
              onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))}
            />
          ))}
          <div className="flex gap-2">
            {opts.length < 6 && (
              <button className={btn} onClick={() => setOpts([...opts, ""])}>
                + Option
              </button>
            )}
            <button className={btn} onClick={create}>
              Start poll
            </button>
          </div>
        </div>
      )}
      {err && <p className="text-[#F09595]">{err}</p>}
    </div>
  );
}
