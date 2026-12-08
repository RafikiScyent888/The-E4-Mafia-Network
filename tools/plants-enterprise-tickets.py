# Plants for the enterprise's tickets (Level 5): each defect, put into the page, the engine or a ticket, must make its check fail.
# Page plants: `ONLY=tickets-enterprise node tools/drive.mjs` (a plant named for a ticket runs that ticket; the desk's run `enterprise-desk`).
# Node plants: `node --test tests/enterprise-tickets.test.js` (SEEDS=3). Contrast plants: `ONLY="enterprise tickets" node tools/aaa.mjs
# tools/aaa-states.json` (the state named after the plant). Run it in a throwaway copy of the checkout, never in the real one:
#   python3 tools/plants-enterprise-tickets.py [name ...]
# The drive and the contrast tool need CHROME and E4_PIN set, as they always do. KINDS=page (or node, aaa, or a list) runs just those.
import subprocess, shutil, sys, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))   # this checkout, wherever it is
PAGE = [
 ("Rafiki's records for the enterprise left as the campus's", "js/desk/app.js", "(d.level === 5 ? enterpriseRecords : campusRecords)(T.v, T.sim)", "campusRecords(T.v, T.sim)"),
 ("the enterprise ticket card says campus network", "js/desk/app.js", '(d.level === 5 ? "enterprise network" : ', '(false ? "enterprise network" : '),
 ("the enterprise's devices given the campus's buttons", "js/desk/app.js", "(ctx.T.def.level === 5 ? ENTERPRISE_DEVICES : ", "(false ? ENTERPRISE_DEVICES : "),
 ("the map's title says Level 4 for an enterprise ticket", "js/desk/app.js", 'ent ? "Site: " + ENT_SITE[d.site || "hq"] + " · Level 5: Enterprise" : ', 'false ? "" : '),
 ("the shelves leave out the enterprise's tickets", "js/desk/left.js", "        if (isOpen(5)) ctx.list.filter(function (t) { return t.level === 5; })", "        if (false) ctx.list.filter(function (t) { return t.level === 5; })"),
 ("the map's Rafiki HQ site lists no enterprise tickets", "js/desk/left.js", "const entHere = isOpen(5) ? ", "const entHere = false ? "),
 ("the map's sites take every enterprise ticket as theirs", "js/desk/left.js", "return t.level === 5 && (ENT_AT[t.site] || t.site) === s.id; })", "return t.level === 5; })"),
 ("Level 5 counts none of its tickets", "js/desk/levels.js", "tickets: ENTERPRISE_TICKETS.map(function (t) { return t.id; }), jobs: ENTERPRISE_JOBS", "tickets: [], jobs: ENTERPRISE_JOBS"),
 ("Level 5 waits for a 26th piece (still being built)", "js/desk/levels.js", "jobs: ENTERPRISE_JOBS.map(function (d) { return d.id; }) }", "jobs: ENTERPRISE_JOBS.map(function (d) { return d.id; }), planned: 26 }"),
 ("Level 5's old wording put back: more tickets on the way", "js/desk/levels.js", "jobs: ENTERPRISE_JOBS.map(function (d) { return d.id; }) }", "jobs: ENTERPRISE_JOBS.map(function (d) { return d.id; }), coming: \"more tickets on the way\" }"),
 ("the last level's done box says nothing of every level finished", "js/build/app.js", 'if (!J.def.free && finished(Lv, progress()) && !LEVELS[Lv.n]) box.appendChild(', 'if (false) box.appendChild('),
 ("a level 5 ticket opens while its level is locked", "js/desk/app.js", "  if (!isOpen(def.level || 1)) def = HOME_TICKETS[0];", ""),
 ("EN-01: the records give the switches without their addresses", "js/tickets/enterprise.js", 'return s.host + " " + entAddr(p, id); });', "return s.host; });"),
 ("EN-01: show logging never says where it logs to", "js/net/swcli.js", '  hosts.forEach(function (h) { L.push("        Logging to " + h + "  (udp port 514, audit disabled,"', '  [].forEach(function (h) { L.push("        Logging to " + h + "  (udp port 514, audit disabled,"'),
 ("EN-01: the backup VLAN's row says gateway undefined again", "js/tickets/campus.js", '" · " + x.net + "/24" + (x.gw ? " · gateway " + x.gw : "")', '" · " + x.net + "/24 · gateway " + x.gw'),
]
# each built ticket left off the desk, from the ticket list as it stands (so a new ticket needs nothing here)
_src = open("js/tickets/enterprise.js").read()
_m = re.search(r"export const ENTERPRISE_TICKETS = \[([^\]]*)\];", _src)
_ids = [x.strip() for x in _m.group(1).split(",") if x.strip()]
PAGE += [(t[:2] + "-" + t[2:] + ": left off the desk", "js/tickets/enterprise.js", _m.group(0), "export const ENTERPRISE_TICKETS = [" + ", ".join(x for x in _ids if x != t) + "];") for t in _ids]
# a tree staged for one ticket going live (tools/wip/stage-en.py) has fewer than 15: Level 5 isn't complete there, so its old wording plant
# stands in for the three that hold Level 5 complete (and the plants of tickets not yet on the desk are skipped, in run below)
_L5DONE = ("Level 5 waits for a 26th piece (still being built)", "Level 5's old wording put back: more tickets on the way", "the last level's done box says nothing of every level finished")
NODE = [
 ("the kept enterprise handed to every ticket as one network", "js/tickets/enterprise.js", "  const sim = new Sim(JSON.parse(k.net));", "  const sim = k.sim || (k.sim = new Sim(JSON.parse(k.net)));"),
 ("the kept enterprise without the simulation's counts", "js/tickets/enterprise.js", "  sim.n = k.n; sim.ver = k.ver; sim.turns = JSON.parse(k.turns); sim.arp = JSON.parse(k.arp);", "  sim.n = k.n;"),
 ("the records leave out the firewall", "js/tickets/enterprise.js", '    W ? ["The firewall", ', '    false ? ["The firewall", '),
 ("the records give core switch 2 its retired address (its link to the edge router)", "js/tickets/enterprise.js", '  if (id === "core2" && p.fw) { const L = ', '  if (false) { const L = '),
 ("the records give the edge router at its campus address", "js/tickets/enterprise.js", '(W ? W.out.edgeIp : gearAddr(p, "edge"))', 'gearAddr(p, "edge")'),
 ("EN-01: the old log host kept beside the file server counts", "js/tickets/enterprise.js", "return !!c && (c.logHosts || []).length === 1 && c.logHosts[0] === v.fs && trapLv(c) >= 5;", "return !!c && (c.logHosts || []).indexOf(v.fs) >= 0 && trapLv(c) >= 5;"),
 ("EN-01: a trap of errors counts", "js/tickets/enterprise.js", "c.logHosts[0] === v.fs && trapLv(c) >= 5;", "c.logHosts[0] === v.fs && trapLv(c) >= 3;"),
 ("EN-01: the fix unsaved counts", "js/tickets/enterprise.js", "return EN01.logRight(sw, v) && EN01.logRight(sw.startup, v) && EN01.arrived(sim, v); }", "return EN01.logRight(sw, v) && EN01.arrived(sim, v); }"),
 ("EN-01: another device's line proves it", "js/tickets/enterprise.js", 'return !!o && o.split("\\n").some(function (l) { return l.split(" ")[3] === v.src && v.seen.indexOf(l) < 0; }); },\n  proofText', 'return !!o && o.split("\\n").some(function (l) { return /^\\d+\\./.test(l.split(" ")[3] || "") && v.seen.indexOf(l) < 0; }); },\n  proofText'),
 ("EN-01: a line logged before Friday proves it", "js/tickets/enterprise.js", 'return !!o && o.split("\\n").some(function (l) { return l.split(" ")[3] === v.src && v.seen.indexOf(l) < 0; }); },\n  proofText', 'return !!o && o.split("\\n").some(function (l) { return l.split(" ")[3] === v.src; }); },\n  proofText'),
 ("EN-01: the fault planted in the running configuration only", "js/tickets/enterprise.js", '["logging trap warnings"], ["end", "copy running-config startup-config", ""]));', '["logging trap warnings"], ["end"]));'),
 ("EN-01: a fix hint names the command", "js/tickets/enterprise.js", '"Leaving configuration mode is a line logged: once it\'s right, look for that line on the file server. Then save."', '"Type logging host and the file server\'s address on the switch, then look for the line on the file server. Then save."'),
 ("EN-01: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "Every other switch\'s lines and the router\'s still arrive: grep the file server\'s log for another device\'s address." },', 'why: "" },'),
 ("EN-01: the right option named in the brief", "js/tickets/enterprise.js", "On Friday a contractor tidied that switch's configuration; he says it was logging far too much, and he cut the noise.", "On Friday a contractor turned the switch's logging down to warnings and worse, and a configuration change is only a notification, so nothing it logs now is sent."),
]
NODE += [
 ("EN-02: the wrong time server kept beside the right one counts", "js/tickets/enterprise.js", "ntpRight(c, v) { return !!c && (c.ntp || []).length === 1 && c.ntp[0] === v.fs; },", "ntpRight(c, v) { return !!c && (c.ntp || []).indexOf(v.fs) >= 0; },"),
 ("EN-02: the switch's fix unsaved counts", "js/tickets/enterprise.js", 'if (v.kind === "server") return EN02.ntpRight(sw, v) && EN02.ntpRight(sw.startup, v) && ntpOk(sim, v.dev)', 'if (v.kind === "server") return EN02.ntpRight(sw, v) && ntpOk(sim, v.dev)'),
 ("EN-02: chrony's file no longer what it runs counts", "js/tickets/enterprise.js", '&& JSON.stringify(C.allow) === JSON.stringify(S.run.allow) && !tooWide(C, v) && ', '&& !tooWide(C, v) && '),
 ("EN-02: chrony opened to anyone counts", "js/tickets/enterprise.js", '&& JSON.stringify(C.allow) === JSON.stringify(S.run.allow) && !tooWide(C, v) && ', '&& JSON.stringify(C.allow) === JSON.stringify(S.run.allow) && '),
 ("EN-02: another switch synchronized proves it", "js/tickets/enterprise.js", "return f.on === v.dev && (/Clock is synchronized, stratum", "return GEAR.indexOf(f.on) >= 0 && (/Clock is synchronized, stratum"),
 ("EN-02: the switch's wrong server planted in the running configuration only", "js/tickets/enterprise.js", '"ntp server " + typo, "end", "copy running-config startup-config", ""]);', '"ntp server " + typo, "end"]);'),
 ("EN-02: the server team's tidy-up planted without restarting chrony", "js/tickets/enterprise.js", '      lxExec(sim, "fsrv", { via: "ssh", mode: "shell", user: p.srv.user, root: true, tries: 0, sudoOk: true }, "systemctl restart chrony");\n', ''),
 ("EN-02: a fix hint names the command", "js/tickets/enterprise.js", '"Put it right where it went wrong. A switch keeps a change only once it\'s saved; chrony reads its file only as it starts."', '"Type ntp server and the file server\'s address on the switch, or add an allow line for its network to chrony and restart it."'),
 ("EN-02: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "A time zone moves the hours, not the year: 1993 is a clock that was never set." },', 'why: "" },'),
]
PAGE += [
 ("EN-02: show ntp associations never marks a server that never answered", "js/net/swcli.js", 'pad(ok ? "91.189.91.157" : ".INIT.", 16)', 'pad("91.189.91.157", 16)'),
 ("EN-02: show clock never marks a clock that was never set", "js/net/swcli.js", 'return { star: "*", day: "Mar  1", hms:', 'return { star: "", day: "Mar  1", hms:'),
]
NODE += [
 ("EN-03: a group made to fit the user counts", "js/tickets/enterprise.js", "return EN03.userRight(sw, v) && EN03.userRight(sw.startup, v) && EN03.groupsRight(sw, v) && EN03.groupsRight(sw.startup, v) && ", "return EN03.userRight(sw, v) && EN03.userRight(sw.startup, v) && "),
 ("EN-03: the fix unsaved counts", "js/tickets/enterprise.js", "return EN03.userRight(sw, v) && EN03.userRight(sw.startup, v) && EN03.groupsRight", "return EN03.userRight(sw, v) && EN03.groupsRight"),
 ("EN-03: the user without its privacy key counts", "js/tickets/enterprise.js", ' && !!u.priv && u.priv.alg === "AES128" && u.priv.key === snmpKey(M.privPw, "AES128") && ', " && "),
 ("EN-03: a poll without encryption proves it", "js/tickets/enterprise.js", 'f.ok === true && f.dev === v.dev && f.level === "authpriv"; },', 'f.ok === true && f.dev === v.dev; },'),
 ("EN-03: another device's poll proves it", "js/tickets/enterprise.js", 'f.ok === true && f.dev === v.dev && f.level === "authpriv"; },', 'f.ok === true && f.level === "authpriv"; },'),
 ("EN-03: the contractor's user planted in the running configuration only", "js/tickets/enterprise.js", '"no snmp-server user " + M.user + " " + M.group + " v3", made, "end", "copy running-config startup-config", ""]);', '"no snmp-server user " + M.user + " " + M.group + " v3", made, "end"]);'),
 ("EN-03: rung 2 names the answer", "js/tickets/enterprise.js", "Each failure has its own message, and a user's passphrases are never shown: they're kept only as keys.", "Here the user was made with a passphrase that isn't the records' one."),
 ("EN-03: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "The same settings poll every other switch and the router: the file server\'s side is the same for all of them." },', 'why: "" },'),
 ("EN-03: the agent reads a user in a group it doesn't have", "js/net/mon.js", "const G = o && o.groups[u.group]; if (!G || G.ver !== \"v3\" || want < LEVELS3.indexOf(G.level)) return { err: \"authz\", id: id };", "const G = o && o.groups[u.group]; if (G && (G.ver !== \"v3\" || want < LEVELS3.indexOf(G.level))) return { err: \"authz\", id: id };"),
]
PAGE += [
 ("EN-03: the records leave out the monitoring user", "js/tickets/enterprise.js", '    p.mon ? ["Monitoring (SNMPv3)", ', '    false ? ["Monitoring (SNMPv3)", '),
]
NODE += [
 ("EN-04: the session right with the old capture counts", "js/tickets/enterprise.js", "return EN04.spanRight(sw, v) && EN04.spanRight(sw.startup, v) && EN04.capOk(sim, v); },", "return EN04.spanRight(sw, v) && EN04.spanRight(sw.startup, v); },"),
 ("EN-04: the session unsaved counts", "js/tickets/enterprise.js", "return EN04.spanRight(sw, v) && EN04.spanRight(sw.startup, v) && EN04.capOk(sim, v); },", "return EN04.spanRight(sw, v) && EN04.capOk(sim, v); },"),
 ("EN-04: a VLAN mirrored counts as the PC's port", "js/tickets/enterprise.js", ' && S.src[0].dir === "both" && !(S.vlans || []).length && S.dst.length === 1', ' && S.src[0].dir === "both" && S.dst.length === 1'),
 ("EN-04: a capture of one direction counts", "js/tickets/enterprise.js", "return !!P && P.some(function (q) { return q.from === v.pc; }) && P.some(function (q) { return q.to === v.pc; }); },", "return !!P && P.some(function (q) { return q.from === v.pc || q.to === v.pc; }); },"),
 ("EN-04: a capture taken live, not read back, proves it", "js/tickets/enterprise.js", "return !!o && /tcpdump/.test(f.line) && /-r\\b/.test(f.line) && o.indexOf(\"IP \" + v.pc", "return !!o && /tcpdump/.test(f.line) && o.indexOf(\"IP \" + v.pc"),
 ("EN-04: the contractor's session planted in the running configuration only", "js/tickets/enterprise.js", '"monitor session " + M.session + " destination interface gi0/" + (kind === "dest" ? spare : M.dst), "end", "copy running-config startup-config", ""]);', '"monitor session " + M.session + " destination interface gi0/" + (kind === "dest" ? spare : M.dst), "end"]);'),
 ("EN-04: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "show monitor session lists one source interface and no source VLANs." },', 'why: "" },'),
 ("EN-04: a fix hint names the port", "js/tickets/enterprise.js", '"The records: the service desk PC\'s port, both ways, to the port cabled to the file server\'s eno3."', '"The records: gi0/" + v.src + ", both ways, to gi0/" + v.dst + "."'),
]
PAGE += [
 ("EN-04: show monitor session never says a source is one-way", "js/net/swcli.js", '[["both", "Both"], ["rx", "RX Only"], ["tx", "TX Only"]]', '[["both", "Both"], ["rx", "Both"], ["tx", "Both"]]'),
]
NODE += [
 ("EN-05: the tunnel made dearer counts", "js/tickets/enterprise.js", "return ospfKey(c.ospf) === ospfKey(JSON.parse(v.ospf0)) && !!port && !port.ospfCost; },", "return !!port && !port.ospfCost; },"),
 ("EN-05: the line's cost left at 2000 counts", "js/tickets/enterprise.js", "return ospfKey(c.ospf) === ospfKey(JSON.parse(v.ospf0)) && !!port && !port.ospfCost; },", "return ospfKey(c.ospf) === ospfKey(JSON.parse(v.ospf0)) && !!port; },"),
 ("EN-05: the fix unsaved counts", "js/tickets/enterprise.js", "return EN05.ospfRight(sw, v) && EN05.ospfRight(sw.startup, v) && EN05.viaLine(sim, v)", "return EN05.ospfRight(sw, v) && EN05.viaLine(sim, v)"),
 ("EN-05: a trace by the tunnel proves it", "js/tickets/enterprise.js", "f.ok === true && EN05.viaLine(sim, v, f.dev, f.target); },", "f.ok === true; },"),
 ("EN-05: a trace from HQ proves it", "js/tickets/enterprise.js", 'return f.cmd === "tracert" && (f.dev === "bpc1" || f.dev === "bpc2") && f.ok === true && EN05.viaLine', 'return f.cmd === "tracert" && f.ok === true && EN05.viaLine'),
 ("EN-05: the contractor's change planted in the running configuration only", "js/tickets/enterprise.js", '["ssh " + p.user + "@" + Br.lan.gw, p.userPw, "enable", p.secret, "configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"]).forEach(run);', '["ssh " + p.user + "@" + Br.lan.gw, p.userPw, "enable", p.secret, "configure terminal"].concat(lines, ["end", "exit"]).forEach(run);'),
 ("EN-05: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "The fibre is full because everything to HQ goes over it inside the VPN: tracert from a branch desk goes through the tunnel, not the line." }', 'why: "" }'),
 ("EN-05: OSPF takes the dearer path", "js/net/ospf.js", "if (!best[key] || best[key].ext || m < best[key].metric)", "if (!best[key] || best[key].ext || m > best[key].metric)"),
]
PAGE += [
 ("EN-05: the records leave out the branch", "js/tickets/enterprise.js", '    p.branch ? ["The branch (" + p.branch.name + ")", ', '    false ? ["The branch (" + p.branch.name + ")", '),
]
NODE += [
 ("EN-06: one desk asking again is enough", "js/tickets/enterprise.js", "EN06.serverRight(sim, v) && EN06_DESKS.every(function (id) { return EN06.deskRight(sim, v, id); }); },", "EN06.serverRight(sim, v) && EN06_DESKS.some(function (id) { return EN06.deskRight(sim, v, id); }); },"),
 ("EN-06: the relay unsaved counts", "js/tickets/enterprise.js", "return EN06.helpersRight(sw, v) && EN06.helpersRight(sw.startup, v) && EN06.serverRight", "return EN06.helpersRight(sw, v) && EN06.serverRight"),
 ("EN-06: the server's file not restarted on counts", "js/tickets/enterprise.js", "&& !!D && D.state === \"active\" && !!D.run && D.run.file === t; },", "&& !!D && D.state === \"active\"; },"),
 ("EN-06: a lease with the wrong gateway counts", "js/tickets/enterprise.js", "return !!l && l.server === v.fs && l.gw === v.gw && online(sim, id); },", "return !!l && l.server === v.fs; },"),
 ("EN-06: a ping inside the branch proves it", "js/tickets/enterprise.js", "f.replies > 0 && !!f.ip && f.ip.indexOf(v.net.replace(/0$/, \"\")) !== 0; },", "f.replies > 0; },"),
 ("EN-06: the desks' leases planted as still good", "js/tickets/enterprise.js", "EN06_DESKS.forEach(function (id) { const f = sim.d[id].ifaces[0]; f.lease = null; sim.dhcp(id, \"boot\"); });", ""),
 ("EN-06: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "Each desk\'s adapter is connected: ipconfig shows it with an address, never Media disconnected." }', 'why: "" }'),
]
PAGE += [
 ("EN-06: the branch router relays nothing (helper ignored)", "js/net/rtcli.js", 'if (f.helpers.indexOf(a[0]) < 0) f.helpers.push(a[0]); }); return []; }, { sub: [["A.B.C.D", "IP destination address"]] }]]],', '}); return []; }, { sub: [["A.B.C.D", "IP destination address"]] }]]],'),
]
NODE += [
 ("EN-07: the old route at distance 120 counts", "js/tickets/enterprise.js", "&& (t.ad == null ? 1 : t.ad) <= 170; }); },", "&& (t.ad == null ? 1 : t.ad) <= 100; }); },"),
 ("EN-07: a static route of your own counts", "js/tickets/enterprise.js", "&& EN07.eigRight(b, v) && EN07.eigRight(b.startup, v) && EN07.usesEigrp(sim, v) && EN07.reach(sim, v); },", "&& EN07.eigRight(b, v) && EN07.eigRight(b.startup, v) && EN07.reach(sim, v); },"),
 ("EN-07: the fix unsaved counts", "js/tickets/enterprise.js", "return EN07.staticOk(s, v) && EN07.staticOk(s.startup, v) && EN07.eigRight(b, v) && EN07.eigRight(b.startup, v) && ", "return EN07.staticOk(s, v) && EN07.eigRight(b, v) && "),
 ("EN-07: a branch desk's ping proves it", "js/tickets/enterprise.js", 'return f.cmd === "ping" && f.dev === "spc1" && f.replies > 0 && f.ip === v.fs; },', 'return f.cmd === "ping" && f.replies > 0 && f.ip === v.fs; },'),
 ("EN-07: the contractor's route planted in the running configuration only", "js/tickets/enterprise.js", '(kind === "floating" ? " 120" : ""), "end", "copy running-config startup-config", "", "exit"]);', '(kind === "floating" ? " 120" : ""), "end", "exit"]);'),
 ("EN-07: EIGRP takes redistributed routes with no seed metric", "js/net/sim.js", "const m = X.metric || E.defMetric; if (!m) return;", "const m = X.metric || E.defMetric || { bw: 1000000, delay: 10, rel: 255, load: 1, mtu: 1500 };"),
 ("EN-07: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "ipconfig on the counter PC: its lease from the shop router, its gateway the shop router, and it pings the shop router." }', 'why: "" }'),
]
PAGE += [
 ("EN-07: the records leave out the shop", "js/tickets/enterprise.js", '    p.shop ? ["The repair shop (" + p.shop.name + ")", ', '    false ? ["The repair shop (" + p.shop.name + ")", '),
]
NODE += [
 ("EN-08: Provider A's weight taken off counts", "js/tickets/enterprise.js", "return [n.ip, n.remoteAs, n.weight || 0, !!n.shutdown]; }).sort()) === JSON.stringify(want.nbrs.map(function (n) { return [n.ip, n.remoteAs, n.weight || 0, !!n.shutdown]; }).sort())", "return [n.ip, n.remoteAs, !!n.shutdown]; }).sort()) === JSON.stringify(want.nbrs.map(function (n) { return [n.ip, n.remoteAs, !!n.shutdown]; }).sort())"),
 ("EN-08: the fix unsaved counts", "js/tickets/enterprise.js", "return EN08.nbrRight(sw, v) && EN08.nbrRight(sw.startup, v) && EN08.established(sim, v); },", "return EN08.nbrRight(sw, v) && EN08.established(sim, v); },"),
 ("EN-08: Provider A's session in the summary proves it", "js/tickets/enterprise.js", 'return f.on === "edge" && new RegExp("^" + v.G.B.peer.replace', 'return f.on === "edge" && new RegExp("^" + v.G.A.peer.replace'),
 ("EN-08: the contractor's neighbour planted in the running configuration only", "js/tickets/enterprise.js", '"configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"]).forEach(run);\n    sim.bump(); freeze(sim);\n    return { sim: sim, v: { kind: kind, plan: p, G: G,', '"configure terminal"].concat(lines, ["end", "exit"]).forEach(run);\n    sim.bump(); freeze(sim);\n    return { sim: sim, v: { kind: kind, plan: p, G: G,'),
 ("EN-08: a session with the wrong AS comes up", "js/net/bgp.js", 'else if (nb.remoteAs !== P.as) { state = "Idle"; why = "wrong-as"; }', 'else if (false) { state = "Idle"; why = "wrong-as"; }'),
 ("EN-08: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "A weight chooses between routes the router has; with no session to Provider B there\'s no route from B to choose: show ip bgp lists one default route." }', 'why: "" }'),
]
PAGE += [
 ("EN-08: the records leave out the internet edge", "js/tickets/enterprise.js", '    p.bgp ? ["The internet edge (BGP)", ', '    false ? ["The internet edge (BGP)", '),
]
NODE += [
 ("EN-09: a trace through Provider B proves it", "js/tickets/enterprise.js", "sim.d[f.dev].kind !== \"server\" && EN09.viaA(sim, v, f.dev, f.target); },", "sim.d[f.dev].kind !== \"server\"; },"),
 ("EN-09: the fix unsaved counts", "js/tickets/enterprise.js", "return EN09.nbrRight(sw, v) && EN09.nbrRight(sw.startup, v) && EN09.viaA(sim, v); },", "return EN09.nbrRight(sw, v) && EN09.viaA(sim, v); },"),
 ("EN-09: any weights that send traffic through A count", "js/tickets/enterprise.js", "return EN09.nbrRight(sw, v) && EN09.nbrRight(sw.startup, v) && EN09.viaA(sim, v); },", "return EN09.viaA(sim, v) && !(sw.bgp.nbrs || []).some(function (n) { return n.shutdown; }); },"),
 ("EN-09: BGP ignores weight", "js/net/bgp.js", "if (a.weight !== b.weight) return a.weight > b.weight;", "if (false) return a.weight > b.weight;"),
 ("EN-09: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "Translation follows the route: show ip route on the edge router sends the default to Provider B before anything is translated." }', 'why: "" }'),
]
NODE += [
 ("EN-10: the firewall opened to everything counts", "js/tickets/enterprise.js", "return EN10.fwRight(f, v) && EN10.fwRight(f.startup, v) && EN10.natRight(e, v) && EN10.natRight(e.startup, v) && EN10.outsideOk(sim, v); },", "return EN10.natRight(e, v) && EN10.natRight(e.startup, v) && EN10.outsideOk(sim, v); },"),
 ("EN-10: the fix unsaved counts", "js/tickets/enterprise.js", "return EN10.fwRight(f, v) && EN10.fwRight(f.startup, v) && EN10.natRight(e, v) && EN10.natRight(e.startup, v) && EN10.outsideOk(sim, v); },", "return EN10.fwRight(f, v) && EN10.natRight(e, v) && EN10.outsideOk(sim, v); },"),
 ("EN-10: curl from inside proves it", "js/tickets/enterprise.js", 'return f.cmd === "curl" && f.dev === "rlap" && f.ok === true && f.host === v.W.web.pub; },', 'return f.cmd === "curl" && f.ok === true; },'),
 ("EN-10: the firewall lets in from outside with no list bound", "js/net/fwcli.js", 'if (fi.aclIn && r.acls[fi.aclIn]) { const v = fwAclVerdict(r, fi.aclIn, p); return { ok: v.permit, why: v.permit ? "acl" : "acl-drop", acl: [fi.aclIn, v.line] }; }', 'if (fi.aclIn && r.acls[fi.aclIn]) { const v = fwAclVerdict(r, fi.aclIn, p); return { ok: v.permit, why: v.permit ? "acl" : "acl-drop", acl: [fi.aclIn, v.line] }; } if (fi.nameif === "outside") return { ok: true, why: "acl" };'),
 ("EN-10: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "curl from a desk to the web server\'s own address gets the site: it\'s serving." }', 'why: "" }'),
]
PAGE += [
 ("EN-10: the records leave out the website", "js/tickets/enterprise.js", '    W ? ["The website", ', '    false ? ["The website", '),
]
NODE += [
 ("EN-11: ICMP let in from anywhere counts", "js/tickets/enterprise.js", "fwRight(c, v) { return !!c && fwKey(c) === v.fw0 && JSON.stringify((c.inspect || []).slice().sort()) === v.insp0; },", "fwRight(c, v) { return !!c && JSON.stringify((c.inspect || []).slice().sort()) === v.insp0; },"),
 ("EN-11: the fix unsaved counts", "js/tickets/enterprise.js", "return EN11.fwRight(f, v) && EN11.fwRight(f.startup, v) && EN11.pingOk(sim); },", "return EN11.fwRight(f, v) && EN11.pingOk(sim); },"),
 ("EN-11: a branch desk's ping proves it", "js/tickets/enterprise.js", 'f.ip === "8.8.8.8" && ["bpc1", "bpc2", "spc1", "rlap"].indexOf(f.dev) < 0 && !!sim.d[f.dev] && sim.d[f.dev].kind !== "server" && EN11.pingOk(sim, f.dev); },', 'f.ip === "8.8.8.8" && !!sim.d[f.dev] && sim.d[f.dev].kind !== "server"; },'),
 ("EN-11: the firewall lets untracked replies back in", "js/net/fwcli.js", 'if (p.proto === "icmp" && (r.inspect || []).indexOf("icmp") >= 0) return { ok: true, why: "inspect" };', 'if (p.proto === "icmp") return { ok: true, why: "inspect" };'),
 ("EN-11: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "A ping straight to an address (8.8.8.8) fails as well, and the desks browse by name without trouble." }', 'why: "" }'),
]
NODE += [
 ("EN-12: the edge router changed to match counts", "js/tickets/enterprise.js", "return vpnKey(sw) === v.vpn0 && vpnKey(sw.startup) === v.vpn0 && EN12.tunUp(sim); },", "return EN12.tunUp(sim); },"),
 ("EN-12: the fix unsaved counts", "js/tickets/enterprise.js", "return vpnKey(sw) === v.vpn0 && vpnKey(sw.startup) === v.vpn0 && EN12.tunUp(sim); },", "return vpnKey(sw) === v.vpn0 && EN12.tunUp(sim); },"),
 ("EN-12: the leased line's neighbour proves it", "js/tickets/enterprise.js", '&& /FULL\\/\\S+\\s+\\S+\\s+\\S+\\s+Tunnel0/.test(o) && EN12.tunUp(sim); },', '&& /FULL/.test(o) && EN12.tunUp(sim); },'),
 ("EN-12: a tunnel with different keys at each end comes up", "js/net/sim.js", 'if (ka !== kb) { out.why = "ike-key"; out.ike = "MM_KEY_EXCH"; return; }', 'if (false) { out.why = "ike-key"; out.ike = "MM_KEY_EXCH"; return; }'),
 ("EN-12: a wrong option left without its reason", "js/tickets/enterprise.js", "why: \"show interfaces \" + v.V.C.port + \" on the branch router is up, and its provider's end answers a ping from it.\" }", "why: \"\" }"),
]
PAGE += [
 ("EN-12: the records leave out the branch's VPN", "js/tickets/enterprise.js", '    p.vpn ? ["The branch\'s VPN", ', '    false ? ["The branch\'s VPN", '),
]
NODE += [
 ("EN-13: a firewall not as the records have it counts", "js/tickets/enterprise.js", "fixed(sim, v) { const f = sim.d.fw.sw; return raKey(f, v.R) === v.ra0 && raKey(f.startup, v.R) === v.ra0 && EN13.reach(sim, v); },", "fixed(sim, v) { const f = sim.d.fw.sw; return raKey(f.startup, v.R) === v.ra0 && EN13.reach(sim, v); },"),
 ("EN-13: the fix unsaved counts", "js/tickets/enterprise.js", "fixed(sim, v) { const f = sim.d.fw.sw; return raKey(f, v.R) === v.ra0 && raKey(f.startup, v.R) === v.ra0 && EN13.reach(sim, v); },", "fixed(sim, v) { const f = sim.d.fw.sw; return raKey(f, v.R) === v.ra0 && EN13.reach(sim, v); },"),
 ("EN-13: a ping from an HQ desk proves it", "js/tickets/enterprise.js", '(f.cmd === "ping" || f.cmd === "tracert") && f.dev === "rlap" && (f.replies > 0 || f.ok === true)', '(f.cmd === "ping" || f.cmd === "tracert") && (f.replies > 0 || f.ok === true)'),
 ("EN-13: the secure client sends everything through the tunnel", "js/net/sim.js", "if (V.up && (V.full || (V.split || []).some(function (q) { return sameSubnet(dst, q.net, q.mask); }))) {", "if (V.up) {"),
 ("EN-13: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "The desks at HQ open the job sheets: the service desk PC reaches the file server." }', 'why: "" }'),
]
PAGE += [
 ("EN-13: the records leave out remote access", "js/tickets/enterprise.js", '    p.ra ? ["Remote access (the field laptops)", ', '    false ? ["Remote access (the field laptops)", '),
]
NODE += [
 ("EN-14: a cloud not as the records have it counts", "js/tickets/enterprise.js", "fixed(sim, v) { return cloudKey(sim.net.cloud) === v.c0 && EN14.reach(sim, v) && EN14.rest(sim, v); },", "fixed(sim, v) { return EN14.reach(sim, v) && EN14.rest(sim, v); },"),
 ("EN-14: the web front answering proves it", "js/tickets/enterprise.js", 'f.cmd === "ssh" && f.answered === true && f.cloud === v.P.db && f.host === v.dbIp && ', 'f.cmd === "ssh" && f.answered === true && '),
 ("EN-14: replies through the VPN gateway need no route back", "js/net/cloud.js", 'return { ok: false, why: "vpn-route", inst: I.name };\n    const back = rtLookup(C, T, pk.src); if (!back || back.target !== G.name || back.state !== "active") return { ok: false, why: "no-route-back", inst: I.name };', 'return { ok: false, why: "vpn-route", inst: I.name };'),
 ("EN-14: a rule naming another group lets in anything", "js/net/cloud.js", 'if (r.sg) { const src = vals(C.insts).find(function (i) { return i.ip === pk.src && i.state === "running"; }); return !!src && src.sgs.indexOf(r.sg) >= 0; }', 'if (r.sg) return true;'),
 ("EN-14: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "A server that wants another key still answers: Permission denied (publickey). This one doesn\'t answer at all: Connection timed out." }', 'why: "" }'),
]
PAGE += [
 ("EN-14: the records leave out the cloud", "js/tickets/enterprise.js", "    p.cloud && sim && sim.net.cloud && sim.net.cloud.vpcs[p.cloud.vpc] ? (function (P) {", "    false ? (function (P) {"),
]
NODE += [
 ("EN-15: a port not as the records have it counts", "js/tickets/enterprise.js", "fixed(sim, v) { return fabricOk(sim, v.P, false) && fabricOk(sim, v.P, true) && EN15.two(sim, v); },", "fixed(sim, v) { return fabricOk(sim, v.P, true) && EN15.two(sim, v); },"),
 ("EN-15: the fix unsaved counts", "js/tickets/enterprise.js", "fixed(sim, v) { return fabricOk(sim, v.P, false) && fabricOk(sim, v.P, true) && EN15.two(sim, v); },", "fixed(sim, v) { return fabricOk(sim, v.P, false) && EN15.two(sim, v); },"),
 ("EN-15: one path proves it", "js/tickets/enterprise.js", '"/24 \\\\[110/(\\\\d+)\\\\] via [\\\\d.]+, \\\\S+\\\\n\\\\s+\\\\[110/\\\\1\\\\] via ", "m").test(devOut(f)) && EN15.two(sim, v); },', '"/24 \\\\[110/(\\\\d+)\\\\] via ", "m").test(devOut(f)); },'),
 ("EN-15: OSPF takes no notice of an MTU mismatch", "js/net/ospf.js", '(m.f.mtu || 1500) !== (o.f.mtu || 1500) ? "EXSTART" : "FULL"', 'false ? "EXSTART" : "FULL"'),
 ("EN-15: a switch takes no notice of ip ospf cost", "js/net/sim.js", "ifs.push({ name: f.name, ip: f.ip, mask: f.mask, area: st.area, cost: rec.ospfCost || ospfCost(mbps, O.refBw),", "ifs.push({ name: f.name, ip: f.ip, mask: f.mask, area: st.area, cost: ospfCost(mbps, O.refBw),"),
 ("EN-15: a wrong option left without its reason", "js/tickets/enterprise.js", 'why: "Every VM host has one port, on its own leaf, by design: it\'s the leaf\'s two uplinks, one to each spine, that should have kept it reachable." }', 'why: "" }'),
]
PAGE += [
 ("EN-15: the records leave out the data hall", "js/tickets/enterprise.js", '    p.dc && sim && sim.d.spine1 && !sim.d.spine1.boxed ? (function (P) {', '    false ? (function (P) {'),
]
if len(_ids) < 15:
    PAGE = [x for x in PAGE if x[0] not in _L5DONE] + [("Level 5 says nothing more is coming while tickets are still being built", "js/desk/levels.js", ', planned: 25, coming: "more tickets on the way" }', ", planned: 25 }")]
AAA = [
 ("the records' passwords faint on the enterprise card", "css/e4.css", ".office-recs dd { margin: 0; color: var(--ink);", ".office-recs dd { margin: 0; color: #9aa3b5;", "EN-01 the card with Rafiki's records"),
]
only = sys.argv[1:]
bad = 0
def run(kind, name, f, a, b, extra=None):
    global bad
    if only and not any(o in name for o in only): return
    mt0 = re.match(r"(EN-\d\d):", name)
    if mt0 and mt0.group(1).replace("-", "") not in _ids: print("SKIPPED · " + kind + " · " + name + " · its ticket isn't on the desk here", flush=True); return
    src = open(f).read()
    assert src.count(a) == 1, (name, src.count(a))
    bak = f + ".plant-bak"; shutil.copy(f, bak)
    open(f, "w").write(src.replace(a, b))
    try:
        # a plant named for one ticket ("EN-01: ...") runs that ticket's drive; a plant on the desk runs the desk's checks; DRIVE_ONLY overrides
        mt = re.match(r"(EN-\d\d):", name)
        if kind == "page": r = subprocess.run(["node", "tools/drive.mjs"], env=dict(os.environ, ONLY=os.environ.get("DRIVE_ONLY", mt.group(1) if mt else "enterprise-desk")), capture_output=True, text=True, timeout=5400)
        elif kind == "node": r = subprocess.run(["node", "--test"] + (["--test-name-pattern=" + mt.group(1)] if mt else []) + ["tests/enterprise-tickets.test.js"], env=dict(os.environ, SEEDS=os.environ.get("SEEDS", "3")), capture_output=True, text=True, timeout=5400)   # a plant named for one ticket runs that ticket's tests
        else: r = subprocess.run(["node", "tools/aaa.mjs", "tools/aaa-states.json"], env=dict(os.environ, ONLY=extra), capture_output=True, text=True, timeout=5400)
        out = r.stdout.strip().splitlines()
        if kind == "aaa": r.returncode = 1 if any(l.startswith("FAIL overall") for l in out) else 0   # the contrast tool's verdict is its last line, not its exit code
        fails = [l for l in out if l.startswith(("EN-", "enterprise tickets", "not ok", "FAIL ", "levels"))] or [l for l in out if "stopped" in l or "rror" in l]
        print(("CAUGHT" if r.returncode else "MISSED") + " · " + kind + " · " + name + " · " + str(len(fails)) + " failing" + ("" if not fails else ": " + fails[0][:170]), flush=True)
        if not r.returncode: bad = 1
    finally:
        shutil.move(bak, f)
if os.environ.get("KINDS", "page,node,aaa").find("page") >= 0:
    for p in PAGE: run("page", *p)
if os.environ.get("KINDS", "page,node,aaa").find("node") >= 0:
    for p in NODE: run("node", *p)
if os.environ.get("KINDS", "page,node,aaa").find("aaa") >= 0:
    for p in AAA: run("aaa", *p[:4], extra=p[4])
sys.exit(bad)
