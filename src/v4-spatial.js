// Data-driven new map assembly: only public terrain/port draws use the
// layout seed. Concealed faces are passed as an unshuffled inventory to the
// authoritative engine, which draws independently recorded private entropy.
import {atlasV4} from "./v4-atlas.js";
import {resolveProfile,compileBoard} from "./profiles.js";
import {compileSlots} from "./board.js";
import {boardFor,shuffle,types} from "./rules/world.js";
const counts=(keys,n)=>keys.flatMap((k,i)=>Array(n[i]).fill(k));
const terrainKeys=["P","M","W","F","O","barren","hub","open"];
const rolls=[2,3,4,5,6,8,9,10,11,12];
const terrain=n=>counts(terrainKeys,n);
const numbers=n=>counts(rolls,n);
const stream=seed=>n=>Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n);
const freeze=o=>{if(o&&typeof o==="object"&&!Object.isFrozen(o)){Object.values(o).forEach(freeze);Object.freeze(o)}return o;};
const pools={
 "salvage-34":{home:[4,3,3,4,4,1,0,0],fog:[1,2,2,2,1,2,2,3],discs:[1,1,2,1,1,0,1,2,1,0],ports:[5,4]},
 "deep-3":{home:[3,2,2,2,4,0,0,0],fog:[2,3,3,3,1,0,0,6],discs:[1,2,1,2,0,0,2,1,2,1],ports:[0,4]},
 "deep-4":{home:[4,3,3,2,4,0,0,0],fog:[3,4,4,4,3,1,0,9],discs:[1,3,2,3,0,0,3,2,3,1],ports:[0,4]},
 "dwindling-3":{home:[3,2,3,3,3,0,0,0],remote:[3,3,3,3,2,0,0,6],reserve:[3,5,9,11],ports:[5,3]},
 "dwindling-4":{home:[4,3,3,4,4,1,0,0],remote:[4,3,4,3,4,1,0,7],reserve:[3,4,5,9,10],ports:[5,4]},
 "water-34":{home:[4,4,0,0,5,0,0,0],homeDiscs:[1,3,3,3,3,2,3,3,2,1],ports:[4,4],separatedPorts:true},
 "forbidden-34":{home:[4,3,3,4,4,0,0,0],remote:[2,2,2,2,1,0,0,0],ports:[5,3]},
 "outbreak-3":{home:[1,3,3,3,2,0,0,0],remote:[4,3,3,4,4,0,1,0],ports:[5,4],separatedPorts:true},
 "outbreak-4":{home:[1,3,3,3,2,0,0,0],remote:[4,4,4,4,4,0,2,0],ports:[5,4],separatedPorts:true},
};
export function newSpatial(config,seed){
 const p=resolveProfile(config),name=p.board.source,a=atlasV4[name],pool=pools[name];
 if(p.version!==4||p.mapRevision!==2021||!a||!pool||!Number.isSafeInteger(seed))throw Error("Unsupported new map");
 const draw=stream(seed),rows=a.rows.map(r=>r.split(" "));
 const cells=rows.flatMap((row,r)=>row.map((token,c)=>{
   const type=token[0],key=""+r+c;
   const resource=({".":"open","?":"unknown",D:"barren",G:"hub"})[type]??type;
   const region=a.remote?(a.remote.includes(key)?"remote":type==="."?(key===a.lake?"lake":"."):"home"):
     type==="A"||type==="D"&&a.homeDesert===key?"home":type==="?"?"unknown":type==="."?".":"remote";
   return {key,slot:[2*c-row.length+1,r],region,resource,number:Number(token.slice(1))||null};
 }));
 const graph=compileSlots(cells.map(c=>c.slot));
 const byKey={};cells.forEach((c,i)=>{c.tile=graph.tiles[i];byKey[c.key]=c;});
 const home=cells.filter(c=>c.resource==="A"),bag=shuffle(terrain(pool.home),draw);
 if(home.length!==bag.length)throw Error("Home terrain inventory mismatch");
 home.forEach(c=>{c.resource=bag.pop()});
 if(["salvage-34","dwindling-4"].includes(name)){
   const base=boardFor(3),start=draw(6);let cursor=0;
   base.rings.forEach((ring,k)=>ring.forEach((_,j)=>{
     const cell=home[ring[(j+base.corners[k][start])%ring.length]];
     if(cell.resource!=="barren")cell.number=base.letters[cursor++];
   }));
 }
 const remote=cells.filter(c=>c.resource==="R");
 if(pool.remote){
   const bag=shuffle(terrain(pool.remote),draw);
   if(remote.length!==bag.length)throw Error("Remote terrain inventory mismatch");
   remote.forEach(c=>c.resource=bag.pop());
   // An explicit outer harbor slot must be a land tile. Preserve the
   // inventory and condition the shuffle on its physical placement.
   if(name==="dwindling-4"&&byKey["18"].resource==="open"){
     const choices=remote.filter(c=>c.resource!=="open");
     const other=choices[draw(choices.length)];[other.resource,byKey["18"].resource]=[byKey["18"].resource,other.resource];
   }
 }
 if(pool.homeDiscs){
   const remaining=numbers(pool.homeDiscs),numbered=cells.filter(c=>c.region==="home"&&c.number!==null);
   for(const c of numbered){const i=remaining.indexOf(c.number);if(i<0)throw Error("Invalid fixed disc");remaining.splice(i,1);}
   const free=cells.filter(c=>c.region==="home"&&types.includes(c.resource)&&c.number===null);
   if(free.length!==remaining.length)throw Error("Home number inventory mismatch");
   const lookup=Object.fromEntries(cells.map(c=>[c.tile.id,c]));
   const red=n=>n===6||n===8;
   for(let attempt=0;;attempt++){
     if(attempt===1024)throw Error("Unsatisfiable home discs");
     const discs=shuffle(remaining,draw);free.forEach((c,i)=>c.number=discs[i]);
     if(cells.every(c=>c.region!=="home"||!red(c.number)||c.tile.sides.every(e=>
       graph.edges.get(e).tiles.every(k=>k===c.tile.id||lookup[k].region!=="home"||!red(lookup[k].number)))))break;
   }
 }
 const concealed=pool.fog?{terrain:terrain(pool.fog),numbers:numbers(pool.discs)}:null;
 if(concealed&&(cells.filter(c=>c.resource==="unknown").length!==concealed.terrain.length||
   concealed.terrain.filter(t=>!["barren","open"].includes(t)).length!==concealed.numbers.length))
   throw Error("Concealed inventory mismatch");
 const markers=[],add=(type,target,at,extra={})=>markers.push({id:type+"-"+markers.length,type,target,at,...extra});
 const portTypes=pool.separatedPorts?[...shuffle(types,draw).slice(0,pool.ports[0]),...Array(pool.ports[1]).fill("any")]:shuffle([...types.slice(0,pool.ports[0]),...Array(pool.ports[1]).fill("any")],draw);
 if(portTypes.length!==a.ports.length)throw Error("Station inventory mismatch");
 for(const code of a.ports){
   const c=byKey[code.slice(0,2)],edge=c?.tile.sides[Number(code[2])],resource=portTypes.pop();
   add("station","edge",edge,{resource,rate:resource==="any"?3:2});
 }
 for(const code of a.pods??[])add("pod","vertex",byKey[code.slice(0,2)].tile.corners[Number(code[2])]);
 for(const code of a.pipeline??[])add("pipeline","tile",byKey[code].tile.id);
 for(const code of a.sentinels??[])add("sentinel","vertex",byKey[code.slice(0,2)].tile.corners[Number(code[2])]);
 for(const code of a.dry??[])add("dry","tile",byKey[code].tile.id);
 if(a.basin)add("basin","tile",byKey[a.basin].tile.id);
 if(a.lake)add("lake","tile",byKey[a.lake].tile.id);
 const barren=cells.find(c=>c.region==="home"&&c.resource==="barren");
 if(barren&&!name.startsWith("outbreak-"))add("land-threat","tile",barren.tile.id);
 for(const code of a.sources??[])add("outbreak-source","tile",byKey[code].tile.id);
 const board=compileBoard({cells:cells.map(c=>({slot:c.slot,region:c.region,
   kind:types.includes(c.resource)?"land":c.resource})),starts:["home"],markers});
 const frame={travel:[-Math.max(...rows.map(r=>r.length))-1,3]};
 if(a.travel)markers.push({id:"travel-threat-frame",type:"travel-threat",target:"frame",at:"frame"});
 return freeze({graph:{...board,markers,frame},assignment:cells.map(c=>({id:c.tile.id,
   number:c.number,resource:c.resource})),concealed,reserveNumbers:pool.reserve??null,pendingStations:null});
}
