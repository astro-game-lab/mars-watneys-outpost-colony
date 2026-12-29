import {runtime} from "../scripts/runtime.js";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {decision} from "../src/schedule.js";
import {chooseBot} from "../src/bot.js";
import {installSpatial} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
installSpatial(spatial);
export {decision,chooseBot};
export const source=await readFile("server/worker.js","utf8");
export async function service(script=source,path=false,observe=()=>{},testProfiles){
 let mf,origin;
 async function restart(nextScript=script){
   if(mf)await mf.dispose();
   mf=await runtime(path,0,nextScript,testProfiles);origin=(await mf.ready).origin;
 }
 await restart();
 function guest(){
   let cookie="";
   const page=crypto.randomUUID(),proof=crypto.randomUUID();
   return async(op,data={},status=200,headers={})=>{
     const start=performance.now();
     const r=await fetch(origin+"/api/v1/"+op,{method:"POST",headers:{origin,cookie,
       "Content-Type":"application/json","X-Colony":"1","X-Colony-Page":page,"X-Colony-Seat":proof,...headers},
       body:JSON.stringify(data)});
     if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
     const x=await r.json();
     if(status&&r.status!==status)throw Error(op+" expected "+status+" got "+r.status);
     const stats=x.totals;delete x.totals;
     observe(op,data.command?.action?.type,stats,performance.now()-start,Buffer.byteLength(JSON.stringify(x)),x);
     if(x.view){
       const v=x.view;
       for(const k of ["deck","initial","log","fog","claims","rewardCards","stationBag","memory","proof","token"])
         assert.ok(!(k in v),"unexpected "+k);
       for(const p of v.players)if(p.id!==x.seat)assert.ok(!p.hand&&!p.cards,"private cards");
     }
     return x;
   };
 }
 return {guest,restart,get origin(){return origin;},close:()=>mf.dispose()};
}
export function command(x,action,id=crypto.randomUUID()){
 return {version:x.view.version,actor:x.seat,id,revision:x.revision,action};
}
export function config(scenarioId,seats,mode="fixed"){
 return {seats,mode,fair:true,bots:[],private:false,...(scenarioId?{gameType:"frontier",scenarioId,mapRevision:2025}:{})};
}
export async function lobby(clients,settings){
 const guests=await Promise.all(clients.map(c=>c("home")));
 const host=clients[0],{room:{id}}=await host("create",settings);
 for(const [i,c] of clients.entries())if(i){
   if(settings.private)await host("invite",{id,name:guests[i].name});
   const h=await c("home"),r=(settings.private?h.invites:h.public).find(a=>a.id===id);
   assert.equal(r.config.scenarioId,settings.scenarioId);
   await c(settings.private?"accept":"join",{id});
   await c("ready",{id,ready:true});
 }
 await host("start",{id});
 return id;
}
