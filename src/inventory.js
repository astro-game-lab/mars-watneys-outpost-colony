// Aggregate terrain, disc and station counts.
const rows = {
  "1-3": {"page": "B4", "stations": [5, 3], "all": [[13, 2, 4, 3, 5, 4, 4, 0], [1, 2, 3, 3, 2, 3, 2, 3, 2, 1]]},
  "1-4": {"page": "B5", "stations": [5, 4], "all": [[14, 2, 5, 5, 5, 5, 5, 1], [2, 3, 3, 3, 3, 3, 3, 3, 3, 1]]},
  "2-3": {"page": "B6", "stations": [5, 4], "all": [[15, 0, 4, 4, 4, 4, 4, 0], [1, 2, 2, 3, 2, 2, 3, 2, 2, 1]]},
  "2-4": {"page": "B7", "stations": [5, 4], "all": [[12, 0, 4, 5, 5, 5, 4, 0], [1, 2, 3, 3, 2, 2, 3, 3, 3, 1]]},
  "3-3": {"page": "B8", "stations": [5, 3], "visible": [[16, 0, 2, 4, 4, 2, 2, 0], [0, 1, 1, 2, 2, 2, 2, 1, 2, 1]], "hidden": [[2, 2, 2, 1, 1, 2, 2, 0], [0, 2, 1, 1, 1, 1, 1, 1, 1, 1]]},
  "3-4": {"page": "B9", "stations": [5, 4], "visible": [[13, 0, 3, 4, 4, 3, 3, 0], [1, 2, 2, 2, 2, 2, 2, 2, 1, 1]], "hidden": [[2, 2, 2, 1, 1, 2, 2, 0], [0, 1, 1, 1, 1, 1, 1, 1, 2, 1]]},
  "4-3": {"page": "B10", "stations": [5, 3], "all": [[10, 2, 3, 5, 4, 4, 4, 3], [1, 2, 3, 3, 3, 3, 3, 2, 1, 1]]},
  "4-4": {"page": "B11", "stations": [5, 4], "all": [[12, 2, 5, 5, 5, 5, 5, 3], [1, 3, 3, 3, 3, 3, 3, 3, 3, 2]]},
  "5-3/4": {"page": "B12", "stations": [5, 1], "all": [[19, 2, 5, 5, 5, 5, 5, 3], [1, 2, 2, 2, 2, 2, 2, 2, 2, 1]]},
  "6-3/4": {"page": "B14", "stations": [5, 4], "all": [[18, 2, 3, 4, 4, 5, 4, 2], [2, 3, 3, 3, 3, 3, 3, 3, 3, 2]]},
  "7-3/4": {"page": "B17", "stations": [5, 3], "all": [[19, 2, 5, 5, 5, 5, 5, 3], [1, 2, 3, 3, 3, 3, 3, 3, 2, 1]]},
  "8-3/4": {"page": "B19", "stations": [5, 4], "all": [[19, 2, 5, 5, 5, 5, 5, 3], [2, 3, 3, 3, 3, 3, 3, 3, 3, 1]]},
  "9-3/4": {"page": "B20", "stations": [5, 5], "all": [[19, 0, 4, 5, 5, 5, 4, 0], [1, 3, 3, 3, 2, 2, 3, 3, 2, 1]]},
  "1-5/6": {"page": "E4", "stations": [6, 5], "all": [[16, 3, 7, 7, 7, 7, 7, 2], [3, 4, 4, 4, 4, 4, 4, 4, 4, 3]]},
  "2-5/6": {"page": "E5", "stations": [6, 5], "all": [[24, 0, 6, 7, 7, 6, 6, 0], [2, 3, 4, 4, 4, 3, 4, 4, 2, 2]]},
  "3-5/6": {"page": "E6", "stations": [6, 5], "visible": [[14, 0, 5, 5, 5, 5, 4, 0], [1, 2, 3, 2, 3, 3, 3, 3, 2, 2]], "hidden": [[3, 3, 2, 2, 2, 2, 3, 1], [2, 2, 1, 2, 1, 1, 1, 1, 2, 1]]},
  "4-5/6": {"page": "E7", "stations": [6, 5], "all": [[20, 3, 7, 7, 7, 7, 7, 5], [3, 4, 4, 4, 4, 4, 4, 4, 4, 3]]},
  "5-5/6": {"page": "E8", "stations": [5, 3], "all": [[22, 3, 7, 7, 7, 7, 6, 4], [1, 4, 4, 4, 3, 3, 3, 3, 3, 1]]},
  "6-5/6": {"page": "E9", "stations": [6, 5], "all": [[24, 2, 4, 6, 5, 6, 5, 4], [3, 4, 4, 4, 4, 4, 4, 4, 4, 3]]},
  "7-5/6": {"page": "E10", "stations": [5, 4], "all": [[26, 4, 4, 6, 6, 5, 7, 5], [1, 4, 4, 4, 4, 4, 3, 3, 4, 1]]},
  "8-5/6": {"page": "E11", "stations": [6, 5], "all": [[24, 3, 6, 7, 7, 6, 6, 4], [2, 3, 4, 4, 4, 4, 4, 4, 4, 2]]},
  "9-5/6": {"page": "E12", "stations": [6, 5], "all": [[21, 4, 7, 7, 7, 7, 7, 3], [2, 3, 4, 5, 5, 5, 5, 4, 4, 2]]},
};

const terrain = ["open","hub","M","P","O","F","W","barren"];
const rolls = [2,3,4,5,6,8,9,10,11,12];
function expand(keys, counts) {
  return keys.flatMap((key,i) => Array(counts[i]).fill(key));
}
function bag([tiles, discs]) {
  return { terrain: expand(terrain,tiles), numbers: expand(rolls,discs) };
}

export function inventoryFor(index, seats) {
  const large = seats > 4;
  const group = large ? "5/6" : index > 4 ? "3/4" : seats;
  const row = rows[index+"-"+group];
  if (!row || ![3,4,5,6].includes(seats)) throw Error("Unknown inventory");
  const visible = bag(row.all ?? row.visible);
  const concealed = row.hidden ? bag(row.hidden) : null;
  const extras = {
    5: { edgePoints:large?10:8, edgeCards:large?6:4 },
    6: { researchSites:large?12:8, dataPerSite:5, reserve:10 },
    7: { outposts:seats, counters:3*seats, omit:seats===3?"white":seats===5?"purple":null },
    8: { projects:large?7:5 },
  };
  return {
    source:row.page, visible, concealed, specials:extras[index] ?? {},
    stationRates:expand([2,3],row.stations),
    size:visible.terrain.length+(concealed?.terrain.length ?? 0),
    roverSupply:15, ready:false,
  };
}
