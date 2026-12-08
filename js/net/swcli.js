/* The managed switch's command line: the industry-standard style (user and
   privileged EXEC, global, interface and line configuration; ? for help,
   Tab to complete, any unique abbreviation), on our own unbranded switch
   (MSW-2800G). Pure: no page code, tested under Node. A switch is plain
   data (newSwitch); a session is a console or SSH login to it (session);
   exec runs one line and returns what the screen shows and the new prompt.
   The running configuration changes as commands are entered; only
   "copy running-config startup-config" (or "write memory") keeps it over a
   reload or a power cut, as on the real thing. Either configuration can be
   copied to a TFTP server (a computer on the network that takes the file):
   the session's tftp callback, given by whoever opens it, does the sending.
   A file on a TFTP server can be copied back in (copy tftp: running-config,
   or startup-config): its lines are entered as configuration commands, the
   hashes of its secrets kept as hashes; the switch's SSH keys are never in a
   file, so a switch built from one has none until they're made again. */

import { routeTable, longest, routeLines } from "./l3.js";

const COPPER = 24, SFP = 4;
export const PORT_NAMES = Array.from({ length: COPPER + SFP }, function (_, i) { return "GigabitEthernet0/" + (i + 1); });
const short = function (n) { return n.replace("GigabitEthernet", "Gi"); };

/* a switch fresh from its box: no passwords, no address, every port on, speed and duplex negotiated */
export function newSwitch(o = {}) {
  const ports = {};
  PORT_NAMES.forEach(function (n, i) { ports[n] = Object.assign({ desc: "", speed: "auto", duplex: "auto", shutdown: false, sfp: i >= COPPER, mdix: true }, PORT_VLAN); });   /* mdix: the port swaps its pairs by itself to suit the far end (auto-MDIX), on from the box */
  const sw = { model: "MSW-2800G", hostname: "Switch", enableSecret: null, enablePassword: null, encrypt: false,
    con: { password: null, login: null }, vty: { password: null, login: null, transport: "telnet" },
    users: {}, domain: null, rsa: 0, keyGen: 0, banner: null, vlan1: { ip: null, mask: null, shutdown: true }, gateway: null, ports: ports,
    vlans: { "1": { name: "default" } }, svis: {}, snoop: { on: false, vlans: [] }, dai: { vlans: [] },
    links: o.links || {}, mac: o.mac || "00e0.4c██.████", serial: "██████████", startup: null, uptime: o.uptime || "2 minutes" };
  if (o.l3) Object.assign(sw, { os: "l3switch", model: "MSW-3900X", routing: false, routes: [] });   /* the campus's layer 3 switch: it routes once "ip routing" is on (Level 4) */
  return sw;
}
/* a port's VLAN settings from the box: it negotiates trunking with the far end (DTP, dynamic auto: it trunks only if the
   far end asks), an access port in VLAN 1 otherwise; as a trunk, native VLAN 1 and every VLAN allowed */
const PORT_VLAN = { mode: "dynamic auto", access: 1, native: 1, allowed: "all", nonegotiate: false };
/* ------------------------------------------------------------ link aggregation (LACP), Level 4 */
/* a port-channel's own record, made the first time it's named or a port joins it, with the first member's VLAN settings */
function pcOf(sw, g, from) { sw.pcs = sw.pcs || {}; if (!sw.pcs[g]) { const f = from || {}; sw.pcs[g] = { mode: f.mode || PORT_VLAN.mode, access: f.access || 1, native: f.native || 1, allowed: Array.isArray(f.allowed) ? f.allowed.slice() : (f.allowed || "all"), nonegotiate: !!f.nonegotiate }; } return sw.pcs[g]; }
export function membersOf(sw, g) { return PORT_NAMES.filter(function (n) { return sw.ports[n].chan && sw.ports[n].chan.group === g; }); }
const L2KEYS = ["mode", "access", "native", "allowed", "nonegotiate"];
/* a member port's state, as show etherchannel summary marks it: D down; s suspended (its VLAN settings not the port-channel's,
   or its far end another switch than the bundle's); I stand-alone (LACP with nobody answering: the far end passive too, on, or
   not in a channel); P bundled. "on" bundles without asking anyone, as the real thing does */
export function chanState(sw, n) {
  const p = sw.ports[n]; if (!p || !p.chan) return null;
  const l = sw.links[n]; if (p.shutdown || errDisabled(sw, n) || !l || linkFails(p, l)) return "D";
  const pc = (sw.pcs || {})[p.chan.group] || {}, v = function (o, k) { return JSON.stringify(o[k] === undefined ? PORT_VLAN[k] : o[k]); };
  if (pc.shutdown || L2KEYS.some(function (k) { return v(p, k) !== v(pc, k); })) return "s";
  const first = membersOf(sw, p.chan.group).find(function (m) { const k = sw.links[m]; return k && !sw.ports[m].shutdown && !linkFails(sw.ports[m], k); });
  if (first && first !== n && sw.links[first].farDev && l.farDev !== sw.links[first].farDev) return "s";
  if (p.chan.mode === "on") return "P";
  const far = l.chan; if (!far || far.mode === "on" || (p.chan.mode === "passive" && far.mode === "passive")) return "I";
  return "P";
}
/* a switch saved before VLANs came (the small office's progress in a student's browser) gets them as from the box,
   in what's saved too, so it doesn't read as changed */
/* Each configuration (and its ports) is fixed once: `carries` asks on every call, and the campus asked for it thousands of
   times a second, every port each time (17 November 2026). Port objects are only ever made from the box (with the VLAN
   settings) or copied from a fixed one, and nothing deletes those settings; a configuration or port list that's new (read
   back from a save, the startup replaced) isn't in the set, so it's fixed in full. */
const FIXED = new WeakSet();   /* (any of the four missing again, as a test strips them in place, and it is fixed in full) */
function fix(sw) {
  const one = function (c) { if (!c) return; if (FIXED.has(c) && c.vlans && c.svis && c.snoop && c.dai && (!c.ports || FIXED.has(c.ports))) return; one0(c); FIXED.add(c); if (c.ports) FIXED.add(c.ports); };
  const one0 = function (c) { if (!c.vlans) c.vlans = { "1": { name: "default" } }; if (!c.svis) c.svis = {}; if (!c.snoop) c.snoop = { on: false, vlans: [] }; if (!c.dai) c.dai = { vlans: [] }; if (c.ports) for (const n in c.ports) for (const k in PORT_VLAN) if (c.ports[n][k] === undefined) c.ports[n][k] = PORT_VLAN[k]; };
  one(sw); one(sw.startup); return sw;
}
const clone = function (x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); };
/* a password as the switch keeps it: what was typed, or (copied in from a file) the hash of a secret ("$1$...") or a
   type 7 password ("$7$..."). Does what someone types match it? */
export function pwOk(stored, typed) {
  if (stored == null || typed == null) return false;
  if (stored === typed) return true;
  if (/^\$1\$/.test(stored)) return stored === "$1$Rk3T$" + hashish(typed);
  if (/^\$7\$/.test(stored)) return stored.slice(3) === hashish(typed).slice(0, 14).toUpperCase();
  return false;
}
/* port security as it runs, never saved: a port shut down for a violation (err-disabled), the addresses it has learned
   without sticking them, how many violations, the last stranger's address and VLAN */
export function psRunOf(sw, n) { sw.psRun = sw.psRun || {}; return sw.psRun[n] || (sw.psRun[n] = { err: false, dyn: [], viol: 0, last: null }); }
export function errDisabled(sw, n) { return !!(sw.psRun && sw.psRun[n] && sw.psRun[n].err); }
/* a port's port security settings, made the first time it's configured */
export function psOf(p) { return p.ps || (p.ps = { on: false, max: 1, viol: "shutdown", sticky: false, macs: [] }); }
/* a MAC address as the switch writes it: aaaa.bbbb.cccc */
export function dotMac(m) { const h = String(m || "").replace(/[^0-9a-f]/gi, "").toLowerCase(); return h.length === 12 ? h.slice(0, 4) + "." + h.slice(4, 8) + "." + h.slice(8) : null; }
/* snmp-server's words, for ? (Level 5, work order 2) */
const SNMP_SUB = [["community", "Enable SNMP; set community string and access privs"], ["contact", "Text for mib object sysContact"], ["enable", "Enable SNMP Traps or Informs"], ["group", "Define a User Security Model group"], ["host", "Specify hosts to receive SNMP notifications"], ["location", "Text for mib object sysLocation"], ["user", "Define a user who can access the SNMP engine"]];
const CONFIG_KEYS = ["hostname", "enableSecret", "enablePassword", "encrypt", "con", "vty", "users", "domain", "rsa", "keyGen", "vlan1", "gateway", "ports", "banner", "vlans", "svis", "snoop", "dai", "pcs", "stp", "jumbo", "ntp", "logHosts", "logTrap", "snmp", "snmpUsers", "span"];   /* jumbo: the system jumbo MTU set (work order 9); it takes effect at the next reload (jumboRun) */   /* keyGen: which set of RSA keys it holds (each crypto key generate makes a new one) */
/* each kind of device with this command line (this switch; the business router, rtcli.js) registers what's its own: its
   command tree, its prompts, what its configuration is made of, a factory-fresh one, and how its configuration reads */
const OS = {};
export function registerOS(name, os) { OS[name] = os; }
const osOf = function (sw) { return OS[(sw && sw.os) || "switch"]; };
function snapshot(sw) { if (!sw.os) fix(sw); const s = {}; osOf(sw).keys.forEach(function (k) { s[k] = clone(sw[k]); }); return s; }
/* power off and on: what was saved comes back; anything not saved is gone (a factory switch comes back empty) */
export function reload(sw, why) {
  if (!sw.os) fix(sw);
  const base = sw.startup ? clone(sw.startup) : snapshot(osOf(sw).fresh());
  osOf(sw).keys.forEach(function (k) { sw[k] = base[k]; });
  sw.uptime = "0 minutes"; sw.uptimeFixed = null; sw.restart = why || "reload";
  if (sw.jumbo) sw.jumboRun = sw.jumbo; else delete sw.jumboRun;   /* the jumbo MTU it starts with: what was saved (work order 9) */
  sw.psRun = {}; sw.snoopBind = [];   /* what it learned as it ran (port security's addresses, err-disabled ports, snooping's bindings) is gone */   /* show version says what brought it back: a power cut, or the reload command */
}

/* ------------------------------------------------------------ interface names */
/* "gi0/3", "g0/3", "gigabitethernet 0/3", "vlan 1", "vlan1" → the full name, or null */
function ifName(tokens, i) {
  let t = (tokens[i] || "").toLowerCase(), used = 1;
  let m = /^(g|gi|gig|giga|gigab|gigabi|gigabit|gigabite|gigabitet|gigabiteth|gigabitethe|gigabitether|gigabitethern|gigabitetherne|gigabitethernet)(\d+\/\d+)?$/.exec(t);
  if (m) {
    let num = m[2]; if (!num) { num = tokens[i + 1]; used = 2; }
    if (!num || !/^0\/\d+$/.test(num)) return { err: "incomplete", used: used };
    const n = "GigabitEthernet" + num; return PORT_NAMES.indexOf(n) >= 0 ? { name: n, used: used } : { err: "invalid", used: used };
  }
  m = /^(po|por|port|port-|port-c|port-ch|port-cha|port-chan|port-chann|port-channe|port-channel)(\d+)?$/.exec(t);
  if (m) { let num = m[2]; if (!num) { num = tokens[i + 1]; used = 2; } if (!num) return { err: "incomplete", used: used }; return /^\d+$/.test(num) && +num >= 1 && +num <= 48 ? { name: "Port-channel" + (+num), used: used, po: +num } : { err: "invalid", used: used }; }
  m = /^(v|vl|vla|vlan)(\d+)?$/.exec(t);
  if (m) { let num = m[2]; if (!num) { num = tokens[i + 1]; used = 2; } if (!num) return { err: "incomplete", used: used }; return vlanId(num) ? { name: "Vlan" + (+num), used: used, vlan: +num } : { err: "invalid", used: used }; }
  return null;
}
/* VLANs: 1 to 4094 */
const vlanId = function (s) { return /^\d{1,4}$/.test(String(s)) && +s >= 1 && +s <= 4094; };
/* "10,20,30-32" → [10, 20, 30, 31, 32], or null if any part isn't a VLAN */
export function vlanList(s) {
  const out = []; if (!s) return null;
  for (const part of String(s).split(",")) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part.trim()); if (!m) return null;
    const a = +m[1], b = m[2] ? +m[2] : a; if (!vlanId(a) || !vlanId(b) || a > b) return null;
    for (let v = a; v <= b; v++) if (out.indexOf(v) < 0) out.push(v);
  }
  return out.sort(function (x, y) { return x - y; });
}
/* [1, 10, 11, 12, 20] → "1,10-12,20"; every VLAN → "1-4094" */
export function vlanText(list) {
  if (list === "all") return "1-4094";
  if (!list.length) return "none";
  const out = []; let a = list[0], b = list[0];
  for (let i = 1; i <= list.length; i++) { const v = list[i]; if (v === b + 1) { b = v; continue; } out.push(a === b ? String(a) : a + "-" + b); a = b = v; }
  return out.join(",");
}
const isSvi = function (n) { return /^Vlan\d+$/.test(n); };
const sviOf = function (sw, n) { return n === "Vlan1" ? sw.vlan1 : sw.svis[n.slice(4)]; };
/* "gi0/13 - 24", "gi0/13-24", "gi0/2 - 23 , gi0/25 - 28", "gi0/1 - 4 , gi0/9": spans and single ports, as IOS takes them */
function ifRange(rest) {
  const parts = rest.join(" ").toLowerCase().replace(/\s+/g, " ").split(","), out = [];   /* each part names its own type */
  for (const part of parts) {
    const m = /^\s?g[a-z]*\s?0\/(\d+)(?:\s?-\s?(\d+))?\s?$/.exec(part);
    if (!m) return null;
    const a = +m[1], b = m[2] == null ? a : +m[2]; if (a < 1 || b > COPPER + SFP || a > b) return null;
    for (let k = a; k <= b; k++) if (out.indexOf("GigabitEthernet0/" + k) < 0) out.push("GigabitEthernet0/" + k);
  }
  return out;
}

/* ------------------------------------------------------------ the command tree */
/* each mode: a list of [word, help, handler or subtree]. A handler gets (S, args, raw) and returns output lines */
const ip4 = function (s) { return /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(s || "") && s.split(".").every(function (p) { return +p <= 255; }); };
const isMask = function (s) { if (!ip4(s)) return false; const b = s.split(".").map(function (p) { return (+p).toString(2).padStart(8, "0"); }).join(""); return /^1*0*$/.test(b); };

/* whether a port is up, as status reads it (the console's own link messages use it) */
export function portUp(sw, n) { return status(sw, n)[0] === "up"; }
function status(sw, n) {
  if (n === "Vlan1") return sw.vlan1.shutdown ? ["administratively down", "down"] : [sw.vlan1.ip ? "up" : "up", sw.vlan1.ip ? "up" : "up"];
  if (isSvi(n)) { const s = sviOf(sw, n); if (!s) return ["down", "down"]; return s.shutdown ? ["administratively down", "down"] : ["up", vlanActive(sw, +n.slice(4)) ? "up" : "down"]; }   /* the switch's own interface on a VLAN is up only while the VLAN exists and a port that's up carries it */
  const p = sw.ports[n], l = sw.links[n];
  if (p.shutdown) return ["administratively down", "down"];
  if (errDisabled(sw, n)) return ["down", "down"];   /* shut down by port security until someone shuts it and opens it again */
  if (!l) return ["down", "down"];
  if (linkFails(p, l)) return ["down", "down"];
  if (p.chan && chanState(sw, n) === "s") return ["up", "down"];   /* suspended from its port-channel */
  return ["up", "up"];
}
/* trunking, worked out with the far end as the real thing negotiates it (DTP). far: what the far end's port says about
   itself, a switch's { mode, nonegotiate }; null for a device that never negotiates (a computer, a router, an access
   point). access and trunk are fixed; dynamic desirable asks to trunk; dynamic auto trunks only if asked; nonegotiate
   stops a port asking or answering */
export function operMode(p, far) {
  if (p.mode === "access" || p.mode === "trunk") return p.mode;
  if (!far || far.nonegotiate || far.mode === "access") return "access";
  if (p.mode === "dynamic desirable") return "trunk";
  return far.mode === "trunk" || far.mode === "dynamic desirable" ? "trunk" : "access";
}
/* the VLANs a port carries, as it runs: an access port its one VLAN, untagged (none if that VLAN doesn't exist: the port is
   inactive); a trunk every allowed VLAN that exists, tagged, and its native VLAN untagged */
export function carries(sw, n, far) {
  fix(sw);
  if (sw.ports[n].routed) return { mode: "routed", untagged: null, tagged: [] };   /* "no switchport": a routed port, on no VLAN (a layer 3 switch) */
  const p = sw.ports[n], mode = operMode(p, far === undefined ? (sw.links[n] && sw.links[n].dtp) || null : far), has = function (v) { return !!sw.vlans[v]; };
  if (mode === "access") return { mode: mode, untagged: has(p.access) ? p.access : null, tagged: [] };
  const ok = function (v) { return p.allowed === "all" || p.allowed.indexOf(v) >= 0; };
  return { mode: mode, untagged: has(p.native) && ok(p.native) ? p.native : null, tagged: Object.keys(sw.vlans).map(Number).filter(function (v) { return ok(v) && v !== p.native; }) };
}
function vlanActive(sw, v) {
  if (!sw.vlans[v]) return false;
  return PORT_NAMES.some(function (n) { if (status(sw, n)[0] !== "up") return false; const c = carries(sw, n); return c.untagged === v || c.tagged.indexOf(v) >= 0; });
}
/* a link comes up only if both ends can agree: a fixed speed must match the far end's; on fibre the module must suit the far end */
function linkFails(p, l) { if (l.sfpMismatch) return true; const far = l.speed || "auto"; if (p.speed !== "auto" && far !== "auto" && p.speed !== far) return true; if (p.speed !== "auto" && l.max && +p.speed > l.max) return true; return false; }
/* what the port negotiated: speed, and duplex (a fixed end facing auto falls back to half duplex, the classic mismatch) */
function negotiated(p, l) {
  const sp = p.speed !== "auto" ? p.speed : l.speed && l.speed !== "auto" ? l.speed : String(l.max || 1000);
  let dx; if (p.duplex !== "auto") dx = p.duplex; else if (l.duplex && l.duplex !== "auto") dx = "half"; else dx = "full";
  return { speed: sp, duplex: dx, auto: { speed: p.speed === "auto", duplex: p.duplex === "auto" } };
}
/* the duplex each end of a link runs at: a fixed end facing one that negotiates leaves the negotiating end on half duplex,
   so the two disagree (a duplex mismatch); the link stays up, which is what makes it hard to spot */
export function duplexEnds(p, l) {
  const me = negotiated(p, l).duplex, farSet = l.duplex || "auto";
  const far = farSet !== "auto" ? farSet : p.duplex !== "auto" ? "half" : "full";
  return { me: me, far: far, mismatch: me !== far };
}
/* a duplex mismatch shows in the port's counters, climbing as time goes on: late collisions on the half-duplex end,
   CRC errors and runts on the full-duplex end (l.tick: the simulation's clock) */
function mismatchCounters(p, l) {
  const d = duplexEnds(p, l); if (!d.mismatch) return null;
  const t = (l.tick || 0) + 1;
  return d.me === "half" ? { late: 37 * t + 11, collisions: 412 * t + 90, outErr: 37 * t + 11 } : { crc: 53 * t + 7, inErr: 61 * t + 9, runts: 8 * t + 2 };
}

/* ------------------------------------------------------------ the system jumbo MTU (Level 4, work order 9) */
/* system mtu jumbo: the largest frame the gigabit ports pass, for the jumbo frames a backup network sends. As on the real thing,
   the new size waits for the next reload (and, like the rest of the configuration, for being saved before it) */
const JUMBO_LATER = "Changes to the system jumbo MTU will not take effect until the next reload is done";
function jumboCmd(S, a) {
  if (!a.length) return ["% Incomplete command."];
  if (!/^\d+$/.test(a[0]) || +a[0] < 1500 || +a[0] > 9198) return ["% Invalid input detected at '^' marker."];
  const v = +a[0]; if (v === 1500) delete S.sw.jumbo; else S.sw.jumbo = v;
  return (S.sw.jumboRun || 1500) === v ? [] : [JUMBO_LATER];
}
function systemMtu(sw) {
  const run = sw.jumboRun || 1500, next = sw.jumbo || 1500;
  return ["System MTU size is 1500 bytes", "System Jumbo MTU size is " + run + " bytes"].concat(next !== run ? ["On next reload, System Jumbo MTU will be " + next + " bytes"] : [], ["Routing MTU size is 1500 bytes"]);
}

