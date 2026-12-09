// A queue snapshot comes only from the enclosing LaluanIQ decision model.
// For extreme inputs each area shows a representative sample and its exact count.
function markers(s){
 const dots=[],cap=s.capacity+s.extraSpaces,limit=Math.min(110,cap),columns=s.extraSpaces?11:10;
 const used=s.queueUnknown?0:Math.min(limit,Math.ceil(s.inArea*limit/cap));
 for(let i=0;i<used;i++){
   const row=Math.floor(i/columns),col=row%2?columns-1-i%columns:i%columns;
   dots.push([11.08+col*1.092-(columns-10)*1.092,3.65+row*1.29,0x257de0,1]);
 }
 if(!s.walkwayUnknown){
   for(let i=0;i<Math.min(100,s.spill);i++){
     const j=(i%5)+5*Math.floor(i/25);
     dots.push([16+(j%2?-1:1)*Math.ceil(j/2)*.97,17.75+(Math.floor(i/5)%5)*.97,0xf47230,.96]);
   }
   for(let i=0;i<Math.min(40,s.passing);i++)dots.push([-24+(i*3.11+(s.tick||0)*.39)%29,19.1+(i%3)*1.1,0x00b894,.97]);
 }
 if(!s.entranceUnknown){
   for(let i=0;i<Math.min(24,s.loiterers||0);i++)dots.push([-15+(i%6)*.82,18+Math.floor(i/6)*.83,0x78899e,.92]);
   for(let i=0;i<Math.min(20,s.secondLine||0);i++)dots.push([-22+(i%4)*.8,14.2+Math.floor(i/4)*.78,0x257de0,.92]);
 }
 return dots;
}
// Use the original layout coordinates in browsers where WebGL is unavailable.
function makeFlat(canvas){
 const ctx=canvas.getContext("2d");let state,focus=false,zoom=1;
 canvas.style.cursor="default";canvas.style.touchAction="auto";
 function render(){
  if(!state)return;
  const r=Math.min(window.devicePixelRatio||1,2),w=innerWidth,h=innerHeight;
  canvas.width=w*r;canvas.height=h*r;
  const k=Math.min(w/(focus?32:64),h/(focus?29:45))*zoom;
  ctx.setTransform(r,0,0,r,0,0);ctx.fillStyle="#e3e7ed";ctx.fillRect(0,0,w,h);
  const X=x=>w/2+(x-(focus?15.5:0))*k,Y=z=>h/2+(z-(focus?11:3))*k;
  const rect=(x,z,a,b,color)=>{ctx.fillStyle=color;ctx.fillRect(X(x),Y(z),a*k,b*k)};
  const text=(t,x,z,c="#16314a",bg="#fff")=>{
    ctx.font="600 "+Math.max(9,Math.min(13,k*1.4))+"px Arial";ctx.textAlign="center";ctx.textBaseline="middle";
    const tw=ctx.measureText(t).width+8;ctx.fillStyle=bg;ctx.fillRect(X(x)-tw/2,Y(z)-8,tw,16);ctx.fillStyle=c;ctx.fillText(t,X(x),Y(z))};
  rect(-26,-17,52,34,"#f9f5ec");rect(-26,17,52,6,state.walkwayUnknown?"#bbc2d3":state.spill?"#ffd5be":"#b1e6d4");
  for(const b of FLOW_B){rect(b.x-b.sx/2,b.z-b.sz/2,b.sx,b.sz-.28,CATS[b.cat].css)}
  for(const [i,z] of ZONES.entries())if(i<8)text(["Drinks","Fashion","Beauty","Kids","Gifts","Home","Gadgets","Food"][i],(z.x0+z.x1)/2,(z.z0+z.z1)/2);
  rect(11,-16,10,3,"#384263");text("Stage",16,-14.5,"white","#384263");
  rect(10,-9,12,9,"#a6d8d2");text("Food court",16,-4);
  rect(10.3,2.6,11.4,13.8,"#b1dbff");rect(10.5,.5,5,1.8,state.countersInactive?"#95a2ad":"#108c80");rect(16.2,.5,5,1.8,!state.countersInactive&&state.secondCounter?"#108c80":"#95a2ad");
  for(const [x,z,color] of markers(state)){ctx.fillStyle="#"+color.toString(16).padStart(6,"0");ctx.beginPath();ctx.arc(X(x),Y(z),k*.4,0,Math.PI*2);ctx.fill()}
  text(state.queueUnknown?"Queue unknown":"Pop-up A · "+state.inArea+"/"+(state.capacity+state.extraSpaces),16,1.2,"#fff","#153e67");
  text(state.walkwayUnknown?"Walkway unknown":state.spill?state.spill+" in walkway":"Walkway clear",16,22.7,"#fff",state.walkwayUnknown?"#465a77":state.spill?"#a93b1f":"#006b59");
 }
 addEventListener("resize",render);
 return {update(s){state=s;render()},command(code){if(code==="in"||code==="out")zoom=Math.max(.65,Math.min(2,zoom*(code==="in"?1.2:.83333)));else{zoom=1;focus=code==="queue"}render()}};
}
let canvas=document.querySelector("canvas"),display,flat=false;
try{display=makeScene(canvas)}catch(err){
 console.warn("Using floor plan",err);document.querySelectorAll(".pin").forEach(el=>el.remove());
 const next=canvas.cloneNode();canvas.replaceWith(next);canvas=next;display=makeFlat(canvas);flat=true;
}
const notify=()=>parent.postMessage({type:"hall-ready",flat},location.origin);
addEventListener("message",e=>{
 if(e.origin!==location.origin||e.source!==parent)return;
 if(e.data?.type==="snapshot"){display.update(e.data.state);notify()}
 if(e.data?.type==="camera")display.command(e.data.value);
});
addEventListener("keydown",e=>{if(e.key==="Escape")parent.postMessage({type:"hall-close"},location.origin)});
notify();
