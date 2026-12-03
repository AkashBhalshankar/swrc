"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { call } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { User } from "@/lib/types";

const field = "min-h-12 w-full rounded-xl border border-neutral-300 bg-white px-4 py-3 text-base text-neutral-900 shadow-sm outline-none transition placeholder:text-neutral-400 focus:border-[#3E8B67] focus:ring-4 focus:ring-[#7FC4A0]/25";

export default function AuthScreen({ onAuth }: { onAuth: (session: string, user: User) => void }) {
  const t = useT();
  const router = useRouter();
  const [section, setSection] = useState<"join" | "account">("join");
  const [accountMode, setAccountMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [room, setRoom] = useState("srwc-main");
  const [passcode, setPasscode] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  function continueAsGuest(event: React.FormEvent) {
    event.preventDefault();
    const meeting = room.trim();
    if (!meeting) return;
    sessionStorage.setItem("srwc_guest_join", JSON.stringify({ room: meeting, name: name.trim(), passcode }));
    router.push(`/join/${encodeURIComponent(meeting)}`);
  }

  async function submitAccount(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await call(
        accountMode === "login" ? "/api/login" : "/api/signup",
        "",
        accountMode === "login" ? { phone, password } : { name, phone, password },
      );
      if (result.pending) {
        setNotice(result.message);
        setAccountMode("login");
        setPassword("");
        return;
      }
      onAuth(result.session, result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative grid min-h-[100dvh] place-items-center overflow-hidden bg-[#FAF7F0] px-3 py-14 text-neutral-900 sm:px-4 sm:py-16">
      <div className="absolute inset-x-0 top-0 h-2 bg-[#163d30]" />
      <div className="absolute -left-28 -top-28 h-80 w-80 rounded-full bg-[#7FC4A0]/20 blur-3xl" />
      <div className="absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-[#F2E3B3]/50 blur-3xl" />

      <section className="relative w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-5 shadow-[0_24px_70px_rgba(31,77,58,0.12)] sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-[#163d30] text-2xl text-white shadow-lg">✝</div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#3E8B67]">Shalom Revival Worship Center</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#163d30]">SRWC Meeting</h1>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-[#eef3ef] p-1" role="tablist" aria-label="Access options">
          <button type="button" role="tab" aria-selected={section === "join"} onClick={() => { setSection("join"); setError(""); }} className={`min-h-11 rounded-lg px-3 py-2 text-sm font-semibold ${section === "join" ? "bg-white text-[#163d30] shadow-sm" : "text-neutral-600"}`}>Join service</button>
          <button type="button" role="tab" aria-selected={section === "account"} onClick={() => { setSection("account"); setError(""); }} className={`min-h-11 rounded-lg px-3 py-2 text-sm font-semibold ${section === "account" ? "bg-white text-[#163d30] shadow-sm" : "text-neutral-600"}`}>Account sign in</button>
        </div>

        {section === "join" ? (
          <form onSubmit={continueAsGuest} className="space-y-4">
            <div className="rounded-xl border border-[#7FC4A0]/40 bg-[#edf7f1] px-4 py-3"><p className="font-semibold text-[#163d30]">No login required</p><p className="mt-0.5 text-sm text-neutral-600">Enter your name and meeting details to join as a guest.</p></div>
            <Field label={t("Your name")} htmlFor="guest-name"><input id="guest-name" className={field} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required /></Field>
            <Field label="Meeting ID" htmlFor="meeting-id"><input id="meeting-id" className={field} autoCapitalize="none" value={room} onChange={(event) => setRoom(event.target.value)} required /></Field>
            <Field label={t("Passcode")} htmlFor="guest-passcode"><input id="guest-passcode" className={field} inputMode="numeric" value={passcode} onChange={(event) => setPasscode(event.target.value)} required /></Field>
            <button className="min-h-12 w-full rounded-xl bg-[#163d30] px-4 py-3 font-semibold text-white shadow-md transition hover:bg-[#2c7354] focus:ring-4 focus:ring-[#7FC4A0]/40">Continue to meeting</button>
          </form>
        ) : (
          <form onSubmit={submitAccount} className="space-y-4">
            <p className="text-sm text-neutral-600">Sign in for administration, ministry tools and your member dashboard.</p>
            {accountMode === "signup" && <Field label={t("Your name")} htmlFor="name"><input id="name" className={field} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required /></Field>}
            <Field label={t("Phone number")} htmlFor="phone"><input id="phone" className={field} inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} required /></Field>
            <Field label={t("Password")} htmlFor="password"><input id="password" className={field} type="password" autoComplete={accountMode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} required /></Field>
            {notice && <p className="rounded-xl bg-[#e8f4ed] px-4 py-3 text-sm text-[#1F4D3A]" role="status">{notice}</p>}
            {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-[#A32D2D]" role="alert">{error}</p>}
            <button disabled={busy} className="min-h-12 w-full rounded-xl bg-[#163d30] px-4 py-3 font-semibold text-white shadow-md transition hover:bg-[#2c7354] focus:ring-4 focus:ring-[#7FC4A0]/40 disabled:cursor-wait disabled:opacity-60">{busy ? "Please wait…" : accountMode === "login" ? t("Log in") : t("Sign up")}</button>
            <button type="button" className="w-full rounded-lg py-2 text-sm font-semibold text-[#1F4D3A] hover:bg-[#edf7f1]" onClick={() => { setAccountMode(accountMode === "login" ? "signup" : "login"); setError(""); setNotice(""); }}>{accountMode === "login" ? t("New here? Sign up") : t("Have an account? Log in")}</button>
            {accountMode === "login" && <details className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm"><summary className="cursor-pointer font-semibold text-[#1F4D3A]">Forgot your password?</summary><p className="mt-2 text-neutral-600">Ask a church administrator to issue a temporary password, then change it from the Account tab.</p></details>}
          </form>
        )}

        <p className="mt-6 border-t border-neutral-200 pt-4 text-center text-sm text-neutral-500">Telugu and English · Guests are welcome</p>
      </section>
    </main>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return <div><label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-neutral-700">{label}</label>{children}</div>;
}