const SHOW = [
  ["spanning-tree", "Spanning tree topology", function (S, a) { return stpShow(S, a); }, { sub: [["vlan", "VLAN Switch Spanning Trees"]] }],
  ["etherchannel", "EtherChannel information", [["summary", "One-line summary per channel-group", function (S) { return chanSummary(S.sw); }]]],
  ["running-config", "Current operating configuration", function (S) { return osOf(S.sw).config(S.sw); }],
  ["startup-config", "Contents of startup-config", function (S) { return S.sw.startup ? osOf(S.sw).config(Object.assign({}, S.sw, S.sw.startup), true) : ["startup-config is not present"]; }],
  ["version", "System hardware and software status", function (S) { const sw = S.sw; return [osOf(sw).image, "", sw.hostname + " uptime is " + sw.uptime, "", "Model number: " + (sw.model === "MSW-3900X" ? "MSW-3900X (24 x 10/100/1000, 4 x SFP, layer 3)" : "MSW-2800G (24 x 10/100/1000, 4 x SFP)"), "Base MAC address: " + sw.mac, "System serial number: " + sw.serial, "", "System returned to ROM by " + (sw.restart || "power-on"), "", "Configuration register: 0x2102"]; }],
  ["ip", "IP information", [["interface", "IP interface status and configuration", function (S, args) {   /* show ip interface brief, or one interface's IP settings (its MTU among them: Level 5's tickets) */
    if (!args.length) return PORT_NAMES.filter(function (n) { return S.sw.ports[n].routed; }).reduce(function (a, n) { return a.concat(ipIfDetail(S.sw, n)); }, ipIfDetail(S.sw, "Vlan1"));
    if (/^b/i.test(args[0])) return args[1] ? ["% Invalid input detected at '^' marker."] : ipBrief(S.sw);
    const f = ifName(args, 0); if (!f || f.err || f.po || args[f.used]) return ["% Invalid input detected at '^' marker."];
    if (isSvi(f.name) && !sviOf(S.sw, f.name)) return ["% Invalid input detected at '^' marker."];
    return ipIfDetail(S.sw, f.name);
  }, { sub: [["brief", "Brief summary of IP status and configuration"], ["GigabitEthernet", "GigabitEthernet IEEE 802.3z"], ["Vlan", "The switch's own interface on a VLAN"]] }],
    ["dhcp", "Show items in the DHCP database", [["snooping", "DHCP snooping", function (S, a) { if (a[0] && /^b/i.test(a[0])) return snoopBindings(S.sw); if (a[0]) return ["% Invalid input detected at '^' marker."]; return snoopSummary(S.sw); }, { sub: [["binding", "DHCP snooping binding table"]] }]]],
    ["arp", "IP ARP table", [["inspection", "Show ARP Inspection", function (S, a) { if (a[0] && /^i/i.test(a[0])) return daiInterfaces(S.sw); if (a[0] && !/^v/i.test(a[0])) return ["% Invalid input detected at '^' marker."]; return daiSummary(S.sw); }, { sub: [["interfaces", "Arp Inspection Interface Status"], ["vlan", "Arp Inspection VLAN"]] }]]]]],
  ["interfaces", "Interface status and configuration", function (S, args) {
    if (!args.length) return PORT_NAMES.slice(0, 4).reduce(function (a, n) { return a.concat(ifDetail(S.sw, n)); }, []).concat(["(showing the first four; name a port: show interfaces gi0/5)"]);
    if (/^st/i.test(args[0])) return args[1] && /^e/i.test(args[1]) ? ifErrDisabled(S.sw) : args[1] ? ["% Invalid input detected at '^' marker."] : ifStatus(S.sw);
    if (/^tr$/i.test(args[0])) return ["% Ambiguous command:  \"show interfaces " + args[0] + "\""];
    if (/^tru/i.test(args[0])) return trunks(S.sw);
    if (/^tra/i.test(args[0])) return transceivers(S.sw);
    const f = ifName(args, 0); if (!f || f.err) return ["% Invalid input detected at '^' marker."];
    if (isSvi(f.name)) return sviOf(S.sw, f.name) ? vlanDetail(S.sw, f.name) : ["% Invalid input detected at '^' marker."];
    if (f.po) return (S.sw.pcs || {})[f.po] ? pcDetail(S.sw, f.po) : ["% Invalid input detected at '^' marker."];
    if (args[f.used] && /^sw/i.test(args[f.used])) return switchportOf(S.sw, f.name);
    return ifDetail(S.sw, f.name);
  }, { sub: [["status", "Show interface line status"], ["trunk", "Show interface trunk information"], ["transceiver", "Show the SFP modules' readings (DOM)"], ["GigabitEthernet", "GigabitEthernet IEEE 802.3z (add switchport for its VLAN settings)"], ["Vlan", "The switch's own interface on a VLAN"]] }],
  ["vlan", "VTP VLAN status", function (S, args) {
    if (args[0] && /^i/i.test(args[0])) { if (!vlanId(args[1])) return args[1] ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."]; return S.sw.vlans[+args[1]] ? vlanTable(S.sw, [+args[1]]) : ["VLAN id " + args[1] + " not found in current VLAN database"]; }
    if (args[0] && !/^b/i.test(args[0])) return ["% Invalid input detected at '^' marker."];
    return vlanTable(S.sw);
  }, { sub: [["brief", "VTP all VLAN status in brief"], ["id", "VTP VLAN status by VLAN id"]] }],
  ["mac", "MAC configuration", [["address-table", "MAC forwarding table", function (S) { return macTable(S.sw); }]]],
  ["port-security", "Show secure port information", function (S, a) {
    if (a[0] && /^i/i.test(a[0])) { const f = ifName(a, 1); if (!f || f.err || isSvi(f.name)) return a[1] ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."]; return psDetail(S.sw, f.name); }
    if (a[0] && /^a/i.test(a[0])) return psAddresses(S.sw);
    if (a[0]) return ["% Invalid input detected at '^' marker."];
    return psTable(S.sw);
  }, { sub: [["interface", "Show secure interface"], ["address", "Show secure address"]] }],
  ["inventory", "Physical inventory: the chassis and its modules", function (S) { return inventory(S.sw); }],
  ["system", "Show the system settings", [["mtu", "Display the system MTU settings", function (S) { return systemMtu(S.sw); }]]],
  ["lldp", "LLDP information (neighbour discovery)", [["neighbors", "LLDP neighbor entries", function (S, a) { return lldpTable(S.sw, a[0] && /^d/i.test(a[0])); }, { sub: [["detail", "Show detailed information: each neighbour's management address"]] }]]],
  ["crypto", "Encryption module", [["key", "Show long term public keys", [["mypubkey", "Show the switch's own public keys", [["rsa", "Show its RSA keys", function (S) {
    const sw = S.sw; if (!sw.rsa) return ["% No RSA keys: none have been generated."];
    return ["% Key pair was generated at: 10:12:44 UTC Oct 11 2026", "Key name: " + sw.hostname + "." + (sw.domain || "local"), "Key type: RSA KEYS " + sw.rsa + " bits", " Usage: General Purpose Key", " Key is not exportable. Redundancy enabled.", " Fingerprint (SHA256, as SSH clients show it): " + hostKey(sw)];
  }]]]]]]],
  ["history", "Display the session command history", function (S) { return S.history.slice(-10).map(function (h) { return "  " + h; }); }],
  ["clock", "Display the system clock", function (S) { return [clockText(S)]; }],
  ["ntp", "Network time protocol", [["status", "NTP status", function (S) { return ntpStatus(S); }], ["associations", "NTP associations", function (S) { return ntpAssoc(S); }]]],
  ["logging", "Show the contents of logging buffers", function (S) { return loggingShow(S); }],
  ["snmp", "snmp statistics", function (S, a) { return snmpShow(S, a); }, { sub: [["community", "show snmp communities"], ["engineID", "show local and remote SNMP engine IDs"], ["group", "show snmp groups"], ["host", "show snmp notification host"], ["user", "show snmp users"]] }],
  ["monitor", "Monitoring different system events", [["session", "SPAN information and status", function (S, a) { return spanShow(S, a); }, { sub: [["<1-66>", "SPAN session number"], ["all", "Show all SPAN sessions"]] }]]],
  ["users", "Display information about terminal lines", function (S) { return ["    Line       User       Host(s)              Idle       Location", S.via === "console" ? "*  0 con 0                idle                 00:00:00" : "*  1 vty 0                idle                 00:00:00 (remote)"]; }],
  ["ssh", "Status of SSH server connections", function (S) { return S.sw.rsa ? ["%No SSHv2 server connections running."] : ["%SSH has not been enabled: no RSA keys"]; }]
];

const EXEC_USER = [
  ["enable", "Turn on privileged commands", function (S) {
    const sw = S.sw; if (sw.enableSecret || sw.enablePassword) { S.pending = { kind: "enable", tries: 0 }; return ["Password: "]; }
    S.mode = "priv"; return [];
  }],
  ["exit", "Exit from the EXEC", function (S) { return logout(S); }],
  ["logout", "Exit from the EXEC", function (S) { return logout(S); }],
  ["show", "Show running system information", SHOW.filter(function (c) { return ["version", "clock", "history", "users", "ip", "interfaces", "system"].indexOf(c[0]) >= 0; })],
  ["ping", "Send echo messages", function (S, a) { return pingOut(S, a); }]
];
const EXEC_PRIV = [
  ["configure", "Enter configuration mode", [["terminal", "Configure from the terminal", function (S) { S.mode = "config"; return ["Enter configuration commands, one per line.  End with CNTL/Z."]; }]], { bare: function (S) { S.pending = { kind: "confterm" }; return ["Configuring from terminal, memory, or network [terminal]? "]; } }],
  ["copy", "Copy from one file to another", [["running-config", "Copy from current system configuration", [["startup-config", "Copy to startup configuration", function (S) { S.pending = { kind: "copyname" }; return ["Destination filename [startup-config]? "]; }], ["tftp:", "Copy to tftp: file system", function (S, a, raw) { return tftpAsk(S, "running", raw); }]]],
    ["startup-config", "Copy from startup configuration", [["tftp:", "Copy to tftp: file system", function (S, a, raw) { return tftpAsk(S, "startup", raw); }]]],
    ["tftp:", "Copy from tftp: file system", [["running-config", "Update (merge with) current system configuration", function (S, a, raw) { return tftpGetAsk(S, "running", raw); }], ["startup-config", "Copy to startup configuration", function (S, a, raw) { return tftpGetAsk(S, "startup", raw); }]]]]],
  ["write", "Write running configuration to memory", [["memory", "Write to NV memory", function (S) { save(S.sw); return ["Building configuration...", "[OK]"]; }]], { bare: function (S) { save(S.sw); return ["Building configuration...", "[OK]"]; } }],
  ["disable", "Turn off privileged commands", function (S) { S.mode = "user"; return []; }],
  ["exit", "Exit from the EXEC", function (S) { return logout(S); }],
  ["logout", "Exit from the EXEC", function (S) { return logout(S); }],
  ["reload", "Halt and perform a cold restart", function (S) {
    S.pending = { kind: "reload", unsaved: changed(S.sw) };
    return S.pending.unsaved ? ["", "System configuration has been modified. Save? [yes/no]: "] : ["Proceed with reload? [confirm]"];
  }],
  ["show", "Show running system information", SHOW],
  ["ping", "Send echo messages", function (S, a) { return pingOut(S, a); }],
  ["send", "Send a message", [["log", "Logging destinations", function (S, a, raw) { return sendLog(S, raw); }, { sub: [["<0-7>", "Severity level (optional, debugging if left out)"], ["LINE", "Message text"]] }]]],
  ["clear", "Reset functions", [["counters", "Clear counters on one or all interfaces", function (S) { S.pending = { kind: "confirm", then: function () { return []; } }; return ["Clear \"show interface\" counters on all interfaces [confirm]"]; }]]]
];
const CONFIG = [
  ["hostname", "Set system's network name", function (S, a) {
    if (!a.length) return ["% Incomplete command."];
    if (!/^[A-Za-z][A-Za-z0-9-]{0,62}$/.test(a[0])) return ["% Hostname contains one or more illegal characters."];
    S.sw.hostname = a[0]; return [];
  }],
  ["enable", "Modify enable password parameters", [
    ["secret", "Assign the privileged level secret", function (S, a) { if (!a.length) return ["% Incomplete command."]; S.sw.enableSecret = typed(a); return []; }],
    ["password", "Assign the privileged level password", function (S, a) { if (!a.length) return ["% Incomplete command."]; const pw = typed(a); if (pwOk(S.sw.enableSecret, pw)) return ["The enable password you have chosen is the same as your enable secret.", "This is not recommended.  Re-enter the enable password."]; S.sw.enablePassword = pw; return []; }]
  ]],
  ["interface", "Select an interface to configure", function (S, a) {
    if (!a.length) return ["% Incomplete command."];
    if (/^r/i.test(a[0])) { const r = ifRange(a.slice(1)); if (!r) return ["% Invalid input detected at '^' marker."]; S.mode = "ifrange"; S.po = null; S.ifs = r; return []; }
    const f = ifName(a, 0); if (!f) return ["% Invalid input detected at '^' marker."]; if (f.err === "incomplete") return ["% Incomplete command."];
    if (f.err) return ["% Invalid input detected at '^' marker."];
    if (isSvi(f.name) && !sviOf(S.sw, f.name)) S.sw.svis[f.vlan] = { ip: null, mask: null, shutdown: false };   /* the switch's own interface on a VLAN is made by naming it */
    if (f.po) { pcOf(S.sw, f.po); S.mode = "if"; S.po = f.po; S.ifs = membersOf(S.sw, f.po); return []; }   /* a port-channel: what's typed reaches every member port */
    S.mode = "if"; S.po = null; S.ifs = [f.name]; return [];
  }, { sub: [["GigabitEthernet", "GigabitEthernet IEEE 802.3z"], ["Vlan", "The switch's own interface on a VLAN"], ["range", "interface range command"]] }],
  ["vlan", "VLAN commands", function (S, a) {
    if (!a.length) return ["% Incomplete command."];
    const L = vlanList(a.join("")); if (!L) return ["% Invalid input detected at '^' marker."];
    L.forEach(function (v) { if (!S.sw.vlans[v]) S.sw.vlans[v] = { name: "VLAN" + String(v).padStart(4, "0") }; });
    S.mode = "vlan"; S.vl = L; return [];
  }, { sub: [["<1-4094>", "VLAN ID, or a list such as 10,20,30-35"]] }],
  ["line", "Configure a terminal line", [["console", "Primary terminal line", function (S, a) { if (a[0] !== "0") return a.length ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."]; S.mode = "line"; S.line = "con"; return []; }], ["vty", "Virtual terminal", function (S, a) { if (!a.length) return ["% Incomplete command."]; if (!/^\d+$/.test(a[0]) || (a[1] && !/^\d+$/.test(a[1])) || +a[0] > 15 || +(a[1] || 0) > 15) return ["% Invalid input detected at '^' marker."]; S.mode = "line"; S.line = "vty"; return []; }]]],
  ["ip", "Global IP configuration subcommands", [
    ["default-gateway", "Specify default gateway (if not routing IP)", function (S, a) { if (!a.length) return ["% Incomplete command."]; if (!ip4(a[0])) return ["% Invalid input detected at '^' marker."]; S.sw.gateway = a[0]; return []; }],
    ["domain-name", "Define the default domain name", function (S, a) { if (!a.length) return ["% Incomplete command."]; S.sw.domain = a[0]; return []; }],
    ["ssh", "Configure ssh options", [["version", "Specify protocol version", function (S, a) { return a[0] === "2" ? [] : ["% Invalid input detected at '^' marker."]; }]]],
    ["dhcp", "Configure DHCP", [["snooping", "DHCP Snooping", [["vlan", "DHCP Snooping vlan", function (S, a) { const L = vlanList(a.join("")); if (!L) return a.length ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."]; S.sw.snoop.vlans = vlanList(S.sw.snoop.vlans.concat(L).join(",")); return []; }, { sub: [["WORD", "DHCP Snooping vlan first number or vlan range, example: 1,3-5,7,9-11"]] }]],
      { bare: function (S) { S.sw.snoop.on = true; return []; } }]]],
    ["arp", "IP ARP global configuration", [["inspection", "Arp Inspection configuration", [["vlan", "Enable/Disable ARP Inspection on vlans", function (S, a) { const L = vlanList(a.join("")); if (!L) return a.length ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."]; S.sw.dai.vlans = vlanList(S.sw.dai.vlans.concat(L).join(",")); return []; }, { sub: [["WORD", "vlan range, example: 1,3-5,7,9-11"]] }]]]]]
  ]],
  ["username", "Establish User Name Authentication", function (S, a) {
    if (a.length < 3 || !/^(secret|password)$/i.test(a[1])) return a.length < 3 ? ["% Incomplete command."] : ["% Invalid input detected at '^' marker."];
    S.sw.users[a[0]] = a.length > 3 && /^[057]$/.test(a[2]) ? typed(a.slice(2)) : a.slice(2).join(" "); return [];
  }],
  ["crypto", "Encryption module", [["key", "Long term key operations", [["generate", "Generate new keys", [["rsa", "Generate RSA keys", function (S, a) {
    if (!S.sw.domain) return ["% Please define a domain-name first."];
    if (S.sw.hostname === "Switch") return ["% Please define a hostname other than Switch."];
    const m = a.join(" ").match(/modulus\s+(\d+)/i); if (m) return rsa(S, +m[1]);
    S.pending = { kind: "modulus" }; return ["The name for the keys will be: " + S.sw.hostname + "." + S.sw.domain, "Choose the size of the key modulus in the range of 360 to 4096 for your", "  General Purpose Keys. Choosing a key modulus greater than 512 may take", "  a few minutes.", "", "How many bits in the modulus [512]: "];
  }]]]]]]],
  ["service", "Modify use of network based services", [["password-encryption", "Encrypt system passwords", function (S) { S.sw.encrypt = true; return []; }]]],
  ["system", "System parameters", [["mtu", "Set the system MTU", [["jumbo", "Set the jumbo MTU for the gigabit ports", function (S, a) { return jumboCmd(S, a); }, { sub: [["<1500-9198>", "Jumbo MTU size in bytes"]] }]]]]],
  ["spanning-tree", "Spanning Tree Subsystem", [
    ["mode", "Spanning tree operating mode", [["rapid-pvst", "Per-Vlan rapid spanning tree mode", function (S) { stpOf(S.sw).mode = "rapid-pvst"; return []; }], ["pvst", "Per-Vlan spanning tree mode", function (S) { stpOf(S.sw).mode = "pvst"; return []; }]]],
    ["vlan", "VLAN Switch Spanning Tree", function (S, a) { return stpVlanCmd(S, a, false); }, { sub: [["WORD", "vlan range, example: 1,3-5,7,9-11"]] }]]],
  ["banner", "Define a login banner", [["motd", "Set Message of the Day banner", function (S, a, raw) { return bannerStart(S, raw); }]]],
  ["ntp", "Configure NTP", [["server", "Configure NTP server", function (S, a) { return ntpServer(S, a, true); }, { sub: [["A.B.C.D", "IP address of peer"]] }]]],
  ["logging", "Modify message logging facilities", function (S, a) { return loggingCmd(S, a, true); }, { sub: [["A.B.C.D", "IP address of the logging host"], ["host", "Set syslog server IP address and parameters"], ["trap", "Set syslog server logging level"]] }],
  ["snmp-server", "Modify SNMP engine parameters", function (S, a) { return snmpCmd(S, a, true); }, { sub: SNMP_SUB }],
  ["monitor", "Monitoring different system events", [["session", "Configure a SPAN session", function (S, a) { return spanCmd(S, a, true); }, { sub: [["<1-66>", "SPAN session number"]] }]]],
  ["do", "To run exec commands in config mode", function (S, a, raw) { const was = S.mode; S.mode = "priv"; const r = run(S, raw.replace(/^\s*do\s+/i, "")); S.mode = was; return r.lines; }],
  ["no", "Negate a command or set its defaults", [
    ["hostname", "Set system's network name", function (S) { S.sw.hostname = "Switch"; return []; }],
    ["ntp", "Configure NTP", [["server", "Configure NTP server", function (S, a) { return ntpServer(S, a, false); }]]],
    ["logging", "Modify message logging facilities", function (S, a) { return loggingCmd(S, a, false); }],
    ["snmp-server", "Modify SNMP engine parameters", function (S, a) { return snmpCmd(S, a, false); }],
    ["monitor", "Monitoring different system events", [["session", "Configure a SPAN session", function (S, a) { return spanCmd(S, a, false); }]]],
    ["enable", "Modify enable password parameters", [["secret", "Assign the privileged level secret", function (S) { S.sw.enableSecret = null; return []; }], ["password", "Assign the privileged level password", function (S) { S.sw.enablePassword = null; return []; }]]],
    ["ip", "Global IP configuration subcommands", [["default-gateway", "Specify default gateway", function (S) { S.sw.gateway = null; return []; }], ["domain-name", "Define the default domain name", function (S) { S.sw.domain = null; return []; }],
      ["dhcp", "Configure DHCP", [["snooping", "DHCP Snooping", [["vlan", "DHCP Snooping vlan", function (S, a) { const L = vlanList(a.join("")); if (!L) return a.length ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."]; S.sw.snoop.vlans = S.sw.snoop.vlans.filter(function (v) { return L.indexOf(v) < 0; }); return []; }]],
        { bare: function (S) { S.sw.snoop.on = false; return []; } }]]],
      ["arp", "IP ARP global configuration", [["inspection", "Arp Inspection configuration", [["vlan", "Enable/Disable ARP Inspection on vlans", function (S, a) { const L = vlanList(a.join("")); if (!L) return a.length ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."]; S.sw.dai.vlans = S.sw.dai.vlans.filter(function (v) { return L.indexOf(v) < 0; }); return []; }]]]]]]],
    ["username", "Establish User Name Authentication", function (S, a) { delete S.sw.users[a[0]]; return []; }],
    ["spanning-tree", "Spanning Tree Subsystem", [["vlan", "VLAN Switch Spanning Tree", function (S, a) { return stpVlanCmd(S, a, true); }], ["mode", "Spanning tree operating mode", function (S) { if (S.sw.stp) S.sw.stp.mode = "rapid-pvst"; return []; }]]],
    ["vlan", "VLAN commands", function (S, a) {
      const L = vlanList(a.join("")); if (!L) return a.length ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."];
      if (L.indexOf(1) >= 0) return ["%Default VLAN 1 may not be deleted."];
      L.forEach(function (v) { delete S.sw.vlans[v]; }); return [];   /* its ports stay assigned to it, and go inactive */
    }],
    ["interface", "Select an interface to configure", function (S, a) {
      const f = ifName(a, 0); if (!f || f.err || !isSvi(f.name) || f.name === "Vlan1") return ["% Invalid input detected at '^' marker."];
      delete S.sw.svis[f.vlan]; return [];
    }],
    ["service", "Modify use of network based services", [["password-encryption", "Encrypt system passwords", function (S) { S.sw.encrypt = false; return []; }]]],
    ["system", "System parameters", [["mtu", "Set the system MTU", [["jumbo", "Set the jumbo MTU for the gigabit ports", function (S) { const was = S.sw.jumbo; delete S.sw.jumbo; return was && was !== 1500 ? [JUMBO_LATER] : []; }]]]]],
    ["banner", "Define a login banner", [["motd", "Set Message of the Day banner", function (S) { S.sw.banner = null; return []; }]]]
  ]],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }]
];
const IFACE = [
  ["spanning-tree", "Spanning Tree Subsystem", [
    ["portfast", "Portfast on the interface", function (S) { return stpPort(S, function (q) { q.portfast = true; }, ["%Warning: portfast should only be enabled on ports connected to a single", " host. Connecting hubs, concentrators, switches, bridges, etc... to this", " interface  when portfast is enabled, can cause temporary bridging loops.", " Use with CAUTION"]); }],
    ["bpduguard", "Don't accept BPDUs on this interface", [["enable", "Enable BPDU guard for this interface", function (S) { return stpPort(S, function (q) { q.bpduguard = true; }); }], ["disable", "Disable BPDU guard for this interface", function (S) { return stpPort(S, function (q) { delete q.bpduguard; }); }]]],
    ["cost", "Change an interface's spanning tree port path cost", function (S, a) { if (!a.length) return ["% Incomplete command."]; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 200000000) return ["% Invalid input detected at '^' marker."]; return stpPort(S, function (q) { q.cost = +a[0]; }); }]]],
  ["channel-group", "Etherchannel/port bundling configuration", function (S, a) {
    if (S.ifs.some(isSvi) || S.po) return ["% Invalid input detected at '^' marker."];
    if (!a.length) return ["% Incomplete command."]; const g = +a[0]; if (!/^\d+$/.test(a[0]) || g < 1 || g > 48) return ["% Invalid input detected at '^' marker."];
    if (!a[1] || !/^m/i.test(a[1])) return a[1] ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."];
    const m = (a[2] || "").toLowerCase(), mode = ["active", "passive", "on"].find(function (k) { return a[2] && k.indexOf(m) === 0; });
    if (!a[2]) return ["% Incomplete command."]; if (!mode) return ["% Invalid input detected at '^' marker."];
    const out = (S.sw.pcs || {})[g] ? [] : ["Creating a port-channel interface Port-channel " + g];
    pcOf(S.sw, g, S.sw.ports[S.ifs[0]]); S.ifs.forEach(function (n) { S.sw.ports[n].chan = { group: g, mode: mode }; }); return out;
  }, { sub: [["<1-48>", "Channel group number"]] }],
  ["description", "Interface specific description", function (S, a, raw) { const d = raw.replace(/^\s*\S+\s*/, ""); if (!d) return ["% Incomplete command."]; S.ifs.forEach(function (n) { if (isSvi(n)) sviOf(S.sw, n).desc = d.slice(0, 240); else S.sw.ports[n].desc = d.slice(0, 240); }); return []; }],
  ["speed", "Configure speed operation.", [["10", "Force 10 Mbps operation", function (S) { return setPort(S, "speed", "10"); }], ["100", "Force 100 Mbps operation", function (S) { return setPort(S, "speed", "100"); }], ["1000", "Force 1000 Mbps operation", function (S) { return setPort(S, "speed", "1000"); }], ["auto", "Enable AUTO speed configuration", function (S) { return setPort(S, "speed", "auto"); }]]],
  ["duplex", "Configure duplex operation.", [["full", "Force full duplex operation", function (S) { return setPort(S, "duplex", "full"); }], ["half", "Force half-duplex operation", function (S) { return setPort(S, "duplex", "half"); }], ["auto", "Enable AUTO duplex configuration", function (S) { return setPort(S, "duplex", "auto"); }]]],
  ["mdix", "Set Media Dependent Interface with Crossover", [["auto", "Enable automatic MDI crossover detection on this interface", function (S) { return setPort(S, "mdix", true); }]]],
  ["shutdown", "Shutdown the selected interface", function (S) { S.ifs.forEach(function (n) { if (isSvi(n)) sviOf(S.sw, n).shutdown = true; else { S.sw.ports[n].shutdown = true; if (S.sw.psRun && S.sw.psRun[n]) S.sw.psRun[n].err = false; } });   /* shut then opened again: the way back from err-disabled */ return S.ifs.map(function (n) { return "%LINK-5-CHANGED: Interface " + n + ", changed state to administratively down"; }); }],
  ["ip", "Interface Internet Protocol config commands", [["address", "Set the IP address of an interface", function (S, a) {
    if (!isSvi(S.ifs[0])) return ["% Invalid input detected at '^' marker.", "  (a switch port is layer 2: the switch's own address goes on interface vlan 1)"];
    if (a.length < 2) return ["% Incomplete command."]; if (!ip4(a[0]) || !isMask(a[1])) return ["% Invalid input detected at '^' marker."];
    const s = sviOf(S.sw, S.ifs[0]); s.ip = a[0]; s.mask = a[1]; return [];
  }], ["dhcp", "DHCP", [["snooping", "DHCP Snooping configuration", [["trust", "DHCP Snooping trust config", function (S) { return setPort(S, "dtrust", true); }]]]]],
    ["arp", "Configure ARP features", [["inspection", "Arp Inspection configuration", [["trust", "Configure Trust state", function (S) { return setPort(S, "atrust", true); }]]]]]]],
  ["switchport", "Set switching mode characteristics", [
    ["mode", "Set trunking mode of the interface", [
      ["access", "Set trunking mode to ACCESS unconditionally", function (S) { return setMode(S, "access"); }],
      ["trunk", "Set trunking mode to TRUNK unconditionally", function (S) { return setMode(S, "trunk"); }],
      ["dynamic", "Set trunking mode to dynamically negotiate access or trunk mode", [["auto", "Set trunking mode dynamic negotiation parameter to AUTO", function (S) { return setMode(S, "dynamic auto"); }], ["desirable", "Set trunking mode dynamic negotiation parameter to DESIRABLE", function (S) { return setMode(S, "dynamic desirable"); }]]]]],
    ["access", "Set access mode characteristics of the interface", [["vlan", "Set VLAN when interface is in access mode", function (S, a) {
      if (!a.length) return ["% Incomplete command."]; if (!vlanId(a[0])) return ["% Invalid input detected at '^' marker."];
      const v = +a[0], out = []; if (!S.sw.vlans[v]) { S.sw.vlans[v] = { name: "VLAN" + String(v).padStart(4, "0") }; out.push("% Access VLAN does not exist. Creating vlan " + v); }
      return out.concat(setPort(S, "access", v));
    }, { sub: [["<1-4094>", "VLAN ID of the VLAN when this port is in access mode"]] }]]],
    ["trunk", "Set trunking characteristics of the interface", [
      ["native", "Set trunking native characteristics when interface is in trunking mode", [["vlan", "Set native VLAN when interface is in trunking mode", function (S, a) { if (!a.length) return ["% Incomplete command."]; if (!vlanId(a[0])) return ["% Invalid input detected at '^' marker."]; return setPort(S, "native", +a[0]); }, { sub: [["<1-4094>", "VLAN ID of the native VLAN when this port is in trunking mode"]] }]]],
      ["allowed", "Set allowed VLAN characteristics when interface is in trunking mode", [["vlan", "Set allowed VLANs when interface is in trunking mode", function (S, a) { return allowed(S, a); }, { sub: [["WORD", "VLAN IDs of the allowed VLANs when this port is in trunking mode (replaces the list)"], ["add", "add VLANs to the current list"], ["all", "all VLANs"], ["except", "all VLANs except the following"], ["none", "no VLANs"], ["remove", "remove VLANs from the current list"]] }]]]]],
    ["nonegotiate", "Device will not engage in negotiation protocol on this interface", function (S) {
      if (S.ifs.some(function (n) { return !isSvi(n) && /^dynamic/.test(S.sw.ports[n].mode); })) return ["Command rejected: Conflict between 'nonegotiate' and 'dynamic' status."];
      return setPort(S, "nonegotiate", true);
    }],
    ["port-security", "Security related command", [
      ["maximum", "Max secure addresses", function (S, a) { if (!a.length) return ["% Incomplete command."]; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 132) return ["% Invalid input detected at '^' marker."]; return psSet(S, function (P) { P.max = +a[0]; }); }, { sub: [["<1-132>", "Maximum addresses"]] }],
      ["violation", "Security violation mode", [
        ["protect", "Security violation protect mode", function (S) { return psSet(S, function (P) { P.viol = "protect"; }); }],
        ["restrict", "Security violation restrict mode", function (S) { return psSet(S, function (P) { P.viol = "restrict"; }); }],
        ["shutdown", "Security violation shutdown mode", function (S) { return psSet(S, function (P) { P.viol = "shutdown"; }); }]]],
      ["mac-address", "Secure mac address", function (S, a) {
        if (!a.length) return ["% Incomplete command."];
        const sticky = /^st/i.test(a[0]), m = dotMac(sticky ? a[1] : a[0]);
        if (sticky && !a[1]) return psSet(S, function (P, n) { P.sticky = true; const r = S.sw.psRun && S.sw.psRun[n]; if (r) { r.dyn.forEach(function (d) { if (!P.macs.some(function (x) { return x.mac === d.mac; })) P.macs.push({ mac: d.mac, sticky: true }); }); r.dyn = []; } });   /* what it had learned already becomes sticky */
        if (!m || !/^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/i.test(sticky ? a[1] : a[0])) return ["% Invalid input detected at '^' marker."];
        return psSet(S, function (P) { if (sticky) P.sticky = true; if (!P.macs.some(function (x) { return x.mac === m; })) P.macs.push({ mac: m, sticky: sticky }); });
      }, { sub: [["sticky", "Configure dynamic secure addresses as sticky"], ["H.H.H", "48 bit mac address"]] }]],
      { bare: function (S) {
        const dyn = S.ifs.filter(function (n) { return !isSvi(n) && /^dynamic/.test(S.sw.ports[n].mode); });
        if (dyn.length) return ["Command rejected: " + dyn[0] + " is a dynamic port."];
        return psSet(S, function (P) { P.on = true; });
      } }]]],
  ["no", "Negate a command or set its defaults", [
    ["channel-group", "Etherchannel/port bundling configuration", function (S) { S.ifs.forEach(function (n) { if (!isSvi(n)) delete S.sw.ports[n].chan; }); return []; }],
    ["spanning-tree", "Spanning Tree Subsystem", [["portfast", "Portfast on the interface", function (S) { return stpPort(S, function (q) { delete q.portfast; }); }], ["bpduguard", "Don't accept BPDUs on this interface", function (S) { return stpPort(S, function (q) { delete q.bpduguard; }); }], ["cost", "Change an interface's spanning tree port path cost", function (S) { return stpPort(S, function (q) { delete q.cost; }); }]]],
    ["shutdown", "Shutdown the selected interface", function (S) { const out = []; S.ifs.forEach(function (n) { if (isSvi(n)) { sviOf(S.sw, n).shutdown = false; out.push("%LINK-3-UPDOWN: Interface " + n + ", changed state to up"); } else { S.sw.ports[n].shutdown = false; const st = status(S.sw, n); out.push("%LINK-3-UPDOWN: Interface " + n + ", changed state to " + (st[0] === "up" ? "up" : "down")); } }); return out; }],
    ["description", "Interface specific description", function (S) { S.ifs.forEach(function (n) { if (isSvi(n)) sviOf(S.sw, n).desc = ""; else S.sw.ports[n].desc = ""; }); return []; }],
    ["speed", "Configure speed operation.", function (S) { return setPort(S, "speed", "auto"); }],
    ["duplex", "Configure duplex operation.", function (S) { return setPort(S, "duplex", "auto"); }],
    ["mdix", "Set Media Dependent Interface with Crossover", [["auto", "Enable automatic MDI crossover detection on this interface", function (S) { return setPort(S, "mdix", false); }]]],
    ["ip", "Interface Internet Protocol config commands", [["address", "Set the IP address of an interface", function (S) { if (isSvi(S.ifs[0])) { const s = sviOf(S.sw, S.ifs[0]); s.ip = null; s.mask = null; } return []; }],
      ["dhcp", "DHCP", [["snooping", "DHCP Snooping configuration", [["trust", "DHCP Snooping trust config", function (S) { return setPort(S, "dtrust", false); }]]]]],
      ["arp", "Configure ARP features", [["inspection", "Arp Inspection configuration", [["trust", "Configure Trust state", function (S) { return setPort(S, "atrust", false); }]]]]]]],
    ["switchport", "Set switching mode characteristics", [
      ["mode", "Set trunking mode of the interface", function (S) { return setMode(S, "dynamic auto"); }],
      ["access", "Set access mode characteristics of the interface", [["vlan", "Set VLAN when interface is in access mode", function (S) { return setPort(S, "access", 1); }]]],
      ["trunk", "Set trunking characteristics of the interface", [
        ["native", "Set trunking native characteristics when interface is in trunking mode", [["vlan", "Set native VLAN when interface is in trunking mode", function (S) { return setPort(S, "native", 1); }]]],
        ["allowed", "Set allowed VLAN characteristics when interface is in trunking mode", [["vlan", "Set allowed VLANs when interface is in trunking mode", function (S) { return setPort(S, "allowed", "all"); }]]]]],
      ["nonegotiate", "Device will not engage in negotiation protocol on this interface", function (S) { return setPort(S, "nonegotiate", false); }],
      ["port-security", "Security related command", [
        ["maximum", "Max secure addresses", function (S) { return psSet(S, function (P) { P.max = 1; }); }],
        ["violation", "Security violation mode", function (S) { return psSet(S, function (P) { P.viol = "shutdown"; }); }],
        ["mac-address", "Secure mac address", function (S, a) { const sticky = /^st/i.test(a[0] || ""), m = dotMac(sticky ? a[1] : a[0]); return psSet(S, function (P, n) { if (sticky && !a[1]) { const r = psRunOf(S.sw, n); P.macs.filter(function (x) { return x.sticky; }).forEach(function (x) { r.dyn.push({ mac: x.mac, vlan: S.sw.ports[n].access }); }); P.sticky = false; P.macs = P.macs.filter(function (x) { return !x.sticky; }); } else P.macs = P.macs.filter(function (x) { return x.mac !== m; }); }); }]],   /* sticky off: its addresses go back to being learned, not kept */
        { bare: function (S) { return psSet(S, function (P, n) { P.on = false; if (S.sw.psRun && S.sw.psRun[n]) { S.sw.psRun[n].err = false; S.sw.psRun[n].dyn = []; } }); } }]]]
  ]],
  ["interface", "Select an interface to configure", null],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; S.ifs = null; return []; }],
  ["exit", "Exit from interface configuration mode", function (S) { S.mode = "config"; S.ifs = null; return []; }]
];
const LINE = [
  ["password", "Set a password", function (S, a) { if (!a.length) return ["% Incomplete command."]; S.sw[S.line].password = typed(a); return []; }],
  ["login", "Enable password checking", [["local", "Local password checking", function (S) { S.sw[S.line].login = "local"; return []; }]], { bare: function (S) { if (!S.sw[S.line].password) { S.sw[S.line].login = "password"; return ["% Login disabled on line " + (S.line === "con" ? "0" : "1") + ", until 'password' is set"]; } S.sw[S.line].login = "password"; return []; } }],
  ["transport", "Define transport protocols for line", [["input", "Define which protocols to use when connecting to the terminal server", [["ssh", "TCP/IP SSH protocol", function (S, a) { return setTransport(S, a.some(function (w) { return /^te/i.test(w); }) ? "all" : "ssh"); }], ["telnet", "TCP/IP Telnet protocol", function (S, a) { return setTransport(S, a.some(function (w) { return /^ss/i.test(w); }) ? "all" : "telnet"); }], ["all", "All protocols", function (S) { return setTransport(S, "all"); }], ["none", "No protocols", function (S) { return setTransport(S, "none"); }]]]]],
  ["exec-timeout", "Set the EXEC timeout", function (S, a) {
    if (!a.length) return ["% Incomplete command."]; if (!/^\d+$/.test(a[0]) || (a[1] != null && !/^\d+$/.test(a[1])) || +a[0] > 35791 || +(a[1] || 0) > 2147483) return ["% Invalid input detected at '^' marker."];
    S.sw[S.line].timeout = [+a[0], +(a[1] || 0)]; return [];
  }, { sub: [["<0-35791>", "Timeout in minutes, then seconds (0 0 never logs out)"]] }],
  ["access-class", "Filter connections based on an IP access list", function (S, a) {
    if (S.line !== "vty") return ["% Invalid input detected at '^' marker.", "  (access-class is for the vty lines: who may log in remotely)"];
    if (a.length < 2) return ["% Incomplete command."]; if (!/^(in|out)$/i.test(a[1])) return ["% Invalid input detected at '^' marker."];
    if (/^out$/i.test(a[1])) S.sw.vty.aclOut = a[0]; else S.sw.vty.acl = a[0]; return [];
  }, { sub: [["WORD", "IP access list name or number, then in"]] }],
  ["logging", "Modify message logging facilities", [["synchronous", "Synchronized message output", function () { return []; }]]],
  ["no", "Negate a command or set its defaults", [["password", "Set a password", function (S) { S.sw[S.line].password = null; return []; }], ["login", "Enable password checking", function (S) { S.sw[S.line].login = null; return []; }],
    ["exec-timeout", "Set the EXEC timeout", function (S) { S.sw[S.line].timeout = null; return []; }],
    ["access-class", "Filter connections based on an IP access list", function (S, a) { if (S.line === "vty") { if (/^out$/i.test(a[1] || "")) S.sw.vty.aclOut = null; else S.sw.vty.acl = null; } return []; }]]],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; S.line = null; return []; }],
  ["exit", "Exit from line configuration mode", function (S) { S.mode = "config"; S.line = null; return []; }]
];
/* config sub-modes also take the global commands that move you elsewhere (interface, line), as the real thing does */
IFACE.find(function (c) { return c[0] === "interface"; })[2] = CONFIG.find(function (c) { return c[0] === "interface"; })[2];
IFACE.find(function (c) { return c[0] === "interface"; })[3] = CONFIG.find(function (c) { return c[0] === "interface"; })[3];
[IFACE, LINE].forEach(function (t) { t.find(function (c) { return c[0] === "do"; })[2] = CONFIG.find(function (c) { return c[0] === "do"; })[2]; });
LINE.splice(0, 0, ["line", "Configure a terminal line", CONFIG.find(function (c) { return c[0] === "line"; })[2]]);
IFACE.splice(0, 0, ["line", "Configure a terminal line", CONFIG.find(function (c) { return c[0] === "line"; })[2]]);
/* VLAN configuration: name it */
const VLAN = [
  ["name", "Ascii name of the VLAN", function (S, a) {
    if (!a.length) return ["% Incomplete command."];
    if (S.vl.indexOf(1) >= 0) return ["%Default VLAN 1 may not have its name changed."];
    if (!/^[\x21-\x7e]{1,32}$/.test(a[0])) return ["% Invalid input detected at '^' marker."];
    S.vl.forEach(function (v) { if (S.sw.vlans[v]) S.sw.vlans[v].name = a[0]; }); return [];
  }],
  ["no", "Negate a command or set its defaults", [["name", "Ascii name of the VLAN", function (S) { S.vl.forEach(function (v) { if (v !== 1 && S.sw.vlans[v]) S.sw.vlans[v].name = "VLAN" + String(v).padStart(4, "0"); }); return []; }]]],
  ["vlan", "VLAN commands", CONFIG.find(function (c) { return c[0] === "vlan"; })[2]],
  ["interface", "Select an interface to configure", CONFIG.find(function (c) { return c[0] === "interface"; })[2], CONFIG.find(function (c) { return c[0] === "interface"; })[3]],
  ["do", "To run exec commands in config mode", CONFIG.find(function (c) { return c[0] === "do"; })[2]],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; S.vl = null; return []; }],
  ["exit", "Apply changes, bump revision number, and exit mode", function (S) { S.mode = "config"; S.vl = null; return []; }]
];
IFACE.splice(0, 0, ["vlan", "VLAN commands", CONFIG.find(function (c) { return c[0] === "vlan"; })[2]]);
LINE.splice(0, 0, ["vlan", "VLAN commands", CONFIG.find(function (c) { return c[0] === "vlan"; })[2]]);
const TREE = { user: EXEC_USER, priv: EXEC_PRIV, config: CONFIG, if: IFACE, ifrange: IFACE, line: LINE, vlan: VLAN };
const treeOf = function (S) { return osOf(S.sw).tree; };

/* the password words after a command: "5 $1$..." is a secret's hash as a configuration file has it, "7 ..." a type 7
   password, "0 ..." plain text; otherwise the last word, as typed */
function typed(a) {
  if (a.length > 1 && a[0] === "5" && /^\$1\$/.test(a[1])) return a[1];
  if (a.length > 1 && a[0] === "7") return "$7$" + a[1];
  if (a.length > 1 && a[0] === "0") return a[1];
  return a[a.length - 1];
}
function setPort(S, k, v) { if (["access", "native", "allowed", "nonegotiate", "mode"].indexOf(k) >= 0 && S.ifs.some(function (n) { return !isSvi(n) && S.sw.ports[n].routed; })) return ["% Invalid input detected at '^' marker.", "  (a routed port: \"switchport\" makes it a switch port again first)"]; if (S.ifs.some(isSvi) && ["access", "native", "allowed", "nonegotiate", "mode", "dtrust", "atrust"].indexOf(k) >= 0) return ["% Invalid input detected at '^' marker.", "  (switchport settings are for the switch's ports, not its own interface on a VLAN)"]; S.ifs.forEach(function (n) { if (!isSvi(n)) S.sw.ports[n][k] = Array.isArray(v) ? v.slice() : v; }); if (S.po && ["access", "native", "allowed", "nonegotiate", "mode"].indexOf(k) >= 0) pcOf(S.sw, S.po)[k] = Array.isArray(v) ? v.slice() : v; return []; }
/* port security's settings on each port in the session's list (not on the switch's own interfaces) */
function psSet(S, f) { if (S.ifs.some(isSvi)) return ["% Invalid input detected at '^' marker.", "  (port security is for the switch's ports, not its own interface on a VLAN)"]; S.ifs.forEach(function (n) { f(psOf(S.sw.ports[n]), n); }); return []; }
/* the trunking mode: a dynamic mode and nonegotiate can't go together */
function setMode(S, m) {
  if (/^dynamic/.test(m) && S.ifs.some(function (n) { return !isSvi(n) && S.sw.ports[n].nonegotiate; })) return ["Command rejected: Conflict between 'nonegotiate' and 'dynamic' status."];
  return setPort(S, "mode", m);
}
/* switchport trunk allowed vlan 10,20 | add 30 | remove 20 | except 1 | all | none. A bare list replaces the whole list:
   the classic mistake when adding one VLAN to a trunk is to leave out "add" */
function allowed(S, a) {
  if (!a.length) return ["% Incomplete command."];
  const w = a[0].toLowerCase(), all = []; for (let v = 1; v <= 4094; v++) all.push(v);
  const each = function (f) { const bad = []; S.ifs.forEach(function (n) { if (isSvi(n)) return; const p = S.sw.ports[n], cur = p.allowed === "all" ? all.slice() : p.allowed.slice(), r = f(cur); if (r === null) bad.push(n); else p.allowed = r.length === 4094 ? "all" : r; });
    if (S.po && !bad.length) { const pc = pcOf(S.sw, S.po), cur = pc.allowed === "all" ? all.slice() : pc.allowed.slice(), r = f(cur); pc.allowed = r.length === 4094 ? "all" : r; }   /* typed on a port-channel: its own record too, as setPort does */
    return bad.length ? ["% Invalid input detected at '^' marker."] : []; };
  if (w === "all") return setPort(S, "allowed", "all");
  if (w === "none") return setPort(S, "allowed", []);
  if (/^(add|remove|except)$/.test(w)) {
    const L = vlanList(a.slice(1).join("")); if (!L) return a.length > 1 ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."];
    if (w === "add") return each(function (cur) { return cur.concat(L.filter(function (v) { return cur.indexOf(v) < 0; })).sort(function (x, y) { return x - y; }); });
    if (w === "remove") return each(function (cur) { return cur.filter(function (v) { return L.indexOf(v) < 0; }); });
    return setPort(S, "allowed", all.filter(function (v) { return L.indexOf(v) < 0; }).length === 4094 ? "all" : all.filter(function (v) { return L.indexOf(v) < 0; }));
  }
  const L = vlanList(a.join("")); if (!L) return ["% Invalid input detected at '^' marker."];
  return setPort(S, "allowed", L);
}
function setTransport(S, v) { if (S.line !== "vty") return ["% Invalid input detected at '^' marker.", "  (transport input is for the vty lines: remote logins)"]; S.sw.vty.transport = v; return []; }
function rsa(S, bits) { if (bits < 360 || bits > 4096) return ["% Invalid input detected at '^' marker."]; S.sw.rsa = bits; S.sw.keyGen = (S.sw.keyGen || 0) + 1; return ["% Generating " + bits + " bit RSA keys, keys will be non-exportable...", "[OK] (elapsed time was 2 seconds)", "", "%SSH-5-ENABLED: SSH 2.0 has been enabled"]; }
function save(sw) { sw.startup = snapshot(sw); }
export function saveConfig(sw) { save(sw); }   /* a starting network set up as it was found, saved (Level 5) */
/* banner motd: the first character after "motd" is the delimiter, and the message runs to the next one. On one line it
   ends there (anything after it is ignored); if the line ends first, the message carries on over the lines that follow */
function bannerStart(S, raw) {
  const m = /^\s*\S+\s+\S+\s*([\s\S]*)$/.exec(raw), rest = m ? m[1] : "";
  if (!rest) return ["% Incomplete command."];
  const d = rest[0], body = rest.slice(1), k = body.indexOf(d);
  if (k >= 0) { S.sw.banner = body.slice(0, k); return []; }
  S.pending = { kind: "banner", delim: d, text: [body] };
  return ["Enter TEXT message.  End with the character '" + d + "'."];
}
/* what a configuration looks like as a file: from its first "!" to "end" (no "Building configuration..." heading) */
export function configText(sw, which) {
  if (which === "startup") return sw.startup ? osOf(sw).config(Object.assign({}, sw, sw.startup), true).slice(3).join("\n") + "\n" : null;
  return osOf(sw).config(sw).slice(3).join("\n") + "\n";
}
/* copy running-config tftp: (or startup-config): ask for the server and the file name, as the real thing does.
   "tftp://host/name" on the line fills in both answers' defaults */
function tftpAsk(S, which, raw) {
  if (which === "startup" && !S.sw.startup) return ["%Error opening nvram:/startup-config (No such file or directory)"];
  const u = /tftp:\/\/([^\/\s]*)\/?(\S*)/i.exec(raw || "");
  S.pending = { kind: "tftphost", which: which, host: u ? u[1] : "", file: u && u[2] ? u[2] : S.sw.hostname.toLowerCase() + "-confg" };
  return ["Address or name of remote host [" + S.pending.host + "]? "];
}
function tftpSend(S, p) {
  const text = configText(S.sw, p.which), url = "tftp://" + p.host + "/" + p.file;
  const r = S.tftp ? S.tftp(p.host, p.file, text, { which: p.which, unsaved: changed(S.sw) }) : { err: "Timed out" };
  if (!r || r.err) return (r && r.err === "Timed out" ? ["....."] : []).concat(["%Error opening " + url + " (" + ((r && r.err) || "Timed out") + ")"]);
  const secs = 0.02 + text.length / 48000;
  return ["!!", text.length + " bytes copied in " + secs.toFixed(3) + " secs (" + Math.round(text.length / secs) + " bytes/sec)"];
}
/* copy tftp: running-config (or startup-config): the server, the file, where it goes, then the file is fetched by the
   session's tftpGet callback. Into the running configuration its lines are merged in as commands (anything the file
   doesn't mention stays as it is); into the startup configuration it replaces what's saved, as a switch starting from it
   would have it, and takes effect at the next reload */
function tftpGetAsk(S, into, raw) {
  const u = /tftp:\/\/([^\/\s]*)\/?(\S*)/i.exec(raw || "");
  S.pending = { kind: "gethost", into: into, host: u ? u[1] : "", file: u && u[2] ? u[2] : "" };
  return ["Address or name of remote host [" + S.pending.host + "]? "];
}
function tftpLoad(S, p) {
  const url = "tftp://" + p.host + "/" + p.file, r = S.tftpGet ? S.tftpGet(p.host, p.file) : { err: "Timed out" };
  if (!r || r.err) return ["Accessing " + url + "..."].concat(r && r.err === "Timed out" ? ["....."] : [], ["%Error opening " + url + " (" + ((r && r.err) || "Timed out") + ")"]);
  const n = r.text.length, secs = 0.02 + n / 48000, out = ["Accessing " + url + "...", "Loading " + p.file + " from " + p.host + " (via " + (r.via || S.via1 || "Vlan1") + "): !", "[OK - " + n + " bytes]", "", n + " bytes copied in " + secs.toFixed(3) + " secs (" + Math.round(n / secs) + " bytes/sec)"];
  if (p.into === "startup") { S.sw.startup = bootFrom(S.sw, r.text); return out; }
  applyText(S.sw, r.text, false);
  return out.concat(["%SYS-5-CONFIG_I: Configured from " + url + " by " + (S.via === "console" ? "console" : "vty0")]);
}
/* a configuration file's lines entered as configuration commands. boot: as a switch starting from the file sees it, so an
   interface the file names comes up unless the file shuts it down (on a merge, an interface keeps its state unless the
   file says otherwise, as the real thing does) */
function applyText(sw, text, boot) {
  const S = { sw: sw, mode: "config", history: [], pending: null, via: "console", fresh: false }, L = String(text || "").split("\n");
  for (let i = 0; i < L.length; i++) {
    const raw = L[i].replace(/\r$/, ""), t = raw.trim();
    if (!t || t[0] === "!" || /^(version|building configuration|current configuration)/i.test(t)) continue;
    if (/^end$/i.test(t)) break;
    if (/^banner motd \^C/i.test(t)) {   /* the banner, written with ^C at each end, over as many lines as it has */
      let body = raw.slice(raw.indexOf("^C") + 2);
      while (body.indexOf("^C") < 0 && i < L.length - 1) body += "\n" + L[++i].replace(/\r$/, "");
      sw.banner = body.indexOf("^C") >= 0 ? body.slice(0, body.indexOf("^C")) : body;
      continue;
    }
    if (!/^\s/.test(raw)) { S.mode = "config"; S.ifs = null; S.line = null; }   /* a line at the margin is a global command */
    run(S, t); S.pending = null;
    if (boot && S.mode !== "config" && S.ifs && /^interface\s/i.test(t)) S.ifs.forEach(function (n) { osOf(sw).bootUp(sw, n); });
  }
}
/* what the startup configuration becomes from a file: a factory switch with the file entered, keeping the keys it has saved */
function bootFrom(sw, text) {
  const t = snapshot(osOf(sw).fresh()), keys = sw.startup || { rsa: 0, keyGen: 0 }; if (sw.os) t.os = sw.os;
  t.rsa = keys.rsa || 0; t.keyGen = keys.keyGen || 0; t.links = {};
  applyText(t, text, true);
  return snapshot(t);
}
/* whether the running configuration differs from what is saved (a factory switch has nothing saved) */
export function unsaved(sw) { return changed(sw); }
/* compared key by key in the configuration's own order: a switch saved before a setting existed gets it added at the end of what
   was saved (fix), and that mustn't read as a change */
function changed(sw) { const now = JSON.stringify(snapshot(sw)), keys = osOf(sw).keys, st = sw.startup || snapshot(osOf(sw).fresh()), o = {}; keys.forEach(function (k) { o[k] = st[k]; }); return now !== JSON.stringify(o); }   /* snapshot first: it brings an old save up to date */
function logout(S) { S.mode = "gone"; return ["", S.sw.hostname + " con0 is now available", "", "", "", "Press RETURN to get started."]; }
function pingOut(S, a) {
  if (!a.length || !ip4(a[0])) return a.length ? ["% Unrecognized host or address, or protocol not running."] : ["% Incomplete command."];
  if (!ownAddrs(S.sw).length) return ["Type escape sequence to abort.", "Sending 5, 100-byte ICMP Echos to " + a[0] + ", timeout is 2 seconds:", ".....", "Success rate is 0 percent (0/5)"];
  const ok = S.reach ? S.reach(a[0]) : false;
  return ["Type escape sequence to abort.", "Sending 5, 100-byte ICMP Echos to " + a[0] + ", timeout is 2 seconds:", ok ? "!!!!!" : ".....", ok ? "Success rate is 100 percent (5/5), round-trip min/avg/max = 1/1/2 ms" : "Success rate is 0 percent (0/5)"];
}

/* ------------------------------------------------------------ time and logs (Level 5, work order 1) */
/* NTP servers and syslog hosts, as the real gear takes them: ntp server <address>; logging host <address> (or logging <address>);
   logging trap <level>, informational from the box. What the clock says, and whether a log line gets to its host, the network decides
   (S.live: "ntp", "clock"). A line is logged as configuration mode is left (%SYS-5-CONFIG_I) and by send log; it goes to every log host
   if its severity is at or under the trap level, onto sw.logq, which the network delivers after the command */
const SEV = ["emergencies", "alerts", "critical", "errors", "warnings", "notifications", "informational", "debugging"];
const CFG_MODE = function (m) { return !!m && !/^(user|priv|login|gone)$/.test(m); };
const sevOf = function (w) { w = String(w || "").toLowerCase(); if (/^\d$/.test(w)) return +w <= 7 ? +w : -1; if (w.length < 2) return -1; return SEV.findIndex(function (s) { return s.indexOf(w) === 0; }); };
const trapOf = function (sw) { return sw.logTrap == null ? 6 : sw.logTrap; };
function ntpOf(S) { return (S.live && S.live("ntp")) || { synced: false, servers: [], why: "none" }; }
const two = function (v) { return (v < 10 ? "0" : "") + v; };
const MON = { Nov: "Nov" };
/* the device's time: the network's when it keeps time from a server, otherwise its own count since it booted (no clock of its own: it
   starts at midnight, 1 March 1993, as the real gear does, marked with a * as not authoritative) */
function timeOf(S) {
  const k = (S.live && S.live("clock")) || { day: "Nov 22", hms: "10:42:07", s: 38527 }, n = ntpOf(S), ms = "." + String(100 + (k.s * 37) % 900).slice(0, 3);
  if (n.synced) return { star: "", day: k.day, hms: k.hms + ms, dow: "Sun", year: "2026" };
  const up = Math.max(0, k.s - 38400 + 2520); return { star: "*", day: "Mar  1", hms: two(Math.floor(up / 3600) % 24) + ":" + two(Math.floor(up / 60) % 60) + ":" + two(up % 60) + ms, dow: "Mon", year: "1993" };
}
function clockText(S) { const t = timeOf(S); return t.star + t.hms + " UTC " + t.dow + " " + t.day.replace(/\s+/, " ") + " " + t.year; }
export function devLog(S, sev, mnem, text) {
  const sw = S.sw; if (!sw) return; const t = timeOf(S);
  sw.logSeq = (sw.logSeq || 0) + 1; const line = sw.logSeq + ": " + t.star + t.day + " " + t.hms + ": %" + mnem + ": " + text;
  const B = sw.logbuf || (sw.logbuf = []); B.push(line); if (B.length > 60) B.splice(0, B.length - 60);
  if (sev > trapOf(sw)) return;
  (sw.logHosts || []).forEach(function (h) { (sw.logq || (sw.logq = [])).push({ host: h, line: line }); sw.logSent = sw.logSent || {}; sw.logSent[h] = (sw.logSent[h] || 0) + 1; });
}
function ntpServer(S, a, on) {
  if (!a.length) return ["% Incomplete command."]; if (!ip4(a[0])) return ["% Invalid input detected at '^' marker."];
  const L = (S.sw.ntp || []).filter(function (x) { return x !== a[0]; }); if (on) L.push(a[0]); S.sw.ntp = L; return [];
}
function loggingCmd(S, a, on) {
  if (!a.length) return on ? ["% Incomplete command."] : [];
  const w = a[0].toLowerCase();
  if (w === "trap" || "trap".indexOf(w) === 0 && w.length >= 2) {
    if (!on) { S.sw.logTrap = null; return []; }
    if (!a[1]) return ["% Incomplete command."]; const k = sevOf(a[1]); if (k < 0) return ["% Invalid input detected at '^' marker."]; S.sw.logTrap = k === 6 ? null : k; return [];
  }
  const host = (w === "host" || ("host".indexOf(w) === 0 && w.length >= 2)) ? a[1] : a[0];
  if (!host) return ["% Incomplete command."]; if (!ip4(host)) return ["% Invalid input detected at '^' marker."];
  const L = (S.sw.logHosts || []).filter(function (x) { return x !== host; }); if (on) L.push(host); S.sw.logHosts = L; return [];
}
function sendLog(S, raw) {
  const m = /^\s*\S+\s+\S+\s*(.*)$/.exec(raw) || ["", ""], rest = m[1].trim(); if (!rest) return ["% Incomplete command."];
  const sv = /^(\d)\s+(.+)$/.exec(rest), sev = sv && +sv[1] <= 7 ? +sv[1] : 7, text = sv && +sv[1] <= 7 ? sv[2] : rest;
  devLog(S, sev, "SYS-" + sev + "-USERLOG_" + ["EMERG", "ALERT", "CRIT", "ERR", "WARNING", "NOTICE", "INFO", "DEBUG"][sev], "Message from " + (S.via === "console" ? "tty0" : "tty2") + "(user id: ): " + text.replace(/^"|"$/g, ""));
  return [];
}
function ntpStatus(S) {
  const n = ntpOf(S), t = timeOf(S);
  if (!(S.sw.ntp || []).length) return ["%NTP is not enabled."];
  return n.synced ? ["Clock is synchronized, stratum " + n.stratum + ", reference is " + n.ref, "nominal freq is 250.0000 Hz, actual freq is 250.0000 Hz, precision is 2**18", "ntp uptime is 152300 (1/100 of seconds), resolution is 4000", "reference time is E8F1A3C2.4D2F1B10 (" + t.hms + " UTC " + t.dow + " " + t.day.replace(/\s+/, " ") + " " + t.year + ")", "clock offset is 0.5132 msec, root delay is 1.03 msec", "root dispersion is 3.21 msec, peer dispersion is 1.15 msec", "loopfilter state is 'CTRL' (Normal Controlled Loop), drift is 0.000000000 s/s", "system poll interval is 64, last update was 35 sec ago."]
    : ["Clock is unsynchronized, stratum 16, no reference clock", "nominal freq is 250.0000 Hz, actual freq is 250.0000 Hz, precision is 2**18", "ntp uptime is 152300 (1/100 of seconds), resolution is 4000", "reference time is 00000000.00000000 (00:00:00.000 UTC Mon Jan 1 1900)", "clock offset is 0.0000 msec, root delay is 0.00 msec", "root dispersion is 0.00 msec, peer dispersion is 0.00 msec", "loopfilter state is 'NSET' (Never set), drift is 0.000000000 s/s", "system poll interval is 64, never updated."];
}
function ntpAssoc(S) {
  const list = S.sw.ntp || []; if (!list.length) return ["%NTP is not enabled."];
  const n = ntpOf(S), pad = function (x, w) { return (String(x) + " ".repeat(w)).slice(0, w); }, by = {}; (n.servers || []).forEach(function (t) { by[t.ip] = t; });
  const L = ["  address         ref clock       st   when   poll reach  delay  offset   disp"];
  list.forEach(function (ip) { const t = by[ip] || {}, ok = n.synced && n.ref === ip; L.push((ok ? "*~" : "~ ") + pad(ip, 16) + pad(ok ? "91.189.91.157" : ".INIT.", 16) + (ok ? " 2" : "16") + "     " + (ok ? "35" : " -") + "     64   " + (ok ? "377" : "  0") + "  " + (ok ? "1.031   0.513  1.147" : "0.000   0.000 15937.")); });
  return L.concat([" * sys.peer, # selected, + candidate, - outlyer, x falseticker, ~ configured"]);
}
function loggingShow(S) {
  const sw = S.sw, B = sw.logbuf || [], hosts = sw.logHosts || [], sent = sw.logSent || {}, total = Object.keys(sent).reduce(function (a, h) { return a + sent[h]; }, 0);
  const L = ["Syslog logging: enabled (0 messages dropped, 0 messages rate-limited, 0 flushes, 0 overruns, xml disabled, filtering disabled)", "", "No Active Message Discriminator.", "",
    "    Console logging: level debugging, " + B.length + " messages logged, xml disabled,", "                     filtering disabled", "    Monitor logging: level debugging, 0 messages logged, xml disabled,", "                     filtering disabled",
    "    Buffer logging:  level debugging, " + B.length + " messages logged, xml disabled,", "                    filtering disabled", "    Exception Logging: size (4096 bytes)", "    Count and timestamp logging messages: disabled", "    Persistent logging: disabled", "", "No active filter modules.", "",
    "    Trap logging: level " + SEV[trapOf(sw)] + ", " + total + " message lines logged"];
  hosts.forEach(function (h) { L.push("        Logging to " + h + "  (udp port 514, audit disabled,", "              link up),", "              " + (sent[h] || 0) + " message lines logged,", "              0 message lines rate-limited,", "              0 message lines dropped-by-MD,", "              xml disabled, sequence number disabled", "              filtering disabled"); });
  if (hosts.length) L.push("        Logging Source-Interface:       VRF Name:");
  return L.concat(["", "Log Buffer (8192 bytes):", ""], B);
}
/* ------------------------------------------------------------ SNMP and SPAN (Level 5, work order 2)
   The agent: on as soon as anything of snmp-server is set. Communities answer SNMPv1 and v2c (read-only or read-write); SNMPv3 answers a
   user in a group, at the group's security level or above (noauth, auth, priv). A v3 user's passwords are kept only as keys, and the user
   never shows in the running configuration (as on the real gear: show snmp user). Notifications go to each host as traps or informs.
   A SPAN session copies a port's traffic (both ways, or received or sent only) to a destination port. */
const padS = function (s, n) { s = String(s); return s.length >= n ? s + " " : s + " ".repeat(n - s.length); };   /* a column, never cut short */
const kw = function (w, word, min) { w = String(w || "").toLowerCase(); return w.length >= (min || 1) && word.indexOf(w) === 0; };
export function snmpKey(pw, alg) { let h = 2166136261; const t = String(alg).toUpperCase() + ":" + pw; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return ("0000000" + h.toString(16)).slice(-8); }
function snmpOf(sw) { return sw.snmp || (sw.snmp = { comms: [], groups: {}, hosts: [], traps: null, loc: null, contact: null }); }
export const LEVELS3 = ["noauth", "auth", "priv"];
function snmpCmd(S, a, on) {
  const sw = S.sw, w = (a[0] || "").toLowerCase(), r = a.slice(1);
  if (!a.length) { if (on) return ["% Incomplete command."]; delete sw.snmp; delete sw.snmpUsers; return []; }
  const bad = ["% Invalid input detected at '^' marker."], inc = ["% Incomplete command."];
  if (kw(w, "community", 2)) {
    if (!r.length) return on ? inc : [];
    const o = snmpOf(sw), name = r[0]; o.comms = o.comms.filter(function (c) { return c.name !== name; });
    if (on) { let rw = false, acl = null; for (let i = 1; i < r.length; i++) { const x = r[i].toLowerCase(); if (x === "view") i++; else if (x === "rw") rw = true; else if (x === "ro") rw = false; else acl = r[i]; } o.comms.push({ name: name, rw: rw, acl: acl }); }
    return [];
  }
  if (kw(w, "group", 1)) {
    if (!r.length) return on ? inc : [];
    const o = snmpOf(sw), name = r[0], ver = (r[1] || "").toLowerCase();
    if (!on) { delete o.groups[name]; return []; }
    if (!ver) return inc; if (!/^(v1|v2c|v3)$/.test(ver)) return bad;
    let lv = null, i = 2; if (ver === "v3") { lv = (r[2] || "").toLowerCase(); if (!lv) return inc; if (LEVELS3.indexOf(lv) < 0) return bad; i = 3; }
    const G = { ver: ver, level: lv, read: null, write: null, acl: null };
    for (; i < r.length; i++) { const x = r[i].toLowerCase(); if (x === "read" || x === "write" || x === "notify") { if (!r[i + 1]) return inc; if (x !== "notify") G[x] = r[++i]; else i++; } else if (x === "access") { if (!r[i + 1]) return inc; G.acl = r[++i]; } else return bad; }
    o.groups[name] = G; return [];
  }
  if (kw(w, "user", 1)) {
    const U = sw.snmpUsers || (sw.snmpUsers = {}), name = r[0];
    if (!name) return on ? inc : [];
    if (!on) { delete U[name]; return []; }
    const grp = r[1], ver = (r[2] || "").toLowerCase(); if (!grp || !ver) return inc; if (!/^(v1|v2c|v3)$/.test(ver)) return bad;
    const u = { group: grp, ver: ver, auth: null, priv: null, acl: null };
    for (let i = 3; i < r.length; i++) {
      const x = r[i].toLowerCase();
      if (x === "auth" && ver === "v3") { const al = (r[i + 1] || "").toLowerCase(), pw = r[i + 2]; if (!al || !pw) return inc; if (al !== "md5" && al !== "sha") return bad; u.auth = { alg: al.toUpperCase(), key: snmpKey(pw, al) }; i += 2; }
      else if (x === "priv" && ver === "v3") {
        if (!u.auth) return bad; const al = (r[i + 1] || "").toLowerCase(); let bits = "", pw = r[i + 2]; if (!al) return inc;
        if (al === "aes") { bits = r[i + 2]; pw = r[i + 3]; if (!/^(128|192|256)$/.test(bits || "")) return bits ? bad : inc; }
        else if (al !== "des" && al !== "3des") return bad;
        if (!pw) return inc; const nm = al === "aes" ? "AES" + bits : al === "des" ? "DES" : "3DES"; u.priv = { alg: nm, key: snmpKey(pw, nm) }; i += al === "aes" ? 3 : 2;
      }
      else if (x === "access") { if (!r[i + 1]) return inc; u.acl = r[++i]; }
      else return bad;
    }
    U[name] = u; return [];
  }
  if (kw(w, "host", 1)) {
    const o = snmpOf(sw), ip = r[0]; if (!ip) return on ? inc : []; if (!ip4(ip)) return bad;
    o.hosts = o.hosts.filter(function (h) { return h.ip !== ip; }); if (!on) return [];
    let kind = "traps", ver = "1", lv = null, i = 1;
    if (r[i] && /^(traps|informs)$/i.test(r[i])) kind = r[i++].toLowerCase();
    if (r[i] && kw(r[i], "version", 1)) { i++; ver = (r[i++] || "").toLowerCase(); if (!ver) return inc; if (!/^(1|2c|3)$/.test(ver)) return bad; if (ver === "3") { lv = (r[i++] || "").toLowerCase(); if (!lv) return inc; if (LEVELS3.indexOf(lv) < 0) return bad; } }
    const name = r[i++]; if (!name) return inc;
    if (kind === "informs" && ver === "1") return ["%Informs are only supported for SNMPv2c and SNMPv3"];
    o.hosts.push({ ip: ip, kind: kind, ver: ver, level: lv, name: name }); return [];
  }
  if (kw(w, "enable", 1)) {
    if (!kw(r[0], "traps", 1)) return r.length ? bad : inc;
    const o = snmpOf(sw), types = r.slice(1).map(function (x) { return x.toLowerCase(); });
    if (!on) { o.traps = types.length && o.traps ? o.traps.filter(function (t) { return types.indexOf(t) < 0; }) : null; if (o.traps && !o.traps.length) o.traps = null; return []; }
    o.traps = !types.length ? ["all"] : (o.traps && o.traps[0] !== "all" ? o.traps : []).concat(types.filter(function (t) { return !o.traps || o.traps.indexOf(t) < 0; }));
    return [];
  }
  if (kw(w, "location", 1) || kw(w, "contact", 2)) { const o = snmpOf(sw), k = w[0] === "l" ? "loc" : "contact"; if (!on) { o[k] = null; return []; } if (!r.length) return inc; o[k] = r.join(" "); return []; }
  return bad;
}
/* a change to the configuration sends a notification to every host, if config notifications are on (snmp-server enable traps, all or
   config): onto sw.trapq, which the network delivers after the command, as it does the log */
function trapConfig(S) { const o = S.sw && S.sw.snmp; if (!o || !o.traps || (o.traps[0] !== "all" && o.traps.indexOf("config") < 0)) return; o.hosts.forEach(function (h) { (S.sw.trapq || (S.sw.trapq = [])).push(Object.assign({}, h)); }); }
export function snmpEngineId(sw) { return "800000090300" + String(sw.mac || "").replace(/[^0-9a-fA-F]/g, "").toUpperCase().padEnd(12, "0").slice(0, 12); }
function snmpShow(S, a) {
  const sw = S.sw, o = sw.snmp, U = sw.snmpUsers || {}, w = (a[0] || "").toLowerCase();
  if (!o && !Object.keys(U).length) return ["%SNMP agent not enabled"];
  const O = o || { comms: [], groups: {}, hosts: [], traps: null };
  if (!w) return ["Chassis: " + (sw.serial || "FOC2134X0QZ"), "Contact: " + (O.contact || ""), "Location: " + (O.loc || ""), "0 SNMP packets input", "    0 Bad SNMP version errors", "    0 Unknown community name", "    0 Illegal operation for community name supplied", "    0 Encoding errors", "    0 Number of requested variables", "    0 Number of altered variables", "    0 Get-request PDUs", "    0 Get-next PDUs", "    0 Set-request PDUs", "    0 Input queue packet drops (Maximum queue size 1000)", "0 SNMP packets output", "", "SNMP logging: " + (O.hosts.length ? "enabled" : "disabled")].concat(O.hosts.map(function (h) { return "    Logging to " + h.ip + ".162, 0/10, 0 sent, 0 dropped."; }));
  if (kw(w, "community", 1)) return O.comms.reduce(function (L, c) { return L.concat(["Community name: " + c.name, "Community Index: " + c.name, "Community SecurityName: " + c.name, "storage-type: nonvolatile\t active" + (c.acl ? "\taccess-list: " + c.acl : ""), ""]); }, []);
  if (kw(w, "engineid", 1)) return ["Local SNMP engineID: " + snmpEngineId(sw), "Remote Engine ID          IP-addr    Port"];
  if (kw(w, "group", 1)) {
    const L = [];
    O.comms.forEach(function (c) { ["v1", "v2c"].forEach(function (v) { L.push("groupname: " + padS(c.name, 32) + "security model:" + v, "contextname: <no context specified>    storage-type: permanent", "readview : v1default" + padS("", 21) + "writeview: " + (c.rw ? "v1default" : "<no writeview specified>"), "notifyview: <no notifyview specified>", "row status: active" + (c.acl ? "        access-list: " + c.acl : ""), ""); }); });
    Object.keys(O.groups).forEach(function (g) { const G = O.groups[g]; L.push("groupname: " + padS(g, 32) + "security model:" + G.ver + (G.level ? " " + G.level : ""), "contextname: <no context specified>    storage-type: nonvolatile", "readview : " + padS(G.read || "v1default", 33) + "writeview: " + (G.write || "<no writeview specified>"), "notifyview: <no notifyview specified>", "row status: active" + (G.acl ? "        access-list: " + G.acl : ""), ""); });
    return L;
  }
  if (kw(w, "host", 1)) return O.hosts.reduce(function (L, h) { return L.concat(["Notification host: " + h.ip + "\tudp-port: 162\ttype: " + (h.kind === "informs" ? "inform" : "trap"), "user: " + h.name + "\tsecurity model: " + (h.ver === "3" ? "v3 " + h.level : h.ver === "2c" ? "v2c" : "v1"), ""]); }, []);
  if (kw(w, "user", 1)) return Object.keys(U).reduce(function (L, n) { const u = U[n]; return L.concat(["User name: " + n, "Engine ID: " + snmpEngineId(sw), "storage-type: nonvolatile\t active", "Authentication Protocol: " + (u.auth ? u.auth.alg : "None"), "Privacy Protocol: " + (u.priv ? u.priv.alg : "None"), "Group-name: " + u.group, ""]); }, []);
  return ["% Invalid input detected at '^' marker."];
}
function spanOf(sw) { return sw.span || (sw.span = {}); }
/* an interface list after "interface": "gi0/1", "gi0/1 - 3", "gi0/1 , gi0/4" (the direction words may follow) */
function ifList(tokens) {
  const out = []; let i = 0;
  while (i < tokens.length) {
    if (tokens[i] === ",") { i++; continue; }
    if (/^(both|rx|tx)$/i.test(tokens[i])) break;
    const f = ifName(tokens, i); if (!f || f.err || f.vlan) return null; i += f.used;
    if (tokens[i] === "-" && /^\d+$/.test(tokens[i + 1] || "")) { const base = f.name.replace(/\d+$/, ""), a0 = +f.name.match(/(\d+)$/)[1], b0 = +tokens[i + 1]; if (b0 < a0) return null; for (let k = a0; k <= b0; k++) { if (PORT_NAMES.indexOf(base + k) < 0) return null; out.push(base + k); } i += 2; }
    else out.push(f.name);
  }
  return { list: out, rest: tokens.slice(i) };
}
function spanCmd(S, a, on) {
  const sw = S.sw, n = a[0], bad = ["% Invalid input detected at '^' marker."], inc = ["% Incomplete command."];
  if (!n) return inc; if (!/^\d+$/.test(n) || +n < 1 || +n > 66) return bad;
  const sp = spanOf(sw), k = String(+n), w = (a[1] || "").toLowerCase();
  if (!on && !w) { delete sp[k]; if (!Object.keys(sp).length) delete sw.span; return []; }
  const M = sp[k] || { src: [], vlans: [], dst: [] };
  if (kw(w, "source", 1)) {
    const t = (a[2] || "").toLowerCase();
    if (kw(t, "interface", 1)) {
      const L = ifList(a.slice(3)); if (!L) return bad; if (!L.list.length) return inc;
      const dir = (L.rest[0] || "both").toLowerCase(); if (!/^(both|rx|tx)$/.test(dir)) return bad;
      if (L.list.some(function (x) { return M.dst.indexOf(x) >= 0; })) return ["% Interface(s) " + L.list.map(short).join(",") + " already configured as monitor destinations"];
      M.src = M.src.filter(function (x) { return L.list.indexOf(x.ifc) < 0; }); if (on) L.list.forEach(function (x) { M.src.push({ ifc: x, dir: dir }); });
    } else if (kw(t, "vlan", 1)) {
      const V = vlanList(a.slice(3).filter(function (x) { return !/^(both|rx|tx)$/i.test(x); }).join("")); if (!V) return a[3] ? bad : inc;
      if (M.src.length && on) return ["% Cannot add VLAN sources to a session with interface sources"];
      M.vlans = on ? vlanList(M.vlans.concat(V).join(",")) : M.vlans.filter(function (v) { return V.indexOf(v) < 0; });
    } else return t ? bad : inc;
  } else if (kw(w, "destination", 1)) {
    if (!kw(a[2], "interface", 1)) return a[2] ? bad : inc;
    const L = ifList(a.slice(3)); if (!L) return bad; if (!L.list.length) return inc;
    if (L.list.some(function (x) { return M.src.some(function (s) { return s.ifc === x; }); })) return ["% Interface(s) " + L.list.map(short).join(",") + " already configured as monitor sources"];
    M.dst = on ? M.dst.filter(function (x) { return L.list.indexOf(x) < 0; }).concat(L.list) : M.dst.filter(function (x) { return L.list.indexOf(x) < 0; });
  } else return w ? bad : inc;
  if (!M.src.length && !M.vlans.length && !M.dst.length) delete sp[k]; else sp[k] = M;
  if (!Object.keys(sp).length) delete sw.span;
  return [];
}
/* the session copying to a port, if it is one (a destination port carries nothing else) */
export function spanDest(sw, n) { const sp = sw.span || {}; for (const k in sp) if (sp[k].dst.indexOf(n) >= 0) return Object.assign({ id: +k }, sp[k]); return null; }
function spanShow(S, a) {
  const sp = S.sw.span || {}, want = (a[0] || "all").toLowerCase(), ids = Object.keys(sp).filter(function (k) { return want === "all" || want === k; });
  if (!ids.length) return want === "all" ? [] : ["% No SPAN session " + want + " configured"];
  return ids.reduce(function (L, k) {
    const M = sp[k], by = function (d) { return M.src.filter(function (s) { return s.dir === d; }).map(function (s) { return short(s.ifc); }).join(","); };
    L.push("Session " + k, "---------", "Type                   : Local Session");
    if (M.src.length) { L.push("Source Ports           :"); [["both", "Both"], ["rx", "RX Only"], ["tx", "TX Only"]].forEach(function (q) { const t = by(q[0]); if (t) L.push("    " + padS(q[1], 19) + ": " + t); }); }
    if (M.vlans.length) L.push("Source VLANs           :", "    Both               : " + M.vlans.join(","));
    L.push("Destination Ports      : " + (M.dst.map(short).join(",") || "None"));
    if (M.dst.length) L.push("    Encapsulation      : Native", "          Ingress      : Disabled");
    return L.concat([""]);
  }, []);
}
function svcLines(sw, L) {
  const t = sw.logTrap, h = sw.logHosts || [], n = sw.ntp || [];
  if (t != null) L.push("logging trap " + SEV[t]);
  h.forEach(function (x) { L.push("logging host " + x); });
  if (t != null || h.length) L.push("!");
  n.forEach(function (x) { L.push("ntp server " + x); }); if (n.length) L.push("!");
  const o = sw.snmp;
  if (o) {
    Object.keys(o.groups).forEach(function (g) { const G = o.groups[g]; L.push("snmp-server group " + g + " " + G.ver + (G.level ? " " + G.level : "") + (G.read ? " read " + G.read : "") + (G.write ? " write " + G.write : "") + (G.acl ? " access " + G.acl : "")); });
    o.comms.forEach(function (c) { L.push("snmp-server community " + c.name + " " + (c.rw ? "RW" : "RO") + (c.acl ? " " + c.acl : "")); });
    if (o.loc) L.push("snmp-server location " + o.loc); if (o.contact) L.push("snmp-server contact " + o.contact);
    if (o.traps) L.push("snmp-server enable traps" + (o.traps[0] === "all" ? "" : " " + o.traps.join(" ")));
    o.hosts.forEach(function (h) { L.push("snmp-server host " + h.ip + (h.kind === "informs" ? " informs" : "") + " version " + h.ver + (h.level ? " " + h.level : "") + " " + h.name); });
    L.push("!");
  }
  const sp = sw.span || {};
  Object.keys(sp).forEach(function (k) { const M = sp[k]; M.src.forEach(function (x) { L.push("monitor session " + k + " source interface " + short(x.ifc) + (x.dir === "both" ? "" : " " + x.dir)); }); if (M.vlans.length) L.push("monitor session " + k + " source vlan " + M.vlans.join(",")); M.dst.forEach(function (x) { L.push("monitor session " + k + " destination interface " + short(x)); }); });
  if (Object.keys(sp).length) L.push("!");
}
export { svcLines };

/* the switch's own addresses: each of its interfaces on a VLAN with an address, up (VLAN 1 as it always was) */
export function ownAddrs(sw) {
  fix(sw); const out = [];
  if (sw.vlan1.ip && !sw.vlan1.shutdown) out.push({ vlan: 1, ip: sw.vlan1.ip, mask: sw.vlan1.mask });
  Object.keys(sw.svis).forEach(function (v) { const s = sw.svis[v]; if (s.ip && status(sw, "Vlan" + v)[1] === "up") out.push({ vlan: +v, ip: s.ip, mask: s.mask }); });
  return out;
}
/* ------------------------------------------------------------ the show outputs */
/* a password as a configuration shows it: a secret as its hash; a password plain, or type 7 with service password-encryption.
   Copied in from a file, a hash stays the hash it was */
function pwText(sw, p, kind) { if (/^\$1\$/.test(p)) return "5 " + p; if (/^\$7\$/.test(p)) return "7 " + p.slice(3); return kind === "secret" ? "5 $1$Rk3T$" + hashish(p) : sw.encrypt ? "7 " + hashish(p).slice(0, 14).toUpperCase() : p; }
function runningConfig(sw, startup) {
  const L = ["Building configuration...", "", "Current configuration : " + (1800 + JSON.stringify(sw.ports).length % 900) + " bytes", "!", "version 4.2", sw.encrypt ? "service password-encryption" : "no service password-encryption", "!", "hostname " + sw.hostname, "!"];
  const pw = function (p, kind) { return pwText(sw, p, kind); };
  if (sw.enableSecret) L.push("enable secret " + pw(sw.enableSecret, "secret"));
  if (sw.enablePassword) L.push("enable password " + pw(sw.enablePassword));
  Object.keys(sw.users).forEach(function (u) { L.push("username " + u + " secret " + pw(sw.users[u], "secret")); });
  if (sw.enableSecret || sw.enablePassword || Object.keys(sw.users).length) L.push("!");
  if (sw.jumbo) L.push("system mtu jumbo " + sw.jumbo, "!");
  if (sw.domain) L.push("ip domain-name " + sw.domain, "!");
  if (sw.routing) L.push("ip routing", "!");
  if (sw.stp) { if (sw.stp.mode === "pvst") L.push("spanning-tree mode pvst"); Object.keys(sw.stp.prio || {}).map(Number).sort(function (a, b) { return a - b; }).forEach(function (v) { L.push("spanning-tree vlan " + v + " priority " + sw.stp.prio[v]); }); if (sw.stp.mode === "pvst" || Object.keys(sw.stp.prio || {}).length) L.push("!"); }
  if (sw.snoop && sw.snoop.vlans.length) L.push("ip dhcp snooping vlan " + vlanText(sw.snoop.vlans));
  if (sw.snoop && sw.snoop.on) L.push("ip dhcp snooping");
  if (sw.dai && sw.dai.vlans.length) L.push("ip arp inspection vlan " + vlanText(sw.dai.vlans));
  if ((sw.snoop && (sw.snoop.on || sw.snoop.vlans.length)) || (sw.dai && sw.dai.vlans.length)) L.push("!");
  Object.keys(sw.vlans || {}).map(Number).sort(function (a, b) { return a - b; }).forEach(function (v) { if (v === 1) return; L.push("vlan " + v); if (sw.vlans[v].name !== "VLAN" + String(v).padStart(4, "0")) L.push(" name " + sw.vlans[v].name); L.push("!"); });
  Object.keys(sw.pcs || {}).map(Number).sort(function (a, b) { return a - b; }).forEach(function (g) { const q = Object.assign({}, PORT_VLAN, sw.pcs[g]); L.push("interface Port-channel" + g);
    if (q.access !== 1) L.push(" switchport access vlan " + q.access); if (q.native !== 1) L.push(" switchport trunk native vlan " + q.native); if (q.allowed !== "all") L.push(" switchport trunk allowed vlan " + vlanText(q.allowed));
    if (q.mode !== "dynamic auto") L.push(" switchport mode " + q.mode); if (q.nonegotiate) L.push(" switchport nonegotiate"); if (q.shutdown) L.push(" shutdown"); L.push("!"); });
  PORT_NAMES.forEach(function (n) { const raw = sw.ports[n], p = Object.assign({}, PORT_VLAN, raw, raw.routed ? Object.assign({}, PORT_VLAN, { ps: null, atrust: false, dtrust: false }) : {}); L.push("interface " + n); if (p.desc) L.push(" description " + p.desc);
    if (raw.routed) { L.push(" no switchport", raw.ip ? " ip address " + raw.ip + " " + raw.mask : " no ip address"); (raw.helpers || []).forEach(function (h) { L.push(" ip helper-address " + h); }); if (raw.mtu) L.push(" ip mtu " + raw.mtu); if (raw.ospfCost) L.push(" ip ospf cost " + raw.ospfCost); if (raw.ospfPri != null) L.push(" ip ospf priority " + raw.ospfPri); standbyLines(raw, L); }
    if (p.access !== 1) L.push(" switchport access vlan " + p.access);
    if (p.native !== 1) L.push(" switchport trunk native vlan " + p.native);
    if (p.allowed !== "all") L.push(" switchport trunk allowed vlan " + vlanText(p.allowed));
    if (p.mode !== "dynamic auto") L.push(" switchport mode " + p.mode);
    if (p.nonegotiate) L.push(" switchport nonegotiate");
    if (p.ps) { const P = p.ps; if (P.max !== 1) L.push(" switchport port-security maximum " + P.max); if (P.viol !== "shutdown") L.push(" switchport port-security violation " + P.viol); if (P.sticky) L.push(" switchport port-security mac-address sticky"); P.macs.forEach(function (m) { L.push(" switchport port-security mac-address " + (m.sticky ? "sticky " : "") + m.mac); }); if (P.on) L.push(" switchport port-security"); }
    if (p.atrust) L.push(" ip arp inspection trust"); if (p.dtrust) L.push(" ip dhcp snooping trust");
    if (raw.chan) L.push(" channel-group " + raw.chan.group + " mode " + raw.chan.mode);
    if (raw.stp) { if (raw.stp.portfast) L.push(" spanning-tree portfast"); if (raw.stp.bpduguard) L.push(" spanning-tree bpduguard enable"); if (raw.stp.cost) L.push(" spanning-tree cost " + raw.stp.cost); }
    if (p.speed !== "auto") L.push(" speed " + p.speed); if (p.duplex !== "auto") L.push(" duplex " + p.duplex); if (p.mdix === false) L.push(" no mdix auto"); if (p.shutdown) L.push(" shutdown"); L.push("!"); });
  L.push("interface Vlan1"); if (sw.vlan1.desc) L.push(" description " + sw.vlan1.desc); L.push(sw.vlan1.ip ? " ip address " + sw.vlan1.ip + " " + sw.vlan1.mask : " no ip address"); if (sw.vlan1.shutdown) L.push(" shutdown"); L.push("!");
  Object.keys(sw.svis || {}).map(Number).sort(function (a, b) { return a - b; }).forEach(function (v) { const s = sw.svis[v]; L.push("interface Vlan" + v); if (s.desc) L.push(" description " + s.desc); L.push(s.ip ? " ip address " + s.ip + " " + s.mask : " no ip address"); (s.helpers || []).forEach(function (h) { L.push(" ip helper-address " + h); }); if (s.mtu) L.push(" ip mtu " + s.mtu); if (s.ospfCost) L.push(" ip ospf cost " + s.ospfCost); if (s.ospfPri != null) L.push(" ip ospf priority " + s.ospfPri); standbyLines(s, L); if (s.shutdown) L.push(" shutdown"); L.push("!"); });
  if (sw.ospf) { const O = sw.ospf; L.push("router ospf " + O.pid); if (O.rid) L.push(" router-id " + O.rid); if (O.refBw && O.refBw !== 100) L.push(" auto-cost reference-bandwidth " + O.refBw);
    if (O.passiveDefault) { L.push(" passive-interface default"); (O.active || []).forEach(function (n) { L.push(" no passive-interface " + n); }); } else O.passive.forEach(function (n) { L.push(" passive-interface " + n); });
    O.nets.forEach(function (x) { L.push(" network " + x.net + " " + x.wild + " area " + x.area); }); if (O.originate) L.push(" default-information originate"); L.push("!"); }
  (sw.routes || []).forEach(function (r) { L.push("ip route " + r.net + " " + r.mask + " " + (r.nh || r.iface) + (r.ad && r.ad !== 1 ? " " + r.ad : "")); });
  if ((sw.routes || []).length) L.push("!");
  if (sw.gateway) L.push("ip default-gateway " + sw.gateway, "!");
  if (sw.banner != null) L.push("banner motd ^C" + sw.banner + "^C", "!");   /* shown with ^C as its delimiter, whatever was typed */
  svcLines(sw, L);
  L.push("line con 0"); if (sw.con.timeout) L.push(" exec-timeout " + sw.con.timeout[0] + " " + sw.con.timeout[1]); if (sw.con.password) L.push(" password " + pw(sw.con.password)); if (sw.con.login) L.push(sw.con.login === "local" ? " login local" : " login");
  L.push("line vty 0 15"); if (sw.vty.acl) L.push(" access-class " + sw.vty.acl + " in"); if (sw.vty.timeout) L.push(" exec-timeout " + sw.vty.timeout[0] + " " + sw.vty.timeout[1]); if (sw.vty.password) L.push(" password " + pw(sw.vty.password)); if (sw.vty.login) L.push(sw.vty.login === "local" ? " login local" : " login"); L.push(" transport input " + sw.vty.transport);
  L.push("!", "end");
  return L;
}
function standbyLines(r, L) { Object.keys(r.standby || {}).map(Number).sort(function (a, b) { return a - b; }).forEach(function (g) { const G = r.standby[g]; if (G.ip) L.push(" standby " + g + " ip " + G.ip); if (G.pri != null) L.push(" standby " + g + " priority " + G.pri); if (G.preempt) L.push(" standby " + g + " preempt"); }); }
function hashish(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return (h.toString(36) + "Q8zW2kP0").slice(0, 22).replace(/^./, "a"); }
/* show ip interface <name>: a routed port's or a VLAN interface's IP settings; a layer 2 port does no IP of its own */
function ipIfDetail(sw, n) {
  const st = status(sw, n), L = [n + " is " + st[0] + ", line protocol is " + st[1]];
  const r = isSvi(n) ? sviOf(sw, n) : sw.ports[n];
  if (!isSvi(n) && !r.routed) { L.push("  Internet protocol processing disabled"); return L; }
  const mb = function (m) { return String(m).split(".").reduce(function (a, o) { return a + (+o).toString(2).replace(/0/g, "").length; }, 0); };
  L.push(r.ip ? "  Internet address is " + r.ip + "/" + mb(r.mask) : "  Internet address is not set", "  Broadcast address is 255.255.255.255", "  MTU is " + (r.mtu || 1500) + " bytes",
    "  Helper address is " + (r.helpers && r.helpers.length ? r.helpers.join(", ") : "not set"), "  Outgoing access list is not set", "  Inbound  access list is not set", "  Proxy ARP is enabled");
  return L;
}
function ipBrief(sw) {
  const pad = function (s, n) { return (s + " ".repeat(n)).slice(0, n); };
  const L = [pad("Interface", 23) + pad("IP-Address", 16) + "OK? " + pad("Method", 7) + pad("Status", 22) + "Protocol"];
  const v = status(sw, "Vlan1");
  L.push(pad("Vlan1", 23) + pad(sw.vlan1.ip || "unassigned", 16) + "YES " + pad(sw.vlan1.ip ? "manual" : "unset", 7) + pad(v[0], 22) + (sw.vlan1.shutdown ? "down" : "up"));
  Object.keys(sw.svis || {}).map(Number).sort(function (a, b) { return a - b; }).forEach(function (k) { const s = sw.svis[k], st = status(sw, "Vlan" + k); L.push(pad("Vlan" + k, 23) + pad(s.ip || "unassigned", 16) + "YES " + pad(s.ip ? "manual" : "unset", 7) + pad(st[0], 22) + st[1]); });
  PORT_NAMES.forEach(function (n) { const s = status(sw, n), p = sw.ports[n], a = p.routed && p.ip; L.push(pad(n, 23) + pad(a ? p.ip : "unassigned", 16) + "YES " + pad(a ? "manual" : "unset", 7) + pad(s[0], 22) + s[1]); });
  return L;
}
/* ------------------------------------------------------------ spanning tree, Level 4 (the topology is the simulation's: stp.js) */
function stpOf(sw) { return sw.stp || (sw.stp = { mode: "rapid-pvst", prio: {} }); }
function stpPort(S, f, warn) { if (S.ifs.some(isSvi)) return ["% Invalid input detected at '^' marker."]; S.ifs.forEach(function (n) { const p = S.sw.ports[n]; p.stp = p.stp || {}; f(p.stp); if (!Object.keys(p.stp).length) delete p.stp; }); return warn || []; }
/* spanning-tree vlan <list> priority <0-61440, in 4096s> | root primary | root secondary (primary goes under the root it finds
   now, as the real thing does: 24576, or 4096 under the root if that's lower) */
function stpVlanCmd(S, a, undo) {
  const L = vlanList(a[0] || ""); if (!L) return a.length ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."];
  const P = stpOf(S.sw).prio;
  if (undo) { L.forEach(function (v) { delete P[v]; }); return []; }
  if (/^p/i.test(a[1] || "")) { const n = +a[2]; if (!a[2]) return ["% Incomplete command."]; if (!/^\d+$/.test(a[2]) || n > 61440) return ["% Invalid input detected at '^' marker."]; if (n % 4096) return ["% Bridge Priority must be in increments of 4096.", "% Allowed values are:", "  0     4096  8192  12288 16384 20480 24576 28672", "  32768 36864 40960 45056 49152 53248 57344 61440"]; L.forEach(function (v) { P[v] = n; }); return []; }
  if (/^r/i.test(a[1] || "")) {
    if (/^p/i.test(a[2] || "")) { L.forEach(function (v) { const T = S.live && S.live("stp", v), B = T && T.result.bridges[T.me], rp = B ? B.rootBid.prio - v : 32768; P[v] = !B || B.root === T.me || rp > 24576 ? 24576 : Math.max(0, rp - 4096); }); return []; }
    if (/^s/i.test(a[2] || "")) { L.forEach(function (v) { P[v] = 28672; }); return []; }
    return a[2] ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."];
  }
  return a[1] ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."];
}
/* show spanning-tree [vlan N]: per VLAN, the root, this bridge, and each port's role, state, cost and number */
function stpShow(S, a) {
  if (!S.live) return ["No spanning tree instance exists."];
  let V = S.live("stpvlans") || [];
  if (a.length) { if (!/^v/i.test(a[0])) return ["% Invalid input detected at '^' marker."]; const L = vlanList(a[1] || ""); if (!L) return a[1] ? ["% Invalid input detected at '^' marker."] : ["% Incomplete command."]; V = V.filter(function (v) { return L.indexOf(v) >= 0; }); if (!V.length) return ["Spanning tree instance(s) for vlan " + a[1] + " does not exist."]; }
  const pad = function (x, n) { return (String(x) + " ".repeat(n)).slice(0, n); }, out = [], proto = S.sw.stp && S.sw.stp.mode === "pvst" ? "ieee" : "rstp";
  V.forEach(function (v) {
    const T = S.live("stp", v); if (!T || !T.result.bridges[T.me]) return;
    const me = T.result.bridges[T.me], mine = T.ports.slice().sort(function (p, q) { return p.num - q.num; }).filter(function (q) { return T.result.roles[q.sw + " " + q.lp]; });
    if (!mine.length) return;
    const rp = mine.find(function (q) { return q.lp === me.rootPort; });
    out.push("VLAN" + String(v).padStart(4, "0"), "  Spanning tree enabled protocol " + proto, "  Root ID    Priority    " + me.rootBid.prio, "             Address     " + me.rootBid.mac);
    if (me.root === T.me) out.push("             This bridge is the root"); else out.push("             Cost        " + me.cost, "             Port        " + (rp ? rp.num + " (" + (rp.lp.indexOf("Po") === 0 ? "Port-channel" + rp.lp.slice(2) : rp.lp) + ")" : "-"));
    out.push("             Hello Time   2 sec  Max Age 20 sec  Forward Delay 15 sec", "", "  Bridge ID  Priority    " + me.bid.prio + "  (priority " + (me.bid.prio - v) + " sys-id-ext " + v + ")", "             Address     " + me.bid.mac,
      "             Hello Time   2 sec  Max Age 20 sec  Forward Delay 15 sec", "             Aging Time  300 sec", "", "Interface           Role Sts Cost      Prio.Nbr Type", "------------------- ---- --- --------- -------- --------------------------------");
    mine.forEach(function (q) { const r = T.result.roles[q.sw + " " + q.lp]; out.push(pad(q.lp.indexOf("Po") === 0 ? q.lp : short(q.lp), 20) + r.role + " " + r.sts + " " + pad(q.cost, 10) + pad("128." + q.num, 9) + "P2p" + (r.edge ? " Edge" : "")); });
    out.push("");
  });
  return out.length ? out : ["No spanning tree instance exists."];
}
/* show etherchannel summary: each port-channel, up in use (SU) with a member bundled, otherwise down (SD); each member flagged */
function chanSummary(sw) {
  const G = Object.keys(sw.pcs || {}).map(Number).sort(function (a, b) { return a - b; });
  const L = ["Flags:  D - down        P - bundled in port-channel", "        I - stand-alone s - suspended", "        S - Layer2      U - in use", "",
    "Number of channel-groups in use: " + G.length, "Number of aggregators:           " + G.length, "", "Group  Port-channel  Protocol    Ports", "------+-------------+-----------+-----------------------------------------------"];
  G.forEach(function (g) {
    const M = membersOf(sw, g), up = M.some(function (n) { return chanState(sw, n) === "P"; }), on = M.length && M.every(function (n) { return sw.ports[n].chan.mode === "on"; });
    L.push((g + "      ").slice(0, 7) + ("Po" + g + "(S" + (up ? "U" : "D") + ")" + "              ").slice(0, 14) + (on ? "  -        " : "  LACP     ") + "  " + M.map(function (n) { return short(n) + "(" + chanState(sw, n) + ")"; }).join("   "));
  });
  return L;
}
/* show interfaces port-channel N: up while a member is bundled; its bandwidth the bundled members' speeds added up */
function pcDetail(sw, g) {
  const M = membersOf(sw, g), B = M.filter(function (n) { return chanState(sw, n) === "P"; }), up = B.length > 0;
  const kbit = B.reduce(function (t, n) { const p = sw.ports[n], l = sw.links[n], sp = p.speed !== "auto" ? +p.speed : Math.min(+(l.max || 1000), l.speed && l.speed !== "auto" ? +l.speed : 1000); return t + sp * 1000; }, 0);
  return ["Port-channel" + g + " is " + (up ? "up" : "down") + ", line protocol is " + (up ? "up (connected)" : "down (notconnect)"), "  Hardware is EtherChannel, address is " + sw.mac,
    "  MTU 1500 bytes, BW " + (kbit || 1000000) + " Kbit/sec, DLY 10 usec", "  Full-duplex, " + (up ? (kbit / 1000) + "Mb/s" : "Auto-speed") + ", link type is auto, media type is unknown",
    "  Members in this channel: " + (B.length ? B.map(short).join(" ") : "none bundled"), "  ARP type: ARPA, ARP Timeout 04:00:00"];
}
/* the fingerprint of the switch's RSA host key, as an SSH client shows it: a new one each time keys are made */
export function hostKey(sw) {
  if (!sw.rsa) return null;
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", seed = String(sw.mac) + ":" + sw.rsa + ":" + (sw.keyGen || 0) + (sw.unit ? ":" + sw.unit : "");   /* unit: a replacement switch makes keys of its own */
  let out = "", h = 2166136261;
  for (let i = 0; out.length < 43; i++) { for (const ch of seed + ":" + i) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } out += A[h % 64] + A[(h >>> 6) % 64] + A[(h >>> 12) % 64]; }
  return "SHA256:" + out.slice(0, 43);
}
/* what each SFP module reads about itself (digital optical monitoring): it sends light whatever happens; it receives
   only what the far end sends it on a wavelength it can hear. -40 dBm is no light at all */
function transceivers(sw) {
  const pad = function (s, n) { return (s + " ".repeat(n)).slice(0, n); }, rows = PORT_NAMES.filter(function (n) { return sw.links[n] && sw.links[n].module; });
  if (!rows.length) return ["% No transceivers found: every SFP slot is empty."];
  const L = ["                                    Optical   Optical", "           Temperature  Voltage     Tx Power  Rx Power", "Port       (Celsius)    (Volts)     (dBm)     (dBm)", "---------  -----------  ----------  --------  --------"];
  rows.forEach(function (n) { const l = sw.links[n]; if (l.unsupported) { L.push(pad(short(n), 11) + "% Unsupported transceiver (" + l.module + "): no readings"); return; } L.push(pad(short(n), 11) + pad("33.8", 13) + pad("3.29", 12) + pad("-5.6", 10) + (l.light ? "-6.1" : "-40.0") + (l.light ? "" : "    (no light received)")); });
  return L;
}
function inventory(sw) {
  const L = ['NAME: "1", DESCR: "MSW-2800G 24 x 10/100/1000 + 4 x SFP"', "PID: MSW-2800G       , VID: V01  , SN: ████████", ""];
  PORT_NAMES.forEach(function (n) { const l = sw.links[n]; if (l && l.module) L.push('NAME: "' + n + '", DESCR: "' + l.module + ' SFP' + (l.unsupported ? "+ (not supported in this slot)" : "") + '"', "PID: " + l.pid + (l.unsupported ? "" : "") + "   , VID: V01  , SN: ████████", ""); });
  return L;
}
/* show interfaces status err-disabled (CP-15): each err-disabled port with the reason, as the real one lists them */
function ifErrDisabled(sw) {
  const pad = function (s, n) { return (s + " ".repeat(n)).slice(0, n); };
  const L = [pad("Port", 10) + pad("Name", 19) + pad("Status", 13) + pad("Reason", 18) + "Err-disabled Vlans"];
  PORT_NAMES.forEach(function (n) {
    const p = sw.ports[n], l = sw.links[n]; if (p.shutdown) return;
    const why = errDisabled(sw, n) ? (sw.psRun[n].why === "bpduguard" ? "bpduguard" : "psecure-violation") : l && l.unsupported ? "gbic-invalid" : null;
    if (why) L.push(pad(short(n), 10) + pad(p.desc, 19) + pad("err-disabled", 13) + why);
  });
  return L;
}
function ifStatus(sw) {
  const pad = function (s, n) { return (s + " ".repeat(n)).slice(0, n); };
  const L = [pad("Port", 10) + pad("Name", 19) + pad("Status", 13) + pad("Vlan", 11) + pad("Duplex", 7) + pad("Speed", 7) + "Type"];
  PORT_NAMES.forEach(function (n) {
    const p = sw.ports[n], l = sw.links[n], st = status(sw, n), up = st[0] === "up";
    const ng = up ? negotiated(p, l) : null;
    const dx = up ? (ng.auto.duplex ? "a-" : "") + ng.duplex : p.duplex === "auto" ? "auto" : p.duplex;
    const sp = up ? (ng.auto.speed ? "a-" : "") + ng.speed : p.speed === "auto" ? "auto" : p.speed;
    L.push(pad(short(n), 10) + pad(p.desc, 19) + pad(p.shutdown ? "disabled" : errDisabled(sw, n) || (l && l.unsupported) ? "err-disabled" : up ? (spanDest(sw, n) ? "monitoring" : "connected") : "notconnect", 13) + pad(vlanCol(sw, n, up), 11) + pad(dx, 7) + pad(sp, 7) + (p.sfp ? (l && l.module ? l.module : "Not Present") : "10/100/1000BaseTX"));
  });
  return L;
}
function ifDetail(sw, n) {
  const p = sw.ports[n], l = sw.links[n], st = status(sw, n), up = st[0] === "up", ng = up ? negotiated(p, l) : null, c = (l && (l.counters || (up ? mismatchCounters(p, l) : null))) || {};
  const L = [n + " is " + st[0] + ", line protocol is " + st[1] + (up ? " (connected)" : p.shutdown ? " (disabled)" : errDisabled(sw, n) ? " (err-disabled)" : " (notconnect)"),
    "  Hardware is Gigabit Ethernet, address is " + sw.mac + " (bia " + sw.mac + ")"];
  if (p.desc) L.push("  Description: " + p.desc);
  L.push("  MTU " + (sw.jumboRun || 1500) + " bytes, BW " + (up ? ng.speed * 1000 : 1000000) + " Kbit/sec, DLY 10 usec,",
    "  " + (up ? (ng.duplex === "full" ? "Full" : "Half") + "-duplex, " + ng.speed + "Mb/s" : "Auto-duplex, Auto-speed") + ", media type is " + (p.sfp ? "SFP" : "10/100/1000BaseTX"),
    "  5 minute input rate " + (up ? c.rate || 2000 : 0) + " bits/sec, " + (up ? 3 : 0) + " packets/sec",
    "     " + (c.input || (up ? 182311 : 0)) + " packets input, " + (c.inbytes || (up ? 22740118 : 0)) + " bytes, 0 no buffer",
    "     " + (c.runts || 0) + " runts, " + ((l && l.giants) || 0) + " giants, 0 throttles",
    "     " + ((c.inErr || 0) + ((l && l.giants) || 0)) + " input errors, " + (c.crc || 0) + " CRC, 0 frame, 0 overrun, 0 ignored",
    "     " + (c.output || (up ? 161840 : 0)) + " packets output, " + (c.outbytes || (up ? 19008214 : 0)) + " bytes, 0 underruns",
    "     " + (c.outErr || 0) + " output errors, " + (c.collisions || 0) + " collisions, 0 interface resets",
    "     0 babbles, " + (c.late || 0) + " late collision, 0 deferred");
  return L;
}
function vlanDetail(sw, n) { n = n || "Vlan1"; const v = sviOf(sw, n), s = status(sw, n); return [n + " is " + s[0] + ", line protocol is " + s[1], "  Hardware is EtherSVI, address is " + sw.mac].concat(v.desc ? ["  Description: " + v.desc] : [], [v.ip ? "  Internet address is " + v.ip + "/" + v.mask.split(".").map(function (p) { return (+p).toString(2); }).join("").replace(/0/g, "").length : "  Internet address is not set"]); }
/* show interfaces status: an access port's VLAN, "trunk", or "unassigned" when its VLAN doesn't exist */
function vlanCol(sw, n, up) { const p = sw.ports[n], c = carries(sw, n); if (up && c.mode === "trunk") return "trunk"; if (p.mode === "trunk") return "trunk"; return sw.vlans[p.access] ? String(p.access) : "unassigned"; }
/* show vlan brief: each VLAN, its name, and the access ports in it that are running as access ports */
function vlanTable(sw, only) {
  fix(sw); const pad = function (x, k) { return (x + " ".repeat(k)).slice(0, k); };
  const L = [pad("VLAN", 5) + pad("Name", 33) + pad("Status", 10) + "Ports", "---- -------------------------------- --------- -------------------------------"];
  (only || Object.keys(sw.vlans).map(Number).sort(function (a, b) { return a - b; })).forEach(function (v) {
    const ports = PORT_NAMES.filter(function (n) { const up = status(sw, n)[0] === "up"; return carries(sw, n).mode === "access" && sw.ports[n].access === v && !(up && carries(sw, n).mode === "trunk"); }).map(short);
    const lines = []; for (let i = 0; i < ports.length; i += 4) lines.push(ports.slice(i, i + 4).join(", "));
    L.push(pad(String(v), 5) + pad(sw.vlans[v].name, 33) + pad("active", 10) + (lines[0] || ""));
    lines.slice(1).forEach(function (x) { L.push(" ".repeat(48) + x); });
  });
  return L;
}
/* show interfaces trunk: the ports running as trunks, and what each carries */
function trunks(sw) {
  fix(sw); const pad = function (x, k) { return (x + " ".repeat(k)).slice(0, k); };
  const T = PORT_NAMES.filter(function (n) { return status(sw, n)[0] === "up" && carries(sw, n).mode === "trunk"; });
  if (!T.length) return [];
  const mode = function (p) { return p.mode === "trunk" ? (p.nonegotiate ? "on (no DTP)" : "on") : p.mode === "dynamic desirable" ? "desirable" : "auto"; };
  const L = [pad("Port", 12) + pad("Mode", 17) + pad("Encapsulation", 15) + pad("Status", 14) + "Native vlan"];
  T.forEach(function (n) { L.push(pad(short(n), 12) + pad(mode(sw.ports[n]), 17) + pad("802.1q", 15) + pad("trunking", 14) + sw.ports[n].native); });
  L.push("", pad("Port", 12) + "Vlans allowed on trunk"); T.forEach(function (n) { L.push(pad(short(n), 12) + vlanText(sw.ports[n].allowed)); });
  L.push("", pad("Port", 12) + "Vlans allowed and active in management domain"); T.forEach(function (n) { const c = carries(sw, n), a = c.tagged.concat(c.untagged != null ? [c.untagged] : []).sort(function (x, y) { return x - y; }); L.push(pad(short(n), 12) + vlanText(a)); });
  return L;
}
/* show interfaces gi0/N switchport */
function switchportOf(sw, n) {
  fix(sw); const p = sw.ports[n], up = status(sw, n)[0] === "up", c = carries(sw, n);
  const admin = { access: "static access", trunk: "trunk", "dynamic auto": "dynamic auto", "dynamic desirable": "dynamic desirable" }[p.mode];
  const nm = function (v) { return v + " (" + (sw.vlans[v] ? sw.vlans[v].name : "Inactive") + ")"; };
  return ["Name: " + short(n), "Switchport: Enabled", "Administrative Mode: " + admin, "Operational Mode: " + (!up ? "down" : c.mode === "trunk" ? "trunk" : "static access"),
    "Administrative Trunking Encapsulation: dot1q", "Operational Trunking Encapsulation: " + (up && c.mode === "trunk" ? "dot1q" : "native"),
    "Negotiation of Trunking: " + (p.nonegotiate || p.mode === "access" ? "Off" : "On"), "Access Mode VLAN: " + nm(p.access), "Trunking Native Mode VLAN: " + nm(p.native),
    "Trunking VLANs Enabled: " + (p.allowed === "all" ? "ALL" : vlanText(p.allowed))];
}
/* show lldp neighbors [detail]: who's at the far end of each link that's up, as the far end says (links[n].lldp) */
export function lldpTable(sw, detail, ifs) {
  const pad = function (x, k) { return (String(x) + " ".repeat(k)).slice(0, k); }, rows = [];
  (ifs || PORT_NAMES).forEach(function (n) { const l = sw.links && sw.links[n]; if (l && l.lldp && (l.up !== false)) rows.push([n, l.lldp]); });
  if (detail) {
    const L = [];
    rows.forEach(function (r) { L.push("------------------------------------------------", "Local Intf: " + short(r[0]), "Chassis id: " + r[1].id, "Port id: " + short(r[1].port), "System Name: " + r[1].id, "System Description: " + r[1].model, "System Capabilities: " + r[1].caps, "Management Addresses:", "    IP: " + (r[1].addr || "not advertised"), ""); });
    return L.concat(["Total entries displayed: " + rows.length]);
  }
  const L = ["Capability codes:", "    (R) Router, (B) Bridge, (T) Telephone, (C) DOCSIS Cable Device", "    (W) WLAN Access Point, (P) Repeater, (S) Station, (O) Other", "", pad("Device ID", 20) + pad("Local Intf", 15) + pad("Hold-time", 11) + pad("Capability", 16) + "Port ID"];
  rows.forEach(function (r) { L.push(pad(r[1].id, 20) + pad(short(r[0]), 15) + pad("120", 11) + pad(r[1].caps, 16) + short(r[1].port)); });
  return L.concat(["", "Total entries displayed: " + rows.length]);
}
/* show port-security: each port with it on, its limit, how many it holds, its violations and what a violation does */
function psAddrs(sw, n) { const p = sw.ports[n], P = p.ps, r = (sw.psRun && sw.psRun[n]) || { dyn: [] }; return P ? P.macs.map(function (m) { return { mac: m.mac, type: m.sticky ? "SecureSticky" : "SecureConfigured" }; }).concat(r.dyn.map(function (m) { return { mac: m.mac, type: "SecureDynamic", vlan: m.vlan }; })) : []; }
function psTable(sw) {
  const pad = function (x, k) { return (String(x) + " ".repeat(k)).slice(0, k); }, cap = { shutdown: "Shutdown", restrict: "Restrict", protect: "Protect" };
  const L = ["Secure Port  MaxSecureAddr  CurrentAddr  SecurityViolation  Security Action", "                (Count)       (Count)          (Count)", "---------------------------------------------------------------------------"];
  PORT_NAMES.forEach(function (n) { const P = sw.ports[n].ps; if (!P || !P.on) return; const r = (sw.psRun && sw.psRun[n]) || { viol: 0 }; L.push(pad("      " + short(n), 13) + String(P.max).padStart(14) + String(psAddrs(sw, n).length).padStart(13) + String(r.viol).padStart(19) + pad("         " + cap[P.viol], 17)); });
  L.push("---------------------------------------------------------------------------", "Total Addresses in System (excluding one mac per port)     : 0", "Max Addresses limit in System (excluding one mac per port) : 4096");
  return L;
}
function psDetail(sw, n) {
  const P = sw.ports[n].ps, r = (sw.psRun && sw.psRun[n]) || { viol: 0, last: null }, on = !!(P && P.on), A = psAddrs(sw, n), cap = { shutdown: "Shutdown", restrict: "Restrict", protect: "Protect" };
  const st = !on ? "Secure-down" : errDisabled(sw, n) ? (r.why === "bpduguard" ? "Secure-down" : "Secure-shutdown") : status(sw, n)[0] === "up" ? "Secure-up" : "Secure-down";   /* shut by BPDU guard (CP-15), not by port security: down, but not port security's shutdown */
  return ["Port Security              : " + (on ? "Enabled" : "Disabled"), "Port Status                : " + st, "Violation Mode             : " + cap[(P && P.viol) || "shutdown"], "Aging Time                 : 0 mins", "Aging Type                 : Absolute", "SecureStatic Address Aging : Disabled",
    "Maximum MAC Addresses      : " + ((P && P.max) || 1), "Total MAC Addresses        : " + A.length, "Configured MAC Addresses   : " + A.filter(function (x) { return x.type === "SecureConfigured"; }).length, "Sticky MAC Addresses       : " + A.filter(function (x) { return x.type === "SecureSticky"; }).length,
    "Last Source Address:Vlan   : " + (r.last ? r.last.mac + ":" + r.last.vlan : "0000.0000.0000:0"), "Security Violation Count   : " + r.viol];
}
function psAddresses(sw) {
  const L = ["               Secure Mac Address Table", "-----------------------------------------------------------------------------", "Vlan    Mac Address       Type                          Ports   Remaining Age", "                                                                   (mins)", "----    -----------       ----                          -----   -------------"];
  let k = 0; PORT_NAMES.forEach(function (n) { const P = sw.ports[n].ps; if (!P || !P.on) return; const v = carries(sw, n).untagged || sw.ports[n].access; psAddrs(sw, n).forEach(function (a) { k++; L.push(String(a.vlan || v).padStart(4) + "    " + a.mac + "    " + (a.type + " ".repeat(30)).slice(0, 30) + (short(n) + "        ").slice(0, 8) + "    -"); }); });
  return L.concat(["-----------------------------------------------------------------------------", "Total Addresses in System (excluding one mac per port)     : " + Math.max(0, k - 1), "Max Addresses limit in System (excluding one mac per port) : 4096"]);
}
/* show ip dhcp snooping: on or off, its VLANs, and the ports it trusts; the bindings it has learned (sw.snoopBind, kept by the
   simulation as DHCP answers pass, never saved) */
function snoopSummary(sw) {
  fix(sw); const S = sw.snoop, pad = function (x, k) { return (String(x) + " ".repeat(k)).slice(0, k); };
  const L = ["Switch DHCP snooping is " + (S.on ? "enabled" : "disabled"), "DHCP snooping is configured on following VLANs:", S.vlans.length ? vlanText(S.vlans) : "none", "DHCP snooping is operational on following VLANs:", S.on && S.vlans.length ? vlanText(S.vlans.filter(function (v) { return !!sw.vlans[v]; })) || "none" : "none",
    "Insertion of option 82 is disabled", "Verification of hwaddr field is enabled", "", pad("Interface", 27) + pad("Trusted", 11) + pad("Allow option", 16) + "Rate limit (pps)", pad("-----------------------", 27) + pad("-------", 11) + pad("------------", 16) + "----------------"];
  PORT_NAMES.forEach(function (n) { if (sw.ports[n].dtrust) L.push(pad(n, 27) + pad("yes", 11) + pad("yes", 16) + "unlimited"); });
  return L;
}
function snoopBindings(sw) {
  const pad = function (x, k) { return (String(x) + " ".repeat(k)).slice(0, k); }, B = sw.snoopBind || [];
  const L = [pad("MacAddress", 20) + pad("IpAddress", 17) + pad("Lease(sec)", 12) + pad("Type", 15) + pad("VLAN", 6) + "Interface", pad("------------------", 20) + pad("---------------", 17) + pad("----------", 12) + pad("-------------", 15) + pad("----", 6) + "--------------------"];
  B.forEach(function (b) { L.push(pad(b.mac.replace(/\./g, "").replace(/(..)(?!$)/g, "$1:").toUpperCase(), 20) + pad(b.ip, 17) + pad(String(b.lease || 86400), 12) + pad("dhcp-snooping", 15) + pad(String(b.vlan), 6) + b.port); });
  return L.concat(["Total number of bindings: " + B.length]);
}
/* show ip arp inspection [vlan | interfaces]: which VLANs are checked, and which ports are trusted */
function daiSummary(sw) {
  fix(sw); const pad = function (x, k) { return (String(x) + " ".repeat(k)).slice(0, k); }, V = Object.keys(sw.vlans).map(Number).filter(function (v) { return sw.dai.vlans.indexOf(v) >= 0; });
  const L = ["", "Source Mac Validation      : Disabled", "Destination Mac Validation : Disabled", "IP Address Validation      : Disabled", "", pad(" Vlan", 10) + pad("Configuration", 17) + pad("Operation", 12) + pad("ACL Match", 19) + "Static ACL", pad(" ----", 10) + pad("-------------", 17) + pad("---------", 12) + pad("---------", 19) + "----------"];
  sw.dai.vlans.forEach(function (v) { L.push(pad(String(v).padStart(5), 10) + pad("Enabled", 17) + pad(V.indexOf(v) >= 0 ? "Active" : "Inactive", 12)); });
  if (!sw.dai.vlans.length) L.push("  (ARP inspection is not enabled on any VLAN)");
  return L;
}
function daiInterfaces(sw) {
  const pad = function (x, k) { return (String(x) + " ".repeat(k)).slice(0, k); };
  const L = ["", pad(" Interface", 18) + pad("Trust State", 16) + pad("Rate (pps)", 14) + "Burst Interval", pad(" ---------------", 18) + pad("-----------", 16) + pad("----------", 14) + "--------------"];
  PORT_NAMES.forEach(function (n) { L.push(pad(" " + short(n), 18) + pad(sw.ports[n].atrust ? "Trusted" : "Untrusted", 16) + pad(sw.ports[n].atrust ? "None" : "15", 14).replace(/^(\S+)/, function (m) { return " ".repeat(Math.max(0, 10 - m.length)) + m; }) + (sw.ports[n].atrust ? "     N/A" : "        1")); });
  return L;
}
function macTable(sw) {
  const L = ["          Mac Address Table", "-------------------------------------------", "", "Vlan    Mac Address       Type        Ports", "----    -----------       --------    -----"];
  const rows = [];
  PORT_NAMES.forEach(function (n) { const l = sw.links[n]; if (!l || status(sw, n)[0] !== "up") return; const c = carries(sw, n);
    if (l.macs) l.macs.forEach(function (m) { if (m.vlan === c.untagged || c.tagged.indexOf(m.vlan) >= 0) rows.push([m.vlan, m.mac, n]); });   /* what's been heard through the port, VLAN by VLAN (beyond a trunk, many) */
    else if (l.mac && c.untagged != null) rows.push([c.untagged, l.mac, n]); });
  rows.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (r) { L.push(String(r[0]).padStart(4) + "    " + r[1] + "    DYNAMIC     " + short(r[2])); });
  L.push("Total Mac Addresses for this criterion: " + (L.length - 5)); return L;
}

/* ------------------------------------------------------------ the parser */
/* match a word against a list of commands: exact, or the one command it is a prefix of */
function match(list, w) {
  const lw = w.toLowerCase(), exact = list.filter(function (c) { return c[0].toLowerCase() === lw || (c[0] === "tftp:" && /^tftp:\/\//.test(lw)); });   /* tftp://host/file names the server and the file on the line */
  if (exact.length) return { one: exact[0] };
  /* a number where a list takes one: an access list's sequence number ("<1-2147483647>"), matched by its range */
  const num = /^\d+$/.test(w) ? list.find(function (c) { const r = /^<(\d+)-(\d+)>$/.exec(c[0]); return !!r && +w >= +r[1] && +w <= +r[2]; }) : null;
  if (num) return { one: num };
  const m = list.filter(function (c) { return c[0].toLowerCase().indexOf(lw) === 0; });
  return m.length === 1 ? { one: m[0] } : m.length ? { many: m } : { none: true };
}
const caret = function (prompt, raw, pos) { return " ".repeat(prompt.length + pos) + "^"; };
/* a global command typed in a sub-mode (interface, line, VLAN...) is run as a global command, and you're back in global
   configuration, as on the real thing: nothing runs until a line parses, so trying it there is safe */
function run(S, raw) {
  const r = run1(S, raw);
  if (!r.none || /^(user|priv|config|login|gone)$/.test(S.mode)) return r;
  const was = { mode: S.mode, ifs: S.ifs, line: S.line, vl: S.vl, pool: S.pool, acl: S.acl };
  S.mode = "config"; S.ifs = null; S.line = null; S.vl = null; S.pool = null; S.acl = null;
  const r2 = run1(S, raw); if (!r2.none) return r2;
  Object.assign(S, was); return r;
}
function run1(S, raw) {
  const line = raw.replace(/\s+$/, ""), tokens = line.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return { lines: [] };
  let list = treeOf(S)[S.mode], i = 0, pos = line.indexOf(tokens[0]);
  while (i < tokens.length) {
    const r = match(list, tokens[i]);
    if (r.none) return { lines: [caret(promptOf(S), line, pos), "% Invalid input detected at '^' marker."], none: true };
    if (r.many) return { lines: ["% Ambiguous command:  \"" + line.trim() + "\""] };
    const c = r.one, h = c[2];
    if (typeof h === "function") return { lines: h(S, tokens.slice(i + 1), line) || [] };
    i++;
    if (i >= tokens.length) return { lines: c[3] && c[3].bare ? c[3].bare(S) : ["% Incomplete command."] };
    pos = line.indexOf(tokens[i], pos + tokens[i - 1].length);
    list = h;
  }
  return { lines: ["% Incomplete command."] };
}
/* "?" help: after a space, every word that can come next; straight after letters, the words starting with them */
function help(S, raw) {
  const pre = raw.slice(0, -1), endsSpace = /\s$/.test(pre) || pre === "", tokens = pre.trim().split(/\s+/).filter(Boolean);
  let list = treeOf(S)[S.mode], extra = null, from = 0;
  if (!/^(user|priv)$/.test(S.mode) && tokens.length && match(list, tokens[0]).one && match(list, tokens[0]).one[0] === "do" && (tokens.length > 1 || endsSpace)) { list = treeOf(S).priv; from = 1; }   /* "do" runs an EXEC command: its help is EXEC's */
  const upto = endsSpace ? tokens : tokens.slice(0, -1);
  for (let i = from; i < upto.length; i++) {
    const r = match(list, upto[i]); if (!r.one) return r.many ? ["% Ambiguous command:  \"" + pre.trim() + "\""] : ["% Unrecognized command"];
    const h = r.one[2];
    if (typeof h === "function") { return r.one[3] && r.one[3].sub && i === upto.length - 1 ? fmt(r.one[3].sub).concat(["  <cr>"]) : ["  LINE    the value (a name, an address, a password)", "  <cr>"]; }
    list = h; if (r.one[3] && r.one[3].bare && i === upto.length - 1) extra = "  <cr>";
  }
  if (endsSpace) return fmt(list).concat(extra ? [extra] : []);
  const w = tokens[tokens.length - 1].toLowerCase();
  const m = list.filter(function (c) { return c[0].toLowerCase().indexOf(w) === 0; });
  return m.length ? [m.map(function (c) { return c[0]; }).join("  ")] : ["% Unrecognized command"];
}
function fmt(list) { const wd = Math.max.apply(null, list.map(function (c) { return c[0].length; })) + 3; return list.map(function (c) { return "  " + (c[0] + " ".repeat(wd)).slice(0, wd) + c[1]; }); }
/* Tab: complete the word being typed, if only one command starts with it */
export function complete(S, raw) {
  if (!raw.trim() || /\s$/.test(raw)) return raw;
  const tokens = raw.trim().split(/\s+/); let list = treeOf(S)[S.mode];
  for (let i = 0; i < tokens.length - 1; i++) { const r = match(list, tokens[i]); if (!r.one || !Array.isArray(r.one[2])) return raw; list = r.one[2]; }
  const r = match(list, tokens[tokens.length - 1]); if (!r.one || /^</.test(r.one[0])) return raw;   /* a number stays the number typed */
  tokens[tokens.length - 1] = r.one[0]; return tokens.join(" ") + " ";
}

/* ------------------------------------------------------------ sessions */
export function promptOf(S) {
  const h = S.sw.hostname, P = Object.assign({ user: ">", priv: "#", config: "(config)#", if: "(config-if)#", line: "(config-line)#" }, osOf(S.sw).prompts);
  if (S.mode === "login") return "Password: ";
  if (S.mode === "gone") return "";
  return h + (P[S.mode] || ">");
}
/* a console login: the password prompt only if the console line asks for one */
export function session(sw, o = {}) {
  const S = { sw: sw, mode: "user", history: [], pending: null, via: o.via || "console", reach: o.reach, tftp: o.tftp, tftpGet: o.tftpGet, live: o.live, via1: o.via1, fresh: true };   /* live: what only the network knows (a router's leases, translations, hit counts); via1: the interface a file comes in on */   /* fresh: the first RETURN wakes the line ("Press RETURN to get started") */
  const ln = S.via === "console" ? sw.con : sw.vty;
  if (ln.login === "password" && ln.password) { S.mode = "login"; S.pending = { kind: "login", tries: 0 }; }
  return S;
}
export function banner(S) { return S.mode === "login" ? ["", "User Access Verification", ""] : ["", "Press RETURN to get started.", ""]; }
/* what a console shows as its line wakes: the message of the day, if there is one, then the password prompt if it asks */
export function motd(sw) { return sw.banner != null ? [""].concat(String(sw.banner).split("\n")) : []; }
function wake(S) { return motd(S.sw).concat(S.mode === "login" ? ["", "User Access Verification", ""] : []); }
/* run one line; returns { out: [lines], prompt, secret: true when the next input is a password (not echoed) } */
export function exec(S, raw) {
  raw = String(raw == null ? "" : raw);
  if (S.mode === "gone") { const fresh = session(S.sw, { via: S.via, reach: S.reach, tftp: S.tftp, tftpGet: S.tftpGet, live: S.live, via1: S.via1 }); Object.assign(S, fresh); S.fresh = false; return { out: wake(S), prompt: promptOf(S), secret: S.mode === "login" }; }   /* RETURN at "Press RETURN to get started" */
  if (S.fresh) { S.fresh = false; if (!raw.trim()) return { out: wake(S), prompt: promptOf(S), secret: S.mode === "login" }; }
  if (S.pending) return answer(S, raw);
  if (/\?$/.test(raw)) return { out: help(S, raw), prompt: promptOf(S), keep: raw.slice(0, -1) };
  if (raw.trim()) S.history.push(raw.trim());
  /* "| include", "| exclude", "| begin", "| section": filter what a show command prints */
  const pipe = (/^(user|priv)$/.test(S.mode) || /^\s*do\s/i.test(raw)) && /^(.*?)\s\|\s*(\S+)\s*(.*)$/.exec(raw);   /* show commands only: a | in a banner is part of its words */
  if (pipe) {
    const f = match([["include"], ["exclude"], ["begin"], ["section"]], pipe[2]);
    if (!f.one || !pipe[3]) return { out: ["% Invalid input detected at '^' marker."], prompt: promptOf(S) };
    const r = run(S, pipe[1]), re = (function () { try { return new RegExp(pipe[3], "i"); } catch (e) { return new RegExp(pipe[3].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); } })();   /* a regular expression, as on the real gear ("snmp|monitor"); text as typed if it isn't one */
    let out = r.lines;
    if (f.one[0] === "include") out = out.filter(function (l) { return re.test(l); });
    else if (f.one[0] === "exclude") out = out.filter(function (l) { return !re.test(l); });
    else if (f.one[0] === "begin") { const k = out.findIndex(function (l) { return re.test(l); }); out = k < 0 ? [] : out.slice(k); }
    else { const keep = []; let on = false; out.forEach(function (l) { if (/^\S/.test(l)) on = re.test(l); if (on) keep.push(l); }); out = keep; }
    return ask(S, out);
  }
  const was = S.mode, r = run(S, raw);
  if (CFG_MODE(was) && S.mode === "priv") { devLog(S, 5, "SYS-5-CONFIG_I", "Configured from console by " + (S.via === "console" ? "console" : "vty0")); trapConfig(S); }
  return ask(S, r.lines);
}
/* a command that asks a question (a password, a confirmation) ends with it: it becomes the prompt */
function ask(S, lines) {
  if (!S.pending) return { out: lines, prompt: promptOf(S) };
  if (S.pending.kind === "banner") return { out: lines, prompt: "" };   /* the banner's own lines come with no prompt in front of them */
  const q = lines.length ? lines[lines.length - 1] : ""; return { out: lines.slice(0, -1), prompt: q, secret: /^(enable|login)$/.test(S.pending.kind) };
}
function answer(S, raw) {
  const p = S.pending, t = raw.trim();
  if (p.kind === "login" || p.kind === "enable") {
    const want = p.kind === "login" ? S.sw[S.via === "console" ? "con" : "vty"].password : (S.sw.enableSecret || S.sw.enablePassword);
    if (pwOk(want, raw)) { S.pending = null; S.mode = p.kind === "login" ? "user" : "priv"; return { out: [], prompt: promptOf(S) }; }
    p.tries++;
    if (p.tries >= 3) { S.pending = null; if (p.kind === "login") { S.mode = "gone"; return { out: ["% Bad passwords", "", "Press RETURN to get started."], prompt: "" }; } return { out: ["% Bad secrets"], prompt: promptOf(S) }; }
    return { out: [], prompt: "Password: ", secret: true };   /* asked again, up to three tries */
  }
  if (p.kind === "banner") {   /* the lines of a banner, until the delimiter comes */
    const k = raw.indexOf(p.delim);
    if (k < 0) { p.text.push(raw); return { out: [], prompt: "" }; }
    p.text.push(raw.slice(0, k)); S.pending = null; S.sw.banner = p.text.join("\n");
    return { out: [], prompt: promptOf(S) };
  }
  if (p.kind === "tftphost") {
    const h = t || p.host;
    if (!h || !/^[A-Za-z0-9.-]+$/.test(h)) { S.pending = null; return { out: ["%Error parsing tftp://" + (h || "") + "/" + p.file + " (Bad IP address or host name)"], prompt: promptOf(S) }; }
    p.host = h; p.kind = "tftpfile";
    return { out: [], prompt: "Destination filename [" + p.file + "]? " };
  }
  if (p.kind === "tftpfile") { S.pending = null; if (t) p.file = t; return { out: tftpSend(S, p), prompt: promptOf(S) }; }
  if (p.kind === "gethost") {
    const h = t || p.host;
    if (!h || !/^[A-Za-z0-9.-]+$/.test(h)) { S.pending = null; return { out: ["%Error parsing tftp://" + (h || "") + "/" + p.file + " (Bad IP address or host name)"], prompt: promptOf(S) }; }
    p.host = h; p.kind = "getsrc";
    return { out: [], prompt: "Source filename [" + p.file + "]? " };
  }
  if (p.kind === "getsrc") {
    if (t) p.file = t;
    if (!p.file) { S.pending = null; return { out: ["%Error parsing tftp://" + p.host + "/ (Bad file name)"], prompt: promptOf(S) }; }
    p.kind = "getdst";
    return { out: [], prompt: "Destination filename [" + p.into + "-config]? " };
  }
  if (p.kind === "getdst") {
    S.pending = null;
    if (t && t.toLowerCase() !== p.into + "-config") return { out: ["% Only " + p.into + "-config is a destination here: say which configuration with the copy command."], prompt: promptOf(S) };
    return { out: tftpLoad(S, p), prompt: promptOf(S) };
  }
  if (p.kind === "copyname") { S.pending = null; if (!t || t === "startup-config") { save(S.sw); return { out: ["Building configuration...", "[OK]"], prompt: promptOf(S) }; } return { out: ["% Only startup-config is a destination on this switch."], prompt: promptOf(S) }; }
  if (p.kind === "confterm") { S.pending = null; if (!t || /^t/i.test(t)) { S.mode = "config"; return { out: ["Enter configuration commands, one per line.  End with CNTL/Z."], prompt: promptOf(S) }; } return { out: ["?Must be \"terminal\""], prompt: promptOf(S) }; }
  if (p.kind === "modulus") { S.pending = null; return { out: rsa(S, t ? +t : 512), prompt: promptOf(S) }; }
  if (p.kind === "confirm") { S.pending = null; if (!t || /^y/i.test(t)) return { out: p.then(), prompt: promptOf(S) }; return { out: [], prompt: promptOf(S) }; }
  if (p.kind === "reload") {
    if (p.unsaved && !p.asked) {
      if (/^y/i.test(t)) { save(S.sw); p.asked = true; p.unsaved = false; return ask(S, ["Building configuration...", "[OK]", "Proceed with reload? [confirm]"]); }
      if (/^n/i.test(t)) { p.asked = true; return ask(S, ["Proceed with reload? [confirm]"]); }
      return ask(S, ["% Please answer 'yes' or 'no'.", "System configuration has been modified. Save? [yes/no]: "]);
    }
    S.pending = null;
    if (t && !/^y/i.test(t) && t !== "") return { out: [], prompt: promptOf(S) };
    reload(S.sw, "reload"); const fresh = session(S.sw, { via: S.via, reach: S.reach, tftp: S.tftp, tftpGet: S.tftpGet, live: S.live, via1: S.via1 }); Object.assign(S, fresh);
    return { out: ["", "%SYS-5-RELOAD: Reload requested by console. Reload Reason: Reload command.", "", "Loading the system image... [OK]", "", osOf(S.sw).image, S.sw.startup ? "" : "No startup configuration found: starting with factory settings.", ""].concat(banner(S)), prompt: promptOf(S), secret: S.mode === "login" };
  }
  S.pending = null; return { out: [], prompt: promptOf(S) };
}

registerOS("switch", { bootUp: function (sw, n) { if (isSvi(n)) sviOf(sw, n).shutdown = false; else sw.ports[n].shutdown = false; }, tree: TREE, prompts: { ifrange: "(config-if-range)#", vlan: "(config-vlan)#" }, keys: CONFIG_KEYS, fresh: function () { return newSwitch(); }, config: runningConfig, image: "MSW-2800G Network Operating System, Version 4.2.1" });
/* what another device with this command line (the business router, rtcli.js) builds its own from */
export const CORE = { CONFIG: CONFIG, EXEC_USER: EXEC_USER, EXEC_PRIV: EXEC_PRIV, SHOW: SHOW, LINE: LINE, typed: typed, pwText: pwText, hashish: hashish, clone: clone, ip4: ip4, isMask: isMask,
  save: save, changed: changed, logout: logout, setTransport: setTransport, applyText: applyText, snapshot: snapshot };

/* ------------------------------------------------------------ the layer 3 switch (Level 4, the campus) */
/* The MSW-3900X: the managed switch's command line and more. "ip routing" turns its VLAN interfaces into gateways and routes
   between them; "no switchport" makes a port a routed port, on no VLAN, with an address of its own; static routes by next hop
   or by interface; show ip route. A switch that isn't layer 3 has none of these, as on the real thing (its tree is unchanged). */
/* its own interfaces that can route: every VLAN interface, and every routed port, each with its address and whether it's up */
export function l3Ifs(sw) {
  fix(sw); const out = [{ name: "Vlan1", ip: sw.vlan1.ip, mask: sw.vlan1.mask, up: !sw.vlan1.shutdown }];
  Object.keys(sw.svis).map(Number).sort(function (a, b) { return a - b; }).forEach(function (v) { const s = sw.svis[v]; out.push({ name: "Vlan" + v, ip: s.ip, mask: s.mask, up: status(sw, "Vlan" + v)[1] === "up" }); });
  PORT_NAMES.forEach(function (n) { const p = sw.ports[n]; if (p.routed) out.push({ name: n, ip: p.ip || null, mask: p.mask || null, up: status(sw, n)[1] === "up" }); });
  return out;
}
/* its routing table (learned: routes a routing protocol worked out, given by the simulation) and the way to an address */
export function l3Table(sw, learned) { return routeTable(l3Ifs(sw), sw.routes || [], learned || []); }
export function l3Route(sw, dst, learned) { return sw.routing ? longest(l3Table(sw, learned), dst) : null; }
const at = function (list, w) { return list.findIndex(function (e) { return e[0] === w; }); };
/* a copy of a command list with the entry at path changed by f: each list on the way is copied, the rest is shared */
function alter(list, path, f) {
  const i = at(list, path[0]); if (i < 0) throw new Error("no command " + path.join(" "));
  const out = list.slice(), e = out[i].slice(); out[i] = e;
  if (path.length === 1) f(e); else e[2] = alter(e[2], path.slice(1), f);
  return out;
}
const addTo = function (list, path, adds) { return alter(list, path, function (e) { e[2] = e[2].concat(adds); }); };
const bare = function (list, path, fn) { return alter(list, path, function (e) { e[3] = Object.assign({}, e[3] || {}, { bare: fn }); }); };
const wrap = function (list, path, fn) { return alter(list, path, function (e) { const was = e[2]; e[2] = function (S, a, raw) { return fn(S, a, raw, was); }; }); };
const L3_INVALID = ["% Invalid input detected at '^' marker."];
/* ip route <network> <mask> <next hop | interface> [distance] */
function l3RouteCmd(S, a, undo) {
  if (a.length < (undo ? 2 : 3)) return ["% Incomplete command."];
  if (!ip4(a[0]) || !isMask(a[1])) return L3_INVALID;
  const len = a[1].split(".").map(function (p) { return (+p).toString(2); }).join("").replace(/0/g, "").length, n = a[0].split(".").reduce(function (x, p) { return x * 256 + +p; }, 0);
  if (n % Math.pow(2, 32 - len) !== 0) return ["%Inconsistent address and mask"];
  let to = null, used = 0;
  if (a[2]) { if (ip4(a[2])) { to = { nh: a[2] }; used = 1; } else { const f = ifName(a, 2); if (!f || f.err) return f && f.err === "incomplete" ? ["% Incomplete command."] : L3_INVALID; to = { iface: f.name }; used = f.used; } }
  const rest = a.slice(2 + used), ad = rest[0] ? +rest[0] : null;
  if (rest.length > 1 || (rest[0] && !(/^\d+$/.test(rest[0]) && ad >= 1 && ad <= 255))) return L3_INVALID;
  const same = function (r) { return r.net === a[0] && r.mask === a[1] && (!to || (to.nh ? r.nh === to.nh : r.iface === to.iface)); };
  S.sw.routes = (S.sw.routes || []).filter(function (r) { return !same(r); });
  if (!undo) S.sw.routes.push(Object.assign({ net: a[0], mask: a[1] }, to, ad && ad !== 1 ? { ad: ad } : {}));
  return [];
}
const physical = function (S) { return S.ifs.filter(function (n) { return !isSvi(n); }); };
/* ------------------------------------------------------------ OSPF on the layer 3 switch (one area at the campus) */
/* the process's settings (made by "router ospf"), and an interface's own: its cost, priority and IP MTU (a VLAN interface's
   or a routed port's record) */
function ospfOf(sw) { return sw.ospf; }
const ifRec = function (sw, n) { return isSvi(n) ? sviOf(sw, n) : sw.ports[n]; };
const OSPF_INVALID = ["% Invalid input detected at '^' marker."];
const wildOk = function (w) { if (!ip4(w)) return false; const b = w.split(".").map(function (p) { return (+p).toString(2).padStart(8, "0"); }).join(""); return /^0*1*$/.test(b); };
function helperSet(S, f) { if (S.ifs.some(function (n) { return !isSvi(n) && !S.sw.ports[n].routed; })) return ["% Invalid input detected at '^' marker.", "  (a switch port is layer 2: a helper address goes on a routed port or a VLAN interface)"]; S.ifs.forEach(function (n) { f(ifRec(S.sw, n)); }); return []; }
function ifSet(S, f) { if (S.ifs.some(function (n) { return !isSvi(n) && !S.sw.ports[n].routed; })) return ["% Invalid input detected at '^' marker.", "  (a switch port is layer 2: OSPF runs on a routed port or a VLAN interface)"]; S.ifs.forEach(function (n) { f(ifRec(S.sw, n)); }); return []; }
const L3_ROUTER = [
  ["network", "Enable routing on an IP network", function (S, a) {
    if (a.length < 4) return ["% Incomplete command."]; if (!ip4(a[0]) || !wildOk(a[1]) || !/^a/i.test(a[2]) || !/^\d+$/.test(a[3])) return OSPF_INVALID;
    const O = ospfOf(S.sw); if (!O.nets.some(function (x) { return x.net === a[0] && x.wild === a[1] && x.area === +a[3]; })) O.nets.push({ net: a[0], wild: a[1], area: +a[3] }); return [];
  }, { sub: [["A.B.C.D", "Network number"]] }],
  ["router-id", "router-id for this OSPF process", function (S, a) { if (!a.length) return ["% Incomplete command."]; if (!ip4(a[0])) return OSPF_INVALID; ospfOf(S.sw).rid = a[0]; return []; }],
  ["passive-interface", "Suppress routing updates on an interface", function (S, a) {
    if (!a.length) return ["% Incomplete command."]; const O = ospfOf(S.sw);
    if (/^d/i.test(a[0])) { O.passiveDefault = true; O.active = []; return []; }
    const f = ifName(a, 0); if (!f || f.err) return OSPF_INVALID;
    if (O.passiveDefault) O.active = (O.active || []).filter(function (x) { return x !== f.name; }); else if (O.passive.indexOf(f.name) < 0) O.passive.push(f.name); return [];
  }],
  ["default-information", "Control distribution of default information", [["originate", "Distribute a default route", function (S) { ospfOf(S.sw).originate = true; return []; }]]],
  ["auto-cost", "Calculate OSPF interface cost according to bandwidth", [["reference-bandwidth", "Use reference bandwidth method to assign OSPF cost", function (S, a) {
    if (!a.length) return ["% Incomplete command."]; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 4294967) return OSPF_INVALID; ospfOf(S.sw).refBw = +a[0];
    return ["% OSPF: Reference bandwidth is changed.", "        Please ensure reference bandwidth is consistent across all routers."];
  }]]],
  ["no", "Negate a command or set its defaults", [
    ["network", "Enable routing on an IP network", function (S, a) { const O = ospfOf(S.sw); O.nets = O.nets.filter(function (x) { return !(x.net === a[0] && x.wild === a[1]); }); return []; }],
    ["router-id", "router-id for this OSPF process", function (S) { delete ospfOf(S.sw).rid; return []; }],
    ["passive-interface", "Suppress routing updates on an interface", function (S, a) {
      const O = ospfOf(S.sw); if (/^d/i.test(a[0] || "")) { O.passiveDefault = false; O.active = []; return []; }
      const f = ifName(a, 0); if (!f || f.err) return OSPF_INVALID;
      if (O.passiveDefault) { O.active = O.active || []; if (O.active.indexOf(f.name) < 0) O.active.push(f.name); } else O.passive = O.passive.filter(function (x) { return x !== f.name; }); return [];
    }],
    ["default-information", "Control distribution of default information", [["originate", "Distribute a default route", function (S) { delete ospfOf(S.sw).originate; return []; }]]],
    ["auto-cost", "Calculate OSPF interface cost according to bandwidth", [["reference-bandwidth", "Use reference bandwidth method to assign OSPF cost", function (S) { ospfOf(S.sw).refBw = 100; return []; }]]]]],
  ["do", "To run exec commands in config mode", function (S, a, raw) { const was = S.mode; S.mode = "priv"; const r = run(S, raw.replace(/^\s*do\s+/i, "")); S.mode = was; return r.lines; }],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from routing protocol configuration mode", function (S) { S.mode = "config"; return []; }]
];
/* is an interface passive: named, or everything is passive but it */
export function ospfPassive(O, n) { return O.passiveDefault ? (O.active || []).indexOf(n) < 0 : O.passive.indexOf(n) >= 0; }
/* show ip ospf neighbor / interface brief, show ip protocols: what the network has settled (live("ospf")) */
export function ospfShow(S, what) {
  const O = ospfOf(S.sw); if (!O) return what === "protocols" ? [] : [];
  const L = (S.live && S.live("ospf")) || { nbrs: [], ifs: [], rid: O.rid || "0.0.0.0" }, pad = function (x, n) { return (String(x) + " ".repeat(n)).slice(0, n); };
  if (what === "neighbor") return ["", "Neighbor ID     Pri   State           Dead Time   Address         Interface"].concat(L.nbrs.map(function (q) { return pad(q.rid, 16) + pad(q.pri, 6) + pad(q.state, 16) + pad("00:00:3" + (q.rid.length % 10), 12) + pad(q.ip, 16) + q.iface; }));
  if (what === "brief") return ["Interface    PID   Area            IP Address/Mask    Cost  State Nbrs F/C"].concat(L.ifs.map(function (f) { const len = f.mask.split(".").map(function (p) { return (+p).toString(2); }).join("").replace(/0/g, "").length; return pad(short(f.name).replace(/^Vlan/, "Vl"), 13) + pad(O.pid, 6) + pad(f.area, 16) + pad(f.ip + "/" + len, 19) + pad(f.cost, 6) + pad(f.passive ? "DOWN" : f.role === "BDR" ? "BDR" : f.role === "DROTHER" ? "DROTH" : "DR", 6) + f.full + "/" + f.nbrs; }));
  return ["Routing Protocol is \"ospf " + O.pid + "\"", "  Router ID " + L.rid, "  Number of areas in this router is 1. 1 normal 0 stub 0 nssa", "  Maximum path: 4", "  Routing for Networks:"].concat(O.nets.map(function (x) { return "    " + x.net + " " + x.wild + " area " + x.area; }),
    O.passiveDefault ? ["  Passive Interface(s):", "    (every interface but " + ((O.active || []).map(short).join(", ") || "none") + ")"] : O.passive.length ? ["  Passive Interface(s):"].concat(O.passive.map(function (n) { return "    " + n; })) : [], ["  Distance: (default is 110)"]);
}
/* ------------------------------------------------------------ first-hop redundancy: standby (Level 4; the owner, 15 November
   2026: the industry-standard standby commands, with VRRP named as the open standard doing the same job) */
/* standby <0-255> ip <virtual address> | priority <0-255> | preempt; no standby <group> [ip | priority | preempt] */
function standbyCmd(S, a, undo) {
  if (S.ifs.some(function (n) { return !isSvi(n) && !S.sw.ports[n].routed; })) return ["% Invalid input detected at '^' marker.", "  (a switch port is layer 2: standby goes on a VLAN interface or a routed port)"];
  if (!a.length) return ["% Incomplete command."]; if (!/^\d+$/.test(a[0]) || +a[0] > 255) return OSPF_INVALID;
  const g = String(+a[0]), what = (a[1] || "").toLowerCase();
  const each = function (f) { S.ifs.forEach(function (n) { const r = ifRec(S.sw, n); r.standby = r.standby || {}; r.standby[g] = r.standby[g] || {}; f(r.standby[g], r); if (!Object.keys(r.standby[g]).length) delete r.standby[g]; if (!Object.keys(r.standby).length) delete r.standby; }); return []; };
  if (undo) { if (!what) return each(function (G) { Object.keys(G).forEach(function (k) { delete G[k]; }); }); if (/^i/.test(what)) return each(function (G) { delete G.ip; }); if (/^pr[ie]/.test(what) && /^pri/.test(what)) return each(function (G) { delete G.pri; }); if (/^pre/.test(what)) return each(function (G) { delete G.preempt; }); return OSPF_INVALID; }
  if (!what) return ["% Incomplete command."];
  if (/^i/.test(what)) {
    if (!a[2]) return ["% Incomplete command."]; if (!ip4(a[2])) return OSPF_INVALID;
    const bad = S.ifs.find(function (n) { const r = ifRec(S.sw, n); return r.ip && r.mask && netOf3(r.ip, r.mask) !== netOf3(a[2], r.mask); });
    if (bad) return ["% Address " + a[2] + " in group " + g + " not within subnet on interface " + bad];
    return each(function (G) { G.ip = a[2]; });
  }
  if (/^pri/.test(what)) { if (!a[2]) return ["% Incomplete command."]; if (!/^\d+$/.test(a[2]) || +a[2] > 255) return OSPF_INVALID; return each(function (G) { G.pri = +a[2]; }); }
  if (/^pre/.test(what)) return each(function (G) { G.preempt = true; });
  return OSPF_INVALID;
}
const netOf3 = function (ip, mask) { const n = function (s) { return s.split(".").reduce(function (x, p) { return x * 256 + +p; }, 0); }, b = mask.split(".").map(function (p) { return (+p).toString(2); }).join("").replace(/0/g, "").length, v = n(ip); return v - v % Math.pow(2, 32 - b); };
/* show standby brief: each group on this switch, its state, who's active and standby, the virtual address (live("hsrp")) */
function standbyShow(S) {
  const L = (S.live && S.live("hsrp")) || [], pad = function (x, n) { return (String(x) + " ".repeat(n)).slice(0, n); };
  return ["                     P indicates configured to preempt.", "                     |", "Interface   Grp  Pri P State   Active          Standby         Virtual IP"].concat(L.map(function (q) {
    return pad(short(q.iface).replace(/^Vlan/, "Vl"), 12) + pad(q.grp, 5) + pad(q.pri, 4) + (q.preempt ? "P " : "  ") + pad(q.state, 8) + pad(q.active, 16) + pad(q.standby, 16) + (q.vip || "unknown");
  }));
}
const L3_OSPF_SHOW = [["ospf", "OSPF information", [["neighbor", "Neighbor list", function (S) { return ospfShow(S, "neighbor"); }], ["interface", "Interface information", [["brief", "Brief summary of interfaces", function (S) { return ospfShow(S, "brief"); }]]]]], ["protocols", "IP routing protocol process parameters and statistics", function (S) { return ospfShow(S, "protocols"); }]];
const L3_SHOW = addTo(SHOW, ["ip"], [["route", "IP routing table", function (S, a) { const T = l3Table(S.sw, (S.live && S.live("learned")) || []); if (a[0] && !/^o/i.test(a[0])) return OSPF_INVALID; return routeLines(a[0] ? T.filter(function (t) { return t.code === "O"; }) : T, S.sw.routing, S.sw.gateway); }, { sub: [["ospf", "Open Shortest Path First (OSPF)"]] }]].concat(L3_OSPF_SHOW)).concat([["standby", "Hot standby protocol information", [["brief", "Brief output", function (S) { return standbyShow(S); }]], { bare: function (S) { return standbyShow(S); } }]]);
const showIn = function (list, show) { return alter(list, ["show"], function (e) { e[2] = show; }); };
const L3_USER = showIn(EXEC_USER, L3_SHOW.filter(function (c) { return ["version", "clock", "history", "users", "ip", "interfaces", "system"].indexOf(c[0]) >= 0; }));
const L3_PRIV = showIn(EXEC_PRIV, L3_SHOW);
let L3_CONFIG = addTo(CONFIG, ["ip"], [
  ["routing", "Enable IP routing", function (S) { S.sw.routing = true; return []; }],
  ["route", "Establish static routes", function (S, a) { return l3RouteCmd(S, a, false); }, { sub: [["A.B.C.D", "Destination prefix"]] }]]);
L3_CONFIG = L3_CONFIG.concat([["router", "Enable a routing process", [["ospf", "Open Shortest Path First (OSPF)", function (S, a) {
  if (!a.length) return ["% Incomplete command."]; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 65535) return OSPF_INVALID;
  if (S.sw.ospf && S.sw.ospf.pid !== +a[0]) return ["% Only one OSPF process on this switch: OSPF " + S.sw.ospf.pid + " is already running"];
  S.sw.ospf = S.sw.ospf || { pid: +a[0], nets: [], passive: [], refBw: 100 }; S.mode = "router"; return [];
}, { sub: [["<1-65535>", "Process ID"]] }]]]]);
L3_CONFIG = addTo(L3_CONFIG, ["no"], [["router", "Enable a routing process", [["ospf", "Open Shortest Path First (OSPF)", function (S, a) { if (S.sw.ospf && (!a[0] || +a[0] === S.sw.ospf.pid)) delete S.sw.ospf; return []; }]]]]);
L3_CONFIG = addTo(L3_CONFIG, ["no", "ip"], [
  ["routing", "Enable IP routing", function (S) { S.sw.routing = false; return []; }],
  ["route", "Establish static routes", function (S, a) { return l3RouteCmd(S, a, true); }]]);
/* "switchport" on its own makes a routed port a switch port again; "no switchport" makes a switch port routed */
let L3_IFACE = bare(IFACE, ["switchport"], function (S) { physical(S).forEach(function (n) { const p = S.sw.ports[n]; p.routed = false; delete p.ip; delete p.mask; }); return S.ifs.some(isSvi) ? L3_INVALID : []; });
L3_IFACE = bare(L3_IFACE, ["no", "switchport"], function (S) { if (S.ifs.some(isSvi)) return L3_INVALID; physical(S).forEach(function (n) { S.sw.ports[n].routed = true; }); return []; });
/* an address on a routed port; on a switch port, the reason it can't take one */
L3_IFACE = wrap(L3_IFACE, ["ip", "address"], function (S, a, raw, was) {
  if (S.ifs.some(isSvi)) return was(S, a, raw);
  if (S.ifs.some(function (n) { return !S.sw.ports[n].routed; })) return ["% Invalid input detected at '^' marker.", "  (a switch port is layer 2: \"no switchport\" makes it a routed port first)"];
  if (a.length < 2) return ["% Incomplete command."]; if (!ip4(a[0]) || !isMask(a[1])) return L3_INVALID;
  S.ifs.forEach(function (n) { S.sw.ports[n].ip = a[0]; S.sw.ports[n].mask = a[1]; }); return [];
});
L3_IFACE = addTo(L3_IFACE, ["ip"], [["ospf", "OSPF interface commands", [
  ["cost", "Interface cost", function (S, a) { if (!a.length) return ["% Incomplete command."]; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 65535) return OSPF_INVALID; return ifSet(S, function (r) { r.ospfCost = +a[0]; }); }],
  ["priority", "Router priority", function (S, a) { if (!a.length) return ["% Incomplete command."]; if (!/^\d+$/.test(a[0]) || +a[0] > 255) return OSPF_INVALID; return ifSet(S, function (r) { r.ospfPri = +a[0]; }); }]]],
  ["mtu", "Set IP Maximum Transmission Unit", function (S, a) { if (!a.length) return ["% Incomplete command."]; if (!/^\d+$/.test(a[0]) || +a[0] < 68 || +a[0] > 9198) return ["% Invalid input detected at '^' marker.", "  (68 to 9198 bytes)"]; return ifSet(S, function (r) { r.mtu = +a[0]; }); }],
  /* DHCP relay: a client's broadcast that reaches this interface goes on, as a unicast from this interface's address, to each helper */
  ["helper-address", "Specify a destination address for UDP broadcasts", function (S, a) { if (!a.length) return ["% Incomplete command."]; if (!ip4(a[0])) return L3_INVALID; return helperSet(S, function (r) { r.helpers = r.helpers || []; if (r.helpers.indexOf(a[0]) < 0) r.helpers.push(a[0]); }); }, { sub: [["A.B.C.D", "IP destination address"]] }]]);
L3_IFACE = addTo(L3_IFACE, ["no", "ip"], [["ospf", "OSPF interface commands", [["cost", "Interface cost", function (S) { return ifSet(S, function (r) { delete r.ospfCost; }); }], ["priority", "Router priority", function (S) { return ifSet(S, function (r) { delete r.ospfPri; }); }]]],
  ["mtu", "Set IP Maximum Transmission Unit", function (S) { return ifSet(S, function (r) { delete r.mtu; }); }],
  ["helper-address", "Specify a destination address for UDP broadcasts", function (S, a) { return helperSet(S, function (r) { if (a.length && r.helpers) r.helpers = r.helpers.filter(function (h) { return h !== a[0]; }); if (!a.length || (r.helpers && !r.helpers.length)) delete r.helpers; }); }]]);
L3_IFACE = L3_IFACE.concat([["standby", "HSRP interface configuration commands", function (S, a) { return standbyCmd(S, a, false); }, { sub: [["<0-255>", "group number"]] }]]);
L3_IFACE = addTo(L3_IFACE, ["no"], [["standby", "HSRP interface configuration commands", function (S, a) { return standbyCmd(S, a, true); }]]);
L3_IFACE = wrap(L3_IFACE, ["no", "ip", "address"], function (S, a, raw, was) {
  if (S.ifs.some(isSvi)) return was(S, a, raw);
  S.ifs.forEach(function (n) { delete S.sw.ports[n].ip; delete S.sw.ports[n].mask; }); return [];
});
const L3_TREE = Object.assign({}, TREE, { user: L3_USER, priv: L3_PRIV, config: L3_CONFIG, if: L3_IFACE, ifrange: L3_IFACE, router: L3_ROUTER });
registerOS("l3switch", { bootUp: function (sw, n) { if (isSvi(n)) sviOf(sw, n).shutdown = false; else sw.ports[n].shutdown = false; }, tree: L3_TREE, prompts: { ifrange: "(config-if-range)#", vlan: "(config-vlan)#", router: "(config-router)#" },
  keys: CONFIG_KEYS.concat(["routing", "routes", "ospf"]), fresh: function () { return newSwitch({ l3: true }); }, config: runningConfig, image: "MSW-3900X Network Operating System, Version 4.2.1" });
