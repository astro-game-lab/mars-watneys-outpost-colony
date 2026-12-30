import {resolveProfile,ledgerFor,rulesFor} from "../profiles.js";
import {boardFor,assignments,record,shuffle,requireRule} from "./world.js";
import {initializeProgress} from "./progress.js";
import {initializeDevelopment} from "./development.js";
import {newContinuation} from "./continuation.js";
import {terrainView} from "./topology.js";
import {expeditionSetup} from "./frontier.js";
import {researchSetup} from "./research.js";
import {initializePods} from "./v4-pods.js";
import {initializeNumbers} from "./v4-numbers.js";
import {initializePipeline} from "./v4-pipeline.js";
import {initializeEncounters} from "./v4-encounters.js";
import {initializeOutbreak} from "./v4-outbreak.js";

// Isolated constructor until all v4 capabilities are qualified. A map is
// supplied by trusted internal code, never as part of a game request.
const allowed=new Set(["gameType","scenarioId","seats","mode","fair","profileId",
 "rulesetVersion","mapRevision","version","assignment"]);
export function createV4State(input,source,prepare){
  const p=resolveProfile(input);
  requireRule(rulesFor(input).version===4&&input.rulesetVersion===1&&
    input.mapRevision===p.mapRevision&&Object.keys(input).every(k=>allowed.has(k))&&
    typeof prepare==="function","Unpinned v4 rules");
  const {gameType,scenarioId,seats,mode,profileId,rulesetVersion,mapRevision,capabilities}=p;
  const config={gameType,scenarioId,seats,mode,profileId,rulesetVersion,mapRevision,fair:input.fair??true};
  const base=boardFor(seats);
  let assignment=input.assignment;
  if(seats>4&&assignment===undefined)assignment=assignments({seats,mode:"variable"},null,record(source,[]));
  if(assignment!==undefined){
    const colors=assignment?.colors;
    requireRule(assignment?.version===1&&Array.isArray(colors)&&colors.length===seats&&
      new Set(colors).size===seats&&colors.every(i=>Number.isInteger(i)&&i>=0&&i<base.colors.length)&&
      assignment.pairs===undefined,"Invalid v4 seat assignment");
    config.assignment={version:1,colors:[...colors]};
  }
  const initial=[],draw=record(source,initial), layout=draw(2**32);
  const {graph,assignment:terrain,pendingStations,concealed,reserveNumbers}=prepare(config,layout);
  const tiles=terrain.map(({id,resource,number})=>({id,resource,number}));
  terrainView({tiles},graph);
  const stations=graph.markers.filter(m=>m.type==="station").map(m=>({edge:m.at,resource:m.resource??"any"}));
  const markers=Object.fromEntries(graph.markers.filter(m=>["land-threat","travel-threat"].includes(m.type)).map(m=>[m.type,m.at]));
  const {keys,caps}=ledgerFor(config);
  const players=Array.from({length:seats},(_,id)=>({id,hand:Object.fromEntries(keys.map(k=>[k,0])),
    cards:[],played:[],points:0,losses:0}));
  const s={version:4,config,initial,revision:0,log:[],players,layout,tiles,stations,
    bank:{...caps},buildings:{},roads:{},rovers:{},fresh:[],moved:false,
    active:0,phase:"start",contenders:players.map(p=>p.id),rolls:{},
    dice:null,lastRoll:null,lastTrade:null,lastAward:null,turn:0,
    ...(seats>4?{primary:null,role:null,cycle:0}:{}),
    route:null,army:null,winner:null,used:false,offer:null,owed:{},goal:p.goal,
    deck:capabilities.ordinaryDeck?shuffle(base.deck,draw):[],
    pirate:capabilities.landPirate&&!capabilities.raid?markers["land-threat"]??null:null,
    travel:capabilities.travelPirate&&!capabilities.raid?markers["travel-threat"]??null:null,
    starts:{land:capabilities.landPirate?markers["land-threat"]??null:null,
      travel:capabilities.travelPirate?markers["travel-threat"]??null:null},
    stationBag:pendingStations?shuffle([...keys.slice(0,5),...(seats>4?["O"]:[]),
      ...pendingStations.rates.filter(r=>r===3).map(()=>"any")],draw):[],
    effects:newContinuation(),scenario:{},
    ...(concealed?{fog:{terrain:shuffle(concealed.terrain,draw),numbers:shuffle(concealed.numbers,draw)}}:{}),
    territories:Array.from({length:seats},()=>({home:[],bonus:[]})),
    bonusValue:["uncharted-lands","salvage-fields"].includes(scenarioId)?1:capabilities.regionAwards?2:0,
  };
  if(capabilities.expedition)Object.assign(s,expeditionSetup(graph,[],seats,true));
  if(capabilities.researchSites){const {placements,...research}=researchSetup(p,graph,0);s.research=research;}
  if(capabilities.pods)initializePods(s,graph,draw);
  if(capabilities.numberTransfer)initializeNumbers(s,graph,reserveNumbers,draw);
  if(capabilities.pipeline)initializePipeline(s,graph);
  if(capabilities.encounters)initializeEncounters(s,graph,draw);
  if(capabilities.outbreak)initializeOutbreak(s,graph);
  if(capabilities.progress){
    s.units={};
    initializeDevelopment(s);
    initializeProgress(s,draw);
  }
  return s;
}
