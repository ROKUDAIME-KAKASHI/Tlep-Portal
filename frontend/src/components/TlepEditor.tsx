import * as React from "react";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Download, FileUp, Plus, Trash2 } from "lucide-react";
import { downloadFile } from "@/lib/api";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/animated-progress";

export interface Gap { section: string; path: string; text: string; }
export interface TlepData {
  course: Record<string, string>;
  pos: { code: string; text: string }[];
  wks: { code: string; text: string }[];
  los: { code: string; text: string }[];
  cos: { code: string; text: string; level: string; po: Record<string, string> }[];
  dimensions: { name: string }[];
  activities: { co: string; pedagogy: string; skill: string; activity: string; dimension: string; lo: string }[];
  modules: { no: string; title: string; hours: string; topics: string }[];
  books: { kind: string; title: string }[];
  sessions: { module: string; session: string; topic: string; references: string; pedagogy: string; co: string; mode: string }[];
  assessments: { code: string; name: string; weight: string; dimension: string; when: string; cos: string; co: Record<string, string> }[];
}
export interface TlepSpec {
  course: [string, string, boolean][];
  long: string[];
  levels: string[];
  sections: [string, string][];
}

const GROUPS: [string, string[]][] = [
  ["Setup", ["course"]],
  ["Outcomes", ["pos", "wks", "los", "cos", "mapping"]],
  ["Teaching Plan", ["dimensions", "activities", "modules", "books", "sessions"]],
  ["Evaluation", ["assessments"]],
];

const num = (v?: string) => { const m = String(v ?? "").match(/\d+(?:\.\d+)?/); return m ? Number(m[0]) : 0; };
const nextNum = (list: Record<string, unknown>[], key: string, pre = "") =>
  Math.max(0, ...list.filter((r) => String(r[key] || "").startsWith(pre) && /\d+$/.test(String(r[key] || "")))
    .map((r) => Number(String(r[key]).match(/\d+$/)![0]))) + 1;
const two = (n: number) => String(n).padStart(2, "0");

