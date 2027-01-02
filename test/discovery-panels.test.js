import test from "node:test";
import assert from "node:assert/strict";
import {discoveryBuildPanel,discoveryPanel,discoveryCosts} from "../src/discovery-panels.js";
import {mission} from "../src/mission.js";
const crew=[{name:"Player",color:"#dd3040"}];
function uiFixture(){
 const buttons=[],sent=[];
 const ui={btn:(art,fn,disabled,style,aria)=>{buttons.push({art,fn,disabled,style,aria});return `<button aria-label="${aria??art}">${art}</button>`;},send:a=>sent.push(a),close:()=>"<close/>",bin:()=>"<cost/>",creditHolding:()=>"<credit/>",costArt:()=>"<build-art/>",takeChoices:()=>"<choice/>"};
 return {ui,buttons,sent};
}
const state=(actions,phase="action")=>({phase,actions,version:6,config:{gameType:"discovery",scenarioId:"grand-discovery",seats:3},players:[{hand:{}}],discovery:{depots:{v:{owner:0,cargo:[{kind:"meteorite",id:"m"}]}},rovers:{r:{owner:0,id:"r",edge:"e",cargo:[{kind:"colonist",id:"c"}],remaining:4}},sites:{},movement:{selected:"r"}}});
test("Destructive Rover replacement needs explicit click and displays lost cargo",()=>{
 const a={type:"replaceDiscoveryRover",rover:"r",edge:"e2",vertex:"v"},s=state([a]),{ui,buttons,sent}=uiFixture();
 const html=discoveryBuildPanel(s,0,"e2",ui);
 assert.match(html,/Replace existing Rover/);assert.match(html,/colonist.png/);assert.match(html,/<close/);assert.deepEqual(sent,[]);
 assert.equal(buttons.length,1);buttons[0].fn();assert.deepEqual(sent,[a]);
});
test("Discard cargo requires specific owned piece and explicit click",()=>{
 const a={type:"discardDiscoveryCargo",vertex:"v",cargo:"m"},s=state([a]),{ui,buttons,sent}=uiFixture();
 const html=discoveryBuildPanel(s,0,"v",ui);
 assert.match(html,/Discard cargo to free Depot capacity/);assert.match(html,/meteorite.png/);assert.deepEqual(sent,[]);
 buttons[0].fn();assert.deepEqual(sent,[a]);
});
test("Tribute confirmation visual carries actual legal Credit command; movement base is independent",()=>{
 const a={type:"discoveryMove",rover:"r",to:"e2",tribute:1},boost={type:"discoveryBoost",rover:"r"},s=state([a,boost],"movement"),{ui,buttons,sent}=uiFixture();
 let html=discoveryPanel(s,0,crew,"",ui);assert.match(html,/Choose a highlighted edge/);assert.match(html,/discovery-movement-chits/);
 assert.match(html,/Spend one Oxygen/);assert.doesNotMatch(html,/Pay 1 Credit/);assert.deepEqual(sent,[]);
 html=discoveryPanel(s,0,crew,"e2",ui);assert.match(html,/Pay 1 Credit/);assert.match(html,/<close/);buttons.at(-1).fn();assert.deepEqual(sent,[a]);
});
test("Mission Credits instruction describes license sale rather than an increased purchase cap",()=>{
 const s=state([]),{ui}=uiFixture();s.config={...s.config,mode:"variable",rulesetVersion:1,mapRevision:2027};
 const html=discoveryCosts(s,ui),copy=mission(s).rows.find(([heading])=>heading==="Credits")[1];
 assert.doesNotMatch(html,/<p>|Exchange License|per turn/);
 assert.match(copy,/twice per turn/);assert.match(copy,/additional sale of an eligible card for one Credit per turn/);assert.doesNotMatch(copy,/increase limit/);
});
