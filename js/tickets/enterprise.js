/* Tier 5 tickets: the enterprise (level 5), Rafiki's HQ grown past one campus: the branch across town and the repair shop beside it, two
   providers on BGP, the firewall and the website's screened subnet, the VPNs, the ticket system in the cloud, the data hall. Each ticket
   starts from the enterprise as the work orders left it (EN-J1 to EN-J10), on a day like any other: nobody logged in, your laptop back in
   the data room. Then the fault is planted the way it really got there: typed at the gear and saved, as the person who did it would have.
   As on every level's tickets: exhibits proves the fault shows; six options, one right and five near misses, each wrong one with its
   reason; the fix must be at the source (a fix that only treats the symptom, or one that weakens what the records set, works today and
   Mason says so); the proof is something a student runs. Rafiki's records are on every ticket card: what a technician is given to log in.
   The plan approved 24 November 2026 (the owner: "Yes to the Level 5 plan, build it out"): fifteen tickets, faults in each work order's
   area, smallest first. */
import { ENTERPRISE_JOBS, GEAR, gearAddr } from "../build/enterprise.js";
import { campusRecords } from "./campus.js";
import { coreLinks } from "../net/campus.js";
import { online } from "../build/jobs.js";
import { rng, hash } from "../net/util.js";
import { exec } from "../net/cmd.js";
import { Sim } from "../net/sim.js";
import * as SV from "../net/svc.js";
import { lxExec } from "../net/linux.js";
import * as DH from "../net/dhcpd.js";
import * as RT from "../net/rtcli.js";
import * as MON from "../net/mon.js";
import { snmpKey, l3Route } from "../net/swcli.js";

const EJ10 = ENTERPRISE_JOBS.find(function (d) { return d.id === "EN-J10"; });
/* the enterprise as EN-J10 left it. It takes the ten work orders replayed (about ten seconds), and depends only on the campus number, so
   it is kept, for this page or this test run, and every ticket on that campus starts from a copy: the network and the simulation's own
   counts (its action count, whose turn two devices on one address take, what each device's ARP table holds), so a copy behaves exactly
   as the first did. A test holds a ticket built from the copy identical to one built fresh */
const KEPT = new Map();
export function settled(seed, fresh) {
  let k = !fresh && KEPT.get(seed);
  if (!k) {
    const b = EJ10.start(seed), sim = b.sim;
    for (const a of EJ10.solve(b.v, sim)) { if (a.t === "cmd") exec(sim, a.dev, a.line, a.win, a.text); else sim.apply(a); }
    freeze(sim);
    k = { net: JSON.stringify(sim.net), n: sim.n, ver: sim.ver, turns: JSON.stringify(sim.turns || {}), arp: JSON.stringify(sim.arp), plan: JSON.stringify(b.v.plan) };
    if (fresh) return { sim: sim, plan: b.v.plan };
    if (KEPT.size > 6) KEPT.delete(KEPT.keys().next().value);
    KEPT.set(seed, k);
  }
  const sim = new Sim(JSON.parse(k.net));
  sim.n = k.n; sim.ver = k.ver; sim.turns = JSON.parse(k.turns); sim.arp = JSON.parse(k.arp);
  freeze(sim);
  return { sim: sim, plan: JSON.parse(k.plan) };
}
function freeze(sim) { sim.cli = {}; sim.lastTrace = null; sim.net.extra.build = false; }   /* a ticket keeps its moment frozen */
/* what a server printed, on its own console or over SSH from a desk PC: the fact carries the server's own command (grep, tail) and the
   line typed there */
const srvOut = function (f, id) { return f.on === (id || "fsrv") && typeof f.out === "string" && typeof f.line === "string" ? f.out : ""; };
/* what a switch or router printed, whichever terminal typed it */
const devOut = function (f) { return (f.cmd === "serial" || f.cmd === "ssh" || f.cmd === "telnet") && typeof f.out === "string" ? f.out : ""; };
const name = function (sim, id) { return String(sim.d[id].label).replace(/^[A-Z](?=[a-z])/, function (m) { return m.toLowerCase(); }); };
/* where the enterprise's gear is reached by SSH: as the campus's, except core switch 2, whose link to the edge router was retired when the
   firewall came (EN-J6): it's reached at its end of its link to core switch 1 */
export function entAddr(p, id) {
  if (id === "core2" && p.fw) { const L = coreLinks(p).find(function (l) { return l.a === "core1" && l.b === "core2"; }); if (L) return L.ib; }
  return gearAddr(p, id);
}
/* lines typed at a switch or router over SSH from the service desk PC, logged in and enabled, as the person who made the change did */
function onGear(sim, id, lines) {
  const p = sim.net.plan, run = function (l) { exec(sim, "sd1", l); };
  ["ssh " + p.user + "@" + entAddr(p, id), p.userPw, "enable", p.secret].concat(lines, ["exit"]).forEach(run);
}

/* Rafiki's records for the enterprise: the campus's, with the gear reached as the enterprise reaches it (the edge router behind the
   firewall since EN-J6), and what the enterprise's work orders added */
/* shared by the records and the tickets that need them: the cloud's servers (EN-14), the data hall's switches' addresses (EN-15) */
const cVals14 = function (o) { return Object.keys(o || {}).map(function (k) { return o[k]; }); };
const inst14 = function (sim, name) { return cVals14((sim.net.cloud || {}).insts).find(function (i) { return i.name === name && i.state === "running"; }) || null; };
const dcAddr = function (p, id) { const P = p.dc; if (/^leaf/.test(id)) return P.srv.find(function (S) { return S.leaf === id; }).gw; return P.links.find(function (L) { return L.a === id && L.b === "leaf1"; }).ia; };
export function enterpriseRecords(v, sim) {
  const p = v.plan, R = campusRecords(v, sim), fs = p.srv.fsrv.ip, W = p.fw;
  const swAt = GEAR.filter(function (id) { return id !== "edge"; }).map(function (id) { const s = id === "anxc" ? p.annex.core : id === "anxa" ? p.annex.acc : p.sw[id]; return s.host + " " + entAddr(p, id); });
  return R.map(function (row) {
    if (row[0] === "The switches") return ["The switches", "by SSH from a desk PC: " + swAt.join(" · ")];
    if (row[0] === "The edge router") return ["The edge router", p.edge.host + " · by SSH at " + (W ? W.out.edgeIp : gearAddr(p, "edge")) + ", its end of its link to the firewall · its console in the data room"];
    return row;
  }).concat([
    W ? ["The firewall", W.host + " · by SSH from a desk PC at its inside address " + W.ins.ip + " (the same login; enable password the enable secret) · outside " + W.out.ip + ", inside " + W.ins.ip + ", the screened subnet (dmz) " + W.dmz.ip + " · the outside list " + W.acl + ": HTTPS to the web server, and the branch's and the shop's networks · the global policy inspects ICMP (pings' replies let back in) · no list on the inside or dmz interfaces"] : null,
    W ? ["The website", W.web.site + " · the web server " + W.web.host + " at " + W.web.ip + " in the screened subnet · published at " + W.web.pub + " (HTTPS, port 443) by a static mapping on the edge router · from the internet: try it from the field laptop, out at a customer's site (curl -k by address: the certificate is for the site's name)"] : null,
    ["Time and logs", "every switch and router keeps its time from the file server (ntp server " + fs + ") and logs to it (logging host " + fs + ", at the default level, informational): the server writes each line into /var/log/syslog with the time it got it and the address it came from"],
    p.branch ? ["The branch (" + p.branch.name + ")", p.branch.host + " · by SSH at " + p.branch.lan.gw + " from a branch desk, or at " + p.branch.link.br + " · the leased line: HQ's edge router " + p.branch.hqPort + " " + p.branch.link.hq + ", the branch " + p.branch.brPort + " " + p.branch.link.br + ", mask " + p.branch.link.mask + " · the VPN to the edge router over the branch's internet fibre, the backup · OSPF, process 1, area 0, across both, the line preferred · branch PCs 1 and 2 on the branch switch, " + p.branch.lan.net + "/24, gateway " + p.branch.lan.gw] : null,
    p.cloud && sim && sim.net.cloud && sim.net.cloud.vpcs[p.cloud.vpc] ? (function (P) { const ip = function (n) { const i = inst14(sim, n); return i ? i : { ip: "?", pub: null }; }, w = ip(P.web), d = ip(P.db);
      return ["The cloud (the ticket system)", "Rafiki's account with " + P.provider + " (" + P.region + "), driven with cloudctl on the file server (SSH as " + p.srv.user + ") · the VPC " + P.vpc + " on " + P.cidr + ": " + P.pub.name + " " + P.pub.cidr + " (the web front's) and " + P.priv.name + " " + P.priv.cidr + " (the database's) · route tables: " + P.rtPub + " for " + P.pub.name + " (the internet, 0.0.0.0/0, to the internet gateway " + P.igw + "; the campus, " + P.campus + ", to the VPN gateway " + P.vgw + ") and " + P.rtPriv + " for " + P.priv.name + " (the campus to " + P.vgw + " only: no way to the internet) · security groups: " + P.sgWeb + " (HTTPS from anywhere; SSH from the campus) and " + P.sgDb + " (the database's port, " + P.dbPort + ", from " + P.sgWeb + " only; SSH from the campus) · the servers " + P.web + " (" + w.ip + ", public " + (w.pub || "none") + ") and " + P.db + " (" + d.ip + ", no public address): SSH with the network team's key only, never a password · the VPN " + P.vpn + " to the edge router's Tunnel1"]; })(p.cloud) : null,
    p.dc && sim && sim.d.spine1 && !sim.d.spine1.boxed ? (function (P) { const sw = ["spine1", "spine2", "leaf1", "leaf2", "leaf3"];
      return ["The data hall (spine and leaf)", "in HQ's basement · by SSH from a desk PC: " + sw.map(function (id) { return P.sw[id].host + " " + dcAddr(p, id); }).join(" · ") + " (each leaf at its servers' gateway, each spine at its end of its link to leaf switch 1) · each leaf's port " + P.up[0] + " to spine switch 1 and port " + P.up[1] + " to spine switch 2; each spine's ports 1, 2 and 3 to leaf switches 1, 2 and 3 · every fabric link routed on a /30 of " + P.fabric.block + "/24, in OSPF area " + P.area + ", at the default MTU (1500) at both ends and OSPF's own cost: two equal paths from every leaf, so either spine can be taken out · the border: leaf switch 1's port " + P.border.bp + " to core switch 1's port " + P.border.ap + " · the VM hosts: " + P.srv.map(function (S) { return S.name + " " + S.ip + " on leaf switch " + S.leaf.slice(4) + " (gateway " + S.gw + ")"; }).join(", ")]; })(p.dc) : null,
    p.ra ? ["Remote access (the field laptops)", "the secure client to " + p.ra.pub + ", group " + p.ra.alias + " · technicians " + p.ra.techs.map(function (t) { return t.user + " (password " + t.pw + ")"; }).join(", ") + " · on the firewall: the pool " + p.ra.pool + ", " + p.ra.start + " to " + p.ra.end + " (" + p.ra.net + "/24, a network of its own) · group policy " + p.ra.gp + ": split tunnel, only the campus's block (" + p.fw.campus + "/16, the list " + p.ra.split + ") through the tunnel, everything else straight out · tunnel group " + p.ra.tg] : null,
    p.vpn ? ["The branch's VPN", "IPsec between the edge router (" + p.vpn.hqSrc + ", " + p.vpn.hqPub + ") and the branch router (" + p.vpn.C.port + ", " + p.vpn.C.ours + " on the branch's own fibre) · " + p.vpn.tunIf + ": " + p.vpn.tun.hq + " at HQ, " + p.vpn.tun.br + " at the branch, mask " + p.vpn.tun.mask + ", in OSPF as the leased line's backup · IKE policy " + p.vpn.policy + ": AES 256, SHA-256, pre-shared key " + p.vpn.key + ", group " + p.vpn.group + " · transform set " + p.vpn.ts + ": esp-aes 256, esp-sha256-hmac, in profile " + p.vpn.prof + " · the branch reaches HQ's public address by a host route out its fibre, so the tunnel never rides the leased line"] : null,
    p.shop ? ["The repair shop (" + p.shop.name + ")", p.shop.host + " · by SSH at " + p.shop.lan.gw + " from the shop's counter PC, or at " + p.shop.link.shop + " · its own logins, from its old contractor's handover sheet: user " + p.shop.user + ", password " + p.shop.userPw + ", enable secret " + p.shop.secret + ", console password " + p.shop.console + " · EIGRP, autonomous system " + p.shop.as + ", joined to OSPF at the branch router, which redistributes each into the other (into EIGRP at the network team's seed metric) · the run through the wall: the branch " + p.shop.brPort + " " + p.shop.link.br + ", the shop " + p.shop.shopPort + " " + p.shop.link.shop + " · the counter PC on the shop's network " + p.shop.lan.net + "/24, its address from the shop router · the old VPN box (" + p.shop.lan.vpn + ") went back with the cancelled line"] : null,
    p.bgp ? ["The internet edge (BGP)", "the edge router in AS " + p.bgp.as + " · Provider A, " + p.bgp.A.name + ": AS " + p.bgp.A.as + ", its end " + p.bgp.A.peer + ", ours " + p.bgp.A.ours + " on " + p.bgp.A.port + ", preferred (weight " + p.bgp.weight + ") · Provider B, " + p.bgp.B.name + ": AS " + p.bgp.B.as + ", its end " + p.bgp.B.peer + ", ours " + p.bgp.B.ours + " on " + p.bgp.B.port + ", the backup · our public block " + p.bgp.block.net + "/29 advertised to both · each provider sends a default route"] : null,
    p.mon ? ["Monitoring (SNMPv3)", "user " + p.mon.user + " in group " + p.mon.group + " (v3, encryption required) on every switch and router · authentication SHA, passphrase " + p.mon.authPw + " · privacy AES 128, passphrase " + p.mon.privPw + " · polled from the file server (snmpget, snmpwalk at authPriv); informs to the file server"] : null
  ].filter(Boolean));
}

/* ---------------------------------------------------------------- EN-01 */
/* Friday afternoon a contractor "tidied" one switch's configuration from the installer's 2019 template, and saved it. Either the template's
   log host came back with it, the old log server's address (retired last year: nothing has answered there since), in place of the file
   server's; or the contractor turned the logging down to warnings to "cut the noise", and a configuration change is only a notification, so
   nothing the switch logs reaches the file server now. Every other device still logs. The fix: logging host the file server's address alone,
   at the default level (informational) or finer, saved; then a line from the switch arriving at the file server. */
const LOG_SW = ["acc1", "acc2", "acc3", "acc4", "anxa"];   /* the switches whose log lines come from the address the records give them (their management address): a distribution or core switch sends from whichever of its addresses faces the server */
const SEVN = ["emergencies", "alerts", "critical", "errors", "warnings", "notifications", "informational", "debugging"];
const swHost = function (p, id) { return id === "anxc" ? p.annex.core.host : id === "anxa" ? p.annex.acc.host : p.sw[id].host; };
const logLines = function (sim, src) { return ((sim.d.fsrv.lx && sim.d.fsrv.lx.syslog) || []).filter(function (l) { return l.split(" ")[3] === src; }); };
const trapLv = function (c) { return c.logTrap == null ? 6 : c.logTrap; };
const EN01 = {
  id: "EN-01", n: "01", level: 5, site: "hq", tier: "common", title: "One switch silent in the network's log since Friday", priority: 3, due: "4 h",
  kinds: ["host", "trap"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, r = rng(hash("EN-01:" + seed)), kind = r.pick(EN01.kinds), dev = r.pick(LOG_SW), fs = p.srv.fsrv.ip;
    const old = p.srv.fsrv.ip.replace(/\.\d+$/, ".9"), src = SV.pathFrom(sim, dev, fs).src;
    onGear(sim, dev, ["configure terminal"].concat(kind === "host" ? ["no logging host " + fs, "logging host " + old] : ["logging trap warnings"], ["end", "copy running-config startup-config", ""]));
    freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, dev: dev, swName: name(sim, dev), host: swHost(p, dev), addr: entAddr(p, dev), src: src, old: old, fs: fs, seen: logLines(sim, src) } };
  },
  brief(v) {
    return { quote: v.kind === "host"
      ? "Since Friday afternoon the file server's log has had nothing from " + v.swName + ". Every other switch and the router still log there. On Friday a contractor tidied that switch's configuration from the installer's old template, and he says nothing he changed touches the network: everybody behind it has worked all weekend."
      : "Since Friday afternoon the file server's log has had nothing from " + v.swName + ". Every other switch and the router still log there. On Friday a contractor tidied that switch's configuration; he says it was logging far too much, and he cut the noise. Everybody behind it has worked all weekend." };
  },
  mason: "A log line has two ends: the device that sends it and the server that keeps it. Find out which end stopped, then ask that end what it was told.",
  affected: function () { return "fsrv"; },
  options(v) {
    const s = v.swName, host = { id: "host", text: "The tidy-up sent " + s + "'s log lines to the old log server's address, where nothing has listened since it was retired" }, trap = { id: "trap", text: "The tidy-up turned " + s + "'s logging down to warnings and worse, and a configuration change is only a notification, so nothing it logs now is sent" };
    return [
      Object.assign({}, v.kind === "host" ? host : trap, { id: "right", right: true }),
      v.kind === "host" ? Object.assign({ why: "show logging on " + s + " says its trap logging level is informational, the default: notifications are sent. It's where they're sent that's changed: Logging to " + v.old + "." }, trap)
        : Object.assign({ why: "show logging on " + s + " still says Logging to " + v.fs + ", the file server. It's the trap logging level, warnings, that stops a notification going." }, host),
      { id: "rsyslog", text: "rsyslog on the file server stopped taking log lines from the network", why: "Every other switch's lines and the router's still arrive: grep the file server's log for another device's address." },
      { id: "clock", text: s.charAt(0).toUpperCase() + s.slice(1) + " lost its time from the file server, so its lines are filed under 1993 where nobody looks", why: "The file server writes each line under the time it got it, and grep by the switch's address finds nothing new at all. show ntp status on " + s + " is synchronized to the file server." },
      { id: "reach", text: s.charAt(0).toUpperCase() + s.slice(1) + " can no longer reach the file server", why: "Its SNMP informs still reach the file server (snmptrapd writes each into the same log, with the switch's address in it), and it keeps its time from the file server: the way between them is there." },
      { id: "buffer", text: s.charAt(0).toUpperCase() + s.slice(1) + "'s log buffer filled up, so it stopped logging", why: "show logging on " + s + " lists the newest lines in its buffer: the buffer keeps the latest and drops the oldest, and sending a line to a log host doesn't depend on it." }
    ];
  },
  rung1(v) { return "Compare the two ends: on the file server, grep /var/log/syslog for " + v.swName + "'s address (the records have it), and for another switch's. Then SSH to " + v.swName + ": show logging."; },
  rung2() { return "A device sends a log line to each log host it's given, and only lines as severe as its trap level or more: both are in its own configuration, and show logging says them. The line logged for a change to the configuration is at level 5, notifications."; },
  fixHints(v) { return ["show logging on " + v.swName + ": where it sends its lines, and from what level.", "The records: every device logs to the file server, at the default level, informational.", "Leaving configuration mode is a line logged: once it's right, look for that line on the file server. Then save."]; },
  /* the fault shows: the switch sends nothing to the file server, everything else still does */
  exhibits(sim, v) { const sw = sim.d[v.dev].sw; return (v.kind === "host" ? (sw.logHosts || []).indexOf(v.fs) < 0 : trapLv(sw) < 5) && !!v.src && online(sim, "sd1"); },
  /* as the records have it, running and saved: the file server its one log host, notifications sent */
  logRight(c, v) { return !!c && (c.logHosts || []).length === 1 && c.logHosts[0] === v.fs && trapLv(c) >= 5; },
  arrived(sim, v) { return logLines(sim, v.src).some(function (l) { return v.seen.indexOf(l) < 0; }); },
  fixed(sim, v) { const sw = sim.d[v.dev].sw; return EN01.logRight(sw, v) && EN01.logRight(sw.startup, v) && EN01.arrived(sim, v); },
  partial(v, sim) {
    const sw = sim.d[v.dev].sw;
    if ((sw.logHosts || []).indexOf(v.old) >= 0) return "Its lines reach the file server again, but " + v.swName + " still sends every one to the old log server's address as well, where nothing listens: the records have one log host, the file server.";
    if (!EN01.logRight(sw.startup, v)) return "Its lines reach the file server again, but " + v.swName + "'s saved configuration still has the tidy-up's logging: after a reload it goes silent again.";
    return "It works, but not the way the records have it.";
  },
  /* a line from the switch on the file server that wasn't there when the ticket opened: the student's own look at the log */
  proves(f, sim, v) { const o = srvOut(f); return !!o && o.split("\n").some(function (l) { return l.split(" ")[3] === v.src && v.seen.indexOf(l) < 0; }); },
  proofText: "a new line from the switch, seen in the file server's log",
  evidence: [
    { id: "srv", test: function (f, v) { const o = srvOut(f); return !!o && /syslog/.test(f.line || "") && (f.line || "").indexOf(v.src) >= 0 && !o.split("\n").some(function (l) { return l.split(" ")[3] === v.src && v.seen.indexOf(l) < 0; }); }, text: function (f, v) { return "grep on the file server: nothing new logged by " + v.swName + " (" + v.src + ") since Friday" + (srvOut(f).indexOf("snmptrapd") >= 0 ? ", though its SNMP informs still arrive" : ""); } },
    { id: "others", test: function (f, v) { const o = srvOut(f); return !!o && /syslog/.test(f.line || "") && o.split("\n").some(function (l) { const a = l.split(" ")[3]; return a && a !== v.src && /^\d+\./.test(a); }); }, text: function () { return "the file server's log: lines from the other devices still arriving"; } },
    { id: "show", test: function (f, v) { const o = devOut(f); return f.on === v.dev && /Trap logging: level/.test(o); }, text: function (f, v) { return v.kind === "host" ? "show logging on " + v.swName + ": Logging to " + v.old + ", not the file server" : "show logging on " + v.swName + ": Trap logging: level warnings"; } },
    { id: "run", test: function (f, v) { const o = devOut(f); return f.on === v.dev && (v.kind === "host" ? o.indexOf("logging host " + v.old) >= 0 : /logging trap warnings/.test(o)); }, text: function (f, v) { return v.kind === "host" ? "show running-config on " + v.swName + ": logging host " + v.old : "show running-config on " + v.swName + ": logging trap warnings"; } }
  ],
  summary(v) {
    return v.kind === "host"
      ? { cause: "The installer's 2019 template sent logs to the old log server, " + v.old + ", retired last year. The contractor's tidy-up put that line back on " + v.swName + " in place of the file server's, and saved it: every line the switch logged went to an address where nothing listens.", fix: "On " + v.swName + ": no logging host " + v.old + ", logging host " + v.fs + ". Leaving configuration mode logged a line, and it arrived in the file server's log. Saved." }
      : { cause: "The contractor set " + v.swName + "'s logging trap to warnings, to cut the noise, and saved it. A log host gets only lines as severe as the trap level or more, and a configuration change is a notification (level 5), less severe than a warning (4): nothing the switch logged was sent.", fix: "On " + v.swName + ": logging trap informational (or no logging trap: informational is the default). Leaving configuration mode logged a line, and it arrived in the file server's log. Saved." };
  }
};

