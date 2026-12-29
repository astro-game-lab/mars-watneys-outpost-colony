import { finish } from "./scenario.js";
for (const seats of [3, 4])
  for (const mode of ["fixed", "variable"]) console.log(finish(seats, mode));
