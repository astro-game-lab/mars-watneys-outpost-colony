// Real local Worker + SQLite qualification. Exact boundary tests substitute
// ONLY the Match's now input (test script, never part of the deployed entry).
// All legal actions, command receipts, identity and persistence are real.
import assert from "node:assert/strict";
import {readFile,mkdtemp,rm,readdir} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runtime} from "../scripts/runtime.js";
import {setTimeout as sleep} from "node:timers/promises";
const source=await readFile("server/worker.js","utf8");
const nowInput="const now = Date.now(),\n      humans";
assert.ok(source.includes(nowInput),"Match's injectable clock boundary changed");
const frozen=source.replace(nowInput,"const now = room.started + (Number.isFinite(b.elapsed) ? b.elapsed : 0),\n      humans");
const createInput="state: create(assignSeats(room.config))";
assert.ok(source.includes(createInput),"Match test fixture insertion changed");
const fixture=(script,body)=>"function staged(s){"+body+";return s;}\n"+script.replace(createInput,"state: staged(create(assignSeats(room.config)))");
const cases=async(script,run)=>{
 const dir=await mkdtemp(join(tmpdir(),"colony-timer-"));
 let mf,origin;
 async function restart(next=script){if(mf)await mf.dispose();mf=await runtime(dir,0,next);origin=(await mf.ready).origin;}
 await restart();
 function client(){
  let cookie="",page=crypto.randomUUID();const proof=crypto.randomUUID();
  function headers(extra={}){return {Origin:origin,Cookie:cookie,"Content-Type":"application/json","X-Colony":"1","X-Colony-Page":page,"X-Colony-Seat":proof,...extra};}
  async function post(op,body={},status=200,extra={},watch=false){
   const r=await fetch(origin+(watch?"/api/spectator/v1/":"/api/v1/")+op,{method:"POST",headers:headers(extra),body:JSON.stringify(body)});
   if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
   const x=await r.json();
   if(status!==null)assert.ok((Array.isArray(status)?status:[status]).includes(r.status),op+" HTTP "+r.status+" "+JSON.stringify(x).slice(0,700));
   if(!watch&&[401,404].includes(r.status))assert.deepEqual(Object.keys(x).sort(),["error","status"],"denied seat metadata leaked");
   if(x.view){assert.ok(!Object.hasOwn(x.view,"clock"),"private timer in view");assert.ok(!x.view.players.some(p=>Object.hasOwn(p,"clock")),"another player's timer leaked");}
   return x;
  }
  async function resume(id,elapsed,{wrongProof=false,previous=page,next=crypto.randomUUID(),status=200,authenticated=true}={}){
   const out=await post("resume",{id,previous,elapsed},status,{"X-Colony-Page":next,"X-Colony-Seat":wrongProof?crypto.randomUUID():proof,...(!authenticated?{Cookie:""}:{})});
   if(status===200)page=next;
   return {out,next};
  }
  async function stream(id,ticket){
   const r=await mf.dispatchFetch(origin+"/api/spectator/v1/stream?id="+id,{headers:headers({Upgrade:"websocket","Sec-WebSocket-Protocol":"colony.v1, ticket."+ticket})});
   assert.equal(r.status,101);const ws=r.webSocket,frames=[];ws.addEventListener("message",e=>frames.push(JSON.parse(e.data)));ws.accept();return {ws,frames};
  }
  return {post,resume,stream,get page(){return page;},watch:(op,data,status=200)=>post(op,data,status,{},true)};
 }
 const cfg={seats:3,bots:[],fair:true,mode:"fixed",private:false};
 async function lobby(cs,settings={}){
   for(const c of cs)await c.post("home");
   const {room:{id}}=await cs[0].post("create",{...cfg,...settings});
   for(const c of cs.slice(1)){await c.post("join",{id});await c.post("ready",{id,ready:true});}
   await cs[0].post("start",{id});return id;
 }
 let diskCheck;
 try{diskCheck=await run({client,lobby,restart});}finally{
  try{await mf.dispose();if(typeof diskCheck==="function")await diskCheck(dir);}finally{await rm(dir,{recursive:true,force:true});}
 }
};
const noClock=x=>assert.equal(x.clock??null,null);
function clock(x,kind,remaining,frozen=false){
 assert.equal(x.clock?.kind,kind,JSON.stringify(x.clock));
 assert.equal(x.clock.remaining,remaining);
 assert.equal(!!x.clock.frozen,frozen);
 assert.ok(Number.isFinite(x.clock.serverNow));
 if(!frozen)assert.equal(x.clock.deadline,x.clock.serverNow+remaining);
}
const action=(x,a,id=crypto.randomUUID())=>({version:x.view.version,actor:x.seat,revision:x.revision,id,action:a});
const poll=(c,id,elapsed,status=200)=>c.post("poll",{id,elapsed},status);
const command=(c,id,elapsed,x,a,status=200)=>c.post("command",{id,elapsed,command:action(x,a)},status);
const grant="const grant=(i,k,n)=>{s.players[i].hand[k]+=n;s.bank[k]-=n;};";
const stocked=grant+"s.phase='action';s.active=0;s.turn=1;for(const i of [0,1,2])for(const k of ['P','M','O','F','W'])grant(i,k,k==='M'?4:2);";
// Test receipt deduplication, capped refill, offer and per-recipient timeout,
// accepted automatic settlement and exact-once bonus, whole-turn expiry, a genuine restart.
await cases(fixture(frozen,stocked),async ({client,lobby,restart})=>{
 const cs=Array.from({length:3},client),id=await lobby(cs);
 let a=await poll(cs[0],id,0);clock(a,"main",300000);
 noClock(await poll(cs[1],id,0));noClock(await poll(cs[2],id,0));
 const exchange=a.view.actions.find(x=>x.type==="exchange");assert.ok(exchange,"funded exchange fixture");
 const receipt=action(a,exchange,"exchange-clock");
 a=await cs[0].post("command",{id,elapsed:125000,command:receipt});clock(a,"main",205000);
 await restart();
 const dup=await cs[0].post("command",{id,elapsed:126000,command:receipt});
 assert.equal(dup.duplicate,true);assert.equal(dup.revision,a.revision);clock(dup,"main",204000);
 await command(cs[0],id,127000,dup,{type:"not-legal"},422);
 a=await poll(cs[0],id,130000);clock(a,"main",200000);
 const offer={type:"offer",give:{F:1},want:{O:1}};
 a=await command(cs[0],id,130000,a,offer);clock(a,"main",200000);
 let b=await poll(cs[1],id,130000),c=await poll(cs[2],id,130000);
 clock(b,"trade",30000);clock(c,"trade",30000);
 b=await command(cs[1],id,140000,b,{type:"accept"});noClock(b);
 c=await poll(cs[2],id,159999);clock(c,"trade",1);
 const late=action(c,{type:"accept"},"response-too-late");
 const replies=await Promise.all([poll(cs[0],id,160000),cs[2].post("command",{id,elapsed:160000,command:late},409)]);
 a=replies[0];assert.equal(a.view.phase,"action");assert.equal(a.view.lastTrade.partner,1);
 assert.equal(replies[1].revision,a.revision);clock(a,"main",200000); // actual completed trade earns exactly one bonus
 const settled=a.view.lastTrade;
 // Rejection-only expiration must NOT grant another bonus.
 a=await poll(cs[0],id,180000);clock(a,"main",180000);
 a=await command(cs[0],id,180000,a,offer);clock(a,"main",180000);
 a=await poll(cs[0],id,210000);assert.equal(a.view.phase,"action");assert.deepEqual(a.view.lastTrade,settled);
 clock(a,"main",150000);
 // Only the completed exchange changed the sender's deadline.
 a=await poll(cs[0],id,359999);clock(a,"main",1);
 const end=await poll(cs[1],id,360000);assert.equal(end.view.active,1);assert.equal(end.view.phase,"roll");clock(end,"roll",10000);
 noClock(await poll(cs[0],id,360000));
 console.log("Worker: exact cap/bonus, duplicate/rejected command, restart, trade timeout+settlement, private clock and whole-turn expiry passed");
});
// A bot accepting a favorable deal executes the same transfer as a human.
// The human offerer's timer receives the completed-trade increment exactly
// once, despite the triggering command being a bot action.
await cases(fixture(frozen,stocked+"s.bank.O+=s.players[1].hand.O;s.players[1].hand.O=0"),async ({client,lobby})=>{
 const cs=[client(),client()],id=await lobby(cs,{bots:["Easy"]});
 let a=await poll(cs[0],id,0);clock(a,"main",300000);await poll(cs[1],id,0);
 a=await poll(cs[0],id,100000);clock(a,"main",200000);
 a=await command(cs[0],id,100000,a,{type:"offer",give:{M:3},want:{O:1}});clock(a,"main",200000);
 const settled=await poll(cs[0],id,101000);
 assert.equal(settled.view.phase,"action");assert.equal(settled.view.lastTrade.partner,2);
 clock(settled,"main",229000);
 clock(await poll(cs[0],id,102000),"main",228000);
 console.log("Worker: bot-accepted completed trade grants one human main increment passed");
});
// At the exact shared main/response deadline the offer must be canceled
// before a recipient can respond or accidentally transfer cards.
await cases(fixture(frozen,stocked),async ({client,lobby})=>{
 const cs=Array.from({length:3},client),id=await lobby(cs);
 let a=await poll(cs[0],id,0);await poll(cs[1],id,0);await poll(cs[2],id,0);
 a=await command(cs[0],id,270000,a,{type:"offer",give:{F:1},want:{O:1}});clock(a,"main",30000);
 const b=await poll(cs[1],id,270000);clock(b,"trade",30000);
 await poll(cs[2],id,270000);await poll(cs[0],id,299999);
 const late=await command(cs[1],id,300000,b,{type:"accept"},409);
 assert.equal(late.view.active,1);assert.equal(late.view.phase,"roll");assert.equal(late.view.lastTrade,null);
 console.log("Worker: exact main/response tie cancels offer and rejects late acceptance passed");
});
// Simultaneous mandatory choices start together, cannot be renewed by another
// actor's response, and stop the active player's main countdown.
await cases(fixture(frozen,stocked+"s.phase='discard';s.resume='action';s.owed={1:2,2:2};"),async ({client,lobby})=>{
 const cs=Array.from({length:3},client),id=await lobby(cs);
 const a=await poll(cs[0],id,0);clock(a,"main",300000,true);
 let b=await poll(cs[1],id,0),c=await poll(cs[2],id,0);clock(b,"mandatory",30000);clock(c,"mandatory",30000);
 b=await command(cs[1],id,29999,b,{type:"discard",pay:{M:2}});noClock(b);
 c=await poll(cs[2],id,29999);clock(c,"mandatory",1);
 const expired=await poll(cs[0],id,30000);
 assert.equal(expired.view.players[1].resources,a.view.players[1].resources-2);
 assert.equal(expired.view.players[2].resources,a.view.players[2].resources-2);
 assert.equal(expired.view.phase,"pirate");clock(expired,"main",300000);
 noClock(await poll(cs[2],id,30000));
 console.log("Worker: concurrent mandatory discard expiry and preserved paused main budget passed");
});
// Discovery expiry must execute action -> movement -> actual next turn,
// not simply press Advance and leave a player stranded in the movement phase.
await cases(fixture(frozen,"s.phase='action';s.active=0;s.turn=1;delete s.discovery.setup"),async ({client,lobby})=>{
 const cs=Array.from({length:3},client),id=await lobby(cs,{gameType:"discovery",scenarioId:"new-horizons",mode:"variable",rulesetVersion:1,mapRevision:2027});
 const a=await poll(cs[0],id,0);clock(a,"main",300000);
 await poll(cs[1],id,290000);await poll(cs[2],id,290000);await poll(cs[0],id,299999);
 const result=await poll(cs[1],id,300000);assert.equal(result.view.active,1);assert.equal(result.view.phase,"roll");
 assert.equal(result.revision,a.revision+2);clock(result,"roll",10000);
 console.log("Worker: Discovery main expiry completes both phases, no optional actions passed");
});
// The Supply Exchange progress card has already been legitimately played in
// this staged state. Subsequent openings/choices cannot manufacture time.
await cases(fixture(frozen,grant+"s.active=0;s.phase='action';s.turn=1;s.players[0].supplyPartners=[];grant(0,'P',3);grant(1,'fuel',1);grant(2,'fuel',1);"),async({client,lobby,restart})=>{
 const cs=Array.from({length:3},client),id=await lobby(cs,{gameType:"ascendancy",rulesetVersion:1});let a=await poll(cs[0],id,0);clock(a,"main",300000);
 const cmd=async(type,target,now)=>{const legal=a.view.actions.find(x=>x.type===type&&(target===undefined||x.target===target));assert.ok(legal,JSON.stringify({type,target}));a=await command(cs[0],id,now,a,legal);};
 for(let n=0;n<3;n++){await cmd("supplyExchange",undefined,10000+n*20000);clock(a,"main",290000-n*20000);await cmd("progressChoose","done",20000+n*20000);clock(a,"main",280000-n*20000);}
 await cmd("supplyExchange",undefined,100000);clock(a,"main",200000);
 await cmd("progressChoose","1",110000);clock(a,"main",190000);
 await cmd("progressChoose","P",120000);clock(a,"main",180000,true);
 let b=await poll(cs[1],id,130000);clock(b,"mandatory",20000);
 b=await command(cs[1],id,130000,b,b.view.actions.find(x=>x.type==="progressChoose"&&x.target==="fuel"));noClock(b);
 a=await poll(cs[0],id,130000);clock(a,"main",210000);assert.equal(a.view.players[0].hand.fuel,1);
 await restart();a=await poll(cs[0],id,140000);clock(a,"main",200000);
 await cmd("progressChoose","2",145000);clock(a,"main",195000);
 await cmd("progressChoose","P",150000);clock(a,"main",190000,true);
 await poll(cs[2],id,179999);a=await poll(cs[0],id,180000);clock(a,"main",220000);
 assert.equal(a.view.players[0].hand.fuel,2);assert.equal(a.view.players[0].hand.P,1);
 assert.equal(a.view.phase,"action");
 console.log("Worker: repeated Supply Exchange open/cancel and selections earn zero; actual human and mandatory automatic returns each earn one bonus, durable restart unchanged");
});
// Build the actual Discovery setup and physical holds with legal engine
// commands, then use that fixture at the real authoritative entrypoint. Only
// test clocks are substituted; every transfer/swap/receipt is a Worker commit.
{
 const {createIsolatedV6,legal,step}=await import("../src/rules/engine.js");
 const {seeded}=await import("./scenario.js");
 const config={gameType:"discovery",scenarioId:"grand-discovery",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027};
 let s=createIsolatedV6(config,seeded(271));const draw=seeded(618);
 const apply=(a,actor=s.active)=>{s=step(s,{version:6,actor,revision:s.revision,id:"prepare-cargo-"+s.revision,action:a},draw);};
 for(let n=0;s.phase!=="roll"&&n<100;n++)apply(legal(s,s.active)[0]);
 assert.equal(s.phase,"roll");const actor=s.active;
 s.phase="action";for(const k of ["P","M","O","F","W"]){s.players[actor].hand[k]+=5;s.bank[k]-=5;}
 for(const type of ["buildCrew","buildCrew","buildDiscoveryRover"]){const a=legal(s,actor).find(a=>a.type===type);assert.ok(a,type);apply(a);}
 const rover=Object.values(s.discovery.rovers).find(r=>r.owner===actor&&!r.cargo.length);
 const vertex=Object.keys(s.discovery.depots).find(v=>s.discovery.depots[v].owner===actor&&s.discovery.depots[v].cargo.length===2);
 assert.ok(rover&&vertex);const [a,b]=s.discovery.depots[vertex].cargo.map(c=>c.id);
 apply({type:"end"});apply(legal(s,actor).find(a=>a.type==="discoverySelectRover"&&a.rover===rover.id));
 // Canonical recorded gameplay from here is the Match's own event ledger.
 s.log=[];const prepared=JSON.stringify(s);
 await cases(fixture(frozen,"s="+prepared),async({client,lobby,restart})=>{
   const cs=Array.from({length:3},client),id=await lobby(cs,config),c=cs[actor];
   let x=await poll(c,id,0);clock(x,"main",300000);const transfer=()=>x.view.actions.find(t=>t.type==="discoveryTransfer"&&t.cargo===a&&t.vertex===vertex),swap=()=>x.view.actions.find(t=>t.type==="discoverySwap"&&t.vertex===vertex);
   const first=action(x,transfer(),"first-cargo-credit");x=await c.post("command",{id,elapsed:29000,command:first});clock(x,"main",300000);
   x=await command(c,id,58000,x,transfer());clock(x,"main",271000);
   await restart();x=await poll(c,id,87000);clock(x,"main",242000);
   const duplicate=await c.post("command",{id,elapsed:87000,command:first});assert.equal(duplicate.duplicate,true);clock(duplicate,"main",242000);assert.equal(duplicate.revision,x.revision);
   x=await command(c,id,87000,x,transfer());clock(x,"main",242000);
   x=await command(c,id,116000,x,swap());clock(x,"main",243000); // only fresh B earns credit
   const mp=x.view.discovery.rovers[rover.id].remaining;
   for(let now=145000;now<359000;now+=29000){
     // Keep other humans present; they do not act or renew this clock.
     if(now===290000)for(let i=0;i<3;i++)if(i!==actor)await poll(cs[i],id,now);
     x=await command(c,id,now,x,swap());clock(x,"main",359000-now);
     assert.equal(x.view.discovery.rovers[rover.id].remaining,mp);
     assert.ok(!JSON.stringify(x.view).includes("creditedCargo"));
   }
   await restart();x=await poll(c,id,358999);clock(x,"main",1);
   const after=await poll(cs[(actor+1)%3],id,359000);assert.equal(after.view.phase,"roll");assert.notEqual(after.view.active,actor);clock(after,"roll",10000);assert.ok(!JSON.stringify(after).includes("creditedCargo"));
   console.log("Worker: physical cargo timer credit survives SQLite restart and duplicate replay, new token swap credits once, repeated movement expires exact logical turn");
 });
}
// Bound the test-only automatic processing to one command instead of 64.
// A malicious/stale client predicts the intermediate revision and tries a
// legal movement command; it must not interleave with the expired turn.
{
 const bounded=source.replace("processed<64","processed<1").replace("processed===64","processed===1");
 assert.notEqual(bounded,source);
 const base=Date.now()+3600000;
 const staged=fixture(bounded,"s.phase='action';s.active=0;s.turn=1;delete s.discovery.setup;s.discovery.credits[0]=3");
 const at=ms=>staged.replaceAll("Date.now()",String(base+ms));
 await cases(at(0),async ({client,lobby,restart})=>{
  const cs=Array.from({length:3},client),id=await lobby(cs,{gameType:"discovery",scenarioId:"new-horizons",mode:"variable",rulesetVersion:1,mapRevision:2027});
  const a=await poll(cs[0],id,0);
  const buy=a.view.actions.find(x=>x.type==="creditBuy");assert.ok(buy);
  const prior=action(a,buy,"before-expiry");const committed=await cs[0].post("command",{id,elapsed:0,command:prior});clock(committed,"main",300000);
  await restart(at(299999));
  await poll(cs[1],id,299999);await poll(cs[2],id,299999);await poll(cs[0],id,299999);
  await restart(at(300000));
  const predicted={...action(committed,{type:"discoveryEndMovement"},"intermediate-client"),revision:committed.revision+1};
  const stale=await cs[0].post("command",{id,elapsed:300000,command:predicted},409);
  assert.equal(stale.revision,committed.revision+1);assert.equal(stale.view.phase,"movement");
  const duplicate=await cs[0].post("command",{id,elapsed:300000,command:prior});
  assert.equal(duplicate.duplicate,true);assert.equal(duplicate.revision,committed.revision+2);
  assert.equal(duplicate.view.active,1);assert.equal(duplicate.view.phase,"roll");
  console.log("Worker: bounded automatic continuation fences predicted-revision command, old committed receipt remains idempotent");
 });
}
// A simultaneous decision may list a human before a bot. The single
// canonical decision() helper is not sufficient to drive independent
// recipients: the bot must resolve while the human is still thinking.
for(const [label,profile,tail] of [
 ["discard",{},"s.phase='discard';s.resume='action';s.owed={0:2,2:2}"],
 ["hub",{gameType:"frontier",scenarioId:"beyond-the-outpost",mapRevision:2025,mode:"variable"},"s.phase='hub';s.claims={owed:{0:2,2:1},due:s.players.map(()=>({})),after:'action'}"],
 ["trade",{},"s.phase='trade';s.offer={give:{F:1},want:{O:1},responses:{}}"]
]){
 await cases(fixture(frozen,stocked+tail),async ({client,lobby})=>{
   const cs=[client(),client()],viewer=client();
   const id=await lobby(cs,{...profile,bots:["Easy"]});
   await viewer.post("home");
   const {ticket}=await viewer.watch("admit",{id}),watch=await viewer.stream(id,ticket);
   try{
    const end=Date.now()+8000;
    while(Date.now()<end&&!watch.frames.some(f=>f.snapshot?.view.revision>=1))await sleep(100);
    assert.ok(watch.frames.some(f=>f.snapshot?.view.revision>=1),label+" bot response blocked by earlier human");
    // The autonomous response was already observed without player polls.
    const a=await poll(cs[0],id,0);
    assert.equal(a.revision,1);
    clock(a,"main",300000,false);
    if(label==="discard")assert.deepEqual(a.view.owed,{0:2});
    if(label==="hub")assert.equal(a.view.choicesDue,2);
    if(label==="trade")assert.ok(a.view.offer.responses[2]);
    // Keep both live seats present until the main expiry. The main timeout
    // must finish mandatory own choices and the entire logical turn.
    await poll(cs[1],id,299999);const nearly=await poll(cs[0],id,299999);
    // A favorable bot response can complete the trade when the other
    // recipient times out and thus earn exactly one additional 30 seconds.
    const due=nearly.clock.deadline-nearly.clock.serverNow+299999;
    assert.ok(due===300000||label==="trade"&&due===330000);
    const next=await poll(cs[1],id,due);
    assert.notEqual(next.view.active,0,label+" main expiry stalled");
    console.log("Worker: autonomous "+label+" bot response behind human and legal full-turn timeout passed");
   }finally{watch.ws.close(1000,"End test");}
 });
}
// Resume and replacement use the same durable server clock. Frozen absolute
// times are advanced only across full Miniflare/SQLite restarts; no mutation
// to stored records, identity, presence, or engine state.
{
 const t0=Date.now()+3600000,staged=fixture(source,stocked);
 const at=ms=>staged.replaceAll("Date.now()",String(t0+ms));
 await cases(at(0),async ({client,lobby,restart})=>{
  const cs=Array.from({length:3},client),id=await lobby(cs);
  const a=await cs[0].post("poll",{id});clock(a,"main",300000);
  await cs[1].post("poll",{id});await cs[2].post("poll",{id});
  const original=cs[0].page;
  await cs[0].post("depart");
  await restart(at(299999));
  // A forged resume and a different page do not steal the seat.
  await cs[0].resume(id,undefined,{wrongProof:true,status:404});
  await cs[0].resume(id,undefined,{authenticated:false,status:401});
  const resumed=(await cs[0].resume(id,undefined)).out;
  assert.equal(resumed.seat,0);assert.equal(resumed.revision,a.revision);
  clock(resumed,"main",1);
  await cs[0].post("poll",{id},404,{"X-Colony-Page":original});
  await cs[2].post("poll",{id});
  // Seat 1 has had no authenticated heartbeat for exactly 5 minutes.
  await restart(at(300000));
  const previous=cs[1].page;
  await cs[1].resume(id,undefined,{previous,status:[404,410]});
  const alive=await cs[2].post("poll",{id});
  assert.ok(alive.replaced.includes(1));assert.ok(alive.bots.includes(1));
  assert.equal(alive.replaced.includes(0),false);
  // Recovering before the cutoff did not give the owner a fresh main clock.
  assert.notEqual(alive.view.active,0);
  await cs[1].post("poll",{id},404);
  await cs[0].post("leave",{id});
  const remaining=await cs[2].post("poll",{id});
  assert.deepEqual(new Set(remaining.replaced),new Set([0,1]));
  await cs[2].post("leave",{id});
  await cs[2].post("poll",{id},[404,410]);
  assert.equal((await cs[2].post("home",{},200,{"X-Colony-Page":crypto.randomUUID()})).playerSession,false);
  console.log("Worker: persisted authenticated refresh, original deadline, stale page fencing, exact 5-minute expiry, no late revival and final retirement passed");
 });
}
// Real alarm (no player polling): the first opening dice roll is issued by
// the autonomous Match scheduler after 10 seconds; spectator receives public
// dice but never timer state.
await cases(source,async ({client,lobby})=>{
 const cs=Array.from({length:3},client),viewer=client(),id=await lobby(cs);
 await viewer.post("home");
 const a=await cs[0].post("poll",{id});assert.equal(a.view.phase,"start");assert.equal(a.clock.kind,"roll");
 const {ticket}=await viewer.watch("admit",{id}),watch=await viewer.stream(id,ticket);
 const until=Date.now()+18000;
 try{
  while(Date.now()<until&&!watch.frames.some(f=>f.snapshot?.view.revision>=1))await sleep(150);
  assert.ok(watch.frames.some(f=>f.snapshot?.view.revision>=1),"opening roll alarm did not execute without human polls");
  assert.ok(watch.frames.flatMap(f=>f.events??[]).some(batch=>batch.events?.some(e=>e.type==="dice")),"public dice event missing");
  assert.ok(!watch.frames.some(f=>JSON.stringify(f).match(/"(clock|timers|deadline|serverNow)":/)),"private clock leaked to spectator");
  console.log("Worker: actual no-player-poll 10-second alarm and spectator clock privacy passed");
 }finally{watch.ws.close(1000,"End test");}
});

