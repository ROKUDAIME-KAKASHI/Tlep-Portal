import * as React from "react";
import { Check, FileText, Pause, Play } from "lucide-react";

/* One TLEP, from a file to approved. Each part is a CSS transition (index.css, .scene) that follows data-phase:
   the last phase is the finished picture, so it also reads well when it stands still. */
const PHASES = [
  { title: "Upload", desc: "Drop your Word, PDF or Excel file. The form fills itself.", status: "Your file", ms: 2200 },
  { title: "Fill", desc: "Complete what is still empty. It saves as you type.", status: "In progress", ms: 3000 },
  { title: "Check", desc: "The plan is checked against 53 points.", status: "To review", ms: 3200 },
  { title: "Approved", desc: "Follow it here until the Office approves it.", status: "Approved", ms: 4200 },
];
const LAST = PHASES.length - 1;
const ROUNDS = 2;                                   // then it rests, so that nobody has to type beside something moving
const ROWS = ["Course details", "Learning outcomes", "Session plan", "Assessment"];
const KEY = "login-scene";                          // "play" or "pause": what this person chose last time

const chosen = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const choose = (v: string) => { try { localStorage.setItem(KEY, v); } catch { /* private window */ } };

function firstPlay() {
  const c = chosen();
  return c ? c === "play" : !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const LoginScene = React.memo(function LoginScene({ year, name }: { year: string; name: string }) {
  const [playing, setPlaying] = React.useState(firstPlay);
  const [moves, setMoves] = React.useState(playing);           // false: changes come at once, nothing travels
  const [phase, setPhase] = React.useState(playing ? 0 : LAST);
  const round = React.useRef(1);
  const box = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(() => {
      if (phase < LAST) setPhase(phase + 1);
      else if (round.current < ROUNDS) { round.current += 1; setPhase(0); }
      else setPlaying(false);
    }, PHASES[phase].ms);
    return () => window.clearTimeout(t);
  }, [playing, phase]);

  function toggle() {
    if (playing) { setPlaying(false); choose("pause"); return; }
    round.current = 1;
    setMoves(true);
    if (phase === LAST) setPhase(0);
    setPlaying(true);
    choose("play");
  }

  function lean(e: React.PointerEvent) {
    if (!moves || e.pointerType !== "mouse" || !box.current) return;
    const r = box.current.getBoundingClientRect();
    box.current.style.setProperty("--px", String((e.clientX - r.left) / r.width - 0.5));
    box.current.style.setProperty("--py", String((e.clientY - r.top) / r.height - 0.5));
  }

  return (
    <section ref={box} onPointerMove={lean} data-phase={phase} data-moves={moves} data-playing={playing}
      className="scene relative flex flex-col overflow-hidden px-5 pb-12 pt-5 text-white lg:px-14 lg:py-10">
      <i className="beam beam-a" aria-hidden /><i className="beam beam-b" aria-hidden /><i className="beam beam-c" aria-hidden />

      <div className="relative">
        <h1 className="max-w-[15em] text-balance text-[22px] font-bold leading-tight tracking-tight lg:text-[clamp(30px,3vw,42px)]">
          Teaching Learning Evaluation Plans
        </h1>
        <p className="mt-1 text-sm text-blue-100 lg:mt-2 lg:text-base">{year}, {name}</p>
      </div>

      <div className="stand relative my-5 grid flex-1 place-items-center lg:my-6" aria-hidden>
        <div className="paper">
          <span key={phase} className="status">{PHASES[phase].status}</span>
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#e8f0fe] text-[#1d56c4]"><FileText className="h-[18px] w-[18px]" /></span>
            <span className="min-w-0 flex-1 leading-tight">
              <b className="block text-[15px] text-[#12408f]">Chemistry I</b>
              <span className="text-xs text-slate-600">B.Sc. in Chemistry, Semester 2</span>
            </span>
            <b className="pct text-sm tabular-nums text-[#1d56c4]" />
          </div>
          <div className="mt-4 hidden gap-3 lg:grid">
            {ROWS.map((r, i) => (
              <div key={r} className="row" style={{ "--i": i } as React.CSSProperties}>
                <span className="tick"><Check className="h-3 w-3" strokeWidth={3.5} /></span>
                <span className="w-[9.4em] whitespace-nowrap text-[13px] font-medium text-slate-700">{r}</span>
                <span className="track"><i /></span>
              </div>
            ))}
          </div>
          <div className="mt-4 border-t border-[#d3e2fa] pt-3">
            <div className="dots">
              {Array.from({ length: 53 }, (_, i) => <i key={i} style={{ "--i": i } as React.CSSProperties} />)}
            </div>
          </div>
          <span className="stamp"><Check className="h-5 w-5" strokeWidth={3.5} /> Approved</span>
        </div>
        <span className="file"><FileText className="h-4 w-4 text-[#1d56c4]" /> Chemistry I.docx</span>
      </div>

      <div className="relative">
        <div className="flex items-start gap-3">
          <ol className="grid flex-1 grid-cols-4 gap-2 lg:gap-3">
            {PHASES.map((p, i) => (
              <li key={p.title} className={i === phase ? "font-semibold text-white" : "text-blue-100"}>
                <span className="clock" data-at={i < phase ? "done" : i === phase ? "now" : "next"}>
                  <i style={{ animationDuration: `${p.ms}ms` }} />
                </span>
                <span className="mt-2 block text-xs lg:text-sm">{p.title}</span>
              </li>
            ))}
          </ol>
          <button type="button" onClick={toggle} aria-label={playing ? "Pause the animation" : "Play the animation"}
            className="-mt-3 inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-white/45 bg-[#12408f] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0f357a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? "Pause" : "Play"}
          </button>
        </div>
        <p className="mt-3 hidden text-[15px] text-blue-50 lg:block">{PHASES[phase].desc}</p>
      </div>
    </section>
  );
});
