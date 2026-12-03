"use client";

import { useState } from "react";
import Panel from "@/components/dashboard/Panel";
import { field } from "@/components/dashboard/styles";
import { call } from "@/lib/api";
import type { User } from "@/lib/types";

export default function AccountSecurity({ user, session, onUserChange }: { user: User; session: string; onUserChange: (user: User) => void }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    setError("");
    if (newPassword !== confirmPassword) return setError("New passwords do not match");
    setBusy(true);
    try {
      const result = await call("/api/password/change", session, { current_password: currentPassword, new_password: newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage("Password changed successfully.");
      onUserChange(result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Account details" eyebrow="Profile">
        <dl className="space-y-4 text-base">
          <div><dt className="text-sm font-semibold text-neutral-500">Name</dt><dd className="mt-1 font-medium">{user.name}</dd></div>
          <div><dt className="text-sm font-semibold text-neutral-500">Phone</dt><dd className="mt-1 font-medium">{user.phone}</dd></div>
          <div><dt className="text-sm font-semibold text-neutral-500">Role</dt><dd className="mt-1 font-medium capitalize">{user.role}</dd></div>
          <div><dt className="text-sm font-semibold text-neutral-500">Access</dt><dd className="mt-1 font-medium text-[#1F4D3A]">Approved</dd></div>
        </dl>
      </Panel>
      <Panel title="Change password" eyebrow="Security">
        <form onSubmit={changePassword} className="space-y-4">
          <div><label htmlFor="current-password" className="mb-1.5 block text-sm font-semibold">Current or temporary password</label><input id="current-password" className={field} type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></div>
          <div><label htmlFor="new-password" className="mb-1.5 block text-sm font-semibold">New password</label><input id="new-password" className={field} type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required /></div>
          <div><label htmlFor="confirm-password" className="mb-1.5 block text-sm font-semibold">Confirm new password</label><input id="confirm-password" className={field} type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /></div>
          {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-[#A32D2D]" role="alert">{error}</p>}
          {message && <p className="rounded-xl bg-[#e8f4ed] p-3 text-sm text-[#1F4D3A]" role="status">{message}</p>}
          <button disabled={busy} className="min-h-12 w-full rounded-xl bg-[#163d30] px-5 py-3 font-semibold text-white shadow-md hover:bg-[#2c7354] disabled:opacity-60 sm:w-auto">{busy ? "Saving…" : "Change password"}</button>
        </form>
      </Panel>
    </div>
  );
}
