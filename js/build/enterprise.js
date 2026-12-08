/* Level 5 build mode: the enterprise's work orders (the plan approved 24 November 2026: "Yes to the Level 5 plan, build it out").
   Rafiki's IT Services has grown past one campus: the work starts from the campus as Level 4 left it (CP-J10 done) and takes it
   to the enterprise, smallest first. Every line is an ordered list of causes, as on the other levels: the first one really there is
   what the check saw, everything before it is ruled out by the network. */
import { CAMPUS_JOBS, reachCauses, said, nbrCausesFor } from "./campus.js";
import { coreLinks, svcKit, monKit, branchKit, shopKit, bgpKit, fwKit, vpnKit, raKit, cloudKit, dcKit, DC_SPINES, DC_LEAVES, DC_HOSTS } from "../net/campus.js";
import * as CLX from "../net/cloud.js";
import { fwVerdict, byName as fwByName } from "../net/fwcli.js";
import { exec } from "../net/cmd.js";
import { unsaved, saveConfig, spanDest, LEVELS3, snmpKey, pwOk, l3Route } from "../net/swcli.js";
import { SFP_MODULES, Sim } from "../net/sim.js";
import * as RT from "../net/rtcli.js";
import * as DH from "../net/dhcpd.js";
import { ip2n } from "../net/util.js";
import * as MON from "../net/mon.js";
import * as SV from "../net/svc.js";

const C = function (id, on, text, not, ev) { return { id: id, on: !!on, text: text, not: not, ev: ev }; };
const Cap = function (t) { return t.replace(/^./, function (m) { return m.toUpperCase(); }); };
const CJ10 = CAMPUS_JOBS.find(function (d) { return d.id === "CP-J10"; });

/* ------------------------------------------------------------ EN-J1, time and logs for the whole network */
/* every switch and router on the campus, and the address a technician reaches each one at (the records' management addresses; the
   core switches at their links to the edge router; the edge router at its link to core switch 1) */
