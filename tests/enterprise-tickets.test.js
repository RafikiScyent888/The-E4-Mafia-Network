/* Level 5's tickets (js/tickets/enterprise.js), each on several enterprises (a seed builds Rafiki's HQ as the ten work orders left it, and
   one of each variant): the fault shows in what a student would run, the board is one right answer and five near misses with their
   reasons, the real fix at the source fixes it and only the student's own look proves it, the tempting wrong fixes don't (a fix that
   works but isn't as the records have it, or isn't saved, isn't the fix, and Mason says so), the ladder climbs as the program's rule says,
   a saved ticket replays exactly, the records on the card carry what a technician is given and each login works, and nothing a student
   reads gives the answer away. The enterprise takes about ten seconds to build from the work orders, so a campus number's is kept for the
   run: a test holds a copy identical to one built fresh. */
import test from "node:test";
import assert from "node:assert/strict";
import { ENTERPRISE_TICKETS, enterpriseRecords, settled, entAddr } from "../js/tickets/enterprise.js";
import * as E from "../js/tickets/engine.js";
import { exec } from "../js/net/cmd.js";
import { rng, hash } from "../js/net/util.js";

const N = Number(process.env.SEEDS || 3);
const seeds = Array.from({ length: N }, (_, i) => 6100 + i * 7919);
/* the seeds, with more added until every variant of the ticket is among them */
const seedsOf = (def, n) => { const base = seeds.slice(0, n || seeds.length); if (!def.kinds) return base; const kind = (s) => rng(hash(def.id + ":" + s)).pick(def.kinds), have = new Set(base.map(kind)), extra = [];
  for (let s = 6101; have.size < def.kinds.length && s < 6101 + 7919 * 40; s += 7919) if (!have.has(kind(s))) { have.add(kind(s)); extra.push(s); }
  return base.concat(extra); };
const on = (dev) => (line) => ({ t: "cmd", dev: dev, line: line });
const out = (T, acts) => acts.map((a) => (E.act(T, a) || {}).out || "").join("");
/* SSH from the service desk PC to a switch or router, logged in and enabled */
const ssh = (T, ip) => { const p = T.v.plan, f = on("sd1"); return [f("ssh " + p.user + "@" + ip), f(p.userPw), f("enable"), f(p.secret)]; };
const onGear = (T, id, lines, save) => { const f = on("sd1"); return ssh(T, entAddr(T.v.plan, id)).concat([f("configure terminal")], lines.map(f), [f("end")], save ? [f("copy running-config startup-config"), f("")] : [], [f("exit")]); };
/* SSH from the service desk PC to the file server, then a line there; and out again */
const toSrv = (T) => { const S = T.v.plan.srv, f = on("sd1"); return [f("ssh " + S.user + "@" + S.fsrv.ip), f(S.pw)]; };
const srv = (T, lines) => { const f = on("sd1"); return toSrv(T).concat(lines.map(f), [f("exit")]); };

const EN01 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-01");
const fix01 = (T, save) => onGear(T, T.v.dev, T.v.kind === "host" ? ["no logging host " + T.v.old, "logging host " + T.v.fs] : ["logging trap informational"], save !== false);
const look01 = (T) => srv(T, ["grep " + T.v.src + " /var/log/syslog"]);

test("the enterprise kept for a campus number is identical to one built fresh: the network, the simulation's counts, and what it answers", () => {
  const s = seeds[0], A = settled(s), B = settled(s, true);
  assert.equal(JSON.stringify(A.sim.net), JSON.stringify(B.sim.net), "the network");
  assert.equal(A.sim.n, B.sim.n); assert.equal(A.sim.ver, B.sim.ver); assert.deepEqual(A.sim.turns || {}, B.sim.turns || {}); assert.deepEqual(A.sim.arp, B.sim.arp);
  assert.deepEqual(A.plan, B.plan, "the records");
  for (const [dev, line] of [["sd1", "ipconfig /all"], ["sd1", "ping -n 2 8.8.8.8"], ["fin", "tracert -d 8.8.8.8"], ["bpc1", "ping -n 2 " + A.plan.srv.fsrv.ip]]) assert.equal(exec(A.sim, dev, line).out.replace(/time[<=]\d+ms/g, ""), exec(B.sim, dev, line).out.replace(/time[<=]\d+ms/g, ""), dev + " " + line);
  assert.equal(JSON.stringify(A.sim.net), JSON.stringify(B.sim.net), "and both changed alike by the same commands");
  const C = settled(s); assert.notEqual(C.sim, A.sim, "each ticket gets its own copy"); assert.notEqual(JSON.stringify(C.sim.net), JSON.stringify(A.sim.net), "so one ticket's commands never reach the next one's network");
});

