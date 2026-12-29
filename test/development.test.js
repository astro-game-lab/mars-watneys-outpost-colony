import {test} from "node:test";
import assert from "node:assert/strict";
import {create,step,legal,project} from "../src/rules/engine.js";
import {tracks} from "../src/rules/development.js";
import {decision} from "../src/schedule.js";
import {boardFor} from "../src/rules/world.js";
const [a,b,c,d,e,f]=boardFor(3).vertices;
const send=(s,action,actor=s.active,draw=()=>0)=>step(s,{version:3,id:"turn:"+s.revision,actor,revision:s.revision,action},draw);
function setup(seats=3){
 const s=create({gameType:"ascendancy",rulesetVersion:1,mode:"fixed",seats});
 s.phase="action";
 return s;
}
function outpost(s,v,owner=0){s.buildings[v]={owner,kind:"base"}}
function pay(s,key,n){s.bank[key]-=n;s.players[s.active].hand[key]+=n}
function roll(s,face=4,dice=[0,0]){
 s.phase="roll";const tape=[...dice,face];
 return send(s,{type:"roll"},s.active,()=>tape.shift());
}
for(const [track,key] of Object.entries(tracks))
test(track+" level-four tie and permanent claim transfer",()=>{
 let s=setup();outpost(s,a);outpost(s,b,1);s.buildings[a].perimeter=true;
 for(const actor of [0,1]){
   s.active=actor;
   for(let level=1;level<=4;level++){
     pay(s,key,level);
     const act=legal(s,actor).find(x=>x.type==="develop"&&x.track===track);
     if(actor===0&&level===4)assert.equal(act.vertex,a);
     s=send(s,act);
     assert.equal(s.players[actor].tracks[track],level);
     assert.equal(s.players[actor].hand[key],0);
   }
   assert.equal(s.claimsByTrack[track].owner,0);
 }
 pay(s,key,5);
 const before=structuredClone(s);
 assert.throws(()=>send(s,{type:"develop",track,vertex:a}));
 assert.deepEqual(s,before);
 s=send(s,{type:"develop",track,vertex:b});
 assert.equal(s.buildings[a].baseTrack,undefined);
 assert.equal(s.buildings[a].perimeter,true);
 assert.deepEqual(s.claimsByTrack[track],{owner:1,vertex:b,secured:true});
 assert.equal(s.players[1].points,4);
 s.active=0;pay(s,key,5);s=send(s,{type:"develop",track});
 assert.equal(s.claimsByTrack[track].owner,1);
 assert.ok(!legal(s,0).some(x=>x.type==="develop"&&x.track===track));
});
test("unavailable structure prevents a new claim without payment",()=>{
 const s=setup();outpost(s,a);s.buildings[a].baseTrack="security";
 s.players[0].tracks.research=3;pay(s,"electronics",4);
 assert.throws(()=>send(s,{type:"develop",track:"research",vertex:a}));
 assert.equal(s.players[0].hand.electronics,4);
});
test("three-die order, private draws, commerce and fallback",()=>{
 let s=setup();s.players[0].tracks.commerce=3;
 pay(s,"fuel",2);assert.ok(legal(s,0).some(x=>x.type==="exchange"&&x.rate===2));
 s.players[1].tracks.research=3;
 s=roll(s,1);
 assert.equal(s.raid.position,0);assert.equal(s.lastRoll.event,"commerce");
 assert.deepEqual(s.draws,[]);assert.equal(s.progressStock.players[0].privateIds.length,1);assert.equal(project(s,1).progress[0].hand,undefined);
 assert.equal(project(s).draws,undefined);
 assert.equal(s.phase,"decision");assert.equal(decision(project(s)),1);assert.equal(decision(s),1);
 assert.deepEqual(legal(s,0),[]);assert.deepEqual(project(s,0).choice,{actor:1});
 const answer=legal(s,1)[0];
 assert.throws(()=>send(s,answer,0));s=send(s,answer,1);
 assert.equal(s.players[1].hand[answer.target],1);assert.equal(s.phase,"action");
 assert.throws(()=>send(s,answer,1));
});
test("arrival resolves before seven and disarms defenders",()=>{
 let s=setup();outpost(s,a);
 s.units[b]={owner:1,rank:1,ready:true};
 for(let i=1;i<7;i++){
   s=roll(s,3);assert.equal(s.raid.position,i);assert.equal(s.pirate,null);
 }
 s=roll(s,5,[2,3]);
 assert.equal(s.phase,"pirate");assert.ok(s.pirate);
 assert.equal(s.players[1].defender,1);assert.equal(s.units[b].ready,false);
 assert.deepEqual(s.raid,{position:0,arrivals:1});
});
test("multiple leaders select in order before production",()=>{
 let s=setup();s.raid.position=6;outpost(s,a);outpost(s,b,1);
 s.units[c]={owner:0,rank:1,ready:true};s.units[d]={owner:1,rank:1,ready:true};
 s=roll(s);assert.equal(s.phase,"decision");
 for(const id of [0,1]){
   assert.equal(decision(project(s)),id);
   s=send(s,legal(s,id)[0],id);
 }
 assert.equal(s.phase,"action");assert.equal(s.draws.length,0);for(const id of [0,1])assert.equal(s.progressStock.players[id].privateIds.length+s.progressStock.players[id].awards.length,1);
});
test("protected structures skip downgrade, affected player decides",()=>{
 let s=setup();s.raid.position=6;
 outpost(s,a);s.buildings[a].baseTrack="commerce";
 outpost(s,b,1);outpost(s,c,1);outpost(s,d,2);
 s.units[e]={owner:1,rank:1,ready:true};s.units[f]={owner:2,rank:2,ready:true};
 s=roll(s);assert.equal(decision(project(s)),1);
 assert.ok(legal(s,1).every(x=>[b,c].includes(x.target)));
 s=send(s,legal(s,1).find(x=>x.target===c),1);
 assert.equal(s.buildings[c].kind,"habitat");assert.equal(s.buildings[a].baseTrack,"commerce");
 assert.equal(s.buildings[d].kind,"base");
});
for(const seats of [5,6])test("paired phase and single roll "+seats,()=>{
 let s=setup(seats);s.primary=0;s.role="primary";s=roll(s);
 s=send(s,{type:"end"});assert.equal(s.active,3);assert.equal(s.role,"secondary");
 pay(s,"P",1);assert.ok(!legal(s,3).some(x=>["roll","offer"].includes(x.type)));
 assert.equal(s.lastRoll.event,"marauder");
 s=send(s,{type:"end"});assert.equal(s.phase,"roll");assert.equal(s.active,1);
 assert.equal(s.lastRoll,null);assert.equal(s.raid.position,1);
});
test("passive points wait for own action opportunity",()=>{
 let s=setup(5);s.primary=0;s.role="primary";
 s.players[3].defender=13;s=roll(s);assert.equal(s.winner,null);
 s=send(s,{type:"end"});assert.equal(s.winner,3);
});
