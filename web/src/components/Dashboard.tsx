"use client";

import { useState } from "react";
import AccountSecurity from "@/components/dashboard/AccountSecurity";
import AdminServices from "@/components/dashboard/AdminServices";
import JoinService from "@/components/dashboard/JoinService";
import Panel from "@/components/dashboard/Panel";
import { OfferingCard } from "@/components/Offering";
import { PrayerBox, PrayerList } from "@/components/Prayer";
import type { Conn } from "@/components/RoomShell";
import ServiceCard, { AnnouncementBanner } from "@/components/ServiceCard";
import type { User } from "@/lib/types";

type DashboardTab = "overview" | "ministry" | "admin" | "account";

const TAB_LABELS: Record<DashboardTab, string> = {
  overview: "Overview",
  ministry: "Ministry",
  admin: "Administration",
  account: "Account",
};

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
  const [tab, setTab] = useState<DashboardTab>(user.must_change_password ? "account" : "overview");
  const tabs: DashboardTab[] = user.must_change_password
    ? ["account"]
    : user.role === "admin"
      ? ["overview", "admin", "account"]
      : ["overview", "ministry", "account"];

  return (
    <main className="min-h-[100dvh] overflow-x-hidden bg-[linear-gradient(180deg,#eef4ef_0,#f7f8f6_18rem)] text-neutral-800">
      <header className="border-b border-white/10 bg-[#163d30] text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 pb-3 pt-14 sm:gap-4 sm:px-6 sm:py-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#FAF7F0] text-xl text-[#1F4D3A] sm:h-11 sm:w-11 sm:text-2xl">✝</div>
            <div className="min-w-0">
              <p className="truncate text-base font-bold sm:text-lg">SRWC Services</p>
              <p className="hidden truncate text-sm text-[#cce3d6] min-[420px]:block">Shalom Revival Worship Center</p>
            </div>
          </div>
          <button onClick={onLogout} className="min-h-11 shrink-0 rounded-xl border border-white/40 px-3 py-2 text-sm font-semibold transition hover:bg-white hover:text-[#1F4D3A] sm:mr-36 sm:px-4">Log out</button>
        </div>
      </header>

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

        <nav className="grid grid-cols-2 gap-1 rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-sm sm:flex sm:w-fit" aria-label="Dashboard sections">
          {tabs.map((item) => <button key={item} type="button" onClick={() => setTab(item)} className={`min-h-11 rounded-xl px-4 py-2 text-sm font-semibold transition sm:text-base ${tab === item ? "bg-[#163d30] text-white shadow-sm" : "text-neutral-600 hover:bg-[#edf7f1] hover:text-[#1F4D3A]"}`}>{TAB_LABELS[item]}</button>)}
        </nav>

        {tab === "overview" && !user.must_change_password && (
          <div className="space-y-6">
            <AnnouncementBanner />
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(22rem,0.95fr)]">
              <ServiceCard />
              <JoinService user={user} session={session} onJoin={onJoin} />
            </div>
          </div>
        )}

        {tab === "ministry" && !user.must_change_password && (
          <div className="space-y-6">
            {user.role === "pastor" ? (
              <><div><p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#3E8B67]">Pastoral care</p><h2 className="text-2xl font-bold text-[#1F4D3A]">Prayer requests</h2><p className="mt-1 text-base text-neutral-600">Review member requests and mark them after prayer.</p></div><Panel title="Member prayer requests" eyebrow="Confidential"><PrayerList session={session} /></Panel></>
            ) : (
              <><div><p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#3E8B67]">Member services</p><h2 className="text-2xl font-bold text-[#1F4D3A]">Prayer and giving</h2><p className="mt-1 text-base text-neutral-600">Submit a prayer request or access church offering details.</p></div><div className="grid gap-6 md:grid-cols-2"><PrayerBox /><OfferingCard /></div></>
            )}
          </div>
        )}

        {tab === "admin" && user.role === "admin" && !user.must_change_password && <AdminServices user={user} session={session} onJoin={onJoin} />}
        {tab === "account" && <AccountSecurity user={user} session={session} onUserChange={onUserChange} />}

        <footer className="border-t border-[#1F4D3A]/10 py-5 text-center text-sm text-neutral-500">SRWC digital services · Hyderabad</footer>
      </div>
    </main>
  );
}
