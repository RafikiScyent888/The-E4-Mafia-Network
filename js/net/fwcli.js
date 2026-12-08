/* The firewall's command line (FW-2110, our own unbranded security appliance: Level 5, work order 6), on the switch's parser (swcli.js):
   the same modes, help, Tab, abbreviations, saving and reload, with what a stateful firewall has of its own. Pure: no page code, tested
   under Node. The engine treats it as a router (its state has a router's shape: interfaces, routes, OSPF, access lists), so routing, OSPF
   and the drawings work as they do for the business routers; what makes it a firewall is how traffic crossing it is judged (fwVerdict):
   - an interface passes nothing until it's given a name (nameif) and a security level, 0 (untrusted) to 100 (trusted): "inside" is given
     100 and any other name 0, as the real thing does, and either can be changed;
   - traffic from a higher level to a lower one is let through; from a lower level to a higher one it's dropped; between two interfaces of
     the same level, dropped too unless same-security-traffic is permitted;
   - an access list applied in on an interface (access-group NAME in interface NAME) replaces that rule for what comes in there: first
     match wins, and anything it doesn't permit is denied at the end;
   - it keeps state: the reply to a TCP or UDP conversation it let through comes back by itself. ICMP is tracked only when the global
     policy inspects it (policy-map global_policy, class inspection_default, inspect icmp): out of the box a ping's reply is judged as a
     new conversation of its own, from the lower level to the higher, and dropped;
   - management: SSH only from the networks named on the interface named (ssh A.B.C.D MASK IFNAME), with local users (aaa authentication
     ssh console LOCAL) and keys (crypto key generate rsa); it answers on the interface a packet comes in by, never the far one.
   packet-tracer input ... walks one made-up packet through the firewall's own decisions, phase by phase, as on the real thing. */
import { CORE, registerOS, ospfShow } from "./swcli.js";
import { addrOf, rtStatus, routes as rtRoutesOf, lookup as rtLookup, aceMatch, PORT_WORDS } from "./rtcli.js";

const { CONFIG, EXEC_USER, EXEC_PRIV, SHOW, hashish, ip4, isMask } = CORE;
export const FW_PORTS = Array.from({ length: 8 }, function (_, i) { return "GigabitEthernet0/" + i; });
export const FW_MODEL = "FW-2110";
const IMAGE = "FW-2110 Security Appliance Software Version 4.2.1";
const inc = ["% Incomplete command."], bad = ["% Invalid input detected at '^' marker."];
const pad = function (s, n) { return (String(s) + " ".repeat(n)).slice(0, n); };
const n4 = function (s) { return s.split(".").reduce(function (a, p) { return a * 256 + +p; }, 0); };
const s4 = function (n) { return [24, 16, 8, 0].map(function (b) { return Math.floor(n / Math.pow(2, b)) % 256; }).join("."); };
const wildOf = function (m) { return s4(Math.pow(2, 32) - 1 - n4(m)); };
const maskOf = function (w) { return s4(Math.pow(2, 32) - 1 - n4(w)); };
const netOf = function (ip, m) { const b = m.split(".").map(function (p) { return (+p).toString(2); }).join("").replace(/0/g, "").length; return s4(n4(ip) - n4(ip) % Math.pow(2, 32 - b)); };
const pick = function (list, names) { return list.filter(function (c) { return names.indexOf(c[0]) >= 0; }); };
const has = function (list, name) { return list.find(function (c) { return c[0] === name; }); };
/* what the global policy inspects out of the box (the real default list, ICMP not among it) */
export const FW_INSPECT_DEFAULT = ["dns", "ftp", "h323", "ip-options", "netbios", "rsh", "rtsp", "skinny", "esmtp", "sqlnet", "sunrpc", "tftp", "sip", "xdmcp"];
const INSPECTABLE = FW_INSPECT_DEFAULT.concat(["icmp", "http", "pptp", "snmp"]);

/* a firewall fresh from its box: every port shut, without a name, a level or an address; nothing inspected but the default list */
export function newFirewall(o = {}) {
  const ifs = {};
  FW_PORTS.forEach(function (n) { ifs[n] = { desc: "", ip: null, mask: null, dhcp: false, shutdown: true, speed: "auto", duplex: "auto", nat: null, aclIn: null, aclOut: null, nameif: null, sec: null }; });
  return { os: "fw", model: FW_MODEL, hostname: "firewall", enableSecret: null, enablePassword: null, encrypt: false,
    con: { password: null, login: null }, vty: { password: null, login: null, transport: "none" }, users: {}, domain: null, rsa: 0, keyGen: 0, banner: null,
    ifs: ifs, subs: {}, routes: [], excluded: [], pools: {}, acls: {}, nat: [], statics: [], natPools: {}, lldp: false,
    sshAllow: [], inspect: FW_INSPECT_DEFAULT.slice(), sameSec: false,
    links: o.links || {}, mac: o.mac || "00a0.c9██.████", serial: "FW21██████", startup: null, uptime: o.uptime || "2 mins 4 secs" };
}
const FW_KEYS = ["hostname", "enableSecret", "enablePassword", "con", "vty", "users", "domain", "rsa", "keyGen", "banner", "ifs", "subs", "routes", "acls", "ospf", "sshAllow", "inspect", "sameSec", "ra"];   /* ra: remote access (Level 5, work order 8), made only when used */

/* ------------------------------------------------------------ the verdict */
/* the interface carrying a name (outside, inside, dmz) */
export function byName(r, nm) { return FW_PORTS.find(function (n) { return r.ifs[n] && r.ifs[n].nameif === nm; }) || null; }
/* an access list's verdict, a firewall's way: the first line that matches (ICMP lines can name the message: echo, echo-reply) */
export function fwAclVerdict(r, name, pk) {
  const L = r.acls[name]; if (!L) return { permit: true, line: null, missing: true };
  for (let i = 0; i < L.lines.length; i++) { const e = L.lines[i]; if (!e.remark && aceMatch(e, pk) && (!e.icmp || e.icmp === pk.icmp)) return { permit: e.action === "permit", line: i }; }
  return { permit: false, line: -1 };
}
/* what the firewall does with a packet crossing it from one interface to another (reply: the answer to a packet it let through the
   other way). Returns { ok, why, acl: [list, line] when a list decided } */
export function fwVerdict(r, inIf, outIf, pk, reply) {
  const fi = r.ifs[inIf], fo = r.ifs[outIf];
  if (!fi || !fo || !fi.nameif || !fo.nameif) return { ok: false, why: "nameif" };
  const p = pk.proto === "icmp" ? Object.assign({ icmp: reply ? "echo-reply" : "echo" }, pk) : pk;
  if (reply) {
    if (p.proto === "tcp" || p.proto === "udp") return { ok: true, why: "state" };   /* a conversation it's tracking */
    if (p.proto === "icmp" && (r.inspect || []).indexOf("icmp") >= 0) return { ok: true, why: "inspect" };
    const v = fwVerdict(r, outIf, inIf, Object.assign({}, p, { icmp: "echo-reply" }), false);   /* not tracked: judged as a new packet the other way */
    return Object.assign({}, v, { why: v.ok ? v.why : "untracked-" + v.why });
  }
  if (fi.aclIn && r.acls[fi.aclIn]) { const v = fwAclVerdict(r, fi.aclIn, p); return { ok: v.permit, why: v.permit ? "acl" : "acl-drop", acl: [fi.aclIn, v.line] }; }
  const a = fi.sec == null ? 0 : fi.sec, b = fo.sec == null ? 0 : fo.sec;
  if (a > b) return { ok: true, why: "level" };
  if (a === b) return r.sameSec ? { ok: true, why: "same" } : { ok: false, why: "same-level" };
  return { ok: false, why: "lower" };
}

