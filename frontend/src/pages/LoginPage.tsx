import * as React from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Eye, EyeOff, Workflow } from "lucide-react";
import { api, ApiError, setTabToken } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { LoginScene } from "@/components/LoginScene";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const { user, term, refreshUser, toast } = useApp();
  const nav = useNavigate();
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [show, setShow] = React.useState(false);
  const [caps, setCaps] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const r = await api<{ user: { role: string; must_change: boolean }; token?: string }>("/api/login", {
        body: { username, password },
      });
      if (r.token) setTabToken(r.token);
      await refreshUser();
      if (r.user.must_change) nav("/password", { replace: true });
      else nav(r.user.role === "office" ? "/office" : "/department", { replace: true });
    } catch (ex) {
      const msg = ex instanceof ApiError ? ex.message : "Could not sign in.";
      setErr(msg);
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  /** Someone is signed in in this browser already: this tab may go on with that login. */
  async function goOn() {
    const r = await api<{ user: { role: string } | null; token?: string | null }>("/api/me").catch(() => null);
    if (r?.user) setTabToken(r.token);
    await refreshUser();
    if (r?.user) nav(r.user.role === "office" ? "/office" : "/department", { replace: true });
  }

  return (
    <div className="grid min-h-screen grid-rows-[auto_1fr] lg:grid-cols-[1.2fr_1fr] lg:grid-rows-1">
      <LoginScene year={term.year} name={term.name} />

      {/* on a phone the form is a sheet that lies over the end of the blue part */}
      <div className="relative z-10 -mt-6 grid justify-items-center rounded-t-3xl bg-white p-5 pt-6 lg:mt-0 lg:content-center lg:rounded-none lg:bg-transparent lg:p-10">
        <form onSubmit={onSubmit} className="come grid w-full max-w-[400px] content-start gap-4 lg:rounded-2xl lg:border lg:border-[#d3e2fa] lg:bg-white lg:p-9 lg:shadow-[0_24px_60px_-24px_rgba(24,78,170,0.3)]">
          <div>
            <img src="/jain-logo.png" alt="JAIN (Deemed-to-be University)" className="mb-5 h-9 w-auto lg:mb-7 lg:h-11" />
            <h2 className="text-[28px] font-bold tracking-[-0.02em] text-[#12408f]">Sign in</h2>
            <p className="mt-1 text-sm text-slate-600">For departments and the Office.</p>
          </div>

          {user && (
            <div className="grid gap-2 rounded-xl border border-[#b9d0f3] bg-[#f3f8ff] p-3.5 text-sm text-slate-700">
              <span>This browser is signed in as <b className="text-[#12408f]">{user.name}</b>{user.name.toLowerCase() !== user.username && ` (${user.username})`}.</span>
              <Button type="button" variant="ghost" onClick={goOn} className="h-auto min-h-11 w-full py-2">Continue as {user.username}</Button>
              <span className="text-[13px] text-slate-600">Or sign in below as someone else. Other tabs stay as they are.</span>
            </div>
          )}

          {err && (
            <motion.p
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: [0, -6, 6, -4, 4, 0] }}
              transition={{ duration: 0.32 }}
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
            >
              {err}
            </motion.p>
          )}

          <label className="grid gap-1.5 text-[13px] font-semibold text-slate-700">
            Username
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. cers-kch"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
            />
          </label>

          <label className="grid gap-1.5 text-[13px] font-semibold text-slate-700">
            Password
            <div className="relative">
              <Input
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyUp={(e) => setCaps(e.getModifierState?.("CapsLock") || false)}
                autoComplete="current-password"
                className="pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-blue-600"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          {caps && <p className="text-xs font-medium text-amber-700">Caps Lock is on.</p>}

          <Button type="submit" disabled={busy} size="lg" className="group mt-1 w-full">
            {busy ? "Signing in…" : "Sign in"}
            {!busy && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
          </Button>

          {/* a page of its own (public/workflow.html), open to anyone */}
          <a href="/workflow.html" className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[10px] border border-[#b9d0f3] bg-white text-sm font-semibold text-[#12408f] transition-colors hover:border-slate-400 hover:bg-[#f3f8ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2">
            <Workflow className="h-4 w-4" /> See how it works
          </a>

          <p className="text-xs text-slate-600">
            No login yet? Ask the Office of Academic Affairs.
          </p>
        </form>
      </div>
    </div>
  );
}
