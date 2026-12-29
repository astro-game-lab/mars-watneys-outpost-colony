// Original Colony candidate geometries. Internal only, no game state.
import { resolveProfile, scenarios, compileBoard } from "./profiles.js";
import { generateLands, coastOptions } from "./setup.js";
import { shuffle } from "./rules/world.js";

function stream(seed) {
  return n => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return Math.floor(seed * n / 4294967296);
  };
}

// Compose districts in bands. A dot is Open, ? a concealed slot.
function pattern(i, p) {
  const big = p.seats > 4, three = p.seats === 3;
  const { size, visible, concealed } = p.board;
  const land = visible.terrain.filter(t => t !== "open").length;
  const rows = [];
  const band = (id, n, w) => {
    while (n > 0) {
      rows.push(id.repeat(Math.min(w,n)));
      n -= w;
    }
  };
  const split = (n, k) => Array.from({length:k},(_,j) =>
    String.fromCharCode(65+j).repeat(Math.floor((n+j)/k))).join(".");
  if (i === 2) {
    const k = big ? 3 : 2;
    for (let group=0;group<2;group++) {
      const n = Math.floor((land+group)/2);
      const a = Math.floor(n/2);
      const row = x => split(x,k).replace(/[A-Z]/g,c =>
        String.fromCharCode(c.charCodeAt(0)+k*group));
      rows.push(row(a),row(n-a));
      if (!group) rows.push(".".repeat(big?10:7));
    }
  } else if (i === 3) {
    const w = big ? 6 : 5;
    band("A",Math.ceil(land/2),w);
    rows.push(".".repeat(w));
    band("?",concealed.terrain.length,6);
    rows.push(".".repeat(w));
    band("B",Math.floor(land/2),w);
  } else if (i === 4) {
    const width = big ? 5 : 3;
    const main = big ? 24 : three ? 13 : 17;
    band("A",main,big?6:5);
    rows.push("X".repeat(width));
    band("B",width,width);
    rows.push(".".repeat(big?8:5));
    rows.push(split(land-main-2*width,3).replace(/[ABC]/g,
      c => String.fromCharCode(c.charCodeAt(0)+2)));
  } else if (i === 6) {
    const labs = big ? 6 : 4, n = (land-labs)/2;
    const w = 2*labs-1;
    band("A",n,big?8:6);
    rows.push(".".repeat(w-2),Array(labs).fill("L").join("."),".".repeat(w-2));
    band("B",n,big?8:6);
  } else if (i === 7) {
    const west = big ? 13 : 10, height = big ? 7 : 6;
    for (let r=0;r<height;r++) {
      const count = n => Math.floor((n+r)/height);
      rows.push("W".repeat(count(west)).padStart(2,".")+".."+
        "A".repeat(count(land-west)));
    }
  } else {
    const main = i===1 ? (big?30:three?14:19) :
      i===5 ? visible.numbers.length : big?31:22;
    const w = big ? 7 : 6;
    const outer = land-main;
    const parts = i===5 ? 3 : 2;
    const satellites = n => split(n,parts).replace(/[ABC]/g,
      c=>String.fromCharCode(c.charCodeAt(0)+1));
    rows.push(satellites(Math.floor(outer/2)),".".repeat(w-1));
    band("A",main,w);
    rows.push(".".repeat(w-1),satellites(Math.ceil(outer/2)).replace(/[BCD]/g,
      c=>String.fromCharCode(c.charCodeAt(0)+3)));
  }
  const used = rows.join("").length;
  if (used > size) throw Error("Frame overflow "+p.profileId);
  for (let n=used;n<size;n++) {
    const r = rows.indexOf(rows.toSorted((a,b)=>a.length-b.length)[0]);
    rows[r] = i!==2 && i!==7 && rows[r].length%2 ? "."+rows[r] : rows[r]+".";
  }
  return rows.flatMap((row,r)=>Array.from(row,(zone,c)=>({
    zone,slot:[i===2?2*c-r:2*c-(i===7?0:2*Math.floor(row.length/2))+(r%2),r],
  })));
}

