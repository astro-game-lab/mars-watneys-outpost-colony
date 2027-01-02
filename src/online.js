import {countLabel} from "./count-label.js";
import {usesProgress} from "./v4-profiles.js";
import {ledgerFor} from "./profiles.js";
import {pollDelay} from "./schedule.js";
import {resolveProfile} from "./profiles.js";
import { setupControls } from "./selection.js";
import { colors } from "./art.js";
import { quote } from "./rules/exchange.js";
// A single player seat is bound to an authenticated room capability.
// The browser lock prevents ordinary duplicate tabs using the stored proof.
// The server independently checks guest, proof, page CAS and admitted epoch.
const resumeKey="colony.resumeSeat",tabKey="colony.resumeTab",uuidPattern=/^[a-f0-9-]{36}$/;
let page=crypto.randomUUID(),proof=crypto.randomUUID(),active=false,roomId=null,releasePlayerLock=null;
function readResume(){
  if(!navigator.locks)return null;
  try{
    const r=JSON.parse(localStorage.getItem(resumeKey));
    // Server expiry remains authoritative and is never extended by this
    // storage time. Remove an abandoned copy when this origin is visited
    // long after the five-minute lease (allow for local receipt/clock skew).
    if(r&&Date.now()-r.savedAt>600000){localStorage.removeItem(resumeKey);return null;}
    if(r&&uuidPattern.test(r.id)&&uuidPattern.test(r.page)&&uuidPattern.test(r.proof)&&
      (r.nextPage===undefined||uuidPattern.test(r.nextPage)))return r;
  }catch{}
  return null;
}
function saveResume(r){
  if(!releasePlayerLock)return;
  try{localStorage.setItem(resumeKey,JSON.stringify(r));sessionStorage.setItem(tabKey,r.id);}catch{}
}
function rememberSeat(id){
  roomId=id;
  saveResume({id,page,proof,savedAt:Date.now()});
}
function forgetSeat(id){
  if(!id)return;
  try{
    const r=readResume();
    if(r?.id===id)localStorage.removeItem(resumeKey);
    if(sessionStorage.getItem(tabKey)===id)sessionStorage.removeItem(tabKey);
  }catch{}
}
function acquirePlayerLock(){
  if(releasePlayerLock||!navigator.locks)return Promise.resolve(true);
  return new Promise(resolve=>{
    navigator.locks.request("colony-player-seat",{ifAvailable:true},lock=>{
      if(!lock){resolve(false);return;}
      return new Promise(release=>{releasePlayerLock=release;resolve(true);});
    }).catch(()=>resolve(false));
  });
}
function unlockPlayer(){
  const release=releasePlayerLock;releasePlayerLock=null;release?.();
}
function leavePlayer() {
  if(!active){unlockPlayer();return;}
  active=false;
  const id=roomId;
  forgetSeat(id);
  // This is an explicit user departure, unlike navigation or pagehide.
  // Keep the lock until the request returns so another tab cannot race it.
  const release=releasePlayerLock;releasePlayerLock=null;
  void api(id?"leave":"depart",id?{id}:{},true).catch(()=>{}).finally(()=>release?.());
  roomId=null;page=crypto.randomUUID();proof=crypto.randomUUID();fetching=null;
}
window.addEventListener("pagehide",()=>{
  if(active)void api("depart",{},true).catch(()=>{});
  active=false;unlockPlayer();
  document.documentElement.style.visibility="hidden";
});
window.addEventListener("pageshow",e=>{
  if(e.persisted)location.reload();
});
async function api(op, data = {}, keepalive = false) {
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch("/api/v1/" + op, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Colony": "1",
        "X-Colony-Page": page,
        "X-Colony-Seat": proof,
      },
      body: JSON.stringify(data),
      keepalive,
      signal: controller.signal,
    });
    if (response.status >= 500 || response.status === 429) throw Error();
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}
async function watchApi(op,data={}){
  const response=await fetch("/api/spectator/v1/"+op,{method:"POST",
    headers:{"Content-Type":"application/json","X-Colony":"1"},body:JSON.stringify(data),signal:AbortSignal.timeout(9000)});
  const result=await response.json();if(response.status>=500||response.status===429)throw Error(result.error||"Connection unavailable");
  return result;
}
function lifecycle(run, invalidate = () => {}) {
  let timer,
    stopped = false,
    delay = 1000,
    running = false,
    again = false;
  function wake() {
    clearTimeout(timer);
    if (document.hidden || stopped || navigator.onLine === false) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    run()
      .then(
        (ms) => (delay = ms),
        () => (delay = Math.min(delay * 2, 15000)),
      )
      .finally(() => {
        running = false;
        if (!stopped && !document.hidden && delay!==null)
          timer = setTimeout(wake, again ? 0 : delay);
        again = false;
      });
  }
  const events = ["online", "offline", "pageshow", "visibilitychange"];
  function restore(e) {
    invalidate(e);
    wake();
  }
  const target = (e) => (e === "visibilitychange" ? document : window);
  for (const e of events) target(e).addEventListener(e, restore);
  return {
    wake,
    stop() {
      stopped = true;
      clearTimeout(timer);
      for (const e of events) target(e).removeEventListener(e, restore);
    },
  };
}
// Display only. A nickname never authorizes an online seat.
const guestKey = "colony.guestName";
const validName = (name) =>
  typeof name === "string" && /^[A-Za-z]{1,9}[0-9]{3,5}$/.test(name);
