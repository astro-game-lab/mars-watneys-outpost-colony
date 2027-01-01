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
import {countLabel} from "../src/count-label.js";
import {cards} from '../src/art.js';
installSpatial(spatial);
import {chooseBot} from '../src/bot.js';
import {decision,advance,emptyTurn} from '../src/schedule.js';
import {seeded} from './scenario.js';
import {pirateFixture} from './pirate-ui-fixtures.js';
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
const payment=createIsolatedV5({gameType:'prosperity',scenarioId:'field-survey',seats:3,mode:'variable',rulesetVersion:1,mapRevision:2027},seeded(203));
payment.phase='action';payment.active=0;payment.turn=4;
payment.scenario.survey.hands[0]=[1,2,3].map(value=>({id:'pay-'+value,value}));
fixtures.payment={view:project(payment,0),actor:0};
for(const pay of ['pay-1,pay-3','pay-2,pay-3'])assert.ok(fixtures.payment.view.actions.some(a=>a.type==='sampleRedeem'&&a.reward==='supply'&&a.pay===pay));
// A real projected action state with a pirate, two eligible victims, a
// connected build edge and a development deck: all five redemption rewards.
const rewardState=createIsolatedV5({gameType:'prosperity',scenarioId:'field-survey',seats:3,mode:'variable',rulesetVersion:1,mapRevision:2027},seeded(203));
rewardState.phase='action';rewardState.active=0;rewardState.turn=4;
const rewardGraph=prosperityMap(rewardState.config,rewardState.layout).graph;
const rewardVertex=Object.values(rewardGraph.vertices).find(v=>v.tiles?.length>=2);
rewardState.pirate=rewardState.tiles.find(t=>t.resource==='P').id;
rewardState.buildings[rewardVertex.id]={owner:0,kind:'habitat'};
for(const p of rewardState.players.slice(1)){p.hand.P=1;rewardState.bank.P--;}
rewardState.scenario.survey.hands[0]=[1,2,3,3].map((value,i)=>({id:'reward-'+i,value}));
fixtures.rewards={view:project(rewardState,0),actor:0};
const allRewards=[
 {reward:'removePirate',cost:2,pay:[2],title:'Remove Space Pirate',next:'Remove Space Pirate'},
 {reward:'takeResource',cost:3,pay:[3],title:'Take a resource',next:'Select Player'},
 {reward:'supply',cost:4,pay:[3,1],title:'Choose supply resource',next:'Selected Resources'},
 {reward:'road',cost:5,pay:[3,2],title:'Build free Road',next:'Build Road'},
 {reward:'development',cost:7,pay:[3,3,1],title:'Acquire development card',next:'Acquire Development Card'},
];
for(const {reward} of allRewards)assert.ok(fixtures.rewards.view.actions.some(a=>a.type==='sampleRedeem'&&a.reward===reward));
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
   const installPirate=async fixture=>page.evaluate(({view,actor})=>window.installSnapshot(view,actor),fixture);
   const pirateTiles=actions=>[...new Set(actions.filter(a=>a.tile&&a.tile!=="frame").map(a=>a.tile))].sort();
   const highlightedPirates=()=>page.locator('#map polygon.legal').evaluateAll(es=>es.map(e=>e.dataset.id).sort());
   const clickVictim=async a=>button(a.victim===null?"Take nothing":(a.takeData?"Take Research data from ":"Take a resource from ")+"Player "+(a.victim+1));
   // The user-reported Field Survey issue also applies to classic Base,
   // Ascendancy, Great Projects and single-Pirate Dominion profiles.
   for(const kind of ['survey','base','ascendancy','projects','deep']){
     const f=pirateFixture(kind);await installPirate(f);
     assert.equal(await page.locator('#info').innerText(),'Choose a highlighted tile',kind);
     assert.equal(await page.locator('#info .pirate-choice,#info button[aria-label=Back]').count(),0,kind);
     assert.deepEqual(await highlightedPirates(),pirateTiles(f.view.actions),kind);
     if(kind==='survey'&&process.env.COLONY_PIRATE_SHOTS)await page.screenshot({path:process.env.COLONY_PIRATE_SHOTS+'-'+engine.name()+'-single.png'});
     const target=f.view.actions.find(a=>a.victim!==null);
     const neutral=f.view.actions.find(a=>a.victim===null&&a.tile);
     assert.ok(target&&neutral,kind);
     await map(target.tile);assert.equal(await page.locator('#info button[aria-label=Back]').count(),1);
     await button('Back');assert.equal(await page.locator('#info').innerText(),'Choose a highlighted tile');
     assert.deepEqual(await highlightedPirates(),pirateTiles(f.view.actions),kind);
     await map(neutral.tile);await clickVictim(neutral);
     assert.deepEqual(await page.evaluate(()=>window.receipt),neutral,kind);
   }
   // All generations of dual-pirate scenarios: no selectable tiles before
   // choosing a helmet, exact legal targets after choice, and two Back stages.
   for(const [i,kind] of ['frontier','science','dominion','territorial'].entries()){
     await page.setViewportSize({width:i%2?390:1440,height:900});
     const f=pirateFixture(kind);await installPirate(f);
     const choices=page.locator('#info .pirate-choice');
     assert.equal(await page.locator('#info').innerText(),'Choose Pirate',kind);
     assert.equal(await choices.count(),2,kind);
     assert.ok(await choices.first().isEnabled()&&await choices.last().isEnabled());
     const helmets=await choices.locator('img').evaluateAll(es=>es.map(e=>({src:e.getAttribute('src'),ready:e.complete&&e.naturalWidth>0})));
     assert.ok(helmets.every(h=>h.ready)&&helmets[0].src!==helmets[1].src,kind);
     assert.deepEqual(await highlightedPirates(),[],kind);
     assert.equal(await page.locator('#info button[aria-label=Back]').count(),0);
     if(kind==='frontier'&&process.env.COLONY_PIRATE_SHOTS)await page.screenshot({path:process.env.COLONY_PIRATE_SHOTS+'-'+engine.name()+'-choose.png'});
     const land=f.view.actions.filter(a=>a.piece==='land'),travel=f.view.actions.filter(a=>a.piece==='travel');
     await page.locator('#map [data-id="'+land[0].tile+'"]').dispatchEvent('keydown',{key:'Enter'});
     assert.equal(await page.locator('#info').innerText(),'Choose Pirate');
     await button('Move land Pirate');
     assert.match(await page.locator('#info').innerText(),/Choose a highlighted tile/);
     assert.deepEqual(await highlightedPirates(),pirateTiles(land),kind);
     assert.equal(await page.locator('#info .pirate-choice').count(),0);
     assert.equal(await page.locator('#info button[aria-label="Move to frame"]').count(),0);
     if(kind==='frontier'&&process.env.COLONY_PIRATE_SHOTS)await page.screenshot({path:process.env.COLONY_PIRATE_SHOTS+'-'+engine.name()+'-land.png'});
     const illegal=travel.find(a=>a.tile!=='frame');
     await page.locator('#map [data-id="'+illegal.tile+'"]').dispatchEvent('keydown',{key:'Enter'});
     assert.match(await page.locator('#info').innerText(),/Choose a highlighted tile/);
     const target=land.find(a=>a.victim!==null);assert.ok(target);
     await map(target.tile);assert.equal(await page.locator('#info .take-choice').count(),land.filter(a=>a.tile===target.tile&&a.victim!==null).length);
     await button('Back');assert.match(await page.locator('#info').innerText(),/Choose a highlighted tile/);
     assert.deepEqual(await highlightedPirates(),pirateTiles(land),kind);
     await button('Back');assert.equal(await page.locator('#info').innerText(),'Choose Pirate');
     assert.deepEqual(await highlightedPirates(),[]);
     await button('Move travel Pirate');assert.deepEqual(await highlightedPirates(),pirateTiles(travel),kind);
     assert.equal(await page.locator('#info button[aria-label="Move to frame"]').count(),1);
     const park=travel.find(a=>a.tile==='frame');assert.ok(park);
     await button('Move to frame');await button('Back');
     assert.deepEqual(await highlightedPirates(),pirateTiles(travel));
     await button('Move to frame');await clickVictim(park);
     assert.deepEqual(await page.evaluate(()=>window.receipt),park,kind);
     // Preserve exact target/card-data semantics when selecting Travel.
     await installPirate(f);await button('Move travel Pirate');
     const victim=travel.find(a=>kind==='science'?a.takeData:a.victim!==null);assert.ok(victim);
     await map(victim.tile);await clickVictim(victim);
     assert.deepEqual(await page.evaluate(()=>window.receipt),victim,kind);
   }
   await page.setViewportSize({width:390,height:900});
   const fair=pirateFixture('frontier',{fair:true});await installPirate(fair);
   assert.equal(await page.locator('#info').innerText(),'Choose Pirate');
   assert.ok(await page.getByRole('button',{name:'Move land Pirate',exact:true}).isVisible());
   assert.ok(await page.getByRole('button',{name:'Move land Pirate',exact:true}).isDisabled());
   assert.deepEqual(await highlightedPirates(),[]);
   await button('Move travel Pirate');assert.deepEqual(await highlightedPirates(),pirateTiles(fair.view.actions));
   await button('Back');assert.equal(await page.locator('#info').innerText(),'Choose Pirate');
   // Authoritative replacement/reconnect discards stale private UI selection.
   await button('Move travel Pirate');await installPirate(fair);
   assert.equal(await page.locator('#info').innerText(),'Choose Pirate');assert.deepEqual(await highlightedPirates(),[]);
   const fleet=pirateFixture('fleet');await installPirate(fleet);
   assert.equal(await page.locator('#info .pirate-choice,#info button[aria-label=Back]').count(),0);
   assert.ok(await page.getByRole('button',{name:'Skip taking a resource'}).isVisible());
   await button('Skip taking a resource');assert.deepEqual(await page.evaluate(()=>window.receipt),fleet.view.actions.find(a=>a.victim===null));
   await page.setViewportSize({width:1440,height:900});
   console.log(engine.name(),'Single/dual pirate choice, Back stages, fair restriction, frame, victim/resource/data and convoy receipt passed');
   if(process.argv.includes('--pirate-only')){assert.deepEqual(errors,[]);continue;}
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
   // Draw one Carrier per edge orientation as an independent presentation
   // fixture. SVG images must remain upright in the actual browser matrix.
   const carrierDemo=structuredClone(cases.carrierPlace),g=prosperityMap(carrierDemo.view.config,carrierDemo.view.layout).graph;
   const orientations=new Map();
   for(const e of Object.values(g.edges)){
     const [a,b]=e.ends.map(id=>g.vertices[id]);
     const angle=Math.round((Math.atan2(b.y-a.y,(b.x-a.x)*Math.sqrt(3))*180/Math.PI+180)%180);
     if(!orientations.has(angle))orientations.set(angle,e);
   }
   assert.equal(orientations.size,3);
   carrierDemo.view.carriers.pieces=[...orientations.values()].map(e=>({edge:e.id}));
   await page.evaluate(({view,actor})=>window.installSnapshot(view,actor),carrierDemo);
   const matrices=await page.locator('#map .carrier image').evaluateAll(nodes=>nodes.map(n=>{const m=n.getCTM();return {a:m.a,b:m.b,c:m.c,d:m.d,edge:n.parentElement.dataset.edge}}));
   assert.equal(matrices.length,3);assert.ok(matrices.every(m=>m.a>0&&m.d>0&&Math.abs(m.b)<1e-6&&Math.abs(m.c)<1e-6));
   assert.deepEqual(matrices.map(m=>m.edge).sort(),[...orientations.values()].map(e=>e.id).sort());
   if(process.env.COLONY_CHIT_SHOTS)await page.screenshot({path:process.env.COLONY_CHIT_SHOTS+'-'+engine.name()+'.png'});
   console.log(engine.name(),'Carrier upright at all three edge angles');
   // Fixed origin arrows are decorative, not new click targets. Every
   // initial origin remains highlighted/usable when the engine offers it.
   await page.evaluate(({view,actor})=>window.installSnapshot(view,actor),cases.carrierPlace);
   assert.equal(await page.locator('#map .carrier-origin-arrow').count(),cases.carrierPlace.view.prosperityGeometry.carrierOrigins.length);
   const legalCarrierEdges=[...new Set(cases.carrierPlace.view.actions.filter(a=>a.type==='carrierPlace').map(a=>a.edge))];
   for(const edge of legalCarrierEdges)assert.ok(await page.locator('#map [data-id="'+edge+'"].legal').count());
   for(const scenarioId of ['trade-routes','territorial-trade'])for(const seats of [3,6]){
     const x=createIsolatedV5({gameType:'prosperity',scenarioId,seats,mode:'variable',rulesetVersion:1,mapRevision:2026},seeded(23));
     const v=project(x,0);
     await page.evaluate(({view,actor})=>window.installSnapshot(view,actor),{view:v,actor:0});
     const actual=await page.locator('#map .carrier-origin-arrow').evaluateAll(es=>es.map(e=>({hub:e.dataset.hub,edge:e.dataset.edge,from:e.dataset.from,to:e.dataset.to,pointer:getComputedStyle(e).pointerEvents,hidden:e.getAttribute('aria-hidden'),length:e.getTotalLength()})));
     assert.equal(actual.length,v.prosperityGeometry.logisticsHubs.length*3);
     for(const a of actual){
       assert.ok(v.prosperityGeometry.carrierOrigins.some(o=>o.hub===a.hub&&o.edge===a.edge&&o.from===a.from&&o.to===a.to));
       assert.equal(a.pointer,'none');assert.equal(a.hidden,'true');assert.ok(a.length>13&&a.length<15);
     }
   }
   console.log(engine.name(),'Carrier origins remain visible, non-interactive and aligned with legal edge choices on both board sizes and scenarios');
   const labels={P:'Power',M:'Materials',W:'Water',O:'Oxygen',F:'Food'};
   for(const [type,{actor,view,action,id}] of Object.entries(cases)){
    let a=action;
    await page.evaluate(({view,actor})=>window.installSnapshot(view,actor),{view,actor});
    if(type==='sampleRedeem'){
     const sorted=view.survey.mySamples.toSorted((a,b)=>b.value-a.value||a.id.localeCompare(b.id));
     await button(countLabel(sorted.length,'Sample card'));await button('Choose supply resource · 4 Samples');
     const target=sorted.filter(t=>a.pay.split(',').includes(t.id));
     const remaining=sorted.slice(),selected=[];
     for(const t of target){
       const chosen=remaining.filter(v=>v.value===t.value).at(-1);
       await page.locator('#selector button[aria-label^="Select '+t.value+'-value Sample"]').click();
       remaining.splice(remaining.indexOf(chosen),1);selected.push(chosen.id);
       assert.equal(await page.locator('#hand [data-resource=samples] .holding-face').count(),remaining.length);
       assert.equal(await page.locator('#panel button[aria-label^="Return"] .holding-face').count(),selected.length);
       assert.equal(await page.locator('.sample-token.chosen').count(),0);
       const total=sorted.filter(t=>selected.includes(t.id)).reduce((n,t)=>n+t.value,0);
       const panel=await page.locator('#panel').evaluate(p=>[...p.children].map(c=>c.classList.contains('sample-choice-label')?c.textContent:c.querySelector('.holdings-stack')?.dataset.resource??null));
       assert.equal(panel[0],`Selected Samples ${total}/4`);
       const resourceLabel=panel.indexOf('Selected Resources');
       if(total<4)assert.equal(resourceLabel,-1);
       else{
         assert.ok(resourceLabel>1);assert.ok(panel.slice(1,resourceLabel).every(k=>k==='samples'));
         assert.ok(panel.slice(resourceLabel+1,-1).every(k=>['P','M','O','F','W'].includes(k)));
         assert.ok(panel.slice(resourceLabel+1,-1).length>0);
       }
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
    else if(type==='freightMove'){await map(a.to);await button('Move · '+a.mp+' MP'+(a.toll?' · '+countLabel(a.toll,'Credit')+' toll':''));}
    else if(type==='freightUpgrade'){await button('Hauler upgrade');await button('Upgrade Hauler');}
    else if(type==='freightObstacle'){await button('Select Marauder '+(a.obstacle+1));await map(a.edge);await button('Move Marauder');}
    assert.deepEqual(await page.evaluate(()=>window.receipt),a,type);
    assert.deepEqual(errors,[]);console.log(engine.name(),id,type,'passed');
   }
   const install=async f=>page.evaluate(({view,actor})=>window.installSnapshot(view,actor),f);
   const handCount=async key=>page.locator('#hand [data-resource="'+key+'"] .holding-face').count();
   const panelCount=async key=>page.locator('#panel [data-resource="'+key+'"] .holding-face').count();
   const assertCardHover=async card=>{
    const styles=()=>card.evaluate(b=>{const c=getComputedStyle(b),r=b.getBoundingClientRect();return {background:c.backgroundColor,border:c.borderTopColor,borderWidth:c.borderTopWidth,shadow:c.boxShadow,filter:c.filter,cursor:c.cursor,w:r.width,h:r.height};});
    await page.mouse.move(1,1);const before=await styles();await card.hover();const after=await styles();
    assert.deepEqual(after,before,'card hover leaves visual style and size unchanged');
    assert.equal(after.background,'rgba(0, 0, 0, 0)');assert.ok(after.borderWidth==='0px'||after.border==='rgba(0, 0, 0, 0)','no visible extra border');
    assert.equal(after.filter,'none');assert.equal(after.shadow,'none');assert.equal(after.cursor,'pointer');
   };
   // All actual cards rendered at the same dimensions and center pitch,
   // including dark and light palettes and reserved project state.
   const validateHand=async()=>{
    const facts=await page.evaluate(()=>{
      const slots=[...document.querySelectorAll('#hand .holding-slot')].filter(e=>e.offsetWidth&&e.offsetHeight);
      const cards=[...document.querySelectorAll('#hand .holding-face')].map(f=>{
        const b=f.getBoundingClientRect(),g=f.querySelector('.holding-art').getBoundingClientRect(),scale=b.width/32;
        return {palette:f.dataset.palette,w:f.offsetWidth,h:f.offsetHeight,gap:Math.min(g.left-b.left,b.right-g.right,g.top-b.top,b.bottom-g.bottom)/scale-3};
      });
      const bounds=slots.map(e=>{
        const faces=[...e.querySelectorAll('.holding-face')].map(f=>f.getBoundingClientRect());
        return {left:Math.min(...faces.map(r=>r.left)),right:Math.max(...faces.map(r=>r.right))};
      });
      const gaps=bounds.slice(1).map((r,i)=>r.left-bounds[i].right);
      return {cards,gaps,slotHeights:slots.map(e=>e.offsetHeight),badges:document.querySelectorAll('#hand .holding-slot small').length,market:document.querySelector('#market').getBoundingClientRect().right,actions:document.querySelector('#actions').getBoundingClientRect().right};
    });
    assert.ok(facts.cards.length);
    assert.ok(facts.cards.every(c=>Math.abs(c.w-32)<=1&&Math.abs(c.h-44)<=1&&c.gap>=1),JSON.stringify(facts.cards));
    assert.ok(facts.cards.every(c=>c.w===facts.cards[0].w&&c.h===facts.cards[0].h),JSON.stringify(facts.cards));
    assert.ok(facts.slotHeights.every(x=>x===facts.slotHeights[0]),JSON.stringify(facts.slotHeights));
    assert.ok(facts.gaps.every(x=>x>0&&Math.abs(x-facts.gaps[0])<=1),JSON.stringify(facts.gaps));
    assert.equal(facts.badges,0);
    assert.ok(facts.actions<=await page.evaluate(()=>innerWidth+1),'Actions fit viewport');
    return facts.cards.map(c=>c.palette);
   };
   const survey=structuredClone(cases.sampleRedeem);
   survey.view.players[survey.actor].cards=Object.keys(cards).flatMap(kind=>[{kind,turn:0},{kind,turn:0}]);
   for(const [i,k] of Object.keys(survey.view.players[survey.actor].hand).entries())survey.view.players[survey.actor].hand[k]=[1,2,4,8,3][i%5];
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
    const sparse=structuredClone(survey);
    sparse.view.players[sparse.actor].hand={P:0,M:0,O:0,F:5,W:0};
    sparse.view.players[sparse.actor].cards=[{kind:'guardian',turn:0}];
    sparse.view.survey.mySamples=sparse.view.survey.mySamples.slice(0,3);
    await install(sparse);await validateHand();
    assert.equal(await page.locator('#hand .holding-slot:visible').count(),4);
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
   // Reproduce the user's Field Survey self-inspection with one dev card.
   const single=structuredClone(cases.sampleRedeem);single.view.phase='action';single.view.active=single.actor;
   const player=single.view.players[single.actor];player.points=2;player.vpCards=0;player.resources=4;player.development=1;
   player.inventory={...player.inventory,habitat:3,base:4,road:13};player.played=[];
   await install(single);await page.locator('#crew .badge[data-seat="'+single.actor+'"] button').click();
   assert.match(await page.locator('#info').innerText(),/2 VP · 0 VP cards · 4 resources · 1 card · 2 Habitats · 0 Outposts · 2 Roads · 0 Guardians/);
   for(const n of [0,1,2]){
     player.resources=player.development=player.vpCards=n;
     player.inventory.road=15-n;player.inventory.habitat=5-n;player.inventory.base=4-n;
     player.played=Array(n).fill('guardian');
     await install(single);await page.locator('#crew .badge[data-seat="'+single.actor+'"] button').click();
     const info=await page.locator('#info').innerText();
     for(const noun of ['VP card','card','resource','Road','Habitat','Outpost','Guardian'])assert.ok(info.includes(countLabel(n,noun)),info);
   }
   const discard=structuredClone(single);discard.view.phase='discard';discard.view.owed=discard.view.players.map(p=>p.id===single.actor?1:0);
   discard.view.actions=[{type:'discard'}];await install(discard);assert.match(await page.locator('#info').innerText(),/Discard 1 card · Tap your hand/);
   // Hovering any clickable card must not draw a second square or brighten
   // the stack. Max-token Sample, contamination, development and resource
   // in the hand, then trade, Sample selector and selected payment cards.
   const max=structuredClone(single);max.view.survey.mySamples=Array.from({length:7},(_,i)=>({id:'hover-'+i,value:1+i%3}));
   max.view.survey.contaminatedHolder=max.actor;max.view.players[max.actor].cards=[{kind:'guardian',turn:0}];
   max.view.players[max.actor].hand={P:2,M:1,O:0,F:0,W:0};max.view.actions=[{type:'offer'},{type:'end'},...cases.sampleRedeem.view.actions.filter(a=>a.type==='sampleRedeem')];
   await page.setViewportSize({width:1440,height:900});await install(max);
   await assertCardHover(page.locator('#hand .sample-holder').first());assert.equal(await handCount('samples'),7);
   await assertCardHover(page.locator('#hand .sample-holder').nth(1));
   await assertCardHover(page.locator('#hand .dev').first());
   assert.equal(await page.locator('#hand .resource.idle:visible').first().evaluate(b=>getComputedStyle(b).cursor),'default');
   const tradeIcon=page.locator('#market .trade');
   await tradeIcon.hover();assert.notEqual(await tradeIcon.evaluate(b=>getComputedStyle(b).filter),'none');
   await tradeIcon.click();await assertCardHover(page.locator('#hand button:has([data-resource=P])'));
   await page.locator('#hand button:has([data-resource=P])').click();await assertCardHover(page.locator('#panel button:has([data-resource=P])'));
   await assertCardHover(page.locator('#panel button.ask'));await page.locator('#panel button.ask').click();
   await assertCardHover(page.locator('#selector button:has([data-resource=M])'));
   await page.keyboard.press('Tab');const focusCard=page.locator('#selector button:has([data-resource=M])');await focusCard.focus();
   assert.equal(await focusCard.evaluate(b=>getComputedStyle(b).outlineStyle),'solid');
   await install(cases.creditBuy);await button('Credits '+cases.creditBuy.view.creditStatus.balances[cases.creditBuy.actor]);
   await assertCardHover(page.locator('#info button.effect-card').first());
   // Exact threshold and an overpayment from genuine engine options,
   // at desktop and responsive widths, without clipping the selected panel.
   for(const width of [1440,390,320]){
     await page.setViewportSize({width,height:900});await install(fixtures.payment);
     await button('3 Sample cards');await button('Choose supply resource · 4 Samples');
     const selectValue=async value=>page.locator('#selector button[aria-label^="Select '+value+'-value Sample"]').click();
     const verifyOrder=async (value,available)=>{
       const parts=await page.locator('#panel').evaluate(p=>[...p.children].map(c=>c.classList.contains('sample-choice-label')?c.textContent:c.querySelector('.holdings-stack')?.dataset.resource??null));
       assert.equal(parts[0],`Selected Samples ${value}/4`);
       const split=parts.indexOf('Selected Resources');
       if(!available)assert.equal(split,-1);else{
         assert.ok(split>1);assert.ok(parts.slice(1,split).every(k=>k==='samples'));assert.ok(parts.slice(split+1,-1).every(k=>['P','M','O','F','W'].includes(k)));assert.ok(parts.slice(split+1,-1).length>0);
       }
     };
     await selectValue(3);await verifyOrder(3,false);
     await selectValue(1);await verifyOrder(4,true);
     await page.locator('#panel button[aria-label^="Return 1-value Sample"]').click();
     await selectValue(2);await verifyOrder(5,true);
   }
   // Every reward has the same selected-payment prefix and contextual
   // label only once its next action is legal. Check every actual control
   // and selected edge, on desktop and both phone widths.
   for(const width of [1440,390,320]){
     await page.setViewportSize({width,height:900});
     for(const {reward,cost,pay,title,next} of allRewards){
       await install(fixtures.rewards);await button('4 Sample cards');await button(title+' · '+cost+' Samples');
       const parts=()=>page.locator('#panel').evaluate(p=>[...p.children].map(c=>c.classList.contains('sample-choice-label')?{label:c.textContent}:{kind:c.querySelector('.holdings-stack')?.dataset.resource??null,aria:c.getAttribute('aria-label'),close:c.classList.contains('dismiss')}));
       const check=async (sum,show,controls=0)=>{
         const items=await parts();assert.equal(items[0].label,`Selected Samples ${sum}/${cost}`);
         const split=items.findIndex(x=>x.label===next);
         if(!show){assert.equal(split,-1);assert.ok(items.slice(1,-1).every(x=>x.kind==='samples'));}
         else{
           assert.ok(split>1);assert.ok(items.slice(1,split).every(x=>x.kind==='samples'));
           assert.equal(items.slice(split+1,-1).length,controls);
           assert.ok(items.slice(split+1,-1).every(x=>x.aria&&!x.close));
         }
         assert.ok(items.at(-1).close);assert.ok(await page.locator('#panel').evaluate(p=>p.clientWidth<=innerWidth&&getComputedStyle(p).overflowX==='auto'));
       };
       await check(0,false);
       const selected=[],remaining=fixtures.rewards.view.survey.mySamples.slice();let sum=0;
       for(const value of pay){
         const token=remaining.filter(t=>t.value===value).sort((a,b)=>a.id.localeCompare(b.id)).at(-1);
         selected.push(token.id);remaining.splice(remaining.indexOf(token),1);sum+=value;
         await page.locator('#selector button[aria-label^="Select '+value+'-value Sample"]').click();
         if(sum<cost)await check(sum,false);
       }
       const actions=fixtures.rewards.view.actions.filter(a=>a.type==='sampleRedeem'&&a.reward===reward&&a.pay===selected.sort().join(','));
       assert.ok(actions.length);
       const chosen=actions[0];
       if(reward==='road'){
         await check(sum,false);assert.ok(await page.locator('#map [data-id="'+chosen.edge+'"].legal').count());
         await map(chosen.edge);await check(sum,true,1);
         await button(title);
       }else{
         await check(sum,true,actions.length);
         await button(chosen.resource?labels[chosen.resource]:chosen.victim!==undefined?'Player '+(chosen.victim+1):title);
       }
       assert.deepEqual(await page.evaluate(()=>window.receipt),chosen);
     }
     // Replacement selects one physical card, not a valued payment; the
     // next action label follows the selected Sample, before confirmation.
     await install(fixtures.replace);
     assert.equal(await page.locator('#panel .sample-choice-label').first().innerText(),'Selected Samples 0/1');
     assert.equal(await page.locator('#panel .sample-choice-label').count(),1);
     await page.locator('#selector button[aria-label^="Select 3-value Sample"]').click();
     const replaceOrder=await page.locator('#panel').evaluate(p=>[...p.children].map(c=>c.classList.contains('sample-choice-label')?c.textContent:c.querySelector('.holdings-stack')?.dataset.resource??c.getAttribute('aria-label')));
     assert.deepEqual(replaceOrder,['Selected Samples 1/1','samples','Replace Sample','Replace selected Sample']);
     await page.locator('#panel button[aria-label^="Return"]').click();
     assert.equal(await page.locator('#panel .sample-choice-label').first().innerText(),'Selected Samples 0/1');
     assert.equal(await page.locator('#panel .sample-choice-label').count(),1);
   }
   console.log(engine.name(),'All five Sample reward labels, road selection, and replacement passed at 1440/390/320');
   await page.setViewportSize({width:390,height:900});
   // Lower Sample stack -> upper selection, undo, cancel, and replacement.
   await install(cases.sampleRedeem);
   const initial=cases.sampleRedeem.view.survey.mySamples.length;
   await button(countLabel(initial,'Sample card'));await button('Choose supply resource · 4 Samples');
   await button(countLabel(initial,'Sample card'));
   assert.equal(await handCount('samples'),initial-1);assert.equal(await panelCount('samples'),1);
   await assertCardHover(page.locator('#selector button[aria-label^="Select"]').first());
   await assertCardHover(page.locator('#panel button[aria-label^="Return"]').first());
   await page.locator('#panel button[aria-label^="Return"]').click();
   assert.equal(await handCount('samples'),initial);assert.equal(await panelCount('samples'),0);
   await page.locator('#selector button[aria-label^="Select"]').first().click();
   assert.equal(await page.locator('#panel .sample-choice-label').count(),1);
   for(let i=1;i<initial&&!(await page.locator('#panel .sample-choice-label').filter({hasText:'Selected Resources'}).count());i++){
     await page.locator('#selector button[aria-label^="Select"]').first().click();
   }
   const labelsOrder=await page.locator('#panel').evaluate(p=>[...p.children].map(c=>c.classList.contains('sample-choice-label')?c.textContent:c.querySelector('.holdings-stack')?.dataset.resource??null));
   const split=labelsOrder.indexOf('Selected Resources');assert.ok(split>1);assert.ok(labelsOrder.slice(1,split).every(k=>k==='samples'));
   assert.ok(labelsOrder.slice(split+1,-1).every(k=>['P','M','O','F','W'].includes(k)));
   assert.ok(await page.locator('#panel').evaluate(p=>p.clientWidth<=innerWidth&&getComputedStyle(p).overflowX==='auto'));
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
