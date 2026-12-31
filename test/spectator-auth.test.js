import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {allocateGuest,initIdentity,nativeAuth,nativeIdentity,verifyAccessJWT,accessIdentity,accessContextIdentity,secret,digest} from "../server/spectator-auth.js";
import {inviteSpectator,observeDirectory,watchLists} from "../server/spectator-directory.js";
function memory(){
 const db=new DatabaseSync(":memory:");
 const sql={exec(text,...args){const stmt=(()=>{try{return db.prepare(text)}catch{return null}})();
  // Cloudflare accepts multi-statement schema strings. Node prepare executes only the first.
  if(!args.length&&text.includes(";")){db.exec(text);return {toArray:()=>[]};}
  if(!stmt)throw Error(text);
  const rows=/^SELECT|RETURNING/i.test(text.trim())?stmt.all(...args):(stmt.run(...args),[]);
  return {toArray:()=>rows,one:()=>rows[0]};
 }};
 db.exec("CREATE TABLE guests(id TEXT PRIMARY KEY,token TEXT UNIQUE,name TEXT UNIQUE,expires INTEGER); CREATE TABLE rooms(id TEXT PRIMARY KEY,data TEXT,expires INTEGER); CREATE TABLE limits(k TEXT PRIMARY KEY,n INTEGER,expires INTEGER)");
 initIdentity(sql);
 return {sql,db};
}
test("native pairing, rotation, expiry and global name reservations",async()=>{
 const {sql,db}=memory(),env={NATIVE_TESTERS:"tester@example.invalid"},now=1000000;
 const web=allocateGuest(sql,"web",now+10000000);
 const device=secret(),access=secret(),refresh=secret();
 const pair=nativeAuth(sql,env,"device/start",{email:"tester@example.invalid",emailKey:"x",device},"ip",now);
 assert.match(pair.code,/^\d{8}$/);
 const invalid=nativeAuth(sql,env,"device/approve",{code:pair.code,identity:{email:"other@example.invalid",expires:now+1000000}},"ip",now);assert.equal(invalid.status,404);
 assert.equal(nativeAuth(sql,env,"device/status",{code:pair.code,device,access,refresh},"ip",now+5001).pending,true);
 assert.ok(nativeAuth(sql,env,"device/approve",{code:pair.code,identity:{email:"tester@example.invalid",expires:now+1000000}},"ip",now+5001).approved);
 assert.equal(nativeAuth(sql,env,"device/status",{code:pair.code,device:secret(),access,refresh},"ip",now+10002).status,404);
 const session=nativeAuth(sql,env,"device/status",{code:pair.code,device,access,refresh},"ip",now+10002);
 assert.ok(session.name);assert.notEqual(session.name,web.name);
 assert.equal(nativeIdentity(sql,env,access,now+10003).name,session.name);
 assert.equal(nativeIdentity(sql,env,refresh,now+10003),null);
 assert.equal(nativeIdentity(sql,{NATIVE_TESTERS:""},access,now+10003),null);
 assert.equal(nativeAuth(sql,env,"device/status",{code:pair.code,device,access,refresh},"ip",now+15003).status,404);
 const next=secret(),nextRefresh=secret();
 assert.equal(nativeAuth(sql,env,"refresh",{prior:refresh,access:next,refresh:nextRefresh},"ip",now+16000).name,session.name);
 assert.equal(nativeIdentity(sql,env,access,now+16001),null);
 assert.equal(nativeAuth(sql,env,"refresh",{prior:refresh,access,refresh},"ip",now+16001).status,401);
 assert.equal(nativeIdentity(sql,env,next,now+1000001),null);
 const later=now+1000002,device2=secret(),a2=secret(),r2=secret();
 const pair2=nativeAuth(sql,env,"device/start",{email:"tester@example.invalid",emailKey:"y",device:device2,resume:nextRefresh},"ip",later);
 assert.ok(nativeAuth(sql,env,"device/approve",{code:pair2.code,identity:{email:"tester@example.invalid",expires:later+1000000}},"ip",later).approved);
 assert.equal(nativeAuth(sql,env,"device/status",{code:pair2.code,device:device2,access:a2,refresh:r2},"ip",later+5001).name,session.name);
 db.close();
});
test("native grant lasts at most 30 days and never outlives Access authorization",()=>{
 const {sql,db}=memory(),env={NATIVE_TESTERS:"tester@example.invalid"},now=1000000,day=86400000;
 for(const days of [45,3]){
   const t=now+days*1000,device=secret(),access=secret(),refresh=secret();
   const pair=nativeAuth(sql,env,"device/start",{email:"tester@example.invalid",emailKey:String(days),device},String(days),t);
   assert.ok(nativeAuth(sql,env,"device/approve",{code:pair.code,identity:{email:"tester@example.invalid",expires:t+days*day}},String(days),t).approved);
   const session=nativeAuth(sql,env,"device/status",{code:pair.code,device,access,refresh},String(days),t+5001);
   const end=t+Math.min(days,30)*day;
   assert.equal(session.grantExpiresAt,end);assert.equal(session.expiresAt,t+5001+900000);
   const n=secret(),r=secret(),renewed=nativeAuth(sql,env,"refresh",{prior:refresh,access:n,refresh:r},String(days),end-60000);
   assert.equal(renewed.expiresAt,end);assert.equal(renewed.grantExpiresAt,end);
   assert.equal(nativeIdentity(sql,env,n,end-1).name,session.name);
   assert.equal(nativeIdentity(sql,env,n,end),null);
   assert.equal(nativeAuth(sql,env,"refresh",{prior:r,access:secret(),refresh:secret()},String(days),end).status,401);
 }
 db.close();
});
test("JWT verification checks signature, application audience, email and expiration",async()=>{
 const {privateKey,publicKey}=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 const jwk={...await crypto.subtle.exportKey("jwk",publicKey),kid:"1"};
 const enc=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
 const issuer="https://test.cloudflareaccess.com",audience="app",now=Date.now();
 const prefix=enc({alg:"RS256",kid:"1"})+"."+enc({iss:issuer,aud:[audience],exp:Math.floor(now/1000)+600,email:"tester@example.invalid",sub:"subject"});
 const jwt=prefix+"."+Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",privateKey,new TextEncoder().encode(prefix))).toString("base64url");
 assert.equal((await verifyAccessJWT(jwt,issuer,audience,[jwk],now)).email,"tester@example.invalid");
 assert.equal(await verifyAccessJWT(jwt,issuer,"wrong",[jwk],now),null);
 assert.equal(await verifyAccessJWT(jwt,issuer,audience,[jwk],now+700000),null);
 assert.equal(await verifyAccessJWT(jwt.slice(0,-4)+"zzzz",issuer,audience,[jwk],now),null);
});
test("device approval recognizes only signed Access app assertions and cookies",async t=>{
 const {privateKey,publicKey}=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 const jwk={...await crypto.subtle.exportKey("jwk",publicKey),kid:"cookie-key"};
 const issuer="https://cookie-test.cloudflareaccess.com",audience="app",email="tester@example.invalid";
 const env={ACCESS_ISSUER:issuer,ACCESS_AUDIENCE:audience,NATIVE_TESTERS:email};
 const enc=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
 async function sign(overrides={}){
   const prefix=enc({alg:"RS256",kid:jwk.kid})+"."+enc({iss:issuer,aud:[audience],exp:Math.floor(Date.now()/1000)+600,email,sub:"subject",...overrides});
   return prefix+"."+Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",privateKey,new TextEncoder().encode(prefix))).toString("base64url");
 }
 t.mock.method(globalThis,"fetch",async url=>{assert.equal(url,issuer+"/cdn-cgi/access/certs");return Response.json({keys:[jwk]});});
 const req=headers=>new Request("https://colony.example.invalid/api/spectator/v1/device/approve",{headers});
 const jwt=await sign();
 assert.equal((await accessIdentity(req({"Cf-Access-Jwt-Assertion":jwt}),env)).email,email);
 assert.equal((await accessIdentity(req({Cookie:"other=foo; CF_Authorization="+jwt}),env)).email,email);
 assert.equal((await accessIdentity(req({"Cf-Access-Jwt-Assertion":"invalid",Cookie:"CF_Authorization="+jwt}),env)).email,email);
 assert.equal(await accessIdentity(req({Cookie:"CF_Authorization="+await sign({aud:["wrong"]})}),env),null);
 assert.equal(await accessIdentity(req({Cookie:"CF_Authorization="+await sign({exp:1})}),env),null);
 assert.equal(await accessIdentity(req({Cookie:"CF_Authorization="+jwt.slice(0,-10)+"abcdefghij"}),env),null);
 assert.equal(await accessIdentity(req({"Cf-Access-Authenticated-User-Email":email}),env),null);
 assert.equal(await accessIdentity(req({Cookie:"CF_Authorization="+jwt}),{...env,NATIVE_TESTERS:""}),null);
 assert.equal(await accessIdentity(req({Cookie:"CF_Authorization="+jwt+"; CF_Authorization="+jwt}),env),null);
 const other=await sign({email:"other@example.invalid"});
 assert.equal(await accessIdentity(req({"Cf-Access-Jwt-Assertion":other,Cookie:"CF_Authorization="+jwt}),env),null);
});
test("isolated Access context uses only the authenticated audience and human identity",async()=>{
 const now=1000000,env={ACCESS_AUDIENCE:"colony",NATIVE_TESTERS:"tester@example.invalid"};
 const context=(aud,identity)=>({access:{aud,getIdentity:async()=>identity}});
 assert.equal(await accessContextIdentity({},env,now),null);
 assert.equal(await accessContextIdentity(context("wrong",{email:"tester@example.invalid"}),env,now),null);
 assert.equal(await accessContextIdentity(context("colony",{email:"other@example.invalid"}),env,now),null);
 assert.equal(await accessContextIdentity(context("colony",{email:"tester@example.invalid",service_token_id:"service"}),env,now),null);
 assert.equal(await accessContextIdentity({access:{aud:"colony",getIdentity:async()=>{throw Error()}}},env,now),null);
 assert.deepEqual(await accessContextIdentity(context("colony",{email:"Tester@example.invalid"}),env,now),{email:"tester@example.invalid",expires:now+30*86400000});
});
test("private watch authorization independent of Join and player membership",()=>{
 const {sql,db}=memory(),now=1000;
 const host=allocateGuest(sql,"host",now+10000000),guest=allocateGuest(sql,"guest",now+10000000),other=allocateGuest(sql,"other",now+10000000);
 const room={id:"private",started:1,private:true,config:{seats:3},members:[host],bots:["Easy","Easy"],invites:[{id:other.id,until:now+100000}]};
 sql.exec("INSERT INTO rooms VALUES(?,?,?)",room.id,JSON.stringify(room),0);
 const observe=(op,b,token)=>observeDirectory(sql,{},op,b,token,"web","ip",now);
 assert.equal(watchLists(sql,other.id).watchable.length,0);
 assert.equal(observe("admit",{id:room.id,ticket:secret()},"other").status,404);
 assert.equal(inviteSpectator(sql,room,1,{name:guest.name},now).status,404);
 assert.ok(inviteSpectator(sql,room,0,{name:guest.name},now).ok);
 assert.equal(watchLists(sql,guest.id).watchInvites.length,1);
 const ticket=secret();assert.equal(observe("admit",{id:room.id,ticket},"guest").name,guest.name);
 assert.equal(observe("stream",{id:room.id,ticket},"other").status,404);
 assert.equal(observe("stream",{id:room.id,ticket},"guest").identity,guest.id);
 assert.equal(observe("stream",{id:room.id,ticket},"guest").status,404);
 assert.equal(watchLists(sql,guest.id).watchable[0].inviteStatus,"accepted");
 assert.deepEqual(JSON.parse(sql.exec("SELECT data FROM rooms WHERE id=?",room.id).toArray()[0].data),room);
 db.close();
});

