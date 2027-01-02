import {countLabel} from "./count-label.js";
import {prosperity,caps5,RULES5} from "./prosperity-profiles.js";
import {discovery,caps6,RULES6} from "./discovery-profiles.js";
import {discoveryBuildPanel,discoveryBuildTypes,discoveryCosts,discoveryPanel} from "./discovery-panels.js";
import {missionProgressGuide} from "./discovery-render.js";
import {discoveryName,discoveryImage} from "./discovery-art.js";
import {usesProgress,v4Spec} from "./v4-profiles.js";
import {helmet,trackKeys,icon,reference,pretty,advancedCosts,cardDescriptions,raidSummary,marauderCount} from "./advanced.js";
import {tracks} from "./rules/development.js";
import {catalogue} from "./rules/progress.js";
import {ledgerFor} from "./profiles.js";
import { mission } from "./mission.js";
import {projects} from "./rules/projects.js";
import { geometry, roverCost, frontier, customGraph } from "./rules/frontier.js";
import { roads, inspectableHabitat } from "./rules/actions.js";
import { online, layoutField, showGuest } from "./online.js";
import { soloHome } from "./solo-home.js";
import { camera } from "./camera.js";
import { renderMap, dualPirateChoice, pirateMoveActions } from "./map.js";
import {
  label,
  sprite,
  image,
  colors,
  colorNames,
  cards,
  stack,
  holdingFace,
  holdingStack,
  resourceHolding,
  retainSprites,
  orderedResourceEntries,
  creditExchangeIcon,
} from "./art.js";
import {
  boardFor,
  types,
  count,
  costs,
  structureNames,
} from "./rules/world.js";
import { botDelay } from "./schedule.js";
import { local, decision } from "./local.js";

const $ = (q) => document.querySelector(q);
const map = $("#map"),
  home = $("#home"),
  tools = $("#tools");
let chitTimer;
const infoDock = $("#info").parentElement;
function clearChitNote() {
  clearTimeout(chitTimer);chitTimer=null;
  infoDock.querySelector(".chit-note")?.remove();
}
const crop = camera(map, (el) => {
  if(!el?.dataset.chit&&!controller?.spectator)return inspect(el?.dataset.id);
  if(!el||!el.getAttribute("aria-label"))return;
  if(!map.contains(el))return;
  clearChitNote();
  const note=document.createElement("span");
  note.className="chit-note";
  note.setAttribute("role","status");
  note.textContent=el.getAttribute("aria-label");
  // An absolutely positioned sibling cannot make an empty #info section
  // nonempty or change the board crop.
  infoDock.append(note);
  chitTimer=setTimeout(()=>{note.remove();chitTimer=null;},5000);
});
const names = ["Vega", "Atlas", "Nova", "Luna"];
let p5Selected=new Set(),p5Reward="",p5From="",p5Obstacle=null;
let piratePiece="";
let controller,
  crew = [],
  s,
  seat,
  locked = false,
  mode = "",
  selection = "",
  viewedPlayer,
  give = {},
  want = {},
  expanded = false,
  message = "",
  landing = "",
  menu = "",
  handlers = [];
// The server owns every deadline. This private display reads the adapter's
// monotonic remaining time; it never submits a command or polls the service.
let turnClockLoop=null;
const clockKinds={main:"Turn time remaining",roll:"Roll time remaining",trade:"Trade response time remaining",mandatory:"Response time remaining"};
function privateClock() {
  if(!controller?.remote||controller.spectator||s?.phase==="finished")return null;
  const clock=controller.clock;
  return clock&&Object.hasOwn(clockKinds,clock.kind)&&Number.isFinite(clock.remaining)?clock:null;
}
function stopTurnClock() {
  clearInterval(turnClockLoop);turnClockLoop=null;
  $(".turn-clock")?.remove();
}
function paintTurnClock() {
  const node=$(".turn-clock"),clock=privateClock();
  if(!node||!clock)return;
  const seconds=Math.max(0,Math.ceil(clock.remaining/1000));
  const text=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
  if(node.textContent!==text)node.textContent=text;
  node.classList.toggle("urgent",seconds<=5);
  // An unchanged paused clock remains visible on the owning player's turn.
  const title=clockKinds[clock.kind]+(clock.frozen?" (paused)":"");
  if(node.title!==title)node.title=title;
}
function mountTurnClock() {
  const clock=privateClock();
  if(!clock){stopTurnClock();return;}
  let target=$("#actions");
  if(clock.kind==="trade"&&$("#panel")?.childNodes.length)target=$("#panel");
  else if(clock.kind==="mandatory"){
    // Some responses (discard, resource claims, trade bundles) use the
    // bottom action panel; others use the top action panel or map alone.
    if($("#panel button")||$("#selector button"))target=$("#panel");
    else if(mode!=="player"&&$("#info button:not(.dismiss)"))target=$("#info");
  }
  if(!target){stopTurnClock();return;}
  const existing=$(".turn-clock");
  const node=existing??document.createElement("span");
  node.className="turn-clock";
  node.setAttribute("role","timer");node.setAttribute("aria-live","off");
  node.setAttribute("aria-label",clockKinds[clock.kind]);
  node.dataset.kind=clock.kind;
  if(node.parentElement!==target)target.append(node);
  paintTurnClock();
  if(turnClockLoop===null)turnClockLoop=setInterval(paintTurnClock,250);
}
// A throttled background tab catches up from the authoritative local anchor
// immediately on return, without rebuilding the board or the response panels.
document.addEventListener("visibilitychange",()=>{if(!document.hidden)paintTurnClock();});
const mine = () => s.players[seat];
const creditBalances=(state=s)=>state?.creditStatus?.balances??state?.discovery?.credits;
const legal = (type, match = () => true) =>
  s.actions.find((a) => a.type === type && match(a));
const has = (type) => !!legal(type);
const caption = {
  road: "Road",
  rover: "Rover",
  bridge:"Bridge",
  ...structureNames,
  buy: "Development card",
};
const award = { get route(){return s&&frontier(s)?"Longest route":"Longest Road";}, army: "Largest Army" };
const handoff = () => crew[seat].name;
const avatar = (id) => playerIcon(crew[id].color);
const bin = (bundle, hand) =>
  orderedResourceEntries(bundle)
    .map(
      ([k, n]) =>
        `<span class="unit" role="img" aria-label="${label(k)} ${n}" title="${label(k)}">${k==="credits"?creditHolding(n):stack(k, n, hand?.[k])}</span>`,
    )
    .join("");
const eye='<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 12Q12 -2 22 12Q12 26 2 12Z"/><circle cx="12" cy="12" r="3.2"/></svg>';
let guideSeat=null,inviteDraft="",inviteNotice="",spectatorQueue=[],spectatorNoticeTimer,spectatorRoll=null;
const glyphs = {
  "Mission progress":"M3 4v16H21M6 17l4-7 4 3 6-8M16 5h4v4",
  "Finish Rover":"M5 5l14 14M19 5 5 19",
  "Move Rovers":"M4 12h15m-5-5 5 5-5 5",
  Hauler:"M2 7h12v11H2zM14 10h4l4 4v4h-8M17 10v4h5M6 18a2 2 0 1 0 4 0M16 18a2 2 0 1 0 4 0",
  Open:"M3 7l9-5 9 5-9 5ZM3 7v10l9 5 9-5V7M12 12v10M5 10l-3-5m17 5 3-5",
  Secure:"M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4M12 15v3",
  "Move Rover": "M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4",
  "Leave game": "M10 3H3v18h7M8 12h13m-5-5 5 5-5 5",
  "Building costs": "M3 3h18v18H3zM7 8h1m4 0h5M7 12h1m4 0h5M7 16h1m4 0h5",
  "Return home": "M2 12 12 3l10 9M5 10v11h5v-7h4v7h5V10",
  "Retry opponent": "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  "Reveal hand":
    "M2 12Q12 -2 22 12Q12 26 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  "End Turn": "M4 4v16l12-8ZM20 4v16",
  Mission: "M7 8a5 5 0 1 1 7.5 4.3Q12 14 12 16M12 20v.2",
  Supply: "M2 7l10-5 10 5v10l-10 5-10-5zM2 7l10 5 10-5M12 12v10M7 5l10 5",
  Counteroffer: "M9 4 2 11l7 7v-5q9 0 13 7Q22 8 9 8Z",
  Play: "M6 3v18l15-9Z",
  Back: "M10 4l-8 8 8 8M2 12h20",
  Discard: "M3 6h18M9 3h6M6 6l1 15h10l1-15M10 10v7m4-7v7",
  confirm: "M3 12l6 6L21 5",
  cancel: "M5 5l14 14M19 5 5 19",
};
function symbol(name) {
  if(name==="Exchange for Credits")return creditExchangeIcon();
  if (name === "Trade")
    return `<svg class="trade-art" viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
      <path d="M7 22H37 M15 14L7 22L15 30 M29 14L37 22L29 30"/>
    </svg>`;
  if (name === "Buy card")
    return '<svg class="deckArt" aria-hidden="true" viewBox="0 0 32 32" stroke-linejoin="round"><g stroke="#ffdfab" stroke-width="1.5"><rect x="3" y="6" width="18" height="23" rx="3" fill="#774529" transform="rotate(-10 12 17)"/><rect x="10" y="2" width="19" height="25" rx="3" fill="#25425b"/></g><circle cx="19.5" cy="14.5" r="7.5" fill="#be5030"/><path fill="#fff2c9" d="M19.5 7l2 5 5 .5-4 3.5 1.2 5-4.2-2.8-4.2 2.8 1.2-5-4-3.5 5-.5z"/></svg>';
  if (name === "Station")
    return `<img alt="" src="${sprite("assets/trading-cargo-packages.webp")}">`;
  if (name === "Reject")
    return '<svg class="stop" aria-hidden="true" viewBox="0 0 24 24"><polygon points="8,1 16,1 23,8 23,16 16,23 8,23 1,16 1,8" fill="#bd302b" stroke="#fff3e7" stroke-width="1.5"/><path stroke="white" stroke-width="3" d="M6 12h12"/></svg>';
  if(name==="Invite spectator")return eye;
  if(name==="Send spectator invitation")return '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8"><path d="M3 5h18v14H3zM3 5l9 7 9-7M16 15h5m-2.5-2.5v5"/></svg>';
  const key = /Cancel/.test(name)
    ? "cancel"
    : /^Discard/.test(name)
      ? "Discard"
      : name;
  return `<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${glyphs[key] ?? glyphs.confirm}"/></svg>`;
}
function costArt(type) {
  if(type==="bridge")return '<svg class="bridge-cost-icon" aria-hidden="true" viewBox="0 0 32 32"><g transform="rotate(-22 16 16)" fill="none" stroke="#f58732" stroke-width="2.4" stroke-linecap="round"><path d="M3 12H29M3 20H29M5 12v8M12 12v8M20 12v8M27 12v8"/></g></svg>';
  if(type==="rover") return `<img alt="" src="${sprite("assets/rover.svg")}">`;
  if (type === "road")
    return '<svg aria-hidden="true" viewBox="0 0 32 32"><rect x="2" y="13" width="28" height="6" rx="2" fill="#f58732" stroke="#ffd6a0" transform="rotate(-22 16 16)"/></svg>';
  if (type === "buy") return symbol("Buy card");
  return `<img alt="" src="${sprite(type === "base" ? "assets/base.webp" : "assets/habitat.svg")}">`;
}
function guides() {
  const {title, objective, rows} = mission(s);
  const prices = {...costs,...(frontier(s)?{rover:roverCost}:{}),...(s.bridges?{bridge:RULES5.credits.bridgeCost}:{})};
  const build = discovery(s)?discoveryCosts(s,discoveryUI())+(usesProgress(s)?advancedCosts():""):Object.entries(prices).filter(([k])=>!usesProgress(s)||k!=="buy").map(([type, price]) =>
    `<div class="costRow">${costArt(type)}<div>${caption[type]}</div><div>${
      orderedResourceEntries(price).map(([k,n])=>bin({[k]:1}).repeat(n)).join("")
    }</div></div>`).join("") +
    (usesProgress(s)?advancedCosts():"");
  const brief = `<b>Mars: Watney's Outpost - Colony</b><strong>${title}</strong><h3>Objective</h3><b>${objective}</b><p>${discovery(s)?"Habitat 1 VP · Depot 2 VP"+(usesProgress(s)?" · Outpost 2 VP":""):"Habitat 1 VP · Outpost 2 VP"}</p>` +
    rows.map(([heading,copy])=>`<h3>${heading}</h3><p>${copy}</p>`).join("");
  const cards=[["Building costs",build],["Mission",brief],...(usesProgress(s)?[["Development",reference(s,controller?.spectator?s.active:seat)]]:[]),...(s.freight?[["Hauler",haulerGuide(controller?.spectator?s.active:seat)]]:[]),...(discovery(s)&&Object.keys(s.discovery?.missions??{}).length?[["Mission progress",missionProgressGuide(s,crew)]]:[])];
  put("#guides", cards.map(([name,content],i)=>{
    return `<aside class="guide" aria-label="${name}"><button hidden aria-label="Show ${name}" title="Show ${name}">${name==="Development"?icon("research"):name==="Hauler"?symbol("Hauler"):symbol(name)}</button>
      <article><div class="guide-title"><h2>${name}</h2><button aria-label="Close ${name}" title="Close ${name}">${symbol("cancel")}</button></div>
      <div class="guide-copy" tabindex="0">${content}</div></article></aside>`;
  }).join(""));
  for(const guide of document.querySelectorAll(".guide")){
    const article=guide.querySelector("article"), show=guide.firstElementChild;
    const close=article.querySelector("button");
    const toggle=hidden=>{
      article.hidden=hidden;
      show.hidden=!hidden;
      (hidden?show:close).focus({preventScroll:true});
    };
    close.onclick=()=>toggle(true);
    show.onclick=()=>toggle(false);
  }
}
function visitGuide(index) {
  menu="";
  render();
  const guide=$("#guides").children[index];
  if (!guide.firstElementChild.hidden) guide.firstElementChild.click();
  crop.visit(index);
  guide.querySelector("article button").focus({preventScroll:true});
}
function btn(title, fn, disabled = false, style = "", aria = "") {
  const key = handlers.push(fn) - 1;

  if (s && !aria) {
    aria = title;
    title = symbol(title);
  }
  return (
    '<button type="button" data-key="' +
    key +
    '" class="' +
    style +
    '" ' +
    (aria && style !== "identity" ? 'title="' + aria + '" ' : "") +
    (aria ? 'aria-label="' + aria + '" ' : "") +
    (disabled ? "disabled" : "") +
    ">" +
    title +
    "</button>"
  );
}
// The scroll strip has one keyboard stop per badge. Ignore drag-generated clicks.
const crewStrip = $("#crew");
const gameMenu = $("#menu");
let badgePress;
crewStrip.addEventListener("pointerdown", (e) => {
  badgePress = { x: e.clientX, y: e.clientY, left: crewStrip.scrollLeft };
});
crewStrip.addEventListener("pointercancel", () => {
  badgePress = null;
});
crewStrip.addEventListener("pointermove", (e) => {
  if (
    badgePress &&
    Math.hypot(e.clientX - badgePress.x, e.clientY - badgePress.y) > 7
  )
    badgePress = null;
});
// WebKit dispatches taps on non-button descendants when their strip
// has its own click listener. Keep one native button per keyboard stop.
crewStrip.addEventListener("click", (e) => {
  const badge = e.target.closest(".badge");
  if (!badge) return;
  if (
    e.detail &&
    (!badgePress || Math.abs(crewStrip.scrollLeft - badgePress.left) > 2)
  ) {
    e.stopPropagation();
    return;
  }
  if (!e.target.closest("button")) badge.querySelector("button")?.click();
});
document.addEventListener("click", (e) => {
  const button = e.target.closest("[data-key]");
  if (button && !button.disabled){clearChitNote();handlers[button.dataset.key]?.();}
});
function put(q, html = "") {
  $(q).innerHTML = html;
}
let alertText = "",
  currentNotice = "",
  noticeTimer;
