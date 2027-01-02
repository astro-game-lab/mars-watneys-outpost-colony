import test from "node:test";
import assert from "node:assert/strict";
import {create,createIsolatedV6,createIsolatedV5,createIsolatedV4,legal,step,project} from "../src/rules/engine.js";
import {resolveProfile,scenarios,options,v4Scenarios} from "../src/profiles.js";
import {discoveryScenarios} from "../src/discovery-profiles.js";
import {prosperityScenarios} from "../src/prosperity-profiles.js";
import {seeded} from "./scenario.js";
import {installSpatial} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
installSpatial(spatial);
import {MAIN_MS,ROLL_MS,RESPONSE_MS,BONUS_MS,reconcileTimers,nextTimerDeadline,dueTimerAction,privateTimer,defaultTimerAction} from "../server/turn-timer.js";
const human=()=>true;
const state=(props={})=>({active:0,turn:1,role:"primary",phase:"action",revision:0,players:[{id:0},{id:1},{id:2}],...props});
const command=(s,action,actor=s.active)=>({actor,version:s.version,id:"clock-"+s.revision,revision:s.revision,action});
const run=(s,t,action,now,actor=s.active,automatic=false,draw=seeded(s.revision+17))=>{
 const c=command(s,action,actor);const next=step(s,c,draw);
 t=reconcileTimers(t,next,now,human,{before:s,command:c,automatic});
 return [next,t];
};
test("main exact boundary; no revision/refresh refill; actor only",()=>{
 const s=state(),t=reconcileTimers(null,s,100,human);
 assert.equal(nextTimerDeadline(t),100+MAIN_MS);
 assert.equal(privateTimer(t,1,100),null);
 assert.equal(privateTimer(t,null,100),null);
 assert.equal(privateTimer(t,0,100+MAIN_MS-1).remaining,1);
 reconcileTimers(t,s,10000,human);
 assert.equal(nextTimerDeadline(t),100+MAIN_MS);
 assert.deepEqual(privateTimer(JSON.parse(JSON.stringify(t)),0,20000),privateTimer(t,0,20000));
});
test("legal commit bonus caps budget; exclusion of no-op, proposals, phase advances, automatic or wrong-actor commands",()=>{
 let s=state({roads:{}}),t=reconcileTimers(null,s,0,human);
 function commit(type,now,patch={},actor=0,automatic=false,action={}){
  const before=s;s={...s,revision:s.revision+1,...patch};
  t=reconcileTimers(t,s,now,human,{before,command:{actor,action:{type,...action}},automatic});
 }
 commit("road",1000,{roads:{a:0}});assert.equal(t.main.deadline,301000);
 commit("road",50000,{roads:{a:0,b:0}});assert.equal(t.main.deadline,331000);
 for(const type of ["offer","counter","accept","reject","decline","cancel","end","discoveryEndMovement","discoverySelectRover","discoveryFinishRover","freightFinish","invasionFinish"]){
  const deadline=t.main.deadline;commit(type,60000,{dummy:type});assert.equal(t.main.deadline,deadline,type);
 }
 commit("progressChoose",70000,{dummy:"advance"},0,false,{target:"done"});assert.equal(t.main.deadline,331000);
 commit("road",80000,{},0);assert.equal(t.main.deadline,331000);
 commit("road",80000,{dummy:"auto"},0,true);assert.equal(t.main.deadline,331000);
 commit("road",80000,{dummy:"other"},1);assert.equal(t.main.deadline,331000);
});
test("trade timers simultaneous, independent, auto-reject and actual completed trade bonus regardless of settlement trigger",()=>{
 let s=state(),t=reconcileTimers(null,s,100,human);
 const offer={...s,phase:"trade",revision:1,offer:{responses:{}}};
 t=reconcileTimers(t,offer,10000,human,{before:s,command:{actor:0,action:{type:"offer"}}});
 assert.equal(t.main.deadline,300100);assert.equal(t.trade[1].deadline,40000);assert.equal(t.trade[2].deadline,40000);
 assert.equal(privateTimer(t,1,10001).kind,"trade");
 const one={...offer,revision:2,offer:{responses:{1:{type:"accept"}}}};
 reconcileTimers(t,one,20000,human,{before:offer,command:{actor:1,action:{type:"accept"}}});
 assert.equal(t.trade[1],undefined);assert.equal(t.trade[2].deadline,40000);
 const done={...one,revision:3,offer:null,phase:"action",lastTrade:{revision:3}};
 const copy=structuredClone(t);reconcileTimers(t,done,40000,human,{before:one,command:{actor:2,action:{type:"reject"}}});
 assert.equal(t.main.deadline,330100);assert.deepEqual(t.trade,{});
 reconcileTimers(copy,done,40000,human,{before:one,command:{actor:2,action:{type:"reject"}},automatic:true});assert.equal(copy.main.deadline,330100);
 const rejected=structuredClone(copy);rejected.main.deadline=300100;reconcileTimers(rejected,{...done,lastTrade:undefined},40000,human,{before:one,command:{actor:2,action:{type:"reject"}},automatic:true});assert.equal(rejected.main.deadline,300100);
 const late=structuredClone(copy);late.main.deadline=40000;reconcileTimers(late,done,40000,human,{before:one,command:{actor:2,action:{type:"reject"}},automatic:true});assert.equal(late.main.deadline,40000);
 const bot=structuredClone(copy);bot.main.deadline=300100;reconcileTimers(bot,done,40000,id=>id===0,{before:offer,command:{actor:1,action:{type:"accept"}},automatic:true});assert.equal(bot.main.deadline,330100);
});
test("mandatory simultaneous clock pauses active; independent responses do not reset; reconnect preserves all clocks",()=>{
 const s=state(),t=reconcileTimers(null,s,0,human);
 const discard={...s,phase:"discard",owed:{0:4,1:4,2:4}};
 reconcileTimers(t,discard,100000,human);
 assert.equal(t.main.deadline,null);assert.equal(t.main.remaining,200000);
 assert.equal(t.mandatory[1].deadline,130000);assert.equal(t.mandatory[2].deadline,130000);
 assert.deepEqual(privateTimer(t,0,120000),{kind:"main",deadline:null,remaining:200000,frozen:true,serverNow:120000});
 const replied={...discard,owed:{0:4,2:4}};
 reconcileTimers(t,replied,110000,human);
 assert.equal(t.mandatory[1],undefined);assert.equal(t.mandatory[2].deadline,130000);
 reconcileTimers(t,replied,120000,human);
 reconcileTimers(t,{...replied,owed:{0:4}},130000,human);
 assert.equal(t.main.deadline,330000);assert.equal(t.main.remaining,200000);
});
test("out-of-turn bot does not create human clock or resume main prematurely; replacement cannot get private clock",()=>{
 const s=state(),t=reconcileTimers(null,s,0,id=>id===0||id===1);
 const progress={...s,phase:"progress",progressFlow:{actor:1,id:"progress:1"}};
 reconcileTimers(t,progress,1000,id=>id===0||id===1);
 assert.equal(privateTimer(t,1,1001).kind,"mandatory");assert.equal(t.main.deadline,null);
 reconcileTimers(t,progress,2000,id=>id===0);
 assert.equal(privateTimer(t,1,2000),null);assert.equal(t.main.deadline,null);assert.equal(nextTimerDeadline(t),Infinity);
 reconcileTimers(t,s,3000,id=>false);assert.equal(privateTimer(t,0,3000),null);
});
test("normal roll starts fresh main, pre-roll progress retains the original roll deadline",()=>{
 let s=state({phase:"roll"}),t=reconcileTimers(null,s,0,human);
 assert.deepEqual(privateTimer(t,0,0),{kind:"roll",deadline:ROLL_MS,remaining:ROLL_MS,frozen:false,serverNow:0});
 const next={...s,phase:"progress",revision:1,progressFlow:{actor:0,id:"progress:0"}};
 reconcileTimers(t,next,1000,human,{before:s,command:{actor:0,action:{type:"playProgress"}}});assert.equal(t.roll.deadline,ROLL_MS);
 s={...next,phase:"action",revision:2,lastRoll:{revision:2}};
 reconcileTimers(t,s,2000,human,{before:next,command:{actor:0,action:{type:"progressChoose",target:"1:3"}}});
 assert.equal(t.roll,null);assert.equal(t.main.deadline,302000);
});
const open=(s)=>{
 let t=reconcileTimers(null,s,0,human),now=0;
 while(s.phase!=="roll"&&s.revision<100){
  const due=nextTimerDeadline(t);assert.ok(Number.isFinite(due),s.phase);
  assert.equal(dueTimerAction(t,s,due-1,human),null,s.phase);
  const next=dueTimerAction(t,s,due,human);assert.ok(next,s.phase);
  const key=t.key,seat=s.active,before=s,action=next.action;
  [s,t]=run(s,t,action,due,next.actor,true,seeded(s.revision+191));
  if(s.phase==="roll"||s.active!==seat||s.queue?.length!==before.queue?.length||before.phase==="start"||before.phase==="station")assert.notEqual(t.key,key);
  else if(before.phase==="initialHabitat"&&s.phase==="initialRoad")assert.equal(t.main.expired,true);
  // Continue already-expired placement within same logical turn.
  while(t.main?.expired&&s.phase!=="roll"){
   const a=dueTimerAction(t,s,due,human);if(!a)break;[s,t]=run(s,t,a.action,due,a.actor,true,seeded(s.revision+191));
  }
  now=due;
 }
 assert.equal(s.phase,"roll");
 return [s,t,now];
};
test("actual base and Discovery setup, opening roll and full paired turn expiry",()=>{
 for(const s0 of [create({seats:5,mode:"variable",fair:true},seeded(17)),createIsolatedV6({gameType:"discovery",scenarioId:"new-horizons",seats:5,mode:"variable",rulesetVersion:1,mapRevision:2027},seeded(17))]){
  let [s,t,now]=open(s0);
  const due=nextTimerDeadline(t);assert.equal(due,now+ROLL_MS);
  const a=dueTimerAction(t,s,due,human);assert.deepEqual(a.action,{type:"roll"});
  // Fixed 2+2, no seven. Expire the active main clock after roll.
  [s,t]=run(s,t,a.action,due,a.actor,true,()=>1);
  assert.equal(s.phase,"action");assert.equal(t.main.deadline,due+MAIN_MS);
  const active=s.active,turn=s.turn;
  now=t.main.deadline;
  for(let attempt=0;attempt<10&&s.turn===turn;attempt++){
   const a=dueTimerAction(t,s,now,human);assert.ok(a,s.phase);
   [s,t]=run(s,t,a.action,now,a.actor,true);
  }
  assert.notEqual(s.active,active);assert.equal(s.turn,turn+1);assert.equal(s.role,"secondary");
  assert.equal(t.main.expired,false);assert.equal(t.main.deadline,now+MAIN_MS);
 }
});
test("actual trade deadline rejects each recipient without waiting for one another",()=>{
 let [s,t,now]=open(create({seats:3,mode:"variable",fair:true},seeded(18)));
 const active=s.active;
 [s,t]=run(s,t,{type:"roll"},now+=1000,active,false,()=>1);
 assert.equal(s.phase,"action");
 for(const p of s.players){p.hand.P=2;p.hand.W=2;} // legal deterministic stock fixture
 [s,t]=run(s,t,{type:"offer",give:{P:1},want:{W:1}},now+=1000);
 const due=now+RESPONSE_MS;
 assert.equal(dueTimerAction(t,s,due-1,human),null);
 const pending=s.players.filter(p=>p.id!==active).map(p=>p.id);
 for(const id of pending){const a=dueTimerAction(t,s,due,human);assert.equal(a.actor,id);assert.equal(a.reason,"trade");assert.equal(a.action.type,"reject");[s,t]=run(s,t,a.action,due,id,true);}
 assert.equal(s.phase,"action");assert.deepEqual(t.trade,{});
});

