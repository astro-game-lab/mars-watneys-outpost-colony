// Integer lattice: x in half-widths, y in half-radii. Clockwise from north.
const offsets = [
  [0, -2],
  [1, -1],
  [1, 1],
  [0, 2],
  [-1, 1],
  [-1, -1],
];

export const smallRows = Object.freeze([3, 4, 5, 4, 3]);
export const largeRows = Object.freeze([3, 4, 5, 6, 5, 4, 3]);

export function topology(rows = smallRows) {
  const radius = (rows.length - 1) / 2;
  const slots = rows.flatMap((width, i) =>
    Array.from({ length: width }, (_, col) => [2 * col - width + 1, i - radius]),
  );
  return compileSlots(slots, Math.floor(rows[0] / 2));
}

// [x in half-widths, row]. Either parity is valid, but never mix lattices.
// Input order defines stable iteration and the first side of each boundary.
export function compileSlots(slots, north = null) {
  if (!Array.isArray(slots) || !slots.length) throw Error("Empty board");
  const tiles = [], vertices = new Map(), edges = new Map(), seen = new Set();
  let parity;
  for (const slot of slots) {
    if (!Array.isArray(slot) || slot.length !== 2 ||
        !slot.every(n => Number.isSafeInteger(n) && Math.abs(n) < 1e6))
      throw Error("Invalid coordinate");
    const [x, r] = slot;
    parity ??= (x - r) & 1;
    if (((x - r) & 1) !== parity) throw Error("Mixed lattice");
    const q = Math.ceil((x - r) / 2), y = 3 * r, id = "t" + q + "," + r;
    if (seen.has(id)) throw Error("Duplicate coordinate");
    seen.add(id);
    const corners = offsets.map(([dx, dy]) => {
      const key = "v" + (x + dx) + "," + (y + dy);
      if (!vertices.has(key))
        vertices.set(key, { id: key, x: x + dx, y: y + dy, tiles: [] });
      vertices.get(key).tiles.push(id);
      return key;
    });
    const sides = corners.map((a, i) => {
      const ends = [a, corners[(i + 1) % 6]].sort();
      const key = "e" + ends.join("/");
      if (!edges.has(key)) edges.set(key, { id: key, ends, tiles: [] });
      edges.get(key).tiles.push(id);
      return key;
    });
    tiles.push({ id, x, y, corners, sides });
  }
  const pending = new Set([...edges.values()].filter(e => e.tiles.length === 1));
  const at = new Map();
  for (const edge of pending) for (const v of edge.ends) {
    if (!at.has(v)) at.set(v, []);
    at.get(v).push(edge);
  }
  const perimeter = [], boundaries = [];
  while (pending.size) {
    const start = !boundaries.length && north !== null
      ? tiles[north]?.corners[0] : pending.values().next().value.ends[0];
    let v = start;
    const loop = [];
    do {
      const edge = at.get(v)?.find(e => pending.has(e));
      if (!edge) throw Error("Broken perimeter");
      pending.delete(edge);
      loop.push(edge.id);
      v = edge.ends.find(id => id !== v);
    } while (v !== start);
    boundaries.push(loop);
    perimeter.push(...loop);
  }
  const graph = { tiles, vertices, edges, perimeter };
  if (north === null) graph.boundaries = boundaries;
  return graph;
}
