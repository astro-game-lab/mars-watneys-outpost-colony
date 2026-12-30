// Owner acceptance: real engine projections for the second retained Supply
// Pod's Trading Station and the immediate resource reward.
import assert from "node:assert/strict";
import {existsSync,readFileSync,writeFileSync,mkdirSync} from "node:fs";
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
const cache=process.env.RC3_SNAPSHOTS;
const snapshots=cache&&existsSync(cache)?JSON.parse(readFileSync(cache,"utf8")):{};
const names={P:"Power",M:"Materials",O:"Oxygen",F:"Food",W:"Water"};
for(const scenarioId of ["deep-frontier","salvage-fields"]){
 const target=scenarioId==="deep-frontier"?"edge":"resource";
 const spec=v4Scenarios.find(p=>p.id===scenarioId);
 for(let seed=303;seed<=325&&!snapshots[target];seed++){
  const source=seeded(seed),rng=seeded(72);
  let s=createIsolatedV4({gameType:spec.gameType,scenarioId,seats:seed%2?4:3,mode:"variable",rulesetVersion:1,mapRevision:spec.mapRevision},source),memory=emptyTurn();
  while(s.phase!=="finished"&&s.revision<12000&&!snapshots[target]){
   const actor=decision(s),view=project(s,actor);
   if(view.phase==="effect"&&view.effect.kind===target){
    const actions=view.actions.filter(a=>a.type==="effectChoose");
    if(target==="resource"&&actions.length>=2||target==="edge"&&new Set(actions.map(a=>a.target.split("|")[1])).size>=2&&actions.length>=6)
     snapshots[target]={view,actor};
   }
   const a=(view.effect?.kind==="pod-choice"&&view.actions.find(a=>a.type==="effectChoose"&&a.target==="secure"))||chooseBot(view,actor,"Hard",memory,()=>rng(100000)/100000);
   s=step(s,{version:4,id:"owner3"+s.revision,actor,revision:s.revision,action:a},source);memory=advance(memory,a);
  }
  console.log("Generated",scenarioId,seed,Object.keys(snapshots));
 }
}
assert.ok(snapshots.edge&&snapshots.resource,"Missing real scenario reward projections");
if(cache)writeFileSync(cache,JSON.stringify(snapshots));
if(process.env.SNAPSHOT_ONLY)process.exit(0);
const fixture=`
window.installRC3Snapshot=(view,actor)=>{
 clearTimeout(timer);clear();difficulty="";seat=actor;s=view;locked=false;botFailure="";
 crew=s.players.map((p,i)=>({name:"Player "+(i+1),color:colors[i],bot:false}));
 controller={remote:false,paused:false,view:()=>s,submit:cmd=>{window.receipt=cmd.action;throw Error("Receipt intercepted");}};
 previousMap="";reportedRaid=s.raid?.arrivals??0;previousSites=s.buildings;
 guides();render();crop(true);clearTimeout(timer);window.receipt=null;
};`;
const worker=await runtime(false),failures=[];
const attempt=async(label,fn)=>{try{await fn();console.log("PASS",label)}catch(e){console.log("FAIL",label,e.message);failures.push(label+": "+e.message)}};
try{
 for(const engine of [chromium,webkit].filter(e=>!process.argv[2]||e.name()===process.argv[2])){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   for(const width of (process.env.RC3_WIDTHS?.split(",").map(Number)??[1920,390,320])){
    const page=await browser.newPage({viewport:{width,height:width>700?953:730},hasTouch:width<700});
    try{
     page.setDefaultTimeout(20000);const errors=[];page.on("pageerror",e=>errors.push(e.message));
     await page.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+fixture}));
     await page.goto((await worker.ready).origin);await page.click("#solo");await page.click("#home .primary");await page.waitForSelector("#map .terrain");
     const install=key=>page.evaluate(({view,actor})=>window.installRC3Snapshot(view,actor),snapshots[key]);
     const panel=page.locator("#info"),card=key=>panel.getByRole("button",{name:names[key],exact:true});
     const mapTarget=id=>page.locator('[data-id="'+id+'"]').first();
     const receipt=()=>page.evaluate(()=>window.receipt);
     const clickCard=async el=>{
      await el.scrollIntoViewIfNeeded();
      if(width<700){const b=await el.boundingBox();await page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2)}else await el.click();
     };
     const verifyCards=async keys=>{
      assert.equal(await panel.locator("button.effect-card").count(),keys.length);
      assert.equal(await panel.locator("button.primary").count(),0);
      for(const key of keys){
       const el=card(key);assert.equal(await el.count(),1);assert.equal(await el.getAttribute("title"),names[key]);
       const facts=await el.evaluate(e=>{const a=getComputedStyle(e),face=e.querySelector(".face"),b=face.getBoundingClientRect(),c=getComputedStyle(face),r=e.getBoundingClientRect();return {bg:a.backgroundColor,border:a.borderTopWidth,shadow:a.boxShadow,card:[b.width,b.height],target:[r.width,r.height],face:c.backgroundImage,resource:face.closest(".stack").dataset.resource,loaded:face.querySelector("img").complete&&face.querySelector("img").naturalWidth>0};});
       assert.equal(facts.bg,"rgba(0, 0, 0, 0)");assert.equal(facts.border,"0px");assert.equal(facts.shadow,"none");
       assert.deepEqual(facts.card,[32,44]);assert.ok(facts.target.every(x=>x>=44));assert.ok(facts.face.includes("gradient"));assert.equal(facts.resource,key);assert.equal(facts.loaded,true);
      }
      const dimensions=await panel.evaluate(e=>({h:e.getBoundingClientRect().height,client:e.clientHeight,scroll:e.scrollHeight}));
      assert.ok(dimensions.h<=65&&dimensions.scroll<=dimensions.client+1,JSON.stringify(dimensions));
     };
     const capture=async key=>{if(process.env.CAPTURE){mkdirSync(process.env.CAPTURE,{recursive:true});await page.screenshot({path:process.env.CAPTURE+"/"+engine.name()+"-"+width+"-"+key+".png"})}};
     await attempt(engine.name()+" "+width+" station location and resource",async()=>{
      await install("edge");
      const actions=snapshots.edge.view.actions.filter(a=>a.type==="effectChoose"),edges=[...new Set(actions.map(a=>a.target.split("|")[1]))];
      assert.equal(await panel.innerText(),"Choose a location and resource for a trading station");
      assert.equal(await panel.locator("button.effect-card").count(),0);
      assert.equal(await receipt(),null);
      // Keyboard board selection ensures even an off-screen legal edge is
      // reachable; the resource action itself uses native click/touch.
      await mapTarget(edges[0]).press("Enter");assert.equal(await receipt(),null);
      await mapTarget(edges[1]).press("Enter");assert.equal(await receipt(),null);
      assert.equal(await mapTarget(edges[1]).evaluate(e=>e.classList.contains("selected")),true);
      assert.equal(await mapTarget(edges[0]).evaluate(e=>e.classList.contains("selected")),false);
      const options=actions.filter(a=>a.target.split("|")[1]===edges[1]);
      await verifyCards(options.map(a=>a.target.split("|")[0]));await capture("station");
      const action=options.at(-1);await clickCard(card(action.target.split("|")[0]));assert.deepEqual(await receipt(),action);
     });
     await attempt(engine.name()+" "+width+" resource reward",async()=>{
      await install("resource");const actions=snapshots.resource.view.actions.filter(a=>a.type==="effectChoose");
      assert.equal(await panel.locator(".effect-prompt").count(),1);
      assert.equal(await panel.locator(".effect-prompt").textContent(),"Scenario reward · Choose a resource");
      await verifyCards(actions.map(a=>a.target));await capture("resource");
      const first=actions[0];await card(first.target).focus();assert.ok(await card(first.target).evaluate(e=>document.activeElement===e));await page.keyboard.press("Enter");assert.deepEqual(await receipt(),first);
      await install("resource");const last=actions.at(-1);await clickCard(card(last.target));assert.deepEqual(await receipt(),last);
     });
     assert.deepEqual(errors,[]);
    }finally{await page.close();}
   }
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
assert.deepEqual(failures,[]);
console.log("OWNER_RC3_GATE_PASS");