test("all supported profile/seat/layout openings resolve legally with expired placement clocks",()=>{
 let count=0;
 const profiles=[{gameType:"base",make:create},{gameType:"ascendancy",make:create},
 ...scenarios.map(p=>({gameType:"frontier",scenarioId:p.id,mapRevision:2025,make:create})),
 ...v4Scenarios.map(p=>({gameType:p.gameType,scenarioId:p.id,mapRevision:p.mapRevision,maxSeats:p.maxSeats,make:createIsolatedV4})),
 ...prosperityScenarios.map(p=>({gameType:"prosperity",scenarioId:p.id,mapRevision:p.mapRevision,make:createIsolatedV5})),
 ...discoveryScenarios.map(p=>({gameType:"discovery",scenarioId:p.id,mapRevision:2027,make:createIsolatedV6}))];
 for(const {make,maxSeats=6,...cfg} of profiles)for(const seats of [3,4,5,6].filter(n=>n<=maxSeats))for(const mode of options(cfg.gameType,seats,cfg.scenarioId)){
  const config={...cfg,seats,mode,rulesetVersion:1,fair:true};
  let s=make(config,seeded(71)),t=reconcileTimers(null,s,0,human),n=0,clock=0;
  const label=[cfg.gameType,cfg.scenarioId,seats,mode].join(":");
  // Force every setup and initial-roll deadline, not a bot shortcut.
  while(s.phase!=="roll"&&n++<120){
   const now=clock=Math.max(clock,nextTimerDeadline(t,s,human));assert.ok(Number.isFinite(now),label+":"+s.phase);
   const due=dueTimerAction(t,s,now,human);assert.ok(due,label+":"+s.phase);
   [s,t]=run(s,t,due.action,now,due.actor,true,seeded(s.revision+191));
  }
  assert.equal(s.phase,"roll",label);assert.equal(t.roll.actor,s.active,label);count++;
 }
 assert.ok(count>=146,String(count));console.log("actual timer-expired openings:",count);
});

