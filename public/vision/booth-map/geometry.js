// Map adapted from fatinfaziana/booth-flow, index.html (bca7172).
// Original map team: Jin Chun, Aqil and Fatin. The timeline and queue are controlled by Jafaluan.
const CATS=[  // booth categories typical of Malaysian mall events, in walking order along the Jafaluan route
  {n:"Beverages",ab:"BV",col:0x2fa3c4,css:"#2fa3c4",svc:1.5,p:.5},
  {n:"Fashion & Apparel",ab:"FA",col:0xd9708a,css:"#d9708a",svc:5,p:.45},
  {n:"Beauty & Skincare",ab:"BS",col:0xb36bd1,css:"#b36bd1",svc:5,p:.4},
  {n:"Kids & Toys",ab:"KT",col:0xe5b52f,css:"#c9981a",svc:3,p:.2},
  {n:"Handicrafts & Gifts",ab:"HG",col:0x7fae3e,css:"#6a9a2e",svc:3,p:.18},
  {n:"Home & Living",ab:"HL",col:0x8a7560,css:"#8a7560",svc:3.5,p:.15},
  {n:"Gadgets & Accessories",ab:"GA",col:0x4a6fd1,css:"#4a6fd1",svc:4,p:.3},
  {n:"Food & Snacks",ab:"FS",col:0xe08a2e,css:"#e08a2e",svc:2.5,p:.6,food:true},
];
const FOOD=CATS.findIndex(c=>c.food), LOUNGE_Z=CATS.length;   // index of the food category; index of the food-court lighting zone
const P=(x,z)=>({x,z});
const HALL={w:52,d:34};                       // metres; the front edge (z=+HZ) opens onto the main mall corridor
const HX=HALL.w/2, HZ=HALL.d/2, HALL_A=HALL.w*HALL.d;
const AISLE=3.5, BW=3, BD=2.5;                // aisle width, booth width and depth
// Jafaluan: one-way serpentine of 4 aisles (down, up, down, up) plus a one-way shortcut aisle across the middle (left → right)
const LX=[-21,-12.5,-4,4.5], ZF=HZ-3, ZB=-13, ZM=(ZF+ZB)/2;
// booths on each aisle, split into the half before and the half after the shortcut, in walking order: [category, count]
// (at most 6 booths per half; even counts, booths face each other in pairs)
const LEGS=[
  {halves:[[[0,4]],[[1,6]]]},          // down: Beverages | Fashion & Apparel
  {halves:[[[2,6]],[[3,4]]]},          // up:   Beauty & Skincare | Kids & Toys
  {halves:[[[4,4],[5,2]],[[6,6]]]},    // down: Handicrafts & Gifts, Home & Living | Gadgets & Accessories
  {halves:[[[7,4]],[[7,4]]]},          // up:   Food & Snacks (beside the food court)
];
// gates: Entry 1 main corridor, Entry 2 escalator side, Entry 3 food court; Exit 1 main corridor after Food,
// Exit 2 back (car park lifts, toilets), Exit 3 main corridor after Kids & Toys
const SIDE_DOOR_Z=ZB, E3_X=23.5, X1_X=7.9, X2_X=0, X3_X=(LX[1]+LX[2])/2, BACK_Z=-HZ+1.2;
// food court seating and pop-up stage, to the right of the serpentine
const LZ={x0:10,x1:22,z0:-9,z1:0}, STAGE={x0:11,x1:21,z0:-16.5,z1:-13.5};
const TABLES=[];for(const x of[12.5,16.5,20.5])for(const z of[-6,-2])TABLES.push(P(x,z));
const PILLARS=[];
const RING=6, CF=HZ+3, CB=-HZ-3, CS=HX+3;     // centre lines of the front / back / side corridors of the ring
const MALL={
  anchors:[{n:"Department store",x0:-92,x1:-62,z0:-33,z1:33},{n:"Supermarket",x0:62,x1:92,z0:-33,z1:33}],
  corridors:[{x0:-HX-RING,x1:HX+RING,z0:-HZ-RING,z1:HZ+RING},{x0:-62,x1:-HX-RING,z0:-6,z1:6},{x0:HX+RING,x1:62,z0:-6,z1:6},{x0:-6,x1:6,z0:HZ+RING,z1:36}],
  shops:[{x0:-HX-RING,x1:-6,z0:HZ+RING,z1:33},{x0:6,x1:HX+RING,z0:HZ+RING,z1:33},{x0:-62,x1:-HX-RING,z0:6,z1:16},{x0:HX+RING,x1:62,z0:6,z1:16},
         {x0:-62,x1:-HX-RING,z0:-16,z1:-6},{x0:HX+RING,x1:62,z0:-16,z1:-6},{x0:-HX-RING,x1:-11,z0:-33,z1:-HZ-RING},{x0:22,x1:HX+RING,z0:-33,z1:-HZ-RING}],
  rooms:[{n:"Toilets · surau",x0:-10,x1:8,z0:-31,z1:-HZ-RING,col:0x8fa3b0},{n:"Car park lifts",x0:10,x1:20,z0:-30,z1:-HZ-RING,col:0x6f7f8c}],
  escalators:[P(-CS,-1),P(CS,1)],
};
// where visitors come from, and each source's share of arrivals
const NODES={},EDGES=[];
const N=(n,x,z)=>{NODES[n]=P(x,z)};
const E=(a,b,type)=>{const A=NODES[a],B=NODES[b],len=Math.hypot(B.x-A.x,B.z-A.z);EDGES.push({a,b,type,len,d:P((B.x-A.x)/len,(B.z-A.z)/len)})};
LX.forEach((x,i)=>{N("T"+i,x,ZF);N("M"+i,x,ZM);N("B"+i,x,ZB)});
N("E3J",LX[3],-10);N("X2N",X2_X,ZB);N("X3N",X3_X,ZF);N("FC",LZ.x0,ZM);N("FCT",LZ.x0,LZ.z1-.8);N("XQ",LZ.x0,HZ-1.2);
N("BC0",LX[0],BACK_Z);N("BC1",X2_X-1.2,BACK_Z);N("X1",X1_X,HZ+.2);N("X2",X2_X,-HZ+.2);N("X3",X3_X,HZ+.2);
E("T0","M0","leg");E("M0","B0","leg");E("B0","B1","turn");E("B1","M1","leg");E("M1","T1","leg");
E("T1","X3N","turn");E("X3N","T2","turn");E("T2","M2","leg");E("M2","B2","leg");E("B2","X2N","turn");E("X2N","B3","turn");
E("B3","E3J","leg");E("E3J","M3","leg");E("M3","T3","leg");
E("M0","M1","cross");E("M1","M2","cross");E("M2","M3","cross");E("M3","FC","cross");
E("B0","BC0","corr");E("BC0","BC1","corr");E("BC1","X2","exit");E("X2N","X2","exit");E("X3N","X3","exit");
E("T3","FCT","fc");E("T3","XQ","exit");E("XQ","X1","exit");
function locate(p){for(let i=0;i<EDGES.length;i++){const e=EDGES[i];if(e.type!=="leg")continue;const A=NODES[e.a];
  const t=(p.x-A.x)*e.d.x+(p.z-A.z)*e.d.z,off=Math.abs((p.x-A.x)*e.d.z-(p.z-A.z)*e.d.x);if(off<.01&&t>=-1e-6&&t<=e.len+1e-6)return{e:i,t}}return null}
