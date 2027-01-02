// Multiplayer service clocks. This module deliberately has no Date.now,
// storage, engine mutation, browser state, or spectator dependencies.
import {legal,project} from "../src/rules/engine.js";
import {chooseBot} from "../src/bot.js";
import {decision} from "../src/schedule.js";
import {prosperityMap} from "../src/prosperity-maps.js";

export const MAIN_MS=300000, ROLL_MS=10000, RESPONSE_MS=30000, BONUS_MS=30000;
const setupPhases=new Set(["station","initialHabitat","initialDepot","initialRoad","initialRover"]);
const noBonus=new Set(["start","roll","offer","counter","accept","reject","decline","cancel","settle","end",
  "discoveryEndMovement","discoverySelectRover","discoveryFinishRover","invasionFinish","freightFinish","supplyExchange"]);
const pass=a=>a.target==="done"||a.target==="pass"||a.token==="pass"||a.type==="carrierBid"&&a.oxygen===0&&a.food===0;
const phaseOnly=a=>noBonus.has(a.type)||pass(a);
function turnKey(s,old,before,command){
  // Setup can include consecutive snake placements by the same seat; queue
  // consumption (not only actor/turn) identifies the new placement turn.
  if(s.phase==="start")return "opening:"+s.active+":"+((command?.action.type==="start"||!old?.key?.startsWith("opening:"))?s.revision:old.key.split(":").at(-1));
  if(setupPhases.has(s.phase)){
    const family=s.phase==="station"?"station":s.discovery?.setup&&["initialRoad","initialRover"].includes(s.phase)?"routes":"structures";
    return "setup:"+family+":"+(family==="station"?s.stationBag.length:s.queue?.length??0)+":"+s.active;
  }
  if(old?.key?.startsWith("setup:")&&before&&s.active===before.active&&s.turn===before.turn&&s.phase!=="roll")return old.key;
  if(old?.key?.startsWith("setup:")&&!before&&s.phase!=="roll")return old.key;
  return "turn:"+s.turn+":"+s.active+":"+(s.role??"single");
}
function mandatorySeats(s){
  if(s.phase==="discard")return Object.keys(s.owed??{}).filter(k=>s.owed[k]>0).map(k=>[Number(k),"discard"]);
  if(s.phase==="hub")return Object.keys(s.claims?.owed??{}).filter(k=>s.claims.owed[k]>0).map(k=>[Number(k),"hub"]);
  if(["prosperity","progress","decision","effect","retreat"].includes(s.phase)){
    const id=decision(s), key=({prosperity:s.prosperityFlow?.queue?.[0]?.id,progress:s.progressFlow?.id,decision:s.decisions?.pending?.queue?.[0]?.id,effect:s.effects?.queue?.[0]?.id,retreat:s.retreat?.unit?.id})[s.phase]??s.revision;
    return [[id,s.phase+":"+key]];
  }
  return [];
}
function budget(clock,now){return clock.deadline===null?clock.remaining:Math.max(0,clock.deadline-now);}
function freeze(clock,now){if(clock.deadline!==null){clock.remaining=budget(clock,now);clock.deadline=null;}}
function resume(clock,now){if(clock.deadline===null){clock.deadline=now+clock.remaining;}}
function add(clock,now){
  const remaining=Math.min(MAIN_MS,budget(clock,now)+BONUS_MS);
  if(clock.deadline===null)clock.remaining=remaining;
  else clock.deadline=now+remaining;
}
const completeTrade=(before,s)=>s.lastTrade?.revision===s.revision&&s.lastTrade?.revision!==before.lastTrade?.revision;
function supplyExchangeChoice(before,action){
  return action.type==="progressChoose"&&before.progressFlow?.card==="supply-exchange";
}
function completeSupplyExchange(before,s,command){
  const flow=before.progressFlow;
  if(!supplyExchangeChoice(before,command.action)||flow.kind!=="return-commodity"||flow.owner!==before.active||command.actor!==flow.actor)return false;
  // A valid engine return-commodity commit transfers one card each way.
  // Verify both hands actually changed; opening, choosing and cancelling do
  // not count, even when a continuation/choice serial is newly generated.
  return [flow.owner,flow.actor].every(id=>JSON.stringify(before.players[id].hand)!==JSON.stringify(s.players[id].hand));
}
function actualChange(before,s){
  // Exclude revision, audit history and derivable event markers. All remaining
  // canonical game state is deterministic and never contains timer metadata.
  const strip=({revision,log,lastAward,lastRoll,lastTrade,...rest})=>rest;
  return JSON.stringify(strip(before))!==JSON.stringify(strip(s));
}
// Loading/unloading is useful even without spending MP, but a single
// physical token cannot repeatedly refill the same logical turn. IDs are
// canonical cargo identities; a swap considers both holds before the step.
function cargoTimeCredit(clock,before,action){
  if(!["discoveryTransfer","discoverySwap"].includes(action.type))return true;
  const rover=before.discovery?.rovers[action.rover],depot=before.discovery?.depots[action.vertex];
  if(!rover||!depot)return false;
  const moved=action.type==="discoverySwap"?[...rover.cargo,...depot.cargo]:
    (action.from==="rover"?rover.cargo:depot.cargo).filter(c=>c.id===action.cargo);
  const credited=new Set(clock.creditedCargo??[]);
  let novel=false;
  for(const item of moved)if(!credited.has(item.id)){credited.add(item.id);novel=true;}
  // Array, not Set: persisted as part of the private Match timer snapshot.
  // Record novelty even when the budget is already at its cap.
  if(novel)clock.creditedCargo=[...credited];
  return novel;
}
export function reconcileTimers(previous,s,now,isHuman,{before,command,automatic=false}={}){
  const t=previous??{key:null,main:null,roll:null,mandatory:{},trade:{},offerRevision:null};
  if(s.phase==="finished")return {key:null,main:null,roll:null,mandatory:{},trade:{},offerRevision:null};
  const key=turnKey(s,t,before,command),changed=key!==t.key;
  if(changed){t.key=key;t.main=null;t.roll=null;t.mandatory={};t.trade={};t.offerRevision=null;}
  const active=s.active, human=isHuman(active);
  if(!human){t.main=null;t.roll=null;}
  else{
    const rolled=command?.action.type==="roll"||!!before&&s.lastRoll?.revision===s.revision&&s.lastRoll?.revision!==before.lastRoll?.revision;
    // A pre-roll Control progress card remains within the same roll clock,
    // even while making its required choice. Actual roll starts main budget.
    const preRoll= s.phase==="start"||s.phase==="roll"||(!changed&&t.roll&&!rolled);
    if(preRoll&&!t.main){if(!t.roll)t.roll={actor:active,remaining:ROLL_MS,deadline:now+ROLL_MS};}
    else {
      t.roll=null;
      if(!t.main)t.main={actor:active,remaining:MAIN_MS,deadline:now+MAIN_MS,expired:false,awayMove:false};
    }
  }
  const blockers=mandatorySeats(s).filter(([id])=>id!==active);
  const mandatory={};
  for(const [id,kind] of blockers)if(isHuman(id)){
    const old=t.mandatory[id];mandatory[id]=old?.key===kind?old:{actor:id,key:kind,deadline:now+RESPONSE_MS};
  }
  t.mandatory=mandatory;
  if(t.roll){if(blockers.length)freeze(t.roll,now);else resume(t.roll,now);}
  if(s.phase==="trade"&&s.offer){
    if(t.offerRevision===null||command?.action.type==="offer")t.offerRevision=s.revision;
    const trade={};
    for(const p of s.players)if(p.id!==active&&isHuman(p.id)&&!s.offer.responses[p.id])trade[p.id]=t.trade[p.id]??{actor:p.id,deadline:now+RESPONSE_MS};
    t.trade=trade;
  }else{t.trade={};t.offerRevision=null;}
  if(t.main){
    const c=command?.action;
    if(!changed&&before&&command&&!t.main.expired&&budget(t.main,now)>0){
      // An actual transfer earns the offerer's bonus once, including a bot
      // accept or an accepted offer released by another recipient's timeout.
      // Automated choices, rejected offers and expired clocks earn no time.
      if(completeTrade(before,s)||completeSupplyExchange(before,s,command)||!automatic&&isHuman(command.actor)&&command.actor===active&&!phaseOnly(c)&&!supplyExchangeChoice(before,c)&&actualChange(before,s)&&cargoTimeCredit(t.main,before,c))add(t.main,now);
    }
    if(blockers.length)freeze(t.main,now);
    else if(!t.main.expired)resume(t.main,now);
  }
  return t;
}
export function nextTimerDeadline(t,s,isHuman=()=>true){
  if(!t)return Infinity;
  if(s&&t.main?.expired&&isHuman(t.main.actor)&&!mandatorySeats(s).some(([id])=>id!==s.active))return 0;
  return Math.min(t.main?.deadline??Infinity,t.roll?.deadline??Infinity,
    ...Object.values(t.mandatory??{}).map(c=>c.deadline),...Object.values(t.trade??{}).map(c=>c.deadline));
}
function pay(s,id,n,keys){
  const result={};
  for(const k of keys){const available=s.players[id].hand[k]??0,take=Math.min(n,available);if(take){result[k]=take;n-=take;}}
  if(n)throw Error("Timer cannot fulfill required payment");
  return result;
}
export function defaultTimerAction(s,id,{oneMove=false}={}){
  const actions=legal(s,id);
  if(!actions.length)return null;
  const first=type=>actions.find(a=>a.type===type);
  if(s.phase==="trade")return first(id===s.active?"cancel":"reject");
  if(s.phase==="discard")return {...first("discard"),pay:pay(s,id,s.owed[id],Object.keys(s.players[id].hand))};
  if(first("progressBundle"))return {...first("progressBundle"),pay:pay(s,id,s.progressFlow.quantity,s.progressFlow.targets)};
  if(oneMove&&["action","movement"].includes(s.phase)){
    // A disconnected seat gets at most one legal bot decision. Never open
    // a new negotiation or select a rover solely to extend the expired turn.
    const a=chooseBot(project(s,id),id,"Easy",{steps:0,offered:true},()=>0.5);
    const substantive=x=>x&&!phaseOnly(x)&&!["discoveryBoost","freightFood","batch"].includes(x.type);
    if(substantive(a))return a;
    const fallback=actions.find(substantive);if(fallback)return fallback;
  }
  // Skip every optional branch before taking a forced legal continuation.
  // Invasion moves must vacate the post before finish becomes available;
  // Discovery transit/pending reveal exposes only required destinations.
  if(first("invasionMove")&&!first("invasionFinish")){
    const map=prosperityMap(s.config,s.layout),posts=new Set(map.graph.tiles.filter(t=>map.public.guardianPosts.includes(t.id)).flatMap(t=>t.sides));
    const required=actions.filter(a=>a.type==="invasionMove"&&posts.has(a.from));
    return required.find(a=>!a.boost&&!a.displace)??required.find(a=>!a.displace)??required[0]??actions[0];
  }
  return first("end")??first("discoveryEndMovement")??first("roll")??first("start")??
    first("freightFinish")??first("invasionFinish")??actions.find(pass)??actions.find(a=>a.type==="effectChoose"&&a.target==="secure")??first("progressDiscard")??actions[0];
}
export function dueTimerAction(t,s,now,isHuman,isDisconnected=()=>false){
  if(!t||s.phase==="finished")return null;
  const due=[];
  // At an exact tie, expiry of the main offering clock wins; a late accept
  // or auto-reject cannot complete a trade beyond the offerer's deadline.
  const mainDeadline=t.main?.deadline;
  if(mainDeadline!==null&&mainDeadline!==undefined&&mainDeadline<=now){
    const priorTrade=Object.values(t.trade).filter(c=>c.deadline<mainDeadline&&isHuman(c.actor)).sort((a,b)=>a.deadline-b.deadline||a.actor-b.actor)[0];
    if(priorTrade){const action=legal(s,priorTrade.actor).find(a=>a.type==="reject");if(action)return {actor:priorTrade.actor,action,reason:"trade"};}
    t.main.expired=true;t.main.deadline=null;t.main.remaining=0;
  }
  if(t.main?.expired&&!mandatorySeats(s).some(([id])=>id!==s.active)&&isHuman(t.main.actor)){
    const id=t.main.actor;
    const oneMove=isDisconnected(id)&&!t.main.awayMove&&s.phase!=="trade";
    const action=defaultTimerAction(s,id,{oneMove});
    if(action){if(oneMove)t.main.awayMove=true;return {actor:id,action,reason:"main"};}
  }
  if(t.roll&&t.roll.deadline!==null&&t.roll.deadline<=now&&isHuman(t.roll.actor)){
    const action=defaultTimerAction(s,t.roll.actor);if(action)due.push({...t.roll,action,reason:"roll"});
  }
  for(const c of Object.values(t.mandatory))if(c.deadline<=now&&isHuman(c.actor)){
    const action=defaultTimerAction(s,c.actor);if(action)due.push({...c,action,reason:"mandatory"});
  }
  for(const c of Object.values(t.trade))if(c.deadline<=now&&isHuman(c.actor)){
    const action=legal(s,c.actor).find(a=>a.type==="reject");if(action)due.push({...c,action,reason:"trade"});
  }
  const next=due.sort((a,b)=>a.deadline-b.deadline||a.actor-b.actor)[0];
  return next?{actor:next.actor,action:next.action,reason:next.reason}:null;
}
export function privateTimer(t,seat,now){
  if(!t||!Number.isInteger(seat))return null;
  const c=t.mandatory[seat]??t.trade[seat]??(t.roll?.actor===seat?t.roll:t.main?.actor===seat?t.main:null);
  if(!c)return null;
  const kind=c===t.mandatory[seat]?"mandatory":c===t.trade[seat]?"trade":c===t.roll?"roll":"main";
  return {kind,deadline:c.deadline,remaining:budget(c,now),frozen:c.deadline===null,serverNow:now};
}