function assignTerrain(i, p, mask, draw) {
  const pool = p.board.visible.terrain.filter(t=>t!=="open");
  const land = mask.filter(c=>![".","?"].includes(c.zone));
  const take = (c,t) => {
    const k = pool.indexOf(t);
    if(k<0) throw Error("Inventory exhausted");
    c.resource=t;
    pool.splice(k,1);
  };
  const barren = pool.filter(t=>t==="barren").length;
  const targets = land.filter(c=>i===4?c.zone==="X":i===6?c.zone==="L":
    i===5?c.zone!=="A":i===7?c.zone==="W":c.zone==="A");
  for(const c of targets.slice(0,barren)) take(c,"barren");
  if ([1,4,5,6,7,8].includes(i) && pool.includes("hub")) {
    const hubs = pool.filter(t=>t==="hub").length;
    const outer = land.filter(c=>c.zone!=="A" && !c.resource &&
      (i!==6 || c.zone==="L"));
    for(const c of outer.slice(-hubs)) take(c,"hub");
  }
  const mixed = shuffle(pool,draw);
  for(const c of mask) {
    c.resource ??= c.zone==="."?"open":c.zone==="?"?"unknown":mixed.pop();
    c.kind = c.resource?.length===1?"land":c.resource;
    c.region = c.zone==="L" ? "lab-"+c.slot.join(",") : c.zone;
  }
  if(mixed.length) throw Error("Unused terrain");
}

function distribute(i, p, mask, graph, draw) {
  const labs = mask.filter(c=>c.zone==="L");
  const numbers = shuffle(p.board.visible.numbers,draw);
  for(const c of labs) c.research=[numbers.pop(),numbers.pop()];
  const eligible = mask.filter(c=>!["open","unknown","barren"].includes(c.kind)
    && c.zone!=="L" && (i!==5 || c.zone==="A"));
  if(i===7) eligible.sort((a,b)=>Number(a.zone==="W")-Number(b.zone==="W"));
  const sites = eligible.slice(0,numbers.length);
  if(sites.length!==numbers.length) throw Error("Number mismatch");
  const restricted = i===5?sites.toSorted((a,b)=>b.slot[0]-a.slot[0]).slice(0,3):[];
  for(const c of restricted) c.restricted=true;
  const near = c=>graph.tiles[mask.indexOf(c)].neighbors;
  const red = n=>n===6||n===8;
  const low = n=>[2,3,11,12].includes(n);
  const allowed = (c,n) => {
    if(i===2 && low(n) && ["P","O"].includes(c.resource)) return false;
    if(c.restricted && [5,6,8,9].includes(n)) return false;
    if(!red(n)) return true;
    if(c.kind==="hub") return false;
    if(i===8 && near(c).some(id=>id && mask[graph.tiles.findIndex(t=>t.id===id)].kind==="barren")) return false;
    return true;
  };
  // Place the scarce and constrained tokens first, retrying a shuffled order.
  numbers.sort((a,b)=>Number(red(b))-Number(red(a)) ||
    Number(i===2 && low(b))-Number(i===2 && low(a)) ||
    Number(i===5 && [5,9].includes(b))-Number(i===5 && [5,9].includes(a)));
  for(let attempt=0;attempt<256;attempt++) {
    const remaining = shuffle(sites,draw), hot = new Set();
    for(const c of sites) delete c.number;
    for(const n of numbers) {
      const k = remaining.findIndex(c=>allowed(c,n) &&
        (!red(n)||i===3||!near(c).some(id=>hot.has(id))));
      if(k<0) break;
      const [c] = remaining.splice(k,1);
      c.number=n;
      if(red(n)) hot.add(graph.tiles[mask.indexOf(c)].id);
    }
    if(!remaining.length) return;
  }
  throw Error("No legal number deal "+p.profileId);
}

// Keep district inventories and protected sites fixed. Randomize via
// legal swaps so every accepted intermediate layout remains valid.
function vary(i,mask,g,draw) {
  const indices=new Map(g.tiles.map((t,k)=>[t.id,k]));
  const groups=new Map();
  mask.forEach((c,k)=>{
    if(!c.number || c.zone==="L") return;
    if(([5,8].includes(i) || (i===1 && mask.length===56)) && c.zone!=="A") return;
    const key=[1,4].includes(i) && c.zone!=="A"?"outer":"home";
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(k);
  });
  const red=n=>n===6||n===8;
  function valid(k) {
    const c=mask[k];
    if(i===2 && ["P","O"].includes(c.resource) && [2,3,11,12].includes(c.number)) return false;
    if(c.restricted && [5,6,8,9].includes(c.number)) return false;
    if(!red(c.number)) return true;
    if(c.kind==="hub") return false;
    return !g.tiles[k].neighbors.some(id=>{
      const other=mask[indices.get(id)];
      return other && ((i!==3 && red(other.number)) || (i===8 && other.kind==="barren"));
    });
  }
  for(const group of groups.values()) for(let j=0;j<group.length*8;j++){
    const a=group[draw(group.length)], b=group[draw(group.length)];
    const fields=j%2?["resource","kind"]:["number"];
    const swap=()=>{
      for(const field of fields) [mask[a][field],mask[b][field]]=[mask[b][field],mask[a][field]];
    };
    swap();
    if(!valid(a)||!valid(b)) swap();
  }
}

