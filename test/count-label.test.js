import test from "node:test";
import assert from "node:assert/strict";
import {countLabel} from "../src/count-label.js";
test("count labels agree for zero, singular, plural, signed deltas and irregular nouns",()=>{
  for(const [noun,plural] of [["card","cards"],["VP card","VP cards"],["resource","resources"],["commodity","commodities"],["occupied hex","occupied hexes"],["cargo delivery","cargo deliveries"],["Credit","Credits"],["Guardian","Guardians"]]){
    for(const n of [-2,-1,0,1,2])assert.equal(countLabel(n,noun,plural),n+" "+(Math.abs(n)===1?noun:plural));
  }
  assert.equal(countLabel(1,"Sample card"),"1 Sample card");
  assert.equal(countLabel(0,"Marauder"),"0 Marauders");
});
