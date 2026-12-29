import {test} from "node:test";
import assert from "node:assert/strict";
import {create,legal,step,project,replay,inventory} from "../src/rules/engine.js";
import {longest,types,bag,score} from "../src/rules/world.js";
import {geometry,movable,placements} from "../src/rules/frontier.js";
import {decision} from "../src/schedule.js";

const config={gameType:"frontier",scenarioId:"beyond-the-outpost",mode:"fixed",seats:3};
const init=(more={})=>create({...config,...more},()=>0);
const send=(s,action,actor=s.active,draw=()=>0)=>step(s,{version:2,id:"x"+s.revision,
  revision:s.revision,actor,action},draw);
const act=(s,t,id=s.active)=>legal(s,id).find(a=>a.type===t);
const hut=(s,v,owner=0,kind="habitat")=>s.buildings[v]={owner,kind};
const pay=(s,id,k,n)=>{s.players[id].hand[k]+=n;s.bank[k]-=n;};
const open=s=>geometry(s).tiles.find((t,i)=>s.tiles[i].resource==="open"&&t.id!==s.travel);
test("opt-in, version, replay tapes, profile pins and legacy encoding",()=>{
  const s=init();
  assert.deepEqual(replay(s),s);
  assert.equal(create({gameType:"base"}).config.gameType,undefined);
  assert.throws(()=>init({scenarioId:"great-projects"}));
  assert.throws(()=>init({rulesetVersion:99}));
  assert.throws(()=>init({profileId:"wrong"}));
  assert.throws(()=>replay({...s,version:1}));
  assert.throws(()=>replay({...s,initial:[...s.initial,1]}));
  assert.throws(()=>step(s,{version:1}));
  const next=send(s,{type:"start"});
  assert.deepEqual(next,replay(next));
  assert.throws(()=>step(next,next.log[0].command),/Duplicate/);
  assert.throws(()=>step(next,{...next.log[0].command,id:"extra"}),/Stale/);
});
test("coastal setup, typed price, overlap, fresh origin and travel restriction",()=>{
  const s=init(),g=geometry(s);
  const e=Object.values(g.edges).find(e=>e.tiles.length===2&&e.tiles.some(k=>s.tiles.find(t=>t.id===k).resource==="open")&&
    e.tiles.some(k=>s.tiles.find(t=>t.id===k).resource!=="open")&&!e.tiles.includes(s.travel));
  s.phase="initialRoad"; s.queue=[0,1]; s.anchor=e.ends[0]; hut(s,s.anchor);
  const a=legal(s,0).filter(x=>x.edge===e.id);
  assert.deepEqual(a.map(x=>x.type),["road","rover"]);
  assert.equal(send(s,a[1]).rovers[e.id],0);
  s.phase="action";pay(s,0,"P",1);pay(s,0,"O",1);
  const next=send(s,a[1]);
  assert.deepEqual(next.players[0].hand,bag());
  assert.equal(inventory(next,0).rover,14);
  assert.ok(!legal(next,0).some(x=>x.from===e.id||x.edge===e.id));
  assert.throws(()=>send(next,a[0]));
  s.travel=e.tiles.find(k=>s.tiles.find(t=>t.id===k).resource==="open");
  assert.throws(()=>send(s,a[1]));
});
test("mixed trails switch only at own buildings, rival splits scoring but not closure",()=>{
  const s=init(), g=geometry(s), t=open(s), [a,b,c]=t.sides;
  s.travel=null;
  s.roads[a]=0; s.rovers[b]=0;s.rovers[c]=0;
  assert.equal(longest(s,0,g),2);
  hut(s,t.corners[1]);assert.equal(longest(s,0,g),3);
  hut(s,t.corners[3]);hut(s,t.corners[2],1);
  assert.equal(longest(s,0,g),2);
  assert.deepEqual(movable(s,0),[]);
  assert.ok(!placements(s,1,"road").some(x=>x.edge===b));
});
test("loop exceptions, once-per-action movement, origin removal and no phantom bridge",()=>{
  const s=init(),t=open(s);
  s.phase="action";s.travel=null;
  for(const edge of t.sides)s.rovers[edge]=0;
  hut(s,t.corners[0]);
  const moves=movable(s,0);
  assert.ok(moves.length);
  assert.ok(moves.every(m=>[t.sides[0],t.sides[5]].includes(m.from)));
  const next=send(s,moves[0]);
  assert.equal(next.rovers[moves[0].from],undefined);
  assert.equal(next.rovers[moves[0].edge],0);
  assert.deepEqual(movable(next,0),[]);
  s.rovers={[t.sides[0]]:0};
  assert.ok(movable(s,0).every(m=>geometry(s).edges[m.edge].ends.includes(t.corners[0])));
});
test("free pair gates unrelated actions and accepts Rover then Road",()=>{
  let s=init();s.turn=3;s.phase="action";
  const g=geometry(s);
  const v=g.initial.find(v=>{
    hut(s,v);
    const ok=placements(s,0,"rover").length && placements(s,0,"road").length;
    delete s.buildings[v];return ok;
  });
  hut(s,v);s.players[0].cards.push({kind:"roads",turn:1});
  s=send(s,{type:"roads"});assert.equal(s.phase,"freeRoad");
  s=send(s,act(s,"rover")); assert.throws(()=>send(s,{type:"end"}));
  s=send(s,act(s,"road"));assert.equal(s.phase,"action");
  assert.equal(s.used,true);assert.equal(s.fresh.length,1);
});
test("shared fair victim minimum, discard before theft, both pieces and no empty bypass",()=>{
  let s=init();s.phase="roll";
  const t=open(s),g=geometry(s);
  s.rovers[t.sides[0]]=1;
  hut(s,g.tiles.find((x,i)=>s.tiles[i].number && x.id!==s.pirate).corners[0],2);
  pay(s,1,"O",8);pay(s,2,"F",1);s.players[2].losses=1;
  let i=0;s=send(s,{type:"roll"},0,()=>[2,3][i++]);
  assert.equal(s.phase,"discard");assert.deepEqual(legal(s,0),[]);
  s=send(s,{type:"discard",pay:{O:4}},1);
  assert.ok(legal(s,0).every(a=>a.piece==="travel"&&a.victim===1));
  const next=send(s,act(s,"pirate"));
  assert.equal(next.players[1].losses,1);assert.equal(next.players[0].hand.O,1);
  assert.equal(next.pirate,s.pirate);
  s.config.fair=false;
  assert.ok(legal(s,0).some(a=>a.piece==="land"&&a.victim===2));
});
test("hub choices are recipient-only, split, private, order-independent and conserved",()=>{
  const s=init(),g=geometry(s), i=s.tiles.findIndex(t=>t.resource==="hub");
  s.phase="roll";s.tiles[i].number=6;
  hut(s,g.tiles[i].corners[0],1,"base");hut(s,g.tiles[i].corners[3],2);
  const next=send(s,{type:"roll"},0,()=>2);
  assert.equal(next.phase,"hub");assert.equal(decision(project(next)),1);
  assert.deepEqual(legal(next,0),[]);
  const pick=(x,id,resource)=>send(x,{type:"hub",resource},id);
  assert.throws(()=>pick(next,0,"M"));
  const a=pick(next,1,"M"), b=pick(next,1,"F");
  assert.deepEqual(project(a,2),project(b,2));
  const x=pick(pick(a,1,"F"),2,"O"),y=pick(pick(pick(next,2,"O"),1,"F"),1,"M");
  assert.deepEqual(x.players,y.players);
  assert.equal(x.phase,"action");
  assert.ok(x.players[1].hand.F&&x.players[1].hand.M&&x.players[2].hand.O);
  for(const k of types) assert.equal(x.players.reduce((n,p)=>n+p.hand[k],x.bank[k]),19);
});
test("fog reveal is atomic and concealed order cannot influence hints",()=>{
  const s=init({scenarioId:"into-the-unknown",seats:5});
  const g=geometry(s);s.phase="action";s.travel=null;
  const e=Object.values(g.edges).find(e=>e.tiles.some(id=>s.tiles.find(t=>t.id===id).resource==="open") &&
    e.ends.some(v=>g.vertices[v].tiles.some(k=>s.tiles.find(t=>t.id===k).resource==="unknown")));
  hut(s,e.ends[0]);pay(s,0,"P",1);pay(s,0,"O",1);
  const a={type:"rover",edge:e.id};
  const prior=project(s,0);
  const n=s.fog.numbers.length;
  for(const resource of ["open","barren","hub","F"]){
    s.fog.terrain.fill(resource);
    assert.deepEqual(project(s,0),prior);
    const next=send(s,a);
    const delta=s.fog.terrain.length-next.fog.terrain.length;
    assert.ok(delta>0);
    assert.equal(n-next.fog.numbers.length,["open","barren"].includes(resource)?0:delta);
    if(resource==="hub")assert.equal(next.phase,"hub");
    if(resource==="F")assert.equal(next.players[0].hand.F,delta);
    assert.equal(project(next).fog,undefined);
  }
  assert.equal(s.rovers[e.id],undefined);
});
test("paired turns reset movement, secondary cannot offer and primary win suppresses secondary",()=>{
  let s=init({seats:6,mode:"variable"});s.phase="action";s.primary=0;s.role="primary";s.moved=true;
  pay(s,3,"P",1);
  const next=send(s,{type:"end"});
  assert.equal(next.active,3);assert.equal(next.moved,false);
  assert.ok(!act(next,"offer"));
  const again=send(next,{type:"end"});assert.equal(again.active,1);assert.equal(again.phase,"roll");
  s.territories[0].bonus=["B","C","D","E","F","G","H"];
  score(s,geometry(s));assert.equal(s.winner,0);assert.deepEqual(legal(s,0),[]);
});
test("territory awards are personal and never repeated on upgrades or additional sites",()=>{
  const s=init({scenarioId:"across-the-barrens"});
  const g=geometry(s);s.phase="action";s.territories[0].home=["A"];
  for(const id of [0,0,1]){
    const v=Object.keys(g.vertices).find(v=>g.vertices[v].tiles.some(t=>g.regions.B.includes(t)) &&
      g.incident[v].every(e=>g.edges[e].ends.every(w=>!s.buildings[w])));
    assert.ok(v);
    s.active=id;s.roads[g.incident[v][0]]=id;
    for(const k of "PMOF") pay(s,id,k,1);
    Object.assign(s,send(s,{type:"habitat",vertex:v}));
    assert.deepEqual(s.territories[id].bonus,["B"]);
    assert.equal(s.players[id].points,2+Object.values(s.buildings).filter(b=>b.owner===id).length);
  }
  pay(s,1,"F",2);pay(s,1,"W",3);
  const next=send(s,act(s,"base"));
  assert.deepEqual(next.territories[1].bonus,["B"]);
  assert.equal(next.players[1].points,4);
});
test("Uncharted station turns expose one draw, enforce spacing and replay setup",()=>{
  let s=init({scenarioId:"uncharted-lands",mode:"variable"});
  const first=0;
  while(s.phase==="start")s=send(s,act(s,"start"),s.active,()=>s.active===first?5:0);
  const typesSeen=[];
  while(s.phase==="station"){
    const publicView=project(s);
    assert.equal(publicView.stationBag,undefined);
    const a=act(s,"station");
    assert.equal(a.resource,publicView.station);
    assert.throws(()=>send(s,{...a,resource:"invalid"}));
    s=send(s,a);typesSeen.push(a.resource);
    assert.ok(!legal(s,s.active).some(x=>x.edge===a.edge));
  }
  assert.equal(s.phase,"initialHabitat");assert.equal(s.active,first);
  assert.deepEqual(typesSeen.sort(),[...types,...Array(5).fill("any")].sort());
  assert.deepEqual(replay(s),s);
});
test("competing hub demands use one settlement and do not depend on network order",()=>{
  const s=init(),g=geometry(s), i=s.tiles.findIndex(t=>t.resource==="hub");
  s.phase="roll";s.tiles[i].number=6;
  for(const t of s.tiles)if(t!==s.tiles[i] && t.number===6)t.number=8;
  hut(s,g.tiles[i].corners[0],1);hut(s,g.tiles[i].corners[3],2);
  pay(s,0,"M",18);
  const next=send(s,{type:"roll"},0,()=>2);
  for(const order of [[1,2],[2,1]]){
    const end=order.reduce((state,id)=>send(state,{type:"hub",resource:"M"},id),next);
    assert.equal(end.bank.M,1);
    assert.equal(end.players[1].hand.M+end.players[2].hand.M,0);
    assert.equal(end.phase,"action");
  }
  s.pirate=s.tiles[i].id;
  assert.equal(send(s,{type:"roll"},0,()=>2).phase,"action");
});
test("unknown profile pins fail before command mutation and empty bank cannot trap a recipient",()=>{
  const s=init();
  const bad={...s,config:{...s.config,rulesetVersion:42}};
  assert.throws(()=>send(bad,{type:"start"}));
  assert.throws(()=>replay({...s,config:{...s.config,profileId:undefined}}));
  const i=s.tiles.findIndex(t=>t.resource==="hub");
  s.phase="roll";s.tiles[i].number=6;
  hut(s,geometry(s).tiles[i].corners[0],1);
  for(const k of types)pay(s,0,k,19);
  assert.equal(send(s,{type:"roll"},0,()=>2).phase,"action");
});
test("route award ties retain incumbent and a lost lead transfers",()=>{
  const s=init(),g=geometry(s);
  const a=g.tiles[0],b=g.tiles.at(-1);
  for(const e of a.sides.slice(0,5))s.roads[e]=0;
  score(s,g);assert.equal(s.route,0);
  for(const e of b.sides.slice(0,5))s.roads[e]=1;
  score(s,g);assert.equal(s.route,0);
  s.roads[b.sides[5]]=1;score(s,g);assert.equal(s.route,1);
  s.route=null;delete s.roads[b.sides[5]];score(s,g);assert.equal(s.route,null);
});
test("private setup entropy is independent of public layout and never serialized into views",()=>{
  const c={...config,scenarioId:"into-the-unknown"};
  const a=create(c,()=>0);
  let calls=0;
  const b=create(c,n=>calls++?n-1:0);
  assert.equal(a.layout,b.layout);
  assert.notDeepEqual(a.fog,b.fog);
  assert.notDeepEqual(a.deck,b.deck);
  for(const viewer of [null,0,1,2]){
    const view=project(a,viewer);
    assert.deepEqual(view,project(b,viewer));
    for(const key of ["initial","log","deck","stationBag","fog","claims"])
      assert.ok(!Object.hasOwn(view,key));
    for(const player of view.players){
      assert.equal("hand" in player,player.id===viewer);
      assert.equal("cards" in player,player.id===viewer);
    }
  }
});
test("travel pirate freezes both ends of a move and a rival stops extension",()=>{
  const s=init(),g=geometry(s);
  s.phase="action";s.travel=null;
  const t=open(s);
  hut(s,t.corners[0]);s.rovers[t.sides[0]]=0;
  const moves=movable(s,0);assert.ok(moves.length);
  s.travel=t.id;assert.deepEqual(movable(s,0),[]);
  s.travel=null;
  const to=moves[0].edge;
  s.travel=g.edges[to].tiles.find(k=>s.tiles.find(t=>t.id===k).resource==="open");
  assert.ok(!movable(s,0).some(a=>a.edge===to));
  s.travel=null;
  assert.ok(placements(s,0,"rover").some(a=>a.edge===t.sides[1]));
  hut(s,t.corners[1],1);
  assert.ok(!placements(s,0,"rover").some(a=>a.edge===t.sides[1]));
});
test("construction of the fifteenth Rover limits new builds but permits movement",()=>{
  const s=init(); s.travel=null;s.phase="action";
  const g=geometry(s), t=open(s);
  hut(s,t.corners[0]);
  const valid=Object.values(g.edges).filter(e=>e.tiles.some(id=>s.tiles.find(x=>x.id===id).resource==="open") &&
    !e.ends.some(v=>t.corners.includes(v)));
  for(const e of valid.slice(0,14))s.rovers[e.id]=0;
  s.rovers[t.sides[0]]=0;
  assert.equal(inventory(s,0).rover,0);
  assert.deepEqual(placements(s,0,"rover"),[]);
  assert.ok(movable(s,0).some(a=>a.from===t.sides[0]));
});
test("frame parks only travel, never steals, Fair excludes empty bypass",()=>{
  const s=init();s.phase="pirate";s.resume="action";
  const park={type:"pirate",piece:"travel",tile:"frame",victim:null};
  assert.ok(legal(s,0).some(a=>a.tile==="frame"));
  assert.throws(()=>send(s,{...park,piece:"land"}));
  assert.throws(()=>send(s,{...park,victim:1}));
  const result=send(s,park,0,()=>{throw Error("unexpected draw")});
  assert.equal(project(result,0).travel,"frame");
  assert.equal(result.phase,"action");
  assert.equal(result.pirate,s.pirate);
  assert.deepEqual(result.players.map(p=>p.losses),s.players.map(p=>p.losses));
  result.phase="pirate";
  assert.ok(!legal(result,0).some(a=>a.tile==="frame"));
  assert.ok(legal(result,0).some(a=>a.piece==="travel"));
  s.rovers[open(s).sides[0]]=1;pay(s,1,"P",1);
  assert.throws(()=>send(s,park));
  s.config.fair=false;assert.equal(send(s,park).travel,"frame");
});
test("active Frontier winner does not wait for another free placement or pirate choice",()=>{
  for(const seats of [3,5,6])for(const phase of ["freeRoad","pirate","hub"]){
    const s=init({seats,mode:"variable"});s.phase=phase;
    const g=geometry(s);
    for(const t of g.tiles.slice(0,7)) hut(s,t.corners[0],0,"base");
    score(s,g);assert.equal(s.phase,"finished");assert.equal(s.winner,0);
  }
});
test("third Guardian earns the winning army before resolving a theft in either paired slot",()=>{
  for(const active of [0,3]){
    const s=init({seats:6,mode:"variable"});
    s.phase="action";s.primary=0;s.active=active;s.turn=4;
    const p=s.players[active];
    p.cards=[{kind:"guardian",turn:1}];
    p.played=["guardian","guardian"];
    const g=geometry(s);
    for(const v of g.initial){
      const n=Object.keys(s.buildings).length;
      if(n===8)break;
      if(g.incident[v].every(e=>g.edges[e].ends.every(w=>!s.buildings[w])))hut(s,v,active,n<4?"base":"habitat");
    }
    score(s,g);
    assert.equal(p.points,12);
    const out=send(s,{type:"guardian"},active,()=>{throw Error("theft after victory")});
    assert.equal(out.winner,active);
    assert.equal(out.phase,"finished");
    assert.equal(out.players[active].points,14);
    assert.deepEqual(legal(out,active),[]);
  }
});

test("inner frame is a coastal Rover edge, with exclusive occupancy and no outer graph",()=>{
 const s=init(),g=geometry(s);
 const rim=Object.values(g.edges).find(e=>e.tiles.length===1&&s.tiles.some(t=>t.id===e.tiles[0]&&t.resource!=="open"));
 assert.ok(rim);
 s.active=0;s.phase="initialRoad";s.anchor=rim.ends[0];hut(s,s.anchor);
 const choices=()=>legal(s,0).filter(a=>a.edge===rim.id).map(a=>a.type).sort();
 assert.deepEqual(choices(),["road","rover"]);
 s.roads[rim.id]=1;
 assert.deepEqual(choices(),[]);
 assert.ok(Object.values(g.edges).every(e=>[1,2].includes(e.tiles.length)));
});
