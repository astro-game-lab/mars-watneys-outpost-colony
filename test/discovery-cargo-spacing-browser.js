// Real local MP player UI, real legal cargo transfers and measured SVG rim
// spacing. Mixed cargo is a valid already-loaded Prototype/Crew fixture.
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {service,source} from "./service.js";
import {createIsolatedV6,step,legal} from "../src/rules/engine.js";
import {cargoToken} from "../src/rules/discovery/movement.js";
import {seeded} from "./scenario.js";
const cfg={gameType:"discovery",scenarioId:"grand-discovery",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027};
function prepared(mixed){
 let s=createIsolatedV6(cfg,seeded(2)),draw=seeded(202);
 const apply=a=>{assert.ok(a);s=step(s,{version:6,actor:s.active,revision:s.revision,id:"cargo-spacing-"+s.revision,action:a},draw);};
 for(let i=0;s.phase!=="roll"&&i<100;i++)apply(legal(s,s.active)[0]);
 assert.equal(s.phase,"roll");assert.equal(s.active,0);
 s.phase="action";for(const k of ["P","M","O","F","W"]){s.players[0].hand[k]+=5;s.bank[k]-=5;}
 for(const type of ["buildCrew","buildCrew","buildDiscoveryRover"])apply(legal(s,0).find(a=>a.type===type));
 const rover=Object.values(s.discovery.rovers).find(r=>r.owner===0&&!r.cargo.length);
 const dep=Object.values(s.discovery.depots).find(d=>d.owner===0&&d.cargo.length===2);
 assert.ok(rover&&dep);
 // For mixed cargo rendering, stage an already earned Prototype in the
 // own Depot (separate physical token, correct one-slot cargo capacity).
 if(mixed){dep.cargo.pop();dep.cargo.push(cargoToken(s.discovery,"prototype"));s.discovery.prototypeSupply--;}
 apply({type:"end"});apply(legal(s,0).find(a=>a.type==="discoverySelectRover"&&a.rover===rover.id));
 s.log=[];return {state:s,rover:rover.id};
}
const engine=process.argv[2]==="webkit"?webkit:chromium;
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
const old="state: create(assignSeats(room.config))";assert.ok(source.includes(old));
try{
 for(const mixed of [false,true]){
  const {state,rover}=prepared(mixed),script=source.replace(old,"state: structuredClone("+JSON.stringify(state)+")");
  const srv=await service(script);
  try{
   for(const width of [1600,320]){
    const p=await browser.newPage({viewport:{width,height:width===320?568:900},hasTouch:width===320});const errors=[];p.on("pageerror",e=>errors.push(e.message));
    try{
     await p.goto(srv.origin);await p.getByRole("button",{name:"Start multiplayer game"}).click();await p.selectOption("#gameType","discovery");await p.selectOption("#scenario","grand-discovery");await p.selectOption("#robots","2");await p.getByRole("button",{name:"Start game",exact:true}).click();await p.getByRole("button",{name:"Begin play",exact:true}).click();await p.locator("#map .terrain").first().waitFor();
     const group=p.locator("#info .discovery-action-group").filter({has:p.locator(".discovery-action-label",{hasText:/^Cargo/})}),holder=group.locator(".discovery-holder").first();
     await group.waitFor();assert.equal(await holder.locator("svg.discovery-panel-chit").count(),1);
     async function transfer(kind){const button=group.getByRole("button",{name:"Transfer "+kind+" to Rover",exact:true}).first();const response=p.waitForResponse(r=>r.url().endsWith("/api/v1/command")&&r.status()===200);await button.click();const out=await (await response).json();assert.equal(out.view.discovery.rovers[rover].cargo.at(-1).kind,kind.toLowerCase());await holder.locator("svg.discovery-panel-chit").nth(out.view.discovery.rovers[rover].cargo.length).waitFor();}
     await transfer("Crew");await transfer(mixed?"Prototype":"Crew");
     const measure=()=>holder.evaluate(e=>{const svg=[...e.querySelectorAll("svg.discovery-panel-chit")],rim=svg.map(s=>{const c=s.querySelector("circle"),r=s.getBoundingClientRect(),scale=r.width/s.viewBox.baseVal.width,pad=(s.viewBox.baseVal.width/2-Number(c.getAttribute("r"))-Number(c.getAttribute("stroke-width"))/2)*scale;return {left:r.left+pad,right:r.right-pad,width:r.width,button:s.closest("button")?.getBoundingClientRect().width??null};});return {rim,gaps:rim.slice(1).map((r,i)=>r.left-rim[i].right)};});
     const current=await measure();const baseline=await p.addStyleTag({content:'body[data-discovery] #info .discovery-holder > button.discovery-card-action {width:44px}'});const oldGap=await measure();await baseline.evaluate(e=>e.remove());
     const gaps=current.gaps;assert.equal(gaps.length,2);assert.ok(gaps.every(x=>x>=4.8&&x<=6.5)&&Math.abs(gaps[0]-gaps[1])<=0.4,JSON.stringify(current));assert.ok(oldGap.gaps[1]-gaps[1]>=18,JSON.stringify({oldGap,current}));assert.ok(current.rim.slice(1).every(r=>Math.abs(r.button-r.width)<.1),JSON.stringify(current));
     assert.equal(await holder.locator("button").count(),2);assert.deepEqual(errors,[]);
     if(process.env.SCREENSHOTS){await holder.scrollIntoViewIfNeeded();await holder.screenshot({path:`${process.env.SCREENSHOTS}/${engine.name()}-${width}-${mixed?'mixed':'crew'}-holder.png`});await p.screenshot({path:`${process.env.SCREENSHOTS}/${engine.name()}-${width}-${mixed?'mixed':'crew'}-screen.png`});}
     console.log(engine.name(),width,mixed?"Crew+Prototype":"two Crew",JSON.stringify({before:oldGap.gaps,after:gaps}),"actual legal transfer receipts PASS");
    }finally{await p.close();}
   }
  }finally{await srv.close();}
 }
}finally{await browser.close();}
