// End-to-end real packaged renderer and human adapter, with a projected
// deterministic pilot; specific controls are exercised in the click suite.
import {runtime} from "../scripts/runtime.js";
import {chromium,webkit} from "playwright";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {seeded} from "./scenario.js";
import {discoveryScenarios} from "../src/discovery-profiles.js";
const worker=await runtime(false);
const driver=`
import {solo as makeSolo} from "./solo.js";
import {chooseBot as pilot} from "./bot.js";
import {advance as remember,emptyTurn as fresh} from "./schedule.js";
const seeded=${seeded};
window.gameRun=async(config)=>{
 const profile={name:"Tester",color:colors[0],level:"Medium"};
 const adapter=makeSolo({profile,config},seeded(303+config.seats)),rng=seeded(72),preceding=Math.random;
 Math.random=()=>rng(100000)/100000;let memory=fresh();
 try{
  beginSolo(adapter,colors.slice(0,config.seats).map((color,i)=>({name:"Seat"+i,color})),profile.level);
  while(s.phase!=="finished"&&s.revision<12000){
   clearTimeout(timer);const old=s.revision;
   if(decision(s)===0){const a=pilot(s,0,profile.level,memory);memory=remember(memory,a);send(a);}
   else{clear();s=adapter.tick().view;render();}
   clearTimeout(timer);
   if(old===s.revision)throw Error("Stuck at "+s.phase+" "+old+" "+document.querySelector("#notice").textContent);
   if(!(s.revision%20))await new Promise(r=>setTimeout(r,0));
  }
  return [s.phase,s.winner,s.revision,s.players.map(x=>x.points),Object.keys(s.discovery?.missions??{})];
 }finally{Math.random=preceding;}
};`;
try{
 for(const engine of [chromium,webkit].filter(e=>!process.argv[2]||e.name()===process.argv[2])){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const ids=process.env.PROFILE?[process.env.PROFILE]:engine===chromium?["new-horizons","pirate-outposts","meteorite-recovery","research-partnerships"]:["grand-discovery","martian-renaissance","survey-expedition"];
   for(const [i,id] of ids.entries()){
    const p=await browser.newPage({viewport:{width:engine===webkit?390:1280,height:800}});
    try{
     const errors=[];p.on("pageerror",e=>errors.push(e.message));
     await p.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+driver}));
     await p.goto((await worker.ready).origin);await p.waitForSelector("#solo");
     const spec=discoveryScenarios.find(s=>s.id===id);
     const config={gameType:spec.gameType,scenarioId:id,seats:i%2?4:3,mode:"variable",rulesetVersion:1,mapRevision:spec.mapRevision};
     const result=await p.evaluate(c=>window.gameRun(c),config);
     assert.equal(result[0],"finished");assert.ok(result[3][result[1]]>=spec.goal);assert.deepEqual(errors,[]);
     console.log(engine.name(),id,config.seats,result);
    }finally{await p.close();}
   }
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
