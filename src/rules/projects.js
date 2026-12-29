import {longest} from "./world.js";
export const projects=Object.freeze([
 ["Radiation Shield","wall","MMM PF","Build on a Shield marker"],
 ["Terrain Bridge","bridge","PPP OF","Build on a Bridge marker"],
 ["Crew Centre",null,"MP OOO","Two Outposts"],
 ["Logistics Terminal",null,"FFF WW","Outpost at a station and route of five"],
 ["Command Centre",null,"MF WWW","Outpost and six VP"],
 ["Navigation Beacon","beacon","PPP OF","Build on a Beacon marker"],
 ["Research Archive",null,"MP OOO","Two Outposts"]
].map(([name,marker,recipe,need],id)=>{
 const cost={};
 for(const k of recipe.replace(" ",""))cost[k]=(cost[k]??0)+1;
 return Object.freeze({id,name,marker,need,cost:Object.freeze(cost)});
}));
export function projectActions(s,g,p){
 const own=s.projects[p.id];
 if(own)return own.level<4&&Object.entries(projects[own.id].cost).every(([k,n])=>p.hand[k]>=n)?
    [{type:"construct",project:own.id,level:own.level+1}]:[];
 const bases=Object.keys(s.buildings).filter(v=>s.buildings[v].owner===p.id&&s.buildings[v].kind==="base");
 return projects.slice(0,s.players.length>4?7:5).filter(({id,marker})=>{
   if(s.projects.some(a=>a?.id===id))return false;
   if(marker)return g.markers.some(m=>m.type===marker&&s.buildings[m.at]?.owner===p.id);
   if(id===3)return s.stations.some(t=>g.edges[t.edge].ends.some(v=>bases.includes(v)))&&longest(s,p.id,g)>=5;
   if(id===4)return bases.length&&p.points+p.cards.filter(c=>c.kind==="point").length>=6;
   return bases.length>=2;
 }).map(({id})=>({type:"reserve",project:id}));
}
