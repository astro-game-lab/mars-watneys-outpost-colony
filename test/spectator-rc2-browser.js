import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {chooseBot} from "../src/bot.js";
import {emptyTurn} from "../src/schedule.js";
const engine=process.argv.includes("webkit")?webkit:chromium;
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH,headless:true});
const mf=await runtime(false),origin=(await mf.ready).origin;
const settings={seats:3,bots:["Easy","Easy"],mode:"fixed",fair:true,private:false};
const errors=[];
function client(cookie=""){
 const page=crypto.randomUUID(),proof=crypto.randomUUID();
 return async(op,b={},status=200)=>{
  const r=await fetch(origin+"/api/v1/"+op,{method:"POST",headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json","X-Colony":"1","X-Colony-Page":page,"X-Colony-Seat":proof},body:JSON.stringify(b)});
  if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];const x=await r.json();assert.equal(r.status,status,op+" "+JSON.stringify(x));return x;
 };
}
try{
 const host=client();await host("home");const {room:{id}}=await host("create",settings);await host("start",{id});const initial=await host("poll",{id});
 const viewer=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 viewer.on("pageerror",e=>errors.push(e.message));await viewer.goto(origin);
 await viewer.waitForFunction(()=>/^[A-Za-z]+[0-9]{3,5}$/.test(document.querySelector(".guest")?.textContent??""));
 const name=await viewer.locator(".guest").innerText();
 const cookie=(await viewer.context().cookies()).find(c=>c.name==="colony");assert.ok(cookie);
 const old=client(cookie.name+"="+cookie.value);assert.equal((await old("home")).name,name);
 const {room:{id:oldId}}=await old("create",settings);await old("start",{id:oldId});await old("poll",{id:oldId});
 await viewer.getByRole("button",{name:"Watch multiplayer game"}).click();
 await viewer.locator('input[value="'+id+'"]').check();
 await viewer.getByRole("button",{name:"Watch game",exact:true}).click();
 await viewer.getByText("Leave your player game before watching",{exact:true}).waitFor();
 // Wait through at least one directory poll. The observed RC1 flash must
 // not disappear; neither the error nor the confirmation may be replaced.
 await viewer.waitForTimeout(6500);assert.equal(await viewer.getByText("Leave your player game before watching",{exact:true}).isVisible(),true);
 await viewer.getByRole("button",{name:"Leave previous game"}).click();
 await viewer.getByRole("button",{name:"Cancel",exact:true}).click();
 await viewer.getByRole("button",{name:"Leave previous game"}).click();
 await viewer.waitForTimeout(6500);
 await viewer.getByRole("button",{name:"Confirm leave"}).click();
 await viewer.getByText("Leave your player game before watching",{exact:true}).waitFor({state:"hidden"});
 await viewer.locator('input[value="'+id+'"]').check();
 await viewer.getByRole("button",{name:"Watch game",exact:true}).click();
 await viewer.waitForSelector("body[data-spectator] #map .terrain",{timeout:20000});
 assert.equal(await viewer.locator("#spectator-nickname .guest").innerText(),name);
 await old("poll",{id:oldId},404);
 // The two deliberate 6.5s UI waits exceed the new 10s opening clock.
 // Keep the same real authorized command and notice/map assertion, but
 // obtain the current legal decision after spectator admission.
 let current;
 for(let n=0;n<100;n++){
  current=await host("poll",{id});
  if(current.view.actions.length&&(!current.clock||current.clock.frozen||current.clock.remaining>2500))break;
  await new Promise(r=>setTimeout(r,200));
 }
 assert.ok(current.view.actions.length,"Current host decision after spectator admission");
 const action=current.view.actions.find(a=>["roll","start","end"].includes(a.type))??chooseBot(current.view,0,"Easy",emptyTurn());
 const command=await host("command",{id,command:{id:"opening",version:current.view.version,actor:0,revision:current.revision,action}});
 assert.ok(command.revision>initial.revision);
 // No player polling after the human command; bot events drive the view.
 await viewer.locator("#turn-roll:not([hidden])").waitFor();
 await viewer.locator("#notice:not(:empty)").waitFor();
 const position=()=>viewer.evaluate(()=>{const r=q=>document.querySelector(q).getBoundingClientRect();const d=r("#turn-roll"),m=r("main");return [d.x,d.y,m.x,m.y,m.width,m.height,document.querySelector("#map").getAttribute("viewBox")];});
 const overlay=await viewer.evaluate(()=>{const n=document.querySelector("#notice"),m=document.querySelector("main").getBoundingClientRect();return{style:getComputedStyle(n).position,y:n.getBoundingClientRect().top,mapY:m.top};});
 assert.equal(overlay.style,"absolute");assert.ok(Math.abs(overlay.y-overlay.mapY)<2);
 const before=await position();await viewer.locator("#notice").waitFor({state:"hidden",timeout:25000});const after=await position();assert.deepEqual(after,before,"dice or map moved as notices changed");
 assert.equal(await viewer.locator("#turn-roll").isVisible(),true);
 assert.deepEqual(errors,[]);
 console.log(engine.name(),"stale-session persistent prompt, cancel/confirm, same nickname, independent bot dice and stationary notice/map passed.");
}finally{await browser.close();await mf.dispose();}
