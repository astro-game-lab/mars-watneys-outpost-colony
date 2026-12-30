// Owner acceptance regressions: use deterministic, real projected games,
// then exercise the packaged browser controls with normal taps/clicks.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,existsSync,mkdirSync} from "node:fs";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {createIsolatedV4,step,project} from "../src/rules/engine.js";
import {installSpatial} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {v4Scenarios} from "../src/v4-profiles.js";
import {chooseBot} from "../src/bot.js";
import {decision,advance,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const cache=process.env.OWNER_SNAPSHOTS;
const snapshots=cache&&existsSync(cache)?JSON.parse(readFileSync(cache,"utf8")):{};
const spec=v4Scenarios.find(p=>p.id==="deep-frontier");
const wanted=["rover","deploy","pod1","pod2","pod-choice"];
for(let seed=303;seed<326&&!wanted.every(k=>snapshots[k]);seed++){
 const source=seeded(seed),rng=seeded(72);
 let s=createIsolatedV4({gameType:spec.gameType,scenarioId:spec.id,seats:seed%2?4:3,mode:"variable",rulesetVersion:1,mapRevision:spec.mapRevision},source),memory=emptyTurn();
 while(s.phase!=="finished"&&s.revision<12000&&!wanted.every(k=>snapshots[k])){
  const actor=decision(s),view=project(s,actor),save=k=>{if(!snapshots[k])snapshots[k]={view,actor};};
  if(view.phase==="action"){
   if(Object.values(view.rovers).includes(actor)&&view.actions.some(a=>a.type==="moveRover"))save("rover");
   if(view.actions.filter(a=>a.type==="deploy").length>=2)save("deploy");
   if(view.supplyPods.secured[actor]>0&&view.players[actor].basic>0)save("pod"+view.supplyPods.secured[actor]);
  }
  if(view.phase==="effect"&&view.effect.kind==="pod-choice")save("pod-choice");
  const a=(view.effect?.kind==="pod-choice"&&view.actions.find(a=>a.type==="effectChoose"&&a.target==="secure"))||chooseBot(view,actor,"Hard",memory,()=>rng(100000)/100000);
  s=step(s,{version:4,id:"owner"+s.revision,actor,revision:s.revision,action:a},source);memory=advance(memory,a);
 }
 console.log("Saved from game",seed,Object.keys(snapshots));
}
if(cache)writeFileSync(cache,JSON.stringify(snapshots));
for(const k of wanted)assert.ok(snapshots[k],k);
// Counts three/four are controlled presentation-only fixtures, derived
// from the observed two-card view; canonical pod inventory, protection and
// third/fourth VP grants are independently verified by dominion-pods.test.js.
for(const n of [3,4]){
 const fixture=structuredClone(snapshots.pod2);
 fixture.view.supplyPods.secured[fixture.actor]=n;snapshots["pod"+n]=fixture;
}
if(process.env.SNAPSHOT_ONLY)process.exit(0);
const fixture=`
window.installOwnerSnapshot=(view,actor)=>{
 clearTimeout(timer);clear();difficulty="";seat=actor;s=view;locked=false;botFailure="";
 crew=s.players.map((p,i)=>({name:"Player "+(i+1),color:colors[i],bot:false}));
 controller={remote:false,paused:false,view:()=>s,submit:cmd=>{window.receipt=cmd.action;throw Error("Receipt intercepted");}};
 previousMap="";reportedRaid=s.raid?.arrivals??0;previousSites=s.buildings;
 guides();render();crop(true);clearTimeout(timer);window.receipt=null;
};`;
const worker=await runtime(false),failures=[];
const attempt=async (label,fn)=>{try{await fn();console.log("PASS",label)}catch(e){failures.push(label+": "+e.message);console.log("FAIL",label,e.message)}};
try{
 for(const engine of [chromium,webkit].filter(e=>!process.argv[2]||e.name()===process.argv[2])){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   for(const width of (process.env.OWNER_WIDTHS?.split(",").map(Number)??[1920,390,320])){
    const page=await browser.newPage({viewport:{width,height:width>700?953:730},hasTouch:width<700});
    try{
     page.setDefaultTimeout(20000);
     const errors=[];page.on("pageerror",e=>errors.push(e.message));
     await page.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+fixture}));
     await page.goto((await worker.ready).origin);await page.click("#solo");await page.click("#home .primary");await page.waitForSelector("#map .terrain");
     const install=k=>page.evaluate(({view,actor})=>window.installOwnerSnapshot(view,actor),snapshots[k]);
     const select=async el=>{
      await el.focus();
      // A far-rim element may remain partially off-screen on a phone.
      // Exercise real native taps when the visible point hits the target;
      // the existing keyboard selection is the fallback for off-screen targets.
      if(width<700){
        const point=await el.evaluate(e=>{const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return document.elementFromPoint(x,y)===e?{x,y}:null;});
        // Use the browser's native touchscreen input without waiting for
        // two animation frames in software-rendered WebKit under QA load.
        if(point)await page.touchscreen.tap(point.x,point.y);else await el.press("Enter");
      }else await el.click();
     };
     const mapTarget=id=>page.locator('[data-id="'+id+'"]').first();
     const panel=()=>page.evaluate(()=>{const m=document.querySelector("#map"),a=document.querySelector("#info"),r=a.getBoundingClientRect();return {h:r.height,scroll:a.scrollHeight,client:a.clientHeight,view:m.getAttribute("viewBox"),map:m.getBoundingClientRect().y,header:document.querySelector("header").getBoundingClientRect().bottom};});
     const capture=async name=>{if(process.env.CAPTURE&&(width===1920||["guardian","pods4"].includes(name))){mkdirSync(process.env.CAPTURE,{recursive:true});await page.screenshot({path:process.env.CAPTURE+"/"+engine.name()+"-"+width+"-"+name+".png"});}};
     await attempt(engine.name()+" "+width+" Rover panel",async()=>{
      await install("rover");
      const {view}=snapshots.rover,action=view.actions.find(a=>a.type==="moveRover");
      await select(mapTarget(action.from));
      const a=await panel(); console.log("ROVER",a.h,a.scroll,a.client);
      await capture("rover");
      assert.ok(a.h<=65,"Rover contextual panel height "+a.h);assert.ok(a.scroll<=a.client+1,"Rover panel scrolls");
      await page.getByRole("button",{name:"Move Rover",exact:true}).click();
      await select(mapTarget(action.edge));assert.deepEqual(await page.evaluate(()=>window.receipt),action);
     });
     await attempt(engine.name()+" "+width+" Supply Pod explanation no extra strip",async()=>{
      await install("rover");
      const c=page.locator('[data-chit="supply-pod"]').first();await c.focus();const before=await panel();
      await c.press("Enter");const after=await panel();
      console.log("CHIT",before,after);await capture("chit");
      assert.equal(await page.locator(".chit-note").count(),1);
      assert.equal(after.h,before.h,"Unexpected info dock height");assert.equal(after.map,before.map,"Map shifted");
      assert.equal(after.view,before.view,"Camera changed");
      const note=await page.locator(".chit-note").boundingBox();assert.ok(Math.abs(note.y-(after.header+after.h))<=2);
      const another=page.locator('[data-chit="supply-pod"]').nth(1);await another.focus();const switching=await panel();await another.press("Enter");
      assert.equal(await page.locator(".chit-note").count(),1);assert.equal((await panel()).h,switching.h);assert.equal((await panel()).view,switching.view);
      await page.keyboard.press("Escape");assert.equal(await page.locator(".chit-note").count(),0);
     });
     await attempt(engine.name()+" "+width+" Guardian selection and confirm",async()=>{
      await install("deploy");
      const [a,b]=snapshots.deploy.view.actions.filter(a=>a.type==="deploy");
      await select(mapTarget(a.vertex));assert.equal(await mapTarget(a.vertex).evaluate(e=>e.classList.contains("selected")),true);
      assert.equal(await page.locator("#map .build-site").count(),1);
      await select(mapTarget(b.vertex));await capture("guardian");
      assert.equal(await mapTarget(a.vertex).evaluate(e=>e.classList.contains("selected")),false);
      assert.equal(await mapTarget(b.vertex).evaluate(e=>e.classList.contains("selected")),true);
      assert.equal(await page.locator("#map .build-site").count(),1);
      assert.equal(await page.evaluate(()=>window.receipt),null);
      await page.locator("#info").getByRole("button",{name:"Deploy Guardian",exact:true}).click();
      assert.deepEqual(await page.evaluate(()=>window.receipt),b);
     });
     await attempt(engine.name()+" "+width+" Secured Pod cards one–four",async()=>{
      for(let n=1;n<=4;n++){
       await install("pod"+n);
       const facts=await page.evaluate(()=>{
        const r=document.querySelector("#hand .resource:not(.empty) .face"),p=document.querySelector(".secured-pods");
        const faces=[...p?.querySelectorAll(".face")??[]],rect=e=>e.getBoundingClientRect(),b=r&&rect(r);
        return {n:faces.length,button:!!p?.querySelector("button"),tab:p?.hasAttribute("tabindex"),after:!!p&&[...document.querySelectorAll("#hand .resource")].every(e=>!!(e.compareDocumentPosition(p)&Node.DOCUMENT_POSITION_FOLLOWING)),sizes:faces.map(e=>[Math.abs(rect(e).width-b.width),Math.abs(rect(e).height-b.height)]),offsets:faces.map(e=>rect(e).left),text:p?.textContent.trim(),opaque:faces.every(e=>getComputedStyle(e).backgroundImage.includes("gradient"))};
       });
       console.log("PODS",n,facts);await capture("pods"+n);
       assert.equal(facts.n,n);assert.equal(facts.button,false);assert.equal(facts.tab,false);assert.equal(facts.after,true);assert.equal(facts.text,"");assert.equal(facts.opaque,true);assert.ok(facts.sizes.every(a=>a.every(d=>d<=.5)));assert.ok(facts.offsets.every((x,i,a)=>!i||x>a[i-1]));
      }
     });
     await attempt(engine.name()+" "+width+" Open/secure real choice",async()=>{
      await install("pod-choice");
      assert.ok(await page.getByRole("button",{name:"Open",exact:true}).isVisible());
      await page.getByRole("button",{name:"Secure",exact:true}).click();
      assert.ok(await page.evaluate(()=>window.receipt?.target==="secure"));
     });
     assert.deepEqual(errors,[]);
    }finally{await page.close();}
   }
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
assert.deepEqual(failures,[]);
console.log("OWNER_RC2_GATE_PASS");
