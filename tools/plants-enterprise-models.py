# Plants for the Level 5 cases in tools/models.mjs (EN-J5: provider B's fibre ONT, the photographed home ONT's housing printed BUSINESS
# TERMINAL; EN-J6 and SB-14: the firewall, the rack server, the layer 3 switch and the label printer from the owner's photographs of 7 December 2026): each defect, put into the model or the page, must make `ONLY=enterprise node tools/models.mjs` fail. Run it in a throwaway copy.
import subprocess, shutil, sys, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
PLANTS = [
 ("the ONT's ALARM never lit", "js/net/physical.js", 'L("ALARM", "ALARM", on && !pon ? "on" : "off", "red");', 'L("ALARM", "ALARM", "off", "red");'),
 ("the ONT's ETHERNET light lit with no link", "js/net/physical.js", 'L("ETHERNET", "ETHERNET", eth ? "on" : "off");', 'L("ETHERNET", "ETHERNET", "on");'),
 ("the ONT's Ethernet plug not following the cable", "js/net/physical.js", '  ont: [["ETHERNET", "ETH"]],', '  ont: [],'),
 ("the ONT printed HOME TERMINAL", "js/desk/model3d.js", 'return GEAR.fiberOnt({ sub: o.sub });', 'return GEAR.fiberOnt({});'),
 ("the label printer left without a Physical tab", "js/net/pages.js", 'k === "ont" || id === "printer2" ? [["physical", "Physical"]] : [];', 'k === "ont" ? [["physical", "Physical"]] : [];'),
 ("the firewall's runs bent across the next column", "assets/models/rack-gear.js", "bend.concat([[x - 8, 3.05, zb]", "[[x - 20, Y0 + 6, D / 2 + 70]].concat([[x - 8, 3.05, zb]"),
 ("the firewall drawn as the office switch", "js/desk/model3d.js", "fw: { build: function (o) { return RACK.firewall(", "fw: { build: function (o) { return OFF.managedSwitch("),
 ("the firewall's ports read off the wrong interfaces", "js/net/physical.js", 'return ["GE 0/" + i, "Gi0/" + i];', 'return ["GE 0/" + i, "Gi0/" + (7 - i)];'),
 ("the firewall's HA light lit with no standby pair", "js/net/physical.js", 'L("HA", "HA", "off");', 'L("HA", "HA", "on");'),
 ("the server's ports one out", "js/net/physical.js", 'server: [1, 2, 3, 4].map(function (n) { return [String(n), "eno" + n]; }),', 'server: [1, 2, 3, 4].map(function (n) { return [String(n), "eno" + (n + 1)]; }),'),
 ("the server's display left on its placeholder", "js/desk/model3d.js", "lcd: o.lcd, on: o.on", "lcd: undefined, on: o.on"),
 ("the layer 3 switch drawn with the office switch's model", "js/desk/model3d.js", "l3sw: { build: function (o) { return RACK.l3Switch(", "l3sw: { build: function (o) { return OFF.managedSwitch("),
 ("the layer 3 switch's module latch always black", "js/desk/model3d.js", "RACK.l3Switch({ plugged: o.plugged, console: o.console, sfp: o.sfp || [null, null, null, null], sfpBail: o.sfpBail,", "RACK.l3Switch({ plugged: o.plugged, console: o.console, sfp: o.sfp || [null, null, null, null],"),
 ("the label printer's port not following its cable", "js/net/physical.js", 'labelPrinter: [["NETWORK", "NET"]]', 'labelPrinter: [["NETWORK", "LAN"]]'),
 ("the label printer left without a model", "js/net/physical.js", 'MODEL_OF = { printer2: "labelPrinter",', 'MODEL_OF = {'),
 ("the ONT's words silent about its print", "js/net/physical.js", 'if (model === "ont") says.push("Printed on its front: FIBER ONT, BUSINESS TERMINAL.', 'if (false) says.push("Printed on its front: FIBER ONT, BUSINESS TERMINAL.'),
]
only = sys.argv[1:]
bad = 0
for name, f, a, b in PLANTS:
    if only and not any(o in name for o in only): continue
    src = open(f).read()
    assert src.count(a) == 1, (name, src.count(a))
    bak = f + ".plant-bak"; shutil.copy(f, bak)
    open(f, "w").write(src.replace(a, b))
    try:
        r = subprocess.run(["node", "tools/models.mjs"], env=dict(os.environ, ONLY="enterprise"), capture_output=True, text=True, timeout=1800)
        lines = r.stdout.strip().splitlines(); fail = [l for l in lines if l.startswith(("SO-J", "EN-J", "SB-14", "crashed", "page errors"))]
        print(("CAUGHT" if r.returncode else "MISSED") + " · " + name + ("" if not fail else " · " + fail[0][:140]))
        if not r.returncode: bad = 1
    finally:
        shutil.move(bak, f)
sys.exit(bad)
