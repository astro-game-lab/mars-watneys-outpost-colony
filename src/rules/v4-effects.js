import {currentEffect,effectView,acceptEffect} from "./continuation.js";
import {drainDraws} from "./progress.js";
import {requireRule} from "./world.js";
import {podTargets,podPreview,resolvePodEffect} from "./v4-pods.js";
import {numberCandidates,resolveNumberEffect} from "./v4-numbers.js";

// Choices are derived afresh from authoritative stock, never from a
// projected reward card identity or data supplied by a client.
function targets(s,e){
  if(e.key.startsWith("pod-"))return podTargets(s,e);
  if(e.key==="number-source")return numberCandidates(s,e.actor,e.payload.destination);
  switch(e.key){
    case "expedition-progress":return Object.keys(s.progressStock.piles).filter(k=>s.progressStock.piles[k].length>0);
    default:throw Error("Unknown scenario effect");
  }
}
export function effectActions(s,actor){
  const e=currentEffect(s.effects);
  return e?.actor===actor?targets(s,e).map(target=>({type:"effectChoose",choiceId:e.id,target})):[];
}
export function effectProjection(s,viewer){
 const view=effectView(s.effects,viewer,e=>targets(s,e)),effect=currentEffect(s.effects);
 if(view&&effect.actor===viewer&&effect.key==="pod-choice")view.reward=podPreview(s,effect);
 if(view&&effect.actor===viewer&&effect.key==="number-source")view.destination=effect.payload.destination;
 return view;
}
export function effectAction(s,actor,c){
  const result=acceptEffect(s.effects,actor,c.choiceId,c.target,e=>targets(s,e));
  s.effects=result.flow;
  if(result.effect.key.startsWith("pod-"))return resolvePodEffect(s,result.effect,c.target);
  if(result.effect.key==="number-source")return resolveNumberEffect(s,result.effect,c.target);
  switch(result.effect.key){
    case "expedition-progress":
      requireRule(result.resume,"Invalid expedition continuation");
      s.draws.push({actor,track:c.target});
      if(!drainDraws(s,result.resume))s.phase=result.resume;
      break;
    default:throw Error("Unknown scenario effect");
  }
}
