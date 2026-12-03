"use client";

import { useState } from "react";
import { API, call } from "@/lib/api";
import { useT } from "@/lib/i18n";

const input =
  "w-full rounded-lg border border-[#1F4D3A]/30 bg-white px-3 py-2 text-neutral-900 outline-none focus:border-[#1F4D3A]";

export function PrayerBox() {
  const t = useT();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      await call("/api/prayers", "", { name, text });
      setText("");
      setMsg(t("Sent. We will pray for you."));
    } catch (er) {
      setErr(er instanceof Error ? er.message : "Failed");
    }
  }

  return (
    <section className="w-full rounded-3xl border border-neutral-200 bg-white p-5 text-neutral-800 shadow-[0_8px_30px_rgba(31,77,58,0.06)] sm:p-6">
      <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#3E8B67]">Pastoral care</p>
      <h3 className="mt-1 text-xl font-bold text-[#1F4D3A]">🙏 {t("Prayer request")}</h3>
      <p className="mt-1 text-sm text-neutral-600">Share your request privately with the church prayer team.</p>
      <form onSubmit={send} className="mt-3 space-y-2">
        <input
          className={input}
          placeholder={t("Your name (optional)")}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <textarea
          className={input}
          rows={3}
          maxLength={500}
          placeholder={t("How can we pray for you?")}
          value={text}
          onChange={(e) => setText(e.target.value)}
          required
        />
        {err && <p className="text-sm text-[#A32D2D]">{err}</p>}
        {msg && <p className="text-sm text-[#3E8B67]">{msg}</p>}
        <button className="min-h-11 w-full rounded-xl bg-[#163d30] py-2 font-semibold text-white shadow-sm hover:bg-[#2c7354]">
          {t("Send")}
        </button>
      </form>
    </section>
  );
}

type Prayer = { id: number; name: string; text: string; created_at: string; done: number };

export function PrayerList({ session }: { session: string }) {
  const [items, setItems] = useState<Prayer[] | null>(null);
  const load = async () => setItems(await call("/api/prayers", session));

  async function act(id: number, method: "POST" | "DELETE") {
    await fetch(`${API}/api/prayers/${id}${method === "POST" ? "/done" : ""}`, {
      method,
      headers: { Authorization: `Bearer ${session}` },
    });
    load();
  }

  const small =
    "rounded-lg border border-[#1F4D3A] px-3 py-2 text-sm font-medium text-[#1F4D3A] hover:bg-[#1F4D3A] hover:text-white";

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-[#1F4D3A]">
        Prayer requests
      </p>
      {!items ? (
        <button className={small} onClick={load}>
          Show requests
        </button>
      ) : items.length === 0 ? (
        <p className="text-xs text-neutral-600">None yet.</p>
      ) : (
        <ul className="max-h-60 space-y-2 overflow-y-auto">
          {items.map((p) => (
            <li
              key={p.id}
              className={`rounded-lg bg-white p-2 text-xs text-neutral-800 ${p.done ? "opacity-50" : ""}`}
            >
              <p className="whitespace-pre-line">{p.text}</p>
              <p className="mt-1 text-neutral-500">
                {p.name || "Anonymous"} · {p.created_at}
              </p>
              <div className="mt-1 flex gap-3">
                {!p.done && (
                  <button className="text-[#1F4D3A] underline" onClick={() => act(p.id, "POST")}>
                    Mark prayed
                  </button>
                )}
                <button className="text-[#A32D2D] underline" onClick={() => act(p.id, "DELETE")}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
