// Private countdown rendering/placement and the unchanged-revision tab switch.
// Display cases use the real, packaged renderer and public engine projections;
// lifecycle cases use the actual solo and multiplayer adapter/entry points.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {chromium,webkit} from "playwright";
import {service,source} from "./service.js";
import {create,assignSeats,project,createIsolatedV5,legal,step} from "../src/rules/engine.js";
const engine=process.argv.includes("webkit")?webkit:chromium;
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH,headless:true});
const errors=[];
const config={seats:3,mode:"variable",fair:true};
function stage(s){
  s.active=0;s.phase="action";
  for(const [id,k] of [[0,"M"],[1,"O"],[2,"O"]]){s.players[id].hand[k]+=3;s.bank[k]-=3;}
  return s;
}
const fixtureState=()=>stage(create(assignSeats(config)));
// These fixtures validate visible positioning and local text paint, not server
// timer semantics; the Worker-level tests exercise authoritative due actions.
const injection=`
window.clockUI=(view,actor,clock)=>{
  clearTimeout(timer);clear();difficulty="";seat=actor;s=view;locked=false;botFailure="";
  crew=s.players.map((p,i)=>({name:"Player "+(i+1),color:colors[i],bot:false}));
  controller={remote:true,seat:actor,paused:false,view:()=>s,get clock(){return window.clockFixture;}};
  window.clockFixture=clock;previousMap="";guides();render();crop(true);
};
window.clockPaint=clock=>{window.clockFixture=clock;paintTurnClock();};
`;
const staged=source.replace("state: create(assignSeats(room.config))","state: stage(create(assignSeats(room.config)))") + `\n${stage.toString()}\n`;
const srv=await service(staged);
async function page(width=1280){const c=await browser.newContext({viewport:{width,height:800}});const p=await c.newPage();p.setDefaultTimeout(20000);p.on("pageerror",e=>errors.push(e.message));return p;}
async function solo(p){await p.goto(srv.origin);await p.locator("#solo").click();await p.selectOption("#gameType","base");await p.locator("#home .primary").click();await p.waitForSelector("#map .terrain");}
async function position(p,id,kind,width){
 await p.setViewportSize({width,height:width===320?568:800});
 const clock=p.locator(".turn-clock");await clock.waitFor();
 assert.equal(await clock.count(),1);assert.equal(await clock.getAttribute("data-kind"),kind);
 assert.equal(await clock.evaluate(e=>e.parentElement.id),id);
 const bounds=await clock.evaluate(e=>{const r=e.getBoundingClientRect(),parent=e.parentElement,other=[...parent.querySelectorAll('button:enabled')].filter(b=>getComputedStyle(b).display!=="none").map(b=>b.getBoundingClientRect());return {x:r.x,right:r.right,width:r.width,overlap:other.some(b=>r.x<b.right-1&&r.right>b.x+1&&r.y<b.bottom-1&&r.bottom>b.y+1),view:innerWidth};});
 assert.ok(bounds.x>=-1&&bounds.right<=bounds.view+1&&bounds.width>25&&!bounds.overlap,JSON.stringify(bounds));
}
async function noFlicker(p){
 await p.evaluate(()=>{
  const selectors=["#info","#panel","footer","#selector"];
  const nodes=selectors.flatMap(sel=>[...document.querySelector(sel).childNodes]).filter(n=>!n.classList?.contains("turn-clock"));
  const contents=selectors.map(sel=>{const copy=document.querySelector(sel).cloneNode(true);copy.querySelectorAll(".turn-clock").forEach(n=>n.remove());return copy.innerHTML;});
  window.flickerAudit={nodes,contents,selectors,events:0};
  document.addEventListener("visibilitychange",()=>window.flickerAudit.events++);
 });
 const other=await p.context().newPage();await other.goto("about:blank");await other.bringToFront();await new Promise(r=>setTimeout(r,700));await p.bringToFront();await other.close();
 // Some headless engines don't expose tab visibility. Exercise the same
 // lifecycle event path deterministically if the real switch is unavailable.
 const events=await p.evaluate(()=>window.flickerAudit.events);
 if(!events)await p.evaluate(()=>{
  Object.defineProperty(document,"hidden",{configurable:true,value:true});document.dispatchEvent(new Event("visibilitychange"));
  Object.defineProperty(document,"hidden",{configurable:true,value:false});document.dispatchEvent(new Event("visibilitychange"));delete document.hidden;
 });
 await p.waitForTimeout(2300); // at least one ordinary multiplayer polling interval
 const verdict=await p.evaluate(()=>{
  const a=window.flickerAudit;
  return {connected:a.nodes.every(n=>n.isConnected),unchanged:a.selectors.every((sel,i)=>{const copy=document.querySelector(sel).cloneNode(true);copy.querySelectorAll(".turn-clock").forEach(n=>n.remove());return copy.innerHTML===a.contents[i];}),events:a.events};
 });
 assert.equal(verdict.connected,true,JSON.stringify(verdict));assert.equal(verdict.unchanged,true,JSON.stringify(verdict));
 console.log(engine.name(),"unchanged-revision tab switch retained actual panel/selection nodes",events?"real visibility events":"synthetic browser lifecycle events");
}
try{
 const p=await page();
 try{
  await p.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+injection}));
  await solo(p);
  const state=fixtureState();const update=(s,actor,kind,remaining,frozen=false)=>p.evaluate(({view,actor,clock})=>window.clockUI(view,actor,clock),{view:project(s,actor),actor,clock:kind?{kind,remaining,frozen}:null});
  const open=structuredClone(state);open.phase="roll";
  await update(open,0,"roll",10000);
  await position(p,"actions","roll",1280);await position(p,"actions","roll",320);
  assert.equal(await p.locator(".turn-clock").textContent(),"0:10");
  await p.evaluate(()=>{window.clockNode=document.querySelector(".turn-clock");window.actionNode=document.querySelector("#actions button.throw");window.clockPaint({kind:"roll",remaining:5001});});
  assert.equal(await p.locator(".turn-clock").textContent(),"0:06");assert.equal(await p.locator(".turn-clock").evaluate(e=>getComputedStyle(e).color),"rgb(255, 255, 255)");
  await p.evaluate(()=>window.clockPaint({kind:"roll",remaining:5000}));
  assert.equal(await p.locator(".turn-clock").textContent(),"0:05");assert.equal(await p.locator(".turn-clock").evaluate(e=>getComputedStyle(e).color),"rgb(255, 101, 101)");
  assert.equal(await p.evaluate(()=>window.clockNode===document.querySelector(".turn-clock")&&window.actionNode===document.querySelector("#actions button.throw")),true);
  await p.evaluate(()=>window.clockPaint({kind:"roll",remaining:0}));assert.equal(await p.locator(".turn-clock").textContent(),"0:00");
  await update(state,0,"main",300000);
  await position(p,"actions","main",320);await position(p,"actions","main",1280);assert.equal(await p.locator(".turn-clock").textContent(),"5:00");
  const trade=structuredClone(state);trade.phase="trade";trade.offer={give:{M:1},want:{O:1},responses:{}};
  await update(trade,1,"trade",30000);await position(p,"panel","trade",1280);await position(p,"panel","trade",320);assert.equal(await p.locator(".turn-clock").textContent(),"0:30");
  await update(trade,0,"main",120000);await position(p,"actions","main",320);
  const discard=structuredClone(state);discard.phase="discard";discard.owed={1:2};
  await update(discard,1,"mandatory",30000);await position(p,"panel","mandatory",320);await position(p,"panel","mandatory",1280);
  await update(discard,0,"main",120000,true);await position(p,"actions","main",320);assert.match(await p.locator(".turn-clock").getAttribute("title"),/paused/);
  // Actual Carrier out-of-turn bid has its Pass action at the top. After
  // bids, the majority owner's forced map-placement clock uses the footer.
  let carrier=createIsolatedV5({gameType:"prosperity",scenarioId:"trade-routes",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2026},n=>Math.min(1,n-1));
  carrier.active=0;carrier.phase="action";carrier.turn=1;carrier.scenario.carriers.collected=true;
  for(const player of carrier.players){player.hand.O+=3;carrier.bank.O-=3;}
  const send=(actor,action)=>{carrier=step(carrier,{version:5,id:"ui-clock-"+carrier.revision,actor,revision:carrier.revision,action},()=>0);};
  send(0,{type:"end"});send(0,legal(carrier,0).find(a=>!a.oxygen&&!a.food));
  await update(carrier,1,"mandatory",30000);await position(p,"info","mandatory",1280);await position(p,"info","mandatory",320);
  send(1,legal(carrier,1).find(a=>a.oxygen===3&&!a.food));send(2,legal(carrier,2).find(a=>!a.oxygen&&!a.food));
  assert.equal(legal(carrier,1)[0].type,"carrierPlace");
  await update(carrier,1,"mandatory",30000);await position(p,"actions","mandatory",1280);await position(p,"actions","mandatory",320);
  await update(state,1,null,0);assert.equal(await p.locator(".turn-clock").count(),0);
  console.log(engine.name(),"private m:ss clocks, urgency threshold, zero, frozen active, roll, trade and mandatory panel placement; no redraw on tick PASS");
 }finally{await p.close();}
 const one=await page();try{await solo(one);assert.equal(await one.locator(".turn-clock").count(),0);await noFlicker(one);assert.equal(await one.locator(".turn-clock").count(),0);}finally{await one.close();}
 // Actual server's timer projection and ordinary polling: no intercepted API.
 const live=await page(320);try{
  await live.goto(srv.origin);await live.getByRole("button",{name:"Start multiplayer game"}).click();await live.selectOption("#robots","2");await live.selectOption("#visibility","Public");await live.getByRole("button",{name:"Start game",exact:true}).click();await live.getByRole("button",{name:"Begin play",exact:true}).click();await live.waitForSelector("#map .terrain");
  await live.locator('.turn-clock[data-kind="main"]').waitFor();
  await live.locator("footer .trade").click();await live.getByRole("button",{name:/^Materials \d+$/}).click();
  await live.getByRole("button",{name:/Remove Materials.*selected/}).waitFor();
  const clockText=()=>live.locator('.turn-clock[data-kind="main"]').textContent();
  const before=await clockText();let polls=0;live.on("request",r=>{if(r.url().endsWith("/poll"))polls++;});
  await noFlicker(live);
  assert.equal(await live.locator('.turn-clock[data-kind="main"]').count(),1);
  assert.notEqual(await clockText(),before,"live countdown must move without replacing controls");
  assert.ok(polls>=1&&polls<=4,"only ordinary polling plus visibility wake: "+polls);
  const observer=await page(320);try{
    await observer.goto(srv.origin);await observer.getByRole("button",{name:"Watch multiplayer game"}).click();
    await observer.locator('input[name="game"]').first().check();
    await observer.getByRole("button",{name:"Watch game",exact:true}).click();await observer.waitForSelector("body[data-spectator] #map .terrain");
    assert.equal(await observer.locator(".turn-clock").count(),0);assert.equal(await observer.locator("footer").isVisible(),false);
  }finally{await observer.close();}

  console.log(engine.name(),"real multiplayer private main clock and selected trade retained over unchanged-revision polling PASS");
 }finally{await live.close();}
 assert.deepEqual(errors,[]);
}finally{await browser.close();await srv.close();}
