// Static geometry adapter. The existing board generators use different
// storage containers; all commands can read one canonical interface without
// changing either generator or serializing any graph into mutable state.
const cache=new WeakMap();
const indexed=x=>typeof x?.get==="function"&&typeof x?.values==="function";
const list=x=>indexed(x)?[...x.values()]:Object.values(x);
const lookup=(x,id)=>indexed(x)?x.get(id):Object.hasOwn(x,id)?x[id]:undefined;
const freezeArray=x=>Object.freeze([...x]);

export function topologyView(graph){
  if(!graph||!Array.isArray(graph.tiles)||!graph.vertices||!graph.edges)
    throw Error("Invalid topology");
  if(cache.has(graph))return cache.get(graph);
  const vertices=list(graph.vertices),edges=list(graph.edges);
  const tiles=new Map(graph.tiles.map(t=>[t.id,t]));
  const incident=Object.fromEntries(vertices.map(v=>[v.id,[]]));
  for(const edge of edges){
    if(edge.ends.length!==2||edge.ends.some(v=>!Object.hasOwn(incident,v)))
      throw Error("Invalid topology edge");
    for(const v of edge.ends)incident[v].push(edge);
  }
  for(const id of Object.keys(incident))Object.freeze(incident[id]);
  const boundary=freezeArray(graph.perimeter??edges.filter(e=>e.tiles.length===1).map(e=>e.id));
  const view=Object.freeze({
    tiles:freezeArray(graph.tiles),vertices:freezeArray(vertices),edges:freezeArray(edges),boundary,
    initial:freezeArray(graph.initial??vertices.map(v=>v.id)),
    markers:freezeArray(graph.markers??[]),
    vertex:id=>lookup(graph.vertices,id),
    edge:id=>lookup(graph.edges,id),
    tile:id=>tiles.get(id),
    incident:id=>Object.hasOwn(incident,id)?incident[id]:Object.freeze([]),
    neighbors:id=>freezeArray((tiles.get(id)?.sides??[]).flatMap(e=>
      (lookup(graph.edges,e)?.tiles??[]).filter(t=>t!==id))),
  });
  cache.set(graph,view);
  return view;
}

// Terrain changes never alter IDs, incidence or the map layout.
export function terrainView(state,graph){
  const topo=topologyView(graph), tiles=new Map(state.tiles.map(t=>[t.id,t]));
  if(tiles.size!==topo.tiles.length||topo.tiles.some(t=>!tiles.has(t.id)))
    throw Error("Invalid terrain state");
  return Object.freeze({
    topology:topo,tile:id=>tiles.get(id),
    land:id=>{const t=tiles.get(id);return !!t&&!["open","unknown"].includes(t.resource);},
    productive:id=>{const t=tiles.get(id);return !!t&&Number.isInteger(t.number)&&
      !["open","unknown","B","barren"].includes(t.resource);},
  });
}
