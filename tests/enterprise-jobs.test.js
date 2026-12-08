/* Level 5 build mode: the enterprise's work orders (js/build/enterprise.js), worked on the gear's own command lines over SSH from a desk
   PC and on the file server's Linux console. Each: the work still to do for the real reason; the solution passing every line; the
   tempting wrong ways each failing their own line for their own cause; other right ways passing; replay; the help never naming a
   password or an address. */
import test from "node:test";
import assert from "node:assert/strict";
import { ENTERPRISE_JOBS, GEAR, gearAddr } from "../js/build/enterprise.js";
import * as B from "../js/build/engine.js";
import * as SV from "../js/net/svc.js";
import * as MON from "../js/net/mon.js";
import * as RT from "../js/net/rtcli.js";
import { exec } from "../js/net/cmd.js";
import * as FW from "../js/net/fwcli.js";
const N = Number(process.env.SEEDS || 3);
const EJ1 = ENTERPRISE_JOBS.find((d) => d.id === "EN-J1");
const seeds = Array.from({ length: N }, (_, i) => 15000 + i * 7919);
const line = (J, id) => { const e = B.evaluate(J.def.reqs.find((q) => q.id === id), J.sim, J.v); return Object.assign(e, { cause: e.real ? e.real.id : null }); };
const run = (J, acts) => { for (const a of acts) B.act(J, a); return J; };
const L = (l, text) => (text == null ? { t: "cmd", dev: "fsrv", line: l, cli: true } : { t: "cmd", dev: "fsrv", line: l, cli: true, text });
const login = (J) => ["", J.v.plan.srv.user, J.v.plan.srv.pw].map((l) => L(l));
const nano = (J, path, text) => [L("sudo nano " + path), L(J.v.plan.srv.pw), L("^O", text), L("^X")];
const gear = (J, id, lines, save = true) => { const p = J.v.plan; return ["ssh " + p.user + "@" + gearAddr(p, id), p.userPw, "enable", p.secret, "configure terminal"].concat(lines, ["end"], save ? ["copy running-config startup-config", ""] : [], ["exit"]).map((l) => ({ t: "cmd", dev: "sd1", line: l })); };
const allowOf = (p, bits) => "allow " + (bits === 24 ? p.vlans.mgmt.net + "/24" : p.srv.fsrv.ip.split(".").slice(0, 2).join(".") + ".0.0/16");
const chronyWith = (extra) => SV.CHRONY_DEFAULT.replace("# Log files location.", extra + "\n\n# Log files location.");
const UDP = SV.RSYSLOG_DEFAULT.replace('#module(load="imudp")\n#input(type="imudp" port="514")', 'module(load="imudp")\ninput(type="imudp" port="514")');
/* the walk-through, with one part of it swapped for something else */
const solveWith = (J, swap) => { const acts = EJ1.solve(J.v); return swap ? swap(acts) : acts; };

test("EN-J1 starts with its work still to do, for the real reason; the walk-through passes every line", () => {
  for (const s of seeds) {
    let J = B.open(EJ1, s), c = B.check(J);
    for (const r of c.res) { if (EJ1.already.indexOf(r.id) >= 0) assert.ok(r.ok, s + " " + r.id + " met before any work"); else { assert.equal(r.ok, false, s + " " + r.id); assert.ok(r.ev && r.ev.length > 10); } }
    assert.equal(line(J, "serve").cause, "noallow"); assert.equal(line(J, "sync").cause, "none"); assert.equal(line(J, "listen").cause, "none"); assert.equal(line(J, "send").cause, "nohost");
    J = run(B.open(EJ1, s), EJ1.solve(J.v)); c = B.check(J);
    for (const r of c.res) assert.ok(r.ok, s + " " + r.id + " not met after the walk-through: " + r.ev);
    assert.equal(J.done, true);
    for (const id of GEAR) { const n = SV.ntpState(J.sim, id); assert.ok(n.synced && n.ref === J.v.plan.srv.fsrv.ip, s + " " + id + " synchronized to the file server"); }
  }
});

test("EN-J1: the gear's own view: show ntp status, show clock and show logging say what the network says; the server's log and chrony's clients agree", () => {
  const J = run(B.open(EJ1, seeds[0]), EJ1.solve(B.open(EJ1, seeds[0]).v)), p = J.v.plan, fs = p.srv.fsrv.ip;
  const out = (acts) => acts.map((a) => (B.act(J, a) || {}).out || "").join("");
  const o = out(gear(J, "acc2", ["do show ntp status", "do show clock", "do show logging", "do send log 6 from the bench"], false));
  assert.match(o, new RegExp("Clock is synchronized, stratum 3, reference is " + fs.replace(/\./g, "\\.")));
  assert.match(o, /^\d\d:\d\d:\d\d\.\d{3} UTC Sun Nov 22 2026$/m, "the clock is the network's, not marked *");
  assert.match(o, new RegExp("Logging to " + fs.replace(/\./g, "\\.") + "  \\(udp port 514")); assert.match(o, /Trap logging: level informational/);
  const sys = out([L("tail -n 3 /var/log/syslog"), L("sudo chronyc clients")]);
  assert.match(sys, new RegExp(p.sw.acc2.ip.replace(/\./g, "\\.") + " \\d+: Nov 22 [0-9:.]+: %SYS-6-USERLOG_INFO: Message from tty2\\(user id: \\): from the bench"), "send log 6 reached the server, under the switch's address");
  assert.match(sys, new RegExp("^" + p.sw.acc2.ip.replace(/\./g, "\\.") + "\\s+12", "m"), "chronyc clients lists the switch");
  /* a switch with no time server: its own count since boot, marked as not authoritative */
  const K = B.open(EJ1, seeds[0]), k = (K.v.plan), o2 = gear(K, "acc1", ["do show clock", "do show ntp status"], false).map((a) => (B.act(K, a) || {}).out || "").join("");
  assert.match(o2, /^\*\d\d:\d\d:\d\d\.\d{3} UTC Mon Mar 1 1993$/m); assert.match(o2, /%NTP is not enabled\./);
});

