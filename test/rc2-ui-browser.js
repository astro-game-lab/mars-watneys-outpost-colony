// RC2 display ordering, coin-only command, and fixed-time inspection notes.
// Real packaged page; cost quotes sampled from deterministic legal engine
// states only. Bot/spectator timing exercises use unchanged real controllers.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {chromium,webkit} from "playwright";
import {service,command,chooseBot} from "./service.js";
import {createIsolatedV6,project,step} from "../src/rules/engine.js";
import {decision,advance,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
const engine=process.argv.includes("webkit")?webkit:chromium;
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH,headless:true});
const srv=await service();
const errors=[];
const order=[..."PMOFW","electronics","lifeSupport","fuel","credits"],rank=k=>order.indexOf(k);
const checkOrder=keys=>{assert.ok(keys.every(k=>rank(k)>=0),String(keys));assert.deepEqual(keys,[...keys].sort((a,b)=>rank(a)-rank(b)));};
const injection=`
window.rc2Snapshot=(view,actor)=>{
 clearTimeout(timer);clearChitNote();clear();difficulty="";seat=actor;s=view;locked=false;botFailure="";
 crew=s.players.map((p,i)=>({name:"Player "+(i+1),color:colors[i],bot:false}));
 controller={remote:false,paused:false,view:()=>s,submit:cmd=>{window.receipt=cmd.action;throw Error("Receipt intercepted");}};
 previousMap="";reportedRaid=s.raid?.arrivals??0;previousSites=s.buildings;
 guides();render();crop(true);clearTimeout(timer);window.receipt=null;
};`;
const cases={};
if(!process.env.NOTES_ONLY){
 const config={gameType:"discovery",scenarioId:"new-horizons",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027};
 const draw=seeded(206),random=seeded(83);let state=createIsolatedV6(config,draw),memory=emptyTurn(),active=state.active;
 for(let i=0;i<2500&&state.phase!=="finished"&&(!cases.colonist||!cases.credit);i++){
   const actor=decision(state),view=project(state,actor);if(active!==state.active){memory=emptyTurn();active=state.active;}
   const colonist=view.actions.find(a=>a.type==="buildColonist");
   if(colonist&&!cases.colonist)cases.colonist={view,actor,action:colonist};
   const credit=view.actions.find(a=>a.type==="creditExchange");
   if(credit&&view.discovery.credits[actor]===0&&!cases.credit)cases.credit={view,actor,action:credit};
   const action=chooseBot(view,actor,"Medium",memory,()=>random(100000)/100000);
   assert.ok(action);state=step(state,{version:6,actor,revision:state.revision,id:"rc2-"+i,action},draw);memory=advance(memory,action);
 }
 assert.ok(cases.colonist&&cases.credit,"Real legal Colonist/zero-Credit exchange states");
}
const newPage=async(viewport={width:1280,height:800})=>{
 const page=await browser.newPage({viewport});page.setDefaultTimeout(15000);
 page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)});page.on("response",r=>{if(r.status()>=400)console.error("HTTP",r.status(),r.url());});return page;
};
async function solo(page,type,scenario){
 if(await page.locator("#menu").isVisible()){
   await page.locator("#menu").click();await page.getByRole("button",{name:"Leave game",exact:true}).click();
   await page.getByRole("button",{name:"Leave game",exact:true}).click();
 }else await page.goto(srv.origin,{waitUntil:"domcontentloaded"});
 await page.locator("#solo").waitFor({timeout:30000});await page.locator("#solo").click();await page.selectOption("#gameType",type);
 if(scenario)await page.selectOption("#scenario",scenario);
 await page.selectOption("#opponents","2");await page.locator("#home .primary").click();
 await page.waitForSelector("#map .terrain");
}
async function startAudit(page){
 await page.evaluate(()=>{
  const dock=document.querySelector(".info-dock"),crew=document.querySelector("#crew");
  window.noteAudit={added:null,removed:null,redraws:0,text:null,node:null};
  const audit=window.noteAudit,observer=new MutationObserver(records=>{
    const note=dock.querySelector(".chit-note");
    if(note&&!audit.node){audit.added=performance.now();audit.node=note;audit.text=note.textContent;}
    if(audit.node&&note===audit.node&&records.some(r=>r.target===crew))audit.redraws++;
    if(audit.node&&!audit.node.isConnected&&audit.removed===null)audit.removed=performance.now();
  });
  observer.observe(dock,{childList:true,subtree:true});observer.observe(crew,{childList:true});
  window.noteAuditObserver=observer;
 });
}
async function showNote(page){
 const hit=page.locator('#map [data-chit="mission-control"]').first();
 await hit.evaluate(el=>el.focus({preventScroll:true}));await hit.press("Enter");
 const note=page.locator(".info-dock .chit-note");await note.waitFor({state:"visible"});
 assert.match(await note.innerText(),/Mission Control/);
}
async function finishAudit(page,caption,mandatory=false){
 await page.waitForFunction(()=>window.noteAudit.redraws>=1,null,{timeout:4500});
 assert.equal(await page.evaluate(()=>window.noteAudit.node===document.querySelector(".chit-note")),true);
 assert.match(await page.locator(".chit-note").innerText(),/Mission Control/);
 assert.ok((await page.locator("#info").innerText()).trim(),"Higher-priority turn prompt remains present");
 if(mandatory){
   await page.waitForFunction(()=>{const n=document.querySelector(".chit-note"),info=document.querySelector("#info");return n===window.noteAudit.node&&!/Thinking/.test(info.textContent)&&/Place |Choose |Discard/.test(info.textContent)&&document.querySelector("#map [data-id].legal");},null,{timeout:4500});
   const geometry=await page.evaluate(()=>{const n=document.querySelector(".chit-note"),p=document.querySelector("#info"),a=n.getBoundingClientRect(),b=p.getBoundingClientRect();return {noteTop:a.top,promptBottom:b.bottom,pointer:getComputedStyle(n).pointerEvents,prompt:p.textContent};});
   assert.ok(geometry.noteTop>=geometry.promptBottom-1,JSON.stringify(geometry));assert.equal(geometry.pointer,"none");
   console.log(engine.name(),"actual asynchronous human mandatory panel remains visible and unobstructed",geometry.prompt);
 }
 await page.locator(".chit-note").waitFor({state:"detached",timeout:6500});
 const a=await page.evaluate(()=>{const {added,removed,redraws,text}=window.noteAudit;window.noteAuditObserver.disconnect();return {added,removed,redraws,text};});
 assert.ok(a.redraws>=1&&a.removed-a.added>=4750&&a.removed-a.added<=6500,JSON.stringify(a));
 console.log(engine.name(),caption,"same contextual note survived",a.redraws,"redraws, expired after",Math.round(a.removed-a.added),"ms");
}
try{
 if(!process.env.NOTES_ONLY){
  const page=await newPage();
  await page.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+injection}));
  try{
   for(const [type,scenario] of [["base",null],["frontier","great-projects"],["ascendancy",null],["dominion","deep-frontier"],["prosperity","canyons"],["prosperity","freight"],["discovery","grand-discovery"]]){
    await solo(page,type,scenario);
    const rows=await page.locator('.guide[aria-label="Building costs"] .costRow').evaluateAll(els=>els.map(el=>({text:el.children[1].textContent,keys:[...el.querySelectorAll(".stack[data-resource]")].map(c=>c.dataset.resource)})));
    assert.ok(rows.length>=3,JSON.stringify(rows));
    assert.equal(await page.locator('.guide[aria-label="Building costs"] .guide-copy > p').count(),0);
    const missionText=await page.locator('.guide[aria-label="Mission"] .guide-copy').textContent();
    if(["base","frontier"].includes(type)||type==="prosperity"&&["canyons","freight"].includes(scenario))assert.match(missionText,/Play one development card per turn/);
    if(type==="discovery")assert.match(missionText,/Exchange License permits/);
    for(const layout of [{width:1280,height:800},{width:320,height:700}]){
      await page.setViewportSize(layout);
      const geometry=await page.locator('.guide[aria-label="Building costs"] .costRow').evaluateAll(els=>els.map(el=>{
        const [graphic,name,cost]=[...el.children].map(c=>c.getBoundingClientRect());
        return {name:el.children[1].textContent,secondary:!!el.querySelector("small"),gap:name.left-graphic.right,centerOffset:(name.top+name.bottom-graphic.top-graphic.bottom)/2,costGap:cost.left-name.right,rowRight:el.getBoundingClientRect().right,costRight:cost.right};
      }));
      for(const row of geometry){
        assert.equal(row.secondary,false,JSON.stringify(row));
        assert.ok(row.gap>=7.5&&row.costGap>=7.5,JSON.stringify(row));
        assert.ok(Math.abs(row.centerOffset)<=.5,JSON.stringify(row));
        assert.ok(row.costRight<=row.rowRight+1,JSON.stringify(row));
      }
      if(process.env.COST_SCREENSHOT&&type==="discovery"&&layout.width===1280){
        await page.locator("#menu").click();await page.getByRole("button",{name:"Building costs",exact:true}).click();
        await page.locator('.guide[aria-label="Building costs"] article').screenshot({path:process.env.COST_SCREENSHOT});
      }
    }
    await page.setViewportSize({width:1280,height:800});
    for(const row of rows){assert.ok(row.keys.length,row.text);checkOrder(row.keys);}
    if(type==="discovery")assert.deepEqual(rows.find(r=>r.text.startsWith("Colonist")).keys,["P","M","O","F"]);
    if(scenario==="freight")checkOrder(await page.locator('.guide[aria-label="Hauler"] .stack[data-resource]').evaluateAll(els=>els.map(e=>e.dataset.resource)));
    console.log(engine.name(),type,scenario??"","ordered cost guide",rows.length,"rows PASS");
   }
   const install=f=>page.evaluate(({view,actor})=>window.rc2Snapshot(view,actor),f);
   await install(cases.colonist);
   await page.locator('[data-id="'+cases.colonist.action.vertex+'"]').first().press("Enter");
   const keys=await page.locator("#info .discovery-build-choice").filter({has:page.getByRole("button",{name:"Build Colonist",exact:true})}).locator(".stack[data-resource]").evaluateAll(els=>els.map(e=>e.dataset.resource));
   assert.deepEqual(keys,["P","M","O","F"]);await page.getByRole("button",{name:"Build Colonist",exact:true}).click();
   assert.deepEqual(await page.evaluate(()=>window.receipt),cases.colonist.action);
   await install(cases.credit);
   const coin=page.getByRole("button",{name:"Exchange for Credits",exact:true});
   assert.equal(await coin.getAttribute("title"),"Exchange for Credits");
   assert.equal(await coin.locator("svg.credit-exchange-coin circle").count(),1);
   assert.match(await coin.locator("svg.credit-exchange-coin path").getAttribute("d"),/M10\.8 5v14M13\.2 5v14$/);
   assert.equal(await coin.locator("polygon,image,text").count(),0);
   await coin.click();assert.match(await page.locator("#info").innerText(),/Exchange resources for Credits/);
   const a=cases.credit.action,label={P:"Power",M:"Materials",O:"Oxygen",F:"Food",W:"Water"}[a.resource];
   await page.getByRole("button",{name:"Exchange "+a.rate+" "+label+" for a Credit",exact:true}).click();
   assert.deepEqual(await page.evaluate(()=>window.receipt),a);
   console.log(engine.name(),"actual ordered Colonist quote and zero-Credit coin command exact receipts PASS");
  }finally{await page.close();}
 }
 if(!process.env.COSTS_ONLY){
  const soloPage=await newPage();
  try{
   // This fixture needs a human mandatory map prompt during the note's
   // genuine five-second duration. Pin only the supported solo draw input;
   // seed 1 completes both ordinary bot opening rolls and the human wins
   // first placement. No scheduler, renderer, rules or timing substitution.
   const source=readFileSync("public/src/solo-home.js","utf8"),needle="const game = solo({",tail="config: assignSeats(config, colors.indexOf(profile.color)),\n        });";
   assert.ok(source.includes(needle)&&source.includes(tail));
   await soloPage.route("**/src/solo-home.js",r=>r.fulfill({contentType:"text/javascript",body:source.replace(needle,`const draw=(${seeded})(1); ${needle}`).replace(tail,"config: assignSeats(config, colors.indexOf(profile.color),draw),\n        },draw);")}));
   await solo(soloPage,"discovery","grand-discovery");
   await soloPage.getByRole("button",{name:"Roll dice",exact:true}).click();
   // If the human won first placement, commit one real legal setup action
   // so that a bot's next turn is guaranteed without changing game entropy.
   if(!(await soloPage.locator("#info").innerText()).includes("Thinking")){
     const place=soloPage.locator("#map [data-id].legal").first();
     await place.evaluate(el=>el.focus({preventScroll:true}));await place.press("Enter");
   }
   await soloPage.waitForFunction(()=>document.querySelector("#info")?.textContent.includes("Thinking"));
   await startAudit(soloPage);await showNote(soloPage);await finishAudit(soloPage,"actual local bot move",true);
   // The newly active mandatory human action is genuinely clickable even
   // when a context note is visible, and explicitly consuming it dismisses.
   await showNote(soloPage);
   const required=soloPage.locator("#map [data-id].legal").first();
   await required.evaluate(el=>el.focus({preventScroll:true}));await required.click();
   assert.equal(await soloPage.locator(".chit-note").count(),0);
   console.log(engine.name(),"actual mandatory human map action remains clickable PASS");
   await showNote(soloPage);await soloPage.locator("#menu").click();
   assert.equal(await soloPage.locator(".chit-note").count(),0);
   assert.equal(await soloPage.locator("#tools").isVisible(),true);
   console.log(engine.name(),"higher-priority explicit menu remains accessible PASS");
  }finally{await soloPage.close()}
  const host=srv.guest();await host("home");
  const {room:{id}}=await host("create",{gameType:"discovery",scenarioId:"grand-discovery",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027,bots:["Easy","Easy"],private:false,fair:true});
  await host("start",{id});let x=await host("poll",{id});
  for(let n=0;n<30&&!x.view.actions.length;n++){await new Promise(r=>setTimeout(r,300));x=await host("poll",{id});}
  assert.ok(x.view.actions.length,"Host has a real committed move");
  const watcher=await newPage({width:390,height:844});
  try{
   await watcher.goto(srv.origin);await watcher.getByRole("button",{name:"Watch multiplayer game"}).click();
   await watcher.locator('input[value="'+id+'"]').check();await watcher.getByRole("button",{name:"Watch game",exact:true}).click();
   await watcher.waitForSelector("body[data-spectator][data-discovery] #map .terrain");
   assert.equal(await watcher.locator("footer").isVisible(),false);
   assert.equal(await watcher.locator("#map .legal").count(),0);
   // The real 10-second opening clock can advance while a watcher connects.
   // Read the host's latest legal action immediately before inspecting, not
   // the stale pre-admission revision. The note still has to survive an
   // actual committed host command, not only an automated roll.
   for(let n=0;n<60;n++){
     x=await host("poll",{id});
     if(x.view.actions.length&&(!x.clock||x.clock.frozen||x.clock.remaining>2500))break;
     await new Promise(r=>setTimeout(r,200));
   }
   assert.ok(x.view.actions.length,"Host has a current legal move");
   await startAudit(watcher);await showNote(watcher);
   const action=x.view.actions[0];x=await host("command",{id,command:command(x,action)});
   await finishAudit(watcher,"actual public spectator committed host command");
   assert.equal(await watcher.locator("#map .legal").count(),0);
  }finally{await watcher.close()}
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();await srv.close();}
