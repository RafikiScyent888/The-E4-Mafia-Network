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

const EN02 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-02");
const CONF = "/etc/chrony/chrony.conf";
const show02 = (T, lines) => { const f = on("sd1"); return ssh(T, T.v.addr).concat(lines.map(f), [f("exit")]); };
/* the fix at its source: the switch's time server, saved; or chrony's file given the Annex's management network, and chrony restarted */
const chronyEdit = (T, text, restart) => { const S = T.v.plan.srv, f = (l, t) => ({ t: "cmd", dev: "sd1", line: l, text: t }); return [f("ssh " + S.user + "@" + S.fsrv.ip), f(S.pw), f("sudo nano " + CONF), f(S.pw), f("^O", text), f("^X")].concat(restart === false ? [] : [f("sudo systemctl restart chrony")], [f("exit")]); };   /* in nano over SSH from the service desk PC, as a student does */
const fix02 = (T, save) => T.v.kind === "server" ? onGear(T, T.v.dev, ["no ntp server " + T.v.typo, "ntp server " + T.v.fs], save !== false)
  : chronyEdit(T, T.sim.d.fsrv.lx.files[CONF].text.replace(/(allow \S+\n)(?![\s\S]*allow )/, "$1allow " + T.v.src.split(".").slice(0, 3).join(".") + ".0/24\n"));
const look02 = (T) => show02(T, ["show ntp status"]);

test("EN-02: the fault shows: the switch's clock at 1 March 1993, unsynchronized, asking an address that never answers; every other switch synchronized", () => {
  for (const s of seedsOf(EN02)) {
    const T = E.open(EN02, s), v = T.v;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for, its fault showing there (" + v.kind + ")"); assert.equal(v.kind, rng(hash("EN-02:" + s)).pick(EN02.kinds), s + " the variant the seed picks");
    assert.ok(EN02.exhibits(T.sim, v), s + " exhibits (" + v.kind + ")");
    const o = out(T, show02(T, ["show clock", "show ntp status", "show ntp associations"]));
    assert.match(o, /^\*\d\d:\d\d:\d\d\.\d+ UTC Mon Mar 1 1993$/m, s + " show clock: 1993, marked *"); assert.match(o, /Clock is unsynchronized, stratum 16/);
    assert.match(o, new RegExp("~ " + (v.kind === "server" ? v.typo : v.fs).replace(/\./g, "\\.") + "\\s+\\.INIT\\."), s + " show ntp associations: the address it asks, never answered");
    const other = v.dev === "dist1" ? "dist2" : "dist1";
    assert.match(out(T, ssh(T, entAddr(v.plan, other)).concat([on("sd1")("show ntp status"), on("sd1")("exit")])), /Clock is synchronized, stratum \d+, reference is /, s + " another switch is synchronized");
    if (v.kind === "server") assert.match(out(T, show02(T, ["ping " + v.fs])), /!!!!!|Success rate is [1-9]/, s + " the switch reaches the file server");
    const c = out(T, srv(T, ["cat " + CONF]));
    if (v.kind === "allow") { assert.ok(v.allow.every((n) => c.indexOf("allow " + n) >= 0) && c.indexOf(v.src.split(".").slice(0, 3).join(".") + ".0/24") < 0, s + " chrony's file: an allow per network, the Annex's management network left out"); }
    else assert.match(c, /^allow \S+\/16$/m, s + " chrony's file: the campus's block");
    const ev = T.evidence.map((e) => e.id); for (const id of ["clock", "status", "assoc", "others", "chrony"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-02: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN02)) {
    const T = E.open(EN02, s), o = EN02.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind), "the wrong options never carry the right one's kind");
  }
});

test("EN-02: put right at the source (the switch's time server saved, or chrony's file and a restart) fixes it; show ntp status on the switch proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN02)) {
    const T = E.open(EN02, s), v = T.v;
    out(T, look02(T)); assert.equal(T.proven, false, s + " a look before the fix proves nothing");
    out(T, fix02(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false, s + " not proven until the student looks");
    const other = v.dev === "dist1" ? "dist2" : "dist1";
    out(T, ssh(T, entAddr(v.plan, other)).concat([on("sd1")("show ntp status"), on("sd1")("exit")])); assert.equal(T.proven, false, s + " another switch synchronized proves nothing");
    out(T, show02(T, ["show clock"])); assert.equal(T.proven, true, s + " the switch's clock in 2026, no star");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN02.summary(v).cause.length > 60 && EN02.summary(v).fix.length > 40);
  }
  /* other right ways: the campus's block put back in chrony's file */
  for (const s of seedsOf(EN02)) {
    const T = E.open(EN02, s), v = T.v; if (v.kind !== "allow") continue;
    const b16 = v.fs.split(".").slice(0, 2).join(".") + ".0.0/16";
    out(T, chronyEdit(T, T.sim.d.fsrv.lx.files[CONF].text.replace(/^allow .*$/gm, "").replace(/\n{3,}/g, "\n\n") + "\nallow " + b16 + "\n")); assert.equal(T.fixed, true, s + " the campus's block back");
    out(T, look02(T)); assert.equal(T.proven, true, s + " show ntp status proves it");
  }
});

