// Map adapted from fatinfaziana/booth-flow, index.html (bca7172).
// Original map team: Jin Chun, Aqil and Fatin. The timeline and queue are controlled by Jafaluan.
function makeScene(canvas){
const dark=false;
const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
const scene=new THREE.Scene();scene.background=new THREE.Color(dark?0x14181b:0xf4f1ea);
const camera=new THREE.PerspectiveCamera(45,1,.1,400);
scene.add(new THREE.HemisphereLight(0xffffff,dark?0x223:0x998877,dark?.55:.68));
const sun=new THREE.DirectionalLight(0xffffff,dark?.35:.40);sun.position.set(20,40,25);sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-38,right:38,top:30,bottom:-30,near:1,far:100});scene.add(sun);
const tradG=new THREE.Group(),flowG=new THREE.Group();scene.add(flowG);

const mat=(c,o={})=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:.8},o));
function box(w,h,d,m,x,y,z,parent=scene){const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);b.castShadow=b.receiveShadow=true;parent.add(b);return b}
function plane(w,d,m,x,z,y=.03,parent=scene){const p=new THREE.Mesh(new THREE.PlaneGeometry(w,d),m);p.rotation.x=-Math.PI/2;p.position.set(x,y,z);p.receiveShadow=true;parent.add(p);return p}

// Labels are projected to screen pixels to stay readable as the camera moves.
const pins=[];
function label(text,x,y,z,size=1,color="#1f2a2e",parent=scene){
  if(parent===tradG)return;
  const tiny=/^[A-Z]{2}[0-9]+$/.test(text);
  if(!tiny&&size<.6)return;
  const el=document.createElement("span");el.className="pin"+(tiny?" tiny":"");
  el.textContent=text;el.style.color=color;document.body.append(el);
  const pin={point:new THREE.Vector3(x,y,z),el,tiny,size};pins.push(pin);return pin;
}
// shell: hall floor, mall corridors, walls, pillars, escalator
plane(HALL.w,HALL.d,mat(dark?0x2a3034:0xe6e0d2),0,0,0);
const corM=mat(dark?0x232a2e:0xd2cab8);
for(const c of MALL.corridors)plane(c.x1-c.x0,c.z1-c.z0,corM,(c.x0+c.x1)/2,(c.z0+c.z1)/2,-.01);
const SHOP_N=["Fashion","Café","Pharmacy","Phones","Shoes","Bank","Optical","Bakery","Books","Kids","Bubble tea","Sports","Watches","Beauty","Travel","Gadgets"];
const shopC=[0xc9b8a0,0xb7c4cf,0xc8d1b9,0xd7c3b5,0xbfb4cc];let si=0;
for(const b of MALL.shops){const horiz=(b.x1-b.x0)>=(b.z1-b.z0),len=horiz?b.x1-b.x0:b.z1-b.z0,n=Math.max(1,Math.round(len/7)),u=len/n;
  for(let i=0;i<n;i++){const cx=horiz?b.x0+u*(i+.5):(b.x0+b.x1)/2,cz=horiz?(b.z0+b.z1)/2:b.z0+u*(i+.5);
    box(horiz?u-.4:b.x1-b.x0,4.2,horiz?b.z1-b.z0:u-.4,mat(shopC[si%5]),cx,2.1,cz);
    if(si%2===0)label(SHOP_N[(si/2)%SHOP_N.length],cx,5,cz,.55,"#5a5f63");si++}}
