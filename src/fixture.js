export { terrains } from "./art.js";
export const layout = "PFWMOFPOWBPMFOPWMOF";
export const numbers = [
  5,
  2,
  6,
  3,
  8,
  10,
  9,
  12,
  11,
  null,
  4,
  8,
  10,
  9,
  4,
  5,
  6,
  3,
  11,
];
export const stations = ["P", null, "W", null, "M", "O", null, "F", null];
export const players = [
  { id: "p1", name: "Vega", color: "#65f6eb", points: 2 },
  { id: "p2", name: "Atlas", color: "#ff8573", points: 1 },
  { id: "p3", name: "Nova", color: "#edd1ff", points: 2 },
  { id: "p4", name: "Luna", color: "#ffda59", points: 1 },
];
export function pieces(board) {
  return [9, 5, 13, 7].map((index, i) => ({
    owner: players[i].id,
    kind: i % 2 ? "Habitat" : "Outpost",
    vertex: board.tiles[index].corners[1],
    road: board.tiles[index].sides[1],
  }));
}
export const stationIndex = (i) => Math.floor((i * 30) / stations.length);
