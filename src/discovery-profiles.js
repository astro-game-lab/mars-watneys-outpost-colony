// Version 6 mobile expedition rules. These capabilities are NOT Frontier route links.
import {freeze} from './prosperity-profiles.js';
const common={geometry:'discovery',expedition:true,depots:true,colonists:true,credits:true,
  rovers:false,ordinaryDeck:false,progress:false,commodities:false,guardians:false,development:false,raid:false,
  landPirate:false,travelPirate:false,pirate:false,liberation:false,recovery:false,innovation:false,samples:false,
  longest:false,largestArmy:false,fair:true,paired:true,outposts:0};
const scenario=(id,name,goal,features={})=>({gameType:'discovery',id,name,goal,seats:[3,4,5,6],modes:['variable'],rulesetVersion:1,mapRevision:2027,capabilities:{...common,...features}});
const pirate={pirate:true,travelPirate:true,crews:true};
const complete={...pirate,liberation:true,recovery:true,innovation:true};
export const discoveryScenarios=freeze([
 scenario('new-horizons','New Horizons',8),
 scenario('pirate-outposts','Pirate Outposts',12,{...pirate,liberation:true}),
 scenario('meteorite-recovery','Meteorite Recovery',15,{...pirate,liberation:true,recovery:true}),
 scenario('research-partnerships','Research Partnerships',15,{...pirate,recovery:true,innovation:true}),
 scenario('grand-discovery','Grand Discovery',17,complete),
 scenario('martian-renaissance','Martian Renaissance',22,{...complete,progress:true,commodities:true,guardians:true,development:true,raid:true,outposts:4}),
 scenario('survey-expedition','Survey Expedition',8,{samples:true}),
]);
export const discoverySpec=({gameType,scenarioId}={})=>gameType==='discovery'?discoveryScenarios.find(p=>p.id===scenarioId):undefined;
export const discovery=s=>s?.version===6&&!!discoverySpec(s.config);
export const caps6=s=>discovery(s)?discoverySpec(s.config).capabilities:null;
export const RULES6=freeze({
 stock:{road:15,habitat:5,depot:4,rover:3,colonist:2,crew:9,pirate:1},
 cost:{depot:{F:2,W:2},rover:{P:1,O:1},colonist:{M:1,P:1,O:1,F:1},crew:{O:1,W:1}},
 movement:{base:4,oxygen:2,edgeCapacity:2,cargoCapacity:2},
 credits:{start:2,noYield:1,reveal:2,rate:3,buy:2,buyLimit:2,tribute:1},
 missions:{liberation:{steps:7,milestones:[0,1,1,2,2,2,3,3]},recovery:{steps:7,milestones:[0,1,1,2,2,2,3,3]},innovation:{steps:6,milestones:[0,1,1,2,2,3,3]}},
 meteorites:[6,8],prototypes:[24,36],
});
export const targetFor6=(s,id)=>s.goal+(s.scenario?.survey?.contaminatedHolder===id?1:0);
