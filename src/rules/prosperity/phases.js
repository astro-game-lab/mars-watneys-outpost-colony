// A distinct serializable, actor-owned continuation for v5 mandatory work.
// Only modules that own a phase can calculate its legal payloads and resolve it.
export const newPhaseFlow=()=>({serial:0,queue:[],resume:null});
const kinds=new Set(['survey-replace','carrier-bid','carrier-vote','carrier-place',
  'invasion-retreat','invasion-deploy','invasion-capture','invasion-relocate','invasion-move','invasion-battle',
  'freight-move','freight-obstacle','freight-place-obstacle','credit-protection','direct-theft']);
const nextPhases=new Set(['action','end','roll','production','initialRoad','initialHabitat']);
export function beginPhases(flow,seats,actor,turn,resume,entries){
 if(flow?.queue?.length||flow?.resume!==null||!Number.isSafeInteger(flow?.serial)||
    !Number.isSafeInteger(turn)||!Number.isInteger(actor)||actor<0||actor>=seats||
    !nextPhases.has(resume)||![3,4,5,6].includes(seats)||!Array.isArray(entries)||!entries.length||entries.length>256)throw Error('Invalid Prosperity continuation');
 const queue=entries.map((entry,i)=>{
  if(!kinds.has(entry.kind)||!Number.isInteger(entry.actor)||entry.actor<0||entry.actor>=seats)throw Error('Invalid Prosperity phase');
  return {id:'prosperity-'+(flow.serial+i),kind:entry.kind,actor:entry.actor,turn,payload:structuredClone(entry.payload??null)};
 });
 return {serial:flow.serial+queue.length,queue,resume:{phase:resume,actor,turn}};
}
export const currentPhase=flow=>flow?.queue?.[0]??null;
export function completePhase(flow,actor,turn,id,choice,legal){
 const step=currentPhase(flow);
 if(!step||step.id!==id||step.actor!==actor||step.turn!==turn||
    !legal(step).some(x=>JSON.stringify(x)===JSON.stringify(choice)))throw Error('Invalid or stale Prosperity phase choice');
 const queue=flow.queue.slice(1),resume=queue.length?null:flow.resume;
 return {flow:{serial:flow.serial,queue,resume:queue.length?flow.resume:null},step:structuredClone(step),resume,choice:structuredClone(choice)};
}
export function phaseProjection(flow,viewer){
 const p=currentPhase(flow);if(!p)return null;
 return {id:p.id,kind:p.kind,actor:p.actor,turn:p.turn};
}
