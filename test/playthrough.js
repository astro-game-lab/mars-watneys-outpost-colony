// Loopback browser driver only. Observe seat zero's projection, accelerate
// bot delays and use the same controls as a keyboard player for all commands.
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {scenarios} from "../src/profiles.js";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";

function play() {
  const $ = selector=>document.querySelector(selector);
  function click(selector) {
    const el=$(selector);
    if (!el || el.disabled) throw Error("Unavailable "+selector);
    el.click();
  }
  const pick = id => {
    const el=$('[data-id="'+id+'"]');
    if (!el) throw Error("Missing map site "+id);
    el.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
  };
  const button = (name,area="")=>click(area+' button[aria-label="'+name+'"]');
  const units = (bundle,area)=>{
    for(const [k,n] of Object.entries(bundle))
      for(let i=0;i<n;i++)click(area+" button:nth-child("+("PMOFW".indexOf(k)+1)+")");
  };
  const counts={};
  let steps=0,offered=false;
  for(let turn=0;turn<3000;turn++){
    const {view:v,action:a,crew,names}=window.plan({steps,offered});
    if (v.phase==="finished") {
      if (!$("#results h2")) throw Error("Missing result");
      return {revision:v.revision,winner:v.winner,counts};
    }
    const type=a?.type??"bot";
    counts[type]=(counts[type]??0)+1;
    try{
      if (!a) {
        if(v.phase!=="trade"){steps=0;offered=false;}
        window.nextTick();
      } else {
        steps++;
        if(type==="offer")offered=true;
        switch(type){
          case "start":case "roll":click("#actions .primary");break;
          case "end":click(".end");break;
          case "station":case "base":case "habitat":case "road":case "rover":case "recover":
            pick(a.vertex??a.edge);
            if(window.revision()===v.revision){
              if(type==="recover")button("Recover "+a.resource);
              else if(type==="road"||type==="rover")click(v.version===2?'#info [aria-label="Build '+(type==="road"?"Road":"Rover")+'"]':"#info .primary");
              else click("#info .primary");
            }
            break;
          case "moveRover":pick(a.from);button("Move Rover");pick(a.edge);break;
          case "hub":units({[a.resource]:v.choicesDue},"#selector");button("Confirm","#panel");break;
          case "discard":units(a.pay,"#hand");click("#panel .danger");break;
          case "pirate":
            if(!v.fleet){
              const pirate=$('#info button.pirate-choice[aria-label="Move '+a.piece+' Pirate"]');
              if(pirate)pirate.click();
              if(a.tile==="frame")button("Move to frame");
              else pick(a.tile);
            }
            button(a.victim===null?(v.fleet?"Skip taking a resource":"Take nothing"):
              (a.takeData?"Take Research data from ":"Take a resource from ")+crew[a.victim].name,"#info");
            break;
          case "reserve":case "construct":
            click("#market button:nth-child(3)");
            click('#info [aria-label="'+(type==="reserve"?"Reserve ":"Construct ")+names[a.project]+'"]');
            break;
          case "buy":click(".buy");click("#panel .primary");break;
          case "guardian":case "roads":case "plenty":case "monopoly":
            button(window.cardName(type),"#dev");button("Play","#info");
            if(type==="plenty"||type==="monopoly"){
              units(a.take??{[a.resource]:1},"#selector");button("Confirm","#panel");
            }
            break;
          case "exchange":case "batch":case "offer":
            click(".trade");units(type==="exchange"?{[a.give]:a.rate}:a.give,"#hand");
            click("#panel .ask");units(type==="exchange"?{[a.take]:1}:a.want,"#selector");
            click("#panel .supply,#panel .station,#panel .primary");break;
          case "cancel":button("Cancel offer");break;
          case "reject":button("Reject","#panel");break;
          case "accept":click("#panel .primary");break;
          case "counter":button("Counteroffer");units(a.request,"#selector");click("#panel .primary");break;
          case "settle":case "decline":{
            const group=[...document.querySelectorAll("#info .player-choice")].find(x=>x.textContent.includes(crew[a.partner].name));
            group.querySelector(type==="decline"?'[aria-label="Reject"]':".primary").click();break;
          }
          default:throw Error("Unsupported action "+type);
        }
      }
      if(window.revision()<=v.revision)throw Error("No progress");
    }catch(e){throw Error([v.revision,v.phase,type,e.message,$("#info").textContent,$("#notice").textContent].join(" / "));}
  }
  throw Error("Game did not end "+JSON.stringify(counts));
}

const worker=await runtime(false);
try {
  const origin=(await worker.ready).origin;
  const engine=process.argv[2]==="webkit"?webkit:chromium;
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
    for(const [i,scenario] of [null,...scenarios].entries()){
      if(process.argv[3]&&!process.argv.slice(3).includes(String(i)))continue;
      const page=await browser.newPage({viewport:engine===webkit?{width:375,height:667}:{width:1440,height:900}});
      const errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      await page.addInitScript(()=>{
        // Base bot tie-breaks use Math.random independently of the dice.
        let strategy=2026;
        Math.random=()=>((strategy=(Math.imul(1664525,strategy)+1013904223)>>>0)/2**32);
        const timer=window.setTimeout;
        window.setTimeout=(fn,...args)=>{
          if(fn.name!=="botTick")return timer(fn,...args);
          window.nextTick=fn;return 0;
        };
      });
      await page.route("**/src/view.js",r=>r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+`
        import {chooseBot} from "./bot.js";
        window.plan=m=>({view:s,action:waiting()||s.phase==="finished"?null:chooseBot(s,0,"Hard",m),crew,names:projects.map(p=>p.name)});
        window.revision=()=>s.revision;
        window.cardName=label;`}));
      await page.route("**/src/solo-home.js",r=>r.fulfill({contentType:"text/javascript",body:
        readFileSync("public/src/solo-home.js","utf8").replace("const game = solo({",
          "let seed=81;const rng=n=>Math.floor(((seed=(Math.imul(1664525,seed)+1013904223)>>>0)*n)/2**32);const game = solo({")
          .replace("colors.indexOf(profile.color)),","colors.indexOf(profile.color),rng),")
          .replace("});\n        begin(game", "},rng);\n        begin(game")}));
      await page.goto(origin);
      await page.click("#solo");
      const seats=3+i%4;
      if(scenario)await page.selectOption("#gameType","frontier");
      await page.selectOption("#opponents",String(seats-1));
      if(scenario)await page.selectOption("#scenario",scenario.id);
      await page.selectOption("#color",{index:0});
      await page.selectOption("#level","Hard");
      await page.click("#home .primary");
      await page.waitForSelector("#map .terrain");
      console.log(engine.name(),i,scenario?.id??"base",seats,JSON.stringify(await page.evaluate(play)));
      assert.deepEqual(errors,[]);
      await page.close();
    }
  }finally{await browser.close()}
}finally{await worker.dispose()}