/* ------------------------------------------------------------ access lists, a firewall's way */
/* an address: any (any4); host A; A MASK (a mask, not a wildcard) */
function addrSpec(a, i) {
  if (!a[i]) return null;
  if (/^any4?$/i.test(a[i])) return { spec: { ip: "0.0.0.0", wild: "255.255.255.255" }, used: 1 };
  if (/^host$/i.test(a[i])) return ip4(a[i + 1]) ? { spec: { ip: a[i + 1], wild: "0.0.0.0" }, used: 2 } : null;
  if (ip4(a[i]) && a[i + 1] && isMask(a[i + 1])) return { spec: { ip: netOf(a[i], a[i + 1]), wild: wildOf(a[i + 1]) }, used: 2 };
  return null;
}
function portSpec(a, i) {
  if (!a[i]) return { spec: null, used: 0 };
  const op = a[i].toLowerCase(), val = function (w) { if (w == null) return null; if (/^\d+$/.test(w) && +w <= 65535) return +w; return PORT_WORDS[w.toLowerCase()] || null; };
  if (op === "range") { const x = val(a[i + 1]), y = val(a[i + 2]); return x != null && y != null ? { spec: { op: "range", n: x, m: y }, used: 3 } : null; }
  if (/^(eq|neq|gt|lt)$/.test(op)) { const x = val(a[i + 1]); return x != null ? { spec: { op: op, n: x }, used: 2 } : null; }
  return { spec: null, used: 0 };
}
const ICMP_TYPES = ["echo", "echo-reply", "unreachable", "time-exceeded"];
/* access-list NAME extended permit|deny PROTO SRC [PORT] DST [PORT | icmp-type] */
export function parseFwAce(a) {
  const action = (a[0] || "").toLowerCase(); if (action !== "permit" && action !== "deny") return null;
  const proto = (a[1] || "").toLowerCase(); if (!/^(ip|tcp|udp|icmp)$/.test(proto)) return null;
  const s = addrSpec(a, 2); if (!s) return null;
  let i = 2 + s.used, sp = null;
  if (proto === "tcp" || proto === "udp") { const q = portSpec(a, i); if (!q) return null; sp = q.spec; i += q.used; }
  const d = addrSpec(a, i); if (!d) return null; i += d.used;
  let dp = null, icmp = null;
  if (proto === "tcp" || proto === "udp") { const q = portSpec(a, i); if (!q) return null; dp = q.spec; i += q.used; }
  if (proto === "icmp" && a[i] && ICMP_TYPES.indexOf(a[i].toLowerCase()) >= 0) { icmp = a[i].toLowerCase(); i++; }
  if (a[i] && /^log$/i.test(a[i])) i++;
  if (i !== a.length) return null;
  return { action: action, proto: proto, src: s.spec, dst: d.spec, sport: sp, port: dp, icmp: icmp };
}
const specText = function (s) { return s.wild === "255.255.255.255" ? "any" : s.wild === "0.0.0.0" ? "host " + s.ip : s.ip + " " + maskOf(s.wild); };
const NAMED = { 21: "ftp", 22: "ssh", 23: "telnet", 25: "smtp", 53: "domain", 80: "www", 123: "ntp", 161: "snmp", 443: "https", 514: "syslog" };
const portText = function (q) { const w = function (n) { return NAMED[n] || String(n); }; return q.op === "range" ? "range " + w(q.n) + " " + w(q.m) : q.op + " " + w(q.n); };
export function fwAceText(e) {
  if (e.remark) return "remark " + e.remark;
  if (e.std) return e.action + " " + specText(e.src);
  return [e.action, e.proto, specText(e.src)].concat(e.sport ? [portText(e.sport)] : [], [specText(e.dst)], e.port ? [portText(e.port)] : [], e.icmp ? [e.icmp] : []).join(" ");
}
/* a standard line (permit|deny and the addresses), for a split tunnel's networks */
const stdAce = function (w) {
  const act = (w[0] || "").toLowerCase(); if (act !== "permit" && act !== "deny") return null;
  const sp = addrSpec(w, 1); if (!sp || 1 + sp.used !== w.length) return null;
  return { action: act, proto: "ip", src: sp.spec, dst: { ip: "0.0.0.0", wild: "255.255.255.255" }, std: true };
};
function aclCmd(S, a, off) {
  const name = a[0]; if (!name) return inc;
  if (off) {
    if (!S.sw.acls[name]) return ["ERROR: access-list <" + name + "> does not exist"];
    if (a.length === 1) { delete S.sw.acls[name]; FW_PORTS.forEach(function (n) { if (S.sw.ifs[n].aclIn === name) S.sw.ifs[n].aclIn = null; }); return []; }
    const rest = a.slice(1), words = /^extended$/i.test(rest[0]) ? rest.slice(1) : /^line$/i.test(rest[0]) ? rest.slice(2).concat([]) : rest;
    if (/^line$/i.test(rest[0])) { const k = +rest[1] - 1, L = S.sw.acls[name].lines.filter(function (e) { return !e.remark; }); if (!(k >= 0 && k < L.length)) return ["ERROR: line " + rest[1] + " doesn't exist in access-list " + name]; S.sw.acls[name].lines.splice(S.sw.acls[name].lines.indexOf(L[k]), 1); return []; }
    if (/^remark$/i.test(rest[0])) { const t = rest.slice(1).join(" "); S.sw.acls[name].lines = S.sw.acls[name].lines.filter(function (e) { return !(e.remark && e.remark === t); }); return []; }
    const e = /^standard$/i.test(rest[0]) ? stdAce(rest.slice(1)) : parseFwAce(words); if (!e) return bad;   /* a standard line is taken out as it was typed, as an extended one is */
    const txt = fwAceText(e), L = S.sw.acls[name].lines, k = L.findIndex(function (x) { return !x.remark && fwAceText(x) === txt; });
    if (k < 0) return ["ERROR: Specified access-list entry does not exist"];
    L.splice(k, 1); return [];
  }
  const rest = a.slice(1);
  if (!rest.length) return inc;
  const A = S.sw.acls[name] = S.sw.acls[name] || { type: "fw", lines: [] };
  if (/^remark$/i.test(rest[0])) { const t = rest.slice(1).join(" "); if (!t) return inc; A.lines.push({ remark: t.slice(0, 100) }); return []; }
  let at = null, words = rest;
  if (/^line$/i.test(words[0])) { if (!/^\d+$/.test(words[1] || "")) return words[1] ? bad : inc; at = +words[1]; words = words.slice(2); }
  if (/^standard$/i.test(words[0] || "")) {   /* a standard list: addresses only, for a split tunnel's networks (Level 5, work order 8) */
    const act = (words[1] || "").toLowerCase(); if (act !== "permit" && act !== "deny") return words[1] ? bad : inc;
    const sp = addrSpec(words, 2); if (!sp) return words.length < 3 ? inc : bad; if (2 + sp.used !== words.length) return bad;
    const e = stdAce(words.slice(1));
    if (A.lines.some(function (x) { return !x.remark && fwAceText(x) === fwAceText(e); })) return ["WARNING: <" + name + "> found duplicate element"];
    A.lines.push(e); return [];
  }
  if (!/^extended$/i.test(words[0] || "")) return words.length ? ["% Invalid input detected at '^' marker.", "  (this firewall's lists are extended: access-list " + name + " extended permit|deny ...)"] : inc;
  if (words.length < 2) return inc;
  const e = parseFwAce(words.slice(1)); if (!e) return words.length < 5 ? inc : bad;
  const txt = fwAceText(e);
  if (A.lines.some(function (x) { return !x.remark && fwAceText(x) === txt; })) return ["WARNING: <" + name + "> found duplicate element"];
  if (at != null) { const real = A.lines.filter(function (x) { return !x.remark; }); const before = real[at - 1]; A.lines.splice(before ? A.lines.indexOf(before) : A.lines.length, 0, e); }
  else A.lines.push(e);
  return [];
}
function accessGroup(S, a, off) {
  /* access-group NAME in interface IFNAME */
  const name = a[0]; if (!name) return inc;
  if (!/^(in|out)$/i.test(a[1] || "")) return a[1] ? bad : inc;
  if (/^out$/i.test(a[1])) return ["% Invalid input detected at '^' marker.", "  (lists here are applied in, as traffic arrives: access-group " + name + " in interface <name>)"];
  if (!/^interface$/i.test(a[2] || "")) return a[2] ? bad : inc;
  const nm = a[3]; if (!nm) return inc;
  const n = byName(S.sw, nm); if (!n) return ["ERROR: '" + nm + "' is not a valid interface name"];
  if (off) { if (S.sw.ifs[n].aclIn === name) S.sw.ifs[n].aclIn = null; return []; }
  if (!S.sw.acls[name]) return ["ERROR: access-list <" + name + "> does not exist"];
  S.sw.ifs[n].aclIn = name; return [];
}

