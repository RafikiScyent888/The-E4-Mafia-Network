# Plants for Level 5 (the enterprise) in Node: each defect, put into the code, must make the enterprise tests fail.
# Run it in a throwaway copy of the checkout, never in the real one:   python3 tools/plants-enterprise-node.py [name ...]
# SEEDS=2 shortens the work orders' tests; NAMEPAT=EN-J2 runs only that work order's tests.
import subprocess, shutil, sys, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
TESTS = ["tests/enterprise-jobs.test.js", "tests/levels.test.js"]
if os.environ.get("TESTS"): TESTS = os.environ["TESTS"].split()
E, SV, SW, RT, CMD, LX, MO = "js/build/enterprise.js", "js/net/svc.js", "js/net/swcli.js", "js/net/rtcli.js", "js/net/cmd.js", "js/net/linux.js", "js/net/mon.js"
SIM = "js/net/sim.js"
EG = "js/net/eigrp.js"
BG = "js/net/bgp.js"
OS = "js/net/ospf.js"
PLANTS = [
 # EN-J1's lines: every cause, each must be the one a wrong way stops at
 ("EN-J1: serve: chrony stopped passes", E, 'C("stopped", !up, "chrony isn', 'C("stopped", false, "chrony isn'),
 ("EN-J1: serve: the server's own clock not locked passes", E, 'C("nosync", up && !SV.serverSynced(sim, "fsrv"), ', 'C("nosync", false, '),
 ("EN-J1: serve: chrony running its old file passes", E, 'C("stale", stale, "chrony', 'C("stale", false, "chrony'),
 ("EN-J1: serve: no allow line passes", E, 'C("noallow", up && !stale && !S.run.allow.length, ', 'C("noallow", false, '),
 ("EN-J1: serve: an allow too narrow passes", E, 'C("narrow", !!left, ', 'C("narrow", false, '),
 ("EN-J1: sync: no NTP server passes", E, 'C("none", w === "none", ', 'C("none", false, '),
 ("EN-J1: sync: the wrong NTP server passes", E, 'C("wrong", w === "unreachable" || w === "no-ntp", ', 'C("wrong", false, '),
 ("EN-J1: sync: refused passes", E, 'C("refused", w === "refused", ', 'C("refused", false, '),
 ("EN-J1: sync: a server with no time of its own passes", E, 'C("unsynced", w === "unsynced", ', 'C("unsynced", false, '),
 ("EN-J1: listen: rsyslog stopped passes", E, 'C("stopped", !up, "rsyslog isn', 'C("stopped", false, "rsyslog isn'),
 ("EN-J1: listen: rsyslog running its old file passes", E, 'C("stale", stale, "rsyslog', 'C("stale", false, "rsyslog'),
 ("EN-J1: listen: TCP only passes", E, 'C("tcp", up && !stale && !!S.run.tcp && !S.run.udp, ', 'C("tcp", false, '),
 ("EN-J1: listen: UDP reception commented out passes", E, 'C("none", up && !stale && !S.run.udp && !S.run.tcp, ', 'C("none", false, '),
 ("EN-J1: listen: another port passes", E, 'C("port", up && !stale && !!S.run.udp && S.run.udp !== 514, ', 'C("port", false, '),
 ("EN-J1: send: no log host passes", E, 'C("nohost", !!bad && !bad.h.length, ', 'C("nohost", false, '),
 ("EN-J1: send: the wrong log host passes", E, 'C("wronghost", !!bad && bad.h.length > 0 && !bad.to, ', 'C("wronghost", false, '),
 ("EN-J1: send: a trap level under informational passes", E, 'C("trap", !!bad && bad.to && bad.t < 5, ', 'C("trap", false, '),
 ("EN-J1: send: nothing arrived passes", E, 'C("nothing", !!bad && bad.to && bad.t >= 5 && !bad.got, ', 'C("nothing", false, '),
 ("EN-J1: an unsaved device passes", E, 'return C("unsaved-" + id, unsaved(sim.d[id].sw), Cap(who(sim, id))', 'return C("unsaved-" + id, false, Cap(who(sim, id))'),
 ("EN-J1: a hint names the file server's address", E, 'rung1: function () { return "show ntp status and show ntp associations on each switch and the router."; },', 'rung1: function (v) { return "show ntp associations: the server is " + v.plan.srv.fsrv.ip + "."; },'),
 ("EN-J1: the walk-through allows only one /24", E, 'return "allow " + p.srv.fsrv.ip.split(".").slice(0, 2).join(".") + ".0.0/16"; };', 'return "allow " + p.srv.fsrv.ip.split(".").slice(0, 3).join(".") + ".0/24"; };'),
 # the simulation: chrony, rsyslog, the gear's NTP and logging
 ("chrony serves whoever asks, whatever its allow lines", SV, 'return S.run.allow.some(function (n) { return inNet(src, n); }) && !S.run.deny', 'return true && !S.run.deny'),
 ("chrony's deny lines ignored", SV, ' && !S.run.deny.some(function (n) { return inNet(src, n); });', ';'),
 ("a network matches any address", SV, 'return ((ip2n(ip) & mask) >>> 0) === ((ip2n(c.net) & mask) >>> 0);', 'return true;'),
 ("an NTP server out of reach counted as answering", SV, 'const p = pathFrom(sim, dev, ip); if (!p.ok) return { ip: ip, why: "unreachable" };', 'const p = pathFrom(sim, dev, ip); if (!p.ok) return { ip: ip, ok: true, src: p.src };'),
 ("chrony locked to the internet with no sources", SV, '!S.run || !S.run.sources.length || !sim.on(id)', '!S.run || !sim.on(id)'),
 ("chrony locked to the internet with the internet cut off", SV, 'const r = sim.route(id, "8.8.8.8"); return !!(r && !r.fail && (r.internet || r.routed || r.local));', 'return true;'),
 ("a log line lands whatever rsyslog takes", SV, ' || !rsyslogUdp(sim, srv)) return false;', ') return false;'),
 ("the trap level ignored", SW, '  if (sev > trapOf(sw)) return;\n', ''),
 ("send log with no level sent at informational", SW, 'sev = sv && +sv[1] <= 7 ? +sv[1] : 7,', 'sev = sv && +sv[1] <= 7 ? +sv[1] : 6,'),
 ("leaving configuration mode logs nothing", SW, '{ devLog(S, 5, "SYS-5-CONFIG_I", "Configured from console by " + (S.via === "console" ? "console" : "vty0")); trapConfig(S); }', '{ trapConfig(S); }'),   # re-aimed 26 November 2026: EN-J2 sends a notification there too
 ("a log line typed over SSH never leaves the device", CMD, 'r.out = linkNews(sim, st.sw, r.out); drainLogs(sim, st.sw);', 'r.out = linkNews(sim, st.sw, r.out);'),
 ("a device's clock never marked as its own count", SW, 'if (n.synced) return { star: ""', 'if (true) return { star: ""'),
 ("a switch's running configuration without its time server and log host", SW, '  svcLines(sw, L);\n', ''),
 ("the router's running configuration without its time server and log host", RT, '  svcLines(r, L);\n', ''),
 ("the time server and log host never saved", SW, '"jumbo", "ntp", "logHosts", "logTrap", "snmp"', '"jumbo", "snmp"'),   # re-aimed 26 November 2026: EN-J2's keys follow them
 ("chronyc clients lists nobody", LX, 'return n.synced && n.srv === id; });', 'return false; });'),
 # EN-J2: every cause of its lines
 ("EN-J2: v2c: a read-write community left passes", E, 'C("rw", !!rw, ', 'C("rw", false, '),
 ("EN-J2: v2c: public left passes", E, 'C("ro", !rw && !!ro, ', 'C("ro", false, '),
 ("EN-J2: v3: no group passes", E, 'C("nogroup", !!ng, ', 'C("nogroup", false, '),
 ("EN-J2: v3: a group without encryption passes", E, 'C("level", !!lv, ', 'C("level", false, '),
 ("EN-J2: v3: no user passes", E, 'C("nouser", !!nu, ', 'C("nouser", false, '),
 ("EN-J2: v3: the user in another group passes", E, 'C("usergroup", !!ug, ', 'C("usergroup", false, '),
 ("EN-J2: v3: the wrong authentication passes", E, 'C("auth", !!au, ', 'C("auth", false, '),
 ("EN-J2: v3: the wrong privacy passes", E, 'C("priv", !!pv, ', 'C("priv", false, '),
 ("EN-J2: polled: a community poll counts", E, 'C("v2", !!miss && !!V12[miss], ', 'C("v2", false, '),
 ("EN-J2: polled: never polled passes", E, 'C("notyet", !!miss && !V12[miss], ', 'C("notyet", false, '),
 ("EN-J2: traps: no host passes", E, 'C("nohost", !!bad && !bad.o.hosts.length, ', 'C("nohost", false, '),
 ("EN-J2: traps: another host passes", E, 'C("wronghost", !!bad && bad.o.hosts.length > 0 && !bad.h, ', 'C("wronghost", false, '),
 ("EN-J2: traps: v3 traps pass", E, 'C("kind", !!bad && !!bad.h && bad.h.kind !== "informs" && bad.h.ver === "3", ', 'C("kind", false, '),
 ("EN-J2: traps: another version or user passes", E, 'C("as", !!bad && !!bad.h && (bad.h.ver !== "3" || bad.h.level !== "priv" || bad.h.name !== M.user), ', 'C("as", false, '),
 ("EN-J2: traps: notifications off passes", E, 'C("off", !!bad && !!bad.h && !bad.on, ', 'C("off", false, '),
 ("EN-J2: traps: nothing arrived passes", E, 'C("nothing", !!bad && !!bad.h && bad.on && !bad.got, ', 'C("nothing", false, '),
 ("EN-J2: mirror: eno3 cabled elsewhere passes", E, 'C("nocable", !on1, ', 'C("nocable", false, '),
 ("EN-J2: mirror: the destination shut passes", E, 'C("shut", on1 && sw.ports[n].shutdown, ', 'C("shut", false, '),
 ("EN-J2: mirror: no session passes", E, 'C("nosession", on1 && !sw.ports[n].shutdown && !D, ', 'C("nosession", false, '),
 ("EN-J2: mirror: a whole VLAN passes", E, 'C("vlan", !!D && !S && D.vlans.length > 0, ', 'C("vlan", false, '),
 ("EN-J2: mirror: another port passes", E, 'C("source", !!D && !S && !D.vlans.length, ', 'C("source", false, '),
 ("EN-J2: mirror: one direction passes", E, 'C("dir", !!S && S.dir !== "both", ', 'C("dir", false, '),
 ("EN-J2: capture: eno3 down passes", E, 'C("down", !P && f && f.admin === "down", ', 'C("down", false, '),
 ("EN-J2: capture: no file passes", E, 'C("none", !P && !(f && f.admin === "down"), ', 'C("none", false, '),
 ("EN-J2: capture: another computer's traffic passes", E, 'C("other", !!P && !out && !inn, ', 'C("other", false, '),
 ("EN-J2: capture: one direction passes", E, 'C("oneway", !!P && (out || inn) && !(out && inn), ', 'C("oneway", false, '),
 ("EN-J2: a hint names the monitoring user", E, 'rung1: function () { return "show snmp group and show snmp user on each device; snmpget from the file server."; },', 'rung1: function (v) { return "show snmp user " + v.plan.mon.user + " on each device."; },'),
 # EN-J2: the agent, the notifications, the mirror, tcpdump, the switch's own words
 ("any community answers", MO, 'const c = o && o.comms.find(function (k) { return k.name === q.comm; });', 'const c = o && o.comms[0];'),
 ("the authentication passphrase never checked", MO, ' || u.auth.key !== snmpKey(q.ap, q.aa))) return { err: "auth", id: id };', ')) return { err: "auth", id: id };'),
 ("the privacy passphrase never checked", MO, ' || u.priv.key !== snmpKey(q.xp, q.xa))) return { err: "decrypt", id: id };', ')) return { err: "decrypt", id: id };'),
 ("the group's security level never checked", MO, ' || want < LEVELS3.indexOf(G.level)) return { err: "authz", id: id };', ') return { err: "authz", id: id };'),
 ("a poll never remembered", MO, 'P[r.id] = { level: q.level, user: q.user }; }', '}'),
 ("v3 traps read without the sender's engine ID", MO, 'if (h.kind !== "informs" && tu.eid !== snmpEngineId(sw)) return false;', 'if (false) return false;'),
 ("a notification sent with traps off", SW, 'if (!o || !o.traps || (o.traps[0] !== "all" && o.traps.indexOf("config") < 0)) return;', 'if (!o) return;'),
 ("a mirror copies both ways whatever it's told", MO, 'f.dir === "both" || (f.dir === "rx" ? p.dir === "out" : p.dir === "in")', 'true'),
 ("any switch port hears a computer's traffic", MO, 'if (!M) return { link: true, sw: far.dev, port: n, frames: [{ kind: "stp", sw: far.dev }, { kind: "lldp", sw: far.dev, port: n }] };', 'if (!M) return { link: true, sw: far.dev, port: n, frames: [{ kind: "host", dev: "sd1", dir: "both" }] };'),
 ("tcpdump writes into a home folder", LX, '    if (!asRoot && /^\\/(home|root)\\//.test(path)) return ["tcpdump: " + wf + ": Permission denied"];', '    if (false) return [];'),
 ("tcpdump captures on a port that's down", LX, '  if (p && !p.admin) return ["tcpdump: " + name + ": That device is not up"];', ''),
 ("ip link set up does nothing", LX, '    p.f.admin = k === "up" ? "up" : "down"; if (sim.bump) sim.bump(); return [];', '    return [];'),
 ("the mirror's port says connected", SW, '(spanDest(sw, n) ? "monitoring" : "connected")', '"connected"'),
 ("a SNMPv3 user shows in the running configuration", SW, '    if (o.loc) L.push("snmp-server location " + o.loc);', '    Object.keys(sw.snmpUsers || {}).forEach(function (u) { L.push("snmp-server user " + u + " " + sw.snmpUsers[u].group + " v3"); });\n    if (o.loc) L.push("snmp-server location " + o.loc);'),
 ("a pipe filter takes its words as text, not a regular expression", SW, 're = (function () { try { return new RegExp(pipe[3], "i"); } catch (e) {', 're = (function () { try { throw 0; } catch (e) {'),
 # EN-J3's lines: every cause a wrong way stops at, and the engine it stands on (the relay from a business router, one router on into another)
 ("EN-J3: rack: the router left unnamed passes", E, 'C("name", !bx && w.hostname !== B.host,', 'C("name", false,'),
 ("EN-J3: rack: no enable secret passes", E, 'C("secret", !bx && (!w.enableSecret || !pwOk(w.enableSecret, p.secret)),', 'C("secret", false,'),
 ("EN-J3: rack: Telnet left on passes", E, 'C("ssh", !bx && (!w.domain ||', 'C("ssh", false && (!w.domain ||'),
 ("EN-J3: line: no module at the branch passes", E, 'C("nomod", !X.boxed && !f && !copper && !!noMod,', 'C("nomod", false,'),
 ("EN-J3: line: the fibre not in passes", E, 'C("none", !X.boxed && !f && !copper && !noMod, "The leased fibre', 'C("none", false, "The leased fibre'),
 ("EN-J3: line: copper across town passes", E, 'C("copper", !X.boxed && !f && !!copper,', 'C("copper", false,'),
 ("EN-J3: line: the wrong slot passes", E, 'C("slots", !!f && !right, "The fibre isn', 'C("slots", false, "The fibre isn'),
 ("EN-J3: line: an SFP+ passes", E, 'C("plus", !!f && right && plus, "A 10 Gb/s SFP+ module is in a 1 Gb/s SFP slot: the router', 'C("plus", false, "A 10 Gb/s SFP+ module is in a 1 Gb/s SFP slot: the router'),
 ("EN-J3: line: multimode modules pass", E, 'C("mmf", !!f && right && !plus && mm, "A multimode module is on the single-mode line', 'C("mmf", false, "A multimode module is on the single-mode line'),
 ("EN-J3: line: a shut end passes", E, 'C("shut", !!f && right && !plus && !mm && (shutE || shutB), "The line', 'C("shut", false, "The line'),
 ("EN-J3: addr: the wrong mask passes", E, 'C("mask", !!mask, at(mask) + "\'s mask isn\'t the line\'s block', 'C("mask", false, at(mask) + "\'s mask isn\'t the line\'s block'),
 ("EN-J3: addr: outside the block passes", E, 'C("out", !!out, at(out) + "\'s address isn\'t in the line\'s block"', 'C("out", false, at(out) + "\'s address isn\'t in the line\'s block"'),
 ("EN-J3: addr: the ends swapped pass", E, 'C("swap", !!swap, "The ends aren\'t the way round the records say: HQ', 'C("swap", false, "The ends aren\'t the way round the records say: HQ'),
 ("EN-J3: addr: no description passes", E, 'C("desc", !!desc, at(desc) + " isn\'t described as the records say", "Both ends are described.", desc ? "show interfaces description on " + theR(desc.id)', 'C("desc", false, at(desc) + " isn\'t described as the records say", "Both ends are described.", desc ? "show interfaces description on " + theR(desc.id)'),
 ("EN-J3: lan: the wrong LAN address passes", E, 'C("addr", !X.boxed && (f.ip !== B.lan.gw || f.mask !== B.lan.mask),', 'C("addr", false,'),
 ("EN-J3: lan: the wrong port passes", E, 'C("ports", !!c && !right, "The router', 'C("ports", false, "The router'),
 ("EN-J3: ospf: no OSPF at the branch passes", E, 'C("proc", !!noProc, (noProc ? Cap(theR(noProc.id))', 'C("proc", false, (noProc ? Cap(theR(noProc.id))'),
 ("EN-J3: ospf: the line out of OSPF passes", E, 'C("net", !!noNet, (noNet ?', 'C("net", false, (noNet ?'),
 ("EN-J3: ospf: a passive end passes", E, 'C("passive", !!pas, (pas ?', 'C("passive", false, (pas ?'),
 ("EN-J3: ospf: different areas pass", E, 'C("area", area, "The two ends', 'C("area", false, "The two ends'),
 ("EN-J3: routes: the branch's network not advertised passes", E, 'C("noadv", !f, "The branch', 'C("noadv", false, "The branch'),
 ("EN-J3: routes: hellos to the desks pass", E, 'C("hello", !!f && f.passive === false,', 'C("hello", false,'),
 ("EN-J3: routes: no way out passes", E, 'C("noway", !br, "The branch router has no way out', 'C("noway", false, "The branch router has no way out'),
 ("EN-J3: desks: no relay passes", E, 'C("nohelper", !h.length,', 'C("nohelper", false,'),
 ("EN-J3: desks: the relay to the wrong address passes", E, 'C("helper", h.length > 0 && h.indexOf(fs) < 0,', 'C("helper", false,'),
 ("EN-J3: desks: no subnet for the branch passes", E, 'C("nosub", !c.errors.length && !S,', 'C("nosub", false,'),
 ("EN-J3: desks: not restarted passes", E, 'C("stale", stale, "The DHCP server is running from an older copy of its file: it reads it only as it starts", "It\'s running the file as it is now.", "systemctl status isc-dhcp-server: running since before the file was last written.")', 'C("stale", false, "The DHCP server is running from an older copy of its file: it reads it only as it starts", "It\'s running the file as it is now.", "systemctl status isc-dhcp-server: running since before the file was last written.")'),
 ("EN-J3: desks: the range into the first twenty passes", E, 'C("kept", !!S && lo != null && lo < first,', 'C("kept", false,'),
 ("EN-J3: desks: a short range passes", E, 'C("small", !!S && lo != null && lo >= first && (lo > first || hi < last),', 'C("small", false,'),
 ("EN-J3: desks: no routers option passes", E, 'C("routers", !!o && o.routers[0] !== B.lan.gw,', 'C("routers", false,'),
 ("EN-J3: desks: a file it can't read passes", E, 'C("syntax", c.errors.length > 0, "The DHCP server can\'t read its file: line "', 'C("syntax", false, "The DHCP server can\'t read its file: line "'),
 ("EN-J3: reach: the line not inside for NAT passes", E, 'C("nat", !!off && nat,', 'C("nat", false,'),
 ("EN-J3: saved: a router never saved passes", E, 'return C("unsaved-" + id, !sim.d[id].boxed && unsaved(sim.d[id].sw), Cap(theR(id))', 'return C("unsaved-" + id, false, Cap(theR(id))'),
 ("EN-J3: no relay from a business router", SIM, 'if (this.d[sid].kind !== "brouter" || !this.on(sid)) continue;\n      const R = this.rtView(sid), live = this.rtLive(sid);\n      RT.allIfs(R).forEach(function (n) {\n        const f = n.indexOf(".") > 0 ? R.subs[n] : R.ifs[n], a = RT.addrOf(R, n, live);', 'if (true) continue;\n      const R = this.rtView(sid), live = this.rtLive(sid);\n      RT.allIfs(R).forEach(function (n) {\n        const f = n.indexOf(".") > 0 ? R.subs[n] : R.ifs[n], a = RT.addrOf(R, n, live);'),
 ("EN-J3: a device's traffic never goes on from one business router into another", SIM, 'if (rt.nh && this.d[owners[0]].kind === "brouter") {   /* on into another business router (the enterprise', 'if (false && rt.nh && this.d[owners[0]].kind === "brouter") {   /* on into another business router (the enterprise'),
 ("EN-J3: a router's own traffic never goes on into another business router", SIM, 'if (rt.nh && this.d[owners[0]].kind === "brouter") {   /* on into another business router: it carries on', 'if (false && rt.nh && this.d[owners[0]].kind === "brouter") {   /* on into another business router: it carries on'),
 ("EN-J3: the translation counted on the first router", CMD, 'const nx = rt.natVia && sim.d[rt.natVia]', 'const nx = false && sim.d[rt.natVia]'),
 ("EN-J3: ip helper-address takes nothing", RT, 'f.helpers = f.helpers || []; if (f.helpers.indexOf(a[0]) < 0) f.helpers.push(a[0]); }); return []; }', 'f.helpers = f.helpers || []; }); return []; }'),
 ("EN-J3: the relay left out of the running configuration", RT, '(f.helpers || []).forEach(function (h) { L.push(" ip helper-address " + h); });', ''),
 # EN-J4's lines: every cause a wrong way stops at, and the engine under them (EIGRP, redistribution both ways, the distances)
 ("EN-J4: link: the branch router's end left shut passes", E, 'C("shut", !!run && right && !!shut,', 'C("shut", false,'),
 ("EN-J4: link: the ends the wrong way round pass", E, 'C("swap", !!swap, "The ends aren\'t the way round the records say: the branch takes', 'C("swap", false, "The ends aren\'t the way round the records say: the branch takes'),
 ("EN-J4: link: the shop's end not described passes", E, 'C("desc", !!desc, at(desc) + " isn\'t described as the records say", "Both ends are described.", desc ? "show interfaces description on " + theR4(', 'C("desc", false, at(desc) + " isn\'t described as the records say", "Both ends are described.", desc ? "show interfaces description on " + theR4('),
 ("EN-J4: link: the run pulled passes", E, 'C("cable", !run, "The cabler\'s run', 'C("cable", false, "The cabler\'s run'),
 ("EN-J4: eigrp: another autonomous system passes", E, 'C("as", !!E && !!S && E.as !== S.as,', 'C("as", false,'),
 ("EN-J4: eigrp: the branch router's end left out passes", E, 'C("brnet", !!E && up && !fb,', 'C("brnet", false,'),
 ("EN-J4: eigrp: the shop router's end left out passes", E, 'C("shopnet", !!E && up && !fs,', 'C("shopnet", false,'),
 ("EN-J4: eigrp: a passive end passes", E, 'C("passive", !!E && up && !!fb && !!fs && (fb.passive || fs.passive),', 'C("passive", false,'),
 ("EN-J4: eigrp: hello on the branch's other networks passes", E, 'C("extra", nb && !!extra && extra.length > 0,', 'C("extra", false,'),
 ("EN-J4: kept: the shop router in OSPF passes", E, 'C("ospf", !!w.ospf, "The shop router runs OSPF', 'C("ospf", false, "The shop router runs OSPF'),
 ("EN-J4: hq: EIGRP never redistributed passes", E, 'C("none", brKnows && !X,', 'C("none", false,'),
 ("EN-J4: hq: without subnets passes", E, 'C("subnets", brKnows && !!X && !!E && X.as === E.as && !X.subnets,', 'C("subnets", false,'),
 ("EN-J4: shop: OSPF never redistributed passes", E, 'C("none", nb && !X,', 'C("none", false,'),
 ("EN-J4: shop: no seed metric passes", E, 'C("metric", nb && !!X && !!w.ospf && X.pid === w.ospf.pid && !X.metric && !E.defMetric,', 'C("metric", false,'),
 ("EN-J4: shop: another OSPF process passes", E, 'C("pid", nb && !!X && !!w.ospf && X.pid !== w.ospf.pid,', 'C("pid", false,'),
 ("EN-J4: select: the old static left in passes", E, 'C("stale", !!rt && /^S/.test(rt.code) && rt.nh === P.lan.vpn && ad === 1,', 'C("stale", false,'),
 ("EN-J4: select: the old static at 100 passes", E, 'C("low", !!rt && /^S/.test(rt.code) && rt.nh === P.lan.vpn && ad > 1,', 'C("low", false,'),
 ("EN-J4: select: a static of your own passes", E, 'C("own", !!rt && /^S/.test(rt.code) && rt.nh !== P.lan.vpn,', 'C("own", false,'),
 ("EN-J4: net: the edge router's list without the shop passes", E, 'C("nat", !!ip && !ok && !!out && back && !!r && r.fail === "no-nat",', 'C("nat", false,'),
 ("EN-J4: an unsaved router passes", E, 'C("unsaved-" + id, unsaved(sim.d[id].sw), Cap(theR4(id))', 'C("unsaved-" + id, false, Cap(theR4(id))'),
 ("EN-J4: the routing table keeps the first route, whatever its distance", RT, 'else if (AD_OF(c) < AD_OF(T[i])) T[i] = c;', 'else if (false) T[i] = c;'),
 ("EN-J4: a static route's own distance ignored", RT, 'const ad = dv != null ? +dv : null;', 'const ad = null;'),
 ("EN-J4: EIGRP externals at distance 90", RT, 'ad: o.ext ? 170 : 90, metric', 'ad: 90, metric'),   # re-aimed 1 December 2026: every EIGRP route carries its distance from here, so AD_OF's own D branch never decides
 ("EN-J4: redistribute eigrp stores subnets always", RT, 'let sub = false, metric = null; for (let i = 1;', 'let sub = true, metric = null; for (let i = 1;'),
 ("EN-J4: D EX printed run together", RT, "(t.ext ? (/\\*$/.test(t.code) ? \"\" : \" \") + t.ext : \"\")", "(t.ext ? t.ext : \"\")"),
 ("EN-J4: OSPF takes every EIGRP route without subnets", SIM, 'const add = function (net, mask) { if (!X.subnets && !this.classful(net, mask)) return;', 'const add = function (net, mask) { if (false) return;'),
 ("EN-J4: OSPF's routes go into EIGRP with no seed metric", SIM, 'const m = X.metric || E.defMetric; if (!m) return;', 'const m = X.metric || E.defMetric || { bw: 1000000, delay: 10 };'),
 ("EN-J4: OSPF hears nothing from the boundary", SIM, 'const ext = this.ospfExterns(brs);', 'const ext = {};'),
 ("EN-J4: OSPF ignores what's redistributed into it", OS, '(routers[x].extern || []).forEach(function (e) {', '([]).forEach(function (e) {'),
 ("EN-J4: EIGRP neighbours across autonomous systems", EG, 'return a.id !== b.id && routers[a.id].as === routers[b.id].as && a.f.mask', 'return a.id !== b.id && a.f.mask'),
 ("EN-J4: EIGRP hellos from a passive interface", EG, 'if (f.passive || !f.seg) return;', 'if (!f.seg) return;'),
 ("EN-J4: EIGRP's metric without the delay", EG, 'return 256 * (Math.floor(10000000 / Math.max(1, bw)) + delay);', 'return 256 * Math.floor(10000000 / Math.max(1, bw));'),

 # EN-J5's lines: every cause a wrong way stops at, and the engine under them (BGP, NAT onto a pool, Null0, two providers)
 ("EN-J5: ont: never cabled passes", E, 'C("cable", !c, "Provider B\'s fibre ONT isn\'t cabled', 'C("cable", false, "Provider B\'s fibre ONT isn\'t cabled'),
 ("EN-J5: ont: the wrong port passes", E, 'C("port", !!c && !right, "Provider B\'s fibre ONT', 'C("port", false, "Provider B\'s fibre ONT'),
 ("EN-J5: links: Gi0/0 on DHCP passes", E, 'C("dhcp", !!a.dhcp,', 'C("dhcp", false,'),
 ("EN-J5: links: B's address wrong passes", E, 'C("baddr", b.ip !== G.B.ours || b.mask !== G.B.mask,', 'C("baddr", false,'),
 ("EN-J5: links: Gi0/4 not NAT outside passes", E, 'C("bnat", b.ip === G.B.ours && b.nat !== "outside",', 'C("bnat", false,'),
 ("EN-J5: sess: Rafiki's AS wrong passes", E, 'C("ownas", !!w && w.as !== G.as,', 'C("ownas", false,'),
 ("EN-J5: sess: a neighbour left out passes", E, 'C("nonbr", !!w && w.as === G.as && !!missing,', 'C("nonbr", false,'),
 ("EN-J5: sess: a provider's AS wrong passes", E, 'C("as", !!bad && bad.why === "wrong-as",', 'C("as", false,'),
 ("EN-J5: ann: no network statement passes", E, 'C("none", !st, "Rafiki\'s block isn\'t in a network statement', 'C("none", false, "Rafiki\'s block isn\'t in a network statement'),
 ("EN-J5: ann: the statement's mask wrong passes", E, 'C("mask", !!st && !exact,', 'C("mask", false,'),
 ("EN-J5: ann: no exact route passes", E, 'C("norib", !!exact && !rib,', 'C("norib", false,'),
 ("EN-J5: prim: the tie to B passes", E, 'C("tie", two && best.nh === G.B.peer && !(wB && wB.weight),', 'C("tie", false,'),
 ("EN-J5: prim: B weighted passes", E, 'C("wrong", two && best.nh === G.B.peer && !!(wB && wB.weight),', 'C("wrong", false,'),
 ("EN-J5: nat: the interface's address passes", E, 'C("iface", !!rule && !rule.pool,', 'C("iface", false,'),
 ("EN-J5: nat: no overload passes", E, 'C("over", !!pool && inB(pool.start) && inB(pool.end) && pool.mask === K.mask && !rule.overload,', 'C("over", false,'),
 ("EN-J5: nat: a pool outside the block passes", E, 'C("block", !!pool && (!inB(pool.start) || !inB(pool.end) || pool.mask !== K.mask),', 'C("block", false,'),
 ("EN-J5: fail: untranslated by B passes", E, 'C("nat", why === "nat",', 'C("nat", false,'),
 ("EN-J5: fail: the block not announced passes", E, 'C("ann", why === "ann",', 'C("ann", false,'),
 ("EN-J5: fail: no way out by B passes", E, 'C("noroute", why === "noroute",', 'C("noroute", false,'),
 ("EN-J5: an unsaved edge router passes", E, 'return [C("unsaved", unsaved(sim.d.edge.sw), "The edge router hasn\'t been saved: a power cut takes the changes away", "It\'s saved."', 'return [C("unsaved", false, "The edge router hasn\'t been saved: a power cut takes the changes away", "It\'s saved."'),
 ("EN-J5: a session up with the wrong remote AS", BG, 'else if (nb.remoteAs !== P.as) { state = "Idle"; why = "wrong-as"; }', 'else if (false) { state = "Idle"; why = "wrong-as"; }'),
 ("EN-J5: a session up with the wrong own AS", BG, 'else if (me.as !== P.cust.as) { state = "Idle"; why = "their-as"; }', 'else if (false) { state = "Idle"; why = "their-as"; }'),
 ("EN-J5: a network statement announced with no route", BG, 'const own = me.nets.filter(function (n) { return me.rib.some(function (r) { return r.net === n.net && r.mask === n.mask; }); });', 'const own = me.nets.slice();'),
 ("EN-J5: the weight ignored", BG, 'if (a.weight !== b.weight) return a.weight > b.weight;', 'if (false) return a.weight > b.weight;'),
 ("EN-J5: the tie to the highest router ID", BG, 'return n4(a.rid || "255.255.255.255") < n4(b.rid || "255.255.255.255");', 'return n4(a.rid || "255.255.255.255") > n4(b.rid || "255.255.255.255");'),
 ("EN-J5: BGP's routes at distance 200", RT, 'iface: o.iface, ad: 20, metric: 0 }', 'iface: o.iface, ad: 200, metric: 0 }'),   # re-aimed 1 December 2026: every BGP route carries its distance from here, so AD_OF's own B branch never decides
 ("EN-J5: a route to Null0 never in the table", RT, 'if (s.iface === "Null0" || rtStatus(r, s.iface)[1] === "up") cand.push(', 'if (rtStatus(r, s.iface)[1] === "up") cand.push('),
 ("EN-J5: every provider carries the pool's replies", SIM, 'if (isPrivate(a.ip) && rule && rule.pool && glob !== w.addr && !this.announcedTo(rid, w.isp || "isp", glob))', 'if (false)'),
 ("EN-J5: a pool translation only on the first provider", SIM, 'const rule = R.nat.find(function (x) { return (x.iface === outIf || (x.pool && (R.natPools || {})[x.pool]))', 'const rule = R.nat.find(function (x) { return (x.iface === outIf || (x.pool && (R.natPools || {})[x.pool] && outIf === "GigabitEthernet0/0"))'),
 ("EN-J5: provider B's interface never found", SIM, 'const b = this.net.isp2, n = b && RT.RT_PORTS.find(', 'const b = null, n = b && RT.RT_PORTS.find('),
 ("EN-J5: OSPF never originates a BGP default", SIM, 'return t.code === "S*" || t.code === "B*"; });', 'return t.code === "S*"; });'),
 ("EN-J5: a campus desk's translation never counted at the edge", CMD, 'const x = rt && (br(rt.via) || br(rt.edgeVia)); if (!x) return;', 'const x = rt && br(rt.via); if (!x) return;'),

]
only = sys.argv[1:]
bad = 0
for P in PLANTS:
    name, edits = P[0], (P[1] if isinstance(P[1], list) else [P[1:]])
    if only and not any(o in name for o in only): continue
    for f, a, b in edits: assert open(f).read().count(a) == 1, (name, f, open(f).read().count(a))
    files = sorted(set(e[0] for e in edits))
    for f in files: shutil.copy(f, f + ".plant-bak")
    for f, a, b in edits: src = open(f).read(); open(f, "w").write(src.replace(a, b))
    try:
        pat = ["--test-name-pattern=" + os.environ["NAMEPAT"]] if os.environ.get("NAMEPAT") else []   # NAMEPAT="EN-J2": only that work order's tests
        r = subprocess.run(["node", "--test"] + pat + TESTS, capture_output=True, text=True, timeout=3000)
        fails = [l for l in r.stdout.splitlines() if l.startswith("not ok")]
        print(("CAUGHT" if r.returncode else "MISSED") + " · " + name + " · " + str(len(fails)) + " failing" + ("" if not fails else ": " + fails[0][:150]), flush=True)
        if not r.returncode: bad = 1
    finally:
        for f in files: shutil.move(f + ".plant-bak", f)
sys.exit(bad)