/* ---------------------------------------------------------------- EN-02 */
/* A switch's clock never set: its own log lines say 1 March 1993, so the security team can't line its logins up with anything else's.
   These switches have no clock of their own: they start at midnight, 1 March 1993, and take the time from the file server by NTP. Either
   the switch's time server was retyped wrong on Friday (a fat-fingered .100 for .10), so it asks where nothing answers; or the server
   team "tidied" chrony on the file server to an allow line per network the gear lives on, and left out the Annex's management network, so
   chrony refuses the Annex access switch's requests (the Annex core switch asks from its fibre link, which is allowed). The fix: at the
   source, saved or restarted; then the switch synchronized, shown on the switch. */
const EN02_SW = ["dist1", "dist2", "acc1", "acc2", "acc3", "acc4", "core1", "core2", "anxc"];
const ntpOk = function (sim, dev) { return SV.ntpState(sim, dev).synced; };
const net24 = function (ip) { return ip.split(".").slice(0, 3).join(".") + ".0/24"; };
/* does chrony's file, as it now reads, allow exactly what the records say: every device that keeps its time from it, and nothing wider
   than the network's own block (allow with no address, or a mask shorter than /16, answers anyone who asks) */
function chronyFile(sim) { const F = sim.d.fsrv.lx.files[SV.CHRONY_CONF]; return SV.parseChrony((F && F.text) || ""); }
const tooWide = function (C, v) { const b16 = v.fs.split(".").slice(0, 2).join(".") + ".0.0/16"; return C.allow.some(function (n) { const c = SV.cidr(n); return n === "all" || !c || c.bits < 16 || !SV.inNet(c.net, b16); }); };
const EN02 = {
  id: "EN-02", n: "02", level: 5, site: "hq", tier: "common", title: "A switch's log lines dated 1 March 1993", priority: 3, due: "4 h",
  kinds: ["server", "allow"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, r = rng(hash("EN-02:" + seed)), kind = r.pick(EN02.kinds), fs = p.srv.fsrv.ip;
    const dev = kind === "allow" ? "anxa" : r.pick(EN02_SW), typo = fs.replace(/\.(\d+)$/, function (m, d) { return "." + d + "0"; }), src = SV.pathFrom(sim, dev, fs).src;
    let allow = null;
    if (kind === "server") onGear(sim, dev, ["configure terminal", "no ntp server " + fs, "ntp server " + typo, "end", "copy running-config startup-config", ""]);
    else {
      /* the server team's tidy-up: an allow line for each network they could name the gear on, in place of the campus's block */
      const b2 = fs.split(".").slice(0, 2).join(".");
      allow = [net24(fs), b2 + "." + p.vlans.mgmt.id + ".0/24", b2 + ".255.0/24"];
      const F = sim.d.fsrv.lx.files, t = F[SV.CHRONY_CONF].text;
      const lines = t.split("\n").filter(function (l) { return !/^\s*allow\b/.test(l); });
      const at = lines.findIndex(function (l) { return /^\s*makestep\b/.test(l); });
      const block = ["# The networks the gear is on (tidied Fri 20 Nov, server team)"].concat(allow.map(function (n) { return "allow " + n; }));
      lines.splice(at >= 0 ? at + 1 : lines.length, 0, ...block);
      F[SV.CHRONY_CONF] = { text: lines.join("\n"), at: "Nov 20 16:40" };
      lxExec(sim, "fsrv", { via: "ssh", mode: "shell", user: p.srv.user, root: true, tries: 0, sudoOk: true }, "systemctl restart chrony");
    }
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, dev: dev, swName: name(sim, dev), host: swHost(p, dev), addr: entAddr(p, dev), src: src, fs: fs, typo: typo, allow: allow, mgmtAnnex: p.annex.mgmt.id } };
  },
  brief(v) {
    return { quote: v.kind === "server"
      ? "Security pulled Friday night's logins from the network's log to line them up with the firewall's. Every switch's own times say Sunday 22 November, except " + v.swName + "'s: they say 1 March 1993, so nothing it logged can be matched to anything else. A contractor tidied its configuration on Friday afternoon."
      : "Security pulled Friday night's logins from the network's log to line them up with the firewall's. Every switch's own times say Sunday 22 November, except the Annex access switch's: they say 1 March 1993. The Annex lost power on Saturday morning, both its switches. The server team tidied the file server's settings on Friday afternoon." };
  },
  mason: "A clock that says 1993 has never been set. Find out who should have set it, then ask both ends why it didn't happen.",
  affected: function () { return "sd1"; },
  options(v) {
    const s = v.swName, S = s.charAt(0).toUpperCase() + s.slice(1);
    const server = { id: "server", text: S + " asks for its time at an address where no time server answers: the file server's address typed wrong" };
    const allow = { id: "allow", text: "The file server's chrony refuses " + s + ": the tidy-up of its allow lines left out the network " + s + " asks from" };
    return [
      Object.assign({}, v.kind === "server" ? server : allow, { id: "right", right: true }),
      v.kind === "server" ? Object.assign({ why: "show ntp associations on " + s + " lists " + v.typo + ", not the file server: the request never reaches chrony to be refused." }, allow)
        : Object.assign({ why: "show ntp associations on " + s + " lists the file server's own address, " + v.fs + ", and " + s + " can ping it: it asks the right place." }, server),
      { id: "upstream", text: "The file server has lost its own time from the internet, so it has none to give", why: "Every other switch is synchronized to the file server (show ntp status on another names it), and chronyc tracking on the server shows its reference." },
      { id: "zone", text: S + "'s time zone was set wrong in the tidy-up", why: "A time zone moves the hours, not the year: 1993 is a clock that was never set." },
      { id: "firewall", text: "The firewall blocks NTP between " + s + " and the file server", why: "Both are inside: the way from " + s + " to the file server never passes the firewall (traceroute from " + s + " to the server goes through the campus's own switches)." },
      { id: "battery", text: S + "'s clock battery has died, so it can't keep the time", why: "These switches have no clock of their own to keep: every one starts at 1 March 1993 and takes its time by NTP. The others did after the same start, and are right." }
    ];
  },
  rung1(v) { return "On " + v.swName + " over SSH: show clock, show ntp status, show ntp associations. Then the other end: on the file server, sudo chronyc clients and cat " + SV.CHRONY_CONF + "."; },
  rung2() { return "A device takes its time only from a server it asks by the right address; and a time server answers only the clients its file allows, by the address their requests come from, as it read the file when it last started."; },
  fixHints(v) { return ["show ntp associations on " + v.swName + ": which address it asks.", "The records: every switch and router keeps its time from the file server, and chrony allows the network's gear.", "Put it right where it went wrong. A switch keeps a change only once it's saved; chrony reads its file only as it starts."]; },
  exhibits(sim, v) { return !ntpOk(sim, v.dev) && GEAR.filter(function (id) { return id !== v.dev; }).every(function (id) { return ntpOk(sim, id); }) && online(sim, "sd1"); },
  ntpRight(c, v) { return !!c && (c.ntp || []).length === 1 && c.ntp[0] === v.fs; },
  chronyRight(sim, v) {   /* the file allows every device that keeps its time from the server, chrony runs what the file says, and nothing too wide */
    const C = chronyFile(sim), S = sim.d.fsrv.lx.svc && sim.d.fsrv.lx.svc.chrony;
    return !!S && S.state === "active" && !!S.run && JSON.stringify(C.allow) === JSON.stringify(S.run.allow) && !tooWide(C, v) && GEAR.every(function (id) { return ntpOk(sim, id); });
  },
  fixed(sim, v) {
    const sw = sim.d[v.dev].sw;
    if (v.kind === "server") return EN02.ntpRight(sw, v) && EN02.ntpRight(sw.startup, v) && ntpOk(sim, v.dev) && EN02.chronyRight(sim, v);
    return EN02.chronyRight(sim, v) && EN02.ntpRight(sw, v) && EN02.ntpRight(sw.startup, v);
  },
  partial(v, sim) {
    const sw = sim.d[v.dev].sw, C = chronyFile(sim);
    if ((sw.ntp || []).indexOf(v.typo) >= 0) return v.swName.charAt(0).toUpperCase() + v.swName.slice(1) + " keeps its time again, but it still asks " + v.typo + " as well, where nothing answers: the records have one time server, the file server.";
    if (!EN02.ntpRight(sw.startup, v)) return "It keeps its time now, but " + v.swName + "'s saved configuration still has the wrong time server: after the next power cut it starts at 1993 again.";
    if (tooWide(C, v)) return "Every switch keeps its time, but chrony now answers anyone who asks, not only the network's gear: the records have it allowing the network's own addresses.";
    const S = sim.d.fsrv.lx.svc && sim.d.fsrv.lx.svc.chrony;
    if (S && S.run && JSON.stringify(C.allow) !== JSON.stringify(S.run.allow)) return "Every switch keeps its time today, but chrony is running on what it read when it last started, and its file now says otherwise: after its next restart it answers by the file.";
    return "It works, but not the way the records have it.";
  },
  /* the switch synchronized, seen on the switch itself: show ntp status, or a clock with the year and no star */
  proves(f, sim, v) { const o = devOut(f); return f.on === v.dev && (/Clock is synchronized, stratum \d+, reference is /.test(o) || /^\d\d:\d\d:\d\d\.\d+ UTC \w+ \w+ \d+ 2026$/m.test(o)); },
  proofText: "the switch synchronized, on the switch itself",
  evidence: [
    { id: "clock", test: function (f, v) { return f.on === v.dev && /^\*\d\d:\d\d:\d\d\.\d+ UTC Mon Mar 1 1993$/m.test(devOut(f)); }, text: function (f, v) { return "show clock on " + v.swName + ": 1 March 1993, marked * (never set)"; } },
    { id: "status", test: function (f, v) { return f.on === v.dev && /Clock is unsynchronized/.test(devOut(f)); }, text: function (f, v) { return "show ntp status on " + v.swName + ": unsynchronized, stratum 16"; } },
    { id: "assoc", test: function (f, v) { const o = devOut(f); return f.on === v.dev && /\.INIT\./.test(o) && (o.indexOf(v.typo) >= 0 || o.indexOf(v.fs) >= 0); }, text: function (f, v) { return v.kind === "server" ? "show ntp associations on " + v.swName + ": " + v.typo + ", never reached" : "show ntp associations on " + v.swName + ": the file server, never answered"; } },
    { id: "others", test: function (f, v) { return f.on !== v.dev && GEAR.indexOf(f.on) >= 0 && /Clock is synchronized/.test(devOut(f)); }, text: function () { return "show ntp status on another switch: synchronized to the file server"; } },
    { id: "chrony", test: function (f, v) { const o = srvOut(f); return !!o && /chrony\.conf/.test(f.line) && /^\s*allow /m.test(o); }, text: function (f, v) { return v.kind === "allow" ? "chrony's file on the file server: an allow line per network, none for the Annex's management network" : "chrony's file on the file server: the campus's block allowed"; } }
  ],
  summary(v) {
    return v.kind === "server"
      ? { cause: "On Friday the contractor retyped " + v.swName + "'s time server as " + v.typo + " for " + v.fs + " and saved it. Nothing answers there, so the switch never set its clock: it ran on from 1 March 1993, as these switches start, and stamped its log lines with that.", fix: "On " + v.swName + ": no ntp server " + v.typo + ", ntp server " + v.fs + ", saved. show ntp status: synchronized to the file server." }
      : { cause: "On Friday the server team replaced chrony's allow line for the campus's block with one per network they knew the gear on, and restarted it. The Annex access switch asks for its time from the Annex's management network, " + net24(v.src) + ", which they left out: chrony refused it. After Saturday's power cut it started at 1 March 1993 and stayed there.", fix: "On the file server: an allow line for the Annex's management network (or the campus's block back) in " + SV.CHRONY_CONF + ", then sudo systemctl restart chrony. show ntp status on the Annex access switch: synchronized." };
  }
};

/* ---------------------------------------------------------------- EN-03 */
/* The monitoring server can't read one switch since Friday. An audit flagged that switch's monitoring user as made by the installer's
   template, so a contractor deleted it and made it again from the records, and saved: one passphrase mistyped (Authentication failure),
   or the user made with authentication and no privacy (Unsupported security level), or in a group by a name the switch doesn't have
   (authorizationError). A user never shows in the running configuration: show snmp user says its group and protocols, never its
   passphrases. The fix: the user made again as the records have it, saved; then a poll from the file server answered. */