/* ------------------------------------------------------------ interfaces */
function fwName(a, i) {
  const t = (a[i] || "").toLowerCase(), m = /^(g|gi|gig|giga|gigab|gigabi|gigabit|gigabite|gigabitet|gigabiteth|gigabitethe|gigabitether|gigabitethern|gigabitetherne|gigabitethernet)(\d+\/\d+)?$/.exec(t);
  if (!m) return null; let num = m[2], used = 1; if (!num) { num = a[i + 1]; used = 2; }
  if (!num) return { err: "incomplete" };
  const n = "GigabitEthernet" + num; if (FW_PORTS.indexOf(n) < 0) return { err: "invalid" };
  return { name: n, used: used };
}
const ifRec = function (S) { return S.sw.ifs[S.ifs[0]]; };
const FW_IFACE = [
  ["nameif", "Assign name to interface", function (S, a) {
    if (!a.length) return inc; const nm = a[0];
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(nm)) return bad;
    const other = byName(S.sw, nm); if (other && other !== S.ifs[0]) return ["ERROR: Name \"" + nm + "\" is in use by interface " + other];
    const f = ifRec(S); f.nameif = nm;
    const lvl = nm.toLowerCase() === "inside" ? 100 : 0; f.sec = lvl;
    return ["INFO: Security level for \"" + nm + "\" set to " + lvl + " by default."];
  }],
  ["security-level", "Set the security level of the interface", function (S, a) { if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] > 100) return bad; ifRec(S).sec = +a[0]; return []; }, { sub: [["<0-100>", "Security level: 0 untrusted (outside), 100 trusted (inside)"]] }],
  ["ip", "Configure IP address", [["address", "Configure IP address", function (S, a) {
    if (a.length < 2) return inc; if (!ip4(a[0]) || !isMask(a[1])) return bad;
    const clash = FW_PORTS.find(function (n) { const f = S.sw.ifs[n]; return n !== S.ifs[0] && f.ip && f.mask && netOf(f.ip, f.mask) === netOf(a[0], f.mask); });
    if (clash) return ["ERROR: This address conflicts with another interface's network (" + clash + ")"];
    const f = ifRec(S); f.ip = a[0]; f.mask = a[1]; return [];
  }, { sub: [["A.B.C.D", "IP address, then its mask"]] }]]],
  ["description", "Interface specific description", function (S, a, raw) { const d = raw.replace(/^\s*\S+\s*/, ""); if (!d) return inc; ifRec(S).desc = d.slice(0, 200); return []; }],
  ["shutdown", "Shutdown the selected interface", function (S) { ifRec(S).shutdown = true; return []; }],
  ["speed", "Configure speed operation.", [["10", "Force 10 Mbps operation", function (S) { ifRec(S).speed = "10"; return []; }], ["100", "Force 100 Mbps operation", function (S) { ifRec(S).speed = "100"; return []; }], ["1000", "Force 1000 Mbps operation", function (S) { ifRec(S).speed = "1000"; return []; }], ["auto", "Enable AUTO speed configuration", function (S) { ifRec(S).speed = "auto"; return []; }]]],
  ["duplex", "Configure duplex operation.", [["full", "Force full duplex operation", function (S) { ifRec(S).duplex = "full"; return []; }], ["half", "Force half-duplex operation", function (S) { ifRec(S).duplex = "half"; return []; }], ["auto", "Enable AUTO duplex configuration", function (S) { ifRec(S).duplex = "auto"; return []; }]]],
  ["no", "Negate a command or set its defaults", [
    ["shutdown", "Shutdown the selected interface", function (S) { ifRec(S).shutdown = false; return []; }],
    ["nameif", "Assign name to interface", function (S) { const f = ifRec(S); FW_PORTS.forEach(function (n) { if (n === S.ifs[0]) S.sw.ifs[n].aclIn = null; }); f.nameif = null; f.sec = null; return []; }],
    ["security-level", "Set the security level of the interface", function (S) { ifRec(S).sec = 0; return []; }],
    ["ip", "Configure IP address", [["address", "Configure IP address", function (S) { const f = ifRec(S); f.ip = null; f.mask = null; return []; }]]],
    ["description", "Interface specific description", function (S) { ifRec(S).desc = ""; return []; }],
    ["speed", "Configure speed operation.", function (S) { ifRec(S).speed = "auto"; return []; }],
    ["duplex", "Configure duplex operation.", function (S) { ifRec(S).duplex = "auto"; return []; }]]],
  ["interface", "Select an interface to configure", null],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; S.ifs = null; return []; }],
  ["exit", "Exit from interface configuration mode", function (S) { S.mode = "config"; S.ifs = null; return []; }]
];

/* ------------------------------------------------------------ routing */
function routeCmd(S, a, off) {
  /* route IFNAME NET MASK GATEWAY [DISTANCE] */
  if (a.length < 4) return inc;
  const n = byName(S.sw, a[0]); if (!n) return ["ERROR: '" + a[0] + "' is not a valid interface name"];
  if (!ip4(a[1]) || !isMask(a[2]) || !ip4(a[3])) return bad;
  const ad = a[4] != null ? (/^\d+$/.test(a[4]) && +a[4] >= 1 && +a[4] <= 255 ? +a[4] : null) : 1; if (ad == null) return bad;
  const same = function (x) { return x.net === netOf(a[1], a[2]) && x.mask === a[2] && x.nh === a[3]; };
  S.sw.routes = S.sw.routes.filter(function (x) { return !same(x); });
  if (!off) S.sw.routes.push({ net: netOf(a[1], a[2]), mask: a[2], nh: a[3], ad: ad === 1 ? undefined : ad, ifname: a[0] });
  return [];
}
const FW_ROUTER = [
  ["network", "Enable OSPF on interfaces in a network", function (S, a) {
    if (a.length < 2) return inc; if (!ip4(a[0]) || !isMask(a[1])) return bad;
    if (!/^area$/i.test(a[2] || "")) return a[2] ? bad : inc; if (a[3] == null || !/^\d+$/.test(a[3])) return a[3] ? bad : inc;
    if (+a[3] !== 0) return ["% Invalid input detected at '^' marker.", "  (one area here: area 0, the backbone)"];
    const O = S.sw.ospf, x = { net: netOf(a[0], a[1]), wild: wildOf(a[1]), area: 0 };
    if (!O.nets.some(function (q) { return q.net === x.net && q.wild === x.wild; })) O.nets.push(x); return [];
  }, { sub: [["A.B.C.D", "Network address, then its mask (a mask, not a wildcard), then area 0"]] }],
  ["router-id", "Override configured router identifier", function (S, a) { if (!a.length) return inc; if (!ip4(a[0])) return bad; S.sw.ospf.rid = a[0]; return []; }],
  ["default-information", "Distribution of default information", [["originate", "Distribute a default route", function (S) { S.sw.ospf.originate = true; return []; }]]],
  ["log-adj-changes", "Log changes in the adjacency state", function () { return []; }],
  ["no", "Negate a command or set its defaults", [
    ["network", "Enable OSPF on interfaces in a network", function (S, a) { if (a.length < 2 || !ip4(a[0]) || !isMask(a[1])) return a.length < 2 ? inc : bad; const net = netOf(a[0], a[1]), w = wildOf(a[1]); S.sw.ospf.nets = S.sw.ospf.nets.filter(function (q) { return !(q.net === net && q.wild === w); }); return []; }],
    ["router-id", "Override configured router identifier", function (S) { delete S.sw.ospf.rid; return []; }],
    ["default-information", "Distribution of default information", [["originate", "Distribute a default route", function (S) { delete S.sw.ospf.originate; return []; }]]]]],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from routing protocol configuration mode", function (S) { S.mode = "config"; return []; }]
];
/* the global policy: what's inspected (policy-map global_policy, class inspection_default, inspect PROTOCOL) */
const inspectSub = INSPECTABLE.map(function (p) { return [p, "Inspect " + p.toUpperCase() + " (track its conversations, let its replies back)"]; });
const FW_PMAPC = [
  ["inspect", "Protocol inspection services", function (S, a) { if (!a.length) return inc; const p = a[0].toLowerCase(); if (INSPECTABLE.indexOf(p) < 0) return bad; if (S.sw.inspect.indexOf(p) < 0) S.sw.inspect.push(p); return []; }, { sub: inspectSub }],
  ["no", "Negate a command or set its defaults", [["inspect", "Protocol inspection services", function (S, a) { if (!a.length) return inc; const p = a[0].toLowerCase(); S.sw.inspect = S.sw.inspect.filter(function (q) { return q !== p; }); return []; }]]],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from class action configuration mode", function (S) { S.mode = "pmap"; return []; }]
];
const FW_PMAP = [
  ["class", "Policy criteria", function (S, a) { if (!a.length) return inc; if (a[0] !== "inspection_default") return ["ERROR: class-map " + a[0] + " doesn't exist"]; S.mode = "pmapc"; return []; }, { sub: [["inspection_default", "The default class: the conversations the policy inspects"]] }],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from MPF policy map configuration mode", function (S) { S.mode = "config"; return []; }]
];

