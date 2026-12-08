/* The business router's command line (BR-4200, our own unbranded router), on the switch's parser (swcli.js): the same
   modes, help, Tab, abbreviations, passwords, saving, TFTP and banner, with what a router has of its own. Pure: no page
   code, tested under Node.
   - Routed ports GigabitEthernet0/0 to 0/2, shut down from the box as a real router's are, and subinterfaces
     (GigabitEthernet0/0.10) for routing between VLANs over one trunk: encapsulation dot1Q first, then the address.
   - Static routes, the default route among them (ip route 0.0.0.0 0.0.0.0 next-hop).
   - A DHCP server: excluded addresses, a pool per network (network, default-router, dns-server, lease), and manual bindings,
     a pool of their own per host (host, client-identifier, hardware-address), matched on the client identifier a client sends.
   - Access lists: numbered standard (1-99) and extended (100-199), and named ones; applied in or out on an interface;
     first match wins, and everything not permitted is denied at the end (the implicit deny).
   - NAT: inside and outside interfaces, PAT (ip nat inside source list N interface X overload) and static NAT.
   What only the network knows (which links are up, the leases handed out, the translations made, the access lists'
   hit counts) the session asks for through its live callback, given by whoever opens it (cmd.js). */
import { CORE, registerOS, pwOk, lldpTable, ospfShow, svcLines } from "./swcli.js";

const { CONFIG, EXEC_USER, EXEC_PRIV, SHOW, LINE, typed, pwText, hashish, ip4, isMask } = CORE;
/* its ten ports, as the model shows them: eight copper (0/0 to 0/7) and the two SFP slots printed WAN (0/8, 0/9) */
import { isTun, newTunnel, tunName, newPolicy, parseTransforms, transformText, ENCR_TEXT, HASH_TEXT, AUTH_TEXT, GROUP_TEXT, spiOf } from "./vpn.js";   /* the site-to-site VPN (Level 5, work order 7) */
export const RT_PORTS = Array.from({ length: 10 }, function (_, i) { return "GigabitEthernet0/" + i; });
export const RT_SFP = ["GigabitEthernet0/8", "GigabitEthernet0/9"];
const short = function (n) { return n.replace("GigabitEthernet", "Gi"); };
const pad = function (s, n) { return (String(s) + " ".repeat(n)).slice(0, n); };

/* a router fresh from its box: no passwords, every port shut down and without an address, nothing routed but what's connected */
export function newRouter(o = {}) {
  const ifs = {};
  RT_PORTS.forEach(function (n) { ifs[n] = { desc: "", ip: null, mask: null, dhcp: false, shutdown: true, speed: "auto", duplex: "auto", nat: null, aclIn: null, aclOut: null }; });
  return { os: "router", model: "BR-4200", hostname: "Router", enableSecret: null, enablePassword: null, encrypt: false,
    con: { password: null, login: null }, vty: { password: null, login: null, transport: "telnet" }, users: {}, domain: null, rsa: 0, keyGen: 0, banner: null,
    ifs: ifs, subs: {}, routes: [], excluded: [], pools: {}, acls: {}, nat: [], statics: [], lldp: true,
    links: o.links || {}, mac: o.mac || "00e0.4d██.████", serial: "██████████", startup: null, uptime: o.uptime || "2 minutes" };
}
const RT_KEYS = ["hostname", "enableSecret", "enablePassword", "encrypt", "con", "vty", "users", "domain", "rsa", "keyGen", "banner", "ifs", "subs", "routes", "excluded", "pools", "acls", "nat", "statics", "lldp", "ospf", "ntp", "logHosts", "logTrap", "snmp", "snmpUsers", "eigrp", "bgp", "natPools", "isakmp", "transformSets", "ipsecProfiles"];   /* ospf: made only when used (Level 4), so a router saved before reads as it was */
/* LLDP on: everywhere unless turned off (no lldp run), and on a port unless it's told not to send or listen there.
   A router saved before LLDP could be turned off has it on (undefined) */
export function lldpSends(r, n) { const f = r.ifs[n]; return r.lldp !== false && !(f && f.lldpTx === false); }

/* ------------------------------------------------------------ addresses */
const n4 = function (s) { return s.split(".").reduce(function (a, p) { return a * 256 + +p; }, 0); };
const s4 = function (n) { return [24, 16, 8, 0].map(function (b) { return Math.floor(n / Math.pow(2, b)) % 256; }).join("."); };
const bits = function (mask) { return mask.split(".").map(function (p) { return (+p).toString(2); }).join("").replace(/0/g, "").length; };
const lenMask = function (len) { return s4(len ? (Math.pow(2, 32) - Math.pow(2, 32 - len)) : 0); };
const netOf = function (ip, mask) { return s4(n4(ip) - n4(ip) % Math.pow(2, 32 - bits(mask))); };
const isWild = function (s) { return ip4(s); };
/* does an address match a pattern and its wildcard (a 1 bit in the wildcard: don't care) */
export function wildMatch(ip, pat, wild) { const a = n4(ip), p = n4(pat), w = n4(wild); for (let b = 31; b >= 0; b--) { const m = Math.pow(2, b), wb = Math.floor(w / m) % 2; if (!wb && Math.floor(a / m) % 2 !== Math.floor(p / m) % 2) return false; } return true; }

/* ------------------------------------------------------------ interface names */
/* "g0/0", "gi0/0.10", "gigabitethernet 0/1", "GigabitEthernet0/0.10" → the full name; sub: a subinterface number */
function rtName(tokens, i) {
  let t = (tokens[i] || "").toLowerCase(), used = 1;
  const m = /^(g|gi|gig|giga|gigab|gigabi|gigabit|gigabite|gigabitet|gigabiteth|gigabitethe|gigabitether|gigabitethern|gigabitetherne|gigabitethernet)(\d+\/\d+(?:\.\d+)?)?$/.exec(t);
  if (!m) return null;
  let num = m[2]; if (!num) { num = tokens[i + 1]; used = 2; }
  if (!num) return { err: "incomplete", used: used };
  const k = /^(0\/\d+)(?:\.(\d+))?$/.exec(num); if (!k) return { err: "invalid", used: used };
  const phys = "GigabitEthernet" + k[1]; if (RT_PORTS.indexOf(phys) < 0) return { err: "invalid", used: used };
  if (k[2] != null) { const sub = +k[2]; if (sub < 1 || sub > 4294967295) return { err: "invalid", used: used }; return { name: phys + "." + sub, phys: phys, sub: sub, used: used }; }
  return { name: phys, phys: phys, used: used };
}
const isSub = function (n) { return /\.\d+$/.test(n); };
const ifOf = function (r, n) { return isSub(n) ? r.subs[n] : r.ifs[n]; };
/* every interface, the physical ones each followed by its subinterfaces */
export function allIfs(r) {
  const out = [];
  RT_PORTS.forEach(function (n) { out.push(n); Object.keys(r.subs).filter(function (s) { return s.split(".")[0] === n; }).sort(function (a, b) { return +a.split(".")[1] - +b.split(".")[1]; }).forEach(function (s) { out.push(s); }); });
  Object.keys(r.ifs).filter(isTun).sort(function (a, b) { return +a.slice(6) - +b.slice(6); }).forEach(function (n) { out.push(n); });   /* tunnel interfaces, after the ports (Level 5, work order 7) */
  return out;
}

/* is an interface up: shut down, no link on its port (the network says, in links), or (a subinterface) its port down */
export function rtStatus(r, n) {
  const phys = n.split(".")[0], p = r.ifs[phys], f = ifOf(r, n);
  if (!f) return ["deleted", "down"];
  if (isTun(n)) { if (f.shutdown) return ["administratively down", "down"]; const t = r.tun && r.tun[n]; return ["up", t && t.up ? "up" : "down"]; }   /* a tunnel: up as an interface; its line protocol as the network works it out (sim.tunnels) */
  if (f.shutdown) return ["administratively down", "down"];
  if (p.shutdown) return isSub(n) ? ["down", "down"] : ["administratively down", "down"];
  if (!r.links[phys] || !r.links[phys].up) return ["down", "down"];
  return ["up", "up"];
}
/* an interface's address as it runs: the one set, or (ip address dhcp) the one the provider handed out (live) */
export function addrOf(r, n, live) {
  const f = ifOf(r, n); if (!f) return null;
  if (r.os === "fw" && !f.nameif) return null;   /* a firewall's interface carries nothing until it's named (Level 5, work order 6) */
  if (f.dhcp) { const l = live && live("wan", n); return l && l.ip ? { ip: l.ip, mask: l.mask, gw: l.gw, dhcp: true } : null; }
  return f.ip ? { ip: f.ip, mask: f.mask } : null;
}

/* ------------------------------------------------------------ routing */
/* the routing table: connected networks (an interface up with an address), then every route that knows another network: the static
   routes whose way out is up (distance 1, or their own), what OSPF learned (110), what EIGRP learned (90 inside its system, 170 for what
   was redistributed into it). One per network: connected can't be replaced; otherwise the lowest distance (Level 5, work order 4: before
   it, a static route always beat OSPF, which is what the lower distance says too) */
const AD_OF = function (t) { return t.ad != null ? t.ad : t.dhcp ? 254 : /^S/.test(t.code) ? 1 : /^O/.test(t.code) ? 110 : /^D/.test(t.code) ? (t.ext ? 170 : 90) : /^B/.test(t.code) ? 20 : 0; };
export function routes(r, live) {
  const T = [];
  allIfs(r).forEach(function (n) {
    const a = addrOf(r, n, live); if (!a || rtStatus(r, n)[1] !== "up") return;
    if (isSub(n) && !(r.subs[n].vlan)) return;
    T.push({ code: "C", net: netOf(a.ip, a.mask), mask: a.mask, iface: n }, { code: "L", net: a.ip, mask: "255.255.255.255", iface: n });
    if (a.dhcp && a.gw) T.push({ code: "S*", net: "0.0.0.0", mask: "0.0.0.0", nh: a.gw, dhcp: true });
  });
  const cand = [], dflt = function (o) { return o.net === "0.0.0.0" && o.mask === "0.0.0.0"; };
  r.routes.forEach(function (s) {
    if (s.iface) { if (s.iface === "Null0" || rtStatus(r, s.iface)[1] === "up") cand.push({ code: dflt(s) ? "S*" : "S", net: s.net, mask: s.mask, iface: s.iface, ad: s.ad != null ? s.ad : 1 }); return; }
    const via = T.find(function (t) { return t.code === "C" && wildMatch(s.nh, t.net, s4(Math.pow(2, 32) - 1 - n4(t.mask))); });
    if (via) cand.push({ code: dflt(s) ? "S*" : "S", net: s.net, mask: s.mask, nh: s.nh, iface: via.iface, ad: s.ad != null ? s.ad : 1 });
  });
  ((live && live("learned")) || []).forEach(function (o) { cand.push({ code: dflt(o) ? "O*" : "O", ext: o.ext || "", net: o.net, mask: o.mask, nh: o.nh, iface: o.iface, ad: 110, metric: o.metric || 0, paths: o.paths }); });   /* what OSPF learned (Level 4) */
  ((live && live("eigrp")) || []).forEach(function (o) { cand.push({ code: dflt(o) ? "D*" : "D", ext: o.ext || "", net: o.net, mask: o.mask, nh: o.nh, iface: o.iface, ad: o.ext ? 170 : 90, metric: o.metric || 0, paths: o.paths }); });   /* what EIGRP learned (Level 5) */
  ((live && live("vpn")) || []).forEach(function (o) { cand.push({ code: "V", net: o.ip, mask: "255.255.255.255", iface: o.iface, ad: 1, vpn: o.dev }); });   /* a remote-access client, by its host route (Level 5, work order 8) */
  ((live && live("bgp")) || []).forEach(function (o) { cand.push({ code: o.code, net: o.net, mask: o.mask, nh: o.nh, iface: o.iface, ad: 20, metric: 0 }); });   /* what BGP learned from a provider (Level 5, work order 5), external: 20 */
  cand.forEach(function (c) {
    if (T.some(function (t) { return t.code === "C" && t.net === c.net && t.mask === c.mask; })) return;
    const i = T.findIndex(function (t) { return t.code !== "L" && t.code !== "C" && t.net === c.net && t.mask === c.mask; });
    if (i < 0) T.push(c); else if (AD_OF(c) < AD_OF(T[i])) T[i] = c;
  });
  return T;
}
/* the route a packet to an address takes: the longest match */
export function lookup(r, dst, live) {
  let best = null;
  routes(r, live).forEach(function (t) { if (t.code === "L") return; if (wildMatch(dst, t.net, s4(Math.pow(2, 32) - 1 - n4(t.mask))) && (!best || bits(t.mask) > bits(best.mask))) best = t; });
  if (best && best.code === "S*" && !best.iface && best.nh) { const via = routes(r, live).find(function (t) { return t.code === "C" && wildMatch(best.nh, t.net, s4(Math.pow(2, 32) - 1 - n4(t.mask))); }); if (via) best = Object.assign({}, best, { iface: via.iface }); }
  return best;
}

/* ------------------------------------------------------------ access lists */
export const PORT_WORDS = { ftp: 21, ssh: 22, telnet: 23, smtp: 25, domain: 53, bootps: 67, bootpc: 68, tftp: 69, www: 80, http: 80, pop3: 110, ntp: 123, snmp: 161, https: 443, syslog: 514 };
/* an address in an access list: any; host A; A W (pattern and wildcard); a standard list's bare A (a host) */
function addrSpec(a, i, standard) {
  if (!a[i]) return null;
  if (/^any$/i.test(a[i])) return { spec: { ip: "0.0.0.0", wild: "255.255.255.255" }, used: 1 };
  if (/^host$/i.test(a[i])) return ip4(a[i + 1]) ? { spec: { ip: a[i + 1], wild: "0.0.0.0" }, used: 2 } : null;
  if (!ip4(a[i])) return null;
  if (a[i + 1] && isWild(a[i + 1])) return { spec: { ip: a[i], wild: a[i + 1] }, used: 2 };
  return standard ? { spec: { ip: a[i], wild: "0.0.0.0" }, used: 1 } : null;
}
function portSpec(a, i) {
  if (!a[i]) return { spec: null, used: 0 };
  const op = a[i].toLowerCase(), val = function (w) { if (w == null) return null; if (/^\d+$/.test(w) && +w <= 65535) return +w; return PORT_WORDS[w.toLowerCase()] || null; };
  if (op === "range") { const x = val(a[i + 1]), y = val(a[i + 2]); return x != null && y != null ? { spec: { op: "range", n: x, m: y }, used: 3 } : null; }
  if (/^(eq|neq|gt|lt)$/.test(op)) { const x = val(a[i + 1]); return x != null ? { spec: { op: op, n: x }, used: 2 } : null; }
  return { spec: null, used: 0 };
}
/* one line of an access list, from its words: "permit 192.168.10.0 0.0.0.255" (standard), "deny tcp any host 10.0.0.5 eq 22" (extended) */
export function parseAce(type, a) {
  const action = (a[0] || "").toLowerCase(); if (action !== "permit" && action !== "deny") return null;
  if (type === "standard") { const s = addrSpec(a, 1, true); if (!s || a.length > 1 + s.used) return null; return { action: action, proto: "ip", src: s.spec, dst: { ip: "0.0.0.0", wild: "255.255.255.255" }, port: null }; }
  const proto = (a[1] || "").toLowerCase(); if (!/^(ip|tcp|udp|icmp)$/.test(proto)) return null;
  const s = addrSpec(a, 2, false); if (!s) return null;
  let i = 2 + s.used, sp = null;
  if (proto === "tcp" || proto === "udp") { const p = portSpec(a, i); if (!p) return null; sp = p.spec; i += p.used; }
  const d = addrSpec(a, i, false); if (!d) return null; i += d.used;
  let dp = null; if (proto === "tcp" || proto === "udp") { const p = portSpec(a, i); if (!p) return null; dp = p.spec; i += p.used; }
  if (a[i] && /^log$/i.test(a[i])) i++;
  if (i !== a.length) return null;
  return { action: action, proto: proto, src: s.spec, dst: d.spec, sport: sp, port: dp };
}
const portOk = function (sp, n) { if (!sp) return true; if (n == null) return false; return sp.op === "eq" ? n === sp.n : sp.op === "neq" ? n !== sp.n : sp.op === "gt" ? n > sp.n : sp.op === "lt" ? n < sp.n : n >= sp.n && n <= sp.m; };
/* does a line match a packet { proto: "icmp"|"tcp"|"udp", src, dst, port } */
export function aceMatch(e, pk) {
  if (e.remark) return false;
  if (e.proto !== "ip" && e.proto !== pk.proto) return false;
  if (!wildMatch(pk.src, e.src.ip, e.src.wild) || !wildMatch(pk.dst, e.dst.ip, e.dst.wild)) return false;
  return portOk(e.port, pk.port) && portOk(e.sport, pk.sport);
}
/* what an access list does with a packet: the first line that matches (its index), or the implicit deny at the end (-1).
   A list that doesn't exist permits everything, as an access-group naming a missing list does on the real thing */
