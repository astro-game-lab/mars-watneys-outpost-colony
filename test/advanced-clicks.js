// Open the activated candidate through the actual player UI.
import {runtime} from "../scripts/runtime.js";
import {chromium,webkit} from "playwright";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const worker=await runtime(false);
try{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const p=await browser.newPage({hasTouch:true});
   p.setDefaultTimeout(25000);
   const errors=[];
   p.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)});
   for(const [width,seats] of [[375,3]]){
    await p.setViewportSize({width,height:730});
    await p.goto((await worker.ready).origin);
    await p.click("#solo");
    await p.selectOption("#gameType","ascendancy");
    await p.selectOption("#opponents",String(seats-1));
    await p.selectOption("#layout",seats===6?"variable":"fixed");
    await p.click("#home .primary");
    await p.waitForSelector("#map .terrain");
    assert.equal(await p.locator(".raid-route polygon.raid-arrival").count(),1);
    assert.equal(await p.locator(".raid-route circle.raid-stop").count(),8);
    assert.equal(await p.locator(".guide .track").count(),3);
    assert.equal(await p.locator("#hand .resource").count(),8);
    assert.equal(await p.locator("button.level").count(),3);
    await p.getByRole("button",{name:"Roll dice",exact:true}).click();

    for(const [i,selector] of ["circle.legal","[data-id^=e].legal","circle.legal","[data-id^=e].legal"].entries()){
      await p.waitForFunction(sel=>document.querySelector(sel)||document.querySelector('button[aria-label="Roll dice"]:enabled'),selector);
      if(!await p.locator(selector).count())await p.getByRole("button",{name:"Roll dice",exact:true}).click();
      const el=p.locator(selector).first();
      await el.focus();
      if(i%2===0)await el.tap();else await el.press("Enter");
      console.log(engine.name(),i,await p.locator("body").getAttribute("data-phase"));
    }
    assert.deepEqual(errors,[]);
    console.log(engine.name(),"mobile placements passed");
   }
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
