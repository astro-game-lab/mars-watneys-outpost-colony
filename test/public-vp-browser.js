// Real Worker/player/spectator screens using a legal, deterministic fixture.
// Verify non-zero private-card count disclosure without exposing other cards.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import {create} from "../src/rules/engine.js";
import {score} from "../src/rules/world.js";
import {seeded} from "./scenario.js";
const engine=process.argv.includes("webkit")?webkit:chromium;
const fixture=create({seats:3,mode:"fixed",fair:true},seeded(19));
fixture.phase="action";fixture.active=0;fixture.turn=5;
for(const kind of ["point","guardian","point"]){
 const i=fixture.deck.indexOf(kind);assert.ok(i>=0);
 fixture.players[1].cards.push({kind,turn:3});fixture.deck.splice(i,1);
}
for(const kind of ["point"]){
 const i=fixture.deck.indexOf(kind);assert.ok(i>=0);
 fixture.players[2].cards.push({kind,turn:3});fixture.deck.splice(i,1);
}
score(fixture);
assert.equal(fixture.players[1].points,2);
const workerSource=await readFile("server/worker.js","utf8");
const source=workerSource.replace("state: create(assignSeats(room.config))","state: "+JSON.stringify(fixture));
assert.notEqual(source,workerSource);
const worker=await runtime(false,0,source),origin=(await worker.ready).origin;
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH,headless:true});
const errors=[];
async function client(viewport){const p=await browser.newPage({viewport,hasTouch:viewport.width<700});p.on("pageerror",e=>errors.push(e.message));await p.goto(origin);await p.waitForFunction(()=>/^[A-Za-z]+[0-9]{3,5}$/.test(document.querySelector(".guest")?.textContent??""));return p;}
try {
 const host=await client({width:1920,height:1080}),watch=await client({width:390,height:844});
 await host.getByRole("button",{name:"Start multiplayer game",exact:true}).click();
 await host.selectOption("#robots","2");
 // Default room can be private; the existing invite path works for either mode.
 await host.getByRole("button",{name:"Start game",exact:true}).click();
 await host.getByRole("button",{name:"Begin play",exact:true}).click();
 await host.waitForSelector("main:not([hidden]) #map .terrain");
 const selectBadge=p=>p.locator('#crew .badge[data-seat="1"] button');
 const readScore=p=>p.locator('#crew .badge[data-seat="1"] .score').innerText();
 assert.equal(await readScore(host),"4");await selectBadge(host).click();
 assert.match(await host.locator("#info").innerText(),/4 VP · 2 VP cards/);
 await host.locator('#crew .badge[data-seat="2"] button').click();
 assert.match(await host.locator("#info").innerText(),/1 VP card · \d+ resources? · 1 card ·/);
 await host.locator('#crew .badge[data-seat="2"] button').click();
 const guest=await watch.locator(".guest").innerText();
 await host.locator("#menu").click();
 await host.getByRole("button",{name:"Invite spectator",exact:true}).click();
 await host.getByRole("textbox",{name:"Spectator nickname"}).fill(guest);
 await host.getByRole("button",{name:"Send spectator invitation"}).click();
 await watch.getByText(/invited you to spectate/).waitFor({timeout:20000});
 await watch.getByRole("button",{name:"Watch multiplayer game",exact:true}).click();
 await watch.getByRole("radio").check();await watch.getByRole("button",{name:"Watch game",exact:true}).click();
 await watch.waitForSelector("body[data-spectator] #map .terrain");
 assert.equal(await readScore(watch),"4");await selectBadge(watch).click();
 const info=await watch.locator("#info").innerText();
 assert.match(info,/4 VP · 2 VP cards/);assert.doesNotMatch(info.replace(/2 VP cards/,""),/resources|commodities|cards/);
 await watch.locator('#crew .badge[data-seat="2"] button').click();
 const one=await watch.locator("#info").innerText();
 assert.match(one,/1 VP card ·/);assert.doesNotMatch(one,/1 VP cards/);
 assert.doesNotMatch(one.replace(/1 VP card/,""),/resources|commodities|cards/);
 assert.deepEqual(errors,[]);console.log(engine.name(),"player and spectator show identical non-zero public card count and VP.");
}finally{await browser.close();await worker.dispose();}
