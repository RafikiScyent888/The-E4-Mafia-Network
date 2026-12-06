# gwfix.py TREE [check-only]: the campus ticket cards' backup VLAN row said "gateway undefined" (the backup VLAN isn't routed: no
# gateway). The fix: the row gives a gateway only where there is one. With it, the drive's check that nothing on a ticket card reads
# undefined. "check-only" puts in the check alone (to show it fails on the code as it is).
import sys, os
T = sys.argv[1]; only = len(sys.argv) > 2
SP = os.path.dirname(os.path.abspath(__file__))
d = os.path.join(T, "tools/drive.mjs"); s = open(d).read()
a = '  check(await T(p, () => window.__e4.T.def.exhibits(window.__e4.T.sim, window.__e4.T.v)), id + " " + seed + ": fault present at load");\n'
assert s.count(a) == 1 and "nothing on the ticket card" not in s
s = s.replace(a, a + open(os.path.join(SP, "gw-cardcheck.txt")).read()); open(d, "w").write(s)
t = os.path.join(T, "tests/campus-tickets.test.js"); s = open(t).read()   # the unit test that goes with it: no gateway on the backup VLAN's row, nothing undefined
a = "  for (const V of [p.vlans.svc, p.vlans.bench, p.vlans.office, p.train, p.annex.cls, p.vlans.servers, p.vlans.printers, p.vlans.mgmt])"
i = s.index(a); assert s.count(a) == 1 and "Backup VLAN (not routed)" not in s; j = s.index("\n", i) + 1
s = s[:j] + open(os.path.join(SP, "gw-test-lines.txt")).read() + s[j:]; open(t, "w").write(s)
if not only:
    c = os.path.join(T, "js/tickets/campus.js"); s = open(c).read()
    a = '(x.net ? " · " + x.net + "/24 · gateway " + x.gw : "")] : null; };'
    b = '(x.net ? " · " + x.net + "/24" + (x.gw ? " · gateway " + x.gw : "") : "")] : null; };   /* a VLAN that isn\'t routed (the backup VLAN) has no gateway to give */'
    assert s.count(a) == 1; s = s.replace(a, b); open(c, "w").write(s)
print("applied" + (" (check only)" if only else ""))
