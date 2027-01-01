// Capture real legal engine states, then invoke the packaged UI controls.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
import {runtime} from '../scripts/runtime.js';
import {create,createIsolatedV4,createIsolatedV5,step,project} from '../src/rules/engine.js';
import {catalogue} from '../src/rules/progress.js';
import {installSpatial} from '../src/rules/frontier.js';
import {spatial} from '../src/spatial.js';
import {prosperityMap} from '../src/prosperity-maps.js';
import {surveyProduction} from '../src/rules/prosperity/survey.js';
import {projects} from '../src/rules/projects.js';
import {cards} from '../src/art.js';
installSpatial(spatial);
import {chooseBot} from '../src/bot.js';
import {decision,advance,emptyTurn} from '../src/schedule.js';
import {seeded} from './scenario.js';
const cases={},fixtures={};
const desired=['sampleRedeem','bridge','road','creditBuy','creditExchange','carrierBid','carrierPlace','invasionDeploy','invasionMove','freightMove','freightUpgrade','freightObstacle'];
for(const id of ['field-survey','canyons','trade-routes','marauder-invasion','freight','marauder-siege','economic-supremacy']){
 const rng=seeded(83),draw=seeded(203);let s=createIsolatedV5({gameType:'prosperity',scenarioId:id,seats:3,mode:'variable',rulesetVersion:1,mapRevision:id==='field-survey'?2027:2026},draw),memory=emptyTurn(),active=s.active;
 while(s.phase!=='finished'&&s.revision<5000){
  const actor=decision(s),view=project(s,actor);
  if(id==='economic-supremacy'&&view.phase==='action'&&!fixtures.progress)fixtures.progress={view,actor};
  if(active!==s.active){memory=emptyTurn();active=s.active;}
  for(const type of desired)if(!cases[type]){
   const action=view.actions.find(a=>a.type===type&&(type!=='sampleRedeem'||a.reward==='supply')&&(type!=='carrierBid'||a.oxygen===0&&a.food===0)&&(type!=='invasionMove'||!a.boost&&!a.displace)&&(type!=='road'||id==='trade-routes'&&s.phase==='action')&&(type!=='creditExchange'||id==='marauder-invasion'));
   if(action)cases[type]={view,actor,action,id};
  }
  const a=chooseBot(view,actor,'Medium',memory,()=>rng(100000)/100000);s=step(s,{version:5,id:'interaction'+s.revision,actor,revision:s.revision,action:a},draw);memory=advance(memory,a);
 }
}
for(const type of desired)assert.ok(cases[type],type);
assert.ok(fixtures.progress);
// Controlled replacement fixture, using the canonical Survey cap and legal
// production transition rather than inventing a browser command.
const replacement=createIsolatedV5({gameType:'prosperity',scenarioId:'field-survey',seats:3,mode:'variable',rulesetVersion:1,mapRevision:2027},seeded(203));
const site=prosperityMap(replacement.config,replacement.layout).public.surveySites[0];
replacement.phase='action';replacement.turn=4;replacement.active=0;
replacement.buildings[site.vertices[0]]={owner:0,kind:'base'};
replacement.scenario.survey.hands[0]=Array.from({length:7},(_,i)=>({id:'replace-'+i,value:1+i%3}));
replacement.scenario.survey.pool=[{id:'replacement-new',value:3}];
assert.ok(surveyProduction(replacement,site.number,()=>0));
fixtures.replace={view:project(replacement,0),actor:0};
assert.ok(fixtures.replace.view.actions.some(a=>a.type==='sampleReplace'&&a.token!=='pass'));
const great=create({gameType:'frontier',scenarioId:'great-projects',seats:3,mode:'fixed',rulesetVersion:1,mapRevision:2025},seeded(206));
fixtures.project={view:project(great,0),actor:0};
const pod=createIsolatedV4({gameType:'dominion',scenarioId:'deep-frontier',seats:3,mode:'variable',rulesetVersion:1,mapRevision:2021},seeded(207));
fixtures.pod={view:project(pod,0),actor:0};
assert.ok(fixtures.pod.view.supplyPods);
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
 for(const engine of [chromium,webkit].filter(e=>process.argv[2]?e.name()===process.argv[2]:!process.env.BROWSER_PATH||e===chromium)){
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
   for(const [type,{actor,view,action,id}] of Object.entries(cases)){
    let a=action;
    await page.evaluate(({view,actor})=>window.installSnapshot(view,actor),{view,actor});
    if(type==='sampleRedeem'){
     const sorted=view.survey.mySamples.toSorted((a,b)=>b.value-a.value||a.id.localeCompare(b.id));
     await button(sorted.length+' Sample cards');await button('Choose supply resource · 4 Samples');
     const target=sorted.filter(t=>a.pay.split(',').includes(t.id));
     const remaining=sorted.slice(),selected=[];
     for(const t of target){
       const chosen=remaining.filter(v=>v.value===t.value).at(-1);
       await page.locator('#selector button[aria-label^="Select '+t.value+'-value Sample"]').click();
       remaining.splice(remaining.indexOf(chosen),1);selected.push(chosen.id);
       assert.equal(await page.locator('#hand [data-resource=samples] .holding-face').count(),remaining.length);
       assert.equal(await page.locator('#panel button[aria-label^="Return"] .holding-face').count(),selected.length);
       assert.equal(await page.locator('.sample-token.chosen').count(),0);
     }
     a=view.actions.find(x=>x.type==='sampleRedeem'&&x.reward===a.reward&&x.resource===a.resource&&x.pay===selected.sort().join(','));
     assert.ok(a);
     await button(labels[a.resource]);
    }else if(type==='bridge'){await map(a.edge);await button('Build a Bridge');}
    else if(type==='road'){
      await map(a.edge);
      const price=page.locator('#info .route-price');assert.equal(await price.count(),1);
      assert.match(await price.evaluate(e=>getComputedStyle(e).display),/flex$/);
      const height=await page.locator('#info').boundingBox();assert.ok(height.height<85,'Road panel single row');
      await button('Build Road');
    }else if(type==='creditBuy'||type==='creditExchange'){
      await button(view.creditStatus.balances[actor]?'Credits '+view.creditStatus.balances[actor]:'Exchange for Credits');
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
   const install=async f=>page.evaluate(({view,actor})=>window.installSnapshot(view,actor),f);
   const handCount=async key=>page.locator('#hand [data-resource="'+key+'"] .holding-face').count();
   const panelCount=async key=>page.locator('#panel [data-resource="'+key+'"] .holding-face').count();
   // All actual cards rendered at the same dimensions and center pitch,
   // including dark and light palettes and reserved project state.
   const validateHand=async()=>{
    const facts=await page.evaluate(()=>{
      const slots=[...document.querySelectorAll('#hand .holding-slot')].filter(e=>e.offsetWidth&&e.offsetHeight);
      const cards=[...document.querySelectorAll('#hand .holding-face')].map(f=>{
        const b=f.getBoundingClientRect(),g=f.querySelector('.holding-art').getBoundingClientRect(),scale=b.width/32;
        return {palette:f.dataset.palette,w:f.offsetWidth,h:f.offsetHeight,gap:Math.min(g.left-b.left,b.right-g.right,g.top-b.top,b.bottom-g.bottom)/scale-3};
      });
      const centers=slots.map(e=>{const b=e.getBoundingClientRect();return b.left+b.width/2});
      const pitches=centers.slice(1).map((x,i)=>x-centers[i]);
      return {cards,pitches,slotSizes:slots.map(e=>[e.offsetWidth,e.offsetHeight]),badges:document.querySelectorAll('#hand .holding-slot small').length,market:document.querySelector('#market').getBoundingClientRect().right,actions:document.querySelector('#actions').getBoundingClientRect().right};
    });
    assert.ok(facts.cards.length);
    assert.ok(facts.cards.every(c=>Math.abs(c.w-32)<=1&&Math.abs(c.h-44)<=1&&c.gap>=1),JSON.stringify(facts.cards));
    assert.ok(facts.cards.every(c=>c.w===facts.cards[0].w&&c.h===facts.cards[0].h),JSON.stringify(facts.cards));
    assert.ok(facts.slotSizes.every(x=>x[0]===facts.slotSizes[0][0]&&x[1]===facts.slotSizes[0][1]),JSON.stringify(facts.slotSizes));
    assert.ok(facts.pitches.every(x=>Math.abs(x-facts.pitches[0])<=1),JSON.stringify(facts.pitches));
    assert.equal(facts.badges,0);
    assert.ok(facts.actions<=await page.evaluate(()=>innerWidth+1),'Actions fit viewport');
    return facts.cards.map(c=>c.palette);
   };
   const survey=structuredClone(cases.sampleRedeem);
   survey.view.players[survey.actor].cards=Object.keys(cards).flatMap(kind=>[{kind,turn:0},{kind,turn:0}]);
   for(const k of Object.keys(survey.view.players[survey.actor].hand))survey.view.players[survey.actor].hand[k]=2;
   survey.view.survey.mySamples=[{id:'sample-1',value:1},{id:'sample-2',value:3},{id:'sample-3',value:2},{id:'sample-4',value:3}];
   survey.view.survey.contaminatedHolder=survey.actor;
   const progress=structuredClone(fixtures.progress),keys=catalogue.filter(c=>!c.publicAward);
   progress.view.progress[progress.actor].hand=keys.flatMap(({key})=>[{id:key+'1',key},{id:key+'2',key}]);
   for(const k of Object.keys(progress.view.players[progress.actor].hand))progress.view.players[progress.actor].hand[k]=2;
   const freight=structuredClone(cases.freightUpgrade);
   freight.view.creditStatus.balances[freight.actor]=5;
   for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:900});
    await install(survey);
    assert.equal(await handCount('samples'),4);
    assert.deepEqual(await page.locator('#hand [data-resource=samples] .holding-face').evaluateAll(es=>es.map(e=>e.dataset.palette)),['sample3','sample3','sample2','sample1']);
    assert.equal(await handCount('contaminated'),1);
    for(const k of Object.keys(cards)){
      assert.equal(await page.locator('#hand [data-resource="'+k+'"]').count(),1);
      assert.equal(await handCount(k),2);
    }
    assert.equal((await validateHand()).filter(k=>k==='dev').length,12);
    await install(progress);
    for(const {key,pile} of keys){
      assert.equal(await page.locator('#hand [data-resource="'+key+'"]').count(),1);
      assert.deepEqual(await page.locator('#hand [data-resource="'+key+'"] .holding-face').evaluateAll(es=>es.map(e=>e.dataset.palette)),[pile,pile]);
    }
    await validateHand();
    await install(freight);
    assert.equal(await handCount('credits'),5);assert.equal(await handCount('hauler'),1);
    assert.equal(await page.locator('#hand .credit-holder clipPath').count(),5);
    await validateHand();
    for(const {id} of projects){
      const f=structuredClone(fixtures.project);
      f.view.projects[f.actor]={id,level:3};f.view.players[f.actor].hand.P=2;
      await install(f);assert.equal(await handCount('project-'+id),3);await validateHand();
      f.view.projects[f.actor].level=0;await install(f);
      assert.equal(await page.locator('#hand [data-resource="project-'+id+'"] .reserved-face').count(),1);
    }
    const pod=structuredClone(fixtures.pod);
    pod.view.supplyPods.secured[pod.actor]=4;pod.view.players[pod.actor].hand.P=2;
    await install(pod);
    assert.equal(await handCount('supply-pod'),4);
    assert.equal(await page.locator('.secured-pods button').count(),0);
    await validateHand();
   }
   await page.setViewportSize({width:390,height:900});
   // Lower Sample stack -> upper selection, undo, cancel, and replacement.
   await install(cases.sampleRedeem);
   const initial=cases.sampleRedeem.view.survey.mySamples.length;
   await button(initial+' Sample cards');await button('Choose supply resource · 4 Samples');
   await button(initial+' Sample cards');
   assert.equal(await handCount('samples'),initial-1);assert.equal(await panelCount('samples'),1);
   await page.locator('#panel button[aria-label^="Return"]').click();
   assert.equal(await handCount('samples'),initial);assert.equal(await panelCount('samples'),0);
   await page.locator('#selector button[aria-label^="Select"]').first().click();
   await page.locator('#panel .dismiss').click();assert.equal(await handCount('samples'),initial);
   await install(fixtures.replace);
   await button('7 Sample cards');
   assert.equal(await handCount('samples'),6);assert.equal(await panelCount('samples'),1);
   await page.locator('#panel button[aria-label^="Return"]').click();
   assert.equal(await handCount('samples'),7);
   await page.locator('#selector button[aria-label^="Select 3-value Sample"]').click();
   const chosen=fixtures.replace.view.survey.mySamples.filter(t=>t.value===3).toSorted((a,b)=>a.id.localeCompare(b.id)).at(-1).id;
   await button('Replace selected Sample');
   assert.deepEqual(await page.evaluate(()=>window.receipt),fixtures.replace.view.actions.find(a=>a.token===chosen));
   // Zero balance never renders a holding but legal earning stays reachable.
   const zero=structuredClone(cases.creditExchange);
   zero.view.creditStatus.balances[zero.actor]=0;
   zero.view.actions=zero.view.actions.filter(a=>a.type!=='creditBuy');
   await install(zero);assert.equal(await page.locator('#hand .credit-holder').count(),0);
   await button('Exchange for Credits');
   await button('Exchange '+zero.action.rate+' '+labels[zero.action.resource]+' for a Credit');
   assert.deepEqual(await page.evaluate(()=>window.receipt),zero.action);
   // Move all credits into trade and undo/cancel. No zero available stack.
   const trade=structuredClone(cases.creditBuy);trade.view.creditStatus.balances[trade.actor]=3;
   trade.view.actions=[{type:'offer'},{type:'end'}];
   await install(trade);await page.locator('#market .trade').click();
   for(let n=3;n>0;n--)await button('Credits '+n);
   assert.equal(await handCount('credits'),0);assert.equal(await panelCount('credits'),3);
   await button('Remove Credits · 3 selected');assert.equal(await handCount('credits'),1);
   await page.locator('#panel .dismiss').click();assert.equal(await handCount('credits'),3);
   assert.deepEqual(errors,[]);
   console.log(engine.name(),'RC4 all holding types, uniform geometry, Sample undo/cancel/replace, Credits zero/earn/trade passed');
  }finally{await browser.close()}
 }
}finally{await worker.dispose()}
