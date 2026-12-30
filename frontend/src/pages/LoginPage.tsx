import * as React from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, ClipboardCheck, Eye, EyeOff, GraduationCap, ShieldCheck, Upload, Workflow } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { GridPattern } from "@/components/ui/grid-pattern";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const STEPS = [
  { icon: GraduationCap, title: "Choose", desc: "your programme or drop a file directly" },
  { icon: Upload, title: "Upload or type", desc: "Word, PDF, or Excel auto-fills the form" },
  { icon: ClipboardCheck, title: "Submit", desc: "checked against the 53 points" },
  { icon: CheckCircle2, title: "Track", desc: "until the Office approves it" },
];

export default function LoginPage() {
  const { term, refreshUser, toast } = useApp();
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
      const r = await api<{ user: { role: string; must_change: boolean } }>("/api/login", {
        body: { username, password },
      });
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

  return (
    <div className="grid min-h-screen place-items-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
        className="grid w-full max-w-[960px] overflow-hidden rounded-2xl border border-[#d3e2fa] bg-white shadow-[0_24px_60px_-20px_rgba(24,78,170,0.22)] md:grid-cols-[1.12fr_1fr]"
      >
        <section className="relative overflow-hidden bg-gradient-to-br from-[#12408f] via-[#1d56c4] to-[#0f357a] p-6 text-white md:p-10">
          <GridPattern />
          <div className="relative">
            <span className="mb-3 inline-flex items-center gap-1.5 rounded-full md:mb-5 border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-blue-100">
              <ShieldCheck className="h-3.5 w-3.5" />
              Office of Academic Affairs
            </span>
            <h1 className="text-2xl font-bold leading-tight md:text-3xl tracking-tight">
              Teaching Learning Evaluation Plans
            </h1>
            <p className="mt-2 text-sm text-blue-200/90">
              {term.year} · {term.name}
            </p>
            <ol className="mt-8 hidden gap-3.5 md:grid">
              {STEPS.map((s, i) => {
                const Icon = s.icon;
                return (
                  <motion.li
                    key={s.title}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.14 + i * 0.06, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                    className="flex items-center gap-3.5 rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2.5 backdrop-blur-sm"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-blue-300/40 bg-blue-500/20 text-blue-100">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="text-sm leading-snug">
                      <strong className="font-semibold text-white">{s.title}</strong>{" "}
                      <span className="text-blue-200/90">{s.desc}</span>
                    </div>
                  </motion.li>
                );
              })}
            </ol>
          </div>
        </section>

        <form onSubmit={onSubmit} className="grid content-center gap-4 p-6 md:p-10">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#12408f]">Sign in</h2>
            <p className="mt-1 text-sm text-slate-500">Use your department or Office credentials.</p>
          </div>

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

          <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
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

          <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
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
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-blue-600"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          {caps && <p className="text-xs font-medium text-amber-700">Caps Lock is on.</p>}

          <Button type="submit" disabled={busy} size="lg" className="mt-1 w-full">
            {busy ? "Signing in…" : "Sign in"}
            {!busy && <ArrowRight className="h-4 w-4" />}
          </Button>

          {/* a page of its own (public/workflow.html), open to anyone */}
          <a href="/workflow.html" className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#b9d0f3] bg-white text-sm font-semibold text-[#12408f] transition-colors hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2">
            <Workflow className="h-4 w-4" /> How it works (Workflow)
          </a>

          <p className="text-xs text-slate-500">
            Logins are issued by the Office of Academic Affairs.
          </p>
        </form>
      </motion.div>
    </div>
  );
}
