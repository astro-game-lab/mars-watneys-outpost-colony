// Supply policy is separate from the eventual card catalogue and effects.
// Only the server (or the local solo controller) holds this object.
import {requireRule,shuffle} from "./world.js";

export function stock(definitions,seats,draw) {
  requireRule([3,4,5,6].includes(seats),"Invalid players");
  const cards={}, piles={};
  for (const {key,pile,copies,publicAward=false} of definitions){
    requireRule([key,pile].every(k=>typeof k==="string" && /^[a-z][a-z0-9-]*$/.test(k) &&
      !Object.hasOwn(Object.prototype,k)) && Number.isSafeInteger(copies) &&
      copies>0 && copies<=128 && typeof publicAward==="boolean","Invalid card definition");
    const ids=piles[pile]??=[];
    for(let n=0;n<copies;n++){
      const id=key+":"+n;
      requireRule(!cards[id],"Duplicate card definition");
      cards[id]={pile,key,publicAward};
      ids.push(id);
    }
  }
  for(const k of Object.keys(piles))piles[k]=shuffle(piles[k],draw);
  const players=Array.from({length:seats},()=>({privateIds:[],awards:[]}));
  return {cards,piles,players};
}

export function stockView(state,viewer){
  return state.players.map(({privateIds,awards},id)=>({
    held:privateIds.length,awards:awards.map(k=>state.cards[k].key),
    ...(viewer===id?{hand:privateIds.map(k=>({id:k,key:state.cards[k].key}))}:{})
  }));
}

export function deal(state,actor,pile){
  requireRule(Number.isInteger(actor)&&state.players[actor] && typeof pile==="string" &&
    Object.hasOwn(state.piles,pile),"Invalid draw");
  const id=state.piles[pile].shift();
  if(id===undefined)return false;
  const p=state.players[actor];
  (state.cards[id].publicAward?p.awards:p.privateIds).push(id);
  return true;
}

export function release(state,actor,id){
  requireRule(Number.isInteger(actor)&&state.players[actor],"Invalid seat");
  const ids=state.players[actor].privateIds;
  const index=ids.indexOf(id);
  requireRule(index!==-1,"Unavailable card");
  ids.splice(index,1);
  state.piles[state.cards[id].pile].push(id);
}

export function excess(state,active,limit,ending=false){
  requireRule(Number.isInteger(limit)&&limit>=0&&Number.isInteger(active)&&
    state.players[active],"Invalid limit or active player");
  const result=[];
  for(let i=0;i<state.players.length;i++){
    const actor=(active+i)%state.players.length;
    const n=state.players[actor].privateIds.length-limit;
    if(n>0&&(actor!==active||ending))result.push({actor,n});
  }
  return result;
}
