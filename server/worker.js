import { DurableObject } from "cloudflare:workers";
import { assignSeats, create, step, project } from "../src/rules/engine.js";
import { initIdentity,allocateGuest,cleanObserver,nativeAuth } from "./spectator-auth.js";
import { projectSpectator,publicEvents } from "./spectator-projection.js";
export { SpectatorHub } from "./spectator-hub.js";
import { spectatorFetch } from "./spectator-gateway.js";
import { watchLists,inviteSpectator,observeDirectory,watchCount,setWatchCount,removeWatchRoom } from "./spectator-directory.js";
import { levels, chooseBot, botNames } from "../src/bot.js";
import { advance, emptyTurn, decision, botDelay } from "../src/schedule.js";

import {restrictedFrontier} from "../src/channel.js";
import {resolveProfile,activeVersion,installV4,installV5,installV6} from "../src/profiles.js";
import {spatial} from "../src/spatial.js";
import {installSpatial} from "../src/rules/frontier.js";
installSpatial(spatial);
installV4();installV5();installV6();
const minute = 60000,
  day = 1440 * minute;
const fail = (status, error) => ({ status, error });
const invalid = fail(400, "Invalid request"),
  missing = fail(404, "Unavailable"),
  busy = fail(409, "Room changed. Refresh and try again.");
const response = (data, cookie) =>
  Response.json(data, {
    status: data.status || 200,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(cookie ? { "Set-Cookie": cookie } : {}),
    },
  });
const uuid = () => crypto.randomUUID();
async function digest(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if(url.pathname.startsWith("/api/spectator/v1/"))return spectatorFetch(req,env,ctx);
    if (!url.pathname.startsWith("/api/v1/")) return response(missing);
    const op = url.pathname.slice(8);
    const local =
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname);
    if (
      req.method !== "POST" ||
      (!local && url.protocol !== "https:") ||
      req.headers.get("Origin") !== url.origin ||
      req.headers.get("Content-Type") !== "application/json" ||
      req.headers.get("X-Colony") !== "1"
    )
      return response(fail(403, "Same origin required"));
    const size = Number(req.headers.get("Content-Length"));
    if (!size || size > 4096 || req.headers.has("Content-Encoding"))
      return response(fail(413, "Request size"));
    let input;
    try {
      input = await req.json();
      if (!input || input.constructor !== Object) return response(invalid);
    } catch {
      return response(invalid);
    }
    try {
      const key = local ? "colony" : "__Host-colony";
      const old = req.headers
        .get("Cookie")
        ?.split(/; */)
        .find((c) => c.startsWith(key + "="))
        ?.slice(key.length + 1);
      const fresh = uuid() + uuid();
      const directory = (env.Directory || ctx.exports.Directory).getByName(
        "v1",
      );
      const nonce = req.headers.get("X-Colony-Page");
      if (!/^[a-f0-9-]{36}$/.test(nonce || "")) return response(invalid);
      const proof = req.headers.get("X-Colony-Seat");
      if (proof && !/^[a-f0-9-]{36}$/.test(proof)) return response(invalid);
      const result = await directory.handle(
        op,
        input,
        old ? await digest(old) : "",
        await digest(fresh),
        await digest(req.headers.get("CF-Connecting-IP") || "local"),
        await digest(nonce),
        proof ? await digest(proof) : null,
        local || restrictedFrontier(url.origin),
      );
      if (result.retired) {
        await directory.purge(result.retired);
        return response({ left: true });
      }
      if (result.match) {
        const { match, actor, spectators, canInviteSpectator } = result;
        const game = (env.Match || ctx.exports.Match).getByName(match.id);
        const out = await game.play(match, actor, input, op);
        if(out.closed==="abandoned")await directory.abandon(match.id);
        else if (out.closed) await directory.close(match.id, out.closed);
        Object.assign(out,{spectators,canInviteSpectator});
        return response(out);
      }
      const { issued, renew, ...data } = result;
      return response(
        data,
        issued || renew
          ? key +
              "=" +
              (issued ? fresh : old) +
              "; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict" +
              (local ? "" : "; Secure")
          : null,
      );
    } catch {
      return response(fail(503, "Service unavailable"));
    }
  },
};

