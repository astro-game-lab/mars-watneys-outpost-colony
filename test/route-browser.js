import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {source} from "./service.js";

// Start the host at a coastal setup site. All subsequent actions go through
// the real page, worker validation, receipts and projected view.
function setup(s){
  s.phase="initialHabitat";s.active=0;s.queue=[0,1,2,2,1,0];
  for(const a of project(s,0).actions){
    const next=step(s,{id:"fixture",actor:0,revision:s.revision,version:s.version,action:a});
    const choices=project(next,0).actions;
    const counts=choices.map(c=>choices.filter(x=>x.edge===c.edge).length);
    if(!counts.includes(1)||s.version===2&&!counts.includes(2))continue;
    s.phase="initialRoad";
    s.anchor=a.vertex;
    s.buildings[a.vertex]={kind:"habitat",owner:0};
    return s;
  }
  throw Error("No setup site");
}
const worker=await runtime(false,0,setup.toString()+"\n"+source.replace("state: create(assignSeats(room.config))","state: setup(create(assignSeats(room.config)))"));
try{
 const origin=(await worker.ready).origin;
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   for(const mode of ["base","fixed","variable"]){
    const page=await browser.newPage({hasTouch:true,viewport:{width:375,height:667}});
    const commands=[];
    let choices;
    page.on("request",r=>{if(r.url().endsWith("/command")) commands.push(r.postDataJSON().command.action)});
    page.on("response",async r=>{
      if(!r.url().endsWith("/poll"))return;
      const result=await r.json().catch(()=>null);
      if(result?.view?.phase==="initialRoad")choices=result.view.actions;
    });
    const click=name=>page.getByRole("button",{name,exact:true}).click();
    await page.goto(origin);
    await click("Start multiplayer game");
    await page.selectOption("#robots","2");
    if(mode!=="base"){
      await page.selectOption("#gameType","frontier");
      await page.selectOption("#scenario","beyond-the-outpost");
    }
    await page.selectOption("#layout",mode==="base"?"variable":mode);
    await click("Start game");await click("Begin play");
    await page.waitForSelector("#map .legal");
    for(let i=0;!choices&&i<60;i++)await page.waitForTimeout(100);
    assert.ok(choices?.length);
    const count=a=>choices.filter(x=>x.edge===a.edge).length;
    const target=a=>page.locator('#map [data-id="'+a.edge+'"]');
    if(mode!=="base"){
      await target(choices.find(a=>count(a)===2)).press("Enter");
      assert.equal(await page.locator("#info .route-price button").count(),2);
      assert.equal(commands.length,0);
      await click("Close panel");
    }
    const single=choices.find(a=>count(a)===1);
    const receipt=page.waitForResponse(r=>r.url().endsWith("/command"));
    await target(single).press("Enter");
    const result=await (await receipt).json();
    assert.equal(result.revision,1);
    assert.deepEqual(commands,[single]);
    assert.equal((single.type==="road"?result.view.roads:result.view.rovers)[single.edge],0);
    console.log(engine.name(),mode,"initial route receipt passed");
    await page.goto("about:blank");await page.close();
   }
  }finally{await browser.close()}
 }
}finally{await worker.dispose()}
