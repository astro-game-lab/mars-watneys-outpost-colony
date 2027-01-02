// Exact 1.6.0 stable profiles and deterministic command/projection fingerprints.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {create,step,project,replay} from '../src/rules/engine.js';
import {scenarios,v4Scenarios,prosperityScenarios,options,resolveProfile,installV4,installV5} from '../src/profiles.js';
import {installSpatial} from '../src/rules/frontier.js';
import {spatial} from '../src/spatial.js';
import {createHash} from 'node:crypto';
import {seeded} from './scenario.js';
import {decision} from '../src/schedule.js';
installSpatial(spatial);installV4();installV5();const configs=[];
for(const gameType of ['base','ascendancy'])for(const seats of [3,4,5,6])for(const mode of options(gameType,seats))configs.push({gameType,seats,mode,...(gameType==='ascendancy'?{rulesetVersion:1}:{})});
for(const spec of [...scenarios.map(x=>({...x,gameType:'frontier',mapRevision:2025})),...v4Scenarios,...prosperityScenarios])for(const seats of [3,4,5,6].filter(n=>!spec.maxSeats||n<=spec.maxSeats))for(const mode of options(spec.gameType,seats,spec.id))configs.push({gameType:spec.gameType,scenarioId:spec.id,seats,mode,mapRevision:spec.mapRevision,rulesetVersion:1});
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');let output=[];
for(const config of configs){let draw=seeded(1600),s=create(config,draw);let open=hash(s),count=0;while(s.phase!=='finished'&&count++<30){const actor=decision(s),v=project(s,actor);let action=v.actions.find(a=>!['offer','batch','counter','discard','progressBundle'].includes(a.type));if(!action)break;s=step(s,{version:s.version,id:'baseline-'+s.revision,actor,revision:s.revision,action},draw);} assert.equal(hash(replay(s)),hash(s),JSON.stringify(config));output.push({profile:resolveProfile(config).profileId,initial:open,state:hash(s),public:hash(project(s,null)),seat:hash(project(s,0)),commands:s.revision});}
assert.deepEqual(output,JSON.parse(readFileSync(new URL('./discovery-legacy-fingerprints.json',import.meta.url),'utf8')));console.log(output.length,'stable configurations and',output.reduce((n,x)=>n+x.commands,0),'exact replay/projected fingerprints unchanged');
