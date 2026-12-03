"use client";

import { useEffect, useState } from "react";
import type { Conn } from "@/components/RoomShell";
import Panel from "@/components/dashboard/Panel";
import { field, outlineButton } from "@/components/dashboard/styles";
import { PrayerList } from "@/components/Prayer";
import { whatsappLink } from "@/components/ServiceCard";
import { call, requestToken } from "@/lib/api";
import type { User } from "@/lib/types";

const ROLES = ["admin", "pastor", "singer", "lyrics", "member"] as const;
type Attendance = { day: string; rows: { room: string; name: string; role: string; joined_at: string }[] };
type LoginEvent = { id: number; user_id: number; name: string; role: string; device: string; logged_at: string };
type ScheduledMeeting = { id: number; title: string; room: string; passcode: string; starts_at: string; duration_minutes: number };
const actionButton = `${outlineButton} w-full sm:w-auto`;

export default function AdminServices({ user, session, onJoin }: { user: User; session: string; onJoin: (connection: Conn) => void }) {
  const [newPass, setNewPass] = useState("");
  const [created, setCreated] = useState<{ room: string; link: string; passcode: string } | null>(null);
  const [upiId, setUpiId] = useState("");
  const [upiMsg, setUpiMsg] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [announcementMsg, setAnnouncementMsg] = useState("");
  const [attendance, setAttendance] = useState<Attendance | null>(null);
  const [users, setUsers] = useState<User[] | null>(null);
  const [loginEvents, setLoginEvents] = useState<LoginEvent[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledMeeting[]>([]);
  const [scheduleTitle, setScheduleTitle] = useState("");
  const [scheduleStart, setScheduleStart] = useState("");
  const [scheduleDuration, setScheduleDuration] = useState("60");
  const [schedulePasscode, setSchedulePasscode] = useState("");
  const [scheduleRepeat, setScheduleRepeat] = useState("1");
  const [error, setError] = useState("");
  const origin = typeof location === "undefined" ? "" : location.origin;
  const mainLink = `${origin}/join/srwc-main`;

  useEffect(() => {
    Promise.all([call("/api/users", session), call("/api/announcement", ""), call("/api/upi", ""), call("/api/login-events", session), call("/api/schedule/admin", session)])
      .then(([memberRows, announcementResult, upiResult, events, scheduleRows]) => {
        setUsers(memberRows);
        setAnnouncement(announcementResult.text ?? "");
        setUpiId(upiResult.upi_id ?? "");
        setLoginEvents(events);
        setScheduled(scheduleRows);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load admin data"));
  }, [session]);

  async function run(action: () => Promise<void>) {
    setError("");
    try { await action(); } catch (err) { setError(err instanceof Error ? err.message : "Action failed"); }
  }

  async function loadUsers() { setUsers(await call("/api/users", session)); }
  async function loadSchedule() { setScheduled(await call("/api/schedule/admin", session)); }
  const approved = users?.filter((member) => member.approved).length ?? 0;
  const pending = users?.filter((member) => !member.approved).length ?? 0;

  return (
    <section aria-labelledby="admin-heading" className="space-y-6">
      <div className="rounded-2xl bg-[#163d30] p-5 text-white shadow-sm sm:p-6">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#b9dbc8]">Administration</p>
        <h2 id="admin-heading" className="mt-1 text-2xl font-bold sm:text-3xl">Church operations</h2>
        <p className="mt-2 max-w-2xl text-base text-[#dcebe3]">Manage meetings, communication, pastoral care and member access from one place.</p>
        <dl className="mt-5 grid grid-cols-3 gap-2 sm:max-w-lg sm:gap-3">
          <Stat label="Members" value={users?.length ?? "—"} />
          <Stat label="Approved" value={users ? approved : "—"} />
          <Stat label="Pending" value={users ? pending : "—"} />
        </dl>
      </div>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-[#A32D2D]" role="alert">{error}</p>}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title="Meeting access" eyebrow="Meetings">
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-sm font-semibold text-neutral-700">Main service link</p>
              <p className="break-all rounded-xl border border-neutral-200 bg-[#F6F8F5] p-3 font-mono text-sm text-neutral-700">{mainLink}</p>
              <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap">
                <button type="button" className={actionButton} onClick={() => void navigator.clipboard.writeText(mainLink)}>Copy link</button>
                <a className={actionButton} target="_blank" rel="noreferrer" href={whatsappLink(`Join SRWC service: ${mainLink}`)}>Share on WhatsApp</a>
              </div>
            </div>
            <div className="border-t border-neutral-200 pt-5">
              <label htmlFor="new-passcode" className="mb-2 block text-sm font-semibold text-neutral-700">Create a private meeting</label>
              <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                <input id="new-passcode" className={field} placeholder="Passcode (optional)" inputMode="numeric" value={newPass} onChange={(event) => setNewPass(event.target.value)} />
                <button type="button" className={actionButton} onClick={() => run(async () => { const result = await call("/api/meetings/new", session, { passcode: newPass }); setCreated({ room: result.room, link: `${location.origin}/join/${result.room}`, passcode: result.passcode }); })}>Create meeting</button>
              </div>
              {created && <CreatedMeeting created={created} onStart={() => run(async () => onJoin(await requestToken(session, { room: created.room, passcode: created.passcode })))} />}
            </div>
          </div>
        </Panel>

        <Panel title="Church communication" eyebrow="Content">
          <div className="space-y-5">
            <AdminField label="Pinned announcement" htmlFor="announcement" message={announcementMsg}>
              <input id="announcement" className={field} placeholder="Sunday service moved to 9:30 AM" value={announcement} onChange={(event) => setAnnouncement(event.target.value)} />
              <button type="button" className={actionButton} onClick={() => run(async () => { await call("/api/announcement", session, { text: announcement }); setAnnouncementMsg(announcement ? "Announcement pinned." : "Announcement cleared."); })}>{announcement ? "Save announcement" : "Clear announcement"}</button>
            </AdminField>
            <AdminField label="Offering UPI ID" htmlFor="upi-id" message={upiMsg} divided>
              <input id="upi-id" className={field} placeholder="name@bank" value={upiId} onChange={(event) => setUpiId(event.target.value)} />
              <button type="button" className={actionButton} onClick={() => run(async () => { await call("/api/upi", session, { upi_id: upiId }); setUpiMsg("UPI ID saved."); })}>Save UPI ID</button>
            </AdminField>
          </div>
        </Panel>

        <Panel title="Prayer requests" eyebrow="Pastoral care"><PrayerList session={session} /></Panel>
        <Panel title="Today’s attendance" eyebrow="Reporting">
          {!attendance ? <button type="button" className={actionButton} onClick={() => run(async () => setAttendance(await call("/api/attendance", session)))}>Load attendance</button> : <AttendanceList attendance={attendance} />}
        </Panel>
      </div>

      <Panel title="Scheduled meetings" eyebrow="Calendar">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1.3fr_1fr_0.55fr_0.75fr_0.8fr_auto]">
          <input className={field} placeholder="Meeting title" value={scheduleTitle} onChange={(event) => setScheduleTitle(event.target.value)} />
          <input className={field} type="datetime-local" value={scheduleStart} onChange={(event) => setScheduleStart(event.target.value)} />
          <input className={field} type="number" min="15" max="480" aria-label="Duration in minutes" placeholder="Minutes" value={scheduleDuration} onChange={(event) => setScheduleDuration(event.target.value)} />
          <input className={field} inputMode="numeric" aria-label="Optional passcode" placeholder="Passcode" value={schedulePasscode} onChange={(event) => setSchedulePasscode(event.target.value)} />
          <select className={field} aria-label="Repeat schedule" value={scheduleRepeat} onChange={(event) => setScheduleRepeat(event.target.value)}><option value="1">One time</option><option value="4">Weekly × 4</option><option value="8">Weekly × 8</option><option value="12">Weekly × 12</option></select>
          <button type="button" className={actionButton} disabled={!scheduleTitle.trim() || !scheduleStart} onClick={() => run(async () => { await call("/api/schedule", session, { title: scheduleTitle, starts_at: scheduleStart, duration_minutes: Number(scheduleDuration), passcode: schedulePasscode, repeat_weeks: Number(scheduleRepeat) }); setScheduleTitle(""); setScheduleStart(""); setSchedulePasscode(""); setScheduleRepeat("1"); await loadSchedule(); })}>Schedule</button>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {scheduled.length === 0 ? <p className="text-sm text-neutral-500">No scheduled meetings.</p> : scheduled.map((meeting) => {
            const link = `${origin}/join/${meeting.room}`;
            const invite = `${meeting.title}\n${meeting.starts_at.replace("T", " ")} IST\n${link}\nPasscode: ${meeting.passcode}`;
            return <article key={meeting.id} className="rounded-xl border border-neutral-200 bg-[#F8FAF7] p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-[#163d30]">{meeting.title}</h3><p className="mt-1 text-sm text-neutral-600">{meeting.starts_at.replace("T", " ")} IST · {meeting.duration_minutes} min</p><p className="mt-1 text-sm text-neutral-500">Passcode: {meeting.passcode}</p></div></div><div className="mt-3 flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-xl bg-[#163d30] px-4 py-2 text-sm font-semibold text-white" onClick={() => run(async () => onJoin(await requestToken(session, { room: meeting.room, passcode: meeting.passcode })))}>Start</button><button type="button" className={outlineButton} onClick={() => void navigator.clipboard.writeText(invite)}>Copy invite</button><button type="button" className={outlineButton} onClick={() => downloadCalendar(meeting, link)}>Add to calendar</button><button type="button" className="min-h-11 rounded-xl px-3 py-2 text-sm font-semibold text-[#A32D2D] hover:bg-red-50" onClick={() => run(async () => { await call(`/api/schedule/${meeting.id}/delete`, session, {}); await loadSchedule(); })}>Delete</button></div></article>;
          })}
        </div>
      </Panel>

      <Panel title="Recent account logins" eyebrow="Security activity">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-neutral-600">Successful account sign-ins are shown here; guest meeting joins do not require login.</p><button type="button" className={outlineButton} onClick={() => run(async () => setLoginEvents(await call("/api/login-events", session)))}>Refresh</button></div>
        {loginEvents.length === 0 ? <p className="rounded-xl bg-neutral-50 p-4 text-sm text-neutral-500">No account logins recorded yet.</p> : <ul className="grid gap-2 md:grid-cols-2">{loginEvents.map((event) => <li key={event.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-neutral-200 bg-[#F8FAF7] p-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#e8f4ed] font-bold uppercase text-[#1F4D3A]">{event.name.slice(0, 1)}</div><div className="min-w-0 flex-1"><p className="truncate font-semibold text-neutral-800">{event.name} <span className="text-sm font-normal capitalize text-neutral-500">· {event.role}</span></p><p className="text-sm text-neutral-500">{event.device} · {event.logged_at} IST</p></div></li>)}</ul>}
      </Panel>

      <Panel title="Members and roles" eyebrow="Access control">
        {!users ? <button type="button" className={actionButton} onClick={() => run(loadUsers)}>Load members</button> : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {users.map((member) => <MemberCard key={member.id} member={member} currentUser={user} session={session} reload={loadUsers} run={run} onError={setError} />)}
          </div>
        )}
      </Panel>
    </section>
  );
}

function downloadCalendar(meeting: ScheduledMeeting, link: string) {
  const start = new Date(`${meeting.starts_at}:00+05:30`);
  const end = new Date(start.getTime() + meeting.duration_minutes * 60_000);
  const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const clean = (value: string) => value.replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  const content = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SRWC//Meetings//EN", "BEGIN:VEVENT", `UID:srwc-${meeting.id}@local`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, `SUMMARY:${clean(meeting.title)}`, `DESCRIPTION:${clean(`Join: ${link}\nPasscode: ${meeting.passcode}`)}`, `URL:${link}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  anchor.download = `${meeting.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "srwc-meeting"}.ics`;
  anchor.click();
  URL.revokeObjectURL(anchor.href);
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-xl bg-white/10 px-3 py-3"><dt className="text-xs font-medium text-[#c8dfd2]">{label}</dt><dd className="mt-1 text-xl font-bold text-white">{value}</dd></div>;
}

function AdminField({ label, htmlFor, message, divided = false, children }: { label: string; htmlFor: string; message: string; divided?: boolean; children: React.ReactNode }) {
  return <div className={divided ? "border-t border-neutral-200 pt-5" : ""}><label htmlFor={htmlFor} className="mb-2 block text-sm font-semibold text-neutral-700">{label}</label><div className="grid gap-2 sm:grid-cols-[1fr_auto]">{children}</div>{message && <p className="mt-2 text-sm font-medium text-[#1F4D3A]" role="status">{message}</p>}</div>;
}

function CreatedMeeting({ created, onStart }: { created: { room: string; link: string; passcode: string }; onStart: () => void }) {
  const invite = `Join SRWC meeting: ${created.link}\nPasscode: ${created.passcode}`;
  return <div className="mt-3 rounded-xl border border-[#7FC4A0]/50 bg-[#edf7f1] p-4 text-sm text-neutral-700"><p className="font-semibold text-[#1F4D3A]">Meeting created</p><p className="mt-1 break-all font-mono">{created.link}</p><p className="mt-1">Passcode: <strong>{created.passcode}</strong></p><div className="mt-3 grid gap-2 sm:flex sm:flex-wrap"><button type="button" className="min-h-11 rounded-xl bg-[#163d30] px-4 py-2 font-semibold text-white shadow-sm hover:bg-[#2c7354]" onClick={onStart}>Start private meeting</button><button type="button" className={actionButton} onClick={() => void navigator.clipboard.writeText(invite)}>Copy invite</button><a className={actionButton} target="_blank" rel="noreferrer" href={whatsappLink(invite)}>Share invite</a></div></div>;
}

function AttendanceList({ attendance }: { attendance: Attendance }) {
  return <div><div className="mb-3 flex items-center justify-between gap-3"><p className="text-sm text-neutral-600">{attendance.day}</p><span className="rounded-full bg-[#e8f4ed] px-2.5 py-1 text-sm font-semibold text-[#1F4D3A]">{attendance.rows.length} joined</span></div>{attendance.rows.length === 0 ? <p className="text-sm text-neutral-500">No attendance recorded yet.</p> : <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto">{attendance.rows.map((row, index) => <li key={`${row.room}-${row.name}-${index}`} className="flex justify-between gap-3 py-3 text-sm"><span className="min-w-0 truncate font-medium">{row.name} <span className="capitalize text-neutral-500">· {row.role}</span></span><span className="shrink-0 text-neutral-500">{row.joined_at}</span></li>)}</ul>}</div>;
}

function MemberCard({ member, currentUser, session, reload, run, onError }: { member: User; currentUser: User; session: string; reload: () => Promise<void>; run: (action: () => Promise<void>) => Promise<void>; onError: (message: string) => void }) {
  return <article className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"><div className="flex items-start gap-3"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#e8f4ed] text-base font-bold uppercase text-[#1F4D3A]">{member.name.slice(0, 1)}</div><div className="min-w-0 flex-1"><h3 className="truncate font-semibold text-neutral-900">{member.name}</h3><p className="truncate text-sm text-neutral-500">{member.phone}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${member.approved ? "bg-[#e8f4ed] text-[#1F4D3A]" : "bg-[#fff3cd] text-[#725c0c]"}`}>{member.approved ? "Approved" : "Pending"}</span></div><label className="mt-4 block text-sm font-semibold text-neutral-600">Role<select value={member.role} disabled={member.id === currentUser.id || !member.approved} onChange={(event) => run(async () => { await call(`/api/users/${member.id}/role`, session, { role: event.target.value }); await reload(); })} className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 capitalize text-neutral-800 disabled:bg-neutral-100">{ROLES.map((role) => <option key={role} value={role}>{role}</option>)}</select></label>{member.id === currentUser.id ? <p className="mt-4 rounded-lg bg-neutral-50 p-3 text-sm text-neutral-500">This is your account. Manage it from the Account tab.</p> : <details className="mt-4 border-t border-neutral-200 pt-3"><summary className="cursor-pointer text-sm font-semibold text-[#1F4D3A]">Manage member</summary><div className="mt-3 space-y-3"><button type="button" className={actionButton} onClick={() => run(async () => { await call(`/api/users/${member.id}/approval`, session, { approved: !member.approved }); await reload(); })}>{member.approved ? "Suspend access" : "Approve member"}</button><MemberPasswordReset member={member} session={session} onError={onError} /></div></details>}</article>;
}

function MemberPasswordReset({ member, session, onError }: { member: User; session: string; onError: (message: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [saved, setSaved] = useState(false);
  if (!editing) return <div><button type="button" className="text-sm font-semibold text-[#1F4D3A] underline underline-offset-4" onClick={() => { setEditing(true); setSaved(false); }}>Reset password</button>{saved && <p className="mt-1 text-sm text-[#1F4D3A]">Temporary password saved.</p>}</div>;
  return <div className="space-y-2"><input className={field} type="password" minLength={8} placeholder="Temporary password" value={temporaryPassword} onChange={(event) => setTemporaryPassword(event.target.value)} /><div className="grid grid-cols-2 gap-2"><button type="button" className={outlineButton} disabled={temporaryPassword.length < 8} onClick={async () => { onError(""); try { await call(`/api/users/${member.id}/password`, session, { new_password: temporaryPassword }); setTemporaryPassword(""); setSaved(true); setEditing(false); } catch (err) { onError(err instanceof Error ? err.message : "Password reset failed"); } }}>Save</button><button type="button" className="min-h-10 rounded-xl px-3 py-2 text-sm font-semibold text-neutral-500 hover:bg-neutral-100" onClick={() => setEditing(false)}>Cancel</button></div></div>;
}
