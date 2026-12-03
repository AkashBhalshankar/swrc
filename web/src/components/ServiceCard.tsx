"use client";

import { useEffect, useState } from "react";
import { call } from "@/lib/api";
import { useT } from "@/lib/i18n";

// Times are IST (church is in Hyderabad). days: 0 = Sunday.
type Svc = { name: string; days: number[]; h: number; m: number; hours: number };
type Scheduled = { id: number; title: string; room: string; starts_at: string; duration_minutes: number };
const ALL = [0, 1, 2, 3, 4, 5, 6];
const SERVICES: Svc[] = [
  { name: "Sunday Worship", days: [0], h: 10, m: 0, hours: 3.5 },
  { name: "Sunday Evening Worship", days: [0], h: 18, m: 0, hours: 1 },
  { name: "Friday Fasting Prayer", days: [5], h: 19, m: 0, hours: 2 },
  { name: "Evening Meeting", days: [1, 2, 3, 4, 6, 0], h: 19, m: 0, hours: 2 },
];
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const IST_MS = 5.5 * 3600_000;
// Start (UTC ms) of the IST day that is `offset` days from now.
function istDayStart(now: number, offset: number) {
  const ist = now + IST_MS;
  return Math.floor(ist / 86400_000) * 86400_000 + offset * 86400_000 - IST_MS;
}

function upcoming(now: number) {
  const out: { name: string; start: number; end: number }[] = [];
  for (let off = -1; off <= 7; off++) {
    const dayStart = istDayStart(now, off);
    const dow = new Date(dayStart + IST_MS).getUTCDay();
    for (const s of SERVICES) {
      if (!s.days.includes(dow)) continue;
      const start = dayStart + (s.h * 60 + s.m) * 60_000;
      out.push({ name: s.name, start, end: start + s.hours * 3600_000 });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

function fmt(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(t / 86400);
  const h = Math.floor((t % 86400) / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return (d ? `${d}d ` : "") + `${h}h ${m}m ${s}s`;
}

export default function ServiceCard() {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  const [scheduled, setScheduled] = useState<Scheduled[]>([]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    call("/api/schedule", "").then(setScheduled).catch(() => {});
  }, []);

  const list = upcoming(now);
  const live = list.find((s) => s.start <= now && now < s.end);
  const next = list.find((s) => s.start > now);
  const nextScheduled = scheduled.find((meeting) => new Date(meeting.starts_at).getTime() >= now);

  return (
    <section className="overflow-hidden rounded-3xl bg-[#163d30] text-white shadow-[0_12px_35px_rgba(22,61,48,0.18)]">
      <div className="space-y-2 p-5 sm:p-6">
      {live ? (
        <>
          <p className="text-xs uppercase tracking-wide text-[#F2E3B3]">{t("Live now")}</p>
          <p className="text-xl font-bold">{live.name}</p>
        </>
      ) : (
        next && (
          <>
            <p className="text-xs uppercase tracking-wide text-[#F2E3B3]">{t("Next service")}</p>
            <p className="text-xl font-bold">{next.name}</p>
            <p className="font-mono text-2xl font-semibold text-[#9bd5b6]">in {fmt(next.start - now)}</p>
          </>
        )
      )}
      </div>
      {nextScheduled && <div className="border-t border-white/10 bg-[#214f3d] px-5 py-4 sm:px-6"><p className="text-xs font-semibold uppercase tracking-wide text-[#b9dbc8]">Scheduled meeting</p><p className="mt-1 font-semibold">{nextScheduled.title}</p><p className="mt-1 text-sm text-[#dcebe3]">{new Date(nextScheduled.starts_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {nextScheduled.duration_minutes} min</p></div>}
      <details className="border-t border-white/10 bg-black/10 px-5 py-4 text-sm text-[#e5f2ea] sm:px-6">
        <summary className="cursor-pointer font-semibold">{t("Weekly schedule")}</summary>
        <ul className="mt-3 space-y-2">
          <li className="flex gap-2"><span className="w-12 shrink-0 text-[#9bd5b6]">Daily</span><span>7:00 PM – 9:00 PM · Evening Meeting</span></li>
          <li className="flex gap-2"><span className="w-12 shrink-0 text-[#9bd5b6]">Fri</span><span>7:00 PM · Fasting Prayer</span></li>
          <li className="flex gap-2"><span className="w-12 shrink-0 text-[#9bd5b6]">Sun</span><span>10:00 AM and 6:00 PM · Worship</span></li>
          <li className="pt-1 text-xs text-[#a9d1bb]">Times in IST ({ALL.map((d) => DAY[d]).join(" ")})</li>
        </ul>
      </details>
    </section>
  );
}

export function useAnnouncement() {
  const [text, setText] = useState("");
  useEffect(() => {
    call("/api/announcement", "")
      .then((d) => setText(d.text ?? ""))
      .catch(() => {});
  }, []);
  return text;
}

export function AnnouncementBanner() {
  const text = useAnnouncement();
  if (!text) return null;
  return (
    <div className="rounded-xl bg-[#F2E3B3] px-4 py-3 text-sm text-[#161A18] shadow">
      📌 {text}
    </div>
  );
}

export function whatsappLink(text: string) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