test("actual trade timeout delayed wake processes earlier deadline first; exact tie cancels first",()=>{
 let [s,t,now]=open(create({seats:3,mode:"variable",fair:true},seeded(18)));
 [s,t]=run(s,t,{type:"roll"},now+=1000,s.active,false,()=>1);
 const deadline=t.main.deadline;
 for(const p of s.players){p.hand.P=2;p.hand.W=2;}
 [s,t]=run(s,t,{type:"offer",give:{P:1},want:{W:1}},deadline-RESPONSE_MS);
 assert.equal(dueTimerAction(structuredClone(t),s,deadline,human).action.type,"cancel");
 const earlier=structuredClone(t);for(const c of Object.values(earlier.trade))c.deadline--;
 assert.equal(dueTimerAction(earlier,s,deadline,human).action.type,"reject");
 assert.equal(earlier.main.expired,false);
});
test("roll can freeze for a mandatory pre-roll blocker; expired main wake becomes immediate after blocker clears",()=>{
 const s=state({phase:"roll"}),t=reconcileTimers(null,s,0,human),block={...s,phase:"progress",progressFlow:{id:"x",actor:1}};
 reconcileTimers(t,block,5000,human);
 assert.equal(t.roll.deadline,null);assert.equal(t.roll.remaining,5000);assert.equal(nextTimerDeadline(t,block,human),35000);
 reconcileTimers(t,s,35000,human);assert.equal(t.roll.deadline,40000);
 const main=state(),u=reconcileTimers(null,main,0,human);
 u.main.expired=true;u.main.remaining=0;u.main.deadline=null;
 const blocked={...main,phase:"decision",decisions:{pending:{queue:[{id:"x",actor:1}]}}};
 reconcileTimers(u,blocked,300000,human);
 assert.equal(nextTimerDeadline(u,blocked,human),330000);
 reconcileTimers(u,main,330000,human);
 assert.equal(nextTimerDeadline(u,main,human),0);
});

