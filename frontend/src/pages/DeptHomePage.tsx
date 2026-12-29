import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, ChevronDown, ChevronRight, FileUp, GraduationCap, Mail, Search, Sparkles } from "lucide-react";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError, type Message } from "@/lib/api";
import { useApp, useNews } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ProgressBar, ScoreBar, type Score } from "@/components/ui/animated-progress";
import { StatusPill } from "@/components/ui/status-pill";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

interface CourseCard { id: number; course_code: string; course_title: string; programme: string; semester: number; state: string; todo: number; score?: Score; }
interface Prog { code: string; name: string; n: { all: number; new: number; draft: number; submitted: number; returned: number; approved: number; percent: number }; }
interface DeptHome {
  dept: { code: string; name: string; spoc: string; hod: string };
  programmes: Prog[];
  choices: Record<string, { semester: number; batch: string; courses: { code: string; title: string; state: string }[] }[]>;
  n: Prog["n"];
  doing: CourseCard[];
  away: CourseCard[];
}

export default function DeptHomePage() {
  const { term, toast } = useApp();
  const nav = useNavigate();
  const [data, setData] = React.useState<DeptHome | null>(null);
  const [prog, setProg] = React.useState("");
  const [course, setCourse] = React.useState("");
  const [sem, setSem] = React.useState("");
  const [cCode, setCCode] = React.useState("");
  const [cTitle, setCTitle] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [drag, setDrag] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [find, setFind] = React.useState("");
  const [spoc, setSpoc] = React.useState("");
  const [hod, setHod] = React.useState("");
  const [contactsOpen, setContactsOpen] = React.useState(false);

  const load = React.useCallback(async () => {
    const r = await api<DeptHome>("/api/dept/home");
    setData(r);
    setSpoc(r.dept.spoc || "");
    setHod(r.dept.hod || "");
    setContactsOpen(!r.dept.spoc || !r.dept.hod);
    if (!prog && r.programmes.length === 1) setProg(r.programmes[0].code);
  }, [prog]);

  React.useEffect(() => { load(); }, [load]);
  useNews(() => { api<DeptHome>("/api/dept/home").then(setData).catch(() => {}); });   // only the lists: what is being typed stays

  if (!data) return <PageSkeleton kind="department" label="Loading dashboard…" />;

  const sems = prog ? data.choices[prog] || [] : [];
  const filteredProgs = data.programmes.filter(
    (p) => !find.trim() || `${p.code} ${p.name}`.toLowerCase().includes(find.toLowerCase())
  );

  async function onOpen(e: React.FormEvent) {
    e.preventDefault();
    if (!prog) { toast("Choose the programme first.", "error"); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("programme", prog);
      fd.append("course", course);
      fd.append("semester", sem);
      fd.append("course_code", cCode);
      fd.append("course_title", cTitle);
      if (file) fd.append("file", file);
      const r = await api<{ id: number; messages: Message[] }>("/api/dept/open", { form: fd });
      nav(`/department/tlep/${r.id}`, { state: { messages: r.messages } });
    } catch (ex) {
      if (ex instanceof ApiError && ex.data.need === "semester") {      // the file is kept; only the semester is asked
        setCourse("other");
        setCCode(String(ex.data.course_code || ""));
        setCTitle(String(ex.data.course_title || ""));
      }
      toast(ex instanceof ApiError ? ex.message : "Could not open TLEP.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveContacts(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/dept/contacts", { body: { spoc, hod } });
      toast("Email addresses saved.", "success");
      load();
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not save emails.", "error");
    }
  }

  const kpis = [
    { label: "Sent back", sub: "correct and submit again", val: data.n.returned, tone: "text-red-700" },
    { label: "In progress", sub: "being filled", val: data.n.draft, tone: "text-blue-700" },
    { label: "With the Office", sub: "submitted and checked", val: data.n.submitted, tone: "text-amber-700" },
    { label: "Approved", sub: `of ${data.n.all} course${data.n.all === 1 ? "" : "s"}`, val: data.n.approved, tone: "text-emerald-700" },
  ];

  const sentBack = data.doing.find((r) => r.state === "returned");

  return (
    <div className="grid grid-cols-1 gap-6">
      {busy && file && <LoadingScreen over text="Reading your document…" note="The boxes are being filled from it. Please keep this page open." />}
      <div>
        <div className="text-xs font-medium text-slate-500">{data.dept.name}</div>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[#0b244f]">Teaching Learning Evaluation Plan</h1>
        <p className="mt-0.5 text-sm text-slate-500">{term.year} · {term.name}</p>
      </div>

      {/* Plain-English Next Action Banner */}
      {(data.n.returned > 0 || !data.dept.spoc || !data.dept.hod) && (
        <div className={`flex flex-wrap items-center gap-2.5 rounded-xl border px-4 py-3 text-sm ${
          data.n.returned > 0 ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900"
        }`}>
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 basis-60">
            {data.n.returned > 0
              ? <><strong>Action needed:</strong> {data.n.returned} TLEP{data.n.returned > 1 ? "s were" : " was"} sent back by the Office. Open {data.n.returned > 1 ? "them" : "it"} below, fix the flagged points, and resubmit.</>
              : <><strong>Before you submit:</strong> Add your Department SPOC and HoD email addresses below so the Office can reply.</>}
          </span>
          {sentBack && (
            <Link to={`/department/tlep/${sentBack.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0b244f] px-3.5 text-sm font-semibold text-white hover:bg-[#163b7a]">
              Correct {sentBack.course_code} <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      )}

      {/* Bento KPI Tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k, i) => (
          <SpotlightCard key={k.label} delay={i * 0.04} className="p-4">
            <div className={`text-3xl font-bold tracking-tight ${k.tone}`}>
              <NumberTicker value={k.val} />
            </div>
            <div className="mt-1 text-sm font-semibold text-slate-900">{k.label}</div>
            <div className="text-xs text-slate-500">{k.sub}</div>
          </SpotlightCard>
        ))}
      </div>

      {/* Active TLEPs */}
      {(data.doing.length > 0 || data.away.length > 0) && (
        <section>
          <h2 className="mb-3 text-base font-bold text-[#0b244f]">Your TLEPs now</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...data.doing, ...data.away].map((r, i) => (
              <Link key={r.id} to={`/department/tlep/${r.id}`}>
                <SpotlightCard
                  interactive
                  delay={0.08 + i * 0.03}
                  className={`h-full p-4 ${r.state === "returned" ? "border-orange-300 bg-gradient-to-b from-orange-50/70 to-white" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0b244f]">{r.course_code}</span>
                    <StatusPill state={r.state} />
                  </div>
                  <div className="mt-1.5 text-sm font-medium text-slate-800">{r.course_title}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{r.programme} · Semester {r.semester}</div>
                  <div className="mt-3">
                    {r.state === "submitted" && r.score ? (
                      <ScoreBar score={r.score} />
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
                        {r.todo > 0 ? `${r.todo} to complete` : r.state === "returned" ? "See the reasons" : "Ready to submit"}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                </SpotlightCard>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Upload-First Smart TLEP Launcher */}
      <SpotlightCard className="p-5">
        <div className="mb-4 flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#0b244f]">Fill a TLEP</h2>
            <p className="text-xs text-slate-500">Drop a Word, PDF, or Excel TLEP to pull code, title, and semester automatically — or pick a course manually.</p>
          </div>
        </div>
        <form onSubmit={onOpen} className="grid gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
              Programme
              <Select value={prog} onChange={(e) => { setProg(e.target.value); setCourse(""); setSem(""); }} required>
                <option value="">Choose the programme</option>
                {data.programmes.map((p) => (
                  <option key={p.code} value={p.code}>{p.name} ({p.code})</option>
                ))}
              </Select>
            </label>

            <label
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) setFile(f); }}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-4 py-2.5 text-xs transition-colors ${
                drag ? "border-blue-500 bg-blue-50" : file ? "border-emerald-400 bg-emerald-50/70" : "border-slate-300 bg-slate-50 hover:border-blue-400"
              }`}
            >
              <FileUp className={`h-5 w-5 shrink-0 ${file ? "text-emerald-600" : "text-slate-500"}`} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-slate-800">{file ? file.name : "Option 1: Drop your TLEP file (.docx, .pdf, .xlsx)"}</div>
                <div className="text-slate-500">{file ? "Course code, title & semester will be read automatically" : "We'll fill everything straight from the file"}</div>
              </div>
              <input type="file" accept=".docx,.doc,.pdf,.xlsx,.xlsm" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
            <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
              <span>{file ? "Course (optional — read from your file)" : "Option 2: Choose a course manually"}</span>
              <Select value={course} onChange={(e) => setCourse(e.target.value)} disabled={!prog} required={!file}>
                <option value="">{!prog ? "Choose the programme first" : file ? "Read automatically from uploaded file" : "Choose the course"}</option>
                {sems.map((s) => s.courses.length > 0 && (
                  <optgroup key={s.semester} label={`Semester ${s.semester} · Batch ${s.batch}`}>
                    {s.courses.map((c) => <option key={c.code} value={c.code}>{c.code} {c.title}{c.state ? ` (${c.state})` : ""}</option>)}
                  </optgroup>
                ))}
                {prog && <option value="other">My course is not in this list</option>}
              </Select>
            </label>
            <Button type="submit" disabled={busy || !prog}>
              {busy ? (file ? "Reading file…" : "Opening…") : "Open the TLEP"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>

          {course === "other" && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-[140px_180px_1fr]"
            >
              <label className="grid gap-1 text-xs font-semibold text-slate-600">
                Semester
                <Select value={sem} onChange={(e) => setSem(e.target.value)} required>
                  <option value="">Choose</option>
                  {sems.map((s) => <option key={s.semester} value={String(s.semester)}>Semester {s.semester}</option>)}
                </Select>
              </label>
              <label className="grid gap-1 text-xs font-semibold text-slate-600">
                Course code
                <Input value={cCode} onChange={(e) => setCCode(e.target.value)} placeholder="26MAPSIR201" required />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-slate-600">
                Course title
                <Input value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Indian Political Thought" required />
              </label>
            </motion.div>
          )}
        </form>
      </SpotlightCard>

      {/* SPOC/HoD Contacts */}
      <SpotlightCard>
        <button
          type="button"
          onClick={() => setContactsOpen((o) => !o)}
          className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-bold text-[#0b244f]">
            <Mail className="h-4 w-4 text-slate-500" />
            Email for the Office&apos;s reply
          </span>
          <span className="flex items-center gap-2 text-xs text-slate-500">
            {data.dept.spoc && data.dept.hod ? `${data.dept.spoc} · ${data.dept.hod}` : "Needed before you submit"}
            <ChevronDown className={`h-4 w-4 transition-transform ${contactsOpen ? "rotate-180" : ""}`} />
          </span>
        </button>
        {contactsOpen && (
          <form onSubmit={saveContacts} className="grid gap-3 border-t border-slate-100 p-5 md:grid-cols-[1fr_1fr_auto] md:items-end">
            <label className="grid gap-1 text-xs font-semibold text-slate-600">
              Department SPOC&apos;s email
              <Input type="email" value={spoc} onChange={(e) => setSpoc(e.target.value)} required />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600">
              HoD&apos;s email
              <Input type="email" value={hod} onChange={(e) => setHod(e.target.value)} required />
            </label>
            <Button type="submit" variant="ghost">Save</Button>
          </form>
        )}
      </SpotlightCard>

      {/* Programmes List */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-[#0b244f]">
            <GraduationCap className="h-4 w-4" />
            Programmes
          </h2>
          {data.programmes.length > 4 && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a programme" className="pl-9" />
            </div>
          )}
        </div>
        <div className="overflow-hidden rounded-xl border border-[#dce3ee] bg-white shadow-xs">
          {filteredProgs.map((p) => {
            const sent = p.n.submitted + p.n.approved;
            return (
              <Link
                key={p.code}
                to={`/department/programme/${p.code}`}
                className="grid grid-cols-[minmax(0,1fr)_20px] items-center gap-x-4 gap-y-1 border-b border-slate-100 px-5 py-3.5 transition-colors last:border-0 hover:bg-slate-50 sm:grid-cols-[100px_minmax(0,1fr)_160px_110px_20px]"
              >
                <span className="col-span-2 font-mono text-xs font-semibold text-slate-500 sm:col-span-1">{p.code}</span>
                <span className="text-sm font-medium text-slate-900">{p.name}</span>
                <div className="hidden grid-cols-1 gap-1 sm:grid">
                  <ProgressBar value={p.n.all ? (sent * 100) / p.n.all : 0} />
                  <small className="text-xs text-slate-500 tabular-nums">{sent}/{p.n.all} submitted</small>
                </div>
                <span className="hidden text-xs text-slate-500 sm:inline">
                  {p.n.returned ? `${p.n.returned} sent back` : p.n.approved ? `${p.n.approved} approved` : !p.n.all ? "No courses yet" : ""}
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </Link>
            );
          })}
          {!filteredProgs.length && <p className="p-6 text-center text-sm text-slate-500">No programmes found.</p>}
        </div>
      </section>
    </div>
  );
}
