import {source} from "./service.js";
export function inject(state){
 const g=geometry(state),s=state;
 const grant=(i,k,n)=>{s.players[i].hand[k]+=n;s.bank[k]-=n;};
 s.active=0;s.phase="action";
 switch(s.config.scenarioId){
 case "beyond-the-outpost":
   s.phase="hub";s.claims={owed:{0:2,1:1},due:s.players.map(()=>({})),after:"action"};break;
 case "into-the-unknown":{
   const edge=Object.values(g.edges).find(e=>e.tiles.some(t=>s.tiles.find(x=>x.id===t).resource==="unknown")&&
      e.tiles.some(t=>s.tiles.find(x=>x.id===t).resource==="open")&&!e.tiles.includes(s.travel));
   s.buildings[edge.ends[0]]={owner:0,kind:"habitat"};grant(0,"O",1);grant(0,"P",1);break;
 }
 case "lost-expedition":
   s.phase="recover";s.afterRecovery="action";s.expedition.pending[0]=["any"];
   for(const v of g.initial){
     s.buildings[v]={owner:0,kind:"habitat"};
     if(recoveryActions(s).length)break;delete s.buildings[v];
   }
   break;
 case "great-projects":
   s.projects[0]={id:2,level:2};
   for(const k of "MPOOO")grant(0,k,1);break;
 case "science-exchange":
   s.phase="pirate";s.resume="action";s.travel="frame";s.research.sites[0].linked=[0];
   s.research.data[1]=1;s.research.reserve--;s.rovers[g.tiles.find(t=>t.kind==="open").sides[0]]=1;break;
 case "pirate-territory":
   s.phase="pirate";s.resume="action";grant(1,"F",1);break;
 case "territories":
   grant(0,"M",2);grant(1,"O",2);grant(2,"O",2);break;
 }
 return s;
}
export const fixture='import {geometry,recoveryActions} from "../src/rules/frontier.js";\n'+inject.toString()+"\n"+
 source.replace("state: create(assignSeats(room.config))","state: inject(create(assignSeats(room.config)))");
