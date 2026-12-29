// Exercise the enabled candidate profile against the loopback Worker.
import {runtime} from "../scripts/runtime.js";
import {chromium,webkit} from "playwright";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const worker=await runtime(false);
const fixture=`
window.synthetic=(phase)=>{
  clearTimeout(timer);
  clear();
  seat=0; s.phase=phase; s.active=0; s.revision++;
  previousMap="";
  s.progress=[{hand:[{id:"private1",key:"testCard"}],held:1,awards:[]}];
  s.players[0].tracks={research:3,commerce:2,security:4};
  const vs=[...boardFor(s.config.seats).graph.vertices.keys()];
  s.buildings={[vs[0]]:{owner:0,kind:"base",perimeter:true,baseTrack:"research"}};
  s.units={[vs[1]]:{owner:0,rank:3,ready:true},[vs[2]]:{owner:1,rank:1,ready:false}};
  s.players[0].hand.electronics=4;
  s.actions=[{type:"develop",track:"research"},{type:"playProgress",cardId:"private1"},{type:"end"}];
  if(phase==="progress"){
    s.progressChoice={actor:0,kind:"dice",card:"testCard",id:"a"};
    s.actions=Array.from({length:36},(_,i)=>({type:"progressChoose",choiceId:"a",target:(1+Math.floor(i/6))+":"+(1+i%6)}));
  }
  if(phase==="decision"){
    s.choice={actor:0,kind:"vertex",targets:[vs[0]]};
    s.actions=[{type:"choose",target:vs[0],choiceId:"b"}];
  }
  controller.submit=cmd=>{window.sent=cmd.action;throw Error("Fixture intercepted");};
  render();
  clearTimeout(timer);
};`;
try{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const p=await browser.newPage({hasTouch:true});
   p.setDefaultTimeout(7000);
   const errors=[];
   p.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)});
   await p.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+fixture}));
   for(const [width,seats] of [[320,3],[390,6],[1280,4]]){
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
    await p.evaluate(()=>window.synthetic("action"));
    assert.equal(await p.locator(".track-steps").count(),0);
    assert.deepEqual(await p.locator(".track header b:last-child").allTextContents(),["Level 3/5","Level 2/5","Level 4/5"]);
    await p.getByRole("button",{name:"Research level 3"}).click();
    assert.equal(await p.getByRole("button",{name:"Upgrade Research"}).count(),1);
    await p.getByRole("button",{name:"Test Card",exact:true}).click();
    assert.equal(await p.getByRole("button",{name:"Play Test Card"}).count(),1);
    await p.evaluate(()=>window.synthetic("decision"));
    assert.equal(await p.locator("circle.legal").count(),1);
    await p.evaluate(()=>window.synthetic("progress"));
    await p.getByRole("button",{name:"Cycle red die"}).tap();
    await p.getByRole("button",{name:"Cycle white die"}).tap();
    await p.getByRole("button",{name:"Confirm",exact:true}).click();
    assert.equal(await p.evaluate(()=>window.sent.target),"2:2");
    assert.deepEqual(errors,[]);
    console.log(engine.name(),width,seats,"opening passed");
   }
  }finally{await browser.close();}
 }
}finally{await worker.dispose();}
