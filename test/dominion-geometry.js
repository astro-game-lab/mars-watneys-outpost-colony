import {runtime} from "../scripts/runtime.js";
import {chromium,webkit} from "playwright";
import assert from "node:assert/strict";
import {v4Scenarios} from "../src/v4-profiles.js";
const worker=await runtime(false);
try{
 const origin=(await worker.ready).origin;
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const p=await browser.newPage({viewport:{width:1920,height:1080},hasTouch:true});
   const errors=[];p.on("pageerror",e=>errors.push(e.message));
   for(const [id,width] of [["deep-frontier",1920],["water-lifeline",390],["forbidden-zone",320]]){
    const spec=v4Scenarios.find(s=>s.id===id);
    await p.setViewportSize({width,height:width>700?1080:730});
    await p.goto(origin);await p.click("#solo");await p.selectOption("#gameType",spec.gameType);await p.selectOption("#scenario",id);await p.click("#home .primary");await p.waitForSelector("#map .raid-route");
    const measure=()=>p.evaluate(()=>{
      const map=document.querySelector("#map"),picture=map.firstElementChild.getBBox(),g=[...document.querySelectorAll("#guides .guide")].map(e=>e.getBoundingClientRect()),m=map.getScreenCTM();
      return {scale:m.a,view:map.getAttribute("viewBox"),gaps:[g[2].left-g[0].right,m.e+m.a*picture.x-g[2].right,g[1].left-(m.e+m.a*(picture.x+picture.width))],chits:[...map.querySelectorAll(".pipeline-chit>circle,.supply-pod>circle,.sentinel-encounter>circle")].map(x=>Number(x.getAttribute("r")))};
    });
    const a=await measure();assert.ok(a.gaps.every(g=>Math.abs(g-42)<2),JSON.stringify(a.gaps));assert.ok(a.chits.every(r=>r<=21));
    // Focus via keyboard to pan to the marker, then activate it without a
    // layout/camera change. Use actual map selection and existing hit areas.
    const chit=p.locator("circle[data-chit]").first();
    await chit.focus();const before=await measure();await chit.press("Enter");
    assert.equal(await p.locator(".chit-note").count(),1);
    const after=await measure();assert.equal(after.view,before.view);assert.equal(after.scale,before.scale);
    if(width<700){
      const scales=await p.evaluate(()=>{
        const map=document.querySelector("#map"); map.setPointerCapture=()=>{};
        const touch=(type,id,x)=>map.dispatchEvent(new PointerEvent("pointer"+type,{pointerId:id,isPrimary:id===1,pointerType:"touch",clientX:x,clientY:200,bubbles:true,button:0}));
        const gesture=end=>{touch("down",1,90);touch("down",2,200);touch("move",2,end);touch("up",1,90);touch("up",2,end);return map.getScreenCTM().a;};
        return [gesture(150),gesture(250)];
      });
      assert.ok(Math.abs(scales[0]-.4)<.002&&Math.abs(scales[1]-1)<.002,JSON.stringify(scales));
    }
    assert.deepEqual(errors,[]);
    console.log(engine.name(),id,width,"gap, chit dimensions, camera stability passed");
   }
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