for(const a of MALL.anchors){box(a.x1-a.x0,8,a.z1-a.z0,mat(dark?0x56616a:0xb9c3c9),(a.x0+a.x1)/2,4,(a.z0+a.z1)/2);label(a.n+" (anchor)",(a.x0+a.x1)/2,10,(a.z0+a.z1)/2,1.2)}
for(const r of MALL.rooms){box(r.x1-r.x0,4.2,r.z1-r.z0,mat(r.col),(r.x0+r.x1)/2,2.1,(r.z0+r.z1)/2);label(r.n,(r.x0+r.x1)/2,5.6,(r.z0+r.z1)/2,.7)}
plane(12,3,mat(0x2f8f57,{transparent:true,opacity:.5}),0,35,.01);label("Main entrance · drop-off",0,3,35,.8,"#1f6b3f");
label("Main mall corridor",-14,1.4,CF,.7);
const wallM=mat(dark?0x30383d:0xd8d0bf),dz0=SIDE_DOOR_Z-2,dz1=SIDE_DOOR_Z+2;
for(const s of[-1,1])box(HX-2,5,.6,wallM,s*(HX+2)/2,2.5,-HZ);box(4,5,.6,wallM,X2_X,2.5,-HZ,tradG);   // back door gap = Exit 2
box(.6,5,dz0+HZ,wallM,-HX,2.5,(-HZ+dz0)/2);box(.6,5,HZ-dz1,wallM,-HX,2.5,(dz1+HZ)/2);box(.6,5,4,wallM,-HX,2.5,SIDE_DOOR_Z,tradG);
box(.6,5,HALL.d,wallM,HX,2.5,0);
const railM=mat(0x9fb3bd,{transparent:true,opacity:.55});
function rail(gaps,parent){let x=-HX;for(const [g0,g1] of [...gaps,[HX,HX]]){if(g0>x)box(g0-x,1.2,.25,railM,(x+g0)/2,.6,HZ,parent);x=g1}}
rail([[-2.5,2.5]],tradG);rail([[-23,-19],[X3_X-2.2,X3_X+2.2],[X1_X-2.2,X1_X+2.2],[13.5,18.5],[E3_X-2.2,E3_X+2.2]],flowG);
for(const p of PILLARS){const c=new THREE.Mesh(new THREE.CylinderGeometry(.6,.6,12,16),mat(dark?0x59636a:0xcfc6b2));c.position.set(p.x,6,p.z);c.castShadow=true;scene.add(c)}
for(const e of MALL.escalators){const esc=box(2.2,.5,10,mat(0x7c8790,{metalness:.4}),e.x,2.4,e.z);esc.rotation.x=.45}
box(2.8,4.5,2.4,mat(0x9aa3a8),-CS,2.25,8);label("Escalator · lift lobby",-CS,6,3,.7);label("Escalator",CS,5.5,1,.6)

// booths (one mesh set per layout)
function boothMesh(b,parent){
  const c=CATS[b.cat].col;
  box(b.sx,1.1,b.sz,mat(dark?0x3a3f44:0xf3efe6),b.x,.55,b.z,parent);
  box(b.sx,.25,b.sz,mat(c),b.x,2.9,b.z,parent);
  for(const dx of[-1,1])for(const dz of[-1,1])box(.15,2.8,.15,mat(0x777f86),b.x+dx*(b.sx/2-.1),1.4,b.z+dz*(b.sz/2-.1),parent);
  const lamp=new THREE.Mesh(new THREE.SphereGeometry(.28,10,8),mat(0x222,{emissive:0x3aa860,emissiveIntensity:0}));lamp.position.set(b.x,3.3,b.z);parent.add(lamp);
  label(b.n,b.x,3.9,b.z,.55,CATS[b.cat].css,parent);
  return lamp;
}
FLOW_B.forEach(b=>boothMesh(b,flowG));
// Jafaluan: loop aisle with arrows, cell tints, gates, lounge
const aisleM=mat(dark?0x3a4247:0xf6f2e8);
const crossM=mat(0x3aa860,{emissive:0x3aa860,emissiveIntensity:.15,transparent:true,opacity:.3});
for(const e of EDGES){if(!["leg","turn","cross"].includes(e.type))continue;const A=NODES[e.a],B=NODES[e.b],h=Math.abs(e.d.x)>.5;
  plane(h?e.len+AISLE:AISLE,h?AISLE:e.len+AISLE,e.type==="cross"?crossM:aisleM,(A.x+B.x)/2,(A.z+B.z)/2,e.type==="cross"?.025:.02,flowG)}
const arrowM=mat(0x3aa860,{emissive:0x3aa860,emissiveIntensity:.5}),chevG=new THREE.ConeGeometry(.5,1.1,3);
const exitArrowM=mat(0xe08a2e,{emissive:0xe08a2e,emissiveIntensity:.5});
for(const e of EDGES){if(!["leg","turn","cross","corr"].includes(e.type))continue;const A=NODES[e.a];
  for(let t=1.6;t<e.len-1;t+=4.2){const a=new THREE.Mesh(chevG,e.type==="corr"?exitArrowM:arrowM);
    a.position.set(A.x+e.d.x*t,.07,A.z+e.d.z*t);a.rotation.x=-Math.PI/2;a.rotation.z=-Math.atan2(e.d.x,e.d.z)+Math.PI;flowG.add(a)}}
label("One-way aisle →",X3_X,2.4,ZM,.65,"#1f6b3f",flowG);
const zoneMats=ZONES.map((z,k)=>{const col=k<CATS.length?CATS[k].col:0x22b3a0;const m=mat(col,{emissive:col,emissiveIntensity:.25,transparent:true,opacity:.3});
  plane(z.x1-z.x0,z.z1-z.z0,m,(z.x0+z.x1)/2,(z.z0+z.z1)/2,.015,flowG);return m});
