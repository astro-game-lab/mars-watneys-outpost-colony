import {caps6} from "./discovery-profiles.js";
import {caps5} from "./prosperity-profiles.js";
// Named composition, not a client-defined mix of feature flags. Keep the
// existing scenario registry and wire versions unchanged. These profiles are
// intentionally unavailable to ordinary setup until qualification.
const freeze = o => {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    for (const value of Object.values(o)) freeze(value);
    Object.freeze(o);
  }
  return o;
};

const legacy = [
 ["beyond-the-outpost","Beyond the Outpost",16,1,"main",["fixed","variable"],["variable"],2,{regionAwards:true}],
 ["across-the-barrens","Across the Barrens",16,4,"near",["fixed","variable"],["fixed"],2,{regionAwards:true}],
 ["uncharted-lands","Uncharted Lands",14,9,"home",["variable"],["variable"],2,{regionAwards:true,pointStations:true}],
 ["lost-expedition","Lost Expedition",15,5,"main",["fixed","variable"],["fixed"],2,{expedition:true}],
 ["science-exchange","Science Exchange",16,6,"large",["fixed","variable"],["fixed"],3,{researchSites:true,longest:false,travelRequiresLink:true}],
];

const additions = [
 ["salvage-fields","Salvage Fields",[17,16],["salvage-34","salvage-34"],[56,56],2,{pods:true,discover:true,regionAwards:true}],
 ["deep-frontier","Deep Frontier",[14,14],["deep-3","deep-4"],[49,63],3,{pods:true,securePods:true,discover:true,travelPirate:false}],
 ["dwindling-reserves","Dwindling Reserves",[20,20],["dwindling-3","dwindling-4"],[49,63],2,{numberTransfer:true,outposts:8}],
 ["water-lifeline","Water Lifeline",[21,18],["water-34","water-34"],[49,49],3,{pipeline:true,travelPirate:false,coastalStart:"required-rover"}],
 ["forbidden-zone","Forbidden Zone",[21,18],["forbidden-34","forbidden-34"],[56,56],3,{encounters:true,travelPirate:false,coastalStart:"required"}],
];
const core={geometry:"frontier",rovers:true,ordinaryDeck:false,progress:true,commodities:true,
 guardians:true,development:true,raid:true,landPirate:true,travelPirate:true,
 fair:true,longest:true,largestArmy:false,outposts:4};
const v4=[];
for (const [id,name,goal,index,region,small,large,rounds,features] of legacy)
 v4.push({gameType:"dominion",id,name,goal:[goal,goal],maxSeats:6,small,large,region,
   rounds,legacyIndex:index,mapRevision:2025,capabilities:{...core,...features}});
for (const [id,name,goal,sources,sizes,rounds,features] of additions)
 v4.push({gameType:"dominion",id,name,goal,maxSeats:4,small:["variable"],large:[],
   region:"home",rounds,sources,sizes,mapRevision:2021,capabilities:{...core,...features}});
v4.push({gameType:"frontier",id:"sentinel-outbreak",name:"Sentinel Outbreak",goal:[13,13],
 maxSeats:4,small:["variable"],large:[],region:"home",rounds:2,sources:["outbreak-3","outbreak-4"],
 sizes:[56,56],mapRevision:2021,capabilities:{geometry:"frontier",rovers:true,ordinaryDeck:true,
 progress:false,commodities:false,guardians:false,development:false,raid:false,landPirate:false,
 travelPirate:false,fair:true,longest:true,largestArmy:false,outposts:4,outbreak:true}});
export const v4Scenarios=freeze(v4);
export const v4Spec=({gameType,scenarioId}={})=>v4Scenarios.find(p=>p.gameType===gameType&&p.id===scenarioId);
export const dominionScenarios=freeze(v4Scenarios.filter(p=>p.gameType==="dominion"));

// Engine milestones only; the public setup remains separately gated.
const playable=new Set(["beyond-the-outpost","across-the-barrens","uncharted-lands","lost-expedition","science-exchange","salvage-fields","deep-frontier","dwindling-reserves","water-lifeline","forbidden-zone"]);
export const v4Playable=s=>s?.version===4&&(s.config?.gameType==="dominion"&&playable.has(s.config.scenarioId)||s.config?.gameType==="frontier"&&s.config.scenarioId==="sentinel-outbreak");
export const usesProgress=s=>s?.version===3||s?.version===4&&!!v4Spec(s.config)?.capabilities.progress||!!caps5(s)?.progress||!!caps6(s)?.progress;
