# l5claude.py LIVE_CLAUDE BRANCH_CLAUDE OUT LABEL RESULTS
# The live CLAUDE.md for a Level 5 go-live: main's own (as it stands, with every earlier note), with the branch's Level 5 notes in place of
# any older copy of them (before "## Objectives"), the status line saying what went live today and what's next.
import sys, re, datetime
live_p, br_p, out_p, label, res = sys.argv[1:6]
live, br = open(live_p).read(), open(br_p).read()
t = datetime.date.today(); day = "%d %s %d" % (t.day, t.strftime("%B"), t.year)

def split(text):   # [(heading or None, block)], a block running from one "## " heading to the next
    parts, cur, head = [], [], None
    for ln in text.splitlines(keepends=True):
        if ln.startswith("## "):
            parts.append((head, "".join(cur))); cur, head = [], ln.rstrip("\n")
        cur.append(ln)
    parts.append((head, "".join(cur)))
    return parts

L5 = lambda h: h is not None and h.startswith("## Level 5, the enterprise")
tk = re.match(r"EN-(\d\d)$", label)   # a ticket: its section of notes goes in with the last one (Level 5 complete)
mine = [b for h, b in split(br) if L5(h) and not (tk and int(tk.group(1)) < 15 and h.startswith("## Level 5, the enterprise's tickets"))]
mine.sort(key=lambda b: 0 if b.startswith("## Level 5, the enterprise: the plan") else 1)   # the plan first, then the rest
assert mine, "the branch has no Level 5 notes"
kept = [(h, b) for h, b in split(live) if not L5(h)]
outp, put = [], False
for h, b in kept:
    if h == "## Objectives" and not put:
        outp += [m if m.endswith("\n\n") else m.rstrip("\n") + "\n\n" for m in mine]; put = True
    outp.append(b)
assert put, "no ## Objectives in the live CLAUDE.md"
s = "".join(outp)

m = re.match(r"EN-J(\d+)$", label) or tk; assert m, label
n = int(m.group(1))
pre = "- **Level 5's tickets go live one at a time, smallest first (the owner's order):**" if tk else "- **Level 5 (Enterprise) goes live a work order at a time, smallest first:**"
entry = "%s live %s (%s)" % (label, day, res)
if pre in s:
    i = s.index(pre); j = s.index("\n", i)
    line = s[i:j].rstrip(".")
    assert label + " live" not in line, "already recorded"
    s = s[:i] + line + "; " + entry + "." + s[j:]
else:
    i = s.index("- **Next, in the owner's order:**")
    s = s[:i] + pre + " " + entry + ".\n" + s[i:]
if tk: nxt = ("EN-%02d, then the rest of Level 5's tickets." % (n + 1)) if n < 15 else "proof of hands-on skill in the labs (the owner's doc \"Hands-on proof from the labs: plan\"): E4 is complete."
else: nxt = ("EN-J%d, then the rest of Level 5's work orders, then its 15 tickets." % (n + 1)) if n < 10 else "Level 5's 15 tickets, one at a time."
if tk and n == 15:
    s = s.replace(pre, "- **Level 5 is complete: all 10 work orders and 15 tickets, so it no longer carries `planned`; E4's five levels are all live.**\n" + pre, 1)
lab = "- **Next, in the owner's order:** "
i = s.index(lab) + len(lab); j = min(k for k in (s.find(". ", i), s.find(".\n", i)) if k >= 0) + 1   # its first sentence; the owner's words after it stay
s = s[:i] + nxt + s[j:]
open(out_p, "w").write(s)
print("written: " + entry)