CATS.forEach((c,k)=>{const z=ZONES[k];label(["Drinks","Fashion","Beauty","Kids","Gifts","Home","Gadgets","Food"][k],(z.x0+z.x1)/2,4.4,(z.z0+z.z1)/2,.9,c.css,flowG)});
function gate(x,z,rot,txt,col,css){const g=new THREE.Group();for(const s of[-1,1]){const p=new THREE.Mesh(new THREE.BoxGeometry(.4,3.6,.4),mat(col));p.position.set(s*2.2,1.8,0);g.add(p)}
  const t=new THREE.Mesh(new THREE.BoxGeometry(4.8,.45,.5),mat(col,{emissive:col,emissiveIntensity:.4}));t.position.y=3.6;g.add(t);g.position.set(x,0,z);g.rotation.y=rot;flowG.add(g);label(txt,x,5,z,.75,css,flowG)}
gate(-21,HZ,0,"Entry 1",0x2f8f57,"#1f6b3f");gate(E3_X,HZ,0,"Entry 3",0x2f8f57,"#1f6b3f");gate(X1_X,HZ,0,"Exit 1",0xe08a2e,"#9a5410");gate(X3_X,HZ,0,"Exit 3",0xe08a2e,"#9a5410");
gate(-HX,SIDE_DOOR_Z,Math.PI/2,"Entry 2",0x2f8f57,"#1f6b3f");gate(X2_X,-HZ,0,"Exit 2",0xe08a2e,"#9a5410");
plane(-LX[0]+X2_X,1.6,mat(0xe08a2e,{emissive:0xe08a2e,emissiveIntensity:.3,transparent:true,opacity:.6}),(LX[0]+X2_X)/2,BACK_Z,.03,flowG);
plane(1.6,HZ-11-2,mat(0x3aa860,{emissive:0x3aa860,emissiveIntensity:.25,transparent:true,opacity:.45}),E3_X,(HZ-1+(-11))/2,.03,flowG);
for(const t of TABLES){const c=new THREE.Mesh(new THREE.CylinderGeometry(.8,.8,.9,14),mat(0x9c7b55));c.position.set(t.x,.45,t.z);c.castShadow=true;flowG.add(c);
  for(const s of[-1,1])box(.6,.5,.6,mat(0x6fb5ad),t.x+s*1.4,.25,t.z,flowG)}