const summary = (r) => ({
  id: r.id,
  host: r.members[0].name,
  config: r.config,
  bots: r.bots,
  private: r.private,
  players: r.members.map((m) => ({ name: m.name, ready: m.ready })),
  live: !!r.started,
  closed: r.closed,
});
// A waiting-room presence lease is distinct from the active-game lifetime.
const lease = 120000, idleLimit = day;
const idleSince = (record,started) => record?.lastHumanActivity??Math.max(started,...(record?.seen??[]));
export class Directory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS retiring(id TEXT PRIMARY KEY); CREATE TABLE IF NOT EXISTS guests(id TEXT PRIMARY KEY,token TEXT UNIQUE,name TEXT UNIQUE,expires INTEGER); CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,data TEXT,expires INTEGER); CREATE TABLE IF NOT EXISTS limits(k TEXT PRIMARY KEY,n INTEGER,expires INTEGER); CREATE TABLE IF NOT EXISTS retiring_observers(id TEXT PRIMARY KEY)",
    );

    initIdentity(this.sql);
    ctx.blockConcurrencyWhile(async () => {
      this.nextAlarm = await ctx.storage.getAlarm();
      // Older active rooms used expires=0. Reconcile them against Match's
      // persisted human activity at their first idle check, not browser age.
      this.sql.exec("UPDATE rooms SET expires=json_extract(data,'$.started')+? WHERE expires=0 AND json_extract(data,'$.started') IS NOT NULL",idleLimit);
      const next=this.sql.exec("SELECT min(expires) AS at FROM rooms WHERE expires>0").one().at;
      if(next!==null)this.#schedule(Math.max(Date.now()+1,next));
    });
  }
  #schedule(at) {
    if (!this.nextAlarm || at < this.nextAlarm) {
      this.nextAlarm = at;
      this.ctx.storage.setAlarm(at);
    }
  }
  #retire(r,now) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM rooms WHERE id=?",r.id);
      removeWatchRoom(this.sql,r.id);
      if(r.started){
        this.sql.exec("INSERT OR IGNORE INTO retiring VALUES(?)",r.id);
        this.sql.exec("INSERT OR IGNORE INTO retiring_observers VALUES(?)",r.id);
      }
    });
    this.observerCounts?.delete(r.id);
    if(r.started)this.#schedule(now+5000);
  }
  #expire(r, now) {
    let changed = false;
    for (const m of r.members) {
      if (!r.started && !m.left && (!m.page || now >= m.seen + lease)) {
        m.left = true;
        delete m.page;
        changed = true;
      }
    }
    if (
      ((!r.started || r.closed) && now >= r.expires) ||
      (r.started ? r.members.every((m) => m.left) : r.members[0].left)
    ) {
      this.#retire(r,now);
      return false;
    }
    if (!r.started) r.members = r.members.filter((m) => !m.left);
    if (changed) this.save(r, r.expires);
    return true;
  }
  // Deletion is retried independently of the departing browser. Only an
  // unguessable room id survives until Match acknowledges deletion.
  async purge(id) {
    if (
      !this.sql.exec("SELECT id FROM retiring WHERE id=?", id).toArray().length
    )
      return;
    const game = (this.env.Match || this.ctx.exports.Match).getByName(id);
    await game.disposeGame();
    this.sql.exec("DELETE FROM retiring WHERE id=?", id);
    this.ctx.waitUntil(this.retireObservers(id));
  }
  async retireObservers(id){
    try{const hub=(this.env.SpectatorHub||this.ctx.exports.SpectatorHub)?.getByName(id);
      if(hub)await hub.retire(id);
      this.sql.exec("DELETE FROM retiring_observers WHERE id=?",id);
    }catch{this.#schedule(Date.now()+10000);}
  }
  // Internal Match alarm lookup. No observer or public route can call it.
  botRoom(id) {
    const row = this.sql.exec("SELECT data FROM rooms WHERE id=?",id).toArray()[0];
    const room = row && JSON.parse(row.data);
    return room?.started && !room.closed && room.members.some(m=>!m.left) ? room : null;
  }
  current(id, actor, page) {
    const row = this.sql
      .exec("SELECT data FROM rooms WHERE id=?", id)
      .toArray()[0];
    return !!row && JSON.parse(row.data).members[actor]?.page === page;
  }
  cleanup(now) {
    cleanObserver(this.sql,now);
    for (const t of ["limits", "guests"])
      this.sql.exec("DELETE FROM " + t + " WHERE expires<=?", now);
  }
  async alarm() {
    this.nextAlarm = null;
    const now = Date.now();
    this.cleanup(now);
    for(const {id} of this.sql.exec("SELECT id FROM rooms WHERE expires>0").toArray()){
      const row=this.sql.exec("SELECT data,expires FROM rooms WHERE id=?",id).toArray()[0];
      if(!row)continue;
      const {data,expires}=row;
      const r={...JSON.parse(data),expires};
      if(!this.#expire(r,now)||!r.started||r.closed||expires>now)continue;
      // Match owns the committed activity timestamp and atomically closes an
      // overdue game before any later command can proceed. No per-move
      // Directory write or spectator heartbeat is needed.
      try{
        const game=(this.env.Match||this.ctx.exports.Match).getByName(r.id);
        const status=await game.expireIdle(r.started);
        const current=this.sql.exec("SELECT data FROM rooms WHERE id=?",r.id).toArray()[0];
        if(!current)continue;
        if(status.expired)this.#retire(JSON.parse(current.data),now);
        else if(status.closed)this.close(r.id,status.closed);
        else if(Number.isFinite(status.deadline))this.sql.exec("UPDATE rooms SET expires=? WHERE id=? AND expires=?",status.deadline,r.id,expires);
      }catch{this.#schedule(now+30000);}
    }
    const next=this.sql.exec("SELECT min(expires) AS at FROM rooms WHERE expires>0").one().at;
    if(next!==null)this.#schedule(Math.max(now+1000,next));
    if(this.sql.exec("SELECT count(*) AS n FROM rooms WHERE json_extract(data,'$.started') IS NULL").one().n)
      this.#schedule(now+30000);
    if(this.sql.exec("SELECT count(*) n FROM guests").one().n)
      this.#schedule(now+day);
    const pending = this.sql.exec("SELECT id FROM retiring LIMIT 16").toArray();
    if (pending.length) this.#schedule(now + 10000);
    await Promise.all(pending.map(({ id }) => this.purge(id)));
    await Promise.all(this.sql.exec("SELECT id FROM retiring_observers LIMIT 16").toArray().map(({id})=>this.retireObservers(id)));
  }
  abandon(id) {
    const row=this.sql.exec("SELECT data FROM rooms WHERE id=?",id).toArray()[0];
    if(row){
      this.#retire(JSON.parse(row.data),Date.now());
      // Match may be the caller; avoid a cyclic RPC to dispose it here.
      this.ctx.waitUntil(this.retireObservers(id));
    }
  }
  close(id, reason) {
    const row = this.sql
      .exec("SELECT data FROM rooms WHERE id=?", id)
      .toArray()[0];
    if (row) {
      const r = JSON.parse(row.data);
      if (!r.closed) {
        r.closed = reason;
        removeWatchRoom(this.sql,id);
        this.save(r, Date.now() + 30 * minute);
      }
    }
  }
  save(room, expires) {
    const now=Date.now();
    const deadline=room.started&&!room.closed?(expires>0?expires:room.started+idleLimit):expires;
    this.#schedule(Math.max(now+1,room.started?deadline:Math.min(deadline,now+30000)));
    this.sql.exec("INSERT OR REPLACE INTO rooms VALUES(?,?,?)",room.id,JSON.stringify(room),deadline);
  }
  observer(op,b,token,scope,ip){
    return this.ctx.storage.transactionSync(()=>observeDirectory(this.sql,this.env,op,b,token,scope,ip));
  }
  observerCount(id,count){setWatchCount(this.sql,id,count);(this.observerCounts??=new Map()).set(id,count);}
  countFor(id){const counts=this.observerCounts??=new Map();if(!counts.has(id)){if(counts.size>=256)counts.clear();counts.set(id,watchCount(this.sql,id));}return counts.get(id);}
  observerRooms(){return this.sql.exec("SELECT id FROM rooms").toArray().map(x=>x.id);}
  device(op,b,ip){
    return this.ctx.storage.transactionSync(()=>nativeAuth(this.sql,this.env,op,b,ip));
  }
  handle(op, b, token, fresh, ip, page, proof, allowFrontier=false) {
    const now = Date.now(),
      q = (sql, ...args) => this.sql.exec(sql, ...args).toArray();
    // Reserve before use. A restart can forfeit unused credits, never refill
    // the current window. Do not batch infrequent create/invite/new quotas.
    const credits=this.credits??=new Map();
    const limit = (key, max) => {
      const cached=credits.get(key);
      if(cached&&cached.until>now&&cached.left>0){
        cached.left--;return false;
      }
      const prior=q("SELECT n,expires FROM limits WHERE k=?",key)[0];
      const live=prior&&prior.expires>now;
      const used=live?prior.n:0,until=live?prior.expires:now+minute;
      if(used>=max)return true;
      const amount=Math.min(max-used,op==="poll"&&max>=150?8:1);
      q("INSERT INTO limits VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=excluded.n,expires=excluded.expires",
        key,used+amount,until);
      if(amount>1){
        if(credits.size>=4096)credits.delete(credits.keys().next().value);
        credits.set(key,{left:amount-1,until});
      }
      return false;
    };
    const slow = fail(429, "Slow down and retry shortly");
    if (limit("ip" + ip, 600)) return slow;
    let me = q(
        "SELECT expires,id,name FROM guests WHERE token=? AND expires>?",
        token,
        now,
      )[0],
      issued = false,
      renew = false;
    const direct = ["poll", "command"].includes(op);
    if (direct && typeof b.id !== "string") return invalid;
    const rooms = (
      direct
        ? q("SELECT data,expires FROM rooms WHERE id=?", b.id)
        : q("SELECT data,expires FROM rooms")
    )
      .map((x) => ({ ...JSON.parse(x.data), expires: x.expires }))
      .filter((r) => this.#expire(r, now));

    // A hidden document can outlive its guest cookie. The independently
    // generated in-memory proof is bound at authenticated join. It grants
    // access only to this live seat, never guest or directory privileges.
    if (proof && ["poll", "command", "depart", "leave"].includes(op)) {
      for (const room of rooms) {
        if (op !== "depart" && room.id !== b.id) continue;
        if (!room.started || room.closed) continue;
        const m = room.members.find(
          (m) => !m.left && m.page === page && m.proof === proof,
        );
        if (
          m &&
          m.id !== me?.id &&
          !q("SELECT id FROM guests WHERE id=? AND expires>?", m.id, now).length
        ) {
          me = { id: m.id, name: m.name };
          break;
        }
      }
    }
    if (!me) {
      if (op !== "home") return fail(401, "Session expired");
      if (limit("new" + ip, 12)) return slow;
      this.cleanup(now);
      me=this.ctx.storage.transactionSync(()=>allocateGuest(this.sql,fresh,now+30*day));
      if (!me) return slow;
      issued = true;
      this.#schedule(now + day);
    }
    if (op === "home" && me.expires < now + 2 * day) {
      q("UPDATE guests SET expires=? WHERE id=?", now + 30 * day, me.id);
      renew = true;
    }
    delete me.expires;
    if (limit(me.id, 150)) return slow;
    me.page = page;
    me.proof = proof;
    me.seen = now;
    const key = "left:" + me.id + ":" + page;
    if (
      op !== "depart" &&
      q("SELECT k FROM limits WHERE k=? AND expires>?", key, now).length
    )
      return missing;
    const owns = (m) => m.id === me.id && m.page === page && !m.left;
    const joined = (r) => r.members.some(owns);
    const mine = rooms.find(joined);
    const occupied = rooms.some(
      (r) => !r.closed && r.members.some((m) => !m.left && m.id === me.id),
    );
    // Explicitly relinquish only this authenticated guest's previous seat.
    // The UI asks for confirmation because this also ends a live seat in
    // another tab. No player proof, nickname or room ID is accepted from input.
    if (op === "release-player-session") {
      if (Object.keys(b).length) return invalid;
      const previous = rooms.find(r=>!r.closed&&r.members.some(m=>!m.left&&m.id===me.id));
      if (!previous) return {left:true};
      const member=previous.members.find(m=>!m.left&&m.id===me.id);
      if(member.page)q("INSERT OR REPLACE INTO limits VALUES(?,1,?)","left:"+me.id+":"+member.page,now+lease);
      member.left=true;delete member.page;delete member.proof;
      if(!this.#expire(previous,now))return previous.started?{retired:previous.id}:{left:true};
      this.save(previous,previous.expires);
      return {left:true};
    }
    if (
      op === "depart" ||
      (op === "leave" && mine?.started && mine.id === b.id)
    ) {
      q("INSERT OR REPLACE INTO limits VALUES(?,1,?)", key, now + lease);
      if (!mine) return { left: true };
      const member = mine.members.find(owns);
      member.left = true;
      delete member.page;
      delete member.proof;
      if (!this.#expire(mine, now))
        return mine.started ? { retired: mine.id } : { left: true };
      this.save(mine, mine.expires);
      return { left: true };
    }
    if (mine && !mine.started && ["home", "poll", "command"].includes(op)) {
      const member = mine.members.find(owns);
      if (now - member.seen >= 10000) {
        member.seen = now;
        this.save(mine, mine.expires);
      }
    }
    const invited = (r) =>
      r.invites.some((i) => i.id === me.id && i.until > now);
    const space = (r) => r.config.seats - r.bots.length - r.members.length;
    const home = () => ({
      issued,
      renew,
      name: me.name,
      playerSession: occupied,
      room: mine && summary(mine),
      ...(this.env.SPECTATOR_ENABLED==="1"?watchLists(this.sql,me.id):{watchable:[],watchInvites:[]}),
      invites: rooms
        .filter((r) => !r.started && invited(r) && space(r) > 0)
        .map(summary),
      public: rooms
        .filter((r) => !r.private && !r.started && space(r) > 0)
        .map(summary),
      joinable: rooms.filter(r=>!r.started&&!r.closed&&space(r)>0&&(!r.private||invited(r))).map(r=>({...summary(r),inviteStatus:invited(r)?"pending":undefined})),
    });
    if (op === "home") return home();
    if (op === "create") {
      if (occupied) return busy;
      const { seats, bots, mode, fair } = b;
      let config={seats,mode,fair};
      try {
        const p=resolveProfile(b);
        activeVersion(p);
        if([4,5,6].includes(p.version)){
          if(!allowFrontier||b.mapRevision!==p.mapRevision||b.rulesetVersion!==p.rulesetVersion)return invalid;
          config={...config,gameType:p.gameType,scenarioId:p.scenarioId,
            mapRevision:p.mapRevision,rulesetVersion:p.rulesetVersion,profileId:p.profileId};
        }else if(p.gameType==="frontier"){
          if(!allowFrontier||b.mapRevision!==2025)return invalid;
          config={...config,gameType:p.gameType,scenarioId:p.scenarioId,
            mapRevision:2025,rulesetVersion:p.rulesetVersion,profileId:p.profileId};
        }else if(p.gameType==="ascendancy"){
          if(!allowFrontier || b.rulesetVersion!==p.rulesetVersion)return invalid;
          config={...config,gameType:p.gameType,profileId:p.profileId,rulesetVersion:p.rulesetVersion};
        }else if(b.mapRevision!==undefined)return invalid;
      }catch{return invalid;}
      if (
        ![3, 4, 5, 6].includes(seats) ||
        Object.keys(b).some(
          (k) => !["seats", "bots", "fair", "mode", "private","gameType","scenarioId","mapRevision","profileId","rulesetVersion"].includes(k),
        ) ||
        !Array.isArray(bots) ||
        bots.length > seats - 1 ||
        !bots.every((x) => levels.includes(x)) ||
        !["variable", "fixed"].includes(mode) ||
        typeof fair !== "boolean" ||
        typeof b.private !== "boolean"
      )
        return invalid;
      if (limit("create" + me.id, 6) || rooms.length >= 128) return slow;
      const room = {
        id: uuid(),
        config,
        bots,
        private: b.private,
        members: [{ ...me, ready: true }],
        invites: [],
      };
      this.save(room, now + 30 * minute);
      return { room: summary(room) };
    }
    const r = rooms.find((x) => x.id === b.id);
    if (!r || (!joined(r) && !invited(r) && (r.private || r.started)))
      return missing;
    const actor = r.members.findIndex(owns);
    if (r.started) {
      if(op==="invite-spectator"){if(this.env.SPECTATOR_ENABLED!=="1"||actor<0||r.members[actor].proof!==proof)return missing;return inviteSpectator(this.sql,r,actor,b,now);}
      if (actor < 0 || !["poll", "command"].includes(op)) return missing;
      return { match: r, actor, spectators: this.countFor(r.id), canInviteSpectator: this.env.SPECTATOR_ENABLED==="1"&&(!r.private||actor===0) };
    }
    r.invites = r.invites.filter((i) => i.until > now);
    if (op === "join" || op === "accept") {
      if (occupied || space(r) <= 0) return busy;
      if ((op === "accept" && !invited(r)) || (r.private && op !== "accept"))
        return missing;
      r.members.push({ ...me, ready: false });
      r.invites = r.invites.filter((i) => i.id !== me.id);
      if (!space(r)) r.invites = [];
    } else if (op === "reject" && invited(r))
      r.invites = r.invites.filter((i) => i.id !== me.id);
    else if (op === "leave" && actor >= 0) {
      if (actor === 0) {
        q("DELETE FROM rooms WHERE id=?", r.id);
        return { left: true };
      }
      r.members.splice(actor, 1);
    } else if (op === "ready" && actor > 0 && typeof b.ready === "boolean")
      r.members[actor].ready = b.ready;
    else if (op === "invite" && actor === 0) {
      if (
        typeof b.name !== "string" ||
        !space(r) ||
        r.invites.length >= 8 ||
        limit("invite" + me.id, 12)
      )
        return busy;
      const target = q(
        "SELECT id FROM guests WHERE name=? COLLATE NOCASE AND expires>?",
        b.name,
        now,
      )[0];
      if (
        !target ||
        rooms.some(
          (x) =>
            !x.closed && x.members.some((m) => !m.left && m.id === target.id),
        ) ||
        r.invites.some((i) => i.id === target.id)
      )
        return missing;
      r.invites.push({ id: target.id, until: now + 5 * minute });
    } else if (op === "start" && actor === 0) {
      if (space(r) || !r.members.every((m) => m.ready)) return busy;
      r.started = now;
      r.invites = [];
      r.expires = now + idleLimit;
    } else return missing;
    this.save(r, r.expires);
    return { ok: true };
  }
}

const canonical = (x) =>
  JSON.stringify(x, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
export class Match extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS snapshot(id INTEGER PRIMARY KEY,data TEXT); CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,request TEXT,entry TEXT); CREATE TABLE IF NOT EXISTS observer_outbox(id INTEGER PRIMARY KEY,seq INTEGER,ack INTEGER,data TEXT)",
    );
  }

  observation(record,room,names,bots,events=[]){
    if(this.env.SPECTATOR_ENABLED!=="1"||!(this.env.SpectatorHub||this.ctx.exports.SpectatorHub))return;
    // Projection failure must not affect canonical gameplay; no raw state fallback.
    try{
      const row=this.sql.exec("SELECT seq,ack,data FROM observer_outbox WHERE id=1").toArray()[0];
      const seq=(row?.seq??0)+1,ack=row?.ack??0;
      const tail=(row?JSON.parse(row.data).tail:[]).filter(x=>x.seq>ack).slice(-255);
      tail.push({seq,at:Date.now(),events});
      const data={id:room.id,seq,tail,names,bots,closed:record.closed??null};
      while(JSON.stringify(data).length>2000000&&data.tail.length>1)data.tail.shift();
      this.sql.exec("INSERT OR REPLACE INTO observer_outbox VALUES(1,?,?,?)",seq,ack,JSON.stringify(data));
      this.observerKnown=true;
    }catch{console.error("Public observation projection failed");}
  }
  queueObservation(){
    if(this.publishing||this.observationQueued||this.retired)return;
    this.observationQueued=true;
    // Match commit writes only a small sanitized event and sequence. Public
    // snapshot is derived from latest committed SQLite state on the drain.
    // Batch bursts so fan-out volume does not scale with private command rate.
    this.ctx.waitUntil((async()=>{
      await this.arm(Date.now()+1500);
      await new Promise(resolve=>setTimeout(resolve,Math.min(5000,(this.retryDelay??750))));
      this.observationQueued=false;
      await this.drain();
    })());
  }
  async drain(){
    if(this.publishing||this.retired)return;
    this.publishing=true;
    try{
      for(let attempts=0;attempts<1;attempts++){
        const row=this.sql.exec("SELECT seq,ack,data FROM observer_outbox WHERE id=1").toArray()[0];
        if(!row||row.ack>=row.seq)break;
        const batch=JSON.parse(row.data);
        const saved=this.sql.exec("SELECT data FROM snapshot WHERE id=1").toArray()[0];
        if(!saved)break;
        const state=JSON.parse(saved.data).state;
        batch.snapshot={view:projectSpectator(state),names:batch.names,bots:batch.bots,closed:batch.closed};
        delete batch.names;delete batch.bots;delete batch.closed;
        const hub=(this.env.SpectatorHub||this.ctx.exports.SpectatorHub)?.getByName(batch.id);
        if(!hub)break;
        const res=await hub.publish(batch);
        if(this.retired)return;
        if(Number.isSafeInteger(res?.ack)){this.sql.exec("UPDATE observer_outbox SET ack=max(ack,?) WHERE id=1",Math.min(row.seq,res.ack));this.retryDelay=750;}
      }
    }catch{this.retryDelay=Math.min(5000,(this.retryDelay??750)*2);console.warn("Public observation delivery deferred");}
    finally{
      this.publishing=false;
      if(!this.retired){
        const pending=this.sql.exec("SELECT seq,ack FROM observer_outbox WHERE id=1").toArray()[0];
        if(pending&&pending.seq>pending.ack){
          this.queueObservation();
          await this.arm(Date.now()+2000);
        }
      }
    }
  }
  expireIdle(started) {
    const now=Date.now(),row=this.sql.exec("SELECT data FROM snapshot WHERE id=1").toArray()[0];
    const record=row?JSON.parse(row.data):null;
    if(record?.closed==="abandoned")return {expired:true};
    if(record?.closed)return {closed:record.closed};
    const last=idleSince(record,started),deadline=last+idleLimit;
    if(record&&record.lastHumanActivity===undefined){
      record.lastHumanActivity=last;
      this.sql.exec("UPDATE snapshot SET data=? WHERE id=1",JSON.stringify(record));
    }
    if(deadline>now)return {deadline};
    if(record){
      record.closed="abandoned";record.disposeAt=now+31*minute;
      this.sql.exec("UPDATE snapshot SET data=? WHERE id=1",JSON.stringify(record));
    }else this.retired=true;
    return {expired:true};
  }
  async disposeGame() {
    return this.ctx.blockConcurrencyWhile(async () => {
      this.retired = true;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
    });
  }
  arm(at) {
    // Serialize the competing publication, bot, trade and cleanup deadlines.
    const pending=(this.alarmSchedule??Promise.resolve()).catch(()=>{}).then(async()=>{
      const prior=await this.ctx.storage.getAlarm();
      if(!this.retired&&(prior===null||prior>at))await this.ctx.storage.setAlarm(at);
    });
    this.alarmSchedule=pending;
    this.ctx.waitUntil(pending);
    return pending;
  }
  scheduleGame(record,room) {
    if(record.closed){this.arm(record.disposeAt??Date.now()+31*minute);return;}
    const id=decision(record.state);
    const bot=id>=room.members.length||record.replaced?.includes(id);
    // One autonomous action at a time; no wake for a human decision except
    // an outstanding trade timeout. This is independent of viewer traffic.
    const next=Math.min(bot?Math.max(Date.now()+10,record.next||0):Infinity,record.deadline||Infinity);
    if(Number.isFinite(next))this.arm(next);
  }
  async alarm() {
    // Earlier versions scheduled a hard deadline even for active snapshots.
    const row = this.sql.exec("SELECT data FROM snapshot").toArray()[0];
    if(!row||this.retired)return;
    const record=JSON.parse(row.data);
    if(record.closed){
      if((record.disposeAt??0)<=Date.now()){await this.disposeGame();return;}
      this.arm(record.disposeAt);await this.drain();return;
    }
    // Publication also uses this alarm. Do not contact Directory or touch a
    // live human decision merely to retry a spectator publication.
    const id=decision(record.state);
    const bot=id>=record.seen.length||record.replaced?.includes(id);
    const due=Math.min(bot?record.next||0:Infinity,record.deadline||Infinity);
    if(Number.isFinite(due)&&due>Date.now())this.arm(due);
    if(record.roomId&&due<=Date.now()){
      const directory=(this.env.Directory||this.ctx.exports.Directory).getByName("v1");
      const room=await directory.botRoom(record.roomId);
      if(room&&!this.retired&&this.sql.exec("SELECT id FROM snapshot").toArray().length){
        const result=this.#apply(room,null,{},"alarm");
        if(result.closed==="abandoned")await directory.abandon(room.id);
        else if(result.closed)await directory.close(room.id,result.closed);
      }
    }
    await this.drain();
  }
  async play(room, actor, b, op) {
    if (this.retired) return missing;
    if (this.sql.exec("SELECT id FROM snapshot").toArray().length)
      return this.#apply(room, actor, b, op);
    // A delayed first poll must not recreate a deleted match after eviction.
    return this.ctx.blockConcurrencyWhile(async () => {
      const directory = (
        this.env.Directory || this.ctx.exports.Directory
      ).getByName("v1");
      if (!(await directory.current(room.id, actor, room.members[actor].page)))
        return missing;
      return this.#apply(room, actor, b, op);
    });
  }
  #apply(room, actor, b, op) {
    if(room.config.gameType==="prosperity"&&room.config.scenarioId==="field-survey"&&room.config.mapRevision!==2027)return fail(409,"Field Survey map updated; start a new game.");
    const now = Date.now(),
      humans = room.members.length;
    const row = this.sql.exec("SELECT data FROM snapshot").toArray()[0];
    if (!row && room.closed) return missing;
    const record = row
      ? JSON.parse(row.data)
      : {
          schema: activeVersion(room.config),
          state: create(assignSeats(room.config)),
          memory: emptyTurn(),
          seen: room.members.map(() => room.started),
          lastHumanActivity:room.started,
          next: 0,
        };
    if (record.schema !== activeVersion(room.config) || record.state.version !== record.schema) return fail(503, "Update required");
    const { state: s } = record;
    const legacyActivity=record.lastHumanActivity===undefined;
    record.lastHumanActivity=idleSince(record,room.started);
    if(record.closed==="abandoned"||(!record.closed&&now>=record.lastHumanActivity+idleLimit)){
      record.closed="abandoned";record.disposeAt=now+31*minute;
      this.sql.exec("INSERT OR REPLACE INTO snapshot VALUES(1,?)",JSON.stringify(record));
      this.scheduleGame(record,room);
      return {...fail(410,"Game abandoned after inactivity"),closed:"abandoned"};
    }
    // A delayed request carrying an older directory snapshot cannot undo
    // a replacement already observed by this match.
    const replaced = (record.replaced ??= []);
    for (const [i, m] of room.members.entries())
      if (m.left && !replaced.includes(i)) replaced.push(i);
    if (replaced.includes(actor)) return missing;
    // While resident, all six seats share exact heartbeat times. Persist
    // together on commands, departure or at most ten seconds apart on polls.
    const changed=!row||legacyActivity||record.roomId!==room.id||record.replaced.length!==this.lastReplaced;
    record.roomId=room.id;
    this.lastReplaced=record.replaced.length;
    if(this.seen)record.seen=record.seen.map((at,i)=>Math.max(at,this.seen[i]));
    if(actor!==null)record.seen[actor] = now;
    this.seen=record.seen;
    const away = record.seen.flatMap((at, i) =>
      !replaced.includes(i) && now - at > 45000 ? [i] : [],
    );
    const save = () => {
      this.sql.exec(
        "INSERT OR REPLACE INTO snapshot VALUES(1,?)",
        JSON.stringify(record),
      );
      this.lastSaved=now;
    };
    const difficulty = (i) => room.bots[i - humans] ?? room.bots[0] ?? "Medium";
    const names=()=>room.members.map((m,i)=>replaced.includes(i)?botNames[difficulty(i)][i]:m.name).concat(room.bots.map((level,i)=>botNames[level][humans+i]));
    const bots=()=>replaced.concat(room.bots.map((_,i)=>i+humans));
    const publish=()=>this.queueObservation();
    const commit = (command, request = "") => {
      const before=record.state;
      const next = step(record.state, command);
      const entry = next.log.pop();
      record.state = next;
      record.memory = advance(record.memory, command.action);
      // Only a verified, newly committed human command extends the lifetime.
      // Retries, rejected commands, bots, polls and observers never extend it.
      if(request&&command.actor<humans&&!replaced.includes(command.actor))record.lastHumanActivity=now;
      record.next = now + botDelay(next.phase);
      if (command.action.type === "offer") {
        record.deadline = now + 90000;
        record.offerRevision = next.revision;
      }
      if (next.phase !== "trade") record.deadline = 0;
      if (next.phase === "finished"){record.closed = "finished";record.disposeAt=now+31*minute;}
      this.ctx.storage.transactionSync(() => {
        this.sql.exec(
          "INSERT INTO events VALUES(?,?,?)",
          command.id,
          request,
          JSON.stringify(entry),
        );
        save();
        this.observation(record,room,names(),bots(),publicEvents(before,next));
      });
      publish();
      this.scheduleGame(record,room);
    };
    const snapshot = (extra = {}) => ({
      seat: actor,
      revision: record.state.revision,
      view:
        op === "poll" && b.revision === record.state.revision
          ? undefined
          : project(record.state, actor),
      names: room.members
        .map((m, i) =>
          replaced.includes(i) ? botNames[difficulty(i)][i] : m.name,
        )
        .concat(room.bots.map((level, i) => botNames[level][humans + i])),
      departedNames: replaced.map((i) => room.members[i].name),
      away,
      replaced,
      bots: replaced.concat(room.bots.map((_, i) => i + humans)),
      remaining: Math.max(0, (record.deadline || 0) - now),
      expired: record.expired,
      offerRevision: record.state.offer ? record.offerRevision : undefined,
      closed: record.closed,
      ...extra,
    });
    // A pending payment under the old counter rules cannot be converted
    // into a new request. Close that negotiation without transferring cards.
    const obsolete =
      s.offer &&
      Object.values(s.offer.responses).some(
        (reply) => reply.type === "counter" && !reply.request,
      );
    if (
      !record.closed &&
      (obsolete || (record.deadline && record.deadline <= now))
    ) {
      commit({
        version: record.state.version,
        actor: s.active,
        revision: s.revision,
        id: "timeout-" + s.revision,
        action: { type: "cancel" },
      });
      record.expired = record.state.revision;
    }
    if (record.closed && !room.closed) this.scheduleGame(record,room);
    if(changed||!this.lastSaved||now-this.lastSaved>=10000)save();
    if(this.env.SPECTATOR_ENABLED==="1"&&(this.env.SpectatorHub||this.ctx.exports.SpectatorHub)&&(changed||!this.observerKnown&&!this.sql.exec("SELECT id FROM observer_outbox WHERE id=1").toArray().length)){
      this.observation(record,room,names(),bots());publish();
    }
    if (op === "command") {
      this.scheduleGame(record,room);
      const c = b.command;
      if (
        !c ||
        c.version !== record.state.version ||
        !Number.isSafeInteger(c.revision) ||
        c.actor !== actor ||
        typeof c.id !== "string" ||
        !/^[a-zA-Z0-9_-]{1,64}$/.test(c.id) ||
        Object.keys(c).length !== 5 ||
        !c.action ||
        c.action.constructor !== Object
      )
        return invalid;
      const id = actor + ":" + c.id;
      const previous = this.sql
        .exec("SELECT request FROM events WHERE id=?", id)
        .toArray()[0];
      if (previous)
        return previous.request === canonical(c)
          ? snapshot({ duplicate: true })
          : fail(409, "Command ID reused");
      if (record.closed || away.length || c.revision !== record.state.revision)
        return snapshot(fail(409, "Game changed or paused"));
      try {
        commit({ ...c, id }, canonical(c));
      } catch {
        return fail(422, "Action unavailable");
      }
      if (record.closed) this.scheduleGame(record,room);
      return snapshot();
    }
    if (!record.closed && now >= record.next && (!away.length||op==="alarm")) {
      const current = record.state;
      const id = decision(current);
      if (id >= humans || replaced.includes(id)) {
        const action = chooseBot(
          project(current, id),
          id,
          difficulty(id),
          record.memory,
        );
        commit({
          version: record.state.version,
          actor: id,
          revision: current.revision,
          id: "bot-" + current.revision,
          action,
        });
        if (record.closed) this.scheduleGame(record,room);
      }
    }
    // Internal alarm never returns the seat-private view or simulates a
    // heartbeat. A real human is still required for every human choice.
    this.scheduleGame(record,room);
    if(op==="alarm")return {closed:record.closed};
    return snapshot();
  }
}
