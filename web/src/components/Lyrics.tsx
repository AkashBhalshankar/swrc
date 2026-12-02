"use client";

import { useEffect, useState } from "react";
import { useLocalParticipant } from "@livekit/components-react";
import { API, call } from "@/lib/api";

type Song = { id: number; title: string; lang: string; body: string };

export function LyricsView({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center rounded-xl bg-black p-6 text-center">
      <p className="mb-3 text-sm text-[#7FC4A0]">{title}</p>
      <p
        className="whitespace-pre-line text-3xl font-semibold leading-snug text-[#F2E3B3] md:text-5xl"
        style={{ fontFamily: "var(--font-telugu), var(--font-geist-sans), sans-serif" }}
      >
        {text}
      </p>
    </div>
  );
}

const split = (body: string) => body.split(/\n\s*\n/).map((s) => s.trim());

// Slide is published via the lyrics controller's own participant attributes,
// so every client (including late joiners) can read it.
export function LyricsControl({ session }: { session: string }) {
  const { localParticipant } = useLocalParticipant();
  const [songs, setSongs] = useState<Song[]>([]);
  const [song, setSong] = useState<Song | null>(null);
  const [idx, setIdx] = useState(0);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [lang, setLang] = useState("te");
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");

  const slides = song ? split(song.body) : [];

  const load = () =>
    call("/api/songs", session)
      .then(setSongs)
      .catch(() => {});
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function show(s: Song | null, i: number) {
    setSong(s);
    setIdx(i);
    const text = s ? (split(s.body)[i] ?? "") : "";
    localParticipant.setAttributes({ slide: text, slideTitle: s?.title ?? "" });
  }

  async function save() {
    setErr("");
    try {
      await call("/api/songs", session, { title, lang, body });
      setTitle("");
      setBody("");
      setAdding(false);
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    }
  }

  async function remove(id: number) {
    if (!confirm("Delete this song?")) return;
    await fetch(`${API}/api/songs/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${session}` },
    });
    load();
  }

  const btn =
    "rounded-lg bg-[#1F4D3A] px-3 py-1.5 text-sm text-white hover:bg-[#3E8B67] disabled:opacity-40";
  const field =
    "w-full rounded border border-white/20 bg-[#161A18] px-2 py-1 text-sm text-white placeholder:text-neutral-400";

  return (
    <div className="space-y-3 text-sm">
      <div className="flex gap-2">
        <button className={btn} onClick={() => setAdding(!adding)}>
          {adding ? "Cancel" : "+ Add song"}
        </button>
        <button className={btn} onClick={() => show(null, 0)}>
          Clear screen
        </button>
      </div>

      {adding && (
        <div className="space-y-2">
          <input
            className={field}
            placeholder="Song title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <select className={field} value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="te">Telugu</option>
            <option value="en">English</option>
          </select>
          <textarea
            className={field}
            rows={8}
            placeholder={"Paste lyrics.\nLeave a blank line between slides."}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          {err && <p className="text-[#F09595]">{err}</p>}
          <button className={btn} onClick={save}>
            Save song
          </button>
        </div>
      )}

      {song ? (
        <div className="space-y-2 rounded-lg bg-black/30 p-2">
          <p className="font-semibold text-[#7FC4A0]">
            {song.title} · slide {idx + 1}/{slides.length}
          </p>
          <p className="whitespace-pre-line text-[#F2E3B3]">{slides[idx]}</p>
          <div className="flex gap-2">
            <button className={btn} disabled={idx === 0} onClick={() => show(song, idx - 1)}>
              ‹ Prev
            </button>
            <button
              className={btn}
              disabled={idx >= slides.length - 1}
              onClick={() => show(song, idx + 1)}
            >
              Next ›
            </button>
          </div>
        </div>
      ) : (
        <p className="text-neutral-400">Pick a song to show it to everyone.</p>
      )}

      <ul className="space-y-1">
        {songs.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <button
              className="flex-1 truncate rounded bg-white/5 px-2 py-1 text-left hover:bg-white/10"
              onClick={() => show(s, 0)}
            >
              {s.title}
            </button>
            <button className="text-xs text-[#F09595]" onClick={() => remove(s.id)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
