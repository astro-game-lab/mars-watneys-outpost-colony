import test from "node:test";
import assert from "node:assert/strict";
import approval from "../server/approval.js";

test("dedicated approval listener rejects unverified requests and exposes only explicit device approval",async()=>{
 let calls=0;
 const env={SPECTATOR_ENABLED:"1",ACCESS_AUDIENCE:"app",NATIVE_TESTERS:"tester@example.invalid",Directory:{getByName(name){assert.equal(name,"v1");return {device(op,b){calls++;assert.equal(op,"device/approve");assert.equal(b.code,"01234567");assert.equal(b.identity.email,"tester@example.invalid");assert.ok(b.identity.expires>Date.now()+29*86400000);return {approved:true}}}}}};
 const base="https://approval.example.invalid/api/spectator/v1/";
 const context={access:{aud:"app",getIdentity:async()=>({email:"tester@example.invalid"})}};
 const get=(path,ctx=context)=>approval.fetch(new Request(base+path),env,ctx);
 const post=(path,ctx=context,origin="https://approval.example.invalid",extra={})=>{const body=JSON.stringify({code:"01234567"});return approval.fetch(new Request(base+path,{method:"POST",headers:{Origin:origin,"X-Colony":"1","Content-Type":"application/json","Content-Length":String(body.length),...extra},body}),env,ctx)};
 assert.equal((await get("device/pair?code=01234567",{})).status,404);
 assert.equal((await post("device/approve",{},undefined,{"Cf-Access-Authenticated-User-Email":"tester@example.invalid","Cf-Access-Jwt-Assertion":"unverified"})).status,404);
 assert.equal((await get("device/pair", {access:{...context.access,aud:"wrong"}})).status,404);
 const page=await get("device/pair?code=01234567");assert.equal(page.status,200);assert.ok((await page.text()).includes('id="code" value="01234567"'));assert.equal(calls,0);
 assert.equal((await get("home")).status,404);assert.equal((await post("home")).status,404);assert.equal((await post("auth/device/start")).status,404);assert.equal((await post("stream")).status,404);
 assert.equal((await post("device/approve",context,"https://other.invalid")).status,403);
 assert.equal((await post("device/approve",{access:{aud:"app",getIdentity:async()=>({email:"other@example.invalid"})}})).status,404);
 assert.equal(calls,0);
 assert.equal((await post("device/approve")).status,200);assert.equal(calls,1);
});

test("QR confirmation forwards only digest and verified identity to Directory",async()=>{
 const raw="a".repeat(64), expected=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))),v=>v.toString(16).padStart(2,"0")).join("");
 let call;
 const env={SPECTATOR_ENABLED:"1",ACCESS_AUDIENCE:"app",NATIVE_TESTERS:"tester@example.invalid",Directory:{getByName(){return {device(op,b){call={op,b};return {approved:true}}}}}};
 const ctx={access:{aud:"app",getIdentity:async()=>({email:"tester@example.invalid"})}};
 const origin="https://approval.example.invalid",url=origin+"/api/spectator/v1/";
 const page=await approval.fetch(new Request(url+"device/pair?code=12345678&proof="+raw),env,ctx);
 const text=await page.text();assert.match(text,/readonly/);assert.ok(text.includes(raw));assert.equal(page.headers.get("cache-control"),"no-store");assert.equal(page.headers.get("referrer-policy"),"no-referrer");
 const send=async(proof)=>{const body=JSON.stringify({code:"12345678",proof});return approval.fetch(new Request(url+"device/approve",{method:"POST",headers:{Origin:origin,"X-Colony":"1","Content-Type":"application/json","Content-Length":String(body.length)},body}),env,ctx)};
 assert.equal((await send("bad")).status,404);assert.equal(call,undefined);
 assert.equal((await send(raw)).status,200);assert.equal(call.op,"device/approve");assert.equal(call.b.proof,expected);assert.equal(call.b.identity.email,"tester@example.invalid");assert.ok(!JSON.stringify(call).includes(raw));
});
