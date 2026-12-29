// Convert the scenario atlas into playable board geometry.
import {atlas} from "./atlas.js";
import {compileBoard,resolveProfile,scenarios} from "./profiles.js";
import {compileSlots} from "./board.js";
import {boardFor,shuffle,types} from "./rules/world.js";
import {coastOptions} from "./setup.js";

const freeze=o=>{
  if(o && typeof o==="object"&&!Object.isFrozen(o)){
    Object.values(o).forEach(freeze);
    Object.freeze(o);
  }
  return o;
};
const values=s=>s?s.split(" "):[];
const red=n=>n===6||n===8;
const rollable=t=>!["open","unknown","barren"].includes(t.resource);
const kind=r=>types.includes(r)?"land":r;
const stream=seed=>n=>Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n);
// Off-board helmet display anchors only. They are never graph cells or
// route destinations. Coordinates use half-widths and rows from row zero.
const frameAnchor={B4:[6,3],B5:[7,3],E4:[9,3],B6:[0,7],B7:[0,7],E5:[-9,3],
 B8:[6,6],B9:[3,7],E6:[1,7],B10:[-2,-1],B11:[-3,-1],
 B14:[7,3],E9:[9,3],B20:[-7,3],E12:[-10,3]};
const villages={B14:{31:[10,9],23:[11,8],43:[6,3],34:[4,5]},
  E9:{31:[4,9],23:[2,5],43:[6,12],25:[10,8],45:[9,10],36:[4,5]}};
