"use client";

import { useEffect, useState } from "react";
import AccountSecurity from "@/components/dashboard/AccountSecurity";
import AdminServices, { type AdminSection } from "@/components/dashboard/AdminServices";
import JoinService from "@/components/dashboard/JoinService";
import Panel from "@/components/dashboard/Panel";
import { OfferingCard } from "@/components/Offering";
import { PrayerBox, PrayerList } from "@/components/Prayer";
import type { Conn } from "@/components/RoomShell";
import ServiceCard, { AnnouncementBanner } from "@/components/ServiceCard";
import { usePrefs } from "@/lib/i18n";
import type { User } from "@/lib/types";

type DashboardTab = "overview" | "ministry" | "account" | `admin-${AdminSection}`;

const TAB_LABELS: Record<DashboardTab, string> = {
  overview: "Overview",
  ministry: "Ministry",
  account: "Account",
  "admin-overview": "Overview",
  "admin-meetings": "Meetings",
  "admin-people": "People & roles",
  "admin-ministry": "Ministry",
  "admin-reports": "Reports",
  "admin-security": "Security",
  "admin-settings": "Settings",
};

const ADMIN_TABS: DashboardTab[] = ["admin-overview", "admin-meetings", "admin-people", "admin-ministry", "admin-reports", "admin-security", "admin-settings"];

