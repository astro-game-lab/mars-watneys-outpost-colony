import test from "node:test";
import assert from "node:assert/strict";
import {orderedResourceEntries,orderedResourceKeys,creditExchangeIcon} from "../src/art.js";
import {discoveryCosts} from "../src/discovery-panels.js";
import {advancedCosts} from "../src/advanced.js";
import {costs} from "../src/rules/world.js";
import {projects} from "../src/rules/projects.js";
import {RULES5} from "../src/prosperity-profiles.js";
import {RULES6} from "../src/discovery-profiles.js";
const order=[..."PMOFW","electronics","lifeSupport","fuel","credits"];
test("Display-only resource ordering preserves original bundle keys and quantities",()=>{
 const bundle=Object.freeze({W:3,M:2,F:1,credits:2,O:4,P:1,fuel:2,electronics:3,lifeSupport:1});
 const prior=Object.entries(bundle),out=orderedResourceEntries(bundle);
 assert.deepEqual(out.map(([k])=>k),order);
 assert.deepEqual(Object.fromEntries(out),bundle);
 assert.deepEqual(Object.entries(bundle),prior);
 assert.deepEqual(orderedResourceKeys("WMMPOF"),[..."PMMOFW"]);
 assert.deepEqual(orderedResourceEntries({}),[]);
});
test("All actual cost recipes render canonical resource order with unmodified quantities",()=>{
 const bundles=[...Object.values(costs),...Object.values(RULES6.cost),RULES5.credits.bridgeCost,...RULES5.freight.upgradeCosts,...projects.map(p=>p.cost)];
 for(const cost of bundles){
   const prior=JSON.stringify(cost),out=orderedResourceEntries(cost),keys=out.map(([k])=>k);
   assert.deepEqual(keys,[...keys].sort((a,b)=>order.indexOf(a)-order.indexOf(b)));
   assert.deepEqual(Object.fromEntries(out),cost);
   assert.equal(JSON.stringify(cost),prior);
 }
});
test("Discovery guide renders Colonist cards in Power, Materials, Oxygen, Food order",()=>{
 const s={version:6,config:{gameType:"discovery",scenarioId:"grand-discovery",seats:3}};
 const ui={costArt:()=>"<art/>",bin:bundle=>'<i data-card="'+Object.keys(bundle)[0]+'"/>'};
 const guide=discoveryCosts(s,ui),row=guide.match(/<div>Colonist<\/div><div>(.*?)<\/div>/)?.[1];
 assert.ok(row,"Colonist guide cost row");
 assert.doesNotMatch(guide,/<small>|<p>|Build Habitat|\+2 points/);
 assert.deepEqual([...row.matchAll(/data-card="([^"]+)"/g)].map(m=>m[1]),["P","M","O","F"]);
 assert.deepEqual(RULES6.cost.colonist,{M:1,P:1,O:1,F:1});
 for(const match of advancedCosts().matchAll(/<div class="costRow">.*?<div>(.*?)<\/div><div>(.*?)<\/div><\/div>/g)){
   const keys=[...match[2].matchAll(/data-resource="([^"]+)"/g)].map(m=>m[1]);
   assert.deepEqual(keys,[...keys].sort((a,b)=>order.indexOf(a)-order.indexOf(b)));
 }
});
test("Approved Credit exchange command is the white outline coin, crossed C and two vertical strokes, without arrows",()=>{
 const icon=creditExchangeIcon();
 assert.match(icon,/class="credit-exchange-coin"/);
 assert.match(icon,/fill="none" stroke="currentColor"/);
 assert.match(icon,/<circle cx="12" cy="12" r="10"\/>/);
 assert.match(icon,/<path d="M15\.2 7\.6a5\.5 5\.5 0 1 0 0 8\.8M10\.8 5v14M13\.2 5v14"\/>/);
 assert.equal((icon.match(/<path /g)??[]).length,1);
 assert.doesNotMatch(icon,/arrow|polygon|image|text/);
});
