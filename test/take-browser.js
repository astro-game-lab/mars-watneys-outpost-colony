import {chromium,webkit} from "playwright";
import assert from "node:assert/strict";
import {runtime} from "../scripts/runtime.js";
import {fixture} from "./pending-fixtures.js";

// Two eligible actions for one player, plus a data-only player. Fixtures
// stay in this test worker and the browser sees a normal seat projection.
const worker=await runtime(false,0,fixture.replace("s.research.data[1]=1;",
  'grant(1,"F",1);s.research.data[2]=1;s.research.reserve--;s.rovers[g.tiles.find(t=>t.kind==="open").sides[1]]=2;s.research.data[1]=1;'));
try{
 const origin=(await worker.ready).origin;
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   for(const scenario of ["science-exchange","pirate-territory"]){
    const page=await browser.newPage({hasTouch:true,viewport:{width:engine===webkit?375:1024,height:667}});
    const sent=[];
    page.on("request",r=>{if(r.url().endsWith("/command"))sent.push(r.postDataJSON().command.action)});
    const click=name=>page.getByRole("button",{name,exact:true}).click();
    await page.goto(origin);await click("Start multiplayer game");
    await page.selectOption("#robots","2");await page.selectOption("#gameType","frontier");
    await page.selectOption("#scenario",scenario);await click("Start game");
    const poll=page.waitForResponse(r=>r.url().endsWith("/poll"));
    await click("Begin play");
    const initial=await (await poll).json();
    await page.waitForSelector("#hand");
    const science=scenario==="science-exchange";
    if(science){
      const tile=initial.view.actions.find(a=>a.takeData&&a.victim===1).tile;
      await click("Move travel Pirate");
      const select=()=>page.locator('#map [data-id="'+tile+'"]').press("Enter");
      await select();
      await click("Back");
      assert.equal(sent.length,0);
      await select();
      assert.equal(await page.locator("#info .player-choice").count(),2);
      assert.equal(await page.locator("#info .take-choice").count(),3);
      assert.equal(await page.locator("#info .take-choice svg.take-badge").count(),1);
      assert.equal(await page.locator("#info .take-choice img.take-badge").count(),2);
    }
    assert.equal(await page.locator(".choice-label").textContent(),science?"Take from:":"Take resource from:");
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+"/"+engine.name()+"-"+scenario+".jpg",quality:80});
    const response=page.waitForResponse(r=>r.url().endsWith("/command"));
    const action=science?page.locator('#info [aria-label^="Take Research data from "]').first():page.locator("#info .take-choice");
    await action.tap();
    const next=await (await response).json();
    assert.equal(sent.length,1);
    assert.equal(next.revision,initial.revision+1);
    assert.equal(next.view.phase,"action");
    if(science)assert.equal(next.view.research.data[0],1);
    else assert.equal(next.view.players[0].hand.F,1);
    console.log(engine.name(),scenario,"grouped legal target and one receipt passed");
    await page.goto("about:blank");await page.close();
   }
  }finally{await browser.close()}
 }
}finally{await worker.dispose()}
