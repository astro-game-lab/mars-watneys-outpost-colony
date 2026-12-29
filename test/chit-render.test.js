import test from "node:test";
import assert from "node:assert/strict";
import {create,project} from "../src/rules/engine.js";
import {installSpatial} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {colors} from "../src/art.js";
import {renderMap} from "../src/map.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const crew=colors.map((color,id)=>({color,name:"Pilot"+id}));
function draw(s){
 const map={};
 renderMap(map,project(s,0),crew,"","",0);
 return map.innerHTML;
}
for(const seats of [3,4,5,6])test("Frontier marker dimensions and public explanations "+seats,()=>{
 const start=scenarioId=>create({gameType:"frontier",seats,scenarioId,mode:"fixed",mapRevision:2025},seeded(7));
 const fleet=start("pirate-territory");
 const edge=Object.keys(fleet.rovers).find(e=>fleet.rovers[e]===0);
 fleet.fleet.lanes[0].armour.push(edge);
 const html=draw(fleet);
 assert.match(html,/class="rover" r="14.25"[^>]+stroke-width="3"\/><image[^>]+width="27"/);
 assert.match(html,/class="rover armour" r="16.5"[^>]+stroke-width="3.75"\/><image[^>]+width="31.5"/);
 assert.ok(html.includes('<circle r="22" tabindex="0" role="button" data-id="'+edge+'"'));
 assert.match(html,/class="road"[^>]+stroke-width="10"/);
 for(const kind of ["landing","outpost"])assert.equal(html.split('data-chit="'+kind+'"').length-1,seats);
 const lost=start("lost-expedition"),before=draw(lost);
 for(const k of Object.keys(lost.rewardCards))lost.rewardCards[k]="secret";
 assert.equal(draw(lost),before);
 assert.equal(before.split('data-chit="reward"').length-1,Object.keys(lost.expedition.rewards).length);
 const science=start("science-exchange");
 science.research.sites[0].supply=0;
 assert.match(draw(science),/0 left here/);
 assert.doesNotMatch(draw(create({seats},seeded(7))),/data-chit/);
});
