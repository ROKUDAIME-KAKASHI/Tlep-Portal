import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Check, Lock } from "lucide-react";
import { api, ApiError } from "@/lib/api";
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
      const r = await api<{ user: { role: string } }>("/api/password", {
        body: { old, new: pw, again },
      });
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
    <SpotlightCard className="mx-auto mt-10 max-w-md p-7">
      <div className="mb-4 grid h-10 w-10 place-items-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700">
        <Lock className="h-5 w-5" />
      </div>
      <h1 className="text-xl font-bold tracking-tight text-[#0b244f]">
        {user?.must_change ? "Choose your own password" : "Change password"}
      </h1>
      {user?.must_change && (
        <p className="mt-1 text-sm text-slate-500">The one you were given works only for this first sign-in.</p>
      )}
      <form onSubmit={onSubmit} className="mt-5 grid gap-3.5">
        <label className="grid gap-1 text-xs font-semibold text-slate-600">
          Present password
          <Input type="password" value={old} onChange={(e) => setOld(e.target.value)} required autoComplete="current-password" />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-slate-600">
          New password
          <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={shortest} required autoComplete="new-password" />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-slate-600">
          New password again
          <Input type="password" value={again} onChange={(e) => setAgain(e.target.value)} minLength={shortest} required autoComplete="new-password" />
        </label>
        <Button type="submit" disabled={busy} className="mt-1">
          <Check className="h-4 w-4" />
          {busy ? "Saving…" : "Save password"}
        </Button>
        <p className="text-xs text-slate-500">At least {shortest} characters.</p>
      </form>
    </SpotlightCard>
  );
}
