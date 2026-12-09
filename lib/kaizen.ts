// Independent, deterministic floor-layout experiment using the existing launch demand.
export const zones = [
  {name:"Food & drinks", booths:8, share:25, ink:"#af5714", tint:"#fff0da"},
  {name:"Fashion", booths:8, share:21, ink:"#aa4670", tint:"#fbe8f0"},
  {name:"Electronics", booths:7, share:18, ink:"#245db0", tint:"#e6efff"},
  {name:"Beauty", booths:6, share:15, ink:"#734bb0", tint:"#f1eaff"},
  {name:"Home", booths:6, share:12, ink:"#087d73", tint:"#dbf5ef"},
  {name:"Gifts", booths:5, share:9, ink:"#537831", tint:"#eaf4df"},
];
export type Demand = {time:string;arrivals:number;walkway_passing:number};
export const totalBooths=zones.reduce((n,z)=>n+z.booths,0);
export const waitSpaces=2, blockAt=3, vacantDelay=10;
export type Visitor={zone:number;booth:number};
export function allocate(input:Demand[]) {
  let seed=42;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  return input.map(row=>Array.from({length:row.arrivals},()=>{
    let x=random()*100,zone=0;
    while(zone<zones.length-1 && x>=zones[zone].share){x-=zones[zone].share;zone++}
    return {zone,booth:Math.floor(random()*zones[zone].booths)};
  }));
}
const sum=(a:number[])=>a.reduce((v,n)=>v+n,0);
export function simulate(input:Demand[], arrivals:Visitor[][], shared:boolean, service:number, compareTwo=false){
  const until=zones.map(z=>Array<number>(z.booths).fill(0));
  const idle=zones.map(()=>0);
  let visitors=0, wait=0, blocked=0, exposed=0, completed=0, dimMinutes=0;
  const frames=input.map((row,t)=>{
    for(const person of arrivals[t]){
      const booths=until[person.zone];
      let i=person.booth;
      if(shared)i=booths.indexOf(Math.min(...booths));
      else if(compareTwo){
        const adjacent=(i+1)%booths.length;
        const line=(n:number)=>Math.max(0,Math.ceil((booths[n]-t)/service));
        if(line(adjacent)<line(i))i=adjacent;
      }
      const start=Math.max(t,booths[i]);
      wait+=start-t;
      booths[i]=start+service;
      if(booths[i]<=input.length)completed++;
      visitors++;
    }
    const cells=until.map((booths,i)=>{
      const delays=booths.map(n=>Math.max(0,n-t));
      const lines=delays.map(d=>Math.max(0,Math.ceil(d/service)-1));
      const serving=delays.filter(Boolean).length;
      const waiting=sum(lines);
      const spill=shared?Math.max(0,waiting-waitSpaces*booths.length):sum(lines.map(n=>Math.max(0,n-waitSpaces)));
      const occupancy=serving+waiting;
      idle[i]=occupancy?0:idle[i]+1;
      const canDim=idle[i]>vacantDelay;
      if(canDim)dimMinutes++;
      return {delays,lines,serving,waiting,occupancy,spill,canDim,next:Math.min(...delays),longest:Math.max(...delays)};
    });
    const spill=sum(cells.map(c=>c.spill));
    if(spill>=blockAt)blocked++;
    if(spill>0)exposed+=row.walkway_passing;
    return {time:row.time.slice(11,16),cells,spill,waiting:sum(cells.map(c=>c.waiting)),passing:row.walkway_passing,occupancy:sum(cells.map(c=>c.occupancy))};
  });
  return {frames,visitors,completed,blocked,exposed,dimMinutes,avgWait:visitors?wait/visitors:0};
}
export type Simulation=ReturnType<typeof simulate>;
export type Frame=Simulation["frames"][number];
export type Cell=Frame["cells"][number];
export function compare(demand:Demand[], service:number, compareTwo=false){
  const people=allocate(demand);
  const base=simulate(demand,people,false,service,compareTwo),plan=simulate(demand,people,true,service);
  const peak=base.frames.reduce((best,f,i)=>f.spill>base.frames[best].spill||
    (f.spill===base.frames[best].spill&&f.occupancy>base.frames[best].occupancy)?i:best,0);
  return {base,plan,peak};
}
export function energy(sim:Simulation,kw:number,price:number,dimPercent:number){
  const full=sim.frames.length*zones.length*kw/60;
  const saved=sim.dimMinutes/60*kw*dimPercent/100;
  return {full,saved,used:full-saved,rm:saved*price};
}
