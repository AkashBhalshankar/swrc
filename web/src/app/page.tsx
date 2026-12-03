"use client";

import { useCallback, useEffect, useState } from "react";
import AuthScreen from "@/components/AuthScreen";
import Dashboard from "@/components/Dashboard";
import RoomShell, { type Conn } from "@/components/RoomShell";
import { call } from "@/lib/api";
import type { User } from "@/lib/types";

export default function Home() {
  const [session, setSession] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [conn, setConn] = useState<Conn | null>(null);

  const logout = useCallback(() => {
    localStorage.removeItem("session");
    setSession("");
    setUser(null);
  }, []);

  useEffect(() => {
    async function restoreSession() {
      const saved = localStorage.getItem("session") ?? "";
      if (saved) {
        try {
          const currentUser = await call("/api/me", saved);
          setSession(saved);
          setUser(currentUser);
        } catch {
          localStorage.removeItem("session");
        }
      }
      setReady(true);
    }

    void restoreSession();
  }, []);

  if (!ready) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#FAF7F0] px-4">
        <div className="text-center text-[#1F4D3A]" role="status">
          <div className="mx-auto mb-4 h-10 w-10 animate-pulse rounded-full bg-[#1F4D3A]" />
          <p className="font-semibold">Opening SRWC Meeting…</p>
        </div>
      </main>
    );
  }

  if (conn && user) {
    return <RoomShell conn={conn} session={session} onLeave={() => setConn(null)} />;
  }

  if (!user) {
    return (
      <AuthScreen
        onAuth={(nextSession, nextUser) => {
          localStorage.setItem("session", nextSession);
          setSession(nextSession);
          setUser(nextUser);
        }}
      />
    );
  }

  return (
    <Dashboard
      user={user}
      session={session}
      onJoin={setConn}
      onLogout={logout}
      onUserChange={setUser}
    />
  );
}