let reportedRaid=0,previousSites={},raidArrivalShown=false;
function showNotice() {
  const raid=s.lastRoll?.raid;
  if(!usesProgress(s) || !raid || s.raid.position!==0)raidArrivalShown=false;
  if(usesProgress(s) && raid){
    const first=s.raid.arrivals>reportedRaid;
    if(first){reportedRaid=s.raid.arrivals;raidArrivalShown=true;}
    const summary=raidSummary(raid,previousSites,s.buildings,s.players,crew,first);
    if(summary)message=summary;
  }
  if(usesProgress(s))previousSites=s.buildings;
  if (message) {
    currentNotice = message;
    message = "";
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      currentNotice = "";
      // The engine has already reset the attack counter. Show the arrival
      // during the normal notice, then reveal the start position without
      // affecting the game state, focus, camera or bot scheduler.
      if(raidArrivalShown){
        raidArrivalShown=false;
        const start=map.querySelector(".raid-route .raid-stop")?.parentElement;
        const marker=map.querySelector(".marauder")?.parentElement;
        if(start&&marker)marker.setAttribute("transform",start.getAttribute("transform"));
      }
      put("#notice", controller.warning || botFailure || alertText || "");
      crop(false);
    }, 5000);
  }
  put(
    "#notice",
    controller.warning || botFailure || alertText || currentNotice,
  );
}
function clear() {
  alertText = mode = selection = message = menu = landing = "";
  expanded = false;
  give = {};
  want = {};
  p5Selected=new Set();p5Reward="";p5From="";p5Obstacle=null;
  piratePiece="";
}
function choose(next = "") {
  clearChitNote();
  clear();
  mode = next;
  render();
}
function homeScreen(setup = false) {
  clearChitNote();
  handlers = [];
  gameMenu.remove();
  put("#crew", "<span>Local test table</span>");
  if (!setup) {
    put("#crew", "<span>Single player</span>");
    soloHome(home, beginSolo, (intent) =>
      online(
        home,
        () => homeScreen(),
        (adapter) => {
          controller = adapter;
          crew = adapter.crew;
          enter();
          adapter.watch((changed, sameOffer, expired, command) => {
            if (controller !== adapter) return;
            const next = adapter.view();
            if(adapter.spectator){if(adapter.ended&&next?.phase!=="finished"){leave();const inbox=$("#inbox");if(inbox)inbox.textContent="Game ended or access is no longer available.";return;}if(next){s=next;render();}return;}
            if(adapter.ended){const reason=adapter.endReason;leave();const inbox=$("#inbox");if(inbox)inbox.textContent=reason;return;}
            if (changed) {
              const preserve = menu;
              const simultaneous =
                s.phase === next.phase &&
                (next.phase === "trade"
                  ? sameOffer
                  : next.turn === s.turn && (next.phase==="discard" ||
                    (next.phase==="hub"&&s.choicesDue===next.choicesDue))) &&
                next.actions.length &&
                s.active === next.active;
              if (!simultaneous) clear();
              menu = preserve;
              if(next.fleet&&(next.fleet.battle?.turn===s.turn||
                  next.lastRoll?.revision!==s.lastRoll?.revision&&!next.lastRoll?.opening))
                message=fleetReport(next);
              if(next.research?.data[seat]>s.research?.data[seat])
                message="Research data · +"+(next.research.data[seat]-s.research.data[seat]);
              if(next.projects?.[seat]&&next.projects[seat].level!==s.projects[seat]?.level)
                message=projects[next.projects[seat].id].name+" · Level "+next.projects[seat].level+" / 4";
              if (expired) message = "Offer expired";
              else if ((s.offer || command === "offer") && !next.offer)
                message =
                  command === "cancel" ? "Offer cancelled" : "No trade agreed";
              const t = next.lastTrade;
              if (t?.revision === next.revision)
                message =
                  crew[t.actor].name +
                  " gave " +
                  bin(t.give) +
                  " to " +
                  crew[t.partner].name +
                  " for " +
                  bin(t.receive);
              if (next.lastAward?.revision === next.revision) {
                const { holder, award: key } = next.lastAward;
                message =
                  award[key] +
                  (holder === null ? " unclaimed" : " · " + crew[holder].name);
              }
            }
            if(changed){const notice=[discoveryNotice(s,next),creditNotice(s,next)].filter(Boolean).join(" · ");if(notice)message=notice;}
            s = next;
            render();
          });
        },
        intent,
      ),
    );
    return;
  }
  const options =
    '<h2>Local test table</h2><p>Pass this device between seats. Each seat reveals its own hand. No saves.</p><label>Seats <select id="seats"><option>3</option><option>4</option></select></label>' +
    layoutField("board") +
    '<div class="toggle">Fair Space Pirate<input aria-label="Fair Space Pirate" id="fair" type="checkbox"></div>' +
    names
      .map(
        (n, i) =>
          '<label class="identity" style="--team:' +
          colors[i] +
          '"><b>' +
          (i + 1) +
          '</b><input aria-label="Seat ' +
          (i + 1) +
          ' name" required maxlength="12" value="' +
          n +
          '"><select aria-label="Seat ' +
          (i + 1) +
          ' colour">' +
          colors
            .slice(0, 4)
            .map(
              (c, j) =>
                "<option " +
                (i === j ? "selected" : "") +
                ' value="' +
                c +
                '">' +
                colorNames[j] +
                "</option>",
            )
            .join("") +
          "</select></label>",
      )
      .join("") +
    '<p role="alert"></p><button class="primary">Begin game</button> ' +
    btn("Back", () => homeScreen());
  home.innerHTML = "<form>" + options + "</form>";
  const rows = [...document.querySelectorAll(".identity")];
  $("#seats").onchange = () => {
    rows[3].hidden = $("#seats").value === "3";
    rows[3].querySelector("input").disabled = rows[3].hidden;
  };
  $("#seats").onchange();
  rows.forEach(
    (row) =>
      (row.querySelector("select").onchange = (e) =>
        row.style.setProperty("--team", e.target.value)),
  );
  $("form").onsubmit = (e) => {
    e.preventDefault();
    crew = rows
      .filter((r) => !r.hidden)
      .map((row) => ({
        name: row
          .querySelector("input")
          .value.trim()
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .replaceAll('"', "&quot;"),
        color: row.querySelector("select").value,
      }));
    if (
      crew.some((p) => !p.name) ||
      new Set(crew.map((p) => p.name.toLowerCase())).size !== crew.length ||
      new Set(crew.map((p) => p.color)).size !== crew.length
    ) {
      $("[role=alert]").textContent =
        "Use unique names and colours for each seat.";
      return;
    }
    controller = local({
      seats: crew.length,
      mode: $("#board").value,
      fair: $("#fair").checked,
    });
    enter();
  };
}
let difficulty = "",
  timer,
  botFailure = "";
