// Display-only English count agreement, including signed deltas.
// Callers provide irregular plural forms explicitly.
export const countNoun=(n,singular,plural=singular+"s")=>Math.abs(n)===1?singular:plural;
export const countLabel=(n,singular,plural)=>n+" "+countNoun(n,singular,plural);
