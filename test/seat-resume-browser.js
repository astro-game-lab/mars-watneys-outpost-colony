// Real player admission, Browser Web Lock and same-seat resume through the
// packaged UI. No interception of API or synthetic browser storage writes.
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
const web=process.argv[2]==="webkit",engine=web?webkit:chromium;
const browser=await engine.launch({executablePath:web?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
const server=await runtime(false),origin=(await server.ready).origin;
const context=await browser.newContext(),errors=[];
const open=async()=>{
  const p=await context.newPage();
  p.setDefaultTimeout(20000);
  p.on("pageerror",e=>errors.push(e.message));
  await p.goto(origin);
  await p.locator("#crew .guest").waitFor();
  return p;
};
const press=(p,name)=>p.getByRole("button",{name,exact:true}).click();
const record=p=>p.evaluate(()=>JSON.parse(localStorage.getItem("colony.resumeSeat")));
const playing=p=>p.locator("#map .terrain").first().waitFor();
const response=(p,op)=>p.waitForResponse(r=>r.url().endsWith("/api/v1/"+op)&&r.status()===200);
async function rejected(p,r,op,body,overrides={}){
  // Same authenticated cookie as the original tab, but an old or forged
  // capability. Nothing from the room should be disclosed on rejection.
  const x=await p.evaluate(async({r,op,body,overrides})=>{
    const res=await fetch("/api/v1/"+op,{method:"POST",headers:{
      "Content-Type":"application/json","X-Colony":"1","X-Colony-Page":r.page,"X-Colony-Seat":r.proof,...overrides
    },body:JSON.stringify(body)});
    return {status:res.status,value:await res.json()};
  },{r,op,body,overrides});
  assert.equal(x.status,404);assert.equal(x.value.view,undefined);
}
try{
  let p=await open();
  assert.equal(await p.evaluate(()=>!!navigator.locks),true,"Web Locks required for persisted resume");
  await press(p,"Start multiplayer game");await p.selectOption("#robots","2");
  await press(p,"Start game");const first=response(p,"poll");await press(p,"Begin play");await playing(p);
  const v=await(await first).json(),initial=await record(p);assert.equal(v.seat,0);assert.ok(initial.id&&initial.proof);
  // Another live tab with the same cookie sees the resume option, but cannot
  // claim the player lock or emit a resume request while the owner is active.
  const second=await open();let attempts=0;
  second.on("request",r=>{if(r.url().endsWith("/api/v1/resume"))attempts++;});
  await press(second,"Resume game");
  await second.getByText("A player game is open in another tab. Close it first to resume here.",{exact:true}).waitFor();
  assert.equal(attempts,0);await press(second,"Back");await second.locator("#solo").waitFor();await second.close();
  // The browser's real reload navigates to Home, retains capability only in
  // this browser origin and resumes via a fresh page nonce.
  const resumed=response(p,"resume");await p.reload();await playing(p);
  const rv=await(await resumed).json(),after=await record(p);
  assert.equal(rv.seat,v.seat);assert.ok(rv.revision>=v.revision);
  assert.equal(after.id,initial.id);assert.equal(after.proof,initial.proof);assert.notEqual(after.page,initial.page);
  assert.ok(!rv.replaced.includes(0));
  await rejected(p,initial,"poll",{id:initial.id});
  await rejected(p,after,"poll",{id:initial.id},{"X-Colony-Seat":crypto.randomUUID()});
  await rejected(p,after,"resume",{id:initial.id,previous:initial.page},{"X-Colony-Page":crypto.randomUUID()});
  // Closing the tab releases browser exclusivity without forfeiting the
  // server seat. Reopening the site in a new tab resumes that exact room.
  await p.close();p=await open();const again=response(p,"resume");
  await press(p,"Resume game");await playing(p);
  const av=await(await again).json(),last=await record(p);
  assert.equal(av.seat,0);assert.ok(av.revision>=rv.revision);assert.ok(!av.replaced.includes(0));
  assert.equal(last.id,initial.id);assert.equal(last.proof,initial.proof);assert.notEqual(last.page,after.page);
  await rejected(p,after,"poll",{id:last.id});
  // Explicit Leave is not a temporary disconnect: it removes the browser
  // capability, authoritatively replaces/retire the seat, and cannot resume.
  await p.locator("#menu").click();
  await press(p,"Leave game");
  const left=response(p,"leave");await press(p,"Leave game");await p.locator("#solo").waitFor();
  const lv=await(await left).json();assert.equal(lv.left,true);assert.equal(await record(p),null);
  await rejected(p,last,"resume",{id:last.id,previous:last.page},{"X-Colony-Page":crypto.randomUUID()});
  assert.deepEqual(errors,[]);
  console.log(engine.name(),"actual tab exclusivity, reload, close/reopen same seat, stale/forged capability, explicit retirement passed");
}finally{await browser.close();await server.dispose();}
