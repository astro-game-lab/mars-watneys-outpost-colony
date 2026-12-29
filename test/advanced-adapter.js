// Exercise the real solo adapter and renderer. The test driver submits the
// local pilot's actions directly, so this is not an all-click playthrough.
import {runtime} from "../scripts/runtime.js";
import {chromium,webkit} from "playwright";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {seeded} from "./scenario.js";
const worker=await runtime(false);
const driver=`
import {solo as makeSolo} from "./solo.js";
import {chooseBot as pilot} from "./bot.js";
import {advance as remember,emptyTurn as fresh} from "./schedule.js";
const seeded=${seeded};
window.gameRun=async(seats)=>{
  const profile={name:"Tester",color:colors[0],level:"Medium"};
  const config={gameType:"ascendancy",seats,mode:"fixed",rulesetVersion:1};
  const adapter=makeSolo({profile,config},seeded(200+seats)),rng=seeded(85);
  const previous=Math.random;
  Math.random=()=>rng(100000)/100000;
  let memory=fresh();
  try{
    beginSolo(adapter,colors.slice(0,seats).map((color,i)=>({name:"Seat"+i,color})),profile.level);
    while(s.phase!=="finished"&&s.revision<3000){
      clearTimeout(timer);
      const old=s.revision;
      if(decision(s)===0){
        const a=pilot(s,0,profile.level,memory);
        memory=remember(memory,a);
        send(a);
      }else{
        clear();s=adapter.tick().view;render();
      }
      clearTimeout(timer);
      if(old===s.revision)throw Error("Stuck at "+s.phase+" "+old);
      if(!(s.revision%20))await new Promise(r=>setTimeout(r,0));
    }
    return [s.phase,s.winner,s.revision,s.raid.arrivals];
  }finally{Math.random=previous;}
};
`;
try{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const page=await browser.newPage({viewport:{width:engine===webkit?390:1100,height:740}});
   const errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+driver}));
   await page.goto((await worker.ready).origin);
   await page.waitForSelector("#solo");
   const seats=engine===webkit?3:6;
   const result=await page.evaluate(n=>window.gameRun(n),seats);
   console.log(engine.name(),seats,result);
   assert.deepEqual(errors,[]);
   assert.equal(result[0],"finished");
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