let fetching, knownName;
try {
  const cached = localStorage.getItem(guestKey);
  if (validName(cached)) knownName = cached;
} catch {
  // Storage may be unavailable. Keep the session name in memory.
}

function directory() {
  return (fetching ??= api("home")
    .then((x) => {
      if (validName(x.name) && x.name !== knownName) {
        knownName = x.name;
        try {
          localStorage.setItem(guestKey, knownName);
        } catch {
          // Solo can still run in memory.
        }
      }
      return x;
    })
    .finally(() => {
      fetching = null;
    }));
}

// A quick tap can beat cookie issuance. Share the pending bootstrap without
// starting any network activity from solo setup.
export async function soloName() {
  if (fetching && navigator.onLine) await fetching.catch(() => {});
  return knownName || "You";
}

export function showGuest(bar, name = knownName) {
  if (!name || bar.querySelector(".guest")?.textContent === name) return;
  bar.innerHTML =
    '<svg role="img" aria-label="Guest" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2Z"/></svg><span class="guest"></span>';
  bar.lastElementChild.textContent = name;
}

export function homeFeed(inbox, open) {
  const bar = document.querySelector("#crew");
  let closed = false,
    last = "",
    reject = null, attemptedAutoResume=false;
  function unavailable() {
    if (closed) return;
    last = "";
    inbox.textContent = "Connection unavailable. Solo available.";
    bar.textContent = "Single player";
    showGuest(bar);
  }
  showGuest(bar);
  if (!navigator.onLine) unavailable();
  const loop = lifecycle(
    async () => {
      try {
        if (reject) {
          const job = reject;
          reject = null;
          await (job.watch?watchApi("reject",{id:job.id}):api("reject",{id:job.id}));
          if (closed) return;
        }
        const x = await directory();
        if (closed) return;
        if (!x.name) throw Error();
        showGuest(bar, x.name);
        const saved=readResume();
        if(saved&&!x.playerSession)forgetSeat(saved.id);
        const resumable=x.playerSession?saved:null;
        if(resumable&&!attemptedAutoResume){
          attemptedAutoResume=true;
          let reload=false;
          try{reload=sessionStorage.getItem(tabKey)===resumable.id;}catch{}
          if(reload){open({op:"resume",id:resumable.id});return 6000;}
        }
        const key = JSON.stringify([x.invites,x.watchInvites,resumable?.id]);
        if (key !== last) {
          last = key;
          inbox.replaceChildren();
          if(resumable){
            const b=document.createElement("button");b.type="button";
            b.textContent="Resume game";
            b.onclick=()=>open({op:"resume",id:resumable.id});
            inbox.append(b);
          }
          const add = (title, room, op) => {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = title;
            b.onclick = () => {
              if (op === "reject"||op==="watch-reject") {
                reject = {id:room.id,watch:op==="watch-reject"};
                loop.wake();
              } else open({ op, id: room.id });
            };
            inbox.append(b);
          };
          for (const [room,watch] of [...x.invites.map(r=>[r,false]),...(x.watchInvites??[]).map(r=>[r,true])]) {
            const line = document.createElement("p");
            line.textContent =
              (watch?room.inviter??room.host:room.host) +
              (watch?" invited you to spectate · ":" invited you to join · ") +
              room.config.seats +
              " seats · " +
              gameName(room.config)+layoutName(room.config.mode);
            inbox.append(line);
            add("Accept", room, watch?"watch-accept":"accept");
            add("Reject", room, watch?"watch-reject":"reject");
          }
        }
        return x.room ? 3000 : 6000;
      } catch {
        unavailable();
        throw Error();
      }
    },
    () => {
      if (!navigator.onLine) unavailable();
    },
  );
  loop.wake();
  return () => {
    closed = true;
    loop.stop();
  };
}
const gameName = c => c.gameType==="discovery"?"Discovery · "+resolveProfile(c).label+" · ":c.gameType==="prosperity"?"Prosperity · "+resolveProfile(c).label+" · ":c.gameType==="dominion"?"Dominion · "+resolveProfile(c).label+" · ":c.gameType==="ascendancy"?"Ascendancy · ": c.gameType==="frontier"?"Frontier · "+resolveProfile(c).label+" · ":"Base · ";
const layoutName = (mode) =>
  mode === "fixed" ? "Standard layout" : "Random layout";