/* ------------------------------------------------------------ global configuration */
const sshCmd = function (S, a, off) {
  if (/^timeout$/i.test(a[0] || "")) return a[1] && /^\d+$/.test(a[1]) ? [] : a[1] ? bad : inc;
  if (/^version$/i.test(a[0] || "")) return a[1] === "2" ? [] : a[1] ? bad : inc;
  if (a.length < 3) return inc; if (!ip4(a[0]) || !isMask(a[1])) return bad;
  const n = byName(S.sw, a[2]); if (!n) return ["ERROR: '" + a[2] + "' is not a valid interface name"];
  const x = { net: netOf(a[0], a[1]), mask: a[1], ifname: a[2] }, same = function (q) { return q.net === x.net && q.mask === x.mask && q.ifname === x.ifname; };
  S.sw.sshAllow = S.sw.sshAllow.filter(function (q) { return !same(q); }); if (!off) S.sw.sshAllow.push(x);
  S.sw.vty.transport = S.sw.sshAllow.length ? "ssh" : "none"; return [];
};
/* ------------------------------------------------------------ remote access (Level 5, work order 8) */
const RA = function (S) { return S.sw.ra || (S.sw.ra = { pools: {}, web: { on: [], client: false, list: false }, gps: {}, tgs: {}, users: {} }); };
const back = function (S) { S.mode = "config"; return []; }, endm = function (S) { S.mode = "priv"; return []; };
const FW_WEBVPN = [
  ["enable", "Enable WebVPN on an interface", function (S, a) { if (!a.length) return inc; if (!byName(S.sw, a[0])) return ["ERROR: '" + a[0] + "' is not a valid interface name"]; const W = RA(S).web; if (W.on.indexOf(a[0]) < 0) W.on.push(a[0]); return ["INFO: WebVPN and DTLS are enabled on '" + a[0] + "'."]; }, { sub: [["WORD", "The interface's name"]] }],
  ["client", "Configure the secure client", [["enable", "Enable the secure client on the interfaces WebVPN runs on", function (S) { RA(S).web.client = true; return []; }]]],
  ["tunnel-group-list", "Show the list of connection groups on the login page", [["enable", "Enable the list", function (S) { RA(S).web.list = true; return []; }]]],
  ["no", "Negate a command or set its defaults", [["enable", "Enable WebVPN on an interface", function (S, a) { const W = RA(S).web; W.on = W.on.filter(function (n) { return n !== a[0]; }); return []; }], ["client", "Configure the secure client", [["enable", "Enable the secure client", function (S) { RA(S).web.client = false; return []; }]]], ["tunnel-group-list", "Show the list of connection groups", [["enable", "Enable the list", function (S) { RA(S).web.list = false; return []; }]]]]],
  ["exit", "Exit from the WebVPN configuration mode", back], ["end", "Exit from configure mode", endm]];
const gpOf = function (S) { return RA(S).gps[S.gp]; };
const FW_GPATTR = [
  ["vpn-tunnel-protocol", "Set the VPN tunnelling protocols this group may use", [["ssl-client", "The secure client (SSL/DTLS)", function (S) { gpOf(S).proto = "ssl-client"; return []; }], ["ikev2", "IKE version 2", function (S) { gpOf(S).proto = "ikev2"; return []; }]]],
  ["split-tunnel-policy", "Select which traffic goes through the tunnel", [["tunnelall", "Tunnel everything", function (S) { gpOf(S).split = "tunnelall"; return []; }], ["tunnelspecified", "Tunnel only the networks in the split-tunnel list", function (S) { gpOf(S).split = "tunnelspecified"; return []; }], ["excludespecified", "Tunnel everything but the networks in the list", function (S) { gpOf(S).split = "excludespecified"; return []; }]]],
  ["split-tunnel-network-list", "The access list naming the split tunnel's networks", [["value", "A standard access list's name", function (S, a) { if (!a.length) return inc; const A = S.sw.acls[a[0]]; if (!A) return ["ERROR: access-list <" + a[0] + "> does not exist"]; if (!A.lines.every(function (e) { return e.remark || e.std; })) return ["ERROR: the split tunnel's list must be a standard access-list"]; gpOf(S).list = a[0]; return []; }], ["none", "No list", function (S) { gpOf(S).list = null; return []; }]]],
  ["dns-server", "The DNS servers given to the group's clients", [["value", "Up to four addresses", function (S, a) { if (!a.length) return inc; if (!a.every(ip4)) return bad; gpOf(S).dns = a.slice(0, 4); return []; }], ["none", "No DNS servers", function (S) { gpOf(S).dns = []; return []; }]]],
  ["exit", "Exit from the group policy attributes", back], ["end", "Exit from configure mode", endm]];
const tgOf = function (S) { return RA(S).tgs[S.tg]; };
const FW_TGGEN = [
  ["address-pool", "The address pool the group's clients take addresses from", function (S, a) { if (!a.length) return inc; if (!RA(S).pools[a[0]]) return ["ERROR: IP address pool " + a[0] + " doesn't exist"]; tgOf(S).pool = a[0]; return []; }, { sub: [["WORD", "Pool name"]] }],
  ["default-group-policy", "The group policy the group's clients get", function (S, a) { if (!a.length) return inc; if (!RA(S).gps[a[0]]) return ["ERROR: group-policy " + a[0] + " doesn't exist"]; tgOf(S).gp = a[0]; return []; }, { sub: [["WORD", "Group policy name"]] }],
  ["exit", "Exit from the tunnel group's general attributes", back], ["end", "Exit from configure mode", endm]];
const FW_TGWEB = [
  ["group-alias", "The name the group goes by on the client's list", function (S, a) { if (!a.length) return inc; const T = tgOf(S); T.alias = a[0]; T.aliasOn = /^enable$/i.test(a[1] || ""); return []; }, { sub: [["WORD", "Alias, then enable"]] }],
  ["exit", "Exit from the tunnel group's WebVPN attributes", back], ["end", "Exit from configure mode", endm]];
const uOf = function (S) { const U = RA(S).users; return U[S.u] || (U[S.u] = { gp: null, service: null }); };
const FW_UATTR = [
  ["vpn-group-policy", "The group policy this user gets", function (S, a) { if (!a.length) return inc; if (!RA(S).gps[a[0]]) return ["ERROR: group-policy " + a[0] + " doesn't exist"]; uOf(S).gp = a[0]; return []; }],
  ["service-type", "What this user may do", [["remote-access", "Only remote access (the VPN): no management of this firewall", function (S) { uOf(S).service = "remote-access"; return []; }], ["admin", "Manage the firewall and use remote access", function (S) { uOf(S).service = "admin"; return []; }]]],
  ["exit", "Exit from the user's attributes", back], ["end", "Exit from configure mode", endm]];
