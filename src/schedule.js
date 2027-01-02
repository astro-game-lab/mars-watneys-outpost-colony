// Public decisions, plus bounded turn memory independent of the hidden state.
export const botDelay = (phase) => (phase === "trade" ? 700 : 1000);
export function decision(view) {
  if(view.phase==="prosperity")return view.prosperityPhase?.actor??view.prosperityFlow?.queue[0]?.actor??view.active;
  if(view.phase==="effect")return view.effect?.actor??view.effects.queue[0].actor;
  if(view.phase==="progress")return view.progressChoice?.actor??view.progressFlow.actor;
  if(view.phase==="decision")return view.choice?.actor??view.decisions.pending.queue[0].actor;
  if(view.phase==="retreat")return view.retreat.unit.owner;
  if (view.phase === "hub") return view.recipients?.[0] ?? Number(Object.keys(view.claims.owed)[0]);
  if (view.phase === "discard") return Number(Object.keys(view.owed)[0]);
  if (view.phase === "trade") {
    const pending = view.players.find(
      (p) => p.id !== view.active && !view.offer.responses[p.id],
    );
    if (pending) return pending.id;
  }
  return view.active;
}
export function advance(memory, action) {
  if (action.type === "end" || action.type === "discoveryEndMovement") return { steps: 0, offered: false };
  return {
    steps: memory.steps + 1,
    offered: memory.offered || action.type === "offer",
  };
}
export const emptyTurn = () => ({ steps: 0, offered: false });

// Foreground live polling only. Bot deadlines are independent.
export function pollDelay(config,phase,paused=false){
  const frontier=["frontier","ascendancy","dominion"].includes(config.gameType);
  if(phase==="trade")return frontier?1300:1100;
  return paused?4000:frontier?2100:1800;
}
