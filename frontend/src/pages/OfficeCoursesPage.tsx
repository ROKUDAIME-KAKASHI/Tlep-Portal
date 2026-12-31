import * as React from "react";
import { SkeletonRows } from "@/components/ui/skeleton";
import { Download, FileUp } from "lucide-react";
import { api, ApiError, downloadFile } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { PageHead, PanelHead } from "@/components/ui/page";
import { Button, buttonVariants } from "@/components/ui/button";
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
      toast(`${r.count} courses loaded.`, "success");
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
      <PageHead title="Course lists">The courses that departments choose from, {term.year}, {term.name}.</PageHead>

      {errors.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-950">
          <strong className="text-base">Nothing was loaded. Fix these errors:</strong>
          <ul className="mt-2 max-h-56 list-disc space-y-0.5 overflow-y-auto pl-5">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}

      <SpotlightCard>
        <PanelHead title="Load a course list" note="Fill the template in Excel, then load it here.">
          <a href={templateUrl} onClick={(e) => { e.preventDefault(); downloadFile(templateUrl, "TLEP course list template.xlsx").catch((ex) => toast(ex instanceof Error ? ex.message : "Download failed.", "error")); }} className={buttonVariants({ variant: "ghost" })}><Download className="h-4 w-4" /> Download template</a>
        </PanelHead>
        <form onSubmit={onSubmit} className="grid gap-4 px-4 pb-5 sm:px-5 md:grid-cols-[1fr_1fr_auto] md:items-end">
          <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
            Excel file (.xlsx)
            <span className={`flex h-11 cursor-pointer items-center gap-2.5 rounded-[10px] border border-dashed px-3 text-[15px] font-normal focus-within:ring-3 focus-within:ring-[#2563eb]/20 ${file ? "border-emerald-400 bg-emerald-50 text-emerald-950" : "border-[#1d56c4] bg-[#f3f8ff] text-[#12408f] hover:bg-[#e8f0fe]"}`}>
              <FileUp className="h-5 w-5 shrink-0" /><span className="truncate">{file ? file.name : "Choose the file"}</span>
              <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </span>
          </label>
          <label className="grid gap-1 text-[13px] font-semibold text-slate-700">
            If a programme already has a list
            <Select value={replace} onChange={(e) => setReplace(e.target.value)}>
              <option value="0">Add to it, update matching codes</option>
              <option value="1">Replace it with the file</option>
            </Select>
          </label>
          <Button type="submit" disabled={busy}>{busy ? "Loading…" : "Load the list"}</Button>
        </form>
      </SpotlightCard>

      <SpotlightCard className="overflow-hidden">
        <PanelHead title="Schools" />
        {table.length > 0 && <DepartmentFilter g={groups} />}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#f3f8ff] text-[13px] font-semibold text-slate-700">
              <tr><th className="px-3 py-2.5 sm:px-5 text-left">Department</th><th className="px-1.5 py-2.5 text-center sm:px-3">Programmes</th><th className="px-1.5 py-2.5 text-center sm:px-3">With list</th><th className="px-3 py-2.5 sm:px-5 text-center">Courses</th></tr>
            </thead>
            {!table.length ? <tbody><SkeletonRows cols={4} /></tbody> : (
              <DepartmentRows g={groups} cols={4} onClear={() => { groups.setFind(""); groups.choose(""); }} row={(r) => (
                <tr key={r.code} className="border-t border-[#e3edfd] hover:bg-[#f7faff]">
                  <td className="px-3 py-2.5 sm:px-5"><span className="text-[15px] font-semibold text-[#0f2350]">{r.name}</span><div className="text-[13px] text-slate-600">{r.campus}, {r.code}</div></td>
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
