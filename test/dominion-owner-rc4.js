// RC4 acceptance, using actual engine projections and the packaged UI.
import assert from "node:assert/strict";
import {mkdirSync,readFileSync} from "node:fs";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {project} from "../src/rules/engine.js";
import {v4,ordinary,projectedFixture} from "./rc4-fixtures.js";
const snapshots=Object.fromEntries([...ordinary(),v4("dwindling-reserves"),v4("forbidden-zone"),v4("sentinel-outbreak")].map((s,i)=>{
 const {view,actor,valid,invalid}=projectedFixture(s);return ["site-"+i,{view,actor,valid,invalid}];
}));
const {view,actor,valid,invalid,state}=projectedFixture(v4("dwindling-reserves"),true);
snapshots.funded={view,actor,valid,invalid};
// With a valid independent Guardian deployment, a Habitat-invalid adjacent
// vertex still offers Guardian, never Habitat. No resources are leaked.
state.players[0].hand.W=1;
const deployView=project(state,0);
const deploy=deployView.actions.find(a=>a.type==="deploy"&&a.vertex===invalid);
assert(deploy);snapshots.deploy={view:deployView,actor,valid,invalid};
const pipeline=v4("water-lifeline");pipeline.phase="action";pipeline.active=0;
const sites=Object.keys(pipeline.scenario.pipeline.sites);
pipeline.scenario.pipeline.sites[sites[0]]=true;
snapshots.pipeline={view:project(pipeline,0),actor:0};
pipeline.scenario.pipeline.complete=true;
for(const id of sites)pipeline.scenario.pipeline.sites[id]=true;
snapshots.flowing={view:project(pipeline,0),actor:0};
const fixture=`
window.installRC4Snapshot=(view,actor)=>{
 clearTimeout(timer);clear();difficulty="";seat=actor;s=view;locked=false;botFailure="";
 crew=s.players.map((p,i)=>({name:"Player "+(i+1),color:colors[i],bot:false}));
 controller={remote:false,paused:false,view:()=>s,submit:cmd=>{window.receipt=cmd.action;throw Error("Receipt intercepted");}};
 previousMap="";reportedRaid=s.raid?.arrivals??0;previousSites=s.buildings;
 guides();render();crop(true);clearTimeout(timer);window.receipt=null;
};`;
const worker=await runtime(false),failures=[];
const attempt=async(label,fn)=>{try{await fn();console.log("PASS",label)}catch(e){failures.push(label+": "+e.message);console.log("FAIL",label,e.message)}};
try {
 for(const engine of [chromium,webkit].filter(e=>!process.argv[2]||e.name()===process.argv[2])){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   for(const width of (process.env.RC4_WIDTHS?.split(",").map(Number)??[1920,390,320])){
    const page=await browser.newPage({viewport:{width,height:width>700?953:730},hasTouch:width<700});
    try{
     page.setDefaultTimeout(15000);const errors=[];page.on("pageerror",e=>errors.push(e.message));
     await page.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+fixture}));
     await page.goto((await worker.ready).origin);await page.click("#solo");await page.click("#home .primary");await page.waitForSelector("#map .terrain");
     const install=key=>page.evaluate(({view,actor})=>window.installRC4Snapshot(view,actor),snapshots[key]);
     const panel=page.locator("#info"),target=id=>page.locator('[data-id="'+id+'"]').first();
     const select=async id=>{const el=target(id);await el.focus();const p=await el.evaluate(e=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return document.elementFromPoint(x,y)===e?{x,y}:null});
      if(p&&width<700)await page.touchscreen.tap(p.x,p.y);else if(p)await el.click();else await el.press("Enter");};
     const mag=async key=>{if(process.env.CAPTURE){mkdirSync(process.env.CAPTURE,{recursive:true});await page.screenshot({path:process.env.CAPTURE+"/"+engine.name()+"-"+width+"-"+key+".png"})}};
     for(const k of Object.keys(snapshots).filter(k=>k.startsWith("site-"))){
      await attempt(engine.name()+" "+width+" "+k+" invalid/valid unfunded",async()=>{
       await install(k);const {valid,invalid}=snapshots[k];const before=await panel.innerText();
       await select(invalid);assert.equal(await target(invalid).evaluate(e=>e.classList.contains("selected")),false);assert.equal(await panel.innerText(),before);
       assert.equal(await panel.locator('button[aria-label="Build"]').count(),0);
       await select(valid);assert.equal(await target(valid).evaluate(e=>e.classList.contains("selected")),true);
       assert.match(await panel.innerText(),/Habitat/);assert.match(await panel.innerText(),/Missing resources/);
       assert(await panel.locator('button[aria-label="Build"]').isDisabled());
      });
     }
     await attempt(engine.name()+" "+width+" funded habitat and independent deploy",async()=>{
      await install("funded");const {valid,invalid}=snapshots.funded;await select(valid);
      assert(await panel.locator('button[aria-label="Build"]').isEnabled());
      await install("deploy");await select(invalid);
      assert(await target(invalid).evaluate(e=>e.classList.contains("selected")));
      assert.equal(await panel.locator('button[aria-label="Build"]').count(),0);
      assert(await panel.getByRole("button",{name:"Deploy Guardian",exact:true}).isEnabled());
     });
     await attempt(engine.name()+" "+width+" Marauder and Pipeline states",async()=>{
      for(const name of ["site-1","pipeline","flowing"]){
       await install(name);
       const marker=page.locator(".raid-arrival-marker");
       assert.equal(await marker.count(),1);
       const facts=await marker.evaluate(e=>{const img=e.querySelector("image"),p=e.parentElement.transform.baseVal.getItem(0).matrix,points=e.closest(".raid-route").querySelector(".raid-arrival").points;return {size:Number(img.getAttribute("width")),filter:getComputedStyle(e).filter,center:[p.e,p.f],centroid:Array.from({length:3},(_,i)=>points.getItem(i)).reduce((a,p)=>[a[0]+p.x/3,a[1]+p.y/3],[0,0])}});
       assert.equal(facts.size,name==="site-1"?36:25);assert.equal(facts.filter,"grayscale(1)");assert.ok(facts.center.every((v,i)=>Math.abs(v-facts.centroid[i])<.01));assert.equal(await page.locator(".marauder").count(),1);
       if(name==="site-1")continue;
       const all=await page.locator(".pipeline-chit").evaluateAll(es=>es.map(e=>({state:e.dataset.state,r:Number(e.querySelector("circle").getAttribute("r")),scale:e.querySelector("path").transform.baseVal.getItem(0).matrix.a,fill:e.querySelector("path").getAttribute("fill"),bounds:e.querySelector("path").getBBox().height})));
       assert.equal(all.length,9);for(const d of all){assert.equal(d.r,16);assert.ok(Math.abs(d.scale-.8)<.001);assert.ok(d.bounds*.8<30);assert.equal(d.fill,({unbuilt:"none",built:"#919ca1",flowing:"#4bc4ff"})[d.state]);}
       assert.equal(all.filter(d=>d.state==="built").length,name==="pipeline"?1:0);
       assert.equal(all.filter(d=>d.state==="flowing").length,name==="flowing"?9:0);
       if(width===1920)await mag(name);
      }
     });
     assert.deepEqual(errors,[]);
    }finally{await page.close()}
   }
  }finally{await browser.close()}
 }
}finally{await worker.dispose()}
assert.deepEqual(failures,[]);
