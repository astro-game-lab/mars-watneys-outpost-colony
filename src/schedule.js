// Public decisions, plus bounded turn memory independent of the hidden state.
export const botDelay = (phase) => (phase === "trade" ? 700 : 1000);
export function decision(view) {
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
  if (action.type === "end") return { steps: 0, offered: false };
  return {
    steps: memory.steps + 1,
    offered: memory.offered || action.type === "offer",
  };
}
export const emptyTurn = () => ({ steps: 0, offered: false });

// Foreground live polling only. Bot deadlines are independent.
export function pollDelay(config,phase,paused=false){
  const frontier=config.gameType==="frontier";
  if(phase==="trade")return frontier?1300:1100;
  return paused?4000:frontier?2100:1800;
}
