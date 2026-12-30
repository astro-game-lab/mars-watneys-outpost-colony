// v4 serialized mandatory work. Private effects stay authoritative; public
// projection exposes only the current actor/kind and that actor's choices.
// Actual scenario modules supply legal targets and resolve each effect.
const kinds=new Set(["track","vertex","tile","edge","resource","bundle","player",
  "progress-card","pod","pod-choice","number-source","route","retreat","theft","dice"]);
const resumes=new Set(["start","initialHabitat","initialRoad","roll","action","secondary",
  "freeRoad","station","production","discard","pirate","progress","effect"]);
export function newContinuation(){return {serial:0,queue:[],resume:null};}
const plain=x=>x&&typeof x==="object"&&!Array.isArray(x);
export function queueEffects(flow,resume,effects,seats){
  if(!plain(flow)||flow.resume!==null||flow.queue.length||!resumes.has(resume)||
    ![3,4,5,6].includes(seats)||!Array.isArray(effects)||!effects.length||effects.length>256)
    throw Error("Invalid continuation");
  const serial=flow.serial;
  if(!Number.isSafeInteger(serial)||serial<0)throw Error("Invalid effect serial");
  const queue=effects.map((effect,i)=>{
    const {actor,kind,key,payload=null}=effect;
    if(!Number.isInteger(actor)||actor<0||actor>=seats||!kinds.has(kind)||
       typeof key!=="string"||!/^[a-z][a-z0-9-]{0,63}$/.test(key))
       throw Error("Invalid mandatory effect");
    return {id:"effect-"+(serial+i),actor,kind,key,payload:structuredClone(payload)};
  });
  return {serial:serial+queue.length,queue,resume};
}
export function currentEffect(flow){return flow.queue[0]??null;}
export function effectView(flow,viewer,legalTargets){
  const effect=currentEffect(flow);
  if(!effect)return null;
  const visible={id:effect.id,actor:effect.actor,kind:effect.kind};
  if(viewer===effect.actor)visible.targets=structuredClone(legalTargets(effect));
  return visible;
}
export function acceptEffect(flow,actor,id,target,legalTargets){
  const effect=currentEffect(flow);
  if(!effect||effect.actor!==actor||effect.id!==id||
    !legalTargets(effect).some(x=>JSON.stringify(x)===JSON.stringify(target)))
    throw Error("Invalid mandatory choice");
  const queue=flow.queue.slice(1);
  return {effect:structuredClone(effect),target:structuredClone(target),
    flow:{serial:flow.serial,queue,resume:queue.length?flow.resume:null},
    resume:queue.length?null:flow.resume};
}
