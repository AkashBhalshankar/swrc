"use client";

import { useCallback, useEffect, useState } from "react";
import RoomShell, { type Conn } from "@/components/RoomShell";
import { call, requestToken } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { OfferingCard } from "@/components/Offering";
import { PrayerBox, PrayerList } from "@/components/Prayer";
import ServiceCard, { AnnouncementBanner, whatsappLink } from "@/components/ServiceCard";

const ROLES = ["admin", "pastor", "singer", "lyrics", "member"];

type User = { id: number; name: string; phone: string; role: string };

const input =
  "w-full rounded-lg border border-[#1F4D3A]/30 bg-white px-3 py-2 text-neutral-900 outline-none focus:border-[#1F4D3A]";
const primary =
  "w-full rounded-lg bg-[#1F4D3A] py-2 font-semibold text-white hover:bg-[#3E8B67] disabled:opacity-50";

export default function Home() {
  const [session, setSession] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [conn, setConn] = useState<Conn | null>(null);

  const logout = useCallback(() => {
    localStorage.removeItem("session");
    setSession("");
    setUser(null);
  }, []);

  useEffect(() => {
    const s = localStorage.getItem("session") ?? "";
    if (!s) return setReady(true);
    call("/api/me", s)
      .then((u) => {
        setSession(s);
        setUser(u);
      })
      .catch(() => localStorage.removeItem("session"))
      .finally(() => setReady(true));
  }, []);

  if (!ready) return null;

  if (conn && user) {
    return <RoomShell conn={conn} session={session} onLeave={() => setConn(null)} />;
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 bg-[#FAF7F0] p-4">
      <div className="w-full max-w-sm space-y-4">
        <AnnouncementBanner />
        <ServiceCard />
      </div>
      <PrayerBox />
      <OfferingCard />
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow">
        <h1 className="text-2xl font-bold text-[#1F4D3A]">
          SRWC Meeting
          <span className="block text-sm font-normal text-[#3E8B67]">
            Shalom Revival Worship Center
          </span>
        </h1>
        {user ? (
          <Lobby
            user={user}
            session={session}
            onJoin={setConn}
            onLogout={logout}
          />
        ) : (
          <AuthForm
            onAuth={(s, u) => {
              localStorage.setItem("session", s);
              setSession(s);
              setUser(u);
            }}
          />
        )}
      </div>
    </main>
  );
}

function AuthForm({ onAuth }: { onAuth: (s: string, u: User) => void }) {
  const t = useT();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const d = await call(
        mode === "login" ? "/api/login" : "/api/signup",
        "",
        mode === "login" ? { phone, password } : { name, phone, password },
      );
      onAuth(d.session, d.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {mode === "signup" && (
        <input
          className={input}
          placeholder={t("Your name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      )}
      <input
        className={input}
        placeholder={t("Phone number")}
        inputMode="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        required
      />
      <input
        className={input}
        type="password"
        placeholder={t("Password")}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
      />
      {error && <p className="text-sm text-[#A32D2D]">{error}</p>}
      <button disabled={busy} className={primary}>
        {mode === "login" ? t("Log in") : t("Sign up")}
      </button>
      <button
        type="button"
        className="w-full text-sm text-[#1F4D3A] underline"
        onClick={() => {
          setMode(mode === "login" ? "signup" : "login");
          setError("");
        }}
      >
        {mode === "login" ? t("New here? Sign up") : t("Have an account? Log in")}
      </button>
    </form>
  );
}

function Lobby({
  user,
  session,
  onJoin,
  onLogout,
}: {
  user: User;
  session: string;
  onJoin: (c: Conn) => void;
  onLogout: () => void;
}) {
  const t = useT();
  const [passcode, setPasscode] = useState("");
  const [room, setRoom] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [upiId, setUpiId] = useState("");
  const [upiMsg, setUpiMsg] = useState("");
  const [ann, setAnn] = useState("");
  const [annMsg, setAnnMsg] = useState("");
  const [att, setAtt] = useState<{
    day: string;
    rows: { room: string; name: string; role: string; joined_at: string }[];
  } | null>(null);
  const [created, setCreated] = useState<{ link: string; passcode: string } | null>(null);
  const [newPass, setNewPass] = useState("");
  const [users, setUsers] = useState<User[] | null>(null);

  async function join(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const priv =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("data-private") === "1";
    setError("");
    setBusy(true);
    try {
      onJoin(
        await requestToken(session, priv ? { passcode, room } : {}, () =>
          setWaiting(true),
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
      setBusy(false);
      setWaiting(false);
    }
  }

  async function newMeeting() {
    const d = await call("/api/meetings/new", session, { passcode: newPass });
    setCreated({ link: `${location.origin}/join/${d.room}`, passcode: d.passcode });
  }

  async function loadUsers() {
    setUsers(await call("/api/users", session));
  }

  async function setRole(id: number, role: string) {
    await call(`/api/users/${id}/role`, session, { role });
    loadUsers();
  }

  const origin = typeof location !== "undefined" ? location.origin : "";
  const mainLink = `${origin}/join/srwc-main`;
  const label = "text-xs font-semibold uppercase tracking-wide text-[#1F4D3A]";
  const small =
    "rounded-lg border border-[#1F4D3A] px-3 py-2 text-sm font-medium text-[#1F4D3A] hover:bg-[#1F4D3A] hover:text-white";

  return (
    <div className="space-y-5 text-neutral-800">
      <p className="text-sm">
        {t("Welcome")}, <b>{user.name}</b>{" "}
        <span className="rounded bg-[#F2E3B3] px-1.5 py-0.5 text-xs text-[#161A18]">
          {user.role}
        </span>{" "}
        <button className="text-[#A32D2D] underline" onClick={onLogout}>
          {t("Log out")}
        </button>
      </p>

      <form onSubmit={join} className="space-y-2">
        <button disabled={busy} className={primary}>
          {busy ? t("Joining…") : t("Join main service")}
        </button>
        {waiting && (
          <p className="rounded bg-[#F2E3B3] p-2 text-sm text-[#161A18]">
            {t("Waiting for the host to let you in…")}
          </p>
        )}
        {error && <p className="text-sm text-[#A32D2D]">{error}</p>}
        <details className="text-sm">
          <summary className="cursor-pointer text-[#3E8B67]">
            Have a private meeting ID?
          </summary>
          <div className="mt-2 space-y-2">
            <input
              className={input}
              placeholder="Meeting ID"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
            />
            <input
              className={input}
              placeholder={t("Passcode")}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
            />
            <button disabled={busy || !room} data-private="1" className={small}>
              Join private meeting
            </button>
          </div>
        </details>
      </form>

      {user.role === "pastor" && (
        <section className="rounded-xl bg-[#FAF7F0] p-4 text-sm">
          <PrayerList session={session} />
        </section>
      )}

      {user.role === "admin" && (
        <section className="space-y-5 rounded-xl bg-[#FAF7F0] p-4 text-sm">
          <div className="space-y-2">
            <p className={label}>Share main service</p>
            <p className="break-all font-mono text-xs">{mainLink}</p>
            <div className="flex gap-2">
              <button className={small} onClick={() => navigator.clipboard.writeText(mainLink)}>
                Copy link
              </button>
              <a
                className={small}
                target="_blank"
                rel="noreferrer"
                href={whatsappLink(`Join SRWC service: ${mainLink}`)}
              >
                Share on WhatsApp
              </a>
            </div>
            <p className="text-xs text-neutral-600">Guests need name + the main passcode.</p>
          </div>

          <div className="space-y-2">
            <p className={label}>Create a new meeting</p>
            <input
              className={input}
              placeholder="Passcode (blank = random 4 digits)"
              inputMode="numeric"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
            />
            <button className={small} onClick={newMeeting}>
              Create meeting
            </button>
            {created && (
              <div className="space-y-1 rounded-lg bg-white p-2">
                <p className="break-all font-mono text-xs">{created.link}</p>
                <p>
                  Passcode: <b>{created.passcode}</b>
                </p>
                <button
                  className={small}
                  onClick={() =>
                    navigator.clipboard.writeText(
                      `Join SRWC meeting: ${created.link}
Passcode: ${created.passcode}`,
                    )
                  }
                >
                  Copy invite
                </button>
                <a
                  className={small + " ml-2 inline-block"}
                  target="_blank"
                  rel="noreferrer"
                  href={whatsappLink(
                    `Join SRWC meeting: ${created.link}\nPasscode: ${created.passcode}`,
                  )}
                >
                  Share on WhatsApp
                </a>
              </div>
            )}
          </div>

          <PrayerList session={session} />

          <div className="space-y-2">
            <p className={label}>Offering UPI ID</p>
            <input
              className={input}
              placeholder="name@bank"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
            />
            <div className="flex gap-2">
              <button
                className={small}
                onClick={async () => {
                  try {
                    await call("/api/upi", session, { upi_id: upiId });
                    setUpiMsg("Saved.");
                  } catch (e) {
                    setUpiMsg(e instanceof Error ? e.message : "Failed");
                  }
                }}
              >
                Save UPI ID
              </button>
              {upiMsg && <span className="self-center text-xs text-neutral-600">{upiMsg}</span>}
            </div>
          </div>

          <div className="space-y-2">
            <p className={label}>Pinned announcement</p>
            <input
              className={input}
              placeholder="e.g. Sunday service moved to 9:30 AM"
              value={ann}
              onChange={(e) => setAnn(e.target.value)}
            />
            <div className="flex gap-2">
              <button
                className={small}
                onClick={async () => {
                  await call("/api/announcement", session, { text: ann });
                  setAnnMsg(ann ? "Pinned. Refresh to see it." : "Cleared.");
                }}
              >
                {ann ? "Pin" : "Clear"}
              </button>
              {annMsg && <span className="self-center text-xs text-neutral-600">{annMsg}</span>}
            </div>
          </div>

          <div className="space-y-2">
            <p className={label}>Attendance</p>
            {!att ? (
              <button
                className={small}
                onClick={async () => setAtt(await call("/api/attendance", session))}
              >
                Show today
              </button>
            ) : (
              <div className="space-y-1">
                <p className="text-xs text-neutral-600">
                  {att.day} · {att.rows.length} joined
                </p>
                <ul className="max-h-40 overflow-y-auto text-xs">
                  {att.rows.map((r, i) => (
                    <li key={i}>
                      {r.joined_at} · {r.name} ({r.role}
                      {r.room === "srwc-main" ? "" : `, ${r.room}`})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className={label}>Members & roles</p>
            {!users ? (
              <button className={small} onClick={loadUsers}>
                Show members
              </button>
            ) : (
              <ul className="space-y-1">
                {users.map((u) => (
                  <li key={u.id} className="flex items-center gap-2">
                    <span className="flex-1 truncate">
                      {u.name} <span className="text-neutral-500">({u.phone})</span>
                    </span>
                    <select
                      value={u.role}
                      disabled={u.id === user.id}
                      onChange={(e) => setRole(u.id, e.target.value)}
                      className="rounded border border-neutral-300 bg-white px-1 py-0.5"
                    >
                      {ROLES.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
