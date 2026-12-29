import {service,source,command,lobby,config,decision,chooseBot} from './service.js';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {seeded} from './scenario.js';
import {advance,emptyTurn} from '../src/schedule.js';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
const profiles=(await readFile("src/profiles.js","utf8")).replace("version: 3, enabled: false","version: 3, enabled: true");
const path=await mkdtemp(tmpdir()+"/qa-colony-");
const srv=await service(source,path,undefined);
try{
 const cs=Array.from({length:3},()=>srv.guest());
 const id=await lobby(cs,{...config(null,3),gameType:"ascendancy",rulesetVersion:1});
 let passed=false;let x=await cs[0]("poll",{id}), mem=emptyTurn(), random=seeded(85),plays=0;
 for(let n=0;n<215;n++){
  const actor=decision(x.view), c=cs[actor];
  if(actor!==x.seat)x=await c("poll",{id});
  if(n%20===0)console.log(n,x.view.phase,plays);
  const action=chooseBot(x.view,actor,"Medium",mem,()=>random(100000)/100000);
  const req={id,command:command(x,action)};
  if(x.view.phase==="progress"){
    const peer=cs[(actor+1)%3];
    const seen=(await peer("poll",{id})).view;
    assert.ok(!seen.progressStock&&!seen.progressFlow&&!seen.progress[actor].hand);
    assert.ok(!seen.progressChoice.targets&&!seen.progressChoice.reveal&&!seen.progressChoice.id);
    assert.equal(seen.actions.length,0);
    await peer("command",{id,command:{...req.command,actor:(actor+1)%3}},422);
    await srv.restart();
    const restored=await c("poll",{id});
    assert.deepEqual(restored.view,x.view);
    const result=await c("command",req);
    const dup=await c("command",req);
    assert.ok(dup.duplicate);assert.equal(dup.revision,result.revision);
     passed=true;console.log("PASS",n,plays,"forced choice privacy, wrong actor, restart, duplicate");
    break;
  }
  if(action.type==="playProgress")plays++;
  x=await c("command",req);mem=advance(mem,action);
 }
 assert.ok(passed,"No mandatory choice reached");
}finally{await srv.close();await rm(path,{recursive:true,force:true});}