function CodeToggles({
  list, value, disabled, onChange, emptyText,
}: {
  list: { code: string }[];
  value: string;
  disabled?: boolean;
  onChange: (next: string) => void;
  emptyText: string;
}) {
  if (!list.length) return <span className="text-xs text-slate-500">{emptyText}</span>;
  const active = new Set((value || "").split(",").map((x) => x.trim()).filter(Boolean));
  const toggle = (code: string) => {
    const s = new Set(active);
    if (s.has(code)) s.delete(code); else s.add(code);
    onChange([...s].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2))).join(", "));
  };
  return (
    <div className="inline-flex w-max flex-nowrap items-center gap-1">
      {list.map((c) => {
        const on = active.has(c.code);
        return (
          <motion.button
            key={c.code}
            type="button"
            disabled={disabled}
            whileTap={disabled ? undefined : { scale: 0.9 }}
            title={c.code}
            aria-label={c.code}
            aria-pressed={on}
            onClick={() => toggle(c.code)}
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-md border text-xs font-semibold tabular-nums transition-colors ${
              on
                ? "border-[#1d56c4] bg-[#1d56c4] text-white"
                : "border-[#9dbbea] bg-white text-slate-700 hover:border-blue-500 hover:text-blue-700"
            }`}
          >
            {Number(c.code.slice(2))}
          </motion.button>
        );
      })}
    </div>
  );
}

export function TlepEditor({
  data, spec, semester, gaps, checks, readOnly, savedText, wordUrl,
  onChange, onUpload, onSubmitClick, narrow = false,
}: {
  data: TlepData;
  spec: TlepSpec;
  semester: number;
  gaps: Gap[];
  checks: Gap[];
  readOnly: boolean;
  savedText?: string;
  wordUrl: string;
  onChange?: (next: TlepData) => void;
  onUpload?: (file: File) => Promise<void>;
  onSubmitClick?: () => void;
  narrow?: boolean;                      // beside something else: the parts stand in a row above
}) {
  const [active, setActive] = React.useState("course");
  const [uploading, setUploading] = React.useState(false);
  const badPaths = React.useMemo(() => new Set([...gaps, ...checks].map((g) => g.path).filter(Boolean)), [gaps, checks]);
  const labelOf = React.useMemo(() => Object.fromEntries(spec.sections), [spec.sections]);

  React.useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActive(vis.target.id.replace(/^s-/, ""));
      },
      { rootMargin: "-90px 0px -65% 0px", threshold: 0 }
    );
    document.querySelectorAll("[data-tlep-sec]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  const update = (fn: (draft: TlepData) => void) => {
    if (!onChange || readOnly) return;
    const copy: TlepData = structuredClone(data);
    fn(copy);
    onChange(copy);
  };

  const gapCls = (p: string) => badPaths.has(p) ? "!border-orange-500 !bg-orange-50/70" : "";
  const errFor = (p: string) => checks.find((c) => c.path === p)?.text;

  const doneCount = spec.sections.filter(([k]) => !gaps.some((g) => g.section === k) && !checks.some((c) => c.section === k)).length;
  const caRows = data.assessments.filter((r) => !/\b(ESE|UE|SEE|ESA|SEA)\b|end[ -]*(sem|term)/i.test(`${r.code} ${r.name}`));
  const caSum = caRows.reduce((a, r) => a + num(r.weight), 0);
  const caMax = num(data.course.ca_max), ueMax = num(data.course.ue_max);
  const caOk = !caMax || Math.abs(caSum - caMax) < 0.01;

  const avg = (po: string) => {
    const v = data.cos.map((c) => Number(c.po?.[po] || 0)).filter(Boolean);
    return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : "–";
  };

  const renderSection = (k: string) => {
    switch (k) {
      case "course":
        return (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
              Semester
              <Input value={String(semester)} readOnly />
            </label>
            {spec.course.map(([key, label, need]) => {
              const p = `course.${key}`, isLong = spec.long.includes(key), wide = isLong || key === "programme";
              const ro = readOnly || ["programme", "course_code", "course_title"].includes(key);
              return (
                <label key={key} className={`grid gap-1 text-xs font-semibold text-slate-600 ${wide ? "sm:col-span-2 lg:col-span-3" : ""}`}>
                  <span>{label}{!need && <span className="font-normal text-slate-500"> (optional)</span>}</span>
                  {isLong ? (
                    <Textarea rows={3} value={data.course[key] || ""} readOnly={ro} className={gapCls(p)}
                      onChange={(e) => update((d) => { d.course[key] = e.target.value; })} />
                  ) : (
                    <Input value={data.course[key] || ""} readOnly={ro} placeholder={key === "ltpe" ? "3-1-0-0" : undefined} className={gapCls(p)}
                      onChange={(e) => update((d) => { d.course[key] = e.target.value; })} />
                  )}
                  {errFor(p) && <span className="text-xs font-medium text-orange-700">{errFor(p)}</span>}
                </label>
              );
            })}
          </div>
        );

      case "pos":
      case "wks":
      case "los":
        return (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f3f8ff] text-left text-[13px] font-semibold text-slate-700">
                <tr><th className="w-24 px-3 py-2">Code</th><th className="px-3 py-2">Description</th>{!readOnly && <th className="w-16" />}</tr>
              </thead>
              <tbody className="divide-y divide-[#e3edfd]">
                {data[k].map((r, i) => (
                  <tr key={r.code}>
                    <td className="px-3 py-2 font-bold text-[#12408f] whitespace-nowrap">{r.code}</td>
                    <td className="px-2 py-2">
                      <Textarea rows={1} value={r.text} readOnly={readOnly} className={gapCls(`${k}.${i}.text`)}
                        onChange={(e) => update((d) => { d[k][i].text = e.target.value; })} />
                    </td>
                    {!readOnly && (
                      <td className="px-2 text-right">
                        <Button variant="ghost" size="icon" onClick={() => update((d) => { d[k].splice(i, 1); })} aria-label={`Remove ${r.code}`}>
                          <Trash2 className="h-4 w-4 text-slate-500" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "dimensions":
        return (
          <div className="grid gap-2">
            {data.dimensions.map((r, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input value={r.name} readOnly={readOnly} className={gapCls(`dimensions.${i}.name`)}
                  onChange={(e) => update((d) => { d.dimensions[i].name = e.target.value; })} />
                {!readOnly && (
                  <Button variant="ghost" size="icon" onClick={() => update((d) => { d.dimensions.splice(i, 1); })}>
                    <Trash2 className="h-4 w-4 text-slate-500" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        );

      case "cos":
        return (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f3f8ff] text-left text-[13px] font-semibold text-slate-700">
                <tr><th className="w-20 px-3 py-2">Code</th><th className="px-3 py-2">Outcome statement</th><th className="w-44 px-3 py-2">Bloom&apos;s level</th>{!readOnly && <th className="w-12" />}</tr>
              </thead>
              <tbody className="divide-y divide-[#e3edfd]">
                {data.cos.map((r, i) => (
                  <tr key={r.code}>
                    <td className="px-3 py-2 font-bold text-[#12408f]">{r.code}</td>
                    <td className="px-2 py-2"><Textarea rows={1} value={r.text} readOnly={readOnly} className={gapCls(`cos.${i}.text`)} onChange={(e) => update((d) => { d.cos[i].text = e.target.value; })} /></td>
                    <td className="px-2 py-2">
                      <Select value={r.level} disabled={readOnly} className={gapCls(`cos.${i}.level`)} onChange={(e) => update((d) => { d.cos[i].level = e.target.value; })}>
                        <option value="">Choose</option>
                        {spec.levels.map((l) => <option key={l} value={l}>{l}</option>)}
                      </Select>
                    </td>
                    {!readOnly && <td className="px-1"><Button variant="ghost" size="icon" onClick={() => update((d) => { d.cos.splice(i, 1); })}><Trash2 className="h-4 w-4 text-slate-500" /></Button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "mapping":
        if (!data.cos.length || !data.pos.length) return <p className="text-sm text-slate-600">Add programme outcomes and course outcomes first.</p>;
        return (
          <div className="overflow-x-auto">
            <table className="w-full text-center text-sm">
              <thead className="bg-[#f3f8ff] text-[13px] font-semibold text-slate-700">
                <tr><th className="px-3 py-2 text-left">CO</th>{data.pos.map((p) => <th key={p.code} className="px-2 py-2" title={p.text}>{p.code}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[#e3edfd]">
                {data.cos.map((c, i) => (
                  <tr key={c.code}>
                    <td className="px-3 py-2 text-left font-bold text-[#12408f]">{c.code}</td>
                    {data.pos.map((p) => (
                      <td key={p.code} className="p-1.5">
                        <Select value={c.po?.[p.code] || ""} disabled={readOnly} className="min-w-[58px] px-1 text-center tabular-nums"
                          onChange={(e) => update((d) => { const v = e.target.value; if (v) d.cos[i].po[p.code] = v; else delete d.cos[i].po[p.code]; })}>
                          <option value="">–</option><option value="1">1</option><option value="2">2</option><option value="3">3</option>
                        </Select>
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="bg-[#f7faff] font-bold text-[#12408f]">
                  <td className="px-3 py-2 text-left">Average</td>
                  {data.pos.map((p) => <td key={p.code} className="px-2 py-2 tabular-nums">{avg(p.code)}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
        );

      case "activities":
        return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="bg-[#f3f8ff] text-left text-[13px] font-semibold text-slate-700">
                <tr><th className="px-2 py-2">CO</th><th className="px-2 py-2">Pedagogy</th><th className="px-2 py-2">Skill</th><th className="px-2 py-2">Activity</th><th className="px-2 py-2">Dimension</th><th className="px-2 py-2">LO</th>{!readOnly && <th className="w-10" />}</tr>
              </thead>
              <tbody className="divide-y divide-[#e3edfd]">
                {data.activities.map((r, i) => (
                  <tr key={i} className="align-middle">
                    <td className="whitespace-nowrap px-2 py-2"><CodeToggles list={data.cos} value={r.co} disabled={readOnly} emptyText="Add COs" onChange={(v) => update((d) => { d.activities[i].co = v; })} /></td>
                    <td className="px-1.5 py-2"><Textarea rows={1} value={r.pedagogy} readOnly={readOnly} className={gapCls(`activities.${i}.pedagogy`)} onChange={(e) => update((d) => { d.activities[i].pedagogy = e.target.value; })} /></td>
                    <td className="px-1.5 py-2"><Textarea rows={1} value={r.skill} readOnly={readOnly} className={gapCls(`activities.${i}.skill`)} onChange={(e) => update((d) => { d.activities[i].skill = e.target.value; })} /></td>
                    <td className="px-1.5 py-2"><Textarea rows={1} value={r.activity} readOnly={readOnly} className={gapCls(`activities.${i}.activity`)} onChange={(e) => update((d) => { d.activities[i].activity = e.target.value; })} /></td>
                    <td className="px-1.5 py-2"><Input value={r.dimension} readOnly={readOnly} list="dims-list" className={gapCls(`activities.${i}.dimension`)} onChange={(e) => update((d) => { d.activities[i].dimension = e.target.value; })} /></td>
                    <td className="whitespace-nowrap px-2 py-2"><CodeToggles list={data.los} value={r.lo} disabled={readOnly} emptyText="Add LOs" onChange={(v) => update((d) => { d.activities[i].lo = v; })} /></td>
                    {!readOnly && <td className="px-1"><Button variant="ghost" size="icon" onClick={() => update((d) => { d.activities.splice(i, 1); })}><Trash2 className="h-4 w-4 text-slate-500" /></Button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "modules":
        return (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f3f8ff] text-left text-[13px] font-semibold text-slate-700">
                <tr><th className="w-24 px-3 py-2">Module</th><th className="w-60 px-2 py-2">Title</th><th className="w-24 px-2 py-2">Hours</th><th className="px-2 py-2">Topics</th>{!readOnly && <th className="w-10" />}</tr>
              </thead>
              <tbody className="divide-y divide-[#e3edfd]">
                {data.modules.map((r, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 font-bold text-[#12408f] whitespace-nowrap">Module {r.no}</td>
                    <td className="px-1.5 py-2"><Textarea rows={1} value={r.title} readOnly={readOnly} className={gapCls(`modules.${i}.title`)} onChange={(e) => update((d) => { d.modules[i].title = e.target.value; })} /></td>
                    <td className="px-1.5 py-2"><Input value={r.hours} readOnly={readOnly} className={gapCls(`modules.${i}.hours`)} onChange={(e) => update((d) => { d.modules[i].hours = e.target.value; })} /></td>
                    <td className="px-1.5 py-2"><Textarea rows={1} value={r.topics} readOnly={readOnly} className={gapCls(`modules.${i}.topics`)} onChange={(e) => update((d) => { d.modules[i].topics = e.target.value; })} /></td>
                    {!readOnly && <td className="px-1"><Button variant="ghost" size="icon" onClick={() => update((d) => { d.modules.splice(i, 1); })}><Trash2 className="h-4 w-4 text-slate-500" /></Button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "books":
        return (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f3f8ff] text-left text-[13px] font-semibold text-slate-700">
                <tr><th className="w-44 px-2 py-2">Type</th><th className="px-2 py-2">Author, title, publisher, year</th>{!readOnly && <th className="w-10" />}</tr>
              </thead>
              <tbody className="divide-y divide-[#e3edfd]">
                {data.books.map((r, i) => (
                  <tr key={i}>
                    <td className="px-1.5 py-2"><Input value={r.kind} readOnly={readOnly} onChange={(e) => update((d) => { d.books[i].kind = e.target.value; })} /></td>
                    <td className="px-1.5 py-2"><Textarea rows={1} value={r.title} readOnly={readOnly} className={gapCls(`books.${i}.title`)} onChange={(e) => update((d) => { d.books[i].title = e.target.value; })} /></td>
                    {!readOnly && <td className="px-1"><Button variant="ghost" size="icon" onClick={() => update((d) => { d.books.splice(i, 1); })}><Trash2 className="h-4 w-4 text-slate-500" /></Button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "sessions":
        return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="bg-[#f3f8ff] text-left text-[13px] font-semibold text-slate-700">
                <tr><th className="w-16 px-2 py-2">#</th><th className="w-32 px-2 py-2">Module</th><th className="px-2 py-2">Topic</th><th className="px-2 py-2">References</th><th className="px-2 py-2">Pedagogy</th><th className="px-2 py-2">CO</th><th className="w-32 px-2 py-2">Mode</th>{!readOnly && <th className="w-10" />}</tr>
              </thead>
              <tbody className="divide-y divide-[#e3edfd]">
                {data.sessions.map((r, i) => (
                  <tr key={i} className="align-middle">
                    <td className="px-1.5 py-2"><Input value={r.session} readOnly={readOnly} className="tabular-nums" onChange={(e) => update((d) => { d.sessions[i].session = e.target.value; })} /></td>
                    <td className="px-1.5 py-2">
                      <Select value={r.module} disabled={readOnly} className={gapCls(`sessions.${i}.module`)} onChange={(e) => update((d) => { d.sessions[i].module = e.target.value; })}>
                        <option value="">None</option>
                        {data.modules.map((m) => <option key={m.no} value={m.no}>{m.no}. {m.title.slice(0, 36)}</option>)}
                      </Select>
                    </td>
                    <td className="px-1.5 py-2"><Textarea rows={1} value={r.topic} readOnly={readOnly} className={gapCls(`sessions.${i}.topic`)} onChange={(e) => update((d) => { d.sessions[i].topic = e.target.value; })} /></td>
                    <td className="px-1.5 py-2"><Textarea rows={1} value={r.references} readOnly={readOnly} className={gapCls(`sessions.${i}.references`)} onChange={(e) => update((d) => { d.sessions[i].references = e.target.value; })} /></td>
                    <td className="px-1.5 py-2"><Textarea rows={1} value={r.pedagogy} readOnly={readOnly} className={gapCls(`sessions.${i}.pedagogy`)} onChange={(e) => update((d) => { d.sessions[i].pedagogy = e.target.value; })} /></td>
                    <td className="whitespace-nowrap px-2 py-2"><CodeToggles list={data.cos} value={r.co} disabled={readOnly} emptyText="Add COs" onChange={(v) => update((d) => { d.sessions[i].co = v; })} /></td>
                    <td className="px-1.5 py-2"><Input value={r.mode} readOnly={readOnly} className={gapCls(`sessions.${i}.mode`)} onChange={(e) => update((d) => { d.sessions[i].mode = e.target.value; })} /></td>
                    {!readOnly && <td className="px-1"><Button variant="ghost" size="icon" onClick={() => update((d) => { d.sessions.splice(i, 1); })}><Trash2 className="h-4 w-4 text-slate-500" /></Button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "assessments":
        return (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className={`rounded-xl border px-3.5 py-2.5 ${caOk ? "border-emerald-200 bg-emerald-50" : "border-orange-200 bg-orange-50"}`}>
                <div className="text-[13px] font-semibold text-slate-700">CA allocated</div>
                <div className={`text-lg font-bold tabular-nums ${caOk ? "text-emerald-700" : "text-orange-700"}`}>{caSum}{caMax ? ` / ${caMax}` : ""}</div>
              </div>
              <div className="rounded-xl border border-[#d3e2fa] bg-[#f3f8ff] px-3.5 py-2.5">
                <div className="text-[13px] font-semibold text-slate-700">End-sem (UE)</div>
                <div className="text-lg font-bold text-[#12408f] tabular-nums">{ueMax || "–"}</div>
              </div>
              <div className="rounded-xl border border-[#d3e2fa] bg-[#f3f8ff] px-3.5 py-2.5">
                <div className="text-[13px] font-semibold text-slate-700">Total marks</div>
                <div className="text-lg font-bold text-[#12408f] tabular-nums">{(caMax || caSum) + ueMax || "–"}</div>
              </div>
              <div className="rounded-xl border border-[#d3e2fa] bg-[#f3f8ff] px-3.5 py-2.5">
                <div className="text-[13px] font-semibold text-slate-700">Components</div>
                <div className="text-lg font-bold text-[#12408f] tabular-nums">{data.assessments.length}</div>
              </div>
            </div>
            <p className="text-xs text-slate-600">Say which COs each assessment measures. The marks for each CO are optional; if you give them, they must add up to the weightage.</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1240px] text-sm">
                <thead className="bg-[#f3f8ff] text-left text-[13px] font-semibold text-slate-700">
                  <tr>
                    <th className="w-20 px-2 py-2">No.</th><th className="min-w-[220px] px-2 py-2">Instrument</th><th className="w-20 px-2 py-2">Weight</th>
                    <th className="w-40 px-2 py-2">Dimension</th><th className="w-28 px-2 py-2">When</th>
                    <th className="w-36 px-2 py-2">COs assessed</th>
                    {data.cos.map((c) => <th key={c.code} className="w-16 px-1.5 py-2 text-center">{c.code}</th>)}
                    <th className="w-20 px-2 py-2 text-center">CO sum</th>{!readOnly && <th className="w-10" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e3edfd]">
                  {data.assessments.map((r, i) => {
                    const w = num(r.weight), cs = Object.values(r.co || {}).reduce((a, b) => a + num(b), 0);
                    const ok = !w || Math.abs(cs - w) < 0.01; // marks for each CO are optional
                    return (
                      <tr key={i} className="align-middle">
                        <td className="px-1.5 py-2"><Input value={r.code} readOnly={readOnly} onChange={(e) => update((d) => { d.assessments[i].code = e.target.value; })} /></td>
                        <td className="px-1.5 py-2"><Textarea rows={1} value={r.name} readOnly={readOnly} className={gapCls(`assessments.${i}.name`)} onChange={(e) => update((d) => { d.assessments[i].name = e.target.value; })} /></td>
                        <td className="px-1.5 py-2"><Input value={r.weight} readOnly={readOnly} className={`tabular-nums ${gapCls(`assessments.${i}.weight`)}`} onChange={(e) => update((d) => { d.assessments[i].weight = e.target.value; })} /></td>
                        <td className="px-1.5 py-2"><Input value={r.dimension} readOnly={readOnly} list="dims-list" className={gapCls(`assessments.${i}.dimension`)} onChange={(e) => update((d) => { d.assessments[i].dimension = e.target.value; })} /></td>
                        <td className="px-1.5 py-2"><Input value={r.when} readOnly={readOnly} placeholder="Week 6" className={gapCls(`assessments.${i}.when`)} onChange={(e) => update((d) => { d.assessments[i].when = e.target.value; })} /></td>
                        <td className="px-1.5 py-2"><Input value={r.cos || ""} readOnly={readOnly} placeholder="CO1, CO2" aria-label="COs assessed" className={gapCls(`assessments.${i}.cos`)} onChange={(e) => update((d) => { d.assessments[i].cos = e.target.value; })} /></td>
                        {data.cos.map((c) => (
                          <td key={c.code} className="px-1 py-2">
                            <Input value={r.co?.[c.code] || ""} readOnly={readOnly} className="px-1.5 text-center tabular-nums"
                              onChange={(e) => update((d) => { const v = e.target.value; if (v) d.assessments[i].co[c.code] = v; else delete d.assessments[i].co[c.code]; })} />
                          </td>
                        ))}
                        <td className="px-2 py-2 text-center">
                          <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                            !cs ? "bg-slate-100 text-slate-600" : ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                          }`}>{cs ? `${cs}${w ? `/${w}` : ""}` : "–"}</span>
                        </td>
                        {!readOnly && <td className="px-1"><Button variant="ghost" size="icon" onClick={() => update((d) => { d.assessments.splice(i, 1); })}><Trash2 className="h-4 w-4 text-slate-500" /></Button></td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  const addBtns: Record<string, { label: string; fn: (d: TlepData) => void }[]> = {
    pos: [
      { label: "Add PO", fn: (d) => d.pos.push({ code: `PO${two(nextNum(d.pos, "code", "PO"))}`, text: "" }) },
      { label: "Add PSO", fn: (d) => d.pos.push({ code: `PSO${two(nextNum(d.pos, "code", "PSO"))}`, text: "" }) },
    ],
    wks: [{ label: "Add WK", fn: (d) => d.wks.push({ code: `WK${nextNum(d.wks, "code")}`, text: "" }) }],
    los: [{ label: "Add LO", fn: (d) => d.los.push({ code: `LO${nextNum(d.los, "code")}`, text: "" }) }],
    cos: [{ label: "Add CO", fn: (d) => d.cos.push({ code: `CO${two(nextNum(d.cos, "code"))}`, text: "", level: "", po: {} }) }],
    dimensions: [{ label: "Add dimension", fn: (d) => d.dimensions.push({ name: "" }) }],
    activities: [{ label: "Add row", fn: (d) => d.activities.push({ co: "", pedagogy: "", skill: "", activity: "", dimension: "", lo: "" }) }],
    modules: [{ label: "Add module", fn: (d) => d.modules.push({ no: String(nextNum(d.modules, "no")), title: "", hours: "", topics: "" }) }],
    books: [{ label: "Add book", fn: (d) => d.books.push({ kind: "Text Book", title: "" }) }],
    sessions: [{ label: "Add session", fn: (d) => { const l = d.sessions[d.sessions.length - 1]; d.sessions.push({ module: l?.module || "", session: String(nextNum(d.sessions, "session")), topic: "", references: "", pedagogy: "", co: "", mode: "" }); } }],
    assessments: [{ label: "Add assessment", fn: (d) => d.assessments.push({ code: `CA-${nextNum(d.assessments, "code", "CA")}`, name: "", weight: "", dimension: "", when: "", cos: "", co: {} }) }],
  };

  const side = (cls: string) => narrow ? cls.split(" ").filter((c) => !c.startsWith("lg:")).join(" ") : cls;

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] items-start gap-5 ${narrow ? "" : "lg:grid-cols-[232px_minmax(0,1fr)]"}`}>
      {/* Grouped Sticky Sidebar */}
      <aside className={side("sticky top-14 z-20 -mx-4 min-w-0 border-b border-[#d3e2fa] bg-white px-4 py-2 lg:top-[76px] lg:mx-0 lg:max-h-[calc(100vh-96px)] lg:overflow-y-auto lg:rounded-2xl lg:border lg:p-3")}>
        <div className={side("mb-3 hidden border-b border-[#e3edfd] px-2 pb-3 pt-1 lg:block")}>
          <div className="mb-1.5 flex items-center justify-between text-sm font-semibold text-[#12408f]">
            <span>{doneCount} of {spec.sections.length} parts done</span>
            <span className="tabular-nums text-slate-600">{Math.round((doneCount * 100) / spec.sections.length)}%</span>
          </div>
          <ProgressBar value={(doneCount * 100) / spec.sections.length} />
        </div>
        <nav aria-label="Parts of the TLEP" className={side("flex gap-1 overflow-x-auto lg:grid lg:gap-3")}>
          {GROUPS.map(([g, keys]) => (
            <div key={g} className={side("flex shrink-0 gap-1 lg:grid lg:gap-0.5")}>
              <div className={side("hidden px-2 pb-0.5 text-[13px] font-bold text-slate-900 lg:block")}>{g}</div>
              {keys.filter((k) => labelOf[k]).map((k) => {
                const n = gaps.filter((x) => x.section === k).length;
                const m = checks.filter((x) => x.section === k).length;
                const isAct = active === k;
                const isOpt = k === "wks" && !data.wks.length && !n && !m;
                return (
                  <a
                    key={k}
                    href={`#s-${k}`}
                    onClick={() => setActive(k)}
                    className={`${side("lg:min-h-8")} relative grid min-h-10 grid-cols-[8px_minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-2.5 text-sm transition-colors ${
                      isAct ? "font-semibold text-[#12408f]" : "text-slate-600 hover:bg-[#f3f8ff] hover:text-slate-900"
                    }`}
                  >
                    {isAct && (
                      <motion.span layoutId="sec-nav" transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-[#e8f0fe]" />
                    )}
                    <span className={`relative z-10 h-2 w-2 rounded-full ${n || m ? "bg-[#c77700]" : isOpt ? "bg-slate-300" : "bg-[#0a7d4b]"}`} />
                    <span className="relative z-10 leading-tight max-lg:whitespace-nowrap lg:py-1.5">{labelOf[k]}</span>
                    {(n || m) > 0 && <span className="relative z-10 text-[13px] font-bold text-[#a35f00] tabular-nums">{n + m}</span>}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      {/* Main Editor Column */}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        {uploading && <LoadingScreen over text="Reading your document…" note="The boxes are being filled from it. Please keep this page open." />}
        {!readOnly && onUpload && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b9d0f3] bg-[#e8f0fe] px-4 py-3.5 sm:px-5">
            <div>
              <div className="text-base font-bold text-[#12408f]">Fill the empty boxes from a file</div>
              <div className="text-sm text-slate-700">Word, PDF or Excel. What is already filled stays as it is.</div>
            </div>
            <label className={`${buttonVariants({ variant: "ghost" })} focus-within:ring-3 focus-within:ring-[#2563eb]/30`}>
              <FileUp className="h-4 w-4" />
              {uploading ? "Reading…" : "Choose file"}
              <input
                type="file"
                accept=".docx,.doc,.pdf,.xlsx,.xlsm"
                className="sr-only"
                disabled={uploading}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  setUploading(true);
                  try { await onUpload(f); } finally { setUploading(false); }
                }}
              />
            </label>
          </div>
        )}

        {spec.sections.map(([k, label], idx) => {
          const n = gaps.filter((x) => x.section === k).length;
          const m = checks.filter((x) => x.section === k).length;
          const isOpt = k === "wks" && !data.wks.length && !n && !m;
          const prev = spec.sections[idx - 1], nxt = spec.sections[idx + 1];
          return (
            <section
              key={k}
              id={`s-${k}`}
              data-tlep-sec
              className="rounded-2xl border border-[#d3e2fa] bg-white p-4 sm:p-5 scroll-mt-32 lg:scroll-mt-20"
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <h2 className="text-xl font-bold tracking-[-0.01em] text-[#12408f]">{label}</h2>
                <span className={`rounded-md border px-2 py-1 text-[13px] font-semibold leading-none whitespace-nowrap ${
                  n || m ? "border-orange-200 bg-orange-50 text-orange-700" : isOpt ? "border-[#d3e2fa] bg-[#f3f8ff] text-slate-600" : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}>
                  {n ? `${n} left` : m ? `${m} to fix` : isOpt ? "Optional" : "Done"}
                </span>
              </div>

              {renderSection(k)}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#e3edfd] pt-3">
                <div className="flex flex-wrap gap-2">
                  {!readOnly && addBtns[k]?.map((a) => (
                    <Button key={a.label} variant="ghost" size="sm" onClick={() => update(a.fn)}>
                      <Plus className="h-3.5 w-3.5" /> {a.label}
                    </Button>
                  ))}
                </div>
                <div className="ml-auto flex items-center gap-3 text-xs font-medium">
                  {prev && <a href={`#s-${prev[0]}`} className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-600"><ArrowLeft className="h-3 w-3" /> {prev[1]}</a>}
                  {nxt && <a href={`#s-${nxt[0]}`} className="inline-flex items-center gap-1 text-blue-700 hover:underline">{nxt[1]} <ArrowRight className="h-3 w-3" /></a>}
                </div>
              </div>
            </section>
          );
        })}

        {/* Sticky Bottom Bar */}
        <div className={`${narrow ? "" : "sticky bottom-[calc(var(--dock)+12px)] z-20 shadow-[0_10px_30px_-10px_rgba(18,64,143,0.35)]"} flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-2xl border border-[#b9d0f3] bg-white px-3 py-2.5 sm:px-5`}>
          <span role="status" className="text-sm font-semibold text-slate-700">{savedText || `${gaps.length + checks.length} left to complete`}</span>
          <div className="flex items-center gap-2">
            <a href={wordUrl} onClick={(e) => { e.preventDefault(); downloadFile(wordUrl, "TLEP.docx").catch(() => {}); }} className={buttonVariants({ variant: "ghost" })}>
              <Download className="h-3.5 w-3.5" /> Word file
            </a>
            {!readOnly && onSubmitClick && (
              <Button onClick={onSubmitClick}>
                <Check className="h-3.5 w-3.5" /> Check and submit
              </Button>
            )}
          </div>
        </div>
      </div>

      <datalist id="dims-list">
        {data.dimensions.filter((r) => r.name).map((r) => <option key={r.name} value={r.name} />)}
      </datalist>
    </div>
  );
}
