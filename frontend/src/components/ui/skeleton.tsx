import * as React from "react";
import { cn } from "@/lib/utils";

/** shadcn's Skeleton, with a light that passes over it. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-md bg-slate-200/70 motion-reduce:animate-calm", className)}>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-linear-to-r from-transparent via-white/80 to-transparent motion-reduce:hidden" />
    </div>
  );
}

const Card = ({ className, children }: { className?: string; children: React.ReactNode }) => (
  <div className={cn("rounded-xl border border-[#d3e2fa] bg-white shadow-xs", className)}>{children}</div>
);

const WIDTHS = ["w-3/5", "w-2/5", "w-1/2", "w-2/3", "w-5/12", "w-7/12"];

/** Rows of a table that is on its way. */
export function SkeletonRows({ rows = 8, cols }: { rows?: number; cols: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, i) => (
        <tr key={i} aria-hidden>
          <td className="px-5 py-3"><Skeleton className={cn("h-3.5 min-w-32", WIDTHS[i % 6])} /><Skeleton className="mt-2 h-2.5 w-28" /></td>
          {Array.from({ length: cols - 1 }, (_, j) => <td key={j} className="px-3 py-3"><Skeleton className="mx-auto h-4 w-10" /></td>)}
        </tr>
      ))}
    </>
  );
}

const Tiles = ({ n, cols }: { n: number; cols: string }) => (
  <div className={cn("grid grid-cols-2 gap-3", cols)}>
    {Array.from({ length: n }, (_, i) => (
      <Card key={i} className="p-4"><Skeleton className="h-8 w-14" /><Skeleton className="mt-3 h-3.5 w-24" /><Skeleton className="mt-2 h-2.5 w-20" /></Card>
    ))}
  </div>
);

const Table = ({ rows = 6 }: { rows?: number }) => (
  <Card>
    <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><Skeleton className="h-4 w-44" /><Skeleton className="h-4 w-20" /></div>
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="flex items-center gap-4 border-b border-slate-100 px-5 py-3.5 last:border-0">
        <div className="flex-1"><Skeleton className={cn("h-3.5", WIDTHS[i % 6])} /><Skeleton className="mt-2 h-2.5 w-28" /></div>
        <Skeleton className="hidden h-2 w-32 sm:block" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
    ))}
  </Card>
);

const Form = () => (
  <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
    <Card className="hidden h-fit gap-3 p-4 lg:grid">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className={cn("h-3.5", WIDTHS[i % 6])} />)}</Card>
    <div className="grid gap-4">
      {[6, 4].map((n) => (
        <Card key={n} className="p-5">
          <Skeleton className="h-4 w-48" />
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {Array.from({ length: n }, (_, i) => <div key={i}><Skeleton className="h-2.5 w-24" /><Skeleton className="mt-2 h-9 w-full rounded-lg" /></div>)}
          </div>
        </Card>
      ))}
    </div>
  </div>
);

/** The shape of a page while its data is on its way, so that nothing jumps when it comes. */
export function PageSkeleton({ kind, label }: { kind: "office" | "department" | "dept" | "table" | "form" | "report"; label: string }) {
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => { const t = window.setTimeout(() => setSlow(true), 12000); return () => window.clearTimeout(t); }, []);
  return (
    <div role="status" className="animate-appear">
      <span className="sr-only">{label}</span>
      {slow && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This is taking longer than usual. Please check your internet connection.
          <button type="button" onClick={() => window.location.reload()} className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold">Try again</button>
        </div>
      )}
      <div className="grid gap-5">
        <div><Skeleton className="h-3 w-28" /><Skeleton className="mt-3 h-7 w-72 max-w-full" /><Skeleton className="mt-2.5 h-3.5 w-52" /></div>
        {kind === "office" && <><Card className="p-5"><Skeleton className="h-5 w-64 max-w-full" /><Skeleton className="mt-3 h-3.5 w-96 max-w-full" /></Card><Tiles n={5} cols="lg:grid-cols-5" /><Skeleton className="h-2.5 w-full rounded-full" /><Table rows={4} /></>}
        {kind === "department" && <><Tiles n={4} cols="lg:grid-cols-4" /><Card className="p-5"><Skeleton className="h-5 w-32" /><div className="mt-5 grid gap-4 md:grid-cols-2"><Skeleton className="h-11 rounded-lg" /><Skeleton className="h-11 rounded-lg" /></div></Card><Table rows={4} /></>}
        {kind === "dept" && <><Card className="p-5"><div className="grid grid-cols-2 gap-4 sm:grid-cols-5">{[1, 2, 3, 4, 5].map((i) => <div key={i}><Skeleton className="h-8 w-12" /><Skeleton className="mt-2 h-3 w-20" /></div>)}</div><Skeleton className="mt-5 h-3 w-full rounded-full" /></Card><Table /></>}
        {kind === "table" && <><Table rows={4} /><Table rows={3} /></>}
        {kind === "form" && <Form />}
        {kind === "report" && <><Tiles n={4} cols="lg:grid-cols-4" /><Table rows={7} /></>}
      </div>
    </div>
  );
}
