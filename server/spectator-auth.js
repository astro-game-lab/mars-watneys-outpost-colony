// Scope-separated identity and email device authorization. No credentials in source.
const minute=60000,day=1440*minute,grantDuration=30*day;
export const error=(status,error)=>({status,error});
export const missing=()=>error(404,"Unavailable");
export const slow=()=>error(429,"Slow down and retry shortly");
export const secret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
export const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,"0")).join("");
const TOKEN=/^[a-f0-9]{64}$/;
const EMAIL=/^[^\s@]{1,100}@[^\s@]{1,150}$/;
const norm=x=>typeof x==="string"?x.trim().toLowerCase():"";
const allow=(env,email)=>typeof env.NATIVE_TESTERS==="string" && env.NATIVE_TESTERS.split(",").map(norm).includes(email);
const validToken=x=>typeof x==="string"&&TOKEN.test(x);
const b64url=s=>{if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error("Invalid JWT");return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));};
const json64=s=>JSON.parse(new TextDecoder().decode(b64url(s)));
export async function verifyAccessJWT(jwt,issuer,audience,keys,now=Date.now()){
  try{
    if(typeof jwt!=="string"||jwt.length>18000||!issuer||!audience)return null;
    const parts=jwt.split(".");if(parts.length!==3)return null;
    const [head,payload,sig]=parts, h=json64(head),p=json64(payload);
    if(h.alg!=="RS256"||typeof h.kid!=="string"||p.iss!==issuer||
       !(Array.isArray(p.aud)?p.aud:[p.aud]).includes(audience)||
       !Number.isFinite(p.exp)||p.exp*1000<=now||p.nbf!=null&&p.nbf*1000>now||
       !EMAIL.test(norm(p.email))||!p.sub)return null;
    const jwk=keys.find(k=>k.kid===h.kid&&k.kty==="RSA");if(!jwk)return null;
    const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,b64url(sig),new TextEncoder().encode(head+"."+payload)))return null;
    return {email:norm(p.email),expires:Math.min(p.exp*1000,now+grantDuration)};
  }catch{return null;}
}
let keyCache;
// The Access assertion is normally forwarded by the edge. Workers Static Assets
// can sit between Access and this handler, so also recognize the signed app cookie.
// Both are independently validated against this application's issuer, audience,
// expiration, signing key and email allowlist. Never trust an unsigned email header.
export async function accessIdentity(req,env){
  const issuer=env.ACCESS_ISSUER,aud=env.ACCESS_AUDIENCE;
  const failed=reason=>{console.warn("Colony device approval: "+reason);return null;};
  if(typeof issuer!=="string"||!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)||!aud)return failed("configuration");
  const header=req.headers.get("Cf-Access-Jwt-Assertion");
  const cookies=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith("CF_Authorization=")).map(x=>x.slice("CF_Authorization=".length));
  // Ambiguous duplicate cookies must not select an arbitrary identity.
  const tokens=[...new Set([header,...(cookies.length===1?cookies:[])].filter(Boolean))];
  if(!tokens.length)return failed("assertion missing");
  try{
    const refresh=async()=>{
      const r=await fetch(issuer+"/cdn-cgi/access/certs",{redirect:"error"});
      if(!r.ok)return false;
      const j=await r.json();if(!Array.isArray(j.keys))return false;
      keyCache={issuer,until:Date.now()+5*minute,keys:j.keys};return true;
    };
    if(!keyCache||keyCache.issuer!==issuer||keyCache.until<Date.now()){
      if(!await refresh())return failed("signing keys unavailable");
    }
    let identities=(await Promise.all(tokens.map(jwt=>verifyAccessJWT(jwt,issuer,aud,keyCache.keys)))).filter(Boolean);
    if(!identities.length){
      // Access can rotate certificates before the five-minute cache expires.
      if(!await refresh())return failed("signing keys unavailable");
      identities=(await Promise.all(tokens.map(jwt=>verifyAccessJWT(jwt,issuer,aud,keyCache.keys)))).filter(Boolean);
    }
    if(!identities.length)return failed("assertion invalid");
    if(identities.some(id=>id.email!==identities[0].email))return failed("conflicting assertions");
    const id={email:identities[0].email,expires:Math.min(...identities.map(x=>x.expires))};
    return allow(env,id.email)?id:failed("email not permitted");
  }catch{return failed("verification unavailable");}
}
// The dedicated approval Worker is directly invoked through Cloudflare Access.
// ctx.access is platform-provided (not a request header or caller input).
// A successful verified request authorizes a separate, bounded TV grant.
export async function accessContextIdentity(ctx,env,now=Date.now()){
  try{
    if(!env.ACCESS_AUDIENCE||ctx?.access?.aud!==env.ACCESS_AUDIENCE||typeof ctx.access.getIdentity!=="function")return null;
    const identity=await ctx.access.getIdentity();
    const email=norm(identity?.email);
    if(!EMAIL.test(email)||identity?.service_token_id||!allow(env,email))return null;
    return {email,expires:now+grantDuration};
  }catch{return null;}
}
const nouns="Viking Comet Rover Moon Atlas Ion Solar Dust Orbit Star Rocket Meteor Echo Lander Crater Pilot Aurora Terra Ridge Stone Falcon Light Dawn Ice Cloud".split(" ");
const int=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
export function initIdentity(sql){
  sql.exec("CREATE TABLE IF NOT EXISTS nickname_reservations(name TEXT PRIMARY KEY COLLATE NOCASE,id TEXT UNIQUE); CREATE TABLE IF NOT EXISTS native_sessions(id TEXT PRIMARY KEY,access TEXT UNIQUE,refresh TEXT UNIQUE,email TEXT,access_until INTEGER,grant_until INTEGER); CREATE TABLE IF NOT EXISTS device_pairs(code TEXT PRIMARY KEY,device TEXT UNIQUE,email TEXT,expires INTEGER,approved INTEGER,grant_until INTEGER,next_poll INTEGER,resume TEXT); CREATE TABLE IF NOT EXISTS device_pair_qr(code TEXT PRIMARY KEY,proof TEXT NOT NULL); CREATE TABLE IF NOT EXISTS watch_invites(room TEXT,user TEXT,inviter TEXT,status TEXT,PRIMARY KEY(room,user)); CREATE TABLE IF NOT EXISTS watch_tickets(ticket TEXT PRIMARY KEY,room TEXT,user TEXT,scope TEXT,expires INTEGER,session_until INTEGER); CREATE TABLE IF NOT EXISTS watch_counts(room TEXT PRIMARY KEY,count INTEGER)");
  // Names used by old live rooms/invitations remain reserved even after expiry.
  sql.exec("INSERT OR IGNORE INTO nickname_reservations SELECT name,id FROM guests");
  for(const {data} of sql.exec("SELECT data FROM rooms").toArray()){
    for(const m of JSON.parse(data).members)sql.exec("INSERT OR IGNORE INTO nickname_reservations VALUES(?,?)",m.name,m.id);
  }
}
export function allocateGuest(sql,token,expires){
  const q=(s,...a)=>sql.exec(s,...a).toArray();
  for(let i=0;i<64;i++){
    const name=nouns[int(nouns.length)]+String(int(i<32?1000:100000)).padStart(i<32?3:5,"0");
    const id=crypto.randomUUID();
    if(!q("INSERT OR IGNORE INTO nickname_reservations VALUES(?,?) RETURNING id",name,id).length)continue;
    sql.exec("INSERT INTO guests VALUES(?,?,?,?)",id,token,name,expires);
    return {id,name,expires};
  }
  return null;
}
// Separate rate keys; limits here never subtract from the live player's allowance.
export function limited(sql,key,max,period=minute,now=Date.now()){
  const row=sql.exec("SELECT n,expires FROM limits WHERE k=?",key).toArray()[0];
  if(row&&row.expires>now&&row.n>=max)return true;
  sql.exec("INSERT INTO limits VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=excluded.n,expires=excluded.expires",key,row&&row.expires>now?row.n+1:1,row&&row.expires>now?row.expires:now+period);
  return false;
}
export function cleanObserver(sql,now){
  sql.exec("DELETE FROM device_pairs WHERE expires<=?",now);
  sql.exec("DELETE FROM device_pair_qr WHERE NOT EXISTS(SELECT 1 FROM device_pairs WHERE device_pairs.code=device_pair_qr.code)");
  sql.exec("DELETE FROM native_sessions WHERE NOT EXISTS(SELECT 1 FROM guests WHERE guests.id=native_sessions.id AND expires>?)",now);
  sql.exec("DELETE FROM watch_tickets WHERE expires<=?",now);
}
export function nativeIdentity(sql,env,token,now=Date.now()){
  if(!validToken(token))return null;
  const row=sql.exec("SELECT s.id,s.email,s.access_until,s.grant_until,g.name FROM native_sessions s JOIN guests g ON g.id=s.id WHERE s.access=? AND s.access_until>? AND s.grant_until>?",token,now,now).toArray()[0];
  if(!row||!allow(env,row.email))return null;
  return {id:row.id,name:row.name,until:row.access_until,grantUntil:row.grant_until};
}
export function nativeAuth(sql,env,op,b,ip,now=Date.now()){
  if(limited(sql,"native:ip:"+ip,60,minute,now))return slow();
  const q=(s,...a)=>sql.exec(s,...a).toArray();
  if(op==="device/start"){
    const qr=b.mode==="qr",email=norm(b.email);
    if(!validToken(b.device)||qr&&(!validToken(b.proof)||email)||!qr&&!EMAIL.test(email)||b.mode!==undefined&&b.mode!=="qr")
      return error(400,"Unable to start authorization");
    if(qr?limited(sql,"native:qr:start:"+ip,4,minute,now):limited(sql,"native:email:"+String(b.emailKey||""),4,minute,now))
      return qr?slow():error(400,"Unable to start authorization");
    if(q("SELECT count(*) n FROM device_pairs WHERE expires>?",now)[0].n>=256)return slow();
    for(let i=0;i<16;i++){
      const code=String(int(100000000)).padStart(8,"0");
      if(q("INSERT OR IGNORE INTO device_pairs VALUES(?,?,?,?,0,0,?,?) RETURNING code",code,b.device,email,now+10*minute,now+5000,validToken(b.resume)?b.resume:null).length){
        // New table instead of changing device_pairs columns, so old Workers can
        // roll back without breaking positional legacy inserts. Empty email fails
        // closed under old code; QR proof is independent of the device secret.
        if(qr)sql.exec("INSERT OR REPLACE INTO device_pair_qr VALUES(?,?)",code,b.proof);
        else sql.exec("DELETE FROM device_pair_qr WHERE code=?",code);
        return {code,expiresIn:600,interval:5};
      }
    }return slow();
  }
  if(op==="device/approve"){
    const pair=q("SELECT * FROM device_pairs WHERE code=? AND expires>? AND approved=0",b.code,now)[0];
    if(!pair||!b.identity||!allow(env,b.identity.email)||b.identity.expires<=now){
      console.warn("Colony device approval: challenge or identity mismatch");return missing();
    }
    const qr=q("SELECT proof FROM device_pair_qr WHERE code=?",pair.code)[0];
    if(qr?(pair.email!==""||!validToken(b.proof)||!q("SELECT code FROM device_pair_qr WHERE code=? AND proof=?",pair.code,b.proof).length)
          :pair.email!==b.identity.email){
      console.warn("Colony device approval: challenge or identity mismatch");return missing();
    }
    sql.exec("UPDATE device_pairs SET email=?,approved=1,grant_until=? WHERE code=?",b.identity.email,Math.min(b.identity.expires,now+grantDuration),pair.code);
    // The proof is no longer usable; device/status still requires device secret.
    if(qr)sql.exec("DELETE FROM device_pair_qr WHERE code=?",pair.code);
    return {approved:true};
  }
  if(op==="device/status"){
    if(!validToken(b.device)||!validToken(b.access)||!validToken(b.refresh))return missing();
    const pair=q("SELECT * FROM device_pairs WHERE code=? AND device=? AND expires>?",b.code,b.device,now)[0];
    if(!pair)return missing();
    if(now<pair.next_poll)return slow();
    sql.exec("UPDATE device_pairs SET next_poll=? WHERE code=?",now+5000,pair.code);
    if(!pair.approved||pair.grant_until<=now||!allow(env,pair.email))return {pending:true,interval:5};
    const prior=pair.resume?q("SELECT g.id,g.name FROM native_sessions s JOIN guests g ON g.id=s.id WHERE s.refresh=? AND s.email=? AND g.expires>?",pair.resume,pair.email,now)[0]:null;
    const guest=prior??allocateGuest(sql,"native:"+b.access,now+30*day);if(!guest)return slow();
    if(prior)sql.exec("UPDATE guests SET expires=? WHERE id=?",now+30*day,guest.id);
    const until=Math.min(now+15*minute,pair.grant_until);
    sql.exec("INSERT INTO native_sessions VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET access=excluded.access,refresh=excluded.refresh,email=excluded.email,access_until=excluded.access_until,grant_until=excluded.grant_until",guest.id,b.access,b.refresh,pair.email,until,pair.grant_until);
    sql.exec("DELETE FROM device_pairs WHERE code=?",pair.code);
    sql.exec("DELETE FROM device_pair_qr WHERE code=?",pair.code);
    return {name:guest.name,expiresAt:until,grantExpiresAt:pair.grant_until};
  }
  if(op==="refresh"){
    if(![b.prior,b.access,b.refresh].every(validToken))return missing();
    const row=q("SELECT * FROM native_sessions WHERE refresh=? AND grant_until>?",b.prior,now)[0];
    if(!row||!allow(env,row.email))return error(401,"Authorization expired");
    const until=Math.min(now+15*minute,row.grant_until);
    sql.exec("UPDATE native_sessions SET access=?,refresh=?,access_until=? WHERE id=?",b.access,b.refresh,until,row.id);
    return {name:q("SELECT name FROM guests WHERE id=?",row.id)[0]?.name,expiresAt:until,grantExpiresAt:row.grant_until};
  }
  if(op==="revoke"){
    const row=q("SELECT id FROM native_sessions WHERE access=? OR refresh=?",b.token,b.token)[0];
    if(row){sql.exec("DELETE FROM native_sessions WHERE id=?",row.id);sql.exec("DELETE FROM watch_tickets WHERE user=?",row.id);}
    return {revoked:true,...(row?{identity:row.id}:{})};
  }
  return missing();
}