function decorate(i,p,mask,starts,draw,stationDraw) {
  const g=compileBoard({cells:mask,starts});
  const data=new Map(g.tiles.map((t,j)=>[t.id,mask[j]]));
  const markers=[], exclude=new Set(), used=new Set();
  function add(type,target,at,extra={}) {
    if(!at || used.has(at)) throw Error("Invalid "+type+" "+p.profileId);
    used.add(at);
    markers.push({id:type+"-"+markers.length,type,target,at,...extra});
  }
  const edges=Object.values(g.edges), vertices=Object.values(g.vertices);
  const open=id=>data.get(id).kind==="open";
  const touches=(site,zone)=>site.tiles.some(id=>data.get(id).zone===zone);
  const coast=coastOptions(g).map(id=>g.edges[id]);
  const outer=e=>!touches(e,"A");
  const inner=e=>starts.some(z=>touches(e,z));
  const blocked=new Set();
  const block=v=>{
    blocked.add(v);
    for(const id of g.incident[v]) for(const end of g.edges[id].ends) blocked.add(end);
  };
  for(const t of g.tiles) {
    const c=data.get(t.id);
    if(c.research) for(const [k,number] of c.research.entries())
      add("research","vertex",t.corners[k*3],{number,supply:5});
  }
  if(i===7) {
    const lanes = g.tiles.filter(t=>open(t.id));
    const ring = [];
    // Walk a simple cycle through the Open corridor.
    function walk(t) {
      ring.push(t.id);
      if(ring.length>=10 && t.neighbors.includes(ring[0])) return true;
      for(const n of t.neighbors)
        if(n && open(n) && !ring.includes(n) && walk(lanes.find(k=>k.id===n))) return true;
      ring.pop();
      return false;
    }
    if(!lanes.some(walk)) throw Error("Missing convoy loop");
    ring.forEach((id,k)=>add("convoy","tile",id,{
      next:ring[(k+1)%ring.length],origin:k===0,skip:p.seats>4 && k===3,
    }));
    const west=vertices.filter(v=>touches(v,"W") && v.tiles.some(open));
    const east=vertices.filter(v=>touches(v,"A") && v.tiles.some(open));
    for(let seat=0;seat<p.seats;seat++) {
      const home=east.find(v=>!blocked.has(v.id));
      if(!home) throw Error("No east site "+seat);
      block(home.id);
      add("preplaced","vertex",home.id,{seat});
      add("rover","edge",g.incident[home.id].find(id=>g.edges[id].tiles.some(open)),{seat});
      const beach=west.find(v=>!blocked.has(v.id));
      if(!beach) throw Error("No west site "+seat);
      block(beach.id);
      add("beach","vertex",beach.id,{seat});
      const fort=vertices.filter(v=>touches(v,"W") && !blocked.has(v.id) &&
        !v.tiles.some(open)).sort((a,b)=>Math.abs(a.y-beach.y)-Math.abs(b.y-beach.y))[0];
      if(!fort) throw Error("No fort "+seat);
      block(fort.id);
      add("outpost","vertex",fort.id,{seat,counters:3});
    }
    for(const v of blocked) exclude.add(v);
  } else {
    const land=g.tiles.filter(t=>!["open","unknown"].includes(t.kind));
    const origin=land.find(t=>t.kind==="barren" && i!==6) ??
      land.find(t=>data.get(t.id).number===12) ?? land[0];
    add("land-threat","tile",origin.id);
    if(i!==8) add("travel-threat","tile",g.tiles.find(t=>open(t.id)).id);
  }
  if(i===8) {
    const names=["shield","bridge",...(p.seats>4?["beacon"]:[])];
    for(const name of names) for(let j=0;j<2;j++) {
      const v=vertices.find(v=>touches(v,"A") && !exclude.has(v.id) &&
        !used.has(v.id) && (name==="shield"?
          v.tiles.some(id=>data.get(id).kind==="barren"):v.tiles.some(open)));
      add(name,"vertex",v?.id);
      exclude.add(v.id);
      if(name!=="shield") for(const id of g.incident[v.id])
        for(const end of g.edges[id].ends) exclude.add(end);
    }
  }
  const stationEdges=coast.filter(e=>!used.has(e.id) &&
    (i===5?outer(e) && e.tiles.some(open):inner(e)));
  const rates=p.board.stationRates;
  if(i!==9) {
    let chosen=[];
    for(let attempt=0;attempt<100 && chosen.length<rates.length;attempt++){
      chosen=[];
      const taken=new Set();
      for(const e of shuffle(stationEdges,draw)){
        if(e.ends.some(v=>taken.has(v))) continue;
        chosen.push(e);
        e.ends.forEach(v=>taken.add(v));
        if(chosen.length===rates.length) break;
      }
    }
    const specific=shuffle([..."MPOFW",...(rates.filter(r=>r===2).length===6?["O"]:[])],stationDraw);
    shuffle(rates,stationDraw).forEach((rate,k)=>add("station","edge",chosen[k]?.id,
      {rate,resource:rate===2?specific.pop():null}));
  }
  if(i===5) {
    const available=shuffle(coast.filter(e=>outer(e) && e.tiles.some(open) && !used.has(e.id)),draw);
    for(const [type,n] of [["edge-point",p.board.specials.edgePoints],["edge-card",p.board.specials.edgeCards]])
      for(let j=0;j<n;j++) add(type,"edge",available.pop()?.id);
  }
  return compileBoard({cells:mask,starts,exclude:[...exclude],markers});
}