export function aclVerdict(r, name, pk) {
  const L = r.acls[name]; if (!L) return { permit: true, line: null, missing: true };
  for (let i = 0; i < L.lines.length; i++) if (aceMatch(L.lines[i], pk)) return { permit: L.lines[i].action === "permit", line: i };
  return { permit: false, line: -1 };
}
const specText = function (s) { return s.wild === "255.255.255.255" ? "any" : s.wild === "0.0.0.0" ? "host " + s.ip : s.ip + " " + s.wild; };
const portText = function (p) { const w = function (n) { const k = Object.keys(PORT_WORDS).find(function (x) { return PORT_WORDS[x] === n && x !== "http" && x !== "https" && x !== "ssh"; }); return k || String(n); }; return p.op === "range" ? "range " + w(p.n) + " " + w(p.m) : p.op + " " + w(p.n); };
export function aceText(type, e) {
  if (e.remark) return "remark " + e.remark;
  if (type === "standard") return e.action + " " + (e.src.wild === "0.0.0.0" ? e.src.ip : specText(e.src));
  return [e.action, e.proto, specText(e.src)].concat(e.sport ? [portText(e.sport)] : [], [specText(e.dst)], e.port ? [portText(e.port)] : []).join(" ");
}
const aclType = function (num) { return num >= 1 && num <= 99 || num >= 1300 && num <= 1999 ? "standard" : num >= 100 && num <= 199 || num >= 2000 && num <= 2699 ? "extended" : null; };

/* ------------------------------------------------------------ DHCP */
/* the pool for an interface's network, if there is one */
export function poolFor(r, ip, mask) { const k = Object.keys(r.pools).find(function (p) { const q = r.pools[p]; return q.network && q.network === netOf(ip, mask) && q.mask === mask; }); return k ? Object.assign({ name: k }, r.pools[k]) : null; }
/* the addresses a pool hands out, lowest first: its network's usable addresses, less the excluded ones */
export function poolAddrs(r, name) {
  const q = r.pools[name]; if (!q || !q.network) return [];
  const lo = n4(q.network) + 1, hi = n4(q.network) + Math.pow(2, 32 - bits(q.mask)) - 2, out = [];
  for (let n = lo; n <= hi && out.length < 1024; n++) { const ip = s4(n); if (!r.excluded.some(function (x) { return n >= n4(x[0]) && n <= n4(x[1]); })) out.push(ip); }
  return out;
}

/* a client identifier or hardware address as typed (dotted hexadecimal, "01aa.bbcc.ddee.ff"): its hex digits, or null; and back */
const hexId = function (s) { return /^[0-9a-f]{1,4}(\.[0-9a-f]{1,4})*$/i.test(s || "") && s.replace(/\./g, "").length % 2 === 0 ? s.replace(/\./g, "").toLowerCase() : null; };
export function dotHex(h) { return String(h || "").match(/.{1,4}/g).join("."); }
/* what a DHCP client sends to name itself (option 61): 01, its hardware type (Ethernet), then its MAC address */
export function clientIdOf(mac) { return "01" + String(mac || "").replace(/[^0-9a-f]/gi, "").toLowerCase(); }
const classMask = function (ip) { const a = +ip.split(".")[0]; return a < 128 ? "255.0.0.0" : a < 192 ? "255.255.0.0" : "255.255.255.0"; };
/* a manual binding for a client on an interface's network: the host pool naming the client identifier it sends, its address on
   that network. A client that sends a client identifier is matched on it alone (a hardware-address binding is for clients that
   send none, as BOOTP's do). What the binding doesn't set (gateway, DNS, domain, lease) comes from the network pool its address
   falls inside, as on the real thing: a binding whose mask is wider than that pool's has nothing to inherit */
export function manualFor(r, cid, ip, mask) {
  const k = Object.keys(r.pools).find(function (p) { const q = r.pools[p]; return q.host && q.clientId === cid && netOf(q.host, mask) === netOf(ip, mask); });
  if (!k) return null;
  const q = r.pools[k], par = Object.keys(r.pools).map(function (p) { return r.pools[p]; }).find(function (x) { return x.network && bits(x.mask) <= bits(q.hostMask) && netOf(q.host, x.mask) === x.network; }) || null;
  return { name: k, host: q.host, mask: q.hostMask, router: q.router.length ? q.router : par ? par.router : [], dns: q.dns.length ? q.dns : par ? par.dns : [], domain: q.domain || (par && par.domain) || null, lease: par ? par.lease : q.lease, manual: true };
}

/* ------------------------------------------------------------ the commands */
const has = function (list, word) { return list.find(function (c) { return c[0] === word; }); };
const pick = function (list, words) { return words.map(function (w) { return has(list, w); }).filter(Boolean); };
const bad = ["% Invalid input detected at '^' marker."], inc = ["% Incomplete command."];

/* LLDP is a physical port's: a subinterface has none of its own */
function lldpIf(S, k, v) { if (S.ifs.some(isSub)) return ["% Invalid input detected at '^' marker.", "  (LLDP runs on the physical port, not on a subinterface)"]; S.ifs.forEach(function (n) { const f = ifOf(S.sw, n); if (v) delete f[k]; else f[k] = false; }); return []; }
const ifAny = function (a, i) { return tunName(a, i) || rtName(a, i); };   /* a port or a tunnel, for the routing processes' interface commands */
const onTun = function (S) { return !!S.ifs && S.ifs.every(isTun); };   /* tunnel commands exist only on a tunnel interface */
function setIfs(S, k, v) { S.ifs.forEach(function (n) { const f = ifOf(S.sw, n); if (f) f[k] = v; }); return []; }
function rtAddress(S, a) {
  if (!a.length) return inc;
  const n = S.ifs[0], f = ifOf(S.sw, n);
  if (/^dhcp$/i.test(a[0])) { if (isSub(n)) return bad; f.dhcp = true; f.ip = null; f.mask = null; return []; }
  if (a.length < 2) return inc; if (!ip4(a[0]) || !isMask(a[1])) return bad;
  if (isSub(n) && !f.vlan) return ["% Configuring IP routing on a LAN subinterface is only allowed if that", "subinterface is already configured as part of an IEEE 802.1Q vLAN."];
  if (a[0] === netOf(a[0], a[1]) || n4(a[0]) === n4(netOf(a[0], a[1])) + Math.pow(2, 32 - bits(a[1])) - 1) return ["Bad mask /" + bits(a[1]) + " for address " + a[0]];
  const clash = allIfs(S.sw).find(function (o) { const g = ifOf(S.sw, o); return o !== n && g && g.ip && netOf(g.ip, g.mask) === netOf(a[0], a[1]); });
  if (clash) return ["% " + netOf(a[0], a[1]) + " overlaps with " + clash];
  f.ip = a[0]; f.mask = a[1]; f.dhcp = false; return [];
}
function encap(S, a) {
  const n = S.ifs[0]; if (!isSub(n)) return ["% Invalid input detected at '^' marker.", "  (802.1Q tags go on a subinterface, such as " + n + ".10)"];
  if (!a.length || !/^dot1q$/i.test(a[0])) return a.length ? bad : inc;
  const v = a[1]; if (!v) return inc; if (!/^\d+$/.test(v) || +v < 1 || +v > 4094) return bad;
  if (a[2] && !/^native$/i.test(a[2])) return bad;
  const other = Object.keys(S.sw.subs).find(function (s) { return s !== n && s.split(".")[0] === n.split(".")[0] && S.sw.subs[s].vlan === +v; });
  if (other) return ["% VLAN ID " + v + " is already used by " + other];
  const f = S.sw.subs[n]; if (f.vlan && f.vlan !== +v) { f.ip = null; f.mask = null; }   /* a new tag clears the address, as on the real thing */
  f.vlan = +v; f.native = !!a[2]; return [];
}
function accessGroup(S, a, off) {
  if (a.length < 2) return inc; const dir = a[1].toLowerCase(); if (dir !== "in" && dir !== "out") return bad;
  const f = ifOf(S.sw, S.ifs[0]), k = dir === "in" ? "aclIn" : "aclOut";
  if (off) { f[k] = null; return []; }
  f[k] = a[0]; return [];
}
/* each line's sequence number: its own where it was given one, otherwise ten after the line before it (a remark has none) */
export function aclSeqs(L) { let last = 0; return L.lines.map(function (e) { if (e.remark) return null; last = e.seq != null ? e.seq : last + 10; return last; }); }
/* the numbers fixed as they stand, so a line put in or taken out leaves the others' numbers alone, as on the real thing */
const freezeSeqs = function (L) { const q = aclSeqs(L); L.lines.forEach(function (x, i) { if (q[i] != null) x.seq = q[i]; }); return q; };
/* a list's match counters are kept by line: a line put in or taken out moves the counters of the lines after it */
function shiftHits(S, name, at, by) {
  const H = S.live && S.live("hits"), h = H && H[name]; if (!h) return;
  const n = {}; Object.keys(h).forEach(function (k) { const i = +k; if (by < 0 && i === at) return; n[i < at ? i : i + by] = h[k]; }); H[name] = n;
}
const ACTIONS = ["permit", "deny", "remark"];
const actionWord = function (w) { const l = String(w || "").toLowerCase(), m = ACTIONS.filter(function (x) { return x.indexOf(l) === 0; }); return l && m.length === 1 ? m[0] : null; };
const seqWord = function (raw) { return +(String(raw).trim().split(/\s+/).find(function (w) { return /^\d+$/.test(w); })); };
function aclLine(S, name, type, a, seq) {
  let e;
  if (/^remark$/i.test(a[0] || "")) { const t = a.slice(1).join(" "); if (!t) return inc; e = { remark: t }; }
  else { e = parseAce(type, a); if (!e) return a.length > 1 ? bad : inc; }
  const L = S.sw.acls[name] = S.sw.acls[name] || { type: type, lines: [] };
  if (!e.remark && L.type !== type) return ["% Access list " + name + " is a " + L.type + " list"];
  if (seq == null) { L.lines.push(e); return []; }
  if (aclSeqs(L).indexOf(seq) >= 0) return ["% Duplicate sequence number"];
  const q = freezeSeqs(L); if (!e.remark) e.seq = seq;
  let at = L.lines.length; for (let i = 0; i < L.lines.length; i++) if (q[i] != null && q[i] > seq) { at = i; break; }
  while (at > 0 && at < L.lines.length && L.lines[at - 1].remark) at--;   /* a remark stays with the line it comes before */
  L.lines.splice(at, 0, e); shiftHits(S, name, at, 1); return [];
}
/* a numbered line in a named list's own mode: "35 deny ip any 10.0.0.0 0.0.0.255" goes in by its number */
function aclSeqLine(S, a, raw) {
  const n = seqWord(raw), act = actionWord(a[0]); if (!a.length) return inc; if (!act) return bad;
  return aclLine(S, S.acl, S.aclType, [act].concat(a.slice(1)), n);
}
/* "no 40", or "no deny ip ..." word for word: that line out of the list */
function aclDrop(S, at) {
  const L = S.sw.acls[S.acl]; if (!L || at < 0) return [];
  freezeSeqs(L); L.lines.splice(at, 1); shiftHits(S, S.acl, at, -1); return [];
}
function aclDropText(S, a) {
  const L = S.sw.acls[S.acl], e = parseAce(S.aclType, a); if (!e) return a.length > 1 ? bad : inc;
  const t = aceText(S.aclType, e); return aclDrop(S, L ? L.lines.findIndex(function (x) { return !x.remark && aceText(S.aclType, x) === t; }) : -1);
}
/* ip nat pool NAME START END (netmask M | prefix-length N) (Level 5, work order 5) */
function natPool(S, a, off) {
  const nm = a[0]; if (!nm) return inc; S.sw.natPools = S.sw.natPools || {};
  if (off) { if (S.sw.nat.some(function (x) { return x.pool === nm; })) return ["%Pool " + nm + " in use, cannot destroy"]; delete S.sw.natPools[nm]; return []; }
  if (!ip4(a[1]) || !ip4(a[2])) return a.length < 3 ? inc : bad;
  let mask = null; if (/^n/i.test(a[3] || "")) { if (!ip4(a[4] || "")) return a[4] ? bad : inc; mask = a[4]; } else if (/^p/i.test(a[3] || "")) { if (!/^\d+$/.test(a[4] || "") || +a[4] > 32) return a[4] ? bad : inc; mask = s4(Math.pow(2, 32) - Math.pow(2, 32 - +a[4])); } else return a[3] ? bad : inc;
  if (n4(a[1]) > n4(a[2])) return ["%End address less than starting address"];
  if (netOf(a[1], mask) !== netOf(a[2], mask)) return ["%Start and end addresses on different subnets"];
  S.sw.natPools[nm] = { start: a[1], end: a[2], mask: mask }; return [];
}
function natRule(S, a, off) {
  /* inside source list N interface X overload | inside source static [tcp|udp] LOCAL [LPORT] (interface X | GLOBAL) [GPORT] */
  if (!/^inside$/i.test(a[0] || "") || !/^source$/i.test(a[1] || "")) return a.length ? bad : inc;
  const w = (a[2] || "").toLowerCase();
  if (w === "list") {
    const list = a[3]; if (!list) return inc;
    if (/^pool$/i.test(a[4] || "")) {   /* onto a pool of public addresses (Level 5, work order 5): any outside interface carries it */
      const nm = a[5]; if (!nm) return inc; if (!off && !(S.sw.natPools || {})[nm]) return ["%Pool " + nm + " not found"];
      S.sw.nat = S.sw.nat.filter(function (x) { return x.list !== list; }); if (!off) S.sw.nat.push({ list: list, pool: nm, overload: (a[6] || "").toLowerCase() === "overload" }); return [];
    }
    if (!/^interface$/i.test(a[4] || "")) return a[4] ? ["% Only PAT onto an interface's address or a pool is set up here: ip nat inside source list " + list + " interface <outside interface> overload, or pool <name> overload"] : inc;
    const f = rtName(a, 5); if (!f || f.err) return f && f.err === "incomplete" ? inc : bad;
    const ov = (a[5 + f.used] || "").toLowerCase() === "overload";
    const rule = { list: list, iface: f.name, overload: ov };
    S.sw.nat = S.sw.nat.filter(function (x) { return x.list !== list; });
    if (!off) S.sw.nat.push(rule);
    return [];
  }
  if (w === "static") {
    let i = 3, proto = null; if (/^(tcp|udp)$/i.test(a[3] || "")) { proto = a[3].toLowerCase(); i = 4; }
    const loc = a[i]; if (!ip4(loc)) return loc ? bad : inc; i++;
    let lport = null; if (proto) { if (!/^\d+$/.test(a[i] || "")) return inc; lport = +a[i]; i++; }
    let out = null, oif = null;
    if (/^interface$/i.test(a[i] || "")) { const f = rtName(a, i + 1); if (!f || f.err) return bad; oif = f.name; i += 1 + f.used; }
    else { if (!ip4(a[i])) return a[i] ? bad : inc; out = a[i]; i++; }
    let gport = null; if (proto) { if (!/^\d+$/.test(a[i] || "")) return inc; gport = +a[i]; i++; }
    const st = { proto: proto, local: loc, lport: lport, global: out, iface: oif, gport: gport };
    const same = function (x) { return x.local === st.local && x.lport === st.lport && x.proto === st.proto; };
    S.sw.statics = S.sw.statics.filter(function (x) { return !same(x); });
    if (!off) S.sw.statics.push(st);
    return [];
  }
  return bad;
}
function ipRoute(S, a, off) {
  if (a.length < 3) return inc; if (!ip4(a[0]) || !isMask(a[1])) return bad;
  const net = a[0], mask = a[1]; if (netOf(net, mask) !== net) return ["%Inconsistent address and mask"];
  let nh = null, iface = null, used = 1; if (ip4(a[2])) nh = a[2]; else if (/^null0?$/i.test(a[2] || "")) { iface = "Null0"; if (/^null$/i.test(a[2]) && a[3] === "0") used = 2; } else { const f = rtName(a, 2) || tunName(a, 2); if (!f || f.err) return bad; iface = f.name; used = f.used; }   /* a tunnel can be the way out too (Level 5, work order 9). Null0: the bit bucket (Level 5, work order 5: the route a BGP network statement needs) */
  /* a distance of its own (1 to 255): a floating static route, believed only while nothing better knows the way (Level 5, work order 4) */
  const dv = a[2 + used]; if (dv != null && (!/^\d+$/.test(dv) || +dv < 1 || +dv > 255)) return bad; const ad = dv != null ? +dv : null;
  const same = function (x) { return x.net === net && x.mask === mask && x.nh === nh && x.iface === iface; };
  if (off) { S.sw.routes = S.sw.routes.filter(function (x) { return !(x.net === net && x.mask === mask && (a.length < 3 || same(x))); }); return []; }
  const had = S.sw.routes.find(same); if (had) { if (ad != null) had.ad = ad; else delete had.ad; } else S.sw.routes.push(ad != null ? { net: net, mask: mask, nh: nh, iface: iface, ad: ad } : { net: net, mask: mask, nh: nh, iface: iface });
  return [];
}
function excluded(S, a, off) {
  if (!a.length) return inc; if (!ip4(a[0]) || (a[1] && !ip4(a[1]))) return bad;
  const lo = a[0], hi = a[1] || a[0]; if (n4(hi) < n4(lo)) return ["% Invalid input detected at '^' marker.", "  (the high address comes second)"];
  S.sw.excluded = S.sw.excluded.filter(function (x) { return !(x[0] === lo && x[1] === hi); });
  if (!off) S.sw.excluded.push([lo, hi]);
  return [];
}

