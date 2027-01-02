import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {version} = JSON.parse(readFileSync("package.json", "utf8"));
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {discoveryScenarios} from "../src/discovery-profiles.js";
import {options} from "../src/profiles.js";
const worker=await runtime(false);
try{
 const origin=(await worker.ready).origin;
 for(const engine of [chromium,webkit].filter(e=>process.argv[2]?e.name()===process.argv[2]:!process.env.BROWSER_PATH||e===chromium)){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const page=await browser.newPage({hasTouch:true,viewport:{width:1280,height:800}});
   page.setDefaultTimeout(15000);
   const errors=[];
   page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)});
   let tested=0;
   for(const spec of discoveryScenarios)for(const seats of [3,4,5,6].filter(n=>spec.seats.includes(n)))for(const mode of options(spec.gameType,seats,spec.id)){
     if(process.env.PROFILE&&spec.id!==process.env.PROFILE||process.env.SEATS&&seats!==Number(process.env.SEATS))continue;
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
     if(process.env.FULL_SETUP){
     for(let n=0;n<250;n++){
       const phase=await page.locator("body").getAttribute("data-phase");
       if(n%25===0)console.log("setup",n,phase,await page.locator("#info").innerText(),await page.locator("#map [data-id].legal").count());
       if(phase==="roll"&&await page.getByRole("button",{name:"Roll dice",exact:true}).count()&&await page.getByRole("button",{name:"Roll dice",exact:true}).isEnabled())break;
       if(phase==="start"){
         const roll=page.getByRole("button",{name:"Roll dice",exact:true});
         if(await roll.count()&&await roll.isEnabled())await roll.click();
       }else if(["initialDepot","initialHabitat","initialRoad","initialRover"].includes(phase)){
         const targets=page.locator("#map [data-id].legal");
         if(!/’s turn|turn of|waiting for|placing/i.test(await page.locator("#info").innerText())&&await targets.count()){
           const target=targets.first();
           await target.evaluate(el=>el.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true})));
         }
       }
       await page.waitForTimeout(200);
     }
     }
     assert.equal(await page.locator("#hand .resource").count(),spec.capabilities.progress?8:5);
     assert.equal(await page.locator(".raid-route .raid-stop").count(),spec.capabilities.raid?8:0);
     if(spec.capabilities.raid){
       const distances=await page.locator(".raid-route .raid-stop").evaluateAll(els=>els.slice(1).map((el,i)=>{
         const get=e=>e.parentElement.transform.baseVal.getItem(0).matrix;
         const a=get(els[i]),b=get(el);return Math.hypot(a.e-b.e,a.f-b.f);
       }));
       assert.ok(distances.every(n=>Math.abs(n-90)<.002),String(distances));
     }
     assert.equal(await page.locator("body[data-discovery]").count(),1);
     if(process.env.FULL_SETUP){console.log("opening finished",await page.locator("body").getAttribute("data-phase"),await page.locator("#info").innerText(),await page.locator(".discovery-rover").evaluateAll(els=>els.map(e=>e.getAttribute("data-rover"))));
     if(await page.locator(".discovery-rover").count()<seats)await page.screenshot({path:"/tmp/discovery-opening-failure.png"});
     assert.ok(await page.locator(".discovery-rover").count()>=1,"At least one mobile Rover remains after opening and any preceding bot turns");}
     assert.equal(await page.locator(".guide[aria-label='Mission progress']").count(),Number(spec.capabilities.liberation||spec.capabilities.recovery||spec.capabilities.innovation));
     if(spec.capabilities.samples)assert.ok(await page.locator(".chit[data-chit='survey-site']").count()>0);
     if(process.env.SCREENSHOTS&&seats===3)await page.screenshot({path:process.env.SCREENSHOTS+"/"+spec.id+".png"});
     await page.getByRole("button",{name:"Roll dice",exact:true})[process.env.KEYBOARD?"press":"click"](...(process.env.KEYBOARD?["Enter"]:[]));
     await page.waitForFunction(()=>!document.querySelector('button[aria-label="Roll dice"]:enabled')||document.querySelector("#turn-roll"));
     if(process.env.FULL_SETUP){
       const moveButton=page.getByRole("button",{name:"Move Rovers",exact:true});
       if(await moveButton.isEnabled()){
        await moveButton.click();await page.waitForFunction(()=>document.body.dataset.phase==="movement");
        const rover=page.locator(".discovery-rover-target.legal").first();
        await rover.press("Enter");
        assert.ok((await page.locator("#info").innerText()).includes("Move Rover"));
        const legalEdge=page.locator("#map circle[data-id^='e'].legal").first();
        if(await legalEdge.count())await legalEdge.press("Enter");
        console.log("Actual human setup and movement phase",spec.id,seats,await page.locator("#info").innerText());
        if(process.env.SCREENSHOTS)await page.screenshot({path:process.env.SCREENSHOTS+"/"+spec.id+"-movement.png"});
       }
     }
     assert.deepEqual(errors,[]);
     console.log(engine.name(),spec.id,seats,mode,"passed");
     tested++;
   }
   console.log(engine.name(),tested,"opening configurations");
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
