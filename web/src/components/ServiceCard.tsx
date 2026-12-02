"use client";

import { useEffect, useState } from "react";
import { call } from "@/lib/api";
import { useT } from "@/lib/i18n";

// Times are IST (church is in Hyderabad). days: 0 = Sunday.
type Svc = { name: string; days: number[]; h: number; m: number; hours: number };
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
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return null;

  const list = upcoming(now);
  const live = list.find((s) => s.start <= now && now < s.end);
  const next = list.find((s) => s.start > now);

  return (
    <div className="space-y-2 rounded-2xl bg-[#1F4D3A] p-5 text-white shadow">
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
            <p className="font-mono text-2xl text-[#7FC4A0]">in {fmt(next.start - now)}</p>
          </>
        )
      )}
      <details className="text-sm text-[#e5f2ea]">
        <summary className="cursor-pointer">{t("Weekly schedule")}</summary>
        <ul className="mt-2 space-y-1">
          <li>Daily · 7:00 PM – 9:00 PM · Evening Meeting</li>
          <li>Fri · 7:00 PM · Fasting Prayer</li>
          <li>Sun · 10:00 AM and 6:00 PM · Worship</li>
          <li className="text-xs text-[#a9d1bb]">Times in IST ({ALL.map((d) => DAY[d]).join(" ")})</li>
        </ul>
      </details>
    </div>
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
