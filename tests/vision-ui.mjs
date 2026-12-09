// Read-only production test for the real model and video, locally or hosted.
// PLAYWRIGHT_MODULE=/path/to/playwright node tests/vision-ui.mjs
// Optional TEST_BASE_URL and SCREENSHOT_DIR (existing directory).
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const BASE=process.env.TEST_BASE_URL||"http://127.0.0.1:4387";
async function bookingState(){
 const response=await fetch(BASE+"/api/state");
 // Static-only hosts can run video inference without the separate booking API.
 if(response.status===404)return null;
 assert.ok(response.ok,`Booking state request failed: ${response.status}`);
 return response.json();
}
const before=await bookingState();
const browser=await chromium.launch();
try {
 const p=await browser.newPage({viewport:{width:1440,height:1180}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.goto(BASE+"/#monitor");
 await p.locator(".vu-box.visible").first().waitFor({timeout:60000});
 console.log("PASS real model and local video initialize");
 await p.evaluate(()=>{
  window.visionSamples=[];
  const observer=new MutationObserver(()=>{
   const boxes=[...document.querySelectorAll(".vu-box")];
   const text=[...document.querySelectorAll(".vline")].find(x=>x.textContent.includes("Video timestamp"))?.querySelector("b")?.textContent;
   const time=parseFloat(text);
   if(!Number.isFinite(time)||window.visionSamples.at(-1)?.time===time)return;
   window.visionSamples.push({time,visible:boxes.filter(x=>x.dataset.detectionState==="visible").length,uncertain:boxes.filter(x=>x.dataset.detectionState==="uncertain").length,lost:boxes.filter(x=>x.dataset.detectionState==="lost").length,count:Number(document.querySelector(".readout strong").textContent)});
  });
  observer.observe(document.querySelector(".vision"),{subtree:true,childList:true,characterData:true});
 });
 await p.waitForFunction(()=>window.visionSamples.length>=15,{},{timeout:60000});
 await p.evaluate(()=>document.querySelector("video").pause());
 const samples=await p.evaluate(()=>window.visionSamples);
 assert.ok(samples.every(x=>x.count<=x.visible));
 assert.ok(samples.some(x=>x.uncertain>0));
 console.log("PASS confident-only count; low-confidence boxes observed; last-seen boxes observed:",samples.some(x=>x.lost>0));
 const count=await p.locator(".readout strong").textContent();
 await p.getByLabel("Show uncertainty",{exact:true}).uncheck();
 assert.equal(await p.locator(".vu-box.uncertain,.vu-box.lost").count(),0);
 assert.equal(await p.locator(".readout strong").textContent(),count);
 await p.getByLabel("Show uncertainty",{exact:true}).check();
 await p.getByLabel("Box labels",{exact:true}).uncheck();
 assert.equal(await p.locator(".vu-box>span").count(),0);
 await p.getByLabel("Box labels",{exact:true}).check();
 console.log("PASS overlay toggles preserve count");
 await p.getByRole("button",{name:"Simulate feed loss",exact:true}).click();
 assert.equal(await p.locator(".vu-box").count(),0);
 assert.equal(await p.locator(".readout strong").textContent(),"—");
 await p.getByRole("button",{name:"Restore feed",exact:true}).click();
 await p.locator(".vu-box.visible").first().waitFor();
 console.log("PASS feed loss and restoration clear stale observations");
 for(const time of [9,2]){
  await p.evaluate(t=>{const v=document.querySelector("video");v.pause();v.currentTime=t;},time);
  await p.waitForFunction(t=>[...document.querySelectorAll(".vline")].find(x=>x.textContent.includes("Video timestamp"))?.textContent.includes(t.toFixed(2)+" s"),time);
  assert.equal(await p.locator(".vu-box.lost").count(),0);
 }
 console.log("PASS seeks do not retain historical boxes from another frame");
 await p.getByRole("button",{name:"Test this count in the simulator",exact:true}).click();
 assert.match(await p.locator(".confirm").textContent(),/confidently detected/);
 await p.getByRole("button",{name:"Cancel",exact:true}).click();
 await p.getByLabel("Manual count",{exact:true}).fill(await p.locator(".readout strong").textContent());
 await p.getByRole("button",{name:"Check frame",exact:true}).click();
 assert.match(await p.getByText(/Mean absolute error/).textContent(),/0.00/);
 for(const width of [390,768,1440]){
  await p.setViewportSize({width,height:950});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Overflow at ${width}px`);
 }
 if(process.env.SCREENSHOT_DIR)await p.screenshot({path:path.join(process.env.SCREENSHOT_DIR,"vision-production.png"),fullPage:true});
 assert.deepEqual(errors,[]);
 assert.deepEqual(await bookingState(),before);
 console.log("PASS manual check, import disclaimer and responsive layout");
 console.log(before===null?"SKIP booking-state preservation: /api/state is unavailable on this static host":"PASS booking state unchanged");
} finally {await browser.close();}
