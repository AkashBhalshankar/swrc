"use client";

import { useState } from "react";
import type { Conn } from "@/components/RoomShell";
import Panel from "@/components/dashboard/Panel";
import { field, outlineButton } from "@/components/dashboard/styles";
import { requestToken } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { User } from "@/lib/types";

export default function JoinService({ user, session, onJoin }: { user: User; session: string; onJoin: (connection: Conn) => void }) {
  const t = useT();
  const [passcode, setPasscode] = useState("");
  const [room, setRoom] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const isAdmin = user.role === "admin";

  async function join(privateMeeting = false) {
    setError("");
    setWaiting(false);
    setBusy(true);
    try {
      const connection = await requestToken(session, privateMeeting ? { passcode, room } : {}, () => setWaiting(true));
      onJoin(connection);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to join the meeting");
      setBusy(false);
      setWaiting(false);
    }
  }

  return (
    <Panel title={isAdmin ? "Start a service" : "Join a meeting"} eyebrow={`Signed in as ${user.role}`} className="h-full">
      <p className="mb-5 text-base text-neutral-600">{isAdmin ? "Open the main service as host, or create and start a private meeting from Administration." : "Enter the main service immediately, or join a private meeting with its ID and passcode."}</p>
      <button onClick={() => join(false)} disabled={busy} className="min-h-12 w-full rounded-xl bg-[#163d30] px-4 py-3 text-base font-semibold text-white shadow-md transition hover:bg-[#2c7354] focus:outline-none focus:ring-4 focus:ring-[#7FC4A0]/35 disabled:opacity-60">
        {busy ? (isAdmin ? "Starting…" : t("Joining…")) : (isAdmin ? "Start main service" : t("Join main service"))}
      </button>
      {waiting && <p className="mt-3 rounded-xl bg-[#F2E3B3] p-3 text-sm text-[#51461f]" role="status">{t("Waiting for the host to let you in…")}</p>}
      {error && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-[#A32D2D]" role="alert">{error}</p>}

      {!isAdmin && <details className="mt-5 rounded-xl border border-neutral-200 bg-[#F8FAF7] p-4">
        <summary className="cursor-pointer text-base font-semibold text-[#3E8B67]">Join a private meeting</summary>
        <div className="mt-4 space-y-3">
          <label className="block text-sm font-semibold text-neutral-700" htmlFor="private-room">Meeting ID</label>
          <input id="private-room" className={field} value={room} onChange={(event) => setRoom(event.target.value)} />
          <label className="block text-sm font-semibold text-neutral-700" htmlFor="private-passcode">{t("Passcode")}</label>
          <input id="private-passcode" className={field} value={passcode} onChange={(event) => setPasscode(event.target.value)} />
          <button type="button" disabled={busy || !room.trim()} onClick={() => join(true)} className={outlineButton}>Join private meeting</button>
        </div>
      </details>}
    </Panel>
  );
}
