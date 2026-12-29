import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {scenarios} from "../src/profiles.js";

const worker=await runtime(false);
try {
 const origin=(await worker.ready).origin;
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const page=await browser.newPage({viewport:engine===webkit?{width:375,height:667}:{width:1200,height:800},hasTouch:true});
   const errors=[];
   page.on("pageerror",e=>errors.push(e.name));
   page.setDefaultTimeout(15000);
   for(const [i,scenario] of [null,...scenarios].entries()){
    await page.goto(origin);
    await page.click("#solo");
    assert.equal(await page.inputValue("#gameType"),"base");
    if(scenario){
     await page.selectOption("#gameType","frontier");
     await page.selectOption("#opponents",String(2+i%4));
     await page.selectOption("#scenario",scenario.id);
    }
    await page.click("#home .primary");
    await page.waitForSelector("#map .terrain");
    await page.getByRole("button",{name:"Roll dice",exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('button[aria-label="Roll dice"]:enabled')||document.querySelector("#turn-roll"));
    assert.deepEqual(errors,[]);
    console.log(engine.name(),scenario?.id??"base","opening passed");
   }
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