test("Rafiki's records on an enterprise card carry the switches' and routers' addresses as the enterprise reaches them, the firewall, time and logs; each login works", () => {
  const T = E.open(EN01, seeds[0]), p = T.v.plan, rows = enterpriseRecords(T.v, T.sim), all = rows.map((r) => r[0] + ": " + r[1]).join("\n");
  for (const x of [p.secret, p.console, p.user, p.userPw, p.srv.fsrv.ip, p.srv.pw, p.fw.ins.ip, p.fw.out.edgeIp].concat(["core1", "core2", "dist1", "dist2", "acc1", "acc2", "acc3", "acc4", "anxc", "anxa"].map((k) => entAddr(p, k)))) assert.ok(all.indexOf(x) >= 0, "the records give " + x);
  assert.ok(rows.some((r) => r[0] === "Time and logs" && r[1].indexOf("logging host " + p.srv.fsrv.ip) >= 0 && /informational/.test(r[1])), "time and logs: the file server, at the default level");
  /* the firewall has a row of its own (its addresses alone prove nothing: the edge router's row and others carry them too) */
  assert.ok(rows.some((r) => r[0] === "The firewall" && r[1].indexOf(p.fw.ins.ip) >= 0), "the firewall's own row, with its inside address");
  assert.ok(!/undefined|null|NaN/.test(all), "nothing on the card reads undefined");
  const f = on("sd1");
  for (const k of ["core1", "core2", "dist1", "dist2", "acc1", "acc2", "acc3", "acc4", "anxc", "anxa"]) {   /* every switch at the address the records give it (core switch 2 at its end of its link to core switch 1: its link to the edge router was retired with the firewall) */ assert.match(out(T, ssh(T, entAddr(p, k)).concat([f("show running-config")])), new RegExp("hostname " + (k === "anxa" ? p.annex.acc.host : k === "anxc" ? p.annex.core.host : p.sw[k].host)), "SSH to " + k); E.act(T, f("exit")); }
  assert.match(out(T, ssh(T, p.fw.out.edgeIp).concat([f("show running-config")])), new RegExp("hostname " + p.edge.host), "SSH to the edge router at its end of the firewall's link"); E.act(T, f("exit"));
  assert.match(out(T, [f("ssh " + p.user + "@" + p.fw.ins.ip), f(p.userPw), f("enable"), f(p.secret), f("show running-config")]), new RegExp("hostname " + p.fw.host), "SSH to the firewall"); E.act(T, f("exit"));
  assert.match(out(T, toSrv(T).concat([f("hostname")])), new RegExp(p.srv.fsrv.host), "SSH to the file server");
});

/* Mason's rung 2 is the principle that decides it, stated generally: it never shares four words running with any option on the board, so it
   can't point at one cause (the board's own wording is what a student would match) */
const runs4 = (x) => { const w = x.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean), r = new Set(); for (let i = 0; i + 4 <= w.length; i++) r.add(w.slice(i, i + 4).join(" ")); return r; };
for (const D of ENTERPRISE_TICKETS) test(D.id + ": rung 2 shares no four words running with any option on its board", () => {
  for (const s of seedsOf(D, 1)) {
    const T = E.open(D, s), r2 = runs4(D.rung2(T.v, T.sim));
    for (const o of D.options(T.v, T.sim)) { const hit = [...runs4(o.text)].filter((x) => r2.has(x)); assert.deepEqual(hit, [], D.id + " " + s + ": rung 2 shares \"" + hit[0] + "\" with the option: " + o.text); }
  }
});

