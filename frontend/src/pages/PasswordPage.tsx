import * as React from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError, setTabToken } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function PasswordPage() {
  const { user, shortest, refreshUser, toast } = useApp();
  const nav = useNavigate();
  const [old, setOld] = React.useState("");
  const [pw, setPw] = React.useState("");
  const [again, setAgain] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ user: { role: string }; token?: string }>("/api/password", {
        body: { old, new: pw, again },
      });
      if (r.token) setTabToken(r.token);
      await refreshUser();
      toast("Your password is changed.", "success");
      nav(r.user.role === "office" ? "/office" : "/department");
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not change password.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SpotlightCard className="mx-auto max-w-[440px] p-5 sm:mt-8 sm:p-8">
      <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em] text-[#12408f]">
        {user?.must_change ? "Choose your own password" : "Change password"}
      </h1>
      {user?.must_change && (
        <p className="mt-1 text-sm text-slate-600">The one you were given works only for this first sign-in.</p>
      )}
      <form onSubmit={onSubmit} className="mt-5 grid gap-3.5">
        <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
          Present password
          <Input type="password" value={old} onChange={(e) => setOld(e.target.value)} required autoComplete="current-password" />
        </label>
        <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
          <span>New password <span className="font-normal text-slate-600">(at least {shortest} characters)</span></span>
          <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={shortest} required autoComplete="new-password" />
        </label>
        <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
          New password again
          <Input type="password" value={again} onChange={(e) => setAgain(e.target.value)} minLength={shortest} required autoComplete="new-password" />
        </label>
        <Button type="submit" disabled={busy} className="mt-1">
          {busy ? "Saving…" : "Save password"}
        </Button>
      </form>
    </SpotlightCard>
  );
}
