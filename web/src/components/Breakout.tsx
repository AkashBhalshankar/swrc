"use client";

import { useCallback, useEffect, useState } from "react";
import { API } from "@/lib/api";
import type { Conn } from "@/components/RoomShell";

export type BreakoutState = {
  open: boolean;
  count: number;
  mine: number | null; // assigned room
  current: number | null; // room I am in now (null = main)
};

async function bo(token: string, path: string, body?: unknown) {
  const res = await fetch(`${API}/api/breakout${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.detail ?? "Failed");
  return d;
}

export function useBreakout(token: string, onSwitch: (c: Conn) => void) {
  const [st, setSt] = useState<BreakoutState | null>(null);

  const refresh = useCallback(
    () =>
      bo(token, "")
        .then(setSt)
        .catch(() => {}),
    [token],
  );
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [refresh]);

  const go = useCallback(
    async (n: number) => {
      const c = await bo(token, "/join", { n });
      onSwitch(c);
    },
    [token, onSwitch],
  );

  // Breakouts closed while I am inside one: return to the main room.
  useEffect(() => {
    if (st && !st.open && st.current !== null) go(0).catch(() => {});
  }, [st, go]);

  return { st, go, refresh };
}

export function BreakoutBar({
  st,
  go,
}: {
  st: BreakoutState | null;
  go: (n: number) => Promise<void>;
}) {
  if (!st?.open) return null;
  const b = "rounded bg-[#1F4D3A] px-2 py-0.5 text-xs text-white hover:bg-[#3E8B67]";
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 bg-[#3E8B67] px-4 py-1 text-sm text-white">
      {st.current === null ? (
        <>
          <span>Prayer rooms are open{st.mine ? ` · you are in Room ${st.mine}` : ""}:</span>
          {Array.from({ length: st.count }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              className={`${b} ${st.mine === n ? "ring-2 ring-[#F2E3B3]" : ""}`}
              onClick={() => go(n)}
            >
              Room {n}
            </button>
          ))}
        </>
      ) : (
        <>
          <span>You are in prayer Room {st.current}</span>
          <button className={b} onClick={() => go(0)}>
            Return to main
          </button>
        </>
      )}
    </div>
  );
}

export function BreakoutAdmin({
  token,
  st,
  refresh,
}: {
  token: string;
  st: BreakoutState | null;
  refresh: () => void;
}) {
  const [count, setCount] = useState(3);
  const [err, setErr] = useState("");
  const btn = "rounded-lg bg-[#1F4D3A] px-3 py-1.5 text-sm text-white hover:bg-[#3E8B67]";

  async function open(assign: boolean) {
    setErr("");
    try {
      await bo(token, "/open", { count, assign });
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    }
  }
  async function close() {
    await bo(token, "/close", {});
    refresh();
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-neutral-300">
        Prayer rooms are separate small calls. Everyone can join any room; you can also
        assign members evenly.
      </p>
      <label className="flex items-center gap-2">
        Rooms
        <input
          type="number"
          min={2}
          max={10}
          value={count}
          onChange={(e) => setCount(Number(e.target.value))}
          className="w-16 rounded border border-white/20 bg-[#161A18] px-2 py-1 text-white"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={btn} onClick={() => open(true)}>
          Open + assign evenly
        </button>
        <button className={btn} onClick={() => open(false)}>
          Open (self-select)
        </button>
        {st?.open && (
          <button className="rounded-lg bg-[#A32D2D] px-3 py-1.5 text-sm text-white" onClick={close}>
            Close all
          </button>
        )}
      </div>
      {st?.open && <p className="text-[#7FC4A0]">{st.count} rooms are open.</p>}
      {err && <p className="text-[#F09595]">{err}</p>}
    </div>
  );
}