const FW_CONFIG = pick(CONFIG, ["hostname", "banner", "do", "end", "exit"]).concat([
  ["enable", "Configure password for the enable command", [["password", "Assign the privileged level password", function (S, a) { if (!a.length) return inc; if (a[0].length < 3) return ["ERROR: Password must be at least 3 characters"]; S.sw.enablePassword = "$1$Rk3T$" + hashish(a[0]); return []; }]]],
  ["username", "Configure user authentication local database", function (S, a) {
    if (/^attributes$/i.test(a[1] || "")) { if (!S.sw.users[a[0]]) return ["ERROR: User " + a[0] + " doesn't exist"]; S.mode = "uattr"; S.u = a[0]; return []; }   /* a user's own settings (Level 5, work order 8) */
    if (a.length < 3 || !/^password$/i.test(a[1])) return a.length < 3 ? inc : bad;
    S.sw.users[a[0]] = "$1$Rk3T$" + hashish(a[2]); return [];
  }, { sub: [["WORD", "Username, then password <password> [privilege <0-15>]"]] }],
  ["aaa", "Enable, disable, or view user authentication, authorization and accounting", [["authentication", "Enable or disable user authentication", [["ssh", "SSH connections", [["console", "Use these servers for SSH logins", function (S, a) { if (!a.length) return inc; if (a[0] !== "LOCAL") return ["ERROR: server group " + a[0] + " doesn't exist (LOCAL is the local user database)"]; S.sw.vty.login = "local"; return []; }, { sub: [["LOCAL", "The local user database (username ... password ...)"]] }]]]]]]],
  ["crypto", "Configure IPSec, ISAKMP, Certification authority, key", [["key", "Long term key operations", [["generate", "Generate new keys", [["rsa", "Generate RSA keys", function (S, a) {
    const m = a.join(" ").match(/modulus\s+(\d+)/i), bits = m ? +m[1] : 2048;
    if ([512, 768, 1024, 2048, 4096].indexOf(bits) < 0) return ["ERROR: Invalid key modulus: 512, 768, 1024, 2048 or 4096"];
    const had = !!S.sw.rsa; S.sw.rsa = bits; S.sw.keyGen = (S.sw.keyGen || 0) + 1;
    return (had ? ["WARNING: You have a RSA keypair already defined named <Default-RSA-Key>.", "", "Do you really want to replace them? [yes/no]: yes"] : ["INFO: The name for the keys will be: <Default-RSA-Key>"]).concat(["Keypair generation process begin. Please wait..."]);
  }, { sub: [["modulus", "Key size: modulus 2048"]] }]]]]]]],
  ["ssh", "Configure SSH options", function (S, a) { return sshCmd(S, a, false); }, { sub: [["A.B.C.D", "Network allowed to manage the firewall over SSH, then its mask, then the interface's name"], ["timeout", "Idle minutes before a session closes"], ["version", "SSH version"]] }],
  ["interface", "Select an interface to configure", function (S, a) {
    if (!a.length) return inc; const f = fwName(a, 0); if (!f) return bad; if (f.err === "incomplete") return inc; if (f.err) return bad;
    S.mode = "if"; S.ifs = [f.name]; return [];
  }, { sub: [["GigabitEthernet", "GigabitEthernet IEEE 802.3z"]] }],
  ["route", "Configure a static route for an interface", function (S, a) { return routeCmd(S, a, false); }, { sub: [["WORD", "The way-out interface's name, then network, mask, gateway (and a distance)"]] }],
  ["router", "Enable a routing process", [["ospf", "Start OSPF routing process", function (S, a) {
    if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 65535) return bad;
    if (S.sw.ospf && S.sw.ospf.pid !== +a[0]) return ["ERROR: OSPF process " + S.sw.ospf.pid + " is already running"];
    S.sw.ospf = S.sw.ospf || { pid: +a[0], nets: [], passive: [], refBw: 100 }; S.mode = "router"; return [];
  }, { sub: [["<1-65535>", "Process ID"]] }]]],
  ["access-list", "Configure an access control element", function (S, a) { return aclCmd(S, a, false); }, { sub: [["WORD", "Access list name, then extended permit|deny ... (or remark)"]] }],
  ["access-group", "Bind an access-list to an interface to filter traffic", function (S, a) { return accessGroup(S, a, false); }, { sub: [["WORD", "Access list name, then in interface <name>"]] }],
  ["policy-map", "Configure MPF Policy Map", function (S, a) { if (!a.length) return inc; if (a[0] !== "global_policy") return ["ERROR: only the global policy (global_policy) is set up on this firewall"]; S.mode = "pmap"; return []; }, { sub: [["global_policy", "The policy applied to every interface"]] }],
  ["same-security-traffic", "Configure same security traffic", [["permit", "Permit communication between interfaces with equal security levels", [["inter-interface", "Permit communication between different interfaces with the same security level", function (S) { S.sw.sameSec = true; return []; }]]]]],
  /* remote access (Level 5, work order 8): an address pool, the web VPN service, group policies, tunnel groups */
  ["ip", "Configure IP address pools", [["local", "Configure a local address pool", [["pool", "Configure IP pool", function (S, a) {
    if (a.length < 2) return inc; const m = /^(\d+\.\d+\.\d+\.\d+)-(\d+\.\d+\.\d+\.\d+)$/.exec(a[1]); if (!m || !ip4(m[1]) || !ip4(m[2])) return ["ERROR: Invalid IP address range " + a[1]];
    if (n4(m[2]) < n4(m[1])) return ["ERROR: Invalid IP address range " + a[1]]; let mask = "255.255.255.0"; if (a[2]) { if (!/^mask$/i.test(a[2]) || !a[3]) return a[3] ? bad : inc; if (!isMask(a[3])) return bad; mask = a[3]; }
    RA(S).pools[a[0]] = { start: m[1], end: m[2], mask: mask }; return [];
  }, { sub: [["WORD", "Pool name, then first-last, then mask <mask>"]] }]]]]],
  ["webvpn", "Configure the WebVPN service", function (S) { RA(S); S.mode = "webvpn"; return []; }],
  ["group-policy", "Configure or remove a group policy", function (S, a) {
    if (a.length < 2) return inc; const G = RA(S).gps;
    if (/^internal$/i.test(a[1])) { if (!G[a[0]]) G[a[0]] = { proto: null, split: "tunnelall", list: null, dns: [] }; return []; }
    if (/^attributes$/i.test(a[1])) { if (!G[a[0]]) return ["ERROR: group-policy " + a[0] + " doesn't exist"]; S.mode = "gpattr"; S.gp = a[0]; return []; }
    return bad;
  }, { sub: [["WORD", "Group policy name, then internal or attributes"]] }],
  ["tunnel-group", "Create and manage the database of connection specific records", function (S, a) {
    if (a.length < 2) return inc; const T = RA(S).tgs;
    if (/^type$/i.test(a[1])) { if (!a[2]) return inc; if (!/^remote-access$/i.test(a[2])) return ["ERROR: only remote-access tunnel groups are set up on this firewall"]; if (!T[a[0]]) T[a[0]] = { pool: null, gp: null, alias: null, aliasOn: false }; return []; }
    if (!T[a[0]]) return ["ERROR: tunnel-group " + a[0] + " doesn't exist"];
    if (/^general-attributes$/i.test(a[1])) { S.mode = "tggen"; S.tg = a[0]; return []; }
    if (/^webvpn-attributes$/i.test(a[1])) { S.mode = "tgweb"; S.tg = a[0]; return []; }
    return bad;
  }, { sub: [["WORD", "Tunnel group name, then type remote-access, general-attributes or webvpn-attributes"]] }],
  ["no", "Negate a command or set its defaults", pick(has(CONFIG, "no")[2], ["hostname", "banner"]).concat([
    ["enable", "Configure password for the enable command", [["password", "Assign the privileged level password", function (S) { S.sw.enablePassword = null; return []; }]]],
    ["username", "Configure user authentication local database", function (S, a) { if (!a.length) return inc; delete S.sw.users[a[0]]; return []; }],
    ["aaa", "Enable, disable, or view user authentication, authorization and accounting", [["authentication", "Enable or disable user authentication", [["ssh", "SSH connections", [["console", "Use these servers for SSH logins", function (S) { S.sw.vty.login = null; return []; }]]]]]]],
    ["ssh", "Configure SSH options", function (S, a) { return sshCmd(S, a, true); }],
    ["route", "Configure a static route for an interface", function (S, a) { return routeCmd(S, a, true); }],
    ["router", "Enable a routing process", [["ospf", "Start OSPF routing process", function (S) { delete S.sw.ospf; return []; }]]],
    ["access-list", "Configure an access control element", function (S, a) { return aclCmd(S, a, true); }],
    ["access-group", "Bind an access-list to an interface to filter traffic", function (S, a) { return accessGroup(S, a, true); }],
    ["same-security-traffic", "Configure same security traffic", [["permit", "Permit communication between interfaces with equal security levels", [["inter-interface", "Permit communication between different interfaces with the same security level", function (S) { S.sw.sameSec = false; return []; }]]]]],
    ["ip", "Configure IP address pools", [["local", "Configure a local address pool", [["pool", "Configure IP pool", function (S, a) { if (!a.length) return inc; if (S.sw.ra) delete S.sw.ra.pools[a[0]]; return []; }]]]]],
    ["group-policy", "Configure or remove a group policy", function (S, a) { if (!a.length) return inc; if (S.sw.ra) delete S.sw.ra.gps[a[0]]; return []; }],
    ["tunnel-group", "Create and manage the database of connection specific records", function (S, a) { if (!a.length) return inc; if (S.sw.ra) delete S.sw.ra.tgs[a[0]]; return []; }]
  ])]
]);
/* sub-modes take the global commands that move you elsewhere, as the real thing does */
FW_IFACE[FW_IFACE.findIndex(function (c) { return c[0] === "interface"; })] = has(FW_CONFIG, "interface");
[FW_IFACE, FW_ROUTER, FW_PMAP, FW_PMAPC].forEach(function (t) { t[t.findIndex(function (c) { return c[0] === "do"; })] = has(FW_CONFIG, "do"); });
[FW_WEBVPN, FW_GPATTR, FW_TGGEN, FW_TGWEB, FW_UATTR].forEach(function (t) { t.push(has(FW_CONFIG, "do")); });

