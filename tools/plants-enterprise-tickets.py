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
 ("Level 5 says nothing more is coming while tickets are still being built", "js/desk/levels.js", ', planned: 25, coming: "more tickets on the way" }', ", planned: 25 }"),
 ("a level 5 ticket opens while its level is locked", "js/desk/app.js", "  if (!isOpen(def.level || 1)) def = HOME_TICKETS[0];", ""),
 ("EN-01: the records give the switches without their addresses", "js/tickets/enterprise.js", 'return s.host + " " + gearAddr(p, id); });', "return s.host; });"),
 ("EN-01: show logging never says where it logs to", "js/net/swcli.js", '  hosts.forEach(function (h) { L.push("        Logging to " + h + "  (udp port 514, audit disabled,"', '  [].forEach(function (h) { L.push("        Logging to " + h + "  (udp port 514, audit disabled,"'),
 ("EN-01: the backup VLAN's row says gateway undefined again", "js/tickets/campus.js", '" · " + x.net + "/24" + (x.gw ? " · gateway " + x.gw : "")', '" · " + x.net + "/24 · gateway " + x.gw'),
]
# each built ticket left off the desk, from the ticket list as it stands (so a new ticket needs nothing here)
_src = open("js/tickets/enterprise.js").read()
_m = re.search(r"export const ENTERPRISE_TICKETS = \[([^\]]*)\];", _src)
_ids = [x.strip() for x in _m.group(1).split(",") if x.strip()]
PAGE += [(t[:2] + "-" + t[2:] + ": left off the desk", "js/tickets/enterprise.js", _m.group(0), "export const ENTERPRISE_TICKETS = [" + ", ".join(x for x in _ids if x != t) + "];") for t in _ids]
NODE = [
 ("the kept enterprise handed to every ticket as one network", "js/tickets/enterprise.js", "  const sim = new Sim(JSON.parse(k.net));", "  const sim = k.sim || (k.sim = new Sim(JSON.parse(k.net)));"),
 ("the kept enterprise without the simulation's counts", "js/tickets/enterprise.js", "  sim.n = k.n; sim.ver = k.ver; sim.turns = JSON.parse(k.turns); sim.arp = JSON.parse(k.arp);", "  sim.n = k.n;"),
 ("the records leave out the firewall", "js/tickets/enterprise.js", '    W ? ["The firewall", ', '    false ? ["The firewall", '),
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
AAA = [
 ("the records' passwords faint on the enterprise card", "css/e4.css", ".office-recs dd { margin: 0; color: var(--ink);", ".office-recs dd { margin: 0; color: #9aa3b5;", "EN-01 the card with Rafiki's records"),
]
only = sys.argv[1:]
bad = 0
def run(kind, name, f, a, b, extra=None):
    global bad
    if only and not any(o in name for o in only): return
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