const EN03_SW = ["dist1", "dist2", "acc1", "acc2", "acc3", "acc4", "core1", "core2", "anxc", "anxa"];
const EN03_TYPO = function (pw) { const i = pw.search(/[a-z]/); return i < 0 ? pw + "1" : pw.slice(0, i) + pw.charAt(i).toUpperCase() + pw.slice(i + 1); };   /* one letter's case slipped */
const EN03_GROUP = function () { return "MONITOR"; };   /* the template's old name for the group: no device has it (the records' groups are RIT-MON, NOC-V3 or MON-PRIV) */
const EN03 = {
  id: "EN-03", n: "03", level: 5, site: "hq", tier: "common", title: "The monitoring server can't read one switch since Friday", priority: 3, due: "4 h",
  kinds: ["auth", "level", "group"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, M = p.mon, r = rng(hash("EN-03:" + seed)), kind = r.pick(EN03.kinds), dev = r.pick(EN03_SW);
    const typo = EN03_TYPO(M.authPw), grp = EN03_GROUP(M.group);
    const made = kind === "auth" ? "snmp-server user " + M.user + " " + M.group + " v3 auth sha " + typo + " priv aes 128 " + M.privPw
      : kind === "level" ? "snmp-server user " + M.user + " " + M.group + " v3 auth sha " + M.authPw
      : "snmp-server user " + M.user + " " + grp + " v3 auth sha " + M.authPw + " priv aes 128 " + M.privPw;
    onGear(sim, dev, ["configure terminal", "no snmp-server user " + M.user + " " + M.group + " v3", made, "end", "copy running-config startup-config", ""]);
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, dev: dev, swName: name(sim, dev), host: swHost(p, dev), addr: entAddr(p, dev), fs: p.srv.fsrv.ip, user: M.user, group: M.group, grp: grp, typo: typo } };
  },
  brief(v) { return { quote: "Since Friday afternoon the monitoring server has had nothing from " + v.swName + ": every poll of it fails, and every other switch and the router still answer. An audit had flagged its monitoring user as made by the installer's old template, so on Friday a contractor deleted the user and made it again from Rafiki's records, and saved. He says he typed it exactly as the records have it." }; },
  mason: "The poll's own error message is evidence: each kind of SNMPv3 failure says something different. Read it, then compare what the switch says about its user with the records.",
  affected: function () { return "sd1"; },
  options(v) {
    const s = v.swName, S = s.charAt(0).toUpperCase() + s.slice(1);
    const all = {
      auth: { id: "auth", text: S + "'s monitoring user was made with an authentication passphrase that isn't the records' one" },
      level: { id: "level", text: S + "'s monitoring user was made with authentication but no privacy, so it can't answer an encrypted poll" },
      group: { id: "group", text: S + "'s monitoring user was put in a group the switch doesn't have, so it's let in and allowed to read nothing" }
    };
    const why = {
      auth: "show snmp user on " + s + " lists the user with SHA and AES 128, and the poll says nothing about authentication failing.",
      level: "show snmp user on " + s + " lists a privacy protocol for the user (AES 128), and the poll isn't refused for its security level.",
      group: "show snmp user on " + s + " has the user in the records' group, " + v.group + ", and the poll gets no authorizationError."
    };
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN03.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "conf", text: "The monitoring server's own SNMP settings for that switch are wrong", why: "The same settings poll every other switch and the router: the file server's side is the same for all of them." },
      { id: "acl", text: "An access list on " + s + " drops SNMP from the file server", why: "The poll gets an answer back from " + s + " (an error is an answer); a dropped request would say Timeout: No Response." },
      { id: "agent", text: S + "'s SNMP agent was turned off in the tidy-up", why: "An agent that's off answers nothing at all: the poll would time out, not come back with an error, and show snmp still lists " + s + "'s groups." }
    ]);
  },
  rung1(v) { return "From the file server, poll " + v.swName + " (snmpget at authPriv, with the records' user) and read the error exactly. Then SSH to " + v.swName + ": show snmp user and show snmp group, against the records."; },
  rung2() { return "An SNMPv3 request is checked in order: the user's name, the security level it asks at against what the user has, the authentication key, the privacy key, then the group's view. Each failure has its own message, and a user's passphrases are never shown: they're kept only as keys."; },
  fixHints(v) { return ["The poll's error: which of the checks it failed.", "The records: one user, its group, SHA and AES 128 and their passphrases, the same on every device.", "A user can't be edited in place: it's made again. The switch keeps it only once it's saved."]; },
  /* the fault shows: the switch answers the poll with an error, the others are polled */
  userRight(c, v) { const M = v.plan.mon, u = c && (c.snmpUsers || {})[M.user]; return !!u && u.ver === "v3" && u.group === M.group && !!u.auth && u.auth.alg === "SHA" && u.auth.key === snmpKey(M.authPw, "SHA") && !!u.priv && u.priv.alg === "AES128" && u.priv.key === snmpKey(M.privPw, "AES128") && Object.keys(c.snmpUsers).length === 1; },
  groupsRight(c, v) { const o = c && c.snmp, M = v.plan.mon; return !!o && Object.keys(o.groups).length === 1 && !!o.groups[M.group] && o.groups[M.group].ver === "v3" && o.groups[M.group].level === "priv"; },
  poll(sim, v) { const M = v.plan.mon; return MON.agent(sim, "fsrv", v.addr, { ver: "3", user: M.user, level: "authpriv", aa: "SHA", ap: M.authPw, xa: "AES128", xp: M.privPw }); },
  exhibits(sim, v) { return !EN03.poll(sim, v).ok && online(sim, "sd1"); },
  fixed(sim, v) { const sw = sim.d[v.dev].sw; return EN03.userRight(sw, v) && EN03.userRight(sw.startup, v) && EN03.groupsRight(sw, v) && EN03.groupsRight(sw.startup, v) && !!EN03.poll(sim, v).ok; },
  partial(v, sim) {
    const sw = sim.d[v.dev].sw;
    if (!EN03.groupsRight(sw, v)) return "The monitoring server reads " + v.swName + " again, but through a group the records don't have: every device has the one group, " + v.group + ", and the user in it.";
    if (!EN03.userRight(sw, v)) return "The monitoring server reads " + v.swName + " again, but its user isn't the records' one: one user, its group, SHA and AES 128 with the records' passphrases.";
    if (!EN03.userRight(sw.startup, v) || !EN03.groupsRight(sw.startup, v)) return "The monitoring server reads " + v.swName + " again, but its saved configuration still has Friday's user: after a reload the polls fail again.";
    return "It works, but not the way the records have it.";
  },
  /* a poll of the switch from the file server, answered at authPriv: the student's own snmpget or snmpwalk */
  proves(f, sim, v) { return f.on === "fsrv" && !!f.snmp && f.ok === true && f.dev === v.dev && f.level === "authpriv"; },
  proofText: "a poll of the switch from the file server, answered",
  evidence: [
    { id: "poll", test: function (f, v) { return f.on === "fsrv" && !!f.snmp && f.ok === false && f.dev === v.dev; }, text: function (f, v) { return "a poll of " + v.swName + " from the file server: " + ({ auth: "Authentication failure", level: "Unsupported security level", authz: "authorizationError (access denied)", decrypt: "Decryption error", user: "Unknown user name", timeout: "no response" }[f.err] || f.err); } },
    { id: "others", test: function (f, v) { return f.on === "fsrv" && !!f.snmp && f.ok === true && f.dev !== v.dev; }, text: function () { return "a poll of another device from the file server: answered"; } },
    { id: "user", test: function (f, v) { return f.on === v.dev && /User name: /.test(devOut(f)); }, text: function (f, v) { return v.kind === "level" ? "show snmp user on " + v.swName + ": the user, with no privacy protocol" : v.kind === "group" ? "show snmp user on " + v.swName + ": the user, in group " + v.grp : "show snmp user on " + v.swName + ": the user, its group and protocols as the records have them"; } },
    { id: "group", test: function (f, v) { return f.on === v.dev && /groupname: /.test(devOut(f)); }, text: function (f, v) { return "show snmp group on " + v.swName + ": only the records' group, " + v.group; } }
  ],
  summary(v) {
    const how = { auth: "with the authentication passphrase typed " + v.typo + " for the records' one: the switch's key and the server's never match, so every poll fails authentication", level: "with authentication and no privacy: the group requires encryption, and a poll at authPriv asks for more than the user has", group: "in a group called " + v.grp + ", which the switch doesn't have: the user is let in and allowed to read nothing" };
    return { cause: "On Friday the contractor deleted " + v.swName + "'s monitoring user and made it again " + how[v.kind] + ". He saved it. A user's passphrases are kept only as keys, so the running configuration showed nothing wrong.", fix: "On " + v.swName + ": no snmp-server user " + v.user + " " + (v.kind === "group" ? v.grp : v.group) + " v3, then the user made again as the records have it (group " + v.group + ", auth sha, priv aes 128, the records' passphrases), saved. snmpget from the file server: answered." };
  }
};

/* ---------------------------------------------------------------- EN-04 */
/* The security team's capture of the service desk PC holds the wrong thing. Their standing capture (EN-J2): the PC's port on the 1F access
   switch mirrored both ways to the port cabled to the file server's eno3, tcpdump on the server. On Friday a contractor tidied the switch
   and made the session again from his notes, and saved: the help desk PC's port as its source, or the PC's port in one direction only
   (what it sends), or its copy sent to a spare port nothing is cabled to. This morning's capture shows it. The fix: the session as the
   records have it, saved, and the capture taken again; read back, it holds the PC's traffic both ways. */
const EN04_PC = function (sim) { return (sim.addr("sd1") || {}).ip; };
const EN04 = {
  id: "EN-04", n: "04", level: 5, site: "hq", tier: "common", title: "The security team's capture of the service desk PC holds the wrong thing", priority: 2, due: "4 h",
  kinds: ["source", "dir", "dest"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, M = p.mon, r = rng(hash("EN-04:" + seed)), kind = r.pick(EN04.kinds), sw = sim.d[M.sw].sw;
    let spare = null; for (let k = 3; k <= 22 && !spare; k++) if (String(k) !== M.dst && String(k) !== M.src && !sim.cableAt(M.sw, String(k))) spare = String(k);
    const src = kind === "source" ? "2" : M.src;   /* the help desk PC's port, beside the service desk PC's */
    onGear(sim, M.sw, ["configure terminal", "no monitor session " + M.session, "monitor session " + M.session + " source interface gi0/" + src + (kind === "dir" ? " rx" : ""), "monitor session " + M.session + " destination interface gi0/" + (kind === "dest" ? spare : M.dst), "end", "copy running-config startup-config", ""]);
    /* this morning: the security team's capture, as they always take it */
    lxExec(sim, "fsrv", { via: "ssh", mode: "shell", user: p.srv.user, root: true, tries: 0, sudoOk: true }, "tcpdump -i " + M.nic + " -n -c 50 -w " + M.file);
    sim.bump(); freeze(sim);
    const hd = sim.d.hd1 ? (sim.addr("hd1") || {}).ip : null;
    return { sim: sim, v: { kind: kind, plan: p, sw: M.sw, swName: "the 1F access switch", host: p.sw[M.sw].host, addr: entAddr(p, M.sw), session: M.session, src: M.src, dst: M.dst, spare: spare, file: M.file, nic: M.nic, pc: EN04_PC(sim), hd: hd, before: JSON.stringify(sim.d.fsrv.lx.files[M.file] || null) } };
  },
  brief(v) {
    const what = { source: "none of the service desk PC's traffic: it's all another computer's", dir: "only what the service desk PC sends: nothing coming back to it", dest: "nothing from any desk at all, only the switches talking to each other" }[v.kind];
    return { quote: "Security took their usual capture of the service desk PC on the file server this morning, " + v.file + ", for an investigation, and it holds " + what + ". It was fine last week. On Friday a contractor tidied the 1F access switch's configuration and made its mirror session again from his notes, and saved." };
  },
  mason: "A mirror is three settings: what it copies, which way, and where the copy goes. Whatever is cabled to the far end sees the copy, and nothing else does.",
  affected: function () { return "sd1"; },
  options(v) {
    const all = {
      source: { id: "source", text: "The mirror copies another desk's port, not the service desk PC's" },
      dir: { id: "dir", text: "The mirror copies only what the service desk PC sends, not what comes back to it" },
      dest: { id: "dest", text: "The mirror sends its copy to a port nothing is cabled to, not the one the file server's eno3 is on" }
    };
    const why = {
      source: "show monitor session on the 1F access switch has the service desk PC's port as its source (against show interfaces status), and the capture has the PC's own address in it.",
      dir: "show monitor session lists the source under Both, and the capture's packets go both ways: whatever it copies, it copies whole.",
      dest: "show monitor session's destination is the port the file server's eno3 is cabled to (the runs table), and the capture holds desks' traffic, not only the switches' own."
    };
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN04.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "vlan", text: "The mirror copies the service desk's whole VLAN, and the PC's traffic is lost among the others'", why: "show monitor session lists one source interface and no source VLANs." },
      { id: "eno3", text: "The file server's eno3 is down, so tcpdump captures nothing useful", why: "ip link show eno3 on the file server says it's UP, and tcpdump on it captured packets: it hears whatever the switch sends it." },
      { id: "pcoff", text: "The service desk PC's port is shut, so there's no traffic of its own to copy", why: "The service desk PC is working: ipconfig and a ping from it, and show interfaces status lists its port connected." }
    ]);
  },
  rung1(v) { return "On the file server: tcpdump -n -r " + v.file + ", and whose addresses are in it. Then SSH to the 1F access switch: show monitor session " + v.session + ", against show interfaces status and the runs table."; },
  rung2() { return "A mirroring session has sources (a port, with a direction: both, rx or tx) and a destination port; a port mirrors what it receives (rx) or sends (tx), and only what's cabled to the destination sees the copy."; },
  fixHints(v) { return ["show monitor session " + v.session + " on the 1F access switch: its source, its direction, its destination.", "The records: the service desk PC's port, both ways, to the port cabled to the file server's eno3.", "Saved; then the capture taken again, as security takes it, and read back."]; },
  spanRight(c, v) { const S = c && c.span && c.span[String(v.session)]; return !!S && Object.keys(c.span).length === 1 && S.src.length === 1 && S.src[0].ifc === "GigabitEthernet0/" + v.src && S.src[0].dir === "both" && !(S.vlans || []).length && S.dst.length === 1 && S.dst[0] === "GigabitEthernet0/" + v.dst; },
  /* the capture file security reads: the PC's traffic both ways */
  capOk(sim, v) { const E = (sim.d.fsrv.lx.files || {})[v.file], P = E && E.pcap; return !!P && P.some(function (q) { return q.from === v.pc; }) && P.some(function (q) { return q.to === v.pc; }); },
  exhibits(sim, v) { return !EN04.spanRight(sim.d[v.sw].sw, v) && !EN04.capOk(sim, v) && online(sim, "sd1"); },
  fixed(sim, v) { const sw = sim.d[v.sw].sw; return EN04.spanRight(sw, v) && EN04.spanRight(sw.startup, v) && EN04.capOk(sim, v); },
  partial(v, sim) {
    const sw = sim.d[v.sw].sw;
    if (!EN04.spanRight(sw, v)) return "The capture holds the PC's traffic both ways, but the session isn't the records' one: the service desk PC's port alone, both ways, to the file server's port.";
    if (!EN04.spanRight(sw.startup, v)) return "The capture is right, but the 1F access switch's saved configuration still has Friday's session: after a reload security gets the wrong thing again.";
    return "It works, but not the way the records have it.";
  },
  /* the capture read back on the file server, the PC's address on both sides */
  proves(f, sim, v) { const o = srvOut(f); return !!o && /tcpdump/.test(f.line) && /-r\b/.test(f.line) && o.indexOf("IP " + v.pc + ".") >= 0 && o.indexOf("> " + v.pc + ".") >= 0 && EN04.capOk(sim, v); },
  proofText: "the new capture read back, the PC's traffic both ways",
  evidence: [
    { id: "cap", test: function (f, v) { const o = srvOut(f); return !!o && /tcpdump/.test(f.line) && f.line.indexOf(v.file) >= 0 && /-r\b/.test(f.line) && !(o.indexOf("IP " + v.pc + ".") >= 0 && o.indexOf("> " + v.pc + ".") >= 0); }, text: function (f, v) { return { source: "security's capture: none of the service desk PC's traffic, another computer's", dir: "security's capture: only packets from the service desk PC, none to it", dest: "security's capture: only the switches' own STP and LLDP" }[v.kind]; } },
    { id: "show", test: function (f, v) { return f.on === v.sw && /Destination Ports\s+:/.test(devOut(f)); }, text: function (f, v) { return { source: "show monitor session on the 1F access switch: its source is port 2, the help desk PC's", dir: "show monitor session on the 1F access switch: the PC's port, RX Only", dest: "show monitor session on the 1F access switch: its destination is port " + v.spare + ", not the file server's" }[v.kind]; } },
    { id: "status", test: function (f, v) { return f.on === v.sw && /Port\s+Name\s+Status/.test(devOut(f)); }, text: function () { return "show interfaces status on the 1F access switch: the service desk PC on port 1"; } }
  ],
  summary(v) {
    const how = { source: "with the help desk PC's port, gi0/2, as its source in place of the service desk PC's, gi0/" + v.src, dir: "with the service desk PC's port in one direction only, rx (what the PC sends)", dest: "with its copy going to gi0/" + v.spare + ", where nothing is cabled, in place of gi0/" + v.dst + ", the file server's eno3" };
    return { cause: "On Friday the contractor made the 1F access switch's mirror session again " + how[v.kind] + ", and saved it. The file server hears only what the switch copies to its port, so security's capture held the wrong thing.", fix: "On the 1F access switch: no monitor session " + v.session + ", then monitor session " + v.session + " source interface gi0/" + v.src + " (both ways), destination interface gi0/" + v.dst + ", saved. On the file server: sudo tcpdump -i " + v.nic + " -n -c 50 -w " + v.file + ", and tcpdump -n -r " + v.file + ": the PC's traffic both ways." };
  }
};

/* ---------------------------------------------------------------- EN-05 */
/* The branch's traffic on the VPN since Friday. The branch has two ways to HQ, both in OSPF: the leased line, and the VPN over its internet
   fibre as the backup (a tunnel costs 1000; the line, 1). On Friday a contractor tidied the branch router's routing to a template, and
   saved: the line made passive (no hellos on it), or its network statement put in area 1, or the line's OSPF cost set to 2000 ("a higher
   number is better"). Either way OSPF sends everything over the tunnel: the branch still works, slowly, over its internet fibre, and the
   leased line the business pays for carries nothing. The fix: the branch router's OSPF as the records have it, saved; then a trace from a
   branch desk to HQ over the line. */
