import * as React from "react";
import { SkeletonRows } from "@/components/ui/skeleton";
import { Download, KeyRound, LogIn, Plus } from "lucide-react";
import { api, ApiError, fmtWhen } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { PageHead, PanelHead } from "@/components/ui/page";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { BANGALORE, DepartmentFilter, DepartmentRows, KOCHI, placeOf, useDepartmentGroups } from "@/components/DepartmentGroups";

interface Login { username: string; last_login?: string; main: boolean; }
interface LoginRow { code: string; name: string; campus: string; faculty: string; school: string; logins: Login[]; }
interface MadeRow { dept: { code: string; name: string; campus: string; faculty?: string; school?: string }; username: string; password: string; }

/** Whose passwords can be made together: [key, label, is it one of them], under a heading. */
function scopes(table: LoginRow[]) {
  const by = (place: string, kind: string, of: (r: LoginRow) => string) =>
    [...new Set(table.filter((r) => placeOf(r) === place).map(of).filter(Boolean))].sort((a, b) => a.localeCompare(b))
      .map((name) => ({ key: `${place}|${kind}|${name}`, label: name, has: (r: LoginRow) => placeOf(r) === place && of(r) === name }));
  return [
    { head: "", list: [{ key: "all", label: "Every department", has: () => true },
      ...[BANGALORE, KOCHI].map((p) => ({ key: p, label: `Every department in ${p}`, has: (r: LoginRow) => placeOf(r) === p }))] },
    { head: "Bangalore, by faculty", list: by(BANGALORE, "f", (r) => r.faculty) },
    { head: "Bangalore, by school", list: by(BANGALORE, "s", (r) => r.school) },
    { head: "Kochi, by school", list: by(KOCHI, "s", (r) => r.school) },
  ];
}
const inUse = (r: LoginRow) => r.logins.some((u) => u.main && u.last_login);