test("EN-02: the tempting wrong fixes don't: chrony restarted alone, the file edited and not restarted, the switch reloaded; the fix unsaved, the wrong server kept beside the right one, or chrony opened to anyone, works today and isn't the fix", () => {
  for (const s of seedsOf(EN02)) {
    const T = E.open(EN02, s), v = T.v;
    out(T, srv(T, ["sudo systemctl restart chrony", v.plan.srv.pw])); assert.equal(T.fixed, false, s + " chrony restarted alone");
    out(T, show02(T, ["reload", ""])); assert.equal(T.fixed, false, s + " the switch reloaded"); assert.ok(EN02.exhibits(T.sim, v), s + " still showing");
    if (v.kind === "allow") {
      const U = E.open(EN02, s); out(U, chronyEdit(U, U.sim.d.fsrv.lx.files[CONF].text + "\nallow " + v.src.split(".").slice(0, 3).join(".") + ".0/24\n", false)); assert.equal(U.fixed, false, s + " the file edited, chrony not restarted"); out(U, look02(U)); assert.equal(U.proven, false);
      const W = E.open(EN02, s); out(W, chronyEdit(W, W.sim.d.fsrv.lx.files[CONF].text + "\nallow\n")); assert.equal(W.fixed, false, s + " allow with no address"); out(W, look02(W)); assert.equal(W.proven, false); assert.match(W.partial || "", /answers anyone who asks/, s + " Mason: too wide");
      const X = E.open(EN02, s); out(X, chronyEdit(X, X.sim.d.fsrv.lx.files[CONF].text + "\nallow 10.0.0.0/8\n")); assert.equal(X.fixed, false, s + " a /8"); assert.match((out(X, look02(X)), X.partial) || "", /answers anyone who asks/);
      /* put right and restarted, then the file saved again without the line and not restarted: running right, the file wrong */
      const Y = E.open(EN02, s); out(Y, fix02(Y)); assert.equal(Y.fixed, true, s + " fixed first"); out(Y, chronyEdit(Y, Y.sim.d.fsrv.lx.files[CONF].text.replace(/allow [^\n]*\n(?![\s\S]*allow )/, ""), false));
      assert.equal(Y.fixed, false, s + " the file no longer what chrony runs"); out(Y, look02(Y)); assert.equal(Y.proven, false); assert.match(Y.partial || "", /after its next restart/, s + " Mason: the file and the running service differ");
    } else {
      const U = E.open(EN02, s); out(U, fix02(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, look02(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
      const W = E.open(EN02, s); out(W, onGear(W, v.dev, ["ntp server " + v.fs], true)); assert.equal(W.fixed, false, s + " the wrong server kept"); out(W, look02(W)); assert.equal(W.proven, false); assert.match(W.partial || "", /still asks/, s + " Mason: one time server");
    }
  }
});

test("EN-02: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN02, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-02: a saved ticket replays exactly, the file server's edit included", () => {
  for (const s of seedsOf(EN02)) {
    const T = E.open(EN02, s);
    for (const a of look02(T).concat(fix02(T), look02(T))) E.act(T, a);
    const R = E.restore(EN02, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-02: the brief and every hint never name the right answer, a password, the mistyped address or the fix's command", () => {
  for (const s of seedsOf(EN02)) {
    const T = E.open(EN02, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN02.rung1(T.v, T.sim), EN02.rung2(T.v, T.sim), ...EN02.fixHints(T.v, T.sim), EN02.brief(T.v, T.sim).quote, EN02.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password: " + x);
      assert.ok(x.indexOf(T.v.typo) < 0 && x.indexOf(T.v.src) < 0, "names an address: " + x);
      for (const cmd of ["ntp server ", "allow ", "systemctl restart", "copy running-config"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

const EN03 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-03");
const pollLine = (T, ip) => { const M = T.v.plan.mon; return "snmpget -v3 -l authPriv -u " + M.user + " -a SHA -A " + M.authPw + " -x AES -X " + M.privPw + " " + ip + " sysName.0"; };
const look03 = (T) => srv(T, [pollLine(T, T.v.addr)]);
const userLine = (T) => { const M = T.v.plan.mon; return "snmp-server user " + M.user + " " + M.group + " v3 auth sha " + M.authPw + " priv aes 128 " + M.privPw; };
const fix03 = (T, save) => onGear(T, T.v.dev, ["no snmp-server user " + T.v.user + " " + (T.v.kind === "group" ? T.v.grp : T.v.group) + " v3", userLine(T)], save !== false);

test("EN-03: the fault shows: the poll from the file server comes back with the error its kind gives; the other devices answer; show snmp user on the switch", () => {
  for (const s of seedsOf(EN03)) {
    const T = E.open(EN03, s), v = T.v;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN03.exhibits(T.sim, v));
    const o = out(T, look03(T));
    assert.match(o, { auth: /Authentication failure \(incorrect password, community or key\)/, level: /Unsupported security level/, group: /authorizationError \(access denied to that object\)/ }[v.kind], s + " the poll's error (" + v.kind + ")");
    const other = v.dev === "acc1" ? "acc2" : "acc1";
    assert.match(out(T, srv(T, [pollLine(T, entAddr(v.plan, other))])), /STRING: /, s + " another switch answers the same poll");
    const u = out(T, ssh(T, v.addr).concat([on("sd1")("show snmp user"), on("sd1")("show snmp group"), on("sd1")("show running-config | include snmp-server user"), on("sd1")("exit")]));
    assert.match(u, new RegExp("User name: " + v.user), s + " show snmp user lists the user");
    if (v.kind === "group") assert.match(u, new RegExp("Group-name: " + v.grp), s + " in the template's group");
    assert.ok(u.indexOf(v.plan.mon.authPw) < 0 && u.indexOf(v.typo) < 0, s + " no passphrase is ever shown");
    const ev = T.evidence.map((e) => e.id); for (const id of ["poll", "others", "user", "group"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-03: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN03)) {
    const T = E.open(EN03, s), o = EN03.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind), "the wrong options never carry the right one's kind");
  }
});

test("EN-03: the user made again as the records have it, saved, fixes it; a poll from the file server answered proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN03)) {
    const T = E.open(EN03, s), v = T.v;
    out(T, look03(T)); assert.equal(T.proven, false, s + " a failed poll proves nothing");
    out(T, fix03(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false, s + " not proven until the student polls");
    const other = v.dev === "acc1" ? "acc2" : "acc1";
    out(T, srv(T, [pollLine(T, entAddr(v.plan, other))])); assert.equal(T.proven, false, s + " another device answering proves nothing");
    out(T, srv(T, ["snmpwalk -v3 -l authPriv -u " + v.plan.mon.user + " -a SHA -A " + v.plan.mon.authPw + " -x AES -X " + v.plan.mon.privPw + " " + v.addr + " system"])); assert.equal(T.proven, true, s + " a walk of the switch, answered");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN03.summary(v).cause.length > 60 && EN03.summary(v).fix.length > 40);
  }
});

test("EN-03: the tempting wrong fixes don't: the switch reloaded, the server's settings changed, the poll at a lower level; a group made to fit, the fix unsaved, works today and isn't the fix", () => {
  for (const s of seedsOf(EN03)) {
    const T = E.open(EN03, s), v = T.v, M = v.plan.mon;
    out(T, ssh(T, v.addr).concat([on("sd1")("reload"), on("sd1")("")])); assert.equal(T.fixed, false, s + " reloaded"); assert.ok(EN03.exhibits(T.sim, v), s + " still showing");
    out(T, srv(T, ["snmpget -v3 -l authNoPriv -u " + M.user + " -a SHA -A " + M.authPw + " " + v.addr + " sysName.0"])); assert.equal(T.proven, false, s + " a poll without encryption proves nothing"); assert.equal(T.fixed, false);
    const U = E.open(EN03, s); out(U, fix03(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, look03(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    if (v.kind === "group") {   /* the template's group made on the switch, so the user's group exists: it reads, through a group the records don't have */
      const W = E.open(EN03, s); out(W, onGear(W, v.dev, ["snmp-server group " + v.grp + " v3 priv"], true)); assert.equal(W.fixed, false, s + " a group made to fit"); out(W, look03(W)); assert.equal(W.proven, false); assert.match(W.partial || "", /group the records don't have/, s + " Mason: one group");
    }
    if (v.kind === "level") {   /* the records' group lowered to auth: the poll at authNoPriv now reads, and nothing is encrypted */
      const W = E.open(EN03, s); out(W, onGear(W, v.dev, ["snmp-server group " + M.group + " v3 auth"], true)); assert.equal(W.fixed, false, s + " the group lowered");
    }
  }
});

test("EN-03: the user put right isn't the fix while the switch keeps a group the records don't have, or the records' group lowered to authentication only", () => {
  for (const s of seedsOf(EN03)) {
    const T = E.open(EN03, s), v = T.v, M = v.plan.mon;
    out(T, onGear(T, v.dev, ["snmp-server group " + v.grp + " v3 priv"], true)); out(T, fix03(T));
    assert.equal(T.fixed, false, s + " the user right, an extra group left (" + v.kind + ")"); out(T, look03(T)); assert.equal(T.proven, false); assert.match(T.partial || "", /group the records don't have/, s + " Mason: one group");
    const U = E.open(EN03, s); out(U, onGear(U, v.dev, ["snmp-server group " + M.group + " v3 auth"], true)); out(U, fix03(U));
    assert.equal(U.fixed, false, s + " the user right, the records' group lowered to auth (" + v.kind + ")");
  }
});

test("EN-03: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN03, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-03: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN03, 1)) {
    const T = E.open(EN03, s);
    for (const a of look03(T).concat(fix03(T), look03(T))) E.act(T, a);
    const R = E.restore(EN03, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-03: the brief and every hint never name the right answer, a password or passphrase, the template's group or the fix's command", () => {
  for (const s of seedsOf(EN03)) {
    const T = E.open(EN03, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN03.rung1(T.v, T.sim), EN03.rung2(T.v, T.sim), ...EN03.fixHints(T.v, T.sim), EN03.brief(T.v, T.sim).quote, EN03.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw, p.mon.authPw, p.mon.privPw, T.v.typo].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a secret: " + x);
      assert.ok(!new RegExp("\\b" + T.v.grp.toLowerCase() + "\\b").test(x), "names the template's group: " + x);
      for (const cmd of ["snmp-server user", "snmp-server group", "no snmp-server", "copy running-config"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

const EN04 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-04");
const cap04 = (T) => srv(T, ["sudo tcpdump -i " + T.v.nic + " -n -c 50 -w " + T.v.file, T.v.plan.srv.pw]);
const read04 = (T) => srv(T, ["tcpdump -n -r " + T.v.file]);
const fix04 = (T, save) => onGear(T, T.v.sw, ["no monitor session " + T.v.session, "monitor session " + T.v.session + " source interface gi0/" + T.v.src, "monitor session " + T.v.session + " destination interface gi0/" + T.v.dst], save !== false);
const both = (o, ip) => o.indexOf("IP " + ip + ".") >= 0 && o.indexOf("> " + ip + ".") >= 0;

test("EN-04: the fault shows: security's capture holds the wrong thing for its kind; show monitor session on the 1F access switch says why", () => {
  for (const s of seedsOf(EN04)) {
    const T = E.open(EN04, s), v = T.v;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN04.exhibits(T.sim, v));
    const o = out(T, read04(T)).split("reading from file").pop();   /* the capture alone, not the login banner before it (it names the desk last logged in from) */
    if (v.kind === "source") assert.ok(o.indexOf(v.pc) < 0 && o.indexOf(v.hd) >= 0, s + " another desk's traffic, none of the PC's");
    if (v.kind === "dir") assert.ok(o.indexOf("IP " + v.pc + ".") >= 0 && o.indexOf("> " + v.pc + ".") < 0, s + " only what the PC sends");
    if (v.kind === "dest") assert.ok(o.indexOf(v.pc) < 0 && /STP|LLDP/.test(o), s + " only the switches' own frames");
    const m = out(T, ssh(T, v.addr).concat([on("sd1")("show monitor session " + v.session), on("sd1")("show interfaces status"), on("sd1")("exit")]));
    assert.match(m, /Destination Ports\s+:/, s + " show monitor session");
    if (v.kind === "dir") assert.match(m, /RX Only\s+: Gi0\/1\b/, s + " RX Only"); if (v.kind === "source") assert.match(m, /Both\s+: Gi0\/2\b/, s + " the help desk's port");
    if (v.kind === "dest") assert.match(m, new RegExp("Destination Ports\\s+: Gi0/" + v.spare + "\\b"), s + " the spare port");
    const ev = T.evidence.map((e) => e.id); for (const id of ["cap", "show", "status"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-04: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN04)) {
    const T = E.open(EN04, s), o = EN04.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-04: the session as the records have it, saved, and the capture taken again fixes it; the capture read back proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN04)) {
    const T = E.open(EN04, s), v = T.v;
    out(T, read04(T)); assert.equal(T.proven, false, s + " the old capture proves nothing");
    out(T, fix04(T)); assert.equal(T.fixed, false, s + " the session right, the capture still the old one (" + v.kind + ")");
    out(T, read04(T)); assert.equal(T.proven, false, s + " the old capture read again proves nothing");
    out(T, cap04(T)); assert.equal(T.fixed, true, s + " fixed once the capture is taken again");
    /* a live capture on the screen, twice in one session (the second sudo needs no password, so its own line carries the output) */
    const live = out(T, srv(T, ["sudo tcpdump -i " + v.nic + " -n -c 20", v.plan.srv.pw, "sudo tcpdump -i " + v.nic + " -n -c 20"])); assert.ok(both(live, v.pc), s + " a live capture on the screen shows the PC both ways");
    assert.equal(T.proven, false, s + " a live capture isn't security's file: it proves nothing");
    const o = out(T, read04(T)).split("reading from file").pop(); assert.ok(both(o, v.pc), s + " the new capture holds the PC's traffic both ways"); assert.equal(T.proven, true, s + " read back, it proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN04.summary(v).cause.length > 60 && EN04.summary(v).fix.length > 40);
  }
});

test("EN-04: the tempting wrong fixes don't: a new capture alone, eno3 bounced, the switch reloaded; the session unsaved, or a VLAN mirrored, works today and isn't the fix", () => {
  for (const s of seedsOf(EN04)) {
    const T = E.open(EN04, s), v = T.v;
    out(T, cap04(T)); assert.equal(T.fixed, false, s + " a new capture alone"); out(T, read04(T)); assert.equal(T.proven, false);
    out(T, srv(T, ["sudo ip link set " + v.nic + " down", v.plan.srv.pw, "sudo ip link set " + v.nic + " up"])); assert.equal(T.fixed, false, s + " eno3 bounced");
    out(T, ssh(T, v.addr).concat([on("sd1")("reload"), on("sd1")("")])); assert.equal(T.fixed, false, s + " the switch reloaded"); assert.ok(EN04.exhibits(T.sim, v) || !EN04.spanRight(T.sim.d[v.sw].sw, v), s + " still wrong");
    const U = E.open(EN04, s); out(U, fix04(U, false).concat(cap04(U))); assert.equal(U.fixed, false, s + " not saved"); out(U, read04(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    const W = E.open(EN04, s), vid = W.sim.d[v.sw].sw.ports["GigabitEthernet0/" + v.src].access;
    out(W, onGear(W, v.sw, ["no monitor session " + v.session, "monitor session " + v.session + " source vlan " + vid, "monitor session " + v.session + " destination interface gi0/" + v.dst], true).concat(cap04(W)));
    assert.equal(W.fixed, false, s + " the whole VLAN mirrored"); out(W, read04(W)); assert.equal(W.proven, false); assert.match(W.partial || "", /isn't the records' one/, s + " Mason: the PC's port alone");
    /* the VLAN added first, then the PC's port both ways: the switch takes the port after the VLAN (it refuses only the other order) */
    const X = E.open(EN04, s);
    out(X, onGear(X, v.sw, ["no monitor session " + v.session, "monitor session " + v.session + " source vlan " + vid, "monitor session " + v.session + " source interface gi0/" + v.src, "monitor session " + v.session + " destination interface gi0/" + v.dst], true).concat(cap04(X)));
    assert.equal(X.fixed, false, s + " the PC's port with its VLAN beside it"); out(X, read04(X)); assert.equal(X.proven, false); assert.match(X.partial || "", /isn't the records' one/, s + " Mason: the PC's port alone");
  }
});

test("EN-04: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN04, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-04: a saved ticket replays exactly, the captures included", () => {
  for (const s of seedsOf(EN04, 1)) {
    const T = E.open(EN04, s);
    for (const a of read04(T).concat(fix04(T), cap04(T), read04(T))) E.act(T, a);
    const R = E.restore(EN04, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-04: the brief and every hint never name the right answer, a password or the fix's command", () => {
  for (const s of seedsOf(EN04)) {
    const T = E.open(EN04, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN04.rung1(T.v, T.sim), EN04.rung2(T.v, T.sim), ...EN04.fixHints(T.v, T.sim), EN04.brief(T.v, T.sim).quote, EN04.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password: " + x);
      for (const cmd of ["monitor session " + T.v.session + " source", "destination interface", "no monitor", "copy running-config", "rx only", "gi0/"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

const EN05 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-05");
const onBr = (T, from, lines) => { const p = T.v.plan, f = on(from || T.v.pc); return [f("ssh " + p.user + "@" + T.v.gw), f(p.userPw), f("enable"), f(p.secret)].concat(lines.map(f), [f("exit")]); };
const confBr = (T, lines, save) => onBr(T, null, ["configure terminal"].concat(lines, ["end"], save === false ? [] : ["copy running-config startup-config", ""]));
const fix05 = (T, save) => confBr(T, T.v.kind === "passive" ? ["router ospf 1", "no passive-interface " + T.v.portShort] : T.v.kind === "area" ? ["router ospf 1", "no network " + T.v.line.net + " 0.0.0.3 area 1", "network " + T.v.line.net + " 0.0.0.3 area 0"] : ["interface " + T.v.portShort, "no ip ospf cost"], save);
const trace05 = (T, dev) => [on(dev || T.v.pc)("tracert -d " + T.v.fs)];

test("EN-05: the fault shows: a branch desk's trace goes through the tunnel; the branch router's OSPF says why; the line itself is up", () => {
  for (const s of seedsOf(EN05)) {
    const T = E.open(EN05, s), v = T.v;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN05.exhibits(T.sim, v));
    const t = out(T, trace05(T)); assert.match(t, new RegExp("^\\s+2\\s.*" + v.plan.branch.link.hq.replace(/\.37$/, ".49").replace(/\./g, "\\.") + "$", "m"), s + " the second hop is the tunnel's far end");
    assert.match(t, /Trace complete\./, s + " the branch still reaches HQ");
    const o = out(T, onBr(T, null, ["show ip ospf neighbor", "show ip ospf interface brief", "show ip protocols", "show ip route", "show running-config | section router ospf", "ping " + v.line.hq]));
    assert.match(o, /FULL\/\S+\s+\S+\s+\S+\s+Tunnel0/, s + " a neighbour on the tunnel");
    if (v.kind === "cost") assert.match(o, new RegExp("FULL/\\S+\\s+\\S+\\s+" + v.line.hq.replace(/\./g, "\\.") + "\\s+" + v.port), s + " and on the line"); else assert.ok(!new RegExp(v.line.hq.replace(/\./g, "\\.") + "\\s+" + v.port).test(o.split("show ip ospf interface brief")[0]), s + " none on the line");
    assert.match(o, /via \S+, Tunnel0/, s + " HQ's routes over the tunnel"); assert.match(o, /!!!!!|Success rate is [1-9]/, s + " the edge router's end of the line answers a ping");
    const ev = T.evidence.map((e) => e.id); for (const id of ["trace", "nbr", "route", "cfg"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-05: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN05)) {
    const T = E.open(EN05, s), o = EN05.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-05: the branch router's OSPF as the records have it, saved, fixes it; a trace from a branch desk over the line proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN05)) {
    const T = E.open(EN05, s), v = T.v;
    out(T, trace05(T)); assert.equal(T.proven, false, s + " a trace by the tunnel proves nothing");
    out(T, fix05(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false, s + " not proven until a trace");
    out(T, [on("sd1")("tracert -d " + v.gw)]); assert.equal(T.proven, false, s + " a trace from HQ proves nothing");
    out(T, [on(v.pc)("tracert -d " + v.plan.branch.link.hq.replace(/\.37$/, ".49"))]); assert.equal(T.proven, false, s + " a branch desk's trace to the tunnel's far end (by the tunnel) proves nothing");
    assert.ok(EN05.viaLine(T.sim, v, "spc1", v.fs), s + " the shop's counter reaches HQ over the line");
    out(T, [on("spc1")("tracert -d " + v.fs)]); assert.equal(T.proven, false, s + " the shop's trace over the line isn't a branch desk's: it proves nothing");
    const t = out(T, trace05(T)); assert.match(t, new RegExp("^\\s+2\\s.*" + v.line.hq.replace(/\./g, "\\.") + "$", "m"), s + " over the line"); assert.equal(T.proven, true, s + " a branch desk's trace over the line proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN05.summary(v).cause.length > 60 && EN05.summary(v).fix.length > 40);
  }
});

test("EN-05: the tempting wrong fixes don't: the branch router reloaded, the tunnel shut (the branch cut off), the edge router's end changed; the fix unsaved, or the tunnel's cost raised to match, works today and isn't the fix", () => {
  for (const s of seedsOf(EN05)) {
    const T = E.open(EN05, s), v = T.v;
    out(T, onBr(T, null, ["reload", ""])); assert.equal(T.fixed, false, s + " reloaded"); assert.ok(EN05.exhibits(T.sim, v), s + " still on the tunnel");
    const U = E.open(EN05, s); out(U, fix05(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, trace05(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    if (v.kind === "cost") {   /* the tunnel made dearer still: the line wins again, and the records' costs are gone */
      const W = E.open(EN05, s); out(W, confBr(W, ["interface Tunnel0", "ip ospf cost 5000"])); assert.equal(W.fixed, false, s + " the tunnel's cost raised"); out(W, trace05(W)); assert.equal(W.proven, false); assert.match(W.partial || "", /isn't as the records have it/, s + " Mason: as the records have it");
    }
    const X = E.open(EN05, s); out(X, confBr(X, ["interface Tunnel0", "shutdown"])); assert.equal(X.fixed, false, s + " the tunnel shut");
  }
});

test("EN-05: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN05, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-05: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN05, 1)) {
    const T = E.open(EN05, s);
    for (const a of trace05(T).concat(fix05(T), trace05(T))) E.act(T, a);
    const R = E.restore(EN05, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-05: the brief and every hint never name the right answer, a password or the fix's command", () => {
  for (const s of seedsOf(EN05)) {
    const T = E.open(EN05, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN05.rung1(T.v, T.sim), EN05.rung2(T.v, T.sim), ...EN05.fixHints(T.v, T.sim), EN05.brief(T.v, T.sim).quote, EN05.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password: " + x);
      for (const cmd of ["no passive-interface", "passive-interface gi", "area 1", "ip ospf cost", "2000", "copy running-config"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

const EN06 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-06");
const DHC = "/etc/dhcp/dhcpd.conf";
const dhEdit = (T, text, restart) => { const S = T.v.plan.srv, f = (l, t) => ({ t: "cmd", dev: "sd1", line: l, text: t }); return [f("ssh " + S.user + "@" + S.fsrv.ip), f(S.pw), f("sudo nano " + DHC), f(S.pw), f("^O", text), f("^X")].concat(restart === false ? [] : [f("sudo systemctl restart isc-dhcp-server")], [f("exit")]); };
const renew06 = () => ["bpc1", "bpc2"].map((d) => on(d)("ipconfig /renew"));
const fix06 = (T, save) => T.v.kind === "helper" ? onBr(T, "sd1", ["configure terminal", "interface " + T.v.lanPort, "no ip helper-address " + T.v.bk, "ip helper-address " + T.v.fs, "end"].concat(save === false ? [] : ["copy running-config startup-config", ""]))
  : dhEdit(T, T.v.kind === "nosub" ? T.sim.d.fsrv.lx.files[DHC].text.replace(/\nhost /, T.v.block0 + "\nhost ") : T.sim.d.fsrv.lx.files[DHC].text.replace("option routers " + T.v.bad + ";", "option routers " + T.v.gw + ";"), save);   /* save false: the relay not saved, or the file not restarted on */

test("EN-06: the fault shows: both branch desks without a lease from the file server (169.254, or the wrong gateway); the relay and the server's file say why", () => {
  for (const s of seedsOf(EN06)) {
    const T = E.open(EN06, s), v = T.v;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN06.exhibits(T.sim, v));
    const o = out(T, [on("bpc1")("ipconfig /all"), on("bpc2")("ipconfig"), on("bpc1")("ping -n 2 " + v.fs)]);
    if (v.kind === "routers") { assert.match(o, new RegExp("Default Gateway[ .]*: " + v.bad.replace(/\./g, "\\.")), s + " a lease with the wrong gateway"); }
    else { assert.match(o, /Autoconfiguration IPv4 Address[ .]*: 169\.254\./, s + " an address it gave itself"); }
    assert.doesNotMatch(o, /Reply from \S+: bytes=/, s + " HQ doesn't answer");
    const r = out(T, onBr(T, "sd1", ["show running-config | include helper", "show ip ospf neighbor"]));
    assert.match(r, new RegExp("ip helper-address " + (v.kind === "helper" ? v.bk : v.fs).replace(/\./g, "\\.")), s + " the relay"); assert.match(r, /FULL/, s + " the line up");
    const c = out(T, srv(T, ["cat " + DHC]));
    if (v.kind === "nosub") assert.ok(c.indexOf("subnet " + v.net) < 0, s + " no subnet for the branch"); else assert.ok(c.indexOf("subnet " + v.net) >= 0);
    const ev = T.evidence.map((e) => e.id); for (const id of [v.kind === "routers" ? "badgw" : "apipa", "relay", "conf"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-06: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN06)) {
    const T = E.open(EN06, s), o = EN06.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-06: put right at its source and both desks asking again fixes it; a branch desk's ping to HQ proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN06)) {
    const T = E.open(EN06, s), v = T.v;
    out(T, fix06(T)); assert.equal(T.fixed, false, s + " the source put right, the desks not yet asked again (" + v.kind + ")");
    out(T, [on("bpc1")("ipconfig /renew")]); assert.equal(T.fixed, false, s + " one desk asked again");
    out(T, [on("bpc1")("ping -n 2 " + v.fs)]); assert.equal(T.proven, false, s + " not fixed yet: one desk's ping proves nothing"); assert.match(T.partial || "", /the other still has what it got/, s + " Mason: the other desk");
    out(T, [on("bpc2")("ipconfig /renew")]); assert.equal(T.fixed, true, s + " both desks asked again");
    out(T, [on("sd1")("ping -n 2 " + v.gw)]); assert.equal(T.proven, false, s + " a ping from HQ proves nothing");
    out(T, [on("bpc1")("ping -n 2 " + v.gw)]); assert.equal(T.proven, false, s + " a ping inside the branch proves nothing");
    out(T, [on("bpc2")("ping -n 2 " + v.fs)]); assert.equal(T.proven, true, s + " a branch desk's ping to HQ proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN06.summary(v).cause.length > 60 && EN06.summary(v).fix.length > 40);
  }
});

test("EN-06: once it's fixed, the server's file changed again and not restarted isn't the fix: what it runs isn't what it would start with", () => {
  for (const s of seedsOf(EN06)) {
    const T = E.open(EN06, s), v = T.v;
    out(T, fix06(T).concat(renew06())); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")");
    const cur = T.sim.d.fsrv.lx.files[DHC].text; out(T, dhEdit(T, cur + "\n# checked by the network team\n", false));
    assert.equal(T.sim.d.fsrv.lx.files[DHC].text, cur + "\n# checked by the network team\n", s + " the file holds the change");
    assert.equal(T.fixed, false, s + " the file changed, the service not restarted");
    out(T, dhEdit(T, cur, false)); assert.equal(T.fixed, true, s + " the file put back as the service runs it: fixed again");
  }
});

test("EN-06: the tempting wrong fixes don't: the desks asking again alone, the branch router reloaded, DHCP restarted alone; a fixed address on a desk, the relay unsaved, or the file not restarted, isn't the fix", () => {
  for (const s of seedsOf(EN06)) {
    const T = E.open(EN06, s), v = T.v;
    out(T, renew06()); assert.equal(T.fixed, false, s + " the desks asking again alone");
    out(T, srv(T, ["sudo systemctl restart isc-dhcp-server", v.plan.srv.pw]).concat(renew06())); assert.equal(T.fixed, false, s + " DHCP restarted alone");
    out(T, onBr(T, "sd1", ["reload", ""]).concat(renew06())); assert.equal(T.fixed, false, s + " the branch router reloaded"); assert.ok(EN06.exhibits(T.sim, v), s + " still showing");
    if (v.kind === "helper") { const U = E.open(EN06, s); out(U, fix06(U, false).concat(renew06(), [on("bpc1")("ping -n 2 " + v.fs)])); assert.equal(U.fixed, false, s + " the relay unsaved"); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still relays/, s + " Mason: not saved"); }
    else { const U = E.open(EN06, s); out(U, fix06(U, false).concat(renew06())); assert.equal(U.fixed, false, s + " the file put right, the service not restarted"); }
  }
});

test("EN-06: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN06, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-06: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN06, 1)) {
    const T = E.open(EN06, s);
    for (const a of fix06(T).concat(renew06(), [on("bpc1")("ping -n 2 " + T.v.fs)])) E.act(T, a);
    const R = E.restore(EN06, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-06: the brief and every hint never name the right answer, a password, the wrong address or the fix's command", () => {
  for (const s of seedsOf(EN06)) {
    const T = E.open(EN06, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN06.rung1(T.v, T.sim), EN06.rung2(T.v, T.sim), ...EN06.fixHints(T.v, T.sim), EN06.brief(T.v, T.sim).quote, EN06.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw, T.v.bk, T.v.bad].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password or address: " + x);
      for (const cmd of ["ip helper-address ", "option routers", "subnet " + T.v.net, "copy running-config"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

const EN07 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-07");
const onShop = (T, lines, save) => { const P = T.v.plan.shop, f = on("spc1"); return [f("ssh " + P.user + "@" + T.v.gw), f(P.userPw), f("enable"), f(P.secret)].concat(lines.map(f), save ? [f("copy running-config startup-config"), f("")] : [], [f("exit")]); };
const onBr7 = (T, lines) => { const p = T.v.plan, f = on("sd1"); return [f("ssh " + p.user + "@" + T.v.brGw), f(p.userPw), f("enable"), f(p.secret)].concat(lines.map(f), [f("exit")]); };   /* the branch router, from HQ */
const seed07 = (T) => { const m = JSON.parse(T.v.eig0).redist.ospf.metric; return [m.bw, m.delay, m.rel, m.load, m.mtu].join(" "); };
const fix07 = (T, save) => T.v.kind === "metric" ? onBr7(T, ["configure terminal", "router eigrp " + T.v.as, "redistribute ospf 1 metric " + seed07(T), "end"].concat(save === false ? [] : ["copy running-config startup-config", ""]))
  : onShop(T, ["configure terminal", "no ip route " + T.v.sn.net + " " + T.v.sn.mask + " " + T.v.vpn + (T.v.kind === "floating" ? " 120" : ""), "end"], save !== false);
const ping07 = (T) => [on("spc1")("ping -n 2 " + T.v.fs)];

test("EN-07: the fault shows: the shop's counter can't reach the file server; the shop router's table and the branch router's EIGRP say why", () => {
  for (const s of seedsOf(EN07)) {
    const T = E.open(EN07, s), v = T.v;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN07.exhibits(T.sim, v));
    assert.doesNotMatch(out(T, ping07(T)), /Reply from \S+: bytes=/, s + " no reply from the file server");
    out(T, [on("spc1")("tracert -d " + v.fs)]);
    const o = out(T, onShop(T, ["show ip route", "show running-config | include ip route", "show ip eigrp neighbors"]));
    if (v.kind === "metric") assert.ok(o.indexOf(v.sn.net) < 0 || !new RegExp("D EX\\s+" + v.sn.net).test(o), s + " no EIGRP route to the file server's network");
    else assert.match(o, new RegExp("S\\s+" + v.sn.net.replace(/\./g, "\\.") + "/24 \\[" + (v.kind === "floating" ? 120 : 1) + "/0\\] via " + v.vpn.replace(/\./g, "\\.")), s + " the static route to the old VPN box");
    assert.match(o, new RegExp(v.plan.shop.link.br.replace(/\./g, "\\.")), s + " the branch router an EIGRP neighbour");
    out(T, onBr7(T, ["show running-config | section router eigrp"]));
    const ev = T.evidence.map((e) => e.id); for (const id of ["trace", "route", "brcfg"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-07: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN07)) {
    const T = E.open(EN07, s), o = EN07.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-07: put right at its source, saved, fixes it; the counter's ping to the file server proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN07)) {
    const T = E.open(EN07, s), v = T.v;
    out(T, ping07(T)); assert.equal(T.proven, false, s + " a failed ping proves nothing");
    out(T, fix07(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false);
    out(T, [on("bpc1")("ping -n 2 " + v.fs)]); assert.equal(T.proven, false, s + " a branch desk's ping proves nothing");
    out(T, ping07(T)); assert.equal(T.proven, true, s + " the counter's ping to the file server proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN07.summary(v).cause.length > 60 && EN07.summary(v).fix.length > 40);
  }
  /* another right way: the old route kept as a floating route above EIGRP's 170 */
  for (const s of seedsOf(EN07)) {
    const T = E.open(EN07, s), v = T.v; if (v.kind === "metric") continue;
    out(T, onShop(T, ["configure terminal", "no ip route " + v.sn.net + " " + v.sn.mask + " " + v.vpn + (v.kind === "floating" ? " 120" : ""), "ip route " + v.sn.net + " " + v.sn.mask + " " + v.vpn + " 250", "end"], true)); assert.equal(T.fixed, true, s + " floating above 170");
  }
});

test("EN-07: the tempting wrong fixes don't: the routers reloaded, the counter asking again; a static route of your own to the branch, the fix unsaved, works today and isn't the fix", () => {
  for (const s of seedsOf(EN07)) {
    const T = E.open(EN07, s), v = T.v;
    out(T, [on("spc1")("ipconfig /renew")].concat(onShop(T, ["reload", ""]))); assert.equal(T.fixed, false, s + " the counter renewed, the shop router reloaded"); assert.ok(EN07.exhibits(T.sim, v));
    const U = E.open(EN07, s); out(U, fix07(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, ping07(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    /* a static route of the student's own on the shop router, to the branch router: it works, and won't follow the network */
    const W = E.open(EN07, s); out(W, onShop(W, ["configure terminal", "no ip route " + v.sn.net + " " + v.sn.mask + " " + v.vpn + (v.kind === "floating" ? " 120" : ""), "ip route " + v.sn.net + " " + v.sn.mask + " " + v.plan.shop.link.br, "end"], true));
    if (v.kind !== "metric" || EN07.reach(W.sim, W.v)) { assert.equal(W.fixed, false, s + " a static route of your own"); out(W, ping07(W)); assert.equal(W.proven, false); assert.match(W.partial || "", /typed by hand/, s + " Mason: by hand"); }
    /* the real fix, then a host route of the student's own to the file server: the longest match beats EIGRP's network route */
    const X = E.open(EN07, s); out(X, fix07(X)); assert.equal(X.fixed, true, s + " fixed first (" + v.kind + ")");
    const nh = ((out(X, onShop(X, ["show ip route"])).split("\n").find((l) => l.indexOf(v.sn.net) >= 0 && / via /.test(l)) || "").match(/ via (\d+\.\d+\.\d+\.\d+)/) || [])[1];
    assert.ok(nh, s + " the shop router's route to HQ's servers names its next hop");
    out(X, onShop(X, ["configure terminal", "ip route " + v.fs + " 255.255.255.255 " + nh, "end"], true));
    assert.ok(EN07.reach(X.sim, X.v) && !EN07.usesEigrp(X.sim, X.v), s + " the counter still reaches the file server, by the host route"); assert.equal(X.fixed, false, s + " a host route of your own isn't the fix");
  }
});

test("EN-07: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN07, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-07: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN07, 1)) {
    const T = E.open(EN07, s);
    for (const a of ping07(T).concat(fix07(T), ping07(T))) E.act(T, a);
    const R = E.restore(EN07, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-07: the brief and every hint never name the right answer, a password or the fix's command", () => {
  for (const s of seedsOf(EN07)) {
    const T = E.open(EN07, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN07.rung1(T.v, T.sim), EN07.rung2(T.v, T.sim), ...EN07.fixHints(T.v, T.sim), EN07.brief(T.v, T.sim).quote, EN07.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw, p.shop.secret, p.shop.userPw, T.v.vpn].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password or address: " + x);
      for (const cmd of ["no ip route", "redistribute ospf 1 metric", "copy running-config", " 120"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

const EN08 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-08");
const onEdge = (T, lines, save) => { const p = T.v.plan, f = on("sd1"); return [f("ssh " + p.user + "@" + T.v.at), f(p.userPw), f("enable"), f(p.secret)].concat(lines.map(f), save ? [f("copy running-config startup-config"), f("")] : [], [f("exit")]); };
const fix08 = (T, save) => { const G = T.v.G; return onEdge(T, ["configure terminal", "router bgp " + G.as].concat(T.v.kind === "shut" ? ["no neighbor " + G.B.peer + " shutdown"] : T.v.kind === "as" ? ["neighbor " + G.B.peer + " remote-as " + G.B.as] : ["no neighbor " + T.v.badIp, "neighbor " + G.B.peer + " remote-as " + G.B.as], ["end"]), save !== false); };
const sum08 = (T) => onEdge(T, ["show ip bgp summary"]);

test("EN-08: the fault shows: Provider B's session not established (its state says why), one default route; Provider B's line itself up", () => {
  for (const s of seedsOf(EN08)) {
    const T = E.open(EN08, s), v = T.v, G = v.G;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN08.exhibits(T.sim, v));
    const o = out(T, onEdge(T, ["show ip bgp summary", "show ip bgp", "show running-config | section bgp", "ping " + G.B.peer]));
    assert.match(o, { shut: new RegExp(G.B.peer.replace(/\./g, "\\.") + ".*Idle \\(Admin\\)"), as: new RegExp(G.B.peer.replace(/\./g, "\\.") + "\\s+4\\s+" + v.badAs + "\\s.*Idle"), ip: new RegExp(v.badIp.replace(/\./g, "\\.") + "\\s+4\\s+" + G.B.as + "\\s.*Active") }[v.kind], s + " B's state");
    assert.match(o, new RegExp(G.A.peer.replace(/\./g, "\\.") + "\\s+4\\s+" + G.A.as + "\\s.*\\s1\\s*$", "m"), s + " A established");
    assert.match(o, /!!!!!|Success rate is [1-9]/, s + " B's end answers a ping");
    const ev = T.evidence.map((e) => e.id); for (const id of ["sum", "one", "cfg"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-08: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN08)) {
    const T = E.open(EN08, s), o = EN08.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-08: the neighbour as the records have it, saved, fixes it; show ip bgp summary with Provider B established proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN08)) {
    const T = E.open(EN08, s), v = T.v;
    out(T, sum08(T)); assert.equal(T.proven, false, s + " the summary before the fix proves nothing");
    out(T, fix08(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false);
    out(T, [on("sd1")("ping -n 2 8.8.8.8")]); assert.equal(T.proven, false, s + " a ping out proves nothing");
    out(T, sum08(T)); assert.equal(T.proven, true, s + " Provider B established proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN08.summary(v).cause.length > 60 && EN08.summary(v).fix.length > 40);
  }
});

test("EN-08: the tempting wrong fixes don't: the edge router reloaded, the session cleared; the fix unsaved, or Provider A's weight taken off, isn't the fix", () => {
  for (const s of seedsOf(EN08)) {
    const T = E.open(EN08, s), v = T.v, G = v.G;
    out(T, onEdge(T, ["clear ip bgp *", "reload", ""])); assert.equal(T.fixed, false, s + " cleared and reloaded"); assert.ok(EN08.exhibits(T.sim, v));
    const U = E.open(EN08, s); out(U, fix08(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, sum08(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    const W = E.open(EN08, s); out(W, fix08(W).concat(onEdge(W, ["configure terminal", "router bgp " + G.as, "no neighbor " + G.A.peer + " weight " + G.weight, "end"], true))); assert.equal(W.fixed, false, s + " A's weight taken off as well"); out(W, sum08(W)); assert.equal(W.proven, false); assert.match(W.partial || "", /isn't as the records have it/, s + " Mason: A preferred");
  }
});

test("EN-08: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN08, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-08: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN08, 1)) {
    const T = E.open(EN08, s);
    for (const a of sum08(T).concat(fix08(T), sum08(T))) E.act(T, a);
    const R = E.restore(EN08, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-08: the brief and every hint never name the right answer, a password, the mistyped number or address, or the fix's command", () => {
  for (const s of seedsOf(EN08)) {
    const T = E.open(EN08, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN08.rung1(T.v, T.sim), EN08.rung2(T.v, T.sim), ...EN08.fixHints(T.v, T.sim), EN08.brief(T.v, T.sim).quote, EN08.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw, String(T.v.badAs), T.v.badIp].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password, number or address: " + x);
      for (const cmd of ["remote-as", "no neighbor", "neighbor " + T.v.G.B.peer, "copy running-config"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

const EN09 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-09");
const fix09 = (T, save) => { const G = T.v.G; return onEdge(T, ["configure terminal", "router bgp " + G.as].concat(T.v.kind === "removed" ? ["neighbor " + G.A.peer + " weight " + G.weight] : T.v.kind === "moved" ? ["no neighbor " + G.B.peer + " weight " + G.weight, "neighbor " + G.A.peer + " weight " + G.weight] : ["no neighbor " + G.B.peer + " weight 300"], ["end", "clear ip bgp *"]), save !== false); };
const trace09 = (dev) => [on(dev || "sd1")("tracert -d 8.8.8.8")];

test("EN-09: the fault shows: a desk's trace to the internet leaves through Provider B; show ip bgp on the edge router says why; Provider A's session is up", () => {
  for (const s of seedsOf(EN09)) {
    const T = E.open(EN09, s), v = T.v, G = v.G;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN09.exhibits(T.sim, v));
    assert.match(out(T, trace09()), new RegExp("\\s" + G.B.peer.replace(/\./g, "\\.") + "$", "m"), s + " out through B");
    const o = out(T, onEdge(T, ["show ip bgp", "show ip bgp summary", "show running-config | section bgp"]));
    assert.match(o, new RegExp("\\*>\\s+" + G.B.peer.replace(/\./g, "\\.")), s + " B's default route best");
    assert.match(o, new RegExp(G.A.peer.replace(/\./g, "\\.") + "\\s+4\\s+" + G.A.as + "\\s.*\\s1\\s*$", "m"), s + " A established");
    const ev = T.evidence.map((e) => e.id); for (const id of ["trace", "best", "cfg"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-09: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN09)) {
    const T = E.open(EN09, s), o = EN09.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-09: the weights as the records have them, saved, fix it; a desk's trace out through Provider A proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN09)) {
    const T = E.open(EN09, s), v = T.v;
    out(T, trace09()); assert.equal(T.proven, false, s + " a trace through B proves nothing");
    out(T, fix09(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false);
    out(T, onEdge(T, ["show ip bgp summary"])); assert.equal(T.proven, false, s + " the summary proves nothing");
    out(T, [on("sd1")("tracert -d " + v.G.B.peer)]); assert.equal(T.proven, false, s + " a trace to Provider B's own address goes by B: it proves nothing");
    out(T, trace09("fin")); assert.equal(T.proven, true, s + " a desk's trace out through A proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN09.summary(v).cause.length > 60 && EN09.summary(v).fix.length > 40);
  }
});

test("EN-09: the tempting wrong fixes don't: the sessions cleared, the edge router reloaded; Provider B shut, A's weight raised over B's, or the fix unsaved, isn't the fix", () => {
  for (const s of seedsOf(EN09)) {
    const T = E.open(EN09, s), v = T.v, G = v.G;
    out(T, onEdge(T, ["clear ip bgp *", "reload", ""])); assert.equal(T.fixed, false, s + " cleared and reloaded"); assert.ok(EN09.exhibits(T.sim, v));
    const U = E.open(EN09, s); out(U, fix09(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, trace09()); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    const W = E.open(EN09, s); out(W, onEdge(W, ["configure terminal", "router bgp " + G.as, "neighbor " + G.B.peer + " shutdown", "end"], true)); assert.equal(W.fixed, false, s + " Provider B shut: no backup at all"); out(W, trace09()); assert.equal(W.proven, false); assert.match(W.partial || "", /isn't as the records have it|weights aren't/, s + " Mason: the records' weights");
    if (v.kind !== "removed") { const X = E.open(EN09, s); out(X, onEdge(X, ["configure terminal", "router bgp " + G.as, "neighbor " + G.A.peer + " weight 500", "end", "clear ip bgp *"], true)); assert.equal(X.fixed, false, s + " A's weight raised over B's"); out(X, trace09()); assert.equal(X.proven, false); assert.match(X.partial || "", /weights aren't as the records have them/, s + " Mason: the records' weights"); }
  }
});

test("EN-09: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN09, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-09: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN09, 1)) {
    const T = E.open(EN09, s);
    for (const a of trace09().concat(fix09(T), trace09())) E.act(T, a);
    const R = E.restore(EN09, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-09: the brief and every hint never name the right answer, a password or the fix's command", () => {
  for (const s of seedsOf(EN09)) {
    const T = E.open(EN09, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN09.rung1(T.v, T.sim), EN09.rung2(T.v, T.sim), ...EN09.fixHints(T.v, T.sim), EN09.brief(T.v, T.sim).quote, EN09.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password: " + x);
      for (const cmd of ["neighbor ", " weight 2", " weight 3", "copy running-config", "clear ip bgp"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

const EN10 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-10");
const onFw = (T, lines, save) => { const p = T.v.plan, f = on("sd1"); return [f("ssh " + p.user + "@" + T.v.W.ins.ip), f(p.userPw), f("enable"), f(p.secret)].concat(lines.map(f), save ? [f("write memory")] : [], [f("exit")]); };
const onEdge10 = (T, lines, save) => { const p = T.v.plan, f = on("sd1"); return [f("ssh " + p.user + "@" + T.v.W.out.edgeIp), f(p.userPw), f("enable"), f(p.secret)].concat(lines.map(f), save ? [f("copy running-config startup-config"), f("")] : [], [f("exit")]); };
const fix10 = (T, save) => { const W = T.v.W; return T.v.kind === "nat" ? onEdge10(T, ["configure terminal", "no ip nat inside source static tcp " + W.web.ip + " 80 " + W.web.pub + " 80", "ip nat inside source static tcp " + W.web.ip + " 443 " + W.web.pub + " 443", "end"], save !== false)
  : onFw(T, ["configure terminal"].concat(T.v.kind === "acl" ? ["no access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq http", "access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq https"] : ["no access-group " + W.acl + " in interface dmz", "access-group " + W.acl + " in interface outside"], ["end"]), save !== false); };
const out10 = (T) => [on("rlap")("curl -k -I https://" + T.v.W.web.pub)];

test("EN-10: the fault shows: curl from outside fails, from a desk it works; the firewall or the edge router says why", () => {
  for (const s of seedsOf(EN10)) {
    const T = E.open(EN10, s), v = T.v, W = v.W;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN10.exhibits(T.sim, v));
    assert.match(out(T, out10(T)), /Couldn't connect to server/, s + " from outside: no connection");
    assert.match(out(T, [on("sd1")("curl -k -I https://" + W.web.ip)]), /HTTP\/1\.1 200|HTTP\/2 200/, s + " from a desk: the site");
    const f = out(T, onFw(T, ["show access-list", "show running-config access-group"]));
    if (v.kind === "acl") assert.match(f, new RegExp("permit tcp any host " + W.web.ip.replace(/\./g, "\\.") + " eq (http|www)\\b"), s + " the list's port 80 line");
    if (v.kind === "group") assert.match(f, new RegExp("access-group " + W.acl + " in interface dmz"), s + " bound on dmz");
    const e = out(T, onEdge10(T, ["show running-config | include static"]));
    assert.match(e, new RegExp("static tcp " + W.web.ip.replace(/\./g, "\\.") + " " + (v.kind === "nat" ? 80 : 443) + " " + W.web.pub.replace(/\./g, "\\.")), s + " the edge router's mapping");
    const ev = T.evidence.map((x) => x.id); for (const id of ["out", "in", "fw", "nat"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-10: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN10)) {
    const T = E.open(EN10, s), o = EN10.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-10: put right at its source, saved, fixes it; curl from the field laptop to the public address proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN10)) {
    const T = E.open(EN10, s), v = T.v;
    out(T, out10(T)); assert.equal(T.proven, false, s + " a failed curl proves nothing");
    out(T, fix10(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false);
    out(T, [on("sd1")("curl -k -I https://" + v.W.web.ip)]); assert.equal(T.proven, false, s + " curl from inside proves nothing");
    assert.match(out(T, out10(T)), /200/, s + " the site from outside"); assert.equal(T.proven, true, s + " curl from outside proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN10.summary(v).cause.length > 60 && EN10.summary(v).fix.length > 40);
  }
});

test("EN-10: the tempting wrong fixes don't: the web server restarted, the boxes reloaded; the firewall opened to everything, or the fix unsaved, works today and isn't the fix", () => {
  for (const s of seedsOf(EN10)) {
    const T = E.open(EN10, s), v = T.v, W = v.W;
    out(T, onEdge10(T, ["reload", ""])); assert.equal(T.fixed, false, s + " the edge router reloaded"); assert.ok(EN10.exhibits(T.sim, v));
    const U = E.open(EN10, s); out(U, fix10(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, out10(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    if (v.kind !== "nat") { const X = E.open(EN10, s); out(X, onFw(X, ["configure terminal", "access-list " + W.acl + " extended permit ip any any", "access-group " + W.acl + " in interface outside", "end"], true)); assert.equal(X.fixed, false, s + " the firewall opened to everything"); out(X, out10(X)); assert.equal(X.proven, false); assert.match(X.partial || "", /firewall's rules aren't as the records have them/, s + " Mason: the records' rules"); }
  }
});

test("EN-10: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN10, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-10: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN10, 1)) {
    const T = E.open(EN10, s);
    for (const a of out10(T).concat(fix10(T), out10(T))) E.act(T, a);
    const R = E.restore(EN10, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-10: the brief and every hint never name the right answer, a password or the fix's command", () => {
  for (const s of seedsOf(EN10)) {
    const T = E.open(EN10, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN10.rung1(T.v, T.sim), EN10.rung2(T.v, T.sim), ...EN10.fixHints(T.v, T.sim), EN10.brief(T.v, T.sim).quote, EN10.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password: " + x);
      for (const cmd of ["eq http ", "eq https", "in interface dmz", "static tcp", "port 80", "write memory"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

const EN11 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-11");
const fix11b = (T, save) => onFw(T, ["configure terminal"].concat(T.v.kind === "inspect" ? ["policy-map global_policy", "class inspection_default", "inspect icmp", "exit", "exit"] : ["no access-group INSIDE-IN in interface inside", "no access-list INSIDE-IN"], ["end"]), save !== false);
const ping11 = (dev) => [on(dev || "sd1")("ping -n 2 8.8.8.8")];

test("EN-11: the fault shows: HQ's pings to the internet time out, a branch desk's get replies, web pages work; the firewall says why", () => {
  for (const s of seedsOf(EN11)) {
    const T = E.open(EN11, s), v = T.v;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN11.exhibits(T.sim, v));
    assert.doesNotMatch(out(T, ping11()), /Reply from \S+: bytes=/, s + " HQ: no replies"); assert.match(out(T, ping11("bpc1")), /Reply from 8\.8\.8\.8: bytes=/, s + " the branch: replies");
    const f = out(T, onFw(T, ["show running-config policy-map", "show running-config access-group", "show access-list", "packet-tracer input inside icmp " + T.sim.addr("sd1").ip + " 8 0 8.8.8.8"]));
    if (v.kind === "inspect") assert.ok(!/inspect icmp/.test(f), s + " no inspect icmp"); else assert.match(f, /access-group INSIDE-IN in interface inside/, s + " the inside list bound");
    const ev = T.evidence.map((e) => e.id); for (const id of ["hq", "branch", "fw"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-11: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN11)) {
    const T = E.open(EN11, s), o = EN11.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-11: the firewall as the records have it, saved, fixes it; a ping from a desk at HQ to the internet proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN11)) {
    const T = E.open(EN11, s), v = T.v;
    out(T, ping11()); assert.equal(T.proven, false, s + " a failed ping proves nothing");
    out(T, fix11b(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false);
    out(T, ping11("bpc1")); assert.equal(T.proven, false, s + " a branch desk's ping proves nothing");
    out(T, ping11("fin")); assert.equal(T.proven, true, s + " an HQ desk's ping proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN11.summary(v).cause.length > 60 && EN11.summary(v).fix.length > 40);
  }
});

test("EN-11: the tempting wrong fixes don't: the firewall reloaded; ICMP let in from anywhere on the outside list, or the fix unsaved, works today and isn't the fix", () => {
  for (const s of seedsOf(EN11)) {
    const T = E.open(EN11, s), v = T.v, W = v.W;
    out(T, onFw(T, ["reload", ""])); assert.equal(T.fixed, false, s + " reloaded"); assert.ok(EN11.exhibits(T.sim, v));
    const U = E.open(EN11, s); out(U, fix11b(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, ping11()); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    if (v.kind === "inspect") { const X = E.open(EN11, s); out(X, onFw(X, ["configure terminal", "access-list " + W.acl + " extended permit icmp any any", "end"], true)); assert.equal(X.fixed, false, s + " ICMP let in from anywhere"); out(X, ping11()); assert.equal(X.proven, false); assert.match(X.partial || "", /nothing opened from outside/, s + " Mason: as the records have it"); }
  }
});

test("EN-11: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN11, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-11: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN11, 1)) {
    const T = E.open(EN11, s);
    for (const a of ping11().concat(fix11b(T), ping11())) E.act(T, a);
    const R = E.restore(EN11, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-11: the brief and every hint never name the right answer, a password or the fix's command", () => {
  for (const s of seedsOf(EN11)) {
    const T = E.open(EN11, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN11.rung1(T.v, T.sim), EN11.rung2(T.v, T.sim), ...EN11.fixHints(T.v, T.sim), EN11.brief(T.v, T.sim).quote, EN11.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password: " + x);
      for (const cmd of ["inspect icmp", "inside-in", "no access-group", "deny icmp"]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

const EN12 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-12");
const onBr12 = (T, lines, save) => { const p = T.v.plan, f = on("sd1"); return [f("ssh " + p.user + "@" + T.v.brAddr), f(p.userPw), f("enable"), f(p.secret)].concat(lines.map(f), save ? [f("copy running-config startup-config"), f("")] : [], [f("exit")]); };
const fix12 = (T, save) => { const V = T.v.V; return onBr12(T, ["configure terminal"].concat(T.v.kind === "key" ? ["no crypto isakmp key " + T.v.badKey + " address " + V.hqPub, "crypto isakmp key " + V.key + " address " + V.hqPub] : T.v.kind === "transform" ? ["crypto ipsec transform-set " + V.ts + " esp-aes 256 esp-sha256-hmac", "mode tunnel", "exit"] : ["ip route " + V.hqPub + " 255.255.255.255 " + V.C.peer], ["end"]), save !== false); };
const nbr12 = (T) => onBr12(T, ["show ip ospf neighbor"]);

test("EN-12: the fault shows: the branch's tunnel down, how far it gets says why; OSPF across the line only", () => {
  for (const s of seedsOf(EN12)) {
    const T = E.open(EN12, s), v = T.v;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN12.exhibits(T.sim, v));
    const o = out(T, onBr12(T, ["show interfaces Tunnel0", "show crypto isakmp sa", "show crypto ipsec sa", "show ip ospf neighbor", "show ip route " + v.V.hqPub]));
    assert.match(o, /Tunnel0 is \S+, line protocol is down/, s + " the tunnel down");
    if (v.kind === "key") assert.match(o, /MM_KEY_EXCH/, s + " IKE never authenticated"); if (v.kind === "transform") assert.match(o, /QM_IDLE/, s + " IKE up, no IPsec");
    assert.ok(!/FULL\/\S+\s+\S+\s+\S+\s+Tunnel0/.test(o), s + " no neighbour on the tunnel");
    const ev = T.evidence.map((e) => e.id); for (const id of ["tun", "ike", "nbr"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-12: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN12)) {
    const T = E.open(EN12, s), o = EN12.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-12: the branch router's VPN as the records have it, saved, fixes it; OSPF FULL across the tunnel proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN12)) {
    const T = E.open(EN12, s), v = T.v;
    out(T, nbr12(T)); assert.equal(T.proven, false, s + " the neighbours before the fix prove nothing");
    out(T, fix12(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false);
    out(T, onBr12(T, ["show crypto isakmp sa"])); assert.equal(T.proven, false, s + " the IKE SA proves nothing");
    assert.match(out(T, onBr12(T, ["show ip ospf neighbor | exclude Tunnel"])), /FULL\//, s + " the leased line's neighbour FULL"); assert.equal(T.proven, false, s + " the leased line's neighbour alone proves nothing");
    assert.match(out(T, nbr12(T)), /FULL\/\S+\s+\S+\s+\S+\s+Tunnel0/, s + " a neighbour across the tunnel"); assert.equal(T.proven, true, s + " it proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN12.summary(v).cause.length > 60 && EN12.summary(v).fix.length > 40);
  }
});

test("EN-12: the tempting wrong fixes don't: the branch router reloaded, the SAs cleared; the fix unsaved, or the edge router's end changed to match, isn't the fix", () => {
  for (const s of seedsOf(EN12)) {
    const T = E.open(EN12, s), v = T.v, V = v.V;
    out(T, onBr12(T, ["clear crypto isakmp", "reload", ""])); assert.equal(T.fixed, false, s + " cleared and reloaded"); assert.ok(EN12.exhibits(T.sim, v));
    const U = E.open(EN12, s); out(U, fix12(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, nbr12(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    if (v.kind === "key") {   /* the edge router given the branch's new key instead: the tunnel comes up, and the records' key is gone from both */
      const W = E.open(EN12, s), p = W.v.plan; out(W, ["ssh " + p.user + "@" + p.fw.out.edgeIp, p.userPw, "enable", p.secret, "configure terminal", "no crypto isakmp key " + V.key + " address " + V.C.ours, "crypto isakmp key " + v.badKey + " address " + V.C.ours, "end", "copy running-config startup-config", "", "exit"].map(on("sd1")));
      assert.equal(W.fixed, false, s + " the edge router changed to match"); out(W, nbr12(W)); assert.equal(W.proven, false); assert.match(W.partial || "", /isn't as the records have it/, s + " Mason: as the records have it");
    }
  }
});

test("EN-12: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN12, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-12: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN12, 1)) {
    const T = E.open(EN12, s);
    for (const a of nbr12(T).concat(fix12(T), nbr12(T))) E.act(T, a);
    const R = E.restore(EN12, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-12: the brief and every hint never name the right answer, a password or key, or the fix's command", () => {
  for (const s of seedsOf(EN12)) {
    const T = E.open(EN12, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN12.rung1(T.v, T.sim), EN12.rung2(T.v, T.sim), ...EN12.fixHints(T.v, T.sim), EN12.brief(T.v, T.sim).quote, EN12.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw, T.v.V.key, T.v.badKey].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password or key: " + x);
      for (const cmd of ["crypto isakmp key", "transform-set ", "esp-aes 128", "ip route "]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});

/* ------------------------------------------------------------------ EN-13 */
const EN13 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-13");
const esc13 = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/* the technician's secure client: disconnect, then connect again (it takes its settings as it connects) */
const conn13 = (T) => { const R = T.v.R, t = T.v.tech; return [{ t: "vpndisconnect", dev: "rlap" }, { t: "vpnconnect", dev: "rlap", server: R.pub, group: R.alias, user: t.user, pass: t.pw }]; };
const fixLines13 = (v) => v.kind === "split" ? v.desks.map((n) => "no access-list " + v.R.split + " standard permit " + n + " 255.255.255.0").concat(["access-list " + v.R.split + " standard permit " + v.W.campus + " 255.255.0.0"])
  : v.kind === "mask" ? ["no access-list " + v.R.split + " standard permit " + v.W.campus + " 255.255.255.0", "access-list " + v.R.split + " standard permit " + v.W.campus + " 255.255.0.0"]
  : ["no ip local pool " + v.R.pool, "ip local pool " + v.R.pool + " " + v.R.start + "-" + v.R.end + " mask " + v.R.mask];
const fix13 = (T, save) => onFw(T, ["configure terminal"].concat(fixLines13(T.v), ["end"]), save !== false);
const ping13 = (T) => [on("rlap")("ping " + T.v.fs)];

test("EN-13: the fault shows: the secure client connected, the file server's address straight out to the internet or its replies lost; the firewall says why", () => {
  for (const s of seedsOf(EN13)) {
    const T = E.open(EN13, s), v = T.v, x = T.sim.d.rlap.vpn;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN13.exhibits(T.sim, v));
    const ip = out(T, [on("rlap")("ipconfig")]); assert.match(ip, /Ethernet adapter Secure Client:/, s + " connected"); assert.match(ip, new RegExp("IPv4 Address[ .]+: " + esc13(x.ip)), s);
    const tr = out(T, [on("rlap")("tracert -d " + v.fs)]);
    if (v.kind === "pool") { assert.match(tr, new RegExp("^\\s+1\\s.*\\s" + esc13(v.W.out.ip) + "$", "m"), s + " into the tunnel: the firewall first"); assert.ok(x.ip.startsWith(v.svNet.replace(/0$/, "")), s + " an address on the service desk's network (" + x.ip + ")"); }
    else { assert.match(tr, /^\s+1\s.*\s192\.168\.20\.1$/m, s + " straight out: the customer's router first"); assert.ok(x.ip.startsWith(v.R.net.replace(/0$/, "")), s + " an address from the VPN's own pool"); }
    assert.doesNotMatch(out(T, ping13(T)), /Reply from \S+: bytes=/, s + " no replies");
    assert.match(out(T, [on("sd1")("ping " + v.fs)]), /Reply from \S+: bytes=/, s + " HQ's desks reach the file server");
    const fw = out(T, onFw(T, ["show access-list " + v.R.split, "show running-config ip local pool", "show vpn-sessiondb ssl-client"]));
    assert.match(fw, new RegExp("Username     : " + esc13(v.tech.user)), s + " the firewall has the session");
    if (v.kind === "split") for (const n of v.desks) assert.match(fw, new RegExp("standard permit " + esc13(n) + " 255\\.255\\.255\\.0"), s + " a line per desk network");
    if (v.kind === "mask") assert.match(fw, new RegExp("standard permit " + esc13(v.W.campus) + " 255\\.255\\.255\\.0"), s + " the /24 mask");
    if (v.kind === "pool") assert.match(fw, new RegExp("^ip local pool " + v.R.pool + " " + esc13(v.svNet.replace(/0$/, "")) + "200-", "m"), s + " the pool on the service desk's network");
    if (v.kind !== "split") assert.doesNotMatch(fw, new RegExp("standard permit " + esc13(v.desks[0]) + " "), s);
    const ev = T.evidence.map((e) => e.id); for (const id of ["lap", "trace", "fw"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
  }
});

test("EN-13: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN13)) {
    const T = E.open(EN13, s), o = EN13.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-13: the firewall as the records have it, saved, and the laptop connecting again fixes it; a ping from the laptop to the file server proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN13)) {
    const T = E.open(EN13, s), v = T.v;
    out(T, ping13(T)); assert.equal(T.proven, false, s + " a ping before the fix proves nothing");
    out(T, fix13(T)); assert.equal(T.fixed, false, s + " the firewall put right, the laptop still on its old settings (" + v.kind + ")");
    out(T, conn13(T)); assert.equal(T.fixed, true, s + " fixed once the laptop connects again"); assert.equal(T.proven, false);
    out(T, [on("rlap")("ipconfig")]); assert.equal(T.proven, false, s + " ipconfig proves nothing");
    assert.match(out(T, [on("sd1")("ping " + v.fs)]), /Reply from \S+: bytes=/); assert.equal(T.proven, false, s + " a ping from an HQ desk proves nothing: it never touched the tunnel");
    assert.match(out(T, ping13(T)), /Reply from \S+: bytes=/, s + " replies"); assert.equal(T.proven, true, s + " it proves it");
    assert.match(out(T, [on("rlap")("tracert -d " + v.fs)]), new RegExp("^\\s+1\\s.*\\s" + esc13(v.W.out.ip) + "$", "m"), s + " through the tunnel");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN13.summary(v).cause.length > 60 && EN13.summary(v).fix.length > 40);
  }
});

test("EN-13: the tempting wrong fixes don't: the laptop reconnected, the firewall reloaded; everything sent through the tunnel, or the fix unsaved, works today and isn't the fix", () => {
  for (const s of seedsOf(EN13)) {
    const T = E.open(EN13, s), v = T.v;
    out(T, conn13(T)); assert.equal(T.fixed, false, s + " only reconnected"); assert.ok(EN13.exhibits(T.sim, v));
    out(T, onFw(T, ["reload", ""]).concat(conn13(T))); assert.equal(T.fixed, false, s + " reloaded"); assert.ok(EN13.exhibits(T.sim, v));
    const U = E.open(EN13, s); out(U, fix13(U, false).concat(conn13(U))); assert.equal(U.fixed, false, s + " not saved"); out(U, ping13(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    /* fixed and saved, then the whole tunnel tried on top without saving: the saved file is the records', what's running isn't */
    const Z = E.open(EN13, s); out(Z, fix13(Z).concat(onFw(Z, ["configure terminal", "group-policy " + v.R.gp + " attributes", "split-tunnel-policy tunnelall", "exit", "end"], false), conn13(Z)));
    assert.equal(Z.fixed, false, s + " saved right, then changed again and not saved"); out(Z, ping13(Z)); assert.equal(Z.proven, false); assert.match(Z.partial || "", /isn't as the records have it/, s + " Mason: as the records have it");
    if (v.kind !== "pool") {   /* the whole tunnel: it works, and every customer's web traffic now goes the long way round through HQ */
      const X = E.open(EN13, s); out(X, onFw(X, ["configure terminal", "group-policy " + v.R.gp + " attributes", "split-tunnel-policy tunnelall", "exit", "end"], true).concat(conn13(X)));
      assert.equal(X.fixed, false, s + " everything through the tunnel"); out(X, ping13(X)); assert.equal(X.proven, false); assert.match(X.partial || "", /isn't as the records have it/, s + " Mason: as the records have it");
    }
    if (v.kind === "split") {   /* the servers' network added beside the desks': it works, and the list still isn't the campus's block */
      const Y = E.open(EN13, s), sn = v.fs.replace(/\.\d+$/, ".0"); out(Y, onFw(Y, ["configure terminal", "access-list " + v.R.split + " standard permit " + sn + " 255.255.255.0", "end"], true).concat(conn13(Y)));
      assert.equal(Y.fixed, false, s + " the servers' network added"); out(Y, ping13(Y)); assert.equal(Y.proven, false); assert.match(Y.partial || "", /isn't as the records have it/, s);
    }
  }
});

test("EN-13: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN13, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-13: a saved ticket replays exactly, the secure client's disconnect and connect with it", () => {
  for (const s of seedsOf(EN13, 1)) {
    const T = E.open(EN13, s);
    for (const a of ping13(T).concat(fix13(T), conn13(T), ping13(T))) E.act(T, a);
    assert.equal(T.fixed, true);
    const R = E.restore(EN13, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net)); assert.equal(JSON.stringify(R.sim.d.rlap.vpn), JSON.stringify(T.sim.d.rlap.vpn));
  }
});

test("EN-13: the brief and every hint never name the right answer, a password, or the fix's command", () => {
  for (const s of seedsOf(EN13)) {
    const T = E.open(EN13, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan, R = T.v.R;
    const texts = [EN13.rung1(T.v, T.sim), EN13.rung2(T.v, T.sim), ...EN13.fixHints(T.v, T.sim), EN13.brief(T.v, T.sim).quote, EN13.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw].concat(R.techs.map((t) => t.pw)).map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password: " + x);
      for (const cmd of ["standard permit", "255.255.0.0", "255.255.255.0", "ip local pool " + R.pool.toLowerCase() + " ", "split-tunnel-policy", R.start, T.v.W.campus + "/16"]) assert.ok(x.indexOf(cmd.toLowerCase()) < 0, "names " + cmd + ": " + x);
    }
  }
});

/* ------------------------------------------------------------------ EN-14 */
const EN14 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-14");
const dbSsh = (T) => [on("sd1")("ssh ubuntu@" + T.v.dbIp)];
const fix14 = (T) => { const P = T.v.P, f = on("sd1");
  if (T.v.kind === "route") return srv(T, ["cloudctl rtb route add " + P.rtPriv + " --dest " + P.campus + " --target " + P.vgw]);
  if (T.v.kind === "target") return srv(T, ["cloudctl rtb route del " + P.rtPriv + " --dest " + P.campus, "cloudctl rtb route add " + P.rtPriv + " --dest " + P.campus + " --target " + P.vgw]);
  const n = T.sim.net.cloud.sgs[P.sgDb].rules.findIndex((r) => r.from === 22) + 1; return srv(T, ["cloudctl sg rule del " + P.sgDb + " " + n, "cloudctl sg rule add " + P.sgDb + " --proto tcp --port 22 --source " + P.campus]); };

test("EN-14: the fault shows: the database times out over SSH while the web front answers through the same tunnel and the site works; cloudctl says why", () => {
  for (const s of seedsOf(EN14)) {
    const T = E.open(EN14, s), v = T.v, P = v.P;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN14.exhibits(T.sim, v));
    assert.match(out(T, dbSsh(T)), /port 22: Connection timed out/, s + " the database times out");
    assert.match(out(T, [on("sd1")("ssh ubuntu@" + v.webIp)]), /Permission denied \(publickey\)/, s + " the web front answers");
    assert.match(out(T, [on("sd1")("curl -kI https://" + v.webPub)]), /HTTP\/\S+ 200/, s + " the site works");
    const o = out(T, srv(T, ["cloudctl rtb show " + P.rtPriv, "cloudctl sg show " + P.sgDb, "cloudctl instance list"]));
    assert.match(o, new RegExp("^" + esc13(P.db) + "\\s.*running", "m"), s + " the database is running");
    if (v.kind === "route") assert.doesNotMatch(o, new RegExp("^" + esc13(P.campus) + "\\s", "m"), s + " no route for the campus");
    if (v.kind === "target") assert.match(o, new RegExp("^" + esc13(P.campus) + "\\s+" + esc13(P.igw) + "\\s+active", "m"), s + " the campus to the internet gateway");
    if (v.kind === "sg") { assert.match(o, new RegExp("^\\d+\\s+tcp\\s+22\\s+" + esc13(P.sgWeb) + "$", "m"), s + " SSH from the web front's group"); assert.match(o, new RegExp("^" + esc13(P.campus) + "\\s+" + esc13(P.vgw) + "\\s+active", "m"), s + " the table is right"); }
    const ev = T.evidence.map((e) => e.id); for (const id of ["db", "web", "cloud"]) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
    const rec = enterpriseRecords(v, T.sim).find((r) => r[0] === "The cloud (the ticket system)"); assert.ok(rec, s + " the card has the cloud's row");
    for (const x of [P.vgw, P.rtPriv, P.sgDb, P.campus, v.dbIp, v.webIp]) assert.ok(rec[1].indexOf(x) >= 0, s + " the cloud's row names " + x);
  }
});

test("EN-14: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN14)) {
    const T = E.open(EN14, s), o = EN14.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-14: the cloud as the records have it fixes it, at once; SSH from the service desk to the database answering proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN14)) {
    const T = E.open(EN14, s), v = T.v;
    out(T, dbSsh(T)); assert.equal(T.proven, false, s + " a timeout proves nothing");
    out(T, [on("sd1")("ssh ubuntu@" + v.webIp)]); assert.equal(T.proven, false, s + " the web front proves nothing");
    out(T, fix14(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false);
    out(T, [on("sd1")("ssh ubuntu@" + v.webIp)]); assert.equal(T.proven, false, s + " the web front answering proves nothing, even once it's fixed");
    assert.match(out(T, dbSsh(T)), /Permission denied \(publickey\)/, s + " it answers"); assert.equal(T.proven, true, s + " it proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN14.summary(v).cause.length > 60 && EN14.summary(v).fix.length > 40);
  }
});

test("EN-14: the tempting wrong fixes don't: the database restarted, the tunnel cleared; SSH let in from anywhere, or the private subnet put on the public table, works and isn't the fix", () => {
  for (const s of seedsOf(EN14)) {
    const T = E.open(EN14, s), v = T.v, P = v.P, p = v.plan;
    out(T, srv(T, ["cloudctl instance list"])); out(T, ["ssh " + p.user + "@" + p.fw.out.edgeIp, p.userPw, "enable", p.secret, "clear crypto isakmp", "exit"].map(on("sd1")));
    assert.equal(T.fixed, false, s + " the tunnel cleared"); assert.ok(EN14.exhibits(T.sim, v));
    if (v.kind === "sg") {   /* SSH from anywhere: the campus gets in, and so would anything else that ever reached the database */
      const X = E.open(EN14, s); out(X, srv(X, ["cloudctl sg rule add " + P.sgDb + " --proto tcp --port 22 --source 0.0.0.0/0"]));
      assert.equal(X.fixed, false, s + " SSH from anywhere"); out(X, dbSsh(X)); assert.equal(X.proven, false); assert.match(X.partial || "", /isn't as the records have it/, s + " Mason: as the records have it");
    } else {   /* the private subnet moved onto the public table: the campus route is there, and so is the internet */
      const Y = E.open(EN14, s); out(Y, srv(Y, ["cloudctl rtb disassociate " + P.rtPriv + " --subnet " + P.priv.name, "cloudctl rtb associate " + P.rtPub + " --subnet " + P.priv.name]));
      assert.equal(Y.fixed, false, s + " the private subnet on the public table"); out(Y, dbSsh(Y)); assert.equal(Y.proven, false); assert.match(Y.partial || "", /isn't as the records have it/, s);
    }
  }
});

test("EN-14: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN14, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-14: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN14, 1)) {
    const T = E.open(EN14, s);
    for (const a of dbSsh(T).concat(fix14(T), dbSsh(T))) E.act(T, a);
    assert.equal(T.fixed, true);
    const R = E.restore(EN14, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-14: the brief and every hint never name the right answer, a password, or the fix's command", () => {
  for (const s of seedsOf(EN14)) {
    const T = E.open(EN14, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan, P = T.v.P;
    const texts = [EN14.rung1(T.v, T.sim), EN14.rung2(T.v, T.sim), ...EN14.fixHints(T.v, T.sim), EN14.brief(T.v, T.sim).quote, EN14.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password: " + x);
      for (const cmd of ["route add", "route del", "rule add", "rule del", "--target", "--source", P.vgw, P.igw, P.campus]) assert.ok(x.indexOf(cmd.toLowerCase()) < 0, "names " + cmd + ": " + x);
    }
  }
});

/* ------------------------------------------------------------------ EN-15 */
const EN15 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-15");
const onDc = (T, addr, lines, save) => { const p = T.v.plan, f = on("sd1"); return [f("ssh " + p.user + "@" + addr), f(p.userPw), f("enable"), f(p.secret)].concat(lines.map(f), save ? [f("copy running-config startup-config"), f("")] : [], [f("exit")]); };
const rt15 = (T) => onDc(T, T.v.leafAddr, ["show ip route"]);
const fix15 = (T, save) => onDc(T, T.v.kind === "spine" ? T.v.spineAddr : T.v.leafAddr, ["configure terminal", "interface " + T.v.port, T.v.kind === "cost" ? "no ip ospf cost" : "no ip mtu", "end"], save !== false);
const two15 = (o, v) => new RegExp("^O\\s+" + esc13(v.farNet) + "/24 \\[110/(\\d+)\\] via [\\d.]+, \\S+\\n\\s+\\[110/\\1\\] via ", "m").test(o);

test("the layer 3 switch answers show ip interface for one interface: a routed port's address and MTU; a layer 2 port does no IP; brief as before", () => {
  const T = E.open(EN15, seeds[0]), v = T.v;
  const [a, b, c, d, e] = ["show ip interface " + v.leafPort, "show ip interface gi0/5", "show ip interface brief", "show ip interface vlan 1", "show ip interface gi0/99"].map((l) => out(T, onDc(T, v.leafAddr, [l])));
  assert.match(a, new RegExp("^" + v.leafPort + " is up, line protocol is up$", "m")); assert.match(a, /^  Internet address is [\d.]+\/30$/m); assert.match(a, /^  MTU is \d+ bytes$/m);
  assert.match(b, /^GigabitEthernet0\/5 is administratively down, line protocol is down\n  Internet protocol processing disabled$/m);
  assert.match(c, /^Interface\s+IP-Address\s+OK\? Method Status\s+Protocol$/m); assert.match(d, /^Vlan1 is /m); assert.match(e, /% Invalid input/);
});

test("EN-15: the fault shows: the leaf has one path to the rest of the hall; a neighbour stuck in EXSTART, or both FULL with one dearer; the link's ends say why", () => {
  for (const s of seedsOf(EN15)) {
    const T = E.open(EN15, s), v = T.v;
    assert.equal(T.seed, s, s + " opens on the enterprise asked for (" + v.kind + ")"); assert.ok(EN15.exhibits(T.sim, v));
    const rt = out(T, rt15(T)); assert.ok(!two15(rt, v), s + " one path"); assert.match(rt, new RegExp("^O\\s+" + esc13(v.farNet) + "/24 \\[110/\\d+\\] via [\\d.]+, \\S+$", "m"), s);
    const nb = out(T, onDc(T, v.leafAddr, ["show ip ospf neighbor"]));
    if (v.kind === "cost") assert.equal((nb.match(/FULL\//g) || []).length, 2, s + " both FULL"); else { assert.match(nb, new RegExp("EXSTART/\\S+\\s+\\S+\\s+\\S+\\s+" + v.leafPort + "$", "m"), s + " EXSTART on the link"); assert.equal((nb.match(/FULL\//g) || []).length, 1, s); }
    const lf = out(T, onDc(T, v.leafAddr, ["show ip interface " + v.leafPort, "show running-config"])), sp = out(T, onDc(T, v.spineAddr, ["show ip interface " + v.spinePort]));
    assert.match(lf, new RegExp("MTU is " + (v.kind === "leaf" ? 9000 : 1500) + " bytes"), s + " the leaf's end"); assert.match(sp, new RegExp("MTU is " + (v.kind === "spine" ? 9000 : 1500) + " bytes"), s + " the spine's end");
    if (v.kind === "cost") assert.match(lf, /^ ip ospf cost 100$/m, s + " the cost in the leaf's configuration");
    assert.match(out(T, [on("sd1")("ping " + v.hostIp)]), /Reply from \S+: bytes=/, s + " the VM host reachable now, through the other spine");
    const ev = T.evidence.map((e) => e.id); for (const id of ["route", "nbr"].concat(v.kind === "spine" ? [] : ["cfg"])) assert.ok(ev.indexOf(id) >= 0, s + " the notebook has " + id + " (" + ev.join(" ") + ")");
    if (v.kind === "spine") { out(T, onDc(T, v.spineAddr, ["show ip interface " + v.spinePort])); assert.ok(T.evidence.some((e) => e.id === "cfg"), s + " cfg from the spine"); }
    const rec = enterpriseRecords(v, T.sim).find((r) => r[0] === "The data hall (spine and leaf)"); assert.ok(rec, s + " the card has the data hall's row");
    for (const x of [v.leafAddr, v.spineAddr, "default MTU (1500)", "OSPF's own cost"]) assert.ok(rec[1].indexOf(x) >= 0, s + " the data hall's row names " + x);
  }
});

test("EN-15: the board is one right answer and five near misses, each with its reason", () => {
  for (const s of seedsOf(EN15)) {
    const T = E.open(EN15, s), o = EN15.options(T.v, T.sim);
    assert.equal(o.length, 6); assert.equal(o.filter((x) => x.right).length, 1); assert.ok(o.filter((x) => !x.right).every((x) => x.why && x.why.length > 30));
    assert.equal(new Set(o.map((x) => x.id)).size, 6); assert.equal(o.find((x) => x.right).id, "right"); assert.ok(!o.some((x) => !x.right && x.id === T.v.kind));
  }
});

test("EN-15: the fabric as the records have it, saved, fixes it; the leaf's routing table with two equal paths proves it; a right diagnosis solves it", () => {
  for (const s of seedsOf(EN15)) {
    const T = E.open(EN15, s), v = T.v;
    out(T, rt15(T)); assert.equal(T.proven, false, s + " one path proves nothing");
    out(T, fix15(T)); assert.equal(T.fixed, true, s + " fixed (" + v.kind + ")"); assert.equal(T.proven, false);
    out(T, onDc(T, v.leafAddr, ["show ip ospf neighbor"])); assert.equal(T.proven, false, s + " the neighbours prove nothing");
    out(T, onDc(T, v.leafAddr, ["show ip route | include " + v.farNet])); assert.equal(T.proven, false, s + " one line of the table (the first path only) proves nothing");
    assert.ok(two15(out(T, rt15(T)), v), s + " two paths"); assert.equal(T.proven, true, s + " it proves it");
    E.guess(T, "right"); assert.equal(T.solved, true);
    assert.ok(EN15.summary(v).cause.length > 60 && EN15.summary(v).fix.length > 40);
  }
});

test("EN-15: the tempting wrong fixes don't: the leaf reloaded, OSPF cleared; the other end matched to 9000, or the fix unsaved, works and isn't the fix", () => {
  for (const s of seedsOf(EN15)) {
    const T = E.open(EN15, s), v = T.v;
    out(T, onDc(T, v.leafAddr, ["clear ip ospf process", "y", "reload", ""])); assert.equal(T.fixed, false, s + " cleared and reloaded"); assert.ok(EN15.exhibits(T.sim, v), s + " still one path");
    const U = E.open(EN15, s); out(U, fix15(U, false)); assert.equal(U.fixed, false, s + " not saved"); out(U, rt15(U)); assert.equal(U.proven, false); assert.match(U.partial || "", /saved configuration still has/, s + " Mason: not saved");
    /* fixed and saved, then an equal cost tried on both uplinks without saving: still two equal paths, the saved file the records', what's running not */
    const Z = E.open(EN15, s); out(Z, fix15(Z).concat(onDc(Z, v.leafAddr, ["configure terminal"].concat(v.P.up.flatMap((n) => ["interface GigabitEthernet0/" + n, "ip ospf cost 5"]), ["end"]), false)));
    assert.equal(Z.fixed, false, s + " saved right, then changed again and not saved"); assert.ok(two15(out(Z, rt15(Z)), v), s + " two paths"); assert.equal(Z.proven, false); assert.match(Z.partial || "", /isn't as the records have it/, s + " Mason: as the records have it");
    if (v.kind !== "cost") {   /* the other end raised to 9000 to match: the neighbours finish, both paths come back, and the fabric isn't the records' */
      const X = E.open(EN15, s), oth = v.kind === "leaf" ? [v.spineAddr, v.spinePort] : [v.leafAddr, v.leafPort];
      out(X, onDc(X, oth[0], ["configure terminal", "interface " + oth[1], "ip mtu 9000", "end"], true)); assert.equal(X.fixed, false, s + " both ends at 9000");
      assert.ok(two15(out(X, rt15(X)), v), s + " two paths"); assert.equal(X.proven, false); assert.match(X.partial || "", /isn't as the records have it/, s + " Mason: as the records have it");
    } else {   /* the same cost put on the other uplink too: equal again, and not the records' */
      const Y = E.open(EN15, s), o2 = v.leafPort.replace(/\d+$/, (n) => (n === v.P.up[0] ? v.P.up[1] : v.P.up[0]));
      out(Y, onDc(Y, v.leafAddr, ["configure terminal", "interface " + o2, "ip ospf cost 100", "end"], true)); assert.equal(Y.fixed, false, s + " both uplinks at cost 100");
      assert.ok(two15(out(Y, rt15(Y)), v), s + " two paths"); assert.equal(Y.proven, false); assert.match(Y.partial || "", /isn't as the records have it/, s);
    }
  }
});

test("EN-15: the ladder climbs 0, 0, rung 1, rung 2, then narrows to two after a reset, for ever", () => {
  const T = E.open(EN15, seeds[0]), wrongs = T.opts.filter((o) => !o.right).map((o) => o.id);
  assert.equal(E.guess(T, wrongs[0]).rung, 0); assert.equal(E.guess(T, wrongs[1]).rung, 0);
  assert.equal(E.guess(T, wrongs[2]).rung, 1); assert.equal(E.guess(T, wrongs[3]).rung, 2);
  E.resetBoard(T); assert.equal(E.guess(T, wrongs[4]).rung, 3);
  const L = E.live(T); assert.equal(L.length, 2); assert.ok(L.some((o) => o.right)); assert.ok(T.struck.every((x) => x.why));
});

test("EN-15: a saved ticket replays exactly", () => {
  for (const s of seedsOf(EN15, 1)) {
    const T = E.open(EN15, s);
    for (const a of rt15(T).concat(fix15(T), rt15(T))) E.act(T, a);
    assert.equal(T.fixed, true);
    const R = E.restore(EN15, JSON.parse(JSON.stringify(E.save(T))));
    assert.equal(R.fixed, T.fixed); assert.deepEqual(R.evidence, T.evidence); assert.equal(R.proven, T.proven);
    assert.equal(JSON.stringify(R.sim.net), JSON.stringify(T.sim.net));
  }
});

test("EN-15: the brief and every hint never name the right answer, a password, or the fix's command", () => {
  for (const s of seedsOf(EN15)) {
    const T = E.open(EN15, s), right = T.opts.find((o) => o.right).text.toLowerCase(), p = T.v.plan;
    const texts = [EN15.rung1(T.v, T.sim), EN15.rung2(T.v, T.sim), ...EN15.fixHints(T.v, T.sim), EN15.brief(T.v, T.sim).quote, EN15.mason].map((x) => x.toLowerCase());
    for (const x of texts) {
      assert.ok(x.indexOf(right) < 0, x);
      for (const bad of [p.secret, p.console, p.userPw, p.srv.pw].map((b) => b.toLowerCase())) assert.ok(x.indexOf(bad) < 0, "names a password: " + x);
      for (const cmd of ["ip mtu", "no ip", "ospf cost", "9000", "cost 100", T.v.port.toLowerCase(), T.v.leafPort.toLowerCase(), T.v.spinePort.toLowerCase()]) assert.ok(x.indexOf(cmd) < 0, "names " + cmd + ": " + x);
    }
  }
});
