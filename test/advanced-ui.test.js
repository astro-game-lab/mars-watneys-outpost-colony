import test from "node:test";
import assert from "node:assert/strict";
import {decision} from "../src/schedule.js";
import {reference,advancedCosts,helmet,baseArt} from "../src/advanced.js";
import {rulesFor} from "../src/profiles.js";
import {chooseBot} from "../src/bot.js";

test("both canonical and projected interruptions override the active seat",()=>{
 for(const v of [{phase:"progress",progressFlow:{actor:3}},{phase:"progress",progressChoice:{actor:3}},
 {phase:"decision",choice:{actor:3}},{phase:"decision",decisions:{pending:{queue:[{actor:3}]}}}]){
  assert.equal(decision({...v,active:0}),3);
 }
 assert.equal(rulesFor({gameType:"ascendancy"}).enabled,true);
});
test("development references reflect actual levels, eligibility and ownership",()=>{
 const s={buildings:{},players:[{tracks:{research:0,commerce:2,security:5}}],claimsByTrack:{security:{owner:0,secured:true}}};
 const html=reference(s,0);
 for(const text of ["No draw","Red die 1–3","Requires an Outpost","Maximum level","Secured Base"])assert.ok(html.includes(text));
 for(const level of ["Level 0/5","Level 2/5","Level 5/5"])assert.ok(html.includes(level));
 assert.doesNotMatch(html,/track-steps|class="lit /);
 assert.match(html,/1 Data/);assert.match(html,/3 Money/);
 assert.match(advancedCosts(),/base.webp/);
 assert.equal(new Set([1,2,3].flatMap(r=>[false,true].map(b=>helmet(r,b,"white")))).size,6);
 assert.equal(new Set(["research","commerce","security"].map(k=>baseArt(k,"white"))).size,3);
});
test("bot mixed bundle uses only its projected hand and exact quantity",()=>{
 const s={version:3,phase:"progress",config:{seats:3},progressChoice:{quantity:3},
 players:[{hand:{M:1,fuel:3}},{},{}],actions:[{type:"progressBundle",choiceId:"a"}]};
 assert.deepEqual(chooseBot(s,0,"Medium").pay,{M:1,fuel:2});
});

test("every technology card has approved graphics and an original help description",async()=>{
 const {catalogue}=await import("../src/rules/progress.js");
 const {progressArt}=await import("../src/advanced-art.js");
 const {cardDescriptions}=await import("../src/advanced.js");
 for(const card of catalogue){assert.ok(progressArt[card.key]);assert.ok(cardDescriptions[card.key]);}
 assert.equal(Object.keys(progressArt).length,25);
});

test("raid notices identify immediate and deferred Outpost losses and rewards",async()=>{
 const {raidSummary}=await import("../src/advanced.js"),crew=[{name:"Nova"},{name:"Vega"}],players=[{id:0},{id:1}];
 const prior={a:{owner:0,kind:"base"},b:{owner:1,kind:"base"}},next={a:{owner:0,kind:"habitat"},b:prior.b};
 const raid={attack:2,defense:1,defended:false,force:[0,1]};
 assert.match(raidSummary(raid,prior,next,players,crew,true),/Nova lost an Outpost/);
 assert.match(raidSummary(raid,prior,prior,players,crew,true),/Nova · Choose Outpost to downgrade/);
 assert.equal(raidSummary(raid,prior,next,players,crew,false),"Nova lost an Outpost");
 assert.match(raidSummary({...raid,defended:true,defense:2,force:[0,2]},prior,prior,players,crew,true),/Vega \+1 VP/);
});


test("renamed commodities preserve stable wire keys and have explicit shipped art paths",async()=>{
 const {label,resourceFile,advancedSprites,stack}=await import("../src/art.js");
 const {commodities}=await import("../src/profiles.js");
 const {readFileSync}=await import("node:fs");
 assert.deepEqual(commodities,["electronics","lifeSupport","fuel"]);
 for(const [key,name,file] of [["electronics","Data","ac-data.svg"],["lifeSupport","Money","ac-money.svg"],["fuel","Credentials","ac-credentials.svg"]]){
   assert.equal(label(key),name);assert.equal(resourceFile(key),"assets/"+file);
   assert.ok(advancedSprites.includes("assets/"+file));assert.ok(stack(key,1).includes(file));
   assert.match(readFileSync("assets/"+file,"utf8"),/^<svg /);
 }
 assert.equal(resourceFile("P"),"assets/power.svg");
 assert.ok(!advancedSprites.includes("assets/data.svg"),"Frontier research data has its own asset");
});
