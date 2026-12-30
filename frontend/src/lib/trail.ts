import * as React from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/** Where the person has been since signing in, for the Back and Forward buttons, and how far each page was scrolled.
    The browser keeps the pages themselves; the router numbers them (history.state.idx). */
const KEY = "tlep-trail";
interface Trail { first: number; last: number; at: Record<string, number> }
const index = () => (window.history.state?.idx as number | undefined) ?? 0;

function start(): Trail {
  const fresh = { first: index(), last: index(), at: {} };
  const how = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (!how || how.type === "navigate") return fresh;      // an address typed or a link from outside begins a new trail
  try { return { ...fresh, ...JSON.parse(sessionStorage.getItem(KEY) || "{}") }; } catch { return fresh; }
}
let trail: Trail | null = null;

export const canGo = () => ({ back: !!trail && index() > trail.first, forward: !!trail && index() < trail.last });

/** Once, in App: before the pages are drawn, so that the buttons are right on the first drawing. */
export function useTrail() {
  const loc = useLocation(), how = useNavigationType();
  trail ??= start();
  const t = trail;
  if (loc.pathname === "/login") { t.first = t.last = index(); }     // Back never leaves the present sign-in
  else if (how === "PUSH") t.last = index();

  const page = React.useRef({ key: loc.key, path: loc.pathname, settling: false });
  React.useEffect(() => {
    window.history.scrollRestoration = "manual";
    const scrolled = () => { if (!page.current.settling) t.at[page.current.key] = window.scrollY; };
    const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(t)); } catch { /* private window */ } };
    window.addEventListener("scroll", scrolled, { passive: true });
    window.addEventListener("pagehide", keep);
    return () => { window.removeEventListener("scroll", scrolled); window.removeEventListener("pagehide", keep); };
  }, [t]);

  React.useLayoutEffect(() => {
    const same = page.current.path === loc.pathname && page.current.key !== loc.key;
    page.current = { key: loc.key, path: loc.pathname, settling: false };
    if (how === "REPLACE" && same) { t.at[loc.key] = window.scrollY; return; }     // a filter was chosen: stay
    const y = how === "POP" ? t.at[loc.key] || 0 : 0;
    // the page is short until it has loaded what it shows: hold the place until it has kept for half a second
    const here = page.current, until = performance.now() + 6000;
    let id = 0, since = 0;
    here.settling = true;
    const stop = () => { cancelAnimationFrame(id); if (here.settling) { here.settling = false; t.at[here.key] = window.scrollY; } };
    const go = () => {
      const now = performance.now();
      if (Math.abs(window.scrollY - y) > 1) { window.scrollTo({ top: y, behavior: "instant" }); since = 0; }
      if (Math.abs(window.scrollY - y) <= 1) since ||= now;
      if ((since && now - since > 500) || now > until) stop(); else id = requestAnimationFrame(go);
    };
    go();
    const by = ["wheel", "touchstart", "keydown", "pointerdown"];
    by.forEach((e) => window.addEventListener(e, stop, { passive: true, once: true }));
    return () => { cancelAnimationFrame(id); if (here.settling) { here.settling = false; t.at[here.key] = y; } by.forEach((e) => window.removeEventListener(e, stop)); };
  }, [loc.key]);   // eslint-disable-line react-hooks/exhaustive-deps
}
