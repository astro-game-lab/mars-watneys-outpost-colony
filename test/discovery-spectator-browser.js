// Real packaged viewer, authoritative loopback Worker, genuine server bots.
// Only isolated test timing is accelerated (bot delays and rate checks).
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {service,source,command,chooseBot} from "./service.js";
import {discoveryScenarios} from "../src/discovery-profiles.js";
import {emptyTurn,advance} from "../src/schedule.js";
const engine=process.argv.includes("webkit")?webkit:chromium;
const unrestricted=source.replace("const limit = (key, max) => {","const limit = (key, max) => { return false;");
let fast=process.env.NORMAL_SPEED?unrestricted:unrestricted.replace("now + botDelay(next.phase)","now + 100");
// Optional controlled test-only entropy, never changing stock or gameplay.
// Seed 8431 plus fixed bot tie-break reproduces an early Open terrain reveal.
const testSeed=process.env.TEST_SEED===undefined?null:Number(process.env.TEST_SEED);
if(testSeed!==null){
  assert.ok(Number.isSafeInteger(testSeed)&&testSeed>=0&&testSeed<=0xffffffff);
  const seededSource=fast.replace("state: create(assignSeats(room.config))","state: create(assignSeats(room.config,null,det),det)").replace("step(record.state, command)","step(record.state, command,det)").replace("          record.memory,\n        );","          record.memory,()=>0.5,\n        );");
  assert.ok(seededSource.includes("assignSeats(room.config,null,det),det")&&seededSource.includes("step(record.state, command,det)")&&seededSource.includes("record.memory,()=>0.5"));
  fast="let ds="+testSeed+";function det(n){ds=(Math.imul(ds,1664525)+1013904223)>>>0;return Math.floor(ds/4294967296*n)}\n"+seededSource;
}
const hostRandom=testSeed===null?Math.random:()=>0.5;
assert.notEqual(fast,source);
const srv=await service(fast);
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH,headless:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const errors=[],records=[];
const revealNames={P:"Power",M:"Materials",O:"Oxygen",F:"Food",W:"Water",open:"Open terrain",B:"Barren ground",barren:"Barren ground","pirate-outpost":"Pirate Outpost",mint:"Mint","meteorite-field":"Meteorite Field","research-station":"Research Station","mission-control":"Mission Control"};
function audit(view){
  for(const k of ["initial","layout","seed","fog","log","rewardCards","scenario","progressStock","effects","mySamples"])assert.ok(!Object.hasOwn(view,k),k);
  assert.deepEqual(view.actions,[]);
  assert.ok(view.players.every(p=>!p.hand&&!p.cards&&!p.resources&&!p.commodities));
  assert.ok(!view.discovery.privateFog&&!view.discovery.mintNumbers);
  for(const s of Object.values(view.discovery.sites))if(s.kind==="pirate-outpost")assert.equal(s.number,undefined);
}
async function pinch(page){
  if(engine!==chromium)return;
  const c=await page.context().newCDPSession(page);
  const b=await page.locator("#map").boundingBox();
  const x=b.x+b.width*.5,y=b.y+b.height*.48;
  const before=(await page.locator("#map").getAttribute("viewBox")).split(" ").map(Number);
  const points=(d)=>[{x:x-d,y,id:11},{x:x+d,y,id:12}];
  try{
    await c.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:points(75)});
    await c.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:points(35)});
    await c.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    const after=(await page.locator("#map").getAttribute("viewBox")).split(" ").map(Number);
    assert.ok(after[2]>before[2]*2,"pinch should switch to mobile overview");
  }finally{await c.detach();}
}
try{
 const viewer=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 viewer.setDefaultTimeout(60000);
 await viewer.addInitScript(()=>{window.discoveredNotices=[];new MutationObserver(()=>{const text=document.querySelector("#notice")?.textContent??"";if(text.includes(" discovered "))window.discoveredNotices.push(text);}).observe(document,{childList:true,characterData:true,subtree:true});});
 viewer.on("pageerror",e=>{errors.push(e.message);console.error(e.stack);});
 let frames=[],liveView;
 // Capture the same browser WebSocket message events as the application.
 // WPE's Playwright inspector may omit websocket frames during bursts.
 await viewer.addInitScript(()=>{
   window.qaFrames=[];
   const Socket=window.WebSocket;
   window.WebSocket=class extends Socket{
     constructor(url,...args){super(url,...args);
       if(String(url).includes("/api/spectator/v1/stream"))
         this.addEventListener("message",e=>window.qaFrames.push(JSON.parse(e.data)));
     }
   };
 });
 async function collect(){
   const batch=await viewer.evaluate(()=>window.qaFrames.splice(0));
   for(const frame of batch){frames.push(frame);if(frame.snapshot?.view){
     if(frame.baseSeq!==undefined&&!liveView)continue;
     liveView=frame.baseSeq!==undefined?{...liveView,...frame.snapshot.view}:frame.snapshot.view;
     for(const k of frame.removed??[])delete liveView[k];
   }}
 }

 async function enter(id){
  frames=[];liveView=undefined;
  await viewer.goto(srv.origin,{waitUntil:"domcontentloaded"});
  await viewer.getByRole("button",{name:"Watch multiplayer game"}).click();
  await viewer.locator(`input[value="${id}"]`).check();
  await viewer.getByRole("button",{name:"Watch game",exact:true}).click();
  await viewer.waitForSelector("body[data-spectator][data-discovery] #map .terrain");
  await collect();assert.ok(liveView);audit(liveView);
 }
 async function leave(){
  await viewer.locator("#menu").click();
  await viewer.getByRole("button",{name:"Leave game",exact:true}).click();
  await viewer.getByRole("button",{name:"Leave game",exact:true}).click();
  await viewer.getByRole("button",{name:"Watch multiplayer game"}).waitFor();
 }
 let index=-1;
 for(const spec of discoveryScenarios)for(const seats of spec.seats){
  ++index;if(index<Number(process.env.START??0))continue;
  if(process.env.PROFILE&&process.env.PROFILE!==spec.id+":"+seats)continue;
  const host=srv.guest();await host("home");
  const {room:{id}}=await host("create",{gameType:"discovery",scenarioId:spec.id,seats,mode:"variable",rulesetVersion:1,mapRevision:2027,bots:Array(seats-1).fill("Easy"),private:false,fair:true});
  await host("start",{id});let x=await host("poll",{id});
  assert.equal(x.view.version,6);
  const phone=seats%2===1;
  await viewer.setViewportSize({width:phone?390:1920,height:phone?844:1080});
  // Full live stream interaction in NH3 (unless OPENINGS_ONLY), then
  // actual authoritative bot openings followed by normal viewer admission
  // for the remaining matrix. This avoids flooding local WPE with redraws
  // while establishing every map/count via the actual viewer UI.
  const observeLive=!process.env.OPENINGS_ONLY&&(process.env.ALL_LIVE||spec.id==="new-horizons"&&seats===3);
  if(observeLive){await enter(id);x=await host("poll",{id});}
  let memory=emptyTurn(),active=x.view.active,opening=false,observedReveal=null,lastRev=-1;
  const max=process.env.NORMAL_SPEED?2500:observeLive?250:140;
  for(let n=0;n<max;n++){
    if(observeLive)await collect();
    if(x.view.active!==active){active=x.view.active;memory=emptyTurn();}
    if(["roll","action","movement"].includes(x.view.phase))opening=true;
    if(opening&&observeLive){observedReveal=frames.flatMap(f=>f.events??[]).flatMap(batch=>batch.events??[]).find(e=>e.type==="discoveryReveal"&&(!process.env.REVEAL_RESOURCE||e.resource===process.env.REVEAL_RESOURCE))??null;if(observedReveal&&x.view.actions.length)break;}
    // Let actual server bots finish any in-flight turn; keep the host
    // waiting on its next real decision during viewer interaction.
    if(opening&&!observeLive&&x.view.actions.length)break;
    if(x.view.actions.length){
      const action=chooseBot(x.view,x.seat,"Medium",memory,hostRandom);
      assert.ok(action);
      x=await host("command",{id,command:command(x,action)});
      memory=advance(memory,action);
    }else{await sleep(process.env.NORMAL_SPEED?300:35);x=await host("poll",{id});}
    if(x.revision===lastRev)await sleep(50);
    lastRev=x.revision;
    if(x.view.phase==="finished")break;
    if(n%15===0)console.log("progress",engine.name(),spec.id,seats,n,x.revision,x.view.phase);
  }
  assert.ok(opening,"Actual authoritative bot opening did not complete");
  if(!observeLive)await enter(id);
  // Wait for the viewer to receive the committed public frame; bots may be ahead.
  for(let i=0;i<300&&(!liveView||liveView.revision<x.revision);i++){await sleep(100);await collect();}
  assert.ok(liveView.revision>=x.revision,`Observer did not receive committed revision ${x.revision}, last observed ${liveView.revision}, ${frames.length} frames`);
  audit(liveView);
  if(observedReveal){
    const tile=observedReveal.tile;
    assert.notEqual(liveView.tiles.find(t=>t.id===tile)?.resource,"unknown");
    await viewer.waitForFunction(tile=>{const el=[...document.querySelectorAll("#map [data-id]")].find(e=>e.dataset.id===tile);return el&&!/Unknown terrain/.test(el.getAttribute("aria-label")??"");},tile);
  }
  assert.equal(await viewer.locator("#map .terrain").count(),x.view.tiles.length);
  assert.equal(await viewer.locator("footer").isVisible(),false);
  assert.equal(await viewer.locator("#map .legal").count(),0);
  assert.equal(await viewer.locator("#crew .badge button").count(),seats);
  assert.equal(await viewer.locator(".guide[aria-label='Mission progress']").count(),Number(spec.capabilities.liberation||spec.capabilities.recovery||spec.capabilities.innovation));
  for(const [mission,track] of Object.entries(liveView.discovery.missions)){
    const guide=viewer.locator(`.discovery-mission-track[data-mission="${mission}"] .discovery-mission-lane`);
    assert.equal(await guide.count(),seats);
    assert.deepEqual(await guide.evaluateAll(els=>els.map(el=>el.getAttribute("aria-label"))),track.positions.map(n=>`${n} of ${track.steps} completed`));
  }
  assert.ok(await viewer.locator(".discovery-depot").count()>0);
  const player=viewer.locator("#crew .badge button").first();
  // Scroll the player strip and use keyboard activation without stale SVG hit targets.
  await player.focus();await player.press("Enter");
  await viewer.waitForFunction(()=>/\d+ VP/.test(document.querySelector("#info").textContent));
  const info=await viewer.locator("#info").innerText();assert.match(info,/\d+ VP/);
  assert.doesNotMatch(info,/\d+ resources|\d+ commodities/);
  if(process.env.LIVE_PANEL){
    // Actual live host command while this public player detail is already
    // open. Never synthesize or freeze board state.
    await player.focus();
    // Viewer interaction can now outlast an automatic roll; use the real
    // current host decision without closing the already-open player panel.
    for(let i=0;i<100;i++){
      x=await host("poll",{id});
      if(x.view.actions.length&&(!x.clock||x.clock.frozen||x.clock.remaining>2500))break;
      await sleep(200);
    }
    await player.focus();
    assert.ok(x.view.actions.length,"Host must await its next legal decision");
    const action=chooseBot(x.view,x.seat,"Medium",memory,hostRandom);
    x=await host("command",{id,command:command(x,action)});
    for(let i=0;i<300&&liveView.revision<x.revision;i++){await sleep(100);await collect();}
    assert.ok(liveView.revision>=x.revision);
    // Existing inspected player's name/score panel must survive update.
    await viewer.waitForFunction(()=>/\d+ VP/.test(document.querySelector("#info").textContent));
    const current=await viewer.locator("#info").innerText();assert.match(current,/\d+ VP/);
    assert.ok(current.startsWith(info.split(" · ")[0]),"Live updates must retain inspected player detail");
    const focused=await viewer.evaluate(()=>document.activeElement?.closest("#crew .badge")?.dataset.seat??null);
    assert.equal(focused,"0","Live player box replacement must retain keyboard focus");
    console.log("Live host command and retained inspected player keyboard focus passed",spec.id,seats,x.revision);
  }
  await player.press("Enter");
  await viewer.locator("#map").focus();
  const before=await viewer.locator("#map").getAttribute("viewBox");
  await viewer.keyboard.press("ArrowRight");
  assert.notEqual(await viewer.locator("#map").getAttribute("viewBox"),before);
  if(phone&&seats===3)await pinch(viewer);
  if(observedReveal&&spec.id==="new-horizons"&&seats===3){
    const actor=frames.findLast(f=>f.snapshot?.names)?.snapshot.names[observedReveal.actor],label=revealNames[observedReveal.resource];
    assert.ok(actor&&label,"Actual revealed resource and public actor must have known canonical label");
    const expected=actor+" discovered "+label;
    await viewer.waitForFunction(expected=>window.discoveredNotices.includes(expected),expected,{timeout:120000});
    console.log("Rendered real event notice:",expected,"resource",observedReveal.resource);
  }
  if(observeLive&&process.env.REVEAL_RESOURCE)assert.equal(observedReveal?.resource,process.env.REVEAL_RESOURCE,"Targeted actual reveal never occurred");
  const revision=liveView.revision;
  await leave();await enter(id);
  assert.ok(liveView.revision>=revision);audit(liveView);
  if(process.env.SCREENSHOTS&&seats===3)await viewer.screenshot({path:process.env.SCREENSHOTS+"/"+engine.name()+"-"+spec.id+".png"});
  await leave();await host("leave",{id});
  assert.deepEqual(errors,[]);
  records.push({id:spec.id,seats,revision,observedReveal:!!observedReveal});
  console.log(engine.name(),spec.id,seats,"actual observer opening, pan/zoom and reentry passed",revision,"reveal",!!observedReveal);
 }
 assert.ok(records.length>0);if(!process.env.PROFILE)assert.equal(records.length,28-Number(process.env.START??0));
 if(!process.env.OPENINGS_ONLY&&(!Number(process.env.START??0)&&(!process.env.PROFILE||process.env.PROFILE==="new-horizons:3")||process.env.ALL_LIVE))assert.ok(records.some(r=>r.observedReveal),"No actual live Discovery reveal observed");
 console.log("PASS",engine.name(),records.length,"actual viewer browser games",records.filter(r=>r.observedReveal).length,"live reveal events");
}finally{await browser.close();await srv.close();}
