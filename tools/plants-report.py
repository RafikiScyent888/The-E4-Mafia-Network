# Plants for tools/report.mjs (the technician's report page): each defect, put into the page or the report's data, must make the check fail.
# Run it in a throwaway copy.
import subprocess, shutil, sys, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
PLANTS = [
 ("a password typed at a prompt shown", "js/proof/log.js", '      if (a.secret) out.push(', '      if (false) out.push('),
 ("a secret inside a configuration line shown", "js/proof/log.js", '  if (!hide.size) return { line: String(line), hid: false };', '  return { line: String(line), hid: false };'),
 ("the student's words never kept", "js/proof/page.js", 'const keep = function (m) { try { localStorage.setItem(MINE, JSON.stringify(m)); }', 'const keep = function (m) { try { void m; }'),
 ("the print view showing the boxes", "css/report.css", '  .rbar, .rtop, .rstatus, footer, .paper .own textarea, .paper .own label { display: none !important; }', '  .rbar, .rtop, .rstatus, footer { display: none !important; }'),
 ("no report link in the solved box", "js/desk/board.js", 'el("a", { class: "btn", href: "report.html#t=" + encodeURIComponent(def.id) }, "Write your technician\'s report")', 'el("span", null, "")'),
 ("the actions said in words left out", "js/proof/log.js", '      if (a.secret) out.push({ where: where, line: null, said: "A password, typed and never recorded" });', '      if (a.secret) continue;'),
 ("a report before the ticket is solved", "js/proof/page.js", '    if (!saved || !saved.solved) return fail(', '    if (!saved) return fail('),
 ("every work order on a level claimed, finished or not", "js/proof/resume.js", 'const jobs = L.jobs.filter(function (id) { return P.j && P.j[id] && WORK[id]; })', 'const jobs = L.jobs.filter(function (id) { return (L.tickets.some(function (t) { return P.t && P.t[t]; }) || (P.j && P.j[id])) && WORK[id]; })'),
 ("the lines not saying simulated lab", "js/proof/resume.js", 'heading: "The E4 Mafia Network (simulated lab), Level "', 'heading: "The E4 Mafia Network, Level "'),
 ("the Network+ items left off the lines", "js/proof/portfolio.js", 'ul.appendChild(el("li", null, el("span", null, b.text + "."), obj));', 'ul.appendChild(el("li", null, el("span", null, b.text + "."))); void obj;'),
 ("the interview card ignoring the student's words", "js/proof/page.js", 'const m = mine(), C = interviewCard(R, m.r[key] || {});', 'const m = mine(), C = interviewCard(R, {}); void m;'),
 ("the work orders' reports left off the list", "js/proof/portfolio.js", 'L.jobs.filter(function (id) { return P.j[id]; }).forEach(', 'L.jobs.filter(function () { return false; }).forEach('),
 ("the day never stamped", "js/desk/store.js", 'if (!s.on[id]) {', 'if (false) {'),
]
only = sys.argv[1:]; bad = 0
for name, f, a, b in PLANTS:
    if only and not any(o in name for o in only): continue
    src = open(f).read(); assert src.count(a) == 1, (name, src.count(a))
    bak = f + ".plant-bak"; shutil.copy(f, bak); open(f, "w").write(src.replace(a, b))
    try:
        r = subprocess.run(["node", "tools/report.mjs"], capture_output=True, text=True, timeout=900)
        lines = r.stdout.strip().splitlines(); first = next((l for l in lines[1:] if l.strip()), "")
        print(("CAUGHT" if r.returncode else "MISSED") + " · " + name + ("" if not r.returncode else " · " + first[:140]))
        if not r.returncode: bad = 1
    finally: shutil.move(bak, f)
sys.exit(bad)
