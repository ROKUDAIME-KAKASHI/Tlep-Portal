import * as React from "react";
import { SkeletonRows } from "@/components/ui/skeleton";
import { Download, KeyRound, Plus, Users } from "lucide-react";
import { api, ApiError, fmtWhen } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { Button } from "@/components/ui/button";
import { DepartmentFilter, DepartmentRows, useDepartmentGroups } from "@/components/DepartmentGroups";

interface LoginRow { code: string; name: string; campus: string; faculty: string; school: string; username?: string; last_login?: string; }
interface MadeRow { dept: { code: string; name: string; campus: string }; username: string; password: string; }

export default function OfficeLoginsPage() {
  const { toast } = useApp();
  const [table, setTable] = React.useState<LoginRow[]>([]);
  const [made, setMade] = React.useState<MadeRow[]>([]);

  const groups = useDepartmentGroups(table, (r) => r);

  const load = React.useCallback(async () => {
    setTable((await api<{ table: LoginRow[] }>("/api/office/logins")).table);
  }, []);

  React.useEffect(() => { load(); }, [load]);

  async function make(dept?: string, name?: string) {
    if (dept && !window.confirm(`Give ${name} a new password? The present one stops working immediately.`)) return;
    try {
      const r = await api<{ made: MadeRow[] }>("/api/office/logins", { body: dept ? { dept } : {} });
      setMade(r.made);
      toast(`Generated ${r.made.length} login${r.made.length === 1 ? "" : "s"}.`, "success");
      load();
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not generate login.", "error");
    }
  }

  function downloadCsv() {
    const lines = [["Department", "Campus", "Username", "Password"], ...made.map((m) => [m.dept.name, m.dept.campus, m.username, m.password])];
    const csv = "\ufeff" + lines.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "TLEP logins.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const missingCount = table.filter((r) => !r.username).length;

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#12408f]">Logins</h1>
        <p className="text-sm text-slate-500">One login for each department. Independent from Board of Studies.</p>
      </div>

      {made.length > 0 && (
        <SpotlightCard className="border-amber-300 bg-amber-50/40">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 px-5 py-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#12408f]"><KeyRound className="h-4 w-4" /> New password{made.length > 1 ? "s" : ""} (shown once)</h2>
            <Button variant="ghost" size="sm" onClick={downloadCsv}><Download className="h-3.5 w-3.5" /> Download CSV</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-amber-100/60 text-xs font-semibold text-slate-700">
                <tr><th className="px-5 py-2 text-left">Department</th><th className="px-3 py-2 text-left">Campus</th><th className="px-3 py-2 text-left">Username</th><th className="px-5 py-2 text-left">Password</th></tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {made.map((m) => (
                  <tr key={m.username}><td className="px-5 py-2">{m.dept.name}</td><td className="px-3 py-2">{m.dept.campus}</td><td className="px-3 py-2 font-mono">{m.username}</td><td className="px-5 py-2 font-mono font-bold">{m.password}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      )}

      <SpotlightCard>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#12408f]"><Users className="h-4 w-4" /> Departments{table.length > 0 && ` (${groups.shown.length} of ${table.length})`}</h2>
          {missingCount > 0 && <Button size="sm" onClick={() => make()}><Plus className="h-3.5 w-3.5" /> Make {missingCount} missing</Button>}
        </div>
        {table.length > 0 && <DepartmentFilter g={groups} />}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
              <tr><th className="px-3 py-2.5 sm:px-5 text-left">Department</th><th className="px-3 py-2.5 text-left">Username</th><th className="hidden px-3 py-2.5 text-left sm:table-cell">Last sign-in</th><th className="px-3 py-2.5 sm:px-5 text-right" /></tr>
            </thead>
            {!table.length ? <tbody><SkeletonRows cols={4} /></tbody> : (
              <DepartmentRows g={groups} cols={4} onClear={() => { groups.setFind(""); groups.choose(""); }} row={(r) => (
                <tr key={r.code} className="border-t border-slate-100 hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 sm:px-5"><strong>{r.name}</strong><div className="text-xs text-slate-500">{r.code} · {r.campus}</div></td>
                  <td className="px-3 py-2.5 font-mono text-xs">{r.username || "–"}</td>
                  <td className="hidden px-3 py-2.5 sm:table-cell text-xs text-slate-500">{r.last_login ? fmtWhen(r.last_login) : r.username ? "Not yet" : "–"}</td>
                  <td className="px-3 py-2.5 sm:px-5 text-right">
                    <Button variant="ghost" size="sm" onClick={() => make(r.code, r.name)}>
                      {r.username ? "New password" : "Make login"}
                    </Button>
                  </td>
                </tr>
              )} />
            )}
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}
