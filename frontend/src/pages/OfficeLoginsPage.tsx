import * as React from "react";
import { SkeletonRows } from "@/components/ui/skeleton";
import { Download, Plus } from "lucide-react";
import { api, ApiError, fmtWhen } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { PageHead, PanelHead } from "@/components/ui/page";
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
      toast(`${r.made.length} login${r.made.length === 1 ? "" : "s"} made.`, "success");
      load();
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not make the login.", "error");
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
      <PageHead title="Logins" actions={missingCount > 0 && <Button onClick={() => make()}><Plus className="h-4 w-4" /> Make {missingCount} missing login{missingCount > 1 ? "s" : ""}</Button>}>One login for each department.</PageHead>

      {made.length > 0 && (
        <SpotlightCard className="overflow-hidden border-amber-300 bg-amber-50">
          <PanelHead title={`New password${made.length > 1 ? "s" : ""}`} note="Shown only once. Save or send them now.">
            <Button variant="ghost" onClick={downloadCsv}><Download className="h-4 w-4" /> Download the list</Button>
          </PanelHead>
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

      <SpotlightCard className="overflow-hidden">
        <PanelHead title="Departments" note={table.length ? (groups.shown.length === table.length ? `All ${table.length}` : `${groups.shown.length} of ${table.length}`) : undefined} />
        {table.length > 0 && <DepartmentFilter g={groups} />}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#f3f8ff] text-[13px] font-semibold text-slate-700">
              <tr><th className="px-3 py-2.5 sm:px-5 text-left">Department</th><th className="hidden px-3 py-2.5 text-left sm:table-cell">Username</th><th className="hidden px-3 py-2.5 text-left sm:table-cell">Last sign-in</th><th className="px-3 py-2.5 sm:px-5 text-right"><span className="sr-only">Action</span></th></tr>
            </thead>
            {!table.length ? <tbody><SkeletonRows cols={4} /></tbody> : (
              <DepartmentRows g={groups} cols={4} onClear={() => { groups.setFind(""); groups.choose(""); }} row={(r) => (
                <tr key={r.code} className="border-t border-[#e3edfd] hover:bg-[#f7faff]">
                  <td className="px-3 py-2.5 sm:px-5"><span className="text-[15px] font-semibold text-[#0f2350]">{r.name}</span><div className="text-[13px] text-slate-600">{r.campus}, {r.code}</div><div className="text-[13px] text-slate-600 sm:hidden">{r.username ? <>Username <b className="text-slate-800">{r.username}</b></> : "No login yet"}</div></td>
                  <td className="hidden px-3 py-2.5 text-sm sm:table-cell">{r.username || "–"}</td>
                  <td className="hidden px-3 py-2.5 sm:table-cell text-xs text-slate-600">{r.last_login ? fmtWhen(r.last_login) : r.username ? "Not yet" : "–"}</td>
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
