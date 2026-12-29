// Browser tests use only loopback. Synthetic seats exercise worst-case layouts
// without a debug mode, fixture data or hooks in the shipped client.
import {runtime} from "../scripts/runtime.js";
import {chromium,webkit} from "playwright";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const worker=await runtime(false);
const fixture=`
import {create as game,project as seatView} from "./rules/engine.js";
window.fixture=(kind)=>{
  clear();
  previousMap="";
  s=structuredClone(window.baseline??=s);
  s.active=seat=0;
  const p=mine();
  s.phase="action";
  s.actions=[{type:"end"},{type:"offer"},{type:"buy"},{type:"construct",project:0}];
  s.projects=[{id:0,level:3},null,null,null];
  p.hand={P:6,M:4,O:2,F:8,W:3};
  p.cards=Object.keys(cards).map(kind=>({kind,turn:0}));
  if(kind==="science"||kind==="fleet"||kind==="ordinary"){
    s.phase="pirate";
    const tile=s.tiles[0].id;
    s.actions=[1,2].map(victim=>({type:"pirate",piece:"travel",victim,tile}));
    if(kind==="science"){
      s.research={sites:[],data:[0,1,0,0]};
      s.actions.push({...s.actions[0],takeData:true});
    }
    if(kind==="fleet"){
      const actions=s.actions;
      s=seatView(game({gameType:"frontier",scenarioId:"pirate-territory",seats:4,mode:"fixed",mapRevision:2025}),0);
      s.phase="pirate";s.active=0;s.actions=actions;
      s.actions.push({type:"pirate",victim:null});
    }else selection=tile;
  }
  if(kind==="trade"||kind==="counter"){
    s.phase="trade";
    const reply=kind==="counter"?{type:"counter",request:{P:1}}:{type:"accept"};
    s.offer={give:{M:1},want:{F:1},responses:{1:reply,2:{type:"reject"},3:reply}};
    s.actions=[{type:"cancel"},{type:"settle",partner:1},{type:"settle",partner:3}];
    if(kind==="counter")s.actions.push({type:"decline",partner:1},{type:"decline",partner:3});
  }
  render();
};
window.snapshot=()=>[s.revision,s.phase,mode,selection];
`;
try{
 const origin=(await worker.ready).origin;
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const page=await browser.newPage({hasTouch:true,viewport:{width:1440,height:900}});
   page.setDefaultTimeout(12000);
   const errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+"/"+engine.name()+"-"+name+".jpg",quality:75})};
   await page.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+fixture}));
   await page.goto(origin);
   await page.waitForSelector("#solo");
   assert.equal(await page.locator("#menu").isVisible(),false);
   assert.equal(await page.locator("#solo").evaluate(b=>getComputedStyle(b).fontSize),"16px");
   await page.click("#solo");
   await page.selectOption("#gameType","frontier");
   await page.selectOption("#opponents","3");
   await page.selectOption("#scenario","great-projects");
   await page.click("#home .primary");await page.waitForSelector("#map .terrain");
   const button=name=>page.getByRole("button",{name,exact:true});
   const state=()=>page.evaluate(()=>window.snapshot());
   const box=()=>page.getAttribute("#map","viewBox");
   assert.equal(await page.locator(".guide article:visible").count(),2);
   assert.equal(await page.locator(".costRow").count(),5);
   assert.equal(await page.locator(".costRow").filter({hasText:"Base"}).locator(".stack").count(),5);
   assert.equal(await button("Roll dice").evaluate(b=>b.getBoundingClientRect().width),88);
   await page.evaluate(()=>fixture("full"));
   for(const width of [1440,1024,721,320,375,430]){
     await page.setViewportSize({width,height:width===1440?900:width===320?568:600});
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     const m=await page.evaluate(()=>{
       const f=document.querySelector("footer"),hand=f.querySelector("#hand");
       const rect=el=>el.getBoundingClientRect();
       const controls=[...f.querySelectorAll("button")].filter(el=>rect(el).width);
       const ys=controls.map(el=>rect(el).y+rect(el).height/2);
       return [f.scrollWidth-f.clientWidth,hand.scrollWidth-hand.clientWidth,Math.round(rect(f).height),
         rect(document.querySelector(".trade")).width,Math.max(...ys)-Math.min(...ys),
         rect(hand).width,rect(hand).right,rect(f.querySelector("#market")).left];
     });
     console.log(engine.name(),width,m.join(" "));
     assert.ok(m[0]<=1&&m[4]<4&&m[5]>30);
     if(width>720)assert.ok(m[1]<=1);else assert.ok(m[1]>0&&m[6]<=m[7]&&m[3]===44);
     if(width===1440)assert.ok(m[3]>=79&&m[3]<=88);
     await shot("full-"+width);
     await button("Menu").click();await button("Building costs").click();
     await shot("cost-"+width);
     const b=await box(),old=await state();
     await button("Close Building costs").tap();
     assert.equal(await box(),b);
     assert.equal(await page.locator(".guide article:visible").count(),1);
     await button("Show Building costs").press("Enter");
     assert.equal(await box(),b);assert.deepEqual(await state(),old);
     await button("Menu").click();await button("Mission").click();
     const rect=await page.locator(".guide:last-child article").boundingBox();
     assert.ok(rect.x>=0&&rect.x+rect.width<=width+1);
     await shot("mission-"+width);
     await button("Close Mission").tap();await button("Show Mission").tap();
     assert.deepEqual(await state(),old);
     if(width===375 || width===1440){
       const title=await page.locator(".guide:last-child .guide-title").boundingBox();
       const x=title.x+32,y=title.y+20;
       const before=await box();
       await page.mouse.move(x,y);await page.mouse.down();
       await page.mouse.move(x+90,y,{steps:4});await page.mouse.up();
       assert.notEqual(await box(),before);
       assert.deepEqual(await state(),old);
     }
     if(width===375){
       const scales=await page.evaluate(()=>{
         const map=document.querySelector("#map");
         // Synthetic contacts do not acquire native capture. The same
         // handlers still calculate midpoint, scale and the SVG crop.
         const saved=map.setPointerCapture;
         map.setPointerCapture=()=>{};
         const touch=(type,id,x)=>map.dispatchEvent(new PointerEvent("pointer"+type,{
           pointerId:id,isPrimary:id===1,pointerType:"touch",clientX:x,clientY:200,bubbles:true}));
         const results=[];
         for(const end of [140,300]){
           touch("down",1,90);touch("down",2,200);touch("move",2,end);
           touch("up",1,90);touch("up",2,end);
           results.push(map.clientWidth/map.viewBox.baseVal.width);
         }
         map.setPointerCapture=saved;
         return results;
       });
       assert.deepEqual(scales,[.4,1]);assert.deepEqual(await state(),old);
     }
   }
   await page.setViewportSize({width:1024,height:600});
   for(const kind of ["science","ordinary","trade","counter","fleet"]){
     await page.evaluate(k=>fixture(k),kind);
     await shot(kind);
     assert.equal(await page.locator(".player-choice").count(),kind.startsWith("t")||kind==="counter"?3:2);
     if(["trade","counter"].includes(kind)){
       assert.equal(await page.locator(".choice-label").textContent(),"Trade with:");
       assert.equal(await page.locator(".player-choice").nth(1).locator("button").count(),0);
       assert.equal(await page.locator(".player-choice").first().locator("button").count(),kind==="trade"?1:2);
     }else if(kind==="fleet"){
       assert.equal(await page.locator(".choice-label").textContent(),"Take resource from:");
       assert.equal(await button("Skip taking a resource").count(),1);
       assert.equal(await button("Back").count(),0);
     }else{
       assert.equal(await page.locator("#info button").first().getAttribute("aria-label"),"Back");
       assert.equal(await page.locator(".choice-label").textContent(),kind==="science"?"Take from:":"Take resource from:");
       assert.equal(await page.locator(".take-choice").count(),kind==="science"?3:2);
       assert.equal(await page.locator(".player-choice").first().locator("button").count(),kind==="science"?2:1);
       const old=await state();
       await button("Back").press("Enter");assert.deepEqual((await state()).slice(0,2),old.slice(0,2));
     }
   }
   assert.deepEqual(errors,[]);
  }finally{await browser.close()}
 }
}finally{await worker.dispose()}