const rewards={
  B12:["000 030 050 602 633 652 271 471","004 051 604 651"],
  E8:["005 015 030 045 065 613 632 643 662 673","004 071 040 604 671 633"]
};
const convoys={
 B17:{path:"63 62 52 42 32 22 12 02 03 14 24 33 44 54",
   seats:["043 043 000 011","340 345 103 310","343 343 402 313","640 645 603 612"]},
 E10:{path:"63 53 43 32 23 13 03 04 15 25 34 45 55 64",skip:"32",
   seats:["055 040 005 021","053 053 003 023","350 355 202 222","353 353 401 421","655 640 600 620","654 642 604 622"]}
};
const projects={
 B19:{wall:"250 251 252 253 342",bridge:"512 625"},
 E11:{wall:"270 271 272 371 372",bridge:"532 645",beacon:"022 145"}
};
function expand(data){
 const rows=typeof data==="number"?[0,1,2,1,2,1,0].map(k=>Array(data+k).fill("*")):
   data.split(" / ").map(r=>r.split(" "));
 return rows.flatMap((row,r)=>row.map((a,c)=>({
   key:""+r+c,slot:[2*c-row.length+1,r],
   resource:({".":"open","?":"unknown",D:"barren",G:"hub"})[a[0]]??a[0],
   number:Number(a.slice(1))||null
 })));
}
function partition(cells,neighbors,index){
 let next=0;
 for(const c of cells){
   if(c.region)continue;
   if(!rollable(c)&&c.resource!=="barren"){c.region=c.resource==="open"?".":"?";continue;}
   if(index===4&&c.resource==="barren"){c.region="X";continue;}
   const queue=[c];c.region="r"+next++;
   for(const t of queue)for(const n of neighbors(t)){
     if(n.region||["open","unknown"].includes(n.resource)||index===4&&n.resource==="barren")continue;
     n.region=c.region;queue.push(n);
   }
 }
}
function deal(pool,terrain,numbers,neighbors,i,draw){
 if(pool.length!==terrain.length)throw Error("Map pool mismatch");
 const bag=shuffle(terrain,draw);
 for(const c of pool){c.resource=bag.pop();c.number=null;}
 const sites=pool.filter(rollable);
 if(sites.length!==numbers.length)throw Error("Disc pool mismatch");
 const restricted=(n,c)=>i===2?[2,3,11,12].includes(n)&&["P","O"].includes(c.resource):
   i===5?[5,6,8,9].includes(n)&&c.restricted:
   i===8?red(n)&&c.restricted:i===4?red(n)&&c.resource==="hub":false;
 const separate=[1,4,9].includes(i);
 const priority=n=>i===2?[2,3,11,12].includes(n):i===5?[5,6,8,9].includes(n):red(n);
 const discs=shuffle(numbers,draw).sort((a,b)=>Number(priority(b))-Number(priority(a)));
 const order=shuffle(sites,draw);
 function place(j,start){
   if(j===discs.length)return true;
   const n=discs[j];
   for(let k=start;k<order.length;k++){
     const c=order[k];
     if(c.number||restricted(n,c)||separate&&red(n)&&neighbors(c).some(t=>red(t.number)))continue;
     c.number=n;
     if(place(j+1,priority(n)&&priority(discs[j+1])?k+1:0))return true;
     c.number=null;
   }
   return false;
 }
 if(!place(0,0))throw Error("Unsatisfiable map");
}
export function spatial(config,seed=0){
 const p=resolveProfile(config);
 if(p.gameType!=="frontier"||!Number.isSafeInteger(seed))throw Error("Invalid map");
 const i=scenarios.findIndex(s=>s.id===p.scenarioId)+1;
 const key=p.board.source,[data,ports,land,travel]=atlas[key];
 const cells=expand(data),draw=stream(seed);
 const raw=compileSlots(cells.map(c=>c.slot));
 const byKey={},byId={};
 cells.forEach((c,j)=>{byKey[c.key]=c;c.tile=raw.tiles[j];byId[c.tile.id]=c;});
 const neighbors=c=>c.tile.sides.flatMap(e=>raw.edges.get(e).tiles.filter(k=>k!==c.tile.id).map(k=>byId[k]));
 const main=c=>i===5?c.number!==null:i===6?c.number!==null:true;
 if(key==="E4"){
   // The 30 centre slots have the exact large Base row order.
   const core=cells.filter(c=>c.resource==="*"),base=boardFor(6);
   const bag=shuffle([...base.terrain],draw),start=draw(6);
   let cursor=0;
   core.forEach((c,j)=>{c.resource=bag[j]==="B"?"barren":bag[j];});
   base.rings.forEach((ring,k)=>ring.forEach((_,j)=>{
     const cell=core[ring[(j+base.corners[k][start])%ring.length]];
     if(rollable(cell))cell.number=base.letters[cursor++];
   }));
 }else if(i===9){
   const terrain=shuffle(p.board.visible.terrain,draw);
   cells.forEach((c,j)=>{c.resource=terrain[j];});
   const sites=cells.filter(rollable);
   // Move a conflicting red to a black neighbor that creates no new
   // conflict. Re-deal discs if this order leaves no such swap.
   for(let attempt=0;;attempt++){
     if(attempt===256)throw Error("Could not separate red discs");
     const bag=shuffle(p.board.visible.numbers,draw);
     sites.forEach((c,j)=>{c.number=bag[j];});
     const conflict=c=>red(c.number)&&neighbors(c).some(other=>red(other.number));
     while(sites.some(conflict)){
       const swaps=sites.filter(conflict).flatMap(c=>neighbors(c)
         .filter(n=>n.number&&!red(n.number)&&!neighbors(n).some(t=>t!==c&&red(t.number)))
         .map(n=>[c,n]));
       if(!swaps.length)break;
       const [a,b]=swaps[draw(swaps.length)];
       [a.number,b.number]=[b.number,a.number];
     }
     if(!sites.some(conflict))break;
   }
 }
 partition(cells,neighbors,i);
 const regions=list=>[...new Set(list.map(c=>c.region))];
 const occupied=c=>![".","?","X"].includes(c.region);
 const mainland={B4:"21",B5:"21",E4:"03",B10:"22",B11:"22",E7:"23",B17:"04",E10:"05",B19:"20",E11:"21"}[key];
 const starts=mainland?[byKey[mainland].region]:regions(cells.filter(c=>occupied(c)&&main(c)));
 for(const c of cells)c.restricted=i===5&&["25","35","45"].includes(c.key)&&key==="B12"||
   i===8&&["25","34"].includes(c.key)&&key==="B19";
 if(p.mode==="variable"&&i<9&&key!=="E4"){
   const pool=cells.filter(c=>rollable(c)||i===1&&c.resource==="barren");
   const groups=[1,4].includes(i)?[true,false]:[true];
   for(const inside of groups){
     const group=pool.filter(c=>starts.includes(c.region)===inside);
     deal(group,group.map(c=>c.resource),group.map(c=>c.number).filter(Boolean),neighbors,i,draw);
   }
 }
 const markers=[],excluded=new Set();
 const add=(type,target,at,extra={})=>markers.push({id:type+"-"+markers.length,type,target,at,...extra});
 const tile=k=>byKey[k].tile;
 const point=k=>tile(k.slice(0,2)).corners[+k[2]];
 const side=k=>tile(k.slice(0,2)).sides[+k[2]];
 const choices=(land==="D"||i===8||i===5||p.mode==="variable"&&[1,2,3,6].includes(i))?
   cells.filter(c=>[4,5,8].includes(i)||i===1&&p.seats!==3?c.resource==="barren":c.number===12).map(c=>c.key):[land];
 const threaten=(type,k)=>{
   if(k===null)return;
   if(k==="frame")add(type,"frame","frame");
   else add(type,"tile",tile(k).id);
 };
 threaten("land-threat",choices[draw(choices.length)]);
 threaten("travel-threat",travel);
 const randomPorts=p.mode==="variable"||values(ports).some(x=>x.length===3);
 const bag=shuffle([...types,...(p.board.stationRates.filter(x=>x===2).length===6?["O"]:[]),
   ...p.board.stationRates.filter(x=>x===3).map(()=>"A")],draw);
 for(const code of values(ports)){
   const k=randomPorts?bag.pop():code[3];
   add(i===5?"station-reward":"station","edge",side(code),{rate:k==="A"?3:2,resource:k==="A"?null:k});
 }
 if(i===5)rewards[key].forEach((list,j)=>{
   for(const k of values(list))add(j?"card-reward":"point-reward","edge",side(k));
 });
 if(i===6)for(const [k,pair] of Object.entries(villages[key])){
   pair.forEach((number,j)=>add("research","vertex",tile(k).corners[3*j],{number,supply:5}));
 }
 if(i===7){
   const route=convoys[key];
   values(route.path).forEach((k,order)=>add("convoy","tile",tile(k).id,{order,skip:k===route.skip}));
   route.seats.forEach((line,j)=>{
     const color=["red","white","blue","orange","green","purple"][j];
     if(color===p.board.specials.omit)return;
     const [home,rover,fort,beach]=values(line);
     add("start","vertex",point(home),{color});add("rover","edge",side(rover),{color});
     add("outpost","vertex",point(fort),{color,counters:3});
     add("beach","vertex",point(beach),{color});
   });
 }
 if(i===8)for(const [type,list] of Object.entries(projects[key]))for(const code of values(list)){
   const v=point(code);excluded.add(v);add(type,"vertex",v);
   if(type!=="wall")for(const delta of [1,5]){
     const w=tile(code.slice(0,2)).corners[(+code[2]+delta)%6];
     excluded.add(w);add("excluded","vertex",w);
   }
 }
 const ordinary=markers.filter(m=>m.target!=="frame");
 const board=compileBoard({cells:cells.map(c=>({...c,kind:kind(c.resource)})),starts,markers:ordinary,exclude:[...excluded]});
 const frame={travel:frameAnchor[key]??[cells.filter(c=>c.key[0]==="3").length+1,3]};
 if(i===9)frame.land=[key==="B20"?7.8:10.8,4];
 const graph={...board,markers,frame};
 return freeze({profileId:p.profileId,source:key,graph,starts,landOptions:choices.filter(Boolean).map(k=>k==="frame"?k:tile(k).id),
   assignment:cells.map(c=>({id:c.tile.id,location:c.key,number:c.number,resource:c.resource,restricted:c.restricted})),
   pendingStations:i===9?{rates:p.board.stationRates,sites:coastOptions(graph)}:null});
}