export const GEAR = ["edge", "core1", "core2", "dist1", "dist2", "acc1", "acc2", "acc3", "acc4", "anxc", "anxa"];
export function gearAddr(p, id) { const L = coreLinks(p); return id === "edge" ? L[0].ia : id === "core1" ? L[0].ib : id === "core2" ? L[1].ib : id === "anxc" ? p.annex.core.ip : id === "anxa" ? p.annex.acc.ip : p.sw[id].ip; }
const who = function (sim, id) { return id === "edge" ? "the edge router" : said(sim, id); };
/* where each device's time and log traffic leaves from (the source address the server sees) */
const srcOf = function (sim, id, ip) { return SV.pathFrom(sim, id, ip).src; };
function serveCauses(sim, v) {
  const S = SV.svcOf(sim, "fsrv", "chrony"), fs = v.plan.srv.fsrv.ip, F = ((sim.d.fsrv.lx.files || {})[SV.CHRONY_CONF] || {}).text || "";
  const up = !!S && S.state === "active", file = SV.parseChrony(F), stale = up && JSON.stringify(file.allow) !== JSON.stringify(S.run.allow);
  const left = up && !stale && S.run.allow.length ? GEAR.find(function (id) { const s = srcOf(sim, id, fs); return !!s && !SV.chronyServes(sim, "fsrv", s); }) : null;
  return [C("stopped", !up, "chrony isn't running on the file server" + (S && S.state === "failed" ? ": it stopped on a line in its file it couldn't read" : ""), "It's running.", "systemctl status chrony on the file server."),
    C("nosync", up && !SV.serverSynced(sim, "fsrv"), "The file server's own clock isn't locked to the internet's time sources", "It's locked to them.", "chronyc sources on the file server: no source marked ^*."),
    C("stale", stale, "chrony's file has changed since it started: it's still running with the old one", "It's running with its file as it is.", "systemctl status chrony: when it started, against when " + SV.CHRONY_CONF + " was written (ls -l)."),
    C("noallow", up && !stale && !S.run.allow.length, "chrony serves nobody: its file has no allow line, so it answers no one's requests for time", "It allows the network's gear.", "cat " + SV.CHRONY_CONF + " on the file server: no allow line."),
    C("narrow", !!left, "chrony's allow leaves out " + (left ? who(sim, left) : "") + "'s address (" + (left ? srcOf(sim, left, fs) : "") + "): its requests for time are refused", "Every switch's and router's address is allowed.", "sudo chronyc clients on the file server, against the address each device sends from.")];
}
function syncCauses(sim, v) {
  const fs = v.plan.srv.fsrv.ip, st = GEAR.map(function (id) { return { id: id, n: SV.ntpState(sim, id) }; }), bad = st.find(function (q) { return !q.n.synced; });
  const w = bad ? bad.n.why : null, at = bad ? who(sim, bad.id) : "", list = bad ? (sim.d[bad.id].sw.ntp || []).join(", ") : "";
  return [C("none", w === "none", Cap(at) + " has no NTP server", "Every device has one.", bad ? "show running-config | include ntp on " + at + ": nothing." : ""),
    C("wrong", w === "unreachable" || w === "no-ntp", Cap(at) + " is told to keep time from " + list + ", where no time server answers it", "Every device asks the file server.", bad ? "show ntp associations on " + at + ": reach 0." : ""),
    C("refused", w === "refused", Cap(at) + "'s requests reach the file server, but chrony there refuses them", "chrony answers every device.", bad ? "show ntp status on " + at + ": unsynchronized; sudo chronyc clients on the file server." : ""),
    C("unsynced", w === "unsynced", "The file server answers " + at + ", but has no time of its own to give", "The file server has its time.", "chronyc tracking on the file server: Not synchronised.")];
}
function listenCauses(sim, v) {
  const S = SV.svcOf(sim, "fsrv", "rsyslog"), up = !!S && S.state === "active", F = ((sim.d.fsrv.lx.files || {})[SV.RSYSLOG_CONF] || {}).text || "", file = SV.parseRsyslog(F);
  const stale = up && (file.udp !== S.run.udp || file.tcp !== S.run.tcp);
  return [C("stopped", !up, "rsyslog isn't running on the file server", "It's running.", "systemctl status rsyslog on the file server."),
    C("stale", stale, "rsyslog's file has changed since it started: it's still running with the old one", "It's running with its file as it is.", "systemctl status rsyslog, and sudo ss -ulpn: nothing on 514."),
    C("tcp", up && !stale && !!S.run.tcp && !S.run.udp, "rsyslog takes syslog over TCP only: the switches and the router send theirs over UDP", "It takes UDP.", "sudo ss -tulpn on the file server: 514 under TCP, not UDP."),
    C("none", up && !stale && !S.run.udp && !S.run.tcp, "rsyslog takes no messages from the network: its UDP reception is still commented out", "It listens on UDP 514.", "cat " + SV.RSYSLOG_CONF + ": the imudp lines start with #."),
    C("port", up && !stale && !!S.run.udp && S.run.udp !== 514, "rsyslog listens on UDP port " + (S && S.run ? S.run.udp : "") + ": the gear sends to 514", "It listens on 514.", "sudo ss -ulpn on the file server.")];
}
const TRAP = ["emergencies", "alerts", "critical", "errors", "warnings", "notifications", "informational", "debugging"];
function sendCauses(sim, v) {
  const fs = v.plan.srv.fsrv.ip;
  const st = GEAR.map(function (id) { const sw = sim.d[id].sw, h = sw.logHosts || [], t = sw.logTrap == null ? 6 : sw.logTrap; return { id: id, h: h, t: t, to: h.indexOf(fs) >= 0, got: SV.arrivedFrom(sim, "fsrv", srcOf(sim, id, fs)) }; });
  const bad = st.find(function (q) { return !q.to || q.t < 5 || !q.got; }), at = bad ? who(sim, bad.id) : "";
  return [C("nohost", !!bad && !bad.h.length, Cap(at) + " has no log host: its log stays in its own buffer", "Every device has one.", bad ? "show logging on " + at + ": no Logging to line." : ""),
    C("wronghost", !!bad && bad.h.length > 0 && !bad.to, Cap(at) + " sends its log to " + (bad ? bad.h.join(", ") : "") + ", not to the file server", "Every device sends to the file server.", bad ? "show logging on " + at + ": the Logging to line." : ""),
    C("trap", !!bad && bad.to && bad.t < 5, Cap(at) + "'s trap level (" + (bad ? TRAP[bad.t] : "") + ") sends only messages more serious than a change to its configuration", "Every device sends at informational.", bad ? "show logging on " + at + ": Trap logging: level " + TRAP[bad ? bad.t : 6] + "." : ""),
    C("nothing", !!bad && bad.to && bad.t >= 5 && !bad.got, "Nothing from " + at + " has reached the file server: it hasn't logged anything since it was told where to send, or it was told before the server listened", "Something from every device has arrived.", bad ? "grep " + srcOf(sim, bad.id, fs) + " /var/log/syslog on the file server: nothing." : "")];
}
function savedCauses(sim) { return GEAR.map(function (id) { return C("unsaved-" + id, unsaved(sim.d[id].sw), Cap(who(sim, id)) + " hasn't been saved", "Every switch and the router are saved.", "show startup-config on " + who(sim, id) + ": it's not what's running."); }); }
const CHRONY_ALLOW = function (p) { return "allow " + p.srv.fsrv.ip.split(".").slice(0, 2).join(".") + ".0.0/16"; };
const EJ1 = {
  id: "EN-J1", level: "enterprise", title: "Time and logs for the whole network: every switch and router on the file server's clock, and logging to it",
  already: ["works", "saved"],
  start(seed) {
    const b = CJ10.start(seed), sim = b.sim;
    for (const a of CJ10.solve(b.v, sim)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    svcKit(sim.net);
    sim.cli = {};
    return { sim: sim, v: Object.assign({}, b.v, { runs: sim.net.extra.runs || 0 }) };
  },
  brief() { return { quote: "Last week the link to the Annex dropped for a few minutes and nobody could say when, or which switch saw it first: every switch keeps its own little log, and none of them agree on the time. Put the lot on one clock and one log: the file server already keeps good time from the internet, and it can collect everything the switches and the router have to say.", from: "Rafiki, owner" }; },
  mason: "Two services, two directions. Time flows out from the server, logs flow in to it. Get each service listening before you point the gear at it, and prove each one from the gear's side as well as the server's.",
  limits: function (v) {
    const p = v.plan, S = p.srv, fs = S.fsrv.ip;
    return ["The file server (" + S.fsrv.host + ", " + fs + " on eno1): Ubuntu's chrony and rsyslog, running and enabled since it went in. chrony keeps the server's own time from the internet's pool; its settings are " + SV.CHRONY_CONF + ". rsyslog writes the server's own log, /var/log/syslog; its settings are " + SV.RSYSLOG_CONF + ". Log in on its console (its tab) or over SSH as " + S.user + ", password " + S.pw + "; sudo asks for it too.",
      "Who takes time from the file server: every switch and router on the campus, which send from addresses in " + p.srv.fsrv.ip.split(".").slice(0, 2).join(".") + ".0.0/16 (the management network, the servers network, the links between the routing switches, the Annex). Nothing outside the campus.",
      "Every switch and router: the file server as its NTP server and its log host, sending at informational (the level a change to its configuration is logged at). A message from each must reach the server: a device logs a line each time someone leaves configuration mode, and send log writes one by hand.",
      "The gear, and where to reach it by SSH from a desk PC: " + GEAR.map(function (id) { return (id === "edge" ? "the edge router" : id) + " " + gearAddr(p, id); }).join("; ") + ". Locked as every one here: enable secret " + p.secret + ", SSH with the user " + p.user + ", password " + p.userPw + ".",
      "Every switch and router saved."];
  },
  reqs: [
    { id: "serve", text: "The file server keeps time from the internet and hands it to every switch and router on the campus", causes: serveCauses,
      ok: function () { return "chrony is locked to the internet's time and allows the campus's gear."; },
      rung1: function () { return "chronyc sources and cat /etc/chrony/chrony.conf on the file server; sudo chronyc clients once the gear asks."; },
      rung2: function () { return "A time server answers only the clients it's told to allow, by the address their requests come from; and a service reads its file as it starts, so a change waits for a restart."; } },
    { id: "sync", text: "Every switch and the edge router keeps its time from the file server", causes: syncCauses,
      ok: function () { return "Every device's clock is synchronized to the file server."; },
      rung1: function () { return "show ntp status and show ntp associations on each switch and the router."; },
      rung2: function () { return "A device keeps time only from a server it can reach that answers it; until then its clock is its own count since it booted, marked as not authoritative."; } },
    { id: "listen", text: "The file server takes syslog messages from the network", causes: listenCauses,
      ok: function () { return "rsyslog listens on UDP 514."; },
      rung1: function () { return "cat /etc/rsyslog.conf and sudo ss -ulpn on the file server."; },
      rung2: function () { return "A syslog server only hears the network once its reception module is loaded and an input opened on the port and protocol the senders use; network gear sends over UDP to port 514."; } },
    { id: "send", text: "Every switch and the edge router sends its log to the file server, and a message from each has arrived", causes: sendCauses,
      ok: function () { return "Every device sends to the file server at informational, and something from each is in /var/log/syslog."; },
      rung1: function () { return "show logging on each device; tail and grep /var/log/syslog on the file server."; },
      rung2: function () { return "A device sends each line it logs to its log hosts, if the line is at least as serious as its trap level; a line sent before the server listened is gone, so test once both ends are ready."; } },
    { id: "works", text: "Everyone still works: every PC online, both printers and every switch answering", causes: reachCauses,
      ok: function () { return "Every PC is online; both printers and every switch answer."; },
      rung1: function () { return "ping 8.8.8.8 from each PC; the printers and the switches from the service desk."; },
      rung2: function () { return "Pointing the gear at a time server and a log host changes nothing about the traffic it carries."; } },
    { id: "saved", text: "Every switch and the edge router is saved", causes: savedCauses,
      ok: function () { return "All of them are saved."; }, rung1: function () { return "show startup-config against show running-config on each."; }, rung2: function () { return "Only what's saved survives a power cut, or a reload."; } }
  ],
  solve(v) {
    const p = v.plan, S = p.srv, fs = S.fsrv.ip, out = [];
    const L = function (l, text) { const a = { t: "cmd", dev: "fsrv", line: l, cli: true }; if (text != null) a.text = text; out.push(a); };
    /* the server first: chrony allowing the campus, rsyslog taking UDP 514, each restarted */
    [""].concat([S.user, S.pw]).forEach(function (l) { L(l); });
    L("chronyc sources");
    L("sudo nano " + SV.CHRONY_CONF); L(S.pw); L("^O", SV.CHRONY_DEFAULT.replace("# Log files location.", "# The campus's switches and routers take their time from here.\n" + CHRONY_ALLOW(p) + "\n\n# Log files location.")); L("^X");
    L("sudo systemctl restart chrony");
    L("sudo nano " + SV.RSYSLOG_CONF); L("^O", SV.RSYSLOG_DEFAULT.replace('#module(load="imudp")\n#input(type="imudp" port="514")', 'module(load="imudp")\ninput(type="imudp" port="514")')); L("^X");
    L("sudo systemctl restart rsyslog"); L("sudo ss -ulpn");
    /* then every switch and router, by SSH from the service desk PC: its time server and its log host, saved */
    const D = function (l) { out.push({ t: "cmd", dev: "sd1", line: l }); };
    GEAR.forEach(function (id) {
      ["ssh " + p.user + "@" + gearAddr(p, id), p.userPw, "enable", p.secret, "configure terminal", "ntp server " + fs, "logging host " + fs, "end", "copy running-config startup-config", "", "show ntp status", "exit"].forEach(D);
    });
    L("tail -n 20 /var/log/syslog");
    return out;
  },
  answer(v) {
    const p = v.plan, S = p.srv, fs = S.fsrv.ip;
    return ["On the file server: sudo nano " + SV.CHRONY_CONF + " and add " + CHRONY_ALLOW(p) + "; sudo systemctl restart chrony.",
      "sudo nano " + SV.RSYSLOG_CONF + ": take the # off module(load=\"imudp\") and input(type=\"imudp\" port=\"514\"); sudo systemctl restart rsyslog; sudo ss -ulpn shows 514.",
      "On every switch and the edge router (SSH from a desk PC): configure terminal, ntp server " + fs + ", logging host " + fs + ", end (leaving configuration mode logs a line), copy running-config startup-config; show ntp status says synchronized.",
      "On the file server: tail /var/log/syslog has a line from each device's address."];
  },
  summary() { return ["One clock for the whole network: the file server keeps time from the internet and hands it to every switch and router on the campus.", "One log: every switch and router sends what it logs to the file server, where it's all in /var/log/syslog with the same time on every line.", "Next time the Annex's link drops, the server's log says when, and which switch saw it first."]; }
};

/* ------------------------------------------------------------ EN-J2, watching the network: SNMPv3 and a mirrored port */
/* the installer's 2019 template, found on the gear: public read-only everywhere, a read-write community on the access switches, each
   device's room and the NOC as its contact; all saved */
const RW_ON = ["acc1", "acc2", "acc3", "acc4", "anxa"];
const ROOM_OF = { edge: "Data room (1F)", core1: "Data room (1F)", core2: "Data room (1F)", dist1: "Data room (1F)", dist2: "Data room (1F)", acc1: "Data room (1F)", acc2: "2F closet", acc3: "3F closet", acc4: "4F closet", anxc: "Annex comms room", anxa: "Annex comms room" };
function template(sim, p) {
  GEAR.forEach(function (id) {
    const sw = sim.d[id].sw;
    sw.snmp = { comms: [{ name: "public", rw: false, acl: null }].concat(RW_ON.indexOf(id) >= 0 ? [{ name: p.mon.rw, rw: true, acl: null }] : []), groups: {}, hosts: [], traps: null, loc: ROOM_OF[id], contact: "Rafiki's IT Services NOC" };
    saveConfig(sw);
  });
}
const MON_U = function (sw, M) { return (sw.snmpUsers || {})[M.user]; };
function v2cCauses(sim) {
  const rw = GEAR.find(function (id) { const o = sim.d[id].sw.snmp; return o && o.comms.some(function (c) { return c.rw; }); });
  const ro = GEAR.find(function (id) { const o = sim.d[id].sw.snmp; return o && o.comms.length; });
  return [C("rw", !!rw, rw ? Cap(who(sim, rw)) + " still has a read-write community: anyone who knows it can change its configuration over the network" : "", "No read-write community is left.", rw ? "show running-config | include community on " + who(sim, rw) + "." : ""),
    C("ro", !rw && !!ro, ro ? Cap(who(sim, ro)) + " still answers a community over SNMPv1 and v2c, sent in clear text: anyone who hears it can read the device" : "", "No community is left.", ro ? "show snmp community on " + who(sim, ro) + "." : "")];
}
function v3Causes(sim, v) {
  const M = v.plan.mon, at = function (f) { return GEAR.find(f); };
  const ng = at(function (id) { const o = sim.d[id].sw.snmp; return !o || !o.groups[M.group] || o.groups[M.group].ver !== "v3"; });
  const lv = !ng && at(function (id) { return sim.d[id].sw.snmp.groups[M.group].level !== "priv"; });
  const nu = !ng && !lv && at(function (id) { const u = MON_U(sim.d[id].sw, M); return !u || u.ver !== "v3"; });
  const ug = !ng && !lv && !nu && at(function (id) { return MON_U(sim.d[id].sw, M).group !== M.group; });
  const au = !ng && !lv && !nu && !ug && at(function (id) { const u = MON_U(sim.d[id].sw, M); return !u.auth || u.auth.alg !== "SHA" || u.auth.key !== snmpKey(M.authPw, "SHA"); });
  const pv = !ng && !lv && !nu && !ug && !au && at(function (id) { const u = MON_U(sim.d[id].sw, M); return !u.priv || u.priv.alg !== "AES128" || u.priv.key !== snmpKey(M.privPw, "AES128"); });
  return [C("nogroup", !!ng, ng ? Cap(who(sim, ng)) + " has no SNMPv3 group by the records' name" : "", "Every device has the group.", ng ? "show snmp group on " + who(sim, ng) + "." : ""),
    C("level", !!lv, lv ? Cap(who(sim, lv)) + "'s group lets a user in without encryption (" + sim.d[lv].sw.snmp.groups[M.group].level + ")" : "", "Every group requires encryption (priv).", lv ? "show snmp group on " + who(sim, lv) + ": its security model." : ""),
    C("nouser", !!nu, nu ? Cap(who(sim, nu)) + " has no SNMPv3 user for the monitoring server" : "", "Every device has the user.", nu ? "show snmp user on " + who(sim, nu) + " (a user never shows in the running configuration)." : ""),
    C("usergroup", !!ug, ug ? Cap(who(sim, ug)) + "'s monitoring user is in another group" : "", "The user is in the records' group everywhere.", ug ? "show snmp user on " + who(sim, ug) + ": its Group-name." : ""),
    C("auth", !!au, au ? Cap(who(sim, au)) + "'s monitoring user doesn't authenticate as the records say (its protocol or its passphrase)" : "", "It authenticates with SHA and the records' passphrase.", au ? "snmpget from the file server to " + who(sim, au) + ": Authentication failure, or show snmp user: its protocol." : ""),
    C("priv", !!pv, pv ? Cap(who(sim, pv)) + "'s monitoring user doesn't encrypt as the records say (its protocol or its passphrase)" : "", "It encrypts with AES 128 and the records' passphrase.", pv ? "snmpget from the file server to " + who(sim, pv) + ": Decryption error, or show snmp user: its privacy protocol." : "")];
}
function polledCauses(sim, v) {
  const M = v.plan.mon, P = sim.d.fsrv.lx.snmpPolled || {}, V12 = sim.d.fsrv.lx.snmpV12 || {};
  const miss = GEAR.find(function (id) { return !P[id] || P[id].level !== "authpriv" || P[id].user !== M.user; });
  return [C("v2", !!miss && !!V12[miss], miss ? "The file server has only asked " + who(sim, miss) + " with a community (SNMPv1 or v2c), never as the monitoring user" : "", "Every device answered the monitoring user.", miss ? "snmpget from the file server to " + who(sim, miss) + ", as the monitoring user." : ""),
    C("notyet", !!miss && !V12[miss], miss ? "The file server hasn't had an encrypted SNMPv3 answer from " + who(sim, miss) + " as the monitoring user yet" : "", "Every device answered the monitoring user.", miss ? "snmpget from the file server to " + who(sim, miss) + " at authPriv." : "")];
}
function trapCauses(sim, v) {
  const M = v.plan.mon, fs = v.plan.srv.fsrv.ip;
  const st = GEAR.map(function (id) { const o = sim.d[id].sw.snmp || { hosts: [], traps: null }, h = o.hosts.find(function (q) { return q.ip === fs; }); return { id: id, o: o, h: h, on: !!o.traps && (o.traps[0] === "all" || o.traps.indexOf("config") >= 0), got: MON.trapFrom(sim, "fsrv", SV.pathFrom(sim, id, fs).src) }; });
  const bad = st.find(function (q) { return !q.h || q.h.kind !== "informs" || q.h.ver !== "3" || q.h.level !== "priv" || q.h.name !== M.user || !q.on || !q.got; }), at = bad ? who(sim, bad.id) : "";
  return [C("nohost", !!bad && !bad.o.hosts.length, Cap(at) + " sends its notifications nowhere", "Every device sends them to the file server.", bad ? "show snmp host on " + at + ": nothing." : ""),
    C("wronghost", !!bad && bad.o.hosts.length > 0 && !bad.h, Cap(at) + " sends its notifications to " + (bad ? bad.o.hosts.map(function (q) { return q.ip; }).join(", ") : "") + ", not to the file server", "Every device sends them to the file server.", bad ? "show snmp host on " + at + "." : ""),
    C("kind", !!bad && !!bad.h && bad.h.kind !== "informs" && bad.h.ver === "3", Cap(at) + " sends SNMPv3 traps, which the server can't read without each device's engine ID: informs need no engine ID, and are acknowledged", "Every device sends informs.", bad ? "show snmp host on " + at + ": its type." : ""),
    C("as", !!bad && !!bad.h && (bad.h.ver !== "3" || bad.h.level !== "priv" || bad.h.name !== M.user), Cap(at) + " sends its notifications with another version, security level or user than the server takes", "Every device sends as the monitoring user, encrypted.", bad ? "show snmp host on " + at + ": user and security model." : ""),
    C("off", !!bad && !!bad.h && !bad.on, Cap(at) + " has no notifications turned on for a change to its configuration", "Every device sends one when its configuration changes.", bad ? "show running-config | include traps on " + at + "." : ""),
    C("nothing", !!bad && !!bad.h && bad.on && !bad.got, "Nothing from " + at + " has reached snmptrapd on the file server: it sends one when its configuration changes", "One from every device has arrived.", bad ? "grep snmptrapd /var/log/syslog on the file server." : "")];
}
function mirrorCauses(sim, v) {
  const M = v.plan.mon, c = sim.cableAt("fsrv", "eno3"), far = c ? (c.a.dev === "fsrv" ? c.b : c.a) : null, on1 = far && far.dev === M.sw;
  const n = on1 ? "GigabitEthernet0/" + far.port : null, sw = sim.d[M.sw].sw, D = n ? spanDest(sw, n) : null, srcN = "GigabitEthernet0/" + M.src;
  const S = D ? D.src.find(function (s) { return s.ifc === srcN; }) : null;
  return [C("nocable", !on1, c ? "The file server's eno3 is cabled to " + who(sim, far.dev) + ", not the 1F access switch with the service desk PC on it" : "Nothing is cabled to the file server's eno3", "eno3 is cabled to the 1F access switch.", "The runs table: eno3."),
    C("shut", on1 && sw.ports[n].shutdown, "The 1F access switch's port for eno3 is shut", "The port is open.", "show interfaces status on the 1F access switch."),
    C("nosession", on1 && !sw.ports[n].shutdown && !D, "No mirroring session copies anything to the 1F access switch's port for eno3", "A session copies to it.", "show monitor session all on the 1F access switch."),
    C("vlan", !!D && !S && D.vlans.length > 0, "The session mirrors whole VLANs, every desk on them, not the service desk PC's port alone", "It mirrors the PC's port alone.", "show monitor session all: Source VLANs."),
    C("source", !!D && !S && !D.vlans.length, "The session mirrors another port, not the service desk PC's", "It mirrors the service desk PC's port.", "show monitor session all, against show interfaces status (the PC's port)."),
    C("dir", !!S && S.dir !== "both", "The session copies only what the service desk PC " + (S && S.dir === "rx" ? "sends" : "receives") + " (" + (S ? S.dir : "") + "), not both ways", "It copies both ways.", "show monitor session all: RX Only or TX Only.")];
}
function captureCauses(sim, v) {
  const M = v.plan.mon, E = (sim.d.fsrv.lx.files || {})[M.file], ip = (sim.addr("sd1") || {}).ip, f = sim.d.fsrv.ifaces.find(function (q) { return q.name === "eno3"; });
  const P = E && E.pcap ? E.pcap : null, out = P && P.some(function (q) { return q.from === ip; }), inn = P && P.some(function (q) { return q.to === ip; });
  return [C("down", !P && f && f.admin === "down", "The file server's eno3 is down: tcpdump can't capture on a port that isn't up", "eno3 is up.", "ip link show eno3 on the file server."),
    C("none", !P && !(f && f.admin === "down"), "There's no capture at " + M.file + " on the file server", "The capture is there.", "ls -l /tmp on the file server."),
    C("other", !!P && !out && !inn, "The capture at " + M.file + " holds none of the service desk PC's traffic", "It holds the PC's traffic.", "tcpdump -n -r " + M.file + " on the file server."),
    C("oneway", !!P && (out || inn) && !(out && inn), "The capture holds only what the service desk PC " + (out ? "sends" : "receives") + ", not both ways", "It holds both ways.", "tcpdump -n -r " + M.file + ": the PC's address on both sides?")];
}
const EJ2 = {
  id: "EN-J2", level: "enterprise", title: "Watching the network: SNMPv3 from the file server, and a mirror of the service desk's port",
  already: ["works", "saved"],
  start(seed) {
    const b = EJ1.start(seed), sim = b.sim;
    for (const a of EJ1.solve(b.v)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    monKit(sim.net); template(sim, sim.net.plan);
    sim.cli = {};
    return { sim: sim, v: Object.assign({}, b.v, { runs: sim.net.extra.runs || 0 }) };
  },
  brief() { return { quote: "An auditor went through the switches last month and found the 2019 installer's community strings still on every one of them, one of them read-write. Get monitoring onto something modern: the file server polls everything, encrypted, and hears about every change. And the security team wants to see what the service desk PC is really sending: give them a capture of its traffic, both ways.", from: "Rafiki, owner" }; },
  mason: "SNMPv3 is a user with keys, in a group with a security level: the agent checks both before it answers. And a mirror copies a port's traffic to another port: what's on the far end of that port sees it, and nothing else does.",
  limits: function (v) {
    const p = v.plan, S = p.srv, M = p.mon;
    return ["The monitoring server is the file server (" + S.fsrv.host + ", " + S.fsrv.ip + "): Net-SNMP's tools (snmpget, snmpwalk) and tcpdump installed; snmptrapd running and set up for the monitoring user (its settings are /etc/snmp/snmptrapd.conf), writing what it receives to /var/log/syslog. Log in on its console or over SSH as " + S.user + ", password " + S.pw + ".",
      "SNMPv3 on every switch and router: the group " + M.group + ", requiring encryption; the user " + M.user + " in it, authenticating with SHA (passphrase " + M.authPw + ") and encrypting with AES 128 (passphrase " + M.privPw + "). Notifications to the file server as informs, version 3, encrypted, as that user, when a device's configuration changes. No community strings left anywhere.",
      "Polled: the file server asks each device for its name (sysName.0) as the monitoring user, encrypted, and gets an answer.",
      "The mirror: the service desk PC is on the 1F access switch's port " + M.src + ". The file server's third network port (eno3, port 3 on its back) is free, with no address; the 1F access switch's port " + M.dst + " is spare for it. Session " + M.session + ", the PC's port both ways. The capture: the PC's traffic both ways, saved on the file server as " + M.file + " for the security team (tcpdump writes its files as its own user).",
      "The gear, by SSH from a desk PC: " + GEAR.map(function (id) { return (id === "edge" ? "the edge router" : id) + " " + gearAddr(p, id); }).join("; ") + ". Locked as every one here: enable secret " + p.secret + ", SSH with the user " + p.user + ", password " + p.userPw + ".",
      "Every switch and router saved."];
  },
  reqs: [
    { id: "v2c", text: "No switch or router answers a community string any more", causes: v2cCauses,
      ok: function () { return "No community is left on any device."; },
      rung1: function () { return "show running-config | include community on each switch and the router."; },
      rung2: function () { return "SNMPv1 and v2c send their community in clear text, and a community is all they check; the no form of the command that set it removes it."; } },
    { id: "v3", text: "Every switch and the edge router takes SNMPv3 from the monitoring user, authenticated and encrypted", causes: v3Causes,
      ok: function () { return "Every device has the group, requiring encryption, and the user with the records' protocols and passphrases."; },
      rung1: function () { return "show snmp group and show snmp user on each device; snmpget from the file server."; },
      rung2: function () { return "An SNMPv3 user belongs to a group, and the group's security level is the least the agent accepts; the user's keys are made from its passphrases, so both ends must use the same protocols and passphrases."; } },
    { id: "polled", text: "The file server has polled every switch and the edge router as the monitoring user, encrypted", causes: polledCauses,
      ok: function () { return "Every device answered the file server's encrypted SNMPv3 request."; },
      rung1: function () { return "snmpget on the file server, one device at a time; ~/.snmp/snmp.conf can hold the settings."; },
      rung2: function () { return "Prove it from the server's side: the poller has to ask, at the security level the group requires, and get the value back."; } },
    { id: "traps", text: "Every switch and the edge router sends informs to the file server when its configuration changes, and one from each has arrived", causes: trapCauses,
      ok: function () { return "Every device sends informs to the file server, and snmptrapd has logged one from each."; },
      rung1: function () { return "show snmp host on each device; grep snmptrapd /var/log/syslog on the file server."; },
      rung2: function () { return "A notification goes to each host the device is told about, of the kinds turned on; a v3 trap needs the sender's engine ID at the receiver, an inform doesn't; and nothing is sent until something happens."; } },
    { id: "mirror", text: "The service desk PC's port is mirrored, both ways, to a port cabled to the file server's third port", causes: mirrorCauses,
      ok: function () { return "The 1F access switch copies the service desk PC's port, both ways, to the port eno3 is on."; },
      rung1: function () { return "show monitor session all and show interfaces status on the 1F access switch; the runs table."; },
      rung2: function () { return "A mirroring session has a source (a port, both ways or one) and a destination port; whatever is cabled to the destination sees the copy."; } },
    { id: "capture", text: "A capture of the service desk PC's traffic, both ways, is saved on the file server as the records say", causes: captureCauses,
      ok: function () { return "The capture holds the service desk PC's traffic, both ways."; },
      rung1: function () { return "ip link show eno3, then tcpdump -n -r on the saved file."; },
      rung2: function () { return "tcpdump captures on a port that's up, and writes its file as its own user, so it needs a folder that user can write in."; } },
    { id: "works", text: "Everyone still works: every PC online, both printers and every switch answering", causes: reachCauses,
      ok: function () { return "Every PC is online; both printers and every switch answer."; },
      rung1: function () { return "ping 8.8.8.8 from each PC; the printers and the switches from the service desk."; },
      rung2: function () { return "Monitoring watches the traffic; it shouldn't change where any of it goes."; } },
    { id: "saved", text: "Every switch and the edge router is saved", causes: savedCauses,
      ok: function () { return "All of them are saved."; }, rung1: function () { return "show startup-config against show running-config on each; show snmp user after a save."; }, rung2: function () { return "Only what's saved survives a power cut, or a reload."; } }
  ],
  solve(v) {
    const p = v.plan, S = p.srv, M = p.mon, fs = S.fsrv.ip, out = [];
    out.push({ t: "lay", a: { dev: "fsrv", port: "eno3" }, b: { dev: M.sw, port: M.dst } });
    const D = function (l) { out.push({ t: "cmd", dev: "sd1", line: l }); };
    GEAR.forEach(function (id) {
      ["ssh " + p.user + "@" + gearAddr(p, id), p.userPw, "enable", p.secret, "configure terminal", "no snmp-server community public"].concat(RW_ON.indexOf(id) >= 0 ? ["no snmp-server community " + M.rw] : [],
        ["snmp-server group " + M.group + " v3 priv", "snmp-server user " + M.user + " " + M.group + " v3 auth sha " + M.authPw + " priv aes 128 " + M.privPw, "snmp-server host " + fs + " informs version 3 priv " + M.user, "snmp-server enable traps config"],
        id === M.sw ? ["interface gi0/" + M.dst, "no shutdown", "exit", "monitor session " + M.session + " source interface gi0/" + M.src + " both", "monitor session " + M.session + " destination interface gi0/" + M.dst] : [],
        ["end", "copy running-config startup-config", "", "exit"]).forEach(D);
    });
    const L = function (l) { out.push({ t: "cmd", dev: "fsrv", line: l, cli: true }); };
    [""].concat([S.user, S.pw]).forEach(L);
    GEAR.forEach(function (id) { L("snmpget -v3 -l authPriv -u " + M.user + " -a SHA -A " + M.authPw + " -x AES -X " + M.privPw + " " + gearAddr(p, id) + " sysName.0"); });
    L("sudo ip link set eno3 up"); L(S.pw);
    L("sudo tcpdump -i eno3 -n -c 40 -w " + M.file); L("tcpdump -n -r " + M.file);
    L("grep snmptrapd /var/log/syslog");
    return out;
  },
  answer(v) {
    const p = v.plan, M = p.mon, fs = p.srv.fsrv.ip;
    return ["Lay a cable from the file server's eno3 to the 1F access switch's port " + M.dst + ".",
      "On every switch and the edge router (SSH from a desk PC): no snmp-server community public (and no snmp-server community " + M.rw + " on the access switches), snmp-server group " + M.group + " v3 priv, snmp-server user " + M.user + " " + M.group + " v3 auth sha " + M.authPw + " priv aes 128 " + M.privPw + ", snmp-server host " + fs + " informs version 3 priv " + M.user + ", snmp-server enable traps config, end (the change sends an inform), copy running-config startup-config.",
      "On the 1F access switch also: interface gi0/" + M.dst + ", no shutdown; monitor session " + M.session + " source interface gi0/" + M.src + " both; monitor session " + M.session + " destination interface gi0/" + M.dst + ".",
      "On the file server: snmpget -v3 -l authPriv -u " + M.user + " -a SHA -A " + M.authPw + " -x AES -X " + M.privPw + " <each device> sysName.0; sudo ip link set eno3 up; sudo tcpdump -i eno3 -n -c 40 -w " + M.file + "; tcpdump -n -r " + M.file + "."];
  },
  summary() { return ["No community strings left: nothing on the network answers SNMP in clear text any more, and nothing can be changed over it.", "SNMPv3 everywhere: the file server polls every switch and router as one user, authenticated and encrypted, and each sends an inform when its configuration changes.", "A copy of the service desk PC's traffic, both ways, in a capture file for the security team: a mirror on the switch, tcpdump on the server."]; }
};


/* ------------------------------------------------------------ EN-J3, a branch office over a leased line */
/* the branch across town (the plan approved 24 November 2026): a pair of single-mode fibres leased from the provider, 8.4 km from HQ's data
   room to the branch's comms cupboard; the branch router from its box on the far end, the line a routed /30 worked out by hand, OSPF across
   it, the branch's desks addressed by the file server through a relay on the branch router, the internet through the edge router's NAT */
const BR = function (v) { return v.plan.branch; };
const BROOMS = ["bcomms", "boffice"];
const GI = function (port) { return "GigabitEthernet" + port.slice(2); };   /* a router's port as its interface: Gi0/9 is GigabitEthernet0/9 */
const RIF = function (sim, id, port) { return sim.d[id].sw.ifs[GI(port)]; };
const rUp = function (sim, id, port) { return !sim.d[id].boxed && RT.rtStatus(sim.rtView(id), GI(port))[1] === "up"; };
const theR = function (id) { return id === "edge" ? "the edge router" : "the branch router"; };
const lineFibre = function (sim) { return sim.net.cables.find(function (c) { return c.kind === "fibre" && [c.a.dev, c.b.dev].indexOf("brt") >= 0 && [c.a.dev, c.b.dev].indexOf("edge") >= 0; }) || null; };
const BPCS = ["bpc1", "bpc2"];
const bpcSay = function (sim, id) { return sim.d[id].label.replace(/^[A-Z](?=[a-z])/, function (m) { return m.toLowerCase(); }); };
function rack3Causes(sim, v) {
  const p = v.plan, B = BR(v), x = sim.d.brt, w = x.sw, u = (w.users || {})[p.user], bx = !!x.boxed;
  return [C("boxed", bx, "The branch router is still in its box", "It's racked in the branch's comms cupboard.", "The work order's van list: the branch router, in its box."),
    C("name", !bx && w.hostname !== B.host, "The branch router isn't named as the records say", "Its name is the records'.", "The prompt says " + w.hostname + "."),
    C("secret", !bx && (!w.enableSecret || !pwOk(w.enableSecret, p.secret)), "Its enable secret isn't the campus's", "Its enable secret is the campus's.", "show running-config on the branch router: " + (w.enableSecret ? "an enable secret, not the campus's" : "no enable secret") + "."),
    C("console", !bx && (!w.con.password || !pwOk(w.con.password, p.console) || w.con.login !== "password"), "Its console doesn't ask for the campus's console password", "The console asks for it.", "show running-config on the branch router: line con 0."),
    C("ssh", !bx && (!w.domain || !(w.rsa >= 768) || !u || !pwOk(u, p.userPw) || w.vty.login !== "local" || w.vty.transport !== "ssh"), "Its remote logins aren't SSH only with the campus's local user (a domain, keys, the user, login local, transport input ssh)", "SSH only, with the campus's user.", "show running-config on the branch router: line vty 0 15, the username, ip domain-name; show ip ssh.")];
}
/* the leased line: a single-mode module at each end, the fibre in the records' ports, both ports open */
function line3Causes(sim, v) {
  const B = BR(v), E = sim.d.edge, X = sim.d.brt, me = E.sfp && E.sfp[B.hqPort], mb = X.sfp && X.sfp[B.brPort], f = lineFibre(sim);
  const right = !!f && [[f.a, f.b], [f.b, f.a]].some(function (e) { return e[0].dev === "edge" && e[0].port === B.hqPort && e[1].port === B.brPort; });
  const copper = sim.net.cables.find(function (c) { return c.kind === "cat6" && [c.a, c.b].some(function (e) { return BROOMS.indexOf(sim.net.rooms[e.dev]) >= 0; }) && [c.a, c.b].some(function (e) { const r = sim.net.rooms[e.dev]; return r && BROOMS.indexOf(r) < 0; }); }) || null;
  const mods = [me, mb].filter(Boolean).map(function (m) { return SFP_MODULES[m]; }), plus = mods.some(function (m) { return m.rate !== 1000; }), mm = mods.some(function (m) { return m.fiber !== "SMF"; });
  const shutE = !!RIF(sim, "edge", B.hqPort).shutdown, shutB = !X.boxed && !!RIF(sim, "brt", B.brPort).shutdown, noMod = !me ? "edge" : !mb ? "brt" : null;
  const len = copper ? copper.length : "", nmPort = noMod === "edge" ? B.hqPort : B.brPort;
  return [C("boxed", !!X.boxed, "The branch router is still in its box: the line has nothing to land on at the branch", "The branch router is racked.", "The van list: the branch router, in its box."),
    C("copper", !X.boxed && !f && !!copper, "A copper cable joins HQ to the branch: at " + len + " m it's far past copper's 100 m, so it never links", "HQ and the branch are joined by the leased fibre.", "The Cable runs table: a " + len + " m run, No link."),
    C("nomod", !X.boxed && !f && !copper && !!noMod, "There's no module in " + (noMod ? theR(noMod) : "") + "'s " + nmPort + ": the fibre's LC plug goes into a module", "Both ends have modules.", "The Physical tab of " + (noMod ? theR(noMod) : "") + ": " + nmPort + " empty."),
    C("none", !X.boxed && !f && !copper && !noMod, "The leased fibre isn't plugged in", "It's plugged in at both ends.", "The Cable runs table: no fibre between HQ and the branch."),
    C("slots", !!f && !right, "The fibre isn't in the ports the records give it (the edge router's " + B.hqPort + " to the branch router's " + B.brPort + ")", "It's in the records' ports.", "The Cable runs table: the fibre's two ends."),
    C("plus", !!f && right && plus, "A 10 Gb/s SFP+ module is in a 1 Gb/s SFP slot: the router won't run it", "Both modules run at 1 Gb/s.", "Look at the plug at each end: the module's label."),
    C("mmf", !!f && right && !plus && mm, "A multimode module is on the single-mode line: the light it sends is the wrong kind for that fibre, and 8.4 km is far past its reach", "Both modules are single-mode, as the line is.", "Look at the plug at each end: the module's label, and the jacket's print."),
    C("shut", !!f && right && !plus && !mm && (shutE || shutB), "The line's port is shut on " + (shutE ? "the edge router" : "the branch router"), "Both ports are open.", "show ip interface brief on " + (shutE ? "the edge router" : "the branch router") + ": " + GI(shutE ? B.hqPort : B.brPort) + " administratively down."),
    C("down", !!f && right && !plus && !mm && !shutE && !shutB && !sim.cableUp(f), "The line has no link", "It has a link.", "The Cable runs table: No link.")];
}
/* the line's /30, worked out by hand from the block the records give: HQ the first usable address, the branch the second; each end described */
function addr3Causes(sim, v) {
  const B = BR(v), L = B.link, lo = ip2n(L.net), E = [{ id: "edge", port: B.hqPort, want: L.hq, desc: B.hqDesc }, { id: "brt", port: B.brPort, want: L.br, desc: B.brDesc }].map(function (e) { const f = RIF(sim, e.id, e.port); return Object.assign({ ip: f.ip, mask: f.mask, d: String(f.desc || "").toUpperCase() }, e); });
  const inB = function (ip) { return ip2n(ip) >= lo && ip2n(ip) <= lo + 3; }, at = function (e) { return e ? Cap(theR(e.id)) + "'s end of the line (" + GI(e.port) + ")" : ""; };
  const none = E.find(function (e) { return !e.ip; }), mask = !none && E.find(function (e) { return e.mask !== L.mask; }), out = !none && !mask && E.find(function (e) { return !inB(e.ip); });
  const edge = !none && !mask && !out && E.find(function (e) { return ip2n(e.ip) === lo || ip2n(e.ip) === lo + 3; }), same = !none && !mask && !out && !edge && E[0].ip === E[1].ip;
  const swap = !none && !mask && !out && !edge && !same && E.find(function (e) { return e.ip !== e.want; }), desc = E.find(function (e) { return !!e.ip && e.d !== e.desc; });
  const show = function (e) { return e ? "show ip interface brief on " + theR(e.id) + ": " + GI(e.port) + " " + (e.ip || "unassigned") + "." : ""; };
  return [C("none", !!none, at(none) + " has no address", "Both ends have addresses.", show(none)),
    C("mask", !!mask, at(mask) + "'s mask isn't the line's block's size: the records give the line a /30", "Both ends have the block's mask.", mask ? "show running-config on " + theR(mask.id) + ": interface " + GI(mask.port) + ", ip address " + mask.ip + " " + mask.mask + "." : ""),
    C("out", !!out, at(out) + "'s address isn't in the line's block", "Both ends are in the block.", show(out)),
    C("edge", !!edge, at(edge) + " is on the block's network or broadcast address: neither can be a device's", "Both ends are on usable addresses.", show(edge)),
    C("same", same, "Both ends of the line have the same address", "Each end has its own.", "show ip interface brief on each router: " + E[0].ip + " twice."),
    C("swap", !!swap, "The ends aren't the way round the records say: HQ takes the first usable address, the branch the second", "HQ has the first, the branch the second.", show(swap)),
    C("desc", !!desc, at(desc) + " isn't described as the records say", "Both ends are described.", desc ? "show interfaces description on " + theR(desc.id) + ": " + GI(desc.port) + "." : "")];
}
/* the branch router as the branch's gateway: its LAN port cabled to the branch switch, on the records' address, up */
function lan3Causes(sim, v) {
  const B = BR(v), X = sim.d.brt, c = sim.net.cables.find(function (k) { return k.kind === "cat6" && [k.a.dev, k.b.dev].indexOf("brt") >= 0 && [k.a.dev, k.b.dev].indexOf("bsw2") >= 0; }) || null;
  const rp = c ? (c.a.dev === "brt" ? c.a.port : c.b.port) : null, sp = c ? (c.a.dev === "bsw2" ? c.a.port : c.b.port) : null, f = RIF(sim, "brt", B.lanPort), right = rp === B.lanPort && sp === B.swPort;
  return [C("boxed", !!X.boxed, "The branch router is still in its box", "It's racked.", "The van list: the branch router, in its box."),
    C("cable", !X.boxed && !c, "The branch router isn't cabled to the branch switch", "It's cabled to the switch.", "The Cable runs table: nothing between the branch router and the branch switch."),
    C("ports", !!c && !right, "The router's cable to the branch switch isn't on the ports the records give it (the router's " + B.lanPort + " to the switch's port " + B.swPort + ")", "It's on the records' ports.", "The Cable runs table: the run's two ends."),
    C("addr", !X.boxed && (f.ip !== B.lan.gw || f.mask !== B.lan.mask), "The branch router's " + GI(B.lanPort) + " isn't on the branch's gateway address as the records give it", "It's the branch's gateway.", "show ip interface brief on the branch router: " + GI(B.lanPort) + " " + (f.ip || "unassigned") + "."),
    C("shut", !X.boxed && f.ip === B.lan.gw && !!f.shutdown, "The branch router's " + GI(B.lanPort) + " is shut", "It's open.", "show ip interface brief on the branch router: administratively down."),
    C("down", !!c && right && f.ip === B.lan.gw && !f.shutdown && !rUp(sim, "brt", B.lanPort), "The branch router's " + GI(B.lanPort) + " is down", "It's up.", "show ip interface brief on the branch router: " + GI(B.lanPort) + " down."),
    C("desc", !X.boxed && f.ip === B.lan.gw && String(f.desc || "").toUpperCase() !== B.lanDesc, "The branch router's " + GI(B.lanPort) + " isn't described as the records say", "It's described.", "show interfaces description on the branch router.")];
}
/* OSPF across the line: both routers running it, the line in it at both ends, neither passive there, the same area: FULL */
function ospf3Causes(sim, v) {
  const B = BR(v), R = sim.ospfAll(), runs = function (id) { return !sim.d[id].boxed && !!sim.d[id].sw.ospf; };
  const ends = [{ id: "edge", port: B.hqPort }, { id: "brt", port: B.brPort }].map(function (e) { const r = R.routers[e.id]; return Object.assign({ f: r ? r.ifs.find(function (f) { return f.name === GI(e.port); }) : null, up: rUp(sim, e.id, e.port) }, e); });
  const full = ["edge", "brt"].every(function (id) { return (R.nbrs[id] || []).some(function (nb) { const o = id === "edge" ? ends[1] : ends[0]; return nb.iface === GI(id === "edge" ? B.hqPort : B.brPort) && o.f && nb.ip === o.f.ip && /^FULL/.test(nb.state); }); });
  const noProc = ends.find(function (e) { return !runs(e.id); }), down = !noProc && ends.find(function (e) { return !e.up; }), noNet = !noProc && !down && ends.find(function (e) { return !e.f; });
  const pas = !noProc && !down && !noNet && ends.find(function (e) { return e.f.passive; }), area = !noProc && !down && !noNet && !pas && ends[0].f.area !== ends[1].f.area;
  return [C("proc", !!noProc, (noProc ? Cap(theR(noProc.id)) : "A router") + " doesn't run OSPF", "Both routers run OSPF.", noProc ? "show ip protocols on " + theR(noProc.id) + ": nothing." : ""),
    C("down", !!down, "The routers can't be neighbours: the line is down at " + (down ? theR(down.id) + " (" + GI(down.port) + ")" : "one end"), "The line is up at both ends.", down ? "show ip interface brief on " + theR(down.id) + ": " + GI(down.port) + " down." : ""),
    C("net", !!noNet, (noNet ? Cap(theR(noNet.id)) + "'s end of the line" : "An end") + " isn't in OSPF: none of its network statements covers that interface's address", "The line is in OSPF at both ends.", noNet ? "show ip ospf interface brief on " + theR(noNet.id) + ": " + GI(noNet.port) + " missing." : ""),
    C("passive", !!pas, (pas ? Cap(theR(pas.id)) + "'s end of the line" : "An end") + " is passive: it advertises the line but never says hello across it, so no neighbour forms", "Neither end is passive.", pas ? "show ip protocols on " + theR(pas.id) + ": Passive Interface(s)." : ""),
    C("area", area, "The two ends of the line are in different areas", "Both ends in area 0.", "show ip ospf interface brief on each router: the Area column."),
    C("nofull", !noProc && !down && !noNet && !pas && !area && !full, "The routers aren't neighbours across the line", "They're FULL.", "show ip ospf neighbor on the edge router.")];
}
/* each side learns the other: the branch's network at HQ (advertised, passive towards the desks), the way out at the branch */
function routes3Causes(sim, v) {
  const B = BR(v), R = sim.ospfAll(), X = R.routers.brt, f = X ? X.ifs.find(function (q) { return q.name === GI(B.lanPort); }) : null;
  const er = RT.lookup(sim.rtView("edge"), B.lan.gw, sim.rtLive("edge")), learned = !!er && er.iface === GI(B.hqPort);
  const br = sim.d.brt.boxed ? null : RT.lookup(sim.rtView("brt"), "8.8.8.8", sim.rtLive("brt"));
  return [C("noadv", !f, "The branch's network isn't in OSPF at the branch router: HQ never learns the way to it", "The branch router advertises it.", "show ip ospf interface brief on the branch router: " + GI(B.lanPort) + " missing."),
    C("hello", !!f && f.passive === false, "The branch router says OSPF hello on the branch's network: anything on a desk there that answered could feed the campus routes", "It's passive towards the desks.", "show ip protocols on the branch router: Passive Interface(s)."),
    C("learn", !!f && !learned, "The edge router hasn't learned the branch's network across the line", "It has.", "show ip route on the edge router: no " + B.lan.net + " via the line."),
    C("noway", !br, "The branch router has no way out: no default route, learned or typed", "It has the way out.", "show ip route on the branch router: no Gateway of last resort.")];
}
/* the branch's desks addressed by the file server: a relay on the branch router, the branch's subnet in dhcpd's file, the server restarted on it */
const F3 = function (sim, path) { const F = sim.d.fsrv.lx.files || {}; return F[path] ? F[path].text : ""; };
function desks3Causes(sim, v) {
  const p = v.plan, B = BR(v), fs = p.srv.fsrv.ip, f = RIF(sim, "brt", B.lanPort), h = (!sim.d.brt.boxed && f.helpers) || [], c = DH.parse(F3(sim, DH.CONF)), S = c.errors.length ? null : c.subnets.find(function (q) { return q.net === B.lan.net; }) || null;
  const D = sim.d.fsrv.lx.dhcpd || {}, stale = D.state === "active" && !!D.run && D.run.file !== F3(sim, DH.CONF), o = S ? DH.leaseOpts(c, S, null) : null;
  const lo = S && S.ranges.length ? Math.min.apply(null, S.ranges.map(function (q) { return ip2n(q[0]); })) : null, hi = S && S.ranges.length ? Math.max.apply(null, S.ranges.map(function (q) { return ip2n(q[1]); })) : null;
  const first = ip2n(B.lan.net) + p.excl + 1, last = ip2n(B.lan.net) + 254;
  const nolease = BPCS.find(function (id) { const l = sim.d[id].ifaces[0].lease; return !l || l.server !== fs; }), at = function (id) { return id ? bpcSay(sim, id) : ""; };
  return [C("nohelper", !h.length, "The branch router doesn't relay the desks' requests for an address: a broadcast stops at the router", "It relays them.", "show running-config on the branch router: interface " + GI(B.lanPort) + " has no ip helper-address."),
    C("helper", h.length > 0 && h.indexOf(fs) < 0, "The branch router relays the desks' requests to an address where no DHCP server answers", "It relays them to the file server.", "show running-config on the branch router: ip helper-address " + h.join(", ") + "."),
    C("syntax", c.errors.length > 0, "The DHCP server can't read its file: line " + (c.errors[0] ? c.errors[0].line + ", " + c.errors[0].msg : ""), "It reads the file.", "dhcpd -t -cf " + DH.CONF + "."),
    C("nosub", !c.errors.length && !S, "The DHCP server's file has no subnet for the branch's network: it has nothing to hand out there", "The branch's subnet is declared.", "cat " + DH.CONF + ": no subnet " + B.lan.net + "."),
    C("range", !!S && !S.ranges.length, "The branch's subnet has no range: there's nothing in it to hand out", "It has its range.", "cat " + DH.CONF + ": subnet " + B.lan.net + " has no range line."),
    C("kept", !!S && lo != null && lo < first, "The branch's range reaches into the first twenty addresses, kept back for the gateway and the gear", "It keeps the first twenty back.", "cat " + DH.CONF + ": the range in subnet " + B.lan.net + "."),
    C("small", !!S && lo != null && lo >= first && (lo > first || hi < last), "The branch's range isn't the records' twenty-first to the last", "It's the records'.", "cat " + DH.CONF + ": the range in subnet " + B.lan.net + "."),
    C("routers", !!o && o.routers[0] !== B.lan.gw, "The branch's leases " + (o && o.routers.length ? "carry the wrong default gateway" : "carry no default gateway (no routers option)") + ": its desks can't leave their network", "They carry the branch router's address.", "cat " + DH.CONF + ": option routers in subnet " + B.lan.net + "."),
    C("dns", !!o && o.dns.join(",") !== p.dns.join(","), "The branch's leases don't carry the campus's two DNS servers", "They carry the campus's.", "cat " + DH.CONF + ": option domain-name-servers."),
    C("failed", D.state === "failed" || D.state === "inactive", "The DHCP server isn't running" + (D.state === "failed" ? ": it stopped on its file" : ""), "It's running.", "systemctl status isc-dhcp-server."),
    C("stale", stale, "The DHCP server is running from an older copy of its file: it reads it only as it starts", "It's running the file as it is now.", "systemctl status isc-dhcp-server: running since before the file was last written."),
    C("notyet", !!nolease, "The " + at(nolease) + " has no address from the file server: it hasn't asked again since the way was ready", "Both desks have their addresses.", "ipconfig on the " + at(nolease) + ": Autoconfiguration IPv4 Address 169.254....")];
}
/* the desks reach HQ and the internet: back through the line, out through the edge router's NAT */
function reach3Causes(sim, v) {
  const p = v.plan, B = BR(v), fs = p.srv.fsrv.ip, back = BPCS.find(function (id) { const r = sim.route(id, fs); return r.fail || !(r.local || r.routed); }), off = !back && BPCS.find(function (id) { return !sim.route(id, "8.8.8.8").internet; });
  const nat = RIF(sim, "edge", B.hqPort).nat !== "inside", at = function (id) { return id ? bpcSay(sim, id) : ""; };
  return [C("back", !!back, "The " + at(back) + " gets no answer from the file server", "Both reach the file server.", back ? "ping " + fs + " from the " + at(back) + "; tracert to see where it stops." : ""),
    C("nat", !!off && nat, "The " + at(off) + " reaches HQ but not the internet: the edge router doesn't translate what comes in on the line", "Both reach the internet.", "show ip nat translations on the edge router, after a ping from the branch: nothing from " + B.lan.net.replace(/\.0$/, ".x") + "."),
    C("off", !!off && !nat, "The " + at(off) + " can't reach the internet", "Both reach the internet.", off ? "ping 8.8.8.8 from the " + at(off) + ": no reply." : "")];
}
function saved3Causes(sim) { return ["edge", "brt"].map(function (id) { return C("unsaved-" + id, !sim.d[id].boxed && unsaved(sim.d[id].sw), Cap(theR(id)) + " hasn't been saved: a power cut takes the changes away", "Both routers are saved.", "show startup-config on " + theR(id) + ": it's not what's running."); }); }
/* the file the walk-through writes: the campus's file as the branch's turn starts, with the branch's subnet added before the reservation */
function dhcpText3(v) {
  const B = BR(v), p = v.plan, add = "# the " + B.name + " branch, across town (its router relays its requests)\nsubnet " + B.lan.net + " netmask " + B.lan.mask + " {\n  range " + B.lan.net.replace(/0$/, String(p.excl + 1)) + " " + B.lan.net.replace(/0$/, "254") + ";\n  option routers " + B.lan.gw + ";\n}\n";
  const F = v.dhconf || "", i = F.indexOf("\nhost ");
  return i >= 0 ? F.slice(0, i + 1) + add + F.slice(i) : F + "\n" + add;
}
const EJ3 = {
  id: "EN-J3", level: "enterprise", title: "A branch office across town: a leased fibre line, the branch router from its box, OSPF across it, the desks addressed from HQ",
  already: ["works", "saved"],
  start(seed) {
    const b = EJ2.start(seed), sim = b.sim;
    for (const a of EJ2.solve(b.v)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    branchKit(sim.net); ["brt", "bsw2", "bpc1", "bpc2"].forEach(function (id) { sim.arp[id] = sim.arp[id] || {}; });
    BPCS.forEach(function (id) { sim.dhcp(id, "boot"); });   /* both desks asked at nine this morning: nobody answered */
    sim.cli = {};
    return { sim: sim, v: Object.assign({}, b.v, { runs: sim.net.extra.runs || 0, dhconf: F3(sim, DH.CONF) }) };
  },
  brief(v) { const B = BR(v); return { quote: "We've taken a small office across town, the " + B.name + " branch, for two of the team. The provider has lit a pair of fibres from our data room to its comms cupboard: " + B.km + " km, ours end to end. The installer racked the switch there and cabled both desks; the router's still in its box. Put the branch on our network: its addresses from our file server like every desk here, and the internet through our edge router.", from: "Rafiki, owner" }; },
  mason: "Bring the line up before you route over it: the modules and the fibre, then the addresses, then a neighbour across it. Then the desks: a request for an address is a broadcast, and a broadcast stops at the branch router unless the router carries it on.",
  limits: function (v) {
    const p = v.plan, B = BR(v), S = p.srv, b = p.vlans.svc.net.split(".")[1];
    return ["The leased line: a pair of single-mode fibres (OS2), " + B.km + " km, from HQ's data room to the branch's comms cupboard. At HQ it's for the edge router's " + B.hqPort + " (an SFP slot, empty); at the branch, the branch router's " + B.brPort + ". In the van: 1000BASE-SX modules (multimode, up to 550 m), 1000BASE-LX (single-mode, up to 10 km) and a 10GBASE-SR SFP+.",
      "The line is a routed link of its own: the block " + B.link.net + "/30. HQ takes the first usable address, the branch the second. The edge router's end described " + B.hqDesc + ", the branch router's " + B.brDesc + ".",
      "The branch router (BR-4200), in its box in the comms cupboard: named " + B.host + ", locked as every router here (enable secret " + p.secret + ", console password " + p.console + ", SSH only with the user " + p.user + ", password " + p.userPw + ", domain " + p.domain + "). Its " + B.lanPort + " is the branch's gateway, " + B.lan.gw + " on " + B.lan.net + "/24, cabled to the branch switch's port " + B.swPort + " and described " + B.lanDesc + ". Your laptop's console cable is 1.8 m: take your laptop to the branch.",
      "The branch switch runs as it came from its box, one network, both desks on its ports 1 and 2: it's set up on a later visit.",
      "OSPF, process 1, area 0, as everywhere here: the line at both ends; the branch's network at the branch router, with no hellos to the desks. The edge router already hands the way out to OSPF.",
      "The branch's desks get their addresses from the file server, as every desk here does, through a relay on the branch router. " + DH.CONF + " gets a subnet for the branch: ." + (p.excl + 1) + " to .254, its routers option the branch's gateway; the campus's DNS servers and a day's lease, as the rest of the file says. Log in on the file server's console or over SSH as " + S.user + ", password " + S.pw + "; sudo asks for it too.",
      "The internet: through the edge router, which translates everything from 10." + b + ".0.0/16 that comes in on an inside interface.",
      "Both routers saved."];
  },
  reqs: [
    { id: "rack", text: "The branch router is racked in the branch's comms cupboard, named and locked as every router here", causes: rack3Causes,
      ok: function () { return "The branch router is racked, named and locked."; },
      rung1: function () { return "The van list; show running-config on the branch router."; },
      rung2: function () { return "A router from its box answers anyone at its console and has no name: every router here gets the same locks before anything else."; } },
    { id: "line", text: "The leased line is up: a module at each end that suits the fibre, the fibre in, both ports open", causes: line3Causes,
      ok: function () { return "The line has a link."; },
      rung1: function () { return "The Cable runs table; the Physical tab at each end: the module's label and the jacket's print."; },
      rung2: function () { return "A module has to suit the fibre it sends into and the distance it has to cover; copper stops at 100 m."; } },
    { id: "addr", text: "The line's two ends are on the line's own block: HQ the first usable address, the branch the second, each described", causes: addr3Causes,
      ok: function () { return "Both ends are on the block's two usable addresses, the right way round."; },
      rung1: function () { return "show ip interface brief and show interfaces description on each router."; },
      rung2: function () { return "A /30 has four addresses: the network, two usable, the broadcast. Work it out on paper first."; } },
    { id: "lan", text: "The branch router is the branch's gateway: its LAN port cabled to the branch switch, on the records' address, up", causes: lan3Causes,
      ok: function () { return "The branch router's LAN port is up on the branch's gateway address."; },
      rung1: function () { return "The Cable runs table; show ip interface brief on the branch router."; },
      rung2: function () { return "An interface needs its address, no shutdown and a link before anything routes through it."; } },
    { id: "ospf", text: "The edge router and the branch router are OSPF neighbours across the line", causes: ospf3Causes,
      ok: function () { return "The two routers are FULL neighbours across the line."; },
      rung1: function () { return "show ip ospf neighbor and show ip ospf interface brief on each router."; },
      rung2: function () { return "Two routers become neighbours when both run OSPF on the link, in the same area, and say hello across it."; } },
    { id: "routes", text: "Each side learns the other: HQ learns the branch's network, the branch the way out, and the desks hear no OSPF", causes: routes3Causes,
      ok: function () { return "The edge router has the branch's network over the line; the branch router has the way out; its LAN is passive."; },
      rung1: function () { return "show ip route on both routers; show ip protocols on the branch router."; },
      rung2: function () { return "A router advertises only the networks its network statements cover; a passive interface is advertised but says no hello."; } },
    { id: "desks", text: "Both branch PCs have their addresses from the file server, through the branch router", causes: desks3Causes,
      ok: function () { return "Both branch PCs have leases from the file server, with the branch's gateway."; },
      rung1: function () { return "show running-config on the branch router; cat the DHCP server's file; ipconfig /all on a branch PC."; },
      rung2: function () { return "A relay sends a desk's request on, with its own address in it, and the server picks the subnet that address is in; a server reads its file only as it starts."; } },
    { id: "reach", text: "Both branch PCs reach the file server and the internet", causes: reach3Causes,
      ok: function () { return "Both branch PCs reach the file server and the internet."; },
      rung1: function () { return "ping and tracert from a branch PC; show ip nat translations on the edge router."; },
      rung2: function () { return "Private addresses leave for the internet only through a translation, and the router translates only what comes in on an inside interface."; } },
    { id: "works", text: "Everyone at HQ still works: every PC online, both printers and every switch answering", causes: reachCauses,
      ok: function () { return "Every PC is online; both printers and every switch answer."; },
      rung1: function () { return "ping 8.8.8.8 from each PC; the printers and the switches from the service desk."; },
      rung2: function () { return "A new link in OSPF is a change for every router that learns it."; } },
    { id: "saved", text: "The edge router and the branch router are saved", causes: saved3Causes,
      ok: function () { return "Both are saved."; }, rung1: function () { return "show startup-config against show running-config on each."; }, rung2: function () { return "Only what's saved survives a power cut."; } }
  ],
  solve(v) {
    const p = v.plan, B = BR(v), L = B.link, S = p.srv, fs = S.fsrv.ip, out = [], n = v.runs || 0;
    let k = 0; const lay = function (a, b) { k++; out.push({ t: "lay", a: a, b: b }); return n + k; };
    const c = function (l) { out.push({ t: "cmd", dev: "tech", line: l, cli: true }); };
    /* unpack and cable: the router, a single-mode module at each end, the line, the router to the branch switch */
    out.push({ t: "place", dev: "brt", room: "bcomms" });
    out.push({ t: "sfp", dev: "edge", slot: B.hqPort, type: "1000BASE-LX" }, { t: "sfp", dev: "brt", slot: B.brPort, type: "1000BASE-LX" });
    lay({ dev: "edge", port: B.hqPort }, { dev: "brt", port: B.brPort });
    lay({ dev: "brt", port: B.lanPort }, { dev: "bsw2", port: B.swPort });
    /* the branch router from its box, on its console at the branch */
    out.push({ t: "place", dev: "tech", room: "bcomms" }); const con = lay({ dev: "tech", port: "USB-C" }, { dev: "brt", port: "CONSOLE" });
    ["", "enable", "configure terminal", "hostname " + B.host, "enable secret " + p.secret, "line console 0", "password " + p.console, "login", "exit", "ip domain-name " + p.domain, "username " + p.user + " secret " + p.userPw, "crypto key generate rsa modulus 2048", "line vty 0 15", "login local", "transport input ssh", "exit",
      "interface " + B.brPort, "description " + B.brDesc, "ip address " + L.br + " " + L.mask, "no shutdown", "exit",
      "interface " + B.lanPort, "description " + B.lanDesc, "ip address " + B.lan.gw + " " + B.lan.mask, "ip helper-address " + fs, "no shutdown", "exit",
      "router ospf 1", "network " + L.net + " 0.0.0.3 area 0", "network " + B.lan.net + " 0.0.0.255 area 0", "passive-interface " + B.lanPort, "exit", "end", "copy running-config startup-config", ""].forEach(c);
    /* back at HQ: the edge router's end of the line */
    out.push({ t: "pull", cable: "c-console-" + con }, { t: "place", dev: "tech", room: "data" });
    const con2 = lay({ dev: "tech", port: "USB-C" }, { dev: "edge", port: "CONSOLE" });
    ["", p.console, "enable", p.secret, "configure terminal", "interface " + B.hqPort, "description " + B.hqDesc, "ip address " + L.hq + " " + L.mask, "ip nat inside", "no shutdown", "exit", "router ospf 1", "network " + L.net + " 0.0.0.3 area 0", "end", "copy running-config startup-config", "", "show ip ospf neighbor"].forEach(c);
    out.push({ t: "pull", cable: "c-console-" + con2 });
    /* the file server: the branch's subnet, restarted */
    const X = function (l, text) { const a = { t: "cmd", dev: "fsrv", line: l, cli: true }; if (text != null) a.text = text; out.push(a); };
    ["", S.user, S.pw].forEach(function (l) { X(l); });
    X("sudo nano " + DH.CONF); X(S.pw); X("^O", dhcpText3(v)); X("^X"); X("sudo systemctl restart isc-dhcp-server");
    BPCS.forEach(function (id) { out.push({ t: "cmd", dev: id, line: "ipconfig /renew" }); });
    return out;
  },
  answer(v) {
    const p = v.plan, B = BR(v), L = B.link, fs = p.srv.fsrv.ip;
    return ["Place the branch router in the branch's comms cupboard. Put a 1000BASE-LX module (single-mode) in the edge router's " + B.hqPort + " and the branch router's " + B.brPort + ", and lay the fibre between them; lay the branch router's " + B.lanPort + " to the branch switch's port " + B.swPort + ".",
      "Take your laptop to the branch and console into the branch router: hostname " + B.host + ", the campus's enable secret, console password, domain, user and keys, SSH only; interface " + B.brPort + ": description " + B.brDesc + ", ip address " + L.br + " " + L.mask + " (the block's second usable), no shutdown; interface " + B.lanPort + ": description " + B.lanDesc + ", ip address " + B.lan.gw + " " + B.lan.mask + ", ip helper-address " + fs + ", no shutdown; router ospf 1, network " + L.net + " 0.0.0.3 area 0, network " + B.lan.net + " 0.0.0.255 area 0, passive-interface " + B.lanPort + "; save.",
      "Back at HQ, the edge router: interface " + B.hqPort + ": description " + B.hqDesc + ", ip address " + L.hq + " " + L.mask + " (the first usable), ip nat inside, no shutdown; router ospf 1, network " + L.net + " 0.0.0.3 area 0; save. show ip ospf neighbor: the branch router FULL.",
      "On the file server: sudo nano " + DH.CONF + ", a subnet " + B.lan.net + " netmask " + B.lan.mask + " with range ." + (p.excl + 1) + " to .254 and option routers " + B.lan.gw + "; sudo systemctl restart isc-dhcp-server. Then ipconfig /renew on both branch PCs."];
  },
  summary(v) { const B = BR(v); return ["The " + B.name + " branch is on the network over a leased fibre line, " + B.km + " km of single-mode with a long-reach module at each end.", "The line is a routed /30 of its own, worked out by hand, and OSPF runs across it: HQ learns the branch's network, the branch learns the way out.", "The branch's desks get their addresses from the file server at HQ, carried there by the branch router's relay, and reach the internet through the edge router."]; }
};


/* ------------------------------------------------------------ EN-J4, the repair shop next door to the branch: EIGRP, redistribution, route selection */
/* the plan approved 24 November 2026 ("an acquired branch on EIGRP and route selection across static, OSPF and EIGRP"): Rafiki has bought
   the repair shop next door to the branch. Its router runs EIGRP, as its old contractor set it up, and stays that way until their contract
   ends; the branch router joins the two, running both and handing each what the other knows (redistribution, both ways). The shop router
   still holds a static route to the file server's network through the VPN box that went back with its old internet line: distance 1 beats
   what EIGRP learns from outside (external, 170), so the route selection is the student's to read and put right. The shop's internet comes
   through HQ's edge router, which translates only what its list takes in */
const SH = function (v) { return v.plan.shop; };
const SEED4 = { bw: 1000000, delay: 10, rel: 255, load: 1, mtu: 1500 };
const theR4 = function (id) { return id === "edge" ? "the edge router" : id === "brt" ? "the branch router" : "the shop router"; };
const eNbr = function (sim, id, ip) { return (sim.eigrpAll().nbrs[id] || []).some(function (q) { return q.ip === ip; }); };
const srvNet = function (v) { return { net: v.plan.vlans.servers.net, mask: v.plan.mask }; };
const eRoutes = function (sim, id) { return sim.d[id] && !sim.d[id].boxed ? sim.rtLive(id)("eigrp") || [] : []; };
const shopIp = function (sim) { const f = sim.d.spc1.ifaces[0], l = f.lease; return l && l.ip ? l.ip : null; };
/* the cabler's run: both ends on the link's /30, the branch the first usable, the shop the second, each described, both up */
function link4Causes(sim, v) {
  const P = SH(v), L = P.link, lo = ip2n(L.net), run = sim.net.cables.find(function (c) { return c.kind === "cat6" && [c.a.dev, c.b.dev].indexOf("brt") >= 0 && [c.a.dev, c.b.dev].indexOf("srt") >= 0; }) || null;
  const E = [{ id: "brt", port: P.brPort, want: L.br, desc: P.brDesc }, { id: "srt", port: P.shopPort, want: L.shop, desc: P.shopDesc }].map(function (e) { const f = RIF(sim, e.id, e.port); return Object.assign({ ip: f.ip, mask: f.mask, shut: !!f.shutdown, d: String(f.desc || "").toUpperCase() }, e); });
  const at = function (e) { return e ? Cap(theR4(e.id)) + "'s end of the run (" + GI(e.port) + ")" : ""; }, inB = function (ip) { return ip2n(ip) >= lo && ip2n(ip) <= lo + 3; };
  const right = !!run && [[run.a, run.b], [run.b, run.a]].some(function (q) { return q[0].dev === "brt" && q[0].port === P.brPort && q[1].port === P.shopPort; });
  const shut = E.find(function (e) { return e.shut; }), none = E.find(function (e) { return !e.ip; }), mask = !none && E.find(function (e) { return e.mask !== L.mask; }), out = !none && !mask && E.find(function (e) { return !inB(e.ip); });
  const edge = !none && !mask && !out && E.find(function (e) { return ip2n(e.ip) === lo || ip2n(e.ip) === lo + 3; }), same = !none && !mask && !out && !edge && E[0].ip === E[1].ip;
  const swap = !none && !mask && !out && !edge && !same && E.find(function (e) { return e.ip !== e.want; }), desc = E.find(function (e) { return !!e.ip && e.d !== e.desc; });
  const show = function (e) { return e ? "show ip interface brief on " + theR4(e.id) + ": " + GI(e.port) + " " + (e.ip || "unassigned") + "." : ""; };
  return [C("cable", !run, "The cabler's run between the branch router and the shop router isn't plugged in", "It's in at both ends.", "The Cable runs table: nothing between the branch router and the shop router."),
    C("ports", !!run && !right, "The run isn't in the ports the records give it (the branch router's " + P.brPort + " to the shop router's " + P.shopPort + ")", "It's in the records' ports.", "The Cable runs table: the run's two ends."),
    C("shut", !!run && right && !!shut, at(shut) + " is shut", "Both ends are open.", shut ? "show ip interface brief on " + theR4(shut.id) + ": " + GI(shut.port) + " administratively down." : ""),
    C("none", !!none, at(none) + " has no address", "Both ends have addresses.", show(none)),
    C("mask", !!mask, at(mask) + "'s mask isn't the block's size: the records give the run a /30", "Both ends have the block's mask.", mask ? "show running-config on " + theR4(mask.id) + ": interface " + GI(mask.port) + ", ip address " + mask.ip + " " + mask.mask + "." : ""),
    C("out", !!out, at(out) + "'s address isn't in the run's block", "Both ends are in the block.", show(out)),
    C("edge", !!edge, at(edge) + " is on the block's network or broadcast address: neither can be a device's", "Both ends are on usable addresses.", show(edge)),
    C("same", same, "Both ends of the run have the same address", "Each end has its own.", "show ip interface brief on each router: " + E[0].ip + " twice."),
    C("swap", !!swap, "The ends aren't the way round the records say: the branch takes the first usable address, the shop the second", "The branch has the first, the shop the second.", show(swap)),
    C("down", !!run && right && !shut && !none && !(rUp(sim, "brt", P.brPort) && rUp(sim, "srt", P.shopPort)), "The run has no link", "It has a link.", "The Cable runs table: No link."),
    C("desc", !!desc, at(desc) + " isn't described as the records say", "Both ends are described.", desc ? "show interfaces description on " + theR4(desc.id) + ": " + GI(desc.port) + "." : "")];
}
/* the branch router in the shop's EIGRP: the same autonomous system, the run in it at both ends, neither end passive: neighbours; and no hello
   anywhere else from the branch router (the leased line and the branch's desks are OSPF's and nobody's) */
function eigrp4Causes(sim, v) {
  const P = SH(v), L = P.link, B = sim.eigrpBase(), E = sim.d.brt.sw.eigrp, S = sim.d.srt.sw.eigrp;
  const fOf = function (id, port) { const r = B.routers[id]; return r ? r.ifs.find(function (f) { return f.name === GI(port); }) || null : null; };
  const fb = fOf("brt", P.brPort), fs = fOf("srt", P.shopPort), up = rUp(sim, "brt", P.brPort) && rUp(sim, "srt", P.shopPort), nb = eNbr(sim, "brt", L.shop) && eNbr(sim, "srt", L.br);
  const extra = !!B.routers.brt && B.routers.brt.ifs.filter(function (f) { return f.name !== GI(P.brPort) && !f.passive; }).map(function (f) { return f.name; });
  return [C("proc", !E, "The branch router doesn't run EIGRP", "It runs EIGRP.", "show ip protocols on the branch router: no EIGRP."),
    C("as", !!E && !!S && E.as !== S.as, "The branch router runs EIGRP in another autonomous system: two routers only become neighbours inside the same one", "Both run the same autonomous system.", E && S ? "show ip protocols on each router: \"eigrp " + E.as + "\" and \"eigrp " + S.as + "\"." : ""),
    C("down", !!E && !up, "The run between them is down", "The run is up.", "show ip interface brief on each router."),
    C("brnet", !!E && up && !fb, "The branch router's end of the run isn't in EIGRP: none of its network statements covers that interface's address", "It's in EIGRP.", "show ip eigrp interfaces on the branch router: " + GI(P.brPort) + " missing."),
    C("shopnet", !!E && up && !fs, "The shop router's end of the run isn't in EIGRP: its network statement takes in only its own network", "It's in EIGRP.", "show ip eigrp interfaces on the shop router: " + GI(P.shopPort) + " missing; show ip protocols: Routing for Networks."),
    C("passive", !!E && up && !!fb && !!fs && (fb.passive || fs.passive), (fb && fb.passive ? "The branch router's" : "The shop router's") + " end of the run is passive: it advertises the run but never says hello across it", "Neither end is passive.", "show ip protocols on " + (fb && fb.passive ? "the branch router" : "the shop router") + ": Passive Interface(s)."),
    C("nonbr", !!E && up && !!fb && !!fs && !fb.passive && !fs.passive && !nb, "The two routers aren't EIGRP neighbours", "They're neighbours.", "show ip eigrp neighbors on the branch router."),
    C("extra", nb && !!extra && extra.length > 0, "The branch router says EIGRP hello on more than the run to the shop (" + (extra || []).map(function (n) { return n.replace("GigabitEthernet", "Gi"); }).join(", ") + "): a network statement there takes in more than the run's block", "EIGRP runs only on the run to the shop.", "show ip eigrp interfaces on the branch router.")];
}
/* the shop's routing left as its contractor set it up: EIGRP, its own autonomous system, and no OSPF */
function kept4Causes(sim, v) {
  const P = SH(v), w = sim.d.srt.sw;
  return [C("gone", !w.eigrp, "The shop router doesn't run EIGRP any more: its routing is its contractor's until the contract ends", "It runs its EIGRP.", "show ip protocols on the shop router."),
    C("as", !!w.eigrp && w.eigrp.as !== P.as, "The shop router's EIGRP isn't in its own autonomous system any more (the contractor's handover sheet gives it)", "It's in its own.", "show ip protocols on the shop router: \"eigrp " + (w.eigrp ? w.eigrp.as : "") + "\"."),
    C("ospf", !!w.ospf, "The shop router runs OSPF: the join is made at the branch router, and the shop's own routing stays EIGRP", "It runs only EIGRP.", "show ip protocols on the shop router: an OSPF process.")];
}
/* HQ learns the shop's network: the branch router redistributes what EIGRP knows into OSPF, with subnets */
function hq4Causes(sim, v) {
  const P = SH(v), w = sim.d.brt.sw, X = w.ospf && w.ospf.redist && w.ospf.redist.eigrp, E = w.eigrp;
  const brKnows = eRoutes(sim, "brt").some(function (r) { return r.net === P.lan.net; }), er = RT.lookup(sim.rtView("edge"), P.lan.gw, sim.rtLive("edge"));
  const learned = !!er && /^O/.test(er.code) && er.net === P.lan.net;
  return [C("nobr", !brKnows, "The branch router hasn't learned the shop's network: there's nothing for it to pass on yet", "It has learned it.", "show ip route on the branch router: no " + P.lan.net + "."),
    C("none", brKnows && !X, "The branch router doesn't pass what EIGRP learned into OSPF: OSPF carries only what its own statements cover, or what's redistributed into it", "It redistributes EIGRP into OSPF.", "show ip protocols on the branch router: OSPF redistributes nothing."),
    C("as", brKnows && !!X && !!E && X.as !== E.as, "The branch router redistributes another autonomous system's EIGRP into OSPF, not the one it runs", "It redistributes the one it runs.", "show ip protocols on the branch router: what OSPF redistributes, and the EIGRP it runs."),
    C("subnets", brKnows && !!X && !!E && X.as === E.as && !X.subnets, "OSPF takes in only networks the size of their whole class without subnets on the redistribute line: the shop's /24 is a slice of a class B", "It redistributes with subnets.", "show ip route on the edge router: no " + P.lan.net + "; show ip protocols on the branch router."),
    C("learn", brKnows && !!X && !!E && X.as === E.as && !!X.subnets && !learned, "The edge router hasn't learned the shop's network", "It has.", "show ip route on the edge router: no " + P.lan.net + ".")];
}
/* the shop learns HQ: the branch router redistributes OSPF's routes into EIGRP, with a seed metric */
function shop4Causes(sim, v) {
  const p = v.plan, w = sim.d.brt.sw, E = w.eigrp, X = E && E.redist && E.redist.ospf, nb = eNbr(sim, "srt", p.shop.link.br);
  const R = eRoutes(sim, "srt"), sn = srvNet(v), def = R.some(function (r) { return r.net === "0.0.0.0"; }), srv = R.some(function (r) { return r.net === sn.net && r.mask === sn.mask; });
  return [C("nonbr", !nb, "The shop router has no EIGRP neighbour at the branch: nothing reaches it from there yet", "It has its neighbour.", "show ip eigrp neighbors on the shop router."),
    C("none", nb && !X, "The branch router doesn't pass what OSPF knows into EIGRP: the shop hears only the branch router's own EIGRP networks", "It redistributes OSPF into EIGRP.", "show ip protocols on the branch router: EIGRP redistributes nothing."),
    C("pid", nb && !!X && !!w.ospf && X.pid !== w.ospf.pid, "The branch router redistributes an OSPF process it doesn't run", "It redistributes the one it runs.", "show ip protocols on the branch router: \"ospf " + (w.ospf ? w.ospf.pid : "") + "\", and what EIGRP redistributes."),
    C("metric", nb && !!X && !!w.ospf && X.pid === w.ospf.pid && !X.metric && !E.defMetric, "What EIGRP takes from OSPF has no seed metric (on the redistribute line, or default-metric): EIGRP counts it unreachable and passes none of it on", "It has a seed metric.", "show ip eigrp topology on the branch router: nothing Redistributed."),
    C("learn", nb && !!X && !!w.ospf && X.pid === w.ospf.pid && !!(X.metric || E.defMetric) && !(def && srv), "The shop router hasn't learned " + (!def ? "the way out" : "the file server's network") + " from the branch", "It has HQ's networks and the way out.", "show ip eigrp topology on the shop router.")];
}
/* route selection: the shop router reaches the file server's network by what EIGRP learned, not the old VPN box's static route */
function select4Causes(sim, v) {
  const P = SH(v), sn = srvNet(v), fs = v.plan.srv.fsrv.ip, R = sim.rtView("srt"), rt = RT.lookup(R, fs, sim.rtLive("srt"));
  const old = (sim.d.srt.sw.routes || []).find(function (s) { return s.net === sn.net && s.mask === sn.mask && s.nh === P.lan.vpn; }) || null, ad = old ? (old.ad != null ? old.ad : 1) : null;
  const learned = eRoutes(sim, "srt").some(function (r) { return r.net === sn.net && r.mask === sn.mask; });
  return [C("stale", !!rt && /^S/.test(rt.code) && rt.nh === P.lan.vpn && ad === 1, "The shop router still sends the file server's network to the old VPN box: its static route (distance 1) beats what EIGRP learned from outside (external, 170)", "It uses EIGRP's route.", "show ip route " + fs + " on the shop router: a static route via " + P.lan.vpn + "."),
    C("low", !!rt && /^S/.test(rt.code) && rt.nh === P.lan.vpn && ad > 1, "The old route's distance is raised, but not above EIGRP's external 170: it still wins", "It uses EIGRP's route.", "show ip route " + fs + " on the shop router: [" + ad + "/0] via " + P.lan.vpn + "."),
    C("own", !!rt && /^S/.test(rt.code) && rt.nh !== P.lan.vpn, "The shop router reaches the file server by a static route of your own, not what EIGRP learned: it won't follow the network when it changes", "It uses EIGRP's route.", "show ip route " + fs + " on the shop router: a static route."),
    C("nolearn", !learned, "The shop router has no EIGRP route to the file server's network to use yet", "It has learned one.", "show ip route on the shop router: no D EX " + sn.net + "."),
    C("other", learned && !(rt && /^D/.test(rt.code)), "The shop router isn't using EIGRP's route to the file server's network", "It uses it.", "show ip route " + fs + " on the shop router.")];
}
/* the shop's counter PC reaches the file server: out through the branch, and back */
function fs4Causes(sim, v) {
  const P = SH(v), fs = v.plan.srv.fsrv.ip, ip = shopIp(sim), r = ip ? sim.route("spc1", fs) : null, ok = !!r && !r.fail && !!(r.local || r.routed);
  const rt = RT.lookup(sim.rtView("srt"), fs, sim.rtLive("srt")), toBr = !!rt && rt.iface === GI(P.shopPort);
  const er = ip && RT.lookup(sim.rtView("edge"), ip, sim.rtLive("edge")), back = !!er && er.iface !== sim.rtWan("edge").iface;
  return [C("noaddr", !ip, "The shop's counter PC has no address", "It has its address.", "ipconfig on the shop's counter PC."),
    C("way", !!ip && !ok && !toBr, "The shop router doesn't send the file server's traffic towards the branch", "It sends it through the branch.", "tracert " + fs + " from the shop's counter PC; show ip route " + fs + " on the shop router."),
    C("back", !!ip && !ok && toBr && !back, "HQ has no way back to the shop: the replies leave by the default route, to the internet", "HQ has a route back.", "show ip route on the edge router: no " + P.lan.net + "."),
    C("off", !!ip && !ok && toBr && back, "The shop's counter PC gets no answer from the file server", "It reaches the file server.", "tracert " + fs + " from the shop's counter PC.")];
}
/* the shop's counter PC reaches the internet through HQ: a way out at the shop, a way back at HQ, a translation at the edge */
function net4Causes(sim, v) {
  const P = SH(v), b = v.plan.vlans.svc.net.split(".")[1], ip = shopIp(sim), r = ip ? sim.route("spc1", "8.8.8.8") : null, ok = !!r && !!r.internet;
  const out = RT.lookup(sim.rtView("srt"), "8.8.8.8", sim.rtLive("srt")), er = ip && RT.lookup(sim.rtView("edge"), ip, sim.rtLive("edge")), back = !!er && er.iface !== sim.rtWan("edge").iface;
  return [C("noaddr", !ip, "The shop's counter PC has no address", "It has its address.", "ipconfig on the shop's counter PC."),
    C("noway", !!ip && !ok && !out, "The shop router has no way out: its old provider's line is gone, and nothing has given it another default route", "It has a way out through the branch.", "show ip route on the shop router: Gateway of last resort is not set."),
    C("back", !!ip && !ok && !!out && !back, "HQ has no way back to the shop: the edge router would send the replies out to the internet", "HQ has a route back.", "show ip route on the edge router: no " + P.lan.net + "."),
    C("nat", !!ip && !ok && !!out && back && !!r && r.fail === "no-nat", "The edge router doesn't translate the shop's addresses: its list takes in only 10." + b + ".0.0/16", "It translates them.", "show access-lists on the edge router; show ip nat translations after a ping from the shop: nothing from " + P.lan.net.replace(/\.0$/, ".x") + "."),
    C("off", !!ip && !ok && !!out && back && !(r && r.fail === "no-nat"), "The shop's counter PC can't reach the internet", "It reaches the internet.", "tracert 8.8.8.8 from the shop's counter PC.")];
}
/* everyone at HQ and the branch still works */
function works4Causes(sim, v) {
  const fs = v.plan.srv.fsrv.ip, off = BPCS.find(function (id) { const r = sim.route(id, fs), n = sim.route(id, "8.8.8.8"); return r.fail || !(r.local || r.routed) || !n.internet; });
  return reachCauses(sim, v).concat([C("branch", !!off, "The " + (off ? bpcSay(sim, off) : "") + " has lost the file server or the internet", "Both branch PCs still work.", off ? "ping " + fs + " and 8.8.8.8 from the " + bpcSay(sim, off) + "." : "")]);
}
function saved4Causes(sim) { return ["edge", "brt", "srt"].map(function (id) { return C("unsaved-" + id, unsaved(sim.d[id].sw), Cap(theR4(id)) + " hasn't been saved: a power cut takes the changes away", "All three routers are saved.", "show startup-config on " + theR4(id) + ": it's not what's running."); }); }
const EJ4 = {
  id: "EN-J4", level: "enterprise", title: "The repair shop next door to the branch: its EIGRP joined to our OSPF at the branch router, and which route wins",
  already: ["kept", "works", "saved"],
  start(seed) {
    const b = EJ3.start(seed), sim = b.sim;
    for (const a of EJ3.solve(b.v)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    shopKit(sim.net); ["srt", "ssw", "spc1"].forEach(function (id) { sim.arp[id] = sim.arp[id] || {}; });
    sim.dhcp("spc1", "boot");   /* the counter PC has its address from the shop router, as every morning */
    sim.cli = {};
    return { sim: sim, v: Object.assign({}, b.v, { runs: sim.net.extra.runs || 0 }) };
  },
  brief(v) { const P = SH(v), B = BR(v); return { quote: "We've bought " + P.name + ", the shop next door to the " + B.name + " branch, and their counter needs our file server for the job sheets. Their old contractor runs their router until the contract ends next year, so don't rebuild it: join it to ours at the branch. Their internet line went last week, so they're offline until they come through us. The cabler ran a cable through the wall on Friday.", from: "Rafiki, owner" }; },
  mason: "Two routing protocols meet at one router: check each direction on its own, what OSPF hears from EIGRP and what EIGRP hears from OSPF. Then read the shop router's table: when two sources know the same network, the one it trusts more wins, whatever the path is like.",
  limits: function (v) {
    const p = v.plan, P = SH(v), B = BR(v), b = p.vlans.svc.net.split(".")[1];
    return ["The shop: " + P.name + ", next door to the " + B.name + " branch. Its router (BR-4200) is on the shelf in the shop's back room, set up by the shop's old contractor. Their handover sheet: hostname " + P.host + ", enable secret " + P.secret + ", console password " + P.console + ", SSH user " + P.user + " with password " + P.userPw + "; routing: EIGRP, autonomous system " + P.as + ". The counter PC gets its address from the shop router.",
      "The shop's routing stays the contractor's EIGRP until their contract ends: don't put the shop router into OSPF. Join the two at the branch router, which runs both and hands each what the other knows.",
      "The cabler's run through the wall: the branch router's " + P.brPort + " to the shop router's " + P.shopPort + ", " + P.run + " m, plugged in at both ends, both ports shut. The run is the block " + P.link.net + "/30: the branch takes the first usable address, the shop the second. Described " + P.brDesc + " at the branch, " + P.shopDesc + " at the shop.",
      "What EIGRP takes from OSPF, at the network team's seed metric for a gigabit link: bandwidth " + SEED4.bw + " kb/s, delay " + SEED4.delay + " (tens of microseconds), reliability " + SEED4.rel + ", load " + SEED4.load + ", MTU " + SEED4.mtu + ". What OSPF takes from EIGRP, as external type 2 at OSPF's default metric.",
      "The shop's old internet line was cancelled last week and the provider took its modem back; the VPN box it used to reach our file server went back with it. The shop's internet now comes through HQ's edge router, which translates what its list 1 takes in (10." + b + ".0.0/16 today).",
      "The branch router and the edge router are locked as every router here (enable secret " + p.secret + ", console password " + p.console + "). Your laptop's console cable is 1.8 m: take your laptop to the router you're working on.",
      "All three routers saved."];
  },
  reqs: [
    { id: "link", text: "The run between the branch router and the shop router is up: both ends on the run's own block, the branch the first usable address, the shop the second, each described", causes: link4Causes,
      ok: function () { return "Both ends of the run are up on the block's two usable addresses, the right way round."; },
      rung1: function () { return "The Cable runs table; show ip interface brief and show interfaces description on each router."; },
      rung2: function () { return "A /30 has four addresses: the network, two usable, the broadcast. An interface needs its address and no shutdown before anything crosses it."; } },
    { id: "eigrp", text: "The branch router and the shop router are EIGRP neighbours across the run, and the branch router says EIGRP hello nowhere else", causes: eigrp4Causes,
      ok: function () { return "The two routers are EIGRP neighbours across the run, and EIGRP runs nowhere else on the branch router."; },
      rung1: function () { return "show ip protocols, show ip eigrp interfaces and show ip eigrp neighbors on each router."; },
      rung2: function () { return "Two routers become EIGRP neighbours when both run the same autonomous system on the link and say hello across it; a network statement takes in every interface its wildcard matches."; } },
    { id: "kept", text: "The shop router still runs only its contractor's EIGRP, in its own autonomous system", causes: kept4Causes,
      ok: function () { return "The shop router runs its own EIGRP and nothing else."; },
      rung1: function () { return "show ip protocols on the shop router; the contractor's handover sheet."; },
      rung2: function () { return "Where two organisations' routing meets, one router at the edge between them runs both and translates; neither side's routers change protocol."; } },
    { id: "hq", text: "HQ learns the shop's network: it reaches the edge router through OSPF", causes: hq4Causes,
      ok: function () { return "The edge router has the shop's network, learned through OSPF from the branch router."; },
      rung1: function () { return "show ip route on the branch router and the edge router; show ip protocols on the branch router."; },
      rung2: function () { return "A routing protocol carries only what its own statements cover and what's redistributed into it; OSPF, given no word otherwise, takes in only networks the size of their whole class."; } },
    { id: "shop", text: "The shop learns HQ: the shop router has the way out and HQ's networks through EIGRP", causes: shop4Causes,
      ok: function () { return "The shop router has the way out and HQ's networks, learned through EIGRP from the branch router."; },
      rung1: function () { return "show ip eigrp topology on the branch router and the shop router; show ip protocols on the branch router."; },
      rung2: function () { return "EIGRP works its metric out of bandwidth and delay; a route redistributed from another protocol has neither, so it needs a seed metric, or it counts as unreachable."; } },
    { id: "select", text: "The shop router reaches the file server's network by what EIGRP learned, not by the old VPN box's route", causes: select4Causes,
      ok: function () { return "The shop router uses EIGRP's route to the file server's network."; },
      rung1: function () { return "show ip route on the shop router, for the file server's address; show running-config | include ip route."; },
      rung2: function () { return "When two sources know the same network, the router keeps the one with the lower administrative distance (connected 0, static 1, EIGRP 90, OSPF 110, EIGRP external 170), whatever its metric. A static route can be given a distance of its own."; } },
    { id: "fs", text: "The shop's counter PC reaches the file server", causes: fs4Causes,
      ok: function () { return "The shop's counter PC reaches the file server."; },
      rung1: function () { return "ping and tracert from the shop's counter PC; show ip route on each router along the way."; },
      rung2: function () { return "A conversation needs a route each way: the shop to HQ, and HQ back to the shop."; } },
    { id: "net", text: "The shop's counter PC reaches the internet, through HQ's edge router", causes: net4Causes,
      ok: function () { return "The shop's counter PC reaches the internet through the edge router."; },
      rung1: function () { return "tracert 8.8.8.8 from the shop's counter PC; show ip nat translations and show access-lists on the edge router."; },
      rung2: function () { return "Private addresses leave for the internet only through a translation, and the router translates only what its list takes in."; } },
    { id: "works", text: "Everyone at HQ and the branch still works", causes: works4Causes,
      ok: function () { return "Every PC at HQ and the branch is online; both printers and every switch answer."; },
      rung1: function () { return "ping 8.8.8.8 from each PC; the printers and the switches from the service desk."; },
      rung2: function () { return "Redistribution is a change every router in both protocols hears about."; } },
    { id: "saved", text: "The edge router, the branch router and the shop router are saved", causes: saved4Causes,
      ok: function () { return "All three are saved."; }, rung1: function () { return "show startup-config against show running-config on each."; }, rung2: function () { return "Only what's saved survives a power cut."; } }
  ],
  solve(v) {
    const p = v.plan, P = SH(v), L = P.link, sn = srvNet(v), out = [], n = v.runs || 0, M = SEED4;
    let k = 0; const lay = function (a, b) { k++; out.push({ t: "lay", a: a, b: b }); return n + k; };
    const c = function (l) { out.push({ t: "cmd", dev: "tech", line: l, cli: true }); };
    /* the branch router: its end of the run, EIGRP on the run alone, redistribution both ways */
    out.push({ t: "place", dev: "tech", room: "bcomms" }); const con = lay({ dev: "tech", port: "USB-C" }, { dev: "brt", port: "CONSOLE" });
    ["", p.console, "enable", p.secret, "configure terminal", "interface " + P.brPort, "description " + P.brDesc, "ip address " + L.br + " " + L.mask, "no shutdown", "exit",
      "router eigrp " + P.as, "network " + L.net + " 0.0.0.3", "redistribute ospf 1 metric " + [M.bw, M.delay, M.rel, M.load, M.mtu].join(" "), "exit",
      "router ospf 1", "redistribute eigrp " + P.as + " subnets", "end", "copy running-config startup-config", ""].forEach(c);
    /* next door: the shop router's end, the run into its EIGRP, the old VPN box's route gone */
    out.push({ t: "pull", cable: "c-console-" + con }, { t: "place", dev: "tech", room: "scomms" });
    const con2 = lay({ dev: "tech", port: "USB-C" }, { dev: "srt", port: "CONSOLE" });
    ["", P.console, "enable", P.secret, "configure terminal", "interface " + P.shopPort, "description " + P.shopDesc, "ip address " + L.shop + " " + L.mask, "no shutdown", "exit",
      "router eigrp " + P.as, "network " + L.net + " 0.0.0.3", "exit", "no ip route " + sn.net + " " + sn.mask + " " + P.lan.vpn, "end", "copy running-config startup-config", "", "show ip route"].forEach(c);
    /* back at HQ: the edge router translates the shop's network too */
    out.push({ t: "pull", cable: "c-console-" + con2 }, { t: "place", dev: "tech", room: "data" });
    const con3 = lay({ dev: "tech", port: "USB-C" }, { dev: "edge", port: "CONSOLE" });
    ["", p.console, "enable", p.secret, "configure terminal", "access-list 1 permit " + P.lan.net + " 0.0.0.255", "end", "copy running-config startup-config", ""].forEach(c);
    out.push({ t: "pull", cable: "c-console-" + con3 });
    return out;
  },
  answer(v) {
    const p = v.plan, P = SH(v), L = P.link, sn = srvNet(v), M = SEED4;
    return ["Take your laptop to the branch and console into the branch router: interface " + P.brPort + ": description " + P.brDesc + ", ip address " + L.br + " " + L.mask + " (the block's first usable), no shutdown; router eigrp " + P.as + ", network " + L.net + " 0.0.0.3, redistribute ospf 1 metric " + [M.bw, M.delay, M.rel, M.load, M.mtu].join(" ") + "; router ospf 1, redistribute eigrp " + P.as + " subnets; save.",
      "Next door, console into the shop router (the handover sheet's passwords): interface " + P.shopPort + ": description " + P.shopDesc + ", ip address " + L.shop + " " + L.mask + ", no shutdown; router eigrp " + P.as + ", network " + L.net + " 0.0.0.3; no ip route " + sn.net + " " + sn.mask + " " + P.lan.vpn + " (or give it a distance above 170: ip route " + sn.net + " " + sn.mask + " " + P.lan.vpn + " 250); save.",
      "Back at HQ, the edge router: access-list 1 permit " + P.lan.net + " 0.0.0.255; save. Then ping the file server and 8.8.8.8 from the shop's counter PC."];
  },
  summary(v) { const P = SH(v); return [P.name + " is on our network without its routing being touched: its router still runs its contractor's EIGRP, and the branch router runs both protocols and hands each what the other knows.", "Into OSPF with subnets, or the shop's /24 would never have left the branch router; into EIGRP with a seed metric, or none of HQ's networks would have reached the shop.", "The shop router had two ways to the file server's network: the old VPN box's static route at distance 1, and EIGRP's at 170. The lower distance wins whatever the path, so the old route had to go (or float above 170).", "The shop's internet comes through the edge router now, which translates the shop's network too."]; }
};


/* ------------------------------------------------------------ EN-J5, a second provider and BGP at the edge */
/* the plan approved 24 November 2026 ("a second provider and BGP at the edge"): provider A's line upgraded to a fixed /30 and BGP, provider B's
   fibre on the edge router's Gi0/4, Rafiki's own /29 announced to both from its own private AS, A preferred while it's up (weight: without
   it the two defaults tie, and the tie goes to B on its lower router ID), the desks translated to the block so either provider carries the
   replies, the internet through B with A's line down */
const BG = function (v) { return v.plan.bgp; };
const gIf = function (sim, port) { return sim.d.edge.sw.ifs[GI(port)]; };
const sess = function (sim) { const r = sim.bgpOf("edge"); return r ? r.sessions : []; };
const copy5 = function (sim) { return new Sim(JSON.parse(JSON.stringify(sim.net))); };
const NET_PCS = ["sd1", "bpc1", "spc1"], pcName = function (sim, id) { return sim.d[id].label.replace(/^[A-Z](?=[a-z])/, function (m) { return m.toLowerCase(); }); };
/* provider B's fibre ONT cabled to the edge router's Gi0/4, with a link */
function ont5Causes(sim, v) {
  const G = BG(v), c = sim.net.cables.find(function (k) { return [k.a.dev, k.b.dev].indexOf("ont2") >= 0; }) || null, at = c ? (c.a.dev === "ont2" ? c.b : c.a) : null;
  const right = !!at && at.dev === "edge" && at.port === G.B.port, f = gIf(sim, G.B.port);
  return [C("cable", !c, "Provider B's fibre ONT isn't cabled to anything", "It's cabled to the edge router.", "The Cable runs table: nothing from provider B's fibre ONT."),
    C("port", !!c && !right, "Provider B's fibre ONT isn't cabled to the edge router's " + G.B.port + ", as the provider's letter has it", "It's on the edge router's " + G.B.port + ".", "The Cable runs table: the terminal's run ends at " + (at ? at.dev + " " + at.port : "") + "."),
    C("shut", right && !!f.shutdown, "The edge router's " + GI(G.B.port) + " is shut", "It's open.", "show ip interface brief on the edge router: " + GI(G.B.port) + " administratively down."),
    C("down", right && !f.shutdown && !rUp(sim, "edge", G.B.port), "The edge router's " + GI(G.B.port) + " has no link", "It has a link.", "show ip interface brief on the edge router: " + GI(G.B.port) + " down.")];
}
/* both provider links on their fixed /30s as the letters give them, each NAT outside and described */
function links5Causes(sim, v) {
  const G = BG(v), a = gIf(sim, G.A.port), b = gIf(sim, G.B.port);
  return [C("dhcp", !!a.dhcp, "The edge router's " + GI(G.A.port) + " still takes its address from provider A by DHCP: the business line has a fixed address", "It's on provider A's fixed address.", "show ip interface brief on the edge router: " + GI(G.A.port) + ", method DHCP."),
    C("aaddr", !a.dhcp && (a.ip !== G.A.ours || a.mask !== G.A.mask), "The edge router's " + GI(G.A.port) + " isn't on the address provider A's letter gives it (its end of the /30)", "It's on provider A's address.", "show ip interface brief on the edge router: " + GI(G.A.port) + " " + (a.ip || "unassigned") + "."),
    C("baddr", b.ip !== G.B.ours || b.mask !== G.B.mask, "The edge router's " + GI(G.B.port) + " isn't on the address provider B's letter gives it (its end of the /30)", "It's on provider B's address.", "show ip interface brief on the edge router: " + GI(G.B.port) + " " + (b.ip || "unassigned") + "."),
    C("bnat", b.ip === G.B.ours && b.nat !== "outside", "The edge router's " + GI(G.B.port) + " isn't a NAT outside interface: nothing leaving by provider B is translated", "Both provider links are NAT outside.", "show running-config on the edge router: interface " + GI(G.B.port) + " has no ip nat outside."),
    C("desc", b.ip === G.B.ours && String(b.desc || "").toUpperCase() !== G.bDesc, "The edge router's " + GI(G.B.port) + " isn't described as the records say", "It's described.", "show interfaces description on the edge router: " + GI(G.B.port) + ".")];
}
/* both BGP sessions Established */
function sess5Causes(sim, v) {
  const G = BG(v), w = sim.d.edge.sw.bgp, S = sess(sim), of = function (P) { return S.find(function (q) { return q.ip === P.peer; }) || null; };
  const A = of(G.A), B = of(G.B), bad = [A, B].find(function (q) { return q && q.state !== "Established"; }) || null, nm = function (q) { return q ? (q.ip === G.A.peer ? "provider A" : "provider B") : ""; };
  const missing = !w ? null : !A ? G.A : !B ? G.B : null;
  return [C("proc", !w, "The edge router doesn't run BGP", "It runs BGP.", "show ip bgp summary on the edge router: % BGP not active."),
    C("ownas", !!w && w.as !== G.as, "The edge router runs BGP in another autonomous system than Rafiki's: each provider refuses a peer it wasn't set up for", "It runs Rafiki's AS.", "show ip bgp summary on the edge router: local AS number " + (w ? w.as : "") + "."),
    C("nonbr", !!w && w.as === G.as && !!missing, "The edge router has no neighbour statement for " + (missing === G.A ? "provider A" : "provider B") + "'s end of its link", "Both providers are neighbours.", "show ip bgp summary on the edge router: the neighbours listed."),
    C("as", !!bad && bad.why === "wrong-as", "The neighbour statement for " + nm(bad) + " gives it the wrong AS: its OPEN carries its real one, and the router refuses it", "Each neighbour has its provider's AS.", bad ? "show ip bgp neighbors " + bad.ip + " on the edge router: peer in wrong AS." : ""),
    C("shut", !!bad && bad.why === "shut", "The session with " + nm(bad) + " is shut down", "Neither session is shut.", bad ? "show ip bgp summary on the edge router: " + bad.ip + " Idle (Admin)." : ""),
    C("active", !!bad && ["down", "provider", "their-config", "no-reply"].indexOf(bad.why) >= 0, "Nothing answers the edge router's BGP at " + nm(bad) + "'s end: the link isn't up on the address the provider expects", "Both sessions are up.", bad ? "show ip bgp summary on the edge router: " + bad.ip + " Active." : "")];
}
/* Rafiki's block announced to both providers */
function ann5Causes(sim, v) {
  const G = BG(v), K = G.block, w = sim.d.edge.sw.bgp, r = sim.bgpOf("edge"), has = function (id) { return !!r && (r.announced[id] || []).some(function (q) { return q.net === K.net && q.mask === K.mask; }); };
  const st = w && w.nets.find(function (q) { return q.net === K.net; }), exact = st && st.mask === K.mask, rib = (sim.d.edge.sw.routes || []).some(function (s) { return s.net === K.net && s.mask === K.mask; });
  const up = sess(sim).filter(function (q) { return q.state === "Established"; }).length === 2;
  return [C("none", !st, "Rafiki's block isn't in a network statement: BGP announces only what it's told to", "It's in a network statement.", "show ip bgp on the edge router: no " + K.net + "."),
    C("mask", !!st && !exact, "The network statement's mask isn't the block's (without a mask BGP takes the whole classful network)", "The statement has the block's mask.", "show running-config | section bgp on the edge router: network " + K.net + (st ? " mask " + st.mask : "") + "."),
    C("norib", !!exact && !rib, "The network statement has no exact route in the edge router's table to match: BGP announces a network only when that very route is there", "The block's route is in the table.", "show ip route " + K.net + " on the edge router: no route of exactly that size."),
    C("one", !!exact && rib && (!has("isp") || !has("isp2")), "The block is announced to " + (has("isp") ? "provider A" : has("isp2") ? "provider B" : "neither provider") + " only: " + (up ? "" : "a session is down"), "It's announced to both.", "show ip bgp neighbors <each provider> advertised-routes on the edge router.")];
}
/* the way out by provider A while it's up */
function prim5Causes(sim, v) {
  const G = BG(v), r = sim.bgpOf("edge"), d = r && r.table.find(function (e) { return e.net === "0.0.0.0"; }), best = d && d.paths.find(function (q) { return q.best; });
  const wA = ((sim.d.edge.sw.bgp || {}).nbrs || []).find(function (n) { return n.ip === G.A.peer; }), wB = ((sim.d.edge.sw.bgp || {}).nbrs || []).find(function (n) { return n.ip === G.B.peer; });
  const two = !!d && d.paths.length === 2;
  return [C("onedef", !two, "The edge router doesn't have a default route from both providers yet: there's nothing to choose between", "It has both providers' defaults.", "show ip bgp on the edge router: 0.0.0.0."),
    C("tie", two && best.nh === G.B.peer && !(wB && wB.weight), "Both defaults are equal on everything BGP compares first, so the tie goes to the provider with the lower router ID: provider B", "Provider A's default is the best path.", "show ip bgp on the edge router: *> 0.0.0.0 via " + G.B.peer + "."),
    C("wrong", two && best.nh === G.B.peer && !!(wB && wB.weight), "Provider B's path is weighted above provider A's", "Provider A's default is the best path.", "show running-config | section bgp on the edge router: the weights.")];
}
/* the desks translated to Rafiki's block, so either provider carries the replies */
function nat5Causes(sim, v) {
  const G = BG(v), K = G.block, R = sim.d.edge.sw, P = (R.natPools || {}), rule = R.nat.find(function (x) { return x.list === "1"; }) || null, pool = rule && rule.pool ? P[rule.pool] : null;
  const inB = function (ip) { return ip && ip2n(ip) >= ip2n(K.first) && ip2n(ip) <= ip2n(K.last); };
  return [C("iface", !!rule && !rule.pool, "The desks are still translated to the edge router's " + (rule && rule.iface ? rule.iface.replace("GigabitEthernet", "Gi") : "") + " address: provider B could never carry a reply to provider A's address", "They're translated to Rafiki's block.", "show running-config | include nat on the edge router: ip nat inside source list 1 interface ..."),
    C("nopool", !!rule && !!rule.pool && !pool, "The translation names a pool that isn't there", "The pool is there.", "show running-config | include nat pool on the edge router."),
    C("block", !!pool && (!inB(pool.start) || !inB(pool.end) || pool.mask !== K.mask), "The pool isn't Rafiki's block (its usable addresses, with the block's mask)", "The pool is the block.", "show running-config | include nat pool on the edge router: " + (pool ? pool.start + " " + pool.end + " netmask " + pool.mask : "") + "."),
    C("over", !!pool && inB(pool.start) && inB(pool.end) && pool.mask === K.mask && !rule.overload, "The pool translation has no overload: six addresses for every desk at once", "It overloads the pool.", "show running-config | include nat inside on the edge router."),
    C("norule", !rule, "Nothing translates list 1's addresses at all", "List 1 is translated.", "show running-config | include nat on the edge router.")];
}
/* everyone through provider B with provider A's line down, tried on a copy of the network */
function fail5Causes(sim, v) {
  const s2 = copy5(sim); s2.net.isp.outage = true;
  const off = NET_PCS.find(function (id) { const r = s2.route(id, "8.8.8.8"); return !r.internet; }) || null, r = off ? s2.route(off, "8.8.8.8") : null;
  const why = !r ? null : r.fail === "no-nat" ? "nat" : r.why === "not announced" ? "ann" : r.fail === "net-unreachable" && r.why === "no-route" ? "noroute" : "other";
  return [C("noroute", why === "noroute", "With provider A's line down, the " + (off ? pcName(sim, off) : "") + "'s traffic has no way out: nothing from provider B in the edge router's table", "Everyone gets out through provider B.", "show ip route on the edge router (try it with provider A's line pulled)."),
    C("nat", why === "nat", "With provider A's line down, the " + (off ? pcName(sim, off) : "") + "'s traffic leaves by provider B untranslated: nothing translates what goes out of " + GI(BG(v).B.port), "Everyone gets out through provider B.", "show ip nat translations on the edge router, with provider A's line pulled."),
    C("ann", why === "ann", "With provider A's line down, the replies never come back: provider B was never told Rafiki's block is reachable through it", "Everyone gets out through provider B.", "show ip bgp neighbors " + BG(v).B.peer + " advertised-routes on the edge router."),
    C("other", why === "other", "With provider A's line down, the " + (off ? pcName(sim, off) : "") + " can't reach the internet", "Everyone gets out through provider B.", "tracert 8.8.8.8 from the " + (off ? pcName(sim, off) : "") + ", with provider A's line pulled.")];
}
/* everyone at HQ, the branch and the shop still works, and the campus still has its way out from OSPF */
function works5Causes(sim, v) {
  const off = NET_PCS.find(function (id) { return !sim.route(id, "8.8.8.8").internet; }) || null;
  return reachCauses(sim, v).concat([C("site", !!off, "The " + (off ? pcName(sim, off) : "") + " can't reach the internet", "HQ, the branch and the shop all reach the internet.", off ? "ping 8.8.8.8 from the " + pcName(sim, off) + "." : "")]);
}
function saved5Causes(sim) { return [C("unsaved", unsaved(sim.d.edge.sw), "The edge router hasn't been saved: a power cut takes the changes away", "It's saved.", "show startup-config on the edge router: it's not what's running.")]; }
const EJ5 = {
  id: "EN-J5", level: "enterprise", title: "A second provider: both lines on BGP at the edge, Rafiki's own block announced to both, provider A first",
  already: ["works", "saved"],
  start(seed) {
    const b = EJ4.start(seed), sim = b.sim;
    for (const a of EJ4.solve(b.v)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    bgpKit(sim.net); sim.arp.ont2 = {}; sim.cli = {};
    return { sim: sim, v: Object.assign({}, b.v, { runs: sim.net.extra.runs || 0 }) };
  },
  brief(v) { const G = BG(v); return { quote: "Last month's outage cost us a day. " + G.A.name + " have upgraded our line to their business service, and " + G.B.name + " ran fibre into the data room on Friday. I want both working, so one can go down and nobody notices. " + G.B.name + " charge by the gigabyte, so keep the traffic on " + G.A.name + " while it's up.", from: "Rafiki, owner" }; },
  mason: "Bring each provider up on its own first: the link, then the session. Then tell them both what's yours, and make sure what's yours is in your own table. Then choose: when two providers offer the same way out, decide which wins before the tie-break decides for you.",
  limits: function (v) {
    const p = v.plan, G = BG(v), K = G.block;
    return [G.A.name + " (provider A), its business line's letter: your end of the link " + G.A.ours + ", ours " + G.A.peer + ", mask " + G.A.mask + ", on the line the modem already brings in (the edge router's " + G.A.port + "); BGP: our AS " + G.A.as + ", yours " + G.as + ". Your block: " + K.net + "/29, ours to give you, announced by you to both providers.",
      G.B.name + " (provider B), its letter: the fibre ONT (the optical network terminal) is on the data room's wall; cable it to the edge router's " + G.B.port + ". Your end of the link " + G.B.ours + ", ours " + G.B.peer + ", mask " + G.B.mask + "; BGP: our AS " + G.B.as + ", yours " + G.as + ". We'll carry your " + K.net + "/29 once you announce it to us. Described " + G.bDesc + " on your side.",
      "Rafiki's own AS is " + G.as + " (private: each provider strips it). Each provider sends a default route; Rafiki announces only its block.",
      "Every desk's traffic translated to the block (its usable addresses, " + K.first + " to " + K.last + ", the pool named " + G.pool + "), so whichever provider it leaves by can carry the replies home. Provider A while it's up: B is metered. The network team's standard for preferring a provider is the weight " + G.weight + " on that neighbour.",
      "The edge router is locked as every router here (enable secret " + p.secret + ", console password " + p.console + "). Your laptop's console cable is 1.8 m.",
      "The edge router saved."];
  },
  reqs: [
    { id: "ont", text: "Provider B's fibre ONT is cabled to the edge router's port its letter gives, with a link", causes: ont5Causes,
      ok: function () { return "Provider B's fibre ONT is on the edge router's port, with a link."; },
      rung1: function () { return "The Cable runs table; show ip interface brief on the edge router."; },
      rung2: function () { return "A provider's handoff is just an Ethernet port: cabled, opened, with a link, before anything else."; } },
    { id: "links", text: "Both provider links are on their fixed addresses as the letters give them, NAT outside, described", causes: links5Causes,
      ok: function () { return "Both links are on their providers' fixed addresses, NAT outside."; },
      rung1: function () { return "show ip interface brief and show running-config on the edge router; the providers' letters."; },
      rung2: function () { return "A business line hands over a fixed link: the provider's end and yours, written down; a changing address is no place to peer from."; } },
    { id: "sess", text: "Both BGP sessions are up", causes: sess5Causes,
      ok: function () { return "Both sessions are Established."; },
      rung1: function () { return "show ip bgp summary and show ip bgp neighbors on the edge router."; },
      rung2: function () { return "A BGP session comes up only when each side names the other's address and AS exactly as the other is set up: one wrong number and the OPEN is refused."; } },
    { id: "ann", text: "Rafiki's block is announced to both providers", causes: ann5Causes,
      ok: function () { return "The block is announced to both providers."; },
      rung1: function () { return "show ip bgp, and show ip bgp neighbors <each provider> advertised-routes, on the edge router; show ip route for the block."; },
      rung2: function () { return "A network statement doesn't make a route: BGP announces a network only when a route of exactly that size is already in the table."; } },
    { id: "prim", text: "Traffic leaves by provider A while it's up", causes: prim5Causes,
      ok: function () { return "Provider A's default is the best path."; },
      rung1: function () { return "show ip bgp on the edge router: which 0.0.0.0 has the >."; },
      rung2: function () { return "BGP compares paths in a fixed order (weight, local preference, AS path, origin, and on to the lowest router ID); the first difference decides."; } },
    { id: "nat", text: "Every desk's traffic is translated to Rafiki's block", causes: nat5Causes,
      ok: function () { return "Every desk is translated to the block."; },
      rung1: function () { return "show running-config | include nat, and show ip nat translations, on the edge router."; },
      rung2: function () { return "A reply comes back to the address it was sent from: an address belonging to one provider comes back only through that provider."; } },
    { id: "fail", text: "With provider A's line down, everyone still reaches the internet through provider B", causes: fail5Causes,
      ok: function () { return "Everyone gets out through provider B with provider A's line down."; },
      rung1: function () { return "Pull provider A's line and try: tracert 8.8.8.8, show ip bgp, show ip nat translations. Put it back after."; },
      rung2: function () { return "A backup path works only if everything along it is ready: a route out, a translation onto it, and a way back in."; } },
    { id: "works", text: "Everyone at HQ, the branch and the shop still works", causes: works5Causes,
      ok: function () { return "Every PC is online; both printers and every switch answer."; },
      rung1: function () { return "ping 8.8.8.8 from each PC; show ip route on a core switch."; },
      rung2: function () { return "The campus learns its way out from the edge router through OSPF."; } },
    { id: "saved", text: "The edge router is saved", causes: saved5Causes,
      ok: function () { return "It's saved."; }, rung1: function () { return "show startup-config against show running-config."; }, rung2: function () { return "Only what's saved survives a power cut."; } }
  ],
  solve(v) {
    const p = v.plan, G = BG(v), K = G.block, out = [], n = v.runs || 0;
    let k = 0; const lay = function (a, b) { k++; out.push({ t: "lay", a: a, b: b }); return n + k; };
    const c = function (l) { out.push({ t: "cmd", dev: "tech", line: l, cli: true }); };
    lay({ dev: "ont2", port: "ETH" }, { dev: "edge", port: G.B.port });
    const con = lay({ dev: "tech", port: "USB-C" }, { dev: "edge", port: "CONSOLE" });
    ["", p.console, "enable", p.secret, "configure terminal",
      "interface " + G.A.port, "no ip address dhcp", "ip address " + G.A.ours + " " + G.A.mask, "description " + G.aDesc, "exit",
      "interface " + G.B.port, "description " + G.bDesc, "ip address " + G.B.ours + " " + G.B.mask, "ip nat outside", "no shutdown", "exit",
      "ip route " + K.net + " " + K.mask + " Null0",
      "ip nat pool " + G.pool + " " + K.first + " " + K.last + " netmask " + K.mask,
      "ip nat inside source list 1 pool " + G.pool + " overload",
      "router bgp " + G.as, "neighbor " + G.A.peer + " remote-as " + G.A.as, "neighbor " + G.B.peer + " remote-as " + G.B.as, "network " + K.net + " mask " + K.mask, "neighbor " + G.A.peer + " weight " + G.weight, "end",
      "copy running-config startup-config", "", "show ip bgp summary"].forEach(c);
    out.push({ t: "pull", cable: "c-console-" + con });
    return out;
  },
  answer(v) {
    const G = BG(v), K = G.block;
    return ["Lay a cable from provider B's fibre ONT to the edge router's " + G.B.port + ".",
      "On the edge router's console: interface " + G.A.port + ": no ip address dhcp, ip address " + G.A.ours + " " + G.A.mask + "; interface " + G.B.port + ": description " + G.bDesc + ", ip address " + G.B.ours + " " + G.B.mask + ", ip nat outside, no shutdown.",
      "ip route " + K.net + " " + K.mask + " Null0; ip nat pool " + G.pool + " " + K.first + " " + K.last + " netmask " + K.mask + "; ip nat inside source list 1 pool " + G.pool + " overload.",
      "router bgp " + G.as + ": neighbor " + G.A.peer + " remote-as " + G.A.as + ", neighbor " + G.B.peer + " remote-as " + G.B.as + ", network " + K.net + " mask " + K.mask + ", neighbor " + G.A.peer + " weight " + G.weight + ". Save; show ip bgp summary."];
  },
  summary(v) { const G = BG(v); return ["Two providers, both on BGP: each sends its default route, and Rafiki announces its own /29 to both from its own AS.", "The block is announced because its exact route is in the table (to Null0); a network statement alone announces nothing.", "Provider A wins while it's up because its path carries the higher weight; left alone, the tie would have gone to provider B on its lower router ID.", "Every desk is translated to the block, so a reply comes home through whichever provider is up: pull provider A's line and the traffic carries on through provider B."]; }
};

/* ------------------------------------------------------------ EN-J6, a firewall: inside, outside and a screened subnet */
/* the plan approved 24 November 2026 ("a firewall with inside, outside and screened-subnet zones"): the firewall between the edge router and the
   campus, its interfaces named and levelled (outside 0, the screened subnet 50, inside 100), OSPF across it, nothing round it, the new website
   on a network of its own the internet reaches by HTTPS alone and the campus is kept apart from, the branch and the shop let in from the outside
   by their own networks, managed by SSH from the inside only, pings answered */
const FWR = function (v) { return v.plan.fw; };
const fwR = function (sim) { return sim.rtView("fw"); };
const fwIf = function (sim, port) { return sim.d.fw.sw.ifs[GI(port)]; };
const cabAt = function (sim, dev, port) { return sim.net.cables.find(function (c) { return (c.a.dev === dev && c.a.port === port) || (c.b.dev === dev && c.b.port === port); }) || null; };
const farOf = function (c, dev) { return !c ? null : c.a.dev === dev ? c.b : c.a; };
const joins = function (sim, dev, port, dev2, port2) { const f = farOf(cabAt(sim, dev, port), dev); return !!f && f.dev === dev2 && f.port === port2; };
const NET6 = ["sd1", "bpc1", "spc1"];
const PUB = "203.0.113.50";   /* a host out on the internet, for the outside list's checks */
/* the firewall out of its box and cabled as the records say: outside to the edge router's Gi0/2, inside to core switch 1's port 24, the screened
   subnet to the web server */
function cab6Causes(sim, v) {
  const W = FWR(v), old = joins(sim, "edge", W.out.edgePort, "core1", W.ins.corePort);
  return [C("box", !!sim.d.fw.boxed, "The firewall is still in its box", "It's racked.", "The work order's van list: the firewall, in its box."),
    C("old", !sim.d.fw.boxed && old, "The edge router's " + W.out.edgePort + " still runs straight to core switch 1: nothing passes through the firewall", "That run is gone.", "The Cable runs table: the edge router's " + W.out.edgePort + " to core switch 1's port " + W.ins.corePort + "."),
    C("out", !sim.d.fw.boxed && !old && !joins(sim, "fw", W.out.port, "edge", W.out.edgePort), "The firewall's " + W.out.port + " isn't cabled to the edge router's " + W.out.edgePort + ", as the records have it", "Outside goes to the edge router.", "The Cable runs table: the firewall's runs."),
    C("in", !sim.d.fw.boxed && !old && !joins(sim, "fw", W.ins.port, "core1", W.ins.corePort), "The firewall's " + W.ins.port + " isn't cabled to core switch 1's port " + W.ins.corePort, "Inside goes to core switch 1.", "The Cable runs table: the firewall's runs."),
    C("dmz", !sim.d.fw.boxed && !old && !joins(sim, "fw", W.dmz.port, "web", "eno1"), "The firewall's " + W.dmz.port + " isn't cabled to the web server's eno1", "The screened subnet goes to the web server.", "The Cable runs table: the web server's eno1.")];
}
/* each interface named, levelled and addressed as the records say, and open */
function zones6Causes(sim, v) {
  const W = FWR(v), Z = [W.out, W.ins, W.dmz], bad = Z.find(function (z) { const f = fwIf(sim, z.port); return f.nameif !== z.name || (f.sec == null ? 0 : f.sec) !== z.sec || f.ip !== z.ip || f.mask !== z.mask || f.shutdown; }) || null;
  const f = bad ? fwIf(sim, bad.port) : null, nm = bad ? "the firewall's " + bad.port + " (" + bad.name + ")" : "";
  return [C("name", !!bad && f.nameif !== bad.name, Cap(nm) + (f && f.nameif ? " is named " + f.nameif + ", not as the records name it" : " has no name: an interface without one passes nothing"), "Every interface is named.", bad ? "show nameif on the firewall." : ""),
    C("level", !!bad && f.nameif === bad.name && (f.sec == null ? 0 : f.sec) !== bad.sec, Cap(nm) + " is at security level " + (f && f.sec != null ? f.sec : 0) + ", not the records' level for it", "Every interface is at its level.", bad ? "show nameif on the firewall: the Security column." : ""),
    C("addr", !!bad && f.nameif === bad.name && (f.sec == null ? 0 : f.sec) === bad.sec && (f.ip !== bad.ip || f.mask !== bad.mask), Cap(nm) + " isn't on the address and mask the records give it", "Every interface is on its address.", bad ? "show interface ip brief on the firewall: " + GI(bad.port) + " " + (f.ip || "unassigned") + "." : ""),
    C("shut", !!bad && f.nameif === bad.name && (f.sec == null ? 0 : f.sec) === bad.sec && f.ip === bad.ip && f.mask === bad.mask && f.shutdown, Cap(nm) + " is shut down: the firewall's interfaces come from the box shut", "Every interface is open.", bad ? "show interface ip brief on the firewall: " + GI(bad.port) + " administratively down." : "")];
}
/* the edge router on the new link: its address, its description, OSPF on it */
function edge6Causes(sim, v) {
  const W = FWR(v), f = sim.d.edge.sw.ifs[GI(W.out.edgePort)], O = sim.d.edge.sw.ospf, inO = !!O && O.nets.some(function (x) { return ospfMatch(W.out.edgeIp, x.net, x.wild); });
  return [C("addr", f.ip !== W.out.edgeIp || f.mask !== W.out.mask, "The edge router's " + W.out.edgePort + " isn't on its end of the new link" + (f.ip === W.ins.ip ? ": it still has its old address, the one the firewall's inside takes over" : ""), "It's on the new link.", "show ip interface brief on the edge router: " + GI(W.out.edgePort) + " " + (f.ip || "unassigned") + "."),
    C("ospf", f.ip === W.out.edgeIp && f.mask === W.out.mask && !inO, "No network statement on the edge router covers the new link: OSPF doesn't run on it", "OSPF runs on it.", "show ip ospf interface brief on the edge router: no " + GI(W.out.edgePort) + "."),
    C("desc", f.ip === W.out.edgeIp && String(f.desc || "").toUpperCase() !== W.out.edgeDesc, "The edge router's " + W.out.edgePort + " isn't described as the records say", "It's described.", "show interfaces description on the edge router: " + GI(W.out.edgePort) + ".")];
}
const ospfMatch = function (ip, net, wild) { return RT.wildMatch(ip, net, wild); };
/* OSPF across the firewall: full with the edge router outside and core switch 1 inside, and the screened subnet known on both sides */
function ospf6Causes(sim, v) {
  const W = FWR(v), O = sim.d.fw.sw.ospf, L = O ? sim.ospfLive("fw") : null, nb = function (port) { return !!L && L.nbrs.some(function (q) { return q.iface === GI(port) && /^FULL/.test(q.state); }); };
  const knows = function (id) { return sim.routes3(id) ? (sim.learned(id) || []).some(function (r) { return r.net === W.dmz.net; }) : RT.routes(sim.rtView(id), sim.rtLive(id)).some(function (t) { return t.net === W.dmz.net && t.mask === W.dmz.mask; }); };
  return [C("proc", !O, "The firewall doesn't run OSPF: nothing on either side learns a way through it", "It runs OSPF.", "show running-config router on the firewall: nothing."),
    C("out", !!O && !nb(W.out.port), "The firewall has no full OSPF neighbour on the outside: the edge router's way out never reaches it", "The edge router is a neighbour.", "show ospf neighbor on the firewall."),
    C("in", !!O && nb(W.out.port) && !nb(W.ins.port), "The firewall has no full OSPF neighbour on the inside: the campus never learns the way out through it", "Core switch 1 is a neighbour.", "show ospf neighbor on the firewall."),
    C("dmz", !!O && nb(W.out.port) && nb(W.ins.port) && (!knows("core1") || !knows("edge")), "The screened subnet isn't in OSPF: " + (!knows("core1") ? "the campus" : "the edge router") + " has no route to it", "Both sides know the screened subnet.", "show ip route " + W.dmz.net + " on " + (!knows("core1") ? "core switch 1" : "the edge router") + ".")];
}
/* nothing goes round the firewall */
function bypass6Causes(sim, v) {
  const W = FWR(v), g3 = rUp(sim, "edge", W.oldCore2), round = NET6.concat(["hd1"]).find(function (id) { const r = sim.route(id, "8.8.8.8", { proto: "tcp", port: 443, sport: 50443 }); return r.internet && r.fwVia !== "fw" && ["bpc1", "spc1"].indexOf(id) < 0; }) || null;
  return [C("g3", g3, "Core switch 2 still reaches the edge router straight, over the edge router's " + W.oldCore2 + ": traffic can go round the firewall", "Nothing goes round it.", "show ip interface brief on the edge router: " + GI(W.oldCore2) + " up."),
    C("round", !g3 && !!round, "The " + (round ? pcName(sim, round) : "") + "'s traffic still reaches the internet without crossing the firewall", "Everything crosses it.", round ? "tracert 8.8.8.8 from the " + pcName(sim, round) + "." : "")];
}
/* the website published at the block's last address, HTTPS from the internet reaching it */
function pub6Causes(sim, v) {
  const W = FWR(v), G = BG(v), R = sim.d.edge.sw, st = (R.statics || []).find(function (x) { return x.local === W.web.ip; }) || null, ok443 = !!st && (st.proto ? st.proto === "tcp" && +st.lport === 443 && +st.gport === 443 : true) && st.global === W.web.pub;
  const rule = R.nat.find(function (x) { return x.pool; }), pool = rule ? (R.natPools || {})[rule.pool] : null, clash = !!pool && ip2n(pool.start) <= ip2n(W.web.pub) && ip2n(pool.end) >= ip2n(W.web.pub);
  const net = sim.fromInternet(W.web.pub, 443);
  return [C("none", !st, "Nothing on the edge router sends the website's public address on to the web server", "The address is mapped to it.", "show ip nat translations on the edge router: no static entry for " + W.web.ip + "."),
    C("wrong", !!st && !ok443, "The edge router's mapping for the web server isn't the records' (HTTPS on the block's last address)", "The mapping is right.", "show running-config | include static on the edge router."),
    C("clash", ok443 && clash, "The desks' pool still includes the website's address: two jobs for one address", "The pool stops short of it.", "show running-config | include nat pool on the edge router: " + (pool ? pool.start + " " + pool.end : "") + "."),
    C("blocked", ok443 && !clash && !net.ok && net.why === "firewall", "HTTPS from the internet reaches the firewall and is dropped there: nothing lets it in from the outside", "It reaches the web server.", "packet-tracer input outside tcp " + PUB + " 51000 " + W.web.ip + " 443 on the firewall."),
    C("other", ok443 && !clash && !net.ok && net.why !== "firewall", "HTTPS from the internet doesn't reach the web server" + (net.why === "next-hop" || net.why === "no-route" ? ": the edge router has no way on to the screened subnet" : ""), "It reaches the web server.", "show ip route " + W.web.ip + " on the edge router.")];
}
/* the outside list: HTTPS to the web server and nothing else from the internet; the branch and the shop let in */
function out6Causes(sim, v) {
  const W = FWR(v), p = v.plan, R = fwR(sim), oi = GI(W.out.port), ii = GI(W.ins.port), di = GI(W.dmz.port);
  const named = R.ifs[oi].nameif && R.ifs[ii].nameif && R.ifs[di].nameif;
  const tests = [[ii, { proto: "tcp", src: PUB, dst: p.srv.fsrv.ip, port: 22, sport: 51000 }, "SSH to the file server"], [ii, { proto: "icmp", src: PUB, dst: p.srv.fsrv.ip }, "a ping to the file server"], [di, { proto: "tcp", src: PUB, dst: W.web.ip, port: 22, sport: 51000 }, "SSH to the web server"], [ii, { proto: "udp", src: PUB, dst: p.srv.fsrv.ip, port: 161, sport: 51000 }, "SNMP to the file server"]];
  const wide = named ? tests.find(function (t) { return fwVerdict(R, oi, t[0], t[1], false).ok; }) || null : null;
  const web = named && fwVerdict(R, oi, di, { proto: "tcp", src: PUB, dst: W.web.ip, port: 443, sport: 51000 }, false).ok;
  const reach = function (id) { const r = sim.route(id, p.srv.fsrv.ip, { proto: "tcp", port: 22, sport: 50022 }); return !!(r.routed || r.local); };
  return [C("names", !named, "The firewall's interfaces aren't all named yet: no list can be applied to an interface without one", "They're named.", "show nameif on the firewall."),
    C("wide", !!wide, "From the internet, the firewall lets in more than HTTPS to the web server: " + (wide ? wide[2] : ""), "Nothing else gets in.", wide ? "packet-tracer input outside ... on the firewall: " + wide[2] + " allowed." : ""),
    C("web", named && !wide && !web, "From the internet, HTTPS to the web server is dropped at the firewall", "HTTPS to the web server gets in.", "show access-list, and packet-tracer input outside tcp " + PUB + " 51000 " + W.web.ip + " 443, on the firewall."),
    C("branch", named && !wide && web && !reach("bpc1"), "The branch can't reach HQ: its traffic arrives on the firewall's outside, and nothing lets it in", "The branch gets in.", "tracert to the file server from branch PC 1; show access-list on the firewall."),
    C("shop", named && !wide && web && reach("bpc1") && !reach("spc1"), "The shop can't reach HQ: its traffic arrives on the firewall's outside, and nothing lets it in", "The shop gets in.", "tracert to the file server from the shop counter PC; show access-list on the firewall.")];
}
/* the screened subnet kept apart: it can't start a conversation with the inside; the campus reaches it */
function dmz6Causes(sim, v) {
  const W = FWR(v), p = v.plan, rIn = sim.route("web", p.srv.fsrv.ip, { proto: "tcp", port: 22, sport: 50022 }), open = !!(rIn.routed || rIn.local), rTo = sim.route("sd1", W.web.ip, { proto: "tcp", port: 443, sport: 50443 });
  return [C("open", open, "The web server can open a connection to the file server: the screened subnet isn't kept apart from the inside", "It can't.", "ssh to the web server, then try the file server from there."),
    C("reach", !open && !(rTo.routed || rTo.local), "The service desk PC can't reach the web server", "The campus reaches it.", "curl -kI https://" + W.web.ip + " from the service desk PC.")];
}
/* managed by SSH from the inside only, with the records' logins */
function mgmt6Causes(sim, v) {
  const W = FWR(v), p = v.plan, F = sim.d.fw.sw, inside = (F.sshAllow || []).some(function (q) { return q.ifname === W.ins.name; }), outside = (F.sshAllow || []).some(function (q) { return q.ifname === W.out.name || q.ifname === W.dmz.name; });
  return [C("enable", !pwOk(F.enablePassword, p.secret), "The firewall's enable password isn't the records' secret", "It's set.", "enable on the firewall's console."),
    C("user", !pwOk(F.users[p.user], p.userPw), "The firewall has no login for the records' user with the records' password", "The user is there.", "show running-config | include username on the firewall."),
    C("aaa", pwOk(F.users[p.user], p.userPw) && F.vty.login !== "local", "SSH logins on the firewall don't use its local users", "They do.", "show running-config | include aaa on the firewall."),
    C("keys", F.vty.login === "local" && !F.rsa, "The firewall has no RSA keys: SSH can't start", "It has keys.", "show ssh on the firewall."),
    C("wide", outside, "The firewall lets SSH in from the outside or the screened subnet: management belongs on the inside only", "SSH only from inside.", "show running-config ssh on the firewall."),
    C("allow", !!F.rsa && F.vty.login === "local" && !outside && !inside, "Nothing on the inside may open SSH to the firewall: no ssh line names the campus's addresses on the inside", "The campus may manage it.", "show running-config ssh on the firewall.")];
}
/* everyone still works, pings answered */
function works6Causes(sim, v) {
  const off = NET6.find(function (id) { return !sim.route(id, "8.8.8.8").internet; }) || null, r = off ? sim.route(off, "8.8.8.8") : null;
  const icmp = !!r && r.why === "reply blocked" && sim.route(off, "8.8.8.8", { proto: "tcp", port: 443, sport: 50443 }).internet;
  return [C("icmp", icmp, "Pings from the " + (off ? pcName(sim, off) : "") + " get no reply: the firewall lets the request out, then judges the reply as a new conversation from the outside, and drops it", "Pings are answered.", "ping 8.8.8.8 from the " + (off ? pcName(sim, off) : "") + "; show service-policy on the firewall.")]
    .concat(reachCauses(sim, v), [C("site", !!off && !icmp, "The " + (off ? pcName(sim, off) : "") + " can't reach the internet", "HQ, the branch and the shop all reach the internet.", off ? "tracert 8.8.8.8 from the " + pcName(sim, off) + "." : "")]);
}
function saved6Causes(sim) {
  return [C("fw", !sim.d.fw.boxed && unsaved(sim.d.fw.sw), "The firewall hasn't been saved: a power cut takes it back to the box", "It's saved.", "show startup-config on the firewall: it's not what's running."),
    C("edge", unsaved(sim.d.edge.sw), "The edge router hasn't been saved", "It's saved.", "show startup-config on the edge router: it's not what's running.")];
}
const EJ6 = {
  id: "EN-J6", level: "enterprise", title: "A firewall between the internet and the campus, and the new website on a screened subnet",
  already: ["works", "saved"],
  start(seed) {
    const b = EJ5.start(seed), sim = b.sim;
    for (const a of EJ5.solve(b.v)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    fwKit(sim.net); sim.arp.fw = {}; sim.arp.web = {}; sim.cli = {};
    return { sim: sim, v: Object.assign({}, b.v, { runs: sim.net.extra.runs || 0 }) };
  },
  brief(v) { return { quote: "The insurers want a firewall between us and the internet before they'll renew, and the agency has finished the new website: it's on its own server in the data room. Customers need to reach the site, and nobody out there should get anywhere near anything else of ours. If the website ever gets broken into, I don't want whoever did it walking straight into the file server.", from: "Rafiki, owner" }; },
  mason: "A firewall trusts by level: the higher one may start a conversation with the lower, never the other way, until a list says otherwise. Name every interface and give it its level before anything else, then make sure nothing goes round it. Then open exactly what's wanted from the outside, and test each thing you opened, and each thing you didn't.",
  limits: function (v) {
    const p = v.plan, W = FWR(v), G = BG(v), K = G.block, B = p.branch, S = p.shop;
    return ["The firewall (FW-2110) is in its box in the data room's rack; your laptop's console cable is 1.8 m. Out of the box: no passwords, every port shut, none named. Name it " + W.host + "; its enable password is the network team's secret (" + p.secret + "); its SSH login the team's (user " + p.user + ", password " + p.userPw + "), from the campus's own addresses (" + W.campus + "/16) on the inside only.",
      "Its interfaces: " + W.out.port + " outside, level 0, " + W.out.ip + " " + W.out.mask + ", to the edge router's " + W.out.edgePort + ", which moves to " + W.out.edgeIp + " (described " + W.out.edgeDesc + "); " + W.ins.port + " inside, level 100, to core switch 1's port " + W.ins.corePort + " at the edge router's old address on that link, " + W.ins.ip + " " + W.ins.mask + " (so the core needs no change); " + W.dmz.port + " dmz, level 50, " + W.dmz.ip + " " + W.dmz.mask + ", to the web server.",
      "The web server (" + W.web.host + ", " + W.web.ip + ", its gateway " + W.dmz.ip + ") was built and racked by the agency; it serves HTTPS. Published to the internet at " + W.web.pub + " (the block's last address) for HTTPS only; the desks' pool now stops at " + W.poolEnd + ".",
      "OSPF area 0 on all three of the firewall's networks; the edge router still hands the way out to everyone. Nothing may go round the firewall: core switch 2's link to the edge router (the edge router's " + W.oldCore2 + ") is shut. A second firewall for core switch 2 comes next year.",
      "From the outside: HTTPS to the web server, and the two sites that come in over the edge router: the " + B.name + " branch (it and its line are in " + W.campus + "/16) and " + S.name + " (" + S.lan.net + "/24). Nothing else. The list is named " + W.acl + ".",
      "Staff ping things to check them: pings from the desks still get their replies, out to the internet and to the web server.",
      "The firewall and the edge router saved."];
  },
  reqs: [
    { id: "cable", text: "The firewall is racked and cabled: outside to the edge router, inside to core switch 1, the screened subnet to the web server", causes: cab6Causes,
      ok: function () { return "The firewall is cabled as the records have it."; },
      rung1: function () { return "The Cable runs table; the records' ports."; },
      rung2: function () { return "A firewall protects only what has to pass through it: the old direct run has to go."; } },
    { id: "zones", text: "Each of the firewall's interfaces is named, at its level and on its address, and open", causes: zones6Causes,
      ok: function () { return "Outside, inside and the screened subnet are named, levelled, addressed and open."; },
      rung1: function () { return "show nameif and show interface ip brief on the firewall."; },
      rung2: function () { return "On a firewall an interface passes nothing until it has a name, and its security level says how far it's trusted: 0 not at all, 100 completely."; } },
    { id: "edge", text: "The edge router is on its end of the new link, with OSPF on it", causes: edge6Causes,
      ok: function () { return "The edge router's on the new link, in OSPF."; },
      rung1: function () { return "show ip interface brief and show ip ospf interface brief on the edge router."; },
      rung2: function () { return "Two devices can't share one address: whoever takes over an address, the other one moves."; } },
    { id: "ospf", text: "OSPF runs across the firewall: neighbours on both sides, the screened subnet known everywhere", causes: ospf6Causes,
      ok: function () { return "The firewall has both neighbours; everyone knows the screened subnet."; },
      rung1: function () { return "show ospf neighbor and show route on the firewall; show ip route on core switch 1 and the edge router."; },
      rung2: function () { return "OSPF carries only the networks its network statements match, on each router that should tell the others about them."; } },
    { id: "bypass", text: "Nothing goes round the firewall", causes: bypass6Causes,
      ok: function () { return "Every way out crosses the firewall."; },
      rung1: function () { return "show ip interface brief on the edge router; tracert from a desk."; },
      rung2: function () { return "A firewall with a way round it protects nothing: every path between the zones has to pass through it."; } },
    { id: "pub", text: "The website is published: HTTPS from the internet reaches the web server", causes: pub6Causes,
      ok: function () { return "HTTPS from the internet reaches the web server."; },
      rung1: function () { return "show ip nat translations and show running-config | include nat on the edge router; packet-tracer on the firewall."; },
      rung2: function () { return "From outside, a public address leads somewhere only if it's mapped to the server, the mapping's address is free, and every device on the way lets it through."; } },
    { id: "outside", text: "From the outside, only HTTPS to the web server, the branch and the shop get in", causes: out6Causes,
      ok: function () { return "The outside list lets in exactly what the records say."; },
      rung1: function () { return "show access-list and packet-tracer input outside ... on the firewall."; },
      rung2: function () { return "A list applied where traffic comes in decides everything arriving there, in order, and denies whatever it doesn't permit."; } },
    { id: "dmz", text: "The screened subnet is kept apart: the web server can't reach the inside, the campus can reach it", causes: dmz6Causes,
      ok: function () { return "The web server can't start anything with the inside; the campus reaches it."; },
      rung1: function () { return "show nameif on the firewall; from the web server, try the file server; from a desk, curl the web server."; },
      rung2: function () { return "A screened subnet sits between the two: more trusted than the internet, less than the inside, so it can answer the inside but never call it."; } },
    { id: "mgmt", text: "The firewall is managed by SSH from the inside only, with the network team's logins", causes: mgmt6Causes,
      ok: function () { return "SSH from the inside, with the team's logins."; },
      rung1: function () { return "show running-config ssh, and ssh from a desk PC."; },
      rung2: function () { return "A firewall answers SSH only from the networks and the interface its ssh lines name, with users it knows and keys it has made."; } },
    { id: "works", text: "Everyone at HQ, the branch and the shop still works, pings answered", causes: works6Causes,
      ok: function () { return "Every PC is online, pings answered; both printers and every switch answer."; },
      rung1: function () { return "ping 8.8.8.8 from each PC; show conn and show service-policy on the firewall."; },
      rung2: function () { return "A stateful firewall lets a reply back only for a conversation it's tracking; out of the box it tracks TCP and UDP, and not every protocol."; } },
    { id: "saved", text: "The firewall and the edge router are saved", causes: saved6Causes,
      ok: function () { return "Both saved."; }, rung1: function () { return "show startup-config against show running-config on each."; }, rung2: function () { return "Only what's saved survives a power cut."; } }
  ],
  solve(v) {
    const p = v.plan, W = FWR(v), G = BG(v), K = G.block, out = [], n = v.runs || 0, S = p.shop;
    let k = 0; const lay = function (a, b) { k++; out.push({ t: "lay", a: a, b: b }); return n + k; };
    const c = function (l) { out.push({ t: "cmd", dev: "tech", line: l, cli: true }); };
    out.push({ t: "pull", cable: "c-core-1" }, { t: "place", dev: "fw", room: "data" });
    lay({ dev: "edge", port: W.out.edgePort }, { dev: "fw", port: W.out.port });
    lay({ dev: "fw", port: W.ins.port }, { dev: "core1", port: W.ins.corePort });
    lay({ dev: "web", port: "eno1" }, { dev: "fw", port: W.dmz.port });
    let con = lay({ dev: "tech", port: "USB-C" }, { dev: "fw", port: "CONSOLE" });
    ["", "enable", "", "configure terminal", "hostname " + W.host, "enable password " + p.secret,
      "interface " + GI(W.out.port), "description " + W.out.desc, "nameif outside", "security-level 0", "ip address " + W.out.ip + " " + W.out.mask, "no shutdown",
      "interface " + GI(W.ins.port), "description " + W.ins.desc, "nameif inside", "security-level 100", "ip address " + W.ins.ip + " " + W.ins.mask, "no shutdown",
      "interface " + GI(W.dmz.port), "description " + W.dmz.desc, "nameif dmz", "security-level 50", "ip address " + W.dmz.ip + " " + W.dmz.mask, "no shutdown", "exit",
      "router ospf 1", "network " + W.out.net + " " + W.out.mask + " area 0", "network " + W.ins.net + " " + W.ins.mask + " area 0", "network " + W.dmz.net + " " + W.dmz.mask + " area 0", "exit",
      "access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq https",
      "access-list " + W.acl + " extended permit ip " + W.campus + " 255.255.0.0 any",
      "access-list " + W.acl + " extended permit ip " + S.lan.net + " " + S.lan.mask + " any",
      "access-group " + W.acl + " in interface outside",
      "policy-map global_policy", "class inspection_default", "inspect icmp", "exit", "exit",
      "username " + p.user + " password " + p.userPw + " privilege 15", "aaa authentication ssh console LOCAL", "crypto key generate rsa modulus 2048", "ssh " + W.campus + " 255.255.0.0 inside",
      "end", "write memory"].forEach(c);
    out.push({ t: "pull", cable: "c-console-" + con });
    con = lay({ dev: "tech", port: "USB-C" }, { dev: "edge", port: "CONSOLE" });
    ["", p.console, "enable", p.secret, "configure terminal",
      "interface " + GI(W.out.edgePort), "description " + W.out.edgeDesc, "ip address " + W.out.edgeIp + " " + W.out.mask, "exit",
      "interface " + GI(W.oldCore2), "shutdown", "exit",
      "router ospf 1", "network " + W.out.net + " 0.0.0.3 area 0", "exit",
      "ip nat pool " + G.pool + " " + K.first + " " + W.poolEnd + " netmask " + K.mask,
      "ip nat inside source static tcp " + W.web.ip + " 443 " + W.web.pub + " 443", "end",
      "copy running-config startup-config", ""].forEach(c);
    out.push({ t: "pull", cable: "c-console-" + con });
    return out;
  },
  answer(v) {
    const p = v.plan, W = FWR(v), G = BG(v), K = G.block, S = p.shop;
    return ["Pull the edge router's " + W.out.edgePort + " to core switch 1 run. Rack the firewall; lay the edge router's " + W.out.edgePort + " to its " + W.out.port + ", its " + W.ins.port + " to core switch 1's port " + W.ins.corePort + ", the web server's eno1 to its " + W.dmz.port + ".",
      "On its console: hostname " + W.host + ", enable password " + p.secret + "; each interface: nameif outside / inside / dmz, security-level 0 / 100 / 50, its address, no shutdown.",
      "router ospf 1: network " + W.out.net + " " + W.out.mask + " area 0, network " + W.ins.net + " " + W.ins.mask + " area 0, network " + W.dmz.net + " " + W.dmz.mask + " area 0.",
      "access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq https; permit ip " + W.campus + " 255.255.0.0 any; permit ip " + S.lan.net + " " + S.lan.mask + " any; access-group " + W.acl + " in interface outside.",
      "policy-map global_policy, class inspection_default, inspect icmp. username " + p.user + " password " + p.userPw + "; aaa authentication ssh console LOCAL; crypto key generate rsa modulus 2048; ssh " + W.campus + " 255.255.0.0 inside; write memory.",
      "On the edge router: " + W.out.edgePort + ": description " + W.out.edgeDesc + ", ip address " + W.out.edgeIp + " " + W.out.mask + "; " + W.oldCore2 + ": shutdown; router ospf 1: network " + W.out.net + " 0.0.0.3 area 0; ip nat pool " + G.pool + " " + K.first + " " + W.poolEnd + " netmask " + K.mask + "; ip nat inside source static tcp " + W.web.ip + " 443 " + W.web.pub + " 443; save."];
  },
  summary(v) { const W = FWR(v); return ["The firewall sits between the edge router and the campus. Each interface has a name and a level: outside 0, the screened subnet 50, inside 100. A higher level may start a conversation with a lower one, never the other way, unless a list applied where the traffic arrives says so.", "OSPF runs across it, and core switch 2's direct link to the edge router is shut, so nothing goes round it.", "The website lives on a network of its own. The internet reaches it by HTTPS alone, through the edge router's mapping and the outside list. It can answer the inside but never call it.", "The branch and the shop come in on the outside, over the edge router, so the list lets their own networks in. Pings get their replies only because the firewall now inspects ICMP: out of the box it tracks TCP and UDP, not ICMP."]; }
};

/* ------------------------------------------------------------ EN-J7, a site-to-site VPN to the branch */
/* the plan approved 24 November 2026 ("a site-to-site VPN to the branch"): the branch's own fibre line from a local provider, an IPsec tunnel
   from the branch router to the edge router over the internet (a tunnel interface at each end, IKE phase 1 on the records' ISAKMP policy and
   pre-shared key, phase 2 on the records' transform set through an IPsec profile), OSPF across it as the backup the leased line falls back
   to, tried with the line pulled; the leased line still carries everything while it's up */
const VP = function (v) { return v.plan.vpn; };
const TUN = "Tunnel0", TENDS = ["edge", "brt"];
const tIf = function (sim, id) { return sim.d[id].sw.ifs[TUN] || null; };
const tSt = function (sim, id) { return (sim.tunnels()[id] || {})[TUN] || null; };
const tWant = function (v, id) { const V = VP(v); return id === "edge" ? { ip: V.tun.hq, src: GI(V.hqSrc), dst: V.C.ours } : { ip: V.tun.br, src: GI(V.C.port), dst: V.hqPub }; };
const noTun = function (sim) { return TENDS.find(function (id) { return !tIf(sim, id); }) || null; };
const notunC = function (sim) { const m = noTun(sim); return C("notun", !!m, m ? Cap(theR(m)) + " has no tunnel interface yet" : "", "Both routers have their tunnel.", m ? "show ip interface brief on " + theR(m) + ": no " + TUN + "." : ""); };
const bontCab = function (sim) { return sim.net.cables.find(function (c) { return c.a.dev === "bont" || c.b.dev === "bont"; }) || null; };
/* the branch's fibre terminal cabled to the branch router's Gi0/2 */
function ont7Causes(sim, v) {
  const V = VP(v), c = bontCab(sim), far = c ? (c.a.dev === "bont" ? c.b : c.a) : null, right = !!far && far.dev === "brt" && far.port === V.C.port;
  return [C("none", !c, "The branch's fibre ONT isn't cabled", "It's cabled.", "The Cable runs table: nothing from the branch's fibre ONT."),
    C("port", !!c && !right, "The fibre ONT is cabled to " + (far ? (far.dev === "brt" ? "the branch router's " + far.port : sim.d[far.dev].label) : "") + ", not the branch router's " + V.C.port + " as the records have it", "It's in the records' port.", "The Cable runs table: the fibre ONT's run."),
    C("link", !!c && right && !sim.cableUp(c), "The fibre ONT's run has no link", "It has a link.", "The Cable runs table: No link.")];
}
/* the branch router on the provider's /30, open, described */
function wan7Causes(sim, v) {
  const V = VP(v), f = RIF(sim, "brt", V.C.port);
  return [C("addr", f.ip !== V.C.ours || f.mask !== V.C.mask, "The branch router's " + V.C.port + " isn't on the address the provider handed over", "It's on the provider's address.", "show ip interface brief on the branch router: " + GI(V.C.port) + " " + (f.ip || "unassigned") + "."),
    C("shut", f.ip === V.C.ours && f.mask === V.C.mask && !!f.shutdown, "The branch router's " + V.C.port + " is shut", "It's open.", "show ip interface brief on the branch router: " + GI(V.C.port) + " administratively down."),
    C("desc", f.ip === V.C.ours && f.mask === V.C.mask && !f.shutdown && String(f.desc || "").toUpperCase() !== V.desc.wan, "The branch router's " + V.C.port + " isn't described as the records say", "It's described.", "show interfaces description on the branch router: " + GI(V.C.port) + ".")];
}
/* each router's tunnel interface: the records' address, its source (its own way to the internet) and destination (the far end's public address) */
function tun7Causes(sim, v) {
  const bad = function (k) { return TENDS.find(function (id) { const f = tIf(sim, id), w = tWant(v, id); if (!f) return false; return k === "addr" ? f.ip !== w.ip || f.mask !== VP(v).tun.mask : k === "src" ? f.src !== w.src : k === "dst" ? f.dst !== w.dst : !!f.shutdown; }) || null; };
  const a = bad("addr"), s = !a && bad("src"), d = !a && !s && bad("dst"), sh = !a && !s && !d && bad("shut");
  return [notunC(sim),
    C("addr", !noTun(sim) && !!a, a ? Cap(theR(a)) + "'s tunnel isn't on the records' address in the tunnel's own /30" : "", "Both ends are addressed.", a ? "show ip interface brief on " + theR(a) + ": " + TUN + "." : ""),
    C("src", !noTun(sim) && !!s, s ? Cap(theR(s)) + "'s tunnel doesn't start from its own internet line: its source isn't the interface the records give" : "", "Each starts from its internet line.", s ? "show interfaces tunnel 0 on " + theR(s) + ": Tunnel source." : ""),
    C("dst", !noTun(sim) && !!d, d ? Cap(theR(d)) + "'s tunnel isn't aimed at the far end's public address" : "", "Each is aimed at the other.", d ? "show interfaces tunnel 0 on " + theR(d) + ": destination." : ""),
    C("shut", !noTun(sim) && !!sh, sh ? Cap(theR(sh)) + "'s tunnel is shut" : "", "Both are open.", sh ? "show ip interface brief on " + theR(sh) + ": " + TUN + " administratively down." : "")];
}
/* each end's way to the other's public address leaves by its own internet line (judged on what doesn't depend on any tunnel: connected,
   static and BGP routes) */
function under7Causes(sim, v) {
  const V = VP(v), way = function (id, dst) { const R = sim.rtView(id), live = sim.rtLive(id), bare = function (k, m) { return k === "learned" || k === "eigrp" ? null : live(k, m); }, rt = RT.lookup(R, dst, bare), w = rt && sim.rtWans(id, R).find(function (q) { return q.iface === rt.iface && q.up && q.ok; }); return { ok: !!w, rt: RT.lookup(R, dst, live) }; };
  const bw = sim.rtWans("brt").find(function (q) { return q.iface === GI(V.C.port) && q.up && q.ok; }), b = way("brt", V.hqPub), e = way("edge", V.C.ours);
  return [C("line", !bw, "The branch's own internet line isn't up yet", "It's up.", "show ip interface brief on the branch router: " + GI(V.C.port) + "."),
    C("brt", !!bw && !b.ok, "The branch router has no way to HQ's public address out of its own fibre line: the only way it knows is " + (b.rt ? "its default route, learned by OSPF over the leased line, and a tunnel can't ride the line it's there to back up" : "none at all"), "It goes out its own line.", "show ip route " + V.hqPub + " on the branch router: " + (b.rt ? b.rt.code + " via " + (b.rt.nh || b.rt.iface) : "% Network not in table") + "."),
    C("edge", !!bw && b.ok && !e.ok, "The edge router has no way to the branch's public address out of its internet line", "It goes out its line.", "show ip route " + V.C.ours + " on the edge router.")];
}
/* both ends protected by IPsec: an IPsec tunnel (or GRE) with the records' profile, which names a transform set */
function prot7Causes(sim, v) {
  const V = VP(v), np = !noTun(sim) && TENDS.find(function (id) { return !tIf(sim, id).prot; }) || null, md = !noTun(sim) && !np && tIf(sim, "edge").mode !== tIf(sim, "brt").mode;
  const nts = !noTun(sim) && !np && !md && TENDS.find(function (id) { const P = (sim.d[id].sw.ipsecProfiles || {})[tIf(sim, id).prot]; return !P || !P.ts; }) || null;
  return [notunC(sim),
    C("noprot", !!np, np ? Cap(theR(np)) + "'s tunnel has no IPsec protection: " + (tIf(sim, np).mode === "ipsec" ? "an IPsec tunnel with nothing protecting it never comes up" : "what crosses the internet would go in the clear") : "", "Both are protected.", np ? "show interfaces tunnel 0 on " + theR(np) + ": no Tunnel protection line." : ""),
    C("mode", md, "The two tunnels aren't the same kind: one is IPsec, the other GRE", "Both are the same kind.", "show interfaces tunnel 0 on both routers: Tunnel protocol/transport."),
    C("nots", !!nts, nts ? "The IPsec profile on " + theR(nts) + " names no transform set" : "", "Each profile names one.", nts ? "show crypto ipsec profile on " + theR(nts) + "." : "")];
}
/* IKE phase 1: the records' ISAKMP policy at both ends, and each holding the records' key for the other's address */
function ike7Causes(sim, v) {
  const V = VP(v), recs = function (id) { const I = sim.d[id].sw.isakmp; return !!I && Object.keys(I.policies).some(function (k) { const P = I.policies[k]; return P.encr === V.encr && P.hash === V.hash && P.auth === "pre-share" && P.group === V.group; }); };
  const nop = TENDS.find(function (id) { const I = sim.d[id].sw.isakmp; return !I || !Object.keys(I.policies).length; }) || null, nr = !nop && TENDS.find(function (id) { return !recs(id); }) || null;
  const peerOf = function (id) { return id === "edge" ? V.C.ours : V.hqPub; }, kk = function (id) { return RT_KEY(sim.d[id].sw, peerOf(id)); };
  const nk = !nop && !nr && TENDS.find(function (id) { return !kk(id); }) || null, wk = !nop && !nr && !nk && TENDS.find(function (id) { return kk(id) !== V.key; }) || null, t = tSt(sim, "edge");
  return [notunC(sim),
    C("nopol", !noTun(sim) && !!nop, nop ? Cap(theR(nop)) + " has no ISAKMP policy: nothing to offer the other end" : "", "Both have a policy.", nop ? "show crypto isakmp policy on " + theR(nop) + ": only the default suite." : ""),
    C("policy", !noTun(sim) && !!nr, nr ? Cap(theR(nr)) + "'s ISAKMP policy isn't the records' (encryption, hash, authentication, group)" : "", "Both are the records'.", nr ? "show crypto isakmp policy on " + theR(nr) + "; show crypto isakmp sa: MM_NO_STATE." : ""),
    C("nokey", !noTun(sim) && !!nk, nk ? Cap(theR(nk)) + " has no pre-shared key for the other end's address" : "", "Each has a key for the other.", nk ? "show running-config | include isakmp key on " + theR(nk) + "." : ""),
    C("key", !noTun(sim) && !!wk, wk ? Cap(theR(wk)) + "'s pre-shared key isn't the records' key: the two ends can't prove themselves to each other" : "", "The keys match.", "show crypto isakmp sa on " + (wk ? theR(wk) : "") + ": MM_KEY_EXCH."),
    C("other", !noTun(sim) && !nop && !nr && !nk && !wk && (!t || t.ike !== "QM_IDLE"), "IKE never completes between the two routers", "Phase 1 is up: QM_IDLE.", "show crypto isakmp sa on the edge router.")];
}
const RT_KEY = function (r, ip) { return (r.isakmp && r.isakmp.keys && r.isakmp.keys[ip]) || null; };
/* IPsec phase 2: the two transform sets agree (the records': AES 256 with SHA-256, tunnel mode), the tunnel up at both ends */
function sa7Causes(sim, v) {
  const V = VP(v), tsOf = function (id) { const f = tIf(sim, id), P = f && (sim.d[id].sw.ipsecProfiles || {})[f.prot]; return P && P.ts ? (sim.d[id].sw.transformSets || {})[P.ts] : null; };
  const wr = !noTun(sim) && TENDS.find(function (id) { const t = tsOf(id); return !t || t.esp !== "esp-aes 256" || t.auth !== "esp-sha256-hmac" || (t.mode || "tunnel") !== "tunnel"; }) || null, t = tSt(sim, "edge"), b = tSt(sim, "brt");
  return [notunC(sim),
    C("ts", !!wr, wr ? Cap(theR(wr)) + "'s transform set isn't the records' (ESP with AES 256 and SHA-256, tunnel mode)" : "", "Both are the records'.", wr ? "show crypto ipsec transform-set on " + theR(wr) + "; show crypto ipsec sa: no esp sas." : ""),
    C("down", !noTun(sim) && !wr && !(t && t.edge && b && b.edge), "The tunnel isn't up at both ends", "Tunnel0 is up, line protocol up, at both.", "show interfaces tunnel 0 on both routers: line protocol.")];
}
/* OSPF across the tunnel: full neighbours on it at both ends */
function ospf7Causes(sim, v) {
  const V = VP(v), cov = function (id) { const O = sim.d[id].sw.ospf; return !!O && O.nets.some(function (x) { return RT.wildMatch(tWant(v, id).ip, x.net, x.wild); }); };
  const nc = TENDS.find(function (id) { return !cov(id); }) || null, pas = !nc && TENDS.find(function (id) { const O = sim.d[id].sw.ospf; return O.passiveDefault ? (O.active || []).indexOf(TUN) < 0 : O.passive.indexOf(TUN) >= 0; }) || null;
  const L = sim.ospfLive("edge"), full = !!L && L.nbrs.some(function (q) { return q.iface === TUN && /^FULL/.test(q.state); });
  return [notunC(sim),
    C("net", !noTun(sim) && !!nc, nc ? "No network statement on " + theR(nc) + " covers its end of the tunnel: OSPF doesn't run on it" : "", "OSPF runs on both ends.", nc ? "show ip ospf interface brief on " + theR(nc) + ": no " + TUN + "." : ""),
    C("passive", !noTun(sim) && !!pas, pas ? "OSPF is passive on " + theR(pas) + "'s tunnel: it sends no hellos there" : "", "Neither end is passive.", pas ? "show ip protocols on " + theR(pas) + ": Passive Interface(s)." : ""),
    C("nbr", !noTun(sim) && !nc && !pas && !full, "The two routers aren't full OSPF neighbours across the tunnel", "They're full neighbours across it.", "show ip ospf neighbor on the edge router: nothing on " + TUN + ".")];
}
/* while the leased line is up, HQ and the branch use it: the tunnel stays the backup */
function pref7Causes(sim, v) {
  const B = BR(v), fs = v.plan.srv.fsrv.ip, viaT = function (id, dst) { const t = RT.lookup(sim.rtView(id), dst, sim.rtLive(id)); return !!t && (t.iface === TUN || (t.paths || []).some(function (q) { return q.iface === TUN; })); };
  const e = viaT("edge", B.lan.gw), b = viaT("brt", fs);
  return [C("edge", e, "The edge router reaches the branch through the tunnel while the leased line is up: the tunnel's OSPF cost has been brought down to the line's, or below", "The line carries it.", "show ip route " + B.lan.net + " on the edge router: via " + TUN + "."),
    C("brt", !e && b, "The branch router reaches HQ through the tunnel while the leased line is up", "The line carries it.", "show ip route " + fs + " on the branch router: via " + TUN + ".")];
}
/* with the leased line pulled (on a copy of the network), the branch still reaches HQ and the internet, through the tunnel */
function fail7Causes(sim, v) {
  const s2 = copy5(sim), f = lineFibre(s2); if (f) s2.net.cables = s2.net.cables.filter(function (c) { return c !== f; });
  const fs = v.plan.srv.fsrv.ip, r1 = s2.route("bpc1", fs, { proto: "tcp", port: 22, sport: 50022 }), r2 = s2.route("bpc1", "8.8.8.8"), ok = !!(r1.routed || r1.local) && !!r2.internet;
  const t = (s2.tunnels().edge || {})[TUN], L = s2.ospfLive("edge"), full = !!L && L.nbrs.some(function (q) { return q.iface === TUN && /^FULL/.test(q.state); });
  return [C("notun", !ok && !(t && t.edge), "With the leased line down, " + (noTun(sim) ? "there's no tunnel to fall back on" : "the tunnel goes down too") + ": the branch loses HQ and the internet", "The branch carries on through the tunnel.", "show interfaces tunnel 0 on the branch router, with the leased line pulled."),
    C("ospf", !ok && !!(t && t.edge) && !full, "With the leased line down, the tunnel is up but nothing routes over it", "The branch carries on through the tunnel.", "show ip route on the branch router, with the leased line pulled."),
    C("nat", !ok && !!(t && t.edge) && full && !!(r1.routed || r1.local) && r2.fail === "no-nat", "With the leased line down, the branch's internet traffic reaches the edge router through the tunnel and goes no further: nothing arriving on the tunnel is translated", "The branch carries on through the tunnel.", "show ip nat translations on the edge router, and show running-config interface " + TUN + ", with the leased line pulled."),
    C("other", !ok && !!(t && t.edge) && full && !(r1.routed || r1.local ? r2.fail === "no-nat" : false), "With the leased line down, branch PC 1 can't reach " + (!(r1.routed || r1.local) ? "the file server" : "the internet"), "The branch carries on through the tunnel.", "tracert from branch PC 1, with the leased line pulled.")];
}
function saved7Causes(sim) { return TENDS.map(function (id) { return C("unsaved-" + id, unsaved(sim.d[id].sw), Cap(theR(id)) + " hasn't been saved", "It's saved.", "show startup-config on " + theR(id) + ": it's not what's running."); }); }
const EJ7 = {
  id: "EN-J7", level: "enterprise", title: "A site-to-site VPN to the branch, over its own internet line, as the leased line's backup",
  already: ["pref", "works", "saved"],
  start(seed) {
    const b = EJ6.start(seed), sim = b.sim;
    for (const a of EJ6.solve(b.v)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    vpnKit(sim.net); sim.cli = {};
    return { sim: sim, v: Object.assign({}, b.v, { runs: sim.net.extra.runs || 0 }) };
  },
  brief(v) { return { quote: "When the roadworks cut the branch's line last month, they sat there a whole day with nothing. I'm not paying for a second line across town. The branch has its own fibre now from a local company: use it as the backup, encrypted, and I don't want it carrying anything while the leased line works.", from: "Rafiki, owner" }; },
  mason: "A tunnel is a link like any other once it's up, so build it the way you'd build a link: both ends addressed, each aimed at the other's public address, each able to get there without the line it's backing up. Then the two ends have to agree on everything, phase 1 and phase 2, before a single packet is protected. Prove it the way you'd prove a backup: take the main line away and watch.",
  limits: function (v) {
    const p = v.plan, V = VP(v), B = p.branch;
    return ["The branch's fibre ONT (from " + V.C.name + ") is on the branch office's front wall. The provider hands over " + V.C.ours + " " + V.C.mask + " (its end " + V.C.peer + "), to go on the branch router's " + V.C.port + ", described " + V.desc.wan + ". No NAT there: only the tunnel uses it.",
      "The tunnel: " + TUN + " at each end, in its own /30 (" + V.tun.net + " " + V.tun.mask + "): the edge router " + V.tun.hq + ", the branch router " + V.tun.br + ". The edge router's end starts from its provider A line (" + V.hqSrc + ", " + V.hqPub + ") and aims at the branch's line (" + V.C.ours + "); the branch router's the other way round. Its way to HQ's public address must not depend on the leased line.",
      "IKE phase 1: ISAKMP policy " + V.policy + ", encryption AES 256, hash SHA-256, authentication by pre-shared key, Diffie-Hellman group " + V.group + ". The pre-shared key, the same at both ends: " + V.key + ".",
      "IPsec phase 2: transform set " + V.ts + ", ESP with AES 256 and SHA-256 HMAC, tunnel mode, in an IPsec profile named " + V.prof + "; the tunnel is IPsec (tunnel mode ipsec ipv4), protected by that profile.",
      "OSPF area 0 across the tunnel. While the leased line is up it carries everything between HQ and the branch, as now: leave the tunnel's cost as it comes (1000). The branch's internet still comes through HQ either way: whatever arrives at the edge router through the tunnel is translated there, as what arrives on the leased line is.",
      "Both routers are reached by SSH from the service desk PC: the branch router at its end of the leased line (" + B.link.br + "), the edge router at its end of the firewall's link (" + p.fw.out.edgeIp + "); user " + p.user + ", password " + p.userPw + ", enable " + p.secret + ". Both saved."];
  },
  reqs: [
    { id: "ont", text: "The branch's fibre ONT is cabled to the branch router's port in the records", causes: ont7Causes,
      ok: function () { return "The fibre ONT is cabled and linked."; }, rung1: function () { return "The Cable runs table; the records' port."; }, rung2: function () { return "A provider's line is useless until its terminal is cabled to the router that will use it."; } },
    { id: "wan", text: "The branch router's end of the new line is on the provider's address, open and described", causes: wan7Causes,
      ok: function () { return "The branch router is on its new line."; }, rung1: function () { return "show ip interface brief and show interfaces description on the branch router."; }, rung2: function () { return "A business line comes with a fixed handover: your end takes exactly the address the provider gave, and nothing else."; } },
    { id: "tun", text: "Each router has its tunnel interface: the records' address, starting from its own internet line, aimed at the far end's public address", causes: tun7Causes,
      ok: function () { return "Both tunnel interfaces are set up."; }, rung1: function () { return "show interfaces tunnel 0 on each router."; }, rung2: function () { return "A tunnel's source is where its packets come from on the internet and its destination where they go: each end's destination is the other's source."; } },
    { id: "under", text: "Each end reaches the other's public address out of its own internet line", causes: under7Causes,
      ok: function () { return "Each end can reach the other over the internet."; }, rung1: function () { return "show ip route for the far end's public address, on each router."; }, rung2: function () { return "A backup can't depend on what it backs up: the way to the far end's public address has to leave by the local internet line, even when a broader route says otherwise. The most specific route wins."; } },
    { id: "prot", text: "Both ends of the tunnel are protected by IPsec, with the records' profile", causes: prot7Causes,
      ok: function () { return "Both ends are protected."; }, rung1: function () { return "show interfaces tunnel 0 and show crypto ipsec profile on each router."; }, rung2: function () { return "Tunnel protection ties a profile to the tunnel; the profile names the transform set; both ends must be the same kind of tunnel."; } },
    { id: "ike", text: "IKE phase 1 completes: the records' ISAKMP policy and pre-shared key at both ends", causes: ike7Causes,
      ok: function () { return "Phase 1 is up."; }, rung1: function () { return "show crypto isakmp sa and show crypto isakmp policy on each router."; }, rung2: function () { return "Phase 1 needs one policy both ends agree on, setting for setting, and the same key held for each other's address. MM_NO_STATE points at the policies, MM_KEY_EXCH at the key."; } },
    { id: "sa", text: "IPsec phase 2 completes and the tunnel is up at both ends: the records' transform set at both", causes: sa7Causes,
      ok: function () { return "Phase 2 is up; the tunnel is up at both ends."; }, rung1: function () { return "show crypto ipsec sa and show crypto ipsec transform-set on each router."; }, rung2: function () { return "Phase 2 is a second agreement inside the first: the transform sets must match exactly, or the security associations never form even with phase 1 up."; } },
    { id: "ospf", text: "OSPF runs across the tunnel: the two routers are full neighbours on it", causes: ospf7Causes,
      ok: function () { return "They're full neighbours across the tunnel."; }, rung1: function () { return "show ip ospf neighbor and show ip ospf interface brief on each router."; }, rung2: function () { return "A tunnel is a link: OSPF runs on it only where a network statement covers its address, and passive means no hellos."; } },
    { id: "pref", text: "While the leased line is up, it carries everything between HQ and the branch", causes: pref7Causes,
      ok: function () { return "The leased line is preferred; the tunnel waits."; }, rung1: function () { return "show ip route for the branch's network on the edge router."; }, rung2: function () { return "OSPF takes the lowest total cost: a backup has to cost more than the path it backs up."; } },
    { id: "fail", text: "With the leased line down, the branch still reaches HQ and the internet, through the tunnel (tried on a copy of the network)", causes: fail7Causes,
      ok: function () { return "With the line pulled, the branch carries on through the tunnel."; }, rung1: function () { return "The tunnel's state and the branch router's routes, with the leased line pulled."; }, rung2: function () { return "A backup is proven only by taking the main path away: everything has to come up again on what's left."; } },
    { id: "works", text: "Everyone at HQ, the branch and the shop still works, pings answered", causes: works6Causes,
      ok: function () { return "Every PC is online, pings answered; both printers and every switch answer."; }, rung1: function () { return "ping 8.8.8.8 from each PC; tracert from the branch PCs."; }, rung2: function () { return "Nothing in this job should change how anyone gets out today: the tunnel only waits."; } },
    { id: "saved", text: "The edge router and the branch router are saved", causes: saved7Causes,
      ok: function () { return "Both saved."; }, rung1: function () { return "show startup-config on each router."; }, rung2: function () { return "What isn't saved is gone at the next power cut."; } }
  ],
  solve(v) {
    const p = v.plan, V = VP(v), B = p.branch, out = [];
    out.push({ t: "lay", a: { dev: "bont", port: "ETH" }, b: { dev: "brt", port: V.C.port } });
    const s = function (l) { out.push({ t: "cmd", dev: "sd1", line: l }); };
    const common = function (src, dst, tip, nat) { return ["crypto isakmp policy " + V.policy, "encryption aes 256", "hash sha256", "authentication pre-share", "group " + V.group, "exit", "crypto isakmp key " + V.key + " address " + dst,
      "crypto ipsec transform-set " + V.ts + " esp-aes 256 esp-sha256-hmac", "mode tunnel", "exit", "crypto ipsec profile " + V.prof, "set transform-set " + V.ts, "exit",
      "interface " + TUN, "ip address " + tip + " " + V.tun.mask, "tunnel source " + src, "tunnel destination " + dst, "tunnel mode ipsec ipv4", "tunnel protection ipsec profile " + V.prof].concat(nat ? ["ip nat inside"] : [], ["exit",
      "router ospf 1", "network " + V.tun.net + " 0.0.0.3 area 0", "exit"]); };
    /* the branch router, by SSH from the service desk over the leased line */
    ["ssh " + p.user + "@" + B.link.br, p.userPw, "enable", p.secret, "configure terminal", "interface " + V.C.port, "description " + V.desc.wan, "ip address " + V.C.ours + " " + V.C.mask, "no shutdown", "exit",
      "ip route " + V.hqPub + " 255.255.255.255 " + V.C.peer].concat(common(V.C.port, V.hqPub, V.tun.br), ["end", "copy running-config startup-config", "", "exit"]).forEach(s);
    /* the edge router */
    ["ssh " + p.user + "@" + p.fw.out.edgeIp, p.userPw, "enable", p.secret, "configure terminal"].concat(common(V.hqSrc, V.C.ours, V.tun.hq, true), ["end", "copy running-config startup-config", "", "show crypto isakmp sa", "exit"]).forEach(s);
    return out;
  },
  answer(v) {
    const p = v.plan, V = VP(v), B = p.branch;
    return ["Cable the branch's fibre ONT to the branch router's " + V.C.port + ".",
      "SSH from the service desk PC to the branch router: interface " + V.C.port + ": description " + V.desc.wan + ", ip address " + V.C.ours + " " + V.C.mask + ", no shutdown; ip route " + V.hqPub + " 255.255.255.255 " + V.C.peer + " (so the tunnel never rides the leased line).",
      "On both routers: crypto isakmp policy " + V.policy + " (encryption aes 256, hash sha256, authentication pre-share, group " + V.group + "); crypto isakmp key " + V.key + " address <the other end's public address>; crypto ipsec transform-set " + V.ts + " esp-aes 256 esp-sha256-hmac (mode tunnel); crypto ipsec profile " + V.prof + ", set transform-set " + V.ts + ".",
      "interface " + TUN + ": ip address (" + V.tun.br + " at the branch, " + V.tun.hq + " at the edge) " + V.tun.mask + ", tunnel source (" + V.C.port + " at the branch, " + V.hqSrc + " at the edge), tunnel destination (the other's public address: " + V.hqPub + " from the branch, " + V.C.ours + " from the edge), tunnel mode ipsec ipv4, tunnel protection ipsec profile " + V.prof + "; at the edge also ip nat inside on " + TUN + "; router ospf 1, network " + V.tun.net + " 0.0.0.3 area 0. Save both; show crypto isakmp sa: QM_IDLE."];
  },
  summary(v) { return ["The branch has a second way home that needs no second cable: an IPsec tunnel over its own fibre line to the edge router's provider A line.", "The tunnel's own route to HQ's public address is a host route out of the branch's fibre line: without it, the only way there was the default route OSPF learns over the leased line, and the backup would have ridden the very line it backs up.", "Phase 1 (the ISAKMP policy and the key) and phase 2 (the transform set) both had to agree before anything was protected; show crypto isakmp sa and show crypto ipsec sa say which one stopped.", "OSPF runs across the tunnel at cost 1000 against the line's 1, so the line carries everything while it's up; pull it, and the branch's routes move to the tunnel.", "The tunnel is an inside interface for NAT at the edge, like the leased line: the branch's internet traffic still gets translated when it comes home the other way."]; }
};
/* ------------------------------------------------------------ EN-J8, remote access for the field technicians */
/* the plan approved 24 November 2026 ("a remote-access VPN"): the firewall's web VPN for the secure client, reached at an address of Rafiki's
   own the edge router publishes for HTTPS alone; an address pool of its own, a split tunnel carrying only the campus's networks, a group
   policy and a tunnel group, each technician's own login for the VPN only; the field laptop connected from a customer's site, reaching the
   file server while its internet stays on the customer's line */
const RA8 = function (v) { return v.plan.ra; };
const raOf = function (sim) { return sim.d.fw.sw.ra || null; };
const T1 = function (v) { return RA8(v).techs[0]; };
/* the address published: HTTPS on the block's last-but-one address to the firewall's outside, the desks' pool stopping short of it */
function pub8Causes(sim, v) {
  const R = RA8(v), W = FWR(v), E = sim.d.edge.sw, st = (E.statics || []).find(function (x) { return x.global === R.pub; }) || null;
  const ok = !!st && st.local === W.out.ip && st.proto === "tcp" && +st.lport === 443 && +st.gport === 443;
  const rule = E.nat.find(function (x) { return x.pool; }), pool = rule ? (E.natPools || {})[rule.pool] : null, clash = !!pool && ip2n(pool.start) <= ip2n(R.pub) && ip2n(pool.end) >= ip2n(R.pub);
  return [C("none", !st, "Nothing on the edge router sends the VPN's public address on to the firewall", "The address is mapped.", "show ip nat translations on the edge router: no static entry for " + R.pub + "."),
    C("wrong", !!st && !ok, "The edge router's mapping for the VPN's address isn't the records' (HTTPS alone, to the firewall's outside)", "The mapping is right.", "show running-config | include static on the edge router."),
    C("clash", ok && clash, "The desks' pool still includes the VPN's address: two jobs for one address", "The pool stops short of it.", "show running-config | include nat pool on the edge router.")];
}
/* the VPN's own pool, as the records give it */
function pool8Causes(sim, v) {
  const R = RA8(v), X = raOf(sim), P = X && X.pools[R.pool];
  return [C("none", !P, "The firewall has no address pool named as the records name it", "The pool is there.", "show running-config ip local pool on the firewall: nothing."),
    C("range", !!P && (P.start !== R.start || P.end !== R.end || P.mask !== R.mask), "The firewall's pool isn't the records' range and mask", "The pool is the records'.", "show ip local pool " + R.pool + " on the firewall.")];
}
/* the split tunnel's list: the campus's own addresses, as a standard list */
function split8Causes(sim, v) {
  const R = RA8(v), W = FWR(v), A = sim.d.fw.sw.acls[R.split], L = A ? A.lines.filter(function (e) { return !e.remark; }) : [];
  const right = L.length === 1 && L[0].std && L[0].action === "permit" && L[0].src.ip === W.campus && L[0].src.wild === "0.0.255.255";
  return [C("none", !A, "The firewall has no split-tunnel list named as the records name it", "The list is there.", "show access-list on the firewall: no " + R.split + "."),
    C("wrong", !!A && !right, "The split-tunnel list isn't the campus's own addresses alone, as a standard list", "The list is right.", "show access-list " + R.split + " on the firewall.")];
}
/* the group policy: the secure client, the split tunnel by the list, the campus's DNS servers */
function gp8Causes(sim, v) {
  const R = RA8(v), X = raOf(sim), G = X && X.gps[R.gp], dns = v.plan.dns;
  return [C("none", !G, "The firewall has no group policy named as the records name it", "The policy is there.", "show running-config group-policy on the firewall: nothing."),
    C("proto", !!G && G.proto !== "ssl-client", "The group policy doesn't allow the secure client", "It allows the secure client.", "show running-config group-policy on the firewall: vpn-tunnel-protocol."),
    C("split", !!G && G.proto === "ssl-client" && G.split !== "tunnelspecified", "The group policy sends " + (G && G.split === "excludespecified" ? "everything but the campus" : "everything") + " through the tunnel: a technician's own internet would come through Rafiki's line", "Only the campus goes through it.", "show running-config group-policy on the firewall: split-tunnel-policy."),
    C("list", !!G && G.proto === "ssl-client" && G.split === "tunnelspecified" && G.list !== R.split, "The group policy's split tunnel doesn't use the records' list", "It uses the records' list.", "show running-config group-policy on the firewall: split-tunnel-network-list."),
    C("dns", !!G && G.proto === "ssl-client" && G.split === "tunnelspecified" && G.list === R.split && G.dns.join() !== dns.join(), "The group policy doesn't give the campus's DNS servers", "It gives them.", "show running-config group-policy on the firewall: dns-server.")];
}
/* the tunnel group, and the web VPN on the outside with the client and the list of groups */
function tg8Causes(sim, v) {
  const R = RA8(v), W = FWR(v), X = raOf(sim), T = X && X.tgs[R.tg], web = X ? X.web : null;
  return [C("none", !T, "The firewall has no tunnel group named as the records name it", "The tunnel group is there.", "show running-config tunnel-group on the firewall: nothing."),
    C("pool", !!T && T.pool !== R.pool, "The tunnel group doesn't hand out addresses from the records' pool", "It uses the pool.", "show running-config tunnel-group on the firewall: address-pool."),
    C("gp", !!T && T.pool === R.pool && T.gp !== R.gp, "The tunnel group doesn't give the records' group policy", "It gives the policy.", "show running-config tunnel-group on the firewall: default-group-policy."),
    C("alias", !!T && T.pool === R.pool && T.gp === R.gp && (T.alias !== R.alias || !T.aliasOn), "The tunnel group isn't on the client's list under the records' name", "It's on the list.", "show running-config tunnel-group on the firewall: group-alias."),
    C("web", !!T && T.pool === R.pool && T.gp === R.gp && T.alias === R.alias && T.aliasOn && (!web || web.on.indexOf(W.out.name) < 0 || !web.client || !web.list), "The web VPN isn't running on the outside with the secure client and the list of groups", "It is.", "show running-config webvpn on the firewall.")];
}
/* each technician's own login, for the VPN only */
function users8Causes(sim, v) {
  const R = RA8(v), F = sim.d.fw.sw, X = raOf(sim), none = R.techs.find(function (t) { return !F.users[t.user]; }) || null, pw = !none && R.techs.find(function (t) { return !pwOk(F.users[t.user], t.pw); }) || null;
  const svc = !none && !pw && R.techs.find(function (t) { const U = X && X.users[t.user]; return !U || U.service !== "remote-access"; }) || null;
  return [C("none", !!none, none ? "There's no login on the firewall for " + none.user : "", "Both technicians have one.", "show running-config | include username on the firewall."),
    C("pw", !!pw, pw ? pw.user + "'s password on the firewall isn't the records'" : "", "Both passwords are the records'.", "The field laptop's secure client: Login failed."),
    C("service", !!svc, svc ? svc.user + "'s login isn't limited to remote access: it could manage the firewall too" : "", "Both are for the VPN only.", "show running-config username on the firewall: service-type.")];
}
/* the field laptop connected, on a pool address, only the campus through the tunnel */
function conn8Causes(sim, v) {
  const R = RA8(v), x = sim.d.rlap, V = x.vpn || {}, t = T1(v);
  const s2 = V.up ? null : copy5(sim), r = s2 ? s2.vpnConnect("rlap", { server: R.pub, group: R.alias, user: t.user, pass: t.pw }) : { ok: true };
  const why = V.up ? null : !r.ok ? r.why : "notyet", say = "The field laptop's secure client, with the records' gateway, group and login: \"" + (r.msg || "") + "\"";
  return [C("unreachable", why === "unreachable" || why === "name", "The secure client gets no answer from the VPN's address", "It answers.", say),
    C("refused", why === "refused", "The secure client reaches the firewall and is refused: nothing listens for it there", "It's let in.", say),
    C("login", why === "login", "The secure client's login is refused", "The login works.", say),
    C("nopool", why === "nopool", "The secure client logs in and gets no address", "It gets an address.", say),
    C("proto", why === "proto", "The secure client logs in and is turned away: the policy doesn't allow it", "It's allowed.", say),
    C("notyet", why === "notyet", "The field laptop hasn't connected yet", "It's connected.", "The field laptop's Secure client tab: Disconnected."),
    C("pool", !!V.up && !(ip2n(V.ip) >= ip2n(R.start) && ip2n(V.ip) <= ip2n(R.end)), "The field laptop's tunnel address isn't from the records' pool", "It's from the pool.", "ipconfig on the field laptop: the Secure Client adapter.")];
}
/* from the field laptop: the file server answers through the tunnel, and the internet stays on the customer's line */
function reach8Causes(sim, v) {
  const x = sim.d.rlap, V = x.vpn || {}, fs = v.plan.srv.fsrv.ip, r1 = sim.route("rlap", fs, { proto: "tcp", port: 22, sport: 50022 }), r2 = sim.route("rlap", "8.8.8.8");
  return [C("notconn", !V.up, "The field laptop isn't connected", "It's connected.", "The field laptop's Secure client tab: Disconnected."),
    C("fs", !!V.up && !(r1.routed || r1.local), "From the field laptop, the file server doesn't answer through the tunnel", "It answers.", "tracert " + fs + " from the field laptop."),
    C("full", !!V.up && !!(r1.routed || r1.local) && (!r2.internet || !!r2.vpn), "From the field laptop, the internet goes through the tunnel", "The internet stays on the customer's line.", "tracert 8.8.8.8 from the field laptop.")];
}
function saved8Causes(sim) {
  return [C("fw", unsaved(sim.d.fw.sw), "The firewall hasn't been saved", "It's saved.", "show startup-config on the firewall: it's not what's running."),
    C("edge", unsaved(sim.d.edge.sw), "The edge router hasn't been saved", "It's saved.", "show startup-config on the edge router: it's not what's running.")];
}
const EJ8 = {
  id: "EN-J8", level: "enterprise", title: "Remote access for the field technicians: a VPN on the firewall, split tunnel",
  already: ["works", "saved"],
  start(seed) {
    const b = EJ7.start(seed), sim = b.sim;
    for (const a of EJ7.solve(b.v)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    raKit(sim.net); sim.cli = {};
    return { sim: sim, v: Object.assign({}, b.v, { runs: sim.net.extra.runs || 0 }) };
  },
  brief(v) { return { quote: "My technicians are out at customers all day and keep ringing the office to read them things off the file server. Give them a way in from wherever they are, their own logins, and don't put the file server on the internet. And I'm not paying for their videos to come through our line.", from: "Rafiki, owner" }; },
  mason: "Work outside in. The internet has to reach something first: an address of ours, sent on to the firewall for the one port the VPN uses. Then the firewall needs everything a client asks for when it connects: a way in, a group to join, a login, a policy, an address. Split tunnel means the client only sends what's ours through the tunnel. Prove it from the laptop, both ways.",
  limits: function (v) {
    const p = v.plan, R = RA8(v), W = FWR(v), G = BG(v), K = G.block, t = R.techs;
    return ["The VPN's public address is " + R.pub + " (the block's last-but-one): the edge router sends HTTPS there, and only HTTPS, to the firewall's outside (" + W.out.ip + ", port 443); the desks' pool now stops at " + R.poolEnd + ".",
      "On the firewall: the address pool " + R.pool + ", " + R.start + " to " + R.end + ", mask " + R.mask + "; the split tunnel's list " + R.split + " (a standard list: the campus's " + W.campus + "/16); the group policy " + R.gp + " (the secure client, split tunnel by that list, the campus's DNS servers " + p.dns.join(" and ") + "); the tunnel group " + R.tg + " (remote access, that pool and policy, on the client's list as " + R.alias + "); the web VPN on the outside, with the secure client and the list of groups.",
      "The technicians' logins, each their own and for the VPN only: " + t[0].user + " (password " + t[0].pw + ") and " + t[1].user + " (password " + t[1].pw + ").",
      "The field laptop is " + t[0].user.split(".")[0] + "'s, at " + p.ra.customer + " on its guest Wi-Fi. Connect it with its Secure client tab, then prove it from its Command Prompt.",
      "The firewall by SSH from the service desk PC at its inside address (" + W.ins.ip + "; user " + p.user + ", password " + p.userPw + ", enable " + p.secret + "); the edge router at " + W.out.edgeIp + ". Both saved."];
  },
  reqs: [
    { id: "pub", text: "The VPN's public address is published: HTTPS alone, on to the firewall's outside, the desks' pool stopping short of it", causes: pub8Causes,
      ok: function () { return "The address is published."; }, rung1: function () { return "show ip nat translations and show running-config | include nat on the edge router."; }, rung2: function () { return "From the internet, the firewall sits behind the edge router's translation: a public address has to be sent on to it, for the one port the service needs and no other."; } },
    { id: "pool", text: "The VPN has its own address pool on the firewall, as the records give it", causes: pool8Causes,
      ok: function () { return "The pool is there."; }, rung1: function () { return "show ip local pool on the firewall."; }, rung2: function () { return "Every client that connects needs an address on the inside's side of the tunnel, from a range no other network uses."; } },
    { id: "split", text: "The split tunnel's list holds the campus's own addresses", causes: split8Causes,
      ok: function () { return "The list is right."; }, rung1: function () { return "show access-list on the firewall."; }, rung2: function () { return "A split tunnel's list says which destinations go through the tunnel: everything else stays on the client's own connection."; } },
    { id: "gp", text: "The group policy: the secure client, the split tunnel by that list, the campus's DNS servers", causes: gp8Causes,
      ok: function () { return "The group policy is right."; }, rung1: function () { return "show running-config group-policy on the firewall."; }, rung2: function () { return "The group policy is what a client is given once it's in: how it may connect, what goes through the tunnel, which servers resolve names."; } },
    { id: "tg", text: "The tunnel group ties it together, and the web VPN runs on the outside with the client", causes: tg8Causes,
      ok: function () { return "The tunnel group and the web VPN are right."; }, rung1: function () { return "show running-config tunnel-group and show running-config webvpn on the firewall."; }, rung2: function () { return "The tunnel group is what a client joins: it names the pool and the policy, and its alias is what the client picks from the list."; } },
    { id: "users", text: "Each technician has their own login, for the VPN only", causes: users8Causes,
      ok: function () { return "Both logins are there, VPN only."; }, rung1: function () { return "show running-config username on the firewall."; }, rung2: function () { return "Least privilege: a login made for remote access shouldn't be able to manage the firewall it signs in to."; } },
    { id: "connect", text: "The field laptop connects: an address from the pool", causes: conn8Causes,
      ok: function () { return "The field laptop is connected."; }, rung1: function () { return "The field laptop's Secure client tab: what it says when it fails."; }, rung2: function () { return "A connection fails at the first thing it needs and doesn't get: an answer, a way in, a login, a policy, an address. The client's words say which."; } },
    { id: "reach", text: "From the field laptop: the file server answers, and the internet stays on the customer's line", causes: reach8Causes,
      ok: function () { return "The file server answers through the tunnel; the internet goes straight out."; }, rung1: function () { return "tracert from the field laptop, to the file server and to the internet."; }, rung2: function () { return "Through the tunnel, the first hop is on Rafiki's side; straight out, it's the customer's router."; } },
    { id: "works", text: "Everyone at HQ, the branch and the shop still works, pings answered", causes: works6Causes,
      ok: function () { return "Every PC is online, pings answered; both printers and every switch answer."; }, rung1: function () { return "ping 8.8.8.8 from each PC."; }, rung2: function () { return "Nothing in this job should change how anyone in the building gets out."; } },
    { id: "saved", text: "The firewall and the edge router are saved", causes: saved8Causes,
      ok: function () { return "Both saved."; }, rung1: function () { return "show startup-config on each."; }, rung2: function () { return "What isn't saved is gone at the next power cut."; } }
  ],
  solve(v) {
    const p = v.plan, R = RA8(v), W = FWR(v), G = BG(v), K = G.block, out = [], s = function (l) { out.push({ t: "cmd", dev: "sd1", line: l }); };
    ["ssh " + p.user + "@" + W.out.edgeIp, p.userPw, "enable", p.secret, "configure terminal", "ip nat pool " + G.pool + " " + K.first + " " + R.poolEnd + " netmask " + K.mask, "ip nat inside source static tcp " + W.out.ip + " 443 " + R.pub + " 443", "end", "copy running-config startup-config", "", "exit"].forEach(s);
    ["ssh " + p.user + "@" + W.ins.ip, p.userPw, "enable", p.secret, "configure terminal", "ip local pool " + R.pool + " " + R.start + "-" + R.end + " mask " + R.mask, "access-list " + R.split + " standard permit " + W.campus + " 255.255.0.0",
      "webvpn", "enable " + W.out.name, "client enable", "tunnel-group-list enable", "exit",
      "group-policy " + R.gp + " internal", "group-policy " + R.gp + " attributes", "vpn-tunnel-protocol ssl-client", "split-tunnel-policy tunnelspecified", "split-tunnel-network-list value " + R.split, "dns-server value " + p.dns.join(" "), "exit"]
      .concat([].concat(...R.techs.map(function (t) { return ["username " + t.user + " password " + t.pw, "username " + t.user + " attributes", "service-type remote-access", "exit"]; })),
        ["tunnel-group " + R.tg + " type remote-access", "tunnel-group " + R.tg + " general-attributes", "address-pool " + R.pool, "default-group-policy " + R.gp, "exit", "tunnel-group " + R.tg + " webvpn-attributes", "group-alias " + R.alias + " enable", "exit", "end", "write memory", "exit"]).forEach(s);
    const t = T1(v); out.push({ t: "vpnconnect", dev: "rlap", server: R.pub, group: R.alias, user: t.user, pass: t.pw });
    return out;
  },
  answer(v) {
    const p = v.plan, R = RA8(v), W = FWR(v), G = BG(v), K = G.block, t = T1(v);
    return ["The edge router: ip nat pool " + G.pool + " " + K.first + " " + R.poolEnd + " netmask " + K.mask + "; ip nat inside source static tcp " + W.out.ip + " 443 " + R.pub + " 443; save.",
      "The firewall: ip local pool " + R.pool + " " + R.start + "-" + R.end + " mask " + R.mask + "; access-list " + R.split + " standard permit " + W.campus + " 255.255.0.0; webvpn: enable " + W.out.name + ", client enable, tunnel-group-list enable.",
      "group-policy " + R.gp + " internal; its attributes: vpn-tunnel-protocol ssl-client, split-tunnel-policy tunnelspecified, split-tunnel-network-list value " + R.split + ", dns-server value " + p.dns.join(" ") + ".",
      "Each technician: username ... password ...; username ... attributes, service-type remote-access. tunnel-group " + R.tg + " type remote-access; general-attributes: address-pool " + R.pool + ", default-group-policy " + R.gp + "; webvpn-attributes: group-alias " + R.alias + " enable. write memory.",
      "On the field laptop's Secure client tab: gateway " + R.pub + ", group " + R.alias + ", " + t.user + " and the records' password. Then tracert the file server and 8.8.8.8 from it."];
  },
  summary(v) { return ["The technicians reach the file server from anywhere through the firewall, and nothing of Rafiki's is on the internet but the one port the VPN listens on.", "Each client gets an address from the VPN's own pool, and the firewall answers for it with a host route (V in show route): the campus reaches it through its default route to the firewall.", "Split tunnel: only the campus's addresses go through the tunnel; a technician's internet stays on whatever network they're on.", "Each technician has their own login, made for remote access only: it can't be used to manage the firewall."]; }
};
/* ------------------------------------------------------------ EN-J9, the ticket system in a cloud VPC, reached by VPN */
/* the plan approved 24 November 2026 ("a cloud VPC with subnets, security groups and a cloud gateway reached by VPN"): the ticket system
   moves into Rafiki's account with a public cloud provider (IaaS, a hybrid deployment), built from the provider's command-line tool on the
   file server: a VPC with a public and a private subnet, an internet gateway and route tables, security groups, the agency's two servers,
   and a site-to-site VPN from the edge router to the provider's VPN gateway for the network team's way in to both servers */
const P9 = function (v) { return v.plan.cloud; };
const CLD = function (sim) { return sim.net.cloud; };
const cVals = function (o) { return Object.keys(o || {}).map(function (k) { return o[k]; }); };
const instOf = function (sim, name) { return cVals(CLD(sim).insts).find(function (i) { return i.name === name && i.state === "running"; }) || null; };
const TUN9 = "Tunnel1";
const t9If = function (sim) { return sim.d.edge.sw.ifs[TUN9] || null; };
const t9St = function (sim) { return (sim.tunnels().edge || {})[TUN9] || null; };
const campusIp9 = function (v) { return v.plan.srv.fsrv.ip; };   /* an address on the campus: the file server's */
const viaVgw = function (sim, v, subnet) { const Cl = CLD(sim), T = CLX.rtbFor(Cl, subnet), r = T && CLX.rtLookup(Cl, T, campusIp9(v)); return !!r && r.target === P9(v).vgw && r.state === "active"; };
/* the VPC, on the records' block */
function vpc9Causes(sim, v) {
  const P = P9(v), V = CLD(sim).vpcs[P.vpc];
  return [C("none", !V, "There's no VPC named as the records name it", "The VPC is there.", "cloudctl vpc list on the file server: no " + P.vpc + "."),
    C("block", !!V && V.cidr !== P.cidr, "The VPC isn't on the records' block (a VPC's block can't be changed once it's made)", "It's on the records' block.", "cloudctl vpc list on the file server: " + P.vpc + " " + (V ? V.cidr : "") + ".")];
}
/* its two subnets, on the records' blocks */
function sub9Causes(sim, v) {
  const P = P9(v), Cl = CLD(sim), V = Cl.vpcs[P.vpc], S1 = Cl.subnets[P.pub.name], S2 = Cl.subnets[P.priv.name];
  const miss = !S1 ? P.pub.name : !S2 ? P.priv.name : null, wv = !miss && [S1, S2].find(function (s) { return s.vpc !== P.vpc; }) || null;
  const wb = !miss && !wv && [[S1, P.pub], [S2, P.priv]].find(function (q) { return q[0].cidr !== q[1].cidr; }) || null;
  return [C("novpc", !V, "The VPC isn't there yet: subnets live inside one", "The VPC is there.", "cloudctl vpc list on the file server."),
    C("none", !!V && !!miss, miss ? "There's no subnet named " + miss : "A subnet the records name is missing", "Both subnets are there.", "cloudctl subnet list on the file server."),
    C("vpc", !!V && !!wv, wv ? wv.name + " is in another VPC" : "A subnet is in another VPC", "Both are in the records' VPC.", "cloudctl subnet list on the file server: the VPC column."),
    C("block", !!V && !!wb, wb ? wb[0].name + " isn't on the records' block" : "A subnet isn't on the records' block", "Both are on the records' blocks.", wb ? "cloudctl subnet list on the file server: " + wb[0].name + " " + wb[0].cidr + "." : "cloudctl subnet list on the file server.")];
}
/* the public subnet's way to the internet: the gateway attached, its route table's default route to it, the association */
function inet9Causes(sim, v) {
  const P = P9(v), Cl = CLD(sim), G = Cl.igws[P.igw], T = Cl.rtbs[P.rtPub], d = T && T.routes.find(function (r) { return r.dest === "0.0.0.0/0"; });
  return [C("none", !G, "There's no internet gateway named as the records name it", "It's there.", "cloudctl igw list on the file server."),
    C("detached", !!G && G.vpc !== P.vpc, "The internet gateway isn't attached to the VPC", "It's attached.", "cloudctl igw list on the file server: " + P.igw + " " + (G && G.vpc ? "attached to " + G.vpc : "(detached)") + "."),
    C("nortb", !!G && G.vpc === P.vpc && !T, "There's no route table named as the records name it for the public subnet", "It's there.", "cloudctl rtb list on the file server."),
    C("noroute", !!T && G && G.vpc === P.vpc && !(d && d.target === P.igw), "The public subnet's route table has no default route to the internet gateway", "It has one.", "cloudctl rtb show " + P.rtPub + " on the file server."),
    C("assoc", !!T && !!d && d.target === P.igw && G && G.vpc === P.vpc && (T.assoc || []).indexOf(P.pub.name) < 0, "The public subnet isn't associated with its route table: it still uses the VPC's main table, which has only the local route", "It's associated.", "cloudctl subnet list on the file server: the ROUTE TABLE column.")];
}
/* the security groups: exactly the records' rules, nothing more */
const has9 = function (G, proto, port, source) { return !!G && G.rules.some(function (r) { return r.proto === proto && r.from === port && r.to === port && r.source === source; }); };
const extra9 = function (G, keep) { return !!G && G.rules.some(function (r) { return !keep.some(function (k) { return r.proto === k[0] && r.from === k[1] && r.to === k[1] && r.source === k[2]; }); }); };
function sg9Causes(sim, v) {
  const P = P9(v), Cl = CLD(sim), W = Cl.sgs[P.sgWeb], D = Cl.sgs[P.sgDb];
  const wk = [["tcp", 443, "0.0.0.0/0"], ["tcp", 22, P.campus]], dk = [["tcp", P.dbPort, P.sgWeb], ["tcp", 22, P.campus]];
  return [C("noweb", !W, "There's no security group named as the records name the web front's", "It's there.", "cloudctl sg list on the file server."),
    C("nodb", !!W && !D, "There's no security group named as the records name the database's", "It's there.", "cloudctl sg list on the file server."),
    C("web443", !!W && !!D && !has9(W, "tcp", 443, "0.0.0.0/0"), "The web front's group doesn't let HTTPS in from anywhere: the customers couldn't reach the site", "HTTPS is let in from anywhere.", "cloudctl sg show " + P.sgWeb + " on the file server."),
    C("webssh", !!W && !!D && has9(W, "tcp", 443, "0.0.0.0/0") && !has9(W, "tcp", 22, P.campus), "The web front's group doesn't let SSH in from the campus's block", "SSH comes in from the campus.", "cloudctl sg show " + P.sgWeb + " on the file server."),
    C("webopen", !!W && !!D && has9(W, "tcp", 443, "0.0.0.0/0") && has9(W, "tcp", 22, P.campus) && extra9(W, wk), "The web front's group lets in more than the records ask for", "Nothing more.", "cloudctl sg show " + P.sgWeb + " on the file server."),
    C("dbport", !!W && !!D && !has9(D, "tcp", P.dbPort, P.sgWeb), "The database's group doesn't let its port in from the web front's group (the group itself as the source, so it follows the server wherever its address goes)", "Its port comes in from the web front's group.", "cloudctl sg show " + P.sgDb + " on the file server."),
    C("dbssh", !!W && !!D && has9(D, "tcp", P.dbPort, P.sgWeb) && !has9(D, "tcp", 22, P.campus), "The database's group doesn't let SSH in from the campus's block", "SSH comes in from the campus.", "cloudctl sg show " + P.sgDb + " on the file server."),
    C("dbopen", !!W && !!D && has9(D, "tcp", P.dbPort, P.sgWeb) && has9(D, "tcp", 22, P.campus) && extra9(D, dk), "The database's group lets in more than the records ask for", "Nothing more.", "cloudctl sg show " + P.sgDb + " on the file server.")];
}
/* both servers running from the agency's images, each in its subnet and its group; a public address on the web front only */
function inst9Causes(sim, v) {
  const P = P9(v), w = instOf(sim, P.web), d = instOf(sim, P.db), name = function (i) { return i === w ? "the web front" : "the database"; };
  const img = [w, d].find(function (i, k) { return i && i.image !== (k ? P.imgDb : P.imgWeb); }) || null, sub = !img && [w, d].find(function (i, k) { return i && i.subnet !== (k ? P.priv.name : P.pub.name); }) || null;
  const grp = !img && !sub && [w, d].find(function (i, k) { return i && i.sgs.join() !== (k ? P.sgDb : P.sgWeb); }) || null;
  return [C("noweb", !w, "There's no running server named as the records name the web front", "It's running.", "cloudctl instance list on the file server."),
    C("nodb", !!w && !d, "There's no running server named as the records name the database", "It's running.", "cloudctl instance list on the file server."),
    C("image", !!w && !!d && !!img, img ? Cap(name(img)) + " isn't launched from its own image" : "A server isn't launched from its own image", "Each is from its own image.", "cloudctl instance show on the file server: image."),
    C("subnet", !!w && !!d && !!sub, sub ? Cap(name(sub)) + " isn't in its subnet" : "A server isn't in its subnet", "Each is in its own subnet.", "cloudctl instance list on the file server: the SUBNET column."),
    C("group", !!w && !!d && !!grp, grp ? Cap(name(grp)) + " isn't in its own security group alone" : "A server isn't in its own group alone", "Each is in its own group.", "cloudctl instance list on the file server: the GROUPS column."),
    C("webpub", !!w && !!d && !img && !sub && !grp && !w.pub, "The web front has no public address: nothing on the internet could reach it", "It has one.", "cloudctl instance list on the file server: the PUBLIC IP column."),
    C("dbpub", !!w && !!d && !img && !sub && !grp && !!w.pub && !!d.pub, "The database has a public address: it's meant to be reached only from inside", "Only the web front has one.", "cloudctl instance list on the file server: the PUBLIC IP column.")];
}
/* the cloud's side of the VPN: the gateway attached, Rafiki's customer gateway at the edge router's address, the connection carrying the campus */
function vgw9Causes(sim, v) {
  const P = P9(v), Cl = CLD(sim), G = Cl.vgws[P.vgw], K = Cl.cgws[P.cgw], V = Cl.vpns[P.vpn];
  return [C("none", !G, "There's no VPN gateway named as the records name it", "It's there.", "cloudctl vgw list on the file server."),
    C("detached", !!G && G.vpc !== P.vpc, "The VPN gateway isn't attached to the VPC", "It's attached.", "cloudctl vgw list on the file server: " + P.vgw + " " + (G && G.vpc ? "attached to " + G.vpc : "(detached)") + "."),
    C("nocgw", !!G && G.vpc === P.vpc && !K, "There's no customer gateway named as the records name it", "It's there.", "cloudctl cgw list on the file server."),
    C("cgwip", !!K && G && G.vpc === P.vpc && K.ip !== P.cgwIp, "The customer gateway isn't the address the edge router's tunnel starts from: the provider would expect Rafiki somewhere it isn't", "It's the edge router's address.", "cloudctl cgw list on the file server: " + P.cgw + " " + (K ? K.ip : "") + "; show interfaces tunnel 1 on the edge router: Tunnel source."),
    C("novpn", !!K && K.ip === P.cgwIp && G && G.vpc === P.vpc && !V, "There's no VPN connection named as the records name it", "It's there.", "cloudctl vpn list on the file server."),
    C("ends", !!V && (V.vgw !== P.vgw || V.cgw !== P.cgw), "The VPN connection doesn't join the records' VPN gateway and customer gateway", "It joins them.", "cloudctl vpn show " + P.vpn + " on the file server."),
    C("route", !!V && V.vgw === P.vgw && V.cgw === P.cgw && V.routes.join() !== P.campus, "The VPN connection's static route isn't the campus's block alone: the provider wouldn't send the replies for the campus into the tunnel", "It carries the campus.", "cloudctl vpn show " + P.vpn + " on the file server: static routes.")];
}
/* both subnets' route tables send the campus to the VPN gateway; the private one has no way to the internet gateway */
function rtv9Causes(sim, v) {
  const P = P9(v), Cl = CLD(sim), T2 = Cl.rtbs[P.rtPriv], G = Cl.vgws[P.vgw], up = !!G && G.vpc === P.vpc;
  const pubOk = viaVgw(sim, v, P.pub.name), T = CLX.rtbFor(Cl, P.priv.name), igwPriv = !!T && T.routes.some(function (r) { return !!Cl.igws[r.target]; });
  return [C("novgw", !up, "There's no VPN gateway on the VPC yet for a route to point at", "There is.", "cloudctl vgw list on the file server."),
    C("pub", up && !pubOk, "The public subnet's route table has no route for the campus to the VPN gateway: the web front's replies to the campus would head for the internet", "It has one.", "cloudctl rtb show " + P.rtPub + " on the file server."),
    C("nortb", up && pubOk && !T2, "There's no route table named as the records name it for the private subnet", "It's there.", "cloudctl rtb list on the file server."),
    C("priv", up && pubOk && !!T2 && !(T2.routes.some(function (r) { return r.dest === P.campus && r.target === P.vgw; })), "The private subnet's route table has no route for the campus to the VPN gateway", "It has one.", "cloudctl rtb show " + P.rtPriv + " on the file server."),
    C("assoc", up && pubOk && !!T2 && T2.routes.some(function (r) { return r.dest === P.campus && r.target === P.vgw; }) && (T2.assoc || []).indexOf(P.priv.name) < 0, "The private subnet isn't associated with its route table: it still uses the main table", "It's associated.", "cloudctl subnet list on the file server: the ROUTE TABLE column."),
    C("igw", up && pubOk && viaVgw(sim, v, P.priv.name) && igwPriv, "The private subnet's route table has a way to the internet gateway: it isn't private any more", "It has none.", "cloudctl rtb show " + P.rtPriv + " on the file server.")];
}
/* the edge router's Tunnel1 up to the provider: as the provider's settings say, from the address the provider expects */
function tun9Causes(sim, v) {
  const P = P9(v), f = t9If(sim), t = t9St(sim), w = t ? t.why : null, cfgOk = !!f && f.ip === P.inside.ours && f.mask === P.inside.mask && (f.src || "").replace(/^GigabitEthernet/, "Gi") === P.tunSrc && f.dst === P.endpoint && !f.shutdown;
  const prot = cfgOk && f.mode === "ipsec" && !!f.prot;
  return [C("none", !f, "The edge router has no Tunnel1", "It has one.", "show ip interface brief on the edge router."),
    C("addr", !!f && (f.ip !== P.inside.ours || f.mask !== P.inside.mask), "Tunnel1 isn't on the edge router's inside address as the provider gives it", "It's on Rafiki's inside address.", "show ip interface brief on the edge router: Tunnel1 " + (f && f.ip ? f.ip : "unassigned") + "."),
    C("src", !!f && f.ip === P.inside.ours && f.mask === P.inside.mask && (f.src || "").replace(/^GigabitEthernet/, "Gi") !== P.tunSrc, "Tunnel1 doesn't start from the edge router's provider A line, the address the customer gateway names", "It starts there.", "show interfaces tunnel 1 on the edge router: Tunnel source."),
    C("dst", !!f && f.ip === P.inside.ours && f.mask === P.inside.mask && (f.src || "").replace(/^GigabitEthernet/, "Gi") === P.tunSrc && f.dst !== P.endpoint, "Tunnel1 isn't aimed at the provider's outside address", "It's aimed there.", "show interfaces tunnel 1 on the edge router: destination."),
    C("shut", !!f && f.ip === P.inside.ours && (f.src || "").replace(/^GigabitEthernet/, "Gi") === P.tunSrc && f.dst === P.endpoint && !!f.shutdown, "Tunnel1 is shut", "It's open.", "show ip interface brief on the edge router: Tunnel1 administratively down."),
    C("noprot", cfgOk && !prot, "Tunnel1 isn't an IPsec tunnel protected by a profile", "It is.", "show interfaces tunnel 1 on the edge router: Tunnel protocol/transport, Tunnel protection."),
    C("far", prot && w === "far", "The provider hears nothing it expects: no VPN connection there names a customer gateway at the address Tunnel1 starts from", "The provider answers.", "show crypto isakmp sa on the edge router: MM_NO_STATE; cloudctl vpn show on the file server."),
    C("policy", prot && w === "ike-policy", "None of the edge router's ISAKMP policies matches the provider's settings (encryption, integrity, authentication, group)", "One matches.", "show crypto isakmp policy on the edge router; cloudctl vpn config on the file server; show crypto isakmp sa: MM_NO_STATE."),
    C("key", prot && /^ike-(nokey|key|farkey)$/.test(w || ""), "The edge router has no pre-shared key for the provider's address, or not the provider's key", "The keys match.", "show crypto isakmp sa on the edge router: " + (w === "ike-key" ? "MM_KEY_EXCH" : "MM_NO_STATE") + "."),
    C("ts", prot && /^ts/.test(w || ""), "The IPsec profile's transform set isn't the provider's", "It's the provider's.", "show crypto ipsec transform-set on the edge router; cloudctl vpn show on the file server: IPsec phase 2: no proposal chosen."),
    C("down", prot && !(t && t.up) && !/^(far|ike-|ts)/.test(w || ""), "Tunnel1 isn't up", "Tunnel1 is up, line protocol up.", "show interfaces tunnel 1 on the edge router: line protocol.")];
}
/* the edge router sends the VPC's block through the tunnel */
function rt9Causes(sim, v) {
  const P = P9(v), E = sim.d.edge.sw, st = (E.routes || []).find(function (r) { return r.net === P.net && r.mask === P.mask; }) || null, t = t9St(sim);
  const rt = RT.lookup(sim.rtView("edge"), P.net.replace(/\.0$/, ".10"), sim.rtLive("edge"));
  return [C("none", !st && !(rt && rt.iface === TUN9), "The edge router has no route for the VPC's block: it sends it out by its default route, onto the internet, where a private address goes nowhere", "It has one.", "show ip route " + P.net + " on the edge router: only the default route."),
    C("wrong", !!st && st.nh !== P.inside.provider && (st.iface || "").replace(/^Tunnel\s*/i, "Tunnel") !== TUN9, "The edge router's route for the VPC doesn't go through Tunnel1 (its next hop is the provider's inside address, or the tunnel itself)", "It goes through Tunnel1.", "show running-config | include ip route on the edge router."),
    C("down", !!st && !(t && t.up), "The route for the VPC is there, but Tunnel1 isn't up, so the route isn't in the table", "Tunnel1 is up.", "show ip route " + P.net + " on the edge router."),
    C("table", !!st && !!(t && t.up) && !(rt && rt.iface === TUN9), "The VPC's block doesn't go out of Tunnel1 by the edge router's table", "It does.", "show ip route " + P.net + " on the edge router.")];
}
/* from the service desk: the site at its public address, both servers' SSH at their private addresses through the tunnel */
function reach9Causes(sim, v) {
  const P = P9(v), w = instOf(sim, P.web), d = instOf(sim, P.db), tc = function (ip, port) { return ip ? sim.route("sd1", ip, { proto: "tcp", port: port, sport: 50000 + port }) : { fail: "none" }; };
  const a = tc(w && w.pub, 443), b = tc(w && w.ip, 22), c = tc(d && d.ip, 22), ok = function (r) { return !r.fail && !!r.cloudDev; };
  return [C("noinst", !w || !d, "The servers aren't both running yet: there's nothing to reach from the service desk", "Both are running.", "cloudctl instance list on the file server."),
    C("site", !!w && !!d && !ok(a), "From the service desk PC, the web front's site doesn't answer at its public address", "It answers.", "curl -kI https://" + (w && w.pub ? w.pub : "<its public address>") + " from the service desk PC: it times out."),
    C("webssh", !!w && !!d && ok(a) && !ok(b), "From the service desk PC, the web front doesn't answer SSH at its private address", "It answers.", "ssh ubuntu@" + (w ? w.ip : "") + " from the service desk PC: Connection timed out."),
    C("dbssh", !!w && !!d && ok(a) && ok(b) && !ok(c), "From the service desk PC, the database doesn't answer SSH at its private address", "It answers.", "ssh ubuntu@" + (d ? d.ip : "") + " from the service desk PC: Connection timed out.")];
}
/* from the internet (the field laptop at a customer's): the web front's SSH and the database stay closed */
function closed9Causes(sim, v) {
  const P = P9(v), w = instOf(sim, P.web), d = instOf(sim, P.db), tc = function (ip, port) { return ip ? sim.route("rlap", ip, { proto: "tcp", port: port, sport: 50000 + port }) : { fail: "none" }; }, open = function (r) { return !r.fail && !!r.cloudDev; };
  return [C("noinst", !w || !d, "The servers aren't both running yet: there's nothing to try from the internet", "Both are running.", "cloudctl instance list on the file server."),
    C("webssh", !!w && !!d && open(tc(w.pub, 22)), "From the field laptop, out on the internet, the web front answers SSH at its public address", "It doesn't.", "ssh ubuntu@" + (w && w.pub ? w.pub : "") + " from the field laptop: it answers."),
    C("db", !!w && !!d && !open(tc(w.pub, 22)) && !!d.pub && (open(tc(d.pub, 22)) || open(tc(d.pub, P.dbPort))), "From the field laptop, out on the internet, the database answers at a public address", "It doesn't.", "cloudctl instance list on the file server: the PUBLIC IP column.")];
}
/* everyone still works; the branch's backup tunnel still up */
function works9Causes(sim, v) {
  const b = (sim.tunnels().edge || {})[TUN] || null;
  return works6Causes(sim, v).concat([C("branch", !(b && b.up), "The branch's backup tunnel isn't up any more: its IKE policy or its profile was changed for the cloud's", "It's still up.", "show crypto isakmp sa on the edge router: the branch's line.")]);
}
function saved9Causes(sim) {
  const st = sim.d.edge.sw.startup, savedTun = !!(st && st.ifs && st.ifs[TUN9]);
  return [C("tun", !!t9If(sim) && !savedTun, "The edge router's saved configuration has no Tunnel1: a power cut would take the cloud's tunnel with it", "Tunnel1 is saved.", "show startup-config | section Tunnel1 on the edge router: nothing."),
    C("edge", unsaved(sim.d.edge.sw), "The edge router hasn't been saved since its last change", "It's saved.", "show startup-config on the edge router: it's not what's running.")];
}
const cloudLines9 = function (v) {
  const P = P9(v);
  return ["vpc create " + P.vpc + " --cidr " + P.cidr, "subnet create " + P.pub.name + " --vpc " + P.vpc + " --cidr " + P.pub.cidr, "subnet create " + P.priv.name + " --vpc " + P.vpc + " --cidr " + P.priv.cidr,
    "igw create " + P.igw, "igw attach " + P.igw + " --vpc " + P.vpc, "rtb create " + P.rtPub + " --vpc " + P.vpc, "rtb route add " + P.rtPub + " --dest 0.0.0.0/0 --target " + P.igw, "rtb associate " + P.rtPub + " --subnet " + P.pub.name,
    "sg create " + P.sgWeb + " --vpc " + P.vpc, "sg rule add " + P.sgWeb + " --proto tcp --port 443 --source 0.0.0.0/0", "sg rule add " + P.sgWeb + " --proto tcp --port 22 --source " + P.campus,
    "sg create " + P.sgDb + " --vpc " + P.vpc, "sg rule add " + P.sgDb + " --proto tcp --port " + P.dbPort + " --source " + P.sgWeb, "sg rule add " + P.sgDb + " --proto tcp --port 22 --source " + P.campus,
    "instance launch " + P.web + " --image " + P.imgWeb + " --subnet " + P.pub.name + " --sg " + P.sgWeb + " --public-ip", "instance launch " + P.db + " --image " + P.imgDb + " --subnet " + P.priv.name + " --sg " + P.sgDb,
    "vgw create " + P.vgw, "vgw attach " + P.vgw + " --vpc " + P.vpc, "cgw create " + P.cgw + " --ip " + P.cgwIp, "vpn create " + P.vpn + " --vgw " + P.vgw + " --cgw " + P.cgw + " --route " + P.campus,
    "rtb route add " + P.rtPub + " --dest " + P.campus + " --target " + P.vgw, "rtb create " + P.rtPriv + " --vpc " + P.vpc, "rtb route add " + P.rtPriv + " --dest " + P.campus + " --target " + P.vgw, "rtb associate " + P.rtPriv + " --subnet " + P.priv.name,
    "vpn config " + P.vpn].map(function (l) { return "cloudctl " + l; });
};
const edgeLines9 = function (v) {
  const P = P9(v);
  return ["crypto isakmp policy " + P.policy, "encryption aes 256", "hash sha384", "authentication pre-share", "group 20", "lifetime 28800", "exit", "crypto isakmp key " + P.keys[0] + " address " + P.endpoint,
    "crypto ipsec transform-set " + P.ts + " esp-gcm 256", "mode tunnel", "exit", "crypto ipsec profile " + P.prof, "set transform-set " + P.ts, "exit",
    "interface " + TUN9, "description " + P.desc, "ip address " + P.inside.ours + " " + P.inside.mask, "tunnel source " + P.tunSrc, "tunnel destination " + P.endpoint, "tunnel mode ipsec ipv4", "tunnel protection ipsec profile " + P.prof, "exit",
    "ip route " + P.net + " " + P.mask + " " + P.inside.provider];
};
const EJ9 = {
  id: "EN-J9", level: "enterprise", title: "The ticket system moves to a cloud VPC: subnets, gateways, security groups, and a VPN for the network team",
  already: ["works", "saved"],
  start(seed) {
    const b = EJ8.start(seed), sim = b.sim;
    for (const a of EJ8.solve(b.v)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    cloudKit(sim.net); sim.cli = {};
    return { sim: sim, v: Object.assign({}, b.v, { runs: sim.net.extra.runs || 0 }) };
  },
  brief(v) { return { quote: "The ticket system's moving off that old box in the corner and into the cloud. The agency's built it; it's ready to go. Customers need the site from anywhere. The database stays private: only the site talks to it, and my network team gets at both servers through a VPN of our own, not over the internet.", from: "Rafiki, owner" }; },
  mason: "Build it the way you'd build a building: the walls first (the VPC and its subnets), then the doors and the roads (the gateways and the route tables), then the locks (the security groups), then move the servers in. Every subnet's route table has to know the way back to whoever's talking to it. The router's end of the VPN takes the provider's settings exactly as they give them, and leaves the branch's tunnel alone.",
  limits: function (v) {
    const p = v.plan, P = P9(v), W = FWR(v);
    return ["Rafiki's account is with " + P.provider + ", region " + P.region + ". Its command-line tool, cloudctl, is on the file server, signed in for the network team: SSH to the file server from the service desk PC (" + p.srv.fsrv.ip + "; " + p.srv.user + ", password " + p.srv.pw + "). cloudctl help lists what it does.",
      "The VPC " + P.vpc + " on " + P.cidr + "; its subnets " + P.pub.name + " (" + P.pub.cidr + ", the web front's) and " + P.priv.name + " (" + P.priv.cidr + ", the database's). The internet gateway " + P.igw + "; the route tables " + P.rtPub + " and " + P.rtPriv + ".",
      "The security groups " + P.sgWeb + " (HTTPS from anywhere; SSH from the campus, " + P.campus + ") and " + P.sgDb + " (the database's port, " + P.dbPort + ", from the web front's group only; SSH from the campus). Nothing else let in.",
      "The servers " + P.web + " (from the image " + P.imgWeb + ", with a public address) and " + P.db + " (from " + P.imgDb + ", no public address). They take the network team's SSH key, never a password.",
      "The VPN: the VPN gateway " + P.vgw + ", the customer gateway " + P.cgw + " (the edge router's provider A address, where its tunnels start), the connection " + P.vpn + " carrying the campus's " + P.campus + ". On the edge router, by SSH from the service desk PC at " + W.out.edgeIp + " (user " + p.user + ", password " + p.userPw + ", enable " + p.secret + "): ISAKMP policy " + P.policy + ", the transform set " + P.ts + ", the profile " + P.prof + ", " + TUN9 + " (described " + P.desc + "), with the provider's settings from cloudctl vpn config. Saved."];
  },
  reqs: [
    { id: "vpc", text: "The VPC is made, on the records' block", causes: vpc9Causes,
      ok: function () { return "The VPC is there."; }, rung1: function () { return "cloudctl vpc list on the file server."; }, rung2: function () { return "A VPC is a private network of your own inside the provider's: its block must be private and overlap nothing it will ever be joined to."; } },
    { id: "subnets", text: "Its two subnets, as the records give them", causes: sub9Causes,
      ok: function () { return "Both subnets are there."; }, rung1: function () { return "cloudctl subnet list on the file server."; }, rung2: function () { return "Subnets carve the VPC's block into pieces, each inside the VPC's and none overlapping: where a server goes decides what it can reach and what can reach it."; } },
    { id: "inet", text: "The public subnet reaches the internet: an internet gateway attached, its route table's default route to it, the subnet associated", causes: inet9Causes,
      ok: function () { return "The public subnet's way out is there."; }, rung1: function () { return "cloudctl igw list, cloudctl rtb show and cloudctl subnet list on the file server."; }, rung2: function () { return "A subnet is public only because its route table sends the internet to an internet gateway attached to its VPC. A subnet with no table of its own uses the main one."; } },
    { id: "sgs", text: "The security groups let in what the records ask for, and nothing else", causes: sg9Causes,
      ok: function () { return "Both groups are right."; }, rung1: function () { return "cloudctl sg show, for each group, on the file server."; }, rung2: function () { return "A security group lets in only what a rule names: protocol, port and source. Least privilege: name the source as narrowly as the job allows, a group where the source is a server."; } },
    { id: "inst", text: "Both servers are running, each from its image, in its subnet and its group; only the web front has a public address", causes: inst9Causes,
      ok: function () { return "Both servers are running where they belong."; }, rung1: function () { return "cloudctl instance list on the file server."; }, rung2: function () { return "Where a server is launched, and with what, can't be changed once it's running: terminate it and launch it again."; } },
    { id: "vgw", text: "The VPN on the cloud's side: a VPN gateway attached, Rafiki's customer gateway, the connection carrying the campus", causes: vgw9Causes,
      ok: function () { return "The cloud's side of the VPN is there."; }, rung1: function () { return "cloudctl vgw list, cloudctl cgw list and cloudctl vpn show on the file server."; }, rung2: function () { return "The provider's end needs three things: its own gateway on the VPC, where to find your router (the address your tunnel starts from), and which of your networks lie behind it."; } },
    { id: "rtvpn", text: "Both subnets' route tables send the campus to the VPN gateway; the private subnet has no way to the internet", causes: rtv9Causes,
      ok: function () { return "Both tables send the campus to the VPN gateway."; }, rung1: function () { return "cloudctl rtb show, for each table, on the file server."; }, rung2: function () { return "A reply goes wherever the server's own route table sends it: every subnet that answers the campus needs the campus in its table, pointing at the VPN gateway."; } },
    { id: "tunnel", text: "The edge router's Tunnel1 is up to the provider, with the provider's settings", causes: tun9Causes,
      ok: function () { return "Tunnel1 is up: QM_IDLE, line protocol up."; }, rung1: function () { return "show crypto isakmp sa and show interfaces tunnel 1 on the edge router; cloudctl vpn show on the file server."; }, rung2: function () { return "A tunnel comes up in order: a way to the far end, IKE (a matching policy and the same key), then IPsec (the same transform set). Each end stops at the first thing that doesn't match, and says so."; } },
    { id: "route", text: "The edge router sends the VPC's block through the tunnel", causes: rt9Causes,
      ok: function () { return "The VPC goes out of Tunnel1."; }, rung1: function () { return "show ip route on the edge router."; }, rung2: function () { return "A route through a tunnel needs the tunnel up: its next hop is on the tunnel's own network."; } },
    { id: "reach", text: "From the service desk: the site answers at its public address, and both servers answer SSH at their private addresses", causes: reach9Causes,
      ok: function () { return "The site answers; both servers answer SSH through the tunnel."; }, rung1: function () { return "curl and ssh from the service desk PC."; }, rung2: function () { return "A cloud server that answers SSH with \"Permission denied (publickey)\" has been reached: it only wants its key. A timeout means something on the way, or the way back, stopped it."; } },
    { id: "closed", text: "From the internet: the web front's SSH and the database stay closed", causes: closed9Causes,
      ok: function () { return "Nothing but the site answers from the internet."; }, rung1: function () { return "ssh and curl from the field laptop."; }, rung2: function () { return "From the internet, a server is only as closed as its group and its address make it."; } },
    { id: "works", text: "Everyone at HQ, the branch and the shop still works, pings answered; the branch's backup tunnel still up", causes: works9Causes,
      ok: function () { return "Every PC is online; the branch's tunnel is still up."; }, rung1: function () { return "ping 8.8.8.8 from each PC; show crypto isakmp sa on the edge router."; }, rung2: function () { return "A router can hold several ISAKMP policies and profiles at once: each tunnel finds the one that matches its far end."; } },
    { id: "saved", text: "The edge router is saved", causes: saved9Causes,
      ok: function () { return "Saved."; }, rung1: function () { return "show startup-config on the edge router."; }, rung2: function () { return "What isn't saved is gone at the next power cut. The cloud keeps what it's told at once."; } }
  ],
  solve(v) {
    const p = v.plan, W = FWR(v), out = [], s = function (l) { out.push({ t: "cmd", dev: "sd1", line: l }); };
    ["ssh " + p.srv.user + "@" + p.srv.fsrv.ip, p.srv.pw].concat(cloudLines9(v), ["exit"]).forEach(s);
    ["ssh " + p.user + "@" + W.out.edgeIp, p.userPw, "enable", p.secret, "configure terminal"].concat(edgeLines9(v), ["end", "copy running-config startup-config", "", "exit"]).forEach(s);
    return out;
  },
  answer(v) {
    const p = v.plan, P = P9(v), W = FWR(v);
    return ["SSH to the file server from the service desk PC, then cloudctl: " + cloudLines9(v).map(function (l) { return l.replace(/^cloudctl /, ""); }).join("; ") + ".",
      "SSH to the edge router (" + W.out.edgeIp + "): " + edgeLines9(v).filter(function (l) { return l !== "exit"; }).join("; ") + "; save. The key is the one cloudctl vpn config prints.",
      "Prove it from the service desk PC: curl -kI https://<the web front's public address>; ssh ubuntu@<each private address> (Permission denied (publickey) is the answer you want). From the field laptop: ssh to the web front's public address times out."];
  },
  summary(v) { return ["The ticket system runs in Rafiki's own VPC: a public subnet for the web front, a private one for the database, the provider's network doing the routing that the campus's switches do at home.", "A subnet is public only because its route table sends the internet to an internet gateway; the database's has none, and the database has no public address.", "Security groups let in only what a rule names, and keep track of each conversation, so replies need no rule: HTTPS from anywhere to the site, the database's port only from the web front's group, SSH only from the campus.", "The network team reaches both servers over a site-to-site VPN from the edge router to the provider's VPN gateway: a second ISAKMP policy, key, transform set and profile beside the branch's, and every subnet's route table sending the campus back to the VPN gateway.", "A cloud server answers SSH with Permission denied (publickey) to anyone without its key: reached, but not let in."]; }
};


/* ------------------------------------------------------------ EN-J10, the data hall's spine and leaf */
/* the plan approved 24 November 2026 ("the data centre's spine and leaf"): the basement under HQ fitted out as a small data hall for
   customers' servers. Two spine switches and three leaf switches, every leaf joined to both spines and nothing across a tier, every link
   routed and in OSPF, so every path is in use and losing a spine cuts nobody off; leaf 1 the border leaf, joined to core switch 1 */
const DCP = function (v) { return v.plan.dc; };
const DCSW = DC_SPINES.concat(DC_LEAVES);
const dcSay = function (sim, id) { return String(sim.d[id].label).replace(/^[A-Z](?=[a-z])/, function (m) { return m.toLowerCase(); }); };   /* "spine switch 1", "VM host 1", "core switch 1" */
const tierOf = function (id) { return DC_SPINES.indexOf(id) >= 0 ? "spine" : DC_LEAVES.indexOf(id) >= 0 ? "leaf" : null; };
const dcCab = function (sim, a, b) { return sim.net.cables.filter(function (c) { return c.kind === "cat6" && ((c.a.dev === a && c.b.dev === b) || (c.a.dev === b && c.b.dev === a)); }); };
const dcEnd = function (c, dev) { return c.a.dev === dev ? c.a.port : c.b.port; };
/* every routed end the records give: both ends of each fabric link and of the border, and each leaf's server port */
const ends10 = function (P) {
  const out = [];
  P.links.concat([P.border]).forEach(function (l) { out.push({ id: l.a, port: l.ap, ip: l.ia, mask: l.mask, desc: l.da, far: l.b }, { id: l.b, port: l.bp, ip: l.ib, mask: l.mask, desc: l.db, far: l.a }); });
  P.srv.forEach(function (S) { out.push({ id: S.leaf, port: S.port, ip: S.gw, mask: S.mask, desc: S.desc, far: S.host }); });
  return out;
};
/* a switch's ports with something the records put on them; every other port is a spare, and shut */
const used10 = function (P, id) { return ends10(P).filter(function (e) { return e.id === id; }).map(function (e) { return +e.port; }); };
const spare10 = function (sim, P, id) { const u = used10(P, id), out = []; for (let k = 1; k <= 28; k++) if (u.indexOf(k) < 0 && !sim.d[id].sw.ports["GigabitEthernet0/" + k].shutdown) out.push(k); return out; };
function rack10Causes(sim, v) {
  const s = DC_SPINES.find(function (id) { return sim.d[id].boxed; }), l = DC_LEAVES.find(function (id) { return sim.d[id].boxed; });
  return [C("spine", !!s, (s ? Cap(dcSay(sim, s)) : "A spine switch") + " is still in its box", "Both spine switches are racked in the data hall's middle rack.", "The work order's van list: " + (s ? dcSay(sim, s) : "a spine switch") + ", in its box."),
    C("leaf", !!l, (l ? Cap(dcSay(sim, l)) : "A leaf switch") + " is still in its box", "Every leaf switch is racked at the top of its rack.", "The van list: " + (l ? dcSay(sim, l) : "a leaf switch") + ", in its box.")];
}
/* each switch set up as every switch here: named, locked, SSH only, routing on, its spares shut */
function setup10Causes(sim, v) {
  const p = v.plan, P = DCP(v), up = DCSW.filter(function (id) { return !sim.d[id].boxed; });
  const k = function (id) { const w = sim.d[id].sw, u = (w.users || {})[p.user]; return { name: w.hostname !== P.sw[id].host, secret: !w.enableSecret || !pwOk(w.enableSecret, p.secret), console: !w.con.password || !pwOk(w.con.password, p.console) || w.con.login !== "password",
    ssh: !w.domain || !(w.rsa >= 768) || !u || !pwOk(u, p.userPw) || w.vty.login !== "local" || w.vty.transport !== "ssh", routing: !w.routing, spare: spare10(sim, P, id).length > 0 }; };
  const K = {}; up.forEach(function (id) { K[id] = k(id); });
  const f = function (key) { return up.find(function (id) { return K[id][key]; }) || null; }, box = DCSW.find(function (id) { return sim.d[id].boxed; });
  const n = f("name"), s = f("secret"), c = f("console"), h = f("ssh"), r = f("routing"), sp = f("spare"), W = function (id, d) { return id ? Cap(dcSay(sim, id)) : d; };
  return [C("boxed", !!box, (box ? Cap(dcSay(sim, box)) : "A switch") + " is still in its box: there's nothing to set up yet", "All five are out of their boxes.", "The van list."),
    C("name", !!n, W(n, "A switch") + " isn't named as the records say", "Each is named as the records say.", n ? "The prompt on " + dcSay(sim, n) + " says " + sim.d[n].sw.hostname + "." : "The prompt on each switch."),
    C("secret", !!s, W(s, "A switch") + "'s enable secret isn't the campus's", "Each has the campus's enable secret.", "show running-config on " + (s ? dcSay(sim, s) : "each switch") + ": the enable secret."),
    C("console", !!c, W(c, "A switch") + "'s console doesn't ask for the campus's console password", "Each console asks for it.", "show running-config on " + (c ? dcSay(sim, c) : "each switch") + ": line con 0."),
    C("ssh", !!h, W(h, "A switch") + "'s remote logins aren't SSH only with the campus's local user (a domain, keys, the user, login local, transport input ssh)", "SSH only, with the campus's user, on each.", "show running-config on " + (h ? dcSay(sim, h) : "each switch") + ": line vty 0 15, the username, ip domain-name; show ip ssh."),
    C("routing", !!r, W(r, "A switch") + " doesn't route: a layer 3 switch routes only once it's told to, and every link in this fabric is routed", "Routing is on, on each.", "show ip route on " + (r ? dcSay(sim, r) : "each switch") + ": the default gateway, not a routing table."),
    C("spare", !!sp, W(sp, "A switch") + " has a port with nothing on it left open (port " + (sp ? spare10(sim, P, sp)[0] : "") + "): every port the records don't use is shut, as everywhere here", "Every spare port is shut.", "show interfaces status on " + (sp ? dcSay(sim, sp) : "each switch") + ": a port not in the records, not disabled.")];
}
/* the cables: every leaf to both spines on the records' ports, nothing across a tier, the border leaf to core switch 1, each host to its leaf */
function cable10Causes(sim, v) {
  const P = DCP(v), B = P.border, box = DCSW.find(function (id) { return sim.d[id].boxed; });
  const across = sim.net.cables.find(function (c) { const t = tierOf(c.a.dev); return !!t && t === tierOf(c.b.dev); }) || null;
  const miss = P.links.find(function (l) { return !dcCab(sim, l.a, l.b).length; }) || null;
  const wrong = P.links.find(function (l) { const c = dcCab(sim, l.a, l.b)[0]; return c && (dcEnd(c, l.a) !== l.ap || dcEnd(c, l.b) !== l.bp); }) || null;
  const bc = dcCab(sim, B.a, B.b)[0] || null, bw = !!bc && (dcEnd(bc, B.a) !== B.ap || dcEnd(bc, B.b) !== B.bp);
  const hm = P.srv.find(function (S) { return !dcCab(sim, S.leaf, S.host).length; }) || null;
  const hw = P.srv.find(function (S) { const c = dcCab(sim, S.leaf, S.host)[0]; return c && (dcEnd(c, S.leaf) !== S.port || dcEnd(c, S.host) !== "eno1"); }) || null;
  const all = P.links.concat([B]).map(function (l) { return dcCab(sim, l.a, l.b)[0]; }).concat(P.srv.map(function (S) { return dcCab(sim, S.leaf, S.host)[0]; })).filter(Boolean);
  const down = all.find(function (c) { return !sim.cableUp(c); }) || null, dn = down ? dcSay(sim, down.a.dev) + " (port " + down.a.port + ") and " + dcSay(sim, down.b.dev) + " (port " + down.b.port + ")" : "";
  return [C("boxed", !!box, (box ? Cap(dcSay(sim, box)) : "A switch") + " is still in its box: nothing can be plugged into it", "All five are racked.", "The van list."),
    C("across", !!across, across ? "A cable joins " + dcSay(sim, across.a.dev) + " to " + dcSay(sim, across.b.dev) + ": in a spine and leaf nothing joins two switches of the same tier" : "A cable joins two switches of the same tier", "Nothing joins two leaves or two spines.", "The Cable runs table: " + (across ? dcSay(sim, across.a.dev) + " to " + dcSay(sim, across.b.dev) : "a run between two of a kind") + "."),
    C("miss", !!miss, miss ? Cap(dcSay(sim, miss.b)) + " isn't joined to " + dcSay(sim, miss.a) + ": every leaf is joined to every spine" : "A leaf isn't joined to every spine", "Every leaf is joined to both spines.", "The Cable runs table: nothing between " + (miss ? dcSay(sim, miss.b) + " and " + dcSay(sim, miss.a) : "a leaf and a spine") + "."),
    C("ports", !!wrong, wrong ? "The run between " + dcSay(sim, wrong.a) + " and " + dcSay(sim, wrong.b) + " isn't on the records' ports (the spine's port " + wrong.ap + " to the leaf's port " + wrong.bp + ")" : "A fabric run isn't on the records' ports", "Every fabric run is on the records' ports.", "The Cable runs table: the run's two ends."),
    C("border", !bc, "The border leaf isn't joined to core switch 1: the hall is cut off from the campus", "Leaf switch 1 is joined to core switch 1.", "The Cable runs table: nothing between leaf switch 1 and core switch 1."),
    C("bports", bw, "The border run isn't on the records' ports (core switch 1's port " + B.ap + " to leaf switch 1's port " + B.bp + ")", "It's on the records' ports.", "The Cable runs table: the border run's two ends."),
    C("host", !!hm, (hm ? Cap(dcSay(sim, hm.host)) : "A VM host") + " isn't cabled to its own leaf switch", "Each VM host is cabled to its leaf.", "The Cable runs table: nothing between " + (hm ? dcSay(sim, hm.host) + " and " + dcSay(sim, hm.leaf) : "a host and its leaf") + "."),
    C("hports", !!hw, (hw ? Cap(dcSay(sim, hw.host)) : "A VM host") + "'s cable isn't on the records' ports (its port 1, eno1, to its leaf's port 1)", "Each host is on the records' ports.", "The Cable runs table: the host's run."),
    C("down", !!down, down ? "The run between " + dn + " has no link: a port at one end is shut" : "A run has no link: a port at one end is shut", "Every run has a link.", "The Cable runs table: No link; show interfaces status at each end.")];
}
/* every routed end on the records' address, described */
function routed10Causes(sim, v) {
  const P = DCP(v), E = ends10(P).filter(function (e) { return !sim.d[e.id].boxed; }).map(function (e) { return Object.assign({ p: sim.d[e.id].sw.ports["GigabitEthernet0/" + e.port] }, e); });
  const at = function (e, d) { return e ? Cap(dcSay(sim, e.id)) + "'s port " + e.port + " (to " + dcSay(sim, e.far) + ")" : d; };
  const sw = E.find(function (e) { return !e.p.routed; }) || null, ip = E.find(function (e) { return e.p.routed && (e.p.ip !== e.ip || e.p.mask !== e.mask); }) || null;
  const sh = E.find(function (e) { return e.p.routed && e.p.ip === e.ip && !!e.p.shutdown; }) || null, de = E.find(function (e) { return e.p.routed && e.p.ip === e.ip && String(e.p.desc || "").toUpperCase() !== e.desc; }) || null;
  const box = DCSW.find(function (id) { return sim.d[id].boxed; });
  return [C("boxed", !!box, (box ? Cap(dcSay(sim, box)) : "A switch") + " is still in its box", "All five are racked.", "The van list."),
    C("sw", !!sw, at(sw, "A port the records route") + " is still a switch port: every link in this fabric is routed, and a port takes an address only once it stops being a switch port", "Every end the records give is a routed port.", sw ? "show running-config on " + dcSay(sim, sw.id) + ": interface GigabitEthernet0/" + sw.port + " has no \"no switchport\"." : "show running-config on each switch."),
    C("ip", !!ip, at(ip, "A routed port") + " isn't on the records' address and mask" + (ip && ip.desc && /^HV/.test(ip.desc) ? " (its server network's first address)" : " (on a /30 the spine, or the core, takes the first usable address)"), "Every end is on the records' address.", ip ? "show ip interface brief on " + dcSay(sim, ip.id) + ": Gi0/" + ip.port + " " + (ip.p.ip || "unassigned") + "." : "show ip interface brief on each switch."),
    C("shut", !!sh, at(sh, "A routed port") + " is shut", "Every end is open.", sh ? "show ip interface brief on " + dcSay(sim, sh.id) + ": Gi0/" + sh.port + " administratively down." : "show ip interface brief on each switch."),
    C("desc", !!de, at(de, "A routed port") + " isn't described as the records say", "Every end is described.", de ? "show interfaces description on " + dcSay(sim, de.id) + ": Gi0/" + de.port + "." : "show interfaces description on each switch.")];
}
/* OSPF on every fabric link and the border: the campus's own neighbour causes, in the fabric's words */
const nbr10 = nbrCausesFor(function (p) { return p.dc.links.concat([p.dc.border]); });
function ospf10Causes(sim, v) { return nbr10(sim, v).map(function (c) { return Object.assign({}, c, { not: c.not.replace(/in the core/g, "in the fabric").replace(/of the core/g, "of the fabric") }); }); }
/* each leaf's server network advertised, passive towards its host; the campus learns all three through the border */
function srvnet10Causes(sim, v) {
  const P = DCP(v), R = sim.ospfAll(), f = function (S) { const X = R.routers[S.leaf]; return X ? X.ifs.find(function (q) { return q.name === "GigabitEthernet0/" + S.port; }) : null; };
  const noadv = P.srv.find(function (S) { return !f(S); }) || null, hello = P.srv.find(function (S) { const q = f(S); return q && !q.passive; }) || null;
  const learn = P.srv.find(function (S) { return !sim.learned("core1").some(function (r) { return r.net === S.net && r.mask === S.mask; }); }) || null;
  return [C("noadv", !!noadv, (noadv ? Cap(dcSay(sim, noadv.leaf)) + "'s server network (" + noadv.net + ")" : "A leaf's server network") + " isn't in OSPF: none of its network statements covers its port 1, so no other switch learns the way to that host", "Each leaf advertises its server network.", noadv ? "show ip ospf interface brief on " + dcSay(sim, noadv.leaf) + ": Gi0/" + noadv.port + " missing." : "show ip ospf interface brief on each leaf."),
    C("hello", !!hello, (hello ? Cap(dcSay(sim, hello.leaf)) + "'s port " + hello.port : "A leaf's server port") + " says OSPF hello to its host: anything on that server that answered could feed the fabric routes", "Each server port is passive.", hello ? "show ip protocols on " + dcSay(sim, hello.leaf) + ": Passive Interface(s)." : "show ip protocols on each leaf."),
    C("learn", !noadv && !!learn, "Core switch 1 hasn't learned " + (learn ? learn.net : "a server network") + ": the campus doesn't know the way to the hall's servers", "The campus learns all three.", "show ip route ospf on core switch 1: no " + (learn ? learn.net : "server network") + ".")];
}
/* each leaf to every other leaf's servers: two equal-cost paths, one through each spine */
function ecmp10Causes(sim, v) {
  const P = DCP(v), q = [];
  DC_LEAVES.forEach(function (l) { P.srv.forEach(function (S) { if (S.leaf !== l) q.push({ l: l, S: S }); }); });
  const use = function (x) { const w = sim.d[x.l]; return w.boxed || !w.sw.routing ? null : l3Route(sim.l3View(x.l), x.S.ip, sim.learned(x.l)); };
  const via = function (x, r) { const h = (r.paths || [{ nh: r.nh }]).map(function (k) { return k.nh; }); return DC_SPINES.filter(function (s) { return P.links.some(function (L) { return L.a === s && L.b === x.l && h.indexOf(L.ia) >= 0; }); }); };
  const none = q.find(function (x) { return !use(x); }) || null, st = q.find(function (x) { const r = use(x); return r && r.code === "S"; }) || null;
  const one = q.find(function (x) { const r = use(x); return r && r.code !== "S" && via(x, r).length < 2; }) || null;
  const say = function (x) { return x ? dcSay(sim, x.l) + " to " + x.S.net : "a leaf to another leaf's servers"; };
  return [C("none", !!none, Cap(say(none)) + ": no route at all", "Every leaf has a route to every other leaf's servers.", none ? "show ip route on " + dcSay(sim, none.l) + ": no " + none.S.net + "." : "show ip route on each leaf."),
    C("static", !!st, Cap(say(st)) + " goes by a static route: it beats OSPF (distance 1 against 110), takes one path only and never moves if that path fails", "Every route between the leaves is OSPF's.", st ? "show ip route on " + dcSay(sim, st.l) + ": S " + st.S.net + "." : "show ip route on each leaf."),
    C("one", !!one, Cap(say(one)) + " goes one way only: the two uplinks don't both reach it at the same cost (a link missing, down or out of OSPF, or a cost set on one)", "Each leaf has two equal paths, one through each spine.", one ? "show ip route " + one.S.net + " on " + dcSay(sim, one.l) + ": one next hop; show ip ospf interface brief: the Cost column." : "show ip route on each leaf.")];
}
/* the hosts reach their gateways, each other and the file server; the service desk reaches them */
const ok10 = function (s, a, ip) { const r = s.route(a, ip); return !r.fail && !!(r.local || r.routed); };
const pairs10 = function (s, P) { for (const A of P.srv) for (const B of P.srv) if (A !== B && !ok10(s, A.host, B.ip)) return [A, B]; return null; };
function reach10Causes(sim, v) {
  const p = v.plan, P = DCP(v), gw = P.srv.find(function (S) { return !ok10(sim, S.host, S.gw); }) || null, pr = !gw ? pairs10(sim, P) : null;
  const fs = !gw && !pr ? P.srv.find(function (S) { return !ok10(sim, S.host, p.srv.fsrv.ip); }) || null : null, sd = !gw && !pr && !fs ? P.srv.find(function (S) { return !ok10(sim, "sd1", S.ip); }) || null : null;
  const h = function (S, d) { return S ? dcSay(sim, S.host) : d; };
  return [C("gw", !!gw, Cap(h(gw, "a VM host")) + " gets no answer from its gateway (" + (gw ? dcSay(sim, gw.leaf) + "'s port 1, " + gw.gw : "its leaf's port 1") + ")", "Every host reaches its gateway.", gw ? "ping -c 4 " + gw.gw + " on " + dcSay(sim, gw.host) + "." : "ping each host's gateway from the host."),
    C("pair", !!pr, pr ? Cap(dcSay(sim, pr[0].host)) + " gets no answer from " + dcSay(sim, pr[1].host) + " (" + pr[1].ip + ")" : "A VM host gets no answer from another", "Every host reaches every other.", pr ? "ping -c 4 " + pr[1].ip + " on " + dcSay(sim, pr[0].host) + "; show ip route on its leaf." : "ping between the hosts."),
    C("fsrv", !!fs, Cap(h(fs, "a VM host")) + " gets no answer from the file server (" + p.srv.fsrv.ip + "): the hall and the campus don't know the way to each other", "Every host reaches the file server.", "ping -c 4 " + p.srv.fsrv.ip + " on " + h(fs, "a host") + "; show ip route on leaf switch 1 and core switch 1."),
    C("sd1", !!sd, "The service desk PC gets no answer from " + h(sd, "a VM host"), "The service desk reaches every host.", sd ? "ping " + sd.ip + " from the service desk PC; tracert to see where it stops." : "ping each host from the service desk PC.")];
}
/* either spine off (on a copy): every host still reaches every other */
const off10 = function (sim, id) { const s2 = copy5(sim), b4 = s2.links(); s2.net.devices[id].on = false; s2.relink(b4); return s2; };
function spine10Causes(sim, v) {
  const P = DCP(v), now = pairs10(sim, P), r = DC_SPINES.map(function (s) { return now ? null : pairs10(off10(sim, s), P); });
  const say = function (x, s) { return x ? "With " + s + " off, " + dcSay(sim, x[0].host) + " can't reach " + dcSay(sim, x[1].host) + ": every leaf has to reach the other spine by a link that's up and in OSPF" : "With " + s + " off, a host can't reach another"; };
  return [C("now", !!now, "The hosts don't all reach each other yet, with both spines on: a spine's failure can't be tried until they do", "Every host reaches every other with both spines on.", "ping between the hosts."),
    C("s1", !!r[0], say(r[0], "spine switch 1"), "With spine switch 1 off, every host still reaches every other.", "From spine switch 1's console, shut its three fabric ports (interface range gi0/1 - 3, shutdown), ping between the hosts and read show ip route on each leaf; then no shutdown."),
    C("s2", !!r[1], say(r[1], "spine switch 2"), "With spine switch 2 off, every host still reaches every other.", "From spine switch 2's console, shut its three fabric ports (interface range gi0/1 - 3, shutdown), ping between the hosts and read show ip route on each leaf; then no shutdown.")];
}
function saved10Causes(sim) {
  return DCSW.concat(["core1"]).map(function (id) { return C("unsaved-" + id, unsaved(sim.d[id].sw), Cap(dcSay(sim, id)) + " hasn't been saved: a power cut takes the changes away", "All six are saved.", "show startup-config on " + dcSay(sim, id) + ": it's not what's running."); });
}
/* each switch's lines from its console: the name and locks, routing, its routed ports, OSPF, the spares shut */
const swLines10 = function (v, id) {
  const p = v.plan, P = DCP(v), L = ["hostname " + P.sw[id].host, "enable secret " + p.secret, "line console 0", "password " + p.console, "login", "exit", "ip domain-name " + p.domain, "username " + p.user + " secret " + p.userPw, "crypto key generate rsa modulus 2048", "line vty 0 15", "login local", "transport input ssh", "exit", "ip routing"];
  ends10(P).filter(function (e) { return e.id === id; }).forEach(function (e) { L.push("interface gi0/" + e.port, "description " + e.desc, "no switchport", "ip address " + e.ip + " " + e.mask, "no shutdown", "exit"); });
  const S = P.srv.find(function (s) { return s.leaf === id; });
  L.push("router ospf 1", "network " + P.fabric.block + " 0.0.0.255 area 0");
  if (S) L.push("network " + S.net + " 0.0.0.255 area 0", "passive-interface gi0/" + S.port);
  if (P.border.b === id) L.push("network " + P.border.net + " 0.0.0.3 area 0");
  L.push("exit");
  const u = used10(P, id), sp = []; for (let k = 1; k <= 28; k++) if (u.indexOf(k) < 0) sp.push("gi0/" + k);
  L.push("interface range " + sp.join(" , "), "shutdown", "exit");
  return L;
};
const EJ10 = {
  id: "EN-J10", level: "enterprise", title: "The data hall: a spine and leaf in the basement, every link routed, every path in use",
  already: ["works", "saved"],   /* switches fresh from their boxes have nothing unsaved */
  start(seed) {
    const b = EJ9.start(seed), sim = b.sim;
    for (const a of EJ9.solve(b.v)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    dcKit(sim.net); DCSW.concat(DC_HOSTS).forEach(function (id) { sim.arp[id] = sim.arp[id] || {}; });
    sim.cli = {};
    return { sim: sim, v: Object.assign({}, b.v, { runs: sim.net.extra.runs || 0 }) };
  },
  brief() { return { quote: "From January we're hosting customers' servers. The basement's fitted out as a data hall: racks, power, cooling. The installer has racked three VM hosts down there, and the switches are in their boxes. I'm told the traffic in a hall like that goes server to server far more than in and out, so don't build it like the floors upstairs. Join it to our network, and make sure losing a switch in the middle never cuts a customer off.", from: "Rafiki, owner" }; },
  mason: "In a spine and leaf every leaf is the same distance from every other: up to a spine and down again, through whichever spine. So cable the tiers to each other and never within one, and route every link, so there's nothing for spanning tree to block and OSPF can share the load over both spines. Rack and cable, then each switch from its console, then the border, then prove it with a spine switched off.",
  limits: function (v) {
    const p = v.plan, P = DCP(v), B = P.border, S = p.srv;
    return ["The data hall is in HQ's basement, down the riser from the data room. In their boxes there: spine switches 1 and 2 (" + P.sw.spine1.host + ", " + P.sw.spine2.host + ") for the middle rack, and leaf switches 1 to 3 (" + P.sw.leaf1.host + " to " + P.sw.leaf3.host + "), one at the top of each rack; all MSW-3900X, layer 3. Each set up as every switch here (enable secret " + p.secret + ", console password " + p.console + ", SSH only with the user " + p.user + ", password " + p.userPw + ", domain " + p.domain + "), routing on, every port the records don't use shut. Your laptop's console cable is 1.8 m: take your laptop down to the hall.",
      "The fabric: every leaf joined to both spines, nothing joined across a tier. Each leaf's port " + P.up[0] + " to spine switch 1 and port " + P.up[1] + " to spine switch 2; on each spine, port 1 to leaf switch 1, port 2 to leaf switch 2, port 3 to leaf switch 3. Every fabric link is routed, a /30 of its own from " + P.fabric.block + "/24, in order: spine 1 to leaves 1, 2 and 3, then spine 2 to leaves 1, 2 and 3. The spine takes the first usable address, the leaf the second. Each port described with the far switch's name (SPINE1, SPINE2, LEAF1 and so on).",
      "The border: leaf switch 1's port " + B.bp + " to core switch 1's port " + B.ap + " (a spare, shut since the installer's night), up the riser. A routed link on " + B.net + "/30, the next of the core's block: core switch 1 on the first usable address, described " + B.da + "; leaf switch 1 on the second, described " + B.db + ".",
      "The VM hosts, racked and set up by the installer at the foot of each rack: VM host N (" + P.srv.map(function (x) { return x.name; }).join(", ") + ") on its leaf's server network, " + P.srv.map(function (x) { return x.net + "/24"; }).join(", ") + ", at .10; its gateway .1, the leaf's port 1, routed and described HV1, HV2 or HV3. Each host's port 1 (eno1) to its leaf's port 1. Log in on a host's console or over SSH as " + S.user + ", password " + S.pw + ".",
      "OSPF, process 1, area 0, as everywhere here: every fabric link and the border at both ends; each leaf's server network advertised, with no hellos to its host. Core switch 1 already has the core's block in OSPF.",
      "Saved: all five switches, and core switch 1."];
  },
  reqs: [
    { id: "rack", text: "The five switches are racked in the data hall", causes: rack10Causes,
      ok: function () { return "Both spines and the three leaves are racked."; }, rung1: function () { return "The van list."; }, rung2: function () { return "Unpacking comes before cabling: a switch in its box has no ports to plug into."; } },
    { id: "setup", text: "Each switch is set up as every switch here: named, locked, SSH only, routing on, its spare ports shut", causes: setup10Causes,
      ok: function () { return "All five are named, locked, SSH only, routing, their spares shut."; }, rung1: function () { return "show running-config and show interfaces status on each switch, against the records."; }, rung2: function () { return "A switch fresh from the factory has none of this; a layer 3 switch routes only once it's told to."; } },
    { id: "cabled", text: "The fabric is cabled: every leaf to both spines on the records' ports, nothing across a tier; the border leaf to core switch 1; each host to its leaf", causes: cable10Causes,
      ok: function () { return "Every leaf is joined to both spines, the border leaf to core switch 1, each host to its leaf; every run has a link."; }, rung1: function () { return "The Cable runs table."; }, rung2: function () { return "In a spine and leaf every leaf joins every spine and nothing joins its own tier: any leaf reaches any other in two hops, whichever spine it goes through."; } },
    { id: "routed", text: "Every fabric link, the border link and each server port is routed, on the records' addresses, described", causes: routed10Causes,
      ok: function () { return "Every end is a routed port on the records' address, open, described."; }, rung1: function () { return "show ip interface brief and show interfaces description on each switch."; }, rung2: function () { return "A /30 has four addresses: the network, two usable, the broadcast. Work out the six fabric blocks on paper first, in the records' order."; } },
    { id: "ospf", text: "Every leaf is an OSPF neighbour of both spines, and the border leaf of core switch 1", causes: ospf10Causes,
      ok: function () { return "Every fabric link and the border are FULL."; }, rung1: function () { return "show ip ospf neighbor and show ip ospf interface brief on each switch."; }, rung2: function () { return "Two routers become neighbours only on a link both have in OSPF, in the same area, neither passive there."; } },
    { id: "srvnet", text: "Each leaf advertises its server network, with no hellos to its host, and the campus learns all three", causes: srvnet10Causes,
      ok: function () { return "Each server network is in OSPF, passive; core switch 1 has all three."; }, rung1: function () { return "show ip protocols on each leaf; show ip route ospf on core switch 1."; }, rung2: function () { return "A router advertises only the networks its network statements cover; a passive interface is advertised but says no hello."; } },
    { id: "ecmp", text: "Each leaf reaches every other leaf's servers by two equal-cost paths, one through each spine", causes: ecmp10Causes,
      ok: function () { return "Every leaf has two equal-cost paths to every other leaf's servers."; }, rung1: function () { return "show ip route on each leaf: the lines under each server network."; }, rung2: function () { return "OSPF keeps every path of the lowest cost, and shares the traffic across them: equal links, equal costs, both in OSPF."; } },
    { id: "reach", text: "Every host reaches its gateway, the other hosts and the file server; the service desk reaches every host", causes: reach10Causes,
      ok: function () { return "Every host reaches its gateway, the others and the file server; the service desk reaches them all."; }, rung1: function () { return "ping on each host's console; ping and tracert from the service desk PC."; }, rung2: function () { return "A reply has to find its way back too: the hall learns the campus, and the campus learns the hall, only through the border."; } },
    { id: "spine", text: "With either spine switch off, every host still reaches every other (tried on a copy of the network)", causes: spine10Causes,
      ok: function () { return "Either spine can fail: every host still reaches every other."; }, rung1: function () { return "Take one spine out as a maintenance window does, from its console: shut its fabric ports, ping between the hosts, read each leaf's routes, then open them again."; }, rung2: function () { return "Nothing in the middle of a spine and leaf may be the only way: each leaf needs a working, routed link to every spine."; } },
    { id: "works", text: "Everyone at HQ, the branch and the shop still works, pings answered; the branch's backup tunnel still up", causes: works9Causes,
      ok: function () { return "Every PC is online; the branch's tunnel is still up."; }, rung1: function () { return "ping 8.8.8.8 from each PC; show crypto isakmp sa on the edge router."; }, rung2: function () { return "A new link on a core switch is a change for every router that learns it."; } },
    { id: "saved", text: "All five switches and core switch 1 are saved", causes: saved10Causes,
      ok: function () { return "All six are saved."; }, rung1: function () { return "show startup-config against show running-config on each."; }, rung2: function () { return "Only what's saved survives a power cut."; } }
  ],
  solve(v, sim) {
    const p = v.plan, P = DCP(v), out = [], n = sim ? sim.net.extra.runs || 0 : v.runs || 0;
    let k = 0; const lay = function (a, b) { k++; out.push({ t: "lay", a: a, b: b }); return n + k; };
    const c = function (l) { out.push({ t: "cmd", dev: "tech", line: l, cli: true }); };
    let con = 0; const consoleTo = function (dev) { if (con) out.push({ t: "pull", cable: "c-console-" + con }); con = lay({ dev: "tech", port: "USB-C" }, { dev: dev, port: "CONSOLE" }); };
    /* unpack and cable: the five switches, the fabric, the border, the hosts */
    DCSW.forEach(function (id) { out.push({ t: "place", dev: id, room: "hall" }); });
    P.links.forEach(function (l) { lay({ dev: l.a, port: l.ap }, { dev: l.b, port: l.bp }); });
    lay({ dev: P.border.a, port: P.border.ap }, { dev: P.border.b, port: P.border.bp });
    P.srv.forEach(function (S) { lay({ dev: S.leaf, port: S.port }, { dev: S.host, port: "eno1" }); });
    /* each switch from the factory, on its console in the hall */
    out.push({ t: "place", dev: "tech", room: "hall" });
    DCSW.forEach(function (id) { consoleTo(id); ["", "enable", "configure terminal"].concat(swLines10(v, id), ["end", "copy running-config startup-config", ""]).forEach(c); });
    /* back up to the data room: core switch 1's end of the border */
    out.push({ t: "pull", cable: "c-console-" + con }); con = 0; out.push({ t: "place", dev: "tech", room: "data" });
    consoleTo("core1");
    const B = P.border;
    ["", p.console, "enable", p.secret, "configure terminal", "interface gi0/" + B.ap, "description " + B.da, "no switchport", "ip address " + B.ia + " " + B.mask, "no shutdown", "exit", "end", "copy running-config startup-config", ""].forEach(c);
    out.push({ t: "pull", cable: "c-console-" + con });
    return out;
  },
  answer(v) {
    const p = v.plan, P = DCP(v), B = P.border;
    return ["Place both spines and the three leaves in the data hall. Lay each leaf's port " + P.up[0] + " to spine switch 1 and port " + P.up[1] + " to spine switch 2 (spine port N to leaf N); leaf switch 1's port " + B.bp + " to core switch 1's port " + B.ap + "; each VM host's eno1 to its leaf's port 1.",
      "Take your laptop to the hall and console into each switch: the name and the campus's locks, ip routing; each fabric port no switchport with its /30 address (" + P.links.map(function (l) { return l.a.replace(/(\d)$/, " $1") + " to " + l.b.replace(/(\d)$/, " $1") + " " + l.net + "/30"; }).join(", ") + ": the spine the first usable, the leaf the second), described; each leaf's port 1 no switchport with its server network's .1; router ospf 1 with network " + P.fabric.block + " 0.0.0.255 area 0, each leaf's server network with passive-interface gi0/1, leaf 1 also network " + B.net + " 0.0.0.3 area 0; every other port shut; save.",
      "Back in the data room, core switch 1: interface gi0/" + B.ap + ", description " + B.da + ", no switchport, ip address " + B.ia + " " + B.mask + ", no shutdown; save.",
      "Prove it: show ip route on a leaf shows two paths to each other leaf's network; ping between the hosts; shut one spine's fabric ports, ping again, then no shutdown."];
  },
  summary() { return ["The data hall is a spine and leaf: every leaf joined to both spines, nothing across a tier, so any server reaches any other in the same two hops.", "Every link is routed and in OSPF: there's no spanning tree to block a path, and each leaf shares its traffic over both spines on equal-cost paths.", "Lose a spine and OSPF moves everything onto the other one; leaf switch 1, the border leaf, joins the hall to the campus over a routed link to core switch 1."]; }
};
export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];
