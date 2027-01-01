// Capture real legal engine states, then invoke the packaged UI controls.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
import {runtime} from '../scripts/runtime.js';
import {createIsolatedV5,step,project} from '../src/rules/engine.js';
import {chooseBot} from '../src/bot.js';
import {decision,advance,emptyTurn} from '../src/schedule.js';
import {seeded} from './scenario.js';
const cases={};
const desired=['sampleRedeem','bridge','road','creditBuy','creditExchange','carrierBid','carrierPlace','invasionDeploy','invasionMove','freightMove','freightUpgrade','freightObstacle'];
for(const id of ['field-survey','canyons','trade-routes','marauder-invasion','freight','marauder-siege','economic-supremacy']){
 const rng=seeded(83),draw=seeded(203);let s=createIsolatedV5({gameType:'prosperity',scenarioId:id,seats:3,mode:'variable',rulesetVersion:1,mapRevision:id==='field-survey'?2027:2026},draw),memory=emptyTurn(),active=s.active;
 while(s.phase!=='finished'&&s.revision<5000){
  const actor=decision(s),view=project(s,actor);
  if(active!==s.active){memory=emptyTurn();active=s.active;}
  for(const type of desired)if(!cases[type]){
   const action=view.actions.find(a=>a.type===type&&(type!=='sampleRedeem'||a.reward==='supply')&&(type!=='carrierBid'||a.oxygen===0&&a.food===0)&&(type!=='invasionMove'||!a.boost&&!a.displace)&&(type!=='road'||id==='trade-routes'&&s.phase==='action')&&(type!=='creditExchange'||id==='marauder-invasion'));
   if(action)cases[type]={view,actor,action,id};
  }
  const a=chooseBot(view,actor,'Medium',memory,()=>rng(100000)/100000);s=step(s,{version:5,id:'interaction'+s.revision,actor,revision:s.revision,action:a},draw);memory=advance(memory,a);
 }
}
for(const type of desired)assert.ok(cases[type],type);
const injection=`
window.installSnapshot=(view,actor,colorOffset=0)=>{
 clearTimeout(timer);clear();difficulty="";seat=actor;s=view;locked=false;botFailure="";
 crew=s.players.map((p,i)=>({name:"Player "+(i+1),color:colors[(i+colorOffset)%colors.length],bot:false}));
 controller={remote:false,paused:false,view:()=>s,submit:cmd=>{window.receipt=cmd.action;throw Error("Receipt intercepted");}};
 previousMap="";reportedRaid=s.raid?.arrivals??0;previousSites=s.buildings;
 guides();render();crop(true);clearTimeout(timer);window.receipt=null;
};`;
const worker=await runtime(false);
try{
 for(const engine of process.env.BROWSER_PATH?[chromium]:[chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const page=await browser.newPage({viewport:{width:1440,height:900}});
   let errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
   await page.route('**/src/view.js',r=>r.fulfill({contentType:'text/javascript',body:readFileSync('public/src/view.js','utf8')+injection}));
   await page.goto((await worker.ready).origin);await page.click('#solo');await page.click('#home .primary');await page.waitForSelector('#map .terrain');
   const button=async name=>page.getByRole('button',{name,exact:true}).first().click();
   const map=async id=>page.locator('[data-id="'+id+'"]').first().press('Enter');
   await page.evaluate(({view,actor})=>window.installSnapshot(view,actor),cases.sampleRedeem);
   const site=page.locator('.chit[data-chit=survey-site]').first();await site.press('Enter');
   const note=page.locator('.chit-note');assert.ok(await note.isVisible());assert.ok((await note.boundingBox()).y<900);
   assert.ok((await note.textContent()).includes('Survey Site'));
   assert.equal(await page.locator('.survey-hex').count(),6);
   // RC3: fixed guide artwork is independent of the viewing player's color.
   for(const colorOffset of [0,1,2]){
     await page.evaluate(({view,actor,colorOffset})=>window.installSnapshot(view,actor,colorOffset),{view:cases.bridge.view,actor:cases.bridge.actor,colorOffset});
     assert.equal(await page.locator('.bridge-cost-icon g').getAttribute('stroke'),'#f58732');
     assert.equal(await page.locator('#guides .costRow svg rect[fill="#f58732"]').count(),1);
   }
   const invasion=structuredClone(cases.invasionDeploy.view);
   const [one,two,three]=invasion.prosperityGeometry.occupationSites;
   invasion.invasion.occupation={[one]:1,[two]:2,[three]:3};
   await page.evaluate(({view,actor})=>window.installSnapshot(view,actor),{view:invasion,actor:cases.invasionDeploy.actor});
   for (const expected of ['1 Marauder · Produces normally','2 Marauders · Produces normally','3 Marauders · Conquered; production is blocked']){
     await page.getByRole('button',{name:expected,exact:true}).press('Enter');
     assert.ok((await page.locator('.chit-note').innerText()).includes(expected));
   }
   console.log(engine.name(),'RC3 fixed-orange guide and singular/plural inspection passed');
   const labels={P:'Power',M:'Materials',W:'Water',O:'Oxygen',F:'Food'};
   for(const [type,{actor,view,action:a,id}] of Object.entries(cases)){
    await page.evaluate(({view,actor})=>window.installSnapshot(view,actor),{view,actor});
    if(type==='sampleRedeem'){
     const sorted=view.survey.mySamples.toSorted((a,b)=>b.value-a.value||a.id.localeCompare(b.id));
     await button(sorted.length+' Sample cards');await button('Choose supply resource · 4 Samples');
     for(const t of sorted.filter(t=>a.pay.split(',').includes(t.id))){
       const i=sorted.indexOf(t);await page.locator('.sample-token').nth(i).click();
     }
     await button(labels[a.resource]);
    }else if(type==='bridge'){await map(a.edge);await button('Build a Bridge');}
    else if(type==='road'){
      await map(a.edge);
      const price=page.locator('#info .route-price');assert.equal(await price.count(),1);
      assert.match(await price.evaluate(e=>getComputedStyle(e).display),/flex$/);
      const height=await page.locator('#info').boundingBox();assert.ok(height.height<85,'Road panel single row');
      await button('Build Road');
    }else if(type==='creditBuy'||type==='creditExchange'){
      await button('Credits '+view.creditStatus.balances[actor]);
      const label=type==='creditBuy'?'Buy '+labels[a.resource]+' for 2 Credits':'Exchange '+a.rate+' '+labels[a.resource]+' for a Credit';
      const ctrl=page.getByRole('button',{name:label,exact:true});assert.ok(await ctrl.isVisible());
      assert.ok(await ctrl.evaluate(e=>e.scrollWidth<=e.clientWidth+4),'Credit action fits');
      await ctrl.click();
    }
    else if(type==='carrierBid')await button('Pass');
    else if(type==='carrierPlace'){await map(a.edge);await button('Place Carrier');}
    else if(type==='invasionDeploy'){await button('Deploy Guardian');await map(a.edge);await button('Deploy Guardian');}
    else if(type==='invasionMove'){await map(a.from);await map(a.to);await button('Move Guardian');}
    else if(type==='freightMove'){await map(a.to);await button('Move · '+a.mp+' MP'+(a.toll?' · '+a.toll+' Credits toll':''));}
    else if(type==='freightUpgrade'){await button('Hauler upgrade');await button('Upgrade Hauler');}
    else if(type==='freightObstacle'){await button('Select Marauder '+(a.obstacle+1));await map(a.edge);await button('Move Marauder');}
    assert.deepEqual(await page.evaluate(()=>window.receipt),a,type);
    assert.deepEqual(errors,[]);console.log(engine.name(),id,type,'passed');
   }
  }finally{await browser.close()}
 }
}finally{await worker.dispose()}