import {catalogue} from "../src/rules/progress.js";
import {deal} from "../src/rules/card-stock.js";
import {boardFor} from "../src/rules/world.js";
import {geometry} from "../src/rules/frontier.js";
import {prosperityMap} from "../src/prosperity-maps.js";
import {surveyProduction} from "../src/rules/prosperity/survey.js";
import {graph6,adjacentEdges,openEdge,unknownAt} from "../src/rules/discovery/geometry.js";
import {enqueue} from "../src/rules/decisions.js";
function fund(s,id,bundle){for(const [k,n] of Object.entries(bundle)){s.players[id].hand[k]+=n;s.bank[k]-=n;}}
function advanced(){const s=create({gameType:"ascendancy",rulesetVersion:1,seats:3,mode:"fixed"},seeded(302));s.phase="action";s.active=0;return s;}
function give(s,id,kind){
 const def=catalogue.find(d=>d.key===kind),pile=s.progressStock.piles[def.pile],i=pile.findIndex(k=>s.progressStock.cards[k].key===kind);
 assert.ok(i>=0,kind);const [cardId]=pile.splice(i,1);pile.unshift(cardId);assert.ok(deal(s.progressStock,id,def.pile));return cardId;
}
function play(s,kind,id=s.active){return step(s,command(s,{type:"playProgress",cardId:give(s,id,kind)},id),()=>0);}
function choose(s,target,id=s.progressFlow.actor){const a=legal(s,id).find(a=>a.type==="progressChoose"&&a.target===String(target));assert.ok(a);return step(s,command(s,a,id),()=>0);}
function timeout(s,t,now,reason,actor){
 const due=dueTimerAction(t,s,now,human);assert.ok(due,s.phase);assert.equal(due.reason,reason);assert.equal(due.actor,actor);
 return run(s,t,due.action,now,due.actor,true,()=>0);
}
test("actual simultaneous discard and Resource Hub choices, including partial hub response keeps deadline",()=>{
 let s=create({seats:3,mode:"fixed"},seeded(10));s.phase="roll";s.active=0;fund(s,0,{P:8});fund(s,1,{W:8});fund(s,2,{F:8});
 let t=reconcileTimers(null,s,0,human),dice=[2,3];
 [s,t]=run(s,t,{type:"roll"},100,0,false,()=>dice.shift());
 assert.equal(s.phase,"discard");assert.equal(t.main.deadline,null);
 for(const id of [1,2])[s,t]=timeout(s,t,30100,"mandatory",id);
 assert.equal(s.phase,"discard");assert.equal(t.main.deadline,330100);
 [s,t]=timeout(s,t,330100,"main",0);assert.equal(s.phase,"pirate");
 [s,t]=timeout(s,t,330100,"main",0);assert.equal(s.phase,"action");
 [s,t]=timeout(s,t,330100,"main",0);assert.equal(s.phase,"roll");
 s=create({gameType:"frontier",scenarioId:"beyond-the-outpost",mode:"fixed",seats:3},()=>0);s.phase="roll";s.active=0;
 const g=geometry(s),i=s.tiles.findIndex(tile=>tile.resource==="hub");
 s.tiles[i].number=6;s.buildings[g.tiles[i].corners[0]]={owner:1,kind:"base"};s.buildings[g.tiles[i].corners[3]]={owner:2,kind:"habitat"};
 t=reconcileTimers(null,s,0,human);[s,t]=run(s,t,{type:"roll"},100,0,false,()=>2);
 assert.equal(s.phase,"hub");assert.equal(t.main.deadline,null);
 [s,t]=timeout(s,t,30100,"mandatory",1);
 assert.equal(t.mandatory[1].deadline,30100);[s,t]=timeout(s,t,30100,"mandatory",1);
 assert.equal(t.mandatory[1],undefined);[s,t]=timeout(s,t,30100,"mandatory",2);
 assert.equal(s.phase,"action");assert.ok(t.main.deadline>30100);
});
test("actual progression mandatory Solidarity, Disruption, supply return, overflow, Defection and retreat",()=>{
 for(const kind of ["solidarity","disruption"]){
  let s=advanced();s.players[1].points=3;s.players[2].points=2;fund(s,1,{M:2,fuel:3});fund(s,2,{F:2});
  s=play(s,kind);let t=reconcileTimers(null,s,0,human);assert.equal(t.main.deadline,null);
  [s,t]=timeout(s,t,30000,"mandatory",1);assert.equal(t.mandatory[2].deadline,60000);
  [s,t]=timeout(s,t,60000,"mandatory",2);assert.equal(s.phase,"action");assert.ok(t.main.deadline>60000);
 }
 let s=advanced();fund(s,0,{P:2});fund(s,1,{fuel:1});s=play(s,"supply-exchange");s=choose(s,1);s=choose(s,"P");let t=reconcileTimers(null,s,0,human);
 assert.equal(s.progressFlow.kind,"return-commodity");[s,t]=timeout(s,t,30000,"mandatory",1);
 assert.equal(s.players[0].hand.fuel,1);
 s=advanced();for(const k of ["control","efficiency","fortification","recalibration"])give(s,1,k);s.players[1].tracks.research=1;s.phase="roll";
 const top=s.progressStock.piles.research,i=top.findIndex(k=>!s.progressStock.cards[k].publicAward);top.unshift(...top.splice(i,1));let draws=[0,0,0];
 t=reconcileTimers(null,s,0,human);[s,t]=run(s,t,{type:"roll"},100,0,false,()=>draws.shift());assert.equal(s.progressFlow.card,"overflow");
 [s,t]=timeout(s,t,30100,"mandatory",1);assert.equal(s.phase,"action");
 s=advanced();const v=boardFor(3).vertices[0],inc=boardFor(3).incident[v];
 s.roads[inc[0].id]=0;s.roads[inc[1].id]=1;s.units[v]={id:"unit-fixture",owner:1,rank:1,ready:false};
 s=play(s,"displacement");s=choose(s,v);t=reconcileTimers(null,s,0,human);
 [s,t]=timeout(s,t,30000,"mandatory",1);assert.equal(s.phase,"action");
 s=advanced();s.units[v]={id:"unit-other",owner:1,rank:2,ready:true};const v2=boardFor(3).vertices[3];s.roads[boardFor(3).incident[v2][0].id]=0;
 s=play(s,"defection");s=choose(s,1);t=reconcileTimers(null,s,0,human);
 [s,t]=timeout(s,t,30000,"mandatory",1);assert.equal(s.progressFlow.actor,0);assert.equal(defaultTimerAction(s,0).target,"done");
});
test("actual Carrier bidding voting placement, Sample pass, freight and Occupation movement can all expire",()=>{
 const make=(scenarioId,mapRevision=2026)=>{let s=createIsolatedV5({gameType:"prosperity",scenarioId,seats:3,mode:"variable",rulesetVersion:1,mapRevision},seeded(73));s.active=0;s.turn=1;s.phase="action";return s;};
 let s=make("trade-routes");s.scenario.carriers.collected=true;for(const p of s.players)fund(s,p.id,{O:3,F:2});let t=reconcileTimers(null,s,0,human);
 [s,t]=timeout(s,t,300000,"main",0);assert.equal(s.phase,"prosperity");
 assert.equal(defaultTimerAction(s,0).oxygen,0);
 // Deliberate active bid before other recipients' deadlines, then pass both.
 let a=legal(s,0).find(a=>a.oxygen===1&&a.food===0);[s,t]=run(s,t,a,300000,0,true);
 [s,t]=timeout(s,t,330000,"mandatory",1);[s,t]=timeout(s,t,360000,"mandatory",2);
 assert.equal(defaultTimerAction(s,0).type,"carrierPlace");[s,t]=timeout(s,t,360000,"main",0);assert.equal(s.phase,"roll");
 s=make("trade-routes");s.scenario.carriers.collected=true;for(const p of s.players)fund(s,p.id,{O:3,F:2});t=reconcileTimers(null,s,0,human);
 [s,t]=run(s,t,{type:"end"},100);
 for(let id=0;id<3;id++){a=legal(s,id).find(a=>a.oxygen===1&&a.food===0);[s,t]=run(s,t,a,200+id,id);}
 assert.equal(defaultTimerAction(s,0).type,"carrierVote");
 [s,t]=run(s,t,defaultTimerAction(s,0),300,0);
 [s,t]=timeout(s,t,30300,"mandatory",1);[s,t]=timeout(s,t,60300,"mandatory",2);assert.equal(s.phase,"roll");
 s=make("field-survey",2027);const site=prosperityMap(s.config,s.layout).public.surveySites[0],x=s.scenario.survey;
 x.hands[1]=Array.from({length:7},(_,i)=>({id:"h"+i,value:1}));x.pool=[{id:"next",value:3}];s.buildings[site.vertices[0]]={owner:1,kind:"base"};assert.ok(surveyProduction(s,site.number,()=>0));
 t=reconcileTimers(null,s,0,human);assert.equal(defaultTimerAction(s,1).token,"pass");[s,t]=timeout(s,t,30000,"mandatory",1);assert.equal(s.phase,"action");
 s=make("freight");const m=prosperityMap(s.config,s.layout),h=s.scenario.freight.haulers[0];h.position=Object.values(m.public.facilitySites)[0].spokes[0];t=reconcileTimers(null,s,0,human);
 [s,t]=timeout(s,t,300000,"main",0);assert.equal(defaultTimerAction(s,0).type,"freightFinish");[s,t]=timeout(s,t,300000,"main",0);assert.equal(s.phase,"roll");
 s=make("marauder-invasion");const mm=prosperityMap(s.config,s.layout);const post=mm.graph.tiles.find(tile=>tile.id===mm.public.guardianPosts[0]).sides[0];s.scenario.invasion.guardians[post]={owner:0,rank:1,ready:false};
 t=reconcileTimers(null,s,0,human);[s,t]=timeout(s,t,300000,"main",0);assert.equal(defaultTimerAction(s,0).type,"invasionMove");
 [s,t]=timeout(s,t,300000,"main",0);assert.equal(defaultTimerAction(s,0).type,"invasionFinish");[s,t]=timeout(s,t,300000,"main",0);assert.equal(s.phase,"roll");
});
test("actual Discovery compulsory transit and pending fog reveal complete before expiration ends movement",()=>{
 for(const kind of ["transit","reveal"]){
  let [s,t]=open(createIsolatedV6({gameType:"discovery",scenarioId:"new-horizons",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027},seeded(271)));
  const actor=s.active,g=graph6(s),r=Object.values(s.discovery.rovers).find(r=>r.owner===actor),other=Object.values(s.discovery.rovers).filter(r=>r.owner!==actor);
  let from,target;
  if(kind==="transit"){
   from=Object.keys(g.edges).find(e=>openEdge(s,g,e)&&adjacentEdges(g,e).some(k=>openEdge(s,g,k)&&!unknownAt(s,g,k).length&&adjacentEdges(g,k).some(z=>z!==e&&openEdge(s,g,z)&&!unknownAt(s,g,z).length)));
   target=adjacentEdges(g,from).find(k=>openEdge(s,g,k)&&!unknownAt(s,g,k).length&&adjacentEdges(g,k).some(z=>z!==from&&openEdge(s,g,z)&&!unknownAt(s,g,z).length));other.forEach(x=>x.edge=target);
  }else{
   target=Object.keys(g.edges).find(e=>openEdge(s,g,e)&&unknownAt(s,g,e).length>=2&&adjacentEdges(g,e).some(k=>openEdge(s,g,k)));from=adjacentEdges(g,target).find(e=>openEdge(s,g,e));
  }
  r.edge=from;s.phase="action";t=reconcileTimers(null,s,0,human);
  [s,t]=run(s,t,{type:"end"},100);
  [s,t]=run(s,t,legal(s,actor).find(a=>a.type==="discoverySelectRover"&&a.rover===r.id),200);
  [s,t]=run(s,t,legal(s,actor).find(a=>a.type==="discoveryMove"&&a.to===target),300);
  assert.equal(defaultTimerAction(s,actor).type,kind==="transit"?"discoveryMove":"discoveryReveal");
  const now=t.main.deadline;[s,t]=timeout(s,t,now,"main",actor);
  assert.equal(defaultTimerAction(s,actor).type,"discoveryEndMovement");
  [s,t]=timeout(s,t,now,"main",actor);assert.notEqual(s.active,actor);assert.equal(s.phase,"roll");
 }
});

