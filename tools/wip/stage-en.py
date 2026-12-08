# Stage Level 5's tickets for going live one at a time (the owner, 6 December 2026: "One at a time, like Levels 3 and 4"): the finished
# tree with every ticket after EN-<K> cut out.
#   python3 tools/wip/stage-en.py K SRC DEST
# SRC is the finished tree (save/level5-tickets merged with save/level4-tickets: everything live by then plus all fifteen tickets); DEST
# must not exist. What is cut, for each ticket after K:
#   js/tickets/enterprise.js          its section (from its "---- EN-kk" line to the next) and its name in ENTERPRISE_TICKETS
#   tests/enterprise-tickets.test.js  its tests (from its "const ENkk =" line, or the separator just above it, to the next)
#   tools/drive.mjs                   its PLAN entry; before EN-15, the drive's "enterprise complete" section too
#   tools/aaa-states.json             its contrast states
# Shared code goes live with the first ticket that needs it, so before then the version already live (from LIVE, a git ref) is kept:
#   K < 13: js/tickets/engine.js (the secure client's connect and disconnect on the Ticket Desk: EN-13)
#   K < 15: js/net/swcli.js (show ip interface <name> on a switch: EN-15); js/desk/levels.js, tests/levels.test.js and js/build/app.js
#           as they were before Level 5 complete (PRE, a git ref): planned 25, "more tickets on the way", no last-level done box
# The plants file stays whole: it skips a plant whose ticket isn't on the desk, and picks Level 5's wording plants by how many are built.
import json, os, re, shutil, subprocess, sys
K, SRC, DEST = int(sys.argv[1]), sys.argv[2], sys.argv[3]
LIVE = os.environ.get("LIVE", "origin/save/level5-en10")   # the work orders' code, live by the time the tickets go
PRE = os.environ.get("PRE", "7c88cfc")                       # save/level5-tickets just before Level 5 complete
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
assert 1 <= K <= 15 and not os.path.exists(DEST), DEST + " exists"
shutil.copytree(SRC, DEST, symlinks=True, ignore=shutil.ignore_patterns(".git", "node_modules"))
def rd(f): return open(os.path.join(DEST, f)).read()
def wr(f, s): open(os.path.join(DEST, f), "w").write(s)
def frm(ref, f): wr(f, subprocess.run(["git", "show", ref + ":" + f], cwd=ROOT, capture_output=True, text=True, check=True).stdout)

# the tickets
s = rd("js/tickets/enterprise.js")
m = re.search(r"export const ENTERPRISE_TICKETS = \[([^\]]*)\];", s)
ids = [x.strip() for x in m.group(1).split(",")]
assert ids == ["EN%02d" % k for k in range(1, 16)], ids
keep = ids[:K]
if K < 15:
    a = s.index("/* " + "-" * 64 + " EN-%02d */" % (K + 1)); b = s.index("export const ENTERPRISE_TICKETS")
    cut = s[a:b]; s = s[:a] + s[b:]
s = s.replace(m.group(0), "export const ENTERPRISE_TICKETS = [" + ", ".join(keep) + "];")
if K < 15:   # nothing kept may use a name the cut sections define
    names = set(re.findall(r"^(?:const|function) (\w+)", cut, re.M))
    used = sorted(n for n in names if re.search(r"\b" + n + r"\b", s))
    assert not used, "kept code uses cut names: " + ", ".join(used)
wr("js/tickets/enterprise.js", s)

# their tests
t = rd("tests/enterprise-tickets.test.js")
if K < 15:
    a = t.index("const EN%02d = ENTERPRISE_TICKETS.find" % (K + 1))
    sep = t.rfind("\n", 0, a - 1) + 1
    if t[sep:a].startswith("/* ---"): a = sep   # the separator line above it goes too
    t = t[:a].rstrip("\n") + "\n"
wr("tests/enterprise-tickets.test.js", t)

# the drive: the PLAN entries, and the enterprise complete section before EN-15
d = rd("tools/drive.mjs")
for k in range(K + 1, 16):
    a = d.find('  "EN-%02d": ' % k)
    if a < 0: continue
    nxt = d.find('  "EN-%02d": ' % (k + 1), a); b = nxt if nxt >= 0 else d.index("\n});\n", a) + 1
    if nxt < 0: d = d[:a].rstrip().rstrip(",") + "\n" + d[b:]   # the last kept entry ends the object
    else: d = d[:a] + d[b:]
    for c in re.findall(r"^  /\* EN-%02d: [^\n]*\n" % k, d, re.M): d = d.replace(c, "", 1)   # the comment line over its entry
if K < 15:
    a = d.index("/* the enterprise complete (5 December 2026:"); b = d.index("/* the small office complete (18 October 2026:")
    d = d[:a] + d[b:]
assert not re.search(r'^  "EN-(\d\d)": ', d, re.M) or max(int(x) for x in re.findall(r'^  "EN-(\d\d)": ', d, re.M)) == K
wr("tools/drive.mjs", d)

# the contrast states
st = json.loads(rd("tools/aaa-states.json"))
st = [x for x in st if not (str(x.get("ticket", "")).startswith("EN-") and int(x["ticket"][3:]) > K)]
wr("tools/aaa-states.json", json.dumps(st, indent=1, ensure_ascii=False) + "\n")

# shared code before the ticket that needs it
if K < 13: frm(LIVE, "js/tickets/engine.js")
if K < 15:
    frm(LIVE, "js/net/swcli.js")
    for f in ("js/desk/levels.js", "tests/levels.test.js", "js/build/app.js"): frm(PRE, f)
print("staged EN-01..EN-%02d in %s" % (K, DEST))
