import {error,missing,slow,limited,nativeIdentity} from "./spectator-auth.js";
const minute=60000;
const q=(sql,text,...args)=>sql.exec(text,...args).toArray();
export const watcherSummary=(r,status)=>({id:r.id,host:r.members[0].name,config:r.config,bots:r.bots,
  private:r.private,players:r.members.map(m=>({name:m.name,ready:m.ready})),live:!!r.started,inviteStatus:status});
function grant(sql,id,user){return q(sql,"SELECT status,inviter FROM watch_invites WHERE room=? AND user=?",id,user)[0];}
function room(sql,id){const r=q(sql,"SELECT data FROM rooms WHERE id=?",id)[0];return r?JSON.parse(r.data):null;}
function running(r){return r&&r.started&&!r.closed&&r.members.some(m=>!m.left);}
function activePlayer(sql,id){
  return q(sql,"SELECT data FROM rooms").some(({data})=>{const r=JSON.parse(data);return !r.closed&&r.members.some(m=>!m.left&&m.id===id);});
}
export function watchLists(sql,identity){
  const grants=new Map(q(sql,"SELECT room,status,inviter FROM watch_invites WHERE user=? AND status IN ('pending','accepted')",identity).map(g=>[g.room,g]));
  const watchable=[],watchInvites=[];
  for(const {data} of q(sql,"SELECT data FROM rooms")){
    const r=JSON.parse(data),g=grants.get(r.id);
    if(!running(r))continue;
    if(!r.private||g)watchable.push(watcherSummary(r,g?.status));
    if(g?.status==="pending")watchInvites.push({...watcherSummary(r,g.status),inviter:g.inviter});
  }
  return {watchable,watchInvites};
}
export function inviteSpectator(sql,r,actor,b,now){
  if(!running(r)||actor<0||r.private&&actor!==0)return missing();
  if(typeof b.name!=="string"||!/^[a-zA-Z]{1,9}[0-9]{3,5}$/.test(b.name))return error(400,"Invalid nickname");
  if(limited(sql,"watch:invite:"+r.members[actor].id,12,minute,now))return slow();
  const guest=q(sql,"SELECT id FROM guests WHERE name=? COLLATE NOCASE AND expires>?",b.name,now)[0];
  if(!guest||activePlayer(sql,guest.id))return missing();
  if(q(sql,"SELECT count(*) n FROM watch_invites WHERE room=? AND status!='rejected'",r.id)[0].n>=128)return slow();
  sql.exec("INSERT INTO watch_invites VALUES(?,?,?,'pending') ON CONFLICT(room,user) DO UPDATE SET inviter=excluded.inviter,status='pending' WHERE status='rejected'",r.id,guest.id,r.members[actor].name);
  return {ok:true};
}
export function watchCount(sql,id){return q(sql,"SELECT count FROM watch_counts WHERE room=?",id)[0]?.count??0;}
export function setWatchCount(sql,id,count){
  if(running(room(sql,id))&&Number.isInteger(count)&&count>=0&&count<=100)sql.exec("INSERT INTO watch_counts VALUES(?,?) ON CONFLICT(room) DO UPDATE SET count=excluded.count",id,count);
}
export function removeWatchRoom(sql,id){sql.exec("DELETE FROM watch_invites WHERE room=?",id);sql.exec("DELETE FROM watch_tickets WHERE room=?",id);sql.exec("DELETE FROM watch_counts WHERE room=?",id);}
export function observeDirectory(sql,env,op,b,token,scope,ip,now=Date.now()){
  if(limited(sql,"watch:net:"+ip,360,minute,now))return slow();
  const me=scope==="native"?nativeIdentity(sql,env,token,now):
    q(sql,"SELECT id,name,expires AS until FROM guests WHERE token=? AND expires>?",token,now)[0];
  if(!me)return error(401,"Session expired");
  if(limited(sql,"watch:id:"+me.id,36,minute,now))return slow();
  if(op==="home")return {name:me.name,...watchLists(sql,me.id)};
  if(!["admit","stream","reject","leave"].includes(op)||typeof b.id!=="string")return missing();
  const r=room(sql,b.id),g=grant(sql,b.id,me.id);
  if(op==="leave")return {left:true};
  if(!running(r)||r.private&&(!g||g.status==="rejected"))return missing();
  if(op==="reject"){
    if(!g||g.status!=="pending")return missing();
    sql.exec("UPDATE watch_invites SET status='rejected' WHERE room=? AND user=?",r.id,me.id);
    return {ok:true};
  }
  if(activePlayer(sql,me.id))return error(409,"Leave your player game before watching");
  if(op==="admit"){
    if(typeof b.ticket!=="string"||!/^[a-f0-9]{64}$/.test(b.ticket))return error(400,"Invalid admission");
    if(g?.status==="pending")sql.exec("UPDATE watch_invites SET status='accepted' WHERE room=? AND user=?",r.id,me.id);
    // Tickets are small, one-use and limited to 30 seconds.
    sql.exec("DELETE FROM watch_tickets WHERE user=? OR expires<=?",me.id,now);
    sql.exec("INSERT INTO watch_tickets VALUES(?,?,?,?,?,?)",b.ticket,r.id,me.id,scope,now+30000,Math.min(me.until,now+15*minute));
    return {id:r.id,name:me.name,protocol:1};
  }
  if(op==="stream"){
    if(r.private&&g?.status!=="accepted")return missing();
    const t=q(sql,"DELETE FROM watch_tickets WHERE ticket=? AND room=? AND user=? AND scope=? AND expires>? RETURNING session_until",b.ticket,r.id,me.id,scope,now)[0];
    if(!t||t.session_until<=now)return missing();
    return {id:r.id,identity:me.id,name:me.name,scope,expires:t.session_until};
  }
  return missing();
}