test("actual Research fallback, Marauder reward and downgrade, Guardian retreat, v4 Supply Pod effect",()=>{
 let s=advanced();s.phase="roll";s.players[1].tracks.research=3;let t=reconcileTimers(null,s,0,human),tape=[0,0,1];
 [s,t]=run(s,t,{type:"roll"},100,0,false,()=>tape.shift());assert.equal(s.phase,"decision");
 assert.equal(t.mandatory[1].deadline,30100);[s,t]=timeout(s,t,30100,"mandatory",1);assert.equal(s.phase,"action");
 const [a,b,c,d,e,f]=boardFor(3).vertices;
 s=advanced();s.phase="roll";s.raid.position=6;s.buildings[a]={owner:0,kind:"base"};s.buildings[b]={owner:1,kind:"base"};
 s.units[c]={owner:0,rank:1,ready:true};s.units[d]={owner:1,rank:1,ready:true};t=reconcileTimers(null,s,0,human);tape=[0,0,4];
 [s,t]=run(s,t,{type:"roll"},100,0,false,()=>tape.shift()??0);assert.equal(s.phase,"decision");assert.equal(s.decisions.pending.queue[0].actor,0);
 [s,t]=run(s,t,legal(s,0)[0],200,0,false,()=>0);assert.equal(t.mandatory[1].deadline,30200);
 [s,t]=timeout(s,t,30200,"mandatory",1);assert.equal(s.phase,"action");
 s=advanced();s.phase="roll";s.raid.position=6;
 s.buildings[a]={owner:0,kind:"base",baseTrack:"commerce"};for(const name of [b,c])s.buildings[name]={owner:1,kind:"base"};s.buildings[d]={owner:2,kind:"base"};
 s.units[e]={owner:1,rank:1,ready:true};s.units[f]={owner:2,rank:2,ready:true};t=reconcileTimers(null,s,0,human);tape=[0,0,4];
 [s,t]=run(s,t,{type:"roll"},100,0,false,()=>tape.shift()??0);assert.equal(s.decisions.pending.queue[0].actor,1);
 [s,t]=timeout(s,t,30100,"mandatory",1);assert.equal(Object.values(s.buildings).filter(b=>b.owner===1&&b.kind==="base").length,1);
 s=advanced();const board=boardFor(3),edges=board.graph.perimeter.slice(0,6).map(id=>board.graph.edges.get(id)),
  nodes=edges.slice(1).map((e,i)=>e.ends.find(v=>edges[i].ends.includes(v)));
 for(const edge of edges)s.roads[edge.id]=0;
 s.units[nodes[0]]={owner:0,rank:2,ready:true};s.units[nodes[2]]={owner:1,rank:1,ready:true,id:"return"};s.roads[edges[3].id]=1;
 t=reconcileTimers(null,s,0,human);[s,t]=run(s,t,{type:"relocate",vertex:nodes[0],to:nodes[2]},500,0,false);
 assert.equal(s.phase,"retreat");assert.equal(t.main.deadline,null);[s,t]=timeout(s,t,30500,"mandatory",1);assert.equal(s.phase,"action");assert.equal(s.units[nodes[3]].id,"return");
 s=createIsolatedV4({gameType:"dominion",scenarioId:"deep-frontier",seats:3,mode:"variable",mapRevision:2021,rulesetVersion:1},seeded(53));s.phase="action";s.active=0;fund(s,0,{P:3,O:3,M:2});
 const g=geometry(s),p=s.scenario.pods;let action,pod;
 search:for(const [v,id] of Object.entries(p.unclaimed))for(const e of g.incident[v]){
  const other=g.edges[e].ends.find(w=>w!==v);s.buildings[other]={owner:0,kind:"habitat"};
  action=legal(s,0).find(a=>["road","rover"].includes(a.type)&&a.edge===e);if(action){pod=id;break search;}
  delete s.buildings[other];
 }
 assert.ok(action);p.stock[pod]="routes";t=reconcileTimers(null,s,0,human);[s,t]=run(s,t,action,100);
 assert.equal(s.phase,"effect");assert.equal(defaultTimerAction(s,0).target,"secure");
 const now=t.main.deadline;[s,t]=timeout(s,t,now,"main",0);assert.ok(s.scenario.pods.secured[0].includes(pod));
 while(s.phase==="effect")[s,t]=timeout(s,t,now,"main",0);
 assert.equal(s.phase,"action");[s,t]=timeout(s,t,now,"main",0);assert.notEqual(s.active,0);
});

