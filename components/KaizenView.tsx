"use client";

import {useEffect, useMemo, useState} from "react";
import {type Index, type Run, useJSON} from "@/lib/data";
import {blockAt, compare, energy, totalBooths, vacantDelay, waitSpaces, zones, type Cell, type Frame, type Simulation} from "@/lib/kaizen";

const format=(n:number)=>n.toLocaleString("en-US");
const delay=(minutes:number)=>minutes?minutes+" min":"Now";
const level=(n:number)=>n>=blockAt?"red":n?"amber":"green";
const status=(n:number)=>n>=blockAt?"Blocked":n?"At risk":"Clear";
const scenarios=[["big_launch","Big launch"],["busy_but_safe","Busy but safe"],["small_launch","Small launch"]];
const typeName=(plan:boolean)=>plan?"Shared queues":"Separate lines";

function Floor({frame,plan,select,selected}:{frame:Frame;plan:boolean;select:(i:number)=>void;selected:number}){
  function cell(c:Cell,i:number){
    const z=zones[i];
    return <button key={z.name} type="button" className={"k-cell"+(selected===i?" selected":"")} style={{backgroundColor:z.tint,color:z.ink}}
      onClick={()=>select(i)} aria-label={typeName(plan)+", "+z.name+", "+c.serving+" serving, "+c.waiting+" waiting, "+c.spill+" in the aisle"} aria-pressed={selected===i}>
      <b>{z.name}</b>
      <span className="k-booths">{c.delays.map((d,j)=><i key={j} style={{background:d?z.ink:"white"}}/>)}</span>
      <span className="k-queues">{(plan?[c.waiting]:c.lines).map((n,j)=>{
        const size=waitSpaces*(plan?z.booths:1);
        return <i key={j} style={{background:"linear-gradient(90deg,"+(n>size?"#c43c46":z.ink)+" "+Math.min(100,100*n/size)+"%,#fff 0)"}}/>;
      })}</span>
      <span>{c.waiting} waiting</span>
    </button>;
  }
  return <article className="k-box k-floor">
    <header><h3>{typeName(plan)}</h3><span className={"k-tag "+level(frame.spill)}>{status(frame.spill)}</span></header>
    <div className="k-map">
      <div className="k-row">{frame.cells.slice(0,3).map(cell)}</div>
      <div className={"k-lane "+level(frame.spill)}>
        <div>{frame.cells.slice(0,3).map((c,i)=><span key={i}>{c.spill>0&&<b>+{c.spill}</b>}</span>)}</div>
        <strong>→　{frame.spill?frame.spill+" in walkway":"Walkway clear"}　→</strong>
        <div>{frame.cells.slice(3).map((c,i)=><span key={i}>{c.spill>0&&<b>+{c.spill}</b>}</span>)}</div>
      </div>
      <div className="k-row">{frame.cells.slice(3).map((c,i)=>cell(c,i+3))}</div>
    </div>
    <footer><span><b>{frame.occupancy}</b> visitors present</span><span><b>{frame.waiting}</b> waiting</span></footer>
  </article>;
}

function Score({base,plan}:{base:Simulation;plan:Simulation}){
  const rows=[
    ["Walkway blocked",base.blocked+" min",plan.blocked+" min"],
    ["Mean wait",base.avgWait.toFixed(2)+" min",plan.avgWait.toFixed(2)+" min"],
    ["Passers near overflow",format(base.exposed),format(plan.exposed)],
    ["Served by 14:00",format(base.completed),format(plan.completed)],
  ];
  const saved=base.blocked-plan.blocked;
  return <article className="k-score k-box"><header><h3>Full day</h3><span>07:00 – 14:00</span></header>
    <div className="k-impact"><strong>{Math.abs(saved)}</strong><span>{saved===0?"minutes gained · same blockage":saved>0?"fewer minutes blocked":"more minutes blocked"}</span></div>
    <table><thead><tr><th>Measure</th><th>Separate</th><th>Shared</th></tr></thead>
    <tbody>{rows.map(([label,b,p])=><tr key={label}><td>{label}</td><td>{b}</td><td>{p}</td></tr>)}</tbody></table>
    <p>Cross-traffic exposure counts passers during overflow. Actual collisions are unknown.</p>
  </article>;
}

function action(c:Cell,plan:boolean,dim:number){
  if(c.spill&&c.next===0&&!plan)return "Guide visitors to free booths";
  if(c.spill)return "Move overflow off the walkway";
  if(c.next>=3)return "Send staff to help with the queue";
  if(c.waiting&&c.next===0)return "Direct the line to a free booth";
  if(c.waiting)return "Watch the next opening";
  if(plan&&c.canDim&&dim)return "Dim display lights by "+dim+"%";
  return "Keep current setup";
}

