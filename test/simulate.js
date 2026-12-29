import { chooseBot, levels } from "../src/bot.js";
import { advance, decision, emptyTurn } from "../src/schedule.js";
import { create, step, project, replay } from "../src/rules/engine.js";
import { seeded, cmd, check, checkScores } from "./scenario.js";
import assert from "node:assert/strict";
export function simulate(seats, level, seed, verify = false) {
  const dice = seeded(seed),
    strategy = seeded(1337 + seed);
  const bots = Array.from({ length: seats }, (_, i) =>
    level === "Mixed" ? levels[(i + seed) % 3] : level,
  );
  let s = create(
    { seats, mode: seed % 2 ? "variable" : "fixed", fair: !!(seed & 2) },
    dice,
  );
  let memory = emptyTurn(),
    peak = 0;
  const moves = {};
  while (s.phase !== "finished" && s.turn < 700 && s.revision < 3500) {
    const id = decision(s),
      v = project(s, id);
    const t = performance.now();
    const a = chooseBot(
      v,
      id,
      bots[id],
      memory,
      () => strategy(2 ** 32) / 2 ** 32,
    );
    peak = Math.max(peak, performance.now() - t);
    moves[a.type] = (moves[a.type] || 0) + 1;
    s = step(s, cmd(s, a, id), dice);
    memory = advance(memory, a);
    if (verify) {
      check(s);
      checkScores(s);
    }
  }
  if (!s.players[s.winner])
    throw Error(
      JSON.stringify({
        level,
        seats,
        seed,
        turn: s.turn,
        points: s.players.map((p) => p.points),
        moves,
      }),
    );
  if (verify) assert.deepEqual(replay(JSON.parse(JSON.stringify(s))), s);
  return {
    bots,
    winner: bots[s.winner],
    turns: s.turn + 1,
    commands: s.revision,
    peak,
    moves,
  };
}