test("EN-01: the fault shows: nothing new from the switch in the file server's log, the other devices' lines still arriving, and show logging on the switch says why", () => {
  for (const s of seedsOf(EN01)) {
    const T = E.open(EN01, s), v = T.v, f = on("sd1");
    assert.equal(T.seed, s, s + " opens on the enterprise asked for, its fault showing there (" + v.kind + ")"); assert.equal(v.kind, rng(hash("EN-01:" + s)).pick(EN01.kinds), s + " the variant the seed picks");
    assert.ok(EN01.exhibits(T.sim, v), s + " exhibits");
    const g = out(T, look01(T)); const mine = g.split("\n").filter((l) => l.split(" ")[3] === v.src);
    assert.deepEqual(mine, v.seen, s + " grep for the switch's address: only what was there when the ticket opened (" + v.kind + ")");
    /* another switch changed now: its line arrives */
    const other = ["dist1", "acc1", "core2"].find((k) => k !== v.dev);
    const n0 = T.sim.d.fsrv.lx.syslog.length; out(T, onGear(T, other, []));
    assert.ok(T.sim.d.fsrv.lx.syslog.length > n0, s + " another switch's change arrives at the file server");
    const sl = out(T, ssh(T, v.addr).concat([f("show logging")])); E.act(T, f("exit"));
    if (v.kind === "host") { assert.match(sl, new RegExp("Logging to " + v.old.replace(/\./g, "\\.")), s + " show logging: the old log server"); assert.doesNotMatch(sl, new RegExp("Logging to " + v.fs.replace(/\./g, "\\.") + " "), s + " and not the file server"); assert.match(sl, /Trap logging: level informational/); }
    else { assert.match(sl, /Trap logging: level warnings/, s + " show logging: warnings"); assert.match(sl, new RegExp("Logging to " + v.fs.replace(/\./g, "\\."))); }
    /* a change on the switch itself, before the fix: nothing arrives */
    const n1 = T.sim.d.fsrv.lx.syslog.length; out(T, onGear(T, v.dev, []));
    assert.equal(T.sim.d.fsrv.lx.syslog.filter((l) => l.split(" ")[3] === v.src).length, v.seen.length, s + " the switch's own change never arrives");
    assert.ok(T.sim.d.fsrv.lx.syslog.length >= n1);
    out(T, srv(T, ["tail -n 20 /var/log/syslog"]));
    const ev = T.evidence.map((e) => e.id); for (const id of ["srv", "others", "show"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-01: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN01)) {
    const T = E.open(EN01, s), o = EN01.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind), "the wrong options never carry the right one's kind");
  }
});

test("EN-01: the logging put back as the records have it, saved, fixes it; a new line from the switch, seen on the file server, proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN01)) {
    const T = E.open(EN01, s), v = T.v;
    out(T, look01(T)); assert.equal(T.proven, false, s + " a look before the fix proves nothing");
    out(T, fix01(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false, s + " not proven until the student looks");
    out(T, srv(T, ["grep " + (["dist1", "acc1", "core2"].find((k) => k !== v.dev) === "dist1" ? T.v.plan.sw.dist1.ip : T.v.plan.sw.acc1.ip) + " /var/log/syslog"])); assert.equal(T.proven, false, s + " another switch's lines prove nothing");
    out(T, look01(T)); assert.equal(T.proven, true, s + " the switch's new line, seen on the file server");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN01.summary(v).cause.length > 60 && EN01.summary(v).fix.length > 40);
  }
  /* the other ways that are right: no logging trap (informational is the default), notifications; and tail rather than grep */
  for (const s of seedsOf(EN01)) {
    const T = E.open(EN01, s), v = T.v; if (v.kind !== "trap") continue;
    out(T, onGear(T, v.dev, ["no logging trap"], true)); assert.equal(T.fixed, true, s + " no logging trap");
    out(T, srv(T, ["tail -n 30 /var/log/syslog"])); assert.equal(T.proven, true, s + " tail shows the new line");
    const U = E.open(EN01, s); out(U, onGear(U, v.dev, ["logging trap notifications"], true)); assert.equal(U.fixed, true, s + " notifications are enough");
  }
});

