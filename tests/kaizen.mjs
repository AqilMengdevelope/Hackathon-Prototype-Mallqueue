// Run with Node 22.18+ from the source folder. Uses local simulation files only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {compare, zones, totalBooths, allocate, energy, simulate, blockAt} from '../lib/kaizen.ts';
const dir=fs.existsSync('../out/data')?'../out/data':'public/data';
assert.equal(totalBooths,40);
assert.equal(zones.reduce((a,b)=>a+b.share,0),100);
let count=0;
for (const name of ['big_launch','small_launch','busy_but_safe']){
 const demand=JSON.parse(fs.readFileSync(dir+'/run_'+name+'__do_nothing.json')).truth;
 const people=allocate(demand);
 const arrivals=people.flat();
 assert.equal(arrivals.length,demand.reduce((a,r)=>a+r.arrivals,0));
 for(const service of [1,2,3])for(const adjacent of [true,false]){
  const {base,plan,peak}=compare(demand,service,adjacent);
  assert.equal(base.visitors,plan.visitors);
  assert.equal(base.frames[peak].spill,Math.max(...base.frames.map(f=>f.spill)));
  assert.equal(plan.blocked,plan.frames.filter(f=>f.spill>=blockAt).length);
  for(const sim of [base,plan]){
    assert.equal(sim.visitors,arrivals.length);
    assert.equal(sim.frames.length,demand.length);
    assert.equal(sim.exposed,sim.frames.reduce((a,f)=>a+(f.spill?f.passing:0),0));
    let done=0;
    const inService=zones.map(()=>[]);
    const assigned=zones.map(()=>0);
    for(const [t,frame] of sim.frames.entries()){
      for(const p of people[t])assigned[p.zone]++;
      for(const [i,c] of frame.cells.entries()){
        // Each service begun at t-service finishes just before this frame.
        const ending=inService[i][t-service]??0;
        done+=ending;
        assigned[i]-=ending;
        assert.equal(c.occupancy,assigned[i]);
        const prev=sim.frames[t-1]?.cells[i].serving??0;
        const started=c.serving-prev+ending;
        assert.ok(started>=0 && c.serving<=zones[i].booths);
        inService[i].push(started);
        assert.ok(c.spill>=0&&c.spill<=c.waiting);
        assert.equal(c.waiting+c.serving,c.occupancy);
        if(sim===plan && c.waiting)assert.equal(c.serving,zones[i].booths);
      }
    }
    done+=inService.reduce((s,b)=>s+b[demand.length-service],0);
    assert.equal(done,sim.completed);
    assert.equal(energy(sim,1.2,.45,0).saved,0);
    assert.equal(energy(sim,1.2,0,50).rm,0);
  }
  if(name==='big_launch'&&service===2){
    assert.equal(base.blocked,adjacent?15:44);
    assert.equal(plan.blocked,0);
    assert.equal(energy(plan,1.2,.45,50).saved.toFixed(2),'7.15');
    console.log({adjacent,time:base.frames[peak].time,base:base.frames[peak].spill,plan:plan.frames[peak].spill,wait:[base.avgWait,plan.avgWait]});
  }
  count++;
 }
}
const empty=Array.from({length:11},()=>({time:'2026-12-12T07:00:00',arrivals:0,walkway_passing:0}));
const test=simulate(empty,allocate(empty),true,2);
assert.equal(test.dimMinutes,6);
assert.equal(test.avgWait,0);
console.log(count+' paired experiments passed, including occupancy, throughput, overflow and lighting checks.');
