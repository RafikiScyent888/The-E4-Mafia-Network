# patch-cp15-models.py TREE: CP-15's models check found the 8-port switch's grid of link lights drawn lit for every port with a plug, whatever
# the simulation said (a plugged port facing a port BPDU guard shut showed green); each port's LINK light now follows its link. And the check
# sampled the 2F access switch's port 2 in "Lower row lights", where the cables of ports 5 and 6 cover it: it samples it in "Front close-up".
import sys, os
T = sys.argv[1]
f = os.path.join(T, "js/desk/model3d.js"); s = open(f).read()
a = "    if (p.lights) jackLeds(jack, p.lights);\n"
b = ("    if (p.lights) {\n      jackLeds(jack, p.lights);\n"
     "      g.traverse(function (o) { if (o.userData.kind === \"led\" && o.userData.role === \"LINK \" + p.name) paint(o, p.lights === \"amber\" ? COL.ledAmber : null, p.lights !== \"off\"); });   /* a light of its own for the port, apart from its jack (the 8-port switch's grid) */\n    }\n")
assert s.count(a) == 1, "model3d anchor"; open(f, "w").write(s.replace(a, b))
f = os.path.join(T, "tools/models.mjs"); s = open(f).read()
a = '      await physical(p, "acc2", "Lower row lights"); await led(p, "CP-15 2F access switch port 2 (bench PC 2)", "2", "link", "green");'
b = '      await led(p, "CP-15 2F access switch port 2 (bench PC 2)", "2", "link", "green");   /* in Front close-up: in Lower row lights the cables of ports 5 and 6 cover it */'
assert s.count(a) == 1, "models anchor"; open(f, "w").write(s.replace(a, b))
print("patched")
