import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, ChevronDown, ChevronRight, FileUp, Plus, Search, Trash2 } from "lucide-react";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError, type Message } from "@/lib/api";
import { useApp, useNews } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { Notice, PageHead, PanelHead, StatusRail } from "@/components/ui/page";
import { ProgressBar, ScoreBar, type Score } from "@/components/ui/animated-progress";
import { StatusPill } from "@/components/ui/status-pill";
import { DoneBar, StepGuide, type Done } from "@/components/Guide";
import { CourseCounts, LastDateNotice, type LastDate, type Track } from "@/components/Tracking";
import { ManyFiles } from "@/components/ManyFiles";
import { AddProgrammes } from "@/components/AddProgrammes";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

interface CourseCard { id: number; course_code: string; course_title: string; programme: string; semester: number; state: string; todo: number; score?: Score; done?: Done | null; }
interface Prog { code: string; name: string; added: string; n: { done: number;  all: number; new: number; draft: number; submitted: number; returned: number; approved: number; percent: number }; }
interface DeptHome {
  dept: { code: string; name: string; spoc: string; hod: string };
  programmes: Prog[];
  choices: Record<string, { semester: number; batch: string; courses: { code: string; title: string; state: string }[] }[]>;
  n: Prog["n"];
  doing: CourseCard[];
  away: CourseCard[];
  track: Track;
  last_date: LastDate | null;
}

