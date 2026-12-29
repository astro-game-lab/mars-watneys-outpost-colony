import { simulate } from "./simulate.js";
import { levels } from "../src/bot.js";
for (const seats of [3, 4, 5, 6])
  for (const level of [...levels, "Mixed"]) {
    const runs = Array.from({ length: Number(process.argv[2] || 4) }, (_, i) =>
      simulate(seats, level, Number(process.argv[3] || 100) + i),
    );
    const avg = (k) =>
      Math.round(runs.reduce((n, r) => n + r[k], 0) / runs.length);
    console.log(
      seats,
      level,
      runs.length,
      avg("turns"),
      avg("commands"),
      Math.max(...runs.map((r) => r.turns)),
      Math.ceil(Math.max(...runs.map((r) => r.peak))),
      runs.map((r) => r.winner[0]).join(""),
    );
  }
