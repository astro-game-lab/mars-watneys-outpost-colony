import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
const engine=process.argv.includes("webkit")?webkit:chromium;
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH,headless:true});
const mf=await runtime(false),origin=(await mf.ready).origin;
const configs=[
 {gameType:"base",mode:"fixed"},
 {gameType:"frontier",scenarioId:"into-the-unknown",mapRevision:2025,mode:"fixed"},
 {gameType:"ascendancy",rulesetVersion:1,mode:"fixed"},
 {gameType:"dominion",scenarioId:"deep-frontier",mapRevision:2021,rulesetVersion:1,mode:"variable"},
 {gameType:"frontier",scenarioId:"sentinel-outbreak",mapRevision:2021,rulesetVersion:1,mode:"variable"},
 {gameType:"dominion",scenarioId:"water-lifeline",mapRevision:2021,rulesetVersion:1,mode:"variable"},
 {gameType:"dominion",scenarioId:"forbidden-zone",mapRevision:2021,rulesetVersion:1,mode:"variable"}
];
let cookie="",page=crypto.randomUUID(),proof=crypto.randomUUID();
async function post(op,data={}){
 const r=await fetch(origin+"/api/v1/"+op,{method:"POST",headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json","X-Colony":"1","X-Colony-Page":page,"X-Colony-Seat":proof},body:JSON.stringify(data)});
 if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
 const j=await r.json();assert.equal(r.status,200,JSON.stringify(j));return j;
}
const errors=[];
try{
 const viewer=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 viewer.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
 for(const [i,config] of configs.entries()){
   // Each fixture represents a fresh host document and credential; leaving
   // a match retires its page proof, and the per-guest create limit is six.
   cookie="";page=crypto.randomUUID();proof=crypto.randomUUID();await post("home");
   const {room:{id}}=await post("create",{...config,seats:3,bots:["Easy","Easy"],private:false,fair:true});
   await post("start",{id});const initial=await post("poll",{id});
   await viewer.setViewportSize({width:i%2?1920:390,height:i%2?1080:844});
   await viewer.goto(origin);await viewer.getByRole("button",{name:"Watch multiplayer game"}).click();
   await viewer.locator(`input[value="${id}"]`).check();
   await viewer.getByRole("button",{name:"Watch game",exact:true}).click();
   await viewer.waitForSelector("body[data-spectator] #map .terrain");
   assert.equal(await viewer.locator("#map .terrain").count(),initial.view.tiles.length);
   assert.equal(await viewer.locator("footer").isVisible(),false);
   assert.equal(await viewer.locator("#map .legal").count(),0);
   await viewer.locator("#crew .badge button").first().click();
   const info=await viewer.locator("#info").innerText();assert.match(info,/\d+ VP cards?/);assert.doesNotMatch(info.replace(/\d+ VP cards?/,""),/resources|commodities|cards/);
   await viewer.locator("#crew .badge button").first().click();
   if(config.gameType==="ascendancy"||config.gameType==="dominion"){
     assert.equal(await viewer.locator(".raid-route .raid-stop").count(),8);
     assert.equal(await viewer.locator("#guides .guide").count(),3);
     assert.match(await viewer.locator("#guides .guide:nth-child(3) h2").innerText(),/^Development · /);
   }
   if(config.scenarioId==="deep-frontier")assert.ok(await viewer.locator(".supply-pod").count()>0);
   if(config.scenarioId==="water-lifeline")assert.equal(await viewer.locator(".pipeline-chit").count(),9);
   if(config.scenarioId==="forbidden-zone")assert.equal(await viewer.locator(".sentinel-encounter").count(),19);
   await viewer.locator("#map").focus();const before=await viewer.locator("#map").getAttribute("viewBox");await viewer.keyboard.press("ArrowRight");const after=await viewer.locator("#map").getAttribute("viewBox");assert.notEqual(before,after);
   await viewer.locator("#menu").click();await viewer.getByRole("button",{name:"Leave game",exact:true}).click();await viewer.getByRole("button",{name:"Leave game",exact:true}).click();
   await viewer.getByRole("button",{name:"Watch multiplayer game"}).waitFor();
   await post("leave",{id});console.log(engine.name(),config.gameType,config.scenarioId??"", "observer passed");
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();await mf.dispose();}