test("actual Canyon protection decision and Occupation displaced-retreat blocker; disconnected single legal action then end",()=>{
 let s=createIsolatedV5({gameType:"prosperity",scenarioId:"canyon-defense",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2026},seeded(71));s.active=0;s.phase="roll";s.raid.position=6;
 const g=geometry(s),vs=Object.keys(g.vertices);s.buildings[vs[0]]={owner:0,kind:"base",baseTrack:"commerce"};s.buildings[vs[1]]={owner:1,kind:"base"};
 s.scenario.credits.balances[1]=5;let t=reconcileTimers(null,s,0,human),tape=[0,0,4];
 [s,t]=run(s,t,{type:"roll"},10,0,false,()=>tape.shift()??0);assert.equal(s.phase,"decision");assert.equal(s.decisions.pending.queue[0].actor,1);
 assert.ok(legal(s,1).some(a=>a.target.startsWith("protect|")));[s,t]=timeout(s,t,30010,"mandatory",1);assert.equal(s.phase,"action");
 s=createIsolatedV5({gameType:"prosperity",scenarioId:"marauder-siege",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2026},seeded(71));s.active=0;s.phase="action";s.turn=1;
 const m=prosperityMap(s.config,s.layout),posts=new Set(m.graph.tiles.filter(tile=>m.public.guardianPosts.includes(tile.id)).flatMap(tile=>tile.sides));
 const from=Object.values(m.graph.edges).find(edge=>!posts.has(edge.id)&&edge.ends.some(v=>m.graph.incident[v].some(e=>e!==edge.id&&!posts.has(e))));
 const to=from.ends.flatMap(v=>m.graph.incident[v]).find(e=>e!==from.id&&!posts.has(e));
 s.scenario.invasion.guardians[from.id]={owner:0,rank:2,ready:true};s.scenario.invasion.guardians[to]={owner:1,rank:1,ready:true};
 t=reconcileTimers(null,s,0,human);[s,t]=run(s,t,{type:"end"},10);
 const attack=legal(s,0).find(a=>a.displace&&a.to===to);assert.ok(attack);
 [s,t]=run(s,t,attack,20);assert.equal(s.prosperityFlow.queue[0].kind,"invasion-retreat");assert.equal(t.main.deadline,null);
 [s,t]=timeout(s,t,30020,"mandatory",1);assert.equal(s.prosperityFlow.queue[0].kind,"invasion-move");
 let [base,clock,now]=open(create({seats:3,mode:"variable",fair:true},seeded(45)));
 const actor=base.active;[base,clock]=run(base,clock,{type:"roll"},now+=1000,actor,false,()=>1);
 fund(base,actor,{P:3,M:3,O:3,F:3,W:3});assert.ok(legal(base,actor).some(a=>["road","buy","habitat","base"].includes(a.type)));
 now=clock.main.deadline;
 const due=dueTimerAction(clock,base,now,human,id=>id===actor);assert.equal(due.reason,"main");assert.notEqual(due.action.type,"end");assert.equal(clock.main.awayMove,true);
 [base,clock]=run(base,clock,due.action,now,actor,true);
 assert.equal(clock.main.expired,true);assert.equal(clock.main.awayMove,true);
 const end=dueTimerAction(clock,base,now,human,id=>id===actor);assert.equal(end.action.type,"end");
 [base,clock]=run(base,clock,end.action,now,actor,true);assert.notEqual(base.active,actor);
});

