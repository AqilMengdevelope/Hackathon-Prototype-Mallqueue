"use client";
import {useEffect,useState,useRef} from "react";
import type {ObjectDetector} from "@mediapipe/tasks-vision";
const sample="/vision/kl.mp4";
let instance:Promise<ObjectDetector>|undefined;
async function detector(){
  const {FilesetResolver,ObjectDetector}=await import("@mediapipe/tasks-vision");
  const files=await FilesetResolver.forVisionTasks("/vision/wasm");
  return ObjectDetector.createFromOptions(files,{baseOptions:{modelAssetPath:"/vision/people.tflite",delegate:"CPU"},runningMode:"IMAGE",scoreThreshold:0.21,categoryAllowlist:["person"],maxResults:80});
}
type Box={x:number;y:number;w:number;h:number;score:number};
type Zone=[number,number,number,number];
const initial:Zone=[.16,.44,.95,.985];
function inside(b:Box,z:Zone){let x=b.x+b.w/2,y=b.y+b.h*.97;return x>=z[0]&&x<=z[2]&&y>=z[1]&&y<=z[3]}
export default function VisionView({onCount}:{onCount:(v:number)=>void}){
 const vid=useRef<HTMLVideoElement>(null),model=useRef<ObjectDetector|null>(null),start=useRef<number[]|null>(null);
 const [src,setSrc]=useState(sample),[zone,setZone]=useState<Zone>(initial),[paused,setPaused]=useState(true),[down,setDown]=useState(false);
 const [error,setError]=useState(""),[ready,setReady]=useState(false),[sec,setSec]=useState(0);
 const [frame,setFrame]=useState<{boxes:Box[];ms:number;t:number}|null>(null);
 const [manual,mark]=useState(""),[checked,setChecked]=useState<{time:number;ai:number;manual:number}[]>([]);
 const [confirm,setConfirm]=useState(false);
 const [name,setName]=useState("Bukit Bintang, Kuala Lumpur");
 const resume=useRef(false);
 const probe=useRef<()=>void>(()=>{});
 useEffect(()=>{
  if(down)return;
  let stop=false,last=-1,busy=false;
  const v=vid.current!;
  const tile=document.createElement("canvas");
  const ctx=tile.getContext("2d",{alpha:false});
  function observe(det:ObjectDetector):Box[]{
   const width=v.videoWidth,height=v.videoHeight;
   const split=!!ctx&&width>height*1.4&&width<height*2;
   const size=split?height:width;
   const result:Box[]=[];
   // Square overlapping views preserve proportions. Each half owns its centres.
   for(const left of split?[0,width-size]:[0]){
    if(split&&ctx){
     if(tile.width!==size||tile.height!==height){tile.width=size;tile.height=height}
     ctx.drawImage(v,left,0,size,height,0,0,size,height);
    }
    for(const d of det.detect(split?tile:v).detections){
     const b=d.boundingBox;
     if(!b)continue;
     const centre=left+b.originX+b.width/2;
     if(split&&(left===0?centre>=width/2:centre<width/2))continue;
     result.push({x:(b.originX+left)/width,y:b.originY/height,w:b.width/width,h:b.height/height,score:d.categories[0].score});
    }
   }
   return result;
  }
  function detect(){
   if(stop||!model.current||busy||!v.videoWidth||v.readyState<2||v.seeking||last===v.currentTime)return;
   busy=true;
   try{
    const t=performance.now();last=v.currentTime;
    const boxes=observe(model.current);
    setFrame({boxes,ms:Math.round(performance.now()-t),t:last});setSec(last);
   }catch{setError("Inference unavailable. Reload in Chrome or choose another MP4.");setFrame(null);v.pause();stop=true}
   finally{busy=false}
  }
  probe.current=detect;
  (instance??=detector()).then(m=>{if(!stop){model.current=m;setReady(true);detect()}}).catch(()=>{instance=undefined;if(!stop)setError("Detector could not start. Use the local launcher and open this page in Chrome.")});
  const timer=setInterval(detect,240);
  return ()=>{stop=true;clearInterval(timer)};
 },[src,down]);
 useEffect(()=>()=>{if(src.startsWith("blob:"))URL.revokeObjectURL(src)},[src]);
 function change(url:string,label:string){vid.current?.pause();setFrame(null);setError("");setDown(false);setZone(url===sample?initial:[.06,.08,.94,.97]);setSec(0);setName(label);setSrc(url);mark("");setChecked([]);setConfirm(false)}
 const boxes=frame?.boxes||[],count=boxes.filter(b=>inside(b,zone)).length;
 const valid=!!frame&&!error&&!down;
 const point=(e:React.PointerEvent<HTMLDivElement>)=>{const b=e.currentTarget.getBoundingClientRect();return [Math.min(1,Math.max(0,(e.clientX-b.left)/b.width)),Math.min(1,Math.max(0,(e.clientY-b.top)/b.height))]};
 const v=vid.current;
 const record=()=>{if(manual!==""&&Number.isInteger(+manual)&&+manual>=0&&valid&&paused){setChecked(p=>[...p.filter(i=>i.time!==frame!.t),{time:frame!.t,ai:count,manual:+manual}]);mark("")}};
 const show=valid?String(count):"—";
 return <section className="vision">
  <div className="vhead"><div><h1>AI monitoring</h1><p>Recorded video · On-device person detection</p></div><div className="vtools">
   {src!==sample&&<button onClick={()=>change(sample,"Bukit Bintang, Kuala Lumpur")}>Load KL sample</button>}
   <label className="upload">Choose video<input type="file" accept="video/*" onChange={e=>{const f=e.target.files?.[0];if(f){change(URL.createObjectURL(f),f.name);e.target.value=""}}}/></label>
  </div></div>
  <div className="vgrid">
   <article>
    <header><b>{name}</b><span>{down?"Feed unavailable":error?"Check video":ready?paused?"Paused":"Playing · Loop on":"Loading model…"}</span></header>
    <div className="footage" onPointerDown={e=>{if(!valid)return;v?.pause();start.current=point(e);e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{if(!start.current)return;let [a,b]=start.current;let [x,y]=point(e);if(Math.abs(x-a)>.03&&Math.abs(y-b)>.03){setZone([Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)]);setChecked([]);setConfirm(false)}}} onPointerUp={()=>start.current=null} onPointerCancel={()=>start.current=null}>
     <video ref={vid} src={src} preload="auto" autoPlay muted loop playsInline onError={()=>{setError("This video could not be decoded. Choose an H.264 MP4.");setFrame(null)}} onLoadedData={()=>probe.current()} onSeeked={()=>probe.current()} onPlay={()=>{setPaused(false);setConfirm(false)}} onPause={()=>{setPaused(true);probe.current()}} />
     {valid&&<><div className="roi" style={{left:zone[0]*100+"%",top:zone[1]*100+"%",width:(zone[2]-zone[0])*100+"%",height:(zone[3]-zone[1])*100+"%"}}><span>Counting zone</span></div>
      {boxes.map((b,i)=><div key={i} className={"bb "+(inside(b,zone)?"in":"")} style={{left:b.x*100+"%",top:b.y*100+"%",width:b.w*100+"%",height:b.h*100+"%"}}><i/></div>)}</>}
     {(!valid)&&<div className="vcover">{down?"Unknown · Check the camera":error||"Preparing local detector…"}</div>}
    </div>
    <div className="transport"><button disabled={down||!!error||!ready} onClick={()=>v?.paused?v.play().catch(()=>setError("Could not play this clip.")):v?.pause()}>{paused?"Play":"Pause"}</button>
    <button disabled={down||!!error||!ready} onClick={()=>{if(v){v.currentTime=0;setConfirm(false);void v.play().catch(()=>setError("Could not replay this clip."))}}}>Replay</button>
    <input type="range" aria-label="Video time" min="0" step=".04" max={v?.duration&&isFinite(v.duration)?v.duration:17} value={sec} disabled={down||!!error} onChange={e=>{if(v){v.pause();v.currentTime=+e.target.value;setSec(+e.target.value);setConfirm(false)}}}/><b>{sec.toFixed(1)} s</b></div>
    <p className="hint">Drag a rectangle on the video to count people by foot position. Green boxes are inside the zone. White boxes are outside.</p>
    {src===sample?<p className="credit"><a href="https://commons.wikimedia.org/wiki/File:Bukit_Bintang_in_2024.webm" target="_blank" rel="noreferrer">Bukit Bintang in 2024</a> · Renek78, CC0 · Cropped, muted and converted. Street crossing footage, not a shop queue.</p>:<p className="credit">Private playback · The selected file stays in this browser.</p>}
   </article>
   <aside><article><header><b>Zone observation</b><span>{down?"Unknown":"EfficientDet Lite0"}</span></header>
   <div className="readout"><strong>{show}</strong><div>{count===1&&valid?"person":"people"} in zone<br/><small>{valid?boxes.length+" detected in frame":"No usable observation"}</small></div></div>
   <div className="vline">Inference time <b>{valid?frame!.ms+" ms":"—"}</b></div>
   <div className="vline">Video timestamp <b>{valid?frame!.t.toFixed(2)+" s":"Unknown"}</b></div>
   <div className="vbody"><button className="wide" onClick={()=>{if(!down){resume.current=!!v&&!v.paused;v?.pause()}else if(resume.current){void v?.play().catch(()=>setPaused(true))}setDown(!down);setConfirm(false);setFrame(null)}}>{down?"Restore feed":"Simulate feed loss"}</button>
   <p>{down?"Ask staff to confirm the zone. Missing observations are excluded.":"A waiting group may be crossing the road. Confirm the scene before modelling it as a queue."}</p>
   <button disabled={!valid} className="primary wide" onClick={()=>{v?.pause();setConfirm(true)}}>Test this count in the simulator</button>
   {confirm&&valid&&<div className="confirm">Start a new scenario with {count} people? Arrival and service rates remain simulated.<div><button onClick={()=>setConfirm(false)}>Cancel</button><button onClick={()=>onCount(count)}>Use {count} people</button></div></div>}</div></article>
   <article><header><b>Manual spot check</b><span>{checked.length} saved</span></header><div className="vbody">
   <p>Pause the clip and count the people inside the zone.</p><div className="vtools"><input type="number" min="0" aria-label="Manual count" placeholder="Your count" value={manual} onChange={e=>mark(e.target.value)}/><button disabled={!paused||!valid||manual===""||+manual<0||!Number.isInteger(+manual)} onClick={record}>Check frame</button></div>
   {checked.length>0&&<><p>Mean absolute error <b>{(checked.reduce((a,x)=>a+Math.abs(x.ai-x.manual),0)/checked.length).toFixed(2)} people</b></p>
   <button className="wide" onClick={()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([["seconds,detected,manual",...checked.map(x=>[x.time,x.ai,x.manual].join(","))].join(String.fromCharCode(10))],{type:"text/csv"}));a.download="LaluanIQ-count-check.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}}>Export checks as CSV</button></>}</div></article></aside>
  </div>
 </section>
}
