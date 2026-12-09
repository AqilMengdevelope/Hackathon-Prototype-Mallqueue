"use client";
import {useEffect,useState,useRef} from "react";
import type {ObjectDetector} from "@mediapipe/tasks-vision";
import {CONFIDENT_SCORE,LAST_SEEN_SECONDS,emptyTracker,footInZone,observationCounts,updateTracker,type DetectionBox,type CountingZone,type DetectionTrack} from "../lib/vision-tracking";
import "./VisionUncertainty.css";
const sample="/vision/kl.mp4";
let instance:Promise<ObjectDetector>|undefined;
async function detector(){
  const {FilesetResolver,ObjectDetector}=await import("@mediapipe/tasks-vision");
  const files=await FilesetResolver.forVisionTasks("/vision/wasm");
  return ObjectDetector.createFromOptions(files,{baseOptions:{modelAssetPath:"/vision/people.tflite",delegate:"CPU"},runningMode:"IMAGE",scoreThreshold:0.21,categoryAllowlist:["person"],maxResults:80});
}
type Box=DetectionBox;
type Zone=CountingZone;
const initial:Zone=[.16,.44,.95,.985];
const inside=footInZone;
export default function VisionView({onCount}:{onCount:(v:number)=>void}){
 const vid=useRef<HTMLVideoElement>(null),model=useRef<ObjectDetector|null>(null),start=useRef<number[]|null>(null);
 const [src,setSrc]=useState(sample),[zone,setZone]=useState<Zone>(initial),[paused,setPaused]=useState(true),[down,setDown]=useState(false);
 const [error,setError]=useState(""),[ready,setReady]=useState(false),[sec,setSec]=useState(0);
 const [attempt,retry]=useState(0),[slow,setSlow]=useState(false),[loadFailed,setLoadFailed]=useState(false);
 const [frame,setFrame]=useState<{boxes:Box[];tracks:DetectionTrack[];ms:number;t:number}|null>(null);
 const tracker=useRef(emptyTracker());
 const [showUncertainty,setShowUncertainty]=useState(true),[showLabels,setShowLabels]=useState(true);
 const [manual,mark]=useState(""),[checked,setChecked]=useState<{time:number;ai:number;manual:number}[]>([]);
 const [confirm,setConfirm]=useState(false);
 const [name,setName]=useState("Bukit Bintang, Kuala Lumpur");
 const resume=useRef(false);
 const probe=useRef<()=>void>(()=>{});
 useEffect(()=>{
  if(down)return;
  let stop=false,last=-1,busy=false;
  tracker.current=emptyTracker();
  const v=vid.current!;
  const resetTracking=()=>{last=-1;tracker.current=emptyTracker();setFrame(null);setConfirm(false)};
  v.addEventListener("seeking",resetTracking);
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
    tracker.current=updateTracker(tracker.current,boxes,last);
    setFrame({boxes,tracks:tracker.current.tracks,ms:Math.round(performance.now()-t),t:last});setSec(last);
   }catch{setError("Inference unavailable. Reload in Chrome or choose another MP4.");setFrame(null);v.pause();stop=true}
   finally{busy=false}
  }
  probe.current=detect;
  setSlow(false);
  setLoadFailed(false);
  const warning = window.setTimeout(() => { if (!stop && !model.current) setSlow(true); }, 8000);
  const loading = instance ??= detector();
  loading.then(m => {
   if (!stop) { model.current=m; setReady(true); setSlow(false); detect(); }
  }).catch(() => {
   if (instance === loading) instance=undefined;
   if (!stop) { setLoadFailed(true); setError("Detector download or startup failed. Check the connection and retry."); }
  });
  const timer=setInterval(detect,240);
  return ()=>{stop=true;clearInterval(timer);clearTimeout(warning);v.removeEventListener("seeking",resetTracking)};
 },[src,down,attempt]);
 useEffect(()=>()=>{if(src.startsWith("blob:"))URL.revokeObjectURL(src)},[src]);
 function change(url:string,label:string){vid.current?.pause();setFrame(null);setError("");setDown(false);setZone(url===sample?initial:[.06,.08,.94,.97]);setSec(0);setName(label);setSrc(url);mark("");setChecked([]);setConfirm(false)}
 const boxes=frame?.boxes||[],tracks=frame?.tracks||[];
 const counts=observationCounts(tracks,zone),count=counts.visible;
 const valid=!!frame&&!error&&!down;
 const unclear=counts.uncertain+counts.lost;
 const overlayTracks=tracks.filter(t=>showUncertainty||t.status==="visible");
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
    <header><b>{name}</b><span>{down?"Feed unavailable":error?"Check video":ready?paused?"Paused · frame analyzed":"Scanning · Loop on":"Loading model…"}</span></header>
    <div className="vu-toolbar"><div className="vu-scan-state"><i className={valid&&!paused?"active":""}/>{valid?paused?"Frame analyzed":"Scanning visible people":"Waiting for observation"}</div><label><input type="checkbox" checked={showUncertainty} onChange={e=>setShowUncertainty(e.target.checked)}/>Show uncertainty</label><label><input type="checkbox" checked={showLabels} onChange={e=>setShowLabels(e.target.checked)}/>Box labels</label></div>
    <div className="footage" onPointerDown={e=>{if(!valid)return;v?.pause();start.current=point(e);e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{if(!start.current)return;let [a,b]=start.current;let [x,y]=point(e);if(Math.abs(x-a)>.03&&Math.abs(y-b)>.03){setZone([Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)]);setChecked([]);setConfirm(false)}}} onPointerUp={()=>start.current=null} onPointerCancel={()=>start.current=null}>
     <video ref={vid} src={src} preload="auto" autoPlay muted loop playsInline onError={()=>{setError("This video could not be decoded. Choose an H.264 MP4.");setFrame(null)}} onLoadedData={()=>probe.current()} onSeeked={()=>probe.current()} onPlay={()=>{setPaused(false);setConfirm(false)}} onPause={()=>{setPaused(true);probe.current()}} />
     {valid&&<><div className="roi" style={{left:zone[0]*100+"%",top:zone[1]*100+"%",width:(zone[2]-zone[0])*100+"%",height:(zone[3]-zone[1])*100+"%"}}><span>Counting zone</span></div>
      {overlayTracks.map(track=>{
       const b=track.box,inZone=inside(b,zone);
       const label=track.status==="lost"?`Unknown · last seen ${(frame!.t-track.lastSeen).toFixed(1)}s ago`:track.status==="uncertain"?`Unconfirmed · ${Math.round(b.score*100)}%`:`Person · ${Math.round(b.score*100)}%`;
       return <div key={track.id} data-detection-state={track.status} className={`bb vu-box ${track.status} ${inZone?"zone":""} ${inZone&&track.status==="visible"?"in":""}`} style={{left:b.x*100+"%",top:b.y*100+"%",width:b.w*100+"%",height:b.h*100+"%"}} aria-label={`${label}${track.status==="visible"&&inZone?" · counted":" · not counted"}`}>
        {showLabels&&(inZone||track.status==="lost")&&<span className={b.y<.07?"below":""}>{label}</span>}<i/>
       </div>;
      })}</>}
     {(!valid)&&<div className="vcover">{down?"Unknown · Check the camera":error||(slow?"Still loading the on-device detector. First use downloads the model and vision runtime.":"Preparing local detector…")}</div>}
    </div>
    {loadFailed && !down && <button type="button" onClick={()=>{setError("");retry(n=>n+1)}}>Retry detector</button>}
    <div className="transport"><button disabled={down||!!error||!ready} onClick={()=>v?.paused?v.play().catch(()=>setError("Could not play this clip.")):v?.pause()}>{paused?"Play":"Pause"}</button>
    <button disabled={down||!!error||!ready} onClick={()=>{if(v){v.currentTime=0;setConfirm(false);void v.play().catch(()=>setError("Could not replay this clip."))}}}>Replay</button>
    <input type="range" aria-label="Video time" min="0" step=".04" max={v?.duration&&isFinite(v.duration)?v.duration:17} value={sec} disabled={down||!!error} onChange={e=>{if(v){v.pause();v.currentTime=+e.target.value;setSec(+e.target.value);setConfirm(false)}}}/><b>{sec.toFixed(1)} s</b></div>
    <div className="vu-legend"><span><i className="visible"/>Visible person · counted in zone</span><span><i className="uncertain"/>Unconfirmed · not counted</span><span><i className="lost"/>Unknown · previous position only</span></div>
    <p className="hint">Drag a rectangle to count by estimated foot position. Green boxes are confident detections in the zone; white boxes are outside. Amber means low confidence. Dashed boxes show a last-seen position for up to {LAST_SEEN_SECONDS}s, not a person detected through a sign.</p>
    {src===sample?<p className="credit"><a href="https://commons.wikimedia.org/wiki/File:Bukit_Bintang_in_2024.webm" target="_blank" rel="noreferrer">Bukit Bintang in 2024</a> · Renek78, CC0 · Cropped, muted and converted. Street crossing footage, not a shop queue.</p>:<p className="credit">Private playback · The selected file stays in this browser.</p>}
   </article>
   <aside><article><header><b>Zone observation</b><span>{down?"Unknown":"EfficientDet Lite0"}</span></header>
   <div className="readout"><strong>{show}</strong><div>visible {count===1&&valid?"person":"people"} in zone<br/><small>{valid?boxes.length+" detector candidates in frame":"No usable observation"}</small></div></div>
   <div className="vu-counts"><div><b>{valid?counts.uncertain:"—"}</b><span>Unconfirmed in zone</span></div><div><b>{valid?counts.lost:"—"}</b><span>Last-seen in zone</span></div></div>
   {valid&&unclear>0&&<div className="vu-warning" role="status">Visibility uncertain · {unclear} candidate / last-seen {unclear===1?"box":"boxes"} excluded from the count. A sign, movement or missed detection may be responsible; check the frame manually.</div>}
   <div className="vline">Confidence cutoff <b>{Math.round(CONFIDENT_SCORE*100)}% score</b></div>
   <div className="vline">Inference time <b>{valid?frame!.ms+" ms":"—"}</b></div>
   <div className="vline">Video timestamp <b>{valid?frame!.t.toFixed(2)+" s":"Unknown"}</b></div>
   <div className="vbody"><button className="wide" onClick={()=>{if(!down){resume.current=!!v&&!v.paused;v?.pause()}else if(resume.current){void v?.play().catch(()=>setPaused(true))}setDown(!down);setConfirm(false);setFrame(null)}}>{down?"Restore feed":"Simulate feed loss"}</button>
   <p>{down?"Ask staff to confirm the zone. Missing observations are excluded.":"This is a visible-detection count, not a complete headcount. Fully hidden people cannot be detected. Scores are model confidence, not calibrated probabilities or identity recognition."}</p>
   <p>A waiting group may be crossing the road. Confirm the scene before modelling it as a queue.</p>
   <button disabled={!valid} className="primary wide" onClick={()=>{v?.pause();setConfirm(true)}}>Test this count in the simulator</button>
   {confirm&&valid&&<div className="confirm">Start a new scenario with {count} confidently detected people?{unclear>0&&` ${unclear} uncertain / last-seen boxes are excluded; hidden people may be missed.`} Arrival and service rates remain simulated.<div><button onClick={()=>setConfirm(false)}>Cancel</button><button onClick={()=>onCount(count)}>Use {count} people</button></div></div>}</div></article>
   <article><header><b>Manual spot check</b><span>{checked.length} saved</span></header><div className="vbody">
   <p>Pause the clip and count the people inside the zone.</p><div className="vtools"><input type="number" min="0" aria-label="Manual count" placeholder="Your count" value={manual} onChange={e=>mark(e.target.value)}/><button disabled={!paused||!valid||manual===""||+manual<0||!Number.isInteger(+manual)} onClick={record}>Check frame</button></div>
   {checked.length>0&&<><p>Mean absolute error <b>{(checked.reduce((a,x)=>a+Math.abs(x.ai-x.manual),0)/checked.length).toFixed(2)} people</b></p>
   <button className="wide" onClick={()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([["seconds,visible_detected,manual",...checked.map(x=>[x.time,x.ai,x.manual].join(","))].join(String.fromCharCode(10))],{type:"text/csv"}));a.download="Jafaluan-count-check.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}}>Export checks as CSV</button></>}</div></article></aside>
  </div>
 </section>
}