/* a router's OSPF as configured, in an order that doesn't depend on the order the lines were typed */
const ospfKey = function (O) { if (!O) return "none"; const o = Object.assign({}, O, { nets: (O.nets || []).map(function (x) { return x.net + "/" + x.wild + "/" + x.area; }).sort(), passive: (O.passive || []).slice().sort(), active: (O.active || []).slice().sort() }); return JSON.stringify(Object.keys(o).sort().reduce(function (m, k) { m[k] = o[k]; return m; }, {})); };
const EN05 = {
  id: "EN-05", n: "05", level: 5, site: "branch", tier: "common", title: "The branch's calls break up, and the leased line carries nothing", priority: 2, due: "4 h",
  kinds: ["passive", "area", "cost"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, Br = p.branch, r = rng(hash("EN-05:" + seed)), kind = r.pick(EN05.kinds), pc = r.pick(["bpc1", "bpc2"]);
    const ospf0 = JSON.stringify(sim.d.brt.sw.ospf), port = "GigabitEthernet0/" + Br.brPort.replace(/^Gi0\//, "");
    const lines = kind === "passive" ? ["router ospf 1", "passive-interface " + Br.brPort, "exit"] : kind === "area" ? ["router ospf 1", "no network " + Br.link.net + " 0.0.0.3 area 0", "network " + Br.link.net + " 0.0.0.3 area 1", "exit"] : ["interface " + Br.brPort, "ip ospf cost 2000", "exit"];
    /* typed from a branch desk, as the contractor did it */
    const run = function (l) { exec(sim, pc, l); };
    ["ssh " + p.user + "@" + Br.lan.gw, p.userPw, "enable", p.secret, "configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"]).forEach(run);
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, pc: pc, pcName: name(sim, pc), br: Br.name, host: Br.host, gw: Br.lan.gw, line: Br.link, port: port, portShort: Br.brPort, fs: p.srv.fsrv.ip, ospf0: ospf0 } };
  },
  brief(v) { return { quote: "Since Friday the " + v.br + " branch's calls to HQ break up and its internet crawls. The provider rang: the leased line has carried nothing since Friday afternoon, and the branch's internet fibre is full. Everything still works, slowly. On Friday a contractor tidied the branch router's routing to match a template, and saved it." }; },
  mason: "Two ways to the same place: OSPF picks the cheaper one it has a neighbour on. Find out which way the traffic goes now, then why OSPF stopped using the line.",
  affected: function (v) { return v.pc; },
  options(v) {
    const all = {
      passive: { id: "passive", text: "The branch router's end of the leased line was made passive: it sends no hellos there, so no neighbour forms across the line" },
      area: { id: "area", text: "The branch router's end of the leased line was put in another OSPF area, so the routers on the line won't become neighbours" },
      cost: { id: "cost", text: "The leased line's OSPF cost at the branch was set higher than the VPN's, so the routes over the tunnel are cheaper" }
    };
    const why = {
      passive: "show ip protocols on the branch router lists only the branch's LAN as passive, and show ip ospf interface lists the line with hellos every 10 seconds.",
      area: "show ip protocols on the branch router has the line's network in area 0, the area HQ's edge router has it in.",
      cost: "show ip ospf interface brief on the branch router has the line at cost 1: cheaper than the tunnel's 1000, if a neighbour forms across it."
    };
    const nbr = v.kind === "cost";
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN05.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "down", text: "The leased line itself is down: a fibre or a module failed on Friday", why: "show interfaces " + v.portShort + " on the branch router is up, line protocol up, and the edge router's end of the line answers a ping from it." },
      { id: "edge", text: "HQ's edge router stopped running OSPF on its end of the line", why: nbr ? "show ip ospf neighbor on the branch router lists the edge router FULL across the line: its end is running OSPF." : "The edge router's configuration wasn't touched on Friday, and it's still the VPN's neighbour, in the same OSPF process: the change is at the branch." },
      { id: "isp", text: "The branch's internet provider is throttling its fibre", why: "The fibre is full because everything to HQ goes over it inside the VPN: tracert from a branch desk goes through the tunnel, not the line." }
    ]);
  },
  rung1(v) { return "From " + v.pcName + ": tracert -d to the file server, and which way the second hop goes. Then SSH to the branch router: show ip ospf neighbor, show ip ospf interface brief, show ip protocols."; },
  rung2() { return "OSPF forms a neighbour on a link only where both ends send hellos and agree on the area (and the subnet); of the routes it has, it uses the one with the lowest total cost. A passive interface is advertised and says no hello."; },
  fixHints(v) { return ["Which way the traffic goes now: the second hop of a trace from a branch desk.", "The records: OSPF, process 1, area 0, across both, the line preferred.", "Put the branch router back as the records have it, and save."]; },
  viaLine(sim, v, dev, ip) { const r = sim.route(dev || v.pc, ip || v.fs); return !!r && !r.fail && (r.hops || []).indexOf(v.line.hq) >= 0; },
  ospfRight(c, v) { if (!c) return false; const port = (c.ifs || {})[v.port]; return ospfKey(c.ospf) === ospfKey(JSON.parse(v.ospf0)) && !!port && !port.ospfCost; },
  exhibits(sim, v) { return !EN05.viaLine(sim, v) && !!sim.route(v.pc, v.fs) && !sim.route(v.pc, v.fs).fail; },
  fixed(sim, v) { const sw = sim.d.brt.sw; return EN05.ospfRight(sw, v) && EN05.ospfRight(sw.startup, v) && EN05.viaLine(sim, v) && EN05.viaLine(sim, v, v.pc === "bpc1" ? "bpc2" : "bpc1"); },
  partial(v, sim) {
    const sw = sim.d.brt.sw;
    if (!EN05.ospfRight(sw, v)) return "The branch's traffic takes the line again, but the branch router's OSPF isn't as the records have it: process 1, area 0 across both, the line at its own cost.";
    if (!EN05.ospfRight(sw.startup, v)) return "The traffic takes the line again, but the branch router's saved configuration still has Friday's change: after a reload it's all back on the VPN.";
    return "It works, but not the way the records have it.";
  },
  /* a trace from a branch desk to HQ that goes over the line */
  proves(f, sim, v) { return f.cmd === "tracert" && (f.dev === "bpc1" || f.dev === "bpc2") && f.ok === true && EN05.viaLine(sim, v, f.dev, f.target); },
  proofText: "a trace from a branch desk to HQ, over the leased line",
  evidence: [
    { id: "trace", test: function (f, v, sim) { return f.cmd === "tracert" && (f.dev === "bpc1" || f.dev === "bpc2") && f.ok === true && !EN05.viaLine(sim, v, f.dev, f.target); }, text: function (f, v) { return "tracert from a branch desk to HQ: the second hop is the tunnel's far end, not the line's"; } },
    { id: "nbr", test: function (f, v) { return f.on === "brt" && /Neighbor ID\s+Pri\s+State/.test(devOut(f)); }, text: function (f, v) { return v.kind === "cost" ? "show ip ospf neighbor on the branch router: the edge router FULL on the line and on the tunnel" : "show ip ospf neighbor on the branch router: a neighbour on the tunnel only"; } },
    { id: "route", test: function (f, v) { return f.on === "brt" && /Gateway of last resort/.test(devOut(f)) && /via \S+, Tunnel0/.test(devOut(f)); }, text: function () { return "show ip route on the branch router: HQ's networks over Tunnel0"; } },
    { id: "cfg", test: function (f, v) { const o = devOut(f); return f.on === "brt" && (v.kind === "passive" ? new RegExp("passive-interface " + v.port).test(o) || /Passive Interface/.test(o) && o.indexOf(v.port) >= 0 : v.kind === "area" ? /area 1\b/.test(o) : /ip ospf cost 2000|\b2000\b/.test(o)); }, text: function (f, v) { return { passive: "the branch router's OSPF: the line passive", area: "the branch router's OSPF: the line's network in area 1", cost: "the branch router's line: OSPF cost 2000" }[v.kind]; } }
  ],
  summary(v) {
    const how = { passive: "made the line passive (passive-interface " + v.portShort + ")", area: "put the line's network statement in area 1", cost: "set the line's OSPF cost to 2000" };
    return { cause: "On Friday the contractor " + how[v.kind] + " on the branch router, and saved it. " + (v.kind === "cost" ? "The tunnel's routes, at cost 1000, became the cheaper ones" : "No neighbour formed across the line, so the only routes left were the tunnel's") + ": the branch's traffic to HQ went inside the VPN over its internet fibre, and the leased line carried nothing.", fix: "On the branch router: " + { passive: "router ospf 1, no passive-interface " + v.portShort, area: "router ospf 1, no network " + v.line.net + " 0.0.0.3 area 1, network " + v.line.net + " 0.0.0.3 area 0", cost: "interface " + v.portShort + ", no ip ospf cost" }[v.kind] + ", saved. tracert from a branch desk: the second hop is " + v.line.hq + ", the edge router's end of the line." };
  }
};

/* ---------------------------------------------------------------- EN-06 */
/* Both branch desks without a network on Monday morning. The branch's desks take their addresses from the file server's DHCP service
   through the branch router (its ip helper-address, EN-J3). On Friday two tidy-ups happened: a contractor tidied the branch router's
   configuration, and the server team tidied the DHCP server's file. One of them broke the branch: the router's helper typed with the
   backup server's address (.11 for .10), where no DHCP server answers; or the branch's subnet left out of the server's file; or its
   gateway option changed to the template's .254. Over the weekend the desks' leases ran out, and at nine this morning both asked again.
   The fix: at its source (the router, saved; or the file, and the service restarted on it), then each desk asking again, and reaching HQ. */
const EN06_DESKS = ["bpc1", "bpc2"];
const branchBlock = function (t, net) { const m = new RegExp("(\\n# [^\\n]*\\n)?subnet " + net.replace(/\./g, "\\.") + " netmask [^{]*\\{[^}]*\\}\\n").exec(t); return m ? m[0] : null; };
const EN06 = {
  id: "EN-06", n: "06", level: 5, site: "branch", tier: "common", title: "Both branch desks without a network on Monday morning", priority: 1, due: "1 h",
  kinds: ["helper", "nosub", "routers"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, Br = p.branch, r = rng(hash("EN-06:" + seed)), kind = r.pick(EN06.kinds), fs = p.srv.fsrv.ip, bk = p.srv.bksrv.ip;
    const F = sim.d.fsrv.lx.files, t0 = F[DH.CONF].text, block = branchBlock(t0, Br.lan.net), bad = Br.lan.net.replace(/\.0$/, ".254");
    const root = { via: "ssh", mode: "shell", user: p.srv.user, root: true, tries: 0, sudoOk: true };
    if (kind === "helper") { const run = function (l) { exec(sim, "bpc1", l); }; ["ssh " + p.user + "@" + Br.lan.gw, p.userPw, "enable", p.secret, "configure terminal", "interface " + Br.lanPort, "no ip helper-address " + fs, "ip helper-address " + bk, "end", "copy running-config startup-config", "", "exit"].forEach(run); }
    else {
      const t = kind === "nosub" ? t0.replace(block, "") : t0.replace(block, block.replace(/option routers [^;]*;/, "option routers " + bad + ";"));
      F[DH.CONF] = { text: t, at: "Nov 20 17:12" }; lxExec(sim, "fsrv", root, "systemctl restart isc-dhcp-server");
    }
    /* the weekend: both desks' leases ran out; at nine this morning both asked again */
    EN06_DESKS.forEach(function (id) { const f = sim.d[id].ifaces[0]; f.lease = null; sim.dhcp(id, "boot"); });
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, br: Br.name, host: Br.host, gw: Br.lan.gw, net: Br.lan.net, lanPort: Br.lanPort, fs: fs, bk: bk, bad: bad, block0: block, helpers0: JSON.stringify([fs]) } };
  },
  brief(v) { return { quote: "Neither desk at the " + v.br + " branch can reach anything this morning: not HQ's files, not email, not the internet. They were fine on Friday. On Friday afternoon a contractor tidied the branch router's configuration, and the server team tidied the DHCP server's file on the file server; both say they changed nothing that matters." }; },
  mason: "Start at the desk: what did it get when it asked for an address, and from whom? That tells you which end to look at.",
  affected: function () { return "bpc1"; },
  options(v) {
    const all = {
      helper: { id: "helper", text: "The branch router relays the desks' requests for an address to a server where no DHCP service answers" },
      nosub: { id: "nosub", text: "The DHCP server's file has nothing for the branch's network, so it doesn't answer requests from there" },
      routers: { id: "routers", text: "The branch's leases now carry a default gateway that isn't the branch router, so the desks can't leave their network" }
    };
    const why = {
      helper: "show running-config on the branch router: its LAN port relays to the file server, " + v.fs + ".",
      nosub: "The DHCP server's file has a subnet for the branch's network (cat /etc/dhcp/dhcpd.conf).",
      routers: v.kind === "nosub" || v.kind === "helper" ? "The desks have no lease at all to carry a gateway: ipconfig shows an address they gave themselves (169.254)." : ""
    };
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN06.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "line", text: "The leased line is down, so nothing from the branch gets to HQ", why: "show ip ospf neighbor on the branch router lists the edge router FULL across the line, and the line's far end answers a ping from the router." },
      { id: "stopped", text: "The DHCP service on the file server is stopped", why: "HQ's desks still get their addresses from it (ipconfig /renew on an HQ desk), and systemctl status isc-dhcp-server says it's active." },
      { id: "ports", text: "The branch switch's ports to the desks were shut in the tidy-up", why: "Each desk's adapter is connected: ipconfig shows it with an address, never Media disconnected." }
    ]);
  },
  rung1(v) { return "On a branch desk: ipconfig /all (its address, its gateway, and its DHCP server), then ipconfig /renew. Then the two ends of the relay: the branch router's running configuration, and the DHCP server's file and its log (journalctl -u isc-dhcp-server)."; },
  rung2() { return "A desk asks for an address with a broadcast; a router carries it on only to the address its relay names, and the DHCP server answers only for a network it has a subnet for, with the options that subnet gives."; },
  fixHints(v) { return ["What the desk got when it asked: nothing (an address it gave itself), or a lease, and which server gave it.", "The records: the desks addressed by the file server through the branch router, their gateway the branch router.", "Put it right where it went wrong; then each desk asks again."]; },
  helpersRight(c, v) { const f = c && (c.ifs || {})["GigabitEthernet0/" + v.lanPort.replace(/^Gi0\//, "")]; return !!f && JSON.stringify(f.helpers || []) === v.helpers0; },
  serverRight(sim, v) { const F = sim.d.fsrv.lx.files[DH.CONF], t = (F && F.text) || "", b = branchBlock(t, v.net), D = sim.d.fsrv.lx.dhcpd; return !!b && b.replace(/^\n# [^\n]*\n/, "") === v.block0.replace(/^\n# [^\n]*\n/, "") && !!D && D.state === "active" && !!D.run && D.run.file === t; },
  deskRight(sim, v, id) { const l = sim.d[id].ifaces[0].lease; return !!l && l.server === v.fs && l.gw === v.gw && online(sim, id); },
  exhibits(sim, v) { return EN06_DESKS.every(function (id) { return !EN06.deskRight(sim, v, id); }); },
  fixed(sim, v) { const sw = sim.d.brt.sw; return EN06.helpersRight(sw, v) && EN06.helpersRight(sw.startup, v) && EN06.serverRight(sim, v) && EN06_DESKS.every(function (id) { return EN06.deskRight(sim, v, id); }); },
  partial(v, sim) {
    const sw = sim.d.brt.sw, l = EN06_DESKS.map(function (id) { return EN06.deskRight(sim, v, id); });
    if (!EN06.helpersRight(sw, v)) return "The desks work, but the branch router doesn't relay as the records have it: to the file server alone.";
    if (!EN06.helpersRight(sw.startup, v)) return "The desks work, but the branch router's saved configuration still relays to the wrong server: after a reload the desks lose their addresses at the next renewal.";
    if (!EN06.serverRight(sim, v)) return "The desks work, but the branch's subnet in the DHCP server's file isn't as the records have it, or the service isn't running what the file says.";
    if (l.indexOf(false) >= 0) return "One desk works; the other still has what it got this morning: it has to ask again too.";
    return "It works, but not the way the records have it.";
  },
  /* a branch desk reaching HQ */
  proves(f, sim, v) { return f.cmd === "ping" && EN06_DESKS.indexOf(f.dev) >= 0 && f.replies > 0 && !!f.ip && f.ip.indexOf(v.net.replace(/0$/, "")) !== 0; },
  proofText: "a ping from a branch desk to HQ that gets replies",
  evidence: [
    { id: "apipa", test: function (f, v) { return EN06_DESKS.indexOf(f.dev) >= 0 && f.cmd === "ipconfig" && !!f.apipa; }, text: function () { return "ipconfig on a branch desk: an address it gave itself (169.254), no DHCP server answered"; } },
    { id: "badgw", test: function (f, v) { return EN06_DESKS.indexOf(f.dev) >= 0 && f.cmd === "ipconfig" && f.gw === v.bad; }, text: function (f, v) { return "ipconfig /all on a branch desk: a lease from the file server, its default gateway " + v.bad; } },
    { id: "relay", test: function (f, v) { return f.on === "brt" && /ip helper-address/.test(devOut(f)); }, text: function (f, v) { return "the branch router's LAN port: ip helper-address " + (v.kind === "helper" ? v.bk : v.fs); } },
    { id: "conf", test: function (f, v) { const o = srvOut(f); return !!o && /dhcpd\.conf/.test(f.line) && /subnet /.test(o); }, text: function (f, v) { return v.kind === "nosub" ? "the DHCP server's file: no subnet for the branch's network" : v.kind === "routers" ? "the DHCP server's file: the branch's subnet with option routers " + v.bad : "the DHCP server's file: the branch's subnet as the records have it"; } }
  ],
  summary(v) {
    const how = { helper: "the contractor retyped the branch router's relay as ip helper-address " + v.bk + ", the backup server, where no DHCP service runs, and saved it", nosub: "the server team's tidy-up took the branch's subnet out of the DHCP server's file and restarted the service: it no longer answered for the branch's network", routers: "the server team's tidy-up changed the branch's option routers to " + v.bad + " and restarted the service: every lease told the desks to leave their network through an address nobody has" };
    return { cause: "On Friday " + how[v.kind] + ". Over the weekend the desks' leases ran out, and when they asked again on Monday " + (v.kind === "routers" ? "they got leases with the wrong gateway." : "no answer came back: they gave themselves 169.254 addresses."), fix: { helper: "On the branch router: interface " + v.lanPort + ", no ip helper-address " + v.bk + ", ip helper-address " + v.fs + ", saved.", nosub: "On the file server: the branch's subnet put back in /etc/dhcp/dhcpd.conf (its range and gateway as the records have them), dhcpd -t, and the service restarted.", routers: "On the file server: option routers " + v.gw + " in the branch's subnet, dhcpd -t, and the service restarted." }[v.kind] + " Then ipconfig /renew on both desks, and a ping to HQ." };
  }
};

/* ---------------------------------------------------------------- EN-07 */
/* The repair shop's counter can't open the job sheets on the file server. The shop (EN-J4) runs its old contractor's EIGRP, joined to our
   OSPF at the branch router, which redistributes each into the other; the shop router reaches the file server's network by what EIGRP
   learned (external, distance 170). On Friday two people worked on it: the shop's old contractor "put back a route from his notes" on the
   shop router, the static route to the old VPN box (gone with the cancelled line): at distance 1, or at 120 ("a backup route"), either way
   beating EIGRP's 170; or our contractor tidied the branch router and typed its redistribution into EIGRP without the seed metric, so
   nothing from OSPF goes into EIGRP at all. The fix: at its source, saved; then the counter reaching the file server. */
const shopSrv = function (p) { return { net: p.srv.fsrv.ip.replace(/\.\d+$/, ".0"), mask: "255.255.255.0" }; };
const EN07 = {
  id: "EN-07", n: "07", level: 5, site: "shop", tier: "common", title: "The repair shop's counter can't open the job sheets", priority: 2, due: "2 h",
  kinds: ["static", "floating", "metric"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, P = p.shop, r = rng(hash("EN-07:" + seed)), kind = r.pick(EN07.kinds), sn = shopSrv(p), fs = p.srv.fsrv.ip;
    const eig0 = JSON.stringify(sim.d.brt.sw.eigrp), run = function (from, lines) { lines.forEach(function (l) { exec(sim, from, l); }); };
    if (kind === "metric") run("bpc1", ["ssh " + p.user + "@" + p.branch.lan.gw, p.userPw, "enable", p.secret, "configure terminal", "router eigrp " + P.as, "no redistribute ospf 1", "redistribute ospf 1", "end", "copy running-config startup-config", "", "exit"]);
    else run("spc1", ["ssh " + P.user + "@" + P.lan.gw, P.userPw, "enable", P.secret, "configure terminal", "ip route " + sn.net + " " + sn.mask + " " + P.lan.vpn + (kind === "floating" ? " 120" : ""), "end", "copy running-config startup-config", "", "exit"]);
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, shop: P.name, host: P.host, gw: P.lan.gw, vpn: P.lan.vpn, as: P.as, sn: sn, fs: fs, eig0: eig0, brGw: p.branch.lan.gw } };
  },
  brief(v) { return { quote: "Since Friday the counter at " + v.shop + " can't open the job sheets on the file server. On Friday afternoon two people worked on the routers: the shop's old contractor did something on the shop router (\"put back a route from my notes\"), and our contractor tidied the branch router next door. Both say what they did can't have done this." }; },
  mason: "Two routing protocols meet at the branch router, and the shop router picks from what it knows. Read the shop router's table for the file server's address: where it sends it, and how it learned that.",
  affected: function () { return "spc1"; },
  options(v) {
    const all = {
      static: { id: "static", text: "The shop router has a static route to the file server's network again, to the old VPN box, and it beats what EIGRP learned" },
      floating: { id: "floating", text: "The shop router's route to the old VPN box came back as a backup route, but at a distance still lower than EIGRP's external 170, so it wins" },
      metric: { id: "metric", text: "The branch router's redistribution of OSPF into EIGRP has no seed metric, so nothing from HQ goes into EIGRP for the shop to learn" }
    };
    const why = {
      static: v.kind === "metric" ? "show ip route on the shop router has no static route for the file server's network: it has no route to it at all." : "",
      floating: v.kind === "metric" ? "show running-config | include ip route on the shop router: no route to the file server's network, at any distance." : "show ip route on the shop router: the static route's distance is 1, the default for a static route [1/0].",
      metric: "show ip eigrp topology on the shop router lists the file server's network, learned from the branch router (D EX): the branch hands it over."
    };
    if (v.kind === "floating") why.static = "show ip route " + v.fs + " on the shop router: the static route is at distance 120 [120/0], not a static route's default of 1.";
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN07.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "run", text: "The run through the wall between the shop and the branch is down", why: "show ip eigrp neighbors on the shop router lists the branch router across the run, and the branch router's end answers a ping." },
      { id: "nat", text: "HQ's edge router doesn't translate the shop's network any more", why: "The file server is inside: nothing between the shop and the file server is translated. Only traffic out to the internet goes through the edge router's translation." },
      { id: "lease", text: "The counter PC lost its address over the weekend", why: "ipconfig on the counter PC: its lease from the shop router, its gateway the shop router, and it pings the shop router." }
    ]);
  },
  rung1(v) { return "From the counter PC: tracert -d to the file server. Then SSH to the shop router (its own logins, on the card): show ip route " + v.fs + ", show ip route, show running-config | include ip route; and on the branch router, show running-config | section eigrp."; },
  rung2() { return "Of two routes to the same network, a router keeps the one with the lower administrative distance (connected 0, static 1, EIGRP 90, OSPF 110, EIGRP external 170), whatever its metric; a static route can carry a distance of its own. And EIGRP takes nothing redistributed without a seed metric."; },
  fixHints(v) { return ["show ip route for the file server's address on the shop router: which route it uses, and its distance in brackets.", "The records: the shop router reaches HQ by what EIGRP learns from the branch router; the old VPN box is gone.", "Put it right on the router where it went wrong, and save."]; },
  staticOk(c, v) { return !(c.routes || []).some(function (t) { return t.net === v.sn.net && t.mask === v.sn.mask && (t.ad == null ? 1 : t.ad) <= 170; }); },
  usesEigrp(sim, v) { const R = sim.rtView("srt"), rt = RT.lookup(R, v.fs, sim.rtLive("srt")); return !!rt && /^D/.test(rt.code); },
  eigRight(c, v) { const a = c && c.eigrp, b = JSON.parse(v.eig0); return !!a && JSON.stringify(a.redist || null) === JSON.stringify(b.redist || null) && a.as === b.as; },
  reach(sim, v) { const r = sim.route("spc1", v.fs); return !!r && !r.fail && !!(r.local || r.routed); },
  exhibits(sim, v) { return !EN07.reach(sim, v); },
  fixed(sim, v) { const s = sim.d.srt.sw, b = sim.d.brt.sw; return EN07.staticOk(s, v) && EN07.staticOk(s.startup, v) && EN07.eigRight(b, v) && EN07.eigRight(b.startup, v) && EN07.usesEigrp(sim, v) && EN07.reach(sim, v); },
  partial(v, sim) {
    const s = sim.d.srt.sw, b = sim.d.brt.sw;
    if (!EN07.usesEigrp(sim, v)) return "The counter reaches the file server, but the shop router doesn't get there by what EIGRP learned: a route typed by hand won't follow the network when it changes.";
    if (!EN07.eigRight(b, v)) return "The counter reaches the file server, but the branch router's redistribution isn't the records' one (OSPF into EIGRP at the network team's seed metric).";
    if (!EN07.staticOk(s.startup, v) || !EN07.eigRight(b.startup, v)) return "The counter works again, but a saved configuration still has Friday's change: after a reload the job sheets go again.";
    return "It works, but not the way the records have it.";
  },
  proves(f, sim, v) { return f.cmd === "ping" && f.dev === "spc1" && f.replies > 0 && f.ip === v.fs; },
  proofText: "a ping from the shop's counter PC to the file server that gets replies",
  evidence: [
    { id: "trace", test: function (f, v) { return f.cmd === "tracert" && f.dev === "spc1" && f.ok === false; }, text: function (f, v) { return v.kind === "metric" ? "tracert from the counter PC: the shop router has no way on to the file server" : "tracert from the counter PC: past the shop router, nothing answers"; } },
    { id: "route", test: function (f, v) { return f.on === "srt" && /Routing entry for|Gateway of last resort|% Network not in table/.test(devOut(f)); }, text: function (f, v) { return { static: "show ip route on the shop router: the file server's network by a static route via " + v.vpn + " [1/0]", floating: "show ip route on the shop router: the file server's network by a static route via " + v.vpn + " [120/0]", metric: "show ip route on the shop router: no route to the file server's network, and no D EX routes at all" }[v.kind]; } },
    { id: "brcfg", test: function (f, v) { return f.on === "brt" && /router eigrp/.test(devOut(f)); }, text: function (f, v) { return v.kind === "metric" ? "the branch router's EIGRP: redistribute ospf 1, with no metric" : "the branch router's EIGRP: redistribute ospf 1 with the seed metric"; } }
  ],
  summary(v) {
    return v.kind === "metric"
      ? { cause: "On Friday our contractor retyped the branch router's redistribution as redistribute ospf 1 with no metric, and saved it. EIGRP takes nothing redistributed without a seed metric, so the shop router learned nothing from HQ: no route to the file server's network, and no way out.", fix: "On the branch router: router eigrp " + v.as + ", redistribute ospf 1 metric with the network team's seed (bandwidth, delay, reliability, load, MTU), saved. The shop router learns HQ's networks again (D EX)." }
      : { cause: "On Friday the shop's old contractor put back ip route " + v.sn.net + " " + v.sn.mask + " " + v.vpn + (v.kind === "floating" ? " 120" : "") + " on the shop router, from his notes, and saved it: a static route at distance " + (v.kind === "floating" ? "120" : "1") + " beats what EIGRP learned from outside (170), and its next hop, the old VPN box, went back with the cancelled line.", fix: "On the shop router (its own logins): no ip route " + v.sn.net + " " + v.sn.mask + " " + v.vpn + (v.kind === "floating" ? " 120" : "") + ", saved. show ip route " + v.fs + ": D EX, from the branch router." };
  }
};

