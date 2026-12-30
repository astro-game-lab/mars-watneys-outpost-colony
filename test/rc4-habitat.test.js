import test from "node:test";
import assert from "node:assert/strict";
import {inspectableHabitat} from "../src/rules/actions.js";
import {v4Scenarios} from "../src/v4-profiles.js";
import {v4,ordinary,projectedFixture,graphs} from "./rc4-fixtures.js";
test("Habitat inspection shares placement eligibility across game types and ignores affordability",()=>{
 for(const s of [...ordinary(),...v4Scenarios.map(p=>v4(p.id))]){
   // Science Exchange and Pirate Territory have deliberately constrained
   // locations; the chosen fixture still must match their actual site rule.
   const {view,valid,invalid,state}=projectedFixture(s,true);
   const legalSites=new Set(view.actions.filter(a=>a.type==="habitat").map(a=>a.vertex));
   assert(legalSites.has(valid));assert(!legalSites.has(invalid));
   for(const v of Object.keys(graphs(state).vertices)){
     assert.equal(inspectableHabitat(view,0,v),legalSites.has(v),s.config.scenarioId+" "+v);
   }
   const noMoney=structuredClone(view);
   for(const k of Object.keys(noMoney.players[0].hand))noMoney.players[0].hand[k]=0;
   noMoney.actions=noMoney.actions.filter(a=>a.type!=="habitat");
   assert(inspectableHabitat(noMoney,0,valid));assert(!inspectableHabitat(noMoney,0,invalid));
 }
});
