"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import RoomShell, { type Conn } from "@/components/RoomShell";
import { call, requestToken } from "@/lib/api";
import { useT } from "@/lib/i18n";


const input =
  "w-full rounded-lg border border-[#1F4D3A]/30 bg-white px-3 py-2 text-neutral-900 outline-none focus:border-[#1F4D3A]";

function JoinRoom() {
  const t = useT();
  const { room } = useParams<{ room: string }>();
  const [name, setName] = useState("");
  const [passcode, setPasscode] = useState("");
  const [conn, setConn] = useState<Conn | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [exists, setExists] = useState<boolean | null>(null);

  useEffect(() => {
    setName(localStorage.getItem("guest_name") ?? "");
    call(`/api/rooms/${room}`, "")
      .then(() => setExists(true))
      .catch(() => setExists(false));
  }, [room]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      localStorage.setItem("guest_name", name);
      const session = localStorage.getItem("session") ?? "";
      setConn(
        await requestToken(session, { room, passcode, name }, () => setWaiting(true)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
      setBusy(false);
      setWaiting(false);
    }
  }

  if (conn) {
    return (
      <RoomShell
        conn={conn}
        session={typeof localStorage !== "undefined" ? (localStorage.getItem("session") ?? "") : ""}
        onLeave={() => {
          setConn(null);
          setBusy(false);
        }}
      />
    );
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-[#FAF7F0] p-4">
      <form
        onSubmit={join}
        className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-6 shadow"
      >
        <h1 className="text-2xl font-bold text-[#1F4D3A]">
          SRWC Meeting
          <span className="block text-sm font-normal text-[#3E8B67]">
            Shalom Revival Worship Center
          </span>
        </h1>
        {exists === false ? (
          <p className="text-[#A32D2D]">Meeting not found.</p>
        ) : (
          <>
            <input
              className={input}
              placeholder={t("Your name")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <input
              className={input}
              placeholder={t("Passcode")}
              inputMode="numeric"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              required
            />
            {error && <p className="text-sm text-[#A32D2D]">{error}</p>}
            {waiting && (
              <p className="rounded bg-[#F2E3B3] p-2 text-sm text-[#161A18]">
                {t("Waiting for the host to let you in…")}
              </p>
            )}
            <button
              disabled={busy}
              className="w-full rounded-lg bg-[#1F4D3A] py-2 font-semibold text-white hover:bg-[#3E8B67] disabled:opacity-50"
            >
              {busy ? t("Joining…") : t("Join")}
            </button>
          </>
        )}
      </form>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <JoinRoom />
    </Suspense>
  );
}