/* ------------------------------------------------------------ the show outputs */
const nameOf = function (r, n) { return (r.ifs[n] && r.ifs[n].nameif) || n; };
function fwBrief(r, live) {
  const L = [pad("Interface", 27) + pad("IP-Address", 16) + "OK? " + pad("Method", 7) + pad("Status", 22) + "Protocol"];
  FW_PORTS.forEach(function (n) { const f = r.ifs[n], s = rtStatus(r, n); L.push(pad(n, 27) + pad(f.ip || "unassigned", 16) + "YES " + pad(f.ip ? "manual" : "unset", 7) + pad(s[0], 22) + s[1]); });
  return L;
}
function fwNameif(r) {
  return [pad("Interface", 25) + pad("Name", 25) + "Security"].concat(FW_PORTS.filter(function (n) { return r.ifs[n].nameif; }).map(function (n) { const f = r.ifs[n]; return pad(n, 25) + pad(f.nameif, 23) + String(f.sec == null ? 0 : f.sec).padStart(5); }));
}
function fwRoutes(r, live) {
  const T = rtRoutesOf(r, live).filter(function (t) { return t.iface; }), L = ["Codes: L - local, C - connected, S - static, R - RIP, M - mobile, B - BGP", "       D - EIGRP, EX - EIGRP external, O - OSPF, IA - OSPF inter area", "       N1 - OSPF NSSA external type 1, N2 - OSPF NSSA external type 2", "       E1 - OSPF external type 1, E2 - OSPF external type 2, V - VPN", "       * - candidate default, U - per-user static route", ""];
  const d = T.find(function (t) { return t.net === "0.0.0.0" && t.mask === "0.0.0.0"; });
  L.push(d ? "Gateway of last resort is " + d.nh + " to network 0.0.0.0" : "Gateway of last resort is not set", "");
  T.slice().sort(function (a, b) { return n4(a.net) - n4(b.net) || (a.code === "L") - (b.code === "L"); }).forEach(function (t) {
    const code = (t.code + (t.ext ? " " + t.ext : "")).replace(/^O\* E2$/, "O*E2"), via = t.code === "C" || t.code === "L" ? " is directly connected, " + nameOf(r, t.iface) : t.code === "V" ? " connected by VPN (advertised), " + nameOf(r, t.iface) : " [" + (t.ad != null ? t.ad : 110) + "/" + (t.metric || 0) + "] via " + t.nh + ", 0:12:31, " + nameOf(r, t.iface);
    L.push(pad(code, 9) + t.net + " " + t.mask + via);
  });
  return L;
}
function fwAcls(r, only, live) {
  const hits = (live && live("hits")) || {}, L = ["access-list cached ACL log flows: total 0, denied 0 (deny-flow-max 4096)", "            alert-interval 300"];
  Object.keys(r.acls).filter(function (k) { return !only || k === only; }).forEach(function (k) {
    const A = r.acls[k], real = A.lines.filter(function (e) { return !e.remark; });
    L.push("access-list " + k + "; " + real.length + " elements; name hash: 0x" + hashish(k).slice(0, 8));
    let n = 0; A.lines.forEach(function (e, i) { if (e.remark) { L.push("access-list " + k + " line " + (n + 1) + " remark " + e.remark); return; } n++; L.push("access-list " + k + " line " + n + (e.std ? " standard " : " extended ") + fwAceText(e).replace(/^(permit|deny) /, "$1 ") + " (hitcnt=" + ((hits[k] && hits[k][i]) || 0) + ") 0x" + hashish(k + i).slice(0, 8)); });
  });
  return L;
}
function fwConn(r, live) {
  const C = (live && live("conns")) || [], uniq = []; C.forEach(function (c) { if (!uniq.some(function (u) { return u.k === c.k; })) uniq.push(c); });
  return [uniq.length + " in use, " + Math.max(uniq.length, 3) + " most used"].concat(uniq.slice(-12).map(function (c) {
    return c.proto.toUpperCase() + " " + c.outN + " " + c.out + " " + c.inN + " " + c.in + ", idle 0:00:0" + (c.k.length % 10) + ", bytes " + (c.bytes || 0) + ", flags " + (c.proto === "tcp" ? "UIO" : "");
  }));
}
function fwRunning(r, startup) {
  const L = [": Saved", ":", ": Hardware:   " + FW_MODEL + ", 8192 MB RAM, CPU 4 cores, 8 x 1000BASE-T", ":", "FW Version 4.2.1", "!", "hostname " + r.hostname];
  if (r.enablePassword) L.push("enable password ***** pbkdf2");
  L.push("names", "!");
  FW_PORTS.forEach(function (n) {
    const f = r.ifs[n]; L.push("interface " + n);
    if (f.desc) L.push(" description " + f.desc);
    if (f.speed !== "auto") L.push(" speed " + f.speed);
    if (f.duplex !== "auto") L.push(" duplex " + f.duplex);
    if (f.shutdown) L.push(" shutdown");
    L.push(f.nameif ? " nameif " + f.nameif : " no nameif", f.nameif ? " security-level " + (f.sec == null ? 0 : f.sec) : " no security-level", f.ip ? " ip address " + f.ip + " " + f.mask : " no ip address", "!");
  });
  if (r.banner != null) L.push("banner motd " + String(r.banner).split("\n").join("\nbanner motd "));
  if (r.sameSec) L.push("same-security-traffic permit inter-interface");
  Object.keys(r.acls).forEach(function (k) { r.acls[k].lines.forEach(function (e) { L.push("access-list " + k + (e.remark ? " remark " + e.remark : (e.std ? " standard " : " extended ") + fwAceText(e))); }); });
  FW_PORTS.forEach(function (n) { const f = r.ifs[n]; if (f.aclIn && f.nameif) L.push("access-group " + f.aclIn + " in interface " + f.nameif); });
  const X = r.ra;   /* remote access (Level 5, work order 8) */
  if (X) Object.keys(X.pools).forEach(function (k) { const P = X.pools[k]; L.push("ip local pool " + k + " " + P.start + "-" + P.end + " mask " + P.mask); });
  if (r.ospf) { L.push("router ospf " + r.ospf.pid); if (r.ospf.rid) L.push(" router-id " + r.ospf.rid); r.ospf.nets.forEach(function (x) { L.push(" network " + x.net + " " + maskOf(x.wild) + " area " + x.area); }); L.push(" log-adj-changes"); if (r.ospf.originate) L.push(" default-information originate"); L.push("!"); }
  r.routes.forEach(function (x) { L.push("route " + x.ifname + " " + x.net + " " + x.mask + " " + x.nh + " " + (x.ad || 1)); });
  Object.keys(r.users).forEach(function (u) { L.push("username " + u + " password ***** pbkdf2 privilege 15"); });
  if (r.vty.login === "local") L.push("aaa authentication ssh console LOCAL");
  r.sshAllow.forEach(function (x) { L.push("ssh " + x.net + " " + x.mask + " " + x.ifname); });
  L.push("ssh timeout 5", "ssh version 2");
  if (X) {
    if (X.web.on.length || X.web.client || X.web.list) { L.push("webvpn"); X.web.on.forEach(function (n) { L.push(" enable " + n); }); if (X.web.client) L.push(" client enable"); if (X.web.list) L.push(" tunnel-group-list enable"); }
    Object.keys(X.gps).forEach(function (k) { const G = X.gps[k]; L.push("group-policy " + k + " internal", "group-policy " + k + " attributes"); if (G.dns.length) L.push(" dns-server value " + G.dns.join(" ")); if (G.proto) L.push(" vpn-tunnel-protocol " + G.proto); if (G.split !== "tunnelall") L.push(" split-tunnel-policy " + G.split); if (G.list) L.push(" split-tunnel-network-list value " + G.list); });
    Object.keys(X.users).forEach(function (u) { const U = X.users[u]; if (!r.users[u] || (!U.gp && !U.service)) return; L.push("username " + u + " attributes"); if (U.gp) L.push(" vpn-group-policy " + U.gp); if (U.service) L.push(" service-type " + U.service); });
    Object.keys(X.tgs).forEach(function (k) { const T = X.tgs[k]; L.push("tunnel-group " + k + " type remote-access"); if (T.pool || T.gp) { L.push("tunnel-group " + k + " general-attributes"); if (T.pool) L.push(" address-pool " + T.pool); if (T.gp) L.push(" default-group-policy " + T.gp); } if (T.alias) L.push("tunnel-group " + k + " webvpn-attributes", " group-alias " + T.alias + (T.aliasOn ? " enable" : "")); });
  }
  L.push("!", "policy-map global_policy", " class inspection_default");
  r.inspect.forEach(function (p) { L.push("  inspect " + p); });
  L.push("!", "service-policy global_policy global", ": end");
  return L;
}
/* remote access, as the firewall shows it (Level 5, work order 8) */
function vpnSessions(S) {
  const C = (S.live && S.live("vpn")) || [], L = [""];
  if (!C.length) return ["INFO: There are presently no active sessions"];
  L.push("Session Type: SSL Client", "");
  C.forEach(function (c, i) { L.push(pad("Username     : " + c.user, 39) + "Index        : " + (i + 1), pad("Assigned IP  : " + c.ip, 39) + "Public IP    : " + c.pub, "Protocol     : SSL-Tunnel DTLS-Tunnel", "Encryption   : SSL-Tunnel: (1)AES-GCM-256  DTLS-Tunnel: (1)AES-GCM-256", "Hashing      : SSL-Tunnel: (1)SHA384  DTLS-Tunnel: (1)SHA384", pad("Group Policy : " + (c.gp || "DfltGrpPolicy"), 39) + "Tunnel Group : " + c.tg, "Login Time   : 10:42:07 UTC Tue Dec 1 2026", "Duration     : 0h:04m:12s", ""); });
  return L;
}
function vpnSummary(S) {
  const n = ((S.live && S.live("vpn")) || []).length;
  return ["---------------------------------------------------------------------------", "VPN Session Summary", "---------------------------------------------------------------------------", "                               Active : Cumulative : Peak Concur", "                             --------------------------------------", "Secure Client (SSL/DTLS)    :      " + n + " :          " + n + " :           " + n, "---------------------------------------------------------------------------", "Total Active and Inactive   :      " + n, "Device Total VPN Capacity   :    250"];
}
function poolShow(S, a) {
  const X = S.sw.ra, P = X && a[0] && X.pools[a[0]]; if (!a[0]) return inc; if (!P) return ["ERROR: Pool <" + a[0] + "> does not exist"];
  const used = ((S.live && S.live("vpn")) || []).map(function (c) { return c.ip; }).filter(function (ip) { return n4(ip) >= n4(P.start) && n4(ip) <= n4(P.end); }), size = n4(P.end) - n4(P.start) + 1;
  return [pad("Begin", 16) + pad("End", 16) + pad("Mask", 16) + pad("Free", 9) + pad("Held", 9) + "In use", pad(P.start, 16) + pad(P.end, 16) + pad(P.mask, 16) + pad(String(size - used.length), 9) + pad("0", 9) + used.length, "", "In use addresses:"].concat(used.length ? used : ["(none)"]);
}
/* show running-config [KEYWORD]: just the lines for that feature */
function runSection(r, kw) {
  const L = fwRunning(r), out = []; let on = false;
  L.forEach(function (l) { if (/^\S/.test(l)) on = l.indexOf(kw) === 0 || (kw === "interface" && /^interface /.test(l)); if (on && l !== "!") out.push(l); });
  return out.length ? out : [];
}
function fwPing(S, a) {
  let i = 0; if (a[0] && !ip4(a[0]) && byName(S.sw, a[0])) i = 1;
  if (!a[i] || !ip4(a[i])) return a[i] ? ["% Unrecognized host or address, or protocol not running."] : inc;
  const r = S.reach ? S.reach(a[i]) : null, ok = r === true || (r && r.ok), n = r && r.n != null ? r.n : ok ? 5 : 0, marks = r && r.marks ? r.marks : (ok ? "!!!!!" : "?????");
  return ["Type escape sequence to abort.", "Sending 5, 100-byte ICMP Echos to " + a[i] + ", timeout is 2 seconds:", marks, "Success rate is " + (n * 20) + " percent (" + n + "/5)" + (n ? ", round-trip min/avg/max = 1/1/1 ms" : "")];
}
/* packet-tracer input IFNAME tcp|udp SRC SPORT DST DPORT | icmp SRC TYPE CODE DST [detailed] */
export function packetTracer(r, live, a) {
  if (a.length < 2 || !/^input$/i.test(a[0])) return a.length ? (/^input$/i.test(a[0]) ? inc : bad) : inc;
  const inIf = byName(r, a[1]); if (!inIf) return ["ERROR: '" + (a[1] || "") + "' is not a valid interface name"];
  const proto = (a[2] || "").toLowerCase(); if (!/^(tcp|udp|icmp)$/.test(proto)) return a[2] ? bad : inc;
  let src, dst, port = null, sport = null;
  if (proto === "icmp") { src = a[3]; dst = a[6]; if (!ip4(src) || !/^\d+$/.test(a[4] || "") || !/^\d+$/.test(a[5] || "") || !ip4(dst)) return a.length < 7 ? inc : bad; }
  else { src = a[3]; const sp = a[4], d = a[5], dp = a[6], val = function (w) { return /^\d+$/.test(w || "") ? +w : PORT_WORDS[(w || "").toLowerCase()]; }; if (!ip4(src) || val(sp) == null || !ip4(d) || val(dp) == null) return a.length < 7 ? inc : bad; dst = d; sport = val(sp); port = val(dp); }
  const L = [], ph = function (n, type, sub, res, cfg, info) { L.push("Phase: " + n, "Type: " + type, "Subtype: " + sub, "Result: " + res, "Config:"); (cfg || []).forEach(function (c) { L.push(c); }); L.push("Additional Information:"); (info || []).forEach(function (c) { L.push(c); }); L.push(""); };
  const fi = r.ifs[inIf], st = rtStatus(r, inIf), up = st[1] === "up" && !!addrOf(r, inIf, live);
  const tail = function (outIf, action, reason) {
    L.push("Result:", "input-interface: " + a[1], "input-status: " + (up ? "up" : "down"), "input-line-status: " + (up ? "up" : "down"));
    if (outIf) { const so = rtStatus(r, outIf); L.push("output-interface: " + nameOf(r, outIf), "output-status: " + so[1], "output-line-status: " + so[1]); }
    L.push("Action: " + action); if (reason) L.push("Drop-reason: " + reason); return L;
  };
  if (!up) return tail(null, "drop", "(interface-down) Input interface is down");
  const rt = rtLookup(r, dst, live);
  if (!rt || !rt.iface) { ph(1, "ROUTE-LOOKUP", "Resolve Egress Interface", "DROP", [], ["no route to host " + dst]); return tail(null, "drop", "(no-route) No route to host"); }
  const outIf = rt.iface;
  ph(1, "ROUTE-LOOKUP", "Resolve Egress Interface", "ALLOW", [], ["found next-hop " + (rt.nh || dst) + " using egress ifc  " + nameOf(r, outIf)]);
  if (outIf === inIf) { ph(2, "ACCESS-LIST", "", "DROP", ["Implicit Rule"], []); return tail(outIf, "drop", "(acl-drop) Flow is denied by configured rule"); }
  const v = fwVerdict(r, inIf, outIf, { proto: proto, src: src, dst: dst, port: port, sport: sport }, false);
  if (v.why === "nameif") { ph(2, "ACCESS-LIST", "", "DROP", ["Implicit Rule"], ["the egress interface has no name (nameif): it passes nothing"]); return tail(outIf, "drop", "(no-route) No route to host"); }
  if (v.acl) {
    const A = r.acls[v.acl[0]], e = v.acl[1] >= 0 ? A.lines[v.acl[1]] : null;
    ph(2, "ACCESS-LIST", "log", v.ok ? "ALLOW" : "DROP", e ? ["access-group " + v.acl[0] + " in interface " + a[1], "access-list " + v.acl[0] + " extended " + fwAceText(e)] : ["Implicit Rule"], []);
  } else ph(2, "ACCESS-LIST", "", v.ok ? "ALLOW" : "DROP", ["Implicit Rule"], v.ok ? [] : [v.why === "same-level" ? "both interfaces at the same security level, and same-security-traffic isn't permitted" : "from security level " + (fi.sec || 0) + " to " + (r.ifs[outIf].sec || 0) + ": a lower level can't start a conversation with a higher one"]);
  if (!v.ok) return tail(outIf, "drop", "(acl-drop) Flow is denied by configured rule");
  const insp = proto === "icmp" ? "icmp" : port === 53 ? "dns" : port === 21 ? "ftp" : null;
  if (insp && r.inspect.indexOf(insp) >= 0) ph(3, "INSPECT", "np-inspect", "ALLOW", ["class-map inspection_default", " match default-inspection-traffic", "policy-map global_policy", " class inspection_default", "  inspect " + insp, "service-policy global_policy global"], []);
  const k = L.filter(function (l) { return /^Phase:/.test(l); }).length + 1;
  ph(k, "FLOW-CREATION", "", "ALLOW", [], ["New flow created with id " + (1000 + (hashish(src + dst).charCodeAt(2) % 900)) + ", packet dispatched to next module"]);
  return tail(outIf, "allow", null);
}

