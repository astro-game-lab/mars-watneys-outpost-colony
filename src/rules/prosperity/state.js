import {resolveProfile,ledgerFor,rulesFor} from '../../profiles.js';
import {boardFor,assignments,record,shuffle,requireRule} from '../world.js';
import {initializeProgress} from '../progress.js';
import {initializeDevelopment} from '../development.js';
import {prosperityMap} from '../../prosperity-maps.js';
import {RULES5} from '../../prosperity-profiles.js';
import {newPhaseFlow} from './phases.js';
const allowed=new Set(['gameType','scenarioId','seats','mode','fair','profileId','rulesetVersion','mapRevision','version','assignment']);
const deckFor=(map,extra={})=>Object.entries({...map,...extra}).flatMap(([k,n])=>Array(n).fill(k));
export function createV5State(input,source){
 const p=resolveProfile(input);
 requireRule(rulesFor(input).version===5&&input.rulesetVersion===1&&input.mapRevision===p.mapRevision&&Object.keys(input).every(k=>allowed.has(k)),'Unpinned v5 rules');
 const {gameType,scenarioId,seats,mode,profileId,rulesetVersion,mapRevision,capabilities:caps}=p;
 const config={gameType,scenarioId,seats,mode,profileId,rulesetVersion,mapRevision,fair:input.fair??true},base=boardFor(seats),large=seats>4;
 let assignment=input.assignment;
 if(large&&assignment===undefined)assignment=assignments({seats,mode:'variable'},null,record(source,[]));
 if(assignment!==undefined){const colors=assignment?.colors;requireRule(assignment?.version===1&&Array.isArray(colors)&&colors.length===seats&&new Set(colors).size===seats&&colors.every(i=>Number.isInteger(i)&&i>=0&&i<base.colors.length)&&assignment.pairs===undefined,'Invalid v5 seat assignment');config.assignment={version:1,colors:[...colors]};}
 const initial=[],draw=record(source,initial),layout=draw(2**32),m=prosperityMap(config,layout),ledger=ledgerFor(config);
 const players=Array.from({length:seats},(_,id)=>({id,hand:Object.fromEntries(ledger.keys.map(k=>[k,0])),cards:[],played:[],points:0,losses:0}));
 let deck=caps.ordinaryDeck?base.deck:[];
 if(caps.invasion&&!caps.progress)deck=deckFor(RULES5.invasion.deck,large?{capture:6,deployment:20,rapidDeployment:6,betrayal:6}:{});
 if(caps.freight&&!caps.progress)deck=deckFor(RULES5.freight.deck,large?{guardian:24,roads:4,doubleShift:4,point:5}:{});
 const s={version:5,config,initial,revision:0,log:[],players,layout,tiles:structuredClone(m.assignment),stations:structuredClone(m.stations),
  bank:{...ledger.caps},buildings:{},roads:{},rovers:{},fresh:[],moved:false,active:0,phase:'start',contenders:players.map(p=>p.id),rolls:{},
  dice:null,lastRoll:null,lastTrade:null,lastAward:null,turn:0,...(large?{primary:null,role:null,cycle:0}:{}),route:null,army:null,winner:null,used:false,offer:null,owed:{},
  goal:p.goal,deck:shuffle(deck,draw),pirate:caps.landPirate&&!caps.raid?m.starts.land:null,travel:null,starts:{...m.starts},stationBag:[],
  prosperityFlow:newPhaseFlow(),scenario:{},territories:Array.from({length:seats},()=>({home:[],bonus:[]})),bonusValue:caps.regionAwards?2:0};
 if(caps.samples){
   const tokens=[...RULES5.survey.tokenCounts].flatMap((n,i)=>Array.from({length:n+(large?RULES5.survey.extensionCounts[i]:0)},(_,j)=>({id:'sample-'+(i+1)+'-'+j,value:i+1})));
   tokens.push({id:'contaminated',value:0});
   s.scenario.survey={pool:shuffle(tokens,draw),spent:[],hands:Array.from({length:seats},()=>[]),contaminatedHolder:null,replacedTurn:Array(seats).fill(null)};
 }
 if(caps.credits)s.scenario.credits={balances:Array(seats).fill(caps.freight?RULES5.freight.startingCredits:0),purchases:Array(seats).fill(0)};
 if(caps.canyons)s.scenario.canyons={bridges:{}};
 if(caps.carriers)s.scenario.carriers={pieces:[],collected:false,round:null,supply:RULES5.carriers.supply+(large?RULES5.carriers.extension:0)};
 if(caps.invasion){
   s.scenario.invasion={occupation:Object.fromEntries(m.public.occupationSites.filter(id=>[2,12].includes(s.tiles.find(t=>t.id===id).number)).map(id=>[id,1])),
   guardians:{},captured:Array(seats).fill(0),deckDiscard:[],moved:[]};
 }
 if(caps.freight){
  const f=RULES5.freight,pools=Object.fromEntries(Object.entries(f.outbound).map(([type,cargo])=>{
    const stock=cargo.flatMap(k=>Array.from({length:(f.tokenCount+(large?f.extensionTokenCount:0))/2},(_,i)=>({id:type+'-'+k+'-'+i,cargo:k})));
    return [type,shuffle(stock,draw)];
  }));
  s.scenario.freight={haulers:players.map(p=>({owner:p.id,position:null,level:1,movement:0,cargo:null,delivered:[],extraMove:false,foodUsed:false,attempted:[]})),pools,obstacles:m.obstacles.map((edge,i)=>({id:i,edge}))};
 }
 if(caps.progress){s.units={};initializeDevelopment(s);initializeProgress(s,draw);}
 return s;
}
