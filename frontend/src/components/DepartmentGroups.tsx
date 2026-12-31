import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { Search, X } from "lucide-react";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** The Office's lists of schools, separated by campus: Bangalore, by faculty and school, and Kochi, by school (it has no faculties).
    What is chosen stays in the address, so Back from a department comes to the same list. */
export interface Dept { code: string; name: string; campus: string; faculty: string; school: string }

export const BANGALORE = "Bangalore", KOCHI = "Kochi";
const OTHER = "Other schools";
export const placeOf = (d: Dept) => d.campus === "Kochi Campus" ? KOCHI : BANGALORE;
export const groupOf = (d: Dept) => (placeOf(d) === KOCHI ? d.school : d.faculty) || OTHER;
const short = (s: string) => s.replace(/^(Faculty|School) of /, "");
const names = (list: string[]) => [...new Set(list)].sort((a, b) => Number(a === OTHER) - Number(b === OTHER) || a.localeCompare(b));

/** rows: all the departments of the page. keep: the page's own filter, if it has one. */
export function useDepartmentGroups<T>(rows: T[], dept: (row: T) => Dept, keep: (row: T) => boolean = () => true) {
  const [params, setParams] = useSearchParams();
  const [find, setFind] = React.useState("");
  const places = [BANGALORE, KOCHI].filter((x) => rows.some((r) => placeOf(dept(r)) === x));
  const place = places.find((x) => x === params.get("campus")) || "";
  const here = rows.filter((r) => placeOf(dept(r)) === place);
  const groups = names(here.map((r) => groupOf(dept(r))));
  const group = groups.find((g) => g === params.get("faculty")) || "";
  const schools = names(here.filter((r) => groupOf(dept(r)) === group).map((r) => dept(r).school));
  const school = schools.find((s) => s === params.get("school")) || "";

  const choose = (c: string, g = "", s = "") => setParams((p) => {
    for (const [k, v] of [["campus", c], ["faculty", g], ["school", s]]) if (v) p.set(k, v); else p.delete(k);
    return p;
  }, { replace: true });

  const words = find.trim().toLowerCase().split(/\s+/);
  const shown = rows.filter((r) => {
    const d = dept(r), text = `${d.name} ${d.code} ${placeOf(d)} ${d.campus} ${d.school} ${d.faculty}`.toLowerCase();
    return keep(r) && words.every((w) => text.includes(w))
      && (!place || placeOf(d) === place) && (!group || groupOf(d) === group) && (!school || d.school === school);
  });
  const sections = places.map((name) => {
    const mine = shown.filter((r) => placeOf(dept(r)) === name);
    return { name, groups: names(mine.map((r) => groupOf(dept(r)))).map((g) => {
      const its = mine.filter((r) => groupOf(dept(r)) === g);
      return { name: g, schools: names(its.map((r) => dept(r).school)).map((s) => ({ name: s, rows: its.filter((r) => dept(r).school === s) })) };
    }) };
  }).filter((p) => p.groups.length);

  return { find, setFind, places, place, group, school, groups, schools, choose, sections };
}
type Groups = ReturnType<typeof useDepartmentGroups>;

function Chip({ on, onClick, children, small }: { on: boolean; onClick: () => void; children: React.ReactNode; small?: boolean }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn("inline-flex items-center rounded-[10px] border font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1",
        small ? "h-9 px-3 text-[13px]" : "h-10 px-3.5 text-sm",
        on ? (small ? "border-blue-600 bg-blue-50 text-blue-800" : "border-[#1d56c4] bg-[#1d56c4] text-white") : "border-[#b9d0f3] bg-white text-[#12408f] hover:border-slate-400 hover:bg-[#f3f8ff]")}>
      {children}
    </button>
  );
}