const RT_IFACE = [
  ["description", "Interface specific description", function (S, a, raw) { const d = raw.replace(/^\s*\S+\s*/, ""); if (!d) return inc; return setIfs(S, "desc", d.slice(0, 240)); }],
  ["ip", "Interface Internet Protocol config commands", [
    ["address", "Set the IP address of an interface", function (S, a) { return rtAddress(S, a); }, { sub: [["A.B.C.D", "IP address"], ["dhcp", "IP Address negotiated via DHCP"]] }],
    ["nat", "NAT interface commands", [["inside", "Inside interface for address translation", function (S) { return setIfs(S, "nat", "inside"); }], ["outside", "Outside interface for address translation", function (S) { return setIfs(S, "nat", "outside"); }]]],
    ["access-group", "Specify access control for packets", function (S, a) { return accessGroup(S, a, false); }, { sub: [["WORD", "Access list name or number, then in or out"]] }],
    ["ospf", "OSPF interface commands", [
      ["cost", "Interface cost", function (S, a) { if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 65535) return bad; return setIfs(S, "ospfCost", +a[0]); }],
      ["priority", "Router priority", function (S, a) { if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] > 255) return bad; return setIfs(S, "ospfPri", +a[0]); }]]],
    ["mtu", "Set IP Maximum Transmission Unit", function (S, a) { if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] < 68 || +a[0] > 1500) return ["% Invalid input detected at '^' marker.", "  (68 to 1500 bytes)"]; return setIfs(S, "mtu", +a[0]); }],
    ["helper-address", "Specify a destination address for UDP broadcasts", function (S, a) { if (!a.length) return inc; if (!ip4(a[0])) return bad; S.ifs.forEach(function (n) { const f = ifOf(S.sw, n); if (!f) return; f.helpers = f.helpers || []; if (f.helpers.indexOf(a[0]) < 0) f.helpers.push(a[0]); }); return []; }, { sub: [["A.B.C.D", "IP destination address"]] }]]],
  ["encapsulation", "Set encapsulation type for an interface", [["dot1Q", "IEEE 802.1Q Virtual LAN", function (S, a) { return encap(S, ["dot1q"].concat(a)); }, { sub: [["<1-4094>", "IEEE 802.1Q VLAN ID, then native for the untagged VLAN"]] }]]],
  ["speed", "Configure speed operation.", [["10", "Force 10 Mbps operation", function (S) { return setIfs(S, "speed", "10"); }], ["100", "Force 100 Mbps operation", function (S) { return setIfs(S, "speed", "100"); }], ["1000", "Force 1000 Mbps operation", function (S) { return setIfs(S, "speed", "1000"); }], ["auto", "Enable AUTO speed configuration", function (S) { return setIfs(S, "speed", "auto"); }]]],
  ["duplex", "Configure duplex operation.", [["full", "Force full duplex operation", function (S) { return setIfs(S, "duplex", "full"); }], ["half", "Force half-duplex operation", function (S) { return setIfs(S, "duplex", "half"); }], ["auto", "Enable AUTO duplex configuration", function (S) { return setIfs(S, "duplex", "auto"); }]]],
  ["shutdown", "Shutdown the selected interface", function (S) { setIfs(S, "shutdown", true); return S.ifs.map(function (n) { return "%LINK-5-CHANGED: Interface " + n + ", changed state to administratively down"; }); }],
  ["lldp", "LLDP interface subcommands", [["transmit", "Enable LLDP transmission on interface", function (S) { return lldpIf(S, "lldpTx", true); }], ["receive", "Enable LLDP reception on interface", function (S) { return lldpIf(S, "lldpRx", true); }]]],
  ["no", "Negate a command or set its defaults", [
    ["lldp", "LLDP interface subcommands", [["transmit", "Enable LLDP transmission on interface", function (S) { return lldpIf(S, "lldpTx", false); }], ["receive", "Enable LLDP reception on interface", function (S) { return lldpIf(S, "lldpRx", false); }]]],
    ["shutdown", "Shutdown the selected interface", function (S) { setIfs(S, "shutdown", false); return S.ifs.map(function (n) { const st = rtStatus(S.sw, n); return "%LINK-3-UPDOWN: Interface " + n + ", changed state to " + (st[0] === "up" ? "up" : "down"); }); }],
    ["description", "Interface specific description", function (S) { return setIfs(S, "desc", ""); }],
    ["ip", "Interface Internet Protocol config commands", [
      ["address", "Set the IP address of an interface", function (S) { S.ifs.forEach(function (n) { const f = ifOf(S.sw, n); f.ip = null; f.mask = null; f.dhcp = false; }); return []; }],
      ["nat", "NAT interface commands", [["inside", "Inside interface for address translation", function (S) { return setIfs(S, "nat", null); }], ["outside", "Outside interface for address translation", function (S) { return setIfs(S, "nat", null); }]]],
      ["access-group", "Specify access control for packets", function (S, a) { return accessGroup(S, a, true); }],
      ["ospf", "OSPF interface commands", [["cost", "Interface cost", function (S) { return setIfs(S, "ospfCost", undefined); }], ["priority", "Router priority", function (S) { return setIfs(S, "ospfPri", undefined); }]]],
      ["mtu", "Set IP Maximum Transmission Unit", function (S) { return setIfs(S, "mtu", undefined); }],
      ["helper-address", "Specify a destination address for UDP broadcasts", function (S, a) { S.ifs.forEach(function (n) { const f = ifOf(S.sw, n); if (!f) return; if (a.length && f.helpers) f.helpers = f.helpers.filter(function (h) { return h !== a[0]; }); if (!a.length || (f.helpers && !f.helpers.length)) delete f.helpers; }); return []; }]]],
    ["encapsulation", "Set encapsulation type for an interface", [["dot1Q", "IEEE 802.1Q Virtual LAN", function (S) { S.ifs.forEach(function (n) { if (isSub(n)) { const f = S.sw.subs[n]; f.vlan = null; f.native = false; f.ip = null; f.mask = null; } }); return []; }]]],
    ["speed", "Configure speed operation.", function (S) { return setIfs(S, "speed", "auto"); }],
    ["duplex", "Configure duplex operation.", function (S) { return setIfs(S, "duplex", "auto"); }],
    ["tunnel", "protocol-over-protocol tunneling", [["source", "source of tunnel packets", function (S) { return setIfs(S, "src", null); }], ["destination", "destination of tunnel", function (S) { return setIfs(S, "dst", null); }], ["mode", "tunnel encapsulation method", function (S) { return setIfs(S, "mode", "gre"); }], ["protection", "Enable tunnel protection", function (S) { return setIfs(S, "prot", null); }]]]]],
  ["tunnel", "protocol-over-protocol tunneling", [
    ["source", "source of tunnel packets", function (S, a) { if (!onTun(S)) return bad; if (!a.length) return inc; const f = rtName(a, 0); if (!f || f.err || f.sub != null) return f && f.err === "incomplete" ? inc : bad; return setIfs(S, "src", f.name); }, { sub: [["GigabitEthernet", "the interface whose address the tunnel's packets come from"]] }],
    ["destination", "destination of tunnel", function (S, a) { if (!onTun(S)) return bad; if (!a.length) return inc; if (!ip4(a[0])) return bad; return setIfs(S, "dst", a[0]); }, { sub: [["A.B.C.D", "ip address of the far end"]] }],
    ["mode", "tunnel encapsulation method", [["ipsec", "IPSec tunnel encapsulation", [["ipv4", "over IPv4", function (S) { if (!onTun(S)) return bad; return setIfs(S, "mode", "ipsec"); }]]], ["gre", "generic route encapsulation protocol", [["ip", "over IP", function (S) { if (!onTun(S)) return bad; return setIfs(S, "mode", "gre"); }]]]]],
    ["protection", "Enable tunnel protection", [["ipsec", "IPSec", [["profile", "Determine the ipsec policy profile to use.", function (S, a) { if (!onTun(S)) return bad; if (!a.length) return inc; if (!(S.sw.ipsecProfiles || {})[a[0]]) return ["% IPSec profile " + a[0] + " not found"]; return setIfs(S, "prot", a[0]); }, { sub: [["WORD", "Profile name"]] }]]]]]]],
  ["interface", "Select an interface to configure", null],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; S.ifs = null; return []; }],
  ["exit", "Exit from interface configuration mode", function (S) { S.mode = "config"; S.ifs = null; return []; }]
];
const RT_POOL = [
  ["network", "Network number and mask", function (S, a) {
    if (!a.length) return inc; if (!ip4(a[0])) return bad;
    let mask = a[1]; if (mask && /^\/\d+$/.test(mask)) mask = lenMask(+mask.slice(1)); if (!mask) return inc; if (!isMask(mask)) return bad;
    if (netOf(a[0], mask) !== a[0]) return ["% " + a[0] + " is not a network address with mask " + mask];
    const P = S.sw.pools[S.pool]; if (P.host) return ["% This pool binds a host: a network needs a pool of its own"];
    P.network = a[0]; P.mask = mask; return [];
  }, { sub: [["A.B.C.D", "Network number in dotted-decimal notation, then its mask (or /prefix)"]] }],
  /* a manual binding (a reservation): a pool of its own for one host, matched on what the client sends to name itself */
  ["host", "Client IP address and mask", function (S, a) {
    if (!a.length) return inc; if (!ip4(a[0])) return bad;
    const P = S.sw.pools[S.pool]; if (P.network) return ["% This pool hands out a network: a host binding needs a pool of its own"];
    let mask = a[1]; if (mask && /^\/\d+$/.test(mask)) mask = lenMask(+mask.slice(1)); if (!mask) mask = classMask(a[0]); if (!isMask(mask)) return bad;   /* no mask: the address's class mask, as on the real thing */
    const net = netOf(a[0], mask), size = Math.pow(2, 32 - bits(mask));
    if (size > 2 && (a[0] === net || n4(a[0]) === n4(net) + size - 1)) return ["% " + a[0] + " is not a host address with mask " + mask];
    P.host = a[0]; P.hostMask = mask; return [];
  }, { sub: [["A.B.C.D", "IP address in dotted-decimal notation, then its mask (or /prefix)"]] }],
  ["client-identifier", "Client identifier", function (S, a) { if (!a.length) return inc; const h = hexId(a[0]); if (!h) return bad; S.sw.pools[S.pool].clientId = h; return []; }, { sub: [["H.H.H", "Dotted-hexadecimal string"]] }],
  ["hardware-address", "Client hardware address", function (S, a) { if (!a.length) return inc; const h = hexId(a[0]); if (!h || h.length !== 12 || (a[1] && !/^(ethernet|ieee802|1|6)$/i.test(a[1]))) return bad; S.sw.pools[S.pool].hw = h; return []; }, { sub: [["H.H.H", "Dotted-hexadecimal string"]] }],
  ["default-router", "Default routers", function (S, a) { if (!a.length) return inc; if (!a.every(ip4)) return bad; S.sw.pools[S.pool].router = a.slice(0, 8); return []; }, { sub: [["A.B.C.D", "The gateway's address, as the clients will use it"]] }],
  ["dns-server", "DNS servers", function (S, a) { if (!a.length) return inc; if (!a.every(ip4)) return bad; S.sw.pools[S.pool].dns = a.slice(0, 8); return []; }, { sub: [["A.B.C.D", "Server's address"]] }],
  ["domain-name", "Domain name", function (S, a) { if (!a.length) return inc; S.sw.pools[S.pool].domain = a[0]; return []; }],
  ["lease", "Address lease time", function (S, a) { if (!a.length) return inc; if (/^infinite$/i.test(a[0])) { S.sw.pools[S.pool].lease = "infinite"; return []; } if (!/^\d+$/.test(a[0])) return bad; S.sw.pools[S.pool].lease = [+a[0], +(a[1] || 0), +(a[2] || 0)]; return []; }, { sub: [["<0-365>", "Days, then hours and minutes"], ["infinite", "Infinite lease"]] }],
  ["no", "Negate a command or set its defaults", [
    ["network", "Network number and mask", function (S) { const P = S.sw.pools[S.pool]; P.network = null; P.mask = null; return []; }],
    ["host", "Client IP address and mask", function (S) { const P = S.sw.pools[S.pool]; P.host = null; P.hostMask = null; return []; }],
    ["client-identifier", "Client identifier", function (S) { S.sw.pools[S.pool].clientId = null; return []; }],
    ["hardware-address", "Client hardware address", function (S) { S.sw.pools[S.pool].hw = null; return []; }],
    ["default-router", "Default routers", function (S) { S.sw.pools[S.pool].router = []; return []; }],
    ["dns-server", "DNS servers", function (S) { S.sw.pools[S.pool].dns = []; return []; }],
    ["domain-name", "Domain name", function (S) { S.sw.pools[S.pool].domain = null; return []; }],
    ["lease", "Address lease time", function (S) { S.sw.pools[S.pool].lease = [1, 0, 0]; return []; }]]],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; S.pool = null; return []; }],
  ["exit", "Exit from DHCP pool configuration mode", function (S) { S.mode = "config"; S.pool = null; return []; }]
];
const RT_NACL = [
  ["<1-2147483647>", "Sequence Number", aclSeqLine],
  ["permit", "Specify packets to forward", function (S, a) { return aclLine(S, S.acl, S.aclType, ["permit"].concat(a)); }],
  ["deny", "Specify packets to reject", function (S, a) { return aclLine(S, S.acl, S.aclType, ["deny"].concat(a)); }],
  ["remark", "Access list entry comment", function (S, a) { return aclLine(S, S.acl, S.aclType, ["remark"].concat(a)); }],
  ["no", "Negate a command or set its defaults", [
    ["<1-2147483647>", "Sequence Number", function (S, a, raw) { const L = S.sw.acls[S.acl]; return aclDrop(S, L ? aclSeqs(L).indexOf(seqWord(raw)) : -1); }],
    ["permit", "Specify packets to forward", function (S, a) { return aclDropText(S, ["permit"].concat(a)); }],
    ["deny", "Specify packets to reject", function (S, a) { return aclDropText(S, ["deny"].concat(a)); }],
    ["remark", "Access list entry comment", function (S, a) { const L = S.sw.acls[S.acl], t = a.join(" "); return aclDrop(S, L ? L.lines.findIndex(function (e) { return e.remark === t; }) : -1); }]]],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; S.acl = null; return []; }],
  ["exit", "Exit from access-list configuration mode", function (S) { S.mode = "config"; S.acl = null; return []; }]
];