test("email-free QR must use distinct proof, verified identity and original device",()=>{
 const {sql,db}=memory(),env={NATIVE_TESTERS:"tester@example.invalid,other@example.invalid"},now=1000000;
 const device=secret(),proof=secret(),access=secret(),refresh=secret();
 const start=nativeAuth(sql,env,"device/start",{mode:"qr",device,proof},"qr-ip",now);
 assert.match(start.code,/^\d{8}$/);
 const identity={email:"other@example.invalid",expires:now+30*86400000};
 const approve=(b={},id=identity,at=now)=>nativeAuth(sql,env,"device/approve",{code:start.code,identity:id,...b},"approve-ip",at);
 assert.equal(approve().status,404);
 assert.equal(approve({proof:device}).status,404);
 assert.equal(approve({proof},{email:"intruder@example.invalid",expires:identity.expires}).status,404);
 assert.equal(nativeAuth(sql,env,"device/status",{code:start.code,device,access,refresh},"qr-ip",now+5001).pending,true);
 assert.equal(nativeAuth(sql,env,"device/status",{code:start.code,device:secret(),access,refresh},"qr-ip",now+5001).status,404);
 assert.equal(approve({proof}).approved,true);
 assert.equal(approve({proof}).status,404);
 assert.equal(approve({proof},{email:"tester@example.invalid",expires:identity.expires}).status,404);
 const session=nativeAuth(sql,env,"device/status",{code:start.code,device,access,refresh},"qr-ip",now+10002);
 assert.match(session.name,/^[A-Za-z]+\d+$/);
 assert.equal(session.grantExpiresAt,identity.expires);
 assert.ok(nativeIdentity(sql,env,access,now+10003));
 assert.equal(nativeIdentity(sql,{NATIVE_TESTERS:"tester@example.invalid"},access,now+10003),null);
 assert.equal(nativeAuth(sql,env,"device/status",{code:start.code,device,access:secret(),refresh:secret()},"qr-ip",now+15003).status,404);
 assert.equal(db.prepare("SELECT count(*) n FROM device_pair_qr").get().n,0);
 db.close();
});

