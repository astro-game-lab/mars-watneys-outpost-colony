// Real independent browser players through lobby, public/private game join,
// placement and live authoritative commands; accelerated isolated server bots.
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {source} from "./service.js";
import {decision} from "../src/schedule.js";
import {discoveryScenarios} from "../src/discovery-profiles.js";
const engine=process.argv[2]==="webkit"?webkit:chromium;
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
const fast=source.replace("const limit = (key, max) => {","const limit = (key, max) => { return false;").replace("now + botDelay(next.phase)","now + 100");
assert.notEqual(fast,source);
const mf=await runtime(false,0,fast),origin=(await mf.ready).origin;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,label)=>{for(let i=0;i<450;i++){if(await fn())return;await sleep(100);}throw Error(label);};
const click=async(p,name)=>{
 const b=p.getByRole("button",{name,exact:true});await b.waitFor({state:"visible"});
 await until(()=>b.isEnabled(),"enabled "+name);await b.press("Enter");
};
try{
 let tested=0;
 for(const [index,spec] of discoveryScenarios.entries()){
  if(process.env.PROFILE&&process.env.PROFILE!==spec.id)continue;
  const seats=engine===chromium?3:6,invite=index%2===0,pages=[],views=[],errors=[],receipts=[];
  try{
   for(let i=0;i<2;i++){
    const p=await browser.newPage({hasTouch:true,viewport:i?{width:1440,height:900}:{width:390,height:800}});
    pages.push(p);p.setDefaultTimeout(60000);p.on("pageerror",e=>errors.push(e.message));
    p.on("response",async r=>{
      if(!/\/(command|poll)$/.test(r.url()))return;
      const x=await r.json().catch(()=>null);if(r.url().endsWith("/command"))receipts.push({seat:i,status:r.status(),revision:x?.revision,error:x?.error});if(!x?.view)return;
      const v=x.view;
      if(v.version!==6||x.seat!==i||v.discovery?.privateFog||v.discovery?.mintNumbers||v.layout||v.log||v.initial||v.scenario||
        v.players.some(p=>p.id!==i&&(p.hand||p.cards))||v.progress?.some((p,j)=>j!==i&&p.hand))errors.push("private state");
      if(!views[i]||x.revision>=views[i].revision)views[i]=x;
    });
    await p.goto(origin);await p.waitForFunction(()=>/^[A-Za-z]{1,9}[0-9]{3,5}$/.test(document.querySelector("#crew .guest")?.textContent??""));
   }
   const [host,peer]=pages;
   await click(host,"Start multiplayer game");await host.selectOption("#total",String(seats));await host.selectOption("#gameType","discovery");
   assert.equal(await host.locator("#scenario option").count(),7);await host.selectOption("#scenario",spec.id);
   await host.selectOption("#robots",String(seats-2));if(!invite)await host.selectOption("#visibility","Public");await click(host,"Start game");
   const name=new RegExp("Discovery · "+spec.name);await host.getByText(name).waitFor();
   if(invite){await host.fill("#invite",await peer.locator("#crew .guest").innerText());await click(host,"Invite");await peer.getByText(name).waitFor();await click(peer,"Accept");}
   else{await click(peer,"Join multiplayer game");await peer.locator(".game-row").filter({hasText:name}).locator("input").check();await click(peer,"Join game");}
   await click(peer,"Ready");await click(host,"Begin play");
   try{await Promise.all(pages.map(p=>p.waitForSelector("#map .terrain")));}
   catch(e){for(const [i,p] of pages.entries())console.error("seat",i,(await p.locator("body").innerText()).slice(0,1500));throw e;}
   await until(()=>views.length===2&&views.every(Boolean),"independent player views");
   let humanSetup=0,humanRolls=0,reconnected=false;
   const openingPhases=new Set(["start","initialDepot","initialHabitat","initialRoad","initialRover"]);
   const latest=()=>views.filter(Boolean).toSorted((a,b)=>b.revision-a.revision)[0];
   for(let i=0;i<80;i++){
    const v=latest().view,actor=decision(v);
    // In large games a fast primary bot may finish its turn before the
    // next browser poll. A human secondary legitimately enters action, not roll.
    if(humanSetup===8&&!openingPhases.has(v.phase))break;
    if(actor>=2){await until(()=>latest().revision>v.revision,"server bot step");continue;}
    await until(()=>views[actor]?.revision>=v.revision,"acting seat current");
    const p=pages[actor],current=views[actor].view;
    if(current.phase==="start"){await click(p,"Roll dice");humanRolls++;}
    else if(["initialDepot","initialHabitat","initialRoad","initialRover"].includes(current.phase)){
      if(!reconnected){
        reconnected=true;await p.context().setOffline(true);await sleep(500);
        const resumed=p.waitForResponse(r=>r.url().endsWith("/poll")&&r.ok(),{timeout:60000});
        await p.context().setOffline(false);await resumed;
      }
      await p.locator("#map [data-id].legal").first().press("Enter");humanSetup++;
    }else if(current.phase==="roll")break;
    else throw Error("Unexpected phase "+current.phase);
    try{await until(()=>latest().revision>current.revision,"authoritative command receipt");}
    catch(e){console.error({phase:current.phase,actor,revision:current.revision,receipts:receipts.slice(-5),errors,body:(await p.locator("body").innerText()).slice(0,900)});throw e;}
    console.log("accepted",current.phase,actor,current.revision);
   }
   assert.ok(humanRolls>=2&&humanSetup===8,"both human setup sequences completed");
   assert.ok(!openingPhases.has(latest().view.phase),"authoritative opening ended");
   const depots=Object.values(latest().view.discovery.depots);
   for(let id=0;id<seats;id++)assert.ok(depots.some(d=>d.owner===id),"every seat completed initial Depot");
   assert.deepEqual(errors,[]);
   console.log(engine.name(),spec.id,seats,invite?"private invite":"public join","independent browser setup and reconnect passed",latest().revision,humanRolls,humanSetup);
   tested++;
  }finally{for(const p of pages)await p.close();}
 }
 console.log(engine.name(),tested,"independent browser multiplayer configs");
}finally{await browser.close();await mf.dispose();}
