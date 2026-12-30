import assert from "node:assert/strict";
import {create,createIsolatedV4,project,legal} from "../src/rules/engine.js";
import {geometry,frontier,installSpatial} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {boardFor,costs} from "../src/rules/world.js";
import {inspectableHabitat} from "../src/rules/actions.js";
import {v4Scenarios} from "../src/v4-profiles.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
export const v4=(id,seats=3)=> {
 const p=v4Scenarios.find(x=>x.id===id);
 return createIsolatedV4({gameType:p.gameType,scenarioId:id,seats,mode:"variable",rulesetVersion:1,mapRevision:p.mapRevision},seeded(41));
};
export const graphs=s=>frontier(s)?geometry(s):(()=>{const b=boardFor(s.config.seats);return{vertices:Object.fromEntries(b.graph.vertices),edges:Object.fromEntries(b.edges.map(e=>[e.id,e])),incident:Object.fromEntries(Object.entries(b.incident).map(([v,es])=>[v,es.map(e=>e.id)]))}})();
export function habitatFixture(s){
 s.phase="action";s.active=0;s.buildings={};s.roads={};
 if(s.rovers)s.rovers={};
 const g=graphs(s);
 outer:for(const e of Object.values(g.edges)){
   const [a,b]=e.ends;
   if(frontier(s)&&!e.tiles.some(k=>s.tiles.find(t=>t.id===k)?.resource!=="open"&&s.tiles.find(t=>t.id===k)?.resource!=="unknown"))continue;
   s.buildings={[a]:{owner:0,kind:"base"}};
   s.roads={[e.id]:0};
   for(const f of g.incident[b].filter(x=>x!==e.id)){
     const c=g.edges[f].ends.find(x=>x!==b);
     if(frontier(s)&&!g.edges[f].tiles.some(k=>{const t=s.tiles.find(t=>t.id===k);return t&&t.resource!=="open"&&t.resource!=="unknown"}))continue;
     s.roads={[e.id]:0,[f]:0};
     if(inspectableHabitat(s,0,c)){
       assert(!inspectableHabitat(s,0,b));return {state:s,invalid:b,valid:c};
     }
   }
 }
 throw Error("No two-edge Habitat fixture");
}
export function projectedFixture(s,funded=false){
 const {state,invalid,valid}=habitatFixture(s);
 for(const k of Object.keys(state.players[0].hand))state.players[0].hand[k]=funded?(costs.habitat[k]??0):0;
 const view=project(state,0);
 assert.equal(view.actions.some(a=>a.type==="habitat"&&a.vertex===valid),funded);
 assert(!view.actions.some(a=>a.type==="habitat"&&a.vertex===invalid));
 return {view,actor:0,valid,invalid,state};
}
export const ordinary=()=>[
 create({seats:3,mode:"variable"},seeded(41)),
 create({gameType:"ascendancy",seats:3,mode:"variable",rulesetVersion:1},seeded(41)),
 create({gameType:"frontier",scenarioId:"beyond-the-outpost",seats:3,mode:"variable",mapRevision:2025},seeded(41))
];