test("actual Survey Expedition Sample-purchased bonus movement cannot refill or extend an expired logical turn",()=>{
 let [s,t]=open(createIsolatedV6({gameType:"discovery",scenarioId:"survey-expedition",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027},seeded(47)));
 const actor=s.active,x=s.scenario.survey;s.phase="action";
 while(x.hands[actor].reduce((n,c)=>n+c.value,0)<7){const i=x.pool.findIndex(c=>c.value===3);assert.ok(i>=0);x.hands[actor].push(x.pool.splice(i,1)[0]);}
 t=reconcileTimers(null,s,0,human);
 const a=legal(s,actor).find(a=>a.type==="sampleRedeem"&&a.reward==="movement");assert.ok(a);
 [s,t]=run(s,t,a,150000);assert.equal(s.discovery.bonusRovers.length,1);assert.equal(t.main.deadline,330000);
 const key=t.key;
 [s,t]=timeout(s,t,330000,"main",actor);assert.equal(s.phase,"movement");assert.equal(t.main.expired,true);assert.equal(t.key,key);
 [s,t]=timeout(s,t,330000,"main",actor);assert.equal(s.phase,"movement");assert.equal(s.discovery.bonusRovers.length,0);assert.equal(t.main.expired,true);assert.equal(t.key,key);
 [s,t]=timeout(s,t,330000,"main",actor);assert.notEqual(s.active,actor);assert.equal(s.phase,"roll");assert.equal(t.roll.deadline,340000);
});

