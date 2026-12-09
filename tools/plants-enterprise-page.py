# Page plants for Level 5 (the enterprise) on the page: each defect, put into the page, must make the drive fail.
# Run it in a throwaway copy of the checkout, never in the real one:   python3 tools/plants-enterprise-page.py [name ...]
# Each runs `ONLY=<only> JOB=<job> node tools/drive.mjs` (ONLY=enterprise, or campus-desk for the campus's done box); set E4_PIN and CHROME.
import subprocess, shutil, sys, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
PLANTS = [
 ("Level 5 open before the campus is finished", "enterprise", "lock", "js/desk/levels.js", "  if (n <= 1) return true;", "  if (n <= 1 || n === 5) return true;"),
 ("the enterprise's work orders left out of build mode", "enterprise", "lock", "js/build/app.js", "const ALL = JOBS.concat(OFFICE_JOBS, BUSINESS_JOBS, CAMPUS_JOBS, ENTERPRISE_JOBS);", "const ALL = JOBS.concat(OFFICE_JOBS, BUSINESS_JOBS, CAMPUS_JOBS);"),
 ("the campus's last work order still saying the enterprise is being built", "campus-desk", "", "js/build/app.js", 'LEVELS[Lv.n].later ? LEVELS[Lv.n].name + " is still being built."', 'true ? LEVELS[Lv.n].name + " is still being built."'),
 ("EN-J1: the limits without the gear's addresses", "enterprise", "EN-J1", "js/build/enterprise.js", '"The gear, and where to reach it by SSH from a desk PC: " + GEAR.map(function (id) { return (id === "edge" ? "the edge router" : id) + " " + gearAddr(p, id); }).join("; ") + ". Locked', '"The gear, and where to reach it by SSH from a desk PC: as in the records. Locked'),
 ("EN-J1: ss -ulpn leaving out rsyslog's UDP port", "enterprise", "EN-J1", "js/net/linux.js", 'if (rs && rs.state === "active" && rs.run && rs.run.udp) { row(', 'if (false) { row('),
 ("EN-J1: chronyc sources never locked (^*)", "enterprise", "EN-J1", "js/net/linux.js", '(ok ? (i === 0 ? "^* " : i === 2 ? "^+ " : "^- ")', '(ok ? (i === 0 ? "^+ " : i === 2 ? "^+ " : "^- ")'),
 ("EN-J1: sudo chronyc clients not authorised even with sudo", "enterprise", "EN-J1", "js/net/linux.js", 'if (!root) return ["501 Not authorised"];', 'if (true) return ["501 Not authorised"];'),
 ("EN-J2 left off the enterprise's work orders", "enterprise", "EN-J2", "js/build/enterprise.js", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];", "export const ENTERPRISE_JOBS = [EJ1, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];"),
 ("EN-J2: the file server's third port not offered in the Lay form", "enterprise", "EN-J2", "js/net/sim.js", '  if (x.kind === "server" && x.ifaces) return x.ifaces.map(function (f) { return f.port; });', ''),
 ("EN-J2: the limits without the privacy passphrase", "enterprise", "EN-J2", "js/build/enterprise.js", 'encrypting with AES 128 (passphrase " + M.privPw + ")', 'encrypting with AES 128'),
 ("EN-J2: tcpdump -r shows nothing it saved", "enterprise", "EN-J2", "js/net/linux.js", 'return ["reading from file " + rf + ", link-type EN10MB (Ethernet), snapshot length 262144"].concat(show(E.pcap));', 'return ["reading from file " + rf + ", link-type EN10MB (Ethernet), snapshot length 262144"];'),
 ("EN-J2: no inform reaches the server's log", "enterprise", "EN-J2", "js/net/cmd.js", 'q.forEach(function (h) { MON.notify(sim, id, h, k); });', 'q.forEach(function () { });'),
 ("EN-J3 left off the enterprise's work orders", "enterprise", "EN-J3", "js/build/enterprise.js", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];"),
 ("EN-J3: the limits without the line's block", "enterprise", "EN-J3", "js/build/enterprise.js", '"The line is a routed link of its own: the block " + B.link.net + "/30. ', '"The line is a routed link of its own. '),
 ("EN-J3: the routers' slots not offered on their Physical tab", "enterprise", "EN-J3", "js/net/pages.js", 'x.kind === "mswitch" || (x.kind === "brouter" && sim.net.plan && sim.net.plan.branch) ?', 'x.kind === "mswitch" ?'),
 ("EN-J3: the branch router's Physical tab silent about its module", "enterprise", "EN-J3", "js/net/physical.js", 'if (m) says.push("GE 0/" + n + ": a module, its label "', 'if (false) says.push("GE 0/" + n + ": a module, its label "'),
 ("EN-J3: the branch PC's translation counted on the branch router", "enterprise", "EN-J3", "js/net/cmd.js", 'const nx = rt.natVia && sim.d[rt.natVia]', 'const nx = false && sim.d[rt.natVia]'),
 ("EN-J3: the leased line drawn straight across the logical diagram", "enterprise", "EN-J3", "js/desk/draw.js", 'const blockOf = function (id) { return !P[id] ? -1 : P[id].y > HALL_Y ? 3 : P[id].y > BRANCH_Y ? 2 : P[id].y > ANNEX_Y ? 1 : 0; };', 'const blockOf = function (id) { return !P[id] ? -1 : P[id].y > HALL_Y ? 3 : P[id].y > BRANCH_Y ? 0 : P[id].y > ANNEX_Y ? 1 : 0; };'),   # the branch counted in HQ's block: the line drawn straight across (6 December 2026: treating it as the Annex's block changed nothing a student sees, so it was never caught)
 ("EN-J3: the leased line drawn through every floor of the floor plan", "enterprise", "EN-J3", "js/desk/draw.js", 'if (!paths && branchOn(sim) && (TOWN_ROOMS.indexOf(', 'if (false && !paths && branchOn(sim) && (TOWN_ROOMS.indexOf('),
 ("EN-J4 left off the enterprise's work orders", "enterprise", "EN-J4", "js/build/enterprise.js", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];"),
 ("EN-J4: the limits without the seed metric", "enterprise", "EN-J4", "js/build/enterprise.js", '"What EIGRP takes from OSPF, at the network team\'s seed metric for a gigabit link: bandwidth " + SEED4.bw + " kb/s, delay " + SEED4.delay + " (tens of microseconds), reliability " + SEED4.rel + ", load " + SEED4.load + ", MTU " + SEED4.mtu + ". ', '"What EIGRP takes from OSPF, at the network team\'s seed metric. '),
 ("EN-J4: the shop left off the logical diagram", "enterprise", "EN-J4", "js/desk/draw.js", '"bpc1", "bpc2", "srt", "ssw", "spc1", "ont2", "bont", "fw", "web", "rlap", "cloud"] : []).filter(', '"bpc1", "bpc2", "ont2", "bont", "fw", "web", "rlap", "cloud"] : []).filter('),
 ("EN-J4: the shop's band left off the floor plan", "enterprise", "EN-J4", "js/desk/draw.js", '(sim && shopOn(sim) ? r("scomms") + r("sfloor") : "")', '""'),
 ("EN-J4: the run to the shop drawn as a leased line", "enterprise", "EN-J4", "js/desk/draw.js", 'if (!paths && branchOn(sim) && (TOWN_ROOMS.indexOf(sim.net.rooms[c.a.dev]) >= 0) !== (TOWN_ROOMS.indexOf(sim.net.rooms[c.b.dev]) >= 0)) {', 'if (!paths && branchOn(sim) && (BRANCH_ROOMS.indexOf(sim.net.rooms[c.a.dev]) >= 0) !== (BRANCH_ROOMS.indexOf(sim.net.rooms[c.b.dev]) >= 0)) {'),
 ("EN-J4: show ip eigrp neighbors empty", "enterprise", "EN-J4", "js/net/rtcli.js", 'concat(L.nbrs.map(function (q, i) { return pad(i, 4)', 'concat([].map(function (q, i) { return pad(i, 4)'),

 ("EN-J5 left off the enterprise's work orders", "enterprise", "EN-J5", "js/build/enterprise.js", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ6, EJ7, EJ8, EJ9, EJ10];"),
 ("EN-J5: the limits without the block's pool", "enterprise", "EN-J5", "js/build/enterprise.js", '" to " + K.last + ", the pool named " + G.pool + "), ', '"), '),
 ("EN-J5: the fibre ONT not on the build page", "enterprise", "EN-J5", "js/build/app.js", 'const ORDER = ["modem", "ont2", "bont",', 'const ORDER = ["modem", "bont",'),
 ("EN-J5: the fibre ONT's lights always dark", "enterprise", "EN-J5", "js/net/pages.js", 'PON: pon ? "on" : sim.on(id) ? "blinking" : "off",', 'PON: "off",'),
 ("EN-J5: the fibre ONT left off the logical diagram", "enterprise", "EN-J5", "js/desk/draw.js", '"srt", "ssw", "spc1", "ont2", "bont", "fw", "web", "rlap", "cloud"] : []).filter(', '"srt", "ssw", "spc1", "bont", "fw", "web", "rlap", "cloud"] : []).filter('),
 ("EN-J5: show ip bgp without the best path's mark", "enterprise", "EN-J5", "js/net/rtcli.js", 'lead = " *" + (p.best ? ">" : " ") + "  ";', 'lead = " *" + " " + "  ";'),

 ("EN-J6 left off the enterprise's work orders", "enterprise", "EN-J6", "js/build/enterprise.js", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ7, EJ8, EJ9, EJ10];"),
 ("EN-J6: the limits without the list's name", "enterprise", "EN-J6", "js/build/enterprise.js", '/24). Nothing else. The list is named " + W.acl + ".",', '/24). Nothing else.",'),
 ("EN-J6: the firewall not on the build page", "enterprise", "EN-J6", "js/build/app.js", '"fw", "web", "rlap", "cloud", "router",', '"rlap", "cloud", "router",'),
 ("EN-J6: the firewall and the web server left off the logical diagram", "enterprise", "EN-J6", "js/desk/draw.js", '"bont", "fw", "web", "rlap", "cloud"] : []).filter(', '"bont", "rlap", "cloud"] : []).filter('),
 ("EN-J6: show nameif empty", "enterprise", "EN-J6", "js/net/fwcli.js", 'return [pad("Interface", 25) + pad("Name", 25) + "Security"].concat(FW_PORTS.filter(', 'return [pad("Interface", 25) + pad("Name", 25) + "Security"].concat([].filter('),
 ("EN-J6: no curl on Windows", "enterprise", "EN-J6", "js/net/cmd.js", 'case "curl": { const r = WEB.curl(sim, id, args); return { out:', 'case "curl-off": { const r = WEB.curl(sim, id, args); return { out:'),
 ("EN-J6: the firewall's Physical tab says nothing of what's printed on it", "enterprise", "EN-J6", "js/net/physical.js", 'says.push("Printed on the front: FW-2110, SECURITY APPLIANCE.', 'says.push("Printed on the front: SECURITY APPLIANCE.'),
 ("EN-J6: packet-tracer without its Action line", "enterprise", "EN-J6", "js/net/fwcli.js", 'L.push("Action: " + action);', ''),
 ("EN-J6: the firewall's write memory without [OK]", "enterprise", "EN-J6", "js/net/fwcli.js", '" bytes copied in 0.230 secs", "[OK]"];', '" bytes copied in 0.230 secs"];'),
 ("EN-J7 left off the enterprise's work orders", "enterprise", "EN-J7", "js/build/enterprise.js", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ8, EJ9, EJ10];"),
 ("EN-J7: the limits without the pre-shared key", "enterprise", "EN-J7", "js/build/enterprise.js", '". The pre-shared key, the same at both ends: " + V.key + ".",', '".",'),
 ("EN-J7: the branch's fibre ONT not on the build page", "enterprise", "EN-J7", "js/build/app.js", 'const ORDER = ["modem", "ont2", "bont", "fw",', 'const ORDER = ["modem", "ont2", "fw",'),
 ("EN-J7: the branch's fibre ONT left off the logical diagram", "enterprise", "EN-J7", "js/desk/draw.js", '"ont2", "bont", "fw", "web", "rlap", "cloud"] : []).filter(', '"ont2", "fw", "web", "rlap", "cloud"] : []).filter('),
 ("EN-J7: show crypto isakmp sa empty", "enterprise", "EN-J7", "js/net/rtcli.js", 'Object.keys(T).forEach(function (n, i) { const t = T[n]; if (!t.ike) return;', 'Object.keys(T).forEach(function (n, i) { const t = T[n]; if (true) return;'),
 ("EN-J7: show interfaces tunnel without its protection", "enterprise", "EN-J7", "js/net/rtcli.js", 'if (f.prot) L.push("  Tunnel protection via IPSec', 'if (false) L.push("  Tunnel protection via IPSec'),
 ("EN-J7: show crypto ipsec sa without its transform", "enterprise", "EN-J7", "js/net/rtcli.js", '"        transform: " + ts + " ,", "        in use settings ={Tunnel, }", "        sa timing: remaining key lifetime (k/sec): (4607999/3540)", "        Status: ACTIVE(ACTIVE)", "");\n    L.push("     inbound ah sas:"', '"        in use settings ={Tunnel, }", "        sa timing: remaining key lifetime (k/sec): (4607999/3540)", "        Status: ACTIVE(ACTIVE)", "");\n    L.push("     inbound ah sas:"'),
 ("EN-J7: the fibre ONT's run drawn as an ordinary run", "enterprise", "EN-J7", "js/desk/draw.js", 'if (!paths && [c.a.dev, c.b.dev].sort().join() === "bont,brt" && P.brt && P.bont) {', 'if (false) {'),
 ("EN-J8 left off the enterprise's work orders", "enterprise", "EN-J8", "js/build/enterprise.js", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];", "export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7];"),
 ("EN-J8: the limits without the technicians' passwords", "enterprise", "EN-J8", "js/build/enterprise.js", '" (password " + t[0].pw + ") and " + t[1].user + " (password " + t[1].pw + ")."', '" and " + t[1].user + "."'),
 ("EN-J8: the field laptop not on the build page", "enterprise", "EN-J8", "js/build/app.js", '"fw", "web", "rlap",', '"fw", "web",'),
 ("EN-J8: the field laptop left off the logical diagram", "enterprise", "EN-J8", "js/desk/draw.js", '"ont2", "bont", "fw", "web", "rlap", "cloud"] : []).filter(', '"ont2", "bont", "fw", "web"] : []).filter('),
 ("EN-J8: the field laptop drawn on the floor plan", "enterprise", "EN-J8", "js/desk/draw.js", 'return id !== "isp" && !(sim.d[id] && (sim.d[id].remote || sim.d[id].cloud)); })', 'return id !== "isp" && !(sim.d[id] && sim.d[id].cloud); })'),
 ("EN-J8: no Secure client tab", "enterprise", "EN-J8", "js/net/pages.js", 'if (sim.d[id].remote) return [["cmd", "Command Prompt"], ["vpn", "Secure client"]]', 'if (sim.d[id].remote) return [["cmd", "Command Prompt"]]'),
 ("EN-J8: show vpn-sessiondb empty", "enterprise", "EN-J8", "js/net/fwcli.js", 'const C = (S.live && S.live("vpn")) || [], L = [""];', 'const C = [], L = [""];'),
 ("EN-J8: the client's host route printed as connected", "enterprise", "EN-J8", "js/net/fwcli.js", 't.code === "V" ? " connected by VPN (advertised), " + nameOf(r, t.iface) :', 't.code === "V" ? " is directly connected, " + nameOf(r, t.iface) :'),
 ("EN-J9 left off the enterprise's work orders", 'enterprise', 'EN-J9', 'js/build/enterprise.js', 'export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];', 'export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8];'),
 ("EN-J9: the limits without the edge router's login", 'enterprise', 'EN-J9', 'js/build/enterprise.js', '" (user " + p.user + ", password " + p.userPw + ", enable " + p.secret + "): ISAKMP policy "', '": ISAKMP policy "'),
 ('EN-J9: the cloud not on the build page', 'enterprise', 'EN-J9', 'js/build/app.js', '"rlap", "cloud", "router",', '"rlap", "router",'),
 ('EN-J9: the cloud left off the logical diagram', 'enterprise', 'EN-J9', 'js/desk/draw.js', '"rlap", "cloud"] : []).filter(', '"rlap"] : []).filter('),
 ('EN-J9: the cloud drawn on the floor plan', 'enterprise', 'EN-J9', 'js/desk/draw.js', 'return id !== "isp" && !(sim.d[id] && (sim.d[id].remote || sim.d[id].cloud)); })', 'return id !== "isp" && !(sim.d[id] && sim.d[id].remote); })'),
 ('EN-J9: no Account tab on the cloud', 'enterprise', 'EN-J9', 'js/net/pages.js', '  if (sim.d[id].cloud) return [{ key: "account", title: "Account" }];', '  if (sim.d[id].cloud) return [{ key: "account", title: "Resources" }];'),
 ("EN-J9: the Account tab's tunnel always DOWN", 'enterprise', 'EN-J9', 'js/net/pages.js', '(sim.cloudTun(v.name).up ? "UP" : "DOWN")', '"DOWN"'),
 ('EN-J9: cloudctl vpn config without the key', 'enterprise', 'EN-J9', 'js/net/cloud.js', '"  pre-shared key   " + V.psk,', '"  pre-shared key   (shown once, when the connection was made)",'),
 ("EN-J10 left off the enterprise's work orders", 'enterprise', 'EN-J10', 'js/build/enterprise.js', 'export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9, EJ10];', 'export const ENTERPRISE_JOBS = [EJ1, EJ2, EJ3, EJ4, EJ5, EJ6, EJ7, EJ8, EJ9];'),
 ("EN-J10: the limits without the fabric's block", 'enterprise', 'EN-J10', 'js/build/enterprise.js', 'Every fabric link is routed, a /30 of its own from " + P.fabric.block + "/24, in order', 'Every fabric link is routed, a /30 of its own, in order'),
 ('EN-J10: the hall\'s devices not on the build page', 'enterprise', 'EN-J10', 'js/build/app.js', '"spc1", "spine1", "spine2", "leaf1", "leaf2", "leaf3", "hv1", "hv2", "hv3", "tech"];', '"spc1", "tech"];'),
 ('EN-J10: the hall left off the logical diagram', 'enterprise', 'EN-J10', 'js/desk/draw.js', '"fsrv", "bksrv", "spine1", "spine2", "leaf1", "leaf2", "leaf3", "hv1", "hv2", "hv3", "brt", "bsw2",', '"fsrv", "bksrv", "brt", "bsw2",'),
 ('EN-J10: the border link drawn straight across the logical diagram', 'enterprise', 'EN-J10', 'js/desk/draw.js', 'P[id].y > HALL_Y ? 3 : P[id].y > BRANCH_Y ? 2 :', 'P[id].y > HALL_Y ? 0 : P[id].y > BRANCH_Y ? 2 :'),   # (8 December 2026) re-aimed: the hall as the branch's block changed nothing drawn (any block below HQ gets the same stub); as HQ's, the border link runs straight across
 ('EN-J10: the logical diagram too short for the hall', 'enterprise', 'EN-J10', 'js/desk/draw.js', '((hallOn(sim) ? 2420 : shopOn(sim) ? 1910', '((shopOn(sim) ? 1910'),
 ("EN-J10: the hall's block untitled", 'enterprise', 'EN-J10', 'js/desk/draw.js', 'zt.textContent = "THE DATA HALL, IN HQ\'S BASEMENT";', 'zt.textContent = "";'),
 ("EN-J10: the hall's band unnamed on the floor plan", 'enterprise', 'EN-J10', 'js/desk/draw.js', 'shopOn(sim) ? ["scomms", "sfloor"] : [], hallOn(sim) ? ["hall"] : [])', 'shopOn(sim) ? ["scomms", "sfloor"] : [])'),
 ('EN-J10: the floor plan too short for the hall', 'enterprise', 'EN-J10', 'js/desk/draw.js', 'svg.setAttribute("viewBox", "20 20 970 " + (hallOn(sim) ? 2135 : shopOn(sim) ? 1745', 'svg.setAttribute("viewBox", "20 20 970 " + (shopOn(sim) ? 1745'),
 ("EN-J10: the riser's run routed across the floor plan", 'enterprise', 'EN-J10', 'js/desk/draw.js', 'if (!paths && hallOn(sim) && (sim.net.rooms[c.a.dev] === "hall")', 'if (false && (sim.net.rooms[c.a.dev] === "hall")'),
 ("EN-J10: the hall's riser tag where a run can cover it", 'enterprise', 'EN-J10', 'js/desk/draw.js', 'svg.querySelectorAll(".rl, .rtag").forEach(', 'svg.querySelectorAll(".rl").forEach('),
 ("EN-J10: the spine's Physical tab silent about its model", 'enterprise', 'EN-J10', 'js/net/physical.js', 'says.unshift("Drawn with the MSW-2800G\'s model until photographs of the MSW-3900X come', 'says.unshift("Drawn with the MSW-2800G\'s model; photographs of the MSW-3900X come'),
]
only = sys.argv[1:]
bad = 0
for name, lev, job, f, a, b in PLANTS:
    if only and not any(o in name for o in only): continue
    src = open(f).read(); assert src.count(a) == 1, (name, f, src.count(a))
    shutil.copy(f, f + ".plant-bak"); open(f, "w").write(src.replace(a, b))
    try:
        env = dict(os.environ, ONLY=lev); env.pop("JOB", None)
        if job: env["JOB"] = job
        r = subprocess.run(["node", "tools/drive.mjs"], env=env, capture_output=True, text=True, timeout=5400)
        out = r.stdout.strip().splitlines()
        fails = [l for l in out if l.startswith("enterprise") or l.startswith("levels")] or [l for l in out if "rror" in l]
        print(("CAUGHT" if r.returncode else "MISSED") + " · " + name + " · " + str(len(fails)) + " failing" + ("" if not fails else ": " + fails[0][:170]), flush=True)
        if not r.returncode: bad = 1
    finally:
        shutil.move(f + ".plant-bak", f)
sys.exit(bad)
