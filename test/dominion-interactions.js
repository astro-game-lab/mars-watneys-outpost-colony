// Use actual recorded engine states (not synthetic hand-edited game states)
// to exercise mandatory choices and special markers in the packaged UI.
import assert from "node:assert/strict";
import {readFileSync,mkdirSync,writeFileSync,existsSync} from "node:fs";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {createIsolatedV4,step,project} from "../src/rules/engine.js";
import {installSpatial,mapForV4} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {v4Scenarios} from "../src/v4-profiles.js";
import {chooseBot} from "../src/bot.js";
import {decision,advance,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const cached=process.env.SNAPSHOT_CACHE;
const discovered=cached&&existsSync(cached)?JSON.parse(readFileSync(cached,"utf8")):{};
if(!Object.keys(discovered).length)for(const seed of [303,403,503])for(const id of ["salvage-fields","deep-frontier","dwindling-reserves","water-lifeline","forbidden-zone","sentinel-outbreak","lost-expedition","beyond-the-outpost"]){
 const spec=v4Scenarios.find(p=>p.id===id),source=seeded(seed),random=seeded(72);
 let s=createIsolatedV4({gameType:spec.gameType,scenarioId:id,seats:3,mode:spec.small[0],rulesetVersion:1,mapRevision:spec.mapRevision},source),memory=emptyTurn();
 while(s.phase!=="finished"&&s.revision<12000){
  const actor=decision(s),view=project(s,actor);
  const a=chooseBot(view,actor,"Medium",memory,()=>random(100000)/100000);
  const key=view.phase==="effect"?view.effect.kind:
    a.type==="confront"?"confront":a.type==="takeResource"?"victim":a.type==="guardian"&&view.outbreak?"clearSentinel":
    a.type==="progressChoose"&&String(a.target).startsWith("road|")?"progressRoad":
    a.type==="progressChoose"&&String(a.target).startsWith("rover|")?"progressRover":null;
  if(key&&!discovered[key])discovered[key]={id,actor,view,action:a};
  if(view.pipeline&&Object.values(view.pipeline.sites).some(Boolean)&&!discovered.pipeline)discovered.pipeline={id,actor,view};
  if(view.encounters&&view.encounters.counts.some(Boolean)&&!discovered.encounter)discovered.encounter={id,actor,view};
  s=step(s,{version:4,id:"fixture"+s.revision,actor,revision:s.revision,action:a},source);memory=advance(memory,a);
 }
}
if(cached)writeFileSync(cached,JSON.stringify(discovered));
console.log("Actual snapshots:",Object.keys(discovered));
for(const k of ["pod-choice","track","resource","route","number-source","confront","victim","clearSentinel","pipeline","encounter"])assert.ok(discovered[k],k);
const fixture=`
window.installSnapshot=(view,actor)=>{
 clearTimeout(timer);clear();difficulty="";seat=actor;s=view;locked=false;botFailure="";
 crew=s.players.map((p,i)=>({name:"Player "+(i+1),color:colors[i],bot:false}));
 controller={remote:false,paused:false,view:()=>s,submit:cmd=>{window.receipt=cmd.action;throw Error("Receipt intercepted");}};
 previousMap="";reportedRaid=s.raid?.arrivals??0;previousSites=s.buildings;
 guides();render();crop(true);clearTimeout(timer);window.receipt=null;
};`;
const worker=await runtime(false);
try{
 const origin=(await worker.ready).origin;
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const page=await browser.newPage({viewport:{width:1280,height:800},hasTouch:true});
   const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)});
   await page.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+fixture}));
   await page.goto(origin);await page.click("#solo");await page.click("#home .primary");await page.waitForSelector("#map .terrain");
   const clickMap=async id=>page.locator('[data-id="'+id+'"]').first().press("Enter");
   const clickButton=async name=>page.getByRole("button",{name,exact:true}).first().click();
   for(const [key,{id,actor,view,action}] of Object.entries(discovered)){
    await page.evaluate(({view,actor})=>window.installSnapshot(view,actor),{view,actor});
    assert.equal(await page.locator("#map .terrain").count(),view.tiles.length);
    if(key==="pod-choice")await clickButton(action.target==="open"?"Open":"Secure");
    else if(key==="track")await clickButton(action.target[0].toUpperCase()+action.target.slice(1));
    else if(key==="resource")await clickButton(({P:"Power",M:"Materials",W:"Water",O:"Oxygen",F:"Food"})[action.target]);
    else if(["route","edge","progressRoad","progressRover"].includes(key)){
      const [kind,edge]=action.target.split("|");await clickMap(edge);
      if(!await page.evaluate(()=>window.receipt))await clickButton(({road:"Road",rover:"Rover",P:"Power",M:"Materials",W:"Water",O:"Oxygen",F:"Food"})[kind]??kind);
    }else if(key==="number-source"){assert.equal(await page.locator(".number-transfer").count(),1);await clickMap(action.target);assert.equal(await page.locator(".number-transfer").count(),2);await clickButton("Confirm");}
    else if(key==="confront"){await clickMap(action.vertex);await clickButton("Confront Sentinel");}
    else if(key==="victim")await clickButton("Take a resource from Player "+(action.victim+1));
    else if(key==="clearSentinel"){await clickButton("Mars Guardian");await clickButton("Play");await clickMap(action.tile);}
    else if(key==="progress-card")await clickButton(view.progress[actor].hand.find(c=>c.id===action.target).key);
    if(action)assert.deepEqual(await page.evaluate(()=>window.receipt),action,key);
    assert.deepEqual(errors,[]);
    if(process.env.CAPTURE){mkdirSync(process.env.CAPTURE,{recursive:true});await page.screenshot({path:process.env.CAPTURE+"/"+engine.name()+"-"+key+".png"});}
    console.log(engine.name(),id,key,"passed");
   }
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
