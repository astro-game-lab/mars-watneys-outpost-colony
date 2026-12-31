// One read-only fan-out object per match. No Match reference or game commands here.
import {DurableObject} from "cloudflare:workers";
import {repairSnapshotGeometry} from "./spectator-projection.js";
const cap=100, maxEvents=256, maxBytes=2*1024*1024, keep=10*60*1000;
const reply=(status,error)=>Response.json({status,error},{status,headers:{"Cache-Control":"no-store"}});
export class SpectatorHub extends DurableObject {
 constructor(ctx,env){
  super(ctx,env);this.sql=ctx.storage.sql;
  this.sql.exec("CREATE TABLE IF NOT EXISTS public_snapshot(id INTEGER PRIMARY KEY,data TEXT); CREATE TABLE IF NOT EXISTS public_events(seq INTEGER PRIMARY KEY,at INTEGER,data TEXT)");
  // Auto-response keeps idle observers from requiring wakeups. Only ping is accepted.
  if(typeof WebSocketRequestResponsePair!=="undefined")ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping","pong"));
 }
 record(){const row=this.sql.exec("SELECT data FROM public_snapshot WHERE id=1").toArray()[0];return row?JSON.parse(row.data):null;}
 sockets(){return this.ctx.getWebSockets();}
 frame(type,extra={}){return JSON.stringify({protocol:1,type,...extra});}
 async schedule(){
  const now=Date.now(),r=this.record(),active=this.sockets().filter(ws=>ws.readyState===1);
  const deadlines=active.map(ws=>ws.deserializeAttachment()?.expires??now);
  if(r?.retireAt)deadlines.push(r.retireAt);
  if(this.countDue)deadlines.push(this.countDue);
  // Persist a next alarm; no periodic polling of Match.
  if(deadlines.length)await this.ctx.storage.setAlarm(Math.max(now+1,Math.min(...deadlines)));
  else await this.ctx.storage.deleteAlarm();
 }
 async count(id){
  const n=new Set(this.sockets().filter(ws=>ws.readyState===1).map(ws=>ws.deserializeAttachment()?.identity)).size;
  if(n===this.lastCount)return;
  this.lastCount=n;
  const now=Date.now();
  if(this.lastCountAt&&now-this.lastCountAt<5000){this.countDue=this.lastCountAt+5000;this.lastCount=undefined;await this.schedule();return;}
  this.countDue=null;this.lastCountAt=now;
  if(!id)return;
  try{await (this.env.Directory||this.ctx.exports.Directory).getByName("v1").observerCount(id,n);}catch{}
 }
 events(since){
  const now=Date.now();
  return this.sql.exec("SELECT seq,at,data FROM public_events WHERE seq>? AND at>? ORDER BY seq",since,now-keep).toArray().map(x=>({seq:x.seq,at:x.at,events:JSON.parse(x.data)}));
 }
 async fetch(req){
  if(this.env.SPECTATOR_ENABLED!=="1"||new URL(req.url).pathname!=="/stream"||req.headers.get("Upgrade")!=="websocket")return reply(404,"Unavailable");
  let grant;try{grant=JSON.parse(req.headers.get("X-Colony-Grant"));}catch{return reply(404,"Unavailable");}
  const now=Date.now(),r=this.record();
  if(!grant?.id||!grant.identity||grant.expires<=now||r?.terminal)return reply(404,"Unavailable");
  const sockets=this.sockets().filter(ws=>ws.readyState===1);
  if(sockets.length>=Math.max(1,Math.min(cap,Number(this.env.SPECTATOR_CAP)||cap))||sockets.filter(ws=>ws.deserializeAttachment()?.identity===grant.identity).length>=2)return reply(429,"Spectator capacity reached");
  const pair=new WebSocketPair(),[client,server]=Object.values(pair);
  const since=Number(req.headers.get("X-Colony-Since")||0);
  this.ctx.acceptWebSocket(server);
  server.serializeAttachment({identity:grant.identity,id:grant.id,expires:grant.expires,seq:r?.seq??0});
  server.send(this.frame("welcome",{matchId:grant.id,name:grant.name,seq:r?.seq??0}));
  if(r?.snapshot){
    const resumed=since>0&&since<=r.seq;
    const events=resumed?this.events(since):[];
    const gap=resumed&&since<r.seq&&(!events.length||events[0].seq>since+1);
    server.send(this.frame("snapshot",{matchId:grant.id,seq:r.seq,snapshot:repairSnapshotGeometry(r.snapshot),events:gap?[]:events,resyncRequired:gap}));
  }
  this.ctx.waitUntil(this.count(grant.id));
  await this.schedule();
  return new Response(null,{status:101,webSocket:client,headers:{"Sec-WebSocket-Protocol":"colony.v1"}});
 }
 async publish(batch){
  if(!batch||typeof batch.id!=="string"||!Number.isSafeInteger(batch.seq)||!batch.snapshot||!Array.isArray(batch.tail))throw Error("Invalid public batch");
  if(this.env.SPECTATOR_ENABLED!=="1"){for(const ws of this.sockets())try{ws.close(1008,"Spectating disabled");}catch{}return {ack:batch.seq};}
  const old=this.record();if(old?.terminal||old?.seq>=batch.seq)return {ack:old.seq};
  const now=Date.now();
  const snapshot=repairSnapshotGeometry(batch.snapshot);
  const r={id:batch.id,seq:batch.seq,snapshot,terminal:snapshot.closed||null,
    ...(snapshot.closed?{retireAt:now+120000}:{})};
  this.ctx.storage.transactionSync(()=>{
    for(const entry of batch.tail){if(entry.seq>batch.seq||entry.seq<1||!Array.isArray(entry.events))continue;
      this.sql.exec("INSERT OR IGNORE INTO public_events VALUES(?,?,?)",entry.seq,Number.isFinite(entry.at)?entry.at:now,JSON.stringify(entry.events));}
    this.sql.exec("DELETE FROM public_events WHERE seq<=? OR at<=?",batch.seq-maxEvents,now-keep);
    this.sql.exec("INSERT OR REPLACE INTO public_snapshot VALUES(1,?)",JSON.stringify(r));
  });
  const active=this.sockets().filter(ws=>ws.readyState===1);
  const cursors=active.map(ws=>ws.deserializeAttachment()?.seq??batch.seq);
  const min=cursors.length?Math.min(...cursors):batch.seq;
  const retained=this.events(min),frames=new Map();
  let delta=null,removed=[];
  if(old?.snapshot?.view){
    delta={};
    for(const [key,value] of Object.entries(snapshot.view))if(JSON.stringify(value)!==JSON.stringify(old.snapshot.view[key]))delta[key]=value;
    removed=Object.keys(old.snapshot.view).filter(k=>!Object.hasOwn(snapshot.view,k));
  }
  for(const ws of active){
    if(ws.readyState!==1)continue;
    const a=ws.deserializeAttachment();
    if(!a||a.id!==batch.id||a.expires<=now||(ws.bufferedAmount??0)>maxBytes){try{ws.close(1013,"Reconnect");}catch{}continue;}
    let frame=frames.get(a.seq);
    if(!frame){const tail=retained.filter(e=>e.seq>a.seq),gap=a.seq<batch.seq&&(!tail.length||tail[0].seq>a.seq+1);
      const incremental=!!delta&&a.seq===old?.seq&&!gap;
      const payload=incremental?{...snapshot,view:delta}:snapshot;
      frame=this.frame("snapshot",{matchId:batch.id,seq:batch.seq,snapshot:payload,events:gap?[]:tail,resyncRequired:gap,
        ...(incremental?{baseSeq:old.seq,removed}: {})});frames.set(a.seq,frame);}
    try{
      ws.send(frame);
      ws.serializeAttachment({...a,seq:batch.seq});
      if(r.terminal)ws.close(1000,"Game ended");
    }catch{try{ws.close(1013,"Reconnect");}catch{}}
  }
  await this.schedule();
  return {ack:batch.seq};
 }
 async revoke(identity){for(const ws of this.sockets())if(ws.deserializeAttachment()?.identity===identity)try{ws.close(1008,"Authorization revoked");}catch{}await this.schedule();}
 async retire(id){
  const r=this.record();
  if(r?.terminal)return;
  const now=Date.now();
  const terminal={id,seq:r?.seq??0,terminal:"abandoned",retireAt:now+120000};
  this.sql.exec("INSERT OR REPLACE INTO public_snapshot VALUES(1,?)",JSON.stringify(terminal));
  this.sql.exec("DELETE FROM public_events");
  for(const ws of this.sockets())try{ws.send(this.frame("terminal",{matchId:id,reason:"abandoned"}));ws.close(1000,"Game ended");}catch{}
  await this.schedule();
 }
 async webSocketMessage(ws,message){if(message!=="ping"){try{ws.close(1008,"Read-only stream");}catch{}return;}try{ws.send("pong");}catch{}}
 async webSocketClose(ws){const a=ws.deserializeAttachment();try{ws.close(1000,"Closed");}catch{}await this.count(a?.id);await this.schedule();}
 async webSocketError(ws){try{ws.close(1011,"Reconnect");}catch{}await this.count(ws.deserializeAttachment()?.id);await this.schedule();}
 async alarm(){
  const now=Date.now(),r=this.record();
  if(this.env.SPECTATOR_ENABLED!=="1"){for(const ws of this.sockets())try{ws.close(1008,"Spectating disabled");}catch{}return;}
  for(const ws of this.sockets())if((ws.deserializeAttachment()?.expires??0)<=now)try{ws.close(1008,"Authorization expired");}catch{}
  if(r?.retireAt<=now){for(const ws of this.sockets())try{ws.close(1000,"Game ended");}catch{}await this.ctx.storage.deleteAll();return;}
  if(!this.countDue||this.countDue<=now)await this.count(r?.id??this.sockets()[0]?.deserializeAttachment()?.id);
  await this.schedule();
 }
}
