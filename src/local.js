import {usesProgress} from "./v4-profiles.js";
import {ledgerFor} from "./profiles.js";
import { create, step, project } from "./rules/engine.js";
import { quote } from "./rules/exchange.js";

// Trusted local test table. Only this adapter holds authoritative state.
// A transport can return the same projected snapshots and accept envelopes.
export function local(config) {
  let state = create(config);
  return {
    view: (seat) => project(state, seat),
    submit(command) {
      state = step(state, command);
      return project(state, command.actor);
    },
    quote(seat, give, want) {
      const view = project(state, seat);
      const units = quote(
        view.actions,
        view.players[seat].hand,
        give,
        want,
        view.config.seats,
        usesProgress(view)?ledgerFor(view.config):undefined,
      );
      if (!units || Object.entries(want).some(([k, n]) => state.bank[k] < n))
        return null;
      return units;
    },
  };
}

export { decision } from "./schedule.js";
