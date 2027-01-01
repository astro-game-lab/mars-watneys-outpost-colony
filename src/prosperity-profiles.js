// Prosperity profile contract. Rule values are pinned by map/ruleset revision.
// The server, solo adapter and projections opt in only after qualification.
export const freeze = o => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.values(o).forEach(freeze); Object.freeze(o);
  }
  return o;
};
const base = {geometry:'prosperity', rovers:false, ordinaryDeck:true,
  progress:false, commodities:false, guardians:false, development:false,
  raid:false, landPirate:true, travelPirate:false, fair:true,
  longest:true, largestArmy:true, outposts:4, regionAwards:false,
  samples:false, credits:false, wealth:false, canyons:false, carriers:false,
  invasion:false, freight:false, initialOutpost:false};
const advanced = {ordinaryDeck:false,progress:true,commodities:true,guardians:true,
  development:true,raid:true,largestArmy:false,initialOutpost:true};
const frontier = {rovers:true,travelPirate:true,regionAwards:true};
const survey={samples:true};
const canyon={credits:true,wealth:true,canyons:true};
const carrier={carriers:true};
const invasion={credits:true,invasion:true,guardians:true,landPirate:false,largestArmy:false,initialOutpost:true};
const freight={credits:true,freight:true,landPirate:false,longest:false,initialOutpost:true};
const make = (id,name,goal,family,features,options={}) => ({
  gameType:'prosperity',id,name,goal, family, seats:[3,4,5,6], modes:['variable'],
  rulesetVersion:1,mapRevision:2026,capabilities:{...base,...features},
  region:options.region??'all', source:options.source??family, ...options
});
export const prosperityScenarios=freeze([
  make('field-survey','Field Survey',10,'survey',survey,{mapRevision:2027}),
  make('canyons','Canyons',10,'canyon',canyon),
  make('trade-routes','Trade Routes',12,'carriers',carrier),
  make('marauder-invasion','Occupation',12,'invasion',invasion),
  make('freight','Freight',13,'freight',freight),
  make('marauder-siege','Marauder Siege',13,'invasion',{...invasion,...advanced,raid:false,landPirate:false}),
  make('economic-supremacy','Economic Supremacy',15,'freight',{...freight,...advanced,longest:false,landPirate:false}),
  make('badlands-cargo','Badlands Cargo',17,'freight',{...freight,...frontier,landPirate:false,travelPirate:false},{region:'near',source:'badlands'}),
  make('territorial-trade','Territorial Trade',15,'carriers',{...carrier,...frontier},{region:'all',source:'territories'}),
  make('canyon-defense','Canyon Defense',13,'canyon',{...canyon,...advanced}),
]);
export const prosperitySpec=({gameType,scenarioId}={}) => gameType==='prosperity' ? prosperityScenarios.find(p=>p.id===scenarioId):undefined;
export const prosperity = s => s?.version===5 && !!prosperitySpec(s.config);
export const caps5 = s => prosperity(s) ? prosperitySpec(s.config).capabilities : null;
export const usesGraph = s => prosperity(s);
export const usesRovers5 = s => !!caps5(s)?.rovers;
export const targetFor5=(s,id)=>s.goal+(s.scenario?.survey?.contaminatedHolder===id?1:0);
export const RULES5=freeze({
  survey:{tokenCounts:[11,10,8],extensionCounts:[4,5,5],max:7,
    siteNumbers:[4,5,6,8,9,10],extensionNumbers:[5,9],basinNumbers:[[2,3,11,12],[4,10]],
    rewards:{removePirate:2,takeResource:3,supply:4,road:5,development:7}},
  credits:{buyCost:2,buyLimit:2,bridgeCost:{M:2,P:1},bridgeInventory:3,
    buildBridge:3,buildRoad:1,buildHabitat:1,richPoints:1,poorPoints:-2,raidProtection:5},
  carriers:{supply:22,extension:11,bidResources:['O','F'],originsPerHub:3},
  invasion:{supply:36,extension:12,maxPerHex:3,guardians:6,ordinaryMove:3,boostedMove:5,
    foodCost:1,lossCredits:3,capturePoints:2,combinedCapturePoints:3,
    deck:{capture:4,deployment:14,rapidDeployment:4,betrayal:4}},
  freight:{startingCredits:5,obstacles:3,levels:5,movement:[4,5,6,7,7],
    payout:[1,2,3,4,5],chaseMin:[7,6,5,4,3],fullUpgradeVP:1,
    upgradeCosts:[{P:1,O:1,W:1},{P:1,O:1,W:1},{P:2,O:1,W:1},{P:2,O:1,W:1}],
    foodBoost:2,foodLimit:1,emptyMP:2,roadMP:1,toll:1,obstacleMP:2,
    tokenCount:12,extensionTokenCount:6,
    outbound:{mine:['regolith','ore'],foundry:['panels','components'],assembly:['components','regolith']},
    incoming:{mine:['components'],foundry:['regolith'],assembly:['ore','panels']},
    deck:{guardian:16,roads:3,doubleShift:3,point:3}},
});
