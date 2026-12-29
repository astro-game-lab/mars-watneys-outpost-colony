import test from "node:test";
import assert from "node:assert/strict";
import { scenarios, options, resolveProfile } from "../src/profiles.js";
import { dealInventory, generateLands, coastOptions, acceptsNumber } from "../src/setup.js";
const rng = seed => n => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)%n;
const select = (i,seats,mode="variable") => resolveProfile({
  seats,mode,gameType:"frontier",scenarioId:scenarios[i-1].id,
});
const sorted = a => a.toSorted();
const sizes = [[35,42,56],[35,35,56],[42,42,56],[35,42,63],[49,49,63],
  [42,42,56],[49,49,63],[49,49,63],[42,42,63]];
test("all inventory and layout combinations, 64 seeds per selection", () => {
  let count=0;
  for (let i=1;i<=9;i++) for (const seats of [3,4,5,6])
    for (const mode of options("frontier",seats,scenarios[i-1].id)) {
      const p=select(i,seats,mode), b=p.board;
      count++;
      assert.equal(b.size,sizes[i-1][Math.min(2,seats-3)]);
      assert.equal(b.concealed?.terrain.length ?? 0,i===3?(seats>4?18:12):0);
      assert.equal(b.concealed?.numbers.length ?? 0,i===3?(seats>4?14:10):0);
      assert.throws(()=>b.visible.numbers.pop());
      assert.throws(()=>b.stationRates.push(2));
      for(let seed=0;seed<64;seed++){
        const a=dealInventory(p,rng(seed));
        assert.deepEqual(a,dealInventory(p,rng(seed)));
        for(const key of ["visible","concealed"]) if(b[key]){
          for(const field of ["terrain","numbers"])
            assert.deepEqual(sorted(a[key][field]),sorted(b[key][field]));
        }
        if(mode==="fixed") assert.deepEqual(a.visible,b.visible);
      }
    }
  assert.equal(count,50);
});

test("number restrictions depend on profile and site",()=>{
  assert.equal(acceptsNumber(select(2,3),"P",12),false);
  assert.equal(acceptsNumber(select(3,4),"M",6,[8]),true);
  assert.equal(acceptsNumber(select(1,4),"M",6,[8]),false);
  assert.equal(acceptsNumber(select(4,4),"hub",6),false);
  assert.equal(acceptsNumber(select(5,4),"M",5,[],["restricted"]),false);
  assert.equal(acceptsNumber(select(8,4),"P",8,[],["barrier-neighbor"]),false);
  assert.throws(()=>acceptsNumber(select(7,4,"fixed"),"P",8));
});

test("random terrain on synthetic frames, 128 seeds for each seat count",()=>{
  for (const seats of [3,4,5,6]){
    const p=select(9,seats), width=seats>4?9:7;
    const slots=Array.from({length:p.board.size},(_,i)=>{
      const r=Math.floor(i/width);
      return [2*(i%width)+(r%2),r];
    });
    assert.throws(()=>generateLands(p,slots.slice(1),rng(0)));
    for(let seed=0;seed<128;seed++){
      const {board,assignment,stationSites}=generateLands(p,slots,rng(seed));
      const byId=new Map(assignment.map(x=>[x.id,x]));
      assert.deepEqual(sorted(assignment.map(a=>a.terrain)),sorted(p.board.visible.terrain));
      assert.deepEqual(sorted(assignment.map(a=>a.number).filter(Boolean)),sorted(p.board.visible.numbers));
      for(const t of board.tiles){
        const {terrain,number}=byId.get(t.id);
        if(["open","barren"].includes(terrain)) assert.equal(number,null);
        else assert.ok(acceptsNumber(p,terrain,number,t.neighbors.map(k=>byId.get(k)?.number)));
        for(const id of t.neighbors.filter(Boolean)) {
          const other=board.tiles.find(v=>v.id===id);
          if(t.kind!=="open" && other.kind!=="open") assert.equal(t.region,other.region);
        }
      }
      const [first]=stationSites;
      assert.ok(first);
      assert.throws(()=>coastOptions(board,[first,first]));
      assert.ok(coastOptions(board,[first]).every(id=>
        board.edges[id].ends.every(v=>!board.edges[first].ends.includes(v))));
    }
  }
});
