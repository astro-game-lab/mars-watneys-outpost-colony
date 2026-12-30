import { chooseBot } from "../src/bot.js";
import { decision, emptyTurn, advance } from "../src/schedule.js";
import { runtime } from "../scripts/runtime.js";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = await mkdtemp(join(tmpdir(), "colony-"));
let mf = await runtime(dir),
  origin = (await mf.ready).origin;
function guest(metrics) {
  let cookie = "";
  const page = crypto.randomUUID(),
    proof = crypto.randomUUID();
  return async (op, data = {}, status = 200, headers = {}) => {
    const started = performance.now();
    const r = await fetch(origin + "/api/v1/" + op, {
      method: "POST",
      headers: {
        origin,
        cookie,
        "Content-Type": "application/json",
        "X-Colony": "1",
        "X-Colony-Page": page,
        "X-Colony-Seat": proof,
        ...headers,
      },
      body: JSON.stringify(data),
    });
    if (r.headers.has("set-cookie")) {
      assert.match(r.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
      cookie = r.headers.get("set-cookie").split(";")[0];
    }
    if (status) assert.equal(r.status, status, op + " got " + r.status);
    const x = await r.json();
    if (metrics) {
      metrics.requests++;
      metrics.maxBody = Math.max(
        metrics.maxBody,
        Buffer.byteLength(JSON.stringify(data)),
      );
      const size = Buffer.byteLength(JSON.stringify(x));
      metrics.maxResponse = Math.max(metrics.maxResponse, size);
      if (op === "poll") {
        metrics.polls++;
        metrics.peakPollMs = Math.max(
          metrics.peakPollMs,
          Math.round(performance.now() - started),
        );
      }
    }
    for (const k of [
      "token",
      "proof",
      "initial",
      "log",
      "deck",
      "secret",
      "random",
      "members",
    ])
      assert.ok(!JSON.stringify(x).includes('"' + k + '":'));
    if (x.view)
      for (const p of x.view.players)
        if (p.id !== x.seat && x.view.phase !== "finished")
          assert.ok(!p.hand && !p.cards);
    return x;
  };
}
try {
  const [a, b, c, d] = Array.from({ length: 4 }, guest);
  const guests = await Promise.all([a, b, c, d].map((f) => f("home")));
  assert.equal(new Set(guests.map((g) => g.name)).size, 4);
  const settings = {
    seats: 3,
    bots: ["Medium"],
    fair: true,
    mode: "fixed",
    private: true,
  };
  const {
    room: { id },
  } = await a("create", settings);
  for (const path of [
    "/.git/config",
    "/server/worker.js",
    "/README.md",
    "/test/live.js",
    "/package.json",
    "/src/fixture.js",
  ])
    assert.equal((await fetch(origin + path)).status, 404);
  await d("home", {}, 403, { origin: "https://elsewhere.invalid" });
  await d("home", { padding: "a".repeat(5000) }, 413);
  await d("poll", { id }, 404);
  assert.equal((await d("home")).public.length, 0);
  await d("join", { id }, 404);
  await a("start", { id }, 409);
  await a("invite", { id, name: guests[1].name });
  await b("reject", { id });
  await b("accept", { id }, 404);
  await a("invite", { id, name: guests[1].name });
  assert.equal((await b("home")).invites.length, 1);
  await b("accept", { id });
  await b("ready", { id, ready: true });
  await a("start", { id });
  const start = await a("poll", { id });
  assert.equal(start.view.phase, "start");
  const command = {
    id: "x",
    actor: 0,
    revision: 0,
    version: 1,
    action: { type: "start" },
  };
  await b("command", { id, command }, 400);
  await d("command", { id, command }, 404);
  await a(
    "command",
    { id, command: { ...command, action: { type: "end" } } },
    422,
  );
  const both = await Promise.all([
    a("command", { id, command }),
    a("command", { id, command }),
  ]);
  assert.equal(both.filter((x) => x.duplicate).length, 1);
  await a(
    "command",
    { id, command: { ...command, action: { type: "roll" } } },
    409,
  );
  const stale = await a(
    "command",
    { id, command: { ...command, id: "new" } },
    409,
  );
  assert.equal(stale.view.revision, 1);
  // Simultaneous profiles share the Directory but keep independent SQLite records.
  const rooms = await Promise.all(
    [3, 4, 5, 6].map(async (seats) => {
      const host = guest();
      await host("home");
      const options = {
        ...settings,
        seats,
        bots: Array(seats - 1).fill("Easy"),
      };
      if (seats === 6) {
        for (const bad of [
          { seats: 7 },
          { seats: "6" },
          { bots: ["Expert"] },
          { assignment: {} },
          { role: "secondary" },
          { primary: 2 },
        ])
          await host("create", { ...options, ...bad }, 400);
      }
      const { room } = await host("create", options);
      await host("start", { id: room.id });
      const body = { id: room.id, command: { ...command, id: "same-id" } };
      const { view } = await host("command", body);
      assert.equal(view.tiles.length, seats > 4 ? 30 : 19);
      assert.equal(view.deckSize, seats > 4 ? 34 : 25);
      assert.equal(new Set(view.config.assignment.colors).size, seats);
      return { host, body, view };
    }),
  );
  await mf.dispose();
  mf = await runtime(dir);
  origin = (await mf.ready).origin;
  for (const { host, body, view } of rooms) {
    const replay = await host("command", body);
    assert.ok(replay.duplicate);
    // Autonomous bot decisions can legitimately progress on the alarm
    // while the runtime restarts. The duplicate cannot repeat the human
    // command; when the revision is unchanged the entire view is identical.
    assert.ok(replay.view.revision>=view.revision);
    if(replay.view.revision===view.revision)assert.deepEqual(replay.view,view);
    await host("depart");
    await host("poll", { id: body.id }, 404);
  }
  console.log(
    "Concurrent 3–6 seat assignments and duplicate commands survived SQLite restart",
  );
  const again = await a("command", { id, command });
  assert.ok(again.duplicate);
  assert.deepEqual(again.view, stale.view);
  const pub = (await c("create", { ...settings, private: false })).room;
  const e = guest();
  await e("home");
  const race = await Promise.all(
    [d, e].map((g) => g("join", { id: pub.id }, 0)),
  );
  assert.equal(race.filter((r) => r.ok).length, 1);
  const chosen = race[0].ok ? d : e;
  await chosen("start", { id: pub.id }, 404);
  await chosen("leave", { id: pub.id });
  await c("leave", { id: pub.id });
  await d("join", { id: pub.id }, 404);
  console.log(
    "Origin, bounds, allowlist, privacy, invitation rejection, races, idempotency and SQLite restart passed",
  );
  await mf.dispose();
  // Advance only wall time, leaving game entropy and rate-limit logic untouched.
  const source = await readFile("server/worker.js", "utf8");
  for (const seconds of [50, 180, 1900, 23 * 3600, 32 * 86400]) {
    mf = await runtime(
      dir,
      0,
      // The 32-day case isolates credential expiry from the new game
      // lifetime rule, which is tested separately with real alarms.
      (seconds>30*86400?source.replace("idleLimit = day","idleLimit = 60 * day"):source).replaceAll("Date.now()", "(Date.now()+" + seconds * 1000 + ")"),
    );
    origin = (await mf.ready).origin;
    if (seconds > 30 * 86400) {
      await a("poll", { id }, 401, {
        cookie: "",
        "X-Colony-Seat": crypto.randomUUID(),
      });
      await a("poll", { id }, 401, {
        cookie: "",
        "X-Colony-Page": crypto.randomUUID(),
      });
      await a("create", settings, 401, { cookie: "" });
    }
    {
      const paused = await a("poll", { id, revision: 1 });
      assert.equal(paused.view, undefined);
      assert.deepEqual(paused.away, [1]);
      const recovered = await b("poll", { id });
      assert.deepEqual(recovered.away, []);
      assert.equal(recovered.view.revision, 1);
      assert.deepEqual(recovered.replaced, []);
      assert.deepEqual(recovered.departedNames, []);
      if (seconds > 30 * 86400) {
        const played = await b(
          "command",
          {
            id,
            command: { ...command, actor: 1, revision: 1, id: "idle-return" },
          },
          200,
          { cookie: "" },
        );
        assert.equal(played.revision, 2);
        await b("depart", {}, 200, { cookie: "" });
        await b("poll", { id }, 401, { cookie: "" });
        await a("depart", {}, 200, { cookie: "" });
      }
    }
    await mf.dispose();
  }
  console.log(
    "Presence pause, same-page heartbeat, revision-only polling and same-page proof after cookie expiry (isolated lifetime fixture) passed",
  );
  // Force collisions only in this isolated name generator. Exercise the
  // database unique constraint and the normal retry and issuer limits.
  const collision = (await readFile("server/spectator-auth.js","utf8"))
    .replace("int(nouns.length)", "0")
    .replace("int(i<32?1000:100000)", "i");
  mf = await runtime(false, 0, source, undefined, false, collision);
  origin = (await mf.ready).origin;
  for (let i = 0; i < 12; i++) {
    const fresh = guest();
    const result = await fresh("home");
    assert.equal(result.name, "Viking" + String(i).padStart(3, "0"));
    await fresh("poll", { id: "missing" }, 401, {
      cookie: "colony=" + result.name,
    });
  }
  await guest()("home", {}, 429);
  await mf.dispose();
  console.log(
    "Nickname collision retries, invalid sessions and issuer limits passed",
  );
  // Test-only Match clock with exact boundaries. Both clients race the same
  // SQLite deadline. Directory leases and human commands are unaffected.
  mf = await runtime(
    false,
    0,
    source
      .replace(
        "const now = Date.now(),\n      humans",
        "const now = room.started + b.elapsed,\n      humans",
      )
      .replace(
        "assignSeats(room.config)",
        "assignSeats(room.config,null,n=>n-1)",
      )
      .replace(
        "step(record.state, command)",
        'step(record.state, command, () => command.action.type === "start" && command.actor === 0 ? 5 : 0)',
      ),
  );
  origin = (await mf.ready).origin;
  {
    const host = guest(),
      other = guest();
    await host("home");
    await other("home");
    const {
      room: { id },
    } = await host("create", {
      ...settings,
      seats: 4,
      bots: ["Medium", "Medium"],
      private: false,
    });
    await other("join", { id });
    await other("ready", { id, ready: true });
    await host("start", { id });
    const act = (actor, revision, elapsed, action) =>
      [host, other][actor]("command", {
        id,
        elapsed,
        command: {
          actor,
          version: 1,
          revision,
          id: crypto.randomUUID(),
          action,
        },
      });
    const race = async (elapsed, revision) => {
      const replies = await Promise.all(
        [host, other].map((client) => client("poll", { id, elapsed })),
      );
      for (const x of replies) assert.equal(x.revision, revision);
    };
    await act(0, 0, 0, { type: "start" });
    await act(1, 1, 0, { type: "start" });
    await race(999, 2);
    await race(1000, 3);
    await race(1999, 3);
    await race(2000, 4);
    await act(0, 4, 2000, { type: "roll" });
    await act(0, 5, 2000, { type: "offer", give: { M: 1 }, want: { F: 1 } });
    await act(1, 6, 2000, { type: "reject" });
    await race(2699, 7);
    await race(2700, 8);
    await race(3399, 8);
    await race(3400, 9);
    console.log(
      "Concurrent polls respected 1000 ms opening and 700 ms trade deadlines",
    );
  }
  await mf.dispose();
  const fast =
    "let clock;\n" +
    source.replaceAll("Date.now()", "(clock=(clock??Date.now())+550)");
  // Hold only the test worker's dice fixed. Server-issued sessions and
  // independent HTTP clients exercise the real match and command store.
  mf = await runtime(
    false,
    0,
    // Pin the original pairs only for the scripted starting-hand exchange.
    fast
      .replace(
        "assignSeats(room.config)",
        "assignSeats(room.config, null, n => n - 1)",
      )
      .replace(
        "step(record.state, command)",
        'step(record.state, command, () => command.action.type === "start" && command.actor === 0 ? 5 : 0)',
      ),
  );
  origin = (await mf.ready).origin;
  {
    const clients = Array.from({ length: 4 }, guest);
    for (const c of clients) await c("home");
    const {
      room: { id },
    } = await clients[0]("create", {
      ...settings,
      seats: 4,
      bots: [],
      private: false,
    });
    for (const c of clients.slice(1)) {
      await c("join", { id });
      await c("ready", { id, ready: true });
    }
    await clients[0]("start", { id });
    let revision = 0;
    const issue = (actor, action) => ({
      id,
      command: { actor, action, version: 1, id: crypto.randomUUID(), revision },
    });
    const act = async (actor, action) => {
      const reply = await clients[actor]("command", issue(actor, action));
      assert.equal(reply.revision, ++revision);
      return reply;
    };
    for (let i = 0; i < 4; i++) await act(i, { type: "start" });
    const before = await act(0, { type: "roll" });
    const none = await act(0, {
      type: "offer",
      give: { M: 1 },
      want: { W: 2 },
    });
    assert.equal(none.remaining, 0);
    assert.equal(none.view.offer, null);
    assert.equal(none.view.phase, "action");
    assert.equal(none.view.lastTrade, null);
    assert.deepEqual(none.view.players, before.view.players);
    const began = await act(0, {
      type: "offer",
      give: { F: 1 },
      want: { M: 1 },
    });
    assert.deepEqual(began.view.offer.responses, { 1: { type: "reject" } });
    const excluded = await clients[1]("poll", { id });
    assert.deepEqual(excluded.view.actions, []);
    await clients[1]("command", issue(1, { type: "reject" }), 422);
    const stale = issue(3, { type: "reject" });
    const accepted = await act(2, { type: "accept" });
    assert.equal(accepted.view.phase, "trade");
    assert.equal(accepted.view.lastTrade, null);
    await clients[3]("command", stale, 409);
    const last = issue(3, { type: "reject" });
    const settled = await clients[3]("command", last);
    assert.equal(settled.view.lastTrade.partner, 2);
    assert.equal(settled.view.phase, "action");
    assert.equal(settled.remaining, 0);
    assert.ok((await clients[3]("command", last)).duplicate);
    const after = await clients[0]("poll", { id });
    assert.equal(
      after.view.players[0].hand.M,
      before.view.players[0].hand.M + 1,
    );
    assert.equal(
      after.view.players[0].hand.F,
      before.view.players[0].hand.F - 1,
    );
    for (const c of clients) await c("depart");
    console.log(
      "Four clients: immediate close, hidden hands, deferred settlement, stale and duplicate replies passed",
    );
  }
  {
    const seats = [guest(), guest(), guest()];
    for (const client of seats) await client("home");
    const {
      room: { id: game },
    } = await seats[0]("create", { ...settings, bots: [], private: false });
    const room = { id: game };
    for (const client of seats.slice(1)) {
      await client("join", room);
      await client("ready", { ...room, ready: true });
    }
    await seats[0]("start", room);
    let revision = 0;
    const issue = (actor, action) => ({
      ...room,
      command: { version: 1, id: crypto.randomUUID(), actor, revision, action },
    });
    const submit = (c, status = 200) =>
      seats[c.command.actor]("command", c, status);
    async function act(actor, action) {
      const reply = await submit(issue(actor, action));
      assert.equal(reply.revision, ++revision);
      return reply;
    }
    for (const id of [0, 1, 2]) await act(id, { type: "start" });
    await act(0, { type: "roll" });
    const offer = { type: "offer", give: { M: 1 }, want: { F: 1 } };
    const counter = { type: "counter", request: { W: 1 } };
    await act(0, offer);
    await submit(issue(1, { ...counter, pay: { O: 1 } }), 422);
    await submit(issue(1, { type: "counter", pay: { F: 2 } }), 422);
    await act(1, counter);
    const spectator = await seats[2]("poll", room);
    assert.deepEqual(spectator.view.offer.responses[1], { type: "counter" });
    await submit(issue(0, { type: "settle", partner: 1 }), 422);
    await act(0, { type: "cancel" });
    await act(0, offer);
    const replies = [issue(1, counter), issue(2, { type: "accept" })];
    const race = await Promise.all(replies.map((c) => submit(c, 0)));
    const stale = race.findIndex((x) => x.status === 409);
    assert.ok(stale >= 0);
    assert.equal(race[1 - stale].revision, ++revision);
    const last = {
      ...replies[stale],
      command: { ...replies[stale].command, revision },
    };
    const final = await submit(last);
    assert.equal(final.revision, ++revision);
    assert.equal(final.view.offer, null);
    assert.deepEqual(final.view.lastTrade, {
      actor: 0,
      partner: 2,
      give: { M: 1 },
      receive: { F: 1 },
      revision,
    });
    const duplicate = await submit(last);
    assert.ok(duplicate.duplicate);
    assert.equal(duplicate.revision, revision);
    await act(0, { ...offer, give: { W: 1 } });
    await submit(issue(1, { type: "counter", request: { F: 1 } }), 422);
    await act(1, { type: "counter", request: { O: 1 } });
    await submit(issue(2, { type: "reject" }), 422);
    await submit(issue(0, { type: "settle", partner: 1 }), 422);
    await act(0, { type: "cancel" });
    // Both seats still have Oxygen after the first exchange.
    const timed = { type: "offer", give: { W: 1 }, want: { O: 1 } };
    await act(0, timed);
    await act(1, { type: "accept" });
    const late = issue(2, { type: "counter", request: { M: 1 } });
    let snapshot;
    for (let i = 0; i < 180; i++) {
      snapshot = await seats[i % 3]("poll", room);
      if (snapshot.expired) break;
    }
    assert.equal(snapshot.expired, revision + 1);
    assert.deepEqual(snapshot.view.lastTrade, final.view.lastTrade);
    await submit(late, 409);
    revision = snapshot.revision;
    const pending = await act(0, timed);
    await seats[0]("depart");
    await seats[0]("depart");
    await seats[0]("poll", room, 404);
    await submit(issue(0, { type: "cancel" }), 404);
    const taken = await seats[1]("poll", room);
    assert.deepEqual(taken.replaced, [0]);
    assert.deepEqual(taken.bots, [0]);
    assert.equal(taken.revision, pending.revision);
    assert.deepEqual(taken.view.buildings, pending.view.buildings);
    assert.deepEqual(
      taken.view.players[0].points,
      pending.view.players[0].points,
    );
    assert.equal(
      taken.view.players[0].resources,
      pending.view.players[0].resources,
    );
    assert.deepEqual(taken.view.offer.give, pending.view.offer.give);
    await act(1, { type: "reject" });
    const rejected = await act(2, { type: "reject" });
    assert.deepEqual(rejected.view.lastTrade, final.view.lastTrade);
    for (let step = 0; step < 35; step++) {
      snapshot = await seats[1]("poll", room);
      if (snapshot.view.active !== 0) break;
      if (snapshot.view.phase === "trade") {
        for (const i of [1, 2]) {
          const v = await seats[i]("poll", room);
          if (v.view.actions.some((a) => a.type === "reject")) {
            revision = v.revision;
            await act(i, { type: "reject" });
          }
        }
      }
    }
    assert.equal(snapshot.view.active, 1);
    revision = snapshot.revision;
    await act(1, { type: "roll" });
    console.log(
      "Departed offer owner kept the original offer, followed legal bot turns and passed to a human",
    );
    console.log(
      "Trade priority, private requests, stale races, retry, funding and expiry passed",
    );
  }
  await mf.dispose();
  mf = await runtime(false, 0, fast);
  origin = (await mf.ready).origin;
  async function complete(seats, human) {
    const metrics = {
      requests: 0,
      polls: 0,
      maxBody: 0,
      maxResponse: 0,
      peakPollMs: 0,
    };
    const clients = Array.from({ length: human }, () => guest(metrics));
    for (const g of clients) await g("home");
    const host = clients[0];
    const {
      room: { id },
    } = await host("create", {
      ...settings,
      private: false,
      seats,
      bots: ["Easy", "Hard", "Medium", "Easy", "Medium"].slice(
        0,
        seats - human,
      ),
      fair: seats === human,
      mode: seats % 2 === 0 ? "variable" : "fixed",
    });
    for (const g of clients.slice(1)) {
      await g("join", { id });
      await g("ready", { id, ready: true });
    }
    await host("start", { id });
    let sawSecondary = false;
    let x = await host("poll", { id }),
      memory = emptyTurn(),
      concurrent = 0,
      expired = false;
    const cmd = (actor, action) =>
      clients[actor](
        "command",
        {
          id,
          command: {
            actor,
            action,
            id: crypto.randomUUID(),
            version: 1,
            revision: x.view.revision,
          },
        },
        0,
      );
    for (let n = 0; n < 3000 && !x.closed; n++) {
      if (n % 12 === 0) for (const g of clients) x = await g("poll", { id });
      if (x.closed) break;
      assert.deepEqual(x.away, []);
      const actor = decision(x.view);
      if (actor >= human || x.seat !== actor) {
        x = await (clients[actor] || host)("poll", { id });
        continue;
      }
      const v = x.view;
      if (v.role === "secondary") {
        assert.equal(v.active, (v.primary + 3) % seats);
        assert.equal(v.lastRoll.actor, v.primary);
        assert.ok(!v.actions.some((a) => ["roll", "offer"].includes(a.type)));
        if (!sawSecondary && v.phase === "action" && v.active === actor) {
          for (const action of [
            { type: "roll" },
            { type: "offer", give: { P: 1 }, want: { M: 1 } },
          ]) {
            const denied = await cmd(actor, action);
            assert.equal(denied.status, 422);
          }
          sawSecondary = true;
        }
      }
      if (
        !expired &&
        human === 3 &&
        seats === 3 &&
        v.actions.some((a) => a.type === "offer")
      ) {
        const hand = v.players[actor].hand;
        const give = Object.keys(hand).find((k) => hand[k] > 0);
        x = await cmd(actor, {
          type: "offer",
          give: { [give]: 1 },
          want: { [give === "P" ? "M" : "P"]: 1 },
        });
        if (!x.view.offer) continue;
        assert.ok(x.remaining > 0 && x.remaining <= 90000);
        for (let i = 0; i < 180 && x.remaining; i++)
          x = await clients[i % human]("poll", { id });
        assert.equal(x.expired, v.revision + 2);
        assert.equal(x.view.phase, "action");
        assert.deepEqual(
          (await clients[actor]("poll", { id })).view.players[actor].hand,
          hand,
        );
        expired = true;
        continue;
      }
      if (v.phase === "trade" || v.phase === "discard") {
        const pending = clients.flatMap((_, i) =>
          (
            v.phase === "trade"
              ? i !== v.active && !v.offer.responses[i]
              : v.owed[i]
          )
            ? [i]
            : [],
        );
        if (pending.length >= 2) {
          const views = await Promise.all(
            pending.map((i) => clients[i]("poll", { id })),
          );
          if (views.some((y) => y.view.revision !== v.revision)) {
            x = views.at(-1);
            continue;
          }
          const out = await Promise.all(
            views.map((y) =>
              cmd(y.seat, chooseBot(y.view, y.seat, "Medium", memory)),
            ),
          );
          assert.equal(
            out.filter((y) => y.status === 409).length,
            out.length - 1,
          );
          x = out.find((y) => !y.status);
          concurrent++;
          continue;
        }
      }
      const action = chooseBot(v, actor, "Hard", memory);
      x = await cmd(actor, action);
      assert.equal(x.error, undefined);
      memory = advance(memory, action);
    }
    if (human === 3 && seats === 3) assert.ok(expired);
    if (seats > 4 && human === seats) assert.ok(sawSecondary);
    assert.equal(x.closed, "finished");
    for (const g of clients)
      assert.equal((await g("poll", { id })).view.winner, x.view.winner);
    console.log({
      seats,
      human,
      steps: x.view.revision,
      concurrent,
      ...metrics,
    });
  }
  for (const n of [3, 4, 5, 6])
    for (const humans of [n, n === 6 ? 3 : 2, 1]) await complete(n, humans);
} finally {
  await mf.dispose();
  await rm(dir, { recursive: true, force: true });
}
