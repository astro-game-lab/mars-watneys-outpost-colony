import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {v4Scenarios} from "../src/v4-profiles.js";
import {options} from "../src/profiles.js";
const worker=await runtime(false);
try{
 const origin=(await worker.ready).origin;
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const page=await browser.newPage({hasTouch:true,viewport:{width:1280,height:800}});
   page.setDefaultTimeout(15000);
   const errors=[];
   page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)});
   let tested=0;
   for(const spec of v4Scenarios)for(const seats of [3,4,5,6].filter(n=>n<=spec.maxSeats))for(const mode of options(spec.gameType,seats,spec.id)){
     if(process.env.PROFILE&&spec.id!==process.env.PROFILE)continue;
     await page.setViewportSize({width:[1280,390,320][tested%3],height:800});
     await page.goto(origin);
     await page.click("#solo");
     await page.selectOption("#gameType",spec.gameType);
     await page.selectOption("#scenario",spec.id);
     await page.selectOption("#opponents",String(seats-1));
     if(await page.locator("#layout").isEnabled())await page.selectOption("#layout",mode);else assert.equal(await page.inputValue("#layout"),mode);
     await page.click("#home .primary");
     await page.waitForSelector("#map .terrain");
     assert.equal(await page.locator("#hand .resource").count(),spec.capabilities.progress?8:5);
     assert.equal(await page.locator(".raid-route .raid-stop").count(),spec.capabilities.progress?8:0);
     if(spec.capabilities.progress){
       const distances=await page.locator(".raid-route .raid-stop").evaluateAll(els=>els.slice(1).map((el,i)=>{
         const get=e=>e.parentElement.transform.baseVal.getItem(0).matrix;
         const a=get(els[i]),b=get(el);return Math.hypot(a.e-b.e,a.f-b.f);
       }));
       assert.ok(distances.every(n=>Math.abs(n-90)<.002),String(distances));
     }
     if(spec.capabilities.pods)assert.ok(await page.locator(".supply-pod").count()>0);
     if(spec.capabilities.pipeline)assert.equal(await page.locator(".pipeline-chit").count(),9);
     if(spec.capabilities.encounters)assert.equal(await page.locator(".sentinel-encounter").count(),19);
     await page.getByRole("button",{name:"Roll dice",exact:true}).click();
     await page.waitForFunction(()=>!document.querySelector('button[aria-label="Roll dice"]:enabled')||document.querySelector("#turn-roll"));
     assert.deepEqual(errors,[]);
     console.log(engine.name(),spec.id,seats,mode,"passed");
     tested++;
   }
   console.log(engine.name(),tested,"opening configurations");
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