// A committed lobby start cannot depend on the initiating browser's RPC
// succeeding. Fail only the test Worker's first external initialization
// route: the actual Directory alarm performs the retry and the Match alarm
// rolls without any player poll. A room explicitly retired before the retry
// must not be recreated by the pending start timer.
{
 const hook="const out = await game.play(match, actor, input, matchOp);";
 assert.ok(source.includes(hook));
 const failedStart=source.replace(hook,"if(matchOp==='start-room')throw Error('Injected start RPC failure');"+hook);
 await cases(failedStart,async ({client})=>{
  const [host,peer,other,viewer,quitter]=Array.from({length:5},client);
  for(const c of [host,peer,other,viewer,quitter])await c.post("home");
  const config={seats:3,bots:[],mode:"fixed",fair:true,private:false};
  const {room:{id}}=await host.post("create",config);
  for(const c of [peer,other]){await c.post("join",{id});await c.post("ready",{id,ready:true});}
  await host.post("start",{id},503);
  const {ticket}=await viewer.watch("admit",{id}),watch=await viewer.stream(id,ticket);
  const {room:{id:orphan}}=await quitter.post("create",{...config,bots:["Easy","Easy"]});
  await quitter.post("start",{id:orphan},503);
  const {ticket:orphanTicket}=await viewer.watch("admit",{id:orphan});
  const removed=await viewer.stream(orphan,orphanTicket);
  await quitter.post("leave",{id:orphan});
  try{
   const until=Date.now()+22000;
   while(Date.now()<until&&!watch.frames.some(f=>f.snapshot?.view.revision>=1))await sleep(200);
   assert.ok(watch.frames.some(f=>f.snapshot?.view.revision>=1),"Directory pending start did not recover and roll autonomously");
   assert.ok(!removed.frames.some(f=>f.snapshot),"retired pending-start room acquired an orphan game");
   assert.ok(!(await viewer.watch("home",{})).watchable.some(r=>r.id===orphan));
   console.log("Worker: durable pending-start retry, autonomous roll after failed RPC, and retired pending-room exclusion passed");
   return async function diskCheck(dir){
    async function* walk(path){for(const e of await readdir(path,{withFileTypes:true})){const file=join(path,e.name);if(e.isDirectory())yield* walk(file);else if(e.name.endsWith(".sqlite"))yield file;}}
    let recovered=false;
    for await(const file of walk(dir)){
     const db=new DatabaseSync(file,{readOnly:true});
     try{
      if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='snapshot' AND type='table'").get())continue;
      const row=db.prepare("SELECT data FROM snapshot").get();if(!row)continue;
      const snapshot=JSON.parse(row.data);assert.notEqual(snapshot.roomId,orphan);
      if(snapshot.roomId===id){recovered=true;assert.ok(snapshot.state.revision>=1);assert.equal(snapshot.seen[0],snapshot.seen[1]);assert.equal(snapshot.seen[1],snapshot.seen[2]);}
     }finally{db.close();}
    }
    assert.ok(recovered,"no persisted recovered Match");
   };
  }finally{watch.ws.close(1000,"End test");removed.ws.close(1000,"End test");}
 });
}
// Credential-expiry regression: simulate a one-second guest grant instead of
// jumping Match wall time 32 days (a seat would now correctly have expired).
// Only the test allocator/renewal lifetime changes, not identity checks.
{
 const t0=Date.now()+3600000;
 const shortGuest=fixture(source,stocked).replaceAll("now+30*day","now+1000").replaceAll("now + 30 * day","now + 1000");
 assert.notEqual(shortGuest,fixture(source,stocked));
 const at=ms=>shortGuest.replaceAll("Date.now()",String(t0+ms));
 await cases(at(0),async ({client,lobby,restart})=>{
  const cs=Array.from({length:3},client),id=await lobby(cs);
  const a=await cs[0].post("poll",{id});
  await restart(at(1001)); // only guest lifetime elapsed, not 5-minute seat
  await cs[0].post("poll",{id},401,{Cookie:"","X-Colony-Page":crypto.randomUUID()});
  await cs[0].post("poll",{id},401,{Cookie:"","X-Colony-Seat":crypto.randomUUID()});
  await cs[0].post("create",{seats:3,bots:[],mode:"fixed",fair:true,private:false},401,{Cookie:""});
  await cs[0].resume(id,undefined,{status:401});
  const samePage=await cs[0].post("poll",{id},200,{Cookie:""});
  assert.equal(samePage.seat,a.seat);assert.equal(samePage.revision,a.revision);
  clock(samePage,"main",298999);
  const exchange=samePage.view.actions.find(x=>x.type==="exchange");assert.ok(exchange);
  const moved=await cs[0].post("command",{id,command:action(samePage,exchange)},200,{Cookie:""});
  assert.equal(moved.revision,samePage.revision+1);
  await cs[0].post("leave",{id},200,{Cookie:""});
  await cs[0].post("poll",{id},401,{Cookie:""});
  console.log("Worker: expired guest credential retains only original authenticated page+seat capability within 5 minutes, forged identity and directory/rebind denied");
 });
}
// Explicit Leave is also persisted before the initial Match RPC. Interrupt
// that RPC, observe recovery without any new player command or heartbeat.
{
 const hook="const out = await game.play(match, actor, input, matchOp);";
 const failedLeave=source.replace(hook,"if(matchOp==='leave')throw Error('Injected leave RPC failure');"+hook);
 assert.notEqual(failedLeave,source);
 await cases(failedLeave,async ({client,lobby})=>{
  const cs=Array.from({length:3},client),viewer=client(),id=await lobby(cs);
  await viewer.post("home");
  const {ticket}=await viewer.watch("admit",{id}),watch=await viewer.stream(id,ticket);
  try{
   let end=Date.now()+4000;
   while(Date.now()<end&&!watch.frames.some(f=>f.snapshot))await sleep(100);
   assert.ok(watch.frames.some(f=>f.snapshot&&f.snapshot.bots.length===0));
   await cs[0].post("leave",{id},503);
   end=Date.now()+11000;
   while(Date.now()<end&&!watch.frames.some(f=>f.snapshot?.bots?.includes(0)&&f.snapshot.view.revision>=1))await sleep(100);
   assert.ok(watch.frames.some(f=>f.snapshot?.bots?.includes(0)&&f.snapshot.view.revision>=1),"persisted leave not retried without player poll");
   await cs[0].post("poll",{id},404);
   await cs[1].post("leave",{id},503);await cs[2].post("leave",{id},503);
   end=Date.now()+9000;
   while(Date.now()<end&&(await viewer.watch("home",{})).watchable.some(r=>r.id===id))await sleep(200);
   assert.ok(!(await viewer.watch("home",{})).watchable.some(r=>r.id===id));
   console.log("Worker: durable interrupted Leave replacement and final-seat retirement recovered without player polling");
  }finally{watch.ws.close(1000,"End test");}
 });
}
