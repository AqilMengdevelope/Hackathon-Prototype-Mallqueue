"use client";

import { useState, useEffect } from "react";
import VisionView from "@/components/VisionView";
import { DecideView } from "@/components/DecideView";
import { ReplayView } from "@/components/ReplayView";
import { ResultsView } from "@/components/ResultsView";
import { useIndex, useLaunchParams, useSummary } from "@/lib/data";

const TABS = [
  { id: "decide", label: "Decision desk" },
  { id: "vision", label: "AI monitoring" },
  { id: "replay", label: "Launch replay" },
  { id: "results", label: "Results & Kaizen" },
] as const;

type Tab = (typeof TABS)[number]["id"];

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden>
        <path d="M4 22c5 0 6-12 12-12s7 12 12 12" stroke="#2dd4bf" strokeWidth="3" strokeLinecap="round" />
        <circle cx="4" cy="22" r="3" fill="#2dd4bf" />
        <circle cx="28" cy="22" r="3" fill="#2dd4bf" />
        <path d="M16 4v6M13 7h6" stroke="#2dd4bf" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <span className="text-2xl font-bold tracking-tight text-white">
        Laluan<span className="text-[#2dd4bf]">IQ</span>
      </span>
    </div>
  );
}

export default function Page() {
  const [tab, showTab] = useState<Tab>("decide");
  const [run, nextRun] = useState(0);
  useEffect(() => {
    const sync = () => showTab(location.hash==="#monitor" ? "vision" : TABS.find(t=>"#"+t.id===location.hash)?.id ?? "decide");
    sync();
    window.addEventListener("hashchange",sync);
    return () => window.removeEventListener("hashchange",sync);
  }, []);
  function setTab(id: Tab) {
    showTab(id);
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
          <Logo />
          <span className="hidden h-7 w-px bg-white/20 sm:block" />
          <span className="text-white/80">Operations dashboard</span>
          <nav className="flex gap-1" aria-label="Views">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm ${tab === t.id ? "bg-white/15 font-semibold text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
              >
                {t.label}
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
            {tab === "replay" && <ReplayView index={index} params={params} />}
            {tab === "results" && <ResultsView index={index} summary={summary} />}
          </>
        )}
      </main>
    </div>
  );
}
