// New capabilities are isolated behind the shared command envelope and profile pin.
import {resolveProfile,rulesFor,ledgerFor} from '../../profiles.js';
import {RULES6,caps6} from '../../discovery-profiles.js';
import {RULES5} from '../../prosperity-profiles.js';
import {discoveryMap} from '../../discovery-maps.js';
import {boardFor,assignments,record,shuffle,requireRule} from '../world.js';
import {initializeDevelopment} from '../development.js';
import {initializeProgress} from '../progress.js';
import {newPhaseFlow} from '../prosperity/phases.js';
const allowed=new Set(['gameType','scenarioId','seats','mode','fair','profileId','rulesetVersion','mapRevision','version','assignment']);
export function createDiscoveryState(input,source){
 const p=resolveProfile(input);
 requireRule(rulesFor(input).version===6&&input.rulesetVersion===1&&input.mapRevision===p.mapRevision&&Object.keys(input).every(k=>allowed.has(k)),'Unpinned Discovery rules');
 const {gameType,scenarioId,seats,mode,profileId,rulesetVersion,mapRevision,capabilities:caps}=p,large=seats>4;
 const config={gameType,scenarioId,seats,mode,profileId,rulesetVersion,mapRevision,fair:input.fair??true};
 let assignment=input.assignment;
 if(large&&assignment===undefined)assignment=assignments({seats,mode:'variable'},null,record(source,[]));
 if(assignment!==undefined){const colors=assignment?.colors;requireRule(assignment?.version===1&&Array.isArray(colors)&&colors.length===seats&&new Set(colors).size===seats&&colors.every(i=>Number.isInteger(i)&&i>=0&&i<boardFor(seats).colors.length)&&assignment.pairs===undefined,'Invalid Discovery seat assignment');config.assignment={version:1,colors:[...colors]};}
 const initial=[],draw=record(source,initial),layout=draw(2**32),m=discoveryMap(config,layout),ledger=ledgerFor(config);
 const players=Array.from({length:seats},(_,id)=>({id,hand:Object.fromEntries(ledger.keys.map(k=>[k,0])),cards:[],played:[],points:0,losses:0}));
 const shuffled=Object.fromEntries(Object.entries(m.concealed).map(([region,pool])=>{
   const faces=[...pool.faces];if(pool.omit)for(let n=0;n<pool.omit.count;n++){const candidates=faces.map((f,i)=>f.resource===pool.omit.resource?i:-1).filter(i=>i>=0);requireRule(candidates.length>0,"Invalid concealed omission");faces.splice(candidates[draw(candidates.length)],1);}
   return [region,{faces:shuffle(faces,draw),numbers:shuffle(pool.numbers??[],draw)}];
 }));
 const missions=Object.fromEntries(Object.entries(RULES6.missions).filter(([k])=>caps[k]).map(([k,v])=>[k,{steps:v.steps,milestones:[...v.milestones],positions:Array(seats).fill(0),leader:null,arrivals:Array(seats).fill(null)}]));
 const s={version:6,config,initial,revision:0,log:[],players,layout,tiles:m.assignment.map(({id,resource,number})=>({id,resource,number:number??null})),stations:[],bank:{...ledger.caps},buildings:{},roads:{},rovers:{},active:0,phase:'start',contenders:players.map(p=>p.id),rolls:{},dice:null,lastRoll:null,lastTrade:null,lastAward:null,turn:0,...(large?{primary:null,role:null,cycle:0}:{}),route:null,army:null,winner:null,used:false,offer:null,owed:{},goal:p.goal,deck:[],pirate:null,travel:null,bonusValue:0,territories:players.map(()=>({home:[],bonus:[]})),scenario:{},prosperityFlow:newPhaseFlow(),
 discovery:{serial:0,rovers:{},depots:{},sites:{},credits:Array(seats).fill(RULES6.credits.start),purchases:Array(seats).fill(0),licenseUses:Array(seats).fill(0),benefits:players.map(()=>({drive:0,intelligence:[],exchange:0})),pirate:caps.pirate?{owner:null,hex:null}:null,missions,meteoriteSupply:caps.recovery?RULES6.meteorites[large?1:0]:0,prototypeSupply:caps.innovation?RULES6.prototypes[large?1:0]:0,privateFog:shuffled,mintNumbers:shuffle(large?[2,3,5,6,8,11,9,10]:[2,3,5,6,8,11],draw),setup:{round:0,order:[],roads:Array(seats).fill(null),depots:Array(seats).fill(null)},movement:null,bonusRovers:[],pendingReveal:null,lastReveal:null,lastCaptures:[],lastSearch:null,lastChase:null,lastDelivery:null,lastFound:null}};
 if(caps.samples){const tokens=RULES5.survey.tokenCounts.flatMap((n,i)=>Array.from({length:n+(large?RULES5.survey.extensionCounts[i]:0)},(_,j)=>({id:'sample-'+(i+1)+'-'+j,value:i+1})));tokens.push({id:'contaminated',value:0});s.scenario.survey={pool:shuffle(tokens,draw),spent:[],hands:players.map(()=>[]),contaminatedHolder:null,replacedTurn:Array(seats).fill(null)};}
 if(caps.progress){s.units={};initializeDevelopment(s);initializeProgress(s,draw);}
 return s;
}