/** Campus, then its faculties or schools: buttons on a computer, lists to choose from on a phone. */
export function DepartmentFilter({ g }: { g: Omit<Groups, "sections"> }) {
  const second = g.place === KOCHI ? "School" : "Faculty";
  const every = g.place === KOCHI ? "All schools" : "All faculties";
  return (
    <div className="grid gap-3 px-4 pb-4 sm:px-5">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Campus" className="flex flex-wrap gap-2">
          <Chip on={!g.place} onClick={() => g.choose("")}>All campuses</Chip>
          {g.places.map((x) => <Chip key={x} on={g.place === x} onClick={() => g.choose(x)}>{x}</Chip>)}
        </div>
        <div className="relative w-full sm:ml-auto sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
          <Input value={g.find} onChange={(e) => g.setFind(e.target.value)} aria-label="Search schools and departments" placeholder="Search a school or department" className="pl-9 pr-10" />
          {g.find && <button type="button" onClick={() => g.setFind("")} aria-label="Clear the search" className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-600 hover:text-slate-800"><X className="h-4 w-4" /></button>}
        </div>
      </div>
      {g.place && (
        <label className="grid gap-1 text-[13px] font-semibold text-slate-700 sm:hidden">{second}
          <Select value={g.group} onChange={(e) => g.choose(g.place, e.target.value)} className="h-11">
            <option value="">{every}</option>
            {g.groups.map((x) => <option key={x} value={x}>{short(x)}</option>)}
          </Select>
        </label>
      )}
      {g.place && (
        <div role="group" aria-label={second} className="hidden flex-wrap items-center gap-2 border-l-2 border-blue-200 pl-3 sm:flex">
          <Chip small on={!g.group} onClick={() => g.choose(g.place)}>{every}</Chip>
          {g.groups.map((x) => <Chip small key={x} on={g.group === x} onClick={() => g.choose(g.place, g.group === x ? "" : x)}>{short(x)}</Chip>)}
        </div>
      )}
      {g.group && g.schools.length > 1 && (
        <label className="grid gap-1 text-[13px] font-semibold text-slate-700 sm:max-w-sm">School
          <Select value={g.school} onChange={(e) => g.choose(g.place, g.group, e.target.value)} className="h-11">
            <option value="">All its schools</option>
            {g.schools.map((x) => <option key={x} value={x}>{short(x)}</option>)}
          </Select>
        </label>
      )}
    </div>
  );
}

/** The table's body: a heading for each campus, a line for each faculty and school, then its departments. */
export function DepartmentRows<T>({ g, cols, row, onClear }: { g: { sections: { name: string; groups: { name: string; schools: { name: string; rows: T[] }[] }[] }[] }; cols: number; row: (r: T) => React.ReactNode; onClear: () => void }) {
  if (!g.sections.length) return (
    <tbody><tr><td colSpan={cols} className="px-5 py-8 text-center text-sm text-slate-600">
      No school matches. <button type="button" onClick={onClear} className="font-semibold text-blue-700 underline">Show all schools</button>
    </td></tr></tbody>
  );
  return (
    <>
      {g.sections.map((c) => (
        <tbody key={c.name}>
          <tr><th colSpan={cols} scope="colgroup" className="bg-[#12408f] px-4 py-3 text-left text-lg font-bold tracking-[-0.01em] text-white sm:px-5">{c.name}</th></tr>
          {c.groups.map((f) => (
            <React.Fragment key={f.name}>
              <tr><th colSpan={cols} scope="colgroup" className="border-t border-[#d3e2fa] bg-[#e8f0fe] px-4 py-2.5 text-left text-[15px] font-bold text-[#12408f] sm:px-5">{f.name}</th></tr>
              {f.schools.map((s) => (
                <React.Fragment key={s.name}>
                  {s.name !== f.name && <tr><th colSpan={cols} scope="colgroup" className="border-t border-[#e3edfd] px-4 pb-1 pt-4 text-left text-[13px] font-semibold text-slate-600 sm:px-5">{s.name}</th></tr>}
                  {s.rows.map(row)}
                </React.Fragment>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      ))}
    </>
  );
}
