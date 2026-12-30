// A production number has one stable identity, either in the hidden reserve
// or on exactly one tile. Depletion mutates tile state, not topology.
import {shuffle,types,requireRule} from "./world.js";
import {queueEffects,currentEffect} from "./continuation.js";
import {geometry} from "./frontier.js";
const state=s=>s.scenario.numbers;
export function initializeNumbers(s,graph,reserve,draw){
 const tokens={},assigned={};
 for(const t of s.tiles.filter(t=>t.number!==null)){
   const id="number-"+Object.keys(tokens).length;
   tokens[id]=t.number;assigned[t.id]=id;
 }
 const ids=reserve.map(number=>{const id="number-"+Object.keys(tokens).length;tokens[id]=number;return id;});
 s.scenario.numbers={tokens,assigned,reserve:shuffle(ids,draw),
   home:graph.regions.home,remote:graph.regions.remote,work:[],resume:null};
}
const tile=(s,id)=>s.tiles.find(t=>t.id===id);
const red=n=>n===6||n===8;
export function numberView(s){return {reserve:state(s).reserve.length};}
export function numberCandidates(s,actor,destination){
 const p=state(s),g=geometry(s);
 if(!p.remote.includes(destination)||tile(s,destination).number!==null||!types.includes(tile(s,destination).resource))return [];
 const destinationNeighbors=g.tiles.find(t=>t.id===destination).neighbors.filter(Boolean);
 const sources=p.home.filter(key=>Object.hasOwn(p.assigned,key));
 const validRed=key=>!red(tile(s,key).number)||!destinationNeighbors.some(n=>p.remote.includes(n)&&red(tile(s,n).number));
 const own=key=>g.tiles.find(t=>t.id===key).corners.filter(v=>s.buildings[v]?.owner===actor);
 const preserve=key=>{
   const corners=g.tiles.find(t=>t.id===key).corners;
   const adjacent=own(key).length?own(key):corners.filter(v=>s.buildings[v]);
   // With the ownership condition relaxed, a source touching no structure
   // cannot deprive a structure of its last producing tile.
   return adjacent.length===0||adjacent.some(v=>g.vertices[v].tiles.some(x=>x!==key&&
      Object.hasOwn(p.assigned,x)&&types.includes(tile(s,x).resource)));
 };
 for(let relaxed=0;relaxed<=3;relaxed++){
   const valid=sources.filter(k=>(relaxed>=1||validRed(k))&&(relaxed>=2||own(k).length)&&(relaxed>=3||preserve(k)));
   if(valid.length)return valid;
 }
 return [];
}
function assign(s,id,destination){
 const p=state(s),t=tile(s,destination);
 requireRule(p.remote.includes(destination)&&t.number===null&&types.includes(t.resource)&&
   Object.hasOwn(p.tokens,id)&&!Object.values(p.assigned).includes(id),"Invalid number assignment");
 p.assigned[destination]=id;t.number=p.tokens[id];
}
export function transferNumber(s,actor,source,destination){
 const p=state(s);
 requireRule(!p.reserve.length&&numberCandidates(s,actor,destination).includes(source),"Invalid number source");
 const id=p.assigned[source];delete p.assigned[source];tile(s,source).number=null;
 assign(s,id,destination);
}
export function swapNumberTokens(s,a,b){
 const p=state(s);
 requireRule(a!==b&&Object.hasOwn(p.assigned,a)&&Object.hasOwn(p.assigned,b),"Invalid number swap");
 [p.assigned[a],p.assigned[b]]=[p.assigned[b],p.assigned[a]];
 [tile(s,a).number,tile(s,b).number]=[tile(s,b).number,tile(s,a).number];
}
export function numberRoute(s,event){
 const p=state(s),g=geometry(s),edge=g.edges[event.edge];
 const targets=[...new Set(edge.ends.flatMap(v=>g.vertices[v].tiles))]
   .filter(key=>p.remote.includes(key)&&tile(s,key).number===null&&types.includes(tile(s,key).resource));
 if(targets.length){
   if(p.resume===null)p.resume=s.phase;
   p.work.unshift(...targets.map(destination=>({actor:event.actor,destination})));
   s.phase="effect";
 }
 advanceNumbers(s);
}
export function advanceNumbers(s){
 const p=state(s);
 if(p.resume===null||currentEffect(s.effects))return;
 while(p.work.length){
   const {actor,destination}=p.work.shift();
   if(tile(s,destination).number!==null)continue;
   if(p.reserve.length){assign(s,p.reserve.pop(),destination);continue;}
   if(numberCandidates(s,actor,destination).length){
     s.effects=queueEffects(s.effects,"effect",[{actor,kind:"number-source",key:"number-source",payload:{destination}}],s.config.seats);
     s.phase="effect";return;
   }
   // All home discs are depleted: no physical disc exists to place.
 }
 s.phase=p.resume;p.resume=null;
}
export function resolveNumberEffect(s,e,target){
 transferNumber(s,e.actor,target,e.payload.destination);advanceNumbers(s);
}