const FW_SHOW = [
  ["version", "Display the system software version", function (S) { const r = S.sw; return [IMAGE, "", r.hostname + " up " + r.uptime, "", "Hardware:   " + FW_MODEL + ", 8192 MB RAM, CPU 4 cores", "Internal ATA Compact Flash, 8192MB", "", FW_PORTS.map(function (n, i) { return " " + i + ": Ext: " + n + "  : address is " + r.mac + ", irq 255"; }).join("\n"), "", "Serial Number: " + r.serial, "Configuration last modified by enable_15 at 10:12:44 UTC"].join("\n").split("\n"); }],
  ["running-config", "Show the current operating configuration", function (S, a) { if (!a.length) return fwRunning(S.sw); const kw = a[0].toLowerCase(); return runSection(S.sw, kw === "acl" ? "access-list" : kw); }, { sub: [["access-list", "The access lists"], ["access-group", "Where each list is applied"], ["interface", "The interfaces"], ["route", "The static routes"], ["router", "The routing processes"], ["policy-map", "The inspection policy"], ["ssh", "Who may manage it over SSH"]] }],
  ["startup-config", "Show the startup configuration", function (S) { return S.sw.startup ? fwRunning(Object.assign({}, S.sw, S.sw.startup), true) : ["startup-config is not present"]; }],
  ["interface", "Show interface status and statistics", [["ip", "Show interface IP status", [["brief", "Show brief interface IP status", function (S) { return fwBrief(S.sw, S.live); }]]]]],
  ["nameif", "Show interface names and security levels", function (S) { return fwNameif(S.sw); }],
  ["route", "Show the routing table", function (S) { return fwRoutes(S.sw, S.live); }],
  ["access-list", "Show the access lists and their hit counts", function (S, a) { return fwAcls(S.sw, a[0], S.live); }],
  ["conn", "Show the connections it's tracking", function (S) { return fwConn(S.sw, S.live); }],
  ["vpn-sessiondb", "Show the VPN sessions (Level 5, work order 8)", [["summary", "Counts of sessions by type", function (S) { return vpnSummary(S); }], ["ssl-client", "Secure client sessions", function (S) { return vpnSessions(S); }]]],
  ["ip", "IP information", [["local", "Local address pools", [["pool", "An address pool's addresses", function (S, a) { return poolShow(S, a); }]]]]],
  ["ospf", "OSPF information", [["neighbor", "Neighbor list", function (S) { return ospfShow(S, "neighbor").map(function (l) { return l.replace(/GigabitEthernet0\/\d/g, function (n) { return nameOf(S.sw, n); }); }); }]]],
  ["ssh", "Show SSH sessions", function (S) { return S.sw.rsa ? ["SSH sessions: none open"] : ["% SSH needs RSA keys: none have been generated"]; }],
  ["service-policy", "Show the inspection policy", function (S) { return ["Global policy: ", "  Service-policy: global_policy", "    Class-map: inspection_default"].concat(S.sw.inspect.map(function (p) { return "      Inspect: " + p + ", packet 0, lock fail 0, drop 0, reset-drop 0"; })); }],
  has(SHOW, "history"), has(SHOW, "clock")
];
const FW_USER = EXEC_USER.map(function (c) { return c[0] === "show" ? ["show", c[1], FW_SHOW.filter(function (x) { return ["version", "history", "clock"].indexOf(x[0]) >= 0; })] : c[0] === "ping" ? ["ping", c[1], function (S, a) { return fwPing(S, a); }] : c; });
/* write memory as this kind of firewall prints it: a checksum of what's saved and the bytes copied, then [OK] */
const fwWrite = function (S) {
  CORE.save(S.sw); const t = fwRunning(S.sw).join("\n"); let h = 2166136261; const words = [];
  for (let k = 0; k < 4; k++) { for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i) ^ k, 16777619) >>> 0; words.push(("0000000" + h.toString(16)).slice(-8)); }
  return ["Building configuration...", "Cryptochecksum: " + words.join(" "), "", t.length + " bytes copied in 0.230 secs", "[OK]"];
};
const FW_PRIV = EXEC_PRIV.filter(function (c) { return ["configure", "copy", "disable", "exit", "logout", "reload"].indexOf(c[0]) >= 0; }).concat([
  ["write", "Write running configuration to memory", [["memory", "Write to NV memory", fwWrite]], { bare: fwWrite }],
  ["show", "Show running system information", FW_SHOW],
  ["ping", "Send echo messages", function (S, a) { return fwPing(S, a); }],
  ["packet-tracer", "Trace a made-up packet through the firewall's decisions", function (S, a) { return packetTracer(S.sw, S.live, a); }, { sub: [["input", "input <interface name> tcp|udp <src> <src port> <dst> <dst port>, or icmp <src> 8 0 <dst>"]] }]
]);

registerOS("fw", {
  tree: { user: FW_USER, priv: FW_PRIV, config: FW_CONFIG, if: FW_IFACE, router: FW_ROUTER, pmap: FW_PMAP, pmapc: FW_PMAPC, webvpn: FW_WEBVPN, gpattr: FW_GPATTR, tggen: FW_TGGEN, tgweb: FW_TGWEB, uattr: FW_UATTR },
  prompts: { if: "(config-if)#", router: "(config-router)#", pmap: "(config-pmap)#", pmapc: "(config-pmap-c)#", webvpn: "(config-webvpn)#", gpattr: "(config-group-policy)#", tggen: "(config-tunnel-general)#", tgweb: "(config-tunnel-webvpn)#", uattr: "(config-username)#" },
  keys: FW_KEYS, fresh: function () { return newFirewall(); }, config: fwRunning, image: IMAGE,
  bootUp: function (r, n) { if (r.ifs[n]) r.ifs[n].shutdown = false; }
});
