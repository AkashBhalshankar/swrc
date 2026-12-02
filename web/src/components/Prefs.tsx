"use client";

import { useEffect } from "react";
import { usePrefs } from "@/lib/i18n";

export default function Prefs() {
  const { lang, setLang, large, setLarge, dark, setDark } = usePrefs();

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  const b =
    "rounded-full border border-[#1F4D3A] bg-white/90 px-2.5 py-1 text-xs font-semibold text-[#1F4D3A] shadow hover:bg-[#1F4D3A] hover:text-white";
  return (
    <div className="prefs fixed right-2 top-2 z-50 flex gap-1.5">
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
  );
}