/* OSPF on the router (Level 4: the campus's edge router originates the default): one process, in the switches' shape, so the
   simulation reads both the same way */
const wildOk = function (w) { if (!ip4(w)) return false; const b = w.split(".").map(function (p) { return (+p).toString(2).padStart(8, "0"); }).join(""); return /^0*1*$/.test(b); };
const rtOspfOf = function (r) { return r.ospf; };
const RT_ROUTER = [
  ["network", "Enable routing on an IP network", function (S, a) {
    if (a.length < 4) return inc; if (!ip4(a[0]) || !wildOk(a[1]) || !/^a/i.test(a[2]) || !/^\d+$/.test(a[3])) return bad;
    const O = rtOspfOf(S.sw); if (!O.nets.some(function (x) { return x.net === a[0] && x.wild === a[1] && x.area === +a[3]; })) O.nets.push({ net: a[0], wild: a[1], area: +a[3] }); return [];
  }, { sub: [["A.B.C.D", "Network number, then its wildcard bits, then area and its number"]] }],
  ["router-id", "router-id for this OSPF process", function (S, a) { if (!a.length) return inc; if (!ip4(a[0])) return bad; rtOspfOf(S.sw).rid = a[0]; return []; }],
  ["passive-interface", "Suppress routing updates on an interface", function (S, a) {
    if (!a.length) return inc; const O = rtOspfOf(S.sw);
    if (/^d/i.test(a[0])) { O.passiveDefault = true; O.active = []; return []; }
    const f = ifAny(a, 0); if (!f || f.err) return bad;
    if (O.passiveDefault) O.active = (O.active || []).filter(function (x) { return x !== f.name; }); else if (O.passive.indexOf(f.name) < 0) O.passive.push(f.name); return [];
  }],
  ["default-information", "Control distribution of default information", [["originate", "Distribute a default route", function (S) { rtOspfOf(S.sw).originate = true; return []; }]]],
  /* redistribute eigrp <AS> [subnets] [metric <n>] (Level 5, work order 4): EIGRP's routes into OSPF as externals. Without subnets only the
     networks at their classful size go, as the real thing warns */
  ["redistribute", "Redistribute information from another routing protocol", [["eigrp", "Enhanced Interior Gateway Routing Protocol (EIGRP)", function (S, a) {
    if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 65535) return bad;
    let sub = false, metric = null; for (let i = 1; i < a.length; i++) { if (/^s/i.test(a[i])) sub = true; else if (/^m/i.test(a[i]) && /^\d+$/.test(a[i + 1] || "")) { metric = +a[i + 1]; i++; } else return bad; }
    const O = rtOspfOf(S.sw); O.redist = O.redist || {}; O.redist.eigrp = { as: +a[0], subnets: sub, metric: metric };
    return sub ? [] : ["% Only classful networks will be redistributed"];
  }, { sub: [["<1-65535>", "Autonomous system number, then subnets"]] }]]],
  ["auto-cost", "Calculate OSPF interface cost according to bandwidth", [["reference-bandwidth", "Use reference bandwidth method to assign OSPF cost", function (S, a) {
    if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 4294967) return bad; rtOspfOf(S.sw).refBw = +a[0];
    return ["% OSPF: Reference bandwidth is changed.", "        Please ensure reference bandwidth is consistent across all routers."];
  }]]],
  ["no", "Negate a command or set its defaults", [
    ["network", "Enable routing on an IP network", function (S, a) { const O = rtOspfOf(S.sw); O.nets = O.nets.filter(function (x) { return !(x.net === a[0] && x.wild === a[1]); }); return []; }],
    ["router-id", "router-id for this OSPF process", function (S) { delete rtOspfOf(S.sw).rid; return []; }],
    ["passive-interface", "Suppress routing updates on an interface", function (S, a) {
      const O = rtOspfOf(S.sw); if (/^d/i.test(a[0] || "")) { O.passiveDefault = false; O.active = []; return []; }
      const f = ifAny(a, 0); if (!f || f.err) return bad;
      if (O.passiveDefault) { O.active = O.active || []; if (O.active.indexOf(f.name) < 0) O.active.push(f.name); } else O.passive = O.passive.filter(function (x) { return x !== f.name; }); return [];
    }],
    ["default-information", "Control distribution of default information", [["originate", "Distribute a default route", function (S) { delete rtOspfOf(S.sw).originate; return []; }]]],
    ["redistribute", "Redistribute information from another routing protocol", [["eigrp", "Enhanced Interior Gateway Routing Protocol (EIGRP)", function (S) { const O = rtOspfOf(S.sw); if (O.redist) delete O.redist.eigrp; return []; }]]],
    ["auto-cost", "Calculate OSPF interface cost according to bandwidth", [["reference-bandwidth", "Use reference bandwidth method to assign OSPF cost", function (S) { rtOspfOf(S.sw).refBw = 100; return []; }]]]]],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from routing protocol configuration mode", function (S) { S.mode = "config"; return []; }]
];
/* EIGRP on the router (Level 5, work order 4: the acquired shop's router runs it, and the branch router joins it): one autonomous system */
const classfulWild = function (ip) { const o = +ip.split(".")[0]; return o < 128 ? "0.255.255.255" : o < 192 ? "0.0.255.255" : "0.0.0.255"; };
const eigOf = function (r) { return r.eigrp; };
const eigMetric = function (a, i) { const v = a.slice(i, i + 5); if (v.length < 5) return null; if (!v.every(function (x) { return /^\d+$/.test(x); })) return null; return { bw: +v[0], delay: +v[1], rel: +v[2], load: +v[3], mtu: +v[4] }; };
const RT_EIGRP = [
  ["network", "Enable routing on an IP network", function (S, a) {
    if (!a.length) return inc; if (!ip4(a[0]) || (a[1] && !wildOk(a[1]))) return bad;
    const E = eigOf(S.sw), w = a[1] || classfulWild(a[0]); if (!E.nets.some(function (x) { return x.net === a[0] && x.wild === w; })) E.nets.push({ net: a[0], wild: w }); return [];
  }, { sub: [["A.B.C.D", "Network number, then its wildcard bits (without them, the whole classful network)"]] }],
  ["passive-interface", "Suppress routing updates on an interface", function (S, a) {
    if (!a.length) return inc; const E = eigOf(S.sw);
    if (/^d/i.test(a[0])) { E.passiveDefault = true; E.active = []; return []; }
    const f = ifAny(a, 0); if (!f || f.err) return bad;
    if (E.passiveDefault) E.active = (E.active || []).filter(function (x) { return x !== f.name; }); else if (E.passive.indexOf(f.name) < 0) E.passive.push(f.name); return [];
  }],
  ["redistribute", "Redistribute IPv4 routes from another routing protocol", [["ospf", "Open Shortest Path First (OSPF)", function (S, a) {
    if (!a.length) return inc; if (!/^\d+$/.test(a[0])) return bad;
    let metric = null; if (a[1]) { if (!/^m/i.test(a[1])) return bad; metric = eigMetric(a, 2); if (!metric) return a.length < 7 ? inc : bad; }
    const E = eigOf(S.sw); E.redist = E.redist || {}; E.redist.ospf = { pid: +a[0], metric: metric }; return [];
  }, { sub: [["<1-65535>", "Process ID, then metric <bandwidth> <delay> <reliability> <load> <MTU>"]] }]]],
  ["default-metric", "Set metric of redistributed routes", function (S, a) { const m = eigMetric(a, 0); if (!m) return a.length < 5 ? inc : bad; eigOf(S.sw).defMetric = m; return []; }, { sub: [["<1-4294967295>", "Bandwidth in Kbits per second, then delay (tens of microseconds), reliability, load, MTU"]] }],
  ["eigrp", "EIGRP specific commands", [["router-id", "router-id for this EIGRP process", function (S, a) { if (!a.length) return inc; if (!ip4(a[0])) return bad; eigOf(S.sw).rid = a[0]; return []; }]]],
  ["auto-summary", "Enable automatic network number summarization", function (S) { eigOf(S.sw).auto = true; return []; }],
  ["no", "Negate a command or set its defaults", [
    ["network", "Enable routing on an IP network", function (S, a) { const E = eigOf(S.sw), w = a[1] || (a[0] && ip4(a[0]) ? classfulWild(a[0]) : null); E.nets = E.nets.filter(function (x) { return !(x.net === a[0] && x.wild === w); }); return []; }],
    ["passive-interface", "Suppress routing updates on an interface", function (S, a) {
      const E = eigOf(S.sw); if (/^d/i.test(a[0] || "")) { E.passiveDefault = false; E.active = []; return []; }
      const f = ifAny(a, 0); if (!f || f.err) return bad;
      if (E.passiveDefault) { E.active = E.active || []; if (E.active.indexOf(f.name) < 0) E.active.push(f.name); } else E.passive = E.passive.filter(function (x) { return x !== f.name; }); return [];
    }],
    ["redistribute", "Redistribute IPv4 routes from another routing protocol", [["ospf", "Open Shortest Path First (OSPF)", function (S) { const E = eigOf(S.sw); if (E.redist) delete E.redist.ospf; return []; }]]],
    ["default-metric", "Set metric of redistributed routes", function (S) { delete eigOf(S.sw).defMetric; return []; }],
    ["eigrp", "EIGRP specific commands", [["router-id", "router-id for this EIGRP process", function (S) { delete eigOf(S.sw).rid; return []; }]]],
    ["auto-summary", "Enable automatic network number summarization", function (S) { eigOf(S.sw).auto = false; return []; }]]],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from routing protocol configuration mode", function (S) { S.mode = "config"; return []; }]
];
/* BGP to the providers (Level 5, work order 5): one autonomous system per router; neighbours by address */
const bgpOf = function (r) { return r.bgp; };
const nbrOf = function (B, ip) { let n = B.nbrs.find(function (x) { return x.ip === ip; }); if (!n) { n = { ip: ip }; B.nbrs.push(n); } return n; };
const RT_BGP = [
  ["neighbor", "Specify a neighbor router", function (S, a) {
    if (!a.length) return inc; if (!ip4(a[0])) return bad; const B = bgpOf(S.sw), w = (a[1] || "").toLowerCase();
    if (!w) return inc;
    if (/^remote/.test(w)) { if (!/^\d+$/.test(a[2] || "") || +a[2] < 1 || +a[2] > 4294967295) return a[2] ? bad : inc; nbrOf(B, a[0]).remoteAs = +a[2]; return []; }
    const n = B.nbrs.find(function (x) { return x.ip === a[0] && x.remoteAs; }); if (!n) return ["% Specify remote-as or peer-group commands first"];
    if (/^w/.test(w)) { if (!/^\d+$/.test(a[2] || "") || +a[2] > 65535) return a[2] ? bad : inc; n.weight = +a[2]; return []; }
    if (/^d/.test(w)) { if (!a[2]) return inc; n.desc = a.slice(2).join(" "); return []; }
    if (/^s/.test(w)) { n.shutdown = true; return []; }
    return bad;
  }, { sub: [["A.B.C.D", "Neighbor address, then remote-as <AS>, weight <0-65535>, description <text> or shutdown"]] }],
  ["network", "Specify a network to announce via BGP", function (S, a) {
    if (!a.length) return inc; if (!ip4(a[0])) return bad; let mask = null;
    if (a[1]) { if (!/^m/i.test(a[1]) || !ip4(a[2] || "")) return a[2] ? bad : inc; mask = a[2]; } else { const o = +a[0].split(".")[0]; mask = o < 128 ? "255.0.0.0" : o < 192 ? "255.255.0.0" : "255.255.255.0"; }
    const B = bgpOf(S.sw); if (!B.nets.some(function (x) { return x.net === a[0] && x.mask === mask; })) B.nets.push({ net: a[0], mask: mask }); return [];
  }, { sub: [["A.B.C.D", "Network number, then mask <its mask> (without it, the whole classful network)"]] }],
  ["bgp", "BGP specific commands", [["router-id", "Override configured router identifier (peers will reset)", function (S, a) { if (!a.length) return inc; if (!ip4(a[0])) return bad; bgpOf(S.sw).rid = a[0]; return []; }], ["log-neighbor-changes", "Log neighbor up/down and reset reason", function () { return []; }]]],
  ["no", "Negate a command or set its defaults", [
    ["neighbor", "Specify a neighbor router", function (S, a) {
      const B = bgpOf(S.sw); if (!ip4(a[0] || "")) return a[0] ? bad : inc; const w = (a[1] || "").toLowerCase(), n = B.nbrs.find(function (x) { return x.ip === a[0]; });
      if (!w || /^remote/.test(w)) { B.nbrs = B.nbrs.filter(function (x) { return x.ip !== a[0]; }); return []; }
      if (!n) return []; if (/^w/.test(w)) delete n.weight; else if (/^d/.test(w)) delete n.desc; else if (/^s/.test(w)) delete n.shutdown; else return bad; return [];
    }],
    ["network", "Specify a network to announce via BGP", function (S, a) { const B = bgpOf(S.sw), m = a[1] && /^m/i.test(a[1]) ? a[2] : null; B.nets = B.nets.filter(function (x) { return !(x.net === a[0] && (!m || x.mask === m)); }); return []; }],
    ["bgp", "BGP specific commands", [["router-id", "Override configured router identifier", function (S) { delete bgpOf(S.sw).rid; return []; }], ["log-neighbor-changes", "Log neighbor up/down and reset reason", function () { return []; }]]]]],
  ["do", "To run exec commands in config mode", null],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from routing protocol configuration mode", function (S) { S.mode = "config"; return []; }]
];
/* ------------------------------------------------------------ the site-to-site VPN's settings (Level 5, work order 7) */
const isa = function (S) { return S.sw.isakmp || (S.sw.isakmp = { policies: {}, keys: {} }); };
const pol = function (S, k, v) { const P = isa(S).policies[S.pol]; if (P) P[k] = v; return []; };
const RT_CRYPTO = ["crypto", "Encryption module", [has(has(CONFIG, "crypto")[2], "key"),
  ["isakmp", "Configure ISAKMP Policy", [
    ["policy", "Set policy for an ISAKMP protection suite", function (S, a) { if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 10000) return bad; const I = isa(S); if (!I.policies[+a[0]]) I.policies[+a[0]] = newPolicy(+a[0]); S.mode = "isakmp"; S.pol = +a[0]; return []; }, { sub: [["<1-10000>", "Priority of protection suite"]] }],
    ["key", "Set pre-shared key for remote peer", function (S, a) { if (/^0$/.test(a[0] || "")) a = a.slice(1); if (a.length < 3) return inc; if (!/^address$/i.test(a[1])) return bad; if (!ip4(a[2])) return bad; isa(S).keys[a[2]] = a[0]; return []; }, { sub: [["WORD", "pre-shared key, then address and the peer's address"]] }]]],
  ["ipsec", "Configure IPSEC policy", [
    ["transform-set", "Define transform and settings", function (S, a) { if (a.length < 2) return inc; const t = parseTransforms(a.slice(1)); if (!t) return bad; S.sw.transformSets = S.sw.transformSets || {}; const old = S.sw.transformSets[a[0]]; t.mode = old ? old.mode : "tunnel"; S.sw.transformSets[a[0]] = t; S.mode = "trans"; S.ts = a[0]; return []; }, { sub: [["WORD", "Transform set tag, then its transforms (esp-aes 256, esp-sha256-hmac, ...)"]] }],
    ["profile", "Configure an ipsec profile", function (S, a) { if (!a.length) return inc; S.sw.ipsecProfiles = S.sw.ipsecProfiles || {}; if (!S.sw.ipsecProfiles[a[0]]) S.sw.ipsecProfiles[a[0]] = { ts: null }; S.mode = "ipsecprof"; S.prof = a[0]; return []; }, { sub: [["WORD", "Profile name"]] }]]]]];
