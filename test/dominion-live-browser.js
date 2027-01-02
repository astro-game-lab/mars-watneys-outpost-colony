import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {decision} from "../src/schedule.js";
import assert from "node:assert/strict";
import {setTimeout as sleep} from "node:timers/promises";
const engine=process.argv[2]==="webkit"?webkit:chromium;
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
const worker=await runtime(false),url=(await worker.ready).origin;
const click=(p,name)=>p.getByRole("button",{name,exact:true}).click();
const until=async(condition,label)=>{for(let i=0;i<400;i++){if(await condition())return;await sleep(100);}throw Error(label);};
try{
 for(const [gameType,scenario,title,seats,bots,invite] of (engine===chromium?
  [["dominion","uncharted-lands","Uncharted Lands",6,0,false],["dominion","water-lifeline","Water Lifeline",4,1,true]]:
  [["frontier","sentinel-outbreak","Sentinel Outbreak",3,0,true],["dominion","deep-frontier","Deep Frontier",4,0,false]])){
  const n=seats-bots,pages=[],views=[],faults=[],polls=[],responses=[];
  let duplicates=0;
  try{
   for(let i=0;i<n;i++){
    const p=await browser.newPage({hasTouch:true,viewport:i?{width:1280,height:900}:{width:390,height:730}});
    pages.push(p);polls.push([]);p.setDefaultTimeout(20000);p.on("pageerror",e=>faults.push(e.message));
    p.on("request",r=>{if(r.url().endsWith("/poll"))polls[i].push(performance.now());});
    p.on("response",async r=>{
      if(!/\/(poll|command)$/.test(r.url()))return;
      const x=await r.json().catch(()=>null);if(!x?.view)return;
      const v=x.view;
      if(v.version!==4||x.seat!==i||v.deck||v.log||v.initial||v.scenario||v.effects||v.fog||
        v.players.some(p=>p.id!==i&&(p.hand||p.cards))||v.progress?.some((p,j)=>j!==i&&p.hand)||
        v.effect&&v.effect.actor!==i&&(v.effect.targets||v.effect.reward||v.effect.destination))faults.push("privacy");
      if(x.duplicate)duplicates++;
      views[i]=x;if(r.url().endsWith("/command"))responses.push(x);
    });
    await p.goto(url);
    // Wait for actual server-issued nickname, not the initial ellipsis.
    await p.waitForFunction(()=>/^[A-Za-z]{1,9}[0-9]{3,5}$/.test(document.querySelector("#crew .guest")?.textContent??""));
   }
   const host=pages[0];await click(host,"Start multiplayer game");await host.selectOption("#total",String(seats));
   await host.selectOption("#gameType",gameType);assert.equal(await host.locator("#scenario option").count(),10);
   await host.selectOption("#scenario",scenario);await host.selectOption("#robots",String(bots));
   if(!invite)await host.selectOption("#visibility","Public");await click(host,"Start game");
   const name=new RegExp((gameType==="dominion"?"Dominion":"Frontier")+" · "+title);
   await host.getByText(name).waitFor();
   for(const p of pages.slice(1)){
    if(invite){await host.fill("#invite",await p.locator("#crew .guest").innerText());await click(host,"Invite");await host.getByText("Invitation sent",{exact:true}).waitFor();await p.getByText(name).waitFor();await click(p,"Accept");}
    else{await click(p,"Join multiplayer game");await p.locator(".game-row").filter({hasText:name}).click();await click(p,"Join game");}
    await click(p,"Ready");
   }
   await click(host,"Begin play");await Promise.all(pages.map(p=>p.waitForSelector("#hand")));
   await until(()=>views.every(Boolean)&&views.length===n,"all live views");
   await until(()=>polls.every(a=>a.length>=4),"heartbeat cadence");
   const cadence=polls.map(a=>Math.round((a.at(-1)-a[1])/(a.length-2)));
   assert.ok(cadence.every(t=>t>=2000&&t<4300),String(cadence));
   if(engine===chromium&&!bots)await host.route("**/api/v1/command",async r=>{await r.fetch();await r.abort();},{times:1});
   await click(host,"Roll dice");
   if(engine===chromium&&!bots)await until(()=>duplicates===1,"lost receipt retry");
   const latest=()=>views.filter(Boolean).toSorted((a,b)=>b.revision-a.revision)[0];
   await until(()=>latest().revision>=1,"first accepted roll");
   let reconnected=false,opening=0;
   for(let i=0;i<100;i++){
     const v=latest().view,actor=decision(v);
     if(v.phase==="roll")break;
     if(actor>=n){await until(()=>latest().revision>v.revision,"bot step");continue;}
     await until(()=>views[actor].revision>=v.revision,"acting seat current");
     const p=pages[actor],current=views[actor].view;
     if(current.phase==="start"){await click(p,"Roll dice");}
     else if(["initialHabitat","initialRoad","station"].includes(current.phase)){
       if(!reconnected){
         reconnected=true;await p.context().setOffline(true);await sleep(500);await p.context().setOffline(false);
         await p.waitForSelector("#map circle.legal");
       }
       await p.locator("#map circle.legal").first().press("Enter");
       // Edges permitting either type require the explicit choice.
       if(current.phase==="initialRoad"){
         const choices=p.getByRole("button",{name:/^Build (Road|Rover)$/});
         if(await choices.count())await choices.first().click();
       }
       opening++;
     }else if(current.phase==="hub"){
       for(let j=0;j<current.choicesDue;j++)await p.locator("#selector button:enabled").first().click();
       await click(p,"Confirm");
     }else if(current.phase==="effect"){
       const e=current.effect,action=current.actions[0];
       if(["route","edge","number-source"].includes(e.kind)){
         await p.locator('[data-id="'+String(action.target).split("|").at(-1)+'"]').first().press("Enter");
         if(e.kind==="number-source")await click(p,"Confirm");
         else if(await p.locator("#info button.primary").count())await p.locator("#info button.primary").first().click();
       }else await p.locator("#info button.primary").first().click();
     }else throw Error("Unexpected opening "+current.phase);
     await until(()=>latest().revision>current.revision,"accepted placement");
   }
   assert.equal(latest().view.phase,"roll");assert.ok(opening>=4);
   const active=decision(latest().view),survivor=pages[(active+1)%n];
   if(active<n&&n>1){
     const revision=latest().revision;await pages[active].reload();await pages[active].waitForSelector("#hand");
     await until(()=>views[active]?.view&&views[active].revision>=revision&&!views[active].replaced.includes(active),"refresh restored existing seat");
     await pages[active].locator("#menu").click();await click(pages[active],"Leave game");await click(pages[active],"Leave game");
     await until(()=>views.some((x,i)=>i!==active&&x?.replaced?.includes(active)&&x.revision>revision),"explicit departure bot takeover");
     assert.equal(await pages[active].locator("#hand").count(),0);
   }
   assert.deepEqual(faults,[]);
   console.log(engine.name(),gameType,scenario,seats,bots,"opening, polling, reconnect, receipt, departure passed",cadence,responses.length,duplicates);
  }finally{for(const p of pages)await p.close();}
 }
}finally{await browser.close();await worker.dispose();}