export function layoutField(id = "layout") {
  return `<div class="field">Board<select aria-label="Board" id="${id}" aria-describedby="layout-help">
    <option value="fixed">Standard layout</option>
    <option value="variable">Random layout</option>
  </select></div>
  <p id="layout-help">Standard uses preset starting positions. Random lets you choose where to start.</p>`;
}

const lockIcon='<svg class="private-lock" role="img" aria-label="Private game" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>';
function gameRows(games,selected,watch=false){
  return games.map(g=>`<label class="game-row"><input type="radio" name="game" value="${g.id}" ${selected===g.id?"checked":""}><span><span class="host">${g.private?lockIcon:""}${g.host} · <span class="list-live">${g.inviteStatus==="pending"?"Invited":watch?"In progress":"Waiting"}</span></span>${gameName(g.config)}<br><small>${watch?countLabel(g.config.seats,"player"):g.players.length+g.bots.length+"/"+countLabel(g.config.seats,"player")} · ${layoutName(g.config.mode)}</small></span></label>`).join("")||"<p>No games available</p>";
}
export function online(root, back, begin, intent = {}) {
  if(intent.op==="watch"||intent.op==="watch-accept")return watchOnline(root,back,begin,intent);
  let ownsLock=false,lockPending=null,lockBlocked=false,resume=null;
  let pending =
      intent.op === "accept" ? { op: "accept", data: { id: intent.id } } : null,
    closed = false,
    last = "";
  const bar = document.querySelector("#crew");
  const stop = () => {
    closed = true;
    loop.stop();
  };
  const creating = intent.op === "create";
  let selected = "",
    sending = false, joinChoices=[];
  showGuest(bar);
  root.innerHTML = `<form class="solo multiplayer">
    <small>Multiplayer</small><h2>${intent.op==="resume"?"Resume game":creating?"Start game":"Join game"}</h2>
    <p role="status">Connecting…</p><div class="choices"></div>
    <button type="button" id="back">Back</button></form>`;
  const body = root.querySelector(".choices"),
    title = root.querySelector("h2"),
    status = root.querySelector("p");
  const exit = () => {
    stop();
    if(intent.op==="resume"){
      if(ownsLock){
        if(active)void api("depart",{},true).catch(()=>{});
        active=false;unlockPlayer();roomId=null;page=crypto.randomUUID();proof=crypto.randomUUID();
      }
      try{sessionStorage.removeItem(tabKey);}catch{}
    }else if(ownsLock)leavePlayer();
    back();
  };
  const backButton = root.querySelector("#back");
  backButton.onclick = exit;
  const button = (label, op, id = "", extra = "") =>
    '<button type="button" data-op="' +
    op +
    '" data-id="' +
    id +
    '" ' +
    extra +
    ">" +
    label +
    "</button> ";
  function settings(r) {
    return (
      gameName(r.config)+layoutName(r.config.mode) +
      (r.config.fair ? " · Fair Space Pirate" : "") +
      (r.bots.length
        ? " · " +
          r.bots.join(", ") +
          " " +
          (r.bots.length === 1 ? "bot" : "bots")
        : "")
    );
  }
  let selectedProfile=()=>({});
  function createForm() {
    body.innerHTML = `
      <div class="field">Who can join<select aria-label="Who can join" id="visibility"><option>Invite only</option><option>Public</option></select></div>
      <div class="field">Players in total<select aria-label="Players in total" id="total"><option>3</option><option>4</option><option>5</option><option>6</option></select></div>
      <div class="field">Bots<select aria-label="Bots" id="robots"><option>0</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></div>
      <div class="field">Bot difficulty<select aria-label="Bot difficulty" id="skill"><option>Medium</option><option>Easy</option><option>Hard</option></select></div>
      ${layoutField()}
      <div class="toggle">Fair Space Pirate<input aria-label="Fair Space Pirate" id="fair" type="checkbox" checked></div>
      <p id="inviteHint">Invite players next. Confirm when all are ready.</p>
      ${button("Start game", "create", "", "class=primary")}`;
    const total = body.querySelector("#total"),
      bots = body.querySelector("#robots");
    function sync() {
      const max = Number(total.value) - 1;
      if (+bots.value > max) bots.value = String(max);
      for (const option of bots.options) option.disabled = +option.value > max;
      body.querySelector("#inviteHint").hidden =
        +bots.value === +total.value - 1;
      body.querySelector("#skill").closest(".field").hidden =
        bots.value === "0";
    }
    total.onchange = bots.onchange = sync;
    selectedProfile=setupControls(body,total,true);
    sync();
  }
  function joinForm(games) {
    joinChoices=games;
    if(!games.some(g=>g.id===selected))selected="";
    body.innerHTML=gameRows(games,selected)+button("Join game","join","","class=primary "+(selected?"":"disabled"));
  }
  body.onchange = (e) => {
    if (e.target.name !== "game") return;
    selected = e.target.value;
    const join = body.querySelector("[data-op=join]");
    join.disabled = false;
    if (sending) busy(true);
  };
  function paint(x) {
    const r = x.room;
    showGuest(bar, x.name);
    // Unrelated directory updates must not reset form values or invite focus.
    const signature = JSON.stringify(r || (creating ? "create" : x.joinable??x.public));
    if (signature === last) return;
    last = signature;
    body.classList.toggle("setup-options", !r);
    if (r) backButton.remove();
    else if (!backButton.isConnected) body.after(backButton);
    if (!r) {
      title.textContent = creating ? "Start game" : "Join game";
      if (creating) createForm();
      else joinForm(x.joinable??x.public);
      return;
    }
    selected = "";
    const host = r.host === x.name;
    const missing = r.config.seats - r.players.length - r.bots.length;
    const ready = r.players.find((p) => p.name === x.name).ready;
    const allReady = !missing && r.players.every((p) => p.ready);
    title.textContent = missing
      ? "Waiting for players"
      : !allReady
        ? "Waiting for everyone to be ready"
        : host
          ? "Everyone is ready"
          : "Waiting for the host";
    const draft = body.querySelector("#invite")?.value || "";
    body.innerHTML =
      `<p>${r.private ? "Invite only" : "Public"} · ${settings(r)}</p>
      ${r.players.map((p) => `<p class="roster">${p.name}<span>${p.name === r.host ? "Host" : p.ready ? "Ready" : "Not ready"}</span></p>`).join("")}
      ${missing ? `<p>${countLabel(missing,"more player")} needed</p>` : ""}` +
      (host
        ? (missing
            ? '<label>Nickname<input maxlength="16" id="invite"></label>' +
              button("Invite", "invite", r.id)
            : "") +
          button(
            "Begin play",
            "start",
            r.id,
            "class=primary " + (allReady ? "" : "disabled"),
          )
        : button(
            ready ? "Not ready" : "Ready",
            "ready",
            r.id,
            "class=primary",
          )) +
      button(host ? "Cancel game" : "Leave game", "leave", r.id);
    if (host && missing) body.querySelector("#invite").value = draft;
  }
  // Keep native button availability in sync with the request guard, including
  // the directory refresh after Ready. Never enable an ineligible action.
  function busy(value) {
    sending = value;
    if (value) {
      for (const b of body.querySelectorAll("button:enabled")) {
        b.dataset.pending = "";
        b.disabled = true;
      }
    } else {
      for (const b of body.querySelectorAll("button[data-pending]")) {
        delete b.dataset.pending;
        b.disabled = false;
      }
    }
  }
  const loop = lifecycle(async () => {
    if (closed) return;
    if(!ownsLock){
      if(lockBlocked)return null;
      const granted=await(lockPending??=acquirePlayerLock());lockPending=null;
      if(closed){if(granted)unlockPlayer();return;}
      if(!granted){
        lockBlocked=true;
        status.textContent="A player game is open in another tab. Close it first to resume here.";
        const retry=document.createElement("button");retry.type="button";retry.textContent="Try again";
        retry.onclick=()=>{lockBlocked=false;body.replaceChildren();status.textContent="Connecting…";loop.wake();};
        body.replaceChildren(retry);
        // Do not repeatedly compete for the brief release during the other
        // tab's refresh; a fresh explicit retry is required after refusal.
        return null;
      }
      ownsLock=true;active=true;
      if(intent.op==="resume")resume=readResume();
    }
    if(intent.op==="resume"){
      if(!resume||resume.id!==intent.id){
        status.textContent="This game can no longer be resumed.";return 6000;
      }
      // Keep both the previous and new page until the server acknowledges.
      // If a refresh interrupts this request, the same CAS retry is safe.
      if(!resume.nextPage)resume.nextPage=crypto.randomUUID();
      page=resume.nextPage;proof=resume.proof;roomId=resume.id;saveResume(resume);
      try{
        const initial=await api("resume",{id:roomId,previous:resume.page});
        if(closed)return;
        if(initial.view){
          rememberSeat(roomId);stop();begin(remote(roomId,initial));return;
        }
        if(initial.status===401||initial.status===404||initial.status===410||initial.closed){
          forgetSeat(roomId);active=false;unlockPlayer();ownsLock=false;roomId=null;page=crypto.randomUUID();proof=crypto.randomUUID();stop();
          // Keep a visible explanation on Home; do not resurrect the seat.
          back();const inbox=document.querySelector("#inbox");
          if(inbox)inbox.textContent="This game is no longer available to resume.";
          return;
        }
        status.textContent=initial.error||"Connecting…";
        return 3000;
      }catch{if(!closed)status.textContent="Connection lost. Reconnecting…";throw Error();}
    }
    const job = pending;
    pending = null;
    try {
      let notice = "";
      if (job) {
        const result = await api(job.op, job.data);
        if (closed) return;
        if(result.room)rememberSeat(result.room.id);
        if(job.op==="leave"&&!result.error){forgetSeat(job.data.id);roomId=null;}
        notice = result.error || (job.op === "invite" ? "Invitation sent" : "");
      }
      const x = await directory();
      if (closed) return;
      if (x.error) {
        status.textContent = x.error;
        return 6000;
      }
      if(x.room)rememberSeat(x.room.id);
      if (x.room?.live) {
        // This page still owns a seat. Never repaint pre-start actions while
        // retrying the first authoritative view after the host starts.
        backButton.remove();
        body.replaceChildren();
        last = "";
        status.textContent = "Connecting…";
        const id = x.room.id;
        const initial = await api("poll", { id });
        if (closed) return;
        if (initial.view) {
          stop();
          begin(remote(id, initial));
          return;
        }
        status.textContent = initial.error || "Connecting…";
        return 3000;
      }
      paint(x);
      status.textContent = notice;
      return x.room ? 3000 : 6000;
    } catch {
      if (!closed) status.textContent = "Connection lost. Reconnecting…";
      throw Error();
    } finally {
      busy(!!pending);
    }
  });
  root.querySelector("form").onsubmit = (e) => e.preventDefault();
  body.onclick = (e) => {
    const el = e.target.closest("button");
    if (!el || pending || sending || closed) return;
    const { op, id } = el.dataset;
    const value = (k) => body.querySelector("#" + k).value;
    let data = { id };
    if (op === "create") {

      const seats = +value("total"),
        n = +value("robots");
      if (n > seats - 1) {
        status.textContent = "Reserve at least one human seat";
        return;
      }
      data = {
        seats,
        ...selectedProfile(),
        bots: Array(n).fill(value("skill")),
        fair: body.querySelector("#fair").checked,
        mode: value("layout"),
        private: value("visibility") === "Invite only",
      };
    }
    if (op === "join") {
      if (!selected) return;
      data.id = selected;
    }
    if (op === "invite") data.name = value("invite").trim();
    if (op === "ready") data.ready = el.textContent === "Ready";
    pending = { op:op==="join"&&joinChoices.find(g=>g.id===data.id)?.private?"accept":op, data };
    busy(true);
    status.textContent = "Checking…";
    loop.wake();
  };
  loop.wake();
}
function remote(id, initial) {
  let choices=[];
  let data = initial,
    pending = null,
    closed = false,
    stale = false,
    issue = "",
    ended = false,
    notify = () => {},
    attempt = 0;
  const seat = data.seat;
  let clockReceived=performance.now();
  const clockSignature=c=>c?c.kind+":"+!!c.frozen:"";
  const clockView=()=>{
    const c=data.clock;
    if(!c)return null;
    return {kind:c.kind,remaining:Math.max(0,c.remaining-(c.frozen?0:performance.now()-clockReceived)),frozen:!!c.frozen};
  };
  const crew = data.names.map((name, i) => ({
    name,
    bot: data.bots.includes(i),
    color: colors[data.view.config.assignment?.colors[i] ?? i],
  }));
  const departures = [...data.departedNames];
  let generation = 0;
  const loop = lifecycle(
    async () => {
      const epoch = generation;
      const sent = pending;
      try {
        const x = await api(sent ? "command" : "poll", {
          id,
          command: sent || undefined,
          revision: data.view.revision,
        });
        if (closed) return;
        if (epoch !== generation) return 0;
        if (sent) pending = null;
        if (!sent && !x.error && x.revision === data.view.revision)
          x.view = data.view;
        if (!x.view) {
          if(x.closed==="abandoned"||x.error==="Unavailable"){
            ended=true;issue=x.error?.includes("inactivity")?"Game abandoned after inactivity.":"Game ended or is no longer available.";
            stale=true;loop.stop();notify();return;
          }
          stale = true;
          issue = x.error || "Session unavailable";
          notify();
          return 6000;
        }
        if (x.seat !== seat) throw Error();
        const changed = x.view.revision !== data.view.revision;
        const sameOffer =
          x.offerRevision !== undefined &&
          x.offerRevision === data.offerRevision;
        const added = x.replaced.filter((i) => !crew[i].bot);
        for (const i of added) {
          departures.push(crew[i].name);
          crew[i].name = x.names[i];
          crew[i].bot = true;
        }
        const refresh =
          added.length ||
          changed ||
          sent ||
          stale ||
          issue ||
          x.error ||
          data.closed !== x.closed || data.spectators!==x.spectators || data.canInviteSpectator!==x.canInviteSpectator ||
          clockSignature(data.clock)!==clockSignature(x.clock) ||
          data.away.join() !== x.away.join();
        data = x;clockReceived=performance.now();if(x.closed)forgetSeat(id);else rememberSeat(id);
        // One revision and one receipt per chosen card. Never send another
        // after an uncertain, rejected, or superseded choice.
        if(sent&&sent.action.type==="hub"&&choices.length){
          const resource=choices[0];
          if(!x.error&&!x.closed&&x.view.phase==="hub"&&
              x.view.choicesDue===choices.length&&x.view.actions.some(a=>a.type==="hub"&&a.resource===resource)){
            choices.shift();
            pending={...sent,revision:x.revision,id:crypto.randomUUID(),action:{type:"hub",resource}};
            loop.wake();
          }else choices=[];
        }
        issue = x.error || "";
        stale = false;
        attempt = 0;
        if (refresh)
          notify(
            changed,
            sameOffer,
            x.expired === x.view.revision,
            !x.error && sent?.action.type,
          );
        if (x.closed) return 15000;
        return pollDelay(x.view.config,x.view.phase,false);
      } catch {
        if (closed) return;
        stale = true;
        issue = "Disconnected · reconnecting…";
        notify();
        if (++attempt >= 3 && pending) {
          pending = null;
          choices=[];
          issue = "Refreshing uncertain command…";
        }
        throw Error();
      }
    },
    e => {
      // A foreground/background transition is not a rejected command.
      // The unchanged revision must keep its panels/selection intact.
      if(e?.type!=="offline")return;
      generation++;stale=true;notify();
    },
  );
  return {
    remote: true,
    get clock(){return clockView();},
    seat,
    get ended(){return ended;},get endReason(){return issue;},
    get spectators(){return data.spectators??0;},
    get canInviteSpectator(){return !!data.canInviteSpectator;},
    async inviteSpectator(name){return api("invite-spectator",{id,name});},
    crew,
    takeDepartures: () => departures.splice(0),
    view: () => data.view,
    get paused() {
      return !!(pending || stale || data.closed);
    },
    get warning() {
      if (data.closed === "abandoned") return "Game ended or is no longer available.";
      if (issue) return issue;
      if (pending) return "Sending…";
      if (stale) return "Refreshing…";
      if(data.away.length)return data.away.map(i=>data.names[i]).join(", ")+" away";
      return "";
    },
    watch(fn) {
      notify = fn;
      loop.wake();
    },
    close() {
      closed = true;loop.stop();
      leavePlayer();
    },
    quote(_, give, want) {
      if (
        Object.keys(want).some(
          (k) => want[k] && !data.view.available.includes(k),
        )
      )
        return null;
      return quote(
        data.view.actions,
        data.view.players[seat].hand,
        give,
        want,
        data.view.config.seats,
        usesProgress(data.view)?ledgerFor(data.view.config):undefined,
      );
    },
    send(command,remaining=[]) {
      if (this.paused) return;
      issue = "";
      choices=[...remaining];
      pending = { ...command, id: crypto.randomUUID() };
      notify();
      loop.wake();
    },
  };
}

