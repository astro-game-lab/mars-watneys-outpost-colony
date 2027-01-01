import assert from 'node:assert/strict';
import {createIsolatedV5,step,project,replay} from '../src/rules/engine.js';
import {prosperityScenarios} from '../src/prosperity-profiles.js';
import {ledgerFor} from '../src/profiles.js';
import {chooseBot} from '../src/bot.js';
import {decision,advance,emptyTurn} from '../src/schedule.js';
import {seeded} from './scenario.js';
let games=0,commands=0;
for(const spec of prosperityScenarios)for(const seats of [3,4,5,6]){
 if(process.argv[2]&&!(spec.id+':'+seats).startsWith(process.argv[2]))continue;
 const cfg={gameType:'prosperity',scenarioId:spec.id,seats,mode:'variable',rulesetVersion:1,mapRevision:spec.mapRevision};
 const bank=ledgerFor(cfg).caps,random=seeded(22+seats),draw=seeded(200+seats);
 let s=createIsolatedV5(cfg,draw),memory=emptyTurn(),previousActive=s.active;
 try{
  while(s.phase!=='finished'&&s.turn<2000&&s.revision<16000){
   const actor=decision(s),view=project(s,actor);assert.equal(decision(project(s,null)),actor);assert(view.actions.length,'No legal actions');assert(view.players.every(p=>p.id===actor||!p.hand&&!p.cards));
   if(previousActive!==s.active){memory=emptyTurn();previousActive=s.active;}
   const a=chooseBot(view,actor,process.env.BOT_LEVEL??'Medium',memory,()=>random(100000)/100000);assert(a,'No bot action');
   try{s=step(s,{version:5,id:'c'+s.revision,revision:s.revision,actor,action:a},draw);}catch(e){console.log('ILLEGAL',a,actor,s.phase,s.revision);throw e;}
   memory=advance(memory,a);
   for(const [k,n] of Object.entries(bank))assert.equal(s.bank[k]+s.players.reduce((sum,p)=>sum+p.hand[k],0),n,'Resource conservation '+k);
   if(s.scenario.survey){const x=s.scenario.survey,ids=[...x.pool,...x.spent,...x.hands.flat()].map(x=>x.id);assert.equal(ids.length+(x.contaminatedHolder!==null?1:0),seats>4?44:30);assert.equal(ids.length,new Set(ids).size);}
   if(s.scenario.freight){const x=s.scenario.freight,ids=[...Object.values(x.pools).flat(),...x.haulers.flatMap(h=>[...h.delivered,...(h.cargo?[h.cargo]:[])])].map(t=>t.id);assert.equal(ids.length,seats>4?54:36);assert.equal(ids.length,new Set(ids).size);}
   if(s.revision%1000===0)console.log('checkpoint',spec.id,seats,s.turn,s.revision,s.players.map(p=>p.points),s.scenario.freight?.haulers.map(h=>h.delivered.length));
  }
  console.log('RESULT',spec.id,seats,s.phase,s.turn,s.revision,project(s,null).players.map(p=>p.points));
  assert.equal(s.phase,'finished');assert.deepEqual(replay(s),s);games++;commands+=s.revision;
 }catch(e){console.error('FAILED',spec.id,seats,s.phase,s.turn,s.revision,e.stack);process.exitCode=1;break;}
}
console.log('PASS',games,commands,'commands');