/* ---------------------------------------------------------------- EN-08 */
/* Provider A takes its line down for maintenance tonight; will the internet stay up? The edge router has two BGP sessions (EN-J5): A,
   preferred by weight, and B, the backup. The backup's session hasn't been up since Friday, so tonight everyone would be cut off. On
   Friday B asked for the session to be shut during their own maintenance window, and a contractor did it at our end; when he "opened it
   again" he retyped the neighbour from memory: the session left shut, or B's AS number typed wrong (refused with a notification), or B's
   address typed wrong (nothing answers there). The fix: the neighbour as the records have it, saved; then the session established. */
const EN08 = {
  id: "EN-08", n: "08", level: 5, site: "ispB", tier: "common", title: "Provider A's maintenance tonight: will the internet stay up?", priority: 1, due: "4 h",
  kinds: ["shut", "as", "ip"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, G = p.bgp, r = rng(hash("EN-08:" + seed)), kind = r.pick(EN08.kinds);
    const badAs = G.B.as + 1, badIp = G.B.net.replace(/\.\d+$/, function (m) { return "." + (+m.slice(1) - 3); });
    const bgp0 = JSON.stringify(sim.d.edge.sw.bgp), at = p.fw.out.edgeIp;
    const lines = kind === "shut" ? ["router bgp " + G.as, "neighbor " + G.B.peer + " shutdown"]
      : kind === "as" ? ["router bgp " + G.as, "no neighbor " + G.B.peer, "neighbor " + G.B.peer + " remote-as " + badAs]
      : ["router bgp " + G.as, "no neighbor " + G.B.peer, "neighbor " + badIp + " remote-as " + G.B.as];
    const run = function (l) { exec(sim, "sd1", l); };
    ["ssh " + p.user + "@" + at, p.userPw, "enable", p.secret, "configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"]).forEach(run);
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, G: G, at: at, badAs: badAs, badIp: badIp, bgp0: bgp0 } };
  },
  brief(v) { return { quote: "Provider A (" + v.G.A.name + ") is taking our line down for maintenance tonight from ten till two. We pay Provider B (" + v.G.B.name + ") to carry us when A is down: check it will, before tonight. B shut our session on Friday for their own maintenance, and asked us to shut our end too; our contractor did, and says he opened it again afterwards." }; },
  mason: "A backup you haven't tested isn't a backup. Ask the edge router how each BGP session is, then compare what it's told about Provider B with the records.",
  affected: function () { return "sd1"; },
  options(v) {
    const all = {
      shut: { id: "shut", text: "Our end of the session with Provider B is still shut down from Friday" },
      as: { id: "as", text: "Provider B's AS number was retyped wrong at our end, so B refuses the session" },
      ip: { id: "ip", text: "Provider B's address was retyped wrong at our end, so we ask for the session where nothing answers" }
    };
    const why = {
      shut: "show ip bgp summary on the edge router doesn't say Idle (Admin) for Provider B: the session isn't shut.",
      as: v.kind === "ip" ? "The neighbour our end is set up for carries B's AS from the records; it's the address that's not B's." : "show ip bgp summary lists Provider B with its AS from the records, " + v.G.B.as + ".",
      ip: "show ip bgp summary lists Provider B at its address from the records, " + v.G.B.peer + "."
    };
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN08.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "line", text: "Provider B's line is down", why: "show interfaces " + v.G.B.port + " on the edge router is up, line protocol up, and B's end, " + v.G.B.peer + ", answers a ping from the edge router." },
      { id: "ouras", text: "Our own AS number was typed wrong in the tidy-up", why: "show ip bgp summary: local AS number " + v.G.as + ", the records', and Provider A's session is established with it." },
      { id: "weight", text: "Provider A's weight stops the edge router using Provider B", why: "A weight chooses between routes the router has; with no session to Provider B there's no route from B to choose: show ip bgp lists one default route." }
    ]);
  },
  rung1(v) { return "SSH to the edge router (its address on the card): show ip bgp summary, and Provider B's line in it; then show running-config | section bgp, against the records."; },
  rung2() { return "A BGP session is established only when both ends are set up for each other: the right address, each other's AS number, and neither end shut. Idle (Admin) is shut; Idle is refused; Active is asking where nothing answers."; },
  fixHints(v) { return ["show ip bgp summary on the edge router: Provider B's state.", "The records: Provider B's AS number and its end's address.", "Put the neighbour right as the records have it, and save."]; },
  nbrRight(c, v) { const b = c && c.bgp; if (!b) return false; const want = JSON.parse(v.bgp0); return JSON.stringify((b.nbrs || []).map(function (n) { return [n.ip, n.remoteAs, n.weight || 0, !!n.shutdown]; }).sort()) === JSON.stringify(want.nbrs.map(function (n) { return [n.ip, n.remoteAs, n.weight || 0, !!n.shutdown]; }).sort()) && b.as === want.as; },
  established(sim, v) { const R = sim.bgpOf ? sim.bgpOf("edge") : null; return !!R && R.sessions.some(function (x) { return x.ip === v.G.B.peer && x.state === "Established"; }); },
  exhibits(sim, v) { return !EN08.established(sim, v); },
  fixed(sim, v) { const sw = sim.d.edge.sw; return EN08.nbrRight(sw, v) && EN08.nbrRight(sw.startup, v) && EN08.established(sim, v); },
  partial(v, sim) {
    const sw = sim.d.edge.sw;
    if (!EN08.nbrRight(sw, v)) return "Provider B's session is up, but the edge router's BGP isn't as the records have it: the two providers' neighbours, A preferred, and nothing else.";
    if (!EN08.nbrRight(sw.startup, v)) return "The session is up, but the edge router's saved configuration still has Friday's neighbour: after a reload, no backup again.";
    return "It works, but not the way the records have it.";
  },
  /* show ip bgp summary on the edge router with Provider B's session established (a prefix count where the state would be) */
  proves(f, sim, v) { const o = devOut(f); return f.on === "edge" && new RegExp("^" + v.G.B.peer.replace(/\./g, "\\.") + "\\s+4\\s+" + v.G.B.as + "\\s.*\\s\\d+\\s*$", "m").test(o) && EN08.established(sim, v); },
  proofText: "show ip bgp summary on the edge router, Provider B's session established",
  evidence: [
    { id: "sum", test: function (f, v) { return f.on === "edge" && /State\/PfxRcd/.test(devOut(f)) && !EN08.proves(f, null, v); }, text: function (f, v) { return { shut: "show ip bgp summary on the edge router: Provider B's session Idle (Admin)", as: "show ip bgp summary on the edge router: Provider B's session Idle, its AS given as " + v.badAs, ip: "show ip bgp summary on the edge router: a neighbour at " + v.badIp + ", Active" }[v.kind]; } },
    { id: "one", test: function (f, v) { return f.on === "edge" && /Network\s+Next Hop/.test(devOut(f)) && devOut(f).indexOf(v.G.B.peer) < 0; }, text: function () { return "show ip bgp on the edge router: one default route, Provider A's"; } },
    { id: "cfg", test: function (f, v) { return f.on === "edge" && /router bgp/.test(devOut(f)); }, text: function (f, v) { return { shut: "the edge router's BGP: neighbor " + v.G.B.peer + " shutdown", as: "the edge router's BGP: neighbor " + v.G.B.peer + " remote-as " + v.badAs, ip: "the edge router's BGP: neighbor " + v.badIp + " remote-as " + v.G.B.as }[v.kind]; } }
  ],
  summary(v) {
    const how = { shut: "left the session with Provider B shut (neighbor " + v.G.B.peer + " shutdown)", as: "retyped Provider B's neighbour with AS " + v.badAs + " for " + v.G.B.as + ": B's OPEN carries its real AS, so our end refused it", ip: "retyped Provider B's neighbour at " + v.badIp + " for " + v.G.B.peer + ": nothing answers BGP there" };
    return { cause: "On Friday our contractor " + how[v.kind] + ", and saved it. Provider A carried everything, so nobody noticed: tonight, with A down, the internet would have gone with it.", fix: "On the edge router: router bgp " + v.G.as + ", " + { shut: "no neighbor " + v.G.B.peer + " shutdown", as: "neighbor " + v.G.B.peer + " remote-as " + v.G.B.as, ip: "no neighbor " + v.badIp + ", neighbor " + v.G.B.peer + " remote-as " + v.G.B.as }[v.kind] + ", saved. show ip bgp summary: Provider B established, its default route a valid backup." };
  }
};

/* ---------------------------------------------------------------- EN-09 */
/* Provider B's bill: all our traffic has left through the backup since Friday. The edge router prefers Provider A by weight (200 on A's
   neighbour, EN-J5); with equal weights the tie goes on down BGP's list to the lower router ID, Provider B's. On Friday a contractor
   "tested the failover": he took A's weight off and never put it back, or moved it to B's neighbour, or gave B a weight above A's (300).
   Saved each time. The internet works, through the provider that bills by the gigabyte. The fix: the weights as the records have them,
   saved; then a trace out through Provider A. */
const EN09 = {
  id: "EN-09", n: "09", level: 5, site: "ispA", tier: "common", title: "Provider B's bill tripled: everything leaves through the backup", priority: 2, due: "1 day",
  kinds: ["removed", "moved", "higher"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, G = p.bgp, r = rng(hash("EN-09:" + seed)), kind = r.pick(EN09.kinds), at = p.fw.out.edgeIp, bgp0 = JSON.stringify(sim.d.edge.sw.bgp);
    const lines = ["router bgp " + G.as].concat(kind === "removed" ? ["no neighbor " + G.A.peer + " weight " + G.weight] : kind === "moved" ? ["no neighbor " + G.A.peer + " weight " + G.weight, "neighbor " + G.B.peer + " weight " + G.weight] : ["neighbor " + G.B.peer + " weight 300"]);
    const run = function (l) { exec(sim, "sd1", l); };
    ["ssh " + p.user + "@" + at, p.userPw, "enable", p.secret, "configure terminal"].concat(lines, ["end", "clear ip bgp *", "copy running-config startup-config", "", "exit"]).forEach(run);
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, G: G, at: at, bgp0: bgp0 } };
  },
  brief(v) { return { quote: "Provider B's (" + v.G.B.name + ") bill for November is three times last month's, and they say all our traffic has gone through them since Friday evening. B is our backup, paid by the gigabyte; A carries us at a flat rate. Nothing's down. On Friday our contractor tested that we'd fail over to B, and says he put everything back afterwards." }; },
  mason: "Two providers, two default routes, and the router keeps one. Find out which it keeps now, then why: BGP goes down its list in order until something differs.",
  affected: function () { return "sd1"; },
  options(v) {
    const all = {
      removed: { id: "removed", text: "Provider A's weight was taken off, so the two routes tie on weight and the tie goes to Provider B" },
      moved: { id: "moved", text: "The weight that makes Provider A preferred was moved to Provider B's neighbour" },
      higher: { id: "higher", text: "Provider B's neighbour was given a weight higher than Provider A's" }
    };
    const why = {
      removed: "show ip bgp on the edge router still lists a weight on one of the two default routes: they don't tie on weight.",
      moved: v.kind === "removed" ? "Neither provider's route carries the weight now: show ip bgp lists both default routes at weight 0." : "show ip bgp: Provider A's route still carries its weight of " + v.G.weight + "; B's carries a higher one.",
      higher: v.kind === "removed" ? "Neither provider's route carries a weight: show ip bgp lists both default routes at weight 0." : "Provider A's route carries no weight at all now: show ip bgp lists it at 0, and B's at " + v.G.weight + ", the weight A used to have."
    };
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN09.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "adown", text: "Provider A's session went down, so the edge router fell back to B", why: "show ip bgp summary on the edge router: Provider A's session is established and sends its default route." },
      { id: "ospf", text: "The edge router's default route into OSPF now comes from Provider B's line", why: "OSPF hands on whatever default the edge router itself uses: the choice between the providers is made in the edge router's BGP, not in OSPF." },
      { id: "nat", text: "The edge router's translation sends everything out of Provider B's port", why: "Translation follows the route: show ip route on the edge router sends the default to Provider B before anything is translated." }
    ]);
  },
  rung1(v) { return "From a desk: tracert -d to an internet address, and which provider's address comes after the edge router. Then SSH to the edge router: show ip bgp (the Weight column), and show running-config | section bgp, against the records."; },
  rung2() { return "BGP keeps one best path, chosen in order: the highest weight, then the highest local preference, the shortest AS path, and on down the list, the last tie going to the lower router ID. Weight is local to the router and set per neighbour."; },
  fixHints(v) { return ["show ip bgp on the edge router: which default route is best (>), and the weights.", "The records: Provider A preferred by its weight; Provider B the backup.", "Put the weights back as the records have them, and save."]; },
  nbrRight(c, v) { return EN08.nbrRight(c, v); },
  viaA(sim, v, dev, ip) { const r = sim.route(dev || "sd1", ip || "8.8.8.8"); return !!r && !r.fail && (r.hops || []).indexOf(v.G.A.peer) >= 0; },
  exhibits(sim, v) { return !EN09.viaA(sim, v) && EN08.established(sim, Object.assign({}, v, { G: v.G })); },
  fixed(sim, v) { const sw = sim.d.edge.sw; return EN09.nbrRight(sw, v) && EN09.nbrRight(sw.startup, v) && EN09.viaA(sim, v); },
  partial(v, sim) {
    const sw = sim.d.edge.sw;
    if (!EN09.nbrRight(sw, v)) return "Traffic leaves through Provider A again, but the edge router's weights aren't as the records have them: " + v.G.weight + " on A's neighbour, none on B's.";
    if (!EN09.nbrRight(sw.startup, v)) return "Traffic leaves through Provider A again, but the edge router's saved configuration still has Friday's weights: after a reload it's all back on B.";
    return "It works, but not the way the records have it.";
  },
  /* a trace from a desk to the internet out through Provider A */
  proves(f, sim, v) { return f.cmd === "tracert" && f.ok === true && sim.d[f.dev] && sim.d[f.dev].kind !== "server" && EN09.viaA(sim, v, f.dev, f.target); },
  proofText: "a trace from a desk to the internet, out through Provider A",
  evidence: [
    { id: "trace", test: function (f, v, sim) { return f.cmd === "tracert" && f.ok === true && !EN09.viaA(sim, v, f.dev, f.target); }, text: function (f, v) { return "tracert from a desk to the internet: out through Provider B (" + v.G.B.peer + ")"; } },
    { id: "best", test: function (f, v) { return f.on === "edge" && /Network\s+Next Hop/.test(devOut(f)); }, text: function (f, v) { return { removed: "show ip bgp on the edge router: both default routes at weight 0, B's best", moved: "show ip bgp on the edge router: B's default route at weight " + v.G.weight + ", best; A's at 0", higher: "show ip bgp on the edge router: B's default route at weight 300, best; A's at " + v.G.weight }[v.kind]; } },
    { id: "cfg", test: function (f, v) { return f.on === "edge" && /router bgp/.test(devOut(f)); }, text: function (f, v) { return { removed: "the edge router's BGP: no weight on either neighbour", moved: "the edge router's BGP: neighbor " + v.G.B.peer + " weight " + v.G.weight, higher: "the edge router's BGP: neighbor " + v.G.B.peer + " weight 300" }[v.kind]; } }
  ],
  summary(v) {
    const how = { removed: "took Provider A's weight off (no neighbor " + v.G.A.peer + " weight " + v.G.weight + ") and never put it back: with the weights tied, BGP went on down its list to the lower router ID, Provider B's", moved: "moved the weight to Provider B's neighbour", higher: "gave Provider B's neighbour weight 300, above A's " + v.G.weight };
    return { cause: "On Friday our contractor, testing the failover, " + how[v.kind] + ", and saved it. BGP kept B's default route as the best, so everything left through the provider that bills by the gigabyte.", fix: "On the edge router: router bgp " + v.G.as + ", " + { removed: "neighbor " + v.G.A.peer + " weight " + v.G.weight, moved: "no neighbor " + v.G.B.peer + " weight " + v.G.weight + ", neighbor " + v.G.A.peer + " weight " + v.G.weight, higher: "no neighbor " + v.G.B.peer + " weight 300" }[v.kind] + ", saved (and clear ip bgp * so the new weights are used). tracert from a desk: out through Provider A." };
  }
};

