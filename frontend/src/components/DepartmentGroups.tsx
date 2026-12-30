import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { Search, X } from "lucide-react";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** The Office's lists of departments, separated by faculty and school. Kochi's departments have a school but no faculty, so
    Kochi is a group of its own. What is chosen stays in the address, so Back from a department comes to the same list. */
export interface Dept { code: string; name: string; campus: string; faculty: string; school: string }

const KOCHI = "Kochi Campus", OTHER = "Other departments";
const groupOf = (d: Dept) => d.campus === KOCHI ? KOCHI : d.faculty || OTHER;
const last = (g: string) => g === OTHER ? 2 : g === KOCHI ? 1 : 0;
const short = (s: string) => s.replace(/^(Faculty|School) of /, "");

const tally = (names: string[]) => {
  const n = new Map<string, number>();
  names.forEach((x) => n.set(x, (n.get(x) || 0) + 1));
  return n;
};

/** rows: all the departments of the page. keep: the page's own filter, if it has one. */
export function useDepartmentGroups<T>(rows: T[], dept: (row: T) => Dept, keep: (row: T) => boolean = () => true) {
  const [params, setParams] = useSearchParams();
  const [find, setFind] = React.useState("");
  const groups = [...new Set(rows.map((r) => groupOf(dept(r))))].sort((a, b) => last(a) - last(b) || a.localeCompare(b));
  const group = groups.find((g) => g === params.get("faculty")) || "";
  const inGroup = rows.filter((r) => groupOf(dept(r)) === group);
  const schools = [...new Set(inGroup.map((r) => dept(r).school))].sort();
  const school = schools.find((s) => s === params.get("school")) || "";

  const choose = (g: string, s = "") => setParams((p) => {
    p.delete("faculty"); p.delete("school");
    if (g) p.set("faculty", g);
    if (s) p.set("school", s);
    return p;
  }, { replace: true });

  const words = find.trim().toLowerCase().split(/\s+/);
  const matching = rows.filter((r) => {
    const d = dept(r), text = `${d.name} ${d.code} ${d.campus} ${d.school} ${d.faculty}`.toLowerCase();
    return keep(r) && words.every((w) => text.includes(w));
  });
  const shown = matching.filter((r) => (!group || groupOf(dept(r)) === group) && (!school || dept(r).school === school));
  const sections = groups.map((name) => {
    const mine = shown.filter((r) => groupOf(dept(r)) === name);
    return { name, rows: mine, schools: [...new Set(mine.map((r) => dept(r).school))].sort().map((s) => ({ name: s, rows: mine.filter((r) => dept(r).school === s) })) };
  }).filter((g) => g.rows.length);

  return {
    find, setFind, group, school, groups, schools, choose, sections, shown, all: matching.length,
    byGroup: tally(matching.map((r) => groupOf(dept(r)))),
    bySchool: tally(matching.filter((r) => groupOf(dept(r)) === group).map((r) => dept(r).school)),
  };
}
type Groups = ReturnType<typeof useDepartmentGroups>;

function Chip({ on, n, onClick, children, small }: { on: boolean; n: number; onClick: () => void; children: React.ReactNode; small?: boolean }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn("inline-flex items-center gap-2 rounded-[10px] border font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1",
        small ? "h-9 px-3 text-[13px]" : "h-10 px-3.5 text-sm",
        on ? (small ? "border-blue-600 bg-blue-50 text-blue-800" : "border-[#1d56c4] bg-[#1d56c4] text-white") : "border-[#b9d0f3] bg-white text-[#12408f] hover:border-slate-400 hover:bg-[#f3f8ff]",
        !n && !on && "text-slate-600")}>
      {children}
      <span className={cn("text-xs font-medium tabular-nums", on ? (small ? "text-blue-800" : "text-blue-100") : "text-slate-600")}>{n}</span>
    </button>
  );
}