const RT_NO_CRYPTO = ["crypto", "Encryption module", [
  ["isakmp", "Configure ISAKMP Policy", [
    ["policy", "Set policy for an ISAKMP protection suite", function (S, a) { if (!a.length) return inc; if (S.sw.isakmp) delete S.sw.isakmp.policies[+a[0]]; return []; }],
    ["key", "Set pre-shared key for remote peer", function (S, a) { if (/^0$/.test(a[0] || "")) a = a.slice(1); if (a.length < 3) return inc; if (S.sw.isakmp) delete S.sw.isakmp.keys[a[2]]; return []; }]]],
  ["ipsec", "Configure IPSEC policy", [
    ["transform-set", "Define transform and settings", function (S, a) { if (!a.length) return inc; if (S.sw.transformSets) delete S.sw.transformSets[a[0]]; return []; }],
    ["profile", "Configure an ipsec profile", function (S, a) { if (!a.length) return inc; if (S.sw.ipsecProfiles) delete S.sw.ipsecProfiles[a[0]]; return []; }]]]]];
const PICK = function (words) { return [["aes", "AES - Advanced Encryption Standard.", function (S, a) { const k = !a.length ? "aes" : a[0] === "128" ? "aes" : /^(192|256)$/.test(a[0]) ? "aes " + a[0] : null; if (!k) return bad; return pol(S, "encr", k); }, { sub: [["128", "128 bit keys."], ["192", "192 bit keys."], ["256", "256 bit keys."]] }], ["3des", ENCR_TEXT["3des"], function (S) { return pol(S, "encr", "3des"); }], ["des", ENCR_TEXT.des, function (S) { return pol(S, "encr", "des"); }]]; };
const RT_ISAKMP = [
  ["encryption", "Set encryption algorithm for protection suite", PICK()],
  ["hash", "Set hash algorithm for protection suite", Object.keys(HASH_TEXT).map(function (k) { return [k, HASH_TEXT[k], function (S) { return pol(S, "hash", k); }]; })],
  ["authentication", "Set authentication method for protection suite", Object.keys(AUTH_TEXT).map(function (k) { return [k, AUTH_TEXT[k], function (S) { return pol(S, "auth", k); }]; })],
  ["group", "Set the Diffie-Hellman group", function (S, a) { if (!a.length) return inc; if (!GROUP_TEXT[a[0]]) return bad; return pol(S, "group", +a[0]); }, { sub: Object.keys(GROUP_TEXT).map(function (k) { return [k, "Diffie-Hellman group " + GROUP_TEXT[k].slice(1)]; }) }],
  ["lifetime", "Set lifetime for ISAKMP security association", function (S, a) { if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] < 60 || +a[0] > 86400) return bad; return pol(S, "life", +a[0]); }, { sub: [["<60-86400>", "lifetime in seconds"]] }],
  ["no", "Negate a command or set its defaults", [["encryption", "Set encryption algorithm for protection suite", function (S) { return pol(S, "encr", "des"); }], ["hash", "Set hash algorithm for protection suite", function (S) { return pol(S, "hash", "sha"); }], ["authentication", "Set authentication method for protection suite", function (S) { return pol(S, "auth", "rsa-sig"); }], ["group", "Set the Diffie-Hellman group", function (S) { return pol(S, "group", 1); }], ["lifetime", "Set lifetime for ISAKMP security association", function (S) { return pol(S, "life", 86400); }]]],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from ISAKMP protection suite configuration mode", function (S) { S.mode = "config"; return []; }]];
const RT_TRANS = [
  ["mode", "encapsulation mode (transport/tunnel)", [["tunnel", "tunnel (datagram encapsulation) mode", function (S) { S.sw.transformSets[S.ts].mode = "tunnel"; return []; }], ["transport", "transport (payload encapsulation) mode", function (S) { S.sw.transformSets[S.ts].mode = "transport"; return []; }]]],
  ["no", "Negate a command or set its defaults", [["mode", "encapsulation mode (transport/tunnel)", function (S) { S.sw.transformSets[S.ts].mode = "tunnel"; return []; }]]],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from crypto transform configuration mode", function (S) { S.mode = "config"; return []; }]];
const RT_PROF = [
  ["set", "Specify parameter values", [["transform-set", "Specify list of transform sets in priority order", function (S, a) { if (!a.length) return inc; if (!(S.sw.transformSets || {})[a[0]]) return ["ERROR: transform set with tag \"" + a[0] + "\" does not exist."]; S.sw.ipsecProfiles[S.prof].ts = a[0]; return []; }, { sub: [["WORD", "Transform set name"]] }]]],
  ["no", "Negate a command or set its defaults", [["set", "Specify parameter values", [["transform-set", "Specify list of transform sets in priority order", function (S) { S.sw.ipsecProfiles[S.prof].ts = null; return []; }]]]]],
  ["end", "Exit from configure mode", function (S) { S.mode = "priv"; return []; }],
  ["exit", "Exit from crypto ipsec profile configuration mode", function (S) { S.mode = "config"; return []; }]];
const RT_CONFIG = pick(CONFIG, ["hostname", "enable", "line", "username"]).concat([RT_CRYPTO], pick(CONFIG, ["service", "banner", "ntp", "logging", "snmp-server", "do", "end", "exit"])).concat([
  ["router", "Enable a routing process", [["ospf", "Open Shortest Path First (OSPF)", function (S, a) {
    if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 65535) return bad;
    if (S.sw.ospf && S.sw.ospf.pid !== +a[0]) return ["% OSPF process " + S.sw.ospf.pid + " is already running: this router runs one"];
    S.sw.ospf = S.sw.ospf || { pid: +a[0], nets: [], passive: [], refBw: 100 }; S.mode = "router"; return [];
  }, { sub: [["<1-65535>", "Process ID"]] }], ["eigrp", "Enhanced Interior Gateway Routing Protocol (EIGRP)", function (S, a) {
    if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 65535) return bad;
    if (S.sw.eigrp && S.sw.eigrp.as !== +a[0]) return ["% EIGRP " + S.sw.eigrp.as + " is already running: this router runs one autonomous system"];
    S.sw.eigrp = S.sw.eigrp || { as: +a[0], nets: [], passive: [], auto: false }; S.mode = "eigrp"; return [];
  }, { sub: [["<1-65535>", "Autonomous system number"]] }], ["bgp", "Border Gateway Protocol (BGP)", function (S, a) {
    if (!a.length) return inc; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 4294967295) return bad;
    if (S.sw.bgp && S.sw.bgp.as !== +a[0]) return ["% BGP is already running; AS is " + S.sw.bgp.as];
    S.sw.bgp = S.sw.bgp || { as: +a[0], nbrs: [], nets: [] }; S.mode = "bgp"; return [];
  }, { sub: [["<1-4294967295>", "Autonomous system number"]] }]]],
  ["lldp", "Global LLDP configuration subcommands", [["run", "Enable LLDP", function (S) { S.sw.lldp = true; return []; }]]],
  ["interface", "Select an interface to configure", function (S, a) {
    if (!a.length) return inc;
    const t = tunName(a, 0); if (t) { if (t.err === "incomplete") return inc; if (t.err) return bad; if (!S.sw.ifs[t.name]) S.sw.ifs[t.name] = newTunnel(); S.mode = "if"; S.ifs = [t.name]; return []; }   /* a tunnel interface is made by naming it */
    const f = rtName(a, 0); if (!f) return bad; if (f.err === "incomplete") return inc; if (f.err) return bad;
    if (f.sub != null && !S.sw.subs[f.name]) S.sw.subs[f.name] = { desc: "", vlan: null, native: false, ip: null, mask: null, shutdown: false, nat: null, aclIn: null, aclOut: null };   /* a subinterface is made by naming it */
    S.mode = "if"; S.ifs = [f.name]; return [];
  }, { sub: [["GigabitEthernet", "GigabitEthernet IEEE 802.3z (add .N for a subinterface)"], ["Tunnel", "Tunnel interface"]] }],
  ["ip", "Global IP configuration subcommands", [
    has(has(CONFIG, "ip")[2], "domain-name"), has(has(CONFIG, "ip")[2], "ssh"),
    ["route", "Establish static routes", function (S, a) { return ipRoute(S, a, false); }, { sub: [["A.B.C.D", "Destination prefix, then its mask, then the next hop's address or the way-out interface"]] }],
    ["dhcp", "Configure DHCP server and relay parameters", [
      ["excluded-address", "Prevent DHCP from assigning certain addresses", function (S, a) { return excluded(S, a, false); }, { sub: [["A.B.C.D", "Low IP address, then (if a range) the high one"]] }],
      ["pool", "Configure DHCP address pools", function (S, a) { if (!a.length) return inc; if (!S.sw.pools[a[0]]) S.sw.pools[a[0]] = { network: null, mask: null, router: [], dns: [], domain: null, lease: [1, 0, 0], host: null, hostMask: null, clientId: null, hw: null }; S.mode = "dhcp"; S.pool = a[0]; return []; }, { sub: [["WORD", "Pool name"]] }]]],
    ["access-list", "Named access-list", [
      ["standard", "Standard Access List", function (S, a) { if (!a.length) return inc; return namedAcl(S, a[0], "standard"); }],
      ["extended", "Extended Access List", function (S, a) { if (!a.length) return inc; return namedAcl(S, a[0], "extended"); }]]],
    ["nat", "NAT configuration commands", function (S, a) { if (/^pool$/i.test(a[0] || "")) return natPool(S, a.slice(1), false); return natRule(S, a, false); }, { sub: [["inside", "Inside address translation"], ["pool", "Define pool of addresses"]] }]]],
  ["access-list", "Add an access list entry", function (S, a) {
    if (!a.length) return inc; if (!/^\d+$/.test(a[0])) return bad;
    const type = aclType(+a[0]); if (!type) return bad;
    if (a.length < 2) return inc;
    return aclLine(S, a[0], type, a.slice(1));
  }, { sub: [["<1-99>", "IP standard access list (sources)"], ["<100-199>", "IP extended access list (protocol, source, destination, port)"]] }],
  ["no", "Negate a command or set its defaults", pick(has(CONFIG, "no")[2], ["hostname", "enable", "username", "service", "banner", "ntp", "logging", "snmp-server"]).concat([RT_NO_CRYPTO,
    ["router", "Enable a routing process", [["ospf", "Open Shortest Path First (OSPF)", function (S) { delete S.sw.ospf; return []; }], ["eigrp", "Enhanced Interior Gateway Routing Protocol (EIGRP)", function (S) { delete S.sw.eigrp; return []; }], ["bgp", "Border Gateway Protocol (BGP)", function (S) { delete S.sw.bgp; return []; }]]],
    ["lldp", "Global LLDP configuration subcommands", [["run", "Enable LLDP", function (S) { S.sw.lldp = false; return []; }]]],
    ["interface", "Select an interface to configure", function (S, a) { const t = tunName(a, 0); if (t && !t.err) { delete S.sw.ifs[t.name]; return []; } const f = rtName(a, 0); if (!f || f.err || f.sub == null) return ["% Invalid input detected at '^' marker.", "  (only a subinterface can be removed)"]; delete S.sw.subs[f.name]; return []; }],
    ["ip", "Global IP configuration subcommands", [
      has(has(has(CONFIG, "no")[2], "ip")[2], "domain-name"),
      ["route", "Establish static routes", function (S, a) { return ipRoute(S, a, true); }],
      ["dhcp", "Configure DHCP server and relay parameters", [
        ["excluded-address", "Prevent DHCP from assigning certain addresses", function (S, a) { return excluded(S, a, true); }],
        ["pool", "Configure DHCP address pools", function (S, a) { if (!a.length) return inc; if (!S.sw.pools[a[0]]) return ["%Pool " + a[0] + " not found"]; delete S.sw.pools[a[0]]; return []; }]]],
      ["access-list", "Named access-list", [
        ["standard", "Standard Access List", function (S, a) { if (a[0]) delete S.sw.acls[a[0]]; return []; }],
        ["extended", "Extended Access List", function (S, a) { if (a[0]) delete S.sw.acls[a[0]]; return []; }]]],
      ["nat", "NAT configuration commands", function (S, a) { if (/^pool$/i.test(a[0] || "")) return natPool(S, a.slice(1), true); return natRule(S, a, true); }]]],
    ["access-list", "Add an access list entry", function (S, a) { if (!a.length) return inc; delete S.sw.acls[a[0]]; return []; }]]),
  ]]);