export default function DeptHomePage() {
  const { term, toast } = useApp();
  const nav = useNavigate();
  const [data, setData] = React.useState<DeptHome | null>(null);
  const [prog, setProg] = React.useState(useSearchParams()[0].get("programme") || "");
  const [adding, setAdding] = React.useState(false);
  const [course, setCourse] = React.useState("");
  const [sem, setSem] = React.useState("");
  const [cCode, setCCode] = React.useState("");
  const [cTitle, setCTitle] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [many, setMany] = React.useState<File[]>([]);        // more than one file: read one after another
  const [drag, setDrag] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [find, setFind] = React.useState("");
  const [spoc, setSpoc] = React.useState("");
  const [hod, setHod] = React.useState("");
  const [all, setAll] = React.useState(false);              // every TLEP, or the first eight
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

  function choose(list?: FileList | null) {
    const got = [...(list || [])];
    if (got.length > 1) { setMany(got); setFile(null); } else if (got.length) { setMany([]); setFile(got[0]); }
  }

  /** Only what the file does not say is asked. */
  function ask(d: Record<string, unknown>) {
    setCourse("other");
    setCCode(String(d.course_code || ""));
    setCTitle(String(d.course_title || ""));
  }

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
      if (ex instanceof ApiError && ex.data.need === "semester") ask(ex.data);      // the file is kept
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

  async function removeProgramme(p: Prog) {
    if (!window.confirm(`Remove ${p.name}?`)) return;
    try {
      await api(`/api/dept/programmes/${encodeURIComponent(p.code)}`, { method: "DELETE" });
      if (prog === p.code) setProg("");
      toast("Programme removed.", "success");
      load();
    } catch (ex) { toast(ex instanceof ApiError ? ex.message : "Could not remove it.", "error"); }
  }

  const sentAny = data.n.submitted + data.n.approved > 0;
  const steps = [
    { title: "Add programmes", text: data.programmes.length ? `${data.programmes.length} in the portal` : "Upload or paste the names", done: data.programmes.length > 0, href: "#programmes" },
    { title: "Add two emails", text: "SPOC and HoD, for the Office's reply", done: !!data.dept.spoc && !!data.dept.hod, href: "#emails" },
    { title: "Say how many courses", text: data.track.asked ? `${data.track.given} of ${data.track.asked} semesters given` : "After the programmes", done: data.track.asked > 0 && data.track.given === data.track.asked, href: "#counts" },
    { title: "Fill a TLEP", text: "Upload a file or choose a course", done: data.n.draft + data.n.returned > 0 || sentAny, href: "#fill" },
    { title: "Submit it", text: "Open the TLEP and press Submit", done: sentAny },
  ];

  const tleps = [...data.doing, ...data.away].sort((a, b) => Number(b.state === "returned") - Number(a.state === "returned"));
  const sentBack = data.doing.find((r) => r.state === "returned");

  const openButton = (
    <Button type="submit" disabled={busy || !prog}>
      {busy ? (file ? "Reading the file…" : "Opening…") : "Open the TLEP"}
      <ArrowRight className="h-4 w-4" />
    </Button>
  );
  const setup = steps.some((s) => !s.done);                 // the steps and the emails stand beside the form until they are done
  const emails = (
      <SpotlightCard id="emails" className="scroll-mt-20">
        <button
          aria-expanded={contactsOpen}
          type="button"
          onClick={() => setContactsOpen((o) => !o)}
          className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563eb] sm:px-5"
        >
          <span className="min-w-0">
            <span className="block text-[17px] font-bold leading-snug tracking-[-0.01em] text-[#12408f]">Emails for the Office&apos;s reply</span>
            <span className="mt-0.5 block truncate text-sm text-slate-600">{data.dept.spoc && data.dept.hod ? "SPOC and HoD are saved" : "Needed before you submit"}</span>
          </span>
          <ChevronDown className={`h-5 w-5 shrink-0 text-[#1d56c4] transition-transform ${contactsOpen ? "rotate-180" : ""}`} />
        </button>
        {contactsOpen && (
          <form onSubmit={saveContacts} className="grid gap-3 border-t border-[#e3edfd] p-4 sm:p-5">
            <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
              Department SPOC&apos;s email
              <Input type="email" value={spoc} onChange={(e) => setSpoc(e.target.value)} required />
            </label>
            <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
              HoD&apos;s email
              <Input type="email" value={hod} onChange={(e) => setHod(e.target.value)} required />
            </label>
            <Button type="submit" variant="ghost">Save emails</Button>
          </form>
        )}
      </SpotlightCard>
  );

  return (
    <div className="grid grid-cols-1 gap-6">
      {busy && file && <LoadingScreen over text="Reading your document…" note="The boxes are being filled from it. Please keep this page open." />}
      <PageHead title={data.dept.name}>Teaching Learning Evaluation Plans, {term.year}, {term.name}</PageHead>

      {data.last_date && <LastDateNotice last={data.last_date} track={data.track} />}

      {data.n.returned > 0 && (
        <Notice tone="bad" action={sentBack && (
          <Link to={`/department/tlep/${sentBack.id}`} className={buttonVariants()}>Correct {sentBack.course_code} <ArrowRight className="h-4 w-4" /></Link>
        )}>
          <strong className="block text-base">{data.n.returned === 1 ? "One TLEP was sent back" : `${data.n.returned} TLEPs were sent back`}</strong>
          Correct what the Office asks, then submit again.
        </Notice>
      )}

      <StatusRail counts={data.n} labels={{ submitted: "With the Office" }} />

      <div className={`grid grid-cols-1 items-start gap-6 ${setup ? "xl:grid-cols-[minmax(0,1fr)_336px]" : ""}`}>
        <SpotlightCard id="fill" className="scroll-mt-20 overflow-hidden">
          <PanelHead title="Fill a TLEP" note="Choose the programme, then drop one file or many, or choose the course." />
          <form onSubmit={onOpen} className="grid gap-4 px-4 pb-5 sm:px-5">
            <label className="grid gap-1.5 text-[13px] font-semibold text-slate-700">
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
              onDrop={(e) => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files); }}
              className={`flex min-w-0 cursor-pointer items-center gap-4 rounded-2xl p-5 transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#2563eb] sm:p-7 ${
                file ? "border border-emerald-300 bg-emerald-50 text-emerald-950" : `blue-paper text-white ${drag ? "outline-3 -outline-offset-8 outline-dashed outline-white" : "outline-1 -outline-offset-8 outline-dashed outline-white/50 hover:outline-white"}`
              }`}
            >
              <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white ${file ? "text-[#0a7d4b]" : "text-[#1d56c4]"}`}><FileUp className="h-6 w-6" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-bold leading-tight">{file ? file.name : drag ? "Drop it here" : "Drop your TLEP files"}</span>
                <span className={`mt-0.5 block text-sm ${file ? "text-emerald-900" : "text-blue-100"}`}>{file ? "Ready. Press Open the TLEP and the form fills from it." : "One or many. Word is the quickest; PDF and Excel work too."}</span>
              </span>
              <input type="file" multiple accept=".docx,.doc,.pdf,.xlsx,.xlsm" className="sr-only" onChange={(e) => { choose(e.target.files); e.target.value = ""; }} />
            </label>

            {many.length > 0 && <ManyFiles key={many.map((f) => f.name + f.size).join("|")} programme={prog} files={many} onClose={() => setMany([])} onDone={load}
              onAlone={(f, d) => { setMany([]); setFile(f); if (d?.need) ask(d); }} />}

            {!many.length && <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
              <label className="grid gap-1.5 text-[13px] font-semibold text-slate-700">
                <span>{file ? "Course (optional, it is read from your file)" : "No file? Choose the course and type"}</span>
                <Select value={course} onChange={(e) => setCourse(e.target.value)} disabled={!prog} required={!file}>
                  <option value="">{!prog ? "Choose the programme first" : file ? "Read from the file" : "Choose the course"}</option>
                  {sems.map((s) => s.courses.length > 0 && (
                    <optgroup key={s.semester} label={`Semester ${s.semester}, batch ${s.batch}`}>
                      {s.courses.map((c) => <option key={c.code} value={c.code}>{c.code} {c.title}{c.state ? ` (${c.state})` : ""}</option>)}
                    </optgroup>
                  ))}
                  {prog && <option value="other">My course is not in this list</option>}
                </Select>
              </label>
              {course !== "other" && openButton}
            </div>}

          {!many.length && course === "other" && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              className="grid gap-3 rounded-xl border border-[#d3e2fa] bg-[#f3f8ff] p-4 md:grid-cols-[140px_180px_1fr]"
            >
              <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
                Semester
                <Select value={sem} onChange={(e) => setSem(e.target.value)} required>
                  <option value="">Choose</option>
                  {sems.map((s) => <option key={s.semester} value={String(s.semester)}>Semester {s.semester}</option>)}
                </Select>
              </label>
              <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
                Course code
                <Input value={cCode} onChange={(e) => setCCode(e.target.value)} placeholder="26MAPSIR201" required />
              </label>
              <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
                Course title
                <Input value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Indian Political Thought" required />
              </label>
            </motion.div>
          )}
            {!many.length && course === "other" && openButton}
          </form>
        </SpotlightCard>

        {setup && <div className="grid grid-cols-1 gap-6">
          <StepGuide steps={steps} />
          {emails}

        </div>}
      </div>

      {data.track.asked > 0 && <CourseCounts track={data.track} onSaved={load} />}

      {tleps.length > 0 && (
        <SpotlightCard>
          <PanelHead title="Your TLEPs" note={tleps.length > 1 ? `${tleps.length} opened. Those sent back come first.` : undefined} />
          <ul className="divide-y divide-[#e3edfd] border-t border-[#e3edfd]">
            {(all ? tleps : tleps.slice(0, 8)).map((r) => (
              <li key={r.id}>
                <Link to={`/department/tlep/${r.id}`} className="group grid items-center gap-x-6 gap-y-3 px-4 py-4 transition-colors hover:bg-[#f3f8ff] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563eb] sm:px-5 md:grid-cols-[minmax(0,1fr)_116px_minmax(200px,28%)_20px]">
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold leading-snug text-[#0f2350]">{r.course_title}</span>
                    <span className="mt-0.5 block text-[13px] text-slate-600">{r.course_code}, {r.programme}, Semester {r.semester}</span>
                  </span>
                  <span><StatusPill state={r.state} label={r.state === "submitted" ? "With Office" : undefined} /></span>
                  <span>{r.state === "submitted" && r.score ? <ScoreBar score={r.score} /> : <DoneBar done={r.done} />}</span>
                  <ChevronRight className="hidden h-5 w-5 text-[#7f9cc9] transition-transform group-hover:translate-x-1 md:block" />
                </Link>
              </li>
            ))}
          </ul>
          {tleps.length > 8 && <div className="border-t border-[#e3edfd] p-2"><Button variant="quiet" className="w-full" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${tleps.length}`}</Button></div>}
        </SpotlightCard>
      )}

      {/* Programmes List */}
      <section id="programmes" className="scroll-mt-20">
        <AddProgrammes open={adding} onClose={() => setAdding(false)} onAdded={load} />
        <SpotlightCard className="overflow-hidden">
          <PanelHead title="Programmes">
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              {data.programmes.length > 4 && (
                <div className="relative min-w-0 flex-1 basis-48 sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                  <Input value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a programme" placeholder="Find a programme" className="pl-9" />
                </div>
              )}
              <Button variant="ghost" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add programmes</Button>
            </div>
          </PanelHead>
          {filteredProgs.map((p) => {
            const sent = p.n.submitted + p.n.approved;
            return (
              <Link
                key={p.code}
                to={`/department/programme/${p.code}`}
                className="group grid grid-cols-[minmax(0,1fr)_20px] items-center gap-x-6 gap-y-2.5 border-t border-[#e3edfd] px-4 py-4 transition-colors hover:bg-[#f3f8ff] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563eb] sm:px-5 md:grid-cols-[minmax(0,1fr)_minmax(220px,34%)_20px]"
              >
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold leading-snug text-[#0f2350]">{p.name}</span>
                  <span className="mt-0.5 block text-[13px] text-slate-600">{p.code}</span>
                </span>
                <span className="order-3 col-span-2 grid gap-1 md:order-none md:col-span-1">
                  {p.n.all ? <>
                    <ProgressBar value={p.n.done} />
                    <small className="text-[13px] text-slate-600 tabular-nums"><b className="text-slate-900">{p.n.done}% filled</b>, {sent} of {p.n.all} submitted{p.n.returned > 0 && <b className="text-[#b02a2a]">, {p.n.returned} sent back</b>}</small>
                  </> : <small className="text-[13px] text-slate-600">No TLEP yet</small>}
                </span>
                {p.added && !p.n.all ? (
                  <button type="button" onClick={(e) => { e.preventDefault(); removeProgramme(p); }} aria-label={`Remove ${p.name}`} title="Remove" className="-m-3 p-3 text-slate-500 hover:text-red-600"><Trash2 className="h-5 w-5" /></button>
                ) : <ChevronRight className="h-5 w-5 text-[#7f9cc9] transition-transform group-hover:translate-x-1" />}
              </Link>
            );
          })}
          {!filteredProgs.length && (data.programmes.length ? <p className="border-t border-[#e3edfd] p-6 text-center text-sm text-slate-600">No programme matches “{find}”.</p> : (
            <div className="grid-paper grid border-t border-[#e3edfd] justify-items-center gap-3 p-8 text-center">
              <p className="text-sm text-slate-600"><strong className="block text-base text-[#12408f]">Your department has no programmes here yet</strong>Upload a list or paste the names. Then you can fill TLEPs.</p>
              <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add your programmes</Button>
            </div>
          ))}
        </SpotlightCard>
      </section>
      {!setup && emails}
    </div>
  );
}
