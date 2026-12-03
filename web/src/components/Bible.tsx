"use client";

import { useEffect, useState } from "react";
import { useLocalParticipant } from "@livekit/components-react";

type Book = { id: string; en: string; te: string; chapters: number };
type Lang = "en" | "te" | "both";

const cache = new Map<string, string[][]>();
async function loadBook(lang: "en" | "te", id: string) {
  const key = `${lang}/${id}`;
  if (!cache.has(key)) {
    const res = await fetch(`/bible/${lang}/${id}.json`);
    cache.set(key, await res.json());
  }
  return cache.get(key)!;
}

const TE_FONT = { fontFamily: "var(--font-telugu), var(--font-geist-sans), sans-serif" };

// Readers can browse. Pastor, lyrics team and admin can put a verse on everyone's screen
// (same mechanism as lyrics: published through the sender's participant attributes).
export function BiblePanel({ canShow }: { canShow: boolean }) {
  const { localParticipant } = useLocalParticipant();
  const [books, setBooks] = useState<Book[]>([]);
  const [lang, setLang] = useState<Lang>("both");
  const [bookId, setBookId] = useState("JHN");
  const [chapter, setChapter] = useState(3);
  const [en, setEn] = useState<string[]>([]);
  const [te, setTe] = useState<string[]>([]);
  const [cur, setCur] = useState<number | null>(null);

  useEffect(() => {
    fetch("/bible/index.json")
      .then((r) => r.json())
      .then(setBooks);
  }, []);

  useEffect(() => {
    let dead = false;
    Promise.all([loadBook("en", bookId), loadBook("te", bookId)]).then(([e, t]) => {
      if (dead) return;
      setEn(e[chapter - 1] ?? []);
      setTe(t[chapter - 1] ?? []);
    });
    return () => {
      dead = true;
    };
  }, [bookId, chapter]);

  const book = books.find((b) => b.id === bookId);
  const count = Math.max(en.length, te.length);

  function show(i: number | null) {
    setCur(i);
    if (i === null || !book) {
      localParticipant.setAttributes({ slide: "", slideTitle: "" });
      return;
    }
    const ref = (l: "en" | "te") => `${book[l]} ${chapter}:${i + 1}`;
    let text: string;
    let title: string;
    if (lang === "en") {
      text = en[i];
      title = ref("en");
    } else if (lang === "te") {
      text = te[i];
      title = ref("te");
    } else {
      text = `${te[i] ?? ""}\n\n${en[i] ?? ""}`;
      title = `${ref("te")} · ${ref("en")}`;
    }
    localParticipant.setAttributes({ slide: text ?? "", slideTitle: title });
  }

  const sel =
    "min-h-11 w-full rounded-xl border border-[#68736d] bg-[#111512] px-3 py-2 text-base text-white shadow-sm outline-none focus:border-[#7FC4A0] focus:ring-2 focus:ring-[#7FC4A0]/30";
  const btn =
    "rounded-lg bg-[#1F4D3A] px-3 py-1.5 text-sm text-white hover:bg-[#3E8B67] disabled:opacity-40";

  return (
    <div className="space-y-3 text-sm">
      <div className="flex gap-1">
        {(["en", "te", "both"] as Lang[]).map((l) => (
          <button
            key={l}
            onClick={() => setLang(l)}
            className={`rounded-full border px-3 py-1 ${
              lang === l ? "border-[#F2E3B3] bg-[#F2E3B3] text-[#161A18]" : "border-white/30"
            }`}
          >
            {l === "en" ? "English" : l === "te" ? "తెలుగు" : "Both"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
        <label className="min-w-0 text-sm font-semibold text-neutral-200">Book
        <select
          aria-label="Bible book"
          className={`${sel} mt-1`}
          value={bookId}
          onChange={(e) => {
            show(null);
            setBookId(e.target.value);
            setChapter(1);
          }}
        >
          {books.map((b) => (
            <option key={b.id} value={b.id}>
              {lang === "te" ? b.te : b.en}
            </option>
          ))}
        </select></label>
        <label className="text-sm font-semibold text-neutral-200">Chapter
        <select
          aria-label="Bible chapter"
          className={`${sel} mt-1`}
          value={chapter}
          onChange={(e) => {
            show(null);
            setChapter(Number(e.target.value));
          }}
        >
          {Array.from({ length: book?.chapters ?? 1 }, (_, i) => i + 1).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select></label>
      </div>

      {canShow && (
        <div className="flex flex-wrap gap-2">
          <button className={btn} disabled={cur === null || cur === 0} onClick={() => show((cur ?? 1) - 1)}>
            ‹ Prev
          </button>
          <button
            className={btn}
            disabled={cur !== null && cur >= count - 1}
            onClick={() => show(cur === null ? 0 : cur + 1)}
          >
            Next ›
          </button>
          <button className={btn} onClick={() => show(null)}>
            Clear screen
          </button>
        </div>
      )}

      <ol className="space-y-2">
        {Array.from({ length: count }, (_, i) => (
          <li
            key={i}
            className={`rounded-lg p-2 ${cur === i ? "bg-[#F2E3B3]/20 ring-1 ring-[#F2E3B3]" : "bg-white/5"}`}
          >
            <div className="flex items-start gap-2">
              <span className="w-6 shrink-0 text-xs text-[#7FC4A0]">{i + 1}</span>
              <div className="flex-1 space-y-1">
                {lang !== "en" && <p style={TE_FONT}>{te[i]}</p>}
                {lang !== "te" && <p className="text-neutral-300">{en[i]}</p>}
              </div>
              {canShow && (
                <button className="shrink-0 text-xs text-[#F2E3B3] underline" onClick={() => show(i)}>
                  Show
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="text-xs text-neutral-500">
        English: World English Bible (public domain). Telugu: Indian Revised Version © Bridge
        Connectivity Solutions, CC BY-SA 4.0.
      </p>
    </div>
  );
}
