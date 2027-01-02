// Solo adapter qualification, real profile activation and private seat boundary.
// Each complete game is replayed through the same public adapter with seeded
// random decisions, then every returned frame is compared byte for byte by hash.
// No access to or mutation of the adapter's private authoritative state.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {solo} from '../src/solo.js';
import {installV6} from '../src/profiles.js';
import {installSpatial} from '../src/rules/frontier.js';
import {spatial} from '../src/spatial.js';
import {discoveryScenarios} from '../src/discovery-profiles.js';
import {chooseBot} from '../src/bot.js';
import {decision,advance,emptyTurn} from '../src/schedule.js';
import {seeded} from './scenario.js';
import {colors} from '../src/art.js';
installSpatial(spatial);installV6();
const oldRandom=Math.random;
let count=0,commands=0,failed=0,index=0;
function run(config,level,seed,randomSeed){
 const random=seeded(randomSeed);Math.random=()=>random(0x1000000)/0x1000000;
 const game=solo({profile:{name:'Tester',color:colors[0],level},config},seeded(seed));
 let view=game.view(),memory=emptyTurn(),previous=view.active;
 const digest=createHash('sha256'),actions={};
 assert.throws(()=>game.view(1),/Private seat/);
 assert.throws(()=>game.submit({actor:1}),/Private seat/);
 function observe(){
  assert.equal(view.version,6);
  for(const k of ['initial','log','layout','effects','scenario','draws','progressStock','progressFlow'])assert.ok(!(k in view),k);
  assert.ok(!view.discovery.privateFog&&!view.discovery.mintNumbers);
  for(const p of view.players.slice(1)){assert.ok(!p.hand&&!p.cards);}
  for(const [id,p] of (view.progress??[]).entries())if(id!==0)assert.ok(!p.hand);
  const spectator=game.view(null);assert.equal(spectator.actions.length,0);
  assert.ok(spectator.players.every(p=>!p.hand&&!p.cards));
  assert.ok(!spectator.discovery.privateFog&&!spectator.discovery.mintNumbers);
  if(view.survey)assert.ok(!spectator.survey.mySamples);
  assert.equal(spectator.revision,view.revision);
  digest.update(JSON.stringify(view));digest.update(JSON.stringify(spectator));
 }
 observe();
 while(view.phase!=='finished'&&view.revision<16000&&view.turn<1200){
  if(previous!==view.active){memory=emptyTurn();previous=view.active;}
  if(decision(view)===0){
   const action=chooseBot(view,0,level,memory);
   assert.ok(action,JSON.stringify({phase:view.phase,revision:view.revision,actions:view.actions}));
   actions[action.type]=(actions[action.type]??0)+1;
   view=game.submit({id:'player-'+view.revision,version:6,revision:view.revision,actor:0,action});
   memory=advance(memory,action);
  }else{
   const result=game.tick();
   assert.equal(typeof result.report,'string',JSON.stringify({phase:view.phase,revision:view.revision,actor:result.actor}));
   assert.deepEqual(Object.keys(result).sort(),['actor','report','view']);
   assert.notEqual(result.actor,0);view=result.view;
   actions[result.report]=(actions[result.report]??0)+1;
   memory=emptyTurn();
  }
  observe();
 }
 assert.equal(view.phase,'finished',JSON.stringify({config,level,seed,turn:view.turn,revision:view.revision,points:view.players.map(p=>p.points),actions}));
 return {revision:view.revision,winner:view.winner,turn:view.turn,points:view.players.map(p=>p.points),actions,digest:digest.digest('hex')};
}
try{
 for(const spec of discoveryScenarios)for(const seats of [3,4,5,6]){
  const i=index++,key=spec.id+':'+seats;
  if(process.argv[2]&&!key.startsWith(process.argv[2]))continue;
  const level=['Easy','Medium','Hard'][i%3],config={gameType:'discovery',scenarioId:spec.id,seats,mode:'variable',rulesetVersion:1,mapRevision:spec.mapRevision},seed=400+seats,randomSeed=900+i;
  try{
   const result=run(config,level,seed,randomSeed),replayed=run(config,level,seed,randomSeed);
   assert.deepEqual(replayed,result,'Exact public solo-adapter replay');
   count++;commands+=result.revision;
   console.log('RESULT',key,level,JSON.stringify(result));
  }catch(error){console.error('FAIL',key,level,error.stack);failed++;process.exitCode=1;}
 }
}finally{Math.random=oldRandom;}
console.log('TOTAL',count,'complete adapter games',commands,'commands plus exact deterministic public replay, failures',failed);