// Dedicated observer adapter. No seat proof, player heartbeat or command path.
function watchOnline(root,back,begin,intent){
  let closed=false,selected=intent.id??"",choices=[],connecting=false,adapter=null,admissionError="",confirmRelease=false,recoveryError="";
  active=false;
  root.innerHTML='<form class="solo multiplayer"><small>Multiplayer</small><h2>Watch game</h2><p role="status">Connecting…</p><div id="watch-recovery" hidden></div><div class="choices"></div><button type="button" id="back">Back</button></form>';
  const body=root.querySelector(".choices"),status=root.querySelector("[role=status]"),recovery=root.querySelector("#watch-recovery");
  const blocked="Leave your player game before watching";
  function renderStatus(message){
    status.textContent=admissionError||message;
    recovery.hidden=admissionError!==blocked;
    if(recovery.hidden){recovery.replaceChildren();return;}
    recovery.innerHTML=confirmRelease
      ?'<p>Leaving ends your previous player session, even if open in another tab. A bot takes your place, or the game closes if nobody remains.</p><button type="button" class="danger" id="confirm-release">Confirm leave</button><button type="button" id="cancel-release">Cancel</button>'
      :'<button type="button" id="release-session">Leave previous game</button>';
    if(recoveryError){const note=document.createElement("p");note.textContent=recoveryError;recovery.append(note);}
    recovery.querySelector("#release-session")?.addEventListener("click",()=>{confirmRelease=true;recoveryError="";renderStatus("");});
    recovery.querySelector("#cancel-release")?.addEventListener("click",()=>{confirmRelease=false;renderStatus("");});
    recovery.querySelector("#confirm-release")?.addEventListener("click",async()=>{
      if(connecting)return;
      connecting=true;recovery.querySelector("#confirm-release").disabled=true;
      try{
        const result=await api("release-player-session");
        if(!result.error){const saved=readResume();if(saved)forgetSeat(saved.id);}
        if(closed)return;
        if(!result.left)throw Error(result.error||"Unable to leave previous game");
        page=crypto.randomUUID();proof=crypto.randomUUID();fetching=null;
        admissionError="";confirmRelease=false;renderStatus("Previous game left. Select a game to watch.");
      }catch{if(!closed){admissionError=blocked;confirmRelease=false;recoveryError="Could not leave the previous game. Try again.";renderStatus("");}}
      finally{connecting=false;if(!closed){paint();loop.wake();}}
    });
  }
  const stop=()=>{closed=true;loop.stop();};
  root.querySelector("#back").onclick=()=>{stop();adapter?.close();back();};
  root.querySelector("form").onsubmit=e=>e.preventDefault();
  function paint(){
    if(!choices.some(g=>g.id===selected))selected="";
    body.innerHTML=gameRows(choices,selected,true)+'<button class="primary" type="button" id="watch-game" '+(selected?"":"disabled")+'>Watch game</button>';
    body.onchange=e=>{if(e.target.name==="game"){selected=e.target.value;body.querySelector("#watch-game").disabled=false;}};
    body.querySelector("#watch-game").onclick=()=>connect(selected);
  }
  let signature="";
  async function connect(id){
    if(closed||connecting)return;
    connecting=true;admissionError="";confirmRelease=false;recoveryError="";renderStatus("Connecting…");body.querySelector("#watch-game")?.setAttribute("disabled","");
    const candidate=watchRemote(id,view=>{
      if(closed)return;
      stop();adapter=view;begin(view);
    },err=>{
      if(closed)return;
      connecting=false;admissionError=err;renderStatus("");candidate.close();loop.wake();paint();
    });
    adapter=candidate;
  }
  const loop=lifecycle(async()=>{
    if(closed||connecting)return 6000;
    try{
      const x=await directory();if(closed)return 6000;
      if(!x.name)throw Error();
      showGuest(document.querySelector("#crew"),x.name);
      choices=x.watchable??[];
      const sig=JSON.stringify(choices);if(sig!==signature||!body.firstElementChild){signature=sig;paint();}
      // A directory refresh must never erase an admission error or reset an
      // in-progress confirmation (especially on a touch screen).
      if(!admissionError&&x.playerSession&&!choices.length)admissionError=blocked;
      if(!admissionError||(!connecting&&admissionError===blocked&&recovery.hidden))renderStatus(choices.length?"Select a game to watch.":"");
      if(intent.op==="watch-accept"){intent={op:"watch"};if(choices.some(g=>g.id===selected))void connect(selected);}
      return 6000;
    }catch{if(!admissionError)renderStatus("Connection unavailable. Reconnecting…");throw Error();}
  });
  loop.wake();
}
function watchRemote(id,begin,fail){
  let ws,timer,timeout,closed=false,started=false,inFlight=false,generation=0,attempt=0,seq=0,notify=()=>{},data,name="",issue="Connecting…",ended=false;
  const crew=[],queue=[];
  const stopTimers=()=>{clearTimeout(timer);clearTimeout(timeout);};
  function schedule(){
    if(closed||ended)return;clearTimeout(timer);
    timer=setTimeout(connect,Math.min(15000,1000*2**Math.min(attempt++,4))+Math.random()*300);
  }
  const adapter={remote:true,spectator:true,seat:null,crew,get nickname(){return name;},get ended(){return ended;},
    view:()=>data?.view,get paused(){return true;},get warning(){return issue;},
    takeEvents:()=>queue.splice(0),
    watch(fn){notify=fn;},close(){closed=true;generation++;stopTimers();try{ws?.close();}catch{}window.removeEventListener("pagehide",hide);window.removeEventListener("online",reconnect);}
  };
  function hide(){adapter.close();}
  function reconnect(){if(!closed&&!ended&&(!ws||ws.readyState>1)){stopTimers();void connect();}}
  window.addEventListener("pagehide",hide);window.addEventListener("online",reconnect);
  async function connect(){
    if(closed||ended||inFlight)return;
    inFlight=true;const epoch=++generation;
    try{
      const admission=await watchApi("admit",{id});
      if(closed||epoch!==generation)return;
      if(admission.error){if(!started){fail(admission.error);return;}ended=true;issue="Game ended or access is no longer available.";notify();return;}
      name=admission.name;
      const url=new URL("/api/spectator/v1/stream",location.href);url.protocol=location.protocol==="https:"?"wss:":"ws:";url.searchParams.set("id",id);url.searchParams.set("since",seq);
      ws=new WebSocket(url,["colony.v1","ticket."+admission.ticket]);
      timeout=setTimeout(()=>{if(closed||epoch!==generation)return;if(!started){ws?.close();fail("Game not available yet. Try again.");}},20000);
      ws.onmessage=e=>{
        if(closed||epoch!==generation)return;
        let frame;try{frame=JSON.parse(e.data);}catch{return;}
        if(frame.protocol!==1||frame.matchId!==id)return;
        if(frame.type==="welcome")return;
        if(frame.type==="terminal"){ended=true;issue="Game ended.";if(started)notify();else fail(issue);return;}
        if(frame.type!=="snapshot"||!frame.snapshot?.view||frame.seq<seq)return;
        clearTimeout(timeout);
        if(frame.baseSeq!==undefined){
          if(frame.seq===seq)return;
          if(!data||frame.baseSeq!==seq){try{ws.close(1012,"Resync");}catch{}return;}
          const merged={...data.view,...frame.snapshot.view};
          for(const key of frame.removed??[])delete merged[key];
          frame.snapshot.view=merged;
        }
        if(frame.seq>seq)for(const batch of frame.events??[])if(batch.seq>seq)queue.push(...batch.events);
        seq=frame.seq;data=frame.snapshot;
        for(const [i,n] of data.names.entries())crew[i]={name:n,bot:data.bots.includes(i),color:colors[data.view.config.assignment?.colors[i]??i]};
        issue=frame.resyncRequired?"Reconnected · missed notices refreshed":"";
        attempt=0;
        if(!started){started=true;begin(adapter);}else notify();
        if(data.closed)ended=true;
      };
      ws.onclose=()=>{if(closed||ended||epoch!==generation)return;issue="Disconnected · reconnecting…";if(started)notify();schedule();};
      ws.onerror=()=>{if(!closed&&epoch===generation)try{ws.close();}catch{}};
    }catch{if(!closed&&epoch===generation){issue="Disconnected · reconnecting…";if(started)notify();schedule();}}
    finally{inFlight=false;}
  }
  void connect();
  return adapter;
}