function Board({frame,plan,setPlan,active,expand,dimming}:{frame:Frame;plan:boolean;setPlan:(v:boolean)=>void;active:number;expand:(i:number)=>void;dimming:number}){
  return <article className="k-box k-board">
    <header><div><h3>Kaizen board <small>· {frame.time}</small></h3><p>{frame.passing} passing this minute · Select a category to check booth delays.</p></div>
      <div className="k-segment">{[false,true].map(v=><button key={String(v)} aria-pressed={plan===v} onClick={()=>setPlan(v)}>{typeName(v)}</button>)}</div>
    </header>
    <div className="k-scroll"><table><thead><tr><th>Category</th><th>Visitors / space</th><th>Booths serving</th><th>Waiting</th><th>Next free</th><th>In walkway</th><th>Suggested action</th></tr></thead>
    {frame.cells.map((c,i)=>{
      const z=zones[i],cap=z.booths*(1+waitSpaces);
      return <tbody key={i} className={active===i?"open":""}><tr>
        <th><button aria-expanded={active===i} onClick={()=>expand(active===i?-1:i)}><span style={{background:z.ink}}/>{z.name} <small>{active===i?"−":"+"}</small></button></th>
        <td data-label="Visitors / space"><div className="k-meter"><span><i style={{width:Math.min(100,c.occupancy*100/cap)+"%",background:c.spill?"#cd4455":z.ink}}/></span>{c.occupancy} / {cap}</div></td>
        <td data-label="Booths serving">{c.serving} / {z.booths}</td><td data-label="Waiting">{c.waiting}</td><td data-label="Next free">{delay(c.next)}</td>
        <td data-label="In walkway"><span className={"k-tag "+level(c.spill)}>{c.spill?c.spill+" "+(c.spill===1?"person":"people"):"Clear"}</span></td>
        <td data-label="Suggested action">{action(c,plan,dimming)}</td></tr>
        {active===i&&<tr><td colSpan={7}><div className="k-detail">{c.delays.map((n,j)=><span key={j}><b>Booth {j+1}</b> {n?"Free in "+n+" min":"Available now"}</span>)}</div>
        <p>{plan?"The next visitor takes the first available booth.":"Each booth has its own line."} Times include everyone already waiting.</p></td></tr>}
      </tbody>;
    })}</table></div>
  </article>;
}

function Lighting({sim,dim,setDim}:{sim:Simulation;dim:number;setDim:(v:number)=>void}){
  const [kw,setKw]=useState(1.2),[price,setPrice]=useState(.45);
  const e=energy(sim,kw,price,dim);
  return <article className="k-box k-light">
    <header><h3>Additional benefit · display lighting</h3><span className="k-tag">What-if estimate</span></header>
    <div className="k-energy"><div><b>{e.saved.toFixed(2)} kWh</b><span>estimated reduction</span></div><div><b>RM {e.rm.toFixed(2)}</b><span>per simulated day</span></div>
    <p>Always on <b>{e.full.toFixed(2)} kWh</b>　→　With controls <b>{e.used.toFixed(2)} kWh</b></p></div>
    <div className="k-inputs">
      {([["Lighting per zone",kw,setKw,.1,5,.1,kw.toFixed(1)+" kW"],["Assumed tariff",price,setPrice,0,1.5,.01,"RM "+price.toFixed(2)+"/kWh"],["Power reduction",dim,setDim,0,80,5,dim+"%"]] as const).map(([label,v,set,min,max,step,display])=>
      <label key={label}><span>{label}<b>{display}</b></span><input type="range" aria-label={label} min={min} max={max} step={step} value={v} onChange={ev=>set(+ev.target.value)}/></label>)}
    </div>
    <p>On the shared layout, {sim.dimMinutes} zone-minutes qualify after {vacantDelay} empty minutes. Savings come from dimming booth displays only. Hallway and safety lights stay on.</p>
    <details><summary>Check the calculation</summary><p>{sim.dimMinutes} ÷ 60 × {kw.toFixed(1)} kW × {dim}% = {e.saved.toFixed(2)} kWh. Multiply by the assumed tariff for RM. Each of the six display circuits is independent. All loads and prices are illustrative. Actual savings require meter readings.</p></details>
  </article>;
}