function namedAcl(S, name, type) {
  if (/^\d+$/.test(name)) { const t = aclType(+name); if (t && t !== type) return bad; }
  if (S.sw.acls[name] && S.sw.acls[name].type !== type) return ["% A named " + S.sw.acls[name].type + " IP access list with this name already exists"];
  if (!S.sw.acls[name]) S.sw.acls[name] = { type: type, lines: [], named: true };
  S.mode = type === "standard" ? "sacl" : "nacl"; S.acl = name; S.aclType = type; return [];
}

/* config sub-modes take the global commands that move you elsewhere, as the real thing does */
RT_IFACE.find(function (c) { return c[0] === "interface"; }).splice(2, 2, has(RT_CONFIG, "interface")[2], has(RT_CONFIG, "interface")[3]);
[RT_IFACE, RT_POOL, RT_NACL].forEach(function (t) { t.find(function (c) { return c[0] === "do"; })[2] = has(CONFIG, "do")[2]; });
const RT_LINE = LINE.filter(function (c) { return c[0] !== "vlan"; });
RT_IFACE.splice(0, 0, ["line", "Configure a terminal line", has(CONFIG, "line")[2]]);
RT_ROUTER[RT_ROUTER.findIndex(function (c) { return c[0] === "do"; })] = has(RT_CONFIG, "do");
RT_EIGRP[RT_EIGRP.findIndex(function (c) { return c[0] === "do"; })] = has(RT_CONFIG, "do");
RT_BGP[RT_BGP.findIndex(function (c) { return c[0] === "do"; })] = has(RT_CONFIG, "do");
RT_POOL.splice(0, 0, ["interface", "Select an interface to configure", has(RT_CONFIG, "interface")[2], has(RT_CONFIG, "interface")[3]]);
const RT_LINE2 = RT_LINE.map(function (c) { return c[0] === "line" ? ["line", c[1], has(CONFIG, "line")[2]] : c; });
RT_LINE2.splice(0, 0, ["interface", "Select an interface to configure", has(RT_CONFIG, "interface")[2], has(RT_CONFIG, "interface")[3]]);

/* ------------------------------------------------------------ the show outputs */
function rtBrief(r, live) {
  const L = [pad("Interface", 27) + pad("IP-Address", 16) + "OK? " + pad("Method", 7) + pad("Status", 22) + "Protocol"];
  allIfs(r).forEach(function (n) { const f = ifOf(r, n), a = addrOf(r, n, live), s = rtStatus(r, n); L.push(pad(n, 27) + pad(a ? a.ip : "unassigned", 16) + "YES " + pad(f.dhcp ? "DHCP" : f.ip ? "manual" : "unset", 7) + pad(s[0], 22) + s[1]); });
  return L;
}
function rtRoutes(r, live) {
  const T = routes(r, live), gw = T.find(function (t) { return /\*$/.test(t.code); });
  const L = ["Codes: L - local, C - connected, S - static, O - OSPF, E2 - OSPF external type 2, D - EIGRP, EX - EIGRP external, B - BGP, * - candidate default", "", gw ? "Gateway of last resort is " + (gw.nh || "0.0.0.0") + " to network 0.0.0.0" : "Gateway of last resort is not set", ""];
  T.slice().sort(function (a, b) { return n4(a.net) - n4(b.net) || bits(a.mask) - bits(b.mask); }).forEach(function (t) {
    const len = "/" + bits(t.mask);
    if (t.code === "C") L.push("C        " + t.net + len + " is directly connected, " + t.iface);
    else if (t.code === "L") L.push("L        " + t.net + len + " is directly connected, " + t.iface);
    else {
      if (/^S/.test(t.code) && !t.nh && t.iface) { L.push(pad(t.code, 9) + t.net + len + " is directly connected, " + t.iface); return; }
      L.push(pad(t.code + (t.ext ? (/\*$/.test(t.code) ? "" : " ") + t.ext : ""), 9) + t.net + len + " [" + AD_OF(t) + "/" + (t.metric || 0) + "] via " + (t.nh || t.iface) + (t.nh && t.iface ? ", " + t.iface : ""));
      (t.paths || []).slice(1).forEach(function (h) { L.push(" ".repeat(9 + (t.net + len).length + 1) + "[" + AD_OF(t) + "/" + (t.metric || 0) + "] via " + h.nh + ", " + h.iface); });   /* equal-cost paths */
    }
  });
  return L;
}
function rtAcls(r, only, live) {
  const L = [], hits = (live && live("hits")) || {};
  Object.keys(r.acls).filter(function (k) { return !only || k === only; }).sort(function (a, b) { const x = /^\d+$/.test(a), y = /^\d+$/.test(b); return x && y ? +a - +b : x ? -1 : y ? 1 : a < b ? -1 : 1; }).forEach(function (k) {
    const A = r.acls[k], num = /^\d+$/.test(k);
    L.push((A.type === "standard" ? "Standard" : "Extended") + " IP access list " + k);
    const q = aclSeqs(A); A.lines.forEach(function (e, i) { if (e.remark) return; const h = hits[k] && hits[k][i]; L.push("    " + q[i] + " " + aceText(A.type, e) + (h ? " (" + h + " match" + (h === 1 ? "" : "es") + ")" : "")); });
    if (!num && !A.lines.filter(function (e) { return !e.remark; }).length) L.push("    (no entries: everything is denied by the implicit deny at the end)");
  });
  return L;
}
function rtBindings(r, live) {
  const B = (live && live("leases")) || [];
  const L = ["Bindings from all pools not associated with VRF:", pad("IP address", 18) + pad("Client-ID/", 22) + pad("Lease expiration", 26) + "Type", pad("", 18) + pad("Hardware address", 22)];
  B.forEach(function (b) { L.push(pad(b.ip, 18) + pad(dotHex(clientIdOf(b.mac)), 22) + pad(b.manual ? "Infinite" : b.expires || "Oct 20 2026 09:14 AM", 26) + (b.manual ? "Manual" : "Automatic")); });   /* each client by the identifier it sent */
  return L;
}
function rtPools(r, live) {
  const B = (live && live("leases")) || [], L = [];
  Object.keys(r.pools).forEach(function (k) {
    const P = r.pools[k], A = poolAddrs(r, k), used = B.filter(function (b) { return b.pool === k; }).length;
    if (P.host) { L.push("", "Pool " + k + " :", " Utilization mark (high/low)    : 100 / 0", " Subnet size (first/next)       : 0 / 0", " Total addresses                : 1", " Leased addresses               : " + used, " Excluded addresses             : 0", " Pending event                  : none", " 1 subnet is currently in the pool :", " Current index        IP address range                    Leased/Excluded/Total", " " + pad(P.host, 21) + pad(P.host + "    - " + P.host, 36) + used + "    / 0     / 1"); return; }
    L.push("", "Pool " + k + " :", " Utilization mark (high/low)    : 100 / 0", " Subnet size (first/next)       : 0 / 0", " Total addresses                : " + (P.network ? Math.pow(2, 32 - bits(P.mask)) - 2 : 0), " Leased addresses               : " + used, " Excluded addresses             : " + (P.network ? Math.pow(2, 32 - bits(P.mask)) - 2 - A.length : 0), " Pending event                  : none");
    if (P.network) L.push(" 1 subnet is currently in the pool :", " Current index        IP address range                    Leased/Excluded/Total", " " + pad(A.length > used ? A[used] : "0.0.0.0", 21) + pad(s4(n4(P.network) + 1) + "    - " + s4(n4(P.network) + Math.pow(2, 32 - bits(P.mask)) - 2), 36) + used + "    / " + (Math.pow(2, 32 - bits(P.mask)) - 2 - A.length) + "     / " + (Math.pow(2, 32 - bits(P.mask)) - 2));
    else L.push(" (no network: this pool hands out nothing)");
  });
  return L.length ? L : ["% No DHCP pools are configured"];
}
/* the router's ARP table (show ip arp, show arp): its own addresses (no age), then what it has heard on each network */
function rtArp(live) {
  const T = (live && live("arp")) || [];
  return [pad("Protocol", 10) + pad("Address", 17) + pad("Age (min)", 11) + pad("Hardware Addr", 16) + pad("Type", 7) + "Interface"].concat(T.map(function (e) { return pad("Internet", 10) + pad(e.ip, 17) + pad(e.own ? "-" : String(e.age), 11) + pad(e.mac, 16) + pad("ARPA", 7) + e.iface; }));
}
function rtNat(r, live) {
  const T = (live && live("nat")) || [];
  const L = [pad("Pro", 5) + pad("Inside global", 22) + pad("Inside local", 22) + pad("Outside local", 22) + "Outside global"];
  (r.statics || []).forEach(function (x) {   /* the static mappings (port forwards), listed whether or not anything has used them */
    const ga = x.iface ? addrOf(r, x.iface, live) : null, g = x.iface ? (ga ? ga.ip : null) : x.global; if (!g) return;
    L.push(pad(x.proto || "---", 5) + pad(g + (x.gport != null ? ":" + x.gport : ""), 22) + pad(x.local + (x.lport != null ? ":" + x.lport : ""), 22) + pad("---", 22) + "---");
  });
  T.forEach(function (t) { L.push(pad(t.proto, 5) + pad(t.ig, 22) + pad(t.il, 22) + pad(t.ol, 22) + t.og); });
  return L;
}
function rtIfDetail(r, n, live) {
  if (isTun(n)) return tunDetail(r, n, live);
  const f = ifOf(r, n), s = rtStatus(r, n), a = addrOf(r, n, live);
  const L = [n + " is " + s[0] + ", line protocol is " + s[1], "  Hardware is BR-4200 Gigabit Ethernet, address is " + r.mac + " (bia " + r.mac + ")"];
  if (f.desc) L.push("  Description: " + f.desc);
  L.push(a ? "  Internet address is " + a.ip + "/" + bits(a.mask) : "  Internet address is not set");
  if (isSub(n)) L.push("  Encapsulation 802.1Q Virtual LAN, Vlan ID  " + (f.vlan || "(none)") + (f.native ? " (native)" : ""));
  else L.push("  MTU 1500 bytes, BW 1000000 Kbit/sec, DLY 10 usec,", "  Full Duplex, 1000Mbps, media type is " + (RT_SFP.indexOf(n) >= 0 ? "SFP" : "RJ45"));
  if (f.aclIn || f.aclOut) L.push("  Inbound  access list is " + (f.aclIn || "not set"), "  Outgoing access list is " + (f.aclOut || "not set"));
  return L;
}
function rtRunning(r, startup) {
  const L = ["Building configuration...", "", "Current configuration : " + (1400 + JSON.stringify(r.subs).length % 900) + " bytes", "!", "version 4.2", r.encrypt ? "service password-encryption" : "no service password-encryption", "!", "hostname " + r.hostname, "!"];
  const pw = function (p, kind) { return pwText(r, p, kind); };
  if (r.enableSecret) L.push("enable secret " + pw(r.enableSecret, "secret"));
  if (r.enablePassword) L.push("enable password " + pw(r.enablePassword));
  if (r.enableSecret || r.enablePassword) L.push("!");
  r.excluded.forEach(function (x) { L.push("ip dhcp excluded-address " + x[0] + (x[1] !== x[0] ? " " + x[1] : "")); });
  if (r.excluded.length) L.push("!");
  Object.keys(r.pools).forEach(function (k) { const P = r.pools[k]; L.push("ip dhcp pool " + k); if (P.host) L.push(" host " + P.host + " " + P.hostMask); if (P.clientId) L.push(" client-identifier " + dotHex(P.clientId)); if (P.hw) L.push(" hardware-address " + dotHex(P.hw)); if (P.network) L.push(" network " + P.network + " " + P.mask); if (P.router.length) L.push(" default-router " + P.router.join(" ")); if (P.dns.length) L.push(" dns-server " + P.dns.join(" ")); if (P.domain) L.push(" domain-name " + P.domain); if (P.lease === "infinite") L.push(" lease infinite"); else if (P.lease.join() !== "1,0,0") L.push(" lease " + P.lease.filter(function (x, i) { return i === 0 || x; }).join(" ")); L.push("!"); });
  if (r.domain) L.push("ip domain-name " + r.domain);
  Object.keys(r.users).forEach(function (u) { L.push("username " + u + " secret " + pw(r.users[u], "secret")); });
  if (r.domain || Object.keys(r.users).length) L.push("!");
  const I = r.isakmp;   /* the VPN's settings (Level 5, work order 7): only what differs from the defaults, as this kind of router prints them */
  if (I && (Object.keys(I.policies).length || Object.keys(I.keys).length)) { Object.keys(I.policies).map(Number).sort(function (a, b) { return a - b; }).forEach(function (k) { const P = I.policies[k]; L.push("crypto isakmp policy " + k); if (P.encr !== "des") L.push(" encr " + P.encr); if (P.hash !== "sha") L.push(" hash " + P.hash); if (P.auth !== "rsa-sig") L.push(" authentication " + P.auth); if (P.group !== 1) L.push(" group " + P.group); if (P.life !== 86400) L.push(" lifetime " + P.life); }); Object.keys(I.keys).forEach(function (ip) { L.push("crypto isakmp key " + I.keys[ip] + " address " + ip); }); L.push("!"); }
  Object.keys(r.transformSets || {}).forEach(function (k) { const T = r.transformSets[k]; L.push("crypto ipsec transform-set " + k + " " + transformText(T)); L.push(" mode " + (T.mode || "tunnel")); L.push("!"); });
  Object.keys(r.ipsecProfiles || {}).forEach(function (k) { L.push("crypto ipsec profile " + k); if (r.ipsecProfiles[k].ts) L.push(" set transform-set " + r.ipsecProfiles[k].ts); L.push("!"); });
  allIfs(r).forEach(function (n) {
    const f = ifOf(r, n); L.push("interface " + n);
    if (f.desc) L.push(" description " + f.desc);
    if (isSub(n) && f.vlan) L.push(" encapsulation dot1Q " + f.vlan + (f.native ? " native" : ""));
    L.push(f.dhcp ? " ip address dhcp" : f.ip ? " ip address " + f.ip + " " + f.mask : " no ip address");
    if (f.aclIn) L.push(" ip access-group " + f.aclIn + " in");
    if (f.aclOut) L.push(" ip access-group " + f.aclOut + " out");
    if (f.nat) L.push(" ip nat " + f.nat);
    (f.helpers || []).forEach(function (h) { L.push(" ip helper-address " + h); });
    if (f.mtu) L.push(" ip mtu " + f.mtu); if (f.ospfCost) L.push(" ip ospf cost " + f.ospfCost); if (f.ospfPri != null) L.push(" ip ospf priority " + f.ospfPri);
    if (f.lldpTx === false) L.push(" no lldp transmit"); if (f.lldpRx === false) L.push(" no lldp receive");
    if (isTun(n)) { if (f.src) L.push(" tunnel source " + f.src); if (f.mode === "ipsec") L.push(" tunnel mode ipsec ipv4"); if (f.dst) L.push(" tunnel destination " + f.dst); if (f.prot) L.push(" tunnel protection ipsec profile " + f.prot); }
    if (f.shutdown) L.push(" shutdown");
    if (!isSub(n) && !isTun(n)) { if (f.speed !== "auto") L.push(" speed " + f.speed); if (f.duplex !== "auto") L.push(" duplex " + f.duplex); }
    L.push("!");
  });
  if (r.ospf) { const O = r.ospf; L.push("router ospf " + O.pid); if (O.rid) L.push(" router-id " + O.rid); if (O.refBw && O.refBw !== 100) L.push(" auto-cost reference-bandwidth " + O.refBw);
    if (O.passiveDefault) { L.push(" passive-interface default"); (O.active || []).forEach(function (n) { L.push(" no passive-interface " + n); }); } else O.passive.forEach(function (n) { L.push(" passive-interface " + n); });
    if (O.redist && O.redist.eigrp) L.push(" redistribute eigrp " + O.redist.eigrp.as + (O.redist.eigrp.metric != null ? " metric " + O.redist.eigrp.metric : "") + (O.redist.eigrp.subnets ? " subnets" : ""));
    O.nets.forEach(function (x) { L.push(" network " + x.net + " " + x.wild + " area " + x.area); }); if (O.originate) L.push(" default-information originate"); L.push("!"); }
  if (r.eigrp) { const E = r.eigrp, M = function (m) { return m.bw + " " + m.delay + " " + m.rel + " " + m.load + " " + m.mtu; }; L.push("router eigrp " + E.as);
    if (E.rid) L.push(" eigrp router-id " + E.rid); if (E.passiveDefault) { L.push(" passive-interface default"); (E.active || []).forEach(function (n) { L.push(" no passive-interface " + n); }); } else E.passive.forEach(function (n) { L.push(" passive-interface " + n); });
    if (E.defMetric) L.push(" default-metric " + M(E.defMetric)); if (E.redist && E.redist.ospf) L.push(" redistribute ospf " + E.redist.ospf.pid + (E.redist.ospf.metric ? " metric " + M(E.redist.ospf.metric) : ""));
    E.nets.forEach(function (x) { L.push(" network " + x.net + " " + x.wild); }); if (E.auto) L.push(" auto-summary"); L.push("!"); }
  if (r.bgp) { const G = r.bgp; L.push("router bgp " + G.as); if (G.rid) L.push(" bgp router-id " + G.rid); L.push(" bgp log-neighbor-changes");
    G.nets.forEach(function (x) { L.push(" network " + x.net + " mask " + x.mask); });
    G.nbrs.forEach(function (n) { if (n.remoteAs) L.push(" neighbor " + n.ip + " remote-as " + n.remoteAs); if (n.desc) L.push(" neighbor " + n.ip + " description " + n.desc); if (n.shutdown) L.push(" neighbor " + n.ip + " shutdown"); if (n.weight != null) L.push(" neighbor " + n.ip + " weight " + n.weight); }); L.push("!"); }
  Object.keys(r.natPools || {}).forEach(function (k) { const P = r.natPools[k]; L.push("ip nat pool " + k + " " + P.start + " " + P.end + " netmask " + P.mask); });
  r.nat.forEach(function (x) { L.push("ip nat inside source list " + x.list + (x.pool ? " pool " + x.pool : " interface " + x.iface) + (x.overload ? " overload" : "")); });
  r.statics.forEach(function (x) { L.push("ip nat inside source static " + (x.proto ? x.proto + " " : "") + x.local + (x.lport != null ? " " + x.lport : "") + (x.iface ? " interface " + x.iface : " " + x.global) + (x.gport != null ? " " + x.gport : "")); });
  r.routes.forEach(function (x) { L.push("ip route " + x.net + " " + x.mask + " " + (x.nh || x.iface) + (x.ad != null ? " " + x.ad : "")); });
  if (r.nat.length || r.statics.length || r.routes.length) L.push("!");
  Object.keys(r.acls).forEach(function (k) {
    const A = r.acls[k];
    if (A.named) { L.push("ip access-list " + A.type + " " + k); A.lines.forEach(function (e) { L.push(" " + aceText(A.type, e)); }); }
    else A.lines.forEach(function (e) { L.push("access-list " + k + " " + aceText(A.type, e)); });
  });
  if (Object.keys(r.acls).length) L.push("!");
  if (r.lldp === false) L.push("no lldp run", "!");
  if (r.banner != null) L.push("banner motd ^C" + r.banner + "^C", "!");
  svcLines(r, L);
  L.push("line con 0"); if (r.con.timeout) L.push(" exec-timeout " + r.con.timeout[0] + " " + r.con.timeout[1]); if (r.con.password) L.push(" password " + pw(r.con.password)); if (r.con.login) L.push(r.con.login === "local" ? " login local" : " login");
  L.push("line vty 0 4"); if (r.vty.acl) L.push(" access-class " + r.vty.acl + " in"); if (r.vty.timeout) L.push(" exec-timeout " + r.vty.timeout[0] + " " + r.vty.timeout[1]); if (r.vty.password) L.push(" password " + pw(r.vty.password)); if (r.vty.login) L.push(r.vty.login === "local" ? " login local" : " login"); L.push(" transport input " + r.vty.transport);
  L.push("!", "end");
  return L;
}
function rtPing(S, a) {
  if (!a.length || !ip4(a[0])) return a.length ? ["% Unrecognized host or address, or protocol not running."] : inc;
  const r = S.reach ? S.reach(a[0]) : null, ok = r === true || (r && r.ok), n = r && r.n != null ? r.n : ok ? 5 : 0, marks = r && r.marks ? r.marks : (ok ? "!!!!!" : ".....");
  return ["Type escape sequence to abort.", "Sending 5, 100-byte ICMP Echos to " + a[0] + ", timeout is 2 seconds:", marks, "Success rate is " + (n * 20) + " percent (" + n + "/5)" + (n ? ", round-trip min/avg/max = 1/1/2 ms" : "")];
}

