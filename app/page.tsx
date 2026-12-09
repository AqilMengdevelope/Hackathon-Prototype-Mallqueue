"use client";

import { useState, useEffect } from "react";
import VisionView from "@/components/VisionView";
import BrandLogo from "@/components/BrandLogo";
import { DecideView } from "@/components/DecideView";
import { ReplayView } from "@/components/ReplayView";
import { ResultsView } from "@/components/ResultsView";
import { useIndex, useLaunchParams, useSummary } from "@/lib/data";

const TABS = [
  { id: "decide", label: "Decision Desk", short: "Desk" },
  { id: "vision", label: "AI Monitoring", short: "AI view" },
  { id: "replay", label: "Launch Replay & Outcomes", short: "Replay" },
  { id: "results", label: "Layout & Kaizen", short: "Layout" },
] as const;

type Tab = (typeof TABS)[number]["id"];

export default function Page() {
  const [tab, showTab] = useState<Tab>("decide");
  const [replayEntry, openReplay] = useState(0);
  const [run, nextRun] = useState(0);
  useEffect(() => {
    const sync = () => {
      const next = location.hash === "#monitor" ? "vision" : TABS.find(t => "#" + t.id === location.hash)?.id ?? "decide";
      showTab(next);
      if (next === "replay") openReplay(entry => entry + 1);
    };
    sync();
    window.addEventListener("hashchange",sync);
    return () => window.removeEventListener("hashchange",sync);
  }, []);
  function setTab(id: Tab) {
    showTab(id);
    if (id === "replay") openReplay(entry => entry + 1);
    window.history.replaceState(null, "", "#" + (id==="vision"?"monitor":id));
  }
  const [seed,setSeed]=useState<number|null>(null);
  const [params, pErr] = useLaunchParams();
  const [index, iErr] = useIndex();
  const [summary, sErr] = useSummary();
  const err = pErr ?? iErr ?? sErr;

  return (
    <div className="min-h-screen">
      <header className="bg-navy text-white">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-6 gap-y-3 px-6 py-4">
          <BrandLogo />
          <span className="hidden h-7 w-px bg-white/20 sm:block" />
          <a className="text-sm text-white underline" href="/timed-entry">Visitor booking</a>
          <nav className="grid w-full grid-cols-4 gap-1 md:flex md:w-auto md:flex-wrap" aria-label="Views">
            {TABS.map((t) => (
              <button
                aria-label={t.label}
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                className={`min-h-11 min-w-0 rounded-lg px-3 py-1.5 text-left text-sm leading-snug md:text-center ${tab === t.id ? "bg-white/15 font-semibold text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
              >
                <span className="md:hidden">{t.short}</span><span className="hidden md:inline">{t.label}</span>
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 text-sm text-white/85">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2dd4bf]" />
            {tab==="vision"?"Local inference":"Simulation"}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] px-6 py-4">
        {err && <div className="rounded-lg border border-alert bg-alert-soft p-4 text-alert-ink">Could not load the simulation data: {err}</div>}
        {!err && (!params || !index || !summary) && <div className="p-10 text-center text-slate-500">Loading…</div>}
        {params && index && summary && (
          <>
            {tab==="vision" && <VisionView onCount={(n)=>{nextRun(i=>i+1);setSeed(n);setTab("decide");window.scrollTo(0,0)}}/>}
            <div hidden={tab!=="decide"}>
              {seed!==null&&<div className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-cyan-100 px-4 py-3 text-sm text-navy">Video scenario · {seed} detected in the selected zone at import. Queue membership, demand, service and layout are assumptions.<button className="font-semibold underline" onClick={()=>setSeed(null)}>Restore launch example</button></div>}
              <DecideView key={seed===null?"demo":run} params={seed===null?params:{...params,baseline_example:{...params.baseline_example,waiting:seed}}} />
            </div>
            {/* Keep replay mounted so outcomes/tab navigation cannot reset its scenario, time or policy. */}
            <div hidden={tab !== "replay"}>
              {replayEntry > 0 && <ReplayView index={index} params={params} summary={summary} active={tab === "replay"} replayEntry={replayEntry} />}
            </div>
            {tab === "results" && <ResultsView index={index} />}
          </>
        )}
      </main>
    </div>
  );
}