test("actual Grand Discovery repeated cargo transfers and swaps earn one bonus per physical item per logical turn",()=>{
 let [s,t]=open(createIsolatedV6({gameType:"discovery",scenarioId:"grand-discovery",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027},seeded(271)));
 const actor=s.active;s.phase="action";fund(s,actor,{P:5,M:5,O:5,F:5,W:5});t=reconcileTimers(null,s,0,human);
 const build=type=>legal(s,actor).find(a=>a.type===type);
 [s,t]=run(s,t,build("buildCrew"),0);[s,t]=run(s,t,build("buildCrew"),0);
 const roverBuild=build("buildDiscoveryRover");assert.ok(roverBuild);
 [s,t]=run(s,t,roverBuild,0);
 const rover=Object.values(s.discovery.rovers).find(r=>r.owner===actor&&!r.cargo.length),vertex=roverBuild.vertex;
 const [a,b]=s.discovery.depots[vertex].cargo.map(c=>c.id);assert.ok(a&&b&&a!==b);
 [s,t]=run(s,t,{type:"end"},0);[s,t]=run(s,t,legal(s,actor).find(a=>a.type==="discoverySelectRover"&&a.rover===rover.id),0);
 const transfer=id=>legal(s,actor).find(x=>x.type==="discoveryTransfer"&&x.cargo===id&&x.vertex===vertex);
 const swap=()=>legal(s,actor).find(x=>x.type==="discoverySwap"&&x.vertex===vertex);
 // Automatic/invalid commands cannot acquire timer credit. In this separate
 // branch a swap containing two novel tokens awards only one bonus.
 {
  let [auto,at]=run(s,JSON.parse(JSON.stringify(t)),transfer(a),1000,actor,true);
  assert.equal(at.main.deadline,300000);assert.equal(at.main.creditedCargo,undefined);
  const illegal={...transfer(a),cargo:"invalid"};assert.throws(()=>step(auto,command(auto,illegal,actor),()=>0));
  const aSwap=legal(auto,actor).find(x=>x.type==="discoverySwap"&&x.vertex===vertex);
  [auto,at]=run(auto,at,aSwap,100000);assert.equal(at.main.deadline,330000);assert.deepEqual(new Set(at.main.creditedCargo),new Set([a,b]));
  const reverse=legal(auto,actor).find(x=>x.type==="discoverySwap"&&x.vertex===vertex);
  [auto,at]=run(auto,at,reverse,130000);assert.equal(at.main.deadline,330000);
 }
 // The first movement at 29s earns its one bonus even on an almost full clock.
 [s,t]=run(s,t,transfer(a),29000);assert.equal(t.main.deadline,329000);assert.deepEqual(t.main.creditedCargo,[a]);
 const originalMovement=s.discovery.rovers[rover.id].remaining;assert.ok(originalMovement>0);
 // Persistence preserves the physical ID and does not allow reverse cargo to refill.
 t=JSON.parse(JSON.stringify(t));
 [s,t]=run(s,t,transfer(a),58000);assert.equal(t.main.deadline,329000);
 [s,t]=run(s,t,transfer(a),87000);assert.equal(t.main.deadline,329000);
 // A swap with one fresh item awards one 30s bonus, marking both items.
 [s,t]=run(s,t,swap(),116000);assert.equal(t.main.deadline,359000);assert.deepEqual(new Set(t.main.creditedCargo),new Set([a,b]));
 for(let now=145000;now<359000;now+=29000){[s,t]=run(s,t,swap(),now);assert.equal(t.main.deadline,359000);assert.equal(s.discovery.rovers[rover.id].remaining,originalMovement);}
 assert.equal(privateTimer(t,actor,358999).remaining,1);assert.equal(dueTimerAction(t,s,358999,human),null);
 [s,t]=timeout(s,t,359000,"main",actor);assert.notEqual(s.active,actor);assert.equal(s.phase,"roll");assert.equal(t.main,null);
 // Complete the other players' real turns, then the same player's next turn.
 let now=359001;while(s.active!==actor){
  const type=s.phase==="roll"?"roll":s.phase==="action"?"end":"discoveryEndMovement";
  [s,t]=run(s,t,legal(s,s.active).find(a=>a.type===type),now++,s.active,true,()=>0);
 }
 [s,t]=run(s,t,{type:"roll"},now++,actor,false,()=>0);
 [s,t]=run(s,t,{type:"end"},now++);
 [s,t]=run(s,t,legal(s,actor).find(a=>a.type==="discoverySelectRover"&&a.rover===rover.id),now++);
 assert.equal(t.main.creditedCargo,undefined);const deadline=t.main.deadline;
 [s,t]=run(s,t,transfer(a),now+30000);assert.equal(t.main.deadline,deadline+30000);assert.deepEqual(t.main.creditedCargo,[a]);
});

test("actual Supply Exchange open/cancel has no timer bonus; only genuine human or automatic completed exchange earns once",()=>{
 for(const auto of [false,true]){
  let s=advanced();fund(s,0,{P:3});fund(s,1,{fuel:1});s=play(s,"supply-exchange");s=choose(s,"done");
  let t=reconcileTimers(null,s,0,human),now=0;
  const originalHands=JSON.stringify(s.players.map(p=>p.hand));
  const open=()=>legal(s,0).find(a=>a.type==="supplyExchange"),choice=(target,actor=0)=>legal(s,actor).find(a=>a.type==="progressChoose"&&a.target===target);
  for(let n=0;n<8;n++){
   [s,t]=run(s,t,open(),now+=14500);assert.equal(t.main.deadline,300000);
   [s,t]=run(s,t,choice("done"),now+=14500);assert.equal(t.main.deadline,300000);
  }
  assert.equal(JSON.stringify(s.players.map(p=>p.hand)),originalHands);assert.deepEqual(s.players[0].supplyPartners,[]);
  [s,t]=run(s,t,open(),240000);assert.equal(t.main.deadline,300000);
  [s,t]=run(s,t,choice("1"),245000);assert.equal(t.main.deadline,300000);
  [s,t]=run(s,t,choice("P"),250000);assert.equal(t.main.deadline,null);assert.equal(t.main.remaining,50000);
  const deadline=t.mandatory[1].deadline;assert.equal(deadline,280000);
  if(auto)[s,t]=timeout(s,t,deadline,"mandatory",1);else [s,t]=run(s,t,choice("fuel",1),260000,1);
  const elapsed=auto?deadline:260000;assert.equal(t.main.deadline,elapsed+80000);assert.equal(s.players[0].hand.fuel,1);assert.equal(s.players[1].hand.P,1);
  // No commodity in the next recipient's hand: no actual transfer, no bonus.
  if(s.phase==="progress"){
   const prior=t.main.deadline;
   [s,t]=run(s,t,choice("2"),elapsed+1000);assert.equal(t.main.deadline,prior);
   [s,t]=run(s,t,choice("P"),elapsed+2000);assert.equal(t.main.deadline,prior);
  }
 }
});