function waiting() {
  if (controller?.remote) return controller.paused || !s.actions.length;
  return !!difficulty && s.phase !== "finished" && decision(s) !== 0;
}
function beginSolo(adapter, players, level) {
  controller = adapter;
  crew = players.map((p, i) => ({ ...p, bot: i !== 0 }));
  difficulty = level;
  enter();
}
function enter() {
  home.hidden = true;
  home.replaceChildren();
  $("main").hidden = false;
  $("header").prepend(gameMenu);
  gameMenu.hidden = false;
  $("#menu").onclick = () => {
    clearChitNote();
    menu = menu ? "" : "main";
    render();
  };
  seat = controller.remote
    ? controller.seat
    : difficulty
      ? 0
      : decision(controller.view(null));
  s = controller.view(seat);
  reportedRaid=0;previousSites={};raidArrivalShown=false;
  guideSeat=null;inviteDraft=inviteNotice="";spectatorQueue=[];spectatorRoll=null;
  document.body.toggleAttribute("data-spectator",!!controller.spectator);
  if(controller.spectator)infoDock.append($("#notice"));
  guides();
  render();
  crop(true);
}
function leave() {
  stopTurnClock();
  clearChitNote();
  put("#guides");
  controller?.close?.();
  clearTimeout(timer);
  clearTimeout(noticeTimer);
  clearTimeout(spectatorNoticeTimer);spectatorNoticeTimer=null;spectatorQueue=[];spectatorRoll=null;
  $("#spectator-tag")?.remove();$("#spectator-nickname")?.remove();$("#spectator-count")?.remove();
  $("main").after($("#notice"));
  delete document.body.dataset.spectator;
  currentNotice = "";raidArrivalShown=false;
  clear();
  s = controller = null;
  crew = [];
  difficulty = botFailure = previousMap = "";
  locked = false;
  map.replaceChildren();
  map.removeAttribute("inert");
  $("header").removeAttribute("inert");
  $("#results").hidden = tools.hidden = $("main").hidden = true;
  for (const q of [
    "#tools",
    "#info",
    "#notice",

    "#selector",
    "#panel",
    "footer",
    "#results",
  ])
    put(q);
  $("#crew").classList.remove("large");
  delete document.body.dataset.phase;
  delete document.body.dataset.frontier;
  delete document.body.dataset.prosperity;
  delete document.body.dataset.discovery;
  home.hidden = false;
  homeScreen();
}
function schedule() {
  clearTimeout(timer);
  if (
    controller.remote ||
    !waiting() ||
    menu ||
    controller.paused ||
    botFailure
  )
    return;
  const revision = s.revision;
  timer = setTimeout(function botTick() {
    if (!s || s.revision !== revision || !waiting() || menu) return;
    try {
      const before=s;
      const { view, actor, report } = controller.tick();
      clear();
      s = view;
      message = crew[actor].name + " " + report;
      if(s.fleet&&(s.fleet.battle?.turn===before.turn||before.lastRoll?.revision!==s.lastRoll?.revision&&!s.lastRoll?.opening))message+=" · "+fleetReport(s);
      if(s.expedition){
        const edge=Object.keys(before.expedition.rewards).find(k=>!s.expedition.rewards[k]);
        if(edge)message+=" · "+before.expedition.rewards[edge].kind+" recovered";
      }
      if(s.research&&s.research.data[seat]>before.research.data[seat])message+=" · +"+(s.research.data[seat]-before.research.data[seat])+" Research data";
      if (s.lastAward?.revision === s.revision)
        message +=
          " · " +
          award[s.lastAward.award] +
          (s.lastAward.holder === null
            ? " unclaimed"
            : " · " + crew[s.lastAward.holder].name);
      if (s.lastTrade?.revision === s.revision) {
        const t = s.lastTrade;
        message =
          crew[t.actor].name +
          " gave " +
          bin(t.give) +
          " to " +
          crew[t.partner].name +
          " for " +
          bin(t.receive);
      }
      const notice=[discoveryNotice(before,s),creditNotice(before,s)].filter(Boolean).join(" · ");if(notice)message=notice;
      render();
    } catch {
      botFailure = "Opponent paused. Retry or leave via Menu.";
      render();
    }
  }, botDelay(s.phase));
}
function discoveryEventText(e){
 const name=id=>crew[id]?.name??"Player";
 switch(e.type){
 case "discoveryReveal":return name(e.actor)+" discovered "+(types.includes(e.resource)?label(e.resource):discoveryName(e.resource));
 case "discoveryCapture":return "Pirate Outpost captured · "+(e.participants??[]).map(name).join(", ")+(e.hero!=null?" · "+name(e.hero)+" earns the capture reward":"")+(e.rolls?.length?" · "+e.rolls.map(r=>name(r.actor)+" "+die(r.die)+" + "+r.crew+" = "+r.total).join(" · "):"");
 case "discoverySearch":return name(e.actor)+" searched · "+die(e.die)+" · "+(e.tile?"Meteorite discovered":"No Meteorite discovered");
 case "discoveryChase":return name(e.actor)+" chased Space Pirate · "+die(e.die)+" · "+(e.success?"Pirate removed":"Pirate remains");
 case "discoveryDelivery":return name(e.actor)+" delivered "+(e.mission==="recovery"?"a Meteorite":"a Prototype");
 case "discoveryFound":return name(e.actor)+" founded a Habitat";
 default:return "";
 }
}
function discoveryNotice(before,after){
 const x=before?.discovery,d=after?.discovery;if(!x||!d)return "";
 const events=(d.lastCaptures??[]).filter(c=>!(x.lastCaptures??[]).some(old=>old.serial===c.serial)).map(c=>({type:"discoveryCapture",...c}));
 for(const [key,type] of [["lastReveal","discoveryReveal"],["lastSearch","discoverySearch"],["lastChase","discoveryChase"],["lastDelivery","discoveryDelivery"],["lastFound","discoveryFound"]]){
  if(d[key]&&d[key].serial!==x[key]?.serial)events.push({type,actor:before.active,...d[key]});
 }
 return events.map(discoveryEventText).filter(Boolean).join(" · ");
}
function creditNotice(before,after){
  const old=creditBalances(before),next=creditBalances(after);
  if(!old||!next)return "";
  return next.map((n,id)=>{
    const change=n-old[id];
    return change?crew[id].name+" · "+(change>0?"+":"")+countLabel(change,"Credit")+" · balance "+n:"";
  }).filter(Boolean).join(" · ");
}
function send(action,remaining=[]) {
  if(controller?.spectator)return;
  if (
    !action ||
    locked ||
    waiting() ||
    controller.paused ||
    s.phase === "finished"
  )
    return;
  if (controller.remote)
    return controller.send({
      version: s.version,
      actor: seat,
      revision: s.revision,
      action,
    },remaining);
  const old = s;
  try {
    const result = controller.submit({
      version: s.version,
      actor: seat,
      id: "local-" + s.revision,
      revision: s.revision,
      action,
    });
    clear();
    const next = decision(result);
    if (
      ((action.type === "habitat" || action.type==="base") && old.phase === "initialHabitat") ||
      (action.type === "roll" && result.phase === "action")
    ) {
      const gain = resourcesFor().filter(
        (k) => result.players[seat].hand[k] > old.players[seat].hand[k],
      );
      if (gain.length)
        message =
          (action.type === "roll" ? "Produced · " : "Starting resources · ") +
          bin(
            Object.fromEntries(
              gain.map((k) => [
                k,
                result.players[seat].hand[k] - old.players[seat].hand[k],
              ]),
            ),
          );
    }
    if(frontier(result)){
      if(result.fleet&&(action.type==="roll"||action.type==="end"&&result.fleet.battle?.turn===old.turn))message=fleetReport(result);
      if(action.type==="reserve"||action.type==="construct")message=projects[action.project].name+" · Level "+result.projects[seat].level+" / 4";
      const reward=old.expedition?.rewards[action.edge];
      if(reward&&!result.expedition.rewards[action.edge])message=reward.kind==="point"?"Expedition · +1 VP":reward.kind==="card"?(usesProgress(result)?"Choose a progress card reward":"Development card recovered"):"Trading Station recovered";
      if(result.research&&result.research.data[seat]>old.research.data[seat])message="Research data · +"+(result.research.data[seat]-old.research.data[seat]);
      const points=result.territories[seat].bonus.length-old.territories[seat].bonus.length;
      const revealed=result.tiles.find((t,i)=>t.resource!=="unknown" && old.tiles[i].resource==="unknown");
      if(points) message="New territory · +"+points*result.bonusValue+" VP";
      if(revealed) message="Discovered "+({open:"Open terrain",hub:"Resource hub",barren:"Barren ground"}[revealed.resource]??label(revealed.resource));
    }
    if(action.type==="confront")message=result.encounters?.last?.success?"Sentinel cleared · +1 VP":"Sentinel resisted · Guardian on standby";
    if(action.type==="takeResource")message="Took a resource from "+crew[action.victim].name;
    if(action.type==="guardian"&&result.outbreak)message="Sentinel removed";
    if(result.pipeline&&old.pipeline&&!old.pipeline.complete&&result.pipeline.complete)message="Water Lifeline completed · Food production restored";
    if(result.outbreak&&old.outbreak&&result.outbreak.deployed>old.outbreak.deployed)message="Sentinels deployed · "+result.outbreak.deployed+" / 18";
    if (action.type === "pirate")
      message =
        action.victim === null
          ? (result.fleet?"Skipped taking a resource":action.tile==="frame"?"Travel Pirate on frame · Nothing taken":"Pirate moved · Nothing taken")
          : (action.takeData?"Pirate took Research data from ":"Pirate took one card from ") + crew[action.victim].name;
    if (result.lastAward?.revision === result.revision)
      message =
        award[result.lastAward.award] +
        " · " +
        (result.lastAward.holder === null
          ? "Unclaimed"
          : crew[result.lastAward.holder].name);
    if (result.lastTrade?.revision === result.revision) {
      const t = result.lastTrade;
      message =
        crew[t.actor].name +
        " gave " +
        bin(t.give) +
        " to " +
        crew[t.partner].name +
        " for " +
        bin(t.receive);
    } else if ((old.offer || action.type === "offer") && !result.offer)
      message =
        action.type === "cancel" ? "Offer cancelled" : "No trade agreed";
    if (["batch", "exchange"].includes(action.type)) {
      const plan = action.type === "exchange" ? [action] : controllerPlan;
      const unit = !discovery(result)&&plan.find((u) => u.rate < 4);
      if (unit)
        landing = result.stations.find(
          (t) =>
            t.resource === (unit.rate === 3 ? "any" : unit.give) &&
            (customGraph(result)?geometry(result).edges[t.edge]:boardFor(result.config.seats).graph.edges.get(t.edge))
              .ends.some((v) => result.buildings[v]?.owner === seat),
        )?.edge;
      message = unit ? "Station exchange complete" : "Supply exchange complete";
    }
    const notice=[discoveryNotice(old,result),creditNotice(old,result)].filter(Boolean).join(" · ");if(notice)message=notice;
    locked = !difficulty && next !== seat && result.phase !== "finished";
    seat = difficulty ? 0 : next;
    s = locked ? controller.view(null) : result;
    render();
  } catch (err) {
    clear();
    const publicState = controller.view(null);
    const next = decision(publicState);
    locked = !difficulty && (locked || next !== seat);
    seat = difficulty ? 0 : next;
    s = locked ? publicState : controller.view(seat);
    alertText = err.message.includes("Stale")
      ? "State changed. Review the current choices."
      : err.message;
    if (old.offer && !s.offer) alertText = "Offer closed or expired.";
    render();
  }
}
function reveal() {
  s = controller.view(seat);
  locked = false;
  render();
}
function discoveryUI(){return {btn,send,close,bin,creditHolding,costArt,takeChoices};}
function discoveryInspect(id){
 if(!id)return false;
 if(mode==="samplePay"&&s.actions.some(a=>a.type==="sampleRedeem"&&a.reward===p5Reward&&(a.edge??a.rover??a.vertex)===id)){selection=id;render();return true;}
 const find=(type,test)=>legal(type,test);
 if(["initialDepot","initialHabitat","initialRoad","initialRover","freeRoad"].includes(s.phase)){
  const a=s.actions.find(a=>discoveryBuildTypes.includes(a.type)&&(a.edge??a.vertex)===id);if(a)send(a);return true;
 }
 if(s.phase==="movement"){
  const rover=find("discoverySelectRover",a=>a.rover===id),reveal=find("discoveryReveal",a=>a.tile===id),move=find("discoveryMove",a=>a.to===id),found=find("discoveryFound",a=>a.vertex===id);
  if(rover||reveal)return send(rover??reveal),true;
  if(move&&!move.tribute)return send(move),true;
  if(move||found){selection=id;mode="";render();return true;}
  if(id===s.discovery.movement?.selected){selection="";render();}
  return true;
 }
 if(s.phase==="discoveryPirate"){if(find("discoveryPirate",a=>a.tile===id)){selection=id;render();}return true;}
 if(s.phase==="action"){
  if(["deploy","march","claimBase","progressDevelop"].includes(mode)||s.units?.[id])return false;
  if(s.actions.some(a=>(discoveryBuildTypes.includes(a.type)||a.type==="replaceDiscoveryRover"||a.type==="discardDiscoveryCargo")&&(a.vertex===id||a.edge===id))){selection=id;mode="discoveryBuild";render();return true;}
  if(usesProgress(s)&&s.actions.some(a=>a.vertex===id||a.target===id))return false;
  return true;
 }
 return false;
}
function discoveryPlayerInfo(id,observer){
 const player=s.players[id],d=s.discovery;if(!player||!d)return "";
 const owned=Object.values(s.buildings).filter(b=>b.owner===id),rovers=Object.values(d.rovers).filter(r=>r.owner===id),depots=Object.values(d.depots).filter(r=>r.owner===id);
 const n=k=>owned.filter(b=>b.kind===k).length;
 const parts=[crew[id].name,player.points+" VP",...(!observer?[countLabel(player.resources??player.basic??0,"resource")]:[]),countLabel(n("habitat"),"Habitat"),countLabel(depots.length,"Depot"),countLabel(Object.values(s.roads).filter(owner=>owner===id).length,"Road"),countLabel(rovers.length,"Rover"),countLabel(d.credits[id],"Credit")];
 if(usesProgress(s))parts.push(countLabel(n("base"),"Outpost"),...(!observer?[countLabel(player.commodities??0,"commodity","commodities")]:[]),countLabel(Object.values(s.units??{}).filter(u=>u.owner===id).length,"Guardian"));
 for(const [key,track] of Object.entries(d.missions)){const pos=track.positions[id],points=(track.milestones[pos]??0)+Number(pos>0&&track.leader===id);parts.push(pretty(key)+": "+points+" VP");}
 if(s.survey?.contaminatedHolder===id)parts.push("Contaminated Sample",s.survey.winTargets[id]+" VP to win");
 return parts.join(" · ");
}
function updateMissionProgress(){
 const copy=$("#guides .guide[aria-label='Mission progress'] .guide-copy");if(!copy)return;
 const content=missionProgressGuide(s,crew);if(copy.dataset.frame!==content){copy.innerHTML=content;copy.dataset.frame=content;}
}
function inspect(id) {
  if (!s || locked || waiting() || s.phase === "finished") return;
  clearChitNote();
  if(discovery(s)&&discoveryInspect(id))return;
  if((prosperity(s)||discovery(s)&&s.survey)&&prosperityInspect(id))return;
  if(s.version===4&&s.phase==="effect"){
    const choices=s.actions.filter(a=>a.type==="effectChoose"&&(a.target===id||String(a.target).split("|")[1]===id));
    if(s.effect?.kind==="number-source"&&choices.length){selection=id;render();return;}
    if(choices.length===1)return send(choices[0]);
    if(choices.length>1){selection=id;render();}
    return;
  }
  if(s.outbreak&&mode==="clearSentinel"){const a=legal("guardian",a=>a.tile===id);if(a)send(a);return;}
  if(usesProgress(s)){
    if(mode==="deploy"){const a=legal("deploy",x=>x.vertex===id);if(a)send(a);return;}
    if(mode==="march"||mode==="claimBase"){
      const a=mode==="march"?legal("relocate",x=>x.vertex===selection&&x.to===id):
        legal("develop",x=>x.track===selection&&x.vertex===id);
      if(a)send(a);
      return;
    }
    if(s.phase==="retreat"||s.phase==="decision"||s.phase==="progress"){
      const a=s.actions.find(x=>x.vertex===id||x.target===id||(mode==="progressDevelop"&&x.target===selection+"|"+id));
      const routes=s.version===4?s.actions.filter(a=>["road","rover"].includes(String(a.target).split("|")[0])&&String(a.target).split("|")[1]===id):[];
      if(routes.length===1)return send(routes[0]);
      if(routes.length>1){selection=id;render();return;}
      if(id&&a)send(a);
      else if(id&&s.actions.some(x=>x.target?.startsWith?.(id+"|"))){selection=id;render();}
      return;
    }
  }
  if(customGraph(s)) {
    if(s.phase==="recover"){
      const choices=s.actions.filter(a=>a.edge===id);
      if(choices.length===1)send(choices[0]);
      else if(choices.length){selection=id;mode="recover";render();}
      return;
    }
    if(s.phase==="station"){
      const place=legal("station",a=>a.edge===id);
      if(place) send(place);
      return;
    }
    if(mode==="relocate"){
      const move=legal("moveRover",a=>a.from===selection && a.edge===id);
      if(move) send(move);
      return;
    }
    if(id?.startsWith("e") && ["initialRoad","freeRoad","action","roll"].includes(s.phase)){
      if(s.phase==="initialRoad") {
        const pieces=s.actions.filter(a=>a.edge===id && ["road","rover"].includes(a.type));
        if(pieces.length===1) return send(pieces[0]);
        if(!pieces.length) return;
      }
      if(selection===id) return choose();
      if(!s.actions.some(a=>a.from===id || (a.edge===id && a.type!=="moveRover")) &&
         s.rovers[id]!==seat && s.roads[id]!==seat) return;
      clear();
      mode="route";
      selection=id;
      return render();
    }
  }
  if (["initialHabitat", "initialRoad", "freeRoad"].includes(s.phase)) {
    const a = s.actions.find((a) => a.vertex === id || a.edge === id);
    if (id && a) send(a);
    return;
  }
  if (s.phase === "pirate") {
    if (pirateMoveActions(s,piratePiece).some(a=>a.tile===id&&a.tile!=="frame")) {
      mode = "";
      selection = id;
      render();
    }
    return;
  }
  if (id?.startsWith("t") || !["action", "roll"].includes(s.phase)) return;
  const owner = s.buildings[id]?.owner ?? s.roads[id];
  if (
    s.buildings[id]?.owner === null ||
    (owner !== undefined && owner !== seat)
  )
    return;
  if (
    id?.startsWith("e") &&
    owner === undefined &&
    !roads(s, seat).some((a) => a.edge === id)
  )
    return;
  // Empty vertices can still expose an unaffordable build cost, but only
  // if the placement itself is valid. Guardian-specific legal actions
  // remain available independently of Habitat distance/connection rules.
  if (id?.startsWith("v") && !s.buildings[id] && !s.units?.[id] &&
      !s.actions.some(a=>a.vertex===id && ["deploy","habitat"].includes(a.type)) &&
      !inspectableHabitat(s,seat,id)) return choose();
  if (!id || selection === id) return choose();
  clear();
  selection = id;
  mode = "inspect";
  render();
}
function displayPlayer(id) {
  if(controller.spectator){if(mode==="player"&&viewedPlayer===id){mode="";guideSeat=null;}else{mode="player";viewedPlayer=id;guideSeat=id;}render();return;}
  if (mode === "player" && viewedPlayer === id) return dismissDetails();
  if (s.phase !== "pirate") clear();
  mode = "player";
  viewedPlayer = id;
  render();
}
function dismissDetails() {
  if(controller.spectator){mode="";guideSeat=null;render();return;}
  if (s.phase !== "pirate") return choose();
  mode = "";
  render();
}
// Fixed tilted faces on the button are decorative.
function die(n, rolled = false) {
  const pattern = ["", "4", "08", "048", "0268", "02468", "023568"][n];
  const dots = [...pattern]
    .map(
      (i) =>
        `<circle cx="${5 + (i % 3) * 7}" cy="${5 + Math.floor(i / 3) * 7}" r="2.35"/>`,
    )
    .join("");
  if (rolled)
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="white"><rect x=".75" y=".75" width="22.5" height="22.5" rx="4" stroke="white" stroke-width="1.5" fill="none"/>${dots}</svg>`;
  return `<svg class="die" aria-hidden="true" viewBox="0 0 24 24" fill="#172531"><rect width="24" height="24" rx="5" fill="currentColor"/>${dots}</svg>`;
}
const playerIcon = (
  color,
) => `<svg class="player-icon" viewBox="0 0 20 20" aria-hidden="true" fill="${color}">
  <circle cx="10" cy="5.5" r="4.5"/><path d="M1.5 19v-1.5a8.5 6.5 0 0 1 17 0V19Z"/>
</svg>`;
const trophy = `<svg class="trophy" viewBox="0 0 20 20" aria-hidden="true">
  <path fill="currentColor" d="M5 2h10v5c0 3-2 5-4 6v3h4v2H5v-2h4v-3c-2-1-4-3-4-6Z"/>
  <path d="M5 4H1.5q0 6 6 6M15 4h3.5q0 6-6 6" fill="none" stroke="currentColor" stroke-width="1.7"/>
</svg>`;
function header() {
  put(
    "#crew",
    (controller.spectator?s.players.map(p=>p.id):[seat, ...s.players.map((p) => p.id).filter((id) => id !== seat)])
      .map((id) => {
        const p = s.players[id];
        return (
          `<div style="--player:${crew[id].color}" data-seat="${id}" class="badge ${id === s.active ? "active" : ""}">` +
          btn(
            avatar(id),
            () => displayPlayer(id),
            !controller.spectator&&(locked ||
              controller.paused ||
              !!botFailure ||
              !["roll", "action", "pirate",...(discovery(s)?["movement","discoveryPirate"]:[])].includes(s.phase)),
            "identity",
            crew[id].name +
              ", " +
              p.points +
              " VP" +
              (crew[id].bot ? ", bot" : "") +
              (id === s.active ? ", active" : ""),
          ) +
          `<span>${crew[id].name}</span><b class="score">${trophy}${p.points}</b></div>`
        );
      })
      .join(""),
  );
  $("#spectator-tag")?.remove();$("#spectator-nickname")?.remove();$("#spectator-count")?.remove();
  if(controller.spectator){
    const nickname=document.createElement("span");nickname.id="spectator-nickname";showGuest(nickname,controller.nickname);$("header").append(nickname);
  }
  else if(controller.remote){const tag=document.createElement("span");tag.id="spectator-count";tag.title="Spectators";tag.setAttribute("aria-label",countLabel(controller.spectators,"spectator"));tag.innerHTML=eye;tag.append(String(controller.spectators));$("header").insertBefore(tag,$("#crew"));}
  tools.hidden = !menu;
  $("#menu").setAttribute("aria-expanded", String(!!menu));
  let content = btn("Leave game", () => {
    menu = "leave";
    render();
  });
  content += btn("Building costs", () => visitGuide(0)) + btn("Mission", () => visitGuide(1));
  if(usesProgress(s))content+=btn(icon("research"),()=>visitGuide(2),false,"","Development");
  if(s.freight)content+=btn(symbol("Hauler"),()=>visitGuide(usesProgress(s)?3:2),false,"","Hauler");
  if(discovery(s)&&Object.keys(s.discovery?.missions??{}).length)content+=btn(symbol("Mission progress"),()=>visitGuide(usesProgress(s)?3:2),false,"","Mission progress");
  if(!controller.spectator&&controller.remote&&controller.canInviteSpectator)
    content+=btn("Invite spectator",()=>{menu="invite-spectator";inviteDraft=inviteNotice="";render();});
  if (menu === "leave")
    content = (controller.spectator?"Stop watching this game? ":"Leave this game? ") + btn("Leave game", leave, false, "danger")+btn("Back",()=>{menu="main";render();});
  if(menu==="invite-spectator"){
    content=btn("Back",()=>{menu="main";render();})+'<span>Invite spectator:</span><input class="spectator-invite-input" aria-label="Spectator nickname" maxlength="16">'+btn("Send spectator invitation",async()=>{
      const adapter=controller;if(!inviteDraft.trim())return;
      try{const result=await adapter.inviteSpectator(inviteDraft.trim());if(controller!==adapter)return;inviteNotice=result.error||"Invitation sent";if(!result.error)inviteDraft="";}
      catch{if(controller!==adapter)return;inviteNotice="Invitation unavailable";}
      render();
    },false,"primary")+'<span id="spectator-invite-notice" role="status"></span>';
  }
  put("#tools", menu ? content : "");
  const field=tools.querySelector(".spectator-invite-input");if(field){field.value=inviteDraft;field.oninput=()=>{inviteDraft=field.value;};$("#spectator-invite-notice").textContent=inviteNotice;}

}
function cost(type, action) {
  const price = type==="bridge"?RULES5.credits.bridgeCost:costs[type],
    hand = mine().hand,
    stock = mine().inventory[type];
  const reason =
    s.phase !== "action"
      ? "Roll first"
      : stock === 0
        ? "No pieces left"
        : type === "buy" && !s.deckSize
          ? "Deck empty"
          : types.some((k) => hand[k] < price[k])
            ? "Missing resources"
            : !action
              ? "Check distance and road connection"
              : "";
  return (
    '<span class="cost-caption">' +
    caption[type] +
    (stock !== undefined ? " · " + stock + " left" : "") +
    "</span>" +
    bin(price, hand) +
    btn(
      costArt(type),
      () => send(action),
      !action,
      "primary",
      type === "base" ? "Upgrade" : type === "buy" ? "Buy" : type==="bridge"?"Build a Bridge":"Build",
    ) +
    reason +
    close()
  );
}
const close = (dismiss = () => choose()) =>
  btn(
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M18 6L6 18" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.5"/></svg>',
    dismiss,
    false,
    "dismiss",
    "Close panel",
  );
function inspection() {
  const id = selection;
  const b = s.buildings[id],
    owner = b?.owner ?? s.roads[id];
  if (owner !== undefined && (owner !== seat || b?.kind !== "habitat"))
    return crew[owner].name + " · " + caption[b?.kind || "road"] + close();
  const kind = id.startsWith("e") ? "road" : b ? "base" : "habitat";
  return cost(
    kind,
    legal(kind, (a) => a.vertex === id || a.edge === id),
  );
}
const routeArt=type=>'<span class="route-art">'+costArt(type)+'</span>';
function routePanel(){
  if(mode==="relocate") return "Move Rover · Choose a highlighted edge"+close();
  if(s.rovers[selection]===seat) return routeArt("rover")+(s.fleet?.lanes[seat].armour.includes(selection)?"Armoured Rover":"Rover")+
    (legal("moveRover",a=>a.from===selection)?
      btn("Move Rover",()=>{mode="relocate";render();},false,"primary"):" · Cannot move")+close();
  if(s.roads[selection]===seat) return routeArt(s.bridges?.[selection]!==undefined?"bridge":"road")+(s.bridges?.[selection]!==undefined?"Bridge":"Road")+close();
  return s.actions.filter(a=>a.edge===selection && ["road","rover","bridge"].includes(a.type))
    .map(a=>'<span class="route-price">'+
      (s.phase==="action"?bin(a.type==="bridge"?RULES5.credits.bridgeCost:a.type==="road"?costs.road:roverCost,mine().hand):"")+
      btn(costArt(a.type),()=>send(a),false,"primary","Build "+caption[a.type])+"</span>").join("")+close();
}
function piratePanel(){
  const dual=dualPirateChoice(s);
  if(dual&&!piratePiece){
    return "Choose Pirate"+["land","travel"].map(piece=>btn(
      `<img alt="" src="${sprite(piece==="land"?"assets/pirate-a-helmet.svg":"assets/travel.svg")}">`,
      ()=>{piratePiece=piece;selection=mode="";render();},
      !s.actions.some(a=>a.type==="pirate"&&a.piece===piece),"pirate-choice",
      "Move "+piece+" Pirate")).join("");
  }
  const back=dual&&piratePiece?btn("Back",()=>{piratePiece=selection=mode="";render();}):"";
  const actions=pirateMoveActions(s,piratePiece);
  if(selection)return takeChoices(actions.filter(a=>a.tile===selection),true,()=>{selection=mode="";render();});
  const park=actions.some(a=>a.tile==="frame")
    ?btn('<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="26" height="26" rx="4"/><path d="M10 22 26 6M15 6h11v11"/></svg>',
      ()=>{selection="frame";mode="";render();},false,"","Move to frame"):"";
  return back+(actions.some(a=>a.tile!=="frame")?"Choose a highlighted tile":"Choose a destination")+park;
}
const projectArt=id=>'<img alt="" src="'+sprite("assets/project-"+id+".svg")+'">';
function projectDock(){
  const own=s.projects[seat];
  const list=own?[projects[own.id]]:s.actions.filter(a=>a.type==="reserve").map(a=>projects[a.project]);
  return list.map(p=>{
    const a=s.actions.find(a=>a.project===p.id);
    const state=own?"Level "+own.level+" → "+(own.level+1):p.need;
    return btn(projectArt(p.id),()=>send(a),!a,a?"primary":"",(own?"Construct ":"Reserve ")+p.name)+
      "<span>"+p.name+"<br>"+state+"</span>"+bin(p.cost);
  }).join("")+close();
}
function fleetReport(s){
  const f=s.fleet,b=f.battle,r=f.raid;
  if(b&&(b.turn===s.turn-1||s.phase==="finished"&&b.turn===s.turn))
    return crew[b.id].name+" · Armour "+b.power+" vs "+b.die+" · "+(b.lost?b.lost+" lost":countLabel(f.lanes[b.id].lairs,"defence")+" left");
  if(!r)return "";
  return "Convoy "+r.power+(r.safe?" · Safe":r.results.map(a=>" · "+crew[a.id].name+" "+(a.result>0?"+1":a.result<0?"−"+a.lost:"tie")).join(""));
}
const resourcesFor=()=>usesProgress(s)?ledgerFor(s.config).keys:types;
const confirmAction=(a,name=pretty(a.type),glyph=a.type)=>btn(icon(glyph),()=>send(a),false,"primary",name);
let dieChoice;
const controls=[1,1];
function progressPanel(){
  const c=s.progressChoice;
  if(c.actor!==seat)return "";
  if(dieChoice!==c.id){dieChoice=c.id;controls.fill(1);}
  const choices=s.actions.filter(a=>a.type==="progressChoose");
  const bundle=legal("progressBundle");
  if(bundle){
    const countLabel=(c.mode==="give"?"Give ":"Discard ")+count(give)+" / "+c.quantity;
    // The confirmation is intentionally hidden until the bundle is complete,
    // but the required count must remain visible even before the first tap.
    return '<span class="bundle-count">'+countLabel+'</span>'+removable(give)+
      btn(countLabel,()=>send({...bundle,pay:give}),count(give)!==c.quantity);
  }
  if(choices.some(a=>/^[1-6]:[1-6]$/.test(a.target))){
    const pair=choices.find(a=>a.target===controls.join(":"));
    return controls.map((n,i)=>btn(die(n,true),()=>{controls[i]=n%6+1;render();},false,i?"red-die":"",i?"Cycle red die":"Cycle white die")).join("")+
      btn("Confirm",()=>send(pair),!pair,"primary");
  }
  if(c.kind==="develop"){
    if(mode==="progressDevelop")return "Select an eligible Outpost for "+pretty(selection)+close();
    return trackKeys.filter(k=>choices.some(a=>a.target.split("|")[0]===k)).map(k=>{
      const a=choices.find(a=>a.target===k);
      return btn(icon(k),()=>{if(a)send(a);else {mode="progressDevelop";selection=k;render();}},false,"",pretty(k))+" "+pretty(k);
    }).join(" ");
  }
  const routeChoices=choices.filter(a=>["road","rover"].includes(String(a.target).split("|")[0]));
  if(routeChoices.length)return "Choose a highlighted route"+routeChoices.filter(a=>String(a.target).split("|")[1]===selection).map(a=>btn(costArt(a.target.startsWith("road")?"road":"rover"),()=>send(a),false,"primary",pretty(a.target.split("|")[0]))).join("");
  return choices.map(a=>{
    const value=String(a.target),[v,rank]=value.split("|");
    if(/^(?:v-?\d+,|ev-?\d+,|t-?\d+,)/.test(v))return rank&&selection===v?
      btn('<svg viewBox="-27 -27 54 54">'+helmet(Number(rank),false,crew[seat].color)+'</svg>',()=>send(a),false,"","Rank "+rank):"";
    const player=c.kind==="player"&&crew[Number(value)];
    const key=c.reveal?.find?.(x=>x.id===value)?.key??s.progress?.[seat]?.hand?.find(x=>x.id===value)?.key??value;
    const resource=resourcesFor().includes(value);
    const text=player?pretty(player.name):resource?label(value):pretty(key);
    return '<span class="progress-option">'+btn(player?avatar(Number(value)):resource?stack(value,c.reveal?.[value]??1):value==="done"?symbol("confirm"):icon(key),()=>send(a),false,"",text)+text+"</span>";
  }).join("");
}
function advancedInfo(){
  if(s.phase==="progress"){
    const c=s.progressChoice, text=pretty(c.card)+" · "+({player:"Choose a player",dice:"Choose the production dice",develop:"Choose a development track",tile:"Choose a highlighted hex",edge:"Choose a highlighted edge",vertex:"Choose a highlighted position","take-resource":"Choose a resource","take-progress":"Choose a progress card",bundle:"Select cards in your hand","return-commodity":"Choose a commodity to exchange","remove-guardian":"Choose a Guardian","place-guardian":"Choose a position and rank",retreat:"Choose a retreat position"}[c.kind]??pretty(c.kind));
    return text+(!["bundle","return-commodity"].includes(c.kind)?progressPanel():"");
  }
  if(s.phase==="retreat")return "Retreat · Choose a highlighted vertex";
  if(s.phase==="decision")return {vertex:"Select an Outpost to downgrade",track:"Choose a development track",resource:"Choose a resource"}[s.choice.kind];
  if(s.phase==="initialHabitat")return has("base")?"Place your Outpost":"Place your Habitat";
  if(s.phase==="initialRoad"&&!frontier(s))return "Place your Road next to the new structure";
  if(mode==="deploy")return "Deploy Guardian · Select a highlighted vertex"+close();
  if(mode==="march")return "Move Guardian · Select destination"+close();
  if(mode==="claimBase")return "Choose an Outpost for your "+pretty(selection)+" Base"+close();
  if(mode==="level"){
    const n=mine().tracks[selection], a=legal("develop",x=>x.track===selection);
    return pretty(selection)+" · Level "+n+(n===5?" · Maximum":bin({[tracks[selection]]:n+1},mine().hand))+
      (a?btn(icon("promote"),()=>{if(a.vertex){mode="claimBase";render();}else send(a);},false,"primary","Upgrade "+pretty(selection)):"")+close();
  }
  if(mode==="progressCard"){
    const card=s.progress?.[seat].hand.find(c=>c.id===selection);
    if(!card)return close();
    return pretty(card.key)+(cardDescriptions[card.key]?' <span class="card-description">'+(frontier(s)&&["route-engineering","clearance"].includes(card.key)?cardDescriptions[card.key].replaceAll("Roads","Roads or Rovers").replaceAll("Road ","Road or Rover "):cardDescriptions[card.key])+"</span>":"")+s.actions.filter(a=>a.cardId===selection&&["playProgress","progressDiscard"].includes(a.type))
      .map(a=>confirmAction(a,a.type==="playProgress"?"Play "+pretty(card.key):"Discard "+pretty(card.key),a.type==="playProgress"?"ready":a.type)).join("")+close();
  }
  if(mode==="inspect"){
    const unit=s.units[selection], b=s.buildings[selection];
    if(unit&&unit.owner!==seat)return "Guardian "+unit.rank+(unit.ready?" · Ready":" · Standby")+close();
    const options=s.actions.filter(a=>a.vertex===selection&&["ready","promote","deploy","perimeter","chase","confront"].includes(a.type));
    const move=legal("relocate",a=>a.vertex===selection);
    if(!unit&&!options.length&&!b?.baseTrack&&!b?.perimeter)return;
    const title=unit?"Guardian "+unit.rank+(unit.ready?" · Ready":" · Standby"):
      b?(b.baseTrack?pretty(b.baseTrack)+" Base":"Outpost")+(b.perimeter?" · Perimeter":""):"";
    const prices={ready:{F:1},promote:{O:1,W:1},deploy:{O:1,W:1},perimeter:{M:2}};
    const build=legal("habitat",a=>a.vertex===selection);
    return title+(build?cost("habitat",build):"")+
      (unit&&!unit.ready&&!options.some(a=>a.type==="ready")?bin({F:1},mine().hand):"")+
      options.map(a=>bin(prices[a.type]??{})+confirmAction(a,a.type==="perimeter"?"Build Perimeter":a.type==="confront"?"Confront Sentinel":a.type==="chase"&&a.piece?"Chase "+(a.piece==="land"?"Space Pirate":"Travel Pirate"):pretty(a.type)+" Guardian")).join("")+
      (move?btn(icon("relocate"),()=>{mode="march";render();},false,"","Move Guardian"):"")+(build?"":close());
  }
}
const rewardNames={one:"One resource",two:"Two resources",bundle:"One Food, Oxygen and Materials",progress:"One progress card",routes:"Two free routes"};
// Resource cards are the action target; keep the card artwork and accessible
// button semantics without an extra button frame.
function effectResource(k,a){
  return btn(stack(k,1),()=>send(a),false,"effect-card",label(k));
}
function effectPanel(){
  const e=s.effect,actions=s.actions.filter(a=>a.type==="effectChoose");
  if(e.kind==="pod-choice")return "Supply reward · "+rewardNames[e.reward]+actions.map(a=>{
    const text=pretty(a.target);
    return '<span class="progress-option">'+btn(symbol(text),()=>send(a),false,"primary",text)+(a.target==="secure"?"Secure pod":"Open now")+'</span>';
  }).join("");
  if(e.kind==="number-source"){
    const a=actions.find(a=>a.target===selection);
    return "Move a production number · "+(a?"Confirm the selected source": "Select a highlighted source hex")+(a?btn("Confirm",()=>send(a),false,"primary"):"");
  }
  if(["route","edge","vertex","tile"].includes(e.kind)){
    const prompt=e.kind==="edge"?"Choose a location and resource for a trading station":"Choose a highlighted "+(e.kind==="route"?"route":e.kind);
    return '<span class="effect-prompt">'+prompt+'</span>'+actions.filter(a=>String(a.target).split("|")[1]===selection).map(a=>{
      const k=a.target.split("|")[0];return resourcesFor().includes(k)?effectResource(k,a):btn(pretty(k),()=>send(a),false,"primary",pretty(k));
    }).join("");
  }
  return '<span class="effect-prompt">Scenario reward · Choose '+(e.kind==="track"?"a progress deck":e.kind==="resource"?"a resource":"a card")+'</span>'+actions.map(a=>{
    const k=a.target,card=s.progress?.[seat]?.hand.find(c=>c.id===k);
    return resourcesFor().includes(k)?effectResource(k,a):btn(icon(card?.key??k),()=>send(a),false,"primary",pretty(card?.key??k));
  }).join("");
}
function instructions() {
  if(discovery(s)&&mode==="player"&&!controller.paused&&!botFailure)return discoveryPlayerInfo(viewedPlayer,false)+close(dismissDetails);
  if(mode==="projects"&&s.projects)return projectDock();
  if (mode === "player" && !controller.paused && !botFailure) {
    const p = s.players[viewedPlayer],
      i = p.inventory;
    return (
      avatar(p.id) +
      crew[p.id].name +
      " · " +
      p.points +
      " VP · " +
      (Number.isInteger(p.vpCards)?countLabel(p.vpCards,"VP card")+" · ":"")+
      (s.projects?.[p.id]?projects[s.projects[p.id].id].name+" · Level "+s.projects[p.id].level+" / 4 · ":"")+
      (s.fleet?s.fleet.lanes[p.id].armour.length+" Armoured · "+countLabel(s.fleet.lanes[p.id].lairs,"defence")+" · ":"")+
      (s.research?s.research.data[p.id]+" Research data · "+s.research.reserve+" reserve · ":"")+
      (s.expedition?s.expedition.points[p.id]+" reward VP · "+countLabel(s.expedition.pending[p.id].length,"pending station")+" · ":"")+
      (usesProgress(s)?countLabel(p.basic,"resource")+" · "+countLabel(p.commodities,"commodity","commodities")+" · "+countLabel(s.progress?.[p.id]?.held??0,"progress card")+" · "+
        (s.progress?.[p.id]?.awards??[]).map(pretty).join(" ")+
        " · "+trackKeys.map(k=>pretty(k)+" "+p.tracks[k]).join(" · ")+" · "+p.defender+" defence VP · ":
        countLabel(p.resources,"resource")+" · "+countLabel(p.development,"card")+" · ")+
      countLabel(5 - i.habitat - Number(!!s.fleet?.lanes[p.id].lairs),"Habitat") + " · " +
      countLabel((v4Spec(s.config)?.capabilities.outposts??4) - i.base,"Outpost") + " · " +
      countLabel(15 - i.road,"Road") + " · " + (frontier(s)?countLabel(15-i.rover,"Rover")+" · ":"") +
      countLabel(usesProgress(s)?Object.values(s.units).filter(u=>u.owner===p.id).length:p.played.filter((c) => c === "guardian").length,"Guardian") +
      (s.encounters?" · "+countLabel(s.encounters.counts[p.id],"Sentinel")+" cleared":"")+(s.pipeline?" · "+s.pipeline.credits[p.id]+" pipeline VP":"")+(s.supplyPods?" · "+countLabel(s.supplyPods.secured[p.id],"secured Supply Pod"):"") +
      prosperityAssets(p.id)+
      (s.route === p.id ? " · "+award.route : "") +
      (s.army === p.id ? " · Largest Army" : "") +
      close(dismissDetails)
    );
  }

  if (controller.remote && waiting())
    return controller.paused
      ? "Live game · " + crew[seat].name
      : s.role === "secondary"
        ? crew[decision(s)].name + "’s turn"
        : "Waiting for " + crew[decision(s)].name;

  if (botFailure)
    return btn(
      "Retry opponent",
      () => {
        if (!botFailure || controller.paused) return;
        botFailure = "";
        render();
      },
      false,
      "primary",
    );
  if (waiting()) {
    const actor = decision(s);
    return (
      avatar(actor) +
      crew[actor].name +
      (s.phase === "trade" && s.active === 0
        ? " · " +
          s.players
            .slice(1)
            .map(
              (p) =>
                avatar(p.id) +
                ({ accept: "✓", reject: symbol("Reject"), counter: "↔" }[
                  s.offer.responses[p.id]?.type
                ] || "…"),
            )
            .join("")
        : s.role === "secondary"
          ? "’s turn"
          : " · Thinking…")
    );
  }
  if (locked)
    return (
      (s.offer
        ? s.players
            .filter((p) => p.id !== s.active)
            .map(
              (p) =>
                avatar(p.id) +
                ({ accept: "✓", reject: symbol("Reject"), counter: "↔" }[
                  s.offer.responses[p.id]?.type
                ] || "…"),
            )
            .join("")
        : "") +
      "Pass to " +
      avatar(seat) +
      handoff() +
      btn("Reveal hand", reveal, false, "primary")
    );
  if(prosperity(s)||discovery(s)){const panel=prosperityInfo();if(panel!==undefined)return panel;}
  if(discovery(s)){const panel=discoveryPanel(s,seat,crew,selection,discoveryUI());if(panel!==undefined)return panel;
    if(mode==="discoveryBuild"){const build=discoveryBuildPanel(s,seat,selection,discoveryUI());if(build!==undefined)return build;}
  }
  if(s.phase==="effect")return effectPanel();
  if(s.phase==="victim")return takeChoices(s.actions);
  if(mode==="clearSentinel")return "Guardian · Select an occupied hex"+close();
  if(usesProgress(s)){
    const info=advancedInfo();
    if(info!==undefined)return info;
  }
  if(customGraph(s)){
    if(mode==="route"||mode==="relocate") return routePanel();
    if(s.phase==="hub") return s.fleet?"Choose resource · "+s.choicesDue:"Resource hub · Choose "+s.choicesDue;
    if(s.phase==="recover"){
      if(mode==="recover")return "Place station"+s.actions.filter(a=>a.edge===selection).map(a=>
        btn(a.resource==="any"?symbol("Station"):stack(a.resource,1),()=>send(a),false,"primary","Recover "+a.resource)).join("")+close();
      return "Place recovered station · "+s.expedition.pending[seat].map(k=>k==="any"?"3:1":label(k)+" 2:1").join(" · ");
    }
    if(s.phase==="station") return "Place Trading Station · "+(s.station==="any"?"3:1":label(s.station)+" 2:1");
    if(s.phase==="initialRoad"||s.phase==="freeRoad")
      return (s.phase==="freeRoad"?"Free route · "+s.remaining+" left · ":"")+
        (has("rover")&&has("road")?"Place a Road or Rover":has("rover")?"Place a Rover":"Place a Road");
  }
  if (s.phase === "initialHabitat")
    return (
      (prosperity(s)&&has("base")?"Place your Outpost":"Place your " +
      (mine().inventory.habitat === (s.fleet?3:5) ? "first" : s.research&&mine().inventory.habitat===3?"third":"second") +
      " Habitat")
    );
  if (s.phase === "initialRoad")
    return "Place your Road next to the new Habitat";
  if (s.phase === "freeRoad")
    return "Road Building · Place a free Road (" + s.remaining + " left)";
  if (s.phase === "start")
    return "Roll for first player · Highest total starts";
  if (s.phase === "discard")
    return "Discard " + countLabel(s.owed[seat],"card") + " · Tap your hand";
  if (s.phase === "pirate") return s.fleet?takeChoices(s.actions):piratePanel();
  if (s.phase === "trade") return responses();
  if (mode === "inspect") return inspection();
  if (mode === "trade")
    return s.role === "secondary"
      ? "Your turn · Trade with supply or trading stations"
      : "Tap your hand to offer · Tap a selection to undo";
  if (mode === "plenty" || mode === "monopoly")
    return (
      label(mode) +
      " · Choose " +
      (mode === "plenty" ? "two cards" : "one type")
    );
  if (mode === "card") return cardInfo();
  return s.role === "secondary"
    ? "Your turn · Build, play cards or trade with supply or trading stations"
    : "";
}
let controllerPlan = [];
const unknownBadge = '<svg class="take-badge" aria-hidden="true" viewBox="0 0 24 24"><g stroke="#272432"><rect x="1" y="1" width="14" height="18" rx="2" fill="#b69572"/><rect x="5" y="3" width="14" height="18" rx="2" fill="#dec39c"/><rect x="9" y="5" width="14" height="18" rx="2" fill="#fff2d2"/></g><path fill="none" stroke="#841e22" stroke-width="2.4" stroke-linecap="round" d="M13.5 11a2.6 2.6 0 1 1 4 2.3L16 15m0 3h.01"/></svg>';
function takeChoices(actions,showBack=!s.fleet&&s.phase!=="victim",onBack=()=>choose()) {
  const groups = new Map();
  for(const a of actions) {
    if(a.victim===null) continue;
    const id=a.victim;
    const d6=discovery(s)&&a.type==="discoveryPirate",credit=d6&&(s.players[id].basic??s.players[id].resources??0)===0;
    const badge=credit?creditHolding(1):!s.research?"":a.takeData?
      `<img class="take-badge" alt="" src="${sprite("assets/data.svg")}">`:unknownBadge;
    const action=btn(avatar(id)+badge,()=>send(a),false,"primary take-choice",
      (credit?"Take a Credit from ":a.takeData?"Take Research data from ":"Take a resource from ")+crew[id].name);
    groups.set(id,(groups.get(id)??"")+action);
  }
  const skip=actions.find(a=>a.victim===null);
  return (showBack?btn("Back",onBack):"")+
    '<span class="choice-label">'+(s.research||discovery(s)?"Take from:":"Take resource from:")+'</span>'+
    [...groups].map(([id,buttons])=>`<span class="player-choice">${buttons}${crew[id].name}</span>`).join("")+
    (skip?s.fleet?btn(symbol("cancel"),()=>send(skip),false,"","Skip taking a resource"):
      btn("Take nothing",()=>send(skip),false,"primary"):"");
}
function responses() {
  if (seat !== s.active)
    return mode === "counter"
      ? "Choose what you want in return"
      : "Incoming offer from " + crew[s.active].name;
  return (
    (has("settle")?'<span class="choice-label">Trade with:</span>':"") + s.players
      .filter((p) => p.id !== seat)
      .map(({ id }) => {
        const reply = s.offer.responses[id];
        const accept = legal("settle", (a) => a.partner === id);
        const actionable = accept && reply.type === "accept";
        const icon = actionable ? btn(avatar(id), () => send(accept), false,
          "primary", "Trade with " + crew[id].name) : avatar(id);
        const name = '<span class="player-choice">'+icon+crew[id].name;
        if (
          reply?.type === "counter" &&
          legal("decline", (a) => a.partner === id)
        )
          return (
            name +
            " asks for " +
            bin(reply.request, mine().hand) +
            btn("Accept", () => send(accept), !accept, "primary") +
            btn("Reject", () => send({ type: "decline", partner: id })) + "</span>"
          );
        const status =
          { accept: "Accepted", counter: "Countered", reject: "Rejected" }[
            reply?.type
          ] || "Pending";
        return name + " · " + status + "</span>";
      })
      .join("") + btn("Cancel offer", () => send({ type: "cancel" }))
  );
}
function add(bundle, k) {
  bundle[k] = (bundle[k] || 0) + 1;
  render();
}
function removable(bundle) {
  return orderedResourceEntries(bundle)
    .map(([k, n]) =>
      btn(
        k==="credits"?creditHolding(n):resourceHolding(k,n),
        () => {
          if (!--bundle[k]) delete bundle[k];
          render();
        },
        false,
        "unit",
        "Remove " + label(k) + " · " + n + " selected",
      ),
    )
    .join("");
}
function selector(filter) {
  return [...resourcesFor(),...(creditBalances()&&["trade","counter"].includes(mode)?["credits"]:[])]
    .map((k) =>
      btn(
        k==="credits"?creditHolding(1):resourceHolding(k,1),
        () => add(want, k),
        !filter(k),
        "unit",
        "Request " + label(k),
      ),
    )
    .join("");
}
const unknownCard = `<span class="stack unknown" aria-hidden="true"><span class="face">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.8">
    <path d="M6.5 8a5.5 5.5 0 1 1 8 4.9Q12 14 12 16M12 20v.2"/>
  </svg>
</span></span>`;
// Both arrows describe the current viewer's side of the exchange.
function bundles(given, requested) {
  const group = (
    name,
    content,
  ) => `<div class="deal" role="group" aria-label="${name}">
 <svg class="direction" aria-hidden="true" viewBox="0 0 20 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
 <path d="${name === "Give" ? "M10 21V3M3 10l7-7 7 7" : "M10 3v18M3 14l7 7 7-7"}"/>
 </svg><div class="bundle">${content}</div></div>`;
  return group("Give", given) + group("Ask", requested);
}
function outgoing() {
  const valid =
    count(give) > 0 &&
    count(want) > 0 &&
    ![...resourcesFor(),"credits"].some((k) => give[k] && want[k]);
  const plan = valid ? controller.quote(seat, give, want) : null;
  controllerPlan = plan || [];
  const station = !discovery(s)&&plan?.some((u) => u.rate < 4);
  const submit = () =>
    send(
      plan
        ? plan.length === 1
          ? plan[0]
          : { type: "batch", give, want }
        : has("offer")
          ? { type: "offer", give, want }
          : null,
    );
  if (expanded)
    put(
      "#selector",
      selector((k) => !give[k] && !(want[k] >= boardFor(s.config.seats).bank)),
    );
  return (
    bundles(
      removable(give) ||
        `<span class="unit" role="img" aria-label="Give from your hand">${unknownCard}</span>`,
      removable(want) ||
        btn(
          unknownCard,
          () => {
            expanded = !expanded;
            render();
          },
          false,
          "unit ask",
          "Request",
        ),
    ) +
    (!plan && !has("offer")
      ? ""
      : btn(
          station ? "Station" : plan ? "Supply" : "Trade",
          submit,
          !valid,
          station ? "station" : plan ? "supply" : "primary",
        )) +
    close()
  );
}
function incoming() {
  const offer = s.offer;
  if (seat === s.active) return bundles(bin(offer.give), bin(offer.want));
  if (mode === "counter") {
    put(
      "#selector",
      selector(
        (k) => !offer.want[k] && !(want[k] >= boardFor(s.config.seats).bank),
      ),
    );
    return (
      bundles(bin(offer.want), removable(want) || unknownCard) +
      btn(
        "OK",
        () => send({ type: "counter", request: want }),
        !count(want) || [...resourcesFor(),"credits"].every((k) => want[k] === offer.give[k]),
        "primary",
      ) +
      btn("Cancel", () => choose())
    );
  }
  return (
    bundles(bin(offer.want, mine().hand), bin(offer.give)) +
    btn("✓ Accept", () => send({ type: "accept" }), !has("accept"), "primary") +
    btn("Reject", () => send({ type: "reject" })) +
    btn("Counteroffer", () => choose("counter"), !has("counter"))
  );
}
function cardInfo() {
  const k = selection;
  const help = {
    guardian: s.outbreak?"Remove a Sentinel from an occupied hex":s.fleet?"Convert the nearest ordinary Rover on your route":"Move the Pirate and take from an eligible player",
    doubleShift:"Take a second Hauler movement action at turn end",
    roads: frontier(s)?"Build two free Roads or Rovers":"Build up to two free Roads",
    plenty: "Take two supply cards",
    monopoly: "Collect one type from all opponents",
    point: "Counts automatically on a winning turn",
  };
  const reason =
    k === "point"
      ? ""
      : s.used
        ? " · Card already played"
        : !mine().cards.some((c) => c.kind === k && c.turn < s.turn)
          ? " · Wait until next turn"
          : !has(k)
            ? " · No legal target"
            : "";
  return (
    image(k) +
    label(k) +
    " · " +
    help[k] +
    reason +
    (k === "point"
      ? ""
      : btn(
          "Play",
          () =>
            ["plenty", "monopoly"].includes(k) ? choose(k) : k==="guardian"&&s.outbreak?choose("clearSentinel"):send(legal(k)),
          !has(k),
          "primary",
        )) +
    close()
  );
}
function cardChoice() {
  const plenty = mode === "plenty";
  const available = s.actions.filter((a) => a.type === mode);
  const possible = (k) =>
    available.some((a) =>
      plenty
        ? types.every(
            (t) => (want[t] || 0) + Number(t === k) <= (a.take[t] || 0),
          )
        : a.resource === k,
    );
  const action = available.find((a) =>
    plenty ? types.every((k) => a.take[k] === want[k]) : want[a.resource],
  );
  put(
    "#selector",
    selector((k) => count(want) < (plenty ? 2 : 1) && possible(k)),
  );
  return (
    removable(want) +
    btn("Confirm", () => send(action), !action, "primary") +
    close()
  );
}
function bottom() {
  const roll = legal("roll") || legal("start");
  const scroll = $("#hand")?.scrollLeft || 0;
  put("#selector");
  put("#panel");
  put("footer");

  if (locked || s.phase === "finished") {stopTurnClock();return;}
  const p = mine(),
    discard = !waiting() && s.phase === "discard",
    incomingOffer = !waiting() && s.phase === "trade";
  const bidding=s.prosperityPhase?.kind==="carrier-bid"&&!waiting();
  const picking = discard || mode === "trade" || has("progressBundle") || bidding;
  const limit = discard ? s.owed[seat] : s.progressChoice?.quantity??Infinity;
  const panel = discard
    ? count(give) +
      " / " +
      limit +
      removable(give) +
      btn(
        "Discard " + count(give) + " / " + limit,
        () => send({ type: "discard", pay: give }),
        count(give) !== limit,
        "danger",
      )
    : incomingOffer
      ? incoming()
      : mode === "trade"
        ? outgoing()
        : mode === "buy"
          ? cost("buy", legal("buy"))
          : ["plenty", "monopoly"].includes(mode)
            ? cardChoice()
            : "";
  if(!waiting()&&s.phase==="progress")put("#panel",["bundle","return-commodity"].includes(s.progressChoice.kind)?progressPanel():"");
  else if(!waiting()&&s.phase==="decision")put("#panel",s.actions.filter(a=>a.type==="choose"&&s.choice.kind!=="vertex").map(a=>
    btn(s.choice.kind==="resource"?stack(a.target,1):icon(a.target),()=>send(a),false,"",s.choice.kind==="resource"?label(a.target):pretty(a.target))).join(""));
  else if(!waiting() && s.phase==="hub"){
    const due=s.choicesDue;
    put("#selector",selector(k=>count(want)<due && !!legal("hub",a=>a.resource===k)));
    put("#panel",removable(want)+btn("Confirm",()=>{
      const choices=Object.entries(want).flatMap(([resource,n])=>Array(n).fill(resource));
      if(controller.remote)return send({type:"hub",resource:choices[0]},choices.slice(1));
      for(const resource of choices) send({type:"hub",resource});
    },count(want)!==due,"primary"));
  } else if(!waiting()&&(mode==="samplePay"||s.prosperityPhase?.kind==="survey-replace")){
    sampleSelectionPanel();
  } else put("#panel", panel);
  const resources = resourcesFor()
    .map((k) => {
      const n = p.hand[k] - (give[k] || 0);
      if(n<=0)return holdingButton("",()=>{},true,"resource empty",label(k)+" 0");
      return holdingButton(resourceHolding(k,n),()=>add(give,k),
        !picking || bidding&& !["O","F"].includes(k) || !!want[k] || count(give)>=limit,
        picking?"resource":"resource idle",label(k)+" "+n);
    }).join("");
  let dev = Object.keys(cards).map(k=>{
    const n=p.cards.filter(c=>c.kind===k).length;
    return n?holdingButton(holdingStack(k,Array.from({length:n},()=>holdingFace("dev",image(k)))),()=>{
      clear();mode="card";selection=k;render();
    },!["roll","action"].includes(s.phase),"dev",label(k)): "";
  }).join("");
  let trackControls="",supplyControl="";
  if(usesProgress(s)){
    const hand=s.progress?.[seat]?.hand??[];
    // Same-key physical cards are interchangeable; select a legal ID first.
    dev+=catalogue.filter(c=>hand.some(h=>h.key===c.key)).map(({key,pile})=>{
      const matching=hand.filter(h=>h.key===key);
      const card=matching.find(c=>s.actions.some(a=>a.cardId===c.id&&["playProgress","progressDiscard"].includes(a.type)))??matching[0];
      return holdingButton(holdingStack(key,matching.map(()=>holdingFace(pile,icon(key)))),()=>{
        clear();mode="progressCard";selection=card.id;render();
      },!["action","roll"].includes(s.phase),"dev",pretty(key));
    }).join("");
    trackControls=trackKeys.map(k=>btn(icon(k)+"<small>"+p.tracks[k]+"</small>",()=>{
      clear();mode="level";selection=k;render();
    },!["action","roll"].includes(s.phase),"level",pretty(k)+" level "+p.tracks[k])).join("");
    if(has("supplyExchange"))supplyControl=btn("Supply",()=>send(legal("supplyExchange")));
  }
  const retained=s.supplyPods?.secured[seat]??0;
  const secured=retained?'<span class="holding-slot secured-pods" role="img" aria-label="Secured Supply Pods '+retained+'">'+resourceHolding("supply-pod",retained)+'</span>':"";
  const own=s.projects?.[seat];
  const showProjects=()=>choose(mode==="projects"?"":"projects");
  if(own)dev+=holdingButton(projectHolding(own),showProjects,false,
    "project-stack"+(own.level?"":" reserved"),projects[own.id].name+" level "+own.level);
  // A zero balance is not a holding; permit earning Credits separately.
  const creditExchangeControl=creditBalances()?.[seat]===0&&has("creditExchange")?
    btn("Exchange for Credits",()=>choose(mode==="credits"?"":"credits"),false,"credit-exchange-command"):"";
  put(
    "footer",
    '<div id="market">' +
      btn(
        "Trade",
        () => choose(mode === "trade" ? "" : "trade"),
        !has("offer") && !has("exchange"),
        "trade",
      ) +
      (usesProgress(s)||discovery(s)?"":btn(
        "Buy card",
        () => choose(mode === "buy" ? "" : "buy"),
        !has("buy"),
        "buy",
      )) +
      trackControls+supplyControl+creditExchangeControl+
      (s.invasion&&has("invasionDeploy")?btn(icon("deploy"),()=>choose("invasionDeploy"),false,"","Deploy Guardian"):"")+
      (usesProgress(s)&&has("deploy")?btn(icon("deploy"),()=>{clear();mode="deploy";render();},false,"","Deploy Guardian"):"")+
      ((has("reserve")||has("construct"))?btn(projectArt(own?.id??0),()=>choose("projects"),
        false,has("construct")?"primary":"",has("construct")?"Construct level":"Projects"):"")+
      "</div><div id='hand'>" +
      resources + secured + prosperityHand() +
      (dev ? '<div id="dev">' + dev + "</div>" : "") +
      "</div><div id='actions'>" +
      (discovery(s)?(s.phase==="movement"?btn("End Turn",()=>send(legal("discoveryEndMovement")),waiting()||!has("discoveryEndMovement"),"end"):
        btn(symbol("Move Rovers"),()=>send(legal("end")),waiting()||!has("end"),"end","Move Rovers")):
      btn("End Turn",()=>send({type:"end"}),waiting()||!has("end"),"end")) +
      (discovery(s)&&!waiting()&&has("discoverySearch")?btn(die(3),()=>send(legal("discoverySearch")),false,"primary throw","Search for Meteorites"):"")+
      (!waiting() && roll
        ? btn(
            die(3) + die(5),
            () => send(roll),
            false,
            "primary throw",
            "Roll dice",
          )
        : "") +
      "</div>",
  );
  mountTurnClock();
  fitFooter();
  $("#hand").scrollLeft = scroll;
  if (waiting() || controller.paused) {
    $("footer")
      .querySelectorAll("button:not(.project-stack)")
      .forEach((b) => (b.disabled = true));
    return;
  }
}
function results() {
  clearChitNote();
  put("#guides");
  $("#results").hidden = false;
  $("header").setAttribute("inert", "");
  tools.hidden = true;
  put(
    "#results",
    "<div><small>COLONY COMPLETE</small><h2>" +
      (s.winners?.length>1?"Joint winners · "+s.winners.map(id=>crew[id].name).join(", "):crew[s.winner].name+" wins") +
      "</h2>"+(s.projects?.[s.winner]?'<div class="project-complete">'+projects[s.projects[s.winner].id].name+
        '<span class="project-result">'+projectHolding(s.projects[s.winner])+'</span></div>':"")+
      "<table><tr><th>Player</th><th>VP</th>"+(s.research?"<th>Data</th>":"")+"<th>Habitats</th>"+(discovery(s)?"<th>Depots</th>"+(caps6(s).progress?"<th>Outposts</th>":""):"<th>Outposts</th>")+"<th>Roads</th>" + (frontier(s)||discovery(s)?"<th>Rovers</th>":"") + "</tr>" +
      s.players
        .slice()
        .sort((a, b) => b.points - a.points || (s.research?s.research.data[b.id]-s.research.data[a.id]:0))
        .map(
          (p) =>
            "<tr><td>" +
            avatar(p.id) +
            " " +
            crew[p.id].name +
            "</td><td>" +
            p.points +
            (s.research?"</td><td>"+s.research.data[p.id]:"") +
            "</td><td>" +
            (discovery(s)?Object.values(s.buildings).filter(b=>b.owner===p.id&&b.kind==="habitat").length:5-p.inventory.habitat-Number(!!s.fleet?.lanes[p.id].lairs)) +
            "</td><td>" +
            (discovery(s)?Object.values(s.discovery.depots).filter(d=>d.owner===p.id).length+(caps6(s).progress?"</td><td>"+Object.values(s.buildings).filter(b=>b.owner===p.id&&b.kind==="base").length:""):(v4Spec(s.config)?.capabilities.outposts??4)-p.inventory.base) +
            "</td><td>" +
            (15 - p.inventory.road) +
            (discovery(s)?"</td><td>"+Object.values(s.discovery.rovers).filter(r=>r.owner===p.id).length:frontier(s)?"</td><td>"+(15-p.inventory.rover):"") +
            "</td></tr>",
        )
        .join("") +
      "</table>" +
      btn("Return home", leave, false, "primary") +
      "</div>",
  );
  map.setAttribute("inert", "");
  $("#results button").focus();
}
let previousMap = "";
// A turn always passes to a different seat, even before its first roll.
// Rebuild from the projection so a refresh or a changed dock keeps the marks.
function showProduction() {
  const roll = controller.spectator?(spectatorRoll??s.lastRoll):s.lastRoll;
  const total =
    roll && !roll.opening && roll.actor === (s.primary ?? s.active)
      ? count(roll.dice)
      : 0;
  const display = $("#turn-roll");
  display.classList.toggle("advanced",usesProgress(s));
  display.hidden = (controller.spectator?!roll:!total) || s.phase === "finished" || discovery(s)&&(s.phase==="movement"||s.phase==="discoveryPirate"&&!!s.discovery.movement);
  if (!display.hidden) {
    display.setAttribute("aria-label", "Dice: " + roll.dice.join(" and "));
    display.innerHTML = roll.dice.map((n) => die(n, true)).join("")+(roll.event?icon(roll.event):"");
    if(roll.event)display.setAttribute("aria-label",display.getAttribute("aria-label")+" · "+pretty(roll.event));
  }
  const blocked = roll?.blockedTile ?? (discovery(s)?s.discovery.pirate?.hex:s.pirate);
  for (const token of map.querySelectorAll(".token")) {
    const match =
      !(discovery(s)&&s.phase==="movement") && token.dataset.tile !== s.pirate && !s.outbreak?.occupied[token.dataset.tile] && !(s.pipeline&&!s.pipeline.complete&&s.pipeline.dry.includes(token.dataset.tile)) &&
      (!controller.spectator||roll?.revision===s.lastRoll?.revision)&&total !== 7 &&
      +token.dataset.number === total;
    token.classList.toggle(
      "producing",
      match && token.dataset.tile !== blocked,
    );
    token.classList.toggle("blocked", match && token.dataset.tile === blocked);
  }
}

// Measure only the permanent row. Its contextual neighbours stay at 1x.
function fitFooter() {
  const footer = $("footer");
  if (!footer.firstElementChild || innerWidth<=720) return;
  const [market,hand,actions]=[...footer.children].map(el=>el.offsetWidth);
  const room=footer.clientWidth-38;
  const balanced=hand+2*Math.max(market,actions);
  const scale=Math.min(2,room/(market+hand+actions+4));
  footer.style.setProperty("--size",scale.toFixed(3));
  footer.classList.toggle("crowded",balanced*scale>room);
}
window.addEventListener("resize", fitFooter);
function fitCrew() {
  const strip = $("#crew");
  if (!s || controller?.spectator || s.players.length <= 4 || !strip.firstElementChild) return;
  const [self, ...others] = Array.from(
    strip.children,
    (b) => b.getBoundingClientRect().width,
  );
  const space = self / 2 + others.reduce((sum, w) => sum + w + 6, 16);
  strip.classList.toggle(
    "compact",
    innerWidth < 1000 || space > innerWidth / 2,
  );
}
window.addEventListener("resize", fitCrew);
function spectatorInfo(){
  if(discovery(s)&&mode==="player"&&Number.isInteger(viewedPlayer))return '<span class="public-turn">'+discoveryPlayerInfo(viewedPlayer,true)+close(dismissDetails)+'</span>';
  if(mode==="player"&&Number.isInteger(viewedPlayer)){
    const p=s.players[viewedPlayer],i=p.inventory;
    const detail=avatar(p.id)+crew[p.id].name+" · "+p.points+" VP · "+
      (Number.isInteger(p.vpCards)?countLabel(p.vpCards,"VP card")+" · ":"")+
      countLabel(5-i.habitat-Number(!!s.fleet?.lanes[p.id].lairs),"Habitat")+" · "+countLabel((v4Spec(s.config)?.capabilities.outposts??4)-i.base,"Outpost")+" · "+countLabel(15-i.road,"Road")+
      (frontier(s)?" · "+countLabel(15-i.rover,"Rover"):"")+
      (usesProgress(s)?" · "+trackKeys.map(k=>pretty(k)+" "+p.tracks[k]).join(" · ")+" · "+p.defender+" defence VP · "+countLabel(Object.values(s.units).filter(u=>u.owner===p.id).length,"Guardian")+(s.progress[p.id]?.awards.length?" · "+s.progress[p.id].awards.map(pretty).join(" "):""):" · "+countLabel(p.played.length,"Guardian"))+
      (s.projects?.[p.id]?" · "+projects[s.projects[p.id].id].name+" level "+s.projects[p.id].level:"")+
      (s.fleet?" · "+s.fleet.lanes[p.id].armour.length+" Armoured · "+countLabel(s.fleet.lanes[p.id].lairs,"defence"):"")+
      (s.expedition?" · "+s.expedition.points[p.id]+" reward VP":"")+
      (s.research?" · "+s.research.data[p.id]+" Research data":"")+
      (s.supplyPods?" · "+countLabel(s.supplyPods.secured[p.id],"secured Supply Pod"):"")+
      (s.encounters?" · "+countLabel(s.encounters.counts[p.id],"Sentinel")+" cleared":"")+
      (s.pipeline?" · "+s.pipeline.credits[p.id]+" pipeline VP":"")+
      prosperityAssets(p.id)+(s.route===p.id?" · "+award.route:"")+(s.army===p.id?" · Largest Army":"");
    return '<span class="public-turn">'+detail+close(dismissDetails)+'</span>';
  }
  const phases={prosperity:s.prosperityPhase?prosperityPhaseName(s.prosperityPhase.kind):"Resolving scenario action",roll:"Waiting to roll",action:"Build, play cards or trade",initialHabitat:"Placing starting Habitat",initialRoad:"Placing starting route",initialDepot:"Placing starting Depot",initialRover:"Placing starting Rover",movement:"Move Rovers",discoveryPirate:"Moving the Space Pirate",start:"Opening dice",discard:"Resolving discard choices",trade:"Trading",pirate:"Moving the Space Pirate",finished:"Game complete"};
  return '<span class="public-turn">'+avatar(s.active)+crew[s.active].name+"’s turn · "+(phases[s.phase]??"Game in progress")+'</span>';
}
function nextSpectatorEvent(){
  if(spectatorNoticeTimer||!spectatorQueue.length||!controller?.spectator)return;
  const e=spectatorQueue.shift();let text="";
  if(e.type==="dice"){
    spectatorRoll=e.roll;
    text=crew[e.roll.actor]?.name+" rolled "+e.roll.dice.join(" + ")+(e.roll.event?" · "+pretty(e.roll.event):"");
    if(e.roll.raid){const r=e.roll.raid,h=Math.max(...r.force);const leaders=r.force.flatMap((n,i)=>h>0&&n===h?[i]:[]);text=countLabel(r.attack,"Marauder")+" · Defence "+r.defense+" · "+(r.defended?"Repelled":"Breached")+(r.defended&&leaders.length===1?" · "+crew[leaders[0]].name+" +1 VP":"");}
  }else if(e.type==="award")text=award[e.award.award]+(e.award.holder===null?" unclaimed":" · "+crew[e.award.holder]?.name);
  else if(e.type==="outpostLost")text=crew[e.actor]?.name+" lost an Outpost";
  else if(e.type==="structure"&&e.actor!==null)text=crew[e.actor]?.name+" built "+(structureNames[e.kind]??pretty(e.kind));
  else if(e.type==="route")text=crew[e.actor]?.name+" built a "+pretty(e.kind);
  else if(e.type==="trade")text=crew[e.actor]?.name+" traded"+(Number.isInteger(e.partner)?" with "+crew[e.partner]?.name:"");
  else if(e.type==="project")text=crew[e.actor]?.name+" · "+projects[e.id]?.name+" · Level "+e.level;
  else if(e.type==="research")text=crew[e.actor]?.name+" · Research data "+(e.change>0?"+":"")+e.change;
  else if(e.type==="podSecured")text=crew[e.actor]?.name+" secured a Supply Pod";
  else if(e.type==="pipelineCredit")text=crew[e.actor]?.name+" · Pipeline +"+e.change+" VP";
  else if(e.type==="pipelineComplete")text="Pipeline network complete · Food production restored";
  else if(e.type==="encounterCleared")text=crew[e.actor]?.name+" cleared a Sentinel";
  else if(e.type==="outbreak")text="Sentinels · "+e.deployed+" deployed · "+e.cleared+" cleared";
  else if(e.type==="convoy")text="Pirate convoy · Power "+e.power+(e.safe?" · Safe stop":"");
  else if(e.type==="contamination")text=crew[e.actor]?.name+" received the Contaminated Sample";
  else if(e.type==="credits")text=crew[e.actor]?.name+" · "+(e.change>0?"+":"")+countLabel(e.change,"Credit");
  else if(e.type.startsWith("discovery"))text=discoveryEventText(e);
  else if(e.type==="carrier")text="A Carrier was placed";
  else if(e.type==="invasion")text="Marauders · "+countLabel(e.occupied,"occupied hex","occupied hexes");
  else if(e.type==="capture")text=crew[e.actor]?.name+" captured "+marauderCount(e.change);
  else if(e.type==="haulerUpgrade")text=crew[e.actor]?.name+" upgraded their Hauler to level "+e.level;
  else if(e.type==="cargoDelivery")text=crew[e.actor]?.name+" delivered cargo · +1 VP";
  else if(e.type==="outpostBattle")text=crew[e.id]?.name+" · Pirate Outpost encounter · "+(e.lost?countLabel(e.lost,"Rover")+" lost":"Defence removed");
  currentNotice=text||"";
  spectatorNoticeTimer=setTimeout(()=>{spectatorNoticeTimer=null;currentNotice="";if(controller?.spectator)render();},e.type==="dice"?1600:1000);
}
function renderSpectator(){
  stopTurnClock();
  document.body.toggleAttribute("data-frontier",frontier(s)||discovery(s));
  document.body.toggleAttribute("data-discovery",discovery(s));
  document.body.toggleAttribute("data-prosperity",prosperity(s));
  document.body.toggleAttribute("data-spectator",true);
  handlers=[];
  const active=document.activeElement, focus=active?.getAttribute("aria-label");
  const focusedSeat=active?.closest("#crew [data-seat]")?.dataset.seat, wasMap=map.contains(active);
  const strip=$("#crew"),scroll=strip.scrollLeft;
  strip.classList.remove("compact");strip.classList.toggle("large",s.players.length>4);
  header();strip.scrollLeft=scroll;
  if(usesProgress(s)){
    const guide=$("#guides .guide:nth-child(3)");
    if(guide){const id=guideSeat??s.active,content=reference(s,id),copy=guide.querySelector(".guide-copy");
      guide.querySelector("h2").textContent="Development · "+crew[id].name;
      if(copy.dataset.frame!==content){copy.innerHTML=content;copy.dataset.frame=content;}
    }
  }
  updateHaulerGuide(guideSeat??s.active);
  updateMissionProgress();
  put("#info",spectatorInfo());
  put("#selector");put("#panel");put("footer");
  spectatorQueue.push(...controller.takeEvents());
  nextSpectatorEvent();
  // Retain the last observed roll across notices and the following turn,
  // when advanced games clear lastRoll. A reconnect may supply a newer one.
  if(!spectatorNoticeTimer&&!spectatorQueue.length&&s.lastRoll&&(!spectatorRoll||s.lastRoll.revision>=spectatorRoll.revision))spectatorRoll=s.lastRoll;
  if(!spectatorRoll&&s.lastRoll)spectatorRoll=s.lastRoll;
  put("#notice",controller.warning||currentNotice);
  const key="watch:"+s.revision+":"+crew.map(p=>p.name).join("|");
  let bounds;if(previousMap!==key){bounds=renderMap(map,s,crew,"","",null);previousMap=key;}
  showProduction();document.body.dataset.phase=s.phase;
  if(s.phase==="finished"){clearTimeout(spectatorNoticeTimer);spectatorNoticeTimer=null;spectatorQueue=[];results();}
  crop(false,bounds);
  // Live events replace header/info controls and occasionally map targets.
  // Keep keyboard focus on the same public control without moving the board
  // or stealing focus from a connected element or the game-end dialog.
  if(s.phase==="finished"||!active||active.isConnected)return;
  if(wasMap)map.focus({preventScroll:true});
  else if(focusedSeat!==undefined){
    strip.querySelector('[data-seat="'+focusedSeat+'"] button:enabled')?.focus({preventScroll:true});
    strip.scrollLeft=scroll;
  }else if(focus){
    Array.from(document.querySelectorAll("button:enabled"))
      .find(b=>b.getAttribute("aria-label")===focus)?.focus({preventScroll:true});
  }
}
function render() {
  if(controller?.spectator)return renderSpectator();
  // Inspection notes own their fixed timer; a bot or committed live redraw
  // must not dismiss or restart them. Explicit user controls may dismiss.
  document.body.toggleAttribute("data-frontier",frontier(s)||discovery(s));
  document.body.toggleAttribute("data-discovery",discovery(s));
  document.body.toggleAttribute("data-prosperity",prosperity(s));
  if(usesProgress(s)){
    const guide=$("#guides .guide:nth-child(3) .guide-copy");
    if(guide&&!locked){
      const content=reference(s,seat);
      if(guide.dataset.frame!==content){guide.innerHTML=content;guide.dataset.frame=content;}
    }
    if(guide&&locked){guide.innerHTML="";delete guide.dataset.frame;}
  }
  updateHaulerGuide(seat);
  updateMissionProgress();
  handlers = [];
  const active = document.activeElement;
  const inviteFocused=active?.classList?.contains("spectator-invite-input"),caret=inviteFocused?active.selectionStart:null;
  const focus = active?.getAttribute("aria-label");
  const wasMap = map.contains(active);
  const focusedSeat = active?.closest("#crew [data-seat]")?.dataset.seat;
  const strip = $("#crew"),
    scroll = strip.scrollLeft;
  strip.classList.toggle("large", s.players.length > 4);
  header();
  fitCrew();
  strip.scrollLeft = scroll;
  const info = $("#info");
  let notice = info.querySelector(".takeover");
  const left = controller.takeDepartures?.();
  if (left?.length) {
    notice ??= document.createElement("span");
    notice.className = "takeover";
    notice.textContent += left
      .map((name) => name + " left the game. A bot has taken over. ")
      .join("");
    clearTimeout(notice.timer);
    notice.timer = setTimeout(() => {
      if (!notice.isConnected) return;
      notice.remove();
      // The only timed change to the dock height outside render().
      crop(false);
    }, 6500);
  }
  // Preserve one live-region node across all ordinary turn redraws.
  for (const child of [...info.childNodes])
    if (child !== notice) child.remove();
  if (notice && !notice.isConnected) info.prepend(notice);
  info.insertAdjacentHTML("beforeend", instructions());
  showNotice();
  bottom();
  // The cost panel identifies a site even before rolling or when short of cards.
  const marked =
    (prosperity(s)||discovery(s))&&selection || s.phase === "pirate" || s.phase==="effect" || s.phase==="progress" || mode==="march" || mode==="claimBase" || mode==="route" || mode==="relocate" || mode==="recover" ||
    (mode === "inspect" && (info.querySelector(".cost-caption") ||
      (usesProgress(s) && info.querySelector(".dismiss"))))
      ? selection
      : "";
  const key = [s.revision, marked, locked, landing, seat, s.phase==="pirate"?piratePiece:"", s.version>=2?mode:"",usesProgress(s)&&raidArrivalShown,...(prosperity(s)||discovery(s)?[p5From,p5Obstacle,p5Reward,[...p5Selected].sort().join(",")]:[])].join("|");
  let bounds;
  if (previousMap !== key) {
    let mapView=s;
    if(prosperity(s)||discovery(s)&&s.survey){const kind=s.prosperityPhase?.kind;let actions=s.actions;
      if(kind==="invasion-move"&&p5From)actions=actions.filter(a=>a.type!=="invasionMove"||a.from===p5From).map(a=>a.type==="invasionMove"?{...a,vertex:a.to}:a);
      if(kind==="invasion-relocate"&&p5From)actions=actions.filter(a=>a.from===p5From);
      if(kind==="freight-place-obstacle"&&p5Obstacle!==null)actions=actions.filter(a=>a.obstacle===p5Obstacle);
      if(mode==="samplePay")actions=actions.filter(a=>a.type==="sampleRedeem"&&a.reward===p5Reward&&a.pay===[...p5Selected].sort().join(","));
      mapView={...s,actions};
    }
    bounds = renderMap(map, mapView, crew, marked, landing, seat, s.phase==="pirate"&&piratePiece?"piece-"+piratePiece:mode, raidArrivalShown);
    const ship = map.querySelector(".rocket");
    if (ship) {
      const finish = () => {
        if (!ship.isConnected) return;
        ship.remove();
        landing = "";
      };
      ship.addEventListener("animationend", finish, { once: true });
      // Reduced motion disables CSS animations, so no end event fires.
      setTimeout(finish, 2100);
    }
    previousMap = key;
  }
  showProduction();
  document.body.dataset.phase = s.phase;
  if (s.phase === "finished") results();
  crop(false, bounds);
  schedule();
  if (s.phase === "finished") return;
  if (wasMap && !active.isConnected) map.focus({ preventScroll: true });
  else if (focusedSeat !== undefined) {
    strip
      .querySelector('[data-seat="' + focusedSeat + '"] button:enabled')
      ?.focus({ preventScroll: true });
    strip.scrollLeft = scroll;
  } else if (focus && !active.isConnected)
    Array.from(document.querySelectorAll("button"))
      .find((b) => b.getAttribute("aria-label") === focus)
      ?.focus({ preventScroll: true });
}
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    s &&
    !locked &&
    s.phase !== "finished"
  )
    choose();
});
const testTable =
  ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) &&
  location.search === "?test-table";
// Start sprite caching in parallel with the ready home UI. The initial HTML
// already reserves the header height and shows the matching home composition.
void retainSprites();
homeScreen(testTable);

// Prosperity action controls share the same command callbacks, selection
// panels, card rail and map rendering as the prior game types.

function prosperityImage(name){return '<img alt="" draggable="false" src="'+sprite("assets/prosperity/"+name+".png")+'">';}
function creditArt(n){return '<span class="credits-art"><b>'+n+'</b>'+prosperityImage("credits")+'</span>';}
function prosperityAssets(id){
 let x="";
 if(s.creditStatus)x+=" · "+countLabel(s.creditStatus.balances[id],"Credit")+(s.creditStatus.wealth[id]?" · "+s.creditStatus.wealth[id]:"");
 if(s.survey?.contaminatedHolder===id)x+=" · Contaminated Sample · "+s.survey.winTargets[id]+" VP to win";
 if(s.bridges)x+=" · "+countLabel(Object.values(s.bridges).filter(owner=>owner===id).length,"Bridge");
 if(s.invasion)x+=" · "+countLabel(s.invasion.captured[id],"Captured Marauder")+" · "+countLabel(Object.values(s.invasion.guardians).filter(g=>g.owner===id).length,"deployed Guardian");
 if(s.freight)x+=" · Hauler level "+s.freight.haulers[id].level+" · "+countLabel(s.freight.haulers[id].delivered,"cargo delivery","cargo deliveries");
 return x;
}
function haulerGuide(id){
 const h=s.freight?.haulers[id];if(!h)return "";
 const next=h.nextUpgrade?orderedResourceEntries(h.nextUpgrade).map(([k,n])=>bin({[k]:n})).join(""):"Maximum";
 return '<div class="hauler-guide">'+prosperityImage("hauler")+'<h3>Level '+h.level+' / 5</h3><p>Movement allowance '+RULES5.freight.movement[h.level-1]+' · Remaining '+h.movement+'</p><p>Delivery reward '+countLabel(h.deliveryReward,'Credit')+' + 1 VP</p><h3>Next upgrade</h3>'+next+'<h3>Current cargo</h3>'+(h.cargo?prosperityImage(h.cargo)+'<p>'+pretty(h.cargo)+' → '+pretty(h.destination)+'</p>':"<p>Empty</p>")+'<p>Delivered: '+h.delivered+'</p></div>';
}
function updateHaulerGuide(id){
 if(!s.freight)return;const guide=$("#guides .guide[aria-label='Hauler']");if(!guide)return;
 const content=haulerGuide(id),copy=guide.querySelector(".guide-copy");
 guide.querySelector("h2").textContent="Hauler · "+crew[id].name;
 if(copy.dataset.frame!==content){copy.innerHTML=content;copy.dataset.frame=content;}
}
const sampleNames={removePirate:"Remove Space Pirate",takeResource:"Take a resource",supply:"Choose supply resource",road:"Build free Road",development:"Acquire development card",movement:"Second Rover movement"};
// The action label belongs between selected payment cards and the legal
// controls they unlock, not alongside the dismiss button.
const sampleNext={removePirate:"Remove Space Pirate",takeResource:"Select Player",supply:"Selected Resources",road:"Build Road",development:"Acquire Development Card",movement:"Select Rover"};
const samplePanelLabel=text=>'<span class="sample-choice-label">'+text+'</span>';
const sampleGlyph={removePirate:"M4 4L20 20M20 4L4 20M5 12h14",takeResource:"M3 8h8v12H3zM14 3h7v12h-7zM10 4l4 4",supply:"M2 7l10-5 10 5v10l-10 5-10-5ZM2 7l10 5 10-5M12 12v10",road:"M3 18L19 5l3 4L6 22Z",development:"M5 4h11v16H5zM9 2h11v16",movement:"M3 12h18m-6-6 6 6-6 6"};
const sampleCost=k=>RULES5.survey.rewards[k==="movement"?"development":k];
const sampleIcon=key=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="'+sampleGlyph[key]+'"/></svg>';
// One coin per Credit: isolate the top coin of the approved illustration.
let coinClipSerial=0;
function creditCoin(){
 const id="credit-coin-"+(++coinClipSerial);
 return '<svg aria-hidden="true" viewBox="0 0 196 104"><defs><clipPath id="'+id+'"><path d="M1 47 C0 18 39 0 95 0 C151 0 191 17 193 47 L193 71 C193 89 150 104 97 104 C45 104 1 90 1 72 Z"/></clipPath></defs><image width="200" height="174" href="'+sprite("assets/prosperity/credits.png")+'" clip-path="url(#'+id+')"/></svg>';
}
function creditHolding(n){
 return holdingStack("credits",Array.from({length:Math.max(0,n)},()=>holdingFace("credit",creditCoin())));
}
function projectHolding(p){
 return holdingStack("project-"+p.id,Array.from({length:Math.max(1,p.level)},()=>holdingFace("project",projectArt(p.id),!p.level)));
}
function holdingButton(art,fn,disabled,kind,aria){
 return btn(art,fn,disabled,"holding-slot "+kind,aria);
}
const sampleHolding=tokens=>holdingStack("samples",tokens.map(t=>holdingFace("sample"+t.value,'<img alt="" draggable="false" src="'+sprite("assets/prosperity/sample"+t.value+".svg")+'">')));
const sortedSamples=()=> (s.survey?.mySamples??[]).toSorted((a,b)=>b.value-a.value||a.id.localeCompare(b.id));
const replacingSample=()=>s.prosperityPhase?.kind==="survey-replace";
function chooseSample(t){
 if(!t||waiting())return;
 if(replacingSample())p5Selected.clear();
 p5Selected.add(t.id);
 // A changed payment invalidates any previously selected target edge.
 selection="";render();
}
function removeSample(t){
 p5Selected.delete(t.id);selection="";render();
}
function sampleSelectionPanel(){
 const selected=sortedSamples().filter(t=>p5Selected.has(t.id));
 const available=sortedSamples().filter(t=>!p5Selected.has(t.id));
 // One lower mixed stack, with accessible denomination targets in the
 // familiar trade selector rail. Selected cards leave the hand immediately.
 const grouped=(tokens,act,prefix)=>{
  return [3,2,1].map(value=>{
    const group=tokens.filter(t=>t.value===value);
    return group.length?holdingButton(sampleHolding(group),()=>act(group.at(-1)),false,"sample-choice",
      prefix+" "+value+"-value Sample"+(group.length>1?" · "+countLabel(group.length,"card"):"")):"";
  }).join("");
 };
 put("#selector",available.length?'<span class="sample-choice-label">Choose from your Samples</span>'+grouped(available,chooseSample,"Select"):"");
 const chosen=grouped(selected,removeSample,"Return");
 if(replacingSample()){
  const a=selected.length===1?legal("sampleReplace",a=>a.token===selected[0].id):null;
  put("#panel",samplePanelLabel("Selected Samples "+selected.length+"/1")+chosen+
    (a?samplePanelLabel("Replace Sample")+btn(symbol("confirm"),()=>send(a),false,"primary","Replace selected Sample"):""));
  return;
 }
 const pay=[...p5Selected].sort().join(","),sum=selected.reduce((n,t)=>n+t.value,0);
 const options=allType("sampleRedeem").filter(a=>a.reward===p5Reward&&a.pay===pay&&(!(a.edge??a.rover??a.vertex)||(a.edge??a.rover??a.vertex)===selection));
 put("#panel",samplePanelLabel("Selected Samples "+sum+"/"+sampleCost(p5Reward))+chosen+
   (options.length?samplePanelLabel(discovery(s)&&p5Reward==="road"?"Build Road or Rover":sampleNext[p5Reward]):"")+
   options.map(a=>a.resource?
     holdingButton(resourceHolding(a.resource,1),()=>send(a),false,"sample-choice",label(a.resource)):
     btn(a.victim!==undefined?avatar(a.victim):discovery(s)&&a.vertex?discoveryImage("rover",32):sampleIcon(a.reward),()=>send(a),false,"primary",a.victim!==undefined?crew[a.victim].name:discovery(s)&&a.vertex?"Build free Rover":sampleNames[a.reward])).join("")+close());
}
function prosperityHand(){
 if(!(prosperity(s)||discovery(s))||!Number.isInteger(seat))return "";
 let x="";
 if(s.survey){
  const selecting=mode==="samplePay"||replacingSample();
  const sorted=sortedSamples().filter(t=>!selecting||!p5Selected.has(t.id));
  if(sorted.length)x+=holdingButton(sampleHolding(sorted),
    ()=>selecting?chooseSample(sorted.at(-1)):choose("sampleReward"),
    waiting()||!selecting&&s.phase!=="action","sample-holder",countLabel(sorted.length,"Sample card"));
  if(s.survey.contaminatedHolder===seat)x+=holdingButton(holdingStack("contaminated",[holdingFace("contaminated",prosperityImage("contaminated"))]),
    ()=>choose("contamination"),waiting()||s.phase!=="action","sample-holder","Contaminated Sample");
 }
 if(creditBalances()){
  const n=creditBalances()[seat]-(mode==="trade"?(give.credits??0):0);
  if(n>0)x+=holdingButton(creditHolding(n),()=>{
   if(mode==="trade"){if(n>0&&!want.credits)add(give,"credits");return;}
   choose("credits");
  },waiting()||s.phase!=="action"&&mode!=="trade"||mode==="trade"&&!!want.credits,"credit-holder","Credits "+n);
 }
 if(s.freight)x+=holdingButton(holdingStack("hauler",[holdingFace("hauler",prosperityImage("hauler"))]),
   ()=>choose("hauler"),waiting()||s.phase!=="action","hauler-holder","Hauler upgrade");
 return x;
}
function prosperityPhaseName(kind){
 return ({"survey-replace":"Replace a Sample or pass","carrier-bid":"Bid Food and Oxygen or pass","carrier-vote":"Choose a Carrier location","carrier-place":"Place a Carrier","invasion-deploy":"Deploy a Guardian","invasion-capture":"Capture a Marauder","invasion-relocate":"Move Marauders","invasion-move":"Move Guardians","invasion-retreat":"Retreat Guardian","direct-theft":"Choose a player to take a resource from","freight-move":"Move Hauler","freight-place-obstacle":"Move a Marauder"})[kind]??pretty(kind);
}
function p5Buttons(actions,title,art){
 return actions.map(a=>btn(art?art(a):symbol("confirm"),()=>send(a),false,"primary",title(a))).join("");
}
function prosperityInfo(){
 const kind=s.prosperityPhase?.kind;
 if(s.phase==="decision"&&s.choice?.kind==="vertex"&&s.actions.some(a=>a.target?.startsWith?.("protect|"))){
  const choices=s.actions.filter(a=>a.target===selection||a.target==="protect|"+selection);
  return "Select threatened Outpost"+(selection?p5Buttons(choices,a=>a.target.startsWith("protect|")?"Pay 5 Credits to protect":"Downgrade Outpost",a=>a.target.startsWith("protect|")?creditArt(5):costArt("base")):"");
 }
 if(s.phase==="prosperity"){
  const prompt=prosperityPhaseName(kind);
  if(kind==="survey-replace")return prompt+btn(symbol("cancel"),()=>send(legal("sampleReplace",a=>a.token==="pass")),false,"","Pass");
  if(kind==="carrier-bid"){
    const a=legal("carrierBid",a=>a.oxygen===(give.O??0)&&a.food===(give.F??0));
    return prompt+" · "+countLabel(count(give),"vote")+removable(give)+btn(symbol("confirm"),()=>send(a),!a,"primary",count(give)?"Submit bid":"Pass");
  }
  if(kind==="direct-theft")return prompt+takeChoices(s.actions);
  if(kind==="carrier-vote"||kind==="carrier-place")return prompt+(selection?p5Buttons(s.actions.filter(a=>a.edge===selection),()=>kind==="carrier-vote"?"Vote for location":"Place Carrier",()=>prosperityImage("carrier")):"");
  if(kind==="invasion-deploy"||kind==="invasion-capture"||kind==="invasion-retreat")return prompt+(selection?p5Buttons(s.actions.filter(a=>a.edge===selection||a.tile===selection),()=>prompt):"")+(has("invasionRetreat")&&legal("invasionRetreat",a=>a.edge==="supply")?btn(symbol("confirm"),()=>send(legal("invasionRetreat",a=>a.edge==="supply")),false,"primary","Return Guardian to supply"):"");
  if(kind==="invasion-relocate"){
    return (p5From?"Choose destination hex":"Choose Marauder to move")+(s.actions.some(a=>a.from==="reserve")&&!p5From?btn(prosperityImage("guardian-post"),()=>{p5From="reserve";render();},false,"","Take Marauder from reserve"):"")+
      p5Buttons(s.actions.filter(a=>a.from===p5From&&a.tile===selection),()=> "Move Marauder");
  }
  if(kind==="invasion-move"){
    const moves=s.actions.filter(a=>a.from===p5From&&a.to===selection);
    return (p5From?"Choose Guardian destination":prompt+" · Select a Guardian")+
      p5Buttons(moves,a=>a.boost?"Move Guardian · Spend Food":a.displace?"Displace Guardian":"Move Guardian",a=>a.boost?bin({F:1})+symbol("Move Rover"):symbol("Move Rover"))+
      (has("invasionFinish")?btn(symbol("End Turn"),()=>send(legal("invasionFinish")),false,"primary","Finish Guardian movement"):"");
  }
  if(kind==="freight-place-obstacle"){
    return (p5Obstacle===null?"Choose Marauder to relocate":"Choose destination edge")+s.freight.obstacles.map(o=>btn('<span>'+o.id+':</span>'+spriteImg("assets/marauder.webp"),()=>{p5Obstacle=o.id;selection="";render();},false,p5Obstacle===o.id?"primary":"","Select Marauder "+(o.id+1))).join("")+
      p5Buttons(s.actions.filter(a=>a.obstacle===p5Obstacle&&a.edge===selection),()=> "Move Marauder");
  }
  if(kind==="freight-move"){
    const h=s.freight.haulers[seat];
    return "Hauler · "+countLabel(h.movement,"movement point")+
      p5Buttons(s.actions.filter(a=>a.type==="freightMove"&&a.to===selection),a=>"Move · "+a.mp+" MP"+(a.toll?" · "+countLabel(a.toll,"Credit")+" toll":""),a=>'<span>'+a.mp+' MP'+(a.toll?" · "+a.toll+" C":"")+'</span>'+symbol("Move Rover"))+
      (has("freightFood")?btn(bin({F:1})+symbol("confirm"),()=>send(legal("freightFood")),false,"","Spend Food for extra movement"):"")+
      p5Buttons(allType("freightChase"),()=> "Drive off Marauder",()=>spriteImg("assets/marauder.webp"))+
      p5Buttons(s.actions.filter(a=>a.type==="freightRelocateObstacle"&&a.edge===selection),()=> "Relocate Marauder")+
      (has("freightFinish")?btn(symbol("End Turn"),()=>send(legal("freightFinish")),false,"primary","Finish Hauler movement"):"");
  }
  return prompt;
 }
 if(mode==="sampleReward"){
  const rewards=[...new Set(allType("sampleRedeem").map(a=>a.reward))];
  return "Spend Samples"+Object.keys(sampleNames).filter(k=>discovery(s)?!["removePirate","development"].includes(k):k!=="movement").map(k=>btn(sampleIcon(k)+'<small>'+sampleCost(k)+'</small>',()=>{mode="samplePay";p5Reward=k;p5Selected.clear();render();},!rewards.includes(k),"sample-reward",sampleNames[k]+" · "+countLabel(sampleCost(k),"Sample"))).join("")+close();
 }
 if(mode==="samplePay")return sampleNames[p5Reward]+" · Choose payment"+(p5Reward==="road"?" and a highlighted location":p5Reward==="movement"?" and a highlighted Rover":"");
 if(mode==="contamination")return "Transfer Contaminated Sample"+p5Buttons(allType("transferContamination"),a=>"Transfer to "+crew[a.victim].name,a=>avatar(a.victim))+close();
 if(mode==="credits"){
   const buy=allType("creditBuy"),exchange=allType("creditExchange");
   return (buy.length?'<span class="credit-action-label">Buy resources · 2 Credits</span>'+buy.map(a=>btn(stack(a.resource,1),()=>send(a),false,"effect-card","Buy "+label(a.resource)+" for 2 Credits")).join(""):"")+
     (exchange.length?'<span class="credit-action-label">Exchange resources for Credits</span>'+exchange.map(a=>btn(bin({[a.resource]:a.rate})+creditHolding(1),()=>send(a),false,"credit-exchange","Exchange "+a.rate+" "+label(a.resource)+" for a Credit")).join(""):"")+
     (!buy.length&&!exchange.length?"No Credit transactions available":"")+close();
 }
 if(mode==="hauler")return "Hauler · Level "+s.freight.haulers[seat].level+" / 5"+(has("freightUpgrade")?bin(s.freight.haulers[seat].nextUpgrade)+btn(prosperityImage("hauler"),()=>send(legal("freightUpgrade")),false,"primary","Upgrade Hauler"):"")+close();
 if(mode==="invasionDeploy")return "Deploy Guardian · Choose Guardian Post edge"+p5Buttons(s.actions.filter(a=>a.type==="invasionDeploy"&&a.edge===selection),()=> "Deploy Guardian",()=>icon("deploy"))+close();
 if(mode==="invasionEdge")return "Guardian"+p5Buttons(s.actions.filter(a=>a.edge===selection&&["invasionReady","invasionPromote"].includes(a.type)),a=>a.type==="invasionReady"?"Ready Guardian":"Promote Guardian",a=>icon(a.type==="invasionReady"?"ready":"promote"))+close();
 if(mode==="route"&&s.prosperityGeometry?.bridgeSites?.includes(selection)&&s.bridges?.[selection]===undefined)return cost("bridge",legal("bridge",a=>a.edge===selection));
 return undefined;
}
function spriteImg(path){return '<img alt="" src="'+sprite(path)+'">';}
function allType(type){return s.actions.filter(a=>a.type===type);}
function prosperityInspect(id){
 if(!id)return false;
 const kind=s.prosperityPhase?.kind;
 if(s.phase==="decision"&&s.choice?.kind==="vertex"&&s.actions.some(a=>a.target==="protect|"+id)){selection=id;render();return true;}
 if(s.phase==="prosperity"){
  if(kind==="invasion-move"){
   if(p5From&&s.actions.some(a=>a.from===p5From&&a.to===id)){selection=id;render();return true;}
   if(s.actions.some(a=>a.from===id)){p5From=id;selection=id;mode="prosperityMove";render();return true;}
  }else if(kind==="invasion-relocate"){
   if(!p5From&&s.actions.some(a=>a.from===id)){p5From=id;selection="";render();return true;}
   if(s.actions.some(a=>a.from===p5From&&a.tile===id)){selection=id;render();return true;}
   if(s.actions.some(a=>a.from===id)){p5From=id;selection="";render();return true;}
  }else if(kind==="freight-place-obstacle"){
   const o=s.freight.obstacles.find(o=>o.edge===id);
   if(o){p5Obstacle=o.id;selection="";render();return true;}
   if(s.actions.some(a=>a.obstacle===p5Obstacle&&a.edge===id)){selection=id;render();return true;}
  }else if(s.actions.some(a=>a.edge===id||a.to===id||a.tile===id)){selection=id;render();return true;}
  return true;
 }
 if(mode==="samplePay"&&s.actions.some(a=>a.type==="sampleRedeem"&&a.reward===p5Reward&&a.edge===id)){selection=id;render();return true;}
 if(mode==="invasionDeploy"&&s.actions.some(a=>a.type==="invasionDeploy"&&a.edge===id)){selection=id;render();return true;}
 if(s.invasion?.guardians[id]?.owner===seat){mode="invasionEdge";selection=id;render();return true;}
 if(s.phase==="action"&&s.prosperityGeometry?.bridgeSites?.includes(id)&&s.bridges?.[id]===undefined){mode="route";selection=id;render();return true;}
 if(s.freight&&s.freight.haulers[seat]?.position===id&&s.phase==="action"&&!s.buildings[id]){mode="hauler";selection=id;render();return true;}
 return false;
}
