import {service,source,command,lobby,config,decision} from "./service.js";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const profiles=await readFile("src/profiles.js","utf8");
const testProfiles=profiles.replace("version: 3, enabled: false","version: 3, enabled: true");
const path=await mkdtemp(join(tmpdir(),"asc-test-"));
const srv=await service(source,path,undefined);
try{
 for(const seats of [3,6]){
  const cs=Array.from({length:seats},()=>srv.guest());
  const id=await lobby(cs,{...config(null,seats,seats===3?"fixed":"variable"),gameType:"ascendancy",rulesetVersion:1});
  for(let i=0;i<seats*5+1;i++){
   const views=await Promise.all(cs.map(c=>c("poll",{id})));
   const x=views.find(y=>decision(y.view)===y.seat);
   assert.equal(x.view.version,3);
   for(const y of views){
    assert.equal(y.view.draws,undefined);
    assert.equal(y.view.decisions,undefined);
    assert.equal(y.view.progressFlow,undefined);
    assert.equal(y.view.progressStock,undefined);
    for(const [i,p] of (y.view.progress??[]).entries())if(i!==y.seat)assert.equal(p.hand,undefined);
    if(y.seat!==x.seat)assert.deepEqual(y.view.actions,[]);
   }
   const action=x.view.actions[0];
   const req={id,command:command(x,action)};
   const c=cs[views.indexOf(x)];
   if(i===0)await c("command",{id,command:{...req.command,version:2}},400);
   const next=await c("command",req);
   assert.equal(next.revision,x.revision+1);
   if(i===seats){
    await srv.restart();
    const replay=await c("command",req);
    assert.equal(replay.duplicate,true);
    assert.deepEqual(replay.view,next.view);
   }
  }
  for(const c of cs)await c("leave",{id});
  await cs[0]("poll",{id},404);
  console.log(seats,"seats, schema 3, restart, receipt, privacy and cleanup passed");
 }
}finally{await srv.close();await rm(path,{recursive:true,force:true});}
