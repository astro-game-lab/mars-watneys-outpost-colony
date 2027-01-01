import {create,createIsolatedV4,createIsolatedV5,project} from "../src/rules/engine.js";
import {geometry,customGraph} from "../src/rules/frontier.js";
import {boardFor} from "../src/rules/world.js";
import {seeded} from "./scenario.js";

// Controlled engine projections, no fabricated legal actions. Set up the
// target state directly so the renderer tests don't wait for a rare roll.
const configurations={
  base:[create,{}],
  ascendancy:[create,{gameType:"ascendancy",rulesetVersion:1}],
  survey:[createIsolatedV5,{gameType:"prosperity",scenarioId:"field-survey",mapRevision:2027,rulesetVersion:1}],
  projects:[create,{gameType:"frontier",scenarioId:"great-projects",mapRevision:2025}],
  frontier:[create,{gameType:"frontier",scenarioId:"beyond-the-outpost"}],
  science:[create,{gameType:"frontier",scenarioId:"science-exchange",mapRevision:2025}],
  dominion:[createIsolatedV4,{gameType:"dominion",scenarioId:"beyond-the-outpost",mapRevision:2025,rulesetVersion:1}],
  deep:[createIsolatedV4,{gameType:"dominion",scenarioId:"deep-frontier",mapRevision:2021,rulesetVersion:1}],
  territorial:[createIsolatedV5,{gameType:"prosperity",scenarioId:"territorial-trade",mapRevision:2026,rulesetVersion:1}],
  fleet:[create,{gameType:"frontier",scenarioId:"pirate-territory",mapRevision:2025,mode:"fixed"}],
};
export function pirateFixture(kind,{fair=false}={}){
  const [make,cfg]=configurations[kind];
  const s=make({seats:3,mode:"variable",fair,...cfg},seeded(47));
  s.phase="pirate";s.turn=4;s.active=0;s.resume="action";
  if(s.raid){s.raid.arrivals=1;if(s.starts){s.pirate=s.starts.land;s.travel=s.starts.travel;}}
  const g=customGraph(s)?geometry(s):boardFor(s.config.seats).graph;
  for(const p of s.players.slice(1)){p.hand.P=1;s.bank.P--;}
  if(s.fleet)return {view:project(s,0),actor:0};
  const tiles=g.tiles,land=tiles.find(t=>t.id!==s.pirate&&s.tiles.some(x=>x.id===t.id&&x.number));
  const open=tiles.filter(t=>s.tiles.some(x=>x.id===t.id&&x.resource==="open"));
  s.buildings={[land.corners[0]]:{owner:2,kind:"habitat"}};
  if(open.length>1){
    s.travel=open[1].id;
    s.rovers={[open[0].sides[0]]:1};
  }
  if(s.research){s.research.sites[0].linked=[0];s.research.data[1]=1;}
  if(fair)s.players[2].losses=1;
  return {view:project(s,0),actor:0};
}
