"use client";

import {useEffect,useRef,useState} from "react";
import type {IsoState} from "./IsoFloor";

export function BoothMap({s,onClose,counterStatus}:{s:IsoState;onClose:()=>void;counterStatus?:string}){
  const frame=useRef<HTMLIFrameElement>(null);
  const [flat,setFlat]=useState(false);
  const [focus,setFocus]=useState(false);
  const send=()=>frame.current?.contentWindow?.postMessage({type:"snapshot",state:{...s,countersInactive:!!counterStatus}},location.origin);
  useEffect(()=>{
    const receive=(e:MessageEvent)=>{
      if(e.origin!==location.origin||e.source!==frame.current?.contentWindow)return;
      if(e.data?.type==="hall-ready")setFlat(e.data.flat);
      if(e.data?.type==="hall-close")onClose();
    };
    window.addEventListener("message",receive);
    send();
    return ()=>window.removeEventListener("message",receive);
  },[s,onClose,counterStatus]);
  function camera(value:string){
    if(value==="hall"||value==="queue")setFocus(value==="queue");
    frame.current?.contentWindow?.postMessage({type:"camera",value},location.origin);
  }
  return <div className="bf-wrap">
    <div className="bf-toolbar">
      <div><button aria-pressed={!focus} onClick={()=>camera("hall")}>Whole hall</button><button aria-pressed={focus} onClick={()=>camera("queue")}>Pop-up A</button></div>
      <span>{flat?"2D fallback":"Drag to rotate"}</span>
      <div>
        {!flat&&<><button aria-label="Rotate map left" onClick={()=>camera("left")}>↶</button><button aria-label="Rotate map right" onClick={()=>camera("right")}>↷</button></>}
        <button aria-label="Zoom out" onClick={()=>camera("out")}>−</button><button aria-label="Zoom in" onClick={()=>camera("in")}>+</button>
        <button onClick={()=>camera("hall")}>Reset view</button>
      </div>
    </div>
    <iframe ref={frame} title="Jafaluan 40-booth hall and queue" src="/vision/booth-map/hall" onLoad={send}/>
    <div className="bf-caption">
      <strong>{counterStatus??(s.secondCounter?"2 counters open":s.spareCounter?"1 counter open":"1 counter · spare unavailable")}{s.timedTickets?" · Timed entry":""}{s.extraSpaces>0?" · "+s.extraSpaces+" extra spaces":""}</strong>
      <span>Jafaluan hall · 40 booths in 8 categories · Only Pop-up A is simulated{(s.capacity+s.extraSpaces>110||(!s.walkwayUnknown&&s.spill>100)||s.passing>40||s.loiterers>24)?" · Markers sampled":""}</span>
    </div>
  </div>;
}