test("EN-01: once it's fixed, only the switch's own new line proves it: another access switch's lines, or a line of its own from before Friday, prove nothing", () => {
  for (const s of seedsOf(EN01)) {
    const T = E.open(EN01, s), v = T.v;
    out(T, fix01(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")");
    /* another access switch logs from its records address, so grep finds its lines (a distribution or core switch's carry another address) */
    const acc = ["acc1", "acc2", "acc3", "acc4"].find((k) => k !== v.dev), aip = entAddr(v.plan, acc);
    const g = out(T, srv(T, ["grep " + aip + " /var/log/syslog"])); assert.ok(g.split("\n").some((l) => l.split(" ")[3] === aip), s + " grep shows another access switch's lines");
    assert.equal(T.proven, false, s + " another access switch's lines prove nothing");
    /* the switch's own line from before Friday, found by its time: it was there when the ticket opened */
    const stamp = v.seen[0].slice(0, 15), o = out(T, srv(T, ["grep \"" + stamp + "\" /var/log/syslog"])), shown = o.split("\n").filter((l) => l.split(" ")[3] === v.src);
    assert.ok(shown.length > 0 && shown.every((l) => v.seen.indexOf(l) >= 0), s + " grep by its time shows only the switch's old line");
    assert.equal(T.proven, false, s + " a line from before Friday proves nothing");
    out(T, look01(T)); assert.equal(T.proven, true, s + " the new line proves it");
  }
});

test("EN-01: the tempting wrong fixes don't: rsyslog restarted, the switch reloaded, the trap too strict; the fix unsaved, or the old host kept beside the file server, works today and isn't the fix", () => {
  for (const s of seedsOf(EN01)) {
    const T = E.open(EN01, s), v = T.v, f = on("sd1");
    out(T, srv(T, ["sudo systemctl restart rsyslog", T.v.plan.srv.pw])); assert.equal(T.fixed, false, s + " rsyslog restarted");
    out(T, ssh(T, v.addr).concat([f("reload"), f("")])); assert.equal(T.fixed, false, s + " the switch reloaded from what it saved");
    assert.ok(EN01.exhibits(T.sim, v), s + " still showing");
    if (v.kind === "trap") { out(T, onGear(T, v.dev, ["logging trap errors"], true)); assert.equal(T.fixed, false, s + " a trap still too strict"); out(T, look01(T)); assert.equal(T.proven, false); }
    /* unsaved: it works, and Mason says why it isn't the fix */
    const U = E.open(EN01, s); out(U, fix01(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, look01(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    if (v.kind === "host") {   /* the file server added, the old host kept */
      const W = E.open(EN01, s); out(W, onGear(W, v.dev, ["logging host " + v.fs], true)); assert.equal(W.fixed, false, s + " the old host kept"); out(W, look01(W)); assert.equal(W.proven, false); assert.match(W.partial || "", /old log server's address as well/, s + " Mason: one log host");
    }
  }
});

test("EN-01: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN01, seeds[1 % seeds.length]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  assert.equal(E.guess(T, wrongs[3]).ruledOut, true, "a red pick stays red");
  E.resetBoard(T); assert.equal(E.live(T).length, 6); assert.equal(T.wrong, 4, "reset keeps the count");
  assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
  for (let k = 0; k < 3; k++) { E.resetBoard(T); const w = E.live(T).find((o) => !o.right).id; assert.equal(E.guess(T, w).rung, 3); assert.equal(E.live(T).length, 2); }
});

test("EN-01: a saved ticket replays exactly, both SSH sessions included", () => {
  for (const s of seedsOf(EN01, 1)) {
    const T = E.open(EN01, s), v = T.v;
    for (const a of look01(T).concat(fix01(T), look01(T))) E.act(T, a);
    const R = E.restore(EN01, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
    assert.equal(exec(R.sim, "fin", "ping -n 3 8.8.8.8").out.replace(/time[<=]\d+ms/g, ""), exec(T.sim, "fin", "ping -n 3 8.8.8.8").out.replace(/time[<=]\d+ms/g, ""));
  }
});

test("EN-01: the brief and every hint never name the right answer, a password, the old log server's address or the fix's command", () => {
  for (const s of seedsOf(EN01)) {
    const T = E.open(EN01, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN01.rung1(T.v, T.sim), EN01.rung2(T.v, T.sim), ...EN01.fixHints(T.v, T.sim), EN01.brief(T.v, T.sim).quote, EN01.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password: " + x);
      assert.ok(x.indexOf(T.v.old) < 0 && x.indexOf(T.v.src) < 0, "names an address: " + x);
      for (const cmd of ["logging host", "logging trap", "no logging", "warnings", "copy running-config"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});