/** Faculty, then its schools: buttons on a computer, two lists to choose from on a phone. */
export function DepartmentFilter({ g }: { g: Omit<Groups, "sections" | "shown"> }) {
  return (
    <div className="grid gap-3 px-4 pb-4 sm:px-5">
      <div className="relative w-full sm:max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
        <Input value={g.find} onChange={(e) => g.setFind(e.target.value)} aria-label="Search departments" placeholder="Search a department, school or campus" className="pl-9 pr-10" />
        {g.find && <button type="button" onClick={() => g.setFind("")} aria-label="Clear the search" className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-600 hover:text-slate-800"><X className="h-4 w-4" /></button>}
      </div>
      <div className="grid gap-3 sm:hidden">
        <label className="grid gap-1 text-[13px] font-semibold text-slate-700">Faculty
          <Select value={g.group} onChange={(e) => g.choose(e.target.value)} className="h-11">
            <option value="">All faculties ({g.all})</option>
            {g.groups.map((x) => <option key={x} value={x}>{short(x)} ({g.byGroup.get(x) || 0})</option>)}
          </Select>
        </label>
        {g.schools.length > 1 && (
          <label className="grid gap-1 text-[13px] font-semibold text-slate-700">School
            <Select value={g.school} onChange={(e) => g.choose(g.group, e.target.value)} className="h-11">
              <option value="">All schools ({g.byGroup.get(g.group) || 0})</option>
              {g.schools.map((x) => <option key={x} value={x}>{short(x)} ({g.bySchool.get(x) || 0})</option>)}
            </Select>
          </label>
        )}
      </div>
      <div role="group" aria-label="Faculty" className="hidden flex-wrap gap-2 sm:flex">
        <Chip on={!g.group} n={g.all} onClick={() => g.choose("")}>All</Chip>
        {g.groups.map((x) => <Chip key={x} on={g.group === x} n={g.byGroup.get(x) || 0} onClick={() => g.choose(g.group === x ? "" : x)}>{short(x)}</Chip>)}
      </div>
      {g.schools.length > 1 && (
        <div role="group" aria-label="School" className="hidden flex-wrap items-center gap-2 border-l-2 border-blue-200 pl-3 sm:flex">
          <Chip small on={!g.school} n={g.byGroup.get(g.group) || 0} onClick={() => g.choose(g.group)}>All schools</Chip>
          {g.schools.map((x) => <Chip small key={x} on={g.school === x} n={g.bySchool.get(x) || 0} onClick={() => g.choose(g.group, g.school === x ? "" : x)}>{short(x)}</Chip>)}
        </div>
      )}
    </div>
  );
}

/** The table's body: a heading for each faculty, a line for each school, then its departments. */
export function DepartmentRows<T>({ g, cols, row, onClear }: { g: { sections: { name: string; rows: T[]; schools: { name: string; rows: T[] }[] }[] }; cols: number; row: (r: T) => React.ReactNode; onClear: () => void }) {
  if (!g.sections.length) return (
    <tbody><tr><td colSpan={cols} className="px-5 py-8 text-center text-sm text-slate-600">
      No department matches. <button type="button" onClick={onClear} className="font-semibold text-blue-700 underline">Show all departments</button>
    </td></tr></tbody>
  );
  return (
    <>
      {g.sections.map((f, i) => (
        <tbody key={f.name}>
          {i > 0 && <tr aria-hidden><td colSpan={cols} className="hidden" /></tr>}
          <tr><th colSpan={cols} scope="colgroup" className="border-t border-[#d3e2fa] bg-[#e8f0fe] px-4 py-3 text-left text-base font-bold tracking-[-0.01em] text-[#12408f] sm:px-5">
            {f.name} <span className="ml-1.5 text-sm font-medium text-slate-600">{f.rows.length} department{f.rows.length > 1 ? "s" : ""}</span>
          </th></tr>
          {f.schools.map((s) => (
            <React.Fragment key={s.name}>
              <tr><th colSpan={cols} scope="colgroup" className="border-t border-[#e3edfd] px-4 pb-1 pt-4 text-left text-[13px] font-semibold text-slate-600 sm:px-5">{s.name}</th></tr>
              {s.rows.map(row)}
            </React.Fragment>
          ))}
        </tbody>
      ))}
    </>
  );
}