test("EN-J1: the tempting wrong ways each fail their own line for their own cause", () => {
  for (const s of seeds.slice(0, 2)) {
    const o = () => B.open(EJ1, s), p = o().v.plan, fs = p.srv.fsrv.ip;
    /* chrony allowing only the management network: the distribution switches, the cores, the Annex core and the router are refused */
    let J = run(o(), solveWith(o(), (a) => a.map((x) => x.text && /allow /.test(x.text) ? Object.assign({}, x, { text: chronyWith(allowOf(p, 24)) }) : x)));
    assert.equal(line(J, "serve").cause, "narrow", s + " a /24"); assert.equal(line(J, "sync").cause, "refused");
    /* the allow written but chrony never restarted */
    J = run(o(), solveWith(o(), (a) => a.filter((x) => x.line !== "sudo systemctl restart chrony")));
    assert.equal(line(J, "serve").cause, "stale", s + " not restarted"); assert.equal(line(J, "sync").cause, "refused");
    /* TCP reception uncommented instead of UDP */
    J = run(o(), solveWith(o(), (a) => a.map((x) => x.text && /imudp/.test(x.text) && x.dev === "fsrv" && x.line === "^O" && /input\(type="imudp"/.test(x.text) ? Object.assign({}, x, { text: SV.RSYSLOG_DEFAULT.replace('#module(load="imtcp")\n#input(type="imtcp" port="514")', 'module(load="imtcp")\ninput(type="imtcp" port="514")') }) : x)));
    assert.equal(line(J, "listen").cause, "tcp", s + " TCP"); assert.equal(line(J, "send").cause, "nothing");
    /* rsyslog's file right, rsyslog not restarted */
    J = run(o(), solveWith(o(), (a) => a.filter((x) => x.line !== "sudo systemctl restart rsyslog")));
    assert.equal(line(J, "listen").cause, "stale", s + " rsyslog not restarted"); assert.equal(line(J, "send").cause, "nothing");
    /* the gear pointed at the file server's backup address */
    J = run(o(), solveWith(o(), (a) => a.map((x) => x.line === "ntp server " + fs ? Object.assign({}, x, { line: "ntp server " + p.srv.fsrv.bip }) : x)));
    assert.equal(line(J, "sync").cause, "wrong", s + " the backup address");
    /* the edge router told where to log before the server listened, and nothing logged since: its line is gone */
    const block = (acts, id) => { const k = acts.findIndex((x) => x.dev === "sd1" && x.line === "ssh " + p.user + "@" + gearAddr(p, id)); return [k, 12]; };
    J = o(); run(J, gear(J, "edge", ["ntp server " + fs, "logging host " + fs])); run(J, solveWith(J, (a) => { const [k, n] = block(a, "edge"); return a.filter((x, i) => i < k || i >= k + n); }));
    assert.equal(line(J, "send").cause, "nothing", s + " logged before the server listened");
    run(J, gear(J, "edge", ["do send log 6 a test line"], false)); assert.equal(line(J, "send").ok, true, s + " a line sent once both ends are ready arrives");
    /* a trap level of errors: the configuration change never goes */
    J = run(o(), solveWith(o(), (a) => { const [k] = block(a, "acc3"); return a.slice(0, k + 5).concat([{ t: "cmd", dev: "sd1", line: "logging trap errors" }], a.slice(k + 5)); }));
    assert.equal(line(J, "send").cause, "trap", s + " trap errors");
    /* one device left unsaved */
    J = run(o(), solveWith(o(), (a) => { const k = a.findIndex((x) => x.line === "ntp server " + fs); return a.filter((x, i) => !(i > k && i < k + 5 && x.line === "copy running-config startup-config")); }));
    assert.equal(line(J, "saved").ok, false, s + " unsaved");
  }
});

test("EN-J1: more wrong ways: a service stopped, the server's own clock lost, another port, the wrong log host, a deny line, the provider down; the trap level and send log's level; the running configuration", () => {
  const s = seeds[0], o = () => B.open(EJ1, s), p = o().v.plan, fs = p.srv.fsrv.ip;
  const sudo = (J, l) => { const r = B.act(J, L(l)); if (/\[sudo\] password/.test((r && r.out) || "")) B.act(J, L(J.v.plan.srv.pw)); };
  const done = () => run(o(), EJ1.solve(o().v));
  const chronyText = (x) => x.text && x.line === "^O" && /^allow /m.test(x.text), rsysText = (x) => x.text && x.line === "^O" && /input\(type="imudp"/.test(x.text);
  /* chrony stopped after the work: the server serves no time, and the gear's requests go unanswered */
  let J = done(); sudo(J, "sudo systemctl stop chrony");
  assert.equal(line(J, "serve").cause, "stopped", "chrony stopped"); assert.equal(line(J, "sync").cause, "wrong", "nothing answers on 123");
  /* rsyslog stopped */
  J = done(); sudo(J, "sudo systemctl stop rsyslog"); assert.equal(line(J, "listen").cause, "stopped", "rsyslog stopped");
  /* chrony's pool lines commented out: the server has no time of its own to give */
  J = run(o(), solveWith(o(), (a) => a.map((x) => chronyText(x) ? Object.assign({}, x, { text: chronyWith(allowOf(p, 16)).replace(/^pool /gm, "#pool ") }) : x)));
  assert.equal(line(J, "serve").cause, "nosync", "no sources"); assert.equal(line(J, "sync").cause, "unsynced");
  /* the provider down: the server loses the internet's time, and so does everything taking time from it */
  J = done(); J.sim.net.isp.outage = true;
  assert.equal(line(J, "serve").cause, "nosync", "the provider down"); assert.equal(line(J, "sync").cause, "unsynced");
  /* rsyslog listening on another port */
  J = run(o(), solveWith(o(), (a) => a.map((x) => rsysText(x) ? Object.assign({}, x, { text: UDP.replace('input(type="imudp" port="514")', 'input(type="imudp" port="10514")') }) : x)));
  assert.equal(line(J, "listen").cause, "port", "port 10514"); assert.equal(line(J, "send").cause, "nothing");
  /* one switch logging to the file server's backup address instead */
  J = done(); run(J, gear(J, "acc2", ["no logging host " + fs, "logging host " + p.srv.fsrv.bip]));
  assert.equal(line(J, "send").cause, "wronghost", "the backup address");
  /* chrony allowing the campus but denying the management network */
  J = run(o(), solveWith(o(), (a) => a.map((x) => chronyText(x) ? Object.assign({}, x, { text: chronyWith(allowOf(p, 16) + "\ndeny " + p.vlans.mgmt.net + "/24") }) : x)));
  assert.equal(line(J, "serve").cause, "narrow", "a deny line"); assert.equal(line(J, "sync").cause, "refused");
  /* the trap level: at errors, neither a change to the configuration nor an informational line goes; back at informational, the change does */
  J = done(); const src3 = SV.pathFrom(J.sim, "acc3", fs).src, from3 = () => J.sim.d.fsrv.lx.syslog.filter((l) => l.split(" ")[3] === src3).length, n3 = from3();
  run(J, gear(J, "acc3", ["logging trap errors", "do send log 6 an informational line"], false)); assert.equal(from3(), n3, "nothing sent at trap errors");
  run(J, gear(J, "acc3", ["logging trap informational"], false)); assert.equal(from3(), n3 + 1, "the change to the configuration sent once back at informational");
  /* send log with no level is debugging, under the trap level; with level 6 it goes */
  J = done(); run(J, gear(J, "acc2", ["do send log hello from the bench", "do send log 6 hello again"], false));
  assert.ok(!J.sim.d.fsrv.lx.syslog.some((l) => /hello from the bench/.test(l)), "send log with no level stays on the switch"); assert.ok(J.sim.d.fsrv.lx.syslog.some((l) => /USERLOG_INFO: .*hello again/.test(l)), "send log 6 arrives");
  /* the running configuration says it: a switch and the edge router */
  const show = (id) => gear(J, id, ["do show running-config | include ntp", "do show running-config | include logging"], false).map((a) => (B.act(J, a) || {}).out || "").join("");
  for (const id of ["acc1", "edge"]) { const out = show(id); assert.match(out, new RegExp("^ntp server " + fs.replace(/\./g, "\\.") + "$", "m"), id + " ntp server"); assert.match(out, new RegExp("^logging host " + fs.replace(/\./g, "\\.") + "$", "m"), id + " logging host"); }
  /* and saved: a switch that has them taken off without saving gets them back from what it saved when its power is cut (a save that left them
     out would pass every line above, and the switch would come back without them) */
  J = done(); run(J, gear(J, "acc2", ["no ntp server " + fs, "no logging host " + fs], false));
  assert.equal(line(J, "sync").cause, "none", "taken off acc2, not saved"); assert.ok(!(J.sim.d.acc2.sw.logHosts || []).length, "the log host off acc2");
  B.act(J, { t: "power", dev: "acc2" });
  assert.equal(line(J, "sync").ok, true, "back after the power cut: the saved time server"); assert.deepEqual(J.sim.d.acc2.sw.logHosts, [fs], "the saved log host back");
});

test("EN-J1: other right ways pass: allow for the whole network spelled out per subnet, rsyslog's old-style lines, logging <address>, a test line by hand", () => {
  const s = seeds[0], o = () => B.open(EJ1, s), p = o().v.plan, fs = p.srv.fsrv.ip, b2 = fs.split(".").slice(0, 2).join(".");
  const OLD = SV.RSYSLOG_DEFAULT.replace('#module(load="imudp")\n#input(type="imudp" port="514")', '$ModLoad imudp\n$UDPServerRun 514');
  const J = run(o(), solveWith(o(), (a) => a.map((x) => x.text && /^allow /m.test(x.text) ? Object.assign({}, x, { text: chronyWith("allow " + b2 + ".0.0/17\nallow " + b2 + ".128.0/17") }) : x.text && /input\(type="imudp"/.test(x.text) ? Object.assign({}, x, { text: OLD }) : x.line === "logging host " + fs ? Object.assign({}, x, { line: "logging " + fs }) : x)));
  for (const r of B.check(J).res) assert.ok(r.ok, r.id + ": " + r.ev);
});

test("EN-J1: rungs and the ladder; a saved job replays exactly; the help never names a password or an address", () => {
  const J = B.open(EJ1, seeds[0]), p = J.v.plan;
  const texts = [].concat(...EJ1.reqs.map((q) => [q.text, q.rung1(J.v, J.sim), q.rung2(J.v, J.sim), q.ok(J.v, J.sim)]), [EJ1.mason, EJ1.brief(J.v).quote]).map((x) => String(x).toLowerCase());
  for (const t of texts) { for (const bad of [p.secret, p.userPw, p.srv.pw, p.srv.fsrv.ip, p.srv.fsrv.ip.split(".").slice(0, 2).join(".")].map((x) => String(x).toLowerCase())) assert.ok(t.indexOf(bad) < 0, "names " + bad + ": " + t); }
  const U = run(B.open(EJ1, seeds[0]), EJ1.solve(J.v).slice(0, 40));
  const R = B.restore(EJ1, JSON.parse(JSON.stringify(B.save(U))));
  assert.equal(JSON.stringify(R.sim.net), JSON.stringify(U.sim.net));
});

/* ---------------------------------------------------------------- EN-J2, watching the network: SNMPv3 and a mirrored port */
const EJ2 = ENTERPRISE_JOBS.find((d) => d.id === "EN-J2");
const solve2 = (J, swap) => { const acts = EJ2.solve(J.v); return swap ? swap(acts) : acts; };
/* the SSH block typed to one device in the walk-through: from its ssh to the exit after its save */
const blk = (acts, p, id) => { const k = acts.findIndex((x) => x.dev === "sd1" && x.line === "ssh " + p.user + "@" + gearAddr(p, id)); const c = acts.findIndex((x, i) => i > k && x.line === "copy running-config startup-config"); return [k, c + 2]; };
const inBlk = (acts, p, id, f) => { const [k, e] = blk(acts, p, id); return acts.map((x, i) => (i >= k && i <= e ? f(x) : x)).filter(Boolean); };
const sayOut = (J, acts) => acts.map((a) => (B.act(J, a) || {}).out || "").join("");
const srvLines = (J, lines) => ["", J.v.plan.srv.user, J.v.plan.srv.pw].concat(lines).map((l) => L(l));

test("EN-J2 starts with its work still to do, for the real reason; the walk-through passes every line", () => {
  for (const s of seeds.slice(0, Math.max(1, N - 1))) {
    let J = B.open(EJ2, s), c = B.check(J);
    for (const r of c.res) { if (EJ2.already.indexOf(r.id) >= 0) assert.ok(r.ok, s + " " + r.id + " met before any work"); else { assert.equal(r.ok, false, s + " " + r.id); assert.ok(r.ev && r.ev.length > 10); } }
    assert.equal(line(J, "v2c").cause, "rw"); assert.equal(line(J, "v3").cause, "nogroup"); assert.equal(line(J, "polled").cause, "notyet");
    assert.equal(line(J, "traps").cause, "nohost"); assert.equal(line(J, "mirror").cause, "nocable"); assert.equal(line(J, "capture").cause, "down");
    const pv = sayOut(J, srvLines(J, ["snmpget -v2c -c public " + gearAddr(J.v.plan, "acc2") + " sysName.0", "snmpget -v2c -c not-the-community " + gearAddr(J.v.plan, "acc2") + " sysName.0", "exit"]));
    assert.match(pv, /SNMPv2-MIB::sysName\.0 = STRING: /, "the old community answers"); assert.match(pv, /Timeout: No Response from /, "a wrong one gets no answer at all");
    J = run(B.open(EJ2, s), EJ2.solve(J.v)); c = B.check(J);
    for (const r of c.res) assert.ok(r.ok, s + " " + r.id + " not met after the walk-through: " + r.ev);
    assert.equal(J.done, true);
  }
});

test("EN-J2: the gear's and the server's own view: show snmp, the running configuration without the user, the mirror and its port, Net-SNMP's answers and errors, tcpdump's", () => {
  const J = run(B.open(EJ2, seeds[0]), EJ2.solve(B.open(EJ2, seeds[0]).v)), p = J.v.plan, M = p.mon, fs = p.srv.fsrv.ip, esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  /* each command's own output, on one device, over SSH from the service desk PC */
  const showOn = (id, cmds) => { const D = (l) => (B.act(J, { t: "cmd", dev: "sd1", line: l }) || {}).out || ""; ["ssh " + p.user + "@" + gearAddr(p, id), p.userPw, "enable", p.secret].forEach(D); const o = cmds.map(D); D("exit"); return o; };
  const [su, sg, sh, rc, ms, st] = showOn("acc1", ["show snmp user", "show snmp group", "show snmp host", "show running-config | include snmp|monitor", "show monitor session all", "show interfaces status"]), a1 = [su, sg, sh, ms, st].join("\n");
  assert.match(a1, new RegExp("User name: " + esc(M.user) + "[\\s\\S]*Authentication Protocol: SHA\\nPrivacy Protocol: AES128\\nGroup-name: " + esc(M.group)));
  assert.match(a1, new RegExp("groupname: " + esc(M.group) + "\\s+security model:v3 priv"));
  assert.match(a1, new RegExp("Notification host: " + esc(fs) + "\\tudp-port: 162\\ttype: inform\\nuser: " + esc(M.user) + "\\tsecurity model: v3 priv"));
  assert.match(rc, new RegExp("^snmp-server group " + esc(M.group) + " v3 priv$", "m")); assert.match(rc, new RegExp("^snmp-server host " + esc(fs) + " informs version 3 priv " + esc(M.user) + "$", "m"));
  assert.match(rc, /^snmp-server enable traps config$/m); assert.ok(!/snmp-server user|snmp-server community/.test(rc), "the user never shows in the running configuration, and no community is left");
  assert.match(rc, new RegExp("^monitor session 1 source interface Gi0/" + M.src + "$", "m")); assert.match(rc, new RegExp("^monitor session 1 destination interface Gi0/" + M.dst + "$", "m"));
  assert.match(a1, new RegExp("Source Ports\\s+:\\n\\s+Both\\s+: Gi0/" + M.src + "\\nDestination Ports\\s+: Gi0/" + M.dst));
  assert.match(a1, new RegExp("^Gi0/" + M.dst + "\\s.*\\smonitoring\\s", "m"), "the mirror's port says monitoring");
  const v3 = "snmpget -v3 -l authPriv -u " + M.user + " -a SHA -A " + M.authPw + " -x AES -X " + M.privPw + " ", ad = gearAddr(p, "acc2");
  const sv = sayOut(J, srvLines(J, [v3 + ad + " sysName.0", "snmpwalk -v3 -l authPriv -u " + M.user + " -a SHA -A " + M.authPw + " -x AES -X " + M.privPw + " " + gearAddr(p, "edge") + " system",
    "snmpget -v2c -c public " + ad + " sysName.0", "snmpget -v3 -l authPriv -u " + M.user + " -a SHA -A wrong-passphrase -x AES -X " + M.privPw + " " + ad + " sysName.0",
    "snmpget -v3 -l authPriv -u " + M.user + " -a SHA -A " + M.authPw + " -x AES -X wrong-passphrase " + ad + " sysName.0", "snmpget -v3 -l authNoPriv -u " + M.user + " -a SHA -A " + M.authPw + " " + ad + " sysName.0",
    "snmpget -v3 -l authPriv -u nobody -a SHA -A " + M.authPw + " -x AES -X " + M.privPw + " " + ad + " sysName.0", "sudo tcpdump -i eno3 -n -c 3 -w servicedesk.pcap", p.srv.pw, "ls -l /tmp", "cat " + M.file, "tcpdump -n -r " + M.file + " host 8.8.8.8"]));
  assert.match(sv, /SNMPv2-MIB::sysName\.0 = STRING: \S+\.rafiki-it\.lan/); assert.match(sv, /SNMPv2-MIB::sysDescr\.0 = STRING: BR-4200 Network Operating System/); assert.match(sv, /DISMAN-EVENT-MIB::sysUpTimeInstance = Timeticks: \(\d+\) \d+ days?, \d+:\d\d:\d\d\.\d\d/);
  assert.match(sv, new RegExp("Timeout: No Response from " + esc(ad) + "\\."), "public is gone: no answer"); assert.match(sv, /snmpget: Authentication failure \(incorrect password, community or key\)/); assert.match(sv, /snmpget: Decryption error/);
  assert.match(sv, /Reason: authorizationError \(access denied to that object\)/, "authNoPriv against a group that requires priv"); assert.match(sv, /snmpget: Unknown user name/);
  assert.match(sv, /tcpdump: servicedesk\.pcap: Permission denied/, "tcpdump writes as its own user: not into a home folder");
  assert.match(sv, /-rw-r--r-- 1 tcpdump tcpdump \d+ Nov 22 [\d:]+ servicedesk\.pcap/); assert.match(sv, /is a packet capture, not text/);
  assert.match(sv, /reading from file \/tmp\/servicedesk\.pcap, link-type EN10MB/);
});

test("EN-J2: the tempting wrong ways each fail their own line for their own cause", () => {
  const s = seeds[0], o = () => B.open(EJ2, s), p = o().v.plan, M = p.mon, fs = p.srv.fsrv.ip;
  const drop = (id, l) => (a) => inBlk(a, p, id, (x) => (x.line === l ? null : x));
  const swap = (id, l, n) => (a) => inBlk(a, p, id, (x) => (x.line === l ? Object.assign({}, x, { line: n }) : x));
  const user = "snmp-server user " + M.user + " " + M.group + " v3 auth sha " + M.authPw + " priv aes 128 " + M.privPw, host = "snmp-server host " + fs + " informs version 3 priv " + M.user;
  const T = (f) => run(o(), solve2(o(), f));
  let J = T(drop("acc3", "no snmp-server community " + M.rw)); assert.equal(line(J, "v2c").cause, "rw", "the read-write community left on one switch");
  J = T(drop("edge", "no snmp-server community public")); assert.equal(line(J, "v2c").cause, "ro", "public left on the router");
  J = T(swap("dist1", "snmp-server group " + M.group + " v3 priv", "snmp-server group " + M.group + " v3 auth")); assert.equal(line(J, "v3").cause, "level", "a group that doesn't require encryption");
  J = T(swap("acc2", user, user.replace(" auth sha ", " auth md5 "))); assert.equal(line(J, "v3").cause, "auth", "MD5");
  J = T(swap("acc4", user, user.replace(" priv aes 128 " + M.privPw, " priv aes 128 wrong-privacy"))); assert.equal(line(J, "v3").cause, "priv", "a wrong privacy passphrase"); assert.equal(line(J, "polled").cause, "notyet"); assert.equal(line(J, "traps").cause, "nothing", "its inform can't be read either");
  J = T((a) => a.filter((x) => !/^snmpget /.test(x.line || ""))); assert.equal(line(J, "polled").cause, "notyet", "never polled");
  J = o(); run(J, srvLines(J, ["snmpget -v2c -c public " + gearAddr(p, "edge") + " sysName.0", "exit"])); run(J, solve2(J, (a) => a.filter((x) => !/^snmpget /.test(x.line || "")))); assert.equal(line(J, "polled").cause, "v2", "asked with the community only");
  const srcOf2 = (J, id) => SV.pathFrom(J.sim, id, fs).src;
  J = T(swap("edge", host, "snmp-server host " + fs + " version 3 priv " + M.user)); assert.equal(line(J, "traps").cause, "kind", "v3 traps, not informs"); assert.equal(MON.trapFrom(J.sim, "fsrv", srcOf2(J, "edge")), false, "and the server can't read them");
  { /* a v3 trap is read once the trap user carries the sender's own engine ID (show snmp engineID), as the real snmptrapd needs */
    const eid = /Local SNMP engineID: (\S+)/.exec(sayOut(J, [{ t: "cmd", dev: "sd1", line: "ssh " + p.user + "@" + gearAddr(p, "edge") }, { t: "cmd", dev: "sd1", line: p.userPw }, { t: "cmd", dev: "sd1", line: "enable" }, { t: "cmd", dev: "sd1", line: p.secret }, { t: "cmd", dev: "sd1", line: "show snmp engineID" }, { t: "cmd", dev: "sd1", line: "exit" }]))[1];
    const conf = J.sim.d.fsrv.lx.files[SV.TRAPD_CONF].text.replace("createUser " + M.user + " ", "createUser -e 0x" + eid + " " + M.user + " ");
    run(J, ["", p.srv.user, p.srv.pw].map((l) => L(l)).concat(nano(J, SV.TRAPD_CONF, conf), [L("sudo systemctl restart snmptrapd"), L("exit")]));
    run(J, ["ssh " + p.user + "@" + gearAddr(p, "edge"), p.userPw, "enable", p.secret, "configure terminal", "snmp-server location " + p.edge.host + " rack", "end", "exit"].map((l) => ({ t: "cmd", dev: "sd1", line: l })));
    assert.equal(MON.trapFrom(J.sim, "fsrv", srcOf2(J, "edge")), true, "with the edge router's engine ID on createUser, its v3 trap is read");
  }
  J = T(swap("edge", host, "snmp-server host " + fs + " informs version 2c public")); assert.equal(line(J, "traps").cause, "as", "informs with a community");
  J = T(drop("core1", "snmp-server enable traps config")); assert.equal(line(J, "traps").cause, "off", "notifications never turned on"); assert.equal(MON.trapFrom(J.sim, "fsrv", srcOf2(J, "core1")), false, "so none was sent");
  J = o(); run(J, srvLines(J, ["sudo systemctl stop snmptrapd", p.srv.pw, "exit"])); run(J, solve2(J)); assert.equal(line(J, "traps").cause, "nothing", "snmptrapd stopped while the gear was set up");
  J = T((a) => a.map((x) => (x.t === "lay" ? Object.assign({}, x, { b: { dev: "acc2", port: "10" } }) : x))); assert.equal(line(J, "mirror").cause, "nocable", "eno3 cabled to the wrong switch");
  J = T(drop(M.sw, "no shutdown")); assert.equal(line(J, "mirror").cause, "shut", "the destination port left shut"); assert.equal(line(J, "capture").cause, "other");
  J = T((a) => inBlk(a, p, M.sw, (x) => (/^monitor session /.test(x.line || "") ? null : x))); assert.equal(line(J, "mirror").cause, "nosession", "no session at all: the port is an ordinary port"); assert.equal(line(J, "capture").cause, "other", "it hears only the switch's own frames");
  const src = "monitor session 1 source interface gi0/" + M.src + " both";
  J = T(swap(M.sw, src, src.replace(" both", " rx"))); assert.equal(line(J, "mirror").cause, "dir", "only what it sends"); assert.equal(line(J, "capture").cause, "oneway");
  const other = Object.keys(p.desks.acc1).find((k) => p.desks.acc1[k][0] === "hd1");
  J = T(swap(M.sw, src, "monitor session 1 source interface gi0/" + other + " both")); assert.equal(line(J, "mirror").cause, "source", "the help desk PC's port"); assert.equal(line(J, "capture").cause, "other");
  J = T(swap(M.sw, src, "monitor session 1 source vlan " + p.vlans.svc.id)); assert.equal(line(J, "mirror").cause, "vlan", "the whole VLAN"); assert.equal(line(J, "capture").ok, true, "the capture still holds the PC's traffic");
  J = T((a) => a.filter((x) => x.line !== "sudo ip link set eno3 up")); assert.equal(line(J, "capture").cause, "down", "eno3 never brought up");
  J = T((a) => a.map((x) => (/tcpdump .* -w /.test(x.line || "") ? Object.assign({}, x, { line: x.line.replace(M.file, "servicedesk.pcap") }) : x))); assert.equal(line(J, "capture").cause, "none", "written to the home folder: refused");
  J = T(drop("anxa", "copy running-config startup-config")); assert.equal(line(J, "saved").ok, false, "one switch unsaved");
  /* found by the plants (2 December 2026): no case had the user missing, the user in another group, or the informs aimed elsewhere */
  J = T(drop("acc3", user)); assert.equal(line(J, "v3").cause, "nouser", "the monitoring user never made on one switch"); assert.equal(line(J, "polled").cause, "notyet", "so the server got no answer from it");
  J = T((a) => inBlk(a, p, "acc2", (x) => (x.line === user ? [Object.assign({}, x, { line: "snmp-server group OPS-V3 v3 priv" }), Object.assign({}, x, { line: user.replace(" " + M.group + " v3 ", " OPS-V3 v3 ") })] : x)).flat());
  assert.equal(line(J, "v3").cause, "usergroup", "the monitoring user put in another group");
  J = T(swap("dist2", host, host.replace(fs, p.srv.bksrv.ip))); assert.equal(line(J, "traps").cause, "wronghost", "informs sent to the backup server"); assert.equal(MON.trapFrom(J.sim, "fsrv", srcOf2(J, "dist2")), false, "so none reached the file server");
});

test("EN-J2: other right ways pass: the SNMP settings in ~/.snmp/snmp.conf, snmpwalk, the source without both, another spare port, -Z root", () => {
  const s = seeds[0], o = () => B.open(EJ2, s), p = o().v.plan, M = p.mon, alt = String(+M.dst + 1);
  const conf = "defVersion 3\ndefSecurityName " + M.user + "\ndefSecurityLevel authPriv\ndefAuthType SHA\ndefAuthPassphrase " + M.authPw + "\ndefPrivType AES\ndefPrivPassphrase " + M.privPw + "\n";
  const J = run(o(), solve2(o(), (a) => {
    const i = a.findIndex((x) => /^snmpget /.test(x.line || ""));
    return a.slice(0, i).concat([L("nano ~/.snmp/snmp.conf"), L("^O", conf), L("^X")], a.slice(i).map((x, k) => (/^snmpget /.test(x.line || "") ? Object.assign({}, x, { line: (k % 2 ? "snmpget " : "snmpwalk ") + x.line.split(" ").slice(-2).join(" ").replace(" sysName.0", k % 2 ? " sysName.0" : " system") }) : x)))
      .map((x) => (x.t === "lay" ? Object.assign({}, x, { b: { dev: M.sw, port: alt } }) : /tcpdump .* -w /.test(x.line || "") ? Object.assign({}, x, { line: x.line.replace("tcpdump ", "tcpdump -Z root ") }) : x));
  }).map((x) => (x.dev === "sd1" && x.line ? Object.assign({}, x, { line: x.line.replace("interface gi0/" + M.dst, "interface gi0/" + alt).replace("destination interface gi0/" + M.dst, "destination interface gi0/" + alt).replace(" both", "") }) : x)));
  for (const r of B.check(J).res) assert.ok(r.ok, r.id + ": " + r.ev);
});

test("EN-J2: rungs and the ladder; a saved job replays exactly; the help never names a passphrase, the user, the group, a community or an address", () => {
  const J = B.open(EJ2, seeds[0]), p = J.v.plan, M = p.mon;
  const texts = [].concat(...EJ2.reqs.map((q) => [q.text, q.rung1(J.v, J.sim), q.rung2(J.v, J.sim), q.ok(J.v, J.sim)]), [EJ2.mason, EJ2.brief(J.v).quote]).map((x) => String(x).toLowerCase());
  for (const t of texts) for (const bad of [M.authPw, M.privPw, M.user, M.group, M.rw, p.secret, p.userPw, p.srv.pw, p.srv.fsrv.ip].map((x) => String(x).toLowerCase())) assert.ok(t.indexOf(bad) < 0, "names " + bad + ": " + t);
  const U = run(B.open(EJ2, seeds[0]), EJ2.solve(J.v).slice(0, 60));
  const R = B.restore(EJ2, JSON.parse(JSON.stringify(B.save(U))));
  assert.equal(JSON.stringify(R.sim.net), JSON.stringify(U.sim.net));
});

/* ---------------------------------------------------------------- EN-J3, a branch office over a leased line */
const EJ3 = ENTERPRISE_JOBS.find((d) => d.id === "EN-J3");
const solve3 = (J, swap) => { const acts = EJ3.solve(J.v); return swap ? swap(acts) : acts; };
/* the walk-through's lines typed on the tech laptop's console, one router's session at a time: the branch router's first, the edge router's second */
const conAt = (acts, which) => { const starts = acts.map((x, i) => (x.t === "lay" && x.b.port === "CONSOLE" ? i : -1)).filter((i) => i >= 0); const k = starts[which], e = which + 1 < starts.length ? starts[which + 1] : acts.length; return [k, e]; };
/* change one line typed on a router's console (null drops it); "after" picks the first match after another line */
const conSwap = (which, from, to, after) => (acts) => { const [k, e] = conAt(acts, which); let gate = after ? -1 : k; const out = acts.slice(); for (let i = k; i < e; i++) { const x = out[i]; if (after && gate < 0 && x.line === after) { gate = i; continue; } if (gate >= 0 && i > gate && x.t === "cmd" && x.dev === "tech" && x.line === from) { out[i] = to == null ? null : Object.assign({}, x, { line: to }); break; } } return out.filter(Boolean); };
const conAdd = (which, after, lines) => (acts) => { const [k] = conAt(acts, which), i = acts.findIndex((x, j) => j > k && x.line === after); return acts.slice(0, i + 1).concat(lines.map((l) => ({ t: "cmd", dev: "tech", line: l, cli: true })), acts.slice(i + 1)); };
const fsText = (f) => (acts) => acts.map((x) => (x.dev === "fsrv" && x.line === "^O" ? Object.assign({}, x, { text: f(x.text) }) : x));
const drop = (f) => (acts) => acts.filter((x) => !f(x));
const sshOn = (J, ip, lines) => { const p = J.v.plan, D = (l) => (B.act(J, { t: "cmd", dev: "sd1", line: l }) || {}).out || ""; ["ssh " + p.user + "@" + ip, p.userPw, "enable", p.secret].forEach(D); const o = lines.map(D); D("exit"); return o; };

test("EN-J3 starts with its work still to do, for the real reason; the walk-through passes every line", () => {
  for (const s of seeds.slice(0, Math.max(1, N - 1))) {
    let J = B.open(EJ3, s), c = B.check(J);
    for (const r of c.res) { if (EJ3.already.indexOf(r.id) >= 0) assert.ok(r.ok, s + " " + r.id + " met before any work"); else { assert.equal(r.ok, false, s + " " + r.id); assert.ok(r.ev && r.ev.length > 10); } }
    assert.equal(line(J, "rack").cause, "boxed"); assert.equal(line(J, "line").cause, "boxed"); assert.equal(line(J, "addr").cause, "none"); assert.equal(line(J, "lan").cause, "boxed");
    assert.equal(line(J, "ospf").cause, "proc"); assert.equal(line(J, "routes").cause, "noadv"); assert.equal(line(J, "desks").cause, "nohelper"); assert.equal(line(J, "reach").cause, "back");
    const ip = J.sim.d.bpc1.ifaces[0]; assert.ok(!ip.lease && /^169\.254\./.test(ip.apipa), s + " the branch desks asked this morning and nobody answered");
    J = run(B.open(EJ3, s), EJ3.solve(J.v)); c = B.check(J);
    for (const r of c.res) assert.ok(r.ok, s + " " + r.id + " not met after the walk-through: " + r.ev);
    assert.equal(J.done, true);
  }
});

test("EN-J3: the gear's own view: OSPF across the line, each side's routes, the branch PCs' leases from the file server, tracert hop by hop, the translations", () => {
  const s = seeds[0], J = run(B.open(EJ3, s), EJ3.solve(B.open(EJ3, s).v)), p = J.v.plan, Bn = p.branch, fs = p.srv.fsrv.ip, esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const [nb, rt] = sshOn(J, gearAddr(p, "edge"), ["show ip ospf neighbor", "show ip route"]);
  assert.match(nb, new RegExp(esc(Bn.link.br) + "\\s+1\\s+FULL/\\S+\\s+\\S+\\s+" + esc(Bn.link.br) + "\\s+GigabitEthernet0/9"), "the edge router: the branch router a FULL neighbour across the line");
  assert.match(rt, new RegExp("^O\\s+" + esc(Bn.lan.net) + "/24 \\[110/\\d+\\] via " + esc(Bn.link.br) + ", GigabitEthernet0/9", "m"), "the edge router: the branch's network by OSPF");
  assert.match(rt, new RegExp("^C\\s+" + esc(Bn.link.net) + "/30 is directly connected, GigabitEthernet0/9", "m"), "the edge router: the line connected, a /30");
  const [br, bif, bpr, brc] = sshOn(J, Bn.lan.gw, ["show ip route", "show ip interface brief", "show ip protocols", "show running-config | include helper"]);
  assert.match(brc, new RegExp("^ ip helper-address " + esc(fs) + "$", "m"), "the branch router's running configuration: the relay to the file server");
  assert.match(br, /^O\*E2\s+0\.0\.0\.0\/0 \[110\/1\] via /m, "the branch router: the way out learned by OSPF"); assert.match(br, /Gateway of last resort is /, "the branch router: a gateway of last resort");
  assert.match(bif, new RegExp("GigabitEthernet0/9\\s+" + esc(Bn.link.br) + "\\s+YES\\s+\\w+\\s+up\\s+up"), "the branch router's end of the line, up"); assert.match(bif, new RegExp("GigabitEthernet0/0\\s+" + esc(Bn.lan.gw) + "\\s+YES\\s+\\w+\\s+up\\s+up"), "its LAN port, up");
  assert.match(bpr, /Passive Interface\(s\):\s*\n\s*GigabitEthernet0\/0/, "the branch's LAN passive");
  const pc = (l) => (B.act(J, { t: "cmd", dev: "bpc2", line: l }) || {}).out || "";
  const all = pc("ipconfig /all"), tr = pc("tracert -d " + fs), pg = pc("ping 8.8.8.8");
  assert.match(all, new RegExp("DHCP Server[ .]*: " + esc(fs)), "branch PC 2's lease is the file server's"); assert.match(all, new RegExp("Default Gateway[ .]*: " + esc(Bn.lan.gw)), "with the branch's gateway");
  assert.match(all, new RegExp("IPv4 Address[ .]*: " + esc(Bn.lan.net.replace(/0$/, "")) + "\\d+"), "an address in the branch's network");
  assert.match(tr, new RegExp("^\\s+1\\s.*\\s" + esc(Bn.lan.gw) + "\\s*$", "m")); assert.match(tr, new RegExp("^\\s+2\\s.*\\s" + esc(Bn.link.hq) + "\\s*$", "m")); assert.match(tr, new RegExp("\\s" + esc(fs) + "\\s*$", "m"));
  assert.match(pg, /Reply from 8\.8\.8\.8: bytes=32/, "branch PC 2 reaches the internet");
  const [nt] = sshOn(J, gearAddr(p, "edge"), ["show ip nat translations"]);
  assert.match(nt, new RegExp("\\s" + esc(J.sim.d.bpc2.ifaces[0].lease.ip) + ":\\d+\\s"), "the edge router translated branch PC 2");
  /* the file server's own list of leases names both branch PCs */
  const lv = run(J, ["", p.srv.user, p.srv.pw, "dhcp-lease-list"].map((l) => L(l))) && (B.act(J, L("dhcp-lease-list")) || {}).out || "";
  for (const id of ["bpc1", "bpc2"]) assert.ok(lv.indexOf(J.sim.d[id].ifaces[0].lease.ip) >= 0, id + "'s lease in dhcp-lease-list");
});

test("EN-J3: the tempting wrong ways each fail their own line for their own cause", () => {
  const s = seeds[0], o = () => B.open(EJ3, s), v0 = o().v, p = v0.plan, Bn = p.branch, L3 = Bn.link, fs = p.srv.fsrv.ip, w = (f) => run(o(), solve3(o(), f));
  const cases = [
    ["multimode modules on the single-mode line", (a) => a.map((x) => (x.t === "sfp" ? Object.assign({}, x, { type: "1000BASE-SX" }) : x)), "line", "mmf"],
    ["an SFP+ module in the edge router's slot", (a) => a.map((x) => (x.t === "sfp" && x.dev === "edge" ? Object.assign({}, x, { type: "10GBASE-SR" }) : x)), "line", "plus"],
    ["the edge router's end of the line left shut", conSwap(1, "no shutdown", null, "interface " + Bn.hqPort), "line", "shut"],
    ["the ends the wrong way round", (a) => conSwap(1, "ip address " + L3.hq + " " + L3.mask, "ip address " + L3.br + " " + L3.mask)(conSwap(0, "ip address " + L3.br + " " + L3.mask, "ip address " + L3.hq + " " + L3.mask)(a)), "addr", "swap"],
    /* a /29 (a /24 overlaps the edge router's other links, and the router refuses it, as a real one does) */
    ["a /29 on the line", (a) => conSwap(1, "ip address " + L3.hq + " " + L3.mask, "ip address " + L3.hq + " 255.255.255.248")(conSwap(0, "ip address " + L3.br + " " + L3.mask, "ip address " + L3.br + " 255.255.255.248")(a)), "addr", "mask"],
    ["the next /30's addresses", (a) => conSwap(1, "ip address " + L3.hq + " " + L3.mask, "ip address " + L3.hq.replace(/\d+$/, (n) => +n + 4) + " " + L3.mask)(conSwap(0, "ip address " + L3.br + " " + L3.mask, "ip address " + L3.br.replace(/\d+$/, (n) => +n + 4) + " " + L3.mask)(a)), "addr", "out"],
    ["the edge router's end not described", conSwap(1, "description " + Bn.hqDesc, null), "addr", "desc"],
    ["the branch router's LAN on another address", conSwap(0, "ip address " + Bn.lan.gw + " " + Bn.lan.mask, "ip address " + Bn.lan.net.replace(/0$/, "254") + " " + Bn.lan.mask), "lan", "addr"],
    ["the router's cable into its Gi0/1", (a) => a.map((x) => (x.t === "lay" && x.b.dev === "bsw2" ? Object.assign({}, x, { a: { dev: "brt", port: "Gi0/1" } }) : x)), "lan", "ports"],
    ["no OSPF at the branch", (a) => { const [k, e] = conAt(a, 0), i = a.findIndex((x, j) => j > k && x.line === "router ospf 1"), j2 = a.findIndex((x, j) => j > i && x.line === "exit"); return a.slice(0, i).concat(a.slice(j2 + 1)); }, "ospf", "proc"],
    ["the line left out of the edge router's OSPF", conSwap(1, "network " + L3.net + " 0.0.0.3 area 0", null), "ospf", "net"],
    ["the edge router's end passive", conAdd(1, "network " + L3.net + " 0.0.0.3 area 0", ["passive-interface " + Bn.hqPort]), "ospf", "passive"],
    ["the branch's end in area 1", conSwap(0, "network " + L3.net + " 0.0.0.3 area 0", "network " + L3.net + " 0.0.0.3 area 1"), "ospf", "area"],
    ["the branch's network left out of OSPF", conSwap(0, "network " + Bn.lan.net + " 0.0.0.255 area 0", null), "routes", "noadv"],
    ["the branch's LAN saying hello to the desks", conSwap(0, "passive-interface " + Bn.lanPort, null), "routes", "hello"],
    ["no relay on the branch router", conSwap(0, "ip helper-address " + fs, null), "desks", "nohelper"],
    ["the relay to the file server's backup address", conSwap(0, "ip helper-address " + fs, "ip helper-address " + p.srv.fsrv.bip), "desks", "helper"],
    ["the file server's file without the branch's subnet", fsText(() => v0.dhconf), "desks", "nosub"],
    ["the DHCP server never restarted", drop((x) => x.line === "sudo systemctl restart isc-dhcp-server"), "desks", "stale"],
    ["the range into the first twenty", fsText((t) => t.replace("range " + Bn.lan.first, "range " + Bn.lan.net.replace(/0$/, "2"))), "desks", "kept"],
    ["a range that stops at .100", fsText((t) => t.replace(Bn.lan.first + " " + Bn.lan.net.replace(/0$/, "254"), Bn.lan.first + " " + Bn.lan.net.replace(/0$/, "100"))), "desks", "small"],
    ["no routers option for the branch", fsText((t) => t.replace("  option routers " + Bn.lan.gw + ";\n", "")), "desks", "routers"],
    ["a semicolon missing in the branch's subnet", fsText((t) => t.replace("option routers " + Bn.lan.gw + ";", "option routers " + Bn.lan.gw)), "desks", "syntax"],
    ["the line not an inside interface for NAT", conSwap(1, "ip nat inside", null), "reach", "nat"],
    ["the edge router never saved", conSwap(1, "copy running-config startup-config", null), "saved", "unsaved-edge"],
    ["the branch router never saved", conSwap(0, "copy running-config startup-config", null), "saved", "unsaved-brt"],
    ["the branch router not named", conSwap(0, "hostname " + Bn.host, null), "rack", "name"],
    ["no enable secret at the branch", conSwap(0, "enable secret " + p.secret, null), "rack", "secret"],
    ["Telnet left on at the branch", conSwap(0, "transport input ssh", null), "rack", "ssh"]
  ];
  for (const [name, f, id, cause] of cases) { const J = w(f); assert.equal(line(J, id).cause, cause, name + ": " + line(J, id).ev); }
  /* no renew typed: a PC on 169.254 asks again by itself every few minutes, as Windows does, so the desks get their addresses anyway */
  { const J = w(drop((x) => x.line === "ipconfig /renew")); assert.equal(line(J, "desks").ok, true, "the desks ask again by themselves: " + line(J, "desks").ev); }
  /* the line's own causes before anything's plugged in: no module at the branch, the fibre not in, copper across town */
  let J = o(); run(J, [{ t: "place", dev: "brt", room: "bcomms" }, { t: "sfp", dev: "edge", slot: Bn.hqPort, type: "1000BASE-LX" }]);
  assert.equal(line(J, "line").cause, "nomod", "no module at the branch");
  run(J, [{ t: "sfp", dev: "brt", slot: Bn.brPort, type: "1000BASE-LX" }]); assert.equal(line(J, "line").cause, "none", "both modules, no fibre");
  run(J, [{ t: "lay", a: { dev: "brt", port: "Gi0/1" }, b: { dev: "edge", port: "Gi0/4" } }]); assert.equal(line(J, "line").cause, "copper", "a copper cable across town: " + line(J, "line").ev);
  J = o(); run(J, [{ t: "place", dev: "brt", room: "bcomms" }, { t: "sfp", dev: "edge", slot: "Gi0/8", type: "1000BASE-LX" }, { t: "sfp", dev: "brt", slot: Bn.brPort, type: "1000BASE-LX" }, { t: "lay", a: { dev: "edge", port: "Gi0/8" }, b: { dev: "brt", port: Bn.brPort } }]);
  assert.equal(line(J, "line").cause, "slots", "the edge router's Gi0/8");
  /* the edge router stops handing out the way out: the branch has none (and HQ has lost its own) */
  J = run(o(), solve3(o())); sshOn(J, gearAddr(p, "edge"), ["configure terminal", "router ospf 1", "no default-information originate", "end"]);
  assert.equal(line(J, "routes").cause, "noway"); assert.equal(line(J, "works").ok, false);
});

test("EN-J3: other right ways pass: OSPF for the whole block with every interface passive but the line, a static way out as well, the edge's statement for its own address, the fibre laid from the branch end, two ranges", () => {
  const s = seeds[0], o = () => B.open(EJ3, s), p = o().v.plan, Bn = p.branch, L3 = Bn.link, b2 = p.srv.fsrv.ip.split(".").slice(0, 2).join(".");
  const f = (a) => {
    a = conSwap(0, "network " + L3.net + " 0.0.0.3 area 0", "network " + b2 + ".0.0 0.0.255.255 area 0")(a);
    a = conSwap(0, "network " + Bn.lan.net + " 0.0.0.255 area 0", "passive-interface default")(a);
    a = conSwap(0, "passive-interface " + Bn.lanPort, "no passive-interface " + Bn.brPort)(a);
    a = conAdd(0, "no passive-interface " + Bn.brPort, ["exit", "ip route 0.0.0.0 0.0.0.0 " + L3.hq, "router ospf 1"])(a);
    a = conSwap(1, "network " + L3.net + " 0.0.0.3 area 0", "network " + L3.hq + " 0.0.0.0 area 0")(a);
    a = a.map((x) => (x.t === "lay" && x.a.dev === "edge" ? Object.assign({}, x, { a: x.b, b: x.a }) : x));
    return fsText((t) => t.replace("range " + Bn.lan.first + " " + Bn.lan.net.replace(/0$/, "254") + ";", "range " + Bn.lan.first + " " + Bn.lan.net.replace(/0$/, "120") + ";\n  range " + Bn.lan.net.replace(/0$/, "121") + " " + Bn.lan.net.replace(/0$/, "254") + ";"))(a);
  };
  const J = run(o(), solve3(o(), f));
  for (const r of B.check(J).res) assert.ok(r.ok, r.id + ": " + r.ev);
});

test("EN-J3: rungs and the ladder; a saved job replays exactly; the help never names a password, an address or the router's name", () => {
  const J = B.open(EJ3, seeds[0]), p = J.v.plan, Bn = p.branch;
  const texts = [].concat(...EJ3.reqs.map((q) => [q.text, q.rung1(J.v, J.sim), q.rung2(J.v, J.sim), q.ok(J.v, J.sim)]), [EJ3.mason]).map((x) => String(x).toLowerCase());
  for (const t of texts) for (const bad of [p.secret, p.console, p.userPw, p.srv.pw, p.srv.fsrv.ip, Bn.host, Bn.link.hq, Bn.link.br, Bn.link.net, Bn.lan.gw, Bn.lan.net].map((x) => String(x).toLowerCase())) assert.ok(t.indexOf(bad) < 0, "names " + bad + ": " + t);
  for (const q of EJ3.reqs) assert.ok(q.causes(J.sim, J.v).length >= 2, q.id + " has two causes or more, so the third rung can narrow");
  const U = run(B.open(EJ3, seeds[0]), EJ3.solve(J.v).slice(0, 70));
  const R = B.restore(EJ3, JSON.parse(JSON.stringify(B.save(U))));
  assert.equal(JSON.stringify(R.sim.net), JSON.stringify(U.sim.net));
});

/* ---------------------------------------------------------------- EN-J4, the repair shop next door to the branch: EIGRP, redistribution, route selection */
const EJ4 = ENTERPRISE_JOBS.find((d) => d.id === "EN-J4");
const solve4 = (J, swap) => { const acts = EJ4.solve(J.v); return swap ? swap(acts) : acts; };
/* SSH to the shop router with its contractor's login, from the service desk PC */
const sshShop = (J, lines) => { const P = J.v.plan.shop, D = (l) => (B.act(J, { t: "cmd", dev: "sd1", line: l }) || {}).out || ""; ["ssh " + P.user + "@" + P.lan.gw, P.userPw, "enable", P.secret].forEach(D); const o = lines.map(D); D("exit"); return o; };
const seedLine = "redistribute ospf 1 metric 1000000 10 255 1 1500";

test("EN-J4 starts with its work still to do, for the real reason; the walk-through passes every line", () => {
  for (const s of seeds.slice(0, Math.max(1, N - 1))) {
    let J = B.open(EJ4, s), c = B.check(J);
    for (const r of c.res) { if (EJ4.already.indexOf(r.id) >= 0) assert.ok(r.ok, s + " " + r.id + " met before any work: " + r.ev); else { assert.equal(r.ok, false, s + " " + r.id); assert.ok(r.ev && r.ev.length > 10); } }
    assert.equal(line(J, "link").cause, "shut"); assert.equal(line(J, "eigrp").cause, "proc"); assert.equal(line(J, "hq").cause, "nobr"); assert.equal(line(J, "shop").cause, "nonbr");
    assert.equal(line(J, "select").cause, "stale"); assert.equal(line(J, "fs").cause, "way"); assert.equal(line(J, "net").cause, "noway");
    assert.ok(J.sim.d.spc1.ifaces[0].lease, s + " the shop's counter PC has its address from the shop router");
    J = run(B.open(EJ4, s), EJ4.solve(J.v)); c = B.check(J);
    for (const r of c.res) assert.ok(r.ok, s + " " + r.id + " not met after the walk-through: " + r.ev);
    assert.equal(J.done, true);
  }
});

test("EN-J4: the routers' own view: EIGRP neighbours, D and D EX routes, the old static gone, O E2 at HQ, both protocols in show ip protocols, the topology table, tracert and the translation", () => {
  const s = seeds[0], J = run(B.open(EJ4, s), EJ4.solve(B.open(EJ4, s).v)), p = J.v.plan, P = p.shop, Bn = p.branch, L = P.link, fs = p.srv.fsrv.ip, sn = p.vlans.servers.net, esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const [snb, srtR, sprot] = sshShop(J, ["show ip eigrp neighbors", "show ip route", "show ip protocols"]);
  assert.match(snb, new RegExp("EIGRP-IPv4 Neighbors for AS\\(" + P.as + "\\)")); assert.match(snb, new RegExp("^0\\s+" + esc(L.br) + "\\s+Gi0/2\\s", "m"), "the shop router: the branch router its neighbour across the run");
  assert.match(srtR, new RegExp("^D\\*EX\\s+0\\.0\\.0\\.0/0 \\[170/\\d+\\] via " + esc(L.br) + ", GigabitEthernet0/2", "m"), "the shop router: the way out, an EIGRP external default");
  assert.match(srtR, new RegExp("^D EX\\s+" + esc(sn) + "/24 \\[170/\\d+\\] via " + esc(L.br), "m"), "the shop router: the file server's network by EIGRP, external");
  assert.doesNotMatch(srtR, new RegExp("^S\\s+" + esc(sn), "m"), "the old VPN box's route out of the table");
  assert.match(srtR, /Gateway of last resort is /); assert.match(sprot, new RegExp("Routing Protocol is \"eigrp " + P.as + "\"")); assert.doesNotMatch(sprot, /Routing Protocol is "ospf/, "the shop router runs only EIGRP");
  const [bR, bprot, btop, bint] = sshOn(J, Bn.lan.gw, ["show ip route", "show ip protocols", "show ip eigrp topology", "show ip eigrp interfaces"]);
  assert.match(bR, new RegExp("^D\\s+" + esc(P.lan.net) + "/24 \\[90/3072\\] via " + esc(L.shop) + ", GigabitEthernet0/1", "m"), "the branch router: the shop's network by EIGRP, internal, two gigabit hops");
  assert.match(bprot, new RegExp("Redistributing External Routes from,\\s*\\n\\s*eigrp " + P.as + ", includes subnets in redistribution"), "OSPF takes EIGRP's routes, with subnets");
  assert.match(bprot, new RegExp("Routing Protocol is \"eigrp " + P.as + "\"")); assert.match(bprot, /Redistributing: ospf 1/); assert.match(bprot, /Distance: internal 90 external 170/);
  assert.match(btop, new RegExp("^P " + esc(P.lan.net) + "/24, 1 successors, FD is 3072\\s*\\n\\s+via " + esc(L.shop) + " \\(3072/2816\\), GigabitEthernet0/1", "m"), "the topology table: the shop's network, its feasible and reported distances");
  assert.match(btop, /via Redistributed \(5120\/0\)/, "what the branch router redistributes from OSPF, at the seed metric");
  assert.match(bint, /^Gi0\/1\s+1\s/m, "EIGRP on the run, one peer"); assert.doesNotMatch(bint, /^Gi0\/(0|9)\s/m, "and nowhere else");
  const [eR] = sshOn(J, gearAddr(p, "edge"), ["show ip route"]);
  assert.match(eR, new RegExp("^O E2\\s+" + esc(P.lan.net) + "/24 \\[110/20\\] via " + esc(Bn.link.br) + ", GigabitEthernet0/9", "m"), "the edge router: the shop's network, OSPF external type 2 at the default metric");
  const pc = (l) => (B.act(J, { t: "cmd", dev: "spc1", line: l }) || {}).out || "";
  const tr = pc("tracert -d " + fs), pg = pc("ping 8.8.8.8");
  assert.match(tr, new RegExp("^\\s+1\\s.*\\s" + esc(P.lan.gw) + "\\s*$", "m")); assert.match(tr, new RegExp("^\\s+2\\s.*\\s" + esc(L.br) + "\\s*$", "m")); assert.match(tr, new RegExp("^\\s+3\\s.*\\s" + esc(Bn.link.hq) + "\\s*$", "m")); assert.match(tr, new RegExp("\\s" + esc(fs) + "\\s*$", "m"));
  assert.match(pg, /Reply from 8\.8\.8\.8: bytes=32/, "the shop's counter PC reaches the internet");
  const [nt] = sshOn(J, gearAddr(p, "edge"), ["show ip nat translations"]);
  assert.match(nt, new RegExp("\\s" + esc(J.sim.d.spc1.ifaces[0].lease.ip) + ":\\d+\\s"), "the edge router translated the shop's counter PC");
});

test("EN-J4: the tempting wrong ways each fail their own line for their own cause", () => {
  const s = seeds[0], o = () => B.open(EJ4, s), p = o().v.plan, P = p.shop, L = P.link, sn = p.vlans.servers.net, w = (f) => { const J = o(); return run(J, solve4(J, f)); };   /* one opening a case: the walk-through reads the job it runs on */
  const oldNo = "no ip route " + sn + " " + p.mask + " " + P.lan.vpn, net = "network " + L.net + " 0.0.0.3", rIn = "redistribute eigrp " + P.as + " subnets";
  const cases = [
    ["the branch router's end left shut", conSwap(0, "no shutdown", null, "interface " + P.brPort), "link", "shut"],
    ["the ends the wrong way round", (a) => conSwap(1, "ip address " + L.shop + " " + L.mask, "ip address " + L.br + " " + L.mask)(conSwap(0, "ip address " + L.br + " " + L.mask, "ip address " + L.shop + " " + L.mask)(a)), "link", "swap"],
    ["the shop's end not described", conSwap(1, "description " + P.shopDesc, null), "link", "desc"],
    ["the branch router in another autonomous system", conSwap(0, "router eigrp " + P.as, "router eigrp " + (P.as + 1)), "eigrp", "as"],
    ["the run left out of the branch router's EIGRP", conSwap(0, net, null), "eigrp", "brnet"],
    ["the run left out of the shop router's EIGRP", conSwap(1, net, null), "eigrp", "shopnet"],
    ["the branch router's end passive", conAdd(0, net, ["passive-interface " + P.brPort]), "eigrp", "passive"],
    ["the whole classful network in the branch router's EIGRP", conSwap(0, net, "network 10.0.0.0"), "eigrp", "extra"],
    ["the shop router put into OSPF too", conAdd(1, net, ["exit", "router ospf 1", "network " + L.net + " 0.0.0.3 area 0", "network " + P.lan.net + " 0.0.0.255 area 0", "exit", "router eigrp " + P.as]), "kept", "ospf"],
    ["EIGRP never redistributed into OSPF", conSwap(0, rIn, null), "hq", "none"],
    ["redistributed without subnets", conSwap(0, rIn, "redistribute eigrp " + P.as), "hq", "subnets"],
    ["OSPF never redistributed into EIGRP", conSwap(0, seedLine, null), "shop", "none"],
    ["redistributed with no seed metric", conSwap(0, seedLine, "redistribute ospf 1"), "shop", "metric"],
    ["another OSPF process redistributed", conSwap(0, seedLine, seedLine.replace("ospf 1", "ospf 2")), "shop", "pid"],
    ["the old VPN box's route left in", conSwap(1, oldNo, null), "select", "stale"],
    ["the old route given distance 100", conSwap(1, oldNo, "ip route " + sn + " " + p.mask + " " + P.lan.vpn + " 100"), "select", "low"],
    ["a static route of your own to the file server's network", (a) => conAdd(1, oldNo, ["ip route " + sn + " " + p.mask + " " + L.br])(a), "select", "own"],
    ["the shop's network left out of the edge router's list", conSwap(2, "access-list 1 permit " + P.lan.net + " 0.0.0.255", null), "net", "nat"],
    ["the edge router never saved", conSwap(2, "copy running-config startup-config", null), "saved", "unsaved-edge"],
    ["the branch router never saved", conSwap(0, "copy running-config startup-config", null), "saved", "unsaved-brt"],
    ["the shop router never saved", conSwap(1, "copy running-config startup-config", null), "saved", "unsaved-srt"]
  ];
  for (const [name, f, id, cause] of cases) { const J = w(f); assert.equal(line(J, id).cause, cause, name + ": " + line(J, id).ev); }
  /* another autonomous system, or a passive end: no neighbour at all, so the shop hears nothing from the branch */
  { const J = w(conSwap(0, "router eigrp " + P.as, "router eigrp " + (P.as + 1))); assert.equal(line(J, "shop").cause, "nonbr", "another autonomous system: no neighbour"); }
  { const J = w(conAdd(0, net, ["passive-interface " + P.brPort])); assert.equal(line(J, "shop").cause, "nonbr", "a passive end: no neighbour"); }
  /* the old route left in: the shop's counter PC sends the file server's traffic to the VPN box that isn't there */
  { const J = w(conSwap(1, oldNo, null)); assert.equal(line(J, "fs").cause, "way"); assert.equal(line(J, "net").ok, true, "the internet works all the same: the default comes from EIGRP"); }
  /* without subnets HQ has no way back to the shop: the internet and the file server both fail at HQ's end */
  { const J = w(conSwap(0, rIn, "redistribute eigrp " + P.as)); assert.equal(line(J, "fs").cause, "back"); assert.equal(line(J, "net").cause, "back"); }
  /* no seed metric: the shop has no way out */
  { const J = w(conSwap(0, seedLine, "redistribute ospf 1")); assert.equal(line(J, "net").cause, "noway"); }
  /* the run pulled: its line says so first */
  { const J = w(null); B.act(J, { t: "pull", cable: "c-shop-link" }); assert.equal(line(J, "link").cause, "cable"); assert.equal(line(J, "eigrp").cause, "down"); }
});

test("EN-J4: other right ways pass: a default-metric, a floating static above 170, the run's own address as the network, the edge's list taking the whole 172.16 block, passive-interface default", () => {
  const s = seeds[0], o = () => B.open(EJ4, s), p = o().v.plan, P = p.shop, L = P.link, sn = p.vlans.servers.net;
  const oldNo = "no ip route " + sn + " " + p.mask + " " + P.lan.vpn, net = "network " + L.net + " 0.0.0.3";
  const f = (a) => {
    a = conSwap(0, seedLine, "redistribute ospf 1")(a); a = conAdd(0, "redistribute ospf 1", ["default-metric 1000000 10 255 1 1500"])(a);
    a = conSwap(0, net, "network 10.0.0.0")(a); a = conAdd(0, "network 10.0.0.0", ["passive-interface default", "no passive-interface " + P.brPort])(a);
    a = conSwap(1, net, "network " + L.shop + " 0.0.0.0")(a);
    a = conSwap(1, oldNo, "ip route " + sn + " " + p.mask + " " + P.lan.vpn + " 250")(a);
    return conSwap(2, "access-list 1 permit " + P.lan.net + " 0.0.0.255", "access-list 1 permit 172.16.0.0 0.0.255.255")(a);
  };
  const J = o(); run(J, solve4(J, f));
  for (const r of B.check(J).res) assert.ok(r.ok, r.id + ": " + r.ev);
  /* the floating route comes back if EIGRP's goes: the run pulled, the shop router falls back to it (and it leads nowhere, as it should) */
  B.act(J, { t: "pull", cable: "c-shop-link" });
  const T = RT.routes(J.sim.rtView("srt"), J.sim.rtLive("srt")).find((t) => t.net === sn && t.mask === p.mask);
  assert.ok(T && /^S/.test(T.code) && T.nh === P.lan.vpn && T.ad === 250, "with EIGRP's route gone, the floating static is back in the table: " + JSON.stringify(T));
});

test("EN-J4: rungs and the ladder; a saved job replays exactly; the help never names a password, an address or the shop's autonomous system", () => {
  const J = B.open(EJ4, seeds[0]), p = J.v.plan, P = p.shop, Bn = p.branch;
  const texts = [].concat(...EJ4.reqs.map((q) => [q.text, q.rung1(J.v, J.sim), q.rung2(J.v, J.sim), q.ok(J.v, J.sim)]), [EJ4.mason]).map((x) => String(x).toLowerCase());
  for (const t of texts) for (const bad of [p.secret, p.console, p.userPw, P.secret, P.console, P.userPw, P.host, P.lan.net, P.lan.gw, P.lan.vpn, P.link.net, P.link.br, P.link.shop, Bn.link.hq, "eigrp " + P.as, "ospf 1 "].map((x) => String(x).toLowerCase())) assert.ok(t.indexOf(bad) < 0, "names " + bad + ": " + t);
  for (const q of EJ4.reqs) assert.ok(q.causes(J.sim, J.v).length >= 2, q.id + " has two causes or more, so the third rung can narrow");
  const U = run(B.open(EJ4, seeds[0]), EJ4.solve(J.v).slice(0, 40));
  const R = B.restore(EJ4, JSON.parse(JSON.stringify(B.save(U))));
  assert.equal(JSON.stringify(R.sim.net), JSON.stringify(U.sim.net));
});

/* ---------------------------------------------------------------- EN-J5, a second provider and BGP at the edge */
const EJ5 = ENTERPRISE_JOBS.find((d) => d.id === "EN-J5");
const solve5 = (J, swap) => { const acts = EJ5.solve(J.v); return swap ? swap(acts) : acts; };

test("EN-J5 starts with its work still to do, for the real reason; the walk-through passes every line", () => {
  for (const s of seeds.slice(0, Math.max(1, N - 1))) {
    let J = B.open(EJ5, s), c = B.check(J);
    for (const r of c.res) { if (EJ5.already.indexOf(r.id) >= 0) assert.ok(r.ok, s + " " + r.id + " met before any work: " + r.ev); else { assert.equal(r.ok, false, s + " " + r.id); assert.ok(r.ev && r.ev.length > 10); } }
    assert.equal(line(J, "ont").cause, "cable"); assert.equal(line(J, "links").cause, "dhcp"); assert.equal(line(J, "sess").cause, "proc"); assert.equal(line(J, "ann").cause, "none");
    assert.equal(line(J, "prim").cause, "onedef"); assert.equal(line(J, "nat").cause, "iface"); assert.equal(line(J, "fail").cause, "noroute");
    J = B.open(EJ5, s); run(J, EJ5.solve(J.v)); c = B.check(J);
    for (const r of c.res) assert.ok(r.ok, s + " " + r.id + " not met after the walk-through: " + r.ev);
    assert.equal(J.done, true);
  }
});

test("EN-J5: the edge router's own view: both sessions, the BGP table and its best paths, B* and Null0 in the routes, what's announced, the pool, the campus's default; then provider A's line pulled", () => {
  const s = seeds[0], J = B.open(EJ5, s); run(J, EJ5.solve(J.v)); const p = J.v.plan, G = p.bgp, K = G.block, esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const [sum, tbl, rt, adv, nat] = sshOn(J, gearAddr(p, "edge"), ["show ip bgp summary", "show ip bgp", "show ip route", "show ip bgp neighbors " + G.B.peer + " advertised-routes", "show running-config | include nat"]);
  assert.match(sum, /BGP router identifier \S+, local AS number 65010/); assert.match(sum, new RegExp("^" + esc(G.A.peer) + "\\s+4\\s+64500\\s.*\\s1$", "m"), "provider A Established, one prefix"); assert.match(sum, new RegExp("^" + esc(G.B.peer) + "\\s+4\\s+64510\\s.*\\s1$", "m"), "provider B Established, one prefix");
  assert.match(tbl, new RegExp("^ \\*>  0\\.0\\.0\\.0\\s+" + esc(G.A.peer) + "\\s+0\\s+200 64500 i$", "m"), "provider A's default the best path, weight 200"); assert.match(tbl, new RegExp("^ \\*\\s+" + esc(G.B.peer) + "\\s+0\\s+0 64510 i$", "m"), "provider B's default valid, not best");
  assert.match(tbl, new RegExp("^ \\*>  " + esc(K.net) + "/29\\s*\\n\\s+0\\.0\\.0\\.0\\s+0\\s+32768 i$", "m"), "Rafiki's own block, weight 32768");
  assert.match(rt, new RegExp("^B\\*\\s+0\\.0\\.0\\.0/0 \\[20/0\\] via " + esc(G.A.peer) + ", GigabitEthernet0/0$", "m"), "the default by BGP, distance 20"); assert.match(rt, new RegExp("^S\\s+" + esc(K.net) + "/29 is directly connected, Null0$", "m"), "the block to Null0");
  assert.match(adv, new RegExp(esc(K.net) + "/29") ); assert.match(adv, /Total number of prefixes 1/);
  assert.match(nat, new RegExp("^ip nat pool " + G.pool + " " + esc(K.first) + " " + esc(K.last) + " netmask " + esc(K.mask) + "$", "m")); assert.match(nat, new RegExp("^ip nat inside source list 1 pool " + G.pool + " overload$", "m"));
  const [core] = sshOn(J, gearAddr(p, "core1"), ["show ip route"]);
  assert.match(core, /^O\*E2\s+0\.0\.0\.0\/0 \[110\/1\] via /m, "the core still has the way out, from OSPF");
  const pg = (B.act(J, { t: "cmd", dev: "sd1", line: "ping 8.8.8.8" }) || {}).out || ""; assert.match(pg, /Reply from 8\.8\.8\.8: bytes=32/);
  const [xl] = sshOn(J, gearAddr(p, "edge"), ["show ip nat translations"]); assert.match(xl, new RegExp("^icmp " + esc(K.first) + ":", "m"), "translated to the block's first address");
  /* provider A's line pulled: through provider B */
  const mc = J.sim.net.cables.find((c) => [c.a.dev, c.b.dev].includes("modem") && [c.a.dev, c.b.dev].includes("edge")); B.act(J, { t: "pull", cable: mc.id });
  const pg2 = (B.act(J, { t: "cmd", dev: "sd1", line: "ping 8.8.8.8" }) || {}).out || ""; assert.match(pg2, /Reply from 8\.8\.8\.8: bytes=32/, "through provider B");
  assert.equal(J.sim.route("sd1", "8.8.8.8").isp, "isp2");
  const r2 = J.sim.bgpOf("edge").sessions.find((q) => q.ip === G.A.peer); assert.equal(r2.state, "Active", "provider A's session down with its line");
});

test("EN-J5: the tempting wrong ways each fail their own line for their own cause", () => {
  const s = seeds[0], o = () => B.open(EJ5, s), p = o().v.plan, G = p.bgp, K = G.block, w = (f) => { const J = o(); return run(J, solve5(J, f)); };
  const nb = (P) => "neighbor " + P.peer + " remote-as " + P.as, pool = "ip nat inside source list 1 pool " + G.pool + " overload", pl = "ip nat pool " + G.pool + " " + K.first + " " + K.last + " netmask " + K.mask;
  const cases = [
    ["the fibre ONT never cabled", (a) => a.filter((x) => !(x.t === "lay" && x.a.dev === "ont2")), "ont", "cable"],
    ["the fibre ONT into Gi0/5", (a) => a.map((x) => (x.t === "lay" && x.a.dev === "ont2" ? Object.assign({}, x, { b: { dev: "edge", port: "Gi0/5" } }) : x)), "ont", "port"],
    ["Gi0/0 left on DHCP", (a) => conSwap(0, "ip address " + G.A.ours + " " + G.A.mask, null)(conSwap(0, "no ip address dhcp", null)(a)), "links", "dhcp"],
    ["provider B's address in another block", conSwap(0, "ip address " + G.B.ours + " " + G.B.mask, "ip address 192.0.2.134 " + G.B.mask), "links", "baddr"],
    ["Gi0/4 not NAT outside", conSwap(0, "ip nat outside", null, "interface " + G.B.port), "links", "bnat"],
    ["Rafiki's AS mistyped", conSwap(0, "router bgp " + G.as, "router bgp 65001"), "sess", "ownas"],
    ["provider A's AS mistyped", conSwap(0, nb(G.A), "neighbor " + G.A.peer + " remote-as 64501"), "sess", "as"],
    ["provider B left out", conSwap(0, nb(G.B), null), "sess", "nonbr"],
    ["the neighbour statement at Rafiki's own end", (a) => conSwap(0, "neighbor " + G.A.peer + " weight " + G.weight, "neighbor " + G.A.ours + " weight " + G.weight)(conSwap(0, nb(G.A), "neighbor " + G.A.ours + " remote-as " + G.A.as)(a)), "sess", "nonbr"],
    ["no network statement", conSwap(0, "network " + K.net + " mask " + K.mask, null), "ann", "none"],
    ["the network without its mask", conSwap(0, "network " + K.net + " mask " + K.mask, "network " + K.net), "ann", "mask"],
    ["no route to Null0 for the block", conSwap(0, "ip route " + K.net + " " + K.mask + " Null0", null), "ann", "norib"],
    ["no weight", conSwap(0, "neighbor " + G.A.peer + " weight " + G.weight, null), "prim", "tie"],
    ["the weight on provider B", conSwap(0, "neighbor " + G.A.peer + " weight " + G.weight, "neighbor " + G.B.peer + " weight " + G.weight), "prim", "wrong"],
    ["still translating to Gi0/0's address", (a) => conSwap(0, pl, null)(conSwap(0, pool, null)(a)), "nat", "iface"],
    ["the pool without overload", conSwap(0, pool, pool.replace(" overload", "")), "nat", "over"],
    ["a pool of provider A's link", conSwap(0, pl, "ip nat pool " + G.pool + " " + G.A.ours + " " + G.A.ours + " netmask " + G.A.mask), "nat", "block"],
    ["never saved", conSwap(0, "copy running-config startup-config", null), "saved", "unsaved"]
  ];
  for (const [name, f, id, cause] of cases) { const J = w(f); assert.equal(line(J, id).cause, cause, name + ": " + line(J, id).ev); }
  /* Rafiki's AS mistyped: each provider refuses the router's OPEN, so neither session comes up (the line's cause reads the
     configuration; this holds the sessions themselves to it) */
  { const J = w(conSwap(0, "router bgp " + G.as, "router bgp 65001")), S = J.sim.bgpOf("edge").sessions;
    assert.ok(S.length === 2 && S.every((q) => q.state === "Idle"), "both sessions refused with the wrong own AS: " + S.map((q) => q.ip + " " + q.state).join(", ")); }
  /* the backup that isn't ready: B's interface not translating, or still translating to A's address: with A down, nobody gets out */
  { const J = w(conSwap(0, "ip nat outside", null, "interface " + G.B.port)); assert.equal(line(J, "fail").cause, "nat"); }
  { const J = w((a) => conSwap(0, pl, null)(conSwap(0, pool, null)(a))); assert.equal(line(J, "fail").cause, "nat", "translating to A's address: nothing translates what leaves by B"); }
  /* the block not in the table: nothing announced, so B carries no reply with A down */
  { const J = w(conSwap(0, "ip route " + K.net + " " + K.mask + " Null0", null)); assert.equal(line(J, "fail").cause, "ann"); }
  /* provider B left out: with A down there's no way out at all */
  { const J = w(conSwap(0, nb(G.B), null)); assert.equal(line(J, "fail").cause, "noroute"); }
});

test("EN-J5: other right ways pass: the pool by prefix length and smaller, descriptions, a router ID, a weight of 300, the network statement first", () => {
  const s = seeds[0], o = () => B.open(EJ5, s), p = o().v.plan, G = p.bgp, K = G.block, pl = "ip nat pool " + G.pool + " " + K.first + " " + K.last + " netmask " + K.mask;
  const f = (a) => {
    a = conSwap(0, pl, "ip nat pool " + G.pool + " " + K.first + " " + K.first.replace(/\d+$/, (n) => +n + 2) + " prefix-length 29")(a);
    a = conSwap(0, "neighbor " + G.A.peer + " weight " + G.weight, "neighbor " + G.A.peer + " weight 300")(a);
    a = conAdd(0, "router bgp " + G.as, ["bgp router-id 10.255.255.1", "network " + K.net + " mask " + K.mask, "neighbor " + G.A.peer + " remote-as " + G.A.as, "neighbor " + G.A.peer + " description " + G.aDesc])(a);
    return a;
  };
  const J = o(); run(J, solve5(J, f));
  for (const r of B.check(J).res) assert.ok(r.ok, r.id + ": " + r.ev);
});

test("EN-J5: rungs and the ladder; a saved job replays exactly; the help never names a password, an address, an AS or the pool", () => {
  const J = B.open(EJ5, seeds[0]), p = J.v.plan, G = p.bgp, K = G.block;
  const texts = [].concat(...EJ5.reqs.map((q) => [q.text, q.rung1(J.v, J.sim), q.rung2(J.v, J.sim), q.ok(J.v, J.sim)]), [EJ5.mason]).map((x) => String(x).toLowerCase());
  for (const t of texts) for (const bad of [p.secret, p.console, G.A.peer, G.A.ours, G.B.peer, G.B.ours, K.net, K.first, K.last, "64500", "64510", "65010", G.pool, "weight 200"].map((x) => String(x).toLowerCase())) assert.ok(t.indexOf(bad) < 0, "names " + bad + ": " + t);
  for (const q of EJ5.reqs.filter((r) => r.id !== "saved")) assert.ok(q.causes(J.sim, J.v).length >= 2, q.id + " has two causes or more, so the third rung can narrow");
  const U = B.open(EJ5, seeds[0]); run(U, EJ5.solve(U.v).slice(0, 18));
  const R = B.restore(EJ5, JSON.parse(JSON.stringify(B.save(U))));
  assert.equal(JSON.stringify(R.sim.net), JSON.stringify(U.sim.net));
});

/* ---------------------------------------------------------------- EN-J6, a firewall: inside, outside and a screened subnet */
const EJ6 = ENTERPRISE_JOBS.find((d) => d.id === "EN-J6");
const solve6 = (J, swap) => { const acts = EJ6.solve(J.v); return swap ? swap(acts) : acts; };
const GI6 = (p) => "GigabitEthernet" + p.slice(2);

test("EN-J6 starts with its work still to do, for the real reason; the walk-through passes every line", () => {
  for (const s of seeds.slice(0, Math.max(1, N - 1))) {
    let J = B.open(EJ6, s), c = B.check(J);
    for (const r of c.res) { if (EJ6.already.indexOf(r.id) >= 0) assert.ok(r.ok, s + " " + r.id + " met before any work: " + r.ev); else { assert.equal(r.ok, false, s + " " + r.id); assert.ok(r.ev && r.ev.length > 10); } }
    assert.equal(line(J, "cable").cause, "box"); assert.equal(line(J, "zones").cause, "name"); assert.equal(line(J, "edge").cause, "addr"); assert.equal(line(J, "ospf").cause, "proc");
    assert.equal(line(J, "bypass").cause, "g3"); assert.equal(line(J, "pub").cause, "none"); assert.equal(line(J, "outside").cause, "names"); assert.equal(line(J, "dmz").cause, "reach"); assert.equal(line(J, "mgmt").cause, "enable");
    J = B.open(EJ6, s); run(J, EJ6.solve(J.v)); c = B.check(J);
    for (const r of c.res) assert.ok(r.ok, s + " " + r.id + " not met after the walk-through: " + r.ev);
    assert.equal(J.done, true);
  }
});

test("EN-J6: the firewall's own view (names and levels, its routes by OSPF, the list, packet-tracer, what it tracks) and how it judges: the screened subnet can't call the inside, the far interface never answers, SSH only from inside", () => {
  const s = seeds[0], J = B.open(EJ6, s); run(J, EJ6.solve(J.v)); const p = J.v.plan, W = p.fw, esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pg = (B.act(J, { t: "cmd", dev: "sd1", line: "ping 8.8.8.8" }) || {}).out || ""; assert.match(pg, /Reply from 8\.8\.8\.8: bytes=32/, "pings answered through the firewall");
  const [nm, rt, acl, pt1, pt2, rc, conn] = sshOn(J, W.ins.ip, ["show nameif", "show route", "show access-list", "packet-tracer input outside tcp 203.0.113.50 51000 " + W.web.ip + " 443", "packet-tracer input outside tcp 203.0.113.50 51000 " + p.srv.fsrv.ip + " 22", "show running-config", "show conn"]);
  assert.match(nm, new RegExp("^" + esc(GI6(W.out.port)) + "\\s+outside\\s+0$", "m")); assert.match(nm, new RegExp("^" + esc(GI6(W.ins.port)) + "\\s+inside\\s+100$", "m")); assert.match(nm, new RegExp("^" + esc(GI6(W.dmz.port)) + "\\s+dmz\\s+50$", "m"));
  assert.match(rt, new RegExp("^O\\*E2\\s+0\\.0\\.0\\.0 0\\.0\\.0\\.0 \\[110\\/1\\] via " + esc(W.out.edgeIp) + ", .*, outside$", "m"), "the way out learned from the edge router, on the outside");
  assert.match(rt, new RegExp("^C\\s+" + esc(W.dmz.net) + " " + esc(W.dmz.mask) + " is directly connected, dmz$", "m"));
  assert.match(rt, new RegExp("^O\\s+" + esc(p.vlans.svc.net) + " 255\\.255\\.255\\.0 \\[110\\/\\d+\\] via " + esc(W.ins.coreIp) + ", .*, inside$", "m"), "the desks' networks learned from core switch 1");
  assert.match(acl, new RegExp("access-list " + W.acl + " line 1 extended permit tcp any host " + esc(W.web.ip) + " eq https \\(hitcnt=\\d+\\)"));
  assert.match(pt1, /Action: allow/); assert.match(pt1, new RegExp("access-list " + W.acl + " extended permit tcp any host " + esc(W.web.ip) + " eq https"));
  assert.match(pt2, /Action: drop/); assert.match(pt2, /Drop-reason: \(acl-drop\)/);
  assert.match(rc, /^  inspect icmp$/m); assert.match(rc, new RegExp("^ssh " + esc(W.campus) + " 255\\.255\\.0\\.0 inside$", "m")); assert.match(rc, /^aaa authentication ssh console LOCAL$/m);
  for (const secret of [p.secret, p.userPw]) assert.ok(rc.indexOf(secret) < 0, "no password in the running configuration");
  assert.match(conn, /^ICMP outside 8\.8\.8\.8 inside /m, "the ping it tracked");
  /* how it judges */
  const r1 = J.sim.route("web", p.srv.fsrv.ip, { proto: "tcp", port: 22, sport: 50022 }); assert.equal(r1.fail, "blocked"); assert.equal(r1.fw, "lower", "the screened subnet can't start a conversation with the inside");
  assert.ok(J.sim.fromInternet(W.web.pub, 443).ok, "HTTPS from the internet reaches the web server");
  assert.equal(J.sim.fromInternet(W.web.pub, 22).ok, undefined, "SSH from the internet doesn't");
  const far = (B.act(J, { t: "cmd", dev: "sd1", line: "ping -n 2 " + W.out.ip }) || {}).out || ""; assert.match(far, /Request timed out/, "the firewall's far interface never answers");
  const near = (B.act(J, { t: "cmd", dev: "sd1", line: "ping -n 2 " + W.ins.ip }) || {}).out || ""; assert.match(near, /Reply from/, "its near interface does");
  const sb = (B.act(J, { t: "cmd", dev: "bpc1", line: "ssh " + p.user + "@" + W.out.ip }) || {}).out || ""; assert.match(sb, /Connection refused/, "SSH from the branch, arriving on the outside, is refused");
  /* curl from a desk: the site's headers through the firewall; refused without -k (the certificate is for the site's name); plain HTTP sent on */
  const cu = (l) => (B.act(J, { t: "cmd", dev: "sd1", line: l }) || {}).out || "";
  assert.match(cu("curl -kI https://" + W.web.ip), /^HTTP\/1\.1 200 OK$/m); assert.match(cu("curl https://" + W.web.ip), /^curl: \(60\) SSL: no alternative certificate subject name matches target host name/m);
  assert.match(cu("curl -I http://" + W.web.ip), /^Location: https:\/\/www\.rafiki-it\.example\/$/m); assert.match(cu("curl -kI https://" + p.srv.fsrv.ip), /^curl: \(7\) Failed to connect/m, "nothing listens on 443 on the file server");
});

test("EN-J6: the tempting wrong ways each fail their own line for their own cause", () => {
  const s = seeds[0], o = () => B.open(EJ6, s), p = o().v.plan, W = p.fw, G = p.bgp, K = G.block, S = p.shop, w = (f) => { const J = o(); return run(J, solve6(J, f)); };
  const st = "ip nat inside source static tcp " + W.web.ip + " 443 " + W.web.pub + " 443", pl = "ip nat pool " + G.pool + " " + K.first + " " + W.poolEnd + " netmask " + K.mask;
  const A1 = "access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq https", A2 = "access-list " + W.acl + " extended permit ip " + W.campus + " 255.255.0.0 any", A3 = "access-list " + W.acl + " extended permit ip " + S.lan.net + " " + S.lan.mask + " any";
  const cases = [
    ["the old run left in", drop((x) => x.t === "pull" && x.cable === "c-core-1"), "cable", "old"],
    ["the outside never named", conSwap(0, "nameif outside", null), "zones", "name"],
    ["the screened subnet left at level 0", conSwap(0, "security-level 50", null), "zones", "level"],
    ["the inside at level 0", conSwap(0, "security-level 100", "security-level 0"), "zones", "level"],
    ["the screened subnet's interface never opened", conSwap(0, "no shutdown", null, "nameif dmz"), "zones", "shut"],
    ["the inside on the wrong address", conSwap(0, "ip address " + W.ins.ip + " " + W.ins.mask, "ip address " + W.ins.coreIp + " " + W.ins.mask), "zones", "addr"],
    ["the edge router's end left on its old address", conSwap(1, "ip address " + W.out.edgeIp + " " + W.out.mask, null), "edge", "addr"],
    ["no OSPF on the new link at the edge router", conSwap(1, "network " + W.out.net + " 0.0.0.3 area 0", null), "edge", "ospf"],
    ["the screened subnet left out of OSPF", conSwap(0, "network " + W.dmz.net + " " + W.dmz.mask + " area 0", null), "ospf", "dmz"],
    ["no OSPF on the inside", conSwap(0, "network " + W.ins.net + " " + W.ins.mask + " area 0", null), "ospf", "in"],
    ["core switch 2's link left up", conSwap(1, "shutdown", null, "interface " + GI6(W.oldCore2)), "bypass", "g3"],
    ["the website never mapped", conSwap(1, st, null), "pub", "none"],
    ["the website mapped on port 80", conSwap(1, st, st.replace(/ 443 /, " 80 ").replace(/ 443$/, " 80")), "pub", "wrong"],
    ["the pool left as it was", conSwap(1, pl, null), "pub", "clash"],
    ["the list never applied", conSwap(0, "access-group " + W.acl + " in interface outside", null), "outside", "web"],
    ["a list letting everything in", conSwap(0, A1, "access-list " + W.acl + " extended permit ip any any"), "outside", "wide"],
    ["the branch left out of the list", conSwap(0, A2, null), "outside", "branch"],
    ["the shop left out of the list", conSwap(0, A3, null), "outside", "shop"],
    ["ICMP not inspected", conSwap(0, "inspect icmp", null), "works", "icmp"],
    ["SSH let in from the outside", conSwap(0, "ssh " + W.campus + " 255.255.0.0 inside", "ssh 0.0.0.0 0.0.0.0 outside"), "mgmt", "wide"],
    ["no ssh line at all", conSwap(0, "ssh " + W.campus + " 255.255.0.0 inside", null), "mgmt", "allow"],
    ["SSH logins not on the local users", conSwap(0, "aaa authentication ssh console LOCAL", null), "mgmt", "aaa"],
    ["the screened subnet at 100, same-level traffic permitted", (a) => conAdd(0, "inspect icmp", ["exit", "exit", "same-security-traffic permit inter-interface"])(conSwap(0, "security-level 50", "security-level 100")(a)), "dmz", "open"],
    ["the firewall never saved", conSwap(0, "write memory", null), "saved", "fw"]
  ];
  for (const [name, f, id, cause] of cases) { const J = w(f); assert.equal(line(J, id).cause, cause, name + ": " + line(J, id).ev); }
  /* the list never applied: the website can't be reached from the internet either */
  { const J = w(conSwap(0, "access-group " + W.acl + " in interface outside", null)); assert.equal(line(J, "pub").cause, "blocked"); }
});

test("EN-J6: more wrong ways, each for its own cause: a firewall run on the wrong port, the edge router's end undescribed, no neighbour outside, a run round the firewall, no route on to the screened subnet, no login, no keys", () => {
  /* EN-J6's Node plants (7 December 2026): nine of these causes could be switched off without a test failing */
  const s = seeds[0], o = () => B.open(EJ6, s), p = o().v.plan, W = p.fw, w = (f) => { const J = o(); return run(J, solve6(J, f)); };
  const has = (x, d, port) => (x.a.dev === d && x.a.port === port) || (x.b.dev === d && x.b.port === port);
  const moveEnd = (dev, port, endDev, to) => (acts) => acts.map((x) => { if (x.t !== "lay" || !has(x, dev, port)) return x; const y = JSON.parse(JSON.stringify(x)); (y.a.dev === endDev ? y.a : y.b).port = to; return y; });
  const cases = [
    ["the outside run on the firewall's Gi0/5", moveEnd("fw", W.out.port, "fw", "Gi0/5"), "cable", "out"],
    ["the outside run on the edge router's Gi0/5", moveEnd("fw", W.out.port, "edge", "Gi0/5"), "cable", "out"],
    ["the inside run on the firewall's Gi0/5", moveEnd("fw", W.ins.port, "fw", "Gi0/5"), "cable", "in"],
    ["the web server on the firewall's Gi0/5", moveEnd("web", "eno1", "fw", "Gi0/5"), "cable", "dmz"],
    ["the edge router's end never described", conSwap(1, "description " + W.out.edgeDesc, null), "edge", "desc"],
    ["the outside link left out of the firewall's OSPF", conSwap(0, "network " + W.out.net + " " + W.out.mask + " area 0", null), "ospf", "out"],
    ["the screened subnet left out of OSPF: the edge router has no way on to it", conSwap(0, "network " + W.dmz.net + " " + W.dmz.mask + " area 0", null), "pub", "other"],
    ["no login for the records' user", conSwap(0, "username " + p.user + " password " + p.userPw + " privilege 15", null), "mgmt", "user"],
    ["no RSA keys", conSwap(0, "crypto key generate rsa modulus 2048", null), "mgmt", "keys"]
  ];
  for (const [name, f, id, cause] of cases) { const J = w(f); assert.equal(line(J, id).cause, cause, name + ": " + line(J, id).ev); }
  /* core switch 2's link shut as asked, but a new run from core switch 1 straight to the edge router, routed and in OSPF: the desks go round the firewall */
  { const J = o(); run(J, EJ6.solve(J.v)); const b = W.out.net.split(".").slice(0, 2).join("."), net = b + ".255.100";
    B.act(J, { t: "lay", a: { dev: "edge", port: "Gi0/5" }, b: { dev: "core1", port: "23" } });
    sshOn(J, W.ins.coreIp, ["configure terminal", "interface gi0/23", "no switchport", "ip address " + b + ".255.102 255.255.255.252", "no shutdown", "exit", "router ospf 1", "network " + net + " 0.0.0.3 area 0", "end"]);
    sshOn(J, W.out.edgeIp, ["configure terminal", "interface gi0/5", "ip address " + b + ".255.101 255.255.255.252", "ip nat inside", "no shutdown", "exit", "router ospf 1", "network " + net + " 0.0.0.3 area 0", "end"]);
    const r = J.sim.route("sd1", "8.8.8.8", { proto: "tcp", port: 443, sport: 50443 }); assert.ok(r.internet && r.fwVia !== "fw", "the service desk reaches the internet without the firewall");
    assert.equal(line(J, "bypass").cause, "round", line(J, "bypass").ev); }
});

test("EN-J6: an interface without a name passes nothing, even with a level and an address (the firewall's own rule)", () => {
  /* not reachable through the page (an unnamed interface also loses its address, so nothing is routed out of it or answered on it), held here */
  const r = FW.newFirewall({}), [g0, g1] = FW.FW_PORTS;
  Object.assign(r.ifs[g0], { nameif: null, sec: 100, ip: "10.0.0.1", mask: "255.255.255.0", shutdown: false }); Object.assign(r.ifs[g1], { nameif: "outside", sec: 0, ip: "10.0.1.1", mask: "255.255.255.0", shutdown: false });
  const pk = { proto: "tcp", src: "10.0.0.5", dst: "8.8.8.8", port: 443, sport: 50443 };
  assert.deepEqual(FW.fwVerdict(r, g0, g1, pk, false), { ok: false, why: "nameif" });
  r.ifs[g0].nameif = "inside"; assert.equal(FW.fwVerdict(r, g0, g1, pk, false).ok, true, "named, higher to lower passes");
  /* two interfaces at one level pass nothing between them until same-security-traffic is permitted (a Node plant found it untested) */
  r.ifs[g1].sec = 100; assert.deepEqual(FW.fwVerdict(r, g0, g1, pk, false), { ok: false, why: "same-level" }); r.sameSec = true; assert.equal(FW.fwVerdict(r, g0, g1, pk, false).ok, true);
});

test("EN-J6: the screened subnet raised to the inside's level, same-level traffic not permitted: nothing crosses between them either way", () => {
  const s = seeds[0], J = B.open(EJ6, s), p = J.v.plan, W = p.fw; run(J, solve6(J, conSwap(0, "security-level 50", "security-level 100")));
  const a = J.sim.route("sd1", W.web.ip, { proto: "tcp", port: 443, sport: 50443 }), b = J.sim.route("web", p.srv.fsrv.ip, { proto: "tcp", port: 22, sport: 50022 });
  assert.equal(a.fail, "blocked"); assert.equal(a.fw, "same-level", "the service desk can't reach the web server"); assert.equal(b.fail, "blocked"); assert.equal(b.fw, "same-level", "nor the web server the file server");
});

test("EN-J6: an unnamed outside carries no address (no route on it, the way out unreachable); traffic in on the list counts its hits; a curl is tracked", () => {
  /* two more causes EN-J6's Node plants could switch off unnoticed (8 December 2026) */
  const s = seeds[0];
  { const J = B.open(EJ6, s), p = J.v.plan, W = p.fw; run(J, solve6(J, conSwap(0, "nameif outside", null)));
    const [rt] = sshOn(J, W.ins.ip, ["show route"]); assert.ok(rt.indexOf(W.out.net) < 0, "no route on the unnamed outside: " + rt);
    const r = J.sim.route("sd1", "8.8.8.8", { proto: "tcp", port: 443, sport: 50443 }); assert.equal(r.fail, "net-unreachable"); assert.equal(r.why, "no-route"); }
  { const J = B.open(EJ6, s), p = J.v.plan, W = p.fw; run(J, EJ6.solve(J.v)); const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    B.act(J, { t: "cmd", dev: "bpc1", line: "ping -n 2 " + p.srv.fsrv.ip });
    const [acl] = sshOn(J, W.ins.ip, ["show access-list"]);
    assert.match(acl, new RegExp("extended permit ip " + esc(W.campus) + " 255\\.255\\.0\\.0 any \\(hitcnt=[1-9]\\d*\\)"), "the branch's pings counted on the campus's line: " + acl); }
  /* curl from the service desk to the web server: the firewall tracks the conversation (show conn), as it does a ping */
  { const J = B.open(EJ6, s), p = J.v.plan, W = p.fw; run(J, EJ6.solve(J.v)); const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    B.act(J, { t: "cmd", dev: "sd1", line: "curl -kI https://" + W.web.ip });
    const [cn] = sshOn(J, W.ins.ip, ["show conn"]); assert.match(cn, new RegExp("^TCP dmz " + esc(W.web.ip) + ":443 inside ", "m"), "the curl's conversation tracked: " + cn); }
});

test("EN-J6: other right ways pass: each site's own networks in the list, port numbers for names, the website mapped one to one, a static default as well as OSPF, more inspected", () => {
  const s = seeds[0], o = () => B.open(EJ6, s), p = o().v.plan, W = p.fw, S = p.shop, Br = p.branch;
  const A1 = "access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq https", A2 = "access-list " + W.acl + " extended permit ip " + W.campus + " 255.255.0.0 any";
  const st = "ip nat inside source static tcp " + W.web.ip + " 443 " + W.web.pub + " 443";
  const f = (a) => {
    a = conSwap(0, A1, "access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq 443")(a);
    a = conSwap(0, A2, "access-list " + W.acl + " extended permit ip " + Br.lan.net + " " + Br.lan.mask + " any")(a);
    a = conAdd(0, "inspect icmp", ["inspect http"])(a);
    a = conAdd(0, "write memory", ["configure terminal", "route outside 0.0.0.0 0.0.0.0 " + W.out.edgeIp, "end", "write memory"])(a);
    a = conSwap(1, st, "ip nat inside source static " + W.web.ip + " " + W.web.pub)(a);
    return a;
  };
  const J = o(); run(J, solve6(J, f));
  for (const r of B.check(J).res) assert.ok(r.ok, r.id + ": " + r.ev);
});

test("EN-J6: rungs and the ladder; a saved job replays exactly; the help never names a password, an address, a level or the fix", () => {
  const J = B.open(EJ6, seeds[0]), p = J.v.plan, W = p.fw;
  const texts = [].concat(...EJ6.reqs.map((q) => [q.text, q.rung1(J.v, J.sim), q.rung2(J.v, J.sim), q.ok(J.v, J.sim)]), [EJ6.mason]).map((x) => String(x).toLowerCase());
  for (const t of texts) for (const bad of [p.secret, p.userPw, W.out.ip, W.ins.ip, W.dmz.ip, W.web.ip, W.web.pub, W.poolEnd, W.out.edgeIp, W.acl, "inspect icmp", "security-level 50", "same-security", "nameif dmz"].map((x) => String(x).toLowerCase())) assert.ok(t.indexOf(bad) < 0, "names " + bad + ": " + t);
  for (const q of EJ6.reqs) assert.ok(q.causes(J.sim, J.v).length >= 2, q.id + " has two causes or more, so the third rung can narrow");
  const U = B.open(EJ6, seeds[0]); run(U, EJ6.solve(U.v).slice(0, 30));
  const R = B.restore(EJ6, JSON.parse(JSON.stringify(B.save(U))));
  assert.equal(JSON.stringify(R.sim.net), JSON.stringify(U.sim.net));
});

/* ---------------------------------------------------------------- EN-J7, a site-to-site VPN to the branch */
const EJ7 = ENTERPRISE_JOBS.find((d) => d.id === "EN-J7");
const solve7 = (J, swap) => { const acts = EJ7.solve(J.v); return swap ? swap(acts) : acts; };
/* the lines typed over SSH from the service desk PC: the branch router's session first (k 0), the edge router's second (k 1) */
const sdAt = (acts, k) => { const s = acts.map((x, i) => (x.dev === "sd1" && /^ssh /.test(x.line || "") ? i : -1)).filter((i) => i >= 0); return [s[k], k + 1 < s.length ? s[k + 1] : acts.length]; };
const sdSwap = (k, from, to, after) => (acts) => { const [a, e] = sdAt(acts, k), out = acts.slice(); let gate = after ? -1 : a; for (let i = a; i < e; i++) { const x = out[i]; if (after && gate < 0 && x.line === after) { gate = i; continue; } if (gate >= 0 && x.dev === "sd1" && x.line === from) { out[i] = to == null ? null : Object.assign({}, x, { line: to }); break; } } return out.filter(Boolean); };
const sdAdd = (k, after, lines) => (acts) => { const [a, e] = sdAt(acts, k), i = acts.findIndex((x, j) => j >= a && j < e && x.line === after); return acts.slice(0, i + 1).concat(lines.map((l) => ({ t: "cmd", dev: "sd1", line: l })), acts.slice(i + 1)); };
const pullLine = (J) => { const f = J.sim.net.cables.find((c) => c.kind === "fibre" && [c.a.dev, c.b.dev].includes("brt") && [c.a.dev, c.b.dev].includes("edge")); B.act(J, { t: "pull", cable: f.id }); };

test("EN-J7 starts with its work still to do, for the real reason; the walk-through passes every line", () => {
  for (const s of seeds.slice(0, Math.max(1, N - 1))) {
    let J = B.open(EJ7, s), c = B.check(J);
    for (const r of c.res) { if (EJ7.already.indexOf(r.id) >= 0) assert.ok(r.ok, s + " " + r.id + " met before any work: " + r.ev); else { assert.equal(r.ok, false, s + " " + r.id); assert.ok(r.ev && r.ev.length > 10); } }
    assert.equal(line(J, "ont").cause, "none"); assert.equal(line(J, "wan").cause, "addr"); assert.equal(line(J, "tun").cause, "notun"); assert.equal(line(J, "under").cause, "line");
    assert.equal(line(J, "prot").cause, "notun"); assert.equal(line(J, "ike").cause, "notun"); assert.equal(line(J, "fail").cause, "notun");
    J = B.open(EJ7, s); run(J, EJ7.solve(J.v)); c = B.check(J);
    for (const r of c.res) assert.ok(r.ok, s + " " + r.id + " not met after the walk-through: " + r.ev);
    assert.equal(J.done, true);
  }
});

test("EN-J7: the routers' own view (the ISAKMP SA, the IPsec SAs, the tunnel, OSPF across it, the line preferred) and the tunnel taking over with the line pulled", () => {
  const s = seeds[0], J = B.open(EJ7, s); run(J, EJ7.solve(J.v)); const p = J.v.plan, V = p.vpn, B2 = p.branch, esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const E = p.fw.out.edgeIp;
  const [ike, ips, tun, nb, rt, pol, run1, br] = sshOn(J, E, ["show crypto isakmp sa", "show crypto ipsec sa", "show interfaces tunnel 0", "show ip ospf neighbor", "show ip route", "show crypto isakmp policy", "show running-config", "show ip interface brief"]);
  assert.match(ike, new RegExp("^" + esc(V.C.ours) + "\\s+" + esc(V.hqPub) + "\\s+QM_IDLE\\s+\\d+ ACTIVE$", "m"), "phase 1 up: QM_IDLE");
  assert.match(ips, /^interface: Tunnel0$/m); assert.match(ips, /transform: esp-256-aes esp-sha256-hmac ,/); assert.match(ips, new RegExp("remote crypto endpt\\.: " + esc(V.C.ours)));
  assert.match(ips, /#pkts encaps: 0,/, "nothing through the tunnel while the leased line is up");
  assert.match(tun, /^Tunnel0 is up, line protocol is up$/m); assert.match(tun, /Tunnel protocol\/transport IPSEC\/IP/); assert.match(tun, new RegExp("Tunnel protection via IPSec \\(profile \"" + V.prof + "\"\\)")); assert.match(tun, new RegExp("Tunnel source " + esc(V.hqPub) + " \\(GigabitEthernet0/0\\), destination " + esc(V.C.ours)));
  assert.match(nb, new RegExp("FULL/\\S+\\s+\\S+\\s+" + esc(V.tun.br) + "\\s+Tunnel0$", "m"), "full neighbours across the tunnel");
  assert.match(rt, new RegExp("^O\\s+" + esc(B2.lan.net) + "/24 \\[110/\\d+\\] via " + esc(B2.link.br) + ", GigabitEthernet0/9$", "m"), "the branch by the leased line");
  assert.match(pol, /Protection suite of priority 10/); assert.match(pol, /AES - Advanced Encryption Standard \(256 bit keys\)\./); assert.match(pol, /Diffie-Hellman group:\s+#14 \(2048 bit\)/); assert.match(pol, /Pre-Shared Key/);
  assert.match(run1, /^crypto isakmp policy 10$/m); assert.match(run1, /^ encr aes 256$/m); assert.match(run1, /^ hash sha256$/m); assert.match(run1, /^ authentication pre-share$/m); assert.match(run1, /^ group 14$/m);
  assert.match(run1, new RegExp("^crypto ipsec transform-set " + V.ts + " esp-aes 256 esp-sha256-hmac$", "m")); assert.match(run1, /^interface Tunnel0$/m); assert.match(run1, /^ tunnel mode ipsec ipv4$/m); assert.match(run1, /^ ip nat inside$/m);
  assert.match(br, /^Tunnel0\s+\S+\s+YES manual\s+up\s+up$/m);
  /* the branch router's side: its route to HQ's public address out of its own line */
  const [brt] = sshOn(J, B2.link.br, ["show ip route"]);
  assert.match(brt, new RegExp("^S\\s+" + esc(V.hqPub) + "/32 \\[1/0\\] via " + esc(V.C.peer), "m"));
  /* the line pulled: the branch reaches the file server and the internet through the tunnel, and the counters climb */
  pullLine(J);
  const tr = (B.act(J, { t: "cmd", dev: "bpc1", line: "tracert -d " + p.srv.fsrv.ip }) || {}).out || ""; assert.match(tr, new RegExp("\\s" + esc(V.tun.hq) + "\\s"), "the second hop is the edge router's end of the tunnel");
  const pg = (B.act(J, { t: "cmd", dev: "bpc1", line: "ping 8.8.8.8" }) || {}).out || ""; assert.match(pg, /Reply from 8\.8\.8\.8: bytes=32/, "out to the internet through HQ, translated at the edge");
  const [ips2, nb2] = sshOn(J, E, ["show crypto ipsec sa", "show ip route " + B2.lan.net]);
  assert.match(ips2, /#pkts encaps: [1-9]\d*,/); assert.match(ips2, /#pkts decaps: [1-9]\d*,/);
  /* a GRE tunnel facing an IPsec one never comes up; a key typed wrong stops phase 1 at MM_KEY_EXCH */
  const K = B.open(EJ7, s); run(K, solve7(K, sdSwap(0, "crypto isakmp key " + V.key + " address " + V.hqPub, "crypto isakmp key " + V.key + "x address " + V.hqPub)));
  const [ike3] = sshOn(K, E, ["show crypto isakmp sa"]); assert.match(ike3, /MM_KEY_EXCH/);
  const [tun3] = sshOn(K, E, ["show interfaces tunnel 0"]); assert.match(tun3, /^Tunnel0 is up, line protocol is down$/m);
});

test("EN-J7: the tempting wrong ways each fail their own line for their own cause", () => {
  const s = seeds[0], o = () => B.open(EJ7, s), p = o().v.plan, V = p.vpn, B2 = p.branch, w = (f) => { const J = o(); return run(J, solve7(J, f)); };
  const hr = "ip route " + V.hqPub + " 255.255.255.255 " + V.C.peer;
  const cases = [
    ["the fibre ONT into the wrong port", (a) => a.map((x) => (x.t === "lay" && x.a.dev === "bont" ? Object.assign({}, x, { b: { dev: "brt", port: "Gi0/3" } }) : x)), "ont", "port"],
    ["the branch's line on the wrong address", sdSwap(0, "ip address " + V.C.ours + " " + V.C.mask, "ip address " + V.C.peer + " " + V.C.mask), "wan", "addr", null, "route"],   /* the port is up and its route there, but it isn't the address the provider serves: no way out */
    ["the branch's line left shut", sdSwap(0, "no shutdown", null, "interface " + V.C.port), "wan", "shut"],
    ["no host route at the branch: the tunnel would ride the leased line", sdSwap(0, hr, null), "under", "brt", "far"],
    ["the edge router's tunnel aimed at the wrong address", sdSwap(1, "tunnel destination " + V.C.ours, "tunnel destination " + V.C.peer), "tun", "dst", "far"],
    ["the branch's tunnel starting from its LAN port", sdSwap(0, "tunnel source " + V.C.port, "tunnel source " + B2.lanPort), "tun", "src", "far"],
    ["the branch's tunnel on the wrong address", sdSwap(0, "ip address " + V.tun.br + " " + V.tun.mask, "ip address " + V.tun.hq + " " + V.tun.mask), "tun", "addr"],
    ["no protection on the branch's tunnel", sdSwap(0, "tunnel protection ipsec profile " + V.prof, null), "prot", "noprot", "ts-farnone", "noprot"],   /* and the branch router's own end says why: IPsec mode with no profile to protect it */
    ["the edge router's tunnel left GRE", sdSwap(1, "tunnel mode ipsec ipv4", null), "prot", "mode", "mode"],
    ["the edge router's ISAKMP hash left as it came", sdSwap(1, "hash sha256", null), "ike", "policy", "ike-policy"],
    ["the branch router's group 5", sdSwap(0, "group " + V.group, "group 5"), "ike", "policy", "ike-policy"],
    ["the key typed wrong at the branch", sdSwap(0, "crypto isakmp key " + V.key + " address " + V.hqPub, "crypto isakmp key " + V.key.toLowerCase() + " address " + V.hqPub), "ike", "key", "ike-key"],
    ["the edge router's key for the wrong address", sdSwap(1, "crypto isakmp key " + V.key + " address " + V.C.ours, "crypto isakmp key " + V.key + " address " + V.C.peer), "ike", "nokey", "ike-nokey"],
    ["the edge router's transform set with AES 128", sdSwap(1, "crypto ipsec transform-set " + V.ts + " esp-aes 256 esp-sha256-hmac", "crypto ipsec transform-set " + V.ts + " esp-aes esp-sha256-hmac"), "sa", "ts", "ts"],
    ["the branch's transform set in transport mode", sdSwap(0, "mode tunnel", "mode transport"), "sa", "ts", "ts"],
    ["no OSPF on the branch's tunnel", sdSwap(0, "network " + V.tun.net + " 0.0.0.3 area 0", null), "ospf", "net"],
    ["OSPF passive on the edge router's tunnel", sdAdd(1, "network " + V.tun.net + " 0.0.0.3 area 0", ["passive-interface Tunnel0"]), "ospf", "passive"],
    ["the tunnel's cost brought down to 1 at both ends", (a) => sdAdd(1, "tunnel protection ipsec profile " + V.prof, ["ip ospf cost 1"])(sdAdd(0, "tunnel protection ipsec profile " + V.prof, ["ip ospf cost 1"])(a)), "pref", "edge"],
    ["the tunnel not translated at the edge", sdSwap(1, "ip nat inside", null), "fail", "nat"],
    ["the branch router never saved", sdSwap(0, "copy running-config startup-config", null), "saved", "unsaved-brt"]
  ];
  /* the cases about the tunnel name the simulation's own reason too (found by the plants, 2 December 2026: each line's cause is worked out from
     the two configurations, so an engine that let any two transform sets, policies or keys agree, or any far end pair, passed this test) */
  cases.push(["the branch's line not described", sdSwap(0, "description " + V.desc.wan, null), "wan", "desc"]);
  cases.push(["no ISAKMP policy at the branch", (a) => { let i = -1, skip = false; return a.filter((x) => { if (x.dev === "sd1" && /^ssh /.test(x.line || "")) i++; if (i !== 0) return true; if (/^crypto isakmp policy /.test(x.line || "")) { skip = true; return false; } if (skip && x.line === "exit") { skip = false; return false; } return !skip; }); }, "ike", "nopol", "ike-policy"]);
  for (const [name, f, id, cause, why, brWhy] of cases) {
    const J = w(f); assert.equal(line(J, id).cause, cause, name + ": " + line(J, id).ev);
    if (why) { const t = (J.sim.tunnels().edge || {}).Tunnel0 || {}; assert.ok(!t.up && t.why === why, name + ": the simulation's own tunnel down for the same reason (" + t.up + ", " + t.why + ")"); }
    if (brWhy) { const b = (J.sim.tunnels().brt || {}).Tunnel0 || {}; assert.ok(!b.up && b.why === brWhy, name + ": the branch router's own end down for its own reason (" + b.up + ", " + b.why + ")"); }
  }
  /* a tunnel down for a reason of IKE's: nothing for IPsec or OSPF to stand on */
  { const J = w(sdSwap(0, "crypto isakmp key " + V.key + " address " + V.hqPub, "crypto isakmp key " + V.key.toLowerCase() + " address " + V.hqPub)); assert.equal(line(J, "sa").cause, "down"); assert.equal(line(J, "ospf").cause, "nbr"); }
  /* no host route at the branch: the tunnel stays down, and the branch has no backup */
  { const J = w(sdSwap(0, hr, null)); assert.equal(line(J, "fail").cause, "notun");
    /* and the branch router's own end says why: its way to the edge router's public address isn't an internet port (it would be the
       leased line, by the OSPF default), so it never sends: a tunnel goes out only where its provider is */
    const b = (J.sim.tunnels().brt || {}).Tunnel0 || {}; assert.ok(!b.up && b.why === "route", "the branch router's tunnel down for want of a way out to the internet (" + b.up + ", " + b.why + ")"); }
  /* the branch's provider out (its port still up, the host route still there): the tunnel goes down at the branch for want of a way out,
     and comes back with the provider (found by the plants, 2 December 2026: an engine that took any route's port as the way out passed) */
  { const J = w((a) => a); assert.ok(((J.sim.tunnels().brt || {}).Tunnel0 || {}).up, "up on the walk-through");
    J.sim.net.isp3.outage = true; J.sim.bump();
    const [st] = sshOn(J, B2.link.br, ["show ip interface brief"]); assert.match(st, new RegExp("^GigabitEthernet" + V.C.port.slice(2) + "\\s+" + V.C.ours.replace(/\./g, "\\.") + "\\s+YES \\w+\\s+up\\s+up", "m"), "the branch's internet port still up, on its address");
    const b = (J.sim.tunnels().brt || {}).Tunnel0 || {}; assert.ok(!b.up && b.why === "route", "the provider out: the branch router's tunnel down for want of a way out (" + b.up + ", " + b.why + ")");
    J.sim.net.isp3.outage = false; J.sim.bump(); assert.ok(((J.sim.tunnels().brt || {}).Tunnel0 || {}).up, "back with the provider"); }
});

test("EN-J7: other right ways pass: another policy number, a spare policy as well, a shorter lifetime, GRE over IPsec at both ends, the host route by interface, a cost above the line's", () => {
  const s = seeds[0], o = () => B.open(EJ7, s), p = o().v.plan, V = p.vpn;
  const f = (a) => {
    a = sdSwap(0, "crypto isakmp policy " + V.policy, "crypto isakmp policy 20")(a);
    a = sdAdd(1, "configure terminal", ["crypto isakmp policy 5", "encryption 3des", "hash md5", "authentication pre-share", "group 2", "exit"])(a);
    a = sdAdd(1, "group " + V.group, ["lifetime 3600"])(a);
    a = sdSwap(0, "tunnel mode ipsec ipv4", "tunnel mode gre ip")(a); a = sdSwap(1, "tunnel mode ipsec ipv4", "tunnel mode gre ip")(a);
    a = sdSwap(0, "ip route " + V.hqPub + " 255.255.255.255 " + V.C.peer, "ip route " + V.hqPub + " 255.255.255.255 GigabitEthernet0/2")(a);
    a = sdAdd(1, "tunnel protection ipsec profile " + V.prof, ["ip ospf cost 500"])(a);
    return a;
  };
  const J = o(); run(J, solve7(J, f));
  for (const r of B.check(J).res) assert.ok(r.ok, r.id + ": " + r.ev);
});

test("EN-J7: rungs and the ladder; a saved job replays exactly; the help never names a key, an address or the fix", () => {
  const J = B.open(EJ7, seeds[0]), p = J.v.plan, V = p.vpn;
  const texts = [].concat(...EJ7.reqs.map((q) => [q.text, q.rung1(J.v, J.sim), q.rung2(J.v, J.sim), q.ok(J.v, J.sim)]), [EJ7.mason]).map((x) => String(x).toLowerCase());
  for (const t of texts) for (const bad of [p.secret, p.userPw, V.key, V.C.ours, V.C.peer, V.hqPub, V.tun.hq, V.tun.br, V.tun.net, V.ts, V.prof, "esp-aes", "group 14", "255.255.255.255", "tunnel mode ipsec"].map((x) => String(x).toLowerCase())) assert.ok(t.indexOf(bad) < 0, "names " + bad + ": " + t);
  for (const q of EJ7.reqs) assert.ok(q.causes(J.sim, J.v).length >= 2, q.id + " has two causes or more, so the third rung can narrow");
  const U = B.open(EJ7, seeds[0]); run(U, EJ7.solve(U.v).slice(0, 40));
  const R = B.restore(EJ7, JSON.parse(JSON.stringify(B.save(U))));
  assert.equal(JSON.stringify(R.sim.net), JSON.stringify(U.sim.net));
});

/* ---------------------------------------------------------------- EN-J8, remote access for the field technicians */
const EJ8 = ENTERPRISE_JOBS.find((d) => d.id === "EN-J8");
const solve8 = (J, swap) => { const acts = EJ8.solve(J.v); return swap ? swap(acts) : acts; };
const vpnAct = (f) => (acts) => acts.map((x) => (x.t === "vpnconnect" ? Object.assign({}, x, f(x)) : x));

test("EN-J8 starts with its work still to do, for the real reason; the walk-through passes every line", () => {
  for (const s of seeds.slice(0, Math.max(1, N - 1))) {
    let J = B.open(EJ8, s), c = B.check(J);
    for (const r of c.res) { if (EJ8.already.indexOf(r.id) >= 0) assert.ok(r.ok, s + " " + r.id + " met before any work: " + r.ev); else { assert.equal(r.ok, false, s + " " + r.id); assert.ok(r.ev && r.ev.length > 10); } }
    for (const [id, cause] of [["pub", "none"], ["pool", "none"], ["split", "none"], ["gp", "none"], ["tg", "none"], ["users", "none"], ["connect", "unreachable"], ["reach", "notconn"]]) assert.equal(line(J, id).cause, cause, s + " " + id);
    J = B.open(EJ8, s); run(J, EJ8.solve(J.v)); c = B.check(J);
    for (const r of c.res) assert.ok(r.ok, s + " " + r.id + " not met after the walk-through: " + r.ev);
    assert.equal(J.done, true);
  }
});

test("EN-J8: from the field laptop, out on the internet, the website answers at its public address (through the edge router's mapping and the firewall); with the mapping gone it times out, and curl never fails for want of who answered", () => {
  const s = seeds[0], J = B.open(EJ8, s); run(J, EJ8.solve(J.v));
  const W = J.v.plan.fw, curl = (line) => exec(J.sim, "rlap", line).out;
  assert.match(curl("curl -k -I https://" + W.web.pub), /HTTP\/\S+ 200/, "the site from outside");
  assert.match(curl("curl -I https://" + W.web.pub), /SSL: no alternative certificate subject name/, "by address, the certificate is for the site's name");
  assert.match(curl("curl -k -I https://8.8.8.8"), /Couldn't connect to server/, "an internet address that isn't ours: no answer");
  run(J, ["ssh " + J.v.plan.user + "@" + W.out.edgeIp, J.v.plan.userPw, "enable", J.v.plan.secret, "configure terminal", "no ip nat inside source static tcp " + W.web.ip + " 443 " + W.web.pub + " 443", "end", "exit"].map((l) => ({ t: "cmd", dev: "sd1", line: l })));
  assert.match(curl("curl -k -I https://" + W.web.pub), /Couldn't connect to server/, "with the mapping gone, nothing gets in: a timeout");
});

test("EN-J8: the firewall's view (the session, the client's host route, the pool), the laptop's (its adapters, both ways out), the client's own words", () => {
  const s = seeds[0], J = B.open(EJ8, s); run(J, EJ8.solve(J.v)); const p = J.v.plan, R = p.ra, W = p.fw, esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), D = (d, l) => (B.act(J, { t: "cmd", dev: d, line: l }) || {}).out || "";
  const [ses, rt, pl, run1] = sshOn(J, W.ins.ip, ["show vpn-sessiondb ssl-client", "show route", "show ip local pool " + R.pool, "show running-config"]);
  assert.match(ses, new RegExp("Username     : " + esc(R.techs[0].user))); assert.match(ses, new RegExp("Assigned IP  : " + esc(R.start))); assert.match(ses, new RegExp("Tunnel Group : " + R.tg));
  assert.match(rt, new RegExp("^V\\s+" + esc(R.start) + " 255\\.255\\.255\\.255 connected by VPN \\(advertised\\), outside$", "m"), "the client's host route");
  assert.match(pl, /\b240\s+0\s+1$/m, "one address in use, 240 free (.10 to .250 is 241)");
  assert.match(run1, new RegExp("^ip local pool " + R.pool + " " + esc(R.start) + "-" + esc(R.end) + " mask 255\\.255\\.255\\.0$", "m")); assert.match(run1, /^webvpn$/m); assert.match(run1, /^ client enable$/m);
  assert.match(run1, new RegExp("^access-list " + R.split + " standard permit " + esc(W.campus) + " 255\\.255\\.0\\.0$", "m")); assert.match(run1, /^ split-tunnel-policy tunnelspecified$/m); assert.match(run1, /^ service-type remote-access$/m); assert.match(run1, new RegExp("^ group-alias " + R.alias + " enable$", "m"));
  const ip = D("rlap", "ipconfig"); assert.match(ip, /Wireless LAN adapter Wi-Fi:/); assert.match(ip, /Ethernet adapter Secure Client:/); assert.match(ip, new RegExp("IPv4 Address[ .]+: " + esc(R.start)));
  const t1 = D("rlap", "tracert -d " + p.srv.fsrv.ip), t2 = D("rlap", "tracert -d 8.8.8.8");
  assert.match(t1, new RegExp("^\\s+1\\s.*\\s" + esc(W.out.ip) + "$", "m"), "through the tunnel: the firewall first"); assert.match(t2, /^\s+1\s.*\s192\.168\.20\.1$/m, "straight out: the customer's router first");
  /* disconnected, the file server is out of reach again */
  B.act(J, { t: "vpndisconnect", dev: "rlap" }); assert.match(D("rlap", "ping -n 2 " + p.srv.fsrv.ip), /Request timed out/);
  /* the client's own words for each stop */
  const K = (f) => (B.act(J, Object.assign({ t: "vpnconnect", dev: "rlap", server: R.pub, group: R.alias, user: R.techs[0].user, pass: R.techs[0].pw }, f)) || {}).result || {};
  assert.match(K({ pass: "wrong" }).msg, /^Login failed\.$/); assert.match(K({ server: p.bgp.block.first }).msg, /didn't answer/); assert.match(K({ group: "NOPE" }).msg, /No address available/); assert.equal(K({ server: "https://" + R.pub + "/" }).ok, true);
});

test("EN-J8: a split-tunnel line typed wrong is taken out on its own, as typed (no access-list NAME standard permit ...); the right one stays", () => {
  const s = seeds[0], J = B.open(EJ8, s); run(J, EJ8.solve(J.v)); const p = J.v.plan, R = p.ra, W = p.fw, esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const wrong = "access-list " + R.split + " standard permit " + W.campus + " 255.255.255.0", right = "access-list " + R.split + " standard permit " + W.campus + " 255.255.0.0";
  const [a1, a2, a3, a4, , r1, sh] = sshOn(J, W.ins.ip, ["configure terminal", wrong, "no " + wrong, "no " + wrong, "end", "show running-config access-list", "show access-list " + R.split]);
  assert.match(sh, new RegExp("^access-list " + R.split + " line 1 standard permit " + esc(W.campus) + " 255\\.255\\.0\\.0 \\(hitcnt=", "m"), "show access-list calls it standard, as typed");
  assert.equal(a2, "", "the wrong line taken"); assert.equal(a3, "", "and taken out, without a complaint");
  assert.match(a4, /ERROR: Specified access-list entry does not exist/, "a line not there says so");
  assert.match(r1, new RegExp("^" + esc(right) + "$", "m"), "the right line stays"); assert.doesNotMatch(r1, new RegExp(esc(wrong)), "the wrong one is gone");
  assert.deepEqual(J.sim.d.fw.sw.acls[R.split].lines.map((e) => e.src.wild), ["0.0.255.255"]);
});

test("EN-J8: the VPN's pool made on a desk network: the field laptop connects, its pings to the file server go out through the tunnel and time out (the replies go to the desk VLAN); nothing breaks", () => {
  const s = seeds[0], J = B.open(EJ8, s); run(J, EJ8.solve(J.v)); const p = J.v.plan, R = p.ra, W = p.fw, sv = p.vlans.svc.net.replace(/\.0$/, ""), t = R.techs[0];
  sshOn(J, W.ins.ip, ["configure terminal", "no ip local pool " + R.pool, "ip local pool " + R.pool + " " + sv + ".200-" + sv + ".240 mask 255.255.255.0", "end"]);
  B.act(J, { t: "vpndisconnect", dev: "rlap" }); const c = (B.act(J, { t: "vpnconnect", dev: "rlap", server: R.pub, group: R.alias, user: t.user, pass: t.pw }) || {}).result || {};
  assert.equal(c.ok, true, "it connects"); assert.equal(J.sim.d.rlap.vpn.ip, sv + ".200", "from the desk network's addresses");
  const pg = (B.act(J, { t: "cmd", dev: "rlap", line: "ping -n 2 " + p.srv.fsrv.ip }) || {}).out || "";
  assert.equal((pg.match(/Request timed out\./g) || []).length, 2, pg); assert.doesNotMatch(pg, /Reply from/);
  const tr = (B.act(J, { t: "cmd", dev: "rlap", line: "tracert -d " + p.srv.fsrv.ip }) || {}).out || ""; assert.match(tr, new RegExp("^\\s+1\\s.*\\s" + W.out.ip.replace(/\./g, "\\.") + "$", "m"), "into the tunnel: the firewall first");
});

test("EN-J8: the tempting wrong ways each fail their own line for their own cause", () => {
  const s = seeds[0], o = () => B.open(EJ8, s), p = o().v.plan, R = p.ra, W = p.fw, G = p.bgp, K = G.block, w = (f) => { const J = o(); return run(J, solve8(J, f)); };
  const st = "ip nat inside source static tcp " + W.out.ip + " 443 " + R.pub + " 443", pl = "ip nat pool " + G.pool + " " + K.first + " " + R.poolEnd + " netmask " + K.mask;
  const cases = [
    ["nothing published", sdSwap(0, st, null), "pub", "none"],
    ["the address sent to the web server", sdSwap(0, st, "ip nat inside source static tcp " + W.web.ip + " 443 " + R.pub + " 443"), "pub", "wrong"],
    ["the desks' pool left as it was", sdSwap(0, pl, null), "pub", "clash"],
    ["the pool from .1", sdSwap(1, "ip local pool " + R.pool + " " + R.start + "-" + R.end + " mask " + R.mask, "ip local pool " + R.pool + " " + R.start.replace(/\.10$/, ".1") + "-" + R.end + " mask " + R.mask), "pool", "range"],
    ["the split list letting everything through", sdSwap(1, "access-list " + R.split + " standard permit " + W.campus + " 255.255.0.0", "access-list " + R.split + " standard permit any4"), "split", "wrong"],
    ["the secure client not allowed", sdSwap(1, "vpn-tunnel-protocol ssl-client", null), "gp", "proto"],
    ["everything through the tunnel", sdSwap(1, "split-tunnel-policy tunnelspecified", null), "gp", "split"],
    ["no split list in the policy", sdSwap(1, "split-tunnel-network-list value " + R.split, null), "gp", "list"],
    ["no DNS servers given", sdSwap(1, "dns-server value " + p.dns.join(" "), null), "gp", "dns"],
    ["the tunnel group with no pool", sdSwap(1, "address-pool " + R.pool, null), "tg", "pool"],
    ["the tunnel group with no policy", sdSwap(1, "default-group-policy " + R.gp, null), "tg", "gp"],
    ["the alias not enabled", sdSwap(1, "group-alias " + R.alias + " enable", "group-alias " + R.alias), "tg", "alias"],
    ["the client not enabled", sdSwap(1, "client enable", null), "tg", "web"],
    ["the second technician's login not limited", sdSwap(1, "service-type remote-access", null, "username " + R.techs[1].user + " attributes"), "users", "service"],
    ["the first technician's password typed wrong", sdSwap(1, "username " + R.techs[0].user + " password " + R.techs[0].pw, "username " + R.techs[0].user + " password " + R.techs[0].pw + "x"), "users", "pw"],
    ["the firewall never saved", sdSwap(1, "write memory", null), "saved", "fw"]
  ];
  for (const [name, f, id, cause] of cases) { const J = w(f); assert.equal(line(J, id).cause, cause, name + ": " + line(J, id).ev); }
  /* everything through the tunnel: connected, but the laptop's internet goes through Rafiki's line */
  { const J = w(sdSwap(1, "split-tunnel-policy tunnelspecified", null)); assert.equal(line(J, "reach").cause, "full"); }
  /* the client not enabled: the laptop's client is refused */
  { const J = w(sdSwap(1, "client enable", null)); assert.equal(line(J, "connect").cause, "refused"); }
  /* never connected: the laptop's own line says so */
  { const J = w(drop((x) => x.t === "vpnconnect")); assert.equal(line(J, "connect").cause, "notyet"); assert.equal(line(J, "reach").cause, "notconn"); }
});

test("EN-J8: three more held (Node plants found them untested): a clientless policy refuses the client; the outside list doesn't judge the VPN's traffic; a standard list with words after its address is refused", () => {
  const s = seeds[0], o = () => B.open(EJ8, s), p = o().v.plan, W = p.fw;
  /* the group policy allowing only the browser (clientless): the secure client is refused, for that reason */
  { const J = o(); const acts = solve8(J, (a) => a.map((x) => (x.t === "cmd" && x.line === "vpn-tunnel-protocol ssl-client" ? Object.assign({}, x, { line: "vpn-tunnel-protocol ssl-clientless" }) : x)));
    let r = null; for (const a of acts) { const q = B.act(J, a); if (a.t === "vpnconnect") r = q; }
    assert.equal(r.result.ok, false); assert.equal(r.result.why, "proto"); assert.equal(line(J, "connect").cause, "proto", line(J, "connect").ev); }
  /* the outside list naming each site instead of the campus (a right way in EN-J6): the VPN's traffic still reaches the file server, since the
     firewall doesn't judge decrypted VPN traffic by the interface's list */
  { const J = o(); run(J, EJ8.solve(J.v));
    sshOn(J, W.ins.ip, ["configure terminal", "no access-list " + W.acl + " extended permit ip " + W.campus + " 255.255.0.0 any", "access-list " + W.acl + " extended permit ip " + p.branch.lan.net + " " + p.branch.lan.mask + " any", "end"]);
    assert.ok(!J.sim.d.fw.sw.acls[W.acl].lines.some((e) => e.src && e.src.ip === W.campus), "the campus line is gone");
    const r = line(J, "reach"); assert.equal(r.cause, null, "the file server still answers through the tunnel: " + r.ev); }
  /* a standard list with anything after its address is refused, and the list stays empty */
  { const J = o(); run(J, EJ8.solve(J.v));
    const [, , a1, a2, , sh] = sshOn(J, W.ins.ip, ["configure terminal", "access-list T9 standard permit any " + W.campus + " 255.255.0.0", "access-list T9 standard permit " + W.campus + " 255.255.0.0 any", "access-list T9 standard permit host " + p.srv.fsrv.ip + " any", "end", "show access-list T9"]);
    assert.match(a1, /% Invalid input detected/); assert.match(a2, /% Invalid input detected/);
    assert.match(sh, /access-list T9; 0 elements/, "nothing went into the list"); }
});

test("EN-J8: other right ways pass: the pool's mask left to its default, each user given the policy too, the gateway typed as a web address", () => {
  const s = seeds[0], o = () => B.open(EJ8, s), p = o().v.plan, R = p.ra;
  const f = (a) => {
    a = sdSwap(1, "ip local pool " + R.pool + " " + R.start + "-" + R.end + " mask " + R.mask, "ip local pool " + R.pool + " " + R.start + "-" + R.end)(a);
    for (const t of R.techs) a = sdAdd(1, "username " + t.user + " attributes", ["vpn-group-policy " + R.gp])(a);
    a = vpnAct((x) => ({ server: "https://" + x.server }))(a);
    return a;
  };
  const J = o(); run(J, solve8(J, f));
  for (const r of B.check(J).res) assert.ok(r.ok, r.id + ": " + r.ev);
});

test("EN-J8: rungs and the ladder; a saved job replays exactly; the help never names a password, an address or the fix", () => {
  const J = B.open(EJ8, seeds[0]), p = J.v.plan, R = p.ra;
  const texts = [].concat(...EJ8.reqs.map((q) => [q.text, q.rung1(J.v, J.sim), q.rung2(J.v, J.sim), q.ok(J.v, J.sim)]), [EJ8.mason]).map((x) => String(x).toLowerCase());
  for (const t of texts) for (const bad of [p.secret, p.userPw, R.techs[0].pw, R.techs[1].pw, R.pub, R.start, R.end, R.pool, R.gp, R.alias.toLowerCase() + " enable", "tunnelspecified", "ssl-client", "remote-access"].map((x) => String(x).toLowerCase())) assert.ok(t.indexOf(bad) < 0, "names " + bad + ": " + t);
  for (const q of EJ8.reqs) assert.ok(q.causes(J.sim, J.v).length >= 2, q.id + " has two causes or more, so the third rung can narrow");
  const U = B.open(EJ8, seeds[0]); run(U, EJ8.solve(U.v));
  const R2 = B.restore(EJ8, JSON.parse(JSON.stringify(B.save(U))));
  assert.equal(JSON.stringify(R2.sim.net), JSON.stringify(U.sim.net));
});

/* ---------------------------------------------------------------- EN-J9, the ticket system in a cloud VPC, reached by VPN */
const EJ9 = ENTERPRISE_JOBS.find((d) => d.id === "EN-J9");
const solve9 = (J, swap) => { const acts = EJ9.solve(J.v); return swap ? swap(acts) : acts; };
const inst9 = (J, name) => Object.values(J.sim.net.cloud.insts).find((i) => i.name === name && i.state === "running");

test("EN-J9 starts with its work still to do, for the real reason; the walk-through passes every line", () => {
  for (const s of seeds.slice(0, Math.max(1, N - 1))) {
    let J = B.open(EJ9, s), c = B.check(J);
    for (const r of c.res) { if (EJ9.already.indexOf(r.id) >= 0) assert.ok(r.ok, s + " " + r.id + " met before any work: " + r.ev); else { assert.equal(r.ok, false, s + " " + r.id); assert.ok(r.ev && r.ev.length > 10); } }
    for (const [id, cause] of [["vpc", "none"], ["subnets", "novpc"], ["inet", "none"], ["sgs", "noweb"], ["inst", "noweb"], ["vgw", "none"], ["rtvpn", "novgw"], ["tunnel", "none"], ["route", "none"], ["reach", "noinst"], ["closed", "noinst"]]) assert.equal(line(J, id).cause, cause, s + " " + id);
    J = B.open(EJ9, s); run(J, EJ9.solve(J.v)); c = B.check(J);
    for (const r of c.res) assert.ok(r.ok, s + " " + r.id + " not met after the walk-through: " + r.ev);
    assert.equal(J.done, true);
  }
});

test("EN-J9: cloudctl's view (servers, tables, groups, the VPN up), the edge router's (both tunnels), and what each server answers from where", () => {
  const s = seeds[0], J = B.open(EJ9, s); run(J, EJ9.solve(J.v)); const p = J.v.plan, P = p.cloud, esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), D = (d, l) => (B.act(J, { t: "cmd", dev: d, line: l }) || {}).out || "";
  const w = inst9(J, P.web), d = inst9(J, P.db);
  assert.ok(w.pub && !d.pub, "a public address on the web front only"); assert.ok(w.ip.startsWith(P.pub.cidr.split(".").slice(0, 3).join(".") + "."), "the web front in the public subnet");
  ["ssh " + p.srv.user + "@" + p.srv.fsrv.ip, p.srv.pw].forEach((l) => D("sd1", l));
  const il = D("sd1", "cloudctl instance list"), rp = D("sd1", "cloudctl rtb show " + P.rtPriv), sg = D("sd1", "cloudctl sg show " + P.sgDb), vs = D("sd1", "cloudctl vpn show " + P.vpn), bad = D("sd1", "cloudctl subnet create stray --vpc " + P.vpc + " --cidr 10.99.0.0/24");
  D("sd1", "exit");
  assert.match(il, new RegExp("^" + P.web + "\\s+i-\\S+\\s+running\\s+" + P.pub.name + "\\s+" + esc(w.ip) + "\\s+" + esc(w.pub) + "\\s+" + P.sgWeb + "$", "m"));
  assert.match(il, new RegExp("^" + P.db + "\\s+i-\\S+\\s+running\\s+" + P.priv.name + "\\s+" + esc(d.ip) + "\\s+-\\s+" + P.sgDb + "$", "m"));
  assert.match(rp, new RegExp("^" + esc(P.campus) + "\\s+" + P.vgw + "\\s+active$", "m")); assert.doesNotMatch(rp, /0\.0\.0\.0\/0/);
  assert.match(sg, new RegExp("^1\\s+tcp\\s+" + P.dbPort + "\\s+" + P.sgWeb + "$", "m"));
  assert.match(vs, /\bUP\s+IPsec established$/m);
  assert.match(bad, /InvalidSubnet\.Range/, "a subnet outside the VPC is refused");
  const [sa, t1, ipr] = sshOn(J, p.fw.out.edgeIp, ["show crypto isakmp sa", "show interfaces tunnel 1", "show ip route " + P.net]);
  assert.match(sa, new RegExp("^" + esc(P.endpoint) + "\\s+" + esc(P.cgwIp) + "\\s+QM_IDLE", "m"), "the cloud's tunnel"); assert.match(sa, new RegExp("^" + esc(p.vpn.C.ours) + "\\s+" + esc(P.cgwIp) + "\\s+QM_IDLE", "m"), "the branch's tunnel still up");
  assert.match(t1, /^Tunnel1 is up, line protocol is up$/m); assert.match(ipr, new RegExp("^S\\s+" + esc(P.net) + "/16 \\[1/0\\] via " + esc(P.inside.provider) + ", Tunnel1$", "m"));
  /* from the service desk: the site (its certificate is for its name), both servers' SSH through the tunnel, no ping (no rule lets ICMP in) */
  assert.match(D("sd1", "curl https://" + w.pub), /curl: \(60\) SSL: no alternative certificate subject name matches target host name/);
  assert.match(D("sd1", "curl -kI https://" + w.pub), /^HTTP\/1\.1 200 OK$/m);
  assert.match(D("sd1", "ssh ubuntu@" + d.ip), new RegExp("^ubuntu@" + esc(d.ip) + ": Permission denied \\(publickey\\)\\.$", "m"));
  assert.match(D("sd1", "ssh ubuntu@" + w.ip), /Permission denied \(publickey\)/);
  assert.match(D("sd1", "ping -n 2 " + d.ip), /Request timed out/);
  /* from the internet: the site answers, SSH doesn't, the database's private address goes nowhere */
  assert.match(D("rlap", "curl -kI https://" + w.pub), /200 OK/); assert.match(D("rlap", "ssh ubuntu@" + w.pub), /Connection timed out/); assert.match(D("rlap", "ssh ubuntu@" + d.ip), /Connection timed out/);
  /* the database's own port: only from the web front's group, so not from the campus, tunnel or no tunnel */
  assert.ok(J.sim.route("sd1", d.ip, { proto: "tcp", port: P.dbPort, sport: 55432 }).fail, "the database's port from the campus is shut");
  /* cloudctl only where it's installed, and only while the file server can reach the provider's API */
  ["ssh " + p.srv.user + "@" + p.fw.web.ip, p.srv.pw].forEach((l) => D("sd1", l)); assert.match(D("sd1", "cloudctl vpc list"), /Command 'cloudctl' not found/); D("sd1", "exit");
  for (const c of J.sim.net.cables.filter((k) => [k.a.dev, k.b.dev].includes("edge") && [k.a.dev, k.b.dev].some((x) => x === "modem" || x === "ont2"))) B.act(J, { t: "pull", cable: c.id });
  ["ssh " + p.srv.user + "@" + p.srv.fsrv.ip, p.srv.pw].forEach((l) => D("sd1", l)); assert.match(D("sd1", "cloudctl vpc list"), /Could not connect to the endpoint URL/, "both provider lines pulled: the API is out of reach"); D("sd1", "exit");
});

test("EN-J9: the tempting wrong ways each fail their own line for their own cause", () => {
  const s = seeds[0], o = () => B.open(EJ9, s), p = o().v.plan, P = p.cloud, w = (f) => { const J = o(); return run(J, solve9(J, f)); };
  const cl = (l) => "cloudctl " + l, launchW = cl("instance launch " + P.web + " --image " + P.imgWeb + " --subnet " + P.pub.name + " --sg " + P.sgWeb + " --public-ip"), launchD = cl("instance launch " + P.db + " --image " + P.imgDb + " --subnet " + P.priv.name + " --sg " + P.sgDb);
  const cases = [
    ["the VPC on the campus's own block", sdSwap(0, cl("vpc create " + P.vpc + " --cidr " + P.cidr), cl("vpc create " + P.vpc + " --cidr " + P.campus)), "vpc", "block"],
    ["the public subnet never made", sdSwap(0, cl("subnet create " + P.pub.name + " --vpc " + P.vpc + " --cidr " + P.pub.cidr), null), "subnets", "none"],
    ["the private subnet on another block", sdSwap(0, cl("subnet create " + P.priv.name + " --vpc " + P.vpc + " --cidr " + P.priv.cidr), cl("subnet create " + P.priv.name + " --vpc " + P.vpc + " --cidr " + P.priv.cidr.replace(".2.0/", ".3.0/"))), "subnets", "block"],
    ["the internet gateway never attached", sdSwap(0, cl("igw attach " + P.igw + " --vpc " + P.vpc), null), "inet", "detached"],
    ["no default route in the public table", sdSwap(0, cl("rtb route add " + P.rtPub + " --dest 0.0.0.0/0 --target " + P.igw), null), "inet", "noroute"],
    ["the public subnet never associated", sdSwap(0, cl("rtb associate " + P.rtPub + " --subnet " + P.pub.name), null), "inet", "assoc"],
    ["the web front's SSH from anywhere instead", sdSwap(0, cl("sg rule add " + P.sgWeb + " --proto tcp --port 22 --source " + P.campus), cl("sg rule add " + P.sgWeb + " --proto tcp --port 22 --source 0.0.0.0/0")), "sgs", "webssh"],
    ["the web front's SSH from anywhere as well", sdAdd(0, cl("sg rule add " + P.sgWeb + " --proto tcp --port 22 --source " + P.campus), [cl("sg rule add " + P.sgWeb + " --proto tcp --port 22 --source 0.0.0.0/0")]), "sgs", "webopen"],
    ["the database's port from the whole VPC", sdSwap(0, cl("sg rule add " + P.sgDb + " --proto tcp --port " + P.dbPort + " --source " + P.sgWeb), cl("sg rule add " + P.sgDb + " --proto tcp --port " + P.dbPort + " --source " + P.cidr)), "sgs", "dbport"],
    ["the database's port from anywhere as well", sdAdd(0, cl("sg rule add " + P.sgDb + " --proto tcp --port 22 --source " + P.campus), [cl("sg rule add " + P.sgDb + " --proto tcp --port " + P.dbPort + " --source 0.0.0.0/0")]), "sgs", "dbopen"],
    ["the web front in the private subnet", sdSwap(0, launchW, launchW.replace("--subnet " + P.pub.name, "--subnet " + P.priv.name)), "inst", "subnet"],
    ["the web front with no public address", sdSwap(0, launchW, launchW.replace(" --public-ip", "")), "inst", "webpub"],
    ["the database with a public address", sdSwap(0, launchD, launchD + " --public-ip"), "inst", "dbpub"],
    ["the VPN gateway never attached", sdSwap(0, cl("vgw attach " + P.vgw + " --vpc " + P.vpc), null), "vgw", "detached"],
    ["the customer gateway at the desks' translated address", sdSwap(0, cl("cgw create " + P.cgw + " --ip " + P.cgwIp), cl("cgw create " + P.cgw + " --ip " + p.bgp.block.first)), "vgw", "cgwip"],
    ["the connection carrying all of 10/8", sdSwap(0, cl("vpn create " + P.vpn + " --vgw " + P.vgw + " --cgw " + P.cgw + " --route " + P.campus), cl("vpn create " + P.vpn + " --vgw " + P.vgw + " --cgw " + P.cgw + " --route 10.0.0.0/8")), "vgw", "route"],
    ["the public table with no way back to the campus", sdSwap(0, cl("rtb route add " + P.rtPub + " --dest " + P.campus + " --target " + P.vgw), null), "rtvpn", "pub"],
    ["the private table never associated", sdSwap(0, cl("rtb associate " + P.rtPriv + " --subnet " + P.priv.name), null), "rtvpn", "assoc"],
    ["the provider's integrity left at SHA-256", sdSwap(1, "hash sha384", "hash sha256"), "tunnel", "policy"],
    ["the key typed wrong", sdSwap(1, "crypto isakmp key " + P.keys[0] + " address " + P.endpoint, "crypto isakmp key " + P.keys[0] + "x address " + P.endpoint), "tunnel", "key"],
    ["the branch's transform set reused", sdSwap(1, "crypto ipsec transform-set " + P.ts + " esp-gcm 256", "crypto ipsec transform-set " + P.ts + " esp-aes 256 esp-sha256-hmac"), "tunnel", "ts"],
    ["Tunnel1 from provider B's line", sdSwap(1, "tunnel source " + P.tunSrc, "tunnel source Gi0/4"), "tunnel", "src"],
    ["no route for the VPC", sdSwap(1, "ip route " + P.net + " " + P.mask + " " + P.inside.provider, null), "route", "none"],
    ["the branch's ISAKMP policy changed for the cloud's", sdSwap(1, "crypto isakmp policy " + P.policy, "crypto isakmp policy 10"), "works", "branch"],
    ["the edge router never saved", sdSwap(1, "copy running-config startup-config", null), "saved", "tun"]
  ];
  for (const [name, f, id, cause] of cases) { const J = w(f); assert.equal(line(J, id).cause, cause, name + ": " + line(J, id).ev); }
  /* what each of those does to the traffic: the student's own tests show it */
  { const J = w(sdAdd(0, cl("sg rule add " + P.sgWeb + " --proto tcp --port 22 --source " + P.campus), [cl("sg rule add " + P.sgWeb + " --proto tcp --port 22 --source 0.0.0.0/0")])); assert.equal(line(J, "closed").cause, "webssh"); }
  { const J = w(sdSwap(0, launchW, launchW.replace(" --public-ip", ""))); assert.equal(line(J, "reach").cause, "site"); }
  { const J = w(sdSwap(0, cl("rtb route add " + P.rtPub + " --dest " + P.campus + " --target " + P.vgw), null)); assert.equal(line(J, "reach").cause, "webssh"); }
  { const J = w(sdSwap(0, cl("rtb associate " + P.rtPriv + " --subnet " + P.priv.name), null)); assert.equal(line(J, "reach").cause, "dbssh"); }
  { const J = w(sdSwap(0, cl("cgw create " + P.cgw + " --ip " + P.cgwIp), cl("cgw create " + P.cgw + " --ip " + p.bgp.block.first))); assert.equal(line(J, "tunnel").cause, "far"); }
  { const J = w(sdSwap(1, "ip route " + P.net + " " + P.mask + " " + P.inside.provider, null)); assert.equal(line(J, "reach").cause, "webssh"); }
  { const J = w(sdSwap(0, cl("igw attach " + P.igw + " --vpc " + P.vpc), null)); assert.equal(line(J, "reach").cause, "site", "no gateway attached: the site doesn't answer"); }
  { const J = w(sdSwap(0, cl("rtb route add " + P.rtPub + " --dest 0.0.0.0/0 --target " + P.igw), null)); assert.equal(line(J, "reach").cause, "site", "no default route: the site's replies have no way out"); }
  { const J = w(sdSwap(0, cl("vpn create " + P.vpn + " --vgw " + P.vgw + " --cgw " + P.cgw + " --route " + P.campus), cl("vpn create " + P.vpn + " --vgw " + P.vgw + " --cgw " + P.cgw + " --route 10.99.0.0/16")));
    assert.equal(line(J, "vgw").cause, "route"); assert.equal(line(J, "reach").cause, "webssh", "the connection's route not the campus: nothing comes back through the tunnel"); }
});

test("EN-J9: other right ways pass: the route by the tunnel's name, the cloud built in another order, the VPN connection before the servers", () => {
  const s = seeds[0], o = () => B.open(EJ9, s), P = o().v.plan.cloud;
  const f = (a) => {
    a = sdSwap(1, "ip route " + P.net + " " + P.mask + " " + P.inside.provider, "ip route " + P.net + " " + P.mask + " Tunnel1")(a);
    const [st, en] = sdAt(a, 0), body = a.slice(st + 2, en - 1), vpnFirst = body.filter((x) => /cloudctl (vgw|cgw|vpn create)/.test(x.line)), rest = body.filter((x) => !/cloudctl (vgw|cgw|vpn create)/.test(x.line));
    const vpcPart = rest.filter((x) => /cloudctl (vpc|subnet)/.test(x.line)), others = rest.filter((x) => !/cloudctl (vpc|subnet)/.test(x.line));
    return a.slice(0, st + 2).concat(vpcPart, vpnFirst, others, a.slice(en - 1));
  };
  const J = o(); run(J, solve9(J, f));
  for (const r of B.check(J).res) assert.ok(r.ok, r.id + ": " + r.ev);
});

test("EN-J9: rungs and the ladder; a saved job replays exactly; the help never names a password, an address, a key or the fix", () => {
  const J = B.open(EJ9, seeds[0]), p = J.v.plan, P = p.cloud;
  const texts = [].concat(...EJ9.reqs.map((q) => [q.text, q.rung1(J.v, J.sim), q.rung2(J.v, J.sim), q.ok(J.v, J.sim)]), [EJ9.mason]).map((x) => String(x).toLowerCase());
  for (const t of texts) for (const bad of [p.secret, p.userPw, p.srv.pw, P.keys[0], P.cidr, P.pub.cidr, P.priv.cidr, P.endpoint, P.inside.ours, P.inside.provider, P.campus, "sha384", "esp-gcm", "group 20", "--public-ip", "0.0.0.0/0", "--target"].map((x) => String(x).toLowerCase())) assert.ok(t.indexOf(bad) < 0, "names " + bad + ": " + t);
  for (const q of EJ9.reqs) assert.ok(q.causes(J.sim, J.v).length >= 2, q.id + " has two causes or more, so the third rung can narrow");
  for (const q of EJ9.reqs) for (const c of q.causes(J.sim, J.v)) assert.ok(c.text && c.text.length > 10 && c.not && c.not.length > 3, q.id + "/" + c.id + " has words of its own for the narrowed field");
  const U = B.open(EJ9, seeds[0]); run(U, EJ9.solve(U.v));
  const R2 = B.restore(EJ9, JSON.parse(JSON.stringify(B.save(U))));
  assert.equal(JSON.stringify(R2.sim.net), JSON.stringify(U.sim.net));
});

/* every network in the campus's records, on each of the three VLAN sets (campus 11, 2025, 4242): no two overlap. The VPN's pool sat on
   10.b.250.0/24 until 2 December 2026, which is the printers' VLAN on the third set: the file server's replies to a VPN client would have
   gone to the printers. Checked on the last work order's records, so every network any work order adds is held to it */
test("the campus's records: no two of its networks overlap, on any of the three VLAN sets", async () => {
  const U = await import("../js/net/util.js"), D = ENTERPRISE_JOBS[ENTERPRISE_JOBS.length - 1], sets = new Set();
  for (const seed of [11, 2025, 4242]) {
    const p = B.open(D, seed).v.plan, nets = [];
    sets.add(p.vlans.printers.id);
    const walk = (o, path) => { if (!o || typeof o !== "object") return; if (typeof o.net === "string" && U.isIp(o.net) && U.isPrivate(o.net)) nets.push({ path, net: o.net, mask: U.isIp(o.mask || "") ? o.mask : "255.255.255.0" }); for (const k of Object.keys(o)) if (k !== "net") walk(o[k], path ? path + "." + k : k); };
    walk(p, "");
    const span = (x) => { const a = U.ip2n(x.net), m = U.ip2n(x.mask); return [(a & m) >>> 0, ((a & m) | (~m >>> 0)) >>> 0]; };
    assert.ok(nets.length >= 15, seed + ": the records' networks found (" + nets.length + ")");
    for (let i = 0; i < nets.length; i++) for (let j = i + 1; j < nets.length; j++) { const [a1, a2] = span(nets[i]), [b1, b2] = span(nets[j]); assert.ok(!(a1 <= b2 && b1 <= a2), seed + ": " + nets[i].path + " " + nets[i].net + " overlaps " + nets[j].path + " " + nets[j].net); }
  }
  assert.equal(sets.size, 3, "the three campuses cover the three VLAN sets");
});

/* ---------------------------------------------------------------- EN-J10, the data hall's spine and leaf */
const EJ10 = ENTERPRISE_JOBS.find((d) => d.id === "EN-J10");
const solve10 = (J, swap) => { const acts = EJ10.solve(J.v); return swap ? swap(acts) : acts; };
/* a switch's console session in the walk-through: from its console cable going in to the next cable taken out or laid */
const conAt10 = (acts, id) => { const st = acts.findIndex((x) => x.t === "lay" && x.b && x.b.dev === id && x.b.port === "CONSOLE"); let en = st + 1; while (en < acts.length && acts[en].t === "cmd") en++; return [st + 1, en]; };
/* one line of that session swapped (null: left out), the first after `after` if given */
const conSwap10 = (id, from, to, after) => (acts) => { const [a, e] = conAt10(acts, id), out = acts.slice(); let from0 = a; if (after) { from0 = out.findIndex((x, k) => k >= a && k < e && x.line === after); assert.ok(from0 >= 0, id + " has no line " + after); }
  const i = out.findIndex((x, k) => k >= from0 && k < e && x.line === from); assert.ok(i >= 0, id + " has no line " + from); if (to == null) out.splice(i, 1); else out.splice(i, 1, ...[].concat(to).map((l) => Object.assign({}, out[i], { line: l }))); return out; };
const conAdd10 = (id, after, lines) => (acts) => { const [a, e] = conAt10(acts, id), i = acts.findIndex((x, k) => k >= a && k < e && x.line === after); assert.ok(i >= 0, id + " has no line " + after); return acts.slice(0, i + 1).concat(lines.map((l) => Object.assign({}, acts[i], { line: l })), acts.slice(i + 1)); };
const conDrop10 = (id, re, n) => (acts) => { const [a, e] = conAt10(acts, id), i = acts.findIndex((x, k) => k >= a && k < e && re.test(x.line)); assert.ok(i >= 0, id + " has no line like " + re); const out = acts.slice(); out.splice(i, n); return out; };
/* a cable laid elsewhere (same number of cables laid, so the console cable keeps its number) */
const laySwap10 = (A, B0, A2, B2) => (acts) => acts.map((x) => (x.t === "lay" && x.a.dev === A.dev && x.a.port === A.port && x.b.dev === B0.dev && x.b.port === B0.port ? Object.assign({}, x, { a: A2, b: B2 }) : x));
const pull10 = (a, b) => (J) => { const c = J.sim.net.cables.find((k) => k.kind === "cat6" && [k.a.dev, k.b.dev].sort().join() === [a, b].sort().join()); B.act(J, { t: "pull", cable: c.id }); };

test("EN-J10 starts with its work still to do, for the real reason; the walk-through passes every line", () => {
  for (const s of seeds.slice(0, Math.max(1, N - 1))) {
    let J = B.open(EJ10, s), c = B.check(J);
    for (const r of c.res) { if (EJ10.already.indexOf(r.id) >= 0) assert.ok(r.ok, s + " " + r.id + " met before any work: " + r.ev); else { assert.equal(r.ok, false, s + " " + r.id); assert.ok(r.ev && r.ev.length > 10); } }
    for (const [id, cause] of [["rack", "spine"], ["setup", "boxed"], ["cabled", "boxed"], ["routed", "boxed"], ["ospf", "proc"], ["srvnet", "noadv"], ["ecmp", "none"], ["reach", "gw"], ["spine", "now"]]) assert.equal(line(J, id).cause, cause, s + " " + id);
    J = B.open(EJ10, s); run(J, EJ10.solve(J.v)); c = B.check(J);
    for (const r of c.res) assert.ok(r.ok, s + " " + r.id + " not met after the walk-through: " + r.ev);
    assert.equal(J.done, true);
  }
});

test("EN-J10: the gear's own view: two equal paths on every leaf, three neighbours on each spine, the hosts' pings, the campus's route to the hall", () => {
  const s = seeds[0], J = B.open(EJ10, s); run(J, EJ10.solve(J.v)); const p = J.v.plan, P = p.dc, esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), D = (d, l) => (B.act(J, { t: "cmd", dev: d, line: l }) || {}).out || "";
  /* leaf switch 2, by SSH at its end of its link to spine switch 1: leaf 1's and leaf 3's networks each by both spines, at the same cost */
  const l2 = P.links.find((l) => l.a === "spine1" && l.b === "leaf2"), s1l2 = l2.ia, s2l2 = P.links.find((l) => l.a === "spine2" && l.b === "leaf2").ia;
  const [rt, nb, ib] = sshOn(J, l2.ib, ["show ip route", "show ip ospf neighbor", "show ip interface brief"]);
  for (const S of [P.srv[0], P.srv[2]]) assert.match(rt, new RegExp("^O\\s+" + esc(S.net) + "/24 \\[110/(\\d+)\\] via " + esc(s1l2) + ", GigabitEthernet0/23\\n\\s+\\[110/\\1\\] via " + esc(s2l2) + ", GigabitEthernet0/24$", "m"), "leaf 2 to " + S.net + ": two equal paths");
  assert.match(rt, new RegExp("^C\\s+" + esc(P.srv[1].net) + "/24 is directly connected, GigabitEthernet0/1$", "m"));
  assert.equal((nb.match(/FULL/g) || []).length, 2, "leaf 2: both spines FULL"); assert.match(ib, /GigabitEthernet0\/1\s+\S+\s+YES\s+\S+\s+up\s+up/);
  /* spine switch 1: its three leaves; the border leaf's neighbour on core switch 1 */
  const [sn] = sshOn(J, l2.ia, ["show ip ospf neighbor"]); assert.equal((sn.match(/FULL/g) || []).length, 3, "spine 1: three leaves FULL");
  const [cr] = sshOn(J, gearAddr(p, "core1"), ["show ip route ospf"]);
  for (const S of P.srv) assert.match(cr, new RegExp("^O\\s+" + esc(S.net) + "/24 .* via " + esc(P.border.ib) + ", GigabitEthernet0/22$", "m"), "core switch 1 learns " + S.net + " through the border");
  /* on VM host 3's console: its gateway, VM host 1, the file server */
  ["", p.srv.user, p.srv.pw].forEach((l) => D("hv3", l));
  assert.match(D("hv3", "ping -c 2 " + P.srv[2].gw), /2 received/); assert.match(D("hv3", "ping -c 2 " + P.srv[0].ip), /2 received/); assert.match(D("hv3", "ping -c 2 " + p.srv.fsrv.ip), /2 received/);
  assert.match(D("hv3", "ip route"), new RegExp("^default via " + esc(P.srv[2].gw) + " dev eno1", "m"));
  /* from the service desk: tracert to VM host 2 goes core switch 1, the border leaf, a spine, leaf 2 */
  const tr = D("sd1", "tracert -d " + P.srv[1].ip); assert.match(tr, new RegExp(esc(P.border.ib))); assert.match(tr, new RegExp(esc(P.srv[1].ip) + "\\s*$", "m"));
  /* a spine's fabric ports shut, as a maintenance window takes it out: leaf 2 down to one path, the hosts still reach each other; opened again, two */
  sshOn(J, l2.ia, ["configure terminal", "interface range gi0/1 - 3", "shutdown", "end"]);
  /* the whole table (the switch has no show ip route <network>: typed, it says "% Invalid input", which a doesNotMatch alone would pass) */
  const [rt1] = sshOn(J, s2l2.replace(/\d+$/, (x) => String(+x + 1)), ["show ip route"]);
  assert.match(rt1, new RegExp("^O\\s+" + esc(P.srv[0].net) + "/24 \\[110/\\d+\\] via " + esc(s2l2) + ", GigabitEthernet0/24$", "m"), "spine 1 out: leaf 2's one path left to " + P.srv[0].net + ", through spine 2");
  assert.doesNotMatch(rt1, new RegExp("via " + esc(s1l2) + ",")); assert.match(D("hv3", "ping -c 2 " + P.srv[0].ip), /2 received/, "spine 1 out: still through spine 2");
  assert.equal(line(J, "ecmp").cause, "one"); assert.equal(line(J, "spine").cause, "s2", "spine 1 still shut: the check's own try of spine 2 off leaves nothing between the leaves");
  /* opened again from spine 1's console (over SSH the shut ports were the way in): both paths back, the spine line met again */
  const C1 = (l) => B.act(J, { t: "cmd", dev: "tech", line: l, cli: true });
  B.act(J, { t: "place", dev: "tech", room: "hall" }); B.act(J, { t: "lay", a: { dev: "tech", port: "USB-C" }, b: { dev: "spine1", port: "CONSOLE" } });
  ["", p.console, "enable", p.secret, "configure terminal", "interface range gi0/1 - 3", "no shutdown", "end"].forEach(C1);
  assert.equal(line(J, "ecmp").cause, null); assert.equal(line(J, "spine").cause, null);
});

test("EN-J10: the tempting wrong ways each fail their own line for their own cause", () => {
  const s = seeds[0], o = () => B.open(EJ10, s), p = o().v.plan, P = p.dc, S = P.srv, Bd = P.border, w = (f, after) => { const J = o(); run(J, solve10(J, f)); if (after) after(J); return J; };
  const L = (a, b) => P.links.find((l) => l.a === a && l.b === b), ipl = (l, end) => "ip address " + (end === "a" ? l.ia : l.ib) + " " + l.mask;
  const cases = [
    ["a cable between two leaves as well", null, (J) => B.act(J, { t: "lay", a: { dev: "leaf1", port: "20" }, b: { dev: "leaf2", port: "20" } }), "cabled", "across"],
    ["leaf 3 never joined to spine 2", null, pull10("spine2", "leaf3"), "cabled", "miss"],
    ["leaf 1's two uplinks swapped at the spines", (a) => laySwap10({ dev: "spine2", port: "1" }, { dev: "leaf1", port: "24" }, { dev: "spine2", port: "1" }, { dev: "leaf1", port: "23" })(laySwap10({ dev: "spine1", port: "1" }, { dev: "leaf1", port: "23" }, { dev: "spine1", port: "1" }, { dev: "leaf1", port: "24" })(a)), null, "cabled", "ports"],
    ["the border never cabled", null, pull10("core1", "leaf1"), "cabled", "border"],
    ["core switch 1's port 22 left shut", conSwap10("core1", "no shutdown", null), null, "cabled", "down"],
    ["VM host 2 on its leaf's port 2", laySwap10({ dev: "leaf2", port: "1" }, { dev: "hv2", port: "eno1" }, { dev: "leaf2", port: "2" }, { dev: "hv2", port: "eno1" }), null, "cabled", "hports"],
    ["spine 1 named differently", conSwap10("spine1", "hostname " + P.sw.spine1.host, "hostname RIT-SPINE-01"), null, "setup", "name"],
    ["leaf 3 never routing", conSwap10("leaf3", "ip routing", null), null, "setup", "routing"],
    ["spine 2's spare ports left open", conDrop10("spine2", /^interface range /, 3), null, "setup", "spare"],
    ["leaf 3's uplink to spine 2 left a switch port", conSwap10("leaf3", "no switchport", null, "interface gi0/24"), null, "routed", "sw"],
    ["spine 1 and leaf 2 on each other's addresses", (a) => conSwap10("leaf2", ipl(L("spine1", "leaf2"), "b"), ipl(L("spine1", "leaf2"), "a"))(conSwap10("spine1", ipl(L("spine1", "leaf2"), "a"), ipl(L("spine1", "leaf2"), "b"))(a)), null, "routed", "ip"],
    ["leaf 2's uplink to spine 1 not described", conSwap10("leaf2", "description SPINE1", null, "interface gi0/23"), null, "routed", "desc"],
    ["leaf 1's border link left out of OSPF", conSwap10("leaf1", "network " + Bd.net + " 0.0.0.3 area 0", null), null, "ospf", "net"],
    ["leaf 2 passive everywhere", conAdd10("leaf2", "router ospf 1", ["passive-interface default"]), null, "ospf", "passive"],
    ["leaf 2's server network never in OSPF", conSwap10("leaf2", "network " + S[1].net + " 0.0.0.255 area 0", null), null, "srvnet", "noadv"],
    ["leaf 1 says hello to its host", conSwap10("leaf1", "passive-interface gi0/1", null), null, "srvnet", "hello"],
    ["a cost on one of leaf 2's uplinks", conAdd10("leaf2", ipl(L("spine2", "leaf2"), "b"), ["ip ospf cost 10"]), null, "ecmp", "one"],
    ["a static route on leaf 3 for leaf 1's servers", conAdd10("leaf3", "ip routing", ["ip route " + S[0].net + " " + S[0].mask + " " + L("spine1", "leaf3").ia]), null, "ecmp", "static"],
    ["spine 2 never saved", conSwap10("spine2", "copy running-config startup-config", null), null, "saved", "unsaved-spine2"],
    ["core switch 1 never saved", conSwap10("core1", "copy running-config startup-config", null), null, "saved", "unsaved-core1"]
  ];
  for (const [name, f, after, id, cause] of cases) { const J = w(f, after); assert.equal(line(J, id).cause, cause, name + ": " + line(J, id).ev); }
  /* what each of those does to the traffic and the paths: the student's own tests show it */
  { const J = w(null, pull10("spine2", "leaf3")); assert.equal(line(J, "ecmp").cause, "one"); assert.equal(line(J, "spine").cause, "s1", "leaf 3 on spine 1 alone: spine 1 off cuts it off"); assert.equal(line(J, "reach").cause, null); }
  { const J = w(null, pull10("core1", "leaf1")); assert.equal(line(J, "reach").cause, "fsrv"); assert.equal(line(J, "srvnet").cause, "learn"); }
  { const J = w(conSwap10("leaf2", "network " + S[1].net + " 0.0.0.255 area 0", null)); assert.equal(line(J, "reach").cause, "pair"); }
  { const J = w(conAdd10("leaf2", ipl(L("spine2", "leaf2"), "b"), ["ip ospf cost 10"])); for (const id of ["reach", "spine", "ospf"]) assert.equal(line(J, id).cause, null, "a cost on one uplink: only the shared paths are lost (" + id + ")"); }
  { const J = w(conSwap10("leaf1", "network " + Bd.net + " 0.0.0.3 area 0", null)); assert.equal(line(J, "reach").cause, "fsrv"); }
});

test("EN-J10: other right ways pass: a network statement per link, passive by default with the uplinks opened, core switch 1 done first", () => {
  const s = seeds[0], o = () => B.open(EJ10, s), P = o().v.plan.dc;
  const perLink = (a) => { let out = a; for (const id of ["spine1", "spine2", "leaf1", "leaf2", "leaf3"]) { const mine = P.links.filter((l) => l.a === id || l.b === id); out = conSwap10(id, "network " + P.fabric.block + " 0.0.0.255 area 0", mine.map((l) => "network " + l.net + " 0.0.0.3 area 0"))(out); } return out; };
  const pasDef = (a) => { let out = a; for (const id of ["leaf1", "leaf2", "leaf3"]) out = conSwap10(id, "passive-interface gi0/1", ["passive-interface default", "no passive-interface gi0/23", "no passive-interface gi0/24"].concat(id === "leaf1" ? ["no passive-interface gi0/22"] : []))(out); return out; };
  for (const f of [perLink, pasDef]) { const J = o(); run(J, solve10(J, f)); for (const r of B.check(J).res) assert.ok(r.ok, r.id + ": " + r.ev); }
  /* core switch 1's end of the border first, over SSH from the service desk, before anything in the hall is unpacked; then the hall, with no
     trip back up to the data room */
  const J = o(), a = solve10(J), p = J.v.plan, Bd = P.border, ci = a.findIndex((x) => x.t === "lay" && x.b && x.b.dev === "core1" && x.b.port === "CONSOLE");
  const ssh = ["ssh " + p.user + "@" + gearAddr(p, "core1"), p.userPw, "enable", p.secret, "configure terminal", "interface gi0/" + Bd.ap, "description " + Bd.da, "no switchport", "ip address " + Bd.ia + " " + Bd.mask, "no shutdown", "end", "copy running-config startup-config", "", "exit"].map((l) => ({ t: "cmd", dev: "sd1", line: l }));
  run(J, ssh.concat(a.slice(0, ci - 1))); for (const r of B.check(J).res) assert.ok(r.ok, "core first: " + r.id + ": " + r.ev);
});

test("EN-J10: rungs and the ladder; a saved job replays exactly; the help never names a password, an address or the fix", () => {
  const J = B.open(EJ10, seeds[0]), p = J.v.plan, P = p.dc;
  const texts = [].concat(...EJ10.reqs.map((q) => [q.text, q.rung1(J.v, J.sim), q.rung2(J.v, J.sim), q.ok(J.v, J.sim)]), [EJ10.mason]).map((x) => String(x).toLowerCase());
  for (const t of texts) for (const bad of [p.secret, p.userPw, p.srv.pw, P.fabric.block, P.border.net, P.border.ia, P.border.ib].concat(P.srv.map((x) => x.net), P.links.map((l) => l.net), ["0.0.0.3", "0.0.0.255", "passive-interface", "ip routing", "no switchport", "ip ospf cost"]).map((x) => String(x).toLowerCase())) assert.ok(t.indexOf(bad) < 0, "names " + bad + ": " + t);
  for (const q of EJ10.reqs) assert.ok(q.causes(J.sim, J.v).length >= 2, q.id + " has two causes or more, so the third rung can narrow");
  for (const q of EJ10.reqs) for (const c of q.causes(J.sim, J.v)) assert.ok(c.text && c.text.length > 10 && c.not && c.not.length > 3, q.id + "/" + c.id + " has words of its own for the narrowed field");
  const U = B.open(EJ10, seeds[0]); run(U, EJ10.solve(U.v));
  for (const q of EJ10.reqs) for (const c of q.causes(U.sim, U.v)) assert.ok(c.text && c.text.length > 10 && c.not && c.not.length > 3, "done: " + q.id + "/" + c.id + " still has words of its own");
  const R2 = B.restore(EJ10, JSON.parse(JSON.stringify(B.save(U))));
  assert.equal(JSON.stringify(R2.sim.net), JSON.stringify(U.sim.net));
});
