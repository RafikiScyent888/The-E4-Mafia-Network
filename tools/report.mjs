/* The technician's report page (the hands-on proof pilot, 7 December 2026), driven through the real pages: CP-01 solved on the Ticket Desk
   (campus 11) and SO-J1 finished in Build (office 5005), each followed by its report link; what the report shows; the student's name and
   parts kept across a reload; the print view (the paper alone, their words in place of the boxes); no password from the records or the
   network anywhere on the page; a report asked for before its ticket is solved says so. Run: node tools/report.mjs (CHROME, E4_PIN not needed) */
import { createRequire } from "module";
import http from "http"; import fs from "fs"; import path from "path";
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png" };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); fs.readFile(f.endsWith("/") ? f + "index.html" : f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(d); }); }).listen(0);
const base = "http://127.0.0.1:" + srv.address().port + "/";
let steps = 0; const bad = [], errs = [];
const check = (ok, what) => { steps++; if (!ok) bad.push(what); };
const B = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--headless=new", "--no-sandbox"] });
const ctx = await B.newContext({ viewport: { width: 1200, height: 1000 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem("e4-instructor", "1"); if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify({ current: "CP-01", t: { "CP-01": { seed: 11 } }, solved: {} })); sessionStorage.setItem("seeded", "1"); } } catch (e) { } });
const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
const secrets = (v) => p.evaluate((v) => { const out = []; const walk = (o, k, hot) => { if (o == null) return; if (typeof o === "string") { if ((hot || /secret|pw|pass|key|console|communit/i.test(k || "")) && o.length >= 4 && /[A-Za-z]/.test(o)) out.push(o); return; } if (typeof o === "object") for (const kk of Object.keys(o)) walk(o[kk], kk, hot || /secret|passw|^pw$|pw$|communit|^keys?$/i.test(kk)); }; walk(v, "", false); return out; }, v);
const noSecret = async (what, list) => { const t = await p.evaluate(() => document.documentElement.innerText + " " + [...document.querySelectorAll("textarea,input")].map((i) => i.value).join(" ")); const hit = list.filter((s) => t.indexOf(s) >= 0); check(hit.length === 0, what + ": a password from the records or the network on the page (" + hit.map((h) => h.length + " characters").join(", ") + ")"); };
/* not solved yet: the page says so and links back */
await p.goto(base + "report.html#t=CP-01"); await p.waitForFunction(() => /isn't solved|ready|couldn't/.test(document.getElementById("status").textContent), null, { timeout: 30000 });
check(/Ticket CP-01 isn't solved in this browser yet/.test(await p.$eval("#status", (n) => n.textContent)) && await p.$eval("#paper", (n) => n.hidden), "before it's solved: the report says so, and shows no paper");
/* CP-01 solved through the Ticket Desk */
await p.goto(base + "index.html"); await p.waitForFunction(() => window.__e4 && window.__e4.T && window.__e4.current === "CP-01");
const plan = await p.evaluate(() => { const c = window.__e4, T = c.T, v = T.v, P = v.plan, o = T.def.other(v), ip = P.sw[v.sw].ip;
  const f = (line) => ({ t: "cmd", dev: o, line }), d = (line) => ({ t: "cmd", dev: v.dev, line });
  [d("ipconfig"), f("ssh " + P.user + "@" + ip), f(P.userPw), f("enable"), f(P.secret), f("show interfaces status"), f("show port-security interface gi0/" + v.port), f("configure terminal"), f("interface gi0/" + v.port), f("shutdown"), f("no shutdown"), f("end"), f("exit"), d("ping 8.8.8.8")].forEach((a) => c.act(a));
  c.guess("right"); return { solved: c.T.solved, plan: P, seed: c.T.seed }; });
check(plan.solved && plan.seed === 11, "CP-01 solved on campus 11 through the desk");
const tsec = await secrets(plan.plan);
check(tsec.length >= 3, "the records' passwords found to look for: " + tsec.length);
const href = await p.$eval('.solved a[href^="report.html"]', (a) => a.getAttribute("href")).catch(() => null);
check(href === "report.html#t=CP-01", "the solved box links to its report: " + href);
if (href) await p.click('.solved a[href^="report.html"]'); else await p.goto(base + "report.html#t=CP-01");
await p.waitForSelector("#paper:not([hidden])", { timeout: 60000 }).catch(() => {});
const rows = await p.$$eval("#paper tbody tr", (r) => r.map((x) => x.innerText));
check(rows.length === 14, "every command in order: 14 rows, drew " + rows.length);
check(rows.filter((r) => /A password, typed and never recorded/.test(r)).length === 2, "the two passwords typed over SSH marked, never shown");
check(/RIT-ACC-3F, over SSH from/.test(rows[5] || "") || /, over SSH from /.test(rows[5] || ""), "where each was typed: the switch, over SSH: " + (rows[5] || ""));
const ptxt = await p.$eval("#paper", (n) => n.innerText);
check(/Fixed and proven/.test(ptxt) && /Simulated lab/.test(ptxt) && /Level 4: Campus/.test(ptxt) && /ping 8\.8\.8\.8/.test(ptxt), "the result, the stamp, the level, the check that proved it");
check(/Date\s*\n?\s*\d{1,2} [A-Z][a-z]+ 20\d\d/.test(ptxt), "dated the day it was solved");
await noSecret("CP-01's report", tsec);
/* the student's name and parts, kept across a reload; the print view */
await p.fill("#techName", "Sample Student"); await p.fill("#own-cause", "One device only on that port: the laptop made it shut.");
await p.reload(); await p.waitForSelector("#paper:not([hidden])", { timeout: 60000 }).catch(() => {});
check(await p.$eval("#techName", (i) => i.value) === "Sample Student" && /Sample Student/.test(await p.$eval("#techOut", (n) => n.textContent)), "the name kept across a reload, on the paper");
check(await p.$eval("#own-cause", (i) => i.value) === "One device only on that port: the laptop made it shut.", "the root cause kept across a reload");
await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; }); await p.click("#printBtn");
check(await p.evaluate(() => window.__printed) === 1, "Print or save as PDF opens the print window");
await p.emulateMedia({ media: "print" });
const pv = await p.evaluate(() => ({ bar: getComputedStyle(document.querySelector(".rbar")).display, tools: getComputedStyle(document.querySelector(".rtop")).display, ta: getComputedStyle(document.getElementById("own-cause")).display, own: [...document.querySelectorAll(".own .print-only")].map((n) => getComputedStyle(n).display + ":" + n.textContent) }));
check(pv.bar === "none" && pv.tools === "none" && pv.ta === "none", "printed: the paper alone, no bars, no boxes " + JSON.stringify(pv));
check(pv.own.some((x) => /^block:One device only on that port/.test(x)), "printed: the student's own words in place of the box " + JSON.stringify(pv.own));
await p.emulateMedia({ media: "screen" });
/* SO-J1 finished in Build: the work order's report */
await p.goto(base + "build.html"); await p.waitForFunction(() => window.__e4b);
const job = await p.evaluate(() => { const c = window.__e4b; c.openJob("SO-J1", true, 5005); const J = c.T; J.def.solve(J.v, J.sim).forEach((a) => c.act(a)); document.getElementById("doCheck").click(); return { done: J.done, plan: J.v.plan }; });
check(job.done, "SO-J1 finished in Build");
const jsec = await secrets(job.plan);
const jh = await p.$eval('.solved a[href^="report.html"]', (a) => a.getAttribute("href")).catch(() => null);
check(jh === "report.html#j=SO-J1", "the job done box links to its report: " + jh);
await p.goto(base + "report.html#j=SO-J1"); await p.waitForSelector("#paper:not([hidden])", { timeout: 60000 }).catch(() => {});
const jt = await p.$eval("#paper", (n) => n.innerText);
check(/Every line of the work order met/.test(jt) && /enable secret \*{8}/.test(jt) && /password \*{8}/.test(jt), "SO-J1: every line met; the passwords set in configuration lines hidden, the lines kept");
check(/Laid a cable from its USB-C to the managed switch's CONSOLE/.test(jt), "SO-J1: the console cable laid, said by its ends");
await noSecret("SO-J1's report", jsec);
await B.close(); srv.close();
check(errs.length === 0, "page errors: " + errs.join(" | "));
console.log(steps + " checks, " + bad.length + " failed");
if (bad.length) { console.log(bad.join("\n")); process.exit(1); }
console.log("PASS: " + steps + " checks");
