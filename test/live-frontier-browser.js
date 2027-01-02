import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import assert from "node:assert/strict";
import {setTimeout as sleep} from "node:timers/promises";
const web=process.argv[2]==="webkit",engine=web?webkit:chromium;
const browser=await engine.launch({executablePath:web?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
const trading=process.argv.includes("--trade");

const staged=trading?(await import("./pending-fixtures.js")).fixture.replace(
 "grant(0,\"M\",2);",'s.phase="trade";s.offer={give:{M:1},want:{O:1},responses:{}};grant(0,"M",4);'):undefined;
const mf=await runtime(false,0,staged),url=(await mf.ready).origin;
const click=(p,name)=>p.getByRole("button",{name,exact:true}).click();
const until=async(condition,label)=>{
 for(let i=0;i<300;i++){if(await condition())return;await sleep(100);}
 throw Error(label);
};
const pages=[],views=[],faults=[],polls=[],n=web?3:6;
let duplicates=0,commands=0;
try{
 for(let i=0;i<n;i++){
   const p=await browser.newPage({hasTouch:true,viewport:i?{width:1280,height:900}:{width:375,height:667}});
   pages.push(p);polls.push([]);
   p.setDefaultTimeout(20000);
   p.on("pageerror",()=>faults.push("page"));
   p.on("request",r=>{if(r.url().endsWith("/poll"))polls[i].push(performance.now());});
   p.on("response",async r=>{
     if(!/\/(poll|command)$/.test(r.url()))return;
     const x=await r.json().catch(()=>null);
     if(!x?.view)return;
     const v=x.view;
     if(v.version!==2||x.seat!==i||v.deck||v.log||v.stationBag||v.fog||v.players.some(p=>p.id!==i&&(p.hand||p.cards)))faults.push("privacy");
     if(x.duplicate)duplicates++;
     if(r.url().endsWith("/command"))commands++;
     views[i]={phase:v.phase,active:v.active,revision:v.revision,replaced:x.replaced,legal:v.actions.length,stations:v.stations.length};
   });
   await p.goto(url);await p.waitForSelector("#crew .guest");
 }
 const host=pages[0];
 await click(host,"Start multiplayer game");
 await host.selectOption("#total",String(n));
 await host.selectOption("#gameType","frontier");
 assert.equal(await host.locator("#scenario option").count(),10);
 await host.selectOption("#scenario",trading?"territories":"uncharted-lands");
 const title=trading?/Frontier · .*Territories/:/Frontier · Uncharted Lands/;
 if(!trading)assert.equal(await host.inputValue("#layout"),"variable");
 if(!web)await host.selectOption("#visibility","Public");
 await click(host,"Start game");
 await host.getByText(title).waitFor();
 for(const p of pages.slice(1)){
   if(web){
     await host.fill("#invite",await p.locator("#crew .guest").innerText());
     await click(host,"Invite");
     await p.getByText(title).waitFor();
     await click(p,"Accept");
   }else{
     await click(p,"Join multiplayer game");
     await p.locator(".game-row").filter({hasText:title}).click();
     await click(p,"Join game");
   }
   await click(p,"Ready");
 }
 await click(host,"Begin play");
 await Promise.all(pages.map(p=>p.waitForSelector("#hand")));
 await until(()=>polls.every(t=>t.length>=4),"heartbeat");
 const cadence=polls.map(t=>Math.round((t.at(-1)-t[1])/(t.length-2)));
 if(trading){
   assert.ok(cadence.every(t=>t>=1260&&t<2000));
   const receipt=host.waitForResponse(r=>r.url().endsWith("/command"));
   await click(host,"Cancel offer");
   const x=await (await receipt).json();
   assert.ok(x.revision===1&&x.view.phase==="action"&&!x.view.offer);
   await until(()=>views.every(v=>v.phase==="action"),"trade close");
   assert.equal(faults.length,0);
   console.log("trade cadence ms",cadence,"cancel receipt and viewer updates passed");
   const panel=host.locator("#panel"),trade=panel.locator("button.primary");
   for(const width of [1440,320]){
     await host.setViewportSize({width,height:width===320?568:900});
     await host.locator("footer .trade").click();
     assert.ok(await trade.isDisabled());
     const height=(await panel.boundingBox()).height;
     await host.locator("#hand button").nth(1).click();
     await panel.locator(".ask").click();
     await host.locator("#selector button").nth(2).click();
     assert.ok(await trade.isEnabled());
     for(const selector of ['footer .trade-art','#panel .trade-art']){
       const artwork=host.locator(selector);
       assert.equal(await artwork.locator('path').count(),1);
       assert.equal(await artwork.locator('rect').count(),0);
       assert.equal(await artwork.locator('path').getAttribute('d'),"M7 22H37 M15 14L7 22L15 30 M29 14L37 22L29 30");
       assert.equal(await artwork.locator('path').evaluate(p=>getComputedStyle(p).strokeWidth),'1.8px');
       assert.equal(await artwork.getAttribute('viewBox'),'0 0 44 44');
     }
     const metrics=await host.evaluate(()=>["footer","#panel"].map(id=>{
       const svg=document.querySelector(id+" .trade-art"),r=svg.getBoundingClientRect();
       const b=svg.parentElement.getBoundingClientRect(),style=getComputedStyle(svg);
       return [r.width,r.height,style.stroke,getComputedStyle(svg.parentElement).backgroundColor,
         b.width,b.height,Math.abs(b.x+b.width/2-r.x-r.width/2),Math.abs(b.y+b.height/2-r.y-r.height/2)];
     }));
     console.log("Trade",width,JSON.stringify(metrics));
     const [footer,confirm]=metrics;
     const size=width===1440?88:44;
     assert.deepEqual(footer.slice(0,3),[size,size,"rgb(252, 243, 228)"]);
     assert.deepEqual(confirm.slice(0,6),[44,44,"rgb(37, 26, 20)","rgb(255, 199, 140)",44,44]);
     assert.ok(confirm.slice(6).every(d=>d<0.1));
     assert.equal((await panel.boundingBox()).height,height);
     if(process.env.SHOTS){
       await panel.screenshot({path:process.env.SHOTS+"/"+engine.name()+width+"-panel.png"});
       await host.locator('footer').screenshot({path:process.env.SHOTS+"/"+engine.name()+width+"-footer.png"});
     }
     if(width===1440){
       for(let i=0;i<3;i++)await host.locator("#hand button").nth(1).click();
       assert.equal(await panel.locator(".supply svg").evaluate(e=>e.getBoundingClientRect().width),25);
       assert.equal((await panel.boundingBox()).height,height);
       await click(host,"Close panel");
     }
   }
   await trade.click();
   await until(()=>views.every(v=>v.phase==="trade"),"offer received");
   await click(host,"Cancel offer");
   await until(()=>views.every(v=>v.phase==="action"&&v.revision===3),"offer recovery");
   assert.equal(faults.length,0);
   console.log("offer submission and recovery passed");
 }else{
 assert.ok(cadence.every(t=>t>=2050&&t<3800));
 console.log("client count",n,"normal poll means ms",cadence);
 if(!web){
   await host.route("**/api/v1/command",async route=>{
     await route.fetch();await route.abort();
   },{times:1});
 }
 await click(host,"Roll dice");
 if(!web)await until(()=>duplicates===1,"missing duplicate receipt");
 await until(()=>views[0]?.revision===1,"roll receipt");
 for(let i=1;i<25;i++){
   const latest=views.toSorted((a,b)=>b.revision-a.revision)[0];
   if(latest.phase!=="start")break;
   const p=pages[latest.active];
   await click(p,"Roll dice");
   await until(()=>views[latest.active]?.revision>latest.revision,"roll");
 }
 await until(()=>views.every(v=>v.phase==="station"),"station phase");
 const actor=views[0].active,owner=pages[actor];
 await owner.context().setOffline(true);
 await sleep(500);
 await owner.context().setOffline(false);
 await owner.waitForSelector('#map circle.legal');
 await owner.locator("#map circle.legal").first().press("Enter");
 await until(()=>views.every(v=>v.stations===1),"station receipt");
 const next=views[0].active;
 await pages[next].reload();
 await pages[next].waitForSelector("#hand");
 await until(()=>views[next]?.revision>=views[0]?.revision&&!views[next].replaced.includes(next),"refresh restored active seat");
 await pages[next].locator("#menu").click();await click(pages[next],"Leave game");await click(pages[next],"Leave game");
 const left=pages.filter((_,i)=>i!==next);
 await until(()=>views.some((v,i)=>i!==next&&v.replaced.includes(next)&&v.stations>=2),"station takeover");
 assert.equal(await pages[next].locator("#hand").count(),0);
 assert.equal(faults.length,0);
 console.log("recovered seat, station placement, refresh recovery and explicit mandatory bot takeover passed",commands,duplicates);
 }
 for(const p of pages)await p.goto("about:blank");
 await sleep(1000);
}finally{await browser.close();await mf.dispose();}
