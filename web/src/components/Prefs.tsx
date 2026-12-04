"use client";

import { useEffect } from "react";
import { usePrefs } from "@/lib/i18n";

export default function Prefs() {
  const { lang, setLang, large, setLarge, dark, setDark } = usePrefs();

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  const b =
    "grid min-h-10 min-w-10 place-items-center rounded-xl border border-white/30 bg-white/95 px-3 py-2 text-sm font-semibold text-[#1F4D3A] shadow-sm backdrop-blur transition hover:bg-[#edf7f1]";
  return (
    <div className="prefs fixed right-2 top-2 z-[90] hidden rounded-2xl bg-[#163d30]/90 p-1 shadow-lg backdrop-blur sm:block">
      <div className="flex gap-1">
      <button className={b} onClick={() => setLang(lang === "en" ? "te" : "en")}>
        {lang === "en" ? "తెలుగు" : "English"}
      </button>
      <button className={b} onClick={() => setLarge(!large)} aria-label="Large text">
        {large ? "A−" : "A+"}
      </button>
      <button className={b} onClick={() => setDark(!dark)} aria-label="Dark mode">
        {dark ? "☀" : "☾"}
      </button>
      </div>
    </div>
  );
}