export function KaizenView({index}:{index:Index}){
  const [scenario,setScenario]=useState("big_launch"),[service,setService]=useState(2);
  const [compareTwo,setTwo]=useState(true);
  const [run,error]=useJSON<Run>(index.scenarios[scenario].runs.do_nothing);
  const day=useMemo(()=>run?compare(run.truth,service,compareTwo):null,[run,service,compareTwo]);
  const [cursor,seek]=useState<number|null>(null),[playing,play]=useState(false);
  const [plan,showPlan]=useState(true),[active,expand]=useState(-1);
  const [dim,setDim]=useState(50);
  const t=cursor??day?.peak??0;
  useEffect(()=>{
    if(!playing||!day)return;
    const id=window.setInterval(()=>seek(v=>((v??day.peak)+1)%day.base.frames.length),400);
    return ()=>window.clearInterval(id);
  },[playing,day]);
  const move=(m:number|null)=>{play(false);seek(m)};
  function select(i:number,shared:boolean){
    showPlan(shared);expand(i);play(false);
    requestAnimationFrame(()=>document.querySelector(".k-board")?.scrollIntoView({block:"nearest"}));
  }
  const panel=<div className="k-title"><div><h2>Which layout keeps the walkway clear?</h2>
    <p>{day?format(day.base.visitors):"…"} simulated visitors · {totalBooths} booths · Booth-layout experiment</p><p>Replay models one launch queue. Here everyone joins one of 40 booths in six test categories. Wait is measured until booth service begins. The 3D map uses eight retail categories.</p></div>
    <div className="k-controls">
    <label>Demand<select value={scenario} onChange={e=>{move(null);setScenario(e.target.value);expand(-1)}}>{scenarios.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <label>Separate lines<select value={compareTwo?"two":"one"} onChange={e=>{move(null);setTwo(e.target.value==="two")}}><option value="one">Random line</option><option value="two">Shorter of two</option></select></label>
    <label>Service time<select value={service} onChange={e=>{move(null);setService(+e.target.value)}}>{[1,2,3].map(s=><option key={s} value={s}>{s} min / visitor</option>)}</select></label>
    </div></div>;
  if(!day)return <div className="kaizen">{panel}<p role="status">{error||"Loading simulated arrivals…"}</p></div>;
  const {base,plan:proposal,peak}=day,now=base.frames[t],future=proposal.frames[t];
  return <div className="kaizen">{panel}
    <div className="k-transport">
      <button className="k-play" onClick={()=>play(p=>!p)}>{playing?"Ⅱ  Pause":"▶  Play"}</button>
      <strong>{now.time}</strong>
      <input type="range" min={0} max={base.frames.length-1} aria-label="Layout replay minute" aria-valuetext={now.time} value={t} onChange={e=>move(+e.target.value)}/>
      <button onClick={()=>move(peak)}>Peak pressure · {base.frames[peak].time}</button>
      <button onClick={()=>move(0)}>Reset time</button>
    </div>
    <div className="k-grid">
      <Floor frame={now} plan={false} selected={!plan?active:-1} select={i=>select(i,false)}/>
      <Floor frame={future} plan selected={plan?active:-1} select={i=>select(i,true)}/>
      <Score base={base} plan={proposal}/>
    </div>
    <div className="k-key"><span><i/> Serving</span><span><i/> Free booth</span><span><i/> Queue space used</span><span><i/> Overflow</span><span>Choose a zone on either floor plan to inspect it below.</span></div>
    <Board frame={plan?future:now} plan={plan} setPlan={showPlan} active={active} expand={expand} dimming={dim}/>
    <div className="k-bottom"><Lighting sim={proposal} dim={dim} setDim={setDim}/>
    <article className="k-box k-method"><header><h3>How to read this comparison</h3><span className="k-tag">Simulation</span></header>
      <p><b>Controlled comparison.</b> We reuse the launch replay’s arrivals and passing traffic for a separate booth experiment. Booths operate from 07:00 to 14:00. Each visitor makes one visit. Everyone joins a queue and stays until served.</p>
      <p><b>Only the queue layout changes.</b> In separate lines each visitor {compareTwo?"chooses the shorter of a random line and its neighbour, counting anyone in service. Ties go to the first line.":"picks a random booth in their category and stays there."} In shared queues the first free booth serves the next visitor in that category. Both use {waitSpaces} waiting spaces per booth.</p>
      <p><b>Walkway and traffic.</b> One or two people beyond the marked space put the aisle at risk. At {blockAt} or more across the whole aisle, we count one blocked minute. Each passer is counted once per minute with any overflow.</p>
      <details><summary>Visitor mix, timing and limitations</summary>
      <p>Category assignments use a fixed random seed of 42. {zones.map(z=>z.name+" "+z.share+"%").join(", ")}. Visitors include people waiting and being served. Space includes one service position per booth plus the waiting area. Separate lines can spill even with spare space at other booths.</p>
      <p>Mean wait covers every arrival up to the start of service, including starts after close. Served counts completed visits by 14:00. The peak button finds the most overflow in separate lines, breaking ties by occupancy. Recommendations follow queue rules. These results are independent of the single-counter launch forecast, camera detections and network performance.</p>
      </details>
    </article></div>
  </div>;
}