export function candidate(config,seed=0) {
  const p=resolveProfile(config);
  if(p.gameType!=="frontier" || !Number.isSafeInteger(seed)) throw Error("Invalid candidate");
  const i=scenarios.findIndex(s=>s.id===p.scenarioId)+1;
  const draw=stream(p.mode==="fixed"?1900+i:seed);
  const stable=stream(800+i);
  let mask,starts;
  if(i===9) {
    const w=p.seats>4?9:7;
    const slots=Array.from({length:p.board.size},(_,j)=>{
      const r=Math.floor(j/w);
      return [2*(j%w)+(r%2),r];
    });
    const result=generateLands(p,slots,draw);
    mask=result.board.tiles.map((t,j)=>({
      slot:slots[j],zone:t.region,region:t.region,kind:t.kind,
      resource:result.assignment[j].terrain,number:result.assignment[j].number,
    }));
    starts=Object.keys(result.board.regions).filter(z=>z!=="open");
  } else {
    mask=pattern(i,p);
    const template=stream(1900+i);
    assignTerrain(i,p,mask,template);
    starts=i===2?[...new Set(mask.map(c=>c.zone).filter(z=>z!=="."))]:
      [3,6].includes(i)?["A","B"]:["A"];
    const topology=compileBoard({cells:mask,starts});
    distribute(i,p,mask,topology,template);
    if(p.mode==="variable") vary(i,mask,topology,draw);
    // Extension fixed profiles pin the initial land threat to a specific
    // resource on 12. The small variable low-value filter does not apply.
    if(p.seats>4 && (i===2 || i===3)){
      const required=i===2?"O":"F";
      const start=mask.find(c=>c.number===12);
      const donor=mask.find(c=>c.resource===required);
      [start.resource,donor.resource]=[donor.resource,start.resource];
    }
  }
  const stationDraw=p.mode==="variable" || [5,6,8].includes(i) || (p.seats>4 && [2,4].includes(i)) ? stream(seed+173) : stable;
  const graph=decorate(i,p,mask,starts,stable,stationDraw);
  const hidden=p.board.concealed, privateDraw=stream(seed+903);
  const assignment=graph.tiles.map(({id},j)=>({
    id,resource:mask[j].resource,number:mask[j].number??null,
    restricted:!!mask[j].restricted,
  }));
  return {
    profileId:p.profileId,candidate:true,graph,assignment,
    pendingStations:i===9?{rates:[...p.board.stationRates],sites:coastOptions(graph)}:null,
    privatePools:hidden?{terrain:shuffle(hidden.terrain,privateDraw),
      numbers:shuffle(hidden.numbers,privateDraw)}:null,
  };
}
