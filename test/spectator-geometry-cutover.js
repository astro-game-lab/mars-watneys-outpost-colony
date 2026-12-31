// Real SQLite Hub persistence: emulate the exact v1.5.0 malformed snapshot
// saved before server upgrade. No observer-triggered Match action.
import assert from "node:assert/strict";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runtime} from "../scripts/runtime.js";
import {create} from "../src/rules/engine.js";
import {projectSpectator} from "../server/spectator-projection.js";
import {seeded} from "./scenario.js";
const path=await mkdtemp(join(tmpdir(),"colony-hub-cutover-"));
const old=(await readFile("server/spectator-hub.js","utf8")).replace('import {repairSnapshotGeometry} from "./spectator-projection.js";','const repairSnapshotGeometry=snapshot=>snapshot;');
const data=[];
for(const gameType of ["base","ascendancy"]){
 const s=create({gameType,seats:4,mode:"fixed",fair:true,...(gameType==="ascendancy"?{rulesetVersion:1}:{})},seeded(41));
 const view=projectSpectator(s), id="test-"+gameType;
 const snap={view,names:["Alpha","Bravo","Charlie","Delta"],bots:[],closed:null};
 const broken={...snap,view:{...view,geometry:{...view.geometry,vertices:{size:{tiles:[]},get:{tiles:[]},has:{tiles:[]},keys:{tiles:[]},values:{tiles:[]},entries:{tiles:[]}},edges:{size:{ends:[],tiles:[]},get:{ends:[],tiles:[]},has:{ends:[],tiles:[]},keys:{ends:[],tiles:[]},values:{ends:[],tiles:[]},entries:{ends:[],tiles:[]}}}}};
 data.push({id,snap,broken});
}
let mf;
try{
 mf=await runtime(path,0,undefined,undefined,false,undefined,old);
 const ns=await mf.getDurableObjectNamespace("SpectatorHub","web");
 for(const d of data)assert.equal((await ns.get(ns.idFromName(d.id)).publish({id:d.id,seq:1,snapshot:d.broken,tail:[]})).ack,1);
 await mf.dispose();mf=null;
 mf=await runtime(path);
 const updated=await mf.getDurableObjectNamespace("SpectatorHub","web");
 for(const d of data){
  const hub=updated.get(updated.idFromName(d.id)),r=await hub.fetch(new Request("https://hub.invalid/stream",{headers:{"Upgrade":"websocket","Sec-WebSocket-Protocol":"colony.v1","X-Colony-Grant":JSON.stringify({id:d.id,identity:"observer",name:"Comet247",expires:Date.now()+60000}),"X-Colony-Since":"0"}}));
  assert.equal(r.status,101);
  const ws=r.webSocket,frames=[];ws.addEventListener("message",e=>frames.push(JSON.parse(e.data)));ws.accept();
  const until=async n=>{for(let i=0;i<100&&!frames.some(f=>f.type==="snapshot"&&f.seq===n);i++)await new Promise(r=>setTimeout(r,50));assert.ok(frames.some(f=>f.type==="snapshot"&&f.seq===n));return frames.find(f=>f.type==="snapshot"&&f.seq===n)};
  const first=await until(1);assert.deepEqual(first.snapshot,d.snap);assert.deepEqual(first.events,[]);
  // A stale queued 1.5.0 projection after upgrade is also repaired on publish.
  assert.equal((await hub.publish({id:d.id,seq:2,snapshot:d.broken,tail:[{seq:2,at:Date.now(),events:[]}]})).ack,2);
  const second=await until(2);assert.deepEqual(second.snapshot.view.geometry,d.snap.view.geometry);
  ws.close(1000,"Done");
 }
 console.log("PASS persisted 1.5.0 Base/Ascendancy snapshots repair on first 1.5.1 observer connection and stale outbox publish; no Match action or revision change.");
}finally{if(mf)await mf.dispose();await rm(path,{recursive:true,force:true});}
