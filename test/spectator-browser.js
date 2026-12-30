import {chromium,webkit} from "playwright";
import {runtime} from "../scripts/runtime.js";
import assert from "node:assert/strict";
const engine=process.argv.includes("webkit")?webkit:chromium;
const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH,headless:true});
const server=await runtime(false),url=(await server.ready).origin;
const errors=[];
const click=(p,n)=>p.getByRole("button",{name:n,exact:true}).click();
async function page(viewport){const p=await browser.newPage({viewport,hasTouch:viewport.width<800});p.on("pageerror",e=>{errors.push(e.message);console.error("PAGE",e.message)});await p.goto(url);await p.waitForFunction(()=>/^[A-Za-z]+[0-9]{3,5}$/.test(document.querySelector(".guest")?.textContent??""));return p;}
try{
 const host=await page({width:1920,height:1080}),watch=await page({width:390,height:844});
 const guest=await watch.locator(".guest").innerText();
 await click(host,"Start multiplayer game");await host.selectOption("#robots","2");
 await click(host,"Start game");await click(host,"Begin play");
 await host.waitForSelector("main:not([hidden])");await host.waitForSelector("#menu");
 await host.locator("#menu").click();await click(host,"Invite spectator");await host.getByRole("textbox",{name:"Spectator nickname"}).fill(guest);await click(host,"Send spectator invitation");await host.getByText("Invitation sent").waitFor();
 await watch.getByText(/invited you to spectate/).waitFor({timeout:20000});
 await click(watch,"Watch multiplayer game");await watch.getByRole("radio").check();
 assert.equal(await watch.locator(".private-lock").count(),1);
 await click(watch,"Watch game");await watch.waitForSelector("body[data-spectator]",{timeout:20000});
 await watch.waitForSelector("#map .terrain");assert.equal(await watch.locator("footer").isVisible(),false);
 assert.ok(await watch.locator("#crew .badge").count()===3);
 async function headerAndNotice(){
   assert.equal(await watch.locator("#spectator-tag").innerText(),"Watching");
   assert.equal(await watch.locator("#spectator-nickname .guest").innerText(),guest);
   assert.doesNotMatch(await watch.locator("#info").innerText(),/Watching/);
   const bounds=await watch.evaluate(()=>{const rect=q=>document.querySelector(q).getBoundingClientRect().toJSON();return{width:innerWidth,tag:rect("#spectator-tag"),name:rect("#spectator-nickname"),crew:rect("#crew"),notice:rect("#notice"),map:rect("main")};});
   assert.ok(Math.abs((bounds.tag.left+bounds.tag.right)/2-bounds.width/2)<2);
   assert.ok(bounds.name.right>bounds.width-20&&bounds.name.left>=bounds.tag.right);
   assert.ok(bounds.crew.top>=bounds.tag.bottom);
   assert.ok(bounds.notice.bottom<=bounds.map.top+1&&bounds.notice.height===30);
 }
 await headerAndNotice();
 assert.equal(await watch.locator("#map .legal").count(),0);
 await watch.locator("#crew .badge button").first().click();
 const info=await watch.locator("#info").innerText();assert.match(info,/Habitats/);assert.doesNotMatch(info,/resources|cards|commodities/);
 await watch.screenshot({path:"/tmp/colony150-watch-mobile.png"});
 await watch.setViewportSize({width:1920,height:1080});await watch.waitForTimeout(300);await headerAndNotice();await watch.screenshot({path:"/tmp/colony150-watch-desktop.png"});
 await watch.locator("#menu").click();await watch.getByRole("button",{name:"Leave game",exact:true}).click();
 await watch.getByText("Stop watching this game?").waitFor();await click(watch,"Leave game");
 await watch.getByRole("button",{name:"Watch multiplayer game"}).waitFor();
 assert.equal(await watch.locator("#spectator-tag").count(),0);
 assert.equal(await watch.locator("#spectator-nickname").count(),0);
 assert.equal(await watch.locator("main + #notice").count(),1);
 await host.locator("#menu").click().catch(()=>{});
 assert.equal(await host.locator("main").isVisible(),true);
 await click(watch,"Watch multiplayer game");await watch.getByRole("radio").check();await click(watch,"Watch game");await watch.waitForSelector("body[data-spectator]");
 assert.deepEqual(errors,[]);
 console.log("Desktop/mobile private invitation, Watch list, observer board and public inspection, leave/rejoin pass.");
}finally{await browser.close();await server.dispose();}
