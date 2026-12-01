# Plants for the Level 5 cases in tools/models.mjs (EN-J5: provider B's fibre ONT, the photographed home ONT's housing printed BUSINESS
# TERMINAL): each defect, put into the model or the page, must make `ONLY=enterprise node tools/models.mjs` fail. Run it in a throwaway copy.
import subprocess, shutil, sys, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
PLANTS = [
 ("the ONT's ALARM never lit", "js/net/physical.js", 'L("ALARM", "ALARM", on && !pon ? "on" : "off", "red");', 'L("ALARM", "ALARM", "off", "red");'),
 ("the ONT's ETHERNET light lit with no link", "js/net/physical.js", 'L("ETHERNET", "ETHERNET", eth ? "on" : "off");', 'L("ETHERNET", "ETHERNET", "on");'),
 ("the ONT's Ethernet plug not following the cable", "js/net/physical.js", '  ont: [["ETHERNET", "ETH"]],', '  ont: [],'),
 ("the ONT printed HOME TERMINAL", "js/desk/model3d.js", 'return GEAR.fiberOnt({ sub: o.sub });', 'return GEAR.fiberOnt({});'),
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
        lines = r.stdout.strip().splitlines(); fail = [l for l in lines if l.startswith(("SO-J", "crashed", "page errors"))]
        print(("CAUGHT" if r.returncode else "MISSED") + " · " + name + ("" if not fail else " · " + fail[0][:140]))
        if not r.returncode: bad = 1
    finally:
        shutil.move(bak, f)
sys.exit(bad)