/* EIGRP's show commands (Level 5, work order 4), from what the network settled (live("eigrpshow")) */
const lenOf = function (m) { return bits(m); };
function eigrpShow(S, what) {
  const E = S.sw.eigrp; if (!E) return [];
  const L = (S.live && S.live("eigrpshow")) || { as: E.as, rid: E.rid || "0.0.0.0", ifs: [], nbrs: [], routes: [], extern: [] };
  if (what === "neighbors") return ["EIGRP-IPv4 Neighbors for AS(" + E.as + ")", "H   Address                 Interface              Hold Uptime   SRTT   RTO  Q  Seq", "                                                   (sec)         (ms)       Cnt Num"].concat(L.nbrs.map(function (q, i) { return pad(i, 4) + pad(q.ip, 24) + pad(short(q.iface), 23) + pad(" 1" + (2 + q.ip.length % 3), 5) + "00:0" + (1 + i) + ":1" + (q.ip.length % 10) + "    1   100  0  " + (5 + i); }));
  if (what === "interfaces") return ["EIGRP-IPv4 Interfaces for AS(" + E.as + ")", "                       Xmit Queue   PeerQ        Mean   Pacing Time   Multicast    Pending", "Interface      Peers   Un/Reliable  Un/Reliable  SRTT   Un/Reliable   Flow Timer   Routes"].concat(L.ifs.filter(function (f) { return !f.passive; }).map(function (f) { const p = L.nbrs.filter(function (q) { return q.iface === f.name; }).length; return pad(short(f.name), 15) + pad(p, 8) + pad("0/0", 13) + pad("0/0", 13) + pad(p ? 1 : 0, 7) + pad("0/0", 14) + pad(p ? 50 : 0, 13) + "0"; }));
  const T = ["EIGRP-IPv4 Topology Table for AS(" + E.as + ")/ID(" + L.rid + ")", "Codes: P - Passive, A - Active, U - Update, Q - Query, R - Reply,", "       r - reply Status, s - sia Status", ""], rows = [];
  L.ifs.forEach(function (f) { const net = netOf(f.ip, f.mask); rows.push({ net: net, mask: f.mask, fd: 256 * (Math.floor(1e7 / f.bw) + f.delay), via: ["        via Connected, " + f.name] }); });
  L.extern.forEach(function (x) { if (rows.some(function (r) { return r.net === x.net && r.mask === x.mask; })) return; const fd = 256 * (Math.floor(1e7 / Math.max(1, x.bw)) + x.delay); rows.push({ net: x.net, mask: x.mask, fd: fd, via: ["        via Redistributed (" + fd + "/0)"] }); });
  L.routes.forEach(function (t) { rows.push({ net: t.net, mask: t.mask, fd: t.metric, via: t.paths.map(function (p) { return "        via " + p.nh + " (" + t.metric + "/" + p.rd + "), " + p.iface; }) }); });
  rows.sort(function (a, b) { return n4(a.net) - n4(b.net) || lenOf(a.mask) - lenOf(b.mask); }).forEach(function (r) { T.push("P " + r.net + "/" + lenOf(r.mask) + ", " + Math.max(1, r.via.length) + " successors, FD is " + r.fd); r.via.forEach(function (v) { T.push(v); }); });
  return T;
}
/* BGP's show commands (Level 5, work order 5), from what the network settled (live("bgpshow")) */
function bgpShow(S, a) {
  const G = S.sw.bgp; if (!G) return ["% BGP not active"];
  const L = (S.live && S.live("bgpshow")) || { rid: G.rid || "0.0.0.0", sessions: [], table: [] }, w = (a[0] || "").toLowerCase();
  const len = function (m) { return bits(m); }, nm = function (e) { return e.net === "0.0.0.0" && e.mask === "0.0.0.0" ? "0.0.0.0" : e.net + "/" + len(e.mask); };
  if (/^s/.test(w)) {
    const out = ["BGP router identifier " + L.rid + ", local AS number " + G.as, "BGP table version is " + (L.table.length + 1) + ", main routing table version " + (L.table.length + 1), L.table.length + " network entries using " + (L.table.length * 248) + " bytes of memory", "", "Neighbor        V           AS MsgRcvd MsgSent   TblVer  InQ OutQ Up/Down  State/PfxRcd"];
    L.sessions.forEach(function (q) { const up = q.state === "Established"; out.push(pad(q.ip, 16) + "4 " + pad(String(q.remoteAs).padStart(12), 12) + pad(String(up ? 9 + q.ip.length : 0).padStart(8), 8) + pad(String(up ? 8 + q.ip.length : 0).padStart(8), 8) + pad(String(up ? L.table.length + 1 : 1).padStart(9), 9) + "    0    0 " + pad(up ? "00:04:1" + (q.ip.length % 10) : "never", 9) + (up ? String(q.rcvd.length) : q.state)); });
    return out;
  }
  if (/^n/.test(w)) {
    const q = L.sessions.find(function (x) { return x.ip === a[1]; }); if (!a[1]) return inc; if (!q) return ["% No such neighbor or address family"];
    if (/^adv/i.test(a[2] || "")) return ["BGP table version is " + (L.table.length + 1) + ", local router ID is " + L.rid, "Status codes: * valid, > best", "Origin codes: i - IGP", "", "     Network          Next Hop            Metric LocPrf Weight Path"].concat(q.sent.map(function (e) { return " *>  " + pad(nm(e), 17) + pad("0.0.0.0", 20) + "0".padStart(6) + " " + "".padStart(6) + " " + "32768".padStart(6) + " i"; }), ["", "Total number of prefixes " + q.sent.length]);
    if (/^rec|^rou/i.test(a[2] || "")) return ["     Network          Next Hop            Metric LocPrf Weight Path"].concat(q.rcvd.map(function (e) { return " *>  " + pad(nm(e), 17) + pad(q.ip, 20) + "0".padStart(6) + " " + "".padStart(6) + " " + String(q.weight || 0).padStart(6) + " " + e.path.join(" ") + " i"; }), ["", "Total number of prefixes " + q.rcvd.length]);
    return ["BGP neighbor is " + q.ip + ",  remote AS " + q.remoteAs + ", external link"].concat(q.desc ? [" Description: " + q.desc] : [], ["  BGP version 4, remote router ID " + (q.state === "Established" ? q.rid : "0.0.0.0"), "  BGP state = " + q.state + (q.state === "Established" ? ", up for 00:04:1" + (q.ip.length % 10) : ""), "  Prefixes sent: " + q.sent.length + ", received: " + q.rcvd.length]).concat(q.why === "wrong-as" ? ["  Last reset never, due to BGP Notification sent, peer in wrong AS"] : q.why === "their-as" ? ["  Last reset never, due to BGP Notification received, peer in wrong AS"] : []);
  }
  const out = ["BGP table version is " + (L.table.length + 1) + ", local router ID is " + L.rid, "Status codes: s suppressed, d damped, h history, * valid, > best, i - internal,", "              r RIB-failure, S Stale, m multipath, b backup-path", "Origin codes: i - IGP, e - EGP, ? - incomplete", "", "     Network          Next Hop            Metric LocPrf Weight Path"];
  const cols = function (p) { return pad(p.nh, 20) + "0".padStart(6) + " " + "".padStart(6) + " " + String(p.weight).padStart(6) + " " + (p.path.length ? p.path.join(" ") + " " : "") + "i"; };   /* the numbers right-aligned under their headings, as the real table has them */
  L.table.forEach(function (e) { e.paths.forEach(function (p, i) { const n = i ? "" : nm(e), lead = " *" + (p.best ? ">" : " ") + "  "; if (n.length > 16) { out.push(lead + n); out.push(pad("", 22) + cols(p)); } else out.push(lead + pad(n, 17) + cols(p)); }); });
  return out;
}
/* show ip protocols on the router: OSPF's section (with what it redistributes), then EIGRP's */
function rtProtocols(S) {
  const out = [], O = S.sw.ospf, E = S.sw.eigrp;
  if (O) { const P = ospfShow(S, "protocols"), X = O.redist && O.redist.eigrp; if (X) { const i = P.findIndex(function (l) { return /Router ID/.test(l); }) + 1; P.splice(i, 0, "  It is an autonomous system boundary router", " Redistributing External Routes from,", "    eigrp " + X.as + (X.metric != null ? " with metric mapped to " + X.metric : "") + (X.subnets ? ", includes subnets in redistribution" : "")); } out.push.apply(out, P); }
  if (E) {
    const L = (S.live && S.live("eigrpshow")) || { rid: E.rid || "0.0.0.0", nbrs: [] }, X = E.redist && E.redist.ospf;
    if (out.length) out.push("");
    out.push("Routing Protocol is \"eigrp " + E.as + "\"", "  Outgoing update filter list for all interfaces is not set", "  Incoming update filter list for all interfaces is not set", "  Default networks flagged in outgoing updates", "  Default networks accepted from incoming updates");
    if (X) out.push("  Redistributing: ospf " + X.pid);
    out.push("  EIGRP-IPv4 Protocol for AS(" + E.as + ")", "    Metric weight K1=1, K2=0, K3=1, K4=0, K5=0", "    Router-ID: " + L.rid, "    Topology : 0 (base)", "      Active Timer: 3 min", "      Distance: internal 90 external 170", "      Maximum path: 4", "      Maximum hopcount 100", "      Maximum metric variance 1");
    if (E.defMetric) out.push("      Default redistribution metric is " + [E.defMetric.bw, E.defMetric.delay, E.defMetric.rel, E.defMetric.load, E.defMetric.mtu].join(" "));
    out.push("", "  Automatic Summarization: disabled", "  Maximum path: 4", "  Routing for Networks:");
    E.nets.forEach(function (x) { const cw = classfulWild(x.net); out.push("    " + (x.wild === cw ? x.net : x.net + "/" + (32 - x.wild.split(".").map(function (p) { return (+p).toString(2); }).join("").replace(/0/g, "").length))); });
    const pas = E.passiveDefault ? null : E.passive;
    if (E.passiveDefault) out.push("  Passive Interface(s):", "    (every interface but " + ((E.active || []).map(short).join(", ") || "none") + ")"); else if (pas.length) { out.push("  Passive Interface(s):"); pas.forEach(function (n) { out.push("    " + n); }); }
    out.push("  Routing Information Sources:", "    Gateway         Distance      Last Update");
    L.nbrs.forEach(function (q) { out.push("    " + pad(q.ip, 16) + pad("90", 14) + "00:01:1" + (q.ip.length % 10)); });
    out.push("  Distance: internal 90 external 170");
  }
  return out;
}
const RT_SHOW = pick(SHOW, ["startup-config", "history", "clock", "users", "ssh"]).concat([["crypto", "Encryption module", [has(has(SHOW, "crypto")[2], "key"),
  ["isakmp", "Show ISAKMP", [["sa", "Show ISAKMP Security Associations", function (S) { return ikeSaShow(S); }], ["policy", "Show ISAKMP protection suite policy", function (S) { return ikePolicyShow(S.sw); }]]],
  ["ipsec", "Show IPSEC policy", [["sa", "IPSEC SA table", function (S) { return ipsecSaShow(S); }], ["transform-set", "Crypto transform sets", function (S) { return tsShow(S.sw); }], ["profile", "ipsec profile information", function (S) { return profShow(S.sw); }]]]]]], pick(SHOW, ["ntp", "logging", "snmp"])).concat([
  ["version", "System hardware and software status", function (S) { const r = S.sw; return ["BR-4200 Network Operating System, Version 4.2.1", "", r.hostname + " uptime is " + r.uptime, "", "Model number: BR-4200 (8 x 10/100/1000 + 2 x SFP routed ports)", "Base MAC address: " + r.mac, "System serial number: " + r.serial, "", "System returned to ROM by " + (r.restart || "power-on"), "", "Configuration register: 0x2102"]; }],
  ["running-config", "Current operating configuration", function (S) { return rtRunning(S.sw); }],
  ["ip", "IP information", [
    ["interface", "IP interface status and configuration", [["brief", "Brief summary of IP status and configuration", function (S) { return rtBrief(S.sw, S.live); }]]],
    ["arp", "IP ARP table", function (S) { return rtArp(S.live); }],
    ["route", "IP routing table", function (S) { return rtRoutes(S.sw, S.live); }],
    ["dhcp", "Show items in the DHCP database", [["binding", "DHCP address bindings", function (S) { return rtBindings(S.sw, S.live); }], ["pool", "DHCP pools information", function (S) { return rtPools(S.sw, S.live); }]]],
    ["nat", "IP NAT information", [["translations", "Translation entries", function (S) { return rtNat(S.sw, S.live); }]]],
    ["ospf", "OSPF information", [["neighbor", "Neighbor list", function (S) { return ospfShow(S, "neighbor"); }], ["interface", "Interface information", [["brief", "Brief summary of OSPF interfaces", function (S) { return ospfShow(S, "brief"); }]]]]],
    ["bgp", "BGP information", function (S, a) { return bgpShow(S, a); }, { sub: [["summary", "Summary of BGP neighbor status"], ["neighbors", "Detailed information on TCP and BGP neighbor connections"]] }],
    ["eigrp", "IP-EIGRP show commands", [["neighbors", "IP-EIGRP neighbors", function (S) { return eigrpShow(S, "neighbors"); }], ["topology", "IP-EIGRP topology table", function (S) { return eigrpShow(S, "topology"); }], ["interfaces", "IP-EIGRP interfaces", function (S) { return eigrpShow(S, "interfaces"); }]]],
    ["protocols", "IP routing protocol process parameters and statistics", function (S) { return rtProtocols(S); }],
    ["access-lists", "List IP access lists", function (S, a) { return rtAcls(S.sw, a[0], S.live); }]]],
  ["access-lists", "List access lists", function (S, a) { return rtAcls(S.sw, a[0], S.live); }],
  ["arp", "ARP table", function (S) { return rtArp(S.live); }],
  ["lldp", "LLDP information (neighbour discovery)", [["neighbors", "LLDP neighbor entries", function (S, a) { if (S.sw.lldp === false) return ["% LLDP is not enabled"]; return lldpTable(S.sw, a[0] && /^d/i.test(a[0]), RT_PORTS.filter(function (n) { return !(S.sw.ifs[n] && S.sw.ifs[n].lldpRx === false); })); }, { sub: [["detail", "Show detailed information: each neighbour's management address"]] }]]],
  ["interfaces", "Interface status and configuration", function (S, a) {
    if (!a.length) return allIfs(S.sw).reduce(function (L, n) { return L.concat(rtIfDetail(S.sw, n, S.live)); }, []);
    const t = tunName(a, 0); if (t) { if (t.err || !S.sw.ifs[t.name]) return bad; return rtIfDetail(S.sw, t.name, S.live); }
    const f = rtName(a, 0); if (!f || f.err || !ifOf(S.sw, f.name)) return bad;
    return rtIfDetail(S.sw, f.name, S.live);
  }, { sub: [["GigabitEthernet", "GigabitEthernet IEEE 802.3z"], ["Tunnel", "Tunnel interface"]] }]
]);
const RT_USER = EXEC_USER.map(function (c) { return c[0] === "show" ? ["show", c[1], RT_SHOW.filter(function (x) { return ["version", "clock", "history", "users", "ip", "interfaces"].indexOf(x[0]) >= 0; })] : c[0] === "ping" ? ["ping", c[1], function (S, a) { return rtPing(S, a); }] : c; });
const RT_CLEAR_IP = ["ip", "IP", [["nat", "Clear NAT", [["translation", "Clear dynamic translation", function (S) { if (S.live) S.live("clear-nat"); return []; }]]], ["dhcp", "Delete items from the DHCP database", [["binding", "DHCP address bindings", function (S) { if (S.live) S.live("clear-dhcp"); return []; }]]], ["access-list", "Clear access list statistical information", [["counters", "Clear access list counters", function (S) { if (S.live) S.live("clear-hits"); return []; }]]]]];
const RT_PRIV = EXEC_PRIV.map(function (c) { return c[0] === "show" ? ["show", c[1], RT_SHOW] : c[0] === "ping" ? ["ping", c[1], function (S, a) { return rtPing(S, a); }] : c[0] === "clear" ? ["clear", c[1], c[2].concat([RT_CLEAR_IP])] : c; });