test("QR pairing rate bounds, expiry, and legacy email binding remain separate",()=>{
 const {sql,db}=memory(),env={NATIVE_TESTERS:"one@example.invalid,two@example.invalid"},now=2000000;
 const identity={email:"one@example.invalid",expires:now+86400000};
 const proof=secret(),device=secret();
 assert.equal(nativeAuth(sql,env,"device/start",{mode:"qr",email:"one@example.invalid",proof,device},"start",now).status,400);
 assert.equal(nativeAuth(sql,env,"device/start",{mode:"qr",device},"start",now).status,400);
 const qr=nativeAuth(sql,env,"device/start",{mode:"qr",proof,device},"start",now);
 for(let i=0;i<3;i++)assert.match(nativeAuth(sql,env,"device/start",{mode:"qr",device:secret(),proof:secret()},"start",now).code,/^\d{8}$/);
 assert.equal(nativeAuth(sql,env,"device/start",{mode:"qr",device:secret(),proof:secret()},"start",now).status,429);
 assert.equal(nativeAuth(sql,env,"device/approve",{code:qr.code,proof,identity},"other",now+600001).status,404);
 const old=nativeAuth(sql,env,"device/start",{email:"two@example.invalid",emailKey:"two",device:secret()},"old",now);
 assert.equal(nativeAuth(sql,env,"device/approve",{code:old.code,proof,identity},"other",now).status,404);
 assert.equal(nativeAuth(sql,env,"device/approve",{code:old.code,identity:{...identity,email:"two@example.invalid"}},"other",now).approved,true);
 db.close();
});