export default function OfficeLoginsPage() {
  const { toast } = useApp();
  const [table, setTable] = React.useState<LoginRow[]>([]);
  const [made, setMade] = React.useState<MadeRow[]>([]);

  const groups = useDepartmentGroups(table, (r) => r);

  const load = React.useCallback(async () => {
    setTable((await api<{ table: LoginRow[] }>("/api/office/logins")).table);
  }, []);

  React.useEffect(() => { load(); }, [load]);

  const [creating, setCreating] = React.useState(false);
  const [dept, setDept] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [wrong, setWrong] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function make(body: { dept?: string; username?: string; again?: boolean }) {
    setBusy(true);
    setWrong("");
    try {
      const r = await api<{ made: MadeRow[] }>("/api/office/logins", { body });
      setMade((m) => [...r.made, ...m.filter((x) => !r.made.some((y) => y.username === x.username))]);
      setCreating(false);
      toast(r.made.length === 1 ? `The password of ${r.made[0].username} is ready.` : `${r.made.length} logins made.`, "success");
      window.scrollTo({ top: 0 });
      load();
    } catch (ex) {
      const why = ex instanceof ApiError ? ex.message : "Could not make the login.";
      if (creating) setWrong(why); else toast(why, "error");
    } finally {
      setBusy(false);
    }
  }

  // many passwords together
  const [many, setMany] = React.useState(false);
  const [scope, setScope] = React.useState("all");
  const [used, setUsed] = React.useState(false);
  const choices = React.useMemo(() => scopes(table), [table]);
  const chosen = choices.flatMap((g) => g.list).find((x) => x.key === scope);
  const inScope = chosen ? table.filter(chosen.has) : [];
  const usedOnes = inScope.filter(inUse).length;
  const count = used ? inScope.length : inScope.length - usedOnes;

  function openMany() {      // starts with what the list below shows
    const { place, group, school } = groups;
    const kochi = place === KOCHI;
    const key = !place ? "all" : school || (kochi && group) ? `${place}|s|${school || group}` : group ? `${place}|f|${group}` : place;
    setScope(choices.some((g) => g.list.some((x) => x.key === key)) ? key : place || "all");
    setUsed(false);
    setWrong("");
    setMany(true);
  }

  async function makeMany(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setWrong("");
    try {
      const r = await api<{ made: MadeRow[] }>("/api/office/logins/many", { body: { depts: inScope.map((d) => d.code), used } });
      setMade((m) => [...r.made, ...m.filter((x) => !r.made.some((y) => y.username === x.username))]);
      setMany(false);
      toast(`${r.made.length} password${r.made.length === 1 ? " is" : "s are"} ready. Download the list now.`, "success");
      window.scrollTo({ top: 0 });
      load();
    } catch (ex) {
      setWrong(ex instanceof ApiError ? ex.message : "Could not make the passwords. Check the connection, then reload the page.");
    } finally {
      setBusy(false);
    }
  }

  function again(r: LoginRow, u: Login) {
    if (window.confirm(`Give ${u.username} a new password? The present one stops working immediately.`)) make({ dept: r.code, username: u.username, again: true });
  }

  async function remove(u: Login) {
    if (!window.confirm(`Remove the login ${u.username}? Whoever uses it is signed out. The TLEPs stay.`)) return;
    try {
      await api(`/api/office/logins/${encodeURIComponent(u.username)}`, { method: "DELETE" });
      setMade((m) => m.filter((x) => x.username !== u.username));
      toast(`${u.username} is removed.`, "success");
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : "Could not remove it.", "error");
    }
    load();
  }

  function create(code = "") {
    setDept(code);
    setUsername("");
    setWrong("");
    setCreating(true);
  }

  function downloadCsv() {
    const lines = [["Department", "School", "Faculty", "Campus", "Username", "Password"], ...made.map((m) => [m.dept.name, m.dept.school || "", m.dept.faculty || "", m.dept.campus, m.username, m.password])];
    const csv = "\ufeff" + lines.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "TLEP logins.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const missingCount = table.filter((r) => !r.logins.length).length;

  return (
    <div className="grid gap-6">
      <PageHead title="Logins" actions={<>
        {missingCount > 0 && <Button variant="ghost" disabled={busy} onClick={() => make({})}>Make {missingCount} missing login{missingCount > 1 ? "s" : ""}</Button>}
        <Button variant="ghost" onClick={openMany} disabled={!table.length}><KeyRound className="h-4 w-4" /> Create passwords</Button>
        <Button onClick={() => create()} disabled={!table.length}><Plus className="h-4 w-4" /> Create login</Button>
      </>}>Create a mail ID or username with its password for a department. One department can have many. "Log in as" opens a department in a new tab, with no password.</PageHead>

      <Modal open={creating} onClose={() => setCreating(false)} title="Create a login">
        <form className="grid gap-4 text-sm" onSubmit={(e) => { e.preventDefault(); make({ dept, username: username.trim() }); }}>
          <label className="grid gap-1.5 text-[13px] font-semibold text-slate-700">Department
            <Select value={dept} onChange={(e) => setDept(e.target.value)} required>
              <option value="">Choose the department</option>
              {[BANGALORE, KOCHI].map((place) => (
                <optgroup key={place} label={place}>
                  {table.filter((r) => placeOf(r) === place).map((r) => <option key={r.code} value={r.code}>{r.name} ({r.code})</option>)}
                </optgroup>
              ))}
            </Select>
          </label>
          <label className="grid gap-1.5 text-[13px] font-semibold text-slate-700">Mail ID or username
            <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="name@example.edu" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={80} required />
          </label>
          <p className="text-slate-600">The portal makes the password and shows it once. The person chooses their own when they first sign in. This does not open a mailbox.</p>
          {wrong && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-medium text-red-800">{wrong}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create login"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={many} onClose={() => { if (!busy) setMany(false); }} title="Create passwords">
        <form className="grid gap-4 text-sm" onSubmit={makeMany}>
          <label className="grid gap-1.5 text-[13px] font-semibold text-slate-700">For
            <Select value={scope} onChange={(e) => setScope(e.target.value)} disabled={busy}>
              {choices.map((g) => g.head
                ? g.list.length > 0 && <optgroup key={g.head} label={g.head}>{g.list.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</optgroup>
                : g.list.map((x) => <option key={x.key} value={x.key}>{x.label}</option>))}
            </Select>
          </label>
          <fieldset className="grid gap-2" disabled={busy}>
            <legend className="mb-1.5 text-[13px] font-semibold text-slate-700">Which logins</legend>
            {([[false, "Only those nobody has signed in with", "A login already in use keeps its password."],
               [true, "All of them", "Those already in use are signed out and need the new password."]] as const).map(([v, label, note]) => (
              <label key={label} className={`flex cursor-pointer items-start gap-3 rounded-[10px] border px-3.5 py-3 ${used === v ? "border-blue-600 bg-blue-50" : "border-[#b9d0f3] bg-white"}`}>
                <input type="radio" name="which" checked={used === v} onChange={() => setUsed(v)} className="mt-1 accent-[#1d56c4]" />
                <span><b className="font-semibold text-slate-900">{label}</b><span className="block text-[13px] text-slate-600">{note}</span></span>
              </label>
            ))}
          </fieldset>
          <p className="text-slate-600">Only the main login of each department. A password you gave before for these logins stops working. The new ones are shown once, so download the list. No mail is sent.</p>
          {used && usedOnes > 0 && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 font-medium text-amber-950">{usedOnes} of these {usedOnes === 1 ? "is" : "are"} in use and will be signed out.</p>}
          {!count && <p role="status" className="rounded-lg border border-[#d3e2fa] bg-[#f3f8ff] px-3 py-2 font-medium text-[#12408f]">All of these logins are already in use.</p>}
          {wrong && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-medium text-red-800">{wrong}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setMany(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy || !count}>{busy ? "Creating…" : count ? `Create ${count} password${count === 1 ? "" : "s"}` : "Create passwords"}</Button>
          </div>
        </form>
      </Modal>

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
        <PanelHead title="Schools" />
        {table.length > 0 && <DepartmentFilter g={groups} />}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#f3f8ff] text-[13px] font-semibold text-slate-700">
              <tr><th className="px-3 py-2.5 text-left sm:px-5">Department and its logins</th></tr>
            </thead>
            {!table.length ? <tbody><SkeletonRows cols={1} /></tbody> : (
              <DepartmentRows g={groups} cols={1} onClear={() => { groups.setFind(""); groups.choose(""); }} row={(r) => (
                <tr key={r.code} className="border-t border-[#e3edfd] align-top hover:bg-[#f7faff]">
                  <td className="px-3 py-3 sm:px-5">
                    <div className="grid gap-x-6 gap-y-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 lg:block"><div><span className="text-[15px] font-semibold text-[#0f2350]">{r.name}</span><div className="text-[13px] text-slate-600">{r.campus}, {r.code}</div></div>
                        <a href={`/office/as/${r.code}`} target="_blank" rel="noopener" aria-label={`Log in as ${r.name}, ${r.code}`} title="Opens in a new tab. No password needed." className={buttonVariants({ variant: "ghost", size: "sm", className: "lg:mt-2" })}><LogIn className="h-4 w-4" /> Log in as</a></div>
                      <ul className="grid gap-2">
                        {r.logins.map((u) => (
                          <li key={u.username} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                            <span className="min-w-0"><b className="block text-sm break-all text-slate-800">{u.username}</b><span className="text-[13px] text-slate-600">{u.last_login ? `Last sign-in ${fmtWhen(u.last_login)}` : "Not signed in yet"}</span></span>
                            <span className="flex gap-1.5">
                              {!u.main && <Button variant="quiet" size="sm" aria-label={`Remove ${u.username}`} onClick={() => remove(u)}>Remove</Button>}
                              <Button variant="ghost" size="sm" aria-label={`New password for ${u.username}`} disabled={busy} onClick={() => again(r, u)}>New password</Button>
                            </span>
                          </li>
                        ))}
                        {!r.logins.length && <li className="flex items-center justify-between gap-3 text-[13px] text-slate-600">No login yet <Button variant="ghost" size="sm" disabled={busy} onClick={() => make({ dept: r.code })}>Make login</Button></li>}
                        <li><button type="button" onClick={() => create(r.code)} aria-label={`Add a login for ${r.name}`} className="inline-flex min-h-8 items-center gap-1 text-[13px] font-semibold text-[#1d56c4] hover:underline"><Plus className="h-3.5 w-3.5" /> Add a login</button></li>
                      </ul>
                    </div>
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