label("Food court",(LZ.x0+LZ.x1)/2,3.2,-4,.8,"#17766a",flowG);
box(STAGE.x1-STAGE.x0,.7,STAGE.z1-STAGE.z0,mat(0x3b3f6e),(STAGE.x0+STAGE.x1)/2,.35,(STAGE.z0+STAGE.z1)/2,flowG);
box(STAGE.x1-STAGE.x0,3.5,.3,mat(0x23264a,{emissive:0x4a52a8,emissiveIntensity:.5}),(STAGE.x0+STAGE.x1)/2,2.4,STAGE.z0+.2,flowG);
label("Event stage",(STAGE.x0+STAGE.x1)/2,4.8,STAGE.z0+.5,.75,"#3b3f6e",flowG);
// The front tables make way for the launch queue. Exit 1 moves west of the barrier.
const queuePad=mat(0xb1dbff), line=mat(0x2567ad), slab=mat(0x173e6a), on=mat(0x0aaf91),off=mat(0x9eacb9);
plane(11.4,13.8,queuePad,16,9.4,.06);
for(const x of [10.3,21.7])box(.13,.48,13.8,line,x,.27,9.4);
for(let i=0;i<4;i++)box(9.1,.24,.12,line,16+(i%2?.97:-.97),.16,5.5+i*2.45);
for(const x of [13,18.7]){box(4.9,1.15,1.65,slab,x,.65,1.42);box(4.9,.18,1.7,x===13?on:off,x,1.33,1.42)}
const counter=box(4.95,.22,1.75,on,18.7,1.35,1.42);
const band=mat(0xb3e6d7,{transparent:true,opacity:.92});
plane(22,5.7,band,14,20,.08);
const focusPin=label("Pop-up A",16,4,2,1.25,"#fff");
const lanePin=label("Walkway",16,1,22.1,1.15,"#fff");
focusPin.el.classList.add("focus");lanePin.el.classList.add("focus");
const extra=plane(1.15,13.8,mat(0x72c5fa),9.65,9.4,.07);
const personBody=new THREE.CylinderGeometry(.31,.36,1.10,8), personHead=new THREE.SphereGeometry(.295,10,8);
const heads=new THREE.InstancedMesh(personHead,mat(0xf3c69b),320);
const bodies=new THREE.InstancedMesh(personBody,mat(0xffffff),320);
heads.frustumCulled=bodies.frustumCulled=false;
scene.add(heads,bodies);
let n=0,angle=0,tilt=.63,zoom=1,focus=false,state=null;
const tmp=new THREE.Object3D();
function dot(x,z,color,scale=1){

 tmp.scale.setScalar(scale);tmp.position.set(x,.10+scale*.55,z);tmp.updateMatrix();
 bodies.setMatrixAt(n,tmp.matrix);bodies.setColorAt(n,new THREE.Color(color));
 tmp.position.y=.10+scale*1.38;tmp.updateMatrix();heads.setMatrixAt(n,tmp.matrix);n++;
}
function update(s){
 state=s;n=0;
 const spill=s.walkwayUnknown?0:s.spill;
 const cap=s.capacity+s.extraSpaces;
 counter.visible=s.secondCounter&&!s.countersInactive;on.color.setHex(s.countersInactive?0x9eacb9:0x0aaf91);extra.visible=s.extraSpaces>0;
 band.color.setHex(s.walkwayUnknown?0xc4cbd7:spill?0xffba99:0xb3e6d7);
 focusPin.el.textContent=s.queueUnknown?"Queue unknown":"Pop-up A · "+s.inArea+"/"+cap;focusPin.width=lanePin.width=0;
 lanePin.el.textContent=s.walkwayUnknown?"Walkway unknown":spill?spill+" in walkway":"Walkway clear";
 lanePin.el.style.background=s.walkwayUnknown?"#455365":spill?"#ab3817":"#006b59";
 for(const p of markers(s))dot(...p);
 heads.count=bodies.count=n;heads.instanceMatrix.needsUpdate=bodies.instanceMatrix.needsUpdate=true;
 if(bodies.instanceColor)bodies.instanceColor.needsUpdate=true;
 render();
}
const point=new THREE.Vector3();
function render(){
 const w=innerWidth,h=innerHeight;
 if(!w||!h||!state)return;
 const x=focus?15.5:0,z=focus?11:3;
 const r=(focus?Math.max(32,37/(w/h)):Math.max(59,85/(w/h)))/zoom;
 camera.position.set(x+r*Math.sin(tilt)*Math.sin(angle),r*Math.cos(tilt),z+r*Math.sin(tilt)*Math.cos(angle));
 camera.lookAt(x,0,z);camera.aspect=w/h;camera.updateProjectionMatrix();
 renderer.render(scene,camera);
 const occupied=[];
 for(const pin of [focusPin,lanePin,...pins.filter(p=>p!==focusPin&&p!==lanePin).sort((a,b)=>b.size-a.size)]){
   const el=pin.el,priority=pin===focusPin||pin===lanePin;
   point.copy(pin.point).project(camera);
   const px=(point.x+1)*w/2,py=(1-point.y)*h/2;
   if(point.z>1||point.z<0||(!priority&&pin.tiny&&zoom*h<660)||(!priority&&focus&&pin.size<.75)){
     el.hidden=true;continue;
   }
   const ww=pin.width||(pin.width=el.textContent.length*(pin.tiny?5.3:6.1)+13),hh=pin.tiny?12:19;
   const rect=[px-ww/2,py-hh/2,px+ww/2,py+hh/2];
   const hide=rect[0]<1||rect[2]>w-1||rect[1]<1||rect[3]>h-1||(!priority&&occupied.some(a=>rect[0]<a[2]&&rect[2]>a[0]&&rect[1]<a[3]&&rect[3]>a[1]));
   el.hidden=hide;if(hide)continue;
   occupied.push(rect);el.style.left=px+"px";el.style.top=py+"px";
 }
}
function size(){renderer.setSize(innerWidth,innerHeight,false);render()}
size();addEventListener("resize",size);
let drag=null;
canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)};
canvas.onpointermove=e=>{
 if(!drag)return;
 angle-=(e.clientX-drag[0])*.007;
 tilt=Math.max(.1,Math.min(1.28,tilt-(e.clientY-drag[1])*.006));
 drag=[e.clientX,e.clientY];render();
};
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>drag=null;
canvas.addEventListener("webglcontextlost",()=>location.reload(),{once:true});
return {update,command(code){
 if(code==="in"||code==="out")zoom=Math.min(2.4,Math.max(.65,zoom*(code==="in"?1.18:1/1.18)));
 else if(code==="left"||code==="right")angle+=(code==="left"?-1:1)*.32;
 else {focus=code==="queue";angle=0;tilt=focus?.5:.63;zoom=1}
 render();
}};
}