/* ---------------------------------------------------------------- EN-10 */
/* The website is down for customers since Friday's change window, and fine from the office. The website (EN-J6): the web server in the
   screened subnet, published at the block's last public address by a static mapping on the edge router (HTTPS only), let in by the
   firewall's outside list. On Friday two people changed things: the firewall's list was "tidied" (its HTTPS line retyped as http, port
   80), or the list was bound to the dmz interface instead of the outside one, or the edge router's mapping was retyped for port 80. From
   inside, a desk reaches the web server at its own address and sees nothing wrong. The fix: at its source, saved; then curl from outside. */
/* the firewall's lists and where each is bound (an interface's aclIn), as one key */
const fwKey = function (c) { const A = c.acls || {}; return JSON.stringify({ acls: Object.keys(A).sort().map(function (k) { return k + "=" + (A[k].lines || []).map(function (e) { return JSON.stringify(e); }).sort().join("|"); }), bound: Object.keys(c.ifs || {}).sort().map(function (n) { return n + ":" + (c.ifs[n].aclIn || ""); }) }); };   /* the lines in any order: none of the records' lines overlaps another for what comes in from outside */
const EN10 = {
  id: "EN-10", n: "10", level: 5, site: "dc", tier: "common", title: "The website is down for customers, and fine from the office", priority: 1, due: "1 h",
  kinds: ["acl", "group", "nat"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, W = p.fw, r = rng(hash("EN-10:" + seed)), kind = r.pick(EN10.kinds);
    const fw0 = fwKey(sim.d.fw.sw), nat0 = JSON.stringify(sim.d.edge.sw.statics || []);
    const run = function (l) { exec(sim, "sd1", l); };
    if (kind === "nat") ["ssh " + p.user + "@" + W.out.edgeIp, p.userPw, "enable", p.secret, "configure terminal", "no ip nat inside source static tcp " + W.web.ip + " 443 " + W.web.pub + " 443", "ip nat inside source static tcp " + W.web.ip + " 80 " + W.web.pub + " 80", "end", "copy running-config startup-config", "", "exit"].forEach(run);
    else ["ssh " + p.user + "@" + W.ins.ip, p.userPw, "enable", p.secret, "configure terminal"].concat(kind === "acl"
      ? ["no access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq https", "access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq http"]
      : ["no access-group " + W.acl + " in interface outside", "access-group " + W.acl + " in interface dmz"], ["end", "write memory", "exit"]).forEach(run);
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, W: W, fw0: fw0, nat0: nat0 } };
  },
  brief(v) { return { quote: "Customers have been ringing since Saturday: " + v.W.web.site + " won't load. From the office it's fine. Friday evening was our change window: our contractor tidied the firewall's rules, and the provider's engineer was in looking at the edge router. Both say they changed nothing to do with the website." }; },
  mason: "Fine from inside, broken from outside: the difference is the way in. Test from where the customers are, then follow their path in, one box at a time.",
  affected: function () { return "rlap"; },
  options(v) {
    const all = {
      acl: { id: "acl", text: "The firewall's outside list now lets in port 80 to the web server, not HTTPS" },
      group: { id: "group", text: "The firewall's outside list is bound to the wrong interface, so nothing coming in from outside meets it" },
      nat: { id: "nat", text: "The edge router's mapping for the website's public address now sends port 80, not HTTPS, to the web server" }
    };
    const why = {
      acl: "show access-list on the firewall: the outside list's first line still lets in tcp to the web server eq https.",
      group: "show running-config access-group on the firewall: the outside list is bound in on the outside interface.",
      nat: "show ip nat translations on the edge router: the website's public address maps tcp 443 to the web server's 443."
    };
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN10.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "web", text: "The web server's own HTTPS service stopped", why: "curl from a desk to the web server's own address gets the site: it's serving." },
      { id: "dns", text: "The website's name no longer points at its public address", why: "curl from the field laptop straight to the public address fails as well: the name isn't in the way." },
      { id: "isp", text: "Provider A is blocking HTTPS to our block", why: "Traffic to our block crosses the edge router (show ip nat translations, the firewall's counters): it reaches us and stops inside our own boxes." }
    ]);
  },
  rung1(v) { return "From the field laptop: curl -k -I https://" + v.W.web.pub + ". From a desk: curl -k -I https://" + v.W.web.ip + " (-k: the certificate is for the site's name, not an address). Then the way in: the edge router's show ip nat translations, the firewall's show access-list and show running-config access-group, and its packet-tracer."; },
  rung2() { return "From the internet a request goes to the public address, is mapped on the edge router to the server's own address and port, and must be let in by the list bound in on the firewall's outside interface. Each step matches the port as well as the address."; },
  fixHints(v) { return ["Where it stops on the way in: packet-tracer input outside on the firewall says which phase drops it.", "The records: HTTPS, port 443, mapped on the edge router and let in from outside.", "Put it right on the box where it went wrong, and save."]; },
  fwRight(c, v) { return !!c && fwKey(c) === v.fw0; },
  natRight(c, v) { const k = function (L) { return JSON.stringify((L || []).map(function (x) { return JSON.stringify(x); }).sort()); }; return !!c && k(c.statics) === k(JSON.parse(v.nat0)); },   /* the mappings in any order (the remote-access VPN's is beside the website's) */
  outsideOk(sim, v) { const r = sim.fromInternet(v.W.web.pub, 443); return !!r && r.ok; },
  exhibits(sim, v) { return !EN10.outsideOk(sim, v); },
  fixed(sim, v) { const f = sim.d.fw.sw, e = sim.d.edge.sw; return EN10.fwRight(f, v) && EN10.fwRight(f.startup, v) && EN10.natRight(e, v) && EN10.natRight(e.startup, v) && EN10.outsideOk(sim, v); },
  partial(v, sim) {
    const f = sim.d.fw.sw, e = sim.d.edge.sw;
    if (!EN10.fwRight(f, v)) return "The website loads from outside, but the firewall's rules aren't as the records have them: HTTPS to the web server, from outside, and nothing more.";
    if (!EN10.natRight(e, v)) return "The website loads from outside, but the edge router's mapping isn't the records' one: HTTPS on the block's last address, to the web server's 443.";
    return "The website loads, but a saved configuration still has Friday's change: after a reload it's down again.";
  },
  /* curl to the public address from outside (the field laptop), answered */
  proves(f, sim, v) { return f.cmd === "curl" && f.dev === "rlap" && f.ok === true && f.host === v.W.web.pub; },
  proofText: "curl from the field laptop to the website's public address, answered",
  evidence: [
    { id: "out", test: function (f, v) { return f.cmd === "curl" && f.dev === "rlap" && f.ok === false && f.host === v.W.web.pub; }, text: function () { return "curl from the field laptop to the website's public address: couldn't connect"; } },
    { id: "in", test: function (f, v) { return f.cmd === "curl" && f.dev !== "rlap" && f.ok === true && f.host === v.W.web.ip; }, text: function () { return "curl from a desk to the web server's own address: the site"; } },
    { id: "fw", test: function (f, v) { return f.on === "fw" && (/access-list|access-group|Phase/.test(devOut(f))); }, text: function (f, v) { return { acl: "the firewall's outside list: tcp to the web server eq http (80), no HTTPS", group: "the firewall: the outside list bound in on the dmz interface, nothing on outside", nat: "the firewall's outside list: HTTPS to the web server, as the records have it" }[v.kind]; } },
    { id: "nat", test: function (f, v) { return f.on === "edge" && /static|Inside global|tcp /.test(devOut(f)) && devOut(f).indexOf(v.W.web.pub) >= 0; }, text: function (f, v) { return v.kind === "nat" ? "the edge router's mapping: the website's public address, port 80" : "the edge router's mapping: the website's public address, port 443"; } }
  ],
  summary(v) {
    const how = { acl: "our contractor retyped the firewall's outside list's first line as tcp to the web server eq http: HTTPS from the internet met no line that let it in, and the list's implicit deny dropped it", group: "our contractor bound the outside list in on the dmz interface: the outside interface had no list, and a firewall lets nothing in from a lower security level without one", nat: "the edge router's mapping was retyped for port 80: HTTPS to the public address matched no mapping, so nothing sent it on to the web server" };
    return { cause: "On Friday " + how[v.kind] + ". It was saved. From inside, desks reach the web server at its own address, so nobody in the office noticed.", fix: { acl: "On the firewall: no access-list " + v.W.acl + " extended permit tcp any host " + v.W.web.ip + " eq http, access-list " + v.W.acl + " extended permit tcp any host " + v.W.web.ip + " eq https, write memory.", group: "On the firewall: no access-group " + v.W.acl + " in interface dmz, access-group " + v.W.acl + " in interface outside, write memory.", nat: "On the edge router: no ip nat inside source static tcp " + v.W.web.ip + " 80 " + v.W.web.pub + " 80, ip nat inside source static tcp " + v.W.web.ip + " 443 " + v.W.web.pub + " 443, saved." }[v.kind] + " curl from the field laptop: the site." };
  }
};

/* ---------------------------------------------------------------- EN-11 */
/* Nobody at HQ can ping anything on the internet since Friday, though everything else works, and the monitoring that checks the internet
   by ping is all red. The firewall (EN-J6) lets HQ's pings' replies back in by inspecting ICMP (the global policy's inspect icmp); a TCP
   conversation it tracks by itself. On Friday a contractor tidied the firewall: he took inspect icmp out of the global policy ("we don't
   need to inspect pings"), so replies from the internet are judged as new packets coming in and the outside list drops them; or he bound a
   list on the inside interface that denies ICMP before permitting everything ("to stop ping sweeps"). The branch and the shop reach the
   internet through the edge router without crossing the firewall: their pings work. The fix: the firewall as the records have it, saved. */
const EN11 = {
  id: "EN-11", n: "11", level: 5, site: "hq", tier: "common", title: "Nobody at HQ can ping the internet, and everything else works", priority: 3, due: "4 h",
  kinds: ["inspect", "inside"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, W = p.fw, r = rng(hash("EN-11:" + seed)), kind = r.pick(EN11.kinds);
    const fw0 = fwKey(sim.d.fw.sw), insp0 = JSON.stringify((sim.d.fw.sw.inspect || []).slice().sort()), run = function (l) { exec(sim, "sd1", l); };
    ["ssh " + p.user + "@" + W.ins.ip, p.userPw, "enable", p.secret, "configure terminal"].concat(kind === "inspect" ? ["policy-map global_policy", "class inspection_default", "no inspect icmp", "exit", "exit"]
      : ["access-list INSIDE-IN extended deny icmp any any", "access-list INSIDE-IN extended permit ip any any", "access-group INSIDE-IN in interface inside"], ["end", "write memory", "exit"]).forEach(run);
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, W: W, fw0: fw0, insp0: insp0 } };
  },
  brief(v) { return { quote: "Since Friday nobody at HQ can ping anything on the internet: the monitoring that checks our providers by pinging them has been red all weekend. Browsing, email and the file server are all fine, and the branch says its pings work. On Friday our contractor tidied the firewall's settings." }; },
  mason: "Pings fail where web pages work: something treats ICMP differently from TCP. Find where HQ's pings cross something the branch's don't, and ask it what it does with a ping and with its reply.",
  affected: function () { return "sd1"; },
  options(v) {
    const all = {
      inspect: { id: "inspect", text: "The firewall no longer inspects ICMP, so the replies to HQ's pings come back as new packets and the outside list drops them" },
      inside: { id: "inside", text: "A list on the firewall's inside interface drops HQ's pings on their way out" }
    };
    const why = {
      inspect: "show running-config policy-map on the firewall: its inspection_default class still inspects icmp.",
      inside: "show running-config access-group on the firewall: the only list bound is the outside one, in on the outside interface."
    };
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN11.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "edge", text: "The edge router blocks ICMP to the internet", why: "The branch's desks ping the internet fine, and their traffic crosses the edge router too: it's HQ's way out, through the firewall, that differs." },
      { id: "isp", text: "Provider A has started dropping pings", why: "The branch's pings leave through Provider A as well, and get their replies." },
      { id: "windows", text: "A Windows update turned on the desks' firewall for outgoing pings", why: "Every desk at HQ fails the same way, and tracert from a desk stops at the firewall, not at the desk." },
      { id: "dns", text: "The desks can't resolve the names they ping", why: "A ping straight to an address (8.8.8.8) fails as well, and the desks browse by name without trouble." }
    ]);
  },
  rung1() { return "Compare: ping 8.8.8.8 from a desk at HQ and from a branch desk; tracert -d from the HQ desk, and where it stops. Then SSH to the firewall: packet-tracer input inside icmp, show running-config policy-map, show running-config access-group, show access-list."; },
  rung2() { return "A firewall lets a reply back in only if it's tracking the conversation: TCP and UDP it tracks by itself, ICMP only if its policy inspects it; anything untracked coming in from outside is judged by the outside list. And a list bound in on an interface judges everything arriving there, first match."; },
  fixHints() { return ["Where HQ's pings stop: tracert -d from a desk, and the firewall's packet-tracer.", "The records: the global policy inspects ICMP; no list on the inside or dmz interfaces.", "Put the firewall back as the records have it, and save (write memory)."]; },
  fwRight(c, v) { return !!c && fwKey(c) === v.fw0 && JSON.stringify((c.inspect || []).slice().sort()) === v.insp0; },
  pingOk(sim, dev) { const r = sim.route(dev || "sd1", "8.8.8.8", { proto: "icmp" }); return !!r && !r.fail; },
  exhibits(sim, v) { return !EN11.pingOk(sim) && EN11.pingOk(sim, "bpc1"); },
  fixed(sim, v) { const f = sim.d.fw.sw; return EN11.fwRight(f, v) && EN11.fwRight(f.startup, v) && EN11.pingOk(sim); },
  partial(v, sim) {
    const f = sim.d.fw.sw;
    if (!EN11.fwRight(f, v)) return "HQ's pings get their replies, but the firewall isn't as the records have it: ICMP's replies let back in by inspecting it, no list on the inside interface, and nothing opened from outside.";
    return "Pings work, but the firewall's saved configuration still has Friday's change: after a reload they stop again.";
  },
  proves(f, sim, v) { return f.cmd === "ping" && f.replies > 0 && !!f.ip && f.ip === "8.8.8.8" && ["bpc1", "bpc2", "spc1", "rlap"].indexOf(f.dev) < 0 && !!sim.d[f.dev] && sim.d[f.dev].kind !== "server" && EN11.pingOk(sim, f.dev); },
  proofText: "a ping from a desk at HQ to the internet that gets replies",
  evidence: [
    { id: "hq", test: function (f) { return f.cmd === "ping" && f.ip === "8.8.8.8" && !(f.replies > 0) && ["bpc1", "bpc2", "spc1", "rlap"].indexOf(f.dev) < 0; }, text: function () { return "ping from a desk at HQ to the internet: no replies"; } },
    { id: "branch", test: function (f) { return f.cmd === "ping" && f.replies > 0 && (f.dev === "bpc1" || f.dev === "bpc2"); }, text: function () { return "ping from a branch desk to the internet: replies"; } },
    { id: "fw", test: function (f, v) { return f.on === "fw" && /policy-map|access-group|Phase|inspect/.test(devOut(f)); }, text: function (f, v) { return v.kind === "inspect" ? "the firewall's global policy: inspect icmp gone" : "the firewall: a list on the inside interface, its first line deny icmp any any"; } }
  ],
  summary(v) {
    return v.kind === "inspect"
      ? { cause: "On Friday the contractor took inspect icmp out of the firewall's global policy, and saved it. A ping's reply is untracked without it: coming in from outside it was judged by the outside list, which lets in HTTPS to the web server and the branch's and shop's networks, not the internet's replies.", fix: "On the firewall: policy-map global_policy, class inspection_default, inspect icmp; write memory." }
      : { cause: "On Friday the contractor bound a new list, INSIDE-IN, in on the firewall's inside interface: deny icmp any any, then permit ip any any. Every ping from HQ met the deny first.", fix: "On the firewall: no access-group INSIDE-IN in interface inside (and the list itself removed); write memory." };
  }
};

