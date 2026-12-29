import test from "node:test";
import assert from "node:assert/strict";
import {newDecisions, enqueue, choiceView, answer} from "../src/rules/decisions.js";

test("ordered decisions survive restart and disclose only the current actor's options",()=>{
  const config={gameType:"ascendancy",seats:5,mode:"fixed"};
  const start=newDecisions(config);
  const request={actor:4,kind:"card",targets:["one","two"]};
  const later={actor:0,kind:"vertex",targets:["v3"]};
  assert.throws(()=>newDecisions({...config,gameType:"base"}));
  assert.throws(()=>enqueue(start,"unknown",[request]));
  for (const bad of [{actor:5},{kind:"invalid"},{targets:[]},{targets:["one","one"]}])
    assert.throws(()=>enqueue(start,"action",[{...request,...bad}]));
  const s=JSON.parse(JSON.stringify(enqueue(start,"production",[request,later])));
  const own=choiceView(s,4);
  assert.deepEqual(choiceView(s,0),{actor:4});
  assert.deepEqual(choiceView(s,null),{actor:4});
  own.targets.push("forged");
  const action={type:"choose",choiceId:own.id,target:"one"};
  const before=JSON.stringify(s);
  for (const bad of [{target:"forged"},{type:"end"},{choiceId:"old"},{extra:true}])
    assert.throws(()=>answer(s,4,{...action,...bad},own.targets));
  assert.throws(()=>answer(s,0,action,own.targets));
  assert.throws(()=>answer(s,4,action,["two"]));
  assert.equal(JSON.stringify(s),before);
  const result=answer(s,4,action,["one"]);
  assert.equal(result.resume,null);
  assert.throws(()=>answer(result.state,4,action,own.targets));
  const last=choiceView(result.state,0);
  const done=answer(result.state,0,{...action,choiceId:last.id,target:"v3"},last.targets);
  assert.equal(done.resume,"production");
  assert.equal(choiceView(done.state,0),null);
  assert.notEqual(choiceView(enqueue(done.state,"action",[request]),4).id,own.id);
});
