/* The level certificate and the instructor's code tool (the hands-on proof pilot, step 4), driven through the real pages: Level 1 finished in
   this browser; its certificate before a code (not issued, Completed, no LinkedIn); a level not finished; a code for another level refused;
   a code issued from the Instructor dialog (its verify line holding the fingerprint, never the name); with the hub's list answering, the code
   and name found (Instructor verified, signed, LinkedIn's form with every value), a name mistyped not found; the print view; the hands-on
   proof page listing the certificate. Run: node tools/cert.mjs (CHROME) */
import { createRequire } from "module";
import http from "http"; import fs from "fs"; import path from "path";
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); fs.readFile(f.endsWith("/") ? f + "index.html" : f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(d); }); }).listen(0);
const base = "http://127.0.0.1:" + srv.address().port + "/";
let steps = 0; const bad = [], errs = []; const check = (ok, what) => { steps++; if (!ok) bad.push(what); };
const B = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--headless=new", "--no-sandbox"] });
const ctx = await B.newContext({ viewport: { width: 1200, height: 1000 } });
const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
await p.goto(base + "certificate.html");
const lv = await p.evaluate(async () => { const m = await import("./js/desk/levels.js"); return m.LEVELS.map((L) => ({ n: L.n, tickets: L.tickets, jobs: L.jobs })); });
const L1 = lv[0], solved = {}, done = {}, onT = {}, onJ = {};
L1.tickets.forEach((id, i) => { solved[id] = 1; onT[id] = "2026-12-0" + (1 + (i % 4)); }); L1.jobs.forEach((id) => { done[id] = 1; onJ[id] = "2026-12-05"; });
await p.evaluate(([a, b]) => { localStorage.setItem("e4-network-v1", JSON.stringify(a)); localStorage.setItem("e4-build-v1", JSON.stringify(b)); }, [{ t: {}, solved: solved, on: onT }, { j: {}, done: done, on: onJ }]);
const open = async (hash) => { await p.goto(base + "certificate.html" + hash); await p.waitForFunction(() => window.__e4c && !/Opening/.test(document.getElementById("status").textContent)); await p.waitForTimeout(120); };
await open("#L=1");
let ct = await p.$eval("#cert", (n) => n.hidden ? "" : n.innerText);
check(/Certificate of hands-on lab training/.test(ct) && /Level 1: Home of the E4 Mafia Network, a simulated network lab: 10 work orders and 15 troubleshooting tickets/.test(ct), "Level 1 finished: its certificate");
check(/finished 5 December 2026/.test(ct), "dated the day its last piece was finished");
check(/Not issued yet/.test(ct) && /Completed \(guided practice\)/.test(ct) && !/Instructor verified/.test(ct), "before a code: not issued, and Completed, never more");
check(await p.$eval("#li", (n) => n.hidden), "no LinkedIn without a code");
await open("#L=2");
check(/Level 2 isn't finished in this browser yet/.test(await p.$eval("#status", (n) => n.textContent)) && await p.$eval("#cert", (n) => n.hidden), "a level not finished: no certificate");
await open("#L=1");
await p.fill("#techName", "Sample Student"); await p.fill("#certCode", "CWP-E4-L2-ABCD-EFGH"); await p.waitForTimeout(200);
check(/That code is for Level 2, not Level 1/.test(await p.$eval("#codeMsg", (n) => n.textContent)) && /Not issued yet/.test(await p.$eval("#cert", (n) => n.innerText)) && await p.$eval("#li", (n) => n.hidden), "a code for another level refused");
await p.fill("#certCode", "HELLO-123"); await p.waitForTimeout(150);
check(/isn't a certificate code/.test(await p.$eval("#codeMsg", (n) => n.textContent)), "something that isn't a code refused");
/* the instructor issues a code */
if (!process.env.E4_PIN) { console.log("Set E4_PIN to the instructor PIN: the code tool is reached through it."); process.exit(2); }
await p.goto(base + "index.html"); await p.waitForFunction(() => window.__e4);
await p.click("#mInst"); await p.waitForSelector("#instpin");
check(!(await p.$("#icName")), "the code tool is behind the PIN");
await p.fill("#instpin", "0000"); await p.click('#inst button:text-is("Unlock")'); await p.waitForTimeout(150);
check(!(await p.$("#icName")), "a wrong PIN doesn't open the code tool");
await p.fill("#instpin", process.env.E4_PIN); await p.click('#inst button:text-is("Unlock")'); await p.waitForSelector("#icName");
const issueOne = async (name, tier) => {
  await p.fill("#icName", name); await p.selectOption("#icLevel", "1"); await p.selectOption("#icTier", tier); await p.fill("#icDate", "2026-12-07");
  await p.evaluate(() => { const o = document.getElementById("icOut"); if (o) o.textContent = ""; });
  await p.click('#inst button:text-is("Issue the code")'); await p.waitForSelector("#icCode");
  return { code: await p.$eval("#icCode", (n) => n.textContent), line: await p.$eval("#icLine", (n) => n.textContent) };
};
await p.fill("#icName", "  "); await p.click('#inst button:text-is("Issue the code")'); await p.waitForTimeout(150);
check(/Type the student's name/.test(await p.$eval("#icOut", (n) => n.textContent)) && !(await p.$("#icCode")), "no code without a name");
const { code, line } = await issueOne("Sample Student", "V");
const entry = JSON.parse(line);
const second = await issueOne("Second Student", "C"), entry2 = JSON.parse(second.line);
check(second.code !== code && entry2.f !== entry.f, "every code issued is new");
check(await p.evaluate(() => !/Second Student|second student/.test(JSON.stringify(localStorage) + JSON.stringify(sessionStorage))), "nothing the instructor typed is kept in this browser");
await p.goto(base + "build.html"); await p.waitForFunction(() => window.__e4b || document.getElementById("mInst"));
await p.click("#mInst"); await p.waitForTimeout(300);
check(!!(await p.$("#icName")), "the code tool is in Build's instructor window too");
check(/^CWP-E4-L1-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code), "the code issued: " + code);
check(entry.level === 1 && entry.tier === "V" && entry.date === "2026-12-07" && /^[0-9a-f]{64}$/.test(entry.f), "the verify line: level, tier, date and a fingerprint " + line);
check(!/sample|student/i.test(line), "the verify line never holds the name");
check(await p.evaluate(async ([c, f]) => (await import("./js/proof/cert.js")).fingerprint(c, "sample student").then((x) => x === f), [code, entry.f]), "its fingerprint is the code with the name");
/* the student's certificate, the hub's list answering */
await p.route("**/Cyber-Warrior-Command-Center-2.0/verify-list.json", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([entry2, entry]) }));
await open("#L=1");
await p.fill("#techName", "Sample Student"); await p.fill("#certCode", code.toLowerCase().replace(/-/g, " ")); await p.waitForTimeout(400);
ct = await p.$eval("#cert", (n) => n.innerText);
check(/Instructor verified \(no-hints capstone\)/.test(ct) && /Signed on 7 December 2026/.test(ct) && ct.indexOf(code) >= 0, "on the list: Instructor verified, signed, the code as issued");
check(/genuine/.test(await p.$eval("#codeMsg", (n) => n.textContent)), "the page says the list has it");
check(!(await p.$eval("#li", (n) => n.hidden)), "LinkedIn offered with a good code");
const li = new URL(await p.$eval("#liBtn", (a) => a.href));
check(li.origin + li.pathname === "https://www.linkedin.com/profile/add" && li.searchParams.get("startTask") === "CERTIFICATION_NAME" && li.searchParams.get("certId") === code && li.searchParams.get("certUrl") === "https://rafikiscyent888.github.io/Cyber-Warrior-Command-Center-2.0/verify.html#code=" + code && li.searchParams.get("issueYear") === "2026" && li.searchParams.get("issueMonth") === "12", "LinkedIn's form, as LinkedIn documents the link: " + li.search.slice(0, 120));
const vals = await p.$eval("#liVals", (n) => n.innerText);
check(/The E4 Mafia Network, Level 1: Home \(simulated lab\)/.test(vals) && /Cyber Warrior Program/.test(vals) && /December 2026/.test(vals) && vals.indexOf(code) >= 0 && vals.indexOf("verify.html#code=" + code) >= 0, "every value to type into LinkedIn, beside the button");
await p.fill("#techName", "Sample Studnet"); await p.waitForTimeout(400);
check(/aren't on the verify list/.test(await p.$eval("#codeMsg", (n) => n.textContent)) && !/Instructor verified/.test(await p.$eval("#cert", (n) => n.innerText)), "a name mistyped: not on the list, and never Instructor verified");
await p.fill("#techName", "Second Student"); await p.fill("#certCode", second.code); await p.waitForTimeout(400);
ct = await p.$eval("#cert", (n) => n.innerText);
check(/Completed \(guided practice\)/.test(ct) && !/Instructor verified/.test(ct) && /Signed on 7 December 2026/.test(ct), "on the list at Completed: signed, and Completed, never more");
await p.fill("#techName", "Sample Student"); await p.fill("#certCode", code); await p.waitForTimeout(400);
await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; }); await p.click("#printBtn");
check(await p.evaluate(() => window.__printed) === 1, "Print or save as PDF opens the print window");
await p.emulateMedia({ media: "print" });
const pv = await p.evaluate(() => ({ tools: getComputedStyle(document.querySelector(".rtop")).display, li: getComputedStyle(document.getElementById("li")).display, cert: getComputedStyle(document.getElementById("cert")).display }));
check(pv.tools === "none" && pv.li === "none" && pv.cert !== "none", "printed: the certificate alone " + JSON.stringify(pv));
await p.emulateMedia({ media: "screen" });
await p.goto(base + "portfolio.html"); await p.waitForFunction(() => window.__e4p);
check((await p.$$eval("#certs a", (as) => as.map((a) => a.getAttribute("href")))).join() === "certificate.html#L=1", "your hands-on proof lists the Level 1 certificate, and no other");
await B.close(); srv.close();
check(errs.length === 0, "page errors: " + errs.join(" | "));
console.log(steps + " checks, " + bad.length + " failed");
if (bad.length) { console.log(bad.join("\n")); process.exit(1); }
console.log("PASS: " + steps + " checks");