/* ---------------------------------------------------------------- EN-12 */
/* The leased line's provider works on it tonight: will the branch stay connected? The branch's backup is the VPN over its own fibre
   (EN-J7), in OSPF beside the line. Since Friday the tunnel hasn't come up, so tonight the branch would be cut off. On Friday a
   contractor "tidied" the branch router's VPN: the pre-shared key changed at the branch alone (the audit asked for a new key: he changed
   one end), or the transform set retyped with AES 128 "to make it faster", or the host route to HQ's public address taken out as "a
   route nobody needs" (without it the tunnel's way to HQ would be the leased line, which it must never ride). The fix: the branch router's
   VPN as the records have it, saved; then the tunnel up and OSPF a neighbour across it. */
const vpnKey = function (c) { const T = (c.ifs || {}).Tunnel0 || {}; return JSON.stringify({ isakmp: c.isakmp || null, ts: c.transformSets || null, prof: c.ipsecProfiles || null, routes: (c.routes || []).map(function (r) { return r.net + "/" + r.mask + ">" + (r.nh || r.iface) + (r.ad ? "@" + r.ad : ""); }).sort(), tun: [T.ip, T.mask, T.src, T.dst, T.mode, T.prot, !!T.shutdown] }); };
const EN12 = {
  id: "EN-12", n: "12", level: 5, site: "branch", tier: "common", title: "The leased line goes down tonight: is the branch's backup there?", priority: 1, due: "4 h",
  kinds: ["key", "transform", "route"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, V = p.vpn, r = rng(hash("EN-12:" + seed)), kind = r.pick(EN12.kinds), vpn0 = vpnKey(sim.d.brt.sw), badKey = V.key.split("").reverse().join("");
    const lines = kind === "key" ? ["no crypto isakmp key " + V.key + " address " + V.hqPub, "crypto isakmp key " + badKey + " address " + V.hqPub]
      : kind === "transform" ? ["crypto ipsec transform-set " + V.ts + " esp-aes 128 esp-sha256-hmac", "mode tunnel", "exit"]
      : ["no ip route " + V.hqPub + " 255.255.255.255 " + V.C.peer];
    const run = function (l) { exec(sim, "sd1", l); };
    ["ssh " + p.user + "@" + p.branch.link.br, p.userPw, "enable", p.secret, "configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"]).forEach(run);
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, V: V, br: p.branch.name, brAddr: p.branch.link.br, vpn0: vpn0, badKey: badKey } };
  },
  brief(v) { return { quote: "The leased line's provider is working on our fibre to the " + v.br + " branch tonight, from midnight to four. The branch's VPN over its own fibre is meant to carry it when the line's down: check it will. On Friday our contractor tidied the branch router's VPN settings after the security audit, and says it all still works." }; },
  mason: "A backup is only there if it's up before you need it. Ask both routers about the tunnel: whether it's up, how far the two ends got with each other, and what each end was told.",
  affected: function () { return "sd1"; },
  options(v) {
    const all = {
      key: { id: "key", text: "The two ends of the VPN no longer have the same pre-shared key, so IKE never gets past authenticating" },
      transform: { id: "transform", text: "The branch's transform set no longer matches the edge router's, so IKE completes but no IPsec SA is agreed" },
      route: { id: "route", text: "The branch router lost its host route to HQ's public address, so its tunnel has no way to HQ but the leased line, and won't use it" }
    };
    const why = {
      key: "show crypto isakmp sa on the edge router: the IKE SA with the branch is QM_IDLE (authenticated): the keys match.",
      transform: v.kind === "route" ? "The branch router never sends anything for the tunnel at all: show crypto isakmp sa lists nothing to negotiate a transform set with." : "show crypto ipsec transform-set on both routers: esp-aes 256 esp-sha256-hmac at each end.",
      route: "show ip route " + v.V.hqPub + " on the branch router: the host route out its fibre is there."
    };
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN12.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "fibre", text: "The branch's own fibre line is down", why: "show interfaces " + v.V.C.port + " on the branch router is up, and its provider's end answers a ping from it." },
      { id: "ospf", text: "OSPF isn't running on the tunnel at the branch", why: "show ip protocols on the branch router lists the tunnel's network in area 0, as the records have it: OSPF would use it if the tunnel came up." },
      { id: "cost", text: "The tunnel's OSPF cost is too high for it ever to be used", why: "A higher cost keeps the tunnel as the backup, which is what it's for: with the line down it would be the only way, whatever its cost. It's down, not dear." }
    ]);
  },
  rung1(v) { return "SSH to the branch router (by the leased line, at " + v.brAddr + "): show interfaces Tunnel0, show crypto isakmp sa, show crypto ipsec sa, show ip ospf neighbor; then the same on the edge router, and each one's VPN settings against the records."; },
  rung2() { return "A site-to-site VPN comes up in stages: each end must reach the other's public address by a way out to the internet; IKE authenticates the two ends with one pre-shared key, typed identically at each; then IPsec needs a transform set both ends offer. How far it gets says which stage failed."; },
  fixHints(v) { return ["How far the tunnel gets: show crypto isakmp sa and show crypto ipsec sa on each end.", "The records: the key, the policy and the transform set, the same at both ends; the branch's host route to HQ's public address.", "Put the branch router back as the records have it, and save."]; },
  tunUp(sim) { const t = (sim.tunnels().brt || {}).Tunnel0; return !!t && !!t.up; },
  exhibits(sim, v) { return !EN12.tunUp(sim); },
  fixed(sim, v) { const sw = sim.d.brt.sw; return vpnKey(sw) === v.vpn0 && vpnKey(sw.startup) === v.vpn0 && EN12.tunUp(sim); },
  partial(v, sim) {
    const sw = sim.d.brt.sw;
    if (vpnKey(sw) !== v.vpn0) return "The tunnel's up, but the branch router's VPN isn't as the records have it: the same key, policy and transform set at both ends, and the host route out the fibre.";
    return "The tunnel's up, but the branch router's saved configuration still has Friday's change: after a reload the branch has no backup again.";
  },
  /* OSPF a neighbour across the tunnel, seen on either router */
  proves(f, sim, v) { const o = devOut(f); return (f.on === "brt" || f.on === "edge") && /FULL\/\S+\s+\S+\s+\S+\s+Tunnel0/.test(o) && EN12.tunUp(sim); },
  proofText: "show ip ospf neighbor on either router: FULL across the tunnel",
  evidence: [
    { id: "tun", test: function (f, v) { return (f.on === "brt" || f.on === "edge") && /Tunnel0 is \S+, line protocol is down/.test(devOut(f)); }, text: function () { return "show interfaces Tunnel0: line protocol is down"; } },
    { id: "ike", test: function (f, v) { return (f.on === "brt" || f.on === "edge") && /dst\s+src\s+state/.test(devOut(f)); }, text: function (f, v) { return { key: "show crypto isakmp sa: stuck at MM_KEY_EXCH, never authenticated", transform: "show crypto isakmp sa: QM_IDLE (authenticated), but no IPsec SA", route: "show crypto isakmp sa on the edge router: nothing from the branch" }[v.kind]; } },
    { id: "nbr", test: function (f, v) { return (f.on === "brt" || f.on === "edge") && /Neighbor ID\s+Pri\s+State/.test(devOut(f)) && !/Tunnel0/.test(devOut(f)); }, text: function () { return "show ip ospf neighbor: across the leased line only"; } }
  ],
  summary(v) {
    const how = { key: "changed the branch router's pre-shared key to " + v.badKey + " and left the edge router's as it was: IKE's authentication never matched", transform: "retyped the branch's transform set with esp-aes 128: IKE completed, but the two ends had no transform set in common for IPsec", route: "took out the branch router's host route to HQ's public address: the tunnel's way to HQ became the leased line (the OSPF default), and a tunnel goes out only by its provider" };
    return { cause: "On Friday the contractor " + how[v.kind] + ". He saved it. The leased line carried everything, so nobody noticed the backup was gone: tonight the branch would have been cut off.", fix: { key: "On the branch router: no crypto isakmp key " + v.badKey + " address " + v.V.hqPub + ", crypto isakmp key <the records' key> address " + v.V.hqPub, transform: "On the branch router: crypto ipsec transform-set " + v.V.ts + " esp-aes 256 esp-sha256-hmac", route: "On the branch router: ip route " + v.V.hqPub + " 255.255.255.255 " + v.V.C.peer }[v.kind] + ", saved. show ip ospf neighbor: FULL across the tunnel as well as the line." };
  }
};

/* ---------------------------------------------------------------- EN-13 */
/* The field technicians' VPN connects, but the file server's job sheets won't open. Remote access (EN-J8): the secure client gets an
   address from the firewall's own pool and a split tunnel, the campus's block through the tunnel and everything else straight out; the
   laptop takes the list as it connects. On Friday a contractor "tightened" it: the split list narrowed to the desks' networks only (the
   servers' left out), or retyped with a /24 mask, so the file server's address goes straight out to the internet; or he made the pool
   again on the service desk's network, where the campus delivers the replies to the service desk VLAN instead of back to the firewall.
   On Monday the technicians connected at their customers. The fix: the firewall as the records have it, saved, the laptop connecting
   again; then the file server reached over the tunnel. */
const raKey = function (c, R) { const A = (c.acls || {})[R.split]; return JSON.stringify({ ra: c.ra || null, split: A ? A.lines.map(function (e) { return JSON.stringify(e); }).sort() : null }); };
const EN13 = {
  id: "EN-13", n: "13", level: 5, site: "hq", tier: "common", title: "The field technicians' VPN connects, and the job sheets won't open", priority: 2, due: "2 h",
  kinds: ["split", "mask", "pool"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, R = p.ra, W = p.fw, r = rng(hash("EN-13:" + seed)), kind = r.pick(EN13.kinds), ra0 = raKey(sim.d.fw.sw, R);
    const b2 = W.campus.split(".").slice(0, 2).join("."), V = p.vlans, desks = [V.svc, V.bench, V.office].map(function (x) { return x.net; });
    const sv = V.svc.net.replace(/\.0$/, ""), lines = kind === "split" ? ["no access-list " + R.split + " standard permit " + W.campus + " 255.255.0.0"].concat(desks.map(function (n) { return "access-list " + R.split + " standard permit " + n + " 255.255.255.0"; }))
      : kind === "mask" ? ["no access-list " + R.split + " standard permit " + W.campus + " 255.255.0.0", "access-list " + R.split + " standard permit " + W.campus + " 255.255.255.0"]
      : ["no ip local pool " + R.pool, "ip local pool " + R.pool + " " + sv + ".200-" + sv + ".240 mask 255.255.255.0"];
    const run = function (l) { exec(sim, "sd1", l); };
    ["ssh " + p.user + "@" + W.ins.ip, p.userPw, "enable", p.secret, "configure terminal"].concat(lines, ["end", "write memory", "exit"]).forEach(run);
    /* Monday morning: the technician connects at a customer's */
    const t = R.techs[0]; sim.apply({ t: "vpndisconnect", dev: "rlap" }); sim.apply({ t: "vpnconnect", dev: "rlap", server: R.pub, group: R.alias, user: t.user, pass: t.pw });
    sim.bump(); freeze(sim);
    return { sim: sim, v: { kind: kind, plan: p, R: R, W: W, fs: p.srv.fsrv.ip, ra0: ra0, desks: desks, svNet: V.svc.net, tech: t } };
  },
  brief(v) { return { quote: "Both field technicians say the same this morning: the VPN connects at the customer's, but the job sheets on the file server won't open, and email and the web work fine. On Friday our contractor tidied the firewall's remote access settings: he says he only made them tidier and safer." }; },
  mason: "A remote client's traffic takes the tunnel only for the networks its list names, and comes back only if HQ knows the way to its address. Check both: where the laptop sends the file server's address, and where HQ sends the laptop's.",
  affected: function () { return "rlap"; },
  options(v) {
    const all = {
      split: { id: "split", text: "The split-tunnel list now names only the desks' networks, so the file server's address goes straight out to the internet, not through the tunnel" },
      mask: { id: "mask", text: "The split-tunnel list's mask was typed as /24, so only one small network goes through the tunnel and the file server's doesn't" },
      pool: { id: "pool", text: "The VPN's pool is on the service desk's network now, so HQ sends the replies to the laptop's address to the service desk VLAN, not back to the firewall" }
    };
    const why = {
      split: "show access-list " + v.R.split + " on the firewall has one line for the campus's whole block, not one per desk network.",
      mask: "show access-list " + v.R.split + " on the firewall: the campus's block with mask 255.255.0.0, as the records have it.",
      pool: "ipconfig on the field laptop: its Secure Client address is in the VPN's own network (" + v.R.net + "/24), which nothing else at HQ uses."
    };
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN13.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "down", text: "The VPN isn't really up: the client only shows it connected", why: "show vpn-sessiondb anyconnect on the firewall lists the technician's session, with its address from the pool." },
      { id: "files", text: "The file server's share is down", why: "The desks at HQ open the job sheets: the service desk PC reaches the file server." },
      { id: "home", text: "The customer's network blocks the VPN", why: "The client connects, and the internet and email work through the customer's network: it's what's sent through the tunnel that's wrong." }
    ]);
  },
  rung1(v) { return "On the field laptop: ipconfig (the Secure Client address), route print or tracert -d " + v.fs + " (does it take the tunnel?). On the firewall: show vpn-sessiondb anyconnect, show access-list " + v.R.split + ", show running-config ip local pool, against the records."; },
  rung2() { return "With a split tunnel the client sends through the tunnel only what its list names, from the address the pool gave it; HQ gets the replies back to it only if that address is reached through the firewall, a network of its own."; },
  fixHints(v) { return ["Where the laptop sends the file server's address: tracert -d from it.", "The records: the campus's whole block through the tunnel; the pool a network of its own.", "Put the firewall back as the records have it, save, then connect the laptop again: it takes its settings as it connects."]; },
  reach(sim, v) { const x = sim.d.rlap.vpn, r = sim.route("rlap", v.fs); return !!x && x.up && !!r && !r.fail && (r.local || r.routed) && !r.internet; },
  exhibits(sim, v) { return !!sim.d.rlap.vpn && sim.d.rlap.vpn.up && !EN13.reach(sim, v); },
  fixed(sim, v) { const f = sim.d.fw.sw; return raKey(f, v.R) === v.ra0 && raKey(f.startup, v.R) === v.ra0 && EN13.reach(sim, v); },
  partial(v, sim) {
    const f = sim.d.fw.sw;
    if (raKey(f, v.R) !== v.ra0) return "The laptop reaches the file server, but the firewall's remote access isn't as the records have it: the campus's whole block through the tunnel, from a pool of its own.";
    return "It works, but the firewall's saved configuration still has Friday's change: after a reload the technicians are back where they were.";
  },
  proves(f, sim, v) { return (f.cmd === "ping" || f.cmd === "tracert") && f.dev === "rlap" && (f.replies > 0 || f.ok === true) && (f.ip === v.fs || f.target === v.fs) && EN13.reach(sim, v); },
  proofText: "a ping or trace from the field laptop to the file server, over the tunnel",
  evidence: [
    { id: "lap", test: function (f, v) { return f.cmd === "ipconfig" && f.dev === "rlap"; }, text: function (f, v) { return v.kind === "pool" ? "ipconfig on the field laptop: its Secure Client address on the service desk's network" : "ipconfig on the field laptop: its Secure Client address from the VPN's pool"; } },
    { id: "trace", test: function (f, v, sim) { return f.cmd === "tracert" && f.dev === "rlap" && f.target === v.fs && !EN13.reach(sim, v); }, text: function (f, v) { return v.kind === "pool" ? "tracert from the field laptop to the file server: into the tunnel, and no replies" : "tracert from the field laptop to the file server: straight out to the internet, not into the tunnel"; } },
    { id: "fw", test: function (f, v) { const o = f.on === "fw" ? devOut(f) : ""; return v.kind === "pool" ? o.indexOf(v.svNet.replace(/\.0$/, ".200")) >= 0 : new RegExp("access-list " + v.R.split + "\\b.*permit \\S+ 255\\.255\\.255\\.0").test(o); }, text: function (f, v) { return { split: "the firewall's split list: a line per desk network, none for the servers'", mask: "the firewall's split list: the campus's block with mask 255.255.255.0", pool: "the firewall's pool: on the service desk's network" }[v.kind]; } }
  ],
  summary(v) {
    const how = { split: "replaced the split-tunnel list's one line for the campus's block with a line for each desk network: the file server's network wasn't among them, so the laptop sent its address straight out to the internet", mask: "retyped the split-tunnel list's line with mask 255.255.255.0: only " + v.W.campus + "/24 went through the tunnel", pool: "made the VPN's pool again on the service desk's network: HQ delivered the replies to the laptop's address to the service desk VLAN, where nobody has it, instead of back to the firewall" };
    return { cause: "On Friday the contractor " + how[v.kind] + ". He saved it. The client takes its settings as it connects, so on Monday both technicians got them.", fix: { split: "On the firewall: the desks' lines out of " + v.R.split + ", access-list " + v.R.split + " standard permit " + v.W.campus + " 255.255.0.0", mask: "On the firewall: no access-list " + v.R.split + " standard permit " + v.W.campus + " 255.255.255.0, access-list " + v.R.split + " standard permit " + v.W.campus + " 255.255.0.0", pool: "On the firewall: no ip local pool " + v.R.pool + ", ip local pool " + v.R.pool + " " + v.R.start + "-" + v.R.end + " mask " + v.R.mask }[v.kind] + "; write memory. Then the laptop disconnected and connected again: tracert to the file server goes through the tunnel." };
  }
};

/* ---------------------------------------------------------------- EN-14 */
/* The network team can't get into the cloud database since Friday. EN-J9's VPC: a public subnet for the web front, a private one for the
   database, each subnet's route table sending the campus back through the VPN gateway, each group letting SSH in from the campus. On Friday
   the agency that built the servers "tidied up the cloud" before handing it over: the private subnet's table lost its route to the campus,
   or had it pointed at the internet gateway ("one gateway is simpler"), or the database's group was changed to let SSH in only from the web
   front's group ("use the web front as a jump host"). The site still works and the web front still answers SSH through the same tunnel;
   the database times out. The fix: the cloud as the records have it (cloudctl changes take effect at once: nothing to save), then SSH. */
