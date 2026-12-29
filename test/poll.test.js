import test from "node:test";
import assert from "node:assert/strict";
import {pollDelay,botDelay} from "../src/schedule.js";
test("Only Frontier foreground poll timing changes",()=>{
 for(const gameType of [undefined,"base","frontier"]){
   const c={gameType};
   assert.equal(pollDelay(c,"action"),gameType==="frontier"?2100:1800);
   assert.equal(pollDelay(c,"trade"),gameType==="frontier"?1300:1100);
   assert.equal(pollDelay(c,"action",true),4000);
 }
 assert.equal(botDelay("action"),1000);
 assert.equal(botDelay("trade"),700);
});