/* ------------------------------------------------------------ the VPN, as the router shows it (Level 5, work order 7) */
const TS_SHOW = function (t) { return [t.esp ? t.esp.replace(/^esp-aes 128$/, "esp-aes").replace(/^esp-aes (192|256)$/, "esp-$1-aes") : null, t.auth].filter(Boolean).join(" "); };
function tunDetail(r, n, live) {
  const f = r.ifs[n], s = rtStatus(r, n), a = addrOf(r, n, live), src = f.src ? addrOf(r, f.src, live) : null, T = (live && live("tunnel")) || {}, t = T[n] || {};
  const L = [n + " is " + s[0] + ", line protocol is " + s[1], "  Hardware is Tunnel"];
  if (f.desc) L.push("  Description: " + f.desc);
  L.push(a ? "  Internet address is " + a.ip + "/" + bits(a.mask) : "  Internet address is not set");
  L.push("  MTU " + (f.mode === "ipsec" ? 9922 : 1476) + " bytes, BW 100 Kbit/sec, DLY 50000 usec,", "  Encapsulation TUNNEL, loopback not set", "  Keepalive not set");
  L.push("  Tunnel linestate evaluation " + (s[1] === "up" ? "up" : "down" + (t.why ? " - " + ({ src: "tunnel source is down or has no address", dst: "no tunnel destination", route: "no route to tunnel destination", far: "the far end doesn't answer", mode: "the far end's tunnel isn't the same kind", noprot: "IPSec mode with no protection", ike: "no IKE security association", ipsec: "no IPSec security association", prot: "the far end doesn't protect its tunnel", acl: "IKE refused on the way in" }[t.why] || t.why) : "")));
  L.push("  Tunnel source " + (src ? src.ip : "UNKNOWN") + (f.src ? " (" + f.src + ")" : "") + ", destination " + (f.dst || "UNKNOWN"));
  L.push("   Tunnel Subblocks:", "      src-track:", "         " + n + " source tracking subblock associated with " + (f.src || "(none)"));
  L.push("  Tunnel protocol/transport " + (f.mode === "ipsec" ? "IPSEC/IP" : "GRE/IP"), "  Tunnel TTL 255, Fast tunneling enabled");
  if (f.prot) L.push("  Tunnel protection via IPSec (profile \"" + f.prot + "\")");
  const pk = t.pk || { enc: 0, dec: 0 };
  L.push("  Last input never, output never, output hang never", "  5 minute input rate 0 bits/sec, 0 packets/sec", "     " + pk.dec + " packets input, " + pk.dec * 100 + " bytes, 0 no buffer", "     " + pk.enc + " packets output, " + pk.enc * 100 + " bytes, 0 underruns");
  return L;
}
function ikeSaShow(S) {
  const T = (S.live && S.live("tunnel")) || {}, L = ["IPv4 Crypto ISAKMP SA", "dst             src             state          conn-id status"];
  Object.keys(T).forEach(function (n, i) { const t = T[n]; if (!t.ike) return; L.push(pad(t.dst, 16) + pad(t.src, 16) + pad(t.ike, 15) + String(1001 + i).padStart(7) + " " + (t.ike === "QM_IDLE" ? "ACTIVE" : "")); });
  return L.concat(["", "IPv6 Crypto ISAKMP SA", ""]);
}
function ikePolicyShow(r) {
  const I = r.isakmp, P = I ? Object.keys(I.policies).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return I.policies[k]; }) : [], L = ["", "Global IKE policy"];
  P.concat([{ n: 65507, encr: "aes", hash: "sha", auth: "pre-share", group: 5, life: 86400, dflt: true }]).forEach(function (x) { if (x.dflt) L.push("Default protection suite of priority " + x.n); else L.push("Protection suite of priority " + x.n); L.push("        encryption algorithm:   " + ENCR_TEXT[x.encr], "        hash algorithm:         " + HASH_TEXT[x.hash], "        authentication method:  " + AUTH_TEXT[x.auth], "        Diffie-Hellman group:   " + GROUP_TEXT[x.group], "        lifetime:               " + x.life + " seconds, no volume limit"); });
  return L;
}
function ipsecSaShow(S) {
  const T = (S.live && S.live("tunnel")) || {}, r = S.sw, L = [];
  Object.keys(T).forEach(function (n) {
    const t = T[n], f = r.ifs[n]; if (!f || !f.prot) return;
    const pk = t.pk || { enc: 0, dec: 0 }, sa = !!t.ipsec, out = spiOf(t.src || "", t.dst || ""), inn = spiOf(t.dst || "", t.src || ""), hex = function (x) { return "0x" + x.toString(16).toUpperCase() + "(" + x + ")"; };
    L.push("", "interface: " + n, "    Crypto map tag: " + n + "-head-0, local addr " + (t.src || "0.0.0.0"), "", "   protected vrf: (none)", "   local  ident (addr/mask/prot/port): (0.0.0.0/0.0.0.0/0/0)", "   remote ident (addr/mask/prot/port): (0.0.0.0/0.0.0.0/0/0)", "   current_peer " + (f.dst || "0.0.0.0") + " port 500", "     PERMIT, flags={origin_is_acl,}");
    L.push("    #pkts encaps: " + pk.enc + ", #pkts encrypt: " + pk.enc + ", #pkts digest: " + pk.enc, "    #pkts decaps: " + pk.dec + ", #pkts decrypt: " + pk.dec + ", #pkts verify: " + pk.dec, "    #pkts compressed: 0, #pkts decompressed: 0", "    #send errors 0, #recv errors 0", "");
    L.push("     local crypto endpt.: " + (t.src || "0.0.0.0") + ", remote crypto endpt.: " + (f.dst || "0.0.0.0"), "     plaintext mtu 1438, path mtu 1500, ip mtu 1500, ip mtu idb " + (f.src || "(none)"), "     current outbound spi: " + (sa ? hex(out) : "0x0(0)"), "     PFS (Y/N): N, DH group: none", "");
    const ts = sa ? TS_SHOW(t.ipsec) : "";
    L.push("     inbound esp sas:"); if (sa) L.push("      spi: " + hex(inn), "        transform: " + ts + " ,", "        in use settings ={Tunnel, }", "        sa timing: remaining key lifetime (k/sec): (4607999/3540)", "        Status: ACTIVE(ACTIVE)", "");
    L.push("     inbound ah sas:", "", "     outbound esp sas:"); if (sa) L.push("      spi: " + hex(out), "        transform: " + ts + " ,", "        in use settings ={Tunnel, }", "        sa timing: remaining key lifetime (k/sec): (4607999/3540)", "        Status: ACTIVE(ACTIVE)", "");
    L.push("     outbound ah sas:", "");
  });
  return L;
}
function tsShow(r) { const L = []; Object.keys(r.transformSets || {}).forEach(function (k) { const t = r.transformSets[k]; L.push("Transform set default: { esp-aes esp-sha-hmac  }", "   will negotiate = { Transport,  },", "", "Transform set " + k + ": { " + TS_SHOW(t) + "  }", "   will negotiate = { " + (t.mode === "transport" ? "Transport" : "Tunnel") + ",  },", ""); }); return L.length ? L : ["Transform set default: { esp-aes esp-sha-hmac  }", "   will negotiate = { Transport,  },", ""]; }
function profShow(r) { const L = []; Object.keys(r.ipsecProfiles || {}).forEach(function (k) { const P = r.ipsecProfiles[k]; L.push("IPSEC profile " + k, "        Security association lifetime: 4608000 kilobytes/3600 seconds", "        Responder-Only (Y/N): N", "        PFS (Y/N): N", "        Mixed-mode : Disabled", "        Transform sets={", P.ts ? "                " + P.ts + ":  { " + TS_SHOW((r.transformSets || {})[P.ts] || {}) + "  } ," : "", "        }", ""); }); return L; }
registerOS("router", {
  tree: { user: RT_USER, priv: RT_PRIV, config: RT_CONFIG, if: RT_IFACE, line: RT_LINE2, dhcp: RT_POOL, nacl: RT_NACL, sacl: RT_NACL, router: RT_ROUTER, eigrp: RT_EIGRP, bgp: RT_BGP, isakmp: RT_ISAKMP, trans: RT_TRANS, ipsecprof: RT_PROF },
  prompts: { if: "(config-if)#", dhcp: "(dhcp-config)#", nacl: "(config-ext-nacl)#", sacl: "(config-std-nacl)#", router: "(config-router)#", eigrp: "(config-router)#", bgp: "(config-router)#", isakmp: "(config-isakmp)#", trans: "(cfg-crypto-trans)#", ipsecprof: "(ipsec-profile)#" },
  keys: RT_KEYS, fresh: function () { return newRouter(); }, config: rtRunning, image: "BR-4200 Network Operating System, Version 4.2.1",
  bootUp: function (r, n) { const f = ifOf(r, n); if (f) f.shutdown = false; }
});
export { pwOk, netOf, bits, n4, s4 };