const CAT_LEG=[];LEGS.forEach((L,li)=>L.halves.flat().forEach(([k])=>CAT_LEG[k]=li));
function mkFlowBooths(){
  const B=[],cnt=CATS.map(()=>0),len=ZF-ZB,XA=AISLE+.2,mid=len/2,edge=AISLE/2+BW/2+.05;
  const ranges=[[edge,mid-XA/2-BW/2-.05],[mid+XA/2+BW/2+.05,len-edge]];
  LEGS.forEach((L,li)=>{
    const down=li%2===0,d=P(0,down?-1:1),z0=down?ZF:ZB;
    L.halves.forEach((cells,h)=>{
      const pairs=[];cells.forEach(([cat,c])=>{for(let j=0;j<c/2;j++)pairs.push(cat)});
      const [lo,hi]=ranges[h];
      pairs.forEach((cat,i)=>{const t=pairs.length===1?(lo+hi)/2:lo+i*(hi-lo)/(pairs.length-1),p=P(LX[li],z0+d.z*t);
        for(const side of[-1,1]){const off=AISLE/2+BD/2,fo=AISLE/2-.5;
          B.push({cat,n:CATS[cat].ab+(++cnt[cat]),x:p.x+side*off,z:p.z,sx:BD,sz:BW,fx:p.x+side*fo,fz:p.z,ax:p.x,az:p.z,al:d,loc:locate(p)})}});
    });
  });
  return B;
}
const FLOW_B=mkFlowBooths();
const ZONES=CATS.map((c,k)=>{let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;
  for(const b of FLOW_B)if(b.cat===k){x0=Math.min(x0,b.x-b.sx/2,b.ax-AISLE/2);x1=Math.max(x1,b.x+b.sx/2,b.ax+AISLE/2);z0=Math.min(z0,b.z-b.sz/2,b.az-AISLE/2);z1=Math.max(z1,b.z+b.sz/2,b.az+AISLE/2)}
  return{x0,x1,z0,z1,a:(x1-x0)*(z1-z0)}}).concat([{...LZ,a:(LZ.x1-LZ.x0)*(LZ.z1-LZ.z0),lounge:true}]);
