import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {version} = JSON.parse(readFileSync("package.json", "utf8"));
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {prosperityScenarios} from "../src/prosperity-profiles.js";
import {options} from "../src/profiles.js";
const worker=await runtime(false);
try{
 const origin=(await worker.ready).origin;
 for(const engine of process.env.BROWSER_PATH?[chromium]:[chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const page=await browser.newPage({hasTouch:true,viewport:{width:1280,height:800}});
   page.setDefaultTimeout(15000);
   const errors=[];
   page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)});
   let tested=0;
   for(const spec of prosperityScenarios)for(const seats of [3,4,5,6].filter(n=>spec.seats.includes(n)))for(const mode of options(spec.gameType,seats,spec.id)){
     if(process.env.PROFILE&&spec.id!==process.env.PROFILE)continue;
     await page.setViewportSize({width:[1280,390,320][tested%3],height:800});
     await page.goto(origin);
     await page.locator("#solo").waitFor();
     assert.equal(await page.locator("#home .landing small").textContent(), `ASTRO GAME LAB · ${version}`);
     await page.click("#solo");
     await page.selectOption("#gameType",spec.gameType);
     await page.selectOption("#scenario",spec.id);
     await page.selectOption("#opponents",String(seats-1));
     if(await page.locator("#layout").isEnabled())await page.selectOption("#layout",mode);else assert.equal(await page.inputValue("#layout"),mode);
     await page.click("#home .primary");
     await page.waitForSelector("#map .terrain");
     assert.equal(await page.locator("#hand .resource").count(),spec.capabilities.progress?8:5);
     assert.equal(await page.locator(".raid-route .raid-stop").count(),spec.capabilities.raid?8:0);
     if(spec.capabilities.raid){
       const distances=await page.locator(".raid-route .raid-stop").evaluateAll(els=>els.slice(1).map((el,i)=>{
         const get=e=>e.parentElement.transform.baseVal.getItem(0).matrix;
         const a=get(els[i]),b=get(el);return Math.hypot(a.e-b.e,a.f-b.f);
       }));
       assert.ok(distances.every(n=>Math.abs(n-90)<.002),String(distances));
     }
     if(spec.capabilities.samples)assert.ok(await page.locator(".chit[data-chit='survey-site']").count()>0);
     if(spec.capabilities.canyons){
       assert.ok(await page.locator(".canyon-track").count()>0);
       assert.ok(await page.locator('circle[fill="#4c4c4c"]').count()>0);
     }
     if(spec.capabilities.freight||spec.capabilities.invasion||spec.capabilities.carriers)assert.ok(await page.locator(".prosperity-facility").count()>0);
     assert.equal(await page.locator(".prosperity-facility text").count(),0,"No permanent special-facility labels");
     if(spec.capabilities.freight){
       const gaps=await page.evaluate(()=>{
         const map=document.querySelector("#map").firstElementChild.getBoundingClientRect(), guides=[...document.querySelectorAll("#guides .guide")].map(g=>g.getBoundingClientRect()).sort((a,b)=>a.left-b.left);
         const left=guides.filter(g=>g.right<=map.left+2);
         return [map.left-left.at(-1)?.right,...left.slice(1).map((g,i)=>g.left-left[i].right)];
       });
       assert.ok(gaps.every(g=>Math.abs(g-42)<3),JSON.stringify(gaps));
     }
     if(process.env.SCREENSHOTS&&seats===3)await page.screenshot({path:process.env.SCREENSHOTS+"/"+spec.id+".png"});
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
