import { validBundle, holds } from "./actions.js";
import { types as basicTypes, count } from "./world.js";

// Partition the payment into permitted units. Memoize impossible suffixes so
// mixed rates (including 3+3 vs 2+4) never require greedy guesses.
export function quote(actions, hand, give, want, seats = 3, ledger) {
  const types = ledger?.keys ?? basicTypes;
  if (
    !validBundle(give, seats, ledger) ||
    !validBundle(want, seats, ledger) ||
    !holds(hand, give) ||
    types.some((k) => give[k] && want[k]) ||
    count(want) * 2 > count(give)
  )
    return null;
  const units = actions.filter((a) => a.type === "exchange");
  const requested = types.flatMap((k) => Array(want[k] || 0).fill(k));
  const left = { ...give },
    failed = new Set();
  function search(i) {
    const key = [i, ...types.map((k) => left[k] || 0)].join();
    if (failed.has(key)) return null;
    const pay = types.find((k) => left[k]);
    if (!pay) return i === requested.length ? [] : null;
    for (const unit of units) {
      if (
        unit.give !== pay ||
        unit.take !== requested[i] ||
        unit.rate > left[pay]
      )
        continue;
      left[pay] -= unit.rate;
      const rest = search(i + 1);
      left[pay] += unit.rate;
      if (rest) return [unit, ...rest];
    }
    failed.add(key);
    return null;
  }
  return search(0);
}
