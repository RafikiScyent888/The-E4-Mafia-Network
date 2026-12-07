# Plants for tools/cert.mjs (the level certificate, its code and the instructor's code tool): each defect, put into the code, must make the
# check fail. Run it in a throwaway copy, with E4_PIN and CHROME set.
import subprocess, shutil, sys, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
PLANTS = [
 ("Instructor verified from the code alone, not the list", "js/proof/certpage.js", 'const tier = entry && entry.level === L.n && entry.tier === "V" ? "V" : "C";', 'const tier = good ? "V" : "C";'),
 ("the list's tier ignored: any entry verified", "js/proof/certpage.js", 'const tier = entry && entry.level === L.n && entry.tier === "V" ? "V" : "C";', 'const tier = entry ? "V" : "C";'),
 ("a code for another level accepted", "js/proof/certpage.js", 'p = parseCode(code), good = !!p && p.level === L.n;', 'p = parseCode(code), good = !!p;'),
 ("a certificate for a level not finished", "js/proof/certpage.js", '  if (!finished(L, progress())) {', '  if (false) {'),
 ("LinkedIn offered without a code", "js/proof/certpage.js", '  $("li").hidden = !(good && normName(name));', '  $("li").hidden = false;'),
 ("the name in the verify line", "js/proof/cert.js", 'entry: { f: await fingerprint(code, o.name), lab: "E4",', 'entry: { f: await fingerprint(code, o.name), name: o.name, lab: "E4",'),
 ("the fingerprint without the name", "js/proof/cert.js", 'return "cwp-verify-v1|" + normCode(code) + "|" + normName(name);', 'return "cwp-verify-v1|" + normCode(code) + "|"; void name;'),
 ("the same code every time", "js/desk/instructor.js", 'const a = new Uint8Array(n); crypto.getRandomValues(a); return a;', 'const a = new Uint8Array(n); return a;'),
 ("the code tool outside the PIN", "js/desk/instructor.js", '  function draw() { body.innerHTML = ""; if (unlocked()) tools(); else lock(); }', '  function draw() { body.innerHTML = ""; if (unlocked()) tools(); else { lock(); certificates(); } }'),
 ("a code issued with no name", "js/proof/cert.js", '  if (!normName(o.name)) throw new Error("name");', ''),
 ("the code tool left out of Build", "js/desk/instructor.js", 'api.render(body, function () { draw(); }, function () { d.close(); }); certificates(); levels();', 'api.render(body, function () { draw(); }, function () { d.close(); }); levels();'),
 ("dated the first piece's day", "js/proof/cert.js", 'return days.every(function (d) { return /^\\d{4}-\\d{2}-\\d{2}$/.test(d || ""); }) ? days.sort().pop() : null;', 'return days.every(function (d) { return /^\\d{4}-\\d{2}-\\d{2}$/.test(d || ""); }) ? days.sort()[0] : null;'),
 ("LinkedIn's link without the credential ID", "js/proof/cert.js", ', certUrl: verifyLink(c.code), certId: prettyCode(c.code) });', ', certUrl: verifyLink(c.code) });'),
 ("LinkedIn's credential link without the code", "js/proof/cert.js", 'return VERIFY_URL + "#code=" + prettyCode(code);', 'return VERIFY_URL; void code;'),
 ("the print view keeping LinkedIn", "css/report.css", ' #li { display: none !important; } }', ' }'),
 ("every level's certificate listed, finished or not", "js/proof/portfolio.js", 'LEVELS.forEach(function (L) { if (finished(L, P)) Cs.appendChild(', 'LEVELS.forEach(function (L) { if (L) Cs.appendChild('),
 ("the instructor's name kept in the browser", "js/desk/instructor.js", '      e.preventDefault(); out.textContent = "";', '      e.preventDefault(); out.textContent = ""; try { localStorage.setItem("e4-last-issued", nm.value); } catch (x) {}'),
]
only = sys.argv[1:]; bad = 0
for name, f, a, b in PLANTS:
    if only and not any(o in name for o in only): continue
    src = open(f).read(); assert src.count(a) == 1, (name, src.count(a))
    bak = f + ".plant-bak"; shutil.copy(f, bak); open(f, "w").write(src.replace(a, b))
    try:
        r = subprocess.run(["node", "tools/cert.mjs"], capture_output=True, text=True, timeout=900)
        lines = r.stdout.strip().splitlines(); first = next((l for l in lines[1:] if l.strip()), "")
        print(("CAUGHT" if r.returncode else "MISSED") + " · " + name + ("" if not r.returncode else " · " + first[:140]), flush=True)
        if not r.returncode: bad = 1
    finally: shutil.move(bak, f)
sys.exit(bad)
