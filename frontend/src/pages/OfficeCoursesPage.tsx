import * as React from "react";
import { SkeletonRows } from "@/components/ui/skeleton";
import { Building2, Download, Upload } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { DepartmentFilter, DepartmentRows, useDepartmentGroups } from "@/components/DepartmentGroups";

interface Row { code: string; name: string; campus: string; faculty: string; school: string; programmes: number; filled: number; courses: number; }

export default function OfficeCoursesPage() {
  const { term, toast } = useApp();
  const [table, setTable] = React.useState<Row[]>([]);
  const [templateUrl, setTemplateUrl] = React.useState("/office/courses/template");
  const [file, setFile] = React.useState<File | null>(null);
  const [replace, setReplace] = React.useState("0");
  const [errors, setErrors] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);

  const groups = useDepartmentGroups(table, (r) => r);

  const load = React.useCallback(async () => {
    const r = await api<{ table: Row[]; template_url: string }>("/api/office/courses");
    setTable(r.table);
    setTemplateUrl(r.template_url);
  }, []);

  React.useEffect(() => { load(); }, [load]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) { toast("Choose an Excel file first.", "error"); return; }
    setBusy(true);
    setErrors([]);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("replace", replace);
      const r = await api<{ count: number }>("/api/office/courses", { form: fd });
      toast(`Loaded ${r.count} courses!`, "success");
      setFile(null);
      load();
    } catch (ex) {
      if (ex instanceof ApiError) {
        toast(ex.message, "error");
        setErrors((ex.data.errors as string[]) || []);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#12408f]">Course lists</h1>
        <p className="text-sm text-slate-500">Courses departments choose from · {term.year} · {term.name}</p>
      </div>

      {errors.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          <strong className="text-sm">Nothing was loaded. Fix these errors:</strong>
          <ul className="mt-2 max-h-56 list-disc space-y-0.5 overflow-y-auto pl-5">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}

      <SpotlightCard className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#12408f]"><Upload className="h-4 w-4" /> Load from Excel</h2>
          <a href={templateUrl} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#12408f] hover:bg-slate-50">
            <Download className="h-3.5 w-3.5" /> Download template
          </a>
        </div>
        <form onSubmit={onSubmit} className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
          <label className="grid gap-1 text-xs font-semibold text-slate-600">
            Course list (.xlsx)
            <input type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-1.5 file:font-semibold file:text-[#12408f]" />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600">
            If a programme already has a list
            <Select value={replace} onChange={(e) => setReplace(e.target.value)}>
              <option value="0">Add to it, update matching codes</option>
              <option value="1">Replace it with the file</option>
            </Select>
          </label>
          <Button type="submit" disabled={busy}>{busy ? "Loading…" : "Load"}</Button>
        </form>
      </SpotlightCard>

      <SpotlightCard>
        <div className="border-b border-slate-100 px-5 py-3 text-sm font-bold text-[#12408f]"><Building2 className="mr-1.5 inline h-4 w-4" /> Departments{table.length > 0 && ` (${groups.shown.length} of ${table.length})`}</div>
        {table.length > 0 && <DepartmentFilter g={groups} />}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
              <tr><th className="px-3 py-2.5 sm:px-5 text-left">Department</th><th className="px-1.5 py-2.5 text-center sm:px-3">Programmes</th><th className="px-1.5 py-2.5 text-center sm:px-3">With list</th><th className="px-3 py-2.5 sm:px-5 text-center">Courses</th></tr>
            </thead>
            {!table.length ? <tbody><SkeletonRows cols={4} /></tbody> : (
              <DepartmentRows g={groups} cols={4} onClear={() => { groups.setFind(""); groups.choose(""); }} row={(r) => (
                <tr key={r.code} className="border-t border-slate-100 hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 sm:px-5"><strong>{r.name}</strong><div className="text-xs text-slate-500">{r.code} · {r.campus}</div></td>
                  <td className="px-1.5 py-2.5 text-center sm:px-3 tabular-nums">{r.programmes}</td>
                  <td className="px-1.5 py-2.5 text-center sm:px-3 tabular-nums">{r.filled}</td>
                  <td className="px-3 py-2.5 sm:px-5 text-center tabular-nums">{r.courses}</td>
                </tr>
              )} />
            )}
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