export default function Dashboard({
  user,
  session,
  onJoin,
  onLogout,
  onUserChange,
}: {
  user: User;
  session: string;
  onJoin: (connection: Conn) => void;
  onLogout: () => void;
  onUserChange: (user: User) => void;
}) {
  const [tab, setTab] = useState<DashboardTab>(user.must_change_password ? "account" : user.role === "admin" ? "admin-overview" : "overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const { lang, setLang, large, setLarge, dark, setDark } = usePrefs();
  const tabs: DashboardTab[] = user.must_change_password
    ? ["account"]
    : user.role === "admin"
      ? ADMIN_TABS
      : ["overview", "ministry", "account"];
  const adminSection = tab.startsWith("admin-") ? tab.slice(6) as AdminSection : "overview";

  useEffect(() => {
    document.body.classList.add("srwc-dashboard-active");
    return () => document.body.classList.remove("srwc-dashboard-active");
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setMobileMenuOpen(false);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", close);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", close);
    };
  }, [mobileMenuOpen]);

  function selectTab(item: DashboardTab) {
    setTab(item);
    setMobileMenuOpen(false);
    setMobileSettingsOpen(false);
  }

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-[80] h-[4.25rem] border-b border-white/10 bg-[#163d30] text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#FAF7F0] text-xl text-[#1F4D3A] sm:h-11 sm:w-11 sm:text-2xl">✝</div>
            <div className="min-w-0">
              <p className="truncate text-base font-bold sm:text-lg">SRWC Services</p>
              <p className="hidden truncate text-sm text-[#cce3d6] min-[420px]:block">Shalom Revival Worship Center</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <details className="group relative hidden lg:block">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-white/40 px-3 py-2 text-sm font-semibold transition hover:bg-white hover:text-[#1F4D3A] [&::-webkit-details-marker]:hidden" aria-label="Open appearance settings"><span className="text-lg" aria-hidden="true">⚙</span><span className="hidden xl:inline">Settings</span></summary>
              <div className="absolute right-0 top-full z-[110] mt-2 w-64 rounded-2xl border border-neutral-200 bg-white p-3 text-neutral-800 shadow-2xl">
                <p className="px-1 pb-2 text-sm font-bold text-[#163d30]">Appearance & language</p>
                <button type="button" onClick={() => setLang(lang === "en" ? "te" : "en")} className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-[#edf7f1]"><span>Language</span><span className="text-neutral-500">{lang === "en" ? "Telugu" : "English"}</span></button>
                <button type="button" onClick={() => setLarge(!large)} className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-[#edf7f1]"><span>Text size</span><span className="text-neutral-500">{large ? "Large" : "Standard"}</span></button>
                <button type="button" onClick={() => setDark(!dark)} className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-[#edf7f1]"><span>Theme</span><span className="text-neutral-500">{dark ? "Dark" : "Light"}</span></button>
              </div>
            </details>
            <button type="button" onClick={() => { setMobileSettingsOpen(false); setMobileMenuOpen(true); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/40 px-3 py-2 text-sm font-semibold lg:hidden" aria-expanded={mobileMenuOpen} aria-controls="mobile-dashboard-menu" aria-label="Open navigation menu"><span className="text-xl leading-none">☰</span><span className="hidden min-[390px]:inline">Menu</span></button>
            <button onClick={onLogout} className="hidden min-h-11 shrink-0 rounded-xl border border-white/40 px-4 py-2 text-sm font-semibold transition hover:bg-white hover:text-[#1F4D3A] lg:block">Log out</button>
          </div>
        </div>
      </header>

      {mobileMenuOpen && <div className="fixed inset-0 z-[100] lg:hidden" role="dialog" aria-modal="true" aria-label="Dashboard navigation">
        <button type="button" className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" onClick={() => { setMobileMenuOpen(false); setMobileSettingsOpen(false); }} aria-label="Close navigation menu" />
        <aside id="mobile-dashboard-menu" className="absolute inset-y-0 right-0 flex w-[min(21rem,88vw)] flex-col bg-white text-neutral-800 shadow-2xl">
          <div className="flex items-center justify-between border-b border-neutral-200 px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
            <div><p className="font-bold text-[#163d30]">SRWC Services</p><p className="text-sm capitalize text-neutral-500">{user.role} account</p></div>
            <button type="button" onClick={() => { setMobileMenuOpen(false); setMobileSettingsOpen(false); }} className="grid h-11 w-11 place-items-center rounded-xl bg-neutral-100 text-2xl text-neutral-700" aria-label="Close navigation menu">×</button>
          </div>
          <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Mobile dashboard sections">
            {mobileSettingsOpen ? <>
              <button type="button" onClick={() => setMobileSettingsOpen(false)} className="mb-2 flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-[#1F4D3A] hover:bg-[#edf7f1]">‹ Back to menu</button>
              <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3">
                <h2 className="text-lg font-bold text-[#163d30]">App settings</h2>
                <p className="mt-1 text-sm text-neutral-500">Language, readability and appearance</p>
                <div className="mt-5 space-y-5">
                  <div><p className="mb-2 text-sm font-semibold text-neutral-700">Language</p><div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setLang("en")} className={`min-h-11 rounded-xl px-3 py-2 font-semibold ${lang === "en" ? "bg-[#163d30] text-white" : "border border-neutral-300 bg-white"}`}>English</button><button type="button" onClick={() => setLang("te")} lang="te" className={`min-h-11 rounded-xl px-3 py-2 font-semibold ${lang === "te" ? "bg-[#163d30] text-white" : "border border-neutral-300 bg-white"}`}>తెలుగు</button></div></div>
                  <div><p className="mb-2 text-sm font-semibold text-neutral-700">Text size</p><div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setLarge(false)} className={`min-h-11 rounded-xl px-3 py-2 font-semibold ${!large ? "bg-[#163d30] text-white" : "border border-neutral-300 bg-white"}`}>Standard</button><button type="button" onClick={() => setLarge(true)} className={`min-h-11 rounded-xl px-3 py-2 font-semibold ${large ? "bg-[#163d30] text-white" : "border border-neutral-300 bg-white"}`}>Large</button></div></div>
                  <div><p className="mb-2 text-sm font-semibold text-neutral-700">Theme</p><div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setDark(false)} className={`min-h-11 rounded-xl px-3 py-2 font-semibold ${!dark ? "bg-[#163d30] text-white" : "border border-neutral-300 bg-white"}`}>Light</button><button type="button" onClick={() => setDark(true)} className={`min-h-11 rounded-xl px-3 py-2 font-semibold ${dark ? "bg-[#163d30] text-white" : "border border-neutral-300 bg-white"}`}>Dark</button></div></div>
                </div>
              </div>
            </> : <>
              {tabs.map((item) => <button key={item} type="button" onClick={() => selectTab(item)} className={`flex min-h-12 w-full items-center justify-between rounded-xl px-4 py-3 text-left text-base font-semibold ${tab === item ? "bg-[#163d30] text-white" : "text-neutral-700 hover:bg-[#edf7f1]"}`}><span>{TAB_LABELS[item]}</span>{tab === item && <span aria-hidden="true">✓</span>}</button>)}
              <button type="button" onClick={() => setMobileSettingsOpen(true)} className="flex min-h-12 w-full items-center justify-between border-t border-neutral-200 px-4 py-3 text-left text-base font-semibold text-neutral-700 hover:bg-[#edf7f1]"><span>App settings</span><span className="text-neutral-400" aria-hidden="true">⚙</span></button>
            </>}
          </nav>
          <div className="border-t border-neutral-200 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"><p className="mb-3 truncate text-sm text-neutral-500">Signed in as <strong className="text-neutral-700">{user.name}</strong></p><button type="button" onClick={onLogout} className="min-h-12 w-full rounded-xl border border-red-200 px-4 py-3 text-left font-semibold text-[#A32D2D]">Log out</button></div>
        </aside>
      </div>}

      <main className="min-h-[100dvh] overflow-x-clip bg-[linear-gradient(180deg,#eef4ef_0,#f7f8f6_18rem)] text-neutral-800">
      <div className="h-[4.25rem]" aria-hidden="true" />
      <div className="mx-auto max-w-7xl space-y-6 px-3 py-6 sm:px-6 lg:px-8 lg:py-8">
        <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#3E8B67]">Church dashboard</p>
            <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-[#1F4D3A] sm:text-4xl">Welcome, {user.name}</h1>
            <p className="mt-2 max-w-2xl text-base text-neutral-600">Join services and access the church tools available to your role.</p>
          </div>
          <span className="w-fit rounded-full bg-[#F2E3B3] px-3 py-1.5 text-sm font-semibold capitalize text-[#51461f]">{user.role}</span>
        </section>

        {user.must_change_password && <p className="rounded-2xl border border-[#d8c36b] bg-[#fff8d8] px-5 py-4 text-base text-[#51461f]" role="alert">An administrator issued a temporary password. Change it before using church services.</p>}

        {user.must_change_password ? <AccountSecurity user={user} session={session} onUserChange={onUserChange} /> : user.role === "admin" ? (
          <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <nav className="hidden grid-cols-1 gap-1 rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-sm lg:sticky lg:top-20 lg:grid" aria-label="Administration sections">
              {tabs.map((item) => <button key={item} type="button" onClick={() => setTab(item)} className={`min-h-11 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${tab === item ? "bg-[#163d30] text-white shadow-sm" : "text-neutral-600 hover:bg-[#edf7f1] hover:text-[#1F4D3A]"}`}>{TAB_LABELS[item]}</button>)}
            </nav>
            <div className="min-w-0 space-y-6">
              <div><p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#3E8B67]">Admin controls</p><h2 className="mt-1 text-2xl font-bold text-[#1F4D3A]">{TAB_LABELS[tab]}</h2></div>
              <AdminServices user={user} session={session} onJoin={onJoin} section={adminSection} />
              {adminSection === "security" && <AccountSecurity user={user} session={session} onUserChange={onUserChange} />}
            </div>
          </div>
        ) : <>
          <nav className="hidden w-fit gap-1 rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-sm lg:sticky lg:top-20 lg:z-30 lg:flex" aria-label="Dashboard sections">
            {tabs.map((item) => <button key={item} type="button" onClick={() => setTab(item)} className={`min-h-11 rounded-xl px-4 py-2 text-sm font-semibold transition sm:text-base ${tab === item ? "bg-[#163d30] text-white shadow-sm" : "text-neutral-600 hover:bg-[#edf7f1] hover:text-[#1F4D3A]"}`}>{TAB_LABELS[item]}</button>)}
          </nav>
          {tab === "overview" && <div className="space-y-6"><AnnouncementBanner /><div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(22rem,0.95fr)]"><ServiceCard /><JoinService user={user} session={session} onJoin={onJoin} /></div></div>}
          {tab === "ministry" && <div className="space-y-6">{user.role === "pastor" ? <><div><p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#3E8B67]">Pastoral care</p><h2 className="text-2xl font-bold text-[#1F4D3A]">Prayer requests</h2><p className="mt-1 text-base text-neutral-600">Review member requests and mark them after prayer.</p></div><Panel title="Member prayer requests" eyebrow="Confidential"><PrayerList session={session} /></Panel></> : <><div><p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#3E8B67]">Member services</p><h2 className="text-2xl font-bold text-[#1F4D3A]">Prayer and giving</h2><p className="mt-1 text-base text-neutral-600">Submit a prayer request or access church offering details.</p></div><div className="grid gap-6 md:grid-cols-2"><PrayerBox /><OfferingCard /></div></>}</div>}
          {tab === "account" && <AccountSecurity user={user} session={session} onUserChange={onUserChange} />}
        </>}

        <footer className="border-t border-[#1F4D3A]/10 py-5 text-center text-sm text-neutral-500">SRWC digital services · Hyderabad</footer>
      </div>
      </main>
    </>
  );
}