const cloudKey = function (C) {
  const rt = cVals14(C.rtbs).map(function (t) { return [t.name, t.vpc, !!t.main, (t.assoc || []).slice().sort(), t.routes.map(function (r) { return r.dest + ">" + r.target; }).sort()]; }).sort();
  const sg = cVals14(C.sgs).map(function (g) { return [g.name, g.vpc, g.rules.map(function (r) { return JSON.stringify([r.proto, r.from == null ? null : r.from, r.to == null ? null : r.to, r.source || null, r.sg || null]); }).sort()]; }).sort();
  const sn = cVals14(C.subnets).map(function (x) { return [x.name, x.vpc, x.cidr]; }).sort();
  return JSON.stringify({ rt: rt, sg: sg, sn: sn });
};
const EN14 = {
  id: "EN-14", n: "14", level: 5, site: "cloud", tier: "common", title: "The network team can't get into the cloud database since the agency's handover", priority: 2, due: "4 h",
  kinds: ["route", "target", "sg"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, P = p.cloud, r = rng(hash("EN-14:" + seed)), kind = r.pick(EN14.kinds), C = sim.net.cloud, c0 = cloudKey(C);
    const G = C.sgs[P.sgDb], k = G.rules.findIndex(function (q) { return q.proto === "tcp" && q.from === 22 && q.source === P.campus; }) + 1;
    const lines = kind === "route" ? ["rtb route del " + P.rtPriv + " --dest " + P.campus]
      : kind === "target" ? ["rtb route del " + P.rtPriv + " --dest " + P.campus, "rtb route add " + P.rtPriv + " --dest " + P.campus + " --target " + P.igw]
      : ["sg rule del " + P.sgDb + " " + k, "sg rule add " + P.sgDb + " --proto tcp --port 22 --source " + P.sgWeb];
    const root = { via: "ssh", mode: "shell", user: p.srv.user, root: false, tries: 0, sudoOk: true };
    lines.forEach(function (l) { lxExec(sim, "fsrv", root, "cloudctl " + l); });
    sim.bump(); freeze(sim);
    const w = inst14(sim, P.web), d = inst14(sim, P.db);
    return { sim: sim, v: { kind: kind, plan: p, P: P, c0: c0, fs: p.srv.fsrv.ip, webIp: w.ip, webPub: w.pub, dbIp: d.ip } };
  },
  brief(v) { return { quote: "My network team can't get into the ticket system's database server since Friday: SSH just times out. The site's fine, customers are booking jobs, and they can still get into the web front. The agency that built the servers was in on Friday, tidying up the cloud before they handed it over to us." }; },
  mason: "Two servers, one tunnel, one answers and one doesn't. Whatever's wrong is something the two don't share: the database's subnet, its route table, its security group.",
  affected: function () { return "sd1"; },
  tc(sim, ip, port, dev) { return sim.route(dev || "sd1", ip, { proto: "tcp", port: port, sport: 50000 + port }); },
  reach(sim, v) { const r = EN14.tc(sim, v.dbIp, 22); return !r.fail && !!r.cloudDev; },
  rest(sim, v) { const a = EN14.tc(sim, v.webPub, 443), b = EN14.tc(sim, v.webIp, 22); return !a.fail && !!a.cloudDev && !b.fail && !!b.cloudDev; },
  exhibits(sim, v) { return !EN14.reach(sim, v) && EN14.rest(sim, v); },
  fixed(sim, v) { return cloudKey(sim.net.cloud) === v.c0 && EN14.reach(sim, v) && EN14.rest(sim, v); },
  partial(v, sim) { return "The network team gets in, but the cloud isn't as the records have it: each subnet's own route table sending the campus back through the VPN gateway (the private one with no way to the internet), and each group letting in only what the records name."; },
  options(v) {
    const P = v.P, all = {
      route: { id: "route", text: "The private subnet's route table lost its route to the campus: the database's replies have no way back through the VPN gateway" },
      target: { id: "target", text: "The private subnet's route table sends the campus to the internet gateway, not the VPN gateway: the database's replies go the wrong way" },
      sg: { id: "sg", text: "The database's security group lets SSH in only from the web front's group now, not from the campus" }
    };
    const why = {
      route: "cloudctl rtb show " + P.rtPriv + " on the file server: there's a route for the campus's block in it.",
      target: "cloudctl rtb show " + P.rtPriv + " on the file server: nothing in it goes to the internet gateway.",
      sg: "cloudctl sg show " + P.sgDb + " on the file server: SSH from the campus's block is still let in."
    };
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN14.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "tunnel", text: "The edge router's tunnel to the cloud is down", why: "SSH to the web front's private address answers through the same tunnel (Permission denied (publickey)), and show crypto isakmp sa on the edge router says QM_IDLE." },
      { id: "stopped", text: "The agency stopped the database server when they handed over", why: "cloudctl instance list on the file server: the database is running, and the site, which reads from it, works." },
      { id: "key", text: "The network team's SSH key was taken off the database server", why: "A server that wants another key still answers: Permission denied (publickey). This one doesn't answer at all: Connection timed out." }
    ]);
  },
  rung1(v) { return "From the service desk PC: ssh to each server's private address (which one answers?). On the file server: cloudctl rtb show " + v.P.rtPriv + " and cloudctl sg show " + v.P.sgDb + ", against the records and against the web front's."; },
  rung2() { return "A cloud server is reached only if its security group lets the traffic in, and answered only if the route table of its own subnet sends the reply back the way it came: for the campus, by way of the VPN gateway."; },
  fixHints(v) { return ["The web front answers through the same tunnel: what's different about the database's subnet and group?", "The records: each subnet's route table, each group's rules.", "Put the cloud back as the records have it. cloudctl's changes take effect at once: there's nothing to save. Then try SSH again."]; },
  proves(f, sim, v) { return f.cmd === "ssh" && f.answered === true && f.cloud === v.P.db && f.host === v.dbIp && !!sim.d[f.dev] && sim.d[f.dev].kind !== "server" && EN14.reach(sim, v); },
  proofText: "SSH from a campus PC to the database's private address answering (Permission denied (publickey))",
  evidence: [
    { id: "db", test: function (f, v) { return f.cmd === "ssh" && f.host === v.dbIp && f.why === "timeout"; }, text: function () { return "ssh to the database's private address: Connection timed out"; } },
    { id: "web", test: function (f, v) { return f.cmd === "ssh" && f.host === v.webIp && f.answered === true; }, text: function () { return "ssh to the web front's private address: it answers (Permission denied (publickey)), through the same tunnel"; } },
    { id: "cloud", test: function (f, v) { const o = srvOut(f); return v.kind === "sg" ? o.indexOf("Security group " + v.P.sgDb) >= 0 : o.indexOf("Route table " + v.P.rtPriv) >= 0; }, text: function (f, v) { return { route: "cloudctl rtb show " + v.P.rtPriv + ": only the VPC's own block, no route for the campus", target: "cloudctl rtb show " + v.P.rtPriv + ": the campus sent to the internet gateway", sg: "cloudctl sg show " + v.P.sgDb + ": SSH from the web front's group only" }[v.kind]; } }
  ],
  summary(v) {
    const P = v.P, how = { route: "deleted the private subnet's route for the campus (" + P.campus + ") from " + P.rtPriv + ": the database got the network team's SSH through the tunnel, and its reply had no way back", target: "pointed " + P.rtPriv + "'s route for the campus at the internet gateway (\"one gateway is simpler\"): the database's replies to the campus went out to the internet, where a private address goes nowhere", sg: "changed " + P.sgDb + " to let SSH in only from " + P.sgWeb + " (\"use the web front as a jump host\"): the campus's SSH was dropped at the database's door" };
    return { cause: "On Friday the agency " + how[v.kind] + ". The web front's subnet and group were untouched, so it and the site carried on.", fix: { route: "cloudctl rtb route add " + P.rtPriv + " --dest " + P.campus + " --target " + P.vgw, target: "cloudctl rtb route del " + P.rtPriv + " --dest " + P.campus + ", then cloudctl rtb route add " + P.rtPriv + " --dest " + P.campus + " --target " + P.vgw, sg: "cloudctl sg rule del " + P.sgDb + " <the web front's rule's number>, then cloudctl sg rule add " + P.sgDb + " --proto tcp --port 22 --source " + P.campus }[v.kind] + ", on the file server. Then ssh from the service desk PC to the database's private address: Permission denied (publickey), it answers." };
  }
};

/* ---------------------------------------------------------------- EN-15 */
/* A spine's update cut a VM host off. EN-J10's data hall: every leaf joined to both spines, every link routed and in OSPF, two equal paths
   per leaf, so either spine can go for its update and the hall carries on. On Saturday night one spine was restarted for its software update
   and the VM host on leaf 2 or 3 went dark for the twenty minutes it took: that leaf had only the one path, through the spine that went.
   On Friday a contractor was in the hall getting the fabric ready for the VM hosts' storage traffic: an IP MTU of 9000 on the leaf's port to
   the other spine, or on that spine's port to the leaf (the two ends disagree: OSPF stops at EXSTART), or an OSPF cost on the leaf's port
   (both neighbours FULL, one path dearer: the near miss for contrast). The fix: the fabric as the records have it, saved; then the leaf's
   routing table shows both paths. */
const dcSay15 = function (id) { return id.replace(/^spine(\d)$/, "spine switch $1").replace(/^leaf(\d)$/, "leaf switch $1"); };
const fabricOk = function (sim, P, startup) {   /* every fabric port (both ends of every link, the border) at the default MTU and OSPF's own cost */
  return P.links.concat([P.border]).every(function (L) { return [[L.a, L.ap], [L.b, L.bp]].every(function (e) { const w = sim.d[e[0]] && sim.d[e[0]].sw; if (!w) return true; const c = startup ? w.startup : w; const q = c && c.ports && c.ports["GigabitEthernet0/" + e[1]]; return !q || ((q.mtu || 1500) === 1500 && !q.ospfCost); }); });
};
const EN15 = {
  id: "EN-15", n: "15", level: 5, site: "dc", tier: "common", title: "A spine's update cut off a VM host: the fabric was meant to carry on", priority: 1, due: "1 h",
  kinds: ["leaf", "spine", "cost"],
  build(seed) {
    const B = settled(seed), sim = B.sim, p = B.plan, P = p.dc, r = rng(hash("EN-15:" + seed)), kind = r.pick(EN15.kinds), leaf = r.pick(["leaf2", "leaf3"]), spine = r.pick(["spine1", "spine2"]), other = spine === "spine1" ? "spine2" : "spine1";
    const L = P.links.find(function (x) { return x.a === spine && x.b === leaf; }), on = kind === "spine" ? spine : leaf, port = "GigabitEthernet0/" + (kind === "spine" ? L.ap : L.bp);
    ["ssh " + p.user + "@" + dcAddr(p, on), p.userPw, "enable", p.secret, "configure terminal", "interface " + port, kind === "cost" ? "ip ospf cost 100" : "ip mtu 9000", "end", "copy running-config startup-config", "", "exit"].forEach(function (l) { exec(sim, "sd1", l); });
    sim.bump(); freeze(sim);
    const S = P.srv.find(function (x) { return x.leaf === leaf; }), F = P.srv.find(function (x) { return x.leaf !== leaf && x.leaf !== "leaf1"; }) || P.srv.find(function (x) { return x.leaf !== leaf; });
    return { sim: sim, v: { kind: kind, plan: p, P: P, leaf: leaf, spine: spine, other: other, on: on, port: port, leafPort: "GigabitEthernet0/" + L.bp, spinePort: "GigabitEthernet0/" + L.ap, host: S.host, hostName: "VM host " + S.host.slice(2), hostIp: S.ip, far: F.ip, farNet: F.net, leafAddr: dcAddr(p, leaf), spineAddr: dcAddr(p, spine) } };
  },
  brief(v) { return { quote: "Saturday night " + dcSay15(v.other) + " was restarted for its software update, as planned: the whole point of two spines is that the hall carries on through the other one. But " + v.hostName + " went dark for the twenty minutes it took, and the hosting customer noticed. Everything's back now. A contractor was in the hall on Friday afternoon, getting the fabric ready for the VM hosts' storage traffic." }; },
  mason: "Two spines are only a spare if the leaf really uses both. Ask the leaf how many ways it has to the other leaves, then ask it why not two.",
  affected: function (v) { return v.leaf; },
  vias(sim, v) { const r = l3Route(sim.l3View(v.leaf), v.far, sim.learned(v.leaf)); if (!r || r.code !== "O") return []; const h = (r.paths || [{ nh: r.nh }]).map(function (k) { return k.nh; }); return DCS15.filter(function (s) { return v.P.links.some(function (L) { return L.a === s && L.b === v.leaf && h.indexOf(L.ia) >= 0; }); }); },
  two(sim, v) { return EN15.vias(sim, v).length === 2; },
  exhibits(sim, v) { const u = EN15.vias(sim, v); return u.length === 1 && u[0] === v.other; },
  fixed(sim, v) { return fabricOk(sim, v.P, false) && fabricOk(sim, v.P, true) && EN15.two(sim, v); },
  partial(v, sim) {
    if (!fabricOk(sim, v.P, false)) return "Both paths are back, but the fabric isn't as the records have it: every fabric link at the default MTU, 1500, at both ends, and OSPF's own cost. Jumbo frames for storage belong on every hop of the storage path or none.";
    return "Both paths are back, but the saved configuration still has Friday's change: after the next update's restart it's back to one path.";
  },
  options(v) {
    const Sl = dcSay15(v.leaf), Ss = dcSay15(v.spine), all = {
      leaf: { id: "leaf", text: Cap15(Sl) + "'s port to " + Ss + " was set to an IP MTU of 9000: the link's two ends disagree, so OSPF never gets past EXSTART there" },
      spine: { id: "spine", text: Cap15(Ss) + "'s port to " + Sl + " was set to an IP MTU of 9000: the link's two ends disagree, so OSPF never gets past EXSTART there" },
      cost: { id: "cost", text: Cap15(Sl) + "'s port to " + Ss + " was given an OSPF cost: the path through " + Ss + " is dearer, so only " + dcSay15(v.other) + "'s is used" }
    };
    const why = {
      leaf: "show ip interface " + v.leafPort + " on " + Sl + ": MTU is 1500, the default.",
      spine: "show ip interface " + v.spinePort + " on " + Ss + ": MTU is 1500, the default.",
      cost: v.kind === "cost" ? "" : "show ip ospf neighbor on " + Sl + ": " + Ss + " isn't FULL. A cost changes which path wins, not whether two neighbours finish forming."
    };
    if (v.kind === "cost") { why.leaf = "show ip ospf neighbor on " + Sl + ": both spines FULL. Two ends that disagree on the MTU never get past EXSTART."; why.spine = why.leaf; }
    return [Object.assign({}, all[v.kind], { id: "right", right: true })].concat(EN15.kinds.filter(function (k) { return k !== v.kind; }).map(function (k) { return Object.assign({ why: why[k] }, all[k]); }), [
      { id: "cable", text: "The cable between " + Sl + " and " + Ss + " is faulty: that link is down", why: "show ip interface brief on " + Sl + ": its port to " + Ss + " is up/up, and show ip ospf neighbor lists " + Ss + " on it: they hear each other." },
      { id: "ospf", text: "The link between " + Sl + " and " + Ss + " was left out of OSPF", why: "show ip ospf neighbor on " + Sl + " lists " + Ss + " on that port: both ends run OSPF on the link, in the same area." },
      { id: "host", text: v.hostName + " is cabled to one leaf only, so it has no second way out", why: "Every VM host has one port, on its own leaf, by design: it's the leaf's two uplinks, one to each spine, that should have kept it reachable." }
    ]);
  },
  rung1(v) { return "On " + dcSay15(v.leaf) + ": show ip route (how many next hops to the other leaves' servers?) and show ip ospf neighbor (each spine's state). Then both ends of the link it doesn't use: show ip interface and show running-config on each."; },
  rung2() { return "OSPF neighbours become FULL only once they agree: two ends of a link that disagree on its MTU stop at EXSTART, each refusing database descriptions it couldn't take. Neighbours that are FULL but not both used have unequal costs."; },
  fixHints(v) { return ["Which spine does " + dcSay15(v.leaf) + " not use, and what state is it in with that spine?", "Compare the two ends of that link, setting by setting.", "Put the fabric back as the records have it and save. Then the leaf's routing table: two next hops to the other leaves' servers."]; },
  proves(f, sim, v) { return f.on === v.leaf && new RegExp("^O\\s+" + v.farNet.replace(/\./g, "\\.") + "/24 \\[110/(\\d+)\\] via [\\d.]+, \\S+\\n\\s+\\[110/\\1\\] via ", "m").test(devOut(f)) && EN15.two(sim, v); },
  proofText: "show ip route on the leaf: the other leaves' servers by two equal paths, one through each spine",
  evidence: [
    { id: "route", test: function (f, v, sim) { const o = f.on === v.leaf ? devOut(f) : ""; return new RegExp("^O\\s+" + v.farNet.replace(/\./g, "\\.") + "/24 \\[110/\\d+\\] via [\\d.]+, \\S+$", "m").test(o) && !EN15.two(sim, v); }, text: function (f, v) { return "show ip route on " + dcSay15(v.leaf) + ": one path to the other leaves' servers, through " + dcSay15(v.other) + " only"; } },
    { id: "nbr", test: function (f, v) { return f.on === v.leaf && /Neighbor ID/.test(devOut(f)); }, text: function (f, v) { return v.kind === "cost" ? "show ip ospf neighbor on " + dcSay15(v.leaf) + ": both spines FULL" : "show ip ospf neighbor on " + dcSay15(v.leaf) + ": " + dcSay15(v.spine) + " stuck in EXSTART, " + dcSay15(v.other) + " FULL"; } },
    { id: "cfg", test: function (f, v) { const o = f.on === v.on ? devOut(f) : ""; return v.kind === "cost" ? /ip ospf cost 100/.test(o) || /Cost: 100\b/.test(o) : /MTU is 9000 bytes|ip mtu 9000/.test(o); }, text: function (f, v) { return { leaf: dcSay15(v.leaf) + "'s port to " + dcSay15(v.spine) + ": MTU 9000, the other end 1500", spine: dcSay15(v.spine) + "'s port to " + dcSay15(v.leaf) + ": MTU 9000, the other end 1500", cost: dcSay15(v.leaf) + "'s port to " + dcSay15(v.spine) + ": ip ospf cost 100" }[v.kind]; } }
  ],
  summary(v) {
    const Sl = dcSay15(v.leaf), Ss = dcSay15(v.spine), So = dcSay15(v.other), how = { leaf: "set " + Sl + "'s port to " + Ss + " (" + v.leafPort + ") to an IP MTU of 9000, ready for jumbo frames, and left " + Ss + "'s end at 1500: the two ends never agreed, so OSPF stopped at EXSTART on that link", spine: "set " + Ss + "'s port to " + Sl + " (" + v.spinePort + ") to an IP MTU of 9000 and left the leaf's end at 1500: the two ends never agreed, so OSPF stopped at EXSTART on that link", cost: "gave " + Sl + "'s port to " + Ss + " (" + v.leafPort + ") an OSPF cost of 100: both neighbours stayed FULL, but the path through " + Ss + " was dearer, so OSPF used only " + So + "'s" };
    return { cause: "On Friday the contractor " + how[v.kind] + ". He saved it. " + Cap15(Sl) + " had one way to the rest of the hall, through " + So + ", so when " + So + " restarted on Saturday night, " + v.hostName + " was cut off.", fix: { leaf: "On " + Sl + ": interface " + v.leafPort + ", no ip mtu", spine: "On " + Ss + ": interface " + v.spinePort + ", no ip mtu", cost: "On " + Sl + ": interface " + v.leafPort + ", no ip ospf cost" }[v.kind] + "; save. Then show ip route on " + Sl + ": two equal paths, one through each spine." };
  }
};
const DCS15 = ["spine1", "spine2"];
const Cap15 = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };

export const ENTERPRISE_TICKETS = [EN01, EN02, EN03, EN04, EN05, EN06, EN07, EN08, EN09, EN10, EN11, EN12, EN13, EN14, EN15];
export const ENTERPRISE_COMING = [];
