/* Drives every built ticket end to end through the page, as a student would:
   commands typed into the terminal, devices opened from the buttons, the map
   and the floor plan, the board clicked through every rung of help, the fix
   made on the device's own page or Physical tab, the proof typed, then the
   page reloaded to check the progress was kept. Also the three views and
   their left columns, and that a wrong fix does not solve anything.
   Run: node tools/drive.mjs   (needs Playwright's Chromium; see CLAUDE.md)
   Optional plant: node tools/drive.mjs "<js run in the page after load>" */
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import url from "node:url";
const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), "..");
/* the instructor PIN: never written in this public repo (the owner, 17 November 2026: "remove the pin for now"). It's in the owner's
   private notes; run the drive with E4_PIN set to it. Without it the drive stops here, rather than pass the instructor checks unrun */
const PIN = process.env.E4_PIN || "";
if (!/^\d{4,}$/.test(PIN)) { console.log("FAIL\nset E4_PIN to the instructor PIN (in the owner's private notes) to run the drive"); process.exit(1); }
const { HOME_TICKETS } = await import("../js/tickets/home.js"); const { OFFICE_TICKETS } = await import("../js/tickets/office.js"); const { BUSINESS_TICKETS } = await import("../js/tickets/business.js"); const { CAMPUS_TICKETS } = await import("../js/tickets/campus.js"); const EN = await import("../js/tickets/engine.js");
const { BUSINESS_JOBS } = await import("../js/build/business.js");
const { OFFICE_JOBS } = await import("../js/build/office.js");
const { rng: rngOf, hash: hash0 } = await import("../js/net/util.js");
const { JOBS } = await import("../js/build/jobs.js");
const { CAMPUS_JOBS } = await import("../js/build/campus.js"); const { ENTERPRISE_TICKETS } = await import("../js/tickets/enterprise.js");   /* Level 5's tickets open for a student who has finished the campus */
/* three houses each, plus more until every variant of the fault (which end, which kind) has been driven through the page */
function seedsFor(id) {
  const def = HOME_TICKETS.concat(OFFICE_TICKETS, BUSINESS_TICKETS, CAMPUS_TICKETS, ENTERPRISE_TICKETS).find((d) => d.id === id); if (!def) return [11];   /* not built: the loop names it */
  if (def.level >= 4) {   /* a campus takes seconds to build: its variant is picked from the seed alone, so the seeds for the missing ones are found without building any */
    const pick = (s) => { const r = rngOf(hash0(def.id + ":" + s)); return r.pick(def.kinds); }, out = [11, 2025, 777777], have = new Set(out.map(pick));
    for (let s = 1; have.size < def.kinds.length && s < 2000; s++) if (!have.has(pick(s))) { have.add(pick(s)); out.push(s); }
    return out;
  }
  const key = (T) => JSON.stringify([T.v.kind, T.v.end, T.v.kink]), out = [11, 2025, 777777], seen = new Set(out.map((s) => key(EN.open(def, s))));
  for (let s = 1; s < (def.level === 3 ? 24 : def.level === 2 ? 40 : 400); s++) {   /* an office takes longer to build: every variant shows within the first forty; a business longer still, within twenty-four (SB-04's guests first come at 12) */ const k = key(EN.open(def, s)); if (!seen.has(k)) { seen.add(k); out.push(s); } }
  return out;
}
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg" };
const srv = http.createServer((q, r) => { const rel = decodeURIComponent(q.url.split("?")[0].split("#")[0]).slice(1) || "index.html"; fs.readFile(path.join(ROOT, rel), (e, b) => { r.writeHead(e ? 404 : 200, { "content-type": MIME[path.extname(rel)] || "application/octet-stream" }); r.end(e ? "" : b); }); }).listen(0);
const pw = await import(process.env.PLAYWRIGHT || "/opt/node22/lib/node_modules/playwright/index.mjs"); const { chromium } = pw.default || pw;
const B = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome", args: ["--headless=new", "--no-sandbox"] });
const base = "http://127.0.0.1:" + srv.address().port + "/";
const plant = process.argv[2] || "";
const bad = [], errs = []; let steps = 0;
const check = (ok, what) => { steps++; if (!ok) bad.push(what); };

async function page(ticket, seed, file) {
  const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
  /* a small-office ticket opens for a student who has finished Home: every home ticket solved, every home work order done; a
     small-business ticket for one who has finished the small office too */
  const lvl = /^EN-\d/.test(ticket) ? 5 : /^CP-\d/.test(ticket) ? 4 : /^SB-/.test(ticket) ? 3 : /^SO-/.test(ticket) ? 2 : 1;   /* a campus ticket for one who has finished the small business too; an enterprise ticket, the campus too */
  const homeT = lvl > 1 ? HOME_TICKETS.concat(lvl > 2 ? OFFICE_TICKETS : [], lvl > 3 ? BUSINESS_TICKETS : [], lvl > 4 ? CAMPUS_TICKETS : []).map((d) => d.id) : [], homeJ = lvl > 1 ? JOBS.filter((d) => !d.free).concat(lvl > 2 ? OFFICE_JOBS : [], lvl > 3 ? BUSINESS_JOBS : [], lvl > 4 ? CAMPUS_JOBS : []).map((d) => d.id) : [];
  await ctx.addInitScript(([t, s, hT, hJ]) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify({ current: t, t: { [t]: { seed: s } }, solved: Object.fromEntries(hT.map((id) => [id, 1])) })); if (hJ.length) localStorage.setItem("e4-build-v1", JSON.stringify({ j: {}, done: Object.fromEntries(hJ.map((id) => [id, 1])) })); sessionStorage.setItem("seeded", "1"); } }, [ticket, seed, homeT, homeJ]);
  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(ticket + ": " + e.message));
  await p.goto(base + (file || "index.html"), lvl === 5 ? { timeout: 120000 } : {}); await p.waitForTimeout(350);   /* an enterprise ticket builds the enterprise from its ten work orders first: about ten seconds */
  if (plant) await p.evaluate(plant);
  return { p, ctx };
}
const dev = async (p, id) => { await p.click('#devtabs [data-d="' + id + '"]'); await p.waitForTimeout(40); };
/* a Physical tab is left to settle before the next step: the first 3D frame (and the first shaded one) compiles its shaders, which
   under software graphics holds the page for about four seconds, and on a loaded machine longer than a click is given. An open
   Physical tab isn't clicked again, as a student wouldn't */
const settle3d = (p) => p.waitForFunction(() => { const f = document.querySelector("figure.m3d"); if (!f || f.querySelector(".m3d-still")) return true; if (!/^Drag/.test(f.querySelector(".m3d-note").textContent)) return false; return import("./js/desk/model3d.js").then((m) => !!(m.debug() && m.debug().settled)); }, null, { timeout: 60000, polling: 100 });
const tab = async (p, name) => {
  if (!(name === "Physical" && await p.$('.win-tabs button[aria-selected="true"]:text-is("Physical")'))) { await p.click('.win-tabs button:text-is("' + name + '")'); await p.waitForTimeout(40); }
  if (name === "Physical") await settle3d(p);
};
const type = async (p, line) => { await p.fill(".term .cmdin", line); await p.press(".term .cmdin", "Enter"); await p.waitForTimeout(40); };
const term = (p) => p.$eval(".term pre", (n) => n.textContent);
/* a drawing as painted on screen. The logical diagram ("net"): every port name on the diagram, clear of every device's tile
   and label and every other port name (measured from the painted boxes, so a diagram drawn while hidden, where nothing can be
   measured, shows). The floor plan ("plan"): every device's name and every room's name on the plan, clear of each other and
   of every tile. AAA can't see these: text painted over text still measures as dark on light */
const labelsClear = (p, which) => p.evaluate((which) => {
  const svg = document.getElementById(which), S = svg.getBoundingClientRect(), box = (el) => el.getBoundingClientRect();
  const ov = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
  const pl = [...svg.querySelectorAll(which === "net" ? "text.pl" : "text.ns, text.rl")], others = [...svg.querySelectorAll(which === "net" ? "text.nl, text.ns, rect.tile" : "rect.tile")], out = [];
  const off = (t) => { const b = box(t); if (b.left < S.left - 1 || b.right > S.right + 1 || b.top < S.top - 1 || b.bottom > S.bottom + 1) out.push('"' + t.textContent + '" off the diagram'); };
  pl.forEach((t, i) => {
    const b = box(t); off(t);
    others.forEach((o) => { if (ov(b, box(o))) out.push('"' + t.textContent + '" on ' + (o.tagName === "rect" ? "a tile" : '"' + o.textContent + '"')); });
    pl.slice(i + 1).forEach((o) => { if (ov(b, box(o))) out.push('"' + t.textContent + '" on "' + o.textContent + '"'); });
  });
  /* the diagram's device names and addresses too (19 October 2026): on the diagram, clear of every other device's name and tile */
  if (which === "net") {
    const names = [...svg.querySelectorAll("text.nl, text.ns")], tiles = [...svg.querySelectorAll("rect.tile")];
    names.forEach((t, i) => { off(t); tiles.forEach((o) => { if (o.parentNode !== t.parentNode && ov(box(t), box(o))) out.push('"' + t.textContent + '" on a tile'); }); names.slice(i + 1).forEach((o) => { if (o.parentNode !== t.parentNode && ov(box(t), box(o))) out.push('"' + t.textContent + '" on "' + o.textContent + '"'); }); });
    /* and the port dots (25 October 2026): a dot is drawn over whatever is under it, so it never sits on a port name or a device's
       name (with easier reading on, port 1's own dot sat on the bottom of its "1": AAA 4.98:1) */
    const txt = [...svg.querySelectorAll("text.pl, text.nl, text.ns")];
    const pds = [...svg.querySelectorAll(".pd")];
    pds.forEach((d, i) => { const b = box(d); txt.forEach((t) => { if (ov(b, box(t))) out.push('a port dot on "' + t.textContent + '"'); }); pds.slice(i + 1).forEach((e) => { if (ov(b, box(e))) out.push("two port dots on each other"); }); });   /* nor on another dot: two dots on each other can't be told apart (SB-J4's trunk and console, 25 October 2026) */
    /* nor a port's name or dot on another cable's line: it reads as that cable's (SB-J4: the trunk's "23" under the console line) */
    const lines = [...svg.querySelectorAll("line.lk")].map((n) => ({ c: n.dataset.cable, x1: +n.getAttribute("x1"), y1: +n.getAttribute("y1"), x2: +n.getAttribute("x2"), y2: +n.getAttribute("y2") }));
    const crosses = (b, s) => { const dx = s.x2 - s.x1, dy = s.y2 - s.y1, P4 = [-dx, dx, -dy, dy], Q4 = [s.x1 - b.x, b.x + b.width - s.x1, s.y1 - b.y, b.y + b.height - s.y1]; let t0 = 0, t1 = 1; for (let i = 0; i < 4; i++) { if (P4[i] === 0) { if (Q4[i] < 0) return false; continue; } const r = Q4[i] / P4[i]; if (P4[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } } return t0 < t1; };
    const shrink = (b) => ({ x: b.x + 1, y: b.y + 1, width: b.width - 2, height: b.height - 2 });
    svg.querySelectorAll("text.pl").forEach((t) => { const b = shrink(t.getBBox()); lines.forEach((s) => { if (s.c !== t.dataset.cable && crosses(b, s)) out.push('"' + t.textContent + '" on another cable\'s line'); }); });
    pds.forEach((d) => { const b = shrink(d.getBBox()); lines.forEach((s) => { if (s.c !== d.dataset.cable && crosses(b, s)) out.push("a port dot on another cable's line"); }); });
  }
  return { n: pl.length, out: out };
}, which);
/* both drawings again with easier reading on: its font is bigger, so names move (the drawings measure it as drawn), then off again */
const dysClear = async (p, what) => {
  await p.click("#dys"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
  await p.click("#vLog"); await p.waitForTimeout(60);
  const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, what + "'s logical diagram with easier reading on: every name and port dot clear" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
  await p.click("#vPhy"); await p.waitForTimeout(40);
  const fp = await labelsClear(p, "plan"); check(fp.n > 0 && !fp.out.length, what + "'s floor plan with easier reading on: every name clear" + (fp.out.length ? " (" + fp.out.join("; ") + ")" : ""));
  await p.click("#dys"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(100);
};
const T = (p, f) => p.evaluate(f);
/* the floor plan's runs and walls (8 November 2026, SB-J10): a run reads as joining whatever it passes under, so none may pass
   under a device it doesn't join (its tile or its name); and no name or tile may sit on a wall. Measured as painted, sampling
   along each run; a name or the cabinet's label is measured with its plate. Since 9 November 2026 (the owner: "Yes, fix all
   fourteen") nothing is skipped: the problems live before SB-J10 are fixed, and every business work order's plan is held to
   it (below, "every business work order's floor plan") */
const planRunsClear = (p) => p.evaluate(() => {
  const svg = document.getElementById("plan"), box = (el) => el.getBoundingClientRect(), out = [];
  const devOf = (n) => n.closest(".pdev") && n.closest(".pdev").dataset.d;
  const TB = [...svg.querySelectorAll(".pdev rect.tile")].map((o) => ({ d: devOf(o), b: box(o) })), NB = [...svg.querySelectorAll("text.ns, text.rl, text.cabl")].map((t) => { const pl = t.previousElementSibling && t.previousElementSibling.classList.contains("lpbg") ? t.previousElementSibling : t; return { t, d: devOf(t), b: box(pl) }; });   /* a name with its plate (4 units each side, 2 above and below): the plate is what covers a wall */
  const walls = []; svg.querySelectorAll("rect.room").forEach((r) => { const b = box(r); walls.push({ v: 1, at: b.left, a: b.top, z: b.bottom }, { v: 1, at: b.right, a: b.top, z: b.bottom }, { v: 0, at: b.top, a: b.left, z: b.right }, { v: 0, at: b.bottom, a: b.left, z: b.right }); });
  const onWall = (b, m) => walls.some((w) => (w.v ? b.left + m < w.at && b.right - m > w.at && b.top < w.z && b.bottom > w.a : b.top + m < w.at && b.bottom - m > w.at && b.left < w.z && b.right > w.a));
  NB.forEach(({ t, b }) => { if (onWall(b, 1)) out.push('"' + t.textContent + '" on a wall'); });
  TB.forEach(({ d, b }) => { if (onWall(b, 2)) out.push(d + "'s tile on a wall"); });
  const inside = (pt, b) => pt.x > b.left + 1 && pt.x < b.right - 1 && pt.y > b.top + 1 && pt.y < b.bottom - 1;
  let runs = 0;
  /* and since 9 November 2026: no run along a wall for more than 80 units away from its ends (it reads as the wall: a crossing at
     a shallow angle is some way beside one, about 47 units at 10 degrees), and none behind a room's name (its plate hides the run) */
  const rooms = [...svg.querySelectorAll("text.rl")].map((t) => { const pl = t.previousElementSibling && t.previousElementSibling.classList.contains("lpbg") ? t.previousElementSibling : t; return { t, b: box(pl) }; });
  /* (8 December 2026) and none under the data hall's riser tags (text.rtag): they belong to no device, so the name check above skipped them;
     a run routed without them as obstacles could cross one (EN-J10's page plant). The branch's tags are drawn before the runs and aren't held. */
  const tagsB = [...svg.querySelectorAll("text.rtag")].map((t) => ({ t, b: box(t) }));
  svg.querySelectorAll("path[data-ends]").forEach((pa) => {
    runs++; const ends = pa.dataset.ends.split(" "), L = pa.getTotalLength(), M = pa.getScreenCTM(), k = Math.hypot(M.a, M.b), hit = new Set();
    for (let s = 0; s <= 80; s++) { const d = L * s / 80, q = pa.getPointAtLength(d), pt = new DOMPoint(q.x, q.y).matrixTransform(M);
      TB.forEach((o) => { if (ends.indexOf(o.d) < 0 && inside(pt, o.b)) hit.add(o.d + "'s tile"); });
      NB.forEach((o) => { if (o.d && ends.indexOf(o.d) < 0 && inside(pt, o.b)) hit.add('"' + o.t.textContent + '"'); });
      rooms.forEach((o) => { if (inside(pt, o.b)) hit.add("the room name \"" + o.t.textContent + '"'); });
      tagsB.forEach((o) => { if (inside(pt, o.b)) hit.add("the tag \"" + o.t.textContent + '"'); }); }
    /* the longest stretch beside a wall, sampled every 4 units (18 November 2026): it was every sample near any wall added up, 80 samples
       whatever the run's length, so the Annex's 1,600-unit duct counted every floor it crossed as 20 units along a wall (108 in all) */
    let along = 0, cur = 0; const N = Math.max(80, Math.ceil(L / 4));
    for (let s = 0; s <= N; s++) { const d = L * s / N, q = pa.getPointAtLength(d), pt = new DOMPoint(q.x, q.y).matrixTransform(M);
      if (d > 30 && d < L - 30 && walls.some((w) => (w.v ? Math.abs(pt.x - w.at) < 4 * k && pt.y > w.a && pt.y < w.z : Math.abs(pt.y - w.at) < 4 * k && pt.x > w.a && pt.x < w.z))) { cur += L / N; if (cur > along) along = cur; } else cur = 0; }
    hit.forEach((h) => out.push(ends.join("-") + " run under " + h));
    if (along > 80) out.push(ends.join("-") + " run along a wall for " + Math.round(along) + " units"); });
  return { runs: runs, out: out };
});
/* one run against every other on the floor plan (7 December 2026): the longest stretch it lies within 3 units of another, outside the device tiles
   (they cover a run's ends). Not a rule for every run: the plans' bundles share a lane on purpose (the service desk's three runs, the risers);
   a run given its own route to keep clear of another is held to it. */
const runOnRuns = (p, ends) => p.evaluate((ends) => {
  const svg = document.getElementById("plan"), TB = [...svg.querySelectorAll(".pdev rect.tile")].map((o) => o.getBoundingClientRect());
  const inT = (pt) => TB.some((b) => pt.x > b.left - 1 && pt.x < b.right + 1 && pt.y > b.top - 1 && pt.y < b.bottom + 1);
  const R = [...svg.querySelectorAll("path[data-ends]")].map((pa) => { const L = pa.getTotalLength(), M = pa.getScreenCTM(), N = Math.max(20, Math.ceil(L / 2)), a = [];
    for (let s = 0; s <= N; s++) { const q = pa.getPointAtLength(L * s / N), pt = new DOMPoint(q.x, q.y).matrixTransform(M); a.push({ x: pt.x, y: pt.y, t: inT(pt) }); }
    return { ends: pa.dataset.ends, a, k: Math.hypot(M.a, M.b), step: L / N }; });
  const key = (e) => e.split(" ").sort().join(" "), mine = R.filter((r) => key(r.ends) === key(ends));   /* either way round it was laid; a run drawn in pieces is each of them */
  if (!mine.length) return { found: false, len: 0, other: "" };
  let len = 0, other = "";
  mine.forEach((me) => R.forEach((r) => { if (key(r.ends) === key(ends)) return; let cur = 0;
    me.a.forEach((pt) => { const on = !pt.t && r.a.some((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < 3 * me.k); cur = on ? cur + me.step : 0; if (cur > len) { len = cur; other = r.ends; } }); }));
  return { found: true, len: len, other: other };
}, ends);
const planBothFonts = async (p, what) => {
  for (const dys of [false, true]) {
    if (dys) { await p.click("#dys"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150); }
    await p.click("#vLog"); await p.waitForTimeout(40); await p.click("#vPhy"); await p.waitForTimeout(60);
    const r = await planRunsClear(p); check(r.runs > 0 && !r.out.length, what + "'s floor plan" + (dys ? " with easier reading on" : "") + ": no run under a device it doesn't join or a room's name, or along a wall; no name or tile on a wall (" + r.runs + " runs)" + (r.out.length ? " (" + r.out.join("; ") + ")" : ""));
    if (dys) { await p.click("#dys"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(100); }
  }
};

/* each ticket: what to look at, the fix through the page, the proof, and a tempting wrong fix */
const PLAN = {
  "HOME-01": {
    look: async (p) => { await dev(p, "pc"); await type(p, "ipconfig"); check(/Media disconnected/.test(await term(p)), "HOME-01: ipconfig shows Media disconnected"); await dev(p, "switch"); },
    wrong: async (p, v) => { await dev(p, "pc"); await tab(p, "Physical"); await p.click('.phys button:text-is("Restart (power off and on)")'); },
    fix: async (p, v) => {
      if (v.kind === "crushed") { await dev(p, "pc"); await tab(p, "Physical"); await p.click('.cabs button:text-is("Swap in a new cable")'); }
      else if (v.kind === "pc-end") { await dev(p, "pc"); await tab(p, "Physical"); await p.click('.cabs button:text-is("Reseat the plug")'); }
      else { await dev(p, "switch"); await tab(p, "Physical"); await p.click('.cabs li:has-text("office PC") button:text-is("Reseat the plug")'); }
    },
    proof: async (p, gw) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + gw); }
  },
  "HOME-02": {
    look: async (p) => { await dev(p, "laptop"); await type(p, "ipconfig"); check(/169\.254\./.test(await term(p)), "HOME-02: ipconfig shows 169.254"); },
    wrong: async (p) => { await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    fix: async (p) => { await dev(p, "router"); await tab(p, "LAN & DHCP"); await p.check('.devform input[name="on"][value="1"]'); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(60); check(/Saved/.test(await p.$eval(".devform .msg", (n) => n.textContent)), "HOME-02: the DHCP page says Saved"); await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    proof: async (p, gw) => { await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ping " + gw); }
  },
  "HOME-03": {
    look: async (p) => { await dev(p, "laptop"); await type(p, "nslookup rafiki-it.example"); check(/timed-out/.test(await term(p)), "HOME-03: nslookup times out"); },
    wrong: async (p) => { await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ipconfig /flushdns"); await type(p, "ipconfig /renew"); },
    fix: async (p) => { await dev(p, "router"); await tab(p, "LAN & DHCP"); await p.check('.devform input[name="dnsMode"][value="manual"]'); await p.fill('.devform input[name="dns1"]', "203.0.113.53"); await p.fill('.devform input[name="dns2"]', "203.0.113.54"); await p.click('.devform button:text-is("Save")'); await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    proof: async (p) => { await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "nslookup rafiki-it.example"); }
  },
  "HOME-04": {
    look: async (p) => { await dev(p, "laptop"); await type(p, "netsh wlan show interfaces"); check(/Channel\s+: 6/.test(await term(p)), "HOME-04: the laptop is on channel 6"); await type(p, "netsh wlan show networks mode=bssid"); },
    wrong: async (p, v) => { await dev(p, "router"); await tab(p, "Wi-Fi"); await p.selectOption('.devform select[name="ch24"]', String(v.busy)); await p.click('.devform button:text-is("Save")'); },
    fix: async (p, v) => { await dev(p, "router"); await tab(p, "Wi-Fi"); await p.selectOption('.devform select[name="ch24"]', String(v.clear)); await p.click('.devform button:text-is("Save")'); },
    proof: async (p, gw) => { await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ping -n 6 " + gw); }
  },
  "HOME-05": {
    look: async (p) => { await dev(p, "modem"); const t = await p.$eval(".leds", (n) => n.textContent); check(/DSblinking/.test(t.replace(/\s+/g, "")) && /ONLINEoff/.test(t.replace(/\s+/g, "")), "HOME-05: the modem shows DS blinking, ONLINE off"); },
    wrong: async (p, v) => { await dev(p, "modem"); await tab(p, "Physical"); const other = v.end === "a" ? "CABLE IN" : "wall outlet"; await p.click('.cabs li:has-text("' + other + '") button:text-is("Tighten the connector")'); },
    fix: async (p, v) => { await dev(p, "modem"); await tab(p, "Physical"); const which = v.end === "a" ? "wall outlet" : "CABLE IN"; await p.click('.cabs li:has-text("' + which + '") button:text-is("Tighten the connector")'); },
    proof: async (p) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping 203.0.113.80"); }
  }
  ,
  "HOME-06": {
    look: async (p) => { await dev(p, "pc"); await tab(p, "Printers"); const seen = []; for (let k = 0; k < 4; k++) { await p.click('.pane button:text-is("Print a test page")'); seen.push(await p.$eval(".pane .res", (n) => n.textContent)); } check(seen.some((t) => /it printed/.test(t)) && seen.some((t) => /nothing printed/.test(t)), "HOME-06: test pages print sometimes, fail sometimes"); },
    wrong: async (p) => { await dev(p, "tv"); await tab(p, "Physical"); await p.click('.phys button:text-is("Restart (power off and on)")'); },
    fix: async (p, v) => {
      const pre = await T(p, () => window.__e4.T.sim.net.prefix), seed = await T(p, () => window.__e4.T.seed);
      if (seed % 2) { await dev(p, "printer"); await p.fill('.devform input[name="ip"]', pre + ".251"); await p.click('.devform button:text-is("Save")'); await dev(p, "pc"); await tab(p, "Printers"); await p.fill('.devform input[name="port"]', pre + ".251"); await p.click('.devform button:text-is("Save")'); }
      else { await dev(p, "router"); await tab(p, "DHCP clients"); await p.fill('.devform input[name="name"]', "Printer"); await p.fill('.devform input[name="mac"]', v.prMac); await p.fill('.devform input[name="ip"]', v.ip); await p.click('.devform button:text-is("Add")'); await dev(p, "tv"); await tab(p, "Physical"); await p.click('.phys button:text-is("Restart (power off and on)")'); }
    },
    proof: async (p) => { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); }
  },
  "HOME-07": {
    look: async (p) => { await dev(p, "guest"); check(/169\.254\./.test(await p.$eval(".pane .kv", (n) => n.textContent)), "HOME-07: the guest's phone has a 169.254 address"); },
    wrong: async (p) => { await dev(p, "router"); await tab(p, "LAN & DHCP"); await p.fill('.devform input[name="leaseH"]', "1"); await p.click('.devform button:text-is("Save")'); await dev(p, "guest"); await p.click('.pane button:text-is("Turn Wi-Fi off and on")'); },
    fix: async (p) => { const base = await T(p, () => +window.__e4.T.sim.d.router.dhcp.start.split(".")[3]), pre = await T(p, () => window.__e4.T.sim.net.prefix); await dev(p, "router"); await tab(p, "LAN & DHCP"); await p.fill('.devform input[name="end"]', pre + "." + (base + 100)); await p.click('.devform button:text-is("Save")'); await dev(p, "guest"); await p.click('.pane button:text-is("Turn Wi-Fi off and on")'); },
    proof: async (p) => { await dev(p, "guest"); await tab(p, "Physical").catch(() => {}); await dev(p, "guest"); }
  },
  "HOME-08": {
    look: async (p) => { await dev(p, "pc"); await tab(p, "Network settings"); check(/100\/100/.test(await p.$eval(".pane .kv", (n) => n.textContent)), "HOME-08: the PC's link is 100/100"); await p.click('.pane button:text-is("Run a speed test")'); },
    wrong: async (p) => { await dev(p, "pc"); await tab(p, "Physical"); await p.click('.cabs button:text-is("Reseat the plug")'); },
    fix: async (p) => { await dev(p, "pc"); await tab(p, "Physical"); await p.click('.cabs button:text-is("Swap in a new cable")'); },
    proof: async (p) => { await dev(p, "pc"); await tab(p, "Network settings"); await p.click('.pane button:text-is("Run a speed test")'); }
  },
  "HOME-09": {
    look: async (p) => { await dev(p, "phone"); await p.click('.pane button:text-is("Open the camera app on mobile data")'); check((await p.$$eval(".pane .res", (l) => l.map((n) => n.textContent))).some((t) => /Camera app: can't connect/.test(t)), "HOME-09: the camera app can't connect from outside"); },
    wrong: async (p) => { const cam = await T(p, () => window.__e4.T.sim.addr("camera").ip); await dev(p, "router"); await tab(p, "Port forwarding"); await p.fill('.devform input[name="ip"]', cam); await p.click('.devform button:text-is("Save")'); },
    afterWrong: async (p) => { check(/Will it still work after the next power cut/.test(await p.$eval("#board", (n) => n.textContent)), "HOME-09: Mason says the forward alone treats the symptom"); },
    fix: async (p) => { const cam = await T(p, () => window.__e4.T.sim.addr("camera").ip); await dev(p, "router"); await tab(p, "DHCP clients"); await p.click('.pane button[aria-label^="Reserve ' + cam + '"]'); await tab(p, "Port forwarding"); await p.fill('.devform input[name="ip"]', cam); await p.click('.devform button:text-is("Save")'); },
    proof: async (p) => { await dev(p, "phone"); await p.click('.pane button:text-is("Open the camera app on mobile data")'); }
  },
  "HOME-10": {
    look: async (p) => { await dev(p, "laptop"); await type(p, "ipconfig"); check(/10\.0\.0\./.test(await term(p)), "HOME-10: the laptop has a 10.0.0.x address"); await p.click("#vPhy"); await p.click('#plan [data-d="rogue"]'); check(/Terminal · Old router/.test(await p.$eval("#termtitle", (n) => n.textContent)), "HOME-10: the old router opens from the floor plan"); await p.click("#vLog"); check(!(await p.$('#net [data-d="rogue"]')), "HOME-10: the old router is not on the documented diagram"); },
    wrong: async (p) => { await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    fix: async (p) => { await dev(p, "switch"); await tab(p, "Physical"); await p.click('.cabs li:has-text("not on the diagram") button:text-is("Unplug it")'); await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); await dev(p, "tv"); await tab(p, "Physical"); await p.click('.phys button:text-is("Restart (power off and on)")'); },
    proof: async (p) => { await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ping 203.0.113.80"); }
  },
  "HOME-11": {
    look: async (p, v) => { await dev(p, "pc"); await type(p, "ping " + v.ip); check(/Request timed out/.test(await term(p)), "HOME-11: pings to the printer time out"); await type(p, "arp -a"); check(new RegExp(v.ip.replace(/\./g, "\\.") + " +" + v.prMac).test(await term(p)), "HOME-11: arp -a shows the printer answered ARP"); },
    wrong: async (p) => { await dev(p, "printer"); await tab(p, "Physical"); await p.click('.phys button:text-is("Restart (power off and on)")'); },
    fix: async (p) => { await dev(p, "printer"); await tab(p, "Control panel"); await p.fill('.devform input[name="mask"]', "255.255.255.0"); await p.click('.devform button:text-is("Save")'); },
    proof: async (p) => { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); }
  },
  "HOME-12": {
    look: async (p, v) => { await dev(p, "pc"); await type(p, "ipconfig"); check((await term(p)).indexOf(v.gw) >= 0, "HOME-12: ipconfig shows the old gateway"); },
    wrong: async (p) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    fix: async (p, v) => { await dev(p, "pc"); await tab(p, "Network settings"); if (v.kind === "same") { await p.check('.devform input[name="mode"][value="dhcp"]'); } else { const g = await T(p, () => window.__e4.T.sim.d.router.lan.ip); await p.fill('.devform input[name="gw"]', g); } await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(60); check(/Saved/.test(await p.$eval(".devform .msg", (n) => n.textContent)), "HOME-12: the IP settings say Saved"); },
    proof: async (p) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping 203.0.113.80"); }
  },
  "HOME-13": {
    look: async (p) => { await dev(p, "camera"); await tab(p, "Web page"); check(/can't be reached/.test(await p.$eval(".pane", (n) => n.textContent)), "HOME-13: the camera's page can't be reached"); await dev(p, "injector"); await tab(p, "Physical"); check(/Its label/.test(await p.$eval(".m3d-says", (n) => n.textContent)), "HOME-13: the injector's Physical tab says what its label says"); },
    wrong: async (p) => { await dev(p, "camera"); await tab(p, "Physical"); await p.click('.phys button:text-is("Restart (power off and on)")'); },
    fix: async (p, v) => { await dev(p, "injector"); await tab(p, "Physical"); await p.click('.phys button:text-is("' + (v.kind === "unplugged" ? "Plug its power adapter in" : "Swap in a new 802.3af injector") + '")'); check(/it powers up/.test(await p.$eval(".phys", (n) => n.textContent)), "HOME-13: the camera powers up"); },
    proof: async (p) => { await dev(p, "camera"); await tab(p, "Web page"); }
  },
  "HOME-14": {
    look: async (p) => { await dev(p, "laptop"); await type(p, "netsh wlan show drivers"); check(!/WPA3/.test(await term(p)), "HOME-14: the old adapter lists no WPA3"); await type(p, "netsh wlan show networks"); check(/WPA3-Personal/.test(await term(p)), "HOME-14: the house network uses WPA3-Personal"); },
    wrong: async (p) => { await dev(p, "router"); await tab(p, "Wi-Fi"); await p.selectOption('.devform select[name="sec"]', "WPA2-Personal"); await p.click('.devform button:text-is("Save")'); },
    afterWrong: async (p) => { check(/keeps WPA3/.test(await p.$eval("#board", (n) => n.textContent)), "HOME-14: Mason says WPA2 alone isn't the fix"); },
    fix: async (p) => { await dev(p, "router"); await tab(p, "Wi-Fi"); await p.selectOption('.devform select[name="sec"]', "WPA2/WPA3-Personal"); await p.click('.devform button:text-is("Save")'); },
    proof: async (p) => { await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ping 203.0.113.80"); }
  },
  "HOME-15": {
    look: async (p) => { await dev(p, "laptop"); await type(p, "netsh wlan show interfaces"); check(/Authentication\s+: Open/.test(await term(p)), "HOME-15: the laptop is on an open network"); await type(p, "netsh wlan show networks mode=bssid"); },
    wrong: async (p) => { await dev(p, "laptop"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Forget the saved network")'); await p.click('.pane button:text-is("Connect (enter the password)")'); },
    afterWrong: async (p) => { check(/has it now/.test(await p.$eval("#board", (n) => n.textContent)), "HOME-15: Mason says the password was given away"); },
    fix: async (p) => { await dev(p, "laptop"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Forget the saved network")'); await dev(p, "router"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Change the Wi-Fi password")'); await dev(p, "laptop"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Connect (enter the password)")'); await dev(p, "phone"); await p.click('.pane button:text-is("Re-enter the Wi-Fi password")'); },
    proof: async (p) => { await dev(p, "laptop"); await tab(p, "Command Prompt"); await type(p, "ping 203.0.113.80"); }
  }
};

/* the small office's tickets: the switch's console from your laptop, ssh and ping from the front desk PC */
/* the passwords come off the page, from the office's records on the ticket card, as a student would get them */
const rec = (p, name) => p.$eval('#officeRecs dd[data-rec="' + name + '"]', (n) => n.textContent).catch(() => "(no records on the ticket)");
const swLogin = async (p, v) => { const con = await rec(p, "Console password"), sec = await rec(p, "Enable secret"); check(con === v.plan.console && sec === v.plan.secret, "the office's records on the ticket give the console password and the enable secret"); await dev(p, "tech"); await tab(p, "Serial terminal"); for (const l of ["", con, "enable", sec]) await type(p, l); };
const swConf = async (p, v, lines, save) => { await swLogin(p, v); for (const l of ["configure terminal"].concat(lines, ["end"], save === false ? [] : ["copy running-config startup-config", ""])) await type(p, l); };
const sshFromPc = async (p, user, host, pw, tries) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ssh " + user + "@" + host); for (let k = 0; k < (tries || 1); k++) await type(p, pw); };
Object.assign(PLAN, {
  "SO-01": {
    look: async (p, v) => { await swLogin(p, v); await type(p, "show interfaces gi0/3"); await type(p, "show interfaces gi0/3"); const lc = [...(await term(p)).matchAll(/(\d+) late collision/g)].map((m) => +m[1]); check(/Half-duplex, 100Mb\/s/.test(await term(p)) && lc.length >= 2 && lc[lc.length - 1] > lc[lc.length - 2], "SO-01: show interfaces gi0/3 twice: half duplex, late collisions climbing"); },
    wrong: async (p, v) => { await swConf(p, v, ["interface gi0/3", "speed 100", "duplex full"], false); },
    afterWrong: async (p) => { check(/hasn't saved it/.test(await p.$eval("#board", (n) => n.textContent)), "SO-01: fixed but not saved: Mason says it isn't saved"); },
    fix: async (p, v) => { await swConf(p, v, ["interface gi0/3", "speed 100", "duplex full"]); },
    proof: async (p) => { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); }
  },
  "SO-02": {
    look: async (p, v) => { await dev(p, "pc"); await type(p, "ipconfig"); check(/Media disconnected/.test(await term(p)), "SO-02: ipconfig on the front desk PC: Media disconnected"); await swLogin(p, v); await type(p, "show interfaces status"); check(/Gi0\/2\s+FRONT-DESK-PC\s+disabled/.test(await term(p)), "SO-02: show interfaces status: the front desk PC's port is disabled"); },
    wrong: async (p, v) => { await swConf(p, v, ["interface range gi0/2 - 28", "no shutdown"]); },
    afterWrong: async (p) => { check(/spare ports are live again/.test(await p.$eval("#board", (n) => n.textContent)), "SO-02: the whole range opened: Mason says the spares are live again"); },
    fix: async (p, v) => { await swConf(p, v, ["interface gi0/2", "no shutdown"]); },
    proof: async (p, gw) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + gw); }
  },
  "SO-03": {
    look: async (p, v) => { await swLogin(p, v); await type(p, "show version"); check(/System returned to ROM by power-on/.test(await term(p)), "SO-03: show version: it came back from a power cut"); },
    wrong: async (p, v) => { await swConf(p, v, v.kind === "user" ? ["username " + v.user + " secret " + v.pw] : ["interface vlan 1", "ip address " + v.newIp + " " + v.plan.mask], false); },
    afterWrong: async (p) => { check(/isn't saved: the next power cut/.test(await p.$eval("#board", (n) => n.textContent)), "SO-03: Friday's change made again but not saved: Mason says so"); },
    fix: async (p, v) => { await swConf(p, v, v.kind === "user" ? ["username " + v.user + " secret " + v.pw] : ["interface vlan 1", "ip address " + v.newIp + " " + v.plan.mask]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); if (v.kind === "user") await sshFromPc(p, v.user, v.plan.ip, v.pw); else { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + v.newIp); } }
  },
  "SO-04": {
    look: async (p, v) => {
      await dev(p, "meet"); const L = await p.$eval(".pane", (n) => n.textContent);
      check(/Port 1\s*off\b/.test(L) && /Port 2\s*on, amber/.test(L) && /no auto-MDIX/.test(L), "SO-04: the back office switch's lights: port 1 dark, port 2 amber; its label says no auto-MDIX");
      await swLogin(p, v); await type(p, "show interfaces status"); check(/Gi0\/5\s+BACK-OFFICE\s+notconnect/.test(await term(p)), "SO-04: show interfaces status: Gi0/5 notconnect");
      await dev(p, "msw"); await tab(p, "Physical"); await p.click('.cabs li:has-text("back office") button:text-is("Test with the cable tester")'); await p.waitForTimeout(40);
      check(/Wired straight-through/.test(await p.$eval(".cabs", (n) => n.textContent)), "SO-04: the tester passes the run, wired straight-through");
    },
    wrong: async (p) => { await dev(p, "msw"); await tab(p, "Physical"); await p.click('.cabs li:has-text("back office") button:text-is("Swap in a new cable")'); await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    fix: async (p, v) => {
      if (v.kind === "template") { await dev(p, "msw");   /* both fixes through the page: a crossover for one variant, auto-MDIX back on for the other */ await tab(p, "Physical"); await p.click('.cabs li:has-text("back office") button:text-is("Swap in a crossover cable")'); }
      else await swConf(p, v, ["interface gi0/5", "mdix auto"]);
      await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew");
    },
    proof: async (p) => { await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ping 203.0.113.80"); }
  },
  "SO-05": {
    look: async (p, v) => { check((await rec(p, "Remote logins (SSH)")) === "user " + v.plan.user + " · password " + v.plan.userPw, "SO-05: the office's records give the SSH user and password"); await sshFromPc(p, v.plan.user, v.plan.ip, v.plan.userPw, v.kind === "lines" ? 3 : 0); check(v.kind === "lines" ? /Permission denied \(password\)/.test(await term(p)) : /Connection refused/.test(await term(p)), "SO-05 (" + v.kind + "): ssh from the front desk PC is " + (v.kind === "lines" ? "denied" : "refused")); },
    wrong: async (p, v) => { await swConf(p, v, v.kind === "nokeys" ? ["crypto key generate rsa modulus 2048"] : v.kind === "telnet" ? ["line vty 0 15", "transport input all"] : ["line vty 0 15", "login local"], v.kind === "telnet"); },
    afterWrong: async (p) => { check(/still take Telnet|hasn't saved it/.test(await p.$eval("#board", (n) => n.textContent)), "SO-05: SSH working but Telnet open, or not saved: Mason says so"); },
    fix: async (p, v) => { await swConf(p, v, v.kind === "nokeys" ? ["crypto key generate rsa modulus 2048"] : v.kind === "telnet" ? ["line vty 0 15", "transport input ssh"] : ["line vty 0 15", "login local"]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await sshFromPc(p, v.plan.user, v.plan.ip, v.plan.userPw); }
  },
  "SO-06": {
    look: async (p, v) => {
      await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + v.plan.ip);
      check((v.kind === "mask" ? /Request timed out\./ : /Destination host unreachable/).test(await term(p)), "SO-06 (" + v.kind + "): ping from the front desk PC to the switch: " + (v.kind === "mask" ? "timed out" : "host unreachable"));
      await swLogin(p, v); await type(p, "show running-config"); check(new RegExp("interface Vlan1\\s+ip address " + v.ip.replace(/\./g, "\\.") + " " + v.mask.replace(/\./g, "\\.")).test(await term(p)), "SO-06: show running-config shows VLAN 1's address and mask as found");
    },
    wrong: async (p, v) => { await swConf(p, v, ["interface vlan 1", "ip address " + v.plan.ip + " " + v.plan.mask], false); },
    afterWrong: async (p) => { check(/hasn't saved it/.test(await p.$eval("#board", (n) => n.textContent)), "SO-06: the address put back but not saved: Mason says so"); },
    fix: async (p, v) => { await swConf(p, v, ["interface vlan 1", "ip address " + v.plan.ip + " " + v.plan.mask]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + v.plan.ip); }
  },
  "SO-07": {
    look: async (p, v) => {
      await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /all"); check(/Media disconnected/.test(await term(p)) && /Fast Ethernet Adapter \(10\/100\)/.test(await term(p)), "SO-07: ipconfig /all on the front desk PC: no link, a 10/100 adapter");
      await swLogin(p, v); await type(p, "show interfaces status"); check(/Gi0\/2\s+FRONT-DESK-PC\s+notconnect\s+1\s+auto\s+1000/.test(await term(p)), "SO-07: show interfaces status: Gi0/2 notconnect, fixed at 1000");
    },
    wrong: async (p, v) => { await swConf(p, v, ["interface gi0/2", "speed 100", "duplex full"]); },
    afterWrong: async (p) => { check(/falls back to half duplex/.test(await p.$eval("#board", (n) => n.textContent)), "SO-07: speed and duplex both fixed: Mason says the PC falls back to half duplex"); },
    fix: async (p, v) => { await swConf(p, v, ["interface gi0/2", v.kind === "contractor" ? "speed auto" : "speed 100"]); },
    proof: async (p, gw) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + gw); }
  },
  "SO-08": {
    look: async (p, v) => {
      await dev(p, "mgr"); await tab(p, "Command Prompt"); await type(p, "ipconfig"); check(/Media disconnected/.test(await term(p)), "SO-08: ipconfig on the manager's PC: Media disconnected");
      await swLogin(p, v); await type(p, "show interfaces status"); check(/Gi0\/4\s+MANAGER-PC\s+notconnect/.test(await term(p)), "SO-08: show interfaces status: the manager's port is notconnect");
      check(await p.$eval("#cm7", (n) => n.value) === "manager", "SO-08: the cable map under the ticket says port 7 is the manager's");
      await dev(p, "mgr"); await tab(p, "Physical"); await p.click('.cabs li:has-text("wall jack") button:text-is("Put the tone generator on it")'); await p.waitForTimeout(40);
      await dev(p, "pp"); await p.click("#probeBtn"); await p.waitForTimeout(40);
      check(new RegExp("back of port " + v.ports.manager + "\\b").test(await p.$eval(".phys", (n) => n.textContent)), "SO-08: the probe at the panel finds the manager's run at port " + v.ports.manager);
      check(!/manager|meeting/i.test(await p.$$eval(".cabs .nm", (l) => l.map((x) => x.textContent).join(" "))), "SO-08: nothing on the panel's list says which room a run goes to");
    },
    wrong: async (p, v) => { await dev(p, "pp"); await p.selectOption("#rp-c-cord-mgr", v.ports.manager); await p.click('.cabs li:has-text("port 7") button:text-is("Move the cord")'); await p.waitForTimeout(40); },
    afterWrong: async (p) => { check(/still has the runs the wrong way round/.test(await p.$eval("#board", (n) => n.textContent)), "SO-08: the cord moved but the map left wrong: Mason says so"); },
    fix: async (p, v) => {
      await dev(p, "pp"); await p.selectOption("#rp-c-cord-mgr", v.ports.manager); await p.click('.cabs li:has-text("port 7") button:text-is("Move the cord")'); await p.waitForTimeout(40);
      const m = { 7: "meeting" }; m[v.ports.front] = "front"; m[v.ports.open] = "open"; m[v.ports.manager] = "manager";
      for (const port of Object.keys(m)) await p.selectOption("#cm" + port, m[port]);
      await p.click("#cmapSave"); await p.waitForTimeout(40); check(/Saved/.test(await p.$eval("#cmapSum", (n) => n.textContent)), "SO-08: the map says Saved");
    },
    proof: async (p) => { await dev(p, "mgr"); await tab(p, "Command Prompt"); await type(p, "ping 203.0.113.80"); }
  },
  "SO-10": {
    look: async (p, v) => {
      await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig"); check(/169\.254\./.test(await term(p)), "SO-10: the back office PC is on 169.254");
      await swLogin(p, v); await type(p, "show interfaces status"); await type(p, "show interfaces transceiver");
      const t = await term(p); check(v.kind === "plus" ? /Gi0\/25\s+BACK-OFFICE-FIBRE\s+err-disabled/.test(t) && /Unsupported transceiver/.test(t) : /Gi0\/25\s+BACK-OFFICE-FIBRE\s+notconnect/.test(t) && /-40\.0\s+\(no light received\)/.test(t), "SO-10 (" + v.kind + "): show interfaces status and transceiver say why the fibre is dark");
      for (const d of ["msw", "bsw"]) { await dev(p, d); await tab(p, "Physical"); await p.click('.cabs li:has-text("Fibre patch cord") button:text-is("Look at the plug")'); await p.waitForTimeout(40); }
      const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("lookc") >= 0 && ev.indexOf("lookb") >= 0, "SO-10: both ends' modules read and noted (" + ev + ")");
    },
    wrong: async (p) => { await dev(p, "msw"); await tab(p, "Physical"); await p.click('.cabs li:has-text("Fibre patch cord") button:text-is("Swap the LC pair over at this end")'); await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    fix: async (p, v) => {
      await dev(p, v.end); await tab(p, "Physical"); await p.click('.phys button:text-is("Swap in a 1000BASE-SX module")'); await p.waitForTimeout(40);
      check(/link light comes on/.test(await p.$eval(".phys", (n) => n.textContent)), "SO-10: the module swapped, the slot's link light comes on");
      await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew");
    },
    proof: async (p) => { await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ping 203.0.113.80"); }
  },
  "SO-11": {
    look: async (p, v) => { await swLogin(p, v); await type(p, "show interfaces gi0/2"); await type(p, "show interfaces gi0/2"); const c = [...(await term(p)).matchAll(/(\d+) CRC/g)].map((m) => +m[1]); check(/Full-duplex/.test(await term(p)) && c.length >= 2 && c[c.length - 1] > c[c.length - 2], "SO-11: show interfaces gi0/2 twice: full duplex, CRC errors climbing"); },
    wrong: async (p, v) => { await swConf(p, v, ["interface gi0/2", "duplex half"]); },
    afterWrong: async (p) => { check(/now runs half duplex/.test(await p.$eval("#board", (n) => n.textContent)), "SO-11: both ends at half: Mason says it now runs half duplex"); },
    fix: async (p, v) => { await swConf(p, v, ["interface gi0/2", "speed auto", "duplex auto"]); },
    proof: async (p, gw) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + gw); }
  },
  "SO-12": {
    look: async (p, v) => {
      await dev(p, "tech"); await tab(p, "Serial terminal"); await type(p, "");
      check(!/User Access Verification/.test(await term(p)) && />\s*$/.test(await p.$eval(".term .prompt, .term label", (n) => n.textContent).catch(() => ">")), "SO-12: the console wakes straight to the prompt, no password asked");
      await type(p, "enable"); await type(p, await rec(p, "Enable secret")); await type(p, "show running-config");
      check(/line con 0/.test(await term(p)), "SO-12: show running-config read at the console");
    },
    wrong: async (p, v) => { await swConf(p, v, ["line console 0", "password " + v.plan.console]); },
    fix: async (p, v) => { await swConf(p, v, ["line console 0", "password " + (await rec(p, "Console password")), "login"]); },
    proof: async (p) => { await dev(p, "tech"); await tab(p, "Serial terminal"); await type(p, "exit"); await type(p, ""); }   /* after the real fix the console asks again, and that's the proof: "solved through the page" checks it */
  },
  "SO-13": {
    look: async (p, v) => {
      await sshFromPc(p, v.plan.user, v.plan.ip, v.plan.userPw, 0); const t = await term(p), fp = (t.match(/remote host is\s+(SHA256:\S+)\./) || [])[1];
      check(/REMOTE HOST IDENTIFICATION HAS CHANGED/.test(t) && !!fp, "SO-13: ssh from the front desk PC stops at the changed host key");
      await swLogin(p, v); await type(p, "show crypto key mypubkey rsa"); check(fp && (await term(p)).indexOf(fp) >= 0, "SO-13: the switch's console shows the same fingerprint as the warning");
    },
    wrong: async (p, v) => { await swConf(p, v, ["crypto key generate rsa modulus 2048"]); },
    fix: async (p, v) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ssh-keygen -R " + v.plan.ip); check(/known_hosts updated/.test(await term(p)), "SO-13: ssh-keygen -R takes the old key off the front desk PC"); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await sshFromPc(p, v.plan.user, v.plan.ip, v.plan.userPw); }
  },
  "SO-14": {
    look: async (p, v) => {
      await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ipconfig"); check(/Media disconnected/.test(await term(p)), "SO-14: the front desk PC has no link");
      check(await p.$eval("#cm" + v.ports.front, (n) => n.value) === "front", "SO-14: the cable map gives the front desk's panel port");
      await tab(p, "Physical"); await p.click('.cabs li:has-text("wall jack") button:text-is("Put the tone generator on it")'); await dev(p, "pp"); await p.click("#probeBtn"); await p.waitForTimeout(40);
      check(new RegExp("back of port " + v.ports.front + "\\b").test(await p.$eval(".phys", (n) => n.textContent)), "SO-14: the probe finds the front desk's run at its mapped port");
    },
    wrong: async (p, v) => { await dev(p, "pp"); await p.selectOption("#rp-c-cord-printer", v.ports.front); await p.click('.cabs li:has-text("port ' + v.ports.open + ',") button:text-is("Move the cord")'); await p.waitForTimeout(40); },
    fix: async (p, v) => { await dev(p, "pp"); await p.selectOption("#rp-c-cord-pc", v.ports.front); await p.click('.cabs li:has-text("down to the managed switch (port 2)") button:text-is("Move the cord")'); await p.waitForTimeout(40); },
    proof: async (p, gw) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + gw); }
  },
  "SO-15": {
    look: async (p, v) => {
      await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig"); check(/169\.254\./.test(await term(p)), "SO-15: the back office PC is on 169.254");
      await swLogin(p, v); await type(p, "show interfaces transceiver"); check(/-40\.0\s+\(no light received\)/.test(await term(p)), "SO-15: show interfaces transceiver: no light received");
      for (const d of ["msw", "bsw"]) { await dev(p, d); await tab(p, "Physical"); await p.click('.cabs li:has-text("Fibre patch cord") button:text-is("Look at the plug")'); await p.waitForTimeout(40); }
    },
    wrong: async (p) => { await dev(p, "bsw"); await tab(p, "Physical"); await p.click('.phys button:text-is("Swap in a 1000BASE-LX module")'); await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    fix: async (p) => { await dev(p, "msw"); await tab(p, "Physical"); await p.click('.cabs li:has-text("Fibre patch cord") button:text-is("Swap the LC pair over at this end")'); await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    proof: async (p) => { await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ping 203.0.113.80"); }
  },
  "SO-09": {
    look: async (p, v) => {
      await dev(p, "pc"); await tab(p, "Printers"); for (let k = 0; k < 2; k++) { await p.click('.pane button:text-is("Print a test page")'); await p.waitForTimeout(40); }
      const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("printfail") >= 0 && ev.indexOf("printok") >= 0, "SO-09: two test pages, one printed and one didn't (" + ev + ")");
      await tab(p, "Command Prompt"); await type(p, "arp -a"); check((await term(p)).indexOf(v.addr) >= 0, "SO-09: arp -a on the front desk PC lists the shared address");
      await swLogin(p, v); check(/%IP-4-DUPADDR: Duplicate address/.test(await term(p)), "SO-09: the switch's console logs the duplicate address");
      check(!(await p.$("#ipam .res")), "SO-09: the sheet says nothing until it's checked");
      await p.click("#ipamCheck"); await p.waitForTimeout(40);
      const rows = await p.$$eval("#ipam fieldset", (l) => l.map((x) => (x.classList.contains("badrow") ? "bad" : x.classList.contains("goodrow") ? "good" : "-") + (/Overlap/.test(x.textContent) ? ":overlap" : "")));
      check(rows.join(",") === "good,good,bad:overlap,bad:overlap", "SO-09: checked, the sheet marks the two overlapping blocks and passes the rest (" + rows + ")");
      check(await p.$eval("#ipamCheck", (n) => document.activeElement === n), "SO-09: focus stays on Check the sheet");
    },
    wrong: async (p, v) => { for (const f of ["net", "mask", "first", "last", "bc", "gw"]) await p.fill("#ipam" + v.moved + f, v.orig[f]); await p.click("#ipamSave"); },
    afterWrong: async (p) => { check(/still answer at the same address/.test(await p.$eval("#board", (n) => n.textContent)), "SO-09: the records put right, the devices still clashing: Mason says so"); },
    fix: async (p, v) => {
      for (const f of ["net", "mask", "first", "last", "bc", "gw"]) await p.fill("#ipam" + v.moved + f, v.orig[f]); await p.click("#ipamSave"); await p.waitForTimeout(40);
      check((await p.$$("#ipam fieldset.goodrow")).length === 4, "SO-09: the sheet put right, every block checks out");
      const o = v.orig.net.split(".").map(Number); o[3] += 2; const home = o.join(".");
      if (v.kind === "gear") await swConf(p, v, ["interface vlan 1", "ip address " + home + " " + v.plan.mask]);
      else { await dev(p, "printer"); await p.fill('.devform input[name="ip"]', home); await p.click('.devform button:text-is("Save")'); await dev(p, "pc"); await tab(p, "Printers"); await p.fill('.devform input[name="port"]', home); await p.click('.devform button:text-is("Save")'); }
    },
    proof: async (p) => { await dev(p, "pc"); await tab(p, "Printers"); for (let k = 0; k < 2; k++) await p.click('.pane button:text-is("Print a test page")'); }
  }
});

/* the small business's tickets: SSH from a staff PC to the closet switch and the router, the back switch at your laptop's console.
   The logins come off the page, from the business's records on the ticket card */
const bizLogin = async (p, v) => {
  const ssh = await rec(p, "Remote logins (SSH)"), sw = await rec(p, "The closet switch"), sec = await rec(p, "Enable secrets");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), ip = (sw.match(/at (\d+\.\d+\.\d+\.\d+)/) || [])[1], s2 = (sec.match(/both switches (\S+)/) || [])[1];
  check(!!m && m[1] === v.plan.user && m[2] === v.plan.userPw && ip === v.plan.swIp && s2 === v.plan.swSecret, "the business's records on the ticket give the SSH login, the closet switch's address and its enable secret");
  await dev(p, "mgr"); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);   /* records missing from the card: a named failure above, then on with what's typed */
};
/* the router over SSH from the manager's PC, its logins off the card */
const rtLogin = async (p, v) => {
  const ssh = await rec(p, "Remote logins (SSH)"), rt = await rec(p, "The router"), sec = await rec(p, "Enable secrets");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), ip = (rt.match(/at (\d+\.\d+\.\d+\.\d+)/) || [])[1], s1 = (sec.match(/the router (\S+)/) || [])[1];
  check(!!m && ip === v.plan.vlans.staff.gw && s1 === v.plan.rtSecret, "the business's records give the router's address and its enable secret");
  await dev(p, "mgr"); await tab(p, "Command Prompt"); for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s1 || "?"]) await type(p, l);
};
const rtConf = async (p, v, lines, save) => { await rtLogin(p, v); for (const l of ["configure terminal"].concat(lines, ["end"], save === false ? [] : ["copy running-config startup-config", ""], ["exit"])) await type(p, l); };
/* the back switch at your laptop's console: its passwords off the card too */
const bswLogin = async (p, v) => {
  const con = ((await rec(p, "Console passwords")).match(/both switches (\S+)/) || [])[1], sec = ((await rec(p, "Enable secrets")).match(/both switches (\S+)/) || [])[1];
  check(con === v.plan.swConsole && sec === v.plan.swSecret, "the business's records on the ticket give the switches' console password and enable secret");
  await dev(p, "tech"); await tab(p, "Serial terminal"); for (const l of ["", con || "?", "enable", sec || "?"]) await type(p, l);
};
const bswConf = async (p, v, lines, save) => { await bswLogin(p, v); for (const l of ["configure terminal"].concat(lines, ["end"], save === false ? [] : ["copy running-config startup-config", ""], ["disable", "exit"])) await type(p, l); };
const bizConf = async (p, v, lines, save) => { await bizLogin(p, v); for (const l of ["configure terminal"].concat(lines, ["end"], save === false ? [] : ["copy running-config startup-config", ""], ["exit"])) await type(p, l); };
Object.assign(PLAN, {
  "SB-01": {
    look: async (p, v) => {
      /* the business as the work orders left it, drawn as they draw it: your laptop in the back room on the back switch's console, every name clear, every run routed, in both fonts */
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "SB-01's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "SB-01's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      const BK = (await import("../js/net/business.js")).BUSINESS_ROOM_BOX.back;
      const lap = await p.$eval('#plan [data-d="tech"] rect.tile', (r) => { const b = r.getBBox(), m = r.getCTM(), s = r.ownerSVGElement.getCTM(); const x = b.x + b.width / 2, y = b.y + b.height / 2; const q = s.inverse().multiply(m); return [q.a * x + q.c * y + q.e, q.b * x + q.d * y + q.f]; }).catch(() => [0, 0]);
      check(lap[0] > BK[0] && lap[0] < BK[2] && lap[1] > BK[1] && lap[1] < BK[3], "SB-01's floor plan: your laptop is drawn in the back room, where it is (" + lap.map(Math.round) + ")");
      await planBothFonts(p, "SB-01"); await dysClear(p, "SB-01"); await p.click("#vLog"); await p.waitForTimeout(40);
      await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /all");
      const ipc = await term(p), staffNet = v.plan.vlans.staff.net.replace(/0$/, "");
      check(/DHCP Enabled[ .]*: Yes/.test(ipc) && ipc.indexOf("Address. . . . . . . . . . . : " + staffNet) < 0 && (v.kind === "guest" ? ipc.indexOf(v.plan.vlans.guest.net.replace(/0$/, "")) >= 0 : /169\.254\./.test(ipc)), "SB-01 " + v.kind + ": ipconfig /all on the PC: DHCP, and not a staff address");
      await type(p, "ping " + v.printer); check(/Packets: Sent = 4, Received = 0|Destination host unreachable|Request timed out/.test(await term(p)) && !/Reply from [\d.]+: bytes/.test((await term(p)).split("ping " + v.printer).pop()), "SB-01: the PC gets no reply from the printer");
      await bizLogin(p, v);
      await type(p, "show interfaces status"); check(new RegExp("^Gi0/1\\s+\\S+\\s+connected\\s+" + v.vlan + "\\s", "m").test(await term(p)), "SB-01: show interfaces status over SSH: Gi0/1 connected in VLAN " + v.vlan);
      await type(p, "show interfaces gi0/1 switchport"); check(new RegExp("Access Mode VLAN: " + v.vlan + " ").test(await term(p)), "SB-01: show interfaces gi0/1 switchport names the VLAN it's in");
      await type(p, "show vlan brief"); await type(p, "exit");
      check(/Connection to \S+ closed|C:\\Users\\[^>]+>\s*$/.test(await term(p)), "SB-01: exit leaves the switch, back at the manager's PC's prompt");
      const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(["ipc", "dhcpyes", "noprint", "status", "swport", "vlans"].every((x) => ev.indexOf(x) >= 0), "SB-01: the notebook has the PC's address, DHCP, no printer, the port's VLAN three ways (" + ev + ")");
    },
    wrong: async (p, v) => { await bizConf(p, v, ["interface gi0/1", "switchport access vlan " + v.plan.vlans.staff.id], false); await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    afterWrong: async (p) => { check(/hasn't saved it/.test(await p.$eval("#board", (n) => n.textContent)), "SB-01: fixed but not saved: Mason says it isn't saved"); },
    fix: async (p, v) => { await bizConf(p, v, ["interface gi0/1", "switchport access vlan " + v.plan.vlans.staff.id]); await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },
    proof: async (p) => { const ip = await rec(p, "The printer"); await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + ip.split(",")[0]); }
  },
  /* SB-02: a VLAN taken out of a switch; each variant through its own device and switch */
  "SB-02": (() => {
    const onSw = (p, v, lines, save) => v.sw === "bsw" ? bswConf(p, v, lines, save) : bizConf(p, v, lines, save);
    const radio = async (p) => { await dev(p, "guest"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Turn Wi-Fi off")'); await p.waitForTimeout(40); await p.click('.pane button:text-is("Turn Wi-Fi on")'); await p.waitForTimeout(40); };
    const again = async (p, v) => { if (v.kind === "staff") { await dev(p, "bpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); } if (v.kind === "guest") await radio(p); };
    return {
      look: async (p, v) => {
        const staff = v.kind === "staff";
        if (staff) { await dev(p, "bpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig"); check(/169\.254\./.test(await term(p)), "SB-02 staff: the back PC is on 169.254"); }
        else if (v.kind === "printers") { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); await p.waitForTimeout(40); check(/didn't print|nothing came out|couldn't|not/i.test(await p.$eval(".pane", (n) => n.textContent)), "SB-02 printers: the test page doesn't print");
          await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); check(/Received = 0/.test((await term(p)).split("ping " + v.printer).pop()), "SB-02 printers: no reply from the printer");
          await p.click("#tStep"); await p.waitForTimeout(60); check(/Nothing on that network answers/.test(await p.$eval("#steps", (n) => n.textContent)), "SB-02 printers: Step through shows the router's ARP for the printer going unanswered"); await p.click("#tLive"); }
        else { await radio(p); const w = await p.$eval(".pane", (n) => n.textContent); check(/169\.254\.[\d.]+ \(it gave itself this: no address came\)/.test(w) && /No internet/.test(w), "SB-02 guest: the visitor's phone joins and gets 169.254, no internet"); }
        if (v.sw === "bsw") await bswLogin(p, v); else await bizLogin(p, v);
        await type(p, "show vlan brief"); const vb = (await term(p)).split("show vlan brief").pop();
        check(/VLAN Name\s+Status\s+Ports/.test(vb) && !new RegExp("^" + v.vlan + "\\s", "m").test(vb), "SB-02 " + v.kind + ": show vlan brief on the " + v.sw + " has no VLAN " + v.vlan);
        await type(p, "show interfaces trunk"); check(/Vlans allowed and active in management domain/.test(await term(p)), "SB-02: show interfaces trunk");
        if (v.kind !== "guest") { await type(p, "show interfaces " + (staff ? "gi0/1" : "gi0/3") + " switchport"); check(new RegExp("Access Mode VLAN: " + v.vlan + " \\(Inactive\\)").test(await term(p)), "SB-02: the port's VLAN is Inactive"); }
        await type(p, staff ? "disable" : "exit"); if (staff) await type(p, "exit");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("vlans") >= 0 && ev.indexOf("trunk") >= 0 && ev.indexOf(staff ? "apipa" : v.kind === "guest" ? "phone" : "noprint") >= 0, "SB-02: the notebook has the symptom, the missing VLAN and the trunk (" + ev + ")");
      },
      wrong: async (p, v) => { await onSw(p, v, ["vlan " + v.vlan]); await again(p, v); },
      afterWrong: async (p) => { check(/the switch's own name for it/.test(await p.$eval("#board", (n) => n.textContent)), "SB-02: the VLAN back with the switch's own name: Mason says the records name it otherwise"); },
      fix: async (p, v) => { const vl = await p.$$eval("#officeRecs dt", (l) => l.map((x) => x.textContent + "=" + x.nextElementSibling.textContent)), row = vl.find((x) => / VLAN=/.test(x) && x.split("=")[1].split(" · ")[0] === String(v.vlan));
        check(!!row, "SB-02: the records' VLAN plan has VLAN " + v.vlan + " (" + row + ")");
        const nm = row && (row.split(" · ")[1] || "").replace(/^named /, ""); check(nm === v.vname, "SB-02: the records name the VLAN as it was (" + nm + ")");   /* typed from the card, as a student would */
        await onSw(p, v, ["vlan " + v.vlan, "name " + nm]); await again(p, v); },
      proof: async (p, gw) => { const v = await T(p, () => window.__e4.T.v); if (v.kind === "staff") { await dev(p, "bpc"); await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); } else if (v.kind === "printers") { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); } else await radio(p); }
    };
  })(),
  /* SB-03: a VLAN left off a trunk on the closet switch */
  "SB-03": (() => {
    const radio = async (p) => { await dev(p, "guest"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Turn Wi-Fi off")'); await p.waitForTimeout(40); await p.click('.pane button:text-is("Turn Wi-Fi on")'); await p.waitForTimeout(40); };
    const again = async (p, v) => { if (v.kind === "back") { await dev(p, "bpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); } if (v.kind === "ap") await radio(p); };
    const row = (t, v) => ((t.split("Vlans allowed on trunk").pop().split("\n").find((l) => l.startsWith(v.short.replace("gi", "Gi") + " ")) || "").trim().split(/\s+/)[1] || "");
    return {
      look: async (p, v) => {
        if (v.kind === "back") {
          await dev(p, "bpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig"); check(/169\.254\./.test(await term(p)), "SB-03 back: the back PC is on 169.254");
          await dev(p, "dpc1"); await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); check(/Received = [1-4]/.test((await term(p)).split("ping " + v.printer).pop()), "SB-03 back: the department's PC, on the same back switch, still prints across the router");
        } else if (v.kind === "router") { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); await p.waitForTimeout(40); }
        else { await radio(p); check(/it gave itself this: no address came/.test(await p.$eval(".pane", (n) => n.textContent)), "SB-03 ap: the visitor's phone joins and gets 169.254"); }
        await bizLogin(p, v); await type(p, "show interfaces trunk"); const al = row(await term(p), v);
        check(al && v.lost.every((id) => !al.split(",").some((x) => { const [a, b] = x.split("-").map(Number); return id >= a && id <= (b || a); })), "SB-03 " + v.kind + ": show interfaces trunk: " + v.short + " allows " + al + ", not VLAN " + v.lost.join(" or "));
        await type(p, "show vlan brief"); const vb = (await term(p)).split("show vlan brief").pop(); check(v.lost.every((id) => new RegExp("^" + id + "\\s+\\S+\\s+active", "m").test(vb)), "SB-03: show vlan brief: the VLANs are all still on the closet switch");
        await type(p, "exit");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("trunk") >= 0 && ev.indexOf("vlans") >= 0, "SB-03: the notebook has the trunk's list and the VLANs still there (" + ev + ")");
      },
      wrong: async (p, v) => { if (v.kind === "router") await bizConf(p, v, v.lost.map((id) => "vlan " + id)); else { await bizConf(p, v, ["interface " + v.short, "switchport trunk allowed vlan all"]); await again(p, v); } },
      afterWrong: async (p) => { const v = await T(p, () => window.__e4.T.v); if (v.kind !== "router") check(/has no use for/.test(await p.$eval("#board", (n) => n.textContent)), "SB-03: the trunk opened to every VLAN: Mason says it carries what the far end has no use for"); },
      fix: async (p, v) => {   /* the VLANs of what stopped, read off the card's VLAN plan, as a student would */
        const rows = await p.$$eval("#officeRecs dt", (l) => l.map((x) => [x.textContent, x.nextElementSibling.textContent])), want = { back: ["Staff VLAN", "Cameras' VLAN"], ap: ["Guests' VLAN"], router: ["Printers' VLAN"] }[v.kind];
        const ids = want.map((w) => { const r = rows.find((x) => x[0] === w); return r ? Number(r[1].split(" · ")[0]) : null; });
        check(ids.join(",") === v.lost.join(","), "SB-03 " + v.kind + ": the card's VLAN plan gives the VLANs that stopped (" + ids + ")");
        await bizConf(p, v, ["interface " + v.short, "switchport trunk allowed vlan add " + ids.join(",")]); await again(p, v); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); if (v.kind === "back") { await dev(p, "bpc"); await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); } else if (v.kind === "router") { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); } else await radio(p); }
    };
  })(),
  /* SB-04: a DHCP pool handing out the wrong gateway; the router over SSH from the manager's PC, its logins off the card */
  "SB-04": (() => {
    const radio = async (p) => { await dev(p, "guest"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Turn Wi-Fi off")'); await p.waitForTimeout(40); await p.click('.pane button:text-is("Turn Wi-Fi on")'); await p.waitForTimeout(40); };
    const again = async (p, v) => { for (const id of v.devs) { if (id === "guest") await radio(p); else { await dev(p, id); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); } } };
    return {
      look: async (p, v) => {
        if (v.kind === "guest") { await dev(p, "guest"); await tab(p, "Wi-Fi"); const w = await p.$eval(".pane", (n) => n.textContent); check(/Connected to/.test(w) && /No internet/.test(w), "SB-04 guest: the visitor's phone is connected, with no internet"); }
        else {
          await dev(p, v.devs[0]); await tab(p, "Command Prompt"); await type(p, "ipconfig");
          check(new RegExp("Default Gateway[ .]*: " + v.wrong.replace(/\./g, "\\.")).test(await term(p)), "SB-04 " + v.kind + ": ipconfig on a PC that restarted gives the wrong gateway, " + v.wrong);
          await type(p, "ping " + v.gw); check(/Received = [1-4]/.test((await term(p)).split("ping " + v.gw).pop()), "SB-04: the router's own address on its VLAN answers");
          await type(p, "ping " + v.printer); const pr = (await term(p)).split("ping " + v.printer).pop(); check(!/Reply from [\d.]+: bytes/.test(pr) && /Destination host unreachable|transmit failed/.test(pr), "SB-04: nothing past its own network does (Windows counts its own 'Destination host unreachable' as received)");
        }
        await rtLogin(p, v); await type(p, "show running-config");
        check(new RegExp("ip dhcp pool " + v.pool + "\\n[^!]*default-router " + v.wrong.replace(/\./g, "\\.")).test(await term(p)), "SB-04: show running-config on the router: the " + v.pool + " pool's default router is " + v.wrong);
        await type(p, "exit");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("pool") >= 0 && ev.indexOf(v.kind === "guest" ? "phone" : "ipc") >= 0, "SB-04: the notebook has what the devices were handed and the pool that handed it (" + ev + ")");
      },
      wrong: async (p, v) => { await rtConf(p, v, ["ip dhcp pool " + v.pool, "default-router " + v.gw], false); await again(p, v); },
      afterWrong: async (p) => { check(/hasn't saved it/.test(await p.$eval("#board", (n) => n.textContent)), "SB-04: the pool put right but not saved: Mason says so"); },
      fix: async (p, v) => {   /* the VLAN's gateway read off the card's VLAN plan, as a student would */
        const rows = await p.$$eval("#officeRecs dt", (l) => l.map((x) => [x.textContent, x.nextElementSibling.textContent])), std = ["Staff VLAN", "Guests' VLAN", "Cameras' VLAN", "Printers' VLAN", "Native VLAN", "Parking VLAN", "VLAN 1"];
        const r = v.kind === "staff" ? rows.find((x) => x[0] === "Staff VLAN") : v.kind === "guest" ? rows.find((x) => x[0] === "Guests' VLAN") : rows.find((x) => / VLAN$/.test(x[0]) && std.indexOf(x[0]) < 0);
        const gw = r ? r[1].split("gateway ").pop() : null; check(gw === v.gw, "SB-04 " + v.kind + ": the card's VLAN plan gives the VLAN's gateway (" + gw + ")");
        await rtConf(p, v, ["ip dhcp pool " + v.pool, "default-router " + gw]); await again(p, v); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); if (v.kind === "guest") { await dev(p, "mgr"); await dev(p, "guest"); await tab(p, "Wi-Fi"); } else { await dev(p, v.devs[0]); await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); } }
    };
  })(),
  /* SB-05: the router's default route wrong; the provider's gateway off the card */
  "SB-05": {
    look: async (p, v) => {
      await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); check(!/Reply from 8\.8\.8\.8: bytes/.test((await term(p)).split("ping 8.8.8.8").pop()), "SB-05: the PC gets nothing from the internet");
      await type(p, "ping " + v.printer); check(/Reply from [\d.]+: bytes/.test((await term(p)).split("ping " + v.printer).pop()), "SB-05: the PC reaches the printer across the router");
      await type(p, "tracert 8.8.8.8"); check(new RegExp("1\\s+.*" + v.plan.vlans.staff.gw.replace(/\./g, "\\.")).test((await term(p)).split("tracert 8.8.8.8").pop()), "SB-05: tracert gets as far as the router");
      const prov = await rec(p, "The provider"), gw = (prov.match(/their gateway (\S+)/) || [])[1]; check(gw === v.gw, "SB-05: the records give the provider's gateway (" + prov + ")");
      await rtLogin(p, v); await type(p, "show ip route"); check(v.wrong ? new RegExp("Gateway of last resort is " + v.wrong.replace(/\./g, "\\.")).test(await term(p)) : /Gateway of last resort is not set/.test(await term(p)), "SB-05 " + v.kind + ": show ip route on the router");
      await type(p, "ping " + gw); check(/Success rate is 100 percent/.test((await term(p)).split("ping " + gw).pop()), "SB-05: the router reaches the provider's gateway on its own network");
      await type(p, "exit");
      const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(["noweb", "inside", "tracert", "route"].every((x) => ev.indexOf(x) >= 0), "SB-05: the notebook has the internet dead, the inside fine, tracert stopping, the router's routes (" + ev + ")");
    },
    wrong: async (p, v) => { await rtConf(p, v, (v.wrong ? ["no ip route 0.0.0.0 0.0.0.0 " + v.wrong] : []).concat(["ip route 0.0.0.0 0.0.0.0 " + v.gw]), false); },
    afterWrong: async (p) => { check(/hasn't saved it/.test(await p.$eval("#board", (n) => n.textContent)), "SB-05: the route put right but not saved: Mason says so"); },
    fix: async (p, v) => { await rtConf(p, v, (v.wrong ? ["no ip route 0.0.0.0 0.0.0.0 " + v.wrong] : []).concat(["ip route 0.0.0.0 0.0.0.0 " + v.gw])); },
    proof: async (p) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "tracert 8.8.8.8"); }
  },
  /* SB-06: NAT's inside and outside the wrong way round */
  "SB-06": {
    look: async (p, v) => {
      await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); check(!/Reply from 8\.8\.8\.8: bytes/.test((await term(p)).split("ping 8.8.8.8").pop()), "SB-06: the PC gets nothing from the internet");
      await dev(p, "dpc1"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); check(/Reply from 8\.8\.8\.8: bytes/.test((await term(p)).split("ping 8.8.8.8").pop()) === (v.kind === "sub"), "SB-06 " + v.kind + ": the department gets out only when only the staff VLAN is wrong");
      await rtLogin(p, v); await type(p, "ping 8.8.8.8"); check(/Success rate is 100 percent/.test((await term(p)).split("ping 8.8.8.8").pop()), "SB-06: the router itself reaches the internet");
      await type(p, "show ip nat translations"); await type(p, "show running-config");
      const run = await term(p), blk = (n) => ((run.split("interface " + n + "\n").pop() || "").split("!")[0]);
      check(/ip nat (inside|outside)/.test(blk("GigabitEthernet0/0")), "SB-06: show running-config shows the provider port's NAT role");
      await type(p, "exit");
      const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(["noweb", "rtrok", "xlate", "run"].every((x) => ev.indexOf(x) >= 0), "SB-06: the notebook has the PC cut off, the router getting out, the translations and the interfaces' roles (" + ev + ")");
    },
    wrong: async (p, v) => { await rtConf(p, v, Object.keys(v.roles).flatMap((n) => ["interface " + n, "ip nat " + v.roles[n]]), false); },
    afterWrong: async (p) => { check(/hasn't saved it/.test(await p.$eval("#board", (n) => n.textContent)), "SB-06: the roles put right but not saved: Mason says so"); },
    fix: async (p, v) => { await rtConf(p, v, Object.keys(v.roles).flatMap((n) => ["interface " + n, "ip nat " + v.roles[n]])); },
    proof: async (p) => { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); }
  },
  /* SB-07: a VLAN left out of NAT's list */
  "SB-07": (() => {
    const radio = async (p) => { await dev(p, "guest"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Turn Wi-Fi off")'); await p.waitForTimeout(40); await p.click('.pane button:text-is("Turn Wi-Fi on")'); await p.waitForTimeout(40); };
    const lines = (v) => ["no access-list 1"].concat(v.before.map((k) => "access-list 1 " + k));
    return {
      look: async (p, v) => {
        if (v.kind === "guest") { await dev(p, "guest"); await tab(p, "Wi-Fi"); const w = await p.$eval(".pane", (n) => n.textContent); check(/Connected to/.test(w) && /No internet/.test(w), "SB-07 guest: the visitor is connected, with no internet"); }
        else { await dev(p, v.dev); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); check(!/Reply from 8\.8\.8\.8: bytes/.test((await term(p)).split("ping 8.8.8.8").pop()), "SB-07 " + v.kind + ": that VLAN's PC gets nothing from the internet"); }
        await dev(p, v.kind === "dept" ? "pc" : "dpc1"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); check(/Reply from 8\.8\.8\.8: bytes/.test((await term(p)).split("ping 8.8.8.8").pop()), "SB-07: another VLAN's PC gets out");
        await rtLogin(p, v); await type(p, "show access-lists"); const L = ((await term(p)).split("Standard IP access list 1\n").pop() || "").split(/\n(?=\S)/)[0];
        check(L.indexOf(" " + v.net + " " + v.wild) < 0, "SB-07: show access-lists: list 1 has no line for " + v.net + " " + v.wild);
        await type(p, "exit");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("list") >= 0 && ev.indexOf("others") >= 0 && ev.indexOf(v.kind === "guest" ? "phone" : "noweb") >= 0, "SB-07: the notebook has the VLAN cut off, another getting out, and NAT's list (" + ev + ")");
      },
      wrong: async (p, v) => { await rtConf(p, v, lines(v), false); if (v.kind === "guest") await radio(p); },
      afterWrong: async (p) => { check(/hasn't saved it/.test(await p.$eval("#board", (n) => n.textContent)), "SB-07: the list put right but not saved: Mason says so"); },
      fix: async (p, v) => {   /* every network the list should name is on the card's VLAN plan, as a student would read it */
        const card = (await p.$$eval("#officeRecs dd", (l) => l.map((x) => x.textContent))).join("\n"), nets = v.before.filter((k) => /^permit /.test(k)).map((k) => k.split(" ")[1]);
        check(nets.every((n) => card.indexOf(" · " + n + "/") >= 0 || card.indexOf(n + "/24") >= 0), "SB-07 " + v.kind + ": the card gives every network the list names (" + nets + ")");
        await rtConf(p, v, lines(v)); if (v.kind === "guest") await radio(p); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); if (v.kind === "guest") { await dev(p, "mgr"); await dev(p, "guest"); await tab(p, "Wi-Fi"); } else { await dev(p, v.dev); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); } }
    };
  })(),
  /* SB-08: a native VLAN mismatch on the back trunk; the back switch's console logs it */
  "SB-08": (() => {
    const onSw8 = (p, v, sw, lines, save) => sw === "bsw" ? bswConf(p, v, lines, save) : bizConf(p, v, lines, save);
    const port = (sw) => sw === "msw" ? "interface gi0/23" : "interface gi0/24";
    const again = async (p, v) => { for (const id of v.devs) { await dev(p, id); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); } };
    return {
      look: async (p, v) => {
        await dev(p, v.devs[0]); await tab(p, "Command Prompt"); await type(p, "ipconfig"); check(/169\.254\./.test(await term(p)), "SB-08 " + v.kind + ": the PC that lost its network is on 169.254");
        await bswLogin(p, v); check(/%LLDP-4-NATIVE_VLAN_MISMATCH: Native VLAN mismatch discovered on GigabitEthernet0\/24/.test(await term(p)), "SB-08: the back switch's console logs the native VLAN mismatch as it wakes");
        await type(p, "show interfaces trunk"); check(new RegExp("Gi0/24\\s+on\\s+802\\.1q\\s+trunking\\s+" + (v.end === "bsw" ? v.vlan : v.native)).test(await term(p)), "SB-08: show interfaces trunk on the back switch gives its native VLAN");
        await type(p, "disable"); await type(p, "exit");
        await bizLogin(p, v); await type(p, "show interfaces trunk"); check(new RegExp("Gi0/23\\s+on\\s+802\\.1q\\s+trunking\\s+" + (v.end === "msw" ? v.vlan : v.native)).test(await term(p)), "SB-08: and on the closet switch"); await type(p, "exit");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(["apipa", "log", "trunkb", "trunkc"].every((x) => ev.indexOf(x) >= 0), "SB-08: the notebook has the PC cut off, the mismatch logged, and both ends' natives (" + ev + ")");
      },
      wrong: async (p, v) => { await onSw8(p, v, v.far, [port(v.far), "switchport trunk native vlan " + v.vlan]); await again(p, v); },
      afterWrong: async (p) => { check(/a VLAN in use, untagged/.test(await p.$eval("#board", (n) => n.textContent)), "SB-08: the other end matched to it: Mason says a VLAN in use now crosses untagged"); },
      fix: async (p, v) => { const nat = Number((await rec(p, "Native VLAN")).split(" · ")[0]); check(nat === v.native, "SB-08: the card gives the native VLAN (" + nat + ")");   /* read off the card, as a student would */
        await onSw8(p, v, v.end, [port(v.end), "switchport trunk native vlan " + nat]); await again(p, v); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, v.devs[0]); await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); }
    };
  })(),
  /* SB-09: the trunk between the switches never forms */
  "SB-09": (() => {
    const ends = (v) => v.kind === "auto-auto" ? ["msw", "bsw"] : v.kind === "access-closet" ? ["msw"] : ["bsw"];
    const port = (sw) => sw === "msw" ? "interface gi0/23" : "interface gi0/24";
    const set = async (p, v, mode, save) => { for (const sw of ends(v)) { if (sw === "bsw") await bswConf(p, v, [port(sw), "switchport mode " + mode], save); else await bizConf(p, v, [port(sw), "switchport mode " + mode], save); } };
    const again = async (p) => { for (const id of ["bpc", "dpc1", "dpc2"]) { await dev(p, id); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); } };
    return {
      look: async (p, v) => {
        await dev(p, "bpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig"); check(/169\.254\./.test(await term(p)), "SB-09: the back PC is on 169.254");
        await bswLogin(p, v); await type(p, "show interfaces gi0/24 switchport"); const b = (await term(p)).split("show interfaces gi0/24 switchport").pop(); await type(p, "disable"); await type(p, "exit");
        await bizLogin(p, v); await type(p, "show interfaces gi0/23 switchport"); const c = (await term(p)).split("show interfaces gi0/23 switchport").pop(); await type(p, "exit");
        check(/Operational Mode: static access/.test(b + c) && (v.kind !== "auto-auto" || /Administrative Mode: dynamic auto/.test(b)), "SB-09 " + v.kind + ": show interfaces switchport at the two ends: an end runs as an access port");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("apipa") >= 0 && ev.indexOf("mode") >= 0, "SB-09: the notebook has the back PC cut off and an end's modes (" + ev + ")");
      },
      wrong: async (p, v) => { await set(p, v, "dynamic desirable"); await again(p); },
      afterWrong: async (p) => { check(/still negotiating/.test(await p.$eval("#board", (n) => n.textContent)), "SB-09: an end left negotiating: Mason says the records set both ends to trunk outright"); },
      fix: async (p, v) => { await set(p, v, "trunk"); await again(p); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, "bpc"); await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); }
    };
  })(),
  /* SB-10: a router subinterface tagged for the wrong VLAN; each VLAN's tag, gateway and block read off the card */
  "SB-10": (() => {
    const radio = async (p) => { await dev(p, "guest"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Turn Wi-Fi off")'); await p.waitForTimeout(40); await p.click('.pane button:text-is("Turn Wi-Fi on")'); await p.waitForTimeout(40); };
    const again = async (p, v) => { if (v.kind === "guest") await radio(p); if (v.kind === "swap") { for (const id of ["dpc1", "dpc2"]) { await dev(p, id); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); } await radio(p); } };
    const mask = (len) => [0, 1, 2, 3].map((i) => (0xffffffff << (32 - len) >>> (24 - i * 8)) & 255).join(".");
    /* a VLAN's row on the card: its tag, its gateway (the router's address on it) and its block's length */
    const card = async (p, v, k) => { const rows = await p.$$eval("#officeRecs dt", (l) => l.map((x) => [x.textContent, x.nextElementSibling.textContent])), std = ["Staff VLAN", "Guests' VLAN", "Cameras' VLAN", "Printers' VLAN", "Native VLAN", "Parking VLAN", "VLAN 1"];
      const r = k === "dept" ? rows.find((x) => / VLAN$/.test(x[0]) && std.indexOf(x[0]) < 0) : rows.find((x) => x[0] === { printers: "Printers' VLAN", guest: "Guests' VLAN" }[k]);
      if (!r) return null; const f = r[1].split(" · "); return { id: Number(f[0]), gw: r[1].split("gateway ").pop(), len: Number((f.find((x) => /\/\d+$/.test(x)) || "/24").split("/")[1]) }; };
    return {
      look: async (p, v) => {
        if (v.kind === "printers") { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); await p.waitForTimeout(40); check(/didn't print|nothing came out|couldn't|not/i.test(await p.$eval(".pane", (n) => n.textContent)), "SB-10 printers: the test page doesn't print");
          await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); check(/Reply from 8\.8\.8\.8: bytes/.test((await term(p)).split("ping 8.8.8.8").pop()), "SB-10 printers: the internet works"); }
        else if (v.kind === "guest") { await radio(p); check(/it gave itself this: no address came/.test(await p.$eval(".pane", (n) => n.textContent)), "SB-10 guest: the visitor's phone joins and gets 169.254"); }
        else {
          await dev(p, "dpc1"); await tab(p, "Command Prompt"); await type(p, "ipconfig"); const G = await card(p, v, "guest");
          check(new RegExp("IPv4 Address[ .]*: " + G.gw.replace(/\.\d+$/, ".").replace(/\./g, "\\.")).test(await term(p)), "SB-10 swap: a department PC has an address on the guests' network (the card's " + G.gw + ")");
          await radio(p); const D = await card(p, v, "dept"), w = await p.$eval(".pane", (n) => n.textContent); check(w.indexOf(D.gw.replace(/\.\d+$/, ".")) >= 0, "SB-10 swap: the visitor's phone has an address in the department's block");
        }
        await rtLogin(p, v); await type(p, "show ip interface brief"); check(/up\s+up/.test(await term(p)), "SB-10: show ip interface brief on the router");
        for (const k of v.kind === "swap" ? ["dept", "guest"] : [v.kind]) { const c = await card(p, v, k), sub = Object.keys(v.before).find((n) => v.before[n].ip === c.gw);
          await type(p, "show interfaces " + sub); const tag = Number(((await term(p)).split("show interfaces " + sub).pop().match(/Vlan ID\s+(\d+)/) || [])[1]);
          check(sub && tag && tag !== c.id, "SB-10 " + v.kind + ": show interfaces " + sub + " (its address the card's " + k + " gateway) gives VLAN " + tag + ", the card's tag " + c.id); }
        await type(p, "exit");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("tag") >= 0 && ev.indexOf({ printers: "noprint", guest: "phone", swap: "guestaddr" }[v.kind]) >= 0, "SB-10: the notebook has the symptom and the wrong tag (" + ev + ")");
      },
      wrong: async (p, v) => {   /* swap: the department's put right, the guests' left untagged; otherwise the tag back, its address gone with the old one */
        if (v.kind === "swap") { const D = await card(p, v, "dept"); await rtConf(p, v, ["interface " + v.gs, "no encapsulation dot1Q", "interface " + v.ds, "encapsulation dot1Q " + D.id, "ip address " + D.gw + " " + mask(D.len)]); }
        else { const c = await card(p, v, v.kind); await rtConf(p, v, ["interface " + v.sub, "encapsulation dot1Q " + c.id]); }
        await again(p, v); },
      fix: async (p, v) => {
        if (v.kind === "swap") { const D = await card(p, v, "dept"), G = await card(p, v, "guest");
          check(D.gw === v.before[v.ds].ip && G.gw === v.before[v.gs].ip && mask(D.len) === v.before[v.ds].mask, "SB-10 swap: the card gives both gateways and the department's block");
          await rtConf(p, v, ["interface " + v.gs, "no encapsulation dot1Q", "interface " + v.ds, "encapsulation dot1Q " + D.id, "ip address " + D.gw + " " + mask(D.len), "interface " + v.gs, "encapsulation dot1Q " + G.id, "ip address " + G.gw + " " + mask(G.len)]); }
        else { const c = await card(p, v, v.kind); check(c.id === v.vlan && c.gw === v.before[v.sub].ip && mask(c.len) === v.before[v.sub].mask, "SB-10 " + v.kind + ": the card gives the VLAN's tag, gateway and block (" + JSON.stringify(c) + ")");
          await rtConf(p, v, ["interface " + v.sub, "encapsulation dot1Q " + c.id, "ip address " + c.gw + " " + mask(c.len)]); }
        await again(p, v); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); if (v.kind === "printers") { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); } else if (v.kind === "guest") await radio(p); else { await dev(p, "dpc1"); await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); } }
    };
  })(),
  /* SB-11: a pool with nothing left to lend; the router's pools read over SSH */
  "SB-11": (() => {
    const radio = async (p) => { await dev(p, "guest"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Turn Wi-Fi off")'); await p.waitForTimeout(40); await p.click('.pane button:text-is("Turn Wi-Fi on")'); await p.waitForTimeout(40); };
    const again = async (p, v) => { if (v.kind === "guest") await radio(p); else { await dev(p, v.devs[0]); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); } };
    const left = (t, pool) => { const o = (t.split("Pool " + pool + " :")[1] || "").split("Pool ")[0], n = (k) => Number((o.match(new RegExp(k + "\\s+: (\\d+)")) || [])[1]); return n("Total addresses") - n("Excluded addresses") - n("Leased addresses"); };
    return {
      look: async (p, v) => {
        if (v.kind === "guest") { await radio(p); check(/it gave itself this: no address came/.test(await p.$eval(".pane", (n) => n.textContent)), "SB-11 guest: the visitor's phone joins and gets 169.254"); }
        else { await dev(p, v.devs[0]); await tab(p, "Command Prompt"); await type(p, "ipconfig"); check(/169\.254\./.test(await term(p)), "SB-11 " + v.kind + ": the PC that asked last is on 169.254");
          const o = v.kind === "staff" ? "pc" : "dpc1"; await dev(p, o); await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); check(/Received = [1-4]/.test((await term(p)).split("ping " + v.printer).pop()), "SB-11 " + v.kind + ": the one that asked first works"); }
        await rtLogin(p, v); await type(p, "show ip dhcp pool"); const t = (await term(p)).split("show ip dhcp pool").pop();
        check(left(t, v.pool) <= 0, "SB-11 " + v.kind + ": show ip dhcp pool: " + v.pool + " has nothing left to lend");
        await type(p, "show running-config"); const rc = (await term(p)).split("show running-config").pop();
        if (v.kind === "guest") check(new RegExp("ip dhcp pool " + v.pool + "\\n[^!]*lease infinite").test(rc), "SB-11 guest: the pool lends for ever");
        else check(rc.indexOf("ip dhcp excluded-address " + v.line + "\n") >= 0, "SB-11 " + v.kind + ": show running-config has the added exclusion");
        if (v.kind === "guest") { await type(p, "show ip dhcp binding"); check(((await term(p)).match(/Infinite\s+Automatic/g) || []).length > 200, "SB-11 guest: the market's phones, lent for ever"); }
        await type(p, "exit");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("pool") >= 0 && ev.indexOf("run") >= 0 && ev.indexOf(v.kind === "guest" ? "phone" : "apipa") >= 0, "SB-11: the notebook has the symptom, the pool's count and the line that did it (" + ev + ")");
      },
      wrong: async (p, v) => { if (v.kind === "guest") await rtConf(p, v, ["do clear ip dhcp binding *"]); else await rtConf(p, v, ["no ip dhcp excluded-address " + v.line], false); await again(p, v); },   /* guest: let go, still lending for ever; otherwise put right, unsaved */
      afterWrong: async (p) => { const v = await T(p, () => window.__e4.T.v); check(new RegExp(v.kind === "guest" ? "lends its addresses for ever" : "hasn't saved it").test(await p.$eval("#board", (n) => n.textContent)), "SB-11 " + v.kind + ": Mason says what's still wrong"); },
      fix: async (p, v) => {
        if (v.kind === "guest") await rtConf(p, v, ["ip dhcp pool " + v.pool, "lease 1", "exit", "do clear ip dhcp binding *"]);
        else { await rtLogin(p, v); await type(p, "show running-config"); const rc = (await term(p)).split("show running-config").pop(), lines = (rc.match(/^ip dhcp excluded-address .+$/gm) || []);   /* the line the router never had, found among the exclusions as a student would */
          const odd = lines.map((l) => l.replace("ip dhcp excluded-address ", "")).find((x) => x === v.line); check(!!odd && lines.length === v.before.length + 1, "SB-11 " + v.kind + ": show running-config lists the exclusions, the added one among them (" + lines.length + ")"); await type(p, "exit");
          await rtConf(p, v, ["no ip dhcp excluded-address " + odd]); }
        await again(p, v); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); if (v.kind === "guest") await radio(p); else { await dev(p, v.devs[0]); await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); } }
    };
  })(),
  /* SB-12: an access list that blocks far more than it should; the router's lists read over SSH, to the end */
  "SB-12": (() => {
    const radio = async (p) => { await dev(p, "guest"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Turn Wi-Fi off")'); await p.waitForTimeout(40); await p.click('.pane button:text-is("Turn Wi-Fi on")'); await p.waitForTimeout(40); };
    const lastLine = (t, list) => { const blk = (t.split("IP access list " + list + "\n")[1] || "").split(/\n(?=\S)/)[0].trim().split("\n"); return (blk[blk.length - 1] || "").trim(); };
    return {
      look: async (p, v) => {
        if (v.kind === "guest") { await radio(p); const w = await p.$eval(".pane", (n) => n.textContent); check(/No internet/.test(w) && !/it gave itself this/.test(w), "SB-12 guest: the visitor's phone gets an address and no internet"); }
        else if (v.kind === "dept") { await dev(p, "dpc1"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); check(/Received = 0/.test((await term(p)).split("ping 8.8.8.8").pop()), "SB-12 dept: the department gets nothing back");
          const ip = await T(p, () => window.__e4.T.sim.addr("dpc1").ip); await dev(p, "mgr"); await tab(p, "Command Prompt"); await type(p, "ping " + ip); check(/Received = [1-4]/.test((await term(p)).split("ping " + ip).pop()), "SB-12 dept: the manager's PC still reaches it"); }
        else { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); await p.waitForTimeout(40); check(/didn't print|nothing came out|couldn't|not/i.test(await p.$eval(".pane", (n) => n.textContent)), "SB-12 printers: the test page doesn't print"); }
        await rtLogin(p, v); await type(p, "show interfaces " + v.sub); check(new RegExp((v.kind === "dept" ? "Outgoing" : "Inbound") + "\\s+access list is " + v.list).test(await term(p)), "SB-12 " + v.kind + ": show interfaces " + v.sub + " names the list on it");
        await type(p, "show access-lists"); const last = lastLine((await term(p)).split("show access-lists").pop(), v.list);
        check(last && !/permit ip \S+ (\S+ )?any$/.test(last), "SB-12 " + v.kind + ": " + v.list + " ends \"" + last + "\", then only the unseen deny");
        await type(p, "exit");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("group") >= 0 && ev.indexOf("list") >= 0, "SB-12: the notebook has the list on the subinterface and how it ends (" + ev + ")");
      },
      wrong: async (p, v) => { await rtConf(p, v, ["ip access-list extended " + v.list, "5 permit ip any any"]); if (v.kind === "guest") await radio(p); },   /* a permit ahead of the denies: it works, and isn't the router's way (after a deny it would block as before) */
      afterWrong: async (p) => { const v = await T(p, () => window.__e4.T.v); check(new RegExp(v.kind === "printers" ? "isn't the way the router had it" : "ahead of the denies").test(await p.$eval("#board", (n) => n.textContent)), "SB-12 " + v.kind + ": Mason says the list isn't the router's way"); },
      fix: async (p, v) => {
        if (v.kind === "printers") await rtConf(p, v, ["interface " + v.sub, "no ip access-group " + v.list + " in"]);
        else { const net = v.kind === "guest" ? (await rec(p, "Guests' VLAN")).split(" · ")[2].replace(/\/24$/, "") : null;   /* the guests' network, off the card */
          check(v.kind !== "guest" || net === v.plan.vlans.guest.net, "SB-12 guest: the card gives the guests' network (" + net + ")");
          await rtConf(p, v, ["ip access-list extended " + v.list, v.kind === "guest" ? "permit ip " + net + " 0.0.0.255 any" : "permit ip any any"]); }
        if (v.kind === "guest") await radio(p); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); if (v.kind === "guest") await radio(p); else if (v.kind === "dept") { await dev(p, "dpc1"); await tab(p, "Command Prompt"); await type(p, "ping " + v.printer); } else { await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); } }
    };
  })(),
  /* SB-13: an access list applied the wrong way; which subinterface it's on, and which way, read over SSH */
  "SB-13": (() => {
    const radio = async (p) => { await dev(p, "guest"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Turn Wi-Fi off")'); await p.waitForTimeout(40); await p.click('.pane button:text-is("Turn Wi-Fi on")'); await p.waitForTimeout(40); };
    const fixLines = (v) => v.kind === "guest-out" ? ["interface " + v.gs, "no ip access-group " + v.list + " out", "ip access-group " + v.list + " in"] : v.kind === "dept-in" ? ["interface " + v.ds, "no ip access-group " + v.list + " in", "ip access-group " + v.list + " out"] : ["interface " + v.ss, "no ip access-group " + v.list + " out", "interface " + v.ds, "ip access-group " + v.list + " out"];
    return {
      look: async (p, v) => {
        const d1 = await T(p, () => window.__e4.T.sim.addr("dpc1").ip);
        if (v.kind === "guest-out") { await radio(p); const w = await p.$eval(".pane", (n) => n.textContent); check(/No internet/.test(w) && !/it gave itself this/.test(w), "SB-13 guest-out: the visitor's phone gets an address and no internet"); }
        else { await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + d1); check(/Received = [1-4]/.test((await term(p)).split("ping " + d1).pop()), "SB-13 " + v.kind + ": the counter's PC reaches the department's PC"); }
        await rtLogin(p, v); await type(p, "show access-lists"); check(new RegExp("IP access list " + v.list + "\\n").test(await term(p)), "SB-13: the list is still there");
        await type(p, "show running-config"); const rc = (await term(p)).split("show running-config").pop(), m = rc.match(new RegExp("interface (\\S+)\\n[^!]*?ip access-group " + v.list + " (in|out)"));
        check(!!m && (v.kind === "guest-out" ? m[1] === v.gs && m[2] === "out" : !(m[1] === v.ds && m[2] === "out")), "SB-13 " + v.kind + ": show running-config has " + v.list + " on " + (m ? m[1] + " " + m[2] : "nothing"));
        await type(p, "show interfaces " + (m ? m[1] : v.gs)); check(/access list is/.test(await term(p)), "SB-13: show interfaces on that subinterface names the list and its direction");
        await type(p, "exit");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(ev.indexOf("acls") >= 0 && ev.indexOf("run") >= 0 && ev.indexOf(v.kind === "guest-out" ? "phone" : "reach") >= 0, "SB-13: the notebook has the symptom, the list untouched and where it's applied (" + ev + ")");
      },
      wrong: async (p, v) => { await rtConf(p, v, v.kind === "guest-out" ? ["interface " + v.gs, "ip access-group " + v.list + " in"] : ["interface " + v.ds, "ip access-group " + v.list + " out"]); if (v.kind === "guest-out") await radio(p); },   /* the right one added, the wrong one left */
      afterWrong: async (p) => { check(!(await T(p, () => window.__e4.T.fixed)), "SB-13: the right way added with the wrong way left in place doesn't fix it"); },
      fix: async (p, v) => { await rtConf(p, v, fixLines(v)); if (v.kind === "guest-out") await radio(p); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); if (v.kind === "guest-out") await radio(p); else { const d1 = await T(p, () => window.__e4.T.sim.addr("dpc1").ip); await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + d1); } }
    };
  })(),
  "SB-14": (() => {
    const pages = async (p, n) => { await dev(p, "pc"); await tab(p, "Printers"); const seen = []; for (let k = 0; k < n; k++) { await p.click('.pane button:text-is("Print a test page")'); await p.waitForTimeout(40); seen.push(await p.$eval(".pane .res", (x) => x.textContent)); } return seen; };
    /* the printer's address and the printers' network, off the card */
    const card = async (p) => { const pr = await rec(p, "The printer"), vl = await rec(p, "Printers' VLAN"); const ip = (pr.match(/^(\d+\.\d+\.\d+\.\d+)/) || [])[1], m = vl.match(/· (\d+\.\d+\.\d+)\.0\/24 · gateway (\S+)/); return { ip: ip, pre: m ? m[1] + "." : "?", gw: m ? m[2] : "?" }; };
    const panel = async (p, values) => { await dev(p, "printer2"); await p.check('.devform input[name="mode"][value="' + values.mode + '"]'); if (values.mode === "static") { await p.fill('.devform input[name="ip"]', values.ip); await p.fill('.devform input[name="mask"]', "255.255.255.0"); await p.fill('.devform input[name="gw"]', values.gw); } await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40); };
    const arpOf = async (p, ip) => { await type(p, "show ip arp"); return ((await term(p)).split("show ip arp").pop().match(new RegExp("^Internet\\s+" + ip.replace(/\./g, "\\.") + "\\s+\\S+\\s+(\\S+)", "m")) || [])[1]; };
    return {
      look: async (p, v) => {
        /* the label printer isn't in the records: on the floor plan, at the counter, not on the diagram; both drawings clear in both fonts */
        check(!(await p.$('#net [data-d="printer2"]')), "SB-14: the label printer isn't on the logical diagram (it isn't in the records)");
        const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "SB-14's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
        await p.click("#vPhy"); await p.waitForTimeout(60);
        const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "SB-14's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
        const CT = (await import("../js/net/business.js")).BUSINESS_ROOM_BOX.counter;
        const at = await p.$eval('#plan [data-d="printer2"] rect.tile', (r) => { const b = r.getBBox(), m = r.getCTM(), s = r.ownerSVGElement.getCTM(); const x = b.x + b.width / 2, y = b.y + b.height / 2; const q = s.inverse().multiply(m); return [q.a * x + q.c * y + q.e, q.b * x + q.d * y + q.f]; }).catch(() => [0, 0]);
        check(at[0] > CT[0] && at[0] < CT[2] && at[1] > CT[1] && at[1] < CT[3], "SB-14's floor plan: the label printer is drawn at the counter (" + at.map(Math.round) + ")");
        await planBothFonts(p, "SB-14"); await dysClear(p, "SB-14"); await p.click("#vLog"); await p.waitForTimeout(40);
        const c = await card(p); check(c.ip === v.printer, "SB-14: the card gives the printer's address (" + c.ip + ")");
        const two = await pages(p, 2); check(/nothing printed/.test(two[0]) && /: it printed/.test(two[1]), "SB-14: one test page vanishes, the next prints (" + two.join(" | ") + ")");
        await rtLogin(p, v); const m1 = await arpOf(p, c.ip || "?");
        await pages(p, 1); await dev(p, "mgr"); await tab(p, "Command Prompt"); const m2 = await arpOf(p, c.ip || "?");
        check(!!m1 && !!m2 && m1 !== m2, "SB-14: show ip arp on the router gives the printer's address a different hardware address after each page (" + m1 + ", " + m2 + ")");
        await type(p, "show ip dhcp binding"); const b = (await term(p)).split("show ip dhcp binding").pop(), row = (b.match(new RegExp("^" + (c.ip || "?").replace(/\./g, "\\.") + "\\s.*$", "m")) || [""])[0];
        check(v.kind === "pool" ? /Automatic$/.test(row) : v.kind === "reserved" ? /Manual$/.test(row) : row === "", "SB-14 " + v.kind + ": show ip dhcp binding (" + (row || "no lease for the printer's address") + ")");
        await type(p, "exit");
        await dev(p, "printer2"); const lpTxt = await p.$eval(".pane", (n) => n.textContent); check(lpTxt.indexOf(c.ip) >= 0 || (await p.$eval('.devform input[name="ip"]', (n) => n.value)) === c.ip, "SB-14: the label printer's control panel holds the printer's address");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(["nopage", "page", "arp1", "arp2", "lpanel"].every((k) => ev.indexOf(k) >= 0), "SB-14: the notebook has the pages, both hardware addresses and the label printer's panel (" + ev + ")");
      },
      wrong: async (p, v) => { const c = await card(p); if (v.kind === "pool") await panel(p, { mode: "static", ip: c.pre + "40", gw: c.gw }); else if (v.kind === "reserved") { await rtConf(p, v, ["ip dhcp excluded-address " + c.ip]); await panel(p, { mode: "dhcp" }); } else await panel(p, { mode: "dhcp" }); },   /* by hand inside what the pool lends; kept back from a pool a reservation ignores; asking where nothing lends */
      afterWrong: async (p) => { const v = await T(p, () => window.__e4.T.v), m = await p.$eval("#board", (n) => n.textContent); check(!(await T(p, () => window.__e4.T.fixed)) && (v.kind === "pool" ? /fixed address is one the router can lend/.test(m) : /label printer has no address/.test(m)), "SB-14 " + v.kind + ": pages print and it isn't the fix: Mason says why"); },
      fix: async (p, v) => { const c = await card(p); if (v.kind === "static") await panel(p, { mode: "static", ip: c.pre + "30", gw: c.gw }); else { await rtConf(p, v, [v.kind === "pool" ? "ip dhcp excluded-address " + c.ip : "no ip dhcp pool LABEL-PRINTER"]); await panel(p, { mode: "dhcp" }); } },
      proof: async (p) => { await pages(p, 2); }
    };
  })(),
  "SB-15": (() => {
    const look = async (p, v, lines) => { await bizLogin(p, v); for (const l of lines) await type(p, l); const o = await term(p); await type(p, "exit"); return o; };
    const parking = async (p) => (((await rec(p, "Parking VLAN")).match(/^(\d+)/) || [])[1]);
    return {
      look: async (p, v) => {
        check(!(await p.$('#net [data-d="intruder"]')), "SB-15: the unknown laptop isn't on the logical diagram (it isn't in the records)");
        const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "SB-15's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
        await p.click("#vPhy"); await p.waitForTimeout(60);
        const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "SB-15's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
        const CT = (await import("../js/net/business.js")).BUSINESS_ROOM_BOX.counter;
        const at = await p.$eval('#plan [data-d="intruder"] rect.tile', (r) => { const b = r.getBBox(), m = r.getCTM(), s = r.ownerSVGElement.getCTM(); const x = b.x + b.width / 2, y = b.y + b.height / 2; const q = s.inverse().multiply(m); return [q.a * x + q.c * y + q.e, q.b * x + q.d * y + q.f]; }).catch(() => [0, 0]);
        check(at[0] > CT[0] && at[0] < CT[2] && at[1] > CT[1] && at[1] < CT[3], "SB-15's floor plan: the unknown laptop is drawn at the counter (" + at.map(Math.round) + ")");
        await planBothFonts(p, "SB-15"); await dysClear(p, "SB-15"); await p.click("#vLog"); await p.waitForTimeout(40);
        const o = await look(p, v, ["show interfaces trunk", "show interfaces " + v.short.toLowerCase() + " switchport", "show mac address-table"].concat(v.kind === "vlan" ? ["show running-config"] : []));
        check(new RegExp("^" + v.short + "\\s+(auto|desirable)\\s+802\\.1q\\s+trunking", "m").test(o), "SB-15 " + v.kind + ": show interfaces trunk lists " + v.short + " trunking beside the records' trunks");
        check(/Administrative Mode: dynamic (auto|desirable)\nOperational Mode: trunk/.test(o), "SB-15: the port's switchport settings: left to negotiate, running as a trunk");
        const mac = (v.lmac.replace(/[^0-9a-f]/gi, "").toLowerCase().match(/.{4}/g) || []).join(".");
        check((o.match(new RegExp(mac.replace(/\./g, "\\.") + "\\s+DYNAMIC\\s+" + v.short + "\\b", "g")) || []).length >= 4, "SB-15: show mac address-table has the laptop's hardware address in every VLAN on its port");
        await dev(p, "intruder"); await tab(p, "Physical"); await p.click('.cabs button:text-is("Look at the plug")');
        check(/locked/i.test(await p.$eval(".pane", (n) => n.textContent)), "SB-15: the laptop's Physical tab: locked, its owner gone");
        const ev = await T(p, () => window.__e4.T.evidence.map((e) => e.id)); check(["trunk", "swport", "macs", "look"].concat(v.kind === "vlan" ? ["run"] : []).every((k) => ev.indexOf(k) >= 0), "SB-15: the notebook has the trunk, the port's settings, the laptop in every VLAN and its cable (" + ev + ")");
      },
      wrong: async (p, v) => { await bizConf(p, v, ["interface " + v.short.toLowerCase(), "shutdown"]); },   /* shut, still left to negotiate */
      afterWrong: async (p) => { check(/still left to negotiate/.test(await p.$eval("#board", (n) => n.textContent)), "SB-15: the port shut and still left to negotiate: Mason says so"); },
      fix: async (p, v) => { const k = await parking(p); check(k === String(v.plan.vlans.parking.id), "SB-15: the card gives the parking VLAN"); await bizConf(p, v, ["interface " + v.short.toLowerCase(), "switchport mode access", "switchport access vlan " + (k || "?"), "shutdown"]); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await look(p, v, ["show interfaces trunk"]); }
    };
  })()
});

/* the campus's tickets: the logins off Rafiki's records on the card, SSH from another desk PC on the same switch */
const campOther = (v) => ({ acc1: "sd1", acc2: "bn1", acc3: "mgr" })[v.sw];
const campLogin = async (p, v) => {
  const ssh = await rec(p, "Remote logins (SSH)"), sws = await rec(p, "The switches"), sec = await rec(p, "Enable secret");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), host = v.plan.sw[v.sw].host, ip = (sws.match(new RegExp(host + " (\\d+\\.\\d+\\.\\d+\\.\\d+)")) || [])[1], s2 = (sec.match(/^(\S+)/) || [])[1];
  check(!!m && m[1] === v.plan.user && m[2] === v.plan.userPw && ip === v.plan.sw[v.sw].ip && s2 === v.plan.secret, "Rafiki's records on the ticket give the SSH login, the " + v.swName + "'s address and the enable secret");
  await dev(p, campOther(v)); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);
};
/* CP-02: SSH from the desk that can't get out to the layer 3 switch that stops its traffic (its own gateway), every value off the card */
const cp02Login = async (p, v) => {
  const ssh = await rec(p, "Remote logins (SSH)"), sws = await rec(p, "The switches"), sec = await rec(p, "Enable secret");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), host = v.dev === "anxc" ? v.plan.annex.core.host : v.plan.sw[v.dev].host, ip = (sws.match(new RegExp(host + " (\\d+\\.\\d+\\.\\d+\\.\\d+)")) || [])[1], s2 = (sec.match(/^(\S+)/) || [])[1];
  check(!!m && ip === v.swIp && s2 === v.plan.secret, "CP-02: Rafiki's records on the ticket give the SSH login, " + v.swName + "'s address and the enable secret");
  await dev(p, v.pc); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);
};
const cp02Conf = async (p, v, lines) => { await cp02Login(p, v); for (const l of ["configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l); };
/* CP-03: the floor's VLAN and gateway off the card; SSH to distribution switch 1 from a desk on another floor */
const cp03Vlan = async (p, v) => {
  const label = { svc: "Service desk VLAN", bench: "Bench VLAN", office: "Office VLAN", train: "Training VLAN" }[v.kind], row = await rec(p, label), m = row.match(/^(\d+) · named \S+ · \S+ · gateway (\S+)$/);
  check(!!m && +m[1] === v.vid && m[2] === v.gw, "CP-03: Rafiki's records give the floor's VLAN and its gateway (" + row + ")");
  return { id: m ? m[1] : "?", gw: m ? m[2] : "?" };
};
const cp03Login = async (p, v) => {
  const ssh = await rec(p, "Remote logins (SSH)"), sws = await rec(p, "The switches"), sec = await rec(p, "Enable secret");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), ip = (sws.match(new RegExp(v.plan.sw.dist1.host + " (\\d+\\.\\d+\\.\\d+\\.\\d+)")) || [])[1], s2 = (sec.match(/^(\S+)/) || [])[1];
  await dev(p, v.other); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);
};
const cp03Conf = async (p, v, lines) => { await cp03Login(p, v); for (const l of ["configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l); };
/* CP-04: the flagged VLAN off the card (the brief names it in words); SSH from the service desk to either distribution switch */
const cp04Vlan = async (p, v) => {
  const label = { svc: "Service desk VLAN", bench: "Bench VLAN", office: "Office VLAN", train: "Training VLAN" }[v.vk], row = await rec(p, label), m = row.match(/^(\d+) · /);
  check(!!m && +m[1] === v.vid, "CP-04: Rafiki's records give the flagged VLAN's number (" + row + ")");
  return m ? m[1] : "?";
};
const cp04Login = async (p, v, which) => {
  const ssh = await rec(p, "Remote logins (SSH)"), sws = await rec(p, "The switches"), sec = await rec(p, "Enable secret");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), ip = (sws.match(new RegExp(v.plan.sw[which].host + " (\\d+\\.\\d+\\.\\d+\\.\\d+)")) || [])[1], s2 = (sec.match(/^(\S+)/) || [])[1];
  await dev(p, "sd1"); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);
};
const cp04Conf = async (p, v, lines) => { await cp04Login(p, v, "dist1"); for (const l of ["configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l); };
/* CP-05: the edge router by SSH from the desk, its address and internet port off the card */
const cp05Wan = async (p, v) => { const row = await rec(p, "The edge router"), m = row.match(/its internet port \((Gi\S+)\)/); check(!!m && "GigabitEthernet" + m[1].slice(2) === v.wan, "CP-05: Rafiki's records name the edge router's internet port (" + row + ")"); return m ? m[1] : "?"; };
const cp05Login = async (p, v) => {
  const ssh = await rec(p, "Remote logins (SSH)"), row = await rec(p, "The edge router"), sec = await rec(p, "Enable secret");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), ip = (row.match(/by SSH at (\d+\.\d+\.\d+\.\d+)/) || [])[1], s2 = (sec.match(/^(\S+)/) || [])[1];
  check(ip === v.edgeIp, "CP-05: Rafiki's records give the edge router's SSH address");
  await dev(p, v.pc); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);
};
const cp05Conf = async (p, v, lines) => { await cp05Login(p, v); for (const l of ["configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l); };
/* CP-06: the flagged VLAN off the card; SSH from the service desk to distribution switch 1 or the access switch */
const cp06Vlan = async (p, v) => { const row = await rec(p, v.label), m = row.match(/^(\d+) · /); check(!!m && +m[1] === v.vid, "CP-06: Rafiki's records give the flagged VLAN's number (" + row + ")"); return m ? m[1] : "?"; };
const cp06Login = async (p, v, which) => {
  const ssh = await rec(p, "Remote logins (SSH)"), sws = await rec(p, "The switches"), sec = await rec(p, "Enable secret");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), ip = (sws.match(new RegExp(v.plan.sw[which].host + " (\\d+\\.\\d+\\.\\d+\\.\\d+)")) || [])[1], s2 = (sec.match(/^(\S+)/) || [])[1];
  await dev(p, "sd1"); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);
};
const cp06Conf = async (p, v, lines) => { await cp06Login(p, v, v.sw); for (const l of ["configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l); };
const cp07Conf = async (p, v, which, lines) => { await cp04Login(p, v, which); for (const l of ["configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l); };
/* CP-10: SSH from the other desk on the floor (it still has its address) to either distribution switch */
const cp10Login = async (p, v, which) => {
  const ssh = await rec(p, "Remote logins (SSH)"), sws = await rec(p, "The switches"), sec = await rec(p, "Enable secret");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), ip = (sws.match(new RegExp(v.plan.sw[which].host + " (\\d+\\.\\d+\\.\\d+\\.\\d+)")) || [])[1], s2 = (sec.match(/^(\S+)/) || [])[1];
  await dev(p, v.other); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);
};
const cp10Conf = async (p, v, which, lines) => { await cp10Login(p, v, which); for (const l of ["configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l); };
/* CP-11: SSH from a classroom PC to the Annex core (its own gateway), the address off the card */
const cp11Login = async (p, v) => {
  const ssh = await rec(p, "Remote logins (SSH)"), sws = await rec(p, "The switches"), sec = await rec(p, "Enable secret");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), ip = (sws.match(new RegExp(v.plan.annex.core.host + " (\\d+\\.\\d+\\.\\d+\\.\\d+)")) || [])[1], s2 = (sec.match(/^(\S+)/) || [])[1];
  await dev(p, v.pc); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);
};
/* CP-15: SSH to the 2F access switch from the manager's PC (the bench is cut off), everything read off the card */
const cp15Login = async (p) => {
  const ssh = await rec(p, "Remote logins (SSH)"), sws = await rec(p, "The switches"), sec = await rec(p, "Enable secret");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), ip = (sws.match(/RIT-ACC-2F (\d+\.\d+\.\d+\.\d+)/) || [])[1], s2 = (sec.match(/^(\S+)/) || [])[1];
  await dev(p, "mgr"); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);
};
const cp15Bounce = async (p, v) => { await cp15Login(p); for (const l of ["configure terminal"].concat(v.ports.flatMap((n) => ["interface gi0/" + n, "shutdown", "no shutdown"]), ["end", "exit"])) await type(p, l); };
const cp11Conf = async (p, v, lines) => { await cp11Login(p, v); for (const l of ["configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l); };
/* CP-12: SSH from the manager's PC (it works) to the file server, its login off the card */
const cp12Login = async (p, v) => {
  const row = await rec(p, "The servers"), m = row.match(/^(\S+) (\d+\.\d+\.\d+\.\d+) \(the file server and the DHCP server\).* log in as (\S+), password (\S+)$/);
  check(!!m && m[2] === v.srv, "CP-12: Rafiki's records give the file server's address and login");
  await dev(p, "mgr"); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[3] : "?") + "@" + (m ? m[2] : "?"), m ? m[4] : "?"]) await type(p, l);
};
/* CP-13: the servers' addresses and login off the card; SSH from the manager's PC */
const cp13Srv = async (p) => { const row = await rec(p, "The servers"), m = row.match(/^\S+ (\d+\.\d+\.\d+\.\d+) \(the file server.*?· \S+ (\d+\.\d+\.\d+\.\d+) \(the backup server\) · log in as (\S+), password (\S+)$/); check(!!m, "CP-13: Rafiki's records give both servers and their login"); return m ? { fsrv: m[1], bksrv: m[2], user: m[3], pw: m[4] } : { fsrv: "?", bksrv: "?", user: "?", pw: "?" }; };
const cp13Login = async (p, S, which) => { await dev(p, "mgr"); await tab(p, "Command Prompt"); for (const l of ["ssh " + S.user + "@" + S[which], S.pw]) await type(p, l); };
const campConf = async (p, v, lines) => { await campLogin(p, v); for (const l of ["configure terminal"].concat(lines, ["end", "exit"])) await type(p, l); };
Object.assign(PLAN, {
  "CP-01": {
    look: async (p, v) => {
      /* the campus as the work orders left it, drawn as build mode draws it: every name clear, in both fonts */
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-01's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-01's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-01"); await planBothFonts(p, "CP-01");
      await dev(p, v.dev); await tab(p, "Command Prompt"); await type(p, "ipconfig");
      check(/Media disconnected/.test(await term(p)), "CP-01: ipconfig on the " + v.pc + " says Media disconnected");
      await campLogin(p, v);
      for (const l of ["show interfaces status", "show port-security interface gi0/" + v.port, "show port-security address"]) await type(p, l);
      const o = await term(p); await type(p, "exit");
      check(new RegExp("Gi0/" + v.port + "\\s.*err-disabled").test(o) && /Secure-shutdown/.test(o) && o.indexOf(v.visitor) >= 0, "CP-01: over SSH, the " + v.swName + " says the PC's port is err-disabled by port security, the visitor's address the last source");
    },
    wrong: async (p, v) => { await campConf(p, v, ["interface gi0/" + v.port, "no shutdown"]); },   /* opened without shutting it first: still err-disabled */
    fix: async (p, v) => { await campConf(p, v, ["interface gi0/" + v.port, "shutdown", "no shutdown"]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, v.dev); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); }
  },
  "CP-02": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-02's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-02's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-02"); await planBothFonts(p, "CP-02");
      await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "tracert 8.8.8.8");
      check(/reports: Destination net unreachable\./.test(await term(p)), "CP-02 " + v.kind + ": tracert from the " + v.pcName + " stops at its gateway, no route beyond");
      await cp02Login(p, v);
      for (const l of ["show ip ospf neighbor", "show ip protocols", "show ip route"]) await type(p, l);
      const o = (await term(p)).split("show ip ospf neighbor").pop(); await type(p, "exit");
      check(!/FULL/.test(o) && /\(every interface but none\)/.test(o) && /Gateway of last resort is not set/.test(o), "CP-02 " + v.kind + ": over SSH, " + v.swName + " has no neighbours, every interface passive, no gateway of last resort");
    },
    wrong: async (p, v) => { await cp02Conf(p, v, ["router ospf 1", "no passive-interface default"]); },   /* the template off altogether: works, and Mason says why it isn't the fix */
    fix: async (p, v) => { await cp02Conf(p, v, ["router ospf 1"].concat(v.ups.map((n) => "no passive-interface " + n.replace("GigabitEthernet", "gi")))); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); }
  },
  "CP-03": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-03's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-03's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-03"); await planBothFonts(p, "CP-03");
      const V = await cp03Vlan(p, v);
      await dev(p, v.pc); await tab(p, "Command Prompt");
      for (const l of ["ipconfig", "ping " + V.gw, "arp -a"]) await type(p, l);
      const t = await term(p);
      check(new RegExp("Default Gateway[ .]*: " + V.gw.replace(/\./g, "\\.")).test(t) && /Destination host unreachable|Request timed out/.test(t.split("ping " + V.gw).pop()), "CP-03 " + v.kind + ": the " + v.pcName + " has the records' gateway, and nothing answers it");
      await cp03Login(p, v); await type(p, "show standby brief");
      const o = (await term(p)).split("show standby brief").pop(); await type(p, "exit");
      check(new RegExp("^Vl" + V.id + "\\s+" + V.id + "\\s.*Active.*" + v.typo.replace(/\./g, "\\.") + "\\s*$", "m").test(o), "CP-03 " + v.kind + ": show standby brief on distribution switch 1: the floor's group active there at " + v.typo);
    },
    wrong: async (p, v) => { const V = await cp03Vlan(p, v); await cp03Conf(p, v, ["interface vlan " + V.id, "no standby " + V.id]); },   /* distribution switch 1 out of the group: switch 2 answers alone */
    fix: async (p, v) => { const V = await cp03Vlan(p, v); await cp03Conf(p, v, ["interface vlan " + V.id, "standby " + V.id + " ip " + V.gw]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); }
  },
  "CP-04": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-04's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-04's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-04"); await planBothFonts(p, "CP-04");
      const vid = await cp04Vlan(p, v);
      await cp04Login(p, v, "dist2"); await type(p, "show standby brief"); const o2 = (await term(p)).split("show standby brief").pop(); await type(p, "exit");
      await cp04Login(p, v, "dist1"); await type(p, "show standby brief"); await type(p, "show version"); const o1 = (await term(p)).split("show standby brief").pop(); await type(p, "exit");
      check(new RegExp("^Vl" + vid + "\\s+" + vid + "\\s+\\d+\\s+.{2}Active\\s+local", "m").test(o2) && new RegExp("^Vl" + vid + "\\s+" + vid + "\\s+\\d+\\s+.{2}Standby", "m").test(o1) && /uptime is 2 days/.test(o1), "CP-04 " + v.kind + ": switch 2 active for the flagged VLAN, switch 1 standby, up two days");
    },
    wrong: async (p, v) => { const vid = await cp04Vlan(p, v); await cp04Conf(p, v, ["interface vlan " + vid, v.kind === "preempt" ? "standby " + vid + " priority 120" : "standby " + vid + " preempt"]); },   /* the other variant's fix: not this one's */
    fix: async (p, v) => {
      const vid = await cp04Vlan(p, v);
      if (v.kind === "preempt") { await cp04Conf(p, v, ["interface vlan " + vid, "standby " + vid + " preempt"]); return; }
      await cp04Login(p, v, "dist1"); await type(p, "show standby brief"); const o = (await term(p)).split("show standby brief").pop(); await type(p, "exit");   /* the priority the records give every group on switch 1: read off its other lines */
      const pri = ((o.split("\n").find((l) => /^Vl\d+\s+\d+\s+\d+\s+P Active\s+local/.test(l)) || "").match(/^Vl\d+\s+\d+\s+(\d+)/) || [])[1] || "?";
      check(pri === "110", "CP-04: switch 1's priority for its other groups read off show standby brief (" + pri + ")");
      await cp04Conf(p, v, ["interface vlan " + vid, "standby " + vid + " priority " + pri]);
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await cp04Login(p, v, "dist1"); await type(p, "show standby brief"); await type(p, "exit"); }
  },
  "CP-05": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-05's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-05's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-05"); await planBothFonts(p, "CP-05");
      await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "tracert 8.8.8.8");
      check(/reports: Destination net unreachable\./.test(await term(p)), "CP-05 " + v.kind + ": tracert from the " + v.pcName + " turned back at its gateway");
      await cp05Login(p, v); for (const l of ["show ip route", "show running-config"]) await type(p, l);
      const o = (await term(p)).split("show ip route").pop(); await type(p, "exit");
      check(v.kind === "originate" ? /Gateway of last resort is \S+ to network 0\.0\.0\.0/.test(o) && !/default-information originate/.test(o) : /Gateway of last resort is not set/.test(o) && /default-information originate/.test(o), "CP-05 " + v.kind + ": over SSH, the edge router " + (v.kind === "originate" ? "has its default but doesn't announce it" : "has no default of its own"));
    },
    wrong: async (p, v) => { const W = await cp05Wan(p, v); await cp05Conf(p, v, v.kind === "originate" ? ["interface " + W, "ip address dhcp"] : ["router ospf 1", "default-information originate"]); },   /* the other variant's fix */
    fix: async (p, v) => { const W = await cp05Wan(p, v); await cp05Conf(p, v, v.kind === "originate" ? ["router ospf 1", "default-information originate"] : ["interface " + W, "ip address dhcp"]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); }
  },
  "CP-06": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-06's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-06's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-06"); await planBothFonts(p, "CP-06");
      const vid = await cp06Vlan(p, v);
      await cp06Login(p, v, "dist1"); await type(p, "show spanning-tree vlan " + vid); const d = (await term(p)).split("show spanning-tree vlan").pop(); await type(p, "exit");
      await cp06Login(p, v, v.sw); await type(p, "show spanning-tree vlan " + vid); await type(p, "show running-config"); const a = (await term(p)).split("show spanning-tree vlan").pop(); await type(p, "exit");
      check(!/This bridge is the root/.test(d) && /This bridge is the root/.test(a) && new RegExp("spanning-tree vlan " + vid + " priority " + v.prio + "\\b").test(a), "CP-06 " + v.kind + ": over SSH, distribution switch 1 isn't the root, the " + v.swName + " is, with a priority in its configuration");
    },
    wrong: async (p, v) => { const vid = await cp06Vlan(p, v); await cp06Conf(p, v, ["spanning-tree vlan " + vid + " priority 28672"]); },   /* above switch 1, not the default: switch 1 is root again, Mason says why it isn't the fix */
    fix: async (p, v) => { const vid = await cp06Vlan(p, v); await cp06Conf(p, v, ["no spanning-tree vlan " + vid + " priority"]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); const vid = await cp06Vlan(p, v); await cp06Login(p, v, "dist1"); await type(p, "show spanning-tree vlan " + vid); await type(p, "exit"); }
  },
  "CP-07": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-07's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-07's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-07"); await planBothFonts(p, "CP-07");
      const o = {};
      for (const d of ["dist1", "dist2"]) { await cp04Login(p, v, d); await type(p, "show etherchannel summary"); await type(p, "show running-config"); o[d] = (await term(p)).split("show etherchannel summary").pop(); await type(p, "exit"); }
      const bad = ["dist1", "dist2"].filter((d) => !/^1\s+Po1\(SU\)\s+LACP\s+Gi0\/21\(P\)\s+Gi0\/22\(P\)/m.test(o[d]));
      check(bad.length >= 1 && (v.kind === "passive" ? ["dist1", "dist2"].every((d) => /channel-group 1 mode passive/.test(o[d])) : /channel-group 1 mode on/.test(o[v.side])), "CP-07 " + v.kind + ": over SSH, the bundle isn't negotiated with both links at " + bad.join(" and ") + ", the channel-group lines changed");
      v.ends = v.kind === "passive" ? ["dist1", "dist2"] : ["dist1", "dist2"].filter((d) => /channel-group 1 mode on/.test(o[d]));   /* the ends to put back, as read from their configurations */
      /* the members' flags: both passive, every link stands alone (I) at both ends; one end forced on, the other end hears no LACP and its links stand alone */
      const alone = (d) => /Gi0\/21\(I\)/.test(o[d]) && /Gi0\/22\(I\)/.test(o[d]);
      check(v.kind === "passive" ? ["dist1", "dist2"].every(alone) : ["dist1", "dist2"].filter((d) => v.ends.indexOf(d) < 0).every(alone), "CP-07 " + v.kind + ": show etherchannel summary has the links standing alone (I) where LACP gets no answer");
    },
    wrong: async (p, v) => { for (const d of ["dist1", "dist2"]) await cp07Conf(p, v, d, ["interface range gi0/21 - 22", "channel-group 1 mode on"]); },   /* both forced on: up, but not negotiated */
    fix: async (p, v) => { for (const d of v.ends) await cp07Conf(p, v, d, ["interface range gi0/21 - 22", "channel-group 1 mode active"]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await cp04Login(p, v, "dist1"); await type(p, "show etherchannel summary"); await type(p, "exit"); }
  },
  "CP-08": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-08's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-08's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-08"); await planBothFonts(p, "CP-08");
      await cp04Login(p, v, v.side); await type(p, "show etherchannel summary"); await type(p, "show running-config");
      const o = (await term(p)).split("show etherchannel summary").pop(); await type(p, "exit");
      const sus = (o.match(/(Gi0\/2[12])\(s\)/) || [])[1], blk = (n) => ((o.split("interface " + n + "\n")[1] || "").split("!")[0]);
      const mine = blk("GigabitEthernet0/" + (sus || "?").slice(4)), pc = blk("Port-channel1");
      const al = (t) => ((t.match(/allowed vlan (\S+)/) || [])[1] || "").split(","), nat = (t) => (t.match(/native vlan (\d+)/) || [])[1] || "1";
      const miss = al(pc).filter((x) => al(mine).indexOf(x) < 0);
      v.fix8 = miss.length ? "switchport trunk allowed vlan add " + miss.join(",") : nat(mine) !== nat(pc) ? "switchport trunk native vlan " + nat(pc) : null; v.sus8 = sus;
      check(sus === v.short && !!v.fix8, "CP-08 " + v.kind + ": over SSH, " + v.sideName + " shows " + sus + " suspended, its trunk line differing from Port-channel1's (" + v.fix8 + ")");
    },
    wrong: async (p, v) => { await cp07Conf(p, v, v.side, ["interface " + (v.sus8 || "?").toLowerCase(), "shutdown", "no shutdown"]); },   /* bounced: still suspended */
    fix: async (p, v) => { await cp07Conf(p, v, v.side, ["interface " + (v.sus8 || "?").toLowerCase(), v.fix8 || "?"]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await cp04Login(p, v, v.side); await type(p, "show etherchannel summary"); await type(p, "exit"); }
  },
  "CP-09": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-09's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-09's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-09"); await planBothFonts(p, "CP-09");
      await cp04Login(p, v, "dist1"); for (const l of ["show ip ospf neighbor", "show ip protocols", "show running-config"]) await type(p, l);
      const o = (await term(p)).split("show ip ospf neighbor").pop(); await type(p, "exit");
      const mtuIf = (o.match(/interface (GigabitEthernet0\/\d+)\n(?:(?!!)[^\n]*\n)*? ip mtu \d+/) || [])[1], rid = /^ router-id \S+/m.test(o);
      v.fix9 = mtuIf ? ["interface " + mtuIf.replace("GigabitEthernet", "gi"), "no ip mtu"] : rid ? ["router ospf 1", "no router-id"] : null;
      check(!!v.fix9 && (v.kind === "mtu" ? /EXSTART/.test(o) && mtuIf === v.port : (o.match(/FULL/g) || []).length === 1), "CP-09 " + v.kind + ": over SSH, distribution switch 1 shows the neighbour not FULL and the line added (" + (v.fix9 || []).join("; ") + ")");
    },
    wrong: async (p, v) => { await cp07Conf(p, v, "dist1", ["interface " + v.short.toLowerCase(), "shutdown", "no shutdown"]); },   /* bounced: the same again */
    fix: async (p, v) => { await cp07Conf(p, v, "dist1", v.fix9 || ["?"]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await cp04Login(p, v, "dist1"); await type(p, "show ip ospf neighbor"); await type(p, "exit"); }
  },
  "CP-10": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-10's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-10's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-10"); await planBothFonts(p, "CP-10");
      await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "ipconfig /all");
      check(/Autoconfiguration IPv4 Address[ .]*: 169\.254\./.test(await term(p)), "CP-10 " + v.kind + ": the " + v.pcName + " on 169.254");
      const row = await rec(p, v.label), vid = (row.match(/^(\d+) · /) || [])[1], srv = ((await rec(p, "The servers")).match(/^\S+ (\d+\.\d+\.\d+\.\d+) \(the file server and the DHCP server\)/) || [])[1];
      check(+vid === v.vid && srv === v.srv, "CP-10: Rafiki's records give the floor's VLAN and the DHCP server's address");
      await cp10Login(p, v, "dist1"); await type(p, "show running-config"); const o = (await term(p)).split("show running-config").pop(); await type(p, "exit");
      const blk = (o.split("interface Vlan" + vid + "\n")[1] || "").split("!")[0], old = (blk.match(/ip helper-address (\S+)/) || [])[1];
      v.lines10 = ["interface vlan " + vid].concat(old && old !== srv ? ["no ip helper-address " + old] : [], ["ip helper-address " + srv]);
      check(old !== srv, "CP-10 " + v.kind + ": over SSH, distribution switch 1 relays the floor's VLAN " + (old ? "to " + old : "nowhere") + ", not to the DHCP server");
    },
    wrong: async (p, v) => { await cp10Conf(p, v, "dist1", v.lines10); await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },   /* one switch only: the desk gets its address, Mason says the other still doesn't relay */
    fix: async (p, v) => { for (const d of ["dist1", "dist2"]) await cp10Conf(p, v, d, v.lines10); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); await type(p, "ping 8.8.8.8"); }
  },
  "CP-11": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-11's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-11's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-11"); await planBothFonts(p, "CP-11");
      const row = await rec(p, "The fibre between the buildings"), m = row.match(/the Annex core (Gi\S+) (\d+\.\d+\.\d+\.\d+) · mask (\S+),/);
      check(!!m && m[2] === v.ip && m[3] === v.mask, "CP-11: Rafiki's records give the Annex core's end of the fibre (" + row + ")");
      v.ip11 = m ? m[2] + " " + m[3] : "?"; v.if11 = m ? m[1].toLowerCase() : "?";
      await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "tracert " + v.plan.srv.fsrv.ip);
      check(/reports: Destination net unreachable\./.test(await term(p)), "CP-11 " + v.kind + ": tracert from the " + v.pcName + " turned back at the Annex core");
      await cp11Login(p, v); for (const l of ["show ip ospf neighbor", "show running-config"]) await type(p, l);
      const o = (await term(p)).split("show ip ospf neighbor").pop(); await type(p, "exit");
      check(!/FULL/.test(o) && new RegExp("ip address " + (v.badIp || v.ip).replace(/\./g, "\\.") + " " + (v.badMask || v.mask).replace(/\./g, "\\.")).test(o), "CP-11 " + v.kind + ": over SSH, the Annex core has no neighbour, its fibre port not as the records have it");
    },
    wrong: async (p, v) => { await cp11Conf(p, v, ["interface " + v.if11, "shutdown", "no shutdown"]); },
    fix: async (p, v) => { await cp11Conf(p, v, ["interface " + v.if11, "ip address " + v.ip11]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); }
  },
  "CP-12": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-12's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-12's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-12"); await planBothFonts(p, "CP-12");
      await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "ipconfig /all");
      check(/Autoconfiguration IPv4 Address[ .]*: 169\.254\./.test(await term(p)), "CP-12 " + v.kind + ": the " + v.pcName + " on 169.254");
      await cp12Login(p, v); for (const l of ["systemctl status isc-dhcp-server", "journalctl -u isc-dhcp-server -n 12", "dhcpd -t -cf /etc/dhcp/dhcpd.conf"]) await type(p, l);
      const o = (await term(p)).split("systemctl status isc-dhcp-server").pop(); await type(p, "exit");
      check(/Active: failed/.test(o) && /\/etc\/dhcp\/dhcpd\.conf line \d+:/.test(o), "CP-12 " + v.kind + ": over SSH, the DHCP service failed, its log and dhcpd -t naming a line in its file");
      const q = await p.$eval("#tk .q", (n) => n.textContent), m = q.match(/network (\S+)\.0\/24, addresses (\S+) to (\S+), gateway (\S+?)\)/);
      check(!!m && m[1] === v.net, "CP-12: the brief gives the change sheet's network, range and gateway");
      v.sheet12 = m ? { range: m[2] + " " + m[3], gw: m[4] } : null;
    },
    wrong: async (p, v) => { await cp12Login(p, v); await type(p, "sudo systemctl restart isc-dhcp-server"); await type(p, v.plan.srv.pw); await type(p, "exit"); },   /* restarted with the file as it is: fails again */
    fix: async (p, v) => {
      await cp12Login(p, v); await type(p, "sudo nano /etc/dhcp/dhcpd.conf"); await type(p, v.plan.srv.pw);
      const txt = await p.$eval(".term .nano-text", (n) => n.value), S = v.sheet12 || { range: "?", gw: "?" };
      const fixed = txt.replace(/  range [^\n]*\n  option [^\n]*\n\}\n*$/, "  range " + S.range + ";\n  option routers " + S.gw + ";\n}\n");
      check(fixed !== txt, "CP-12: the meeting-room block found at the end of the file in nano");
      await p.fill(".term .nano-text", fixed); await p.press(".term .nano-text", "Control+o"); await p.click(".term .nano-ok"); await p.waitForTimeout(40); await p.press(".term .nano-text", "Control+x"); await p.waitForTimeout(40);
      await type(p, "sudo dhcpd -t -cf /etc/dhcp/dhcpd.conf"); await type(p, "sudo systemctl restart isc-dhcp-server"); await type(p, "systemctl is-active isc-dhcp-server");
      check(/^active$/m.test((await term(p)).split("sudo systemctl restart isc-dhcp-server").pop()), "CP-12: the DHCP service active after the file was put right"); await type(p, "exit");
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); await type(p, "ping 8.8.8.8"); }
  },
  "CP-13": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-13's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-13's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-13"); await planBothFonts(p, "CP-13");
      const S = await cp13Srv(p);
      await cp13Login(p, S, "bksrv"); await type(p, "ip addr show eno2"); const ob = (await term(p)).split("ip addr show eno2").pop(); await type(p, "exit");
      v.bb13 = (ob.match(/inet (\d+\.\d+\.\d+\.\d+)\//) || [])[1];
      check(v.bb13 === v.bb, "CP-13: the backup server's backup address read off ip addr on it (" + v.bb13 + ")");
      await cp13Login(p, S, "fsrv"); for (const l of ["ping -c 2 " + v.bb13, "ping -M do -s 8972 -c 2 " + v.bb13, "ip link show eno2"]) await type(p, l); const of = (await term(p)).split("ping -c 2").pop(); await type(p, "exit");
      check(/2 packets transmitted, 2 received/.test(of) && /2 packets transmitted, 0 received|message too long/.test(of.split("ping -M do")[1] || ""), "CP-13 " + v.kind + ": a plain ping between the servers answered, the big one not");
      /* along the way: each server's backup port, each switch on the path */
      const at = {}; at.fsrv = (of.match(/eno2: .*mtu (\d+)/) || [])[1]; at.bksrv = (ob.match(/eno2: .*mtu (\d+)/) || [])[1];
      for (const sw of ["acc1", "dist1", "acc2"]) { await cp04Login(p, v, sw); await type(p, "show system mtu"); at[sw] = ((await term(p)).split("show system mtu").pop().match(/System Jumbo MTU size is (\d+)/) || [])[1]; await type(p, "exit"); }
      v.low13 = Object.keys(at).filter((k) => at[k] === "1500");
      check(v.low13.length === 1 && v.low13[0] === (v.sw || v.srv), "CP-13 " + v.kind + ": one piece on the path at 1500 (" + JSON.stringify(at) + ")");
      v.S13 = S;
    },
    wrong: async (p, v) => { const k = v.low13[0]; if (/^(fsrv|bksrv)$/.test(k)) { await cp13Login(p, v.S13, k); await type(p, "sudo ip link set eno2 mtu 9000"); await type(p, v.S13.pw); await type(p, "exit"); } else await cp07Conf(p, v, k, ["system mtu jumbo 9000"]); },   /* in effect but not lasting, or saved but not reloaded */
    fix: async (p, v) => {
      const k = v.low13[0];
      if (/^(fsrv|bksrv)$/.test(k)) { await cp13Login(p, v.S13, k); for (const l of ["sudo netplan set ethernets.eno2.mtu=9000", v.S13.pw, "sudo netplan apply", "exit"]) await type(p, l); return; }
      await cp04Login(p, v, k); for (const l of ["configure terminal", "system mtu jumbo 9000", "end", "copy running-config startup-config", "", "reload", "", "exit"]) await type(p, l);
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v), S = await cp13Srv(p); await cp13Login(p, S, "fsrv"); await type(p, "ping -M do -s 8972 -c 3 " + v.bb); await type(p, "exit"); }
  },
  "CP-14": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-14's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-14's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "CP-14"); await planBothFonts(p, "CP-14");
      const row = await rec(p, "The fibre between the buildings"), mod = (row.match(/a (\S+) module at each end/) || [])[1];
      check(mod === "1000BASE-LX", "CP-14: Rafiki's records give the fibre's modules (" + row + ")"); v.mod14 = mod || "?";
      await cp11Login(p, v); for (const l of ["show interfaces status", "show inventory"]) await type(p, l);
      const o = (await term(p)).split("show interfaces status").pop(); await type(p, "exit");
      check(new RegExp("^Gi0\\/25\\s.*" + (v.kind === "sx" ? "notconnect" : "err-disabled"), "m").test(o) && o.indexOf(v.kind === "sx" ? "SFP-1000BASE-SX" : "SFP-10G-SR") >= 0, "CP-14 " + v.kind + ": over SSH, the Annex core's fibre port down, its inventory naming the module in it");
      await dev(p, "anxc"); await tab(p, "Physical"); await p.click('.cabs li:has-text("ibre") button:text-is("Look at the plug")'); await p.waitForTimeout(60);
    },
    /* the SX variant: the LC pair swapped at the Annex end (the near miss on the board); the SFP+ variant: an SX module from the van */
    wrong: async (p, v) => { await dev(p, "anxc"); await tab(p, "Physical"); if (v.kind === "sx") await p.click('.cabs li:has-text("ibre") button:text-is("Swap the LC pair over at this end")'); else await p.click('.phys button:text-is("Swap in a 1000BASE-SX module")'); await p.waitForTimeout(60); },
    fix: async (p, v) => { await dev(p, "anxc"); await tab(p, "Physical"); await p.click('.phys button:text-is("Swap in a ' + v.mod14 + ' module")'); await p.waitForTimeout(60); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); }
  },
  "CP-15": {
    look: async (p, v) => {
      check(!(await p.$('#net [data-d="dsw"]')), "CP-15: the " + v.box + " isn't on the logical diagram (it isn't in the records)");
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "CP-15's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "CP-15's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      const BX = (await import("../js/net/campus.js")).CAMPUS_ROOM_BOX.bench;
      const at = await p.$eval('#plan [data-d="dsw"] rect.tile', (r) => { const b = r.getBBox(), m = r.getCTM(), s = r.ownerSVGElement.getCTM(); const x = b.x + b.width / 2, y = b.y + b.height / 2; const q = s.inverse().multiply(m); return [q.a * x + q.c * y + q.e, q.b * x + q.d * y + q.f]; }).catch(() => [0, 0]);
      check(at[0] > BX[0] && at[0] < BX[2] && at[1] > BX[1] && at[1] < BX[3], "CP-15's floor plan: the " + v.box + " is drawn on the technicians' bench (" + at.map(Math.round) + ")");
      await dysClear(p, "CP-15"); await planBothFonts(p, "CP-15"); await p.click("#vLog"); await p.waitForTimeout(40);
      await cp15Login(p); for (const l of ["show interfaces status", "show interfaces status err-disabled", "show port-security interface gi0/1"]) await type(p, l);
      const o = (await term(p)).split("show interfaces status").slice(1).join("show interfaces status"); await type(p, "exit");
      check(v.ports.every((n) => new RegExp("^Gi0/" + n + "\\s+\\S+\\s+err-disabled\\s+bpduguard", "m").test(o)) && (v.kind === "loop" || /^Gi0\/2\s.*connected/m.test(o)), "CP-15 " + v.kind + ": over SSH, the bench port" + (v.ports.length > 1 ? "s" : "") + " err-disabled, the reason bpduguard");
      check(/Port Status\s+: Secure-down/.test(o) && /Security Violation Count\s+: 0/.test(o), "CP-15: port security says it didn't shut the port");
      await dev(p, "dsw"); await tab(p, "Physical"); await p.click('.cabs li:has-text("2F access switch") button:text-is("Look at the plug") >> nth=0'); await p.waitForTimeout(60);
    },
    /* the port(s) shut and opened with the switch still on the bench: straight back down (the loop's, one at a time: port security) */
    wrong: async (p, v) => { await cp15Bounce(p, v); },
    afterWrong: async (p) => { const v = await T(p, () => window.__e4.T.v), why = await T(p, () => { const sw = window.__e4.T.sim.d.acc2.sw, v = window.__e4.T.v; return v.ports.map((n) => { const r = sw.psRun["GigabitEthernet0/" + n]; return r && r.err ? r.why : null; }); });
      check(why.every((w) => w === (v.kind === "customer" ? "bpduguard" : "psecure")), "CP-15 " + v.kind + ": bounced with the switch still there, the port" + (v.ports.length > 1 ? "s go" : " goes") + " straight back down (" + why.join(", ") + ")"); },
    fix: async (p, v) => {
      await dev(p, "dsw"); await tab(p, "Physical"); await p.click('.phys button:has-text("Take the")'); await p.waitForTimeout(80);
      check(!(await p.$('#devtabs [data-d="dsw"]')) && /Taken away/.test(await p.$eval(".phys", (n) => n.textContent).catch(() => "")), "CP-15: taken away, the " + v.box + " has no device button, and its tab says it's gone");
      await cp15Bounce(p, v);
    },
    proof: async (p) => { await dev(p, "bn1"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); }
  }
});

/* Level 5's tickets: the enterprise, every login and address read off Rafiki's records on the card, typed at the service desk PC */
const entSrv = async (p) => { const row = await rec(p, "The servers"), m = row.match(/^\S+ (\d+\.\d+\.\d+\.\d+) \(the file server.* log in as (\S+), password (\S+)$/); check(!!m, "Rafiki's records give the file server's address and login (" + row.slice(0, 80) + ")"); return m ? { ip: m[1], user: m[2], pw: m[3] } : { ip: "?", user: "?", pw: "?" }; };
const entSrvLogin = async (p) => { const S = await entSrv(p); await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + S.user + "@" + S.ip, S.pw]) await type(p, l); return S; };
const entGear = async (p, host) => {   /* SSH to a switch at the address the records give it, logged in and enabled */
  const ssh = await rec(p, "Remote logins (SSH)"), sws = await rec(p, "The switches"), sec = await rec(p, "Enable secret");
  const m = ssh.match(/^user (\S+) · password (\S+)$/), ip = (sws.match(new RegExp(host + " (\\d+\\.\\d+\\.\\d+\\.\\d+)")) || [])[1], s2 = (sec.match(/^(\S+)/) || [])[1];
  check(!!m && !!ip && !!s2, "Rafiki's records give the SSH login, " + host + "'s address and the enable secret");
  await dev(p, "sd1"); await tab(p, "Command Prompt");
  for (const l of ["ssh " + (m ? m[1] : "?") + "@" + (ip || "?"), m ? m[2] : "?", "enable", s2 || "?"]) await type(p, l);
  return ip;
};
const en01Conf = async (p, v, lines) => { await entGear(p, v.host); for (const l of ["configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l); };
const en01Grep = async (p, v) => { await entSrvLogin(p); await type(p, "grep " + v.src + " /var/log/syslog"); const o = await term(p); await type(p, "exit"); return o.split("grep " + v.src).pop(); };
Object.assign(PLAN, {
  "EN-01": {
    look: async (p, v) => {
      /* the enterprise as its ten work orders left it, on the desk for the first time: every name clear, in both fonts */
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "EN-01's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(60);
      const lp = await labelsClear(p, "plan"); check(lp.n > 0 && !lp.out.length, "EN-01's floor plan: every name clear" + (lp.out.length ? " (" + lp.out.join("; ") + ")" : ""));
      await dysClear(p, "EN-01"); await planBothFonts(p, "EN-01");
      const tl = await rec(p, "Time and logs"); check(tl.indexOf("logging host " + v.fs) >= 0, "EN-01: Rafiki's records say every device logs to the file server (" + tl.slice(0, 90) + ")");
      const sws = await rec(p, "The switches"); check(sws.indexOf(v.host + " " + v.src) >= 0, "EN-01: the records give " + v.swName + "'s address, the one it logs from (" + v.src + ")");
      const g = await en01Grep(p, v), mine = g.split("\n").filter((l) => l.split(" ")[3] === v.src);
      check(mine.length === v.seen.length && mine.every((l) => v.seen.indexOf(l) >= 0), "EN-01 " + v.kind + ": grep on the file server finds only the lines from " + v.swName + " that were there before Friday (" + mine.length + ")");
      await entSrvLogin(p); await type(p, "tail -n 20 /var/log/syslog"); const tail = (await term(p)).split("tail -n 20").pop(); await type(p, "exit");
      check(tail.split("\n").some((l) => /^\d+\./.test(l.split(" ")[3] || "") && l.split(" ")[3] !== v.src), "EN-01: tail on the file server shows the other devices' lines");
      await entGear(p, v.host); await type(p, "show logging"); const sl = (await term(p)).split("show logging").pop(); await type(p, "exit");
      check(v.kind === "host" ? sl.indexOf("Logging to " + v.old) >= 0 && /Trap logging: level informational/.test(sl) : /Trap logging: level warnings/.test(sl) && sl.indexOf("Logging to " + v.fs) >= 0, "EN-01 " + v.kind + ": show logging on " + v.swName + " over SSH says why");
    },
    wrong: async (p) => { const S = await entSrvLogin(p); await type(p, "sudo systemctl restart rsyslog"); await type(p, S.pw); await type(p, "exit"); },   /* the server's end, which was never the problem */
    fix: async (p, v) => { await en01Conf(p, v, v.kind === "host" ? ["no logging host " + v.old, "logging host " + v.fs] : ["logging trap informational"]); },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await en01Grep(p, v); }
  },
  "EN-02": {
    look: async (p, v) => {
      const ln = await labelsClear(p, "net"); check(ln.n > 0 && !ln.out.length, "EN-02's logical diagram: every name and port dot clear" + (ln.out.length ? " (" + ln.out.join("; ") + ")" : ""));
      await entGear(p, v.host); for (const l of ["show clock", "show ntp status", "show ntp associations"]) await type(p, l);
      const o = (await term(p)).split("show clock").pop(); await type(p, "exit");
      check(/^\*\d\d:\d\d:\d\d\.\d+ UTC Mon Mar 1 1993$/m.test(o) && /Clock is unsynchronized/.test(o), "EN-02 " + v.kind + ": over SSH, " + v.swName + "'s clock says 1 March 1993, unsynchronized");
      check(new RegExp("~ " + (v.kind === "server" ? v.typo : v.fs).replace(/\./g, "\\.") + "\\s+\\.INIT\\.").test(o), "EN-02 " + v.kind + ": show ntp associations lists the address it asks, never answered");
      await entSrvLogin(p); await type(p, "cat /etc/chrony/chrony.conf"); const c = (await term(p)).split("cat /etc/chrony/chrony.conf").pop(); await type(p, "exit");
      check(v.kind === "allow" ? /tidied Fri 20 Nov/.test(c) && c.indexOf(v.src.split(".").slice(0, 3).join(".") + ".0/24") < 0 : /^allow \S+\/16$/m.test(c), "EN-02 " + v.kind + ": chrony's file on the file server read over SSH");
    },
    wrong: async (p) => { const S = await entSrvLogin(p); await type(p, "sudo systemctl restart chrony"); await type(p, S.pw); await type(p, "exit"); },   /* chrony restarted with its file as it is */
    fix: async (p, v) => {
      if (v.kind === "server") { await en01Conf(p, v, ["no ntp server " + v.typo, "ntp server " + v.fs]); return; }
      /* the Annex access switch's address off the records, its network allowed in chrony's file, in nano; then chrony restarted */
      const sws = await rec(p, "The switches"), ip = (sws.match(new RegExp(v.host + " (\\d+\\.\\d+\\.\\d+)\\.\\d+")) || [])[1];
      check(!!ip, "EN-02: the records give the Annex access switch's address");
      const S = await entSrvLogin(p); await type(p, "sudo nano /etc/chrony/chrony.conf"); await type(p, S.pw);
      const txt = await p.$eval(".term .nano-text", (n) => n.value), fixed = txt.replace(/(allow \S+\n)(?![\s\S]*allow )/, "$1allow " + ip + ".0/24\n");
      check(fixed !== txt, "EN-02: the allow lines found in nano");
      await p.fill(".term .nano-text", fixed); await p.press(".term .nano-text", "Control+o"); await p.click(".term .nano-ok"); await p.waitForTimeout(40); await p.press(".term .nano-text", "Control+x"); await p.waitForTimeout(40);
      await type(p, "sudo systemctl restart chrony"); await type(p, "sudo chronyc clients"); await type(p, "exit");
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await entGear(p, v.host); await type(p, "show ntp status"); await type(p, "exit"); }
  },
  "EN-03": {
    look: async (p, v) => {
      const mon = await rec(p, "Monitoring (SNMPv3)"), m = mon.match(/^user (\S+) in group (\S+) .* passphrase (\S+) · privacy AES 128, passphrase (\S+) · /);
      check(!!m && m[1] === v.user && m[2] === v.group, "EN-03: Rafiki's records give the monitoring user, its group and both passphrases (" + mon.slice(0, 80) + ")");
      const M = m ? { user: m[1], group: m[2], ap: m[3], xp: m[4] } : { user: "?", group: "?", ap: "?", xp: "?" };
      const sws = await rec(p, "The switches"), ip = (sws.match(new RegExp(v.host + " (\\d+\\.\\d+\\.\\d+\\.\\d+)")) || [])[1] || "?";
      await entSrvLogin(p); const poll = "snmpget -v3 -l authPriv -u " + M.user + " -a SHA -A " + M.ap + " -x AES -X " + M.xp + " " + ip + " sysName.0"; await type(p, poll);
      const o = (await term(p)).split(poll).pop(); await type(p, "exit");
      check({ auth: /Authentication failure/, level: /Unsupported security level/, group: /authorizationError/ }[v.kind].test(o), "EN-03 " + v.kind + ": the poll from the file server comes back with its error");
      await entGear(p, v.host); await type(p, "show snmp user"); await type(p, "show snmp group"); const u = (await term(p)).split("show snmp user").pop(); await type(p, "exit");
      check(new RegExp("User name: " + v.user).test(u) && u.indexOf(M.ap) < 0, "EN-03: show snmp user on " + v.swName + " lists the user, never a passphrase");
    },
    wrong: async (p, v) => { await en01Conf(p, v, ["snmp-server group " + (v.kind === "group" ? v.grp : v.group) + " v3 " + (v.kind === "level" ? "auth" : "priv")]); },   /* a group bent to fit the user: works, and Mason says why it isn't the fix */
    fix: async (p, v) => {
      const mon = await rec(p, "Monitoring (SNMPv3)"), m = mon.match(/^user (\S+) in group (\S+) .* passphrase (\S+) · privacy AES 128, passphrase (\S+) · /) || [];
      const lines = ["no snmp-server user " + m[1] + " " + (v.kind === "group" ? v.grp : m[2]) + " v3", "snmp-server user " + m[1] + " " + m[2] + " v3 auth sha " + m[3] + " priv aes 128 " + m[4]];
      if (v.kind === "group") lines.push("no snmp-server group " + v.grp + " v3 priv"); if (v.kind === "level") lines.push("snmp-server group " + m[2] + " v3 priv");   /* the wrong step's group undone */
      await en01Conf(p, v, lines);
    },
    proof: async (p) => {
      const v = await T(p, () => window.__e4.T.v), mon = await rec(p, "Monitoring (SNMPv3)"), m = mon.match(/^user (\S+) in group (\S+) .* passphrase (\S+) · privacy AES 128, passphrase (\S+) · /) || [];
      const sws = await rec(p, "The switches"), ip = (sws.match(new RegExp(v.host + " (\\d+\\.\\d+\\.\\d+\\.\\d+)")) || [])[1] || "?";
      await entSrvLogin(p); await type(p, "snmpwalk -v3 -l authPriv -u " + m[1] + " -a SHA -A " + m[3] + " -x AES -X " + m[4] + " " + ip + " system"); await type(p, "exit");
    }
  },
  "EN-04": {
    look: async (p, v) => {
      await entSrvLogin(p); await type(p, "tcpdump -n -r " + v.file); const o = (await term(p)).split("reading from file").pop(); await type(p, "exit");
      check(v.kind === "dir" ? o.indexOf("IP " + v.pc + ".") >= 0 && o.indexOf("> " + v.pc + ".") < 0 : o.indexOf(v.pc) < 0, "EN-04 " + v.kind + ": security's capture, read on the file server, holds the wrong thing");
      await entGear(p, v.host); await type(p, "show monitor session " + v.session); await type(p, "show interfaces status"); const m = (await term(p)).split("show monitor session").pop(); await type(p, "exit");
      check(/Destination Ports\s+:/.test(m) && (v.kind === "dir" ? /RX Only/.test(m) : v.kind === "source" ? /Both\s+: Gi0\/2\b/.test(m) : new RegExp("Destination Ports\\s+: Gi0/" + v.spare + "\\b").test(m)), "EN-04 " + v.kind + ": show monitor session on the 1F access switch says why");
    },
    wrong: async (p, v) => { const S = await entSrvLogin(p); await type(p, "sudo tcpdump -i " + v.nic + " -n -c 50 -w " + v.file); await type(p, S.pw); await type(p, "exit"); },   /* a new capture with the session as it is */
    fix: async (p, v) => {
      await en01Conf(p, v, ["no monitor session " + v.session, "monitor session " + v.session + " source interface gi0/" + v.src, "monitor session " + v.session + " destination interface gi0/" + v.dst]);
      const S = await entSrvLogin(p); await type(p, "sudo tcpdump -i " + v.nic + " -n -c 50 -w " + v.file); await type(p, S.pw); await type(p, "exit");
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await entSrvLogin(p); await type(p, "tcpdump -n -r " + v.file); await type(p, "exit"); }
  },
  "EN-05": {
    look: async (p, v) => {
      const br = await rec(p, "The branch (" + v.br + ")"), gw = (br.match(/by SSH at (\d+\.\d+\.\d+\.\d+) from a branch desk/) || [])[1], hq = (br.match(/HQ's edge router \S+ (\d+\.\d+\.\d+\.\d+)/) || [])[1];
      check(gw === v.gw && hq === v.line.hq, "EN-05: Rafiki's records give the branch router's address and the line's addresses (" + br.slice(0, 90) + ")");
      await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "tracert -d " + v.fs);
      const t = (await term(p)).split("tracert -d").pop(); check(!new RegExp("^\\s+2\\s.*" + (hq || "?").replace(/\./g, "\\.") + "$", "m").test(t) && /Trace complete/.test(t), "EN-05 " + v.kind + ": the " + v.pcName + "'s trace to HQ doesn't take the line");
      const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      for (const l of ["ssh " + m[1] + "@" + gw, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "show ip ospf neighbor", "show ip ospf interface brief", "show ip protocols"]) await type(p, l);
      const o = (await term(p)).split("show ip ospf neighbor").pop(); await type(p, "exit");
      check(/Tunnel0/.test(o) && (v.kind === "cost" ? /\b2000\b/.test(o) : v.kind === "area" ? /area 1\b|Area 1\b|\s1\s+10\.\d+\.255\.38/.test(o) : /Passive Interface/.test(o)), "EN-05 " + v.kind + ": over SSH from the branch desk, the branch router's OSPF says why");
    },
    wrong: async (p, v) => { await dev(p, v.pc); await tab(p, "Command Prompt"); const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; for (const l of ["ssh " + m[1] + "@" + v.gw, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "reload", ""]) await type(p, l); },   /* the router restarted from what it saved */
    fix: async (p, v) => {
      await dev(p, v.pc); await tab(p, "Command Prompt"); const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      const lines = v.kind === "passive" ? ["router ospf 1", "no passive-interface " + v.portShort] : v.kind === "area" ? ["router ospf 1", "no network " + v.line.net + " 0.0.0.3 area 1", "network " + v.line.net + " 0.0.0.3 area 0"] : ["interface " + v.portShort, "no ip ospf cost"];
      for (const l of ["ssh " + m[1] + "@" + v.gw, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l);
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, v.pc); await tab(p, "Command Prompt"); await type(p, "tracert -d " + v.fs); }
  },
  "EN-06": {
    look: async (p, v) => {
      await dev(p, "bpc1"); await tab(p, "Command Prompt"); await type(p, "ipconfig /all"); const o = (await term(p)).split("ipconfig /all").pop();
      check(v.kind === "routers" ? new RegExp("Default Gateway[ .]*: " + v.bad.replace(/\./g, "\\.")).test(o) : /Autoconfiguration IPv4 Address[ .]*: 169\.254\./.test(o), "EN-06 " + v.kind + ": ipconfig /all on branch PC 1 shows what it got this morning");
      if (v.kind === "helper") { const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.gw, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "show running-config | include helper", "exit"]) await type(p, l); check((await term(p)).indexOf("ip helper-address " + v.bk) >= 0, "EN-06: the branch router relays to the backup server's address"); }
      else { await entSrvLogin(p); await type(p, "cat /etc/dhcp/dhcpd.conf"); const c = (await term(p)).split("cat /etc/dhcp/dhcpd.conf").pop(); await type(p, "exit"); check(v.kind === "nosub" ? c.indexOf("subnet " + v.net) < 0 : c.indexOf("option routers " + v.bad) >= 0, "EN-06 " + v.kind + ": the DHCP server's file read over SSH"); }
    },
    wrong: async (p) => { for (const d of ["bpc1", "bpc2"]) { await dev(p, d); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); } },   /* the desks asking again, with nothing put right */
    fix: async (p, v) => {
      if (v.kind === "helper") { const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.gw, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "configure terminal", "interface " + v.lanPort, "no ip helper-address " + v.bk, "ip helper-address " + v.fs, "end", "copy running-config startup-config", "", "exit"]) await type(p, l); }
      else {
        const S = await entSrvLogin(p); await type(p, "sudo nano /etc/dhcp/dhcpd.conf"); await type(p, S.pw);
        const txt = await p.$eval(".term .nano-text", (n) => n.value), fixed = v.kind === "routers" ? txt.replace("option routers " + v.bad + ";", "option routers " + v.gw + ";") : txt.replace(/\nhost /, "\nsubnet " + v.net + " netmask 255.255.255.0 {\n  range " + v.net.replace(/0$/, "21") + " " + v.net.replace(/0$/, "254") + ";\n  option routers " + v.gw + ";\n}\n\nhost ");
        check(fixed !== txt, "EN-06: the branch's subnet put right in nano");
        await p.fill(".term .nano-text", fixed); await p.press(".term .nano-text", "Control+o"); await p.click(".term .nano-ok"); await p.waitForTimeout(40); await p.press(".term .nano-text", "Control+x"); await p.waitForTimeout(40);
        await type(p, "sudo dhcpd -t -cf /etc/dhcp/dhcpd.conf"); await type(p, "sudo systemctl restart isc-dhcp-server"); await type(p, "exit");
      }
      for (const d of ["bpc1", "bpc2"]) { await dev(p, d); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); }
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, "bpc2"); await tab(p, "Command Prompt"); await type(p, "ping " + v.fs); }
  },
  "EN-07": {
    look: async (p, v) => {
      const sh = await rec(p, "The repair shop (" + v.shop + ")"), m = sh.match(/user (\S+), password (\S+), enable secret (\S+),/) || [], gw = (sh.match(/by SSH at (\d+\.\d+\.\d+\.\d+) from the shop's counter PC/) || [])[1];
      check(!!m[1] && gw === v.gw, "EN-07: Rafiki's records give the shop router's address and its own logins (" + sh.slice(0, 80) + ")");
      await dev(p, "spc1"); await tab(p, "Command Prompt"); await type(p, "tracert -d " + v.fs);
      for (const l of ["ssh " + m[1] + "@" + gw, m[2], "enable", m[3], "show ip route", "show running-config | include ip route"]) await type(p, l);
      const o = (await term(p)).split("show ip route").pop(); await type(p, "exit");
      check(v.kind === "metric" ? !new RegExp("D EX\\s+" + v.sn.net.replace(/\./g, "\\.")).test(o) : new RegExp("S\\s+" + v.sn.net.replace(/\./g, "\\.") + "/24 \\[" + (v.kind === "floating" ? 120 : 1) + "/0\\]").test(o), "EN-07 " + v.kind + ": the shop router's table, read over SSH from the counter PC");
    },
    wrong: async (p) => { await dev(p, "spc1"); await tab(p, "Command Prompt"); await type(p, "ipconfig /renew"); },   /* the counter asking again: nothing changes */
    fix: async (p, v) => {
      if (v.kind === "metric") {
        const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
        const met = await T(p, () => { const x = JSON.parse(window.__e4.T.v.eig0).redist.ospf.metric; return [x.bw, x.delay, x.rel, x.load, x.mtu].join(" "); });
        await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.brGw, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "configure terminal", "router eigrp " + v.as, "redistribute ospf 1 metric " + met, "end", "copy running-config startup-config", "", "exit"]) await type(p, l);
      } else {
        const sh = await rec(p, "The repair shop (" + v.shop + ")"), m = sh.match(/user (\S+), password (\S+), enable secret (\S+),/) || [];
        await dev(p, "spc1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.gw, m[2], "enable", m[3], "configure terminal", "no ip route " + v.sn.net + " " + v.sn.mask + " " + v.vpn + (v.kind === "floating" ? " 120" : ""), "end", "copy running-config startup-config", "", "exit"]) await type(p, l);
      }
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, "spc1"); await tab(p, "Command Prompt"); await type(p, "ping " + v.fs); }
  },
  "EN-08": {
    look: async (p, v) => {
      const er = await rec(p, "The edge router"), at = (er.match(/by SSH at (\d+\.\d+\.\d+\.\d+)/) || [])[1], bg = await rec(p, "The internet edge (BGP)");
      check(at === v.at && bg.indexOf("AS " + v.G.B.as + ", its end " + v.G.B.peer) >= 0, "EN-08: Rafiki's records give the edge router's address and Provider B's AS and address");
      const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + at, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "show ip bgp summary", "show running-config | section bgp"]) await type(p, l);
      const o = (await term(p)).split("show ip bgp summary").pop(); await type(p, "exit");
      check({ shut: /Idle \(Admin\)/, as: new RegExp("\\s" + v.badAs + "\\s.*Idle"), ip: /Active/ }[v.kind].test(o), "EN-08 " + v.kind + ": show ip bgp summary on the edge router, Provider B's session not established");
    },
    wrong: async (p, v) => { const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.at, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "clear ip bgp *", "exit"]) await type(p, l); },
    fix: async (p, v) => {
      const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [], G = v.G;
      const lines = v.kind === "shut" ? ["no neighbor " + G.B.peer + " shutdown"] : v.kind === "as" ? ["neighbor " + G.B.peer + " remote-as " + G.B.as] : ["no neighbor " + v.badIp, "neighbor " + G.B.peer + " remote-as " + G.B.as];
      await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.at, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "configure terminal", "router bgp " + G.as].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l);
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v), ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.at, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "show ip bgp summary", "exit"]) await type(p, l); }
  },
  "EN-09": {
    look: async (p, v) => {
      await dev(p, "sd1"); await tab(p, "Command Prompt"); await type(p, "tracert -d 8.8.8.8");
      check(new RegExp("\\s" + v.G.B.peer.replace(/\./g, "\\.") + "$", "m").test((await term(p)).split("tracert -d").pop()), "EN-09 " + v.kind + ": the service desk PC's trace to the internet leaves through Provider B");
      const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      for (const l of ["ssh " + m[1] + "@" + v.at, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "show ip bgp"]) await type(p, l);
      const o = (await term(p)).split("show ip bgp").pop(); await type(p, "exit");
      check(new RegExp("\\*>\\s+" + v.G.B.peer.replace(/\./g, "\\.")).test(o), "EN-09: show ip bgp on the edge router has Provider B's default route as the best");
    },
    wrong: async (p, v) => { const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.at, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "clear ip bgp *", "exit"]) await type(p, l); },
    fix: async (p, v) => {
      const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [], G = v.G, bg = await rec(p, "The internet edge (BGP)"), w = (bg.match(/weight (\d+)/) || [])[1];
      const lines = v.kind === "removed" ? ["neighbor " + G.A.peer + " weight " + w] : v.kind === "moved" ? ["no neighbor " + G.B.peer + " weight " + w, "neighbor " + G.A.peer + " weight " + w] : ["no neighbor " + G.B.peer + " weight 300"];
      await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.at, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "configure terminal", "router bgp " + G.as].concat(lines, ["end", "clear ip bgp *", "copy running-config startup-config", "", "exit"])) await type(p, l);
    },
    proof: async (p) => { await dev(p, "fin"); await tab(p, "Command Prompt"); await type(p, "tracert -d 8.8.8.8"); }
  },
  "EN-10": {
    look: async (p, v) => {
      const ws = await rec(p, "The website"), pub = (ws.match(/published at (\d+\.\d+\.\d+\.\d+)/) || [])[1], ip = (ws.match(/ at (\d+\.\d+\.\d+\.\d+) in the screened subnet/) || [])[1];
      check(pub === v.W.web.pub && ip === v.W.web.ip, "EN-10: Rafiki's records give the website's public and own addresses");
      await dev(p, "rlap"); await tab(p, "Command Prompt"); await type(p, "curl -k -I https://" + pub);
      check(/Couldn't connect to server/.test((await term(p)).split("curl -k -I").pop()), "EN-10: from the field laptop, the website's public address doesn't answer");
      await dev(p, "sd1"); await tab(p, "Command Prompt"); await type(p, "curl -k -I https://" + ip);
      check(/200/.test((await term(p)).split("curl -k -I").pop()), "EN-10: from the service desk PC, the web server's own address answers");
      const fw = await rec(p, "The firewall"), fip = (fw.match(/inside address (\d+\.\d+\.\d+\.\d+)/) || [])[1], ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      for (const l of ["ssh " + m[1] + "@" + fip, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "show access-list", "show running-config access-group", "packet-tracer input outside tcp 203.0.113.77 51000 " + ip + " 443"]) await type(p, l);
      const o = (await term(p)).split("show access-list").pop(); await type(p, "exit");
      check(v.kind === "nat" ? /access-group \S+ in interface outside/.test(o) : v.kind === "group" ? /in interface dmz/.test(o) : /eq (http|www)\b/.test(o), "EN-10 " + v.kind + ": the firewall's list and its binding, read over SSH");
    },
    wrong: async (p, v) => { const fw = await rec(p, "The firewall"), fip = (fw.match(/inside address (\d+\.\d+\.\d+\.\d+)/) || [])[1], ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + fip, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "configure terminal", "access-list " + v.W.acl + " extended permit ip any any", "access-group " + v.W.acl + " in interface outside", "end", "exit"]) await type(p, l); },   /* opened to everything: works, and Mason says why it isn't the fix */
    fix: async (p, v) => {
      const W = v.W, ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [], s2 = (sec.match(/^(\S+)/) || [])[1];
      await dev(p, "sd1"); await tab(p, "Command Prompt");
      if (v.kind === "nat") { for (const l of ["ssh " + m[1] + "@" + W.out.edgeIp, m[2], "enable", s2, "configure terminal", "no ip nat inside source static tcp " + W.web.ip + " 80 " + W.web.pub + " 80", "ip nat inside source static tcp " + W.web.ip + " 443 " + W.web.pub + " 443", "end", "copy running-config startup-config", "", "exit"]) await type(p, l); return; }
      const lines = v.kind === "acl" ? ["no access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq http", "access-list " + W.acl + " extended permit tcp any host " + W.web.ip + " eq https"] : ["no access-group " + W.acl + " in interface dmz", "access-group " + W.acl + " in interface outside"];
      for (const l of ["ssh " + m[1] + "@" + W.ins.ip, m[2], "enable", s2, "configure terminal"].concat(lines, ["end", "write memory", "exit"])) await type(p, l);
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, "rlap"); await tab(p, "Command Prompt"); await type(p, "curl -k -I https://" + v.W.web.pub); }
  },
  "EN-11": {
    look: async (p, v) => {
      await dev(p, "sd1"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); check(!/Reply from \S+: bytes=/.test((await term(p)).split("ping 8.8.8.8").pop()), "EN-11: the service desk PC's ping to the internet gets no replies");
      await dev(p, "bpc1"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); check(/Reply from 8\.8\.8\.8: bytes=/.test((await term(p)).split("ping 8.8.8.8").pop()), "EN-11: a branch desk's ping gets replies");
      const fw = await rec(p, "The firewall"), fip = (fw.match(/inside address (\d+\.\d+\.\d+\.\d+)/) || [])[1], ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      check(/inspects ICMP/.test(fw), "EN-11: Rafiki's records say the firewall inspects ICMP");
      await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + fip, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "show running-config policy-map", "show running-config access-group"]) await type(p, l);
      const o = (await term(p)).split("show running-config policy-map").pop(); await type(p, "exit");
      check(v.kind === "inspect" ? !/inspect icmp/.test(o) : /access-group INSIDE-IN in interface inside/.test(o), "EN-11 " + v.kind + ": the firewall's policy and bindings, read over SSH");
    },
    wrong: async (p, v) => { const fw = await rec(p, "The firewall"), fip = (fw.match(/inside address (\d+\.\d+\.\d+\.\d+)/) || [])[1], ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + fip, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "reload", ""]) await type(p, l); },
    fix: async (p, v) => {
      const fw = await rec(p, "The firewall"), fip = (fw.match(/inside address (\d+\.\d+\.\d+\.\d+)/) || [])[1], ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      const lines = v.kind === "inspect" ? ["policy-map global_policy", "class inspection_default", "inspect icmp", "exit", "exit"] : ["no access-group INSIDE-IN in interface inside", "no access-list INSIDE-IN"];
      await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + fip, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "configure terminal"].concat(lines, ["end", "write memory", "exit"])) await type(p, l);
    },
    proof: async (p) => { await dev(p, "fin"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8"); }
  },
  "EN-12": {
    look: async (p, v) => {
      const vr = await rec(p, "The branch's VPN"), key = (vr.match(/pre-shared key (\S+),/) || [])[1];
      check(key === v.V.key, "EN-12: Rafiki's records give the VPN's key, policy and transform set");
      const br = await rec(p, "The branch (" + v.br + ")"), at = (br.match(/or at (\d+\.\d+\.\d+\.\d+)/) || [])[1], ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + at, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "show interfaces Tunnel0", "show crypto isakmp sa", "show ip ospf neighbor"]) await type(p, l);
      const o = (await term(p)).split("show interfaces Tunnel0").pop(); await type(p, "exit");
      check(/line protocol is down/.test(o) && (v.kind === "key" ? /MM_KEY_EXCH/.test(o) : v.kind === "transform" ? /QM_IDLE/.test(o) : true), "EN-12 " + v.kind + ": over SSH by the leased line, the branch router's tunnel down and how far it got");
    },
    wrong: async (p, v) => { const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.brAddr, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "clear crypto isakmp", "exit"]) await type(p, l); },
    fix: async (p, v) => {
      const V = v.V, vr = await rec(p, "The branch's VPN"), key = (vr.match(/pre-shared key (\S+),/) || [])[1], ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      const lines = v.kind === "key" ? ["no crypto isakmp key " + v.badKey + " address " + V.hqPub, "crypto isakmp key " + key + " address " + V.hqPub] : v.kind === "transform" ? ["crypto ipsec transform-set " + V.ts + " esp-aes 256 esp-sha256-hmac", "mode tunnel", "exit"] : ["ip route " + V.hqPub + " 255.255.255.255 " + V.C.peer];
      await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.brAddr, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "configure terminal"].concat(lines, ["end", "copy running-config startup-config", "", "exit"])) await type(p, l);
    },
    proof: async (p) => { const v = await T(p, () => window.__e4.T.v), ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.brAddr, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "show ip ospf neighbor", "exit"]) await type(p, l); }
  },
  /* EN-13: the field technicians' VPN; the firewall by SSH at its inside address, the laptop's Secure client tab, everything off the card */
  "EN-13": (function () {
    const ra = async (p) => { const r = await rec(p, "Remote access (the field laptops)"), m = r.match(/^the secure client to (\S+), group (\S+) · technicians (\S+) \(password (\S+)\)/), b = r.match(/only the campus's block \((\d+\.\d+\.\d+\.\d+)\/16, the list (\S+)\)/), pl = r.match(/the pool (\S+), (\d+\.\d+\.\d+\.\d+) to (\d+\.\d+\.\d+\.\d+)/);
      check(!!m && !!b && !!pl, "EN-13: Rafiki's records give the secure client's gateway, group and login, the split list and the pool (" + r.slice(0, 90) + ")"); return { pub: m && m[1], group: m && m[2], user: m && m[3], pw: m && m[4], campus: b && b[1], list: b && b[2], pool: pl && pl[1], start: pl && pl[2], end: pl && pl[3] }; };
    const fwIn = async (p, lines) => { const fw = await rec(p, "The firewall"), fip = (fw.match(/inside address (\d+\.\d+\.\d+\.\d+)/) || [])[1], ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + fip, m[2], "enable", (sec.match(/^(\S+)/) || [])[1]].concat(lines, ["exit"])) await type(p, l); };
    const reconnect = async (p, R) => { await dev(p, "rlap"); await tab(p, "Secure client"); if (await p.$("#vpnOff")) { await p.click("#vpnOff"); await p.waitForTimeout(60); }
      for (const k of [["server", R.pub], ["group", R.group], ["user", R.user], ["pass", R.pw]]) await p.fill('#win form.devform input[name="' + k[0] + '"]', k[1]);
      await p.click('#win form.devform button[type="submit"]'); await p.waitForTimeout(80); check(/Connected/.test(await p.$eval("#win", (n) => n.textContent)), "EN-13: the Secure client tab says Connected"); };
    return {
      look: async (p, v) => {
        const R = await ra(p); check(R.campus === v.W.campus && R.list === v.R.split, "EN-13: the card's split list is the records' (" + R.campus + ")");
        await dev(p, "rlap"); await tab(p, "Command Prompt"); await type(p, "ipconfig"); await type(p, "tracert -d " + v.fs); const o = (await term(p)).split("ipconfig").pop();
        check(/Ethernet adapter Secure Client:/.test(o) && (v.kind === "pool" ? o.indexOf(v.W.out.ip) >= 0 : /192\.168\.20\.1/.test(o)), "EN-13 " + v.kind + ": the laptop connected; its trace to the file server " + (v.kind === "pool" ? "into the tunnel" : "straight out"));
        await fwIn(p, ["show access-list " + R.list, "show running-config ip local pool"]);
        const f = (await term(p)).split("show access-list").pop(); check(v.kind === "pool" ? f.indexOf(v.svNet.replace(/0$/, "200")) >= 0 : /255\.255\.255\.0/.test(f), "EN-13 " + v.kind + ": the firewall's list and pool, read over SSH");
      },
      wrong: async (p, v) => { await reconnect(p, await ra(p)); },
      fix: async (p, v) => {
        const R = await ra(p), lines = v.kind === "split" ? v.desks.map((n) => "no access-list " + R.list + " standard permit " + n + " 255.255.255.0").concat(["access-list " + R.list + " standard permit " + R.campus + " 255.255.0.0"])
          : v.kind === "mask" ? ["no access-list " + R.list + " standard permit " + R.campus + " 255.255.255.0", "access-list " + R.list + " standard permit " + R.campus + " 255.255.0.0"]
          : ["no ip local pool " + R.pool, "ip local pool " + R.pool + " " + R.start + "-" + R.end + " mask 255.255.255.0"];
        await fwIn(p, ["configure terminal"].concat(lines, ["end", "write memory"])); await reconnect(p, R);
      },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, "rlap"); await tab(p, "Command Prompt"); await type(p, "ping " + v.fs); }
    };
  })(),
  /* EN-14: the cloud database; cloudctl on the file server, SSH from the service desk PC, everything off the card */
  "EN-14": (function () {
    const cl = async (p) => { const r = await rec(p, "The cloud (the ticket system)"), g = (re) => (r.match(re) || [])[1];
      const C = { campus: g(/the campus, (\d+\.\d+\.\d+\.\d+\/16), to the VPN gateway/), vgw: g(/to the VPN gateway (\S+)\)/), rtPriv: g(/\) and (\S+) for \S+ \(the campus to/), rtPub: g(/route tables: (\S+) for/), privSub: g(/\) and \S+ for (\S+) \(the campus to/), sgDb: g(/\) and (\S+) \(the database's port/), sgWeb: g(/security groups: (\S+) \(HTTPS/), web: g(/the servers \S+ \((\d+\.\d+\.\d+\.\d+), public/), db: g(/\) and \S+ \((\d+\.\d+\.\d+\.\d+), no public address/) };
      check(Object.values(C).every(Boolean), "EN-14: Rafiki's records give the cloud's tables, groups, gateway and the servers' addresses (" + JSON.stringify(C).slice(0, 120) + ")"); return C; };
    return {
      look: async (p, v) => {
        const C = await cl(p); check(C.db === v.dbIp && C.vgw === v.P.vgw, "EN-14: the card's database address and VPN gateway are the cloud's");
        await dev(p, "sd1"); await tab(p, "Command Prompt"); await type(p, "ssh ubuntu@" + C.db); await type(p, "ssh ubuntu@" + C.web);
        const o = (await term(p)).split("ssh ubuntu@" + C.db).pop(); check(/Connection timed out/.test(o) && /Permission denied \(publickey\)/.test(o), "EN-14 " + v.kind + ": the database times out, the web front answers");
        await entSrvLogin(p); await type(p, "cloudctl rtb show " + C.rtPriv); await type(p, "cloudctl sg show " + C.sgDb); await type(p, "exit");
        const c = (await term(p)).split("cloudctl rtb show").pop(); check(v.kind === "sg" ? new RegExp("tcp\\s+22\\s+" + C.sgWeb).test(c) : v.kind === "target" ? new RegExp(v.P.igw).test(c) : !new RegExp(C.campus.replace(/\./g, "\\.") + "\\s").test(c.split("Security group")[0]), "EN-14 " + v.kind + ": cloudctl shows it");
      },
      wrong: async (p, v) => { const C = await cl(p); await entSrvLogin(p);
        await type(p, v.kind === "sg" ? "cloudctl sg rule add " + C.sgDb + " --proto tcp --port 22 --source 0.0.0.0/0" : "cloudctl rtb associate " + C.rtPub + " --subnet " + C.privSub); await type(p, "exit"); },
      afterWrong: async (p) => { check(/isn't as the records have it/.test(await p.$eval("#board", (n) => n.textContent)), "EN-14: Mason says the cloud isn't as the records have it"); },
      fix: async (p, v) => {
        const C = await cl(p); await entSrvLogin(p);
        if (v.kind === "sg") { await type(p, "cloudctl sg show " + C.sgDb); const n = ((await term(p)).split("cloudctl sg show").pop().match(new RegExp("^(\\d+)\\s+tcp\\s+22\\s+" + C.sgWeb + "$", "m")) || [])[1]; check(!!n, "EN-14: the web front's SSH rule's number read off cloudctl"); await type(p, "cloudctl sg rule del " + C.sgDb + " " + n); await type(p, "cloudctl sg rule add " + C.sgDb + " --proto tcp --port 22 --source " + C.campus); }
        else { if (v.kind === "target") await type(p, "cloudctl rtb route del " + C.rtPriv + " --dest " + C.campus); await type(p, "cloudctl rtb route add " + C.rtPriv + " --dest " + C.campus + " --target " + C.vgw); }
        await type(p, "exit");
      },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v); await dev(p, "sd1"); await tab(p, "Command Prompt"); await type(p, "ssh ubuntu@" + v.dbIp); }
    };
  })(),
  /* EN-15: the data hall; each switch by SSH at the address the records give, ports from the records' layout */
  "EN-15": (function () {
    const hall = async (p) => { const r = await rec(p, "The data hall (spine and leaf)"), at = {}; for (const m of r.matchAll(/RIT-(SPINE\d|LEAF\d) (\d+\.\d+\.\d+\.\d+)/g)) at[m[1].toLowerCase()] = m[2];
      const up = r.match(/each leaf's port (\d+) to spine switch 1 and port (\d+) to spine switch 2/); check(Object.keys(at).length === 5 && !!up, "EN-15: Rafiki's records give each fabric switch's address and the uplinks' ports"); return { at: at, up: up ? [up[1], up[2]] : [] }; };
    const onSw = async (p, addr, lines) => { const ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || [];
      await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + addr, m[2], "enable", (sec.match(/^(\S+)/) || [])[1]].concat(lines, ["exit"])) await type(p, l); };
    const ports = (H, v) => ({ leaf: "gi0/" + H.up[v.spine === "spine1" ? 0 : 1], spine: "gi0/" + v.leaf.slice(4) });
    return {
      look: async (p, v) => {
        const H = await hall(p), P = ports(H, v); check(H.at[v.leaf] === v.leafAddr && H.at[v.spine] === v.spineAddr, "EN-15: the card's addresses for the leaf and the spine");
        await onSw(p, H.at[v.leaf], ["show ip route", "show ip ospf neighbor", "show ip interface " + P.leaf]);
        const o = (await term(p)).split("show ip route").pop(); check(new RegExp(v.farNet.replace(/\./g, "\\.") + "/24 \\[110/\\d+\\] via [\\d.]+, \\S+\\n(?!\\s+\\[110)").test(o) && (v.kind === "cost" ? (o.match(/FULL\//g) || []).length === 2 : /EXSTART/.test(o)), "EN-15 " + v.kind + ": over SSH, the leaf's one path and its neighbours");
        await onSw(p, H.at[v.spine], ["show ip interface " + P.spine]); check(new RegExp("MTU is " + (v.kind === "spine" ? 9000 : 1500) + " bytes").test((await term(p)).split("show ip interface " + P.spine).pop()), "EN-15 " + v.kind + ": the spine's end of the link");
      },
      wrong: async (p, v) => { const H = await hall(p); await onSw(p, H.at[v.leaf], ["reload", ""]); },
      fix: async (p, v) => { const H = await hall(p), P = ports(H, v), on = v.kind === "spine" ? "spine" : "leaf";
        await onSw(p, H.at[v[on]], ["configure terminal", "interface " + P[on], v.kind === "cost" ? "no ip ospf cost" : "no ip mtu", "end", "copy running-config startup-config", ""]); },
      proof: async (p) => { const v = await T(p, () => window.__e4.T.v), ssh = await rec(p, "Remote logins (SSH)"), sec = await rec(p, "Enable secret"), m = ssh.match(/^user (\S+) · password (\S+)$/) || []; await dev(p, "sd1"); await tab(p, "Command Prompt"); for (const l of ["ssh " + m[1] + "@" + v.leafAddr, m[2], "enable", (sec.match(/^(\S+)/) || [])[1], "show ip route", "exit"]) await type(p, l); }
    };
  })()
});
for (const [id, plan] of Object.entries(PLAN).filter(([k]) => !process.env.ONLY || k === process.env.ONLY || (process.env.ONLY === "tickets-office" && /^SO-/.test(k)) || (process.env.ONLY === "tickets-business" && /^SB-/.test(k)) || (process.env.ONLY === "tickets-campus" && /^CP-\d/.test(k)) || (process.env.ONLY === "tickets-enterprise" && /^EN-\d/.test(k)))) for (const seed of seedsFor(id)) {
  if (!HOME_TICKETS.concat(OFFICE_TICKETS, BUSINESS_TICKETS, CAMPUS_TICKETS, ENTERPRISE_TICKETS).some((d) => d.id === id)) { check(false, id + ": isn't among the built tickets"); continue; }
  let { p, ctx } = await page(id, seed);
  try {   /* a ticket that stops part way (a button missing, a click that times out) is a named failure, and the next ticket still runs */
  const v = await T(p, () => window.__e4.T.v), gw = await T(p, () => { const r = window.__e4.T.sim.d.router; return r ? r.lan.ip : null; });   /* the business has no home or office router: its gateways are in its records */
  check(await T(p, () => window.__e4.T.def.exhibits(window.__e4.T.sim, window.__e4.T.v)), id + " " + seed + ": fault present at load");
  { const card = await p.$eval("#tk", (n) => n.textContent).catch(() => ""); check(card.length > 40 && !/undefined|NaN|\[object/.test(card), id + " " + seed + ": nothing on the ticket card or its records reads undefined" + (/undefined/.test(card) ? " (" + card.slice(Math.max(0, card.indexOf("undefined") - 80), card.indexOf("undefined") + 10) + ")" : "")); }   /* the campus's backup VLAN said "gateway undefined" until 2 December 2026 */
  if (/^SB-|^CP-\d|^EN-\d/.test(id)) check((await T(p, () => window.__e4.T.seed)) === seed, id + " " + seed + ": opens on the business asked for, its fault showing there without moving on to another (" + v.kind + ")");   /* a fault that didn't show would be moved to the next business, and every variant could quietly become one */
  await plan.look(p, v);
  const ev0 = await p.$$eval("#notebook li", (l) => l.length); check(ev0 >= 1, id + " " + seed + ": the notebook recorded evidence (" + ev0 + ")");
  /* the board: rungs as the rule says */
  const wrongs = await T(p, () => window.__e4.T.opts.filter((o) => !o.right).map((o) => o.id));
  for (let k = 0; k < 2; k++) await p.click('[data-opt="' + wrongs[k] + '"]');
  check(!(await p.$("#board .mason-says")), id + ": no help after two wrong picks");
  await p.click('[data-opt="' + wrongs[2] + '"]'); check(/where to look/.test(await p.$eval("#board .mason-says", (n) => n.textContent)), id + ": rung 1 after the third");
  await p.click('[data-opt="' + wrongs[3] + '"]'); check(/the principle/.test(await p.$eval("#board .mason-says", (n) => n.textContent)), id + ": rung 2 after the fourth");
  check((await p.$$("#board .opt.out")).length === 4, id + ": four picks stay red");
  check((await p.$$eval("#board .opt.out", (l) => l.every((x) => /Ruled out/.test(x.textContent) && /\u2715/.test(getComputedStyle(x.querySelector(".otext"), "::before").content) && getComputedStyle(x).boxShadow !== "none"))), id + ": each red pick is marked three ways (words, the cross, the inset rule), never colour alone");
  await p.click('[data-opt="' + wrongs[0] + '"]', { force: true }); check((await p.$$("#board .opt.out")).length === 4 && (await T(p, () => window.__e4.T.wrong)) === 4, id + ": clicking a red pick changes nothing (and doesn't count)");
  await p.click('#board button:text-is("Reset the board")'); check((await p.$$("#board .opt.out")).length === 0, id + ": reset clears the board");
  await p.click('[data-opt="' + wrongs[4] + '"]');
  const live = await p.$$eval("#board .opt:not(.out)", (l) => l.length), why = await p.$$eval("#board .opt .why", (l) => l.map((x) => x.textContent));
  check(live === 2 && why.filter((w) => /Ruled out by Mason: \S/.test(w)).length === 3, id + ": rung 3 leaves two, each strike with its reason (live " + live + ")");
  check(await p.$('[data-opt="right"]:not(.out)') !== null, id + ": the right answer is never struck");
  /* a tempting wrong fix, then the proof: not solved */
  await p.click('[data-opt="right"]'); check(/Fix it at the source/.test(await p.$eval("#board", (n) => n.textContent)), id + ": the fix stage opens");
  await p.click('#board button:text-is("Ask Mason about the fix")'); check(await p.$("#board .mason-says") !== null, id + ": Mason gives a fix hint");
  await plan.wrong(p, v); await plan.proof(p, gw);
  check(!(await T(p, () => window.__e4.T.solved)), id + " " + seed + ": a wrong fix does not solve it");
  if (plan.afterWrong) await plan.afterWrong(p);
  await p.click('#board button:text-is("Put the network back as you found it")');
  check(await T(p, () => window.__e4.T.def.exhibits(window.__e4.T.sim, window.__e4.T.v)), id + ": putting the network back brings the fault back");
  /* the real fix, through the page, then the proof */
  await plan.fix(p, v); await plan.proof(p, gw);
  const solvedNow = await p.$("#board .solved") !== null && /Ticket .* solved/.test(await p.$eval("#board .solved h3", (n) => n.textContent).catch(() => ""));
  check(solvedNow, id + " " + seed + ": solved through the page");
  if (!solvedNow) { await ctx.close(); continue; }   /* the rest needs a solved ticket: record the failure by name, don't crash */
  /* the progress is kept */
  await p.reload(/^EN-\d/.test(id) ? { timeout: 120000 } : /^CP-\d/.test(id) ? { timeout: 15000 } : {}); await p.waitForTimeout(350);   /* a campus ticket rebuilds the campus from every work order: about four seconds */
  check(await p.$("#board .solved") !== null, id + ": still solved after a reload");
  const qtext = await p.$eval('#queue [data-t="' + id + '"]', (n) => n.textContent).catch(() => "(not in the queue)");   /* missing from the queue: a named failure, not a crash */
  check(/Solved 1×|solved 1×/.test(qtext), id + ": the queue counts it solved (" + qtext + ")");
  check(await p.$eval('#queue [data-t="' + id + '"] .st', (n) => getComputedStyle(n).borderTopStyle === "none" && parseFloat(getComputedStyle(n).paddingTop) === 0).catch(() => false), id + ": the solved status is words in the queue, not the summary's box");
  const s1 = await T(p, () => window.__e4.T.seed);
  await p.click('#board button:text-is("Try another one like this")'); await p.waitForTimeout(80);
  check((await T(p, () => window.__e4.T.seed)) !== s1 && !(await T(p, () => window.__e4.T.solved)), id + ": a fresh house, unsolved");
  } catch (e) { check(false, id + " " + seed + ": stopped: " + String(e.message).split("\n")[0]); }
  await ctx.close();
}

/* the small office's tickets on the desk: locked for a fresh student (an office ticket left as current opens HOME-01 instead),
   listed for one who has finished Home; the card and the title say it's the office */
if (!process.env.ONLY || process.env.ONLY === "tickets-office") {
  {
    const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
    await ctx.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify({ current: "SO-01", t: { "SO-01": { seed: 11 } }, solved: {} })); sessionStorage.setItem("seeded", "1"); } });
    const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push("office tickets locked: " + e.message)); await p.goto(base + "index.html"); await p.waitForTimeout(350);
    if (plant) await p.evaluate(plant);
    check((await T(p, () => window.__e4.T.def.id)) === "HOME-01", "office tickets: a fresh student with SO-01 left as current lands on HOME-01 (the level is locked)");
    await p.click('#left [data-level="2"]'); await p.waitForTimeout(60);
    check(!!(await p.$("#lockpanel")) && (await p.$$('#queue [data-t^="SO-"]')).length === 0, "office tickets: for a fresh student the small office's queue is the lock panel, no tickets");
    await ctx.close();
  }
  {
    const { p, ctx } = await page("SO-02", 2025);
    const q = await p.$$eval('#queue [data-t^="SO-"]', (l) => l.map((b) => b.dataset.t + ":" + (b.getAttribute("aria-disabled") === "true" ? "off" : "on")));
    check(q.join(",") === "SO-01:on,SO-02:on,SO-03:on,SO-04:on,SO-05:on,SO-06:on,SO-07:on,SO-08:on,SO-09:on,SO-10:on,SO-11:on,SO-12:on,SO-13:on,SO-14:on,SO-15:on", "office tickets: the level 2 queue lists SO-01 to SO-15 (" + q.join(",") + ")");
    check(/office network/.test(await p.$eval("#tk .from", (n) => n.textContent)) && /Tier 2 · Small office/.test(await p.$eval("#labtitle", (n) => n.textContent)), "office tickets: the card says office network, the title Tier 2 · Small office");
    check(!!(await p.$('#devtabs [data-d="msw"]')) && !!(await p.$('#devtabs [data-d="tech"]')), "office tickets: the managed switch and your laptop have device buttons");
    await ctx.close();
  }
}

/* the small business's tickets on the desk: locked until the small office is finished (a business ticket left as current opens
   HOME-01 instead), listed for one who has; the card, the title, the records, the device buttons, the shelves and the map */
if (!process.env.ONLY || process.env.ONLY === "tickets-business") {
  {
    const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
    const homeOnly = Object.fromEntries(HOME_TICKETS.map((d) => [d.id, 1])), homeJobs = Object.fromEntries(JOBS.filter((d) => !d.free).map((d) => [d.id, 1]));
    await ctx.addInitScript(([so, dn]) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify({ current: "SB-01", t: { "SB-01": { seed: 11 } }, solved: so })); localStorage.setItem("e4-build-v1", JSON.stringify({ j: {}, done: dn })); sessionStorage.setItem("seeded", "1"); } }, [homeOnly, homeJobs]);
    const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push("business tickets locked: " + e.message)); await p.goto(base + "index.html"); await p.waitForTimeout(350);
    if (plant) await p.evaluate(plant);
    check((await T(p, () => window.__e4.T.def.id)) === "HOME-01", "business tickets: a student still on the small office, SB-01 left as current, lands on HOME-01 (the level is locked)");
    await p.click('#left [data-level="3"]'); await p.waitForTimeout(60);
    check(!!(await p.$("#lockpanel")) && (await p.$$('#queue [data-t^="SB-"]')).length === 0, "business tickets: for that student the small business's queue is the lock panel, no tickets");
    await ctx.close();
  }
  {
    const { p, ctx } = await page("SB-01", 2025);
    try {
      const q = await p.$$eval('#queue [data-t^="SB-"]', (l) => l.map((b) => b.dataset.t + ":" + (b.getAttribute("aria-disabled") === "true" ? "off" : "on")));
      check(q.join(",") === BUSINESS_TICKETS.map((d) => d.id + ":on").join(","), "business tickets: the level 3 queue lists the business tickets built (" + q.join(",") + ")");
      check(/^Tier 3 · Small business · tickets/.test(await p.$eval("#queue li.tier", (n) => n.textContent)) && !/on the way|built later/i.test(await p.$eval("#queue", (n) => n.textContent)), "business tickets: the queue's heading says Tier 3 · Small business, and nothing more is coming");
      check(/business network/.test(await p.$eval("#tk .from", (n) => n.textContent)) && /Tier 3 · Small business/.test(await p.$eval("#labtitle", (n) => n.textContent)), "business tickets: the card says business network, the title Tier 3 · Small business");
      check(/^The business's records$/.test(await p.$eval("#officeRecs h4", (n) => n.textContent).catch(() => "")), "business tickets: the card carries the business's records");
      const devs = await p.$$eval("#devtabs button", (l) => l.map((b) => b.dataset.d));
      check(["pc", "mgr", "msw", "bsw", "rtr", "tech", "printer", "ap"].every((d) => devs.indexOf(d) >= 0) && devs.indexOf("router") < 0 && devs.indexOf("hire") < 0, "business tickets: the business's devices have buttons, its own and no others (" + devs.join(" ") + ")");
      const nT = BUSINESS_TICKETS.length, L3 = await p.$eval('#left [data-level="3"]', (n) => n.textContent);
      check(L3 === "Level 3 · Small business0 of " + nT + " ticket" + (nT === 1 ? "" : "s") + ", 0 of 10 work orders done", "business tickets: Level 3 counts its tickets (one ticket, or tickets) and work orders, and says nothing more is coming (" + L3 + ")");
      await p.goto(base + "lab-bench.html"); await p.waitForTimeout(350);
      const shelf = await p.$eval("#left", (n) => n.textContent);
      check(/Small business(?! · locked)/.test(shelf) && !!(await p.$('#left [data-t="SB-01"]')), "business tickets: the troubleshooting shelf lists SB-01 under Small business");
      await p.goto(base + "service-map.html"); await p.waitForTimeout(350);
      await p.click('[data-site="bakery"]'); await p.waitForTimeout(60);
      check(/Tickets at the small business/.test(await p.$eval("#card", (n) => n.textContent)) && !!(await p.$('#card [data-t="SB-01"]')), "business tickets: the map's small business site lists its tickets");
      check(/Site: Small business, /.test(await p.$eval("#labtitle", (n) => n.textContent)), "business tickets: the map's title names the small business's site");
    } catch (e) { check(false, "business tickets: stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }
}

/* the campus's tickets on the desk: locked until the small business is finished (a campus ticket left as current opens HOME-01
   instead), listed for one who has; the card, the title, Rafiki's records, the device buttons, the work orders' titles, the shelves
   and the map */
if (!process.env.ONLY || process.env.ONLY === "tickets-campus" || process.env.ONLY === "campus-desk") {   /* campus-desk: just this block, for the desk's plants */
  {
    const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
    const so = Object.fromEntries(HOME_TICKETS.concat(OFFICE_TICKETS).map((d) => [d.id, 1])), dn = Object.fromEntries(JOBS.filter((d) => !d.free).concat(OFFICE_JOBS).map((d) => [d.id, 1]));
    await ctx.addInitScript(([so, dn]) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify({ current: "CP-01", t: { "CP-01": { seed: 11 } }, solved: so })); localStorage.setItem("e4-build-v1", JSON.stringify({ j: {}, done: dn })); sessionStorage.setItem("seeded", "1"); } }, [so, dn]);
    const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push("campus tickets locked: " + e.message)); await p.goto(base + "index.html"); await p.waitForTimeout(350);
    if (plant) await p.evaluate(plant);
    check((await T(p, () => window.__e4.T.def.id)) === "HOME-01", "campus tickets: a student still on the small business, CP-01 left as current, lands on HOME-01 (the level is locked)");
    await p.click('#left [data-level="4"]'); await p.waitForTimeout(60);
    check(!!(await p.$("#lockpanel")) && (await p.$$('#queue [data-t^="CP-"]')).length === 0, "campus tickets: for that student the campus's queue is the lock panel, no tickets");
    await ctx.close();
  }
  {
    const { p, ctx } = await page("CP-01", 2025);
    p.setDefaultTimeout(15000);
    try {
      await p.click('#left [data-level="4"]').catch(() => {}); await p.waitForTimeout(60);
      const q = await p.$$eval('#queue [data-t^="CP-"]', (l) => l.map((b) => b.dataset.t + ":" + (b.getAttribute("aria-disabled") === "true" ? "off" : "on")));
      check(q.join(",") === CAMPUS_TICKETS.map((d) => d.id + ":on").join(","), "campus tickets: the level 4 queue lists the campus tickets built (" + q.join(",") + ")");
      check(/^Tier 4 · Campus · tickets/.test(await p.$eval("#queue li.tier", (n) => n.textContent)) && !/on the way|built later/i.test(await p.$eval("#queue", (n) => n.textContent)), "campus tickets: the queue's heading says Tier 4 · Campus, and nothing more is coming (all 15 built)");
      const jobs = await p.$$eval("#queue a.joblink", (l) => l.map((a) => [a.querySelector(".num").textContent, a.querySelector(".what").textContent]));
      check(jobs.length === 10 && jobs.every((j) => /^CP-J\d+$/.test(j[0]) && j[1].length > 20), "campus tickets: the queue's ten work orders, each with its title (" + jobs.map((j) => j[0] + ":" + j[1].length).join(" ") + ")");
      check(/campus network/.test(await p.$eval("#tk .from", (n) => n.textContent)) && /Tier 4 · Campus/.test(await p.$eval("#labtitle", (n) => n.textContent)), "campus tickets: the card says campus network, the title Tier 4 · Campus");
      check(/^Rafiki's records$/.test(await p.$eval("#officeRecs h4", (n) => n.textContent).catch(() => "")), "campus tickets: the card carries Rafiki's records");
      const devs = await p.$$eval("#devtabs button", (l) => l.map((b) => b.dataset.d));
      check(["sd1", "fin", "acc3", "dist1", "core1", "edge", "anxc", "fsrv", "tech"].every((d) => devs.indexOf(d) >= 0) && devs.indexOf("router") < 0 && devs.indexOf("rtr") < 0, "campus tickets: the campus's devices have buttons, its own and no others (" + devs.join(" ") + ")");
      const nT = CAMPUS_TICKETS.length, L4 = await p.$eval('#left [data-level="4"]', (n) => n.textContent);
      check(new RegExp("^Level 4 · Campus0 of " + nT + " ticket" + (nT === 1 ? "" : "s") + ", 0 of 10 work orders done").test(L4), "campus tickets: Level 4 counts its tickets and work orders (" + L4 + ")");
      await p.goto(base + "lab-bench.html"); await p.waitForTimeout(350);
      const shelf = await p.$eval("#left", (n) => n.textContent);
      check(/Campus(?! · locked)/.test(shelf) && !!(await p.$('#left [data-t="CP-01"]')), "campus tickets: the troubleshooting shelf lists CP-01 under Campus");
      await p.goto(base + "service-map.html"); await p.waitForTimeout(350);
      await p.click('[data-site="hq"]'); await p.waitForTimeout(60);
      check(/Tickets at Rafiki HQ and the Training Annex/.test(await p.$eval("#card", (n) => n.textContent)) && !!(await p.$('#card [data-t="CP-01"]')), "campus tickets: the map's Rafiki HQ site lists its tickets");
      check(/Site: Rafiki HQ and the Training Annex/.test(await p.$eval("#labtitle", (n) => n.textContent)), "campus tickets: the map's title names Rafiki HQ");
    } catch (e) { check(false, "campus tickets: stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }
}

/* Level 5's Ticket Desk: locked until the campus is finished; then its queue, the card, the records, its devices, the shelf and the map */
if (!process.env.ONLY || process.env.ONLY === "tickets-enterprise" || process.env.ONLY === "enterprise-desk") {   /* enterprise-desk: just this block, for the desk's plants */
  {
    const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
    const so = Object.fromEntries(HOME_TICKETS.concat(OFFICE_TICKETS, BUSINESS_TICKETS, CAMPUS_TICKETS.slice(1)).map((d) => [d.id, 1])), dn = Object.fromEntries(JOBS.filter((d) => !d.free).concat(OFFICE_JOBS, BUSINESS_JOBS, CAMPUS_JOBS).map((d) => [d.id, 1]));
    await ctx.addInitScript(([so, dn]) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify({ current: "EN-01", t: { "EN-01": { seed: 11 } }, solved: so })); localStorage.setItem("e4-build-v1", JSON.stringify({ j: {}, done: dn })); sessionStorage.setItem("seeded", "1"); } }, [so, dn]);
    const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push("enterprise tickets locked: " + e.message)); await p.goto(base + "index.html", { timeout: 120000 }); await p.waitForTimeout(350);
    if (plant) await p.evaluate(plant);
    check((await T(p, () => window.__e4.T.def.id)) === "HOME-01", "enterprise tickets: a student with one campus ticket left, EN-01 left as current, lands on HOME-01 (the level is locked)");
    await p.click('#left [data-level="5"]'); await p.waitForTimeout(60);
    check(!!(await p.$("#lockpanel")) && (await p.$$('#queue [data-t^="EN-"]')).length === 0, "enterprise tickets: for that student the enterprise's queue is the lock panel, no tickets");
    await ctx.close();
  }
  {
    const { p, ctx } = await page("EN-01", 2025);
    p.setDefaultTimeout(30000);
    try {
      check((await T(p, () => window.__e4.T.def.id)) === "EN-01", "enterprise tickets: a student who has finished the campus opens EN-01");
      await p.click('#left [data-level="5"]').catch(() => {}); await p.waitForTimeout(60);
      const q = await p.$$eval('#queue [data-t^="EN-"]', (l) => l.map((b) => b.dataset.t + ":" + (b.getAttribute("aria-disabled") === "true" ? "off" : "on")));
      check(q.join(",") === ENTERPRISE_TICKETS.map((d) => d.id + ":on").join(","), "enterprise tickets: the level 5 queue lists the enterprise tickets built (" + q.join(",") + ")");
      const qt = await p.$eval("#queue", (n) => n.textContent);
      check(/^Tier 5 · Enterprise · tickets/.test(await p.$eval("#queue li.tier", (n) => n.textContent)) && (ENTERPRISE_TICKETS.length < 15 ? /More tickets on the way/.test(qt) : !/on the way/.test(qt)), "enterprise tickets: the queue's heading says Tier 5 · Enterprise, and that more tickets are on the way while fewer than 15 are built");
      const jobs = await p.$$eval("#queue a.joblink", (l) => l.map((a) => [a.querySelector(".num").textContent, a.querySelector(".what").textContent]));
      check(jobs.length === 10 && jobs.every((j) => /^EN-J\d+$/.test(j[0]) && j[1].length > 20), "enterprise tickets: the queue's ten work orders, each with its title (" + jobs.map((j) => j[0]).join(" ") + ")");
      check(/enterprise network/.test(await p.$eval("#tk .from", (n) => n.textContent)) && /Tier 5 · Enterprise/.test(await p.$eval("#labtitle", (n) => n.textContent)), "enterprise tickets: the card says enterprise network, the title Tier 5 · Enterprise");
      check(/^Rafiki's records$/.test(await p.$eval("#officeRecs h4", (n) => n.textContent).catch(() => "")) && /by SSH from a desk PC at its inside address/.test(await rec(p, "The firewall")) && /logging host/.test(await rec(p, "Time and logs")), "enterprise tickets: the card carries Rafiki's records, the firewall and time and logs among them");
      const devs = await p.$$eval("#devtabs button", (l) => l.map((b) => b.dataset.d));
      check(["sd1", "bpc1", "spc1", "rlap", "fw", "edge", "core1", "brt", "srt", "spine1", "leaf3", "fsrv", "web", "hv1", "tech"].every((d) => devs.indexOf(d) >= 0) && devs.indexOf("router") < 0 && devs.indexOf("rtr") < 0 && devs.indexOf("isp") < 0, "enterprise tickets: the enterprise's devices have buttons, its own and no others (" + devs.join(" ") + ")");
      const nT = ENTERPRISE_TICKETS.length, L5 = await p.$eval('#left [data-level="5"]', (n) => n.textContent);
      check(new RegExp("^Level 5 · Enterprise0 of " + nT + " ticket" + (nT === 1 ? "" : "s") + ", 0 of 10 work orders done").test(L5), "enterprise tickets: Level 5 counts its tickets and work orders (" + L5 + ")");
      await p.goto(base + "lab-bench.html", { timeout: 120000 }); await p.waitForTimeout(350);
      const shelf = await p.$eval("#left", (n) => n.textContent);
      check(/Enterprise(?! · locked)/.test(shelf) && !!(await p.$('#left [data-t="EN-01"]')), "enterprise tickets: the troubleshooting shelf lists EN-01 under Enterprise");
      await p.goto(base + "service-map.html", { timeout: 120000 }); await p.waitForTimeout(350);
      check(/Site: Rafiki HQ · Level 5: Enterprise/.test(await p.$eval("#labtitle", (n) => n.textContent)), "enterprise tickets: the map's title names Rafiki HQ and Level 5");
      await p.click('[data-site="hq"]'); await p.waitForTimeout(60);
      const card = await p.$eval("#card", (n) => n.textContent);
      check(/Tickets at Rafiki HQ and the Training Annex/.test(card) && /Enterprise tickets here/.test(card) && !!(await p.$('#card [data-t="EN-01"]')) && !!(await p.$('#card [data-t="CP-01"]')), "enterprise tickets: the map's Rafiki HQ site lists the campus's tickets and the enterprise's there");
      /* (8 December 2026) every Level 5 site lists the enterprise tickets built there and never HQ's; a site with none says so. At EN-01 the
         data centre had none; from EN-10 it has its own, and with Level 5 complete every site has (the check that said "none yet" for the
         data centre was true only while it was being built) */
      for (const site of ["ispA", "ispB", "branch", "dc", "cloud"]) {
        await p.click('[data-site="' + site + '"]'); await p.waitForTimeout(60);
        const want = ENTERPRISE_TICKETS.filter((d) => (d.site === "shop" ? "branch" : d.site) === site).map((d) => d.id).sort(), card = await p.$eval("#card", (n) => n.textContent), got = (await p.$$eval('#card [data-t^="EN-"]', (l) => l.map((b) => b.dataset.t))).sort();
        check(got.join(",") === want.join(",") && (want.length ? /Enterprise tickets here/.test(card) && !/No enterprise tickets here yet/.test(card) : /No enterprise tickets here yet/.test(card)), "enterprise tickets: the map's " + site + " site lists its own enterprise tickets (" + (want.join(" ") || "none built yet, and says so") + "), never HQ's (it lists: " + (got.join(" ") || "none") + ")");
      }
    } catch (e) { check(false, "enterprise tickets: stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }
}

/* the three views share the ticket; each left column opens tickets; the map and the plan open devices */
if (!process.env.ONLY || process.env.ONLY === "instructor") {   /* ONLY=instructor: the instructor tools alone */
  let { p, ctx } = await page("HOME-03", 99, "lab-bench.html");
  check(/Lab HOME-03/.test(await p.$eval("#labtitle", (n) => n.textContent)), "bench: the bar names the lab");
  await p.click('.shelves [data-t="HOME-05"]'); await p.waitForTimeout(60);
  check((await T(p, () => window.__e4.T.def.id)) === "HOME-05", "bench: a shelf item opens its lab");
  check((await p.$$('.shelves [aria-disabled="true"]')).length >= 20, "bench: later labs shown, not openable");
  await p.goto(base + "service-map.html"); await p.waitForTimeout(350);
  check((await T(p, () => window.__e4.T.def.id)) === "HOME-05", "map: the same ticket follows to the next view");
  await p.click('#map [data-site="hq"]'); check(/Opens at Level 4/.test(await p.$eval("#card", (n) => n.textContent)), "map: a later site says when it opens");
  await p.click('#map [data-site="homes"]'); await p.click('#card [data-t="HOME-02"]'); await p.waitForTimeout(60);
  check((await T(p, () => window.__e4.T.def.id)) === "HOME-02", "map: a client-home ticket opens");
  await p.goto(base + "index.html"); await p.waitForTimeout(350);
  await p.click('#net [data-d="router"]'); check(/Terminal · Home router/.test(await p.$eval("#termtitle", (n) => n.textContent)), "desk: the map opens a device");
  await p.click("#vPhy"); await p.click('#plan [data-d="modem"]'); check(/Terminal · Cable modem/.test(await p.$eval("#termtitle", (n) => n.textContent)), "desk: the floor plan opens a device");
  await p.focus('#plan [data-d="printer"]'); await p.keyboard.press("Enter"); check(/Terminal · Printer/.test(await p.$eval("#termtitle", (n) => n.textContent)), "desk: Enter on the floor plan opens a device");
  await p.click("#dys"); await p.goto(base + "lab-bench.html"); await p.waitForTimeout(300);
  check(await p.evaluate(() => document.body.classList.contains("dys")), "easier reading stays on across pages");
  await p.click("#mHelp"); check(await p.evaluate(() => document.getElementById("help").open), "Help opens");
  await p.keyboard.press("Escape");
  /* the instructor's tools: behind the PIN, answers only in the instructor's window */
  await p.click("#mInst"); check(await p.$("#inst[open] #instpin") !== null, "instructor: asks for the PIN");
  await p.fill("#instpin", "1234"); await p.press("#instpin", "Enter"); check(/isn't right/.test(await p.$eval("#inst .msg", (n) => n.textContent).catch(() => "")), "instructor: a wrong PIN is refused");
  check(await p.$("#inst #instt") === null, "instructor: nothing unlocked by a wrong PIN");
  if (await p.$("#inst #instpin")) { await p.fill("#instpin", PIN); await p.press("#instpin", "Enter"); }
  const unlockedNow = await p.$("#inst #instt") !== null; check(unlockedNow, "instructor: the PIN unlocks the tools");
  if (unlockedNow) {
  await p.selectOption("#instt", "HOME-12"); await p.fill("#insts", "4242"); await p.click('#inst button:text-is("Open it")'); await p.waitForTimeout(80);
  check((await T(p, () => window.__e4.T.def.id)) === "HOME-12" && (await T(p, () => window.__e4.T.seed)) === 4242, "instructor: the demo opens the chosen ticket on the chosen house");
  await p.click('#inst button:text-is("Show the fault and the fix")');
  const right = await T(p, () => window.__e4.T.opts.find((o) => o.right).text);
  check((await p.$eval("#inst .inst-out", (n) => n.textContent)).indexOf(right) >= 0, "instructor: the fault and the fix are shown");
  check((await p.$eval("#board", (n) => n.textContent)).indexOf("Right answer") < 0 && !(await T(p, () => window.__e4.T.diagnosed)), "instructor: nothing is revealed or answered on the student's board");
  await p.click('#inst button:text-is("Show all of Mason\'s help")'); check(/Rung 1[\s\S]*Rung 2[\s\S]*Rung 3/.test(await p.$eval("#inst .inst-out", (n) => n.textContent)), "instructor: every rung of help is shown");
  await p.click("#inst .x"); await p.reload(); await p.waitForTimeout(300); await p.click("#mInst");
  check(await p.$("#inst #instt") !== null, "instructor: stays unlocked in this tab after a reload");
  await p.click('#inst button:text-is("Lock the instructor tools")'); check(await p.$("#inst #instpin") !== null, "instructor: Lock asks for the PIN again");
  }
  const src = await p.evaluate(async () => (await (await fetch("js/desk/instructor.js")).text()) + (await (await fetch("js/desk/app.js")).text()));
  check(src.indexOf(PIN) < 0, "instructor: the PIN itself isn't written in the page's code");
  await ctx.close();
}
/* build mode: each client job done entirely through the page, as a student would, on three houses */
async function bpage(job, seed) {
  const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addInitScript(([j, s]) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-build-v1", JSON.stringify({ current: j, j: { [j]: { seed: s } }, done: {} })); sessionStorage.setItem("seeded", "1"); } }, [job, seed]);
  const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on("pageerror", (e) => errs.push("build " + job + ": " + e.message));
  await p.goto(base + "build.html"); await p.waitForTimeout(350);
  if (plant) await p.evaluate(plant);
  return { p, ctx };
}
const place = async (p, d, room) => { await p.selectOption("#bmDev", d); await p.selectOption("#bmRoom", room); await p.click("#bmPlace"); await p.waitForTimeout(40); };
const lay = async (p, a, ap, b, bp) => { await p.selectOption("#bmAd", a); await p.selectOption("#bmAp", ap); await p.selectOption("#bmBd", b); await p.selectOption("#bmBp", bp); await p.click("#bmLay"); await p.waitForTimeout(40); };
const checkJob = async (p) => { await p.click("#doCheck"); await p.waitForTimeout(40); return p.$eval("#check", (n) => n.textContent); };
const BJ = (p, f) => p.evaluate(f);
/* the floor plan's room names that aren't inside any room's box (a band's title, across its rooms, is no room's name) */
const roomNamesOutside = (p) => p.evaluate(() => { const rooms = [...document.querySelectorAll("#plan rect.room")].map((r) => r.getBBox());
  return [...document.querySelectorAll("#plan text.rl")].filter((t) => !/, ACROSS |, NEXT DOOR$/.test(t.textContent)).filter((t) => { const b = t.getBBox(), x = b.x + 2, y = b.y + b.height / 2; return !rooms.some((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height); }).map((t) => t.textContent); });
const J3crossed = (t) => /has power \(its light is on\), but no link/.test(t);
for (const job of ["J1", "J2", "J3", "J4", "J5", "J6", "J7", "J8", "J9", "J10", "FB"].filter((k) => !process.env.ONLY || k === process.env.ONLY)) for (const seed of [11, 2025, 777777, 3]) {
  if (seed === 3 && job !== "J3") continue;   /* house 3 has the camera with the heater: J3 is driven on both cameras */
  const { p, ctx } = await bpage(job, seed);
  const tag = "build " + job + " " + seed + ": ";
  try {
  check((await BJ(p, () => window.__e4b.T.seed)) === seed && (await BJ(p, () => window.__e4b.T.def.id)) === job, tag + "opens the job on the house asked for");
  const boxed = await BJ(p, () => Object.keys(window.__e4b.T.sim.d).filter((k) => window.__e4b.T.sim.d[k].boxed));
  check((await p.$$eval(".tray li", (l) => l.length)) === boxed.length, tag + "everything still boxed is in the tray, and nothing else");
  check(await p.$$eval("#devtabs [data-d]", (l, ids) => ids.every((id) => l.some((b) => b.dataset.d === id)), await BJ(p, () => Object.keys(window.__e4b.T.sim.d).filter((k) => !["isp", "wall"].includes(k) && !window.__e4b.T.sim.d[k].boxed))), tag + "every device out of its box has a device button");
  check(await p.$$eval("#bmDev option", (l, bx) => bx.every((id) => l.some((o) => o.value === id)), boxed), tag + "every boxed device can be placed from the form");
  check(boxed.every((k) => true) && !(await p.$('#plan [data-d="' + boxed[0] + '"]')) && !(await p.$('#devtabs [data-d="' + boxed[0] + '"]')), tag + "a boxed device is on neither the plan nor the device buttons");
  let t = await checkJob(p);
  check(/Check 1:/.test(t) && (await p.$$("#check .rq.bad")).length === (await BJ(p, () => window.__e4b.T.def.reqs.filter((q) => (window.__e4b.T.def.already || []).indexOf(q.id) < 0).length)), tag + "the first check finds the work to do (every line but those already met)");
  check(await p.$$eval("#check .rq.bad", (l) => l.every((x) => { const mk = x.querySelector(".mk"), st = getComputedStyle(mk); return /Not met yet/.test(x.textContent) && /✕/.test(mk.textContent) && st.display !== "none" && st.visibility !== "hidden" && parseFloat(st.fontSize) >= 14 && getComputedStyle(x).boxShadow !== "none"; })), tag + "each unmet line is marked three ways (the words, the cross, the inset rule), never colour alone");
  if (job === "J1") {
    await place(p, "router", "living"); await place(p, "pc", "office"); await place(p, "tv", "living");
    check(!!(await p.$('#plan [data-d="router"]')) && !!(await p.$('#devtabs [data-d="pc"]')), tag + "placed devices appear on the plan and as device buttons");
    /* undo takes back the last change */
    await place(p, "tv", "garage").catch(() => {}); check(/Not placed/.test(await p.$eval("#bmPmsg", (n) => n.textContent).catch(() => "")) || (await BJ(p, () => window.__e4b.T.sim.net.rooms.tv)) === "garage", tag + "moving an uncabled device works");
    await p.click("#bmUndo"); await p.waitForTimeout(40);
    check((await BJ(p, () => window.__e4b.T.sim.net.rooms.tv)) === "living" && /Undone/.test(await p.$eval("#bmUmsg", (n) => n.textContent)), tag + "Undo takes back the last change");
    /* the tempting mistake: the modem into a LAN port, and Mason's rungs on it */
    await lay(p, "modem", "ETH", "router", "LAN 1");
    check(/3 m/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "the run's length shows in the Cable runs list");
    await checkJob(p);   /* the router line's second failing check (the first was at the start, the router still boxed) */
    check((await BJ(p, () => window.__e4b.T.fails.router)) === 2 && !(await p.$("#check .mason-says")), tag + "no help for two failing checks");
    t = await checkJob(p); check(/Mason \(where to look\)/.test(t), tag + "rung 1 at the third failing check");
    t = await checkJob(p); check(/Mason \(the principle\)/.test(t), tag + "rung 2 at the fourth");
    t = await checkJob(p); check(/It's one of these two: .+, or .+\./.test(t) && (await p.$$("#check .struck li")).length >= 1, tag + "rung 3 narrows to two, with what it ruled out");
    t = await checkJob(p); check(/It's one of these two/.test(t), tag + "rung 3 stays, check after check");
    await p.click('#runs tr:has-text("Cable modem, ETHERNET") button:text-is("Pull")'); await p.waitForTimeout(40);
    check(!(await BJ(p, () => window.__e4b.T.sim.cableAt("modem", "ETH"))), tag + "Pull takes the cable out");
    await lay(p, "modem", "ETH", "router", "WAN"); await lay(p, "router", "LAN 1", "pc", "NIC"); await lay(p, "router", "LAN 2", "tv", "LAN");
    check(/14 m, the living room to the office/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "the run to the office is 14 m, through the wall");
    /* the router fresh from its box: rename, new Wi-Fi password, new admin password */
    const home = await BJ(p, () => window.__e4b.T.v.home);
    await dev(p, "router"); await tab(p, "Wi-Fi");
    check(/printed on the router's label/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the Wi-Fi page says the password is the label's");
    await p.fill('.devform input[name="ssid"]', home); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
    await p.click('.pane button:text-is("Change the Wi-Fi password")'); await p.waitForTimeout(40);
    await tab(p, "Status"); await p.click('.pane button:text-is("Change the admin password")'); await p.waitForTimeout(40);
    check(/Changed from the factory one/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the Status page says the admin password changed");
    await dev(p, "phone"); await p.click('.pane button:text-is("Join ' + home + ' (enter the password)")'); await p.waitForTimeout(40);
    check(/Joined/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the phone joins by name");
    await dev(p, "laptop"); await tab(p, "Wi-Fi"); await p.click('.pane li:has-text("' + home + '") button:text-is("Connect (enter the password)")'); await p.waitForTimeout(40);
  } else if (job === "J3") {
    const heat = await BJ(p, () => window.__e4b.T.v.heat), inj = heat ? "injector2" : "injector";
    check(/In the van: a single-port 802\.3af PoE injector \(15\.4 W out\) and a dual-port 802\.3at PoE\+ injector \(30 W out per port\)/.test(await p.$eval("#bm", (n) => n.textContent)), tag + "the limits name both injectors' budgets");
    if (heat) {   /* the 802.3af one first: it starts, on limited power, and the camera's own page says so */
      await place(p, "injector", "office"); await place(p, "camera", "porch");
      await lay(p, "switch", "4", "injector", "DATA IN"); await lay(p, "injector", "PoE OUT", "camera", "LAN");
      await dev(p, "camera"); check(/limited\. The heater and night vision are off/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the camera's page says its power is limited");
      t = await checkJob(p); check(/its power is limited/.test(t), tag + "the check says the power is limited");
      await p.click('#runs tr:has-text("DATA + POWER OUT") button:text-is("Pull")'); await p.waitForTimeout(40);
      await p.click('#runs tr:has-text("DATA IN") button:text-is("Pull")'); await p.waitForTimeout(40);
      await place(p, "injector2", "office");
      /* the dual-port PoE+ injector, as photographed: its four ports by their printed names; this time its second pair */
      await p.selectOption("#bmAd", "injector2"); const ports = await p.$$eval("#bmAp option", (l) => l.map((o) => o.textContent.replace(/ \(in use\)$/, "")));
      check(JSON.stringify(ports) === JSON.stringify(["DATA IN 1", "DATA IN 2", "DATA + POWER OUT 1", "DATA + POWER OUT 2"]), tag + "the lay form lists the PoE+ injector's ports by their printed names " + JSON.stringify(ports));
      await lay(p, "switch", "4", "injector2", "DATA IN 2"); await lay(p, "injector2", "PoE OUT", "camera", "LAN");
      t = await checkJob(p); check(J3crossed(t), tag + "crossed pairs: the camera has power from output 1 but no link, as the check says");
      check(/No link/.test(await p.$eval('#runs tr:has-text("Camera")', (n) => n.textContent)), tag + "crossed pairs: the runs table shows the camera's run with no link (the data never crosses pairs)");
      await p.click('#runs tr:has-text("DATA + POWER OUT 1") button:text-is("Pull")'); await p.waitForTimeout(40);
      await lay(p, "injector2", "PoE OUT 2", "camera", "LAN");
      check(/DATA \+ POWER OUT 2/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "the runs table names the output by its printed name");
    } else {
      await place(p, inj, "office"); await place(p, "camera", "porch");
      await lay(p, "switch", "4", inj, "DATA IN"); await lay(p, inj, "PoE OUT", "camera", "LAN");
    }
    check(/38 m, the office to by the front door/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "the run to the porch is 38 m");
    await dev(p, "camera"); check(/Power(PoE\+ \(802\.3at\)|PoE \(802\.3af\)): full/.test((await p.$eval(".pane", (n) => n.textContent)).replace(/\s+/g, "")) || /: full/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the camera's page says full power");
    const cam = await BJ(p, () => window.__e4b.T.sim.addr("camera").ip);
    await dev(p, "router"); await tab(p, "DHCP clients"); await p.click('.pane button[aria-label^="Reserve ' + cam + '"]'); await p.waitForTimeout(40);
    await tab(p, "Port forwarding");
    await p.fill('.devform input[name="name"]', "Camera"); await p.fill('.devform input[name="ext"]', "8443"); await p.fill('.devform input[name="ip"]', cam); await p.fill('.devform input[name="port"]', "443");
    await p.click('.devform button:text-is("Add")'); await p.waitForTimeout(40);
    check(/Added: outside port 8443 goes to/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the router says the forward was added");
    await dev(p, "phone"); await p.click('.pane button:text-is("Open the camera app on mobile data")'); await p.waitForTimeout(40);
    check(/Camera app: connected/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the camera app connects from outside");
  } else if (job === "J5") {
    const g = (await BJ(p, () => window.__e4b.T.v.surname)).toUpperCase() + "-GUEST", home = await BJ(p, () => window.__e4b.T.sim.d.router.wifi.ssid);
    await dev(p, "router"); await tab(p, "Wi-Fi");
    await p.check('.devform input[name="gon"][value="1"]'); await p.fill('.devform input[name="gssid"]', g);
    check(await p.isChecked('.devform input[name="isolate"]'), tag + "the guest network keeps guests off the home network by default");
    await p.click('.devform button:text-is("Save the guest network")'); await p.waitForTimeout(40);
    check(/No password yet: anyone in range can join/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the router says the new guest network has no password yet");
    await p.click('.pane button:text-is("Set a guest password")'); await p.waitForTimeout(40);
    await dev(p, "guest"); await p.click('.pane button:text-is("Join ' + home + ' (enter the password)")'); await p.waitForTimeout(40);   /* the old habit: the home password */
    t = await checkJob(p); check(/the house's own network/.test(t), tag + "the check says the visitor is on the house's own network");
    await dev(p, "guest"); await p.click('.pane li:has-text("' + g + '") button:text-is("Connect (enter the password)")'); await p.waitForTimeout(40);
    check(/connected, address 192\.168\.\d+\.\d+/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the visitor's phone joins the guest network");
  } else if (job === "FB") {
    check(/every device in the van/i.test(await p.$eval("#bm", (n) => n.textContent)) && (await p.$$(".tray li")).length >= 8, tag + "free build: everything is in the van");
    const home = await BJ(p, () => window.__e4b.T.v.home);
    await place(p, "router", "living"); await place(p, "tv", "living");
    await lay(p, "modem", "ETH", "router", "WAN"); await lay(p, "router", "LAN 2", "tv", "LAN");
    await dev(p, "router"); await tab(p, "Wi-Fi"); await p.fill('.devform input[name="ssid"]', home); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
    await p.click('.pane button:text-is("Change the Wi-Fi password")'); await p.waitForTimeout(40);
    await tab(p, "Status"); await p.click('.pane button:text-is("Change the admin password")'); await p.waitForTimeout(40);
    await dev(p, "phone"); await p.click('.pane button:text-is("Join ' + home + ' (enter the password)")'); await p.waitForTimeout(40);
    await dev(p, "laptop"); await tab(p, "Wi-Fi"); await p.click('.pane li:has-text("' + home + '") button:text-is("Connect (enter the password)")'); await p.waitForTimeout(40);
  } else if (job === "J6") {
    const home = await BJ(p, () => window.__e4b.T.v.home);
    await place(p, "router", "living");
    await lay(p, "modem", "ETH", "router", "WAN"); await lay(p, "router", "LAN 1", "switch", "1"); await lay(p, "router", "LAN 2", "tv", "LAN");
    await dev(p, "phone"); check(/Not connected/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the phone waits for its network");
    await dev(p, "router"); await tab(p, "Wi-Fi"); await p.fill('.devform input[name="ssid"]', home); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
    await p.click('.pane button:text-is("Type in the client\'s Wi-Fi password (the card on the fridge)")'); await p.waitForTimeout(40);
    await tab(p, "Status"); await p.click('.pane button:text-is("Change the admin password")'); await p.waitForTimeout(40);
    await dev(p, "phone"); check(/Connected to /.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the phone rejoins by itself, untouched");
  } else if (job === "J7") {
    const r = await BJ(p, () => ({ ip: window.__e4b.T.sim.d.router.lan.ip, mask: window.__e4b.T.sim.d.router.lan.mask, pre: window.__e4b.T.sim.net.prefix }));
    await dev(p, "pc"); await tab(p, "Network settings");
    await p.check('.devform input[name="mode"][value="static"]'); await p.fill('.devform input[name="ip"]', r.pre + ".6"); await p.fill('.devform input[name="mask"]', r.mask); await p.fill('.devform input[name="gw"]', r.ip);
    await p.fill('.devform input[name="dns1"]', ""); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);   /* the classic: no DNS */
    t = await checkJob(p); check(/names don't look up/.test(t), tag + "a fixed address with no DNS: the check says names don't look up");
    await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping rafiki-it.example"); check(/could not find host/.test(await term(p)), tag + "ping by name fails on the PC itself");
    await tab(p, "Network settings"); await p.fill('.devform input[name="dns1"]', r.ip); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
  } else if (job === "J8") {
    const v = await BJ(p, () => window.__e4b.T.v);
    await dev(p, "laptop"); await type(p, "netsh wlan show networks mode=bssid");
    check(/Parker-Family/.test(await term(p)), tag + "the survey on the old laptop lists the neighbours heard in the kitchen");
    await dev(p, "router"); await tab(p, "Wi-Fi"); await p.selectOption('.devform select[name="ch24"]', String(v.clear)); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
    await dev(p, "laptop"); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Run a speed test")'); await p.waitForTimeout(40);
    const sp = +((await p.$eval(".pane", (n) => n.textContent)).match(/Speed test: (\d+) Mb\/s/) || [0, 0])[1];
    check(sp >= 50, tag + "the old laptop's own speed test is fast now (" + sp + " Mb/s)");
  } else if (job === "J9") {
    await dev(p, "laptop"); await type(p, "netsh wlan show drivers"); check(!/WPA3/.test(await term(p)), tag + "the old laptop's adapter lists no WPA3");
    await dev(p, "router"); await tab(p, "Wi-Fi"); await p.selectOption('.devform select[name="sec"]', "WPA3-Personal"); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
    t = await checkJob(p); check(/Laptop: can't connect/.test(t), tag + "WPA3 only: the check says the old laptop can't connect");
    await dev(p, "router"); await tab(p, "Wi-Fi"); await p.selectOption('.devform select[name="sec"]', "WPA2/WPA3-Personal"); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
  } else if (job === "J10") {
    await p.click('#runs tr:has-text("Smart TV, LAN") button:text-is("Pull")'); await p.waitForTimeout(40);
    await place(p, "tv", "upstairs"); await lay(p, "router", "LAN 2", "tv", "LAN");
    await p.click('#runs tr:has-text("Printer, NETWORK") button:text-is("Pull")'); await p.waitForTimeout(40);
    await place(p, "printer", "kitchen"); await lay(p, "router", "LAN 3", "printer", "NET");
    check(/15 m, the living room to the back bedroom upstairs/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "the TV's new run is 15 m upstairs");
    await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); await p.waitForTimeout(40);
    check(/it printed/.test(await p.$eval(".pane .res", (n) => n.textContent)), tag + "the office PC still prints to the moved printer");
  } else if (job === "J4") {
    await place(p, "mesh", "upstairs");   /* in the dead spot itself: its link back is lost */
    t = await checkJob(p); check(/status ring is amber/.test(t) && /44%/.test(t), tag + "in the bedroom with no way back: the check says the ring is amber and the laptop still gets 44%");
    await dev(p, "mesh"); check(/too weak to hold a link/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the mesh node's page says its backhaul is too weak");
    await place(p, "mesh", "landing");
    await dev(p, "laptop"); await tab(p, "Wi-Fi"); check(/5 GHz/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the laptop moves to the mesh node's 5 GHz");
  } else {
    await place(p, "switch", "office"); await place(p, "pc", "office"); await place(p, "printer", "office");
    await lay(p, "router", "LAN 1", "switch", "1"); await lay(p, "switch", "2", "pc", "NIC"); await lay(p, "switch", "3", "printer", "NET");
    const pre = await BJ(p, () => window.__e4b.T.sim.net.prefix), r = await BJ(p, () => ({ ip: window.__e4b.T.sim.d.router.lan.ip, mask: window.__e4b.T.sim.d.router.lan.mask, end: window.__e4b.T.sim.d.router.dhcp.end }));
    /* first a fixed address inside the range: it prints today, and the check says why that won't do */
    const inside = pre + "." + (+r.end.split(".")[3] - 2);
    await dev(p, "printer"); await p.check('.devform input[name="mode"][value="static"]'); await p.fill('.devform input[name="ip"]', inside); await p.fill('.devform input[name="mask"]', r.mask); await p.fill('.devform input[name="gw"]', r.ip); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
    await dev(p, "pc"); await tab(p, "Printers"); await p.fill('.devform input[name="port"]', inside); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
    await p.click('.pane button:text-is("Print a test page")'); check(/it printed/.test(await p.$eval(".pane .res", (n) => n.textContent)), tag + "a printer inside the range prints today");
    t = await checkJob(p); check(/one the router can also hand to another device/.test(t), tag + "the check says the address is one the router hands out");
    await dev(p, "printer"); await p.fill('.devform input[name="ip"]', pre + ".5"); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
    await dev(p, "pc"); await tab(p, "Printers"); await p.fill('.devform input[name="port"]', pre + ".5"); await p.click('.devform button:text-is("Save")'); await p.waitForTimeout(40);
  }
  t = await checkJob(p);
  const n = await BJ(p, () => window.__e4b.T.def.reqs.length);
  check(new RegExp(n + " of " + n + " met").test(t) && /Job .* done/.test(t), tag + "every line met through the page (" + (t.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
  check(await p.$$eval("#check .rq.ok", (l) => l.every((x) => /Met/.test(x.textContent) && /✓/.test(x.querySelector(".mk").textContent))), tag + "met lines marked with the tick and the word too");
  await p.reload(); await p.waitForTimeout(350);
  check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)) && /done 1×|Done 1×/.test(await p.$eval('#queue [data-j="' + job + '"]', (n) => n.textContent)), tag + "still done after a reload, and the list counts it");
  await p.click("#vLog"); check(!!(await p.$('#net [data-d="router"]')) && !(await p.$("#net[hidden]")), tag + "the logical view shows what was built");
  const s1 = await BJ(p, () => window.__e4b.T.seed);
  await p.click('#check button:text-is("Start this job again (a new house)")'); await p.waitForTimeout(80);
  check((await BJ(p, () => window.__e4b.T.seed)) !== s1 && !(await BJ(p, () => window.__e4b.T.done)), tag + "a fresh house, the work to do again");
  } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }   /* a broken page fails by name; it doesn't stop the run */
  await ctx.close();
}
if (!process.env.ONLY || process.env.ONLY === "instructor") {   /* ONLY=instructor: the instructor tools alone */
  const { p, ctx } = await bpage("J1", 4242);
  await p.click('.chrome nav[aria-label="Mode"] a:text-is("Tickets")'); await p.waitForTimeout(300);
  check(/index\.html$/.test(p.url()) && !!(await p.$("#board")), "mode: Tickets goes to the Ticket Desk");
  await p.click('.chrome nav[aria-label="Mode"] a:text-is("Build")'); await p.waitForTimeout(300);
  check(/build\.html$/.test(p.url()) && (await BJ(p, () => window.__e4b.T.seed)) === 4242, "mode: Build comes back to the same job");
  await p.click("#mInst"); await p.fill("#instpin", PIN); await p.press("#instpin", "Enter");
  check(await p.$("#inst #instt") !== null, "build instructor: the PIN unlocks");
  if (await p.$("#inst #instt")) {
    await p.selectOption("#instt", "J2"); await p.fill("#insts", "5150"); await p.click('#inst button:text-is("Open it")'); await p.waitForTimeout(80);
    check((await BJ(p, () => window.__e4b.T.def.id)) === "J2" && (await BJ(p, () => window.__e4b.T.seed)) === 5150, "build instructor: the demo opens the chosen job on the chosen house");
    await p.click('#inst button:text-is("Show one way to do the job")');
    check(/Place the switch/.test(await p.$eval("#inst .inst-out", (n) => n.textContent)) && !/Place the switch/.test(await p.$eval("main", (n) => n.textContent)), "build instructor: one way to do it, in the instructor's window only");
    await p.click('#inst button:text-is("Show all of Mason\'s help")'); check(/Rung 1[\s\S]*Rung 2/.test(await p.$eval("#inst .inst-out", (n) => n.textContent)), "build instructor: all of Mason's help");
  }
  const src = await p.evaluate(async () => (await (await fetch("js/build/app.js")).text()) + (await (await fetch("js/build/jobs.js")).text()));
  check(src.indexOf(PIN) < 0, "build: the PIN isn't written in the page's code");
  await ctx.close();
}

/* Level 2, the small office: the lock between the levels (a fresh student, one who has finished Home, the instructor),
   then SO-J1 and SO-J2 done entirely through the page: the console cable, the serial terminal, ? and Tab, the password
   prompts hidden, the switch's command line, the old switch's cables pulled, SSH from the front desk PC */
if (!process.env.ONLY || process.env.ONLY === "office") {
  const { LEVELS } = await import("../js/desk/levels.js");
  const homeDone = { t: { solved: Object.fromEntries(LEVELS[0].tickets.map((id) => [id, 1])) }, j: Object.fromEntries(LEVELS[0].jobs.map((id) => [id, 1])) };
  async function opage(file, o) {
    const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
    await ctx.addInitScript((o) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify(Object.assign({ t: {}, solved: {} }, o.net || {}))); localStorage.setItem("e4-build-v1", JSON.stringify(o.build || { j: {}, done: {} })); sessionStorage.setItem("seeded", "1"); } }, o);
    const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on("pageerror", (e) => errs.push("office " + file + ": " + e.message));
    await p.goto(base + file); await p.waitForTimeout(350);
    if (plant) await p.evaluate(plant);
    return { p, ctx };
  }
  const lv = (p, n) => p.$eval('#left [data-level="' + n + '"]', (b) => ({ text: b.textContent, locked: b.parentNode.classList.contains("locked"), dashed: getComputedStyle(b).borderStyle === "dashed", grey: getComputedStyle(b).backgroundColor === "rgb(238, 240, 245)", lock: !!b.querySelector('.lk[aria-hidden="true"]') }));
  const threeWays = (L) => L.locked && L.lock && /Locked: opens when Home is finished/.test(L.text) && L.dashed && L.grey;
  /* a fresh student: the small office is locked, marked three ways, and nothing opens it */
  for (const file of ["build.html", "build.html#job=SO-J1", "index.html"]) {
    const { p, ctx } = await opage(file, {}); const tag = "levels, fresh student, " + file + ": ";
    try {
      check(threeWays(await lv(p, 2)), tag + "Level 2 is locked, marked three ways (the lock and its words, the dashed edge, the grey ground)");
      check(!(await lv(p, 1)).locked && /0 of 15 tickets, 0 of 10 work orders done/.test((await lv(p, 1)).text), tag + "Level 1 is open and counts both tickets and work orders");
      if (file !== "index.html") check((await BJ(p, () => window.__e4b.T.def.id)) === "J1", tag + "a locked level's job never opens (back to J1)");
      await p.click('#left [data-level="2"]'); await p.waitForTimeout(60);
      const lp = await p.$eval("#lockpanel", (n) => n.textContent).catch(() => "");
      check(/Finish the home level to open the small office/.test(lp) && /15 tickets \(on the Ticket Desk\) and 10 work orders \(in Build\) to go/.test(lp) && /HOME-01/.test(lp) && /J10/.test(lp), tag + "the lock panel says what's left, item by item");
      if (file !== "index.html") {
        check(await p.$$eval("#queue button.locked", (l, n) => l.length === n && l.every((b) => b.getAttribute("aria-disabled") === "true" && /Locked/.test(b.textContent)), LEVELS[1].jobs.length), tag + "the small office's " + LEVELS[1].jobs.length + " work orders are listed, locked");
        await p.click('#queue [data-j="SO-J1"]').catch(() => {}); await p.waitForTimeout(60);
        check((await BJ(p, () => window.__e4b.T.def.id)) === "J1", tag + "clicking a locked work order opens nothing");
      } else check(!(await p.$('#left a[href^="build.html#job="]')), tag + "the Ticket Desk links no locked work orders");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }
  /* the instructor's PIN opens every level for the tab; "every level on this computer" outlasts the PIN */
  {
    const { p, ctx } = await opage("build.html", {}); const tag = "levels, instructor: ";
    try {
      await p.click("#mInst"); await p.fill("#instpin", PIN); await p.press("#instpin", "Enter"); await p.waitForTimeout(60);
      check(!(await lv(p, 2)).locked && /Opened by your instructor/.test((await lv(p, 2)).text), tag + "the PIN opens Level 2, and it says the instructor opened it");
      await p.click('#inst button:text-is("Lock the instructor tools")'); await p.waitForTimeout(60);
      check(threeWays(await lv(p, 2)), tag + "locking the tools locks the level again");
      await p.fill("#instpin", PIN); await p.press("#instpin", "Enter"); await p.waitForTimeout(60);
      await p.click("#instLevels"); await p.waitForTimeout(40);
      check(/Lock the levels again/.test(await p.$eval("#instLevels", (n) => n.textContent)), tag + "the button turns into Lock the levels again");
      await p.click('#inst button:text-is("Lock the instructor tools")'); await p.waitForTimeout(60);
      check(!(await lv(p, 2)).locked, tag + "every level stays open on this computer after the tools are locked");
      await p.reload(); await p.waitForTimeout(350);
      check(!(await lv(p, 2)).locked, tag + "and after a reload");
      await p.click("#mInst"); await p.fill("#instpin", PIN); await p.press("#instpin", "Enter"); await p.waitForTimeout(60);
      await p.click("#instLevels"); await p.click('#inst button:text-is("Lock the instructor tools")'); await p.waitForTimeout(60);
      check(threeWays(await lv(p, 2)), tag + "Lock the levels again locks them on this computer");
      const src = await p.evaluate(async () => { let t = ""; for (const f of ["js/desk/levels.js", "js/desk/levelsui.js", "js/desk/instructor.js", "js/build/app.js", "js/build/office.js"]) t += await (await fetch(f)).text(); return t; });
      check(src.indexOf(PIN) < 0, tag + "the PIN isn't written in the code");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }
  /* Home finished: the small office opens by itself, on both pages */
  {
    const { p, ctx } = await opage("index.html", { net: homeDone.t, build: { j: {}, done: homeDone.j } }); const tag = "levels, Home finished: ";
    try {
      check(/✓ Finished: 15 of 15 tickets, 10 of 10 work orders/.test((await lv(p, 1)).text) && !(await lv(p, 2)).locked, tag + "Level 1 finished, Level 2 open, on the Ticket Desk");
      await p.click('#left [data-level="2"]'); await p.waitForTimeout(60);
      check((await p.$$('#left a[href="build.html#job=SO-J1"]')).length === 1, tag + "the desk links the small office's work orders into Build");
      await p.click('#left a[href="build.html#job=SO-J1"]'); await p.waitForTimeout(400);
      check((await BJ(p, () => window.__e4b.T.def.id)) === "SO-J1" && /Level 2 · Small office/.test(await p.$eval("#labtitle", (n) => n.textContent)), tag + "the link opens SO-J1 in Build, titled Level 2 · Small office");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }
  const ser = async (p, line) => { await type(p, line); };
  const promptNow = (p) => p.$eval(".term .prompt", (n) => n.textContent);
  for (const job of ["SO-J1", "SO-J2", "SO-J3", "SO-J4", "SO-J5", "SO-J6", "SO-J7", "SO-J8", "SO-J9", "SO-J10"].filter((k) => !process.env.JOB || k === process.env.JOB)) for (const seed of [11, 2025, 777777]) {
    const { p, ctx } = await opage("build.html", { net: homeDone.t, build: { current: job, j: { [job]: { seed } }, done: homeDone.j } });
    const tag = "office " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan);
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed, tag + "opens the job on the office asked for");
      check(await p.$$eval("#bmRoom option", (l) => l.map((o) => o.textContent).join("|")) === "Network closet|Front desk|Open-plan office|Manager's office|Meeting room", tag + "the Place form lists the office's rooms");
      let t = await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === (await BJ(p, () => window.__e4b.T.def.reqs.filter((q) => (window.__e4b.T.def.already || []).indexOf(q.id) < 0).length)), tag + "the first check finds the work to do");
      await dev(p, "tech");
      check(/Serial terminal · COM3/.test(await term(p)), tag + "your laptop opens on its serial terminal");
      if (job === "SO-J1") {
        await ser(p, ""); check(/Nothing answers on COM3/.test(await term(p)), tag + "with no console cable, nothing answers");
        await place(p, "msw", "front"); check(/Not placed: The managed switch goes in the closet rack/.test(await p.$eval("#bmPmsg", (n) => n.textContent)), tag + "the managed switch has a fixed place in the rack");
        await place(p, "msw", "closet");
        check(!!(await p.$('#plan [data-d="msw"]')) && !!(await p.$('#devtabs [data-d="msw"]')), tag + "unboxed: on the plan and a device button");
        await lay(p, "tech", "USB-C", "msw", "CONSOLE");
        check(/Console: connected/.test(await p.$eval("#runs", (n) => n.textContent)) && /1\.8 m/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "the console cable is in the runs table, 1.8 m, connected");
        check(!!(await p.$("#plan path.run-con")), tag + "the console cable is drawn on the plan as its own kind of run");
        await dev(p, "tech"); await ser(p, "");
        check((await promptNow(p)) === "Switch>", tag + "Enter wakes the console: Switch>");
        await p.fill(".term .cmdin", "en"); await p.press(".term .cmdin", "Tab");
        check((await p.inputValue(".term .cmdin")) === "enable ", tag + "Tab completes en to enable");
        await p.fill(".term .cmdin", ""); await p.press(".term .cmdin", "?"); await p.waitForTimeout(40);
        check(/enable/.test(await term(p)) && /show/.test(await term(p)) && (await p.inputValue(".term .cmdin")) === "", tag + "? lists the commands at once, without Enter");
        await ser(p, "enable"); check((await promptNow(p)) === "Switch#", tag + "enable: Switch#");
        await ser(p, "configure terminal"); await ser(p, "hostname " + plan.hostname);
        check((await promptNow(p)) === plan.hostname + "(config)#", tag + "the prompt takes the new name in global configuration");
        await p.click("#bmUndo"); await p.waitForTimeout(60);
        check((await BJ(p, () => window.__e4b.T.sim.d.msw.sw.hostname)) === "Switch" && /typed on the switch's command line/.test(await p.$eval("#bmUmsg", (n) => n.textContent)), tag + "Undo takes back the last line typed on the switch");
        await dev(p, "tech"); await ser(p, "");
        await ser(p, "enable"); await ser(p, "configure terminal"); await ser(p, "hostname " + plan.hostname); await ser(p, "enable secret " + plan.secret);
        await ser(p, "line console 0"); check((await promptNow(p)) === plan.hostname + "(config-line)#", tag + "line configuration mode in the prompt");
        await ser(p, "password " + plan.console); await ser(p, "login"); await ser(p, "end");
        t = await checkJob(p); check(/survive|saved|startup/i.test(t) && (await p.$$("#check .rq.bad")).length === 1, tag + "configured but not saved: only the saving line is not met");
        await dev(p, "tech"); await ser(p, "copy running-config startup-config"); await ser(p, "");
        check(/\[OK\]/.test(await term(p)), tag + "copy running-config startup-config: [OK]");
        /* the console now asks for its password: hidden as it's typed, and never in the scrollback */
        await ser(p, "disable"); await ser(p, "exit"); await ser(p, "");
        const before = (await term(p)).length;   /* the password was typed in the open as a config line: from here on it must never show */
        check((await p.getAttribute(".term .cmdin", "type")) === "password" && (await promptNow(p)) === "Password: ", tag + "the console asks for its password, and the box hides what's typed");
        await ser(p, "wrong-one"); await ser(p, plan.console);
        check((await promptNow(p)) === plan.hostname + ">" && (await term(p)).slice(before).indexOf(plan.console) < 0 && (await term(p)).indexOf("wrong-one") < 0, tag + "logged in; a password typed at a prompt never shows in the scrollback");
        await ser(p, "enable"); check((await p.getAttribute(".term .cmdin", "type")) === "password", tag + "enable asks for the secret, hidden");
        await ser(p, plan.secret); check((await promptNow(p)) === plan.hostname + "#", tag + "the secret opens privileged mode");
        await dev(p, "msw"); check(/SYSTEM/.test(await p.$eval(".pane", (n) => n.textContent)) && /CONSOLE|console cable/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "the switch's Lights tab shows its own lights and the console cable");
      } else if (job === "SO-J4") {
        /* the IPAM sheet, by hand: one block too small first (the row marked, the field flagged, the reason given), Undo, then a plan that fits */
        const groups = plan.ipam.groups, good = await BJ(p, () => window.__e4b.T.def.solve(window.__e4b.T.v)[0].rows);
        const F6 = ["net", "mask", "first", "last", "bc", "gw"];
        const fill = async (rows) => { for (let i = 0; i < rows.length; i++) for (const f of F6) await p.fill("#ipam" + i + f, rows[i][f]); await p.click("#ipamSave"); await p.waitForTimeout(60); };
        check((await p.$$("#ipam fieldset.blk")).length === groups.length && /needs \d+ addresses/.test(await p.$eval("#ipam legend", (n) => n.textContent)), tag + "the IPAM sheet has a card per group, each saying how many addresses it needs");
        const st = groups.findIndex((g) => g[0] === "Staff"), wrong = good.map((r) => Object.assign({}, r));
        wrong[st].mask = "/" + (+good[st].mask.slice(1) + 1);
        await fill(wrong);
        const row = await p.$eval("#ipamRow" + st, (n) => ({ cls: n.className, text: n.textContent, bad: n.querySelector("#ipam" + n.id.slice(7) + "mask").getAttribute("aria-invalid") }));
        check(/badrow/.test(row.cls) && row.bad === "true" && /usable addresses/.test(row.text) && /✕/.test(row.text), tag + "a block too small: its row marked (edge, inset rule, the words), its mask flagged, the reason given");
        check(!new RegExp("/" + good[st].mask.slice(1) + "\\b").test(row.text), tag + "the sheet never says the right mask");
        t = await checkJob(p); check(/fewer usable addresses/.test(t), tag + "the check says a block is too small");
        await p.click("#bmUndo"); await p.waitForTimeout(60);
        check((await p.inputValue("#ipam0net")) === "" && /saving the IPAM sheet/.test(await p.$eval("#bmUmsg", (n) => n.textContent)), tag + "Undo takes back saving the sheet");
        await fill(good);
        check((await p.$$("#ipam fieldset.goodrow")).length === groups.length && new RegExp(groups.length + " of " + groups.length + " blocks check out").test(await p.$eval("#ipamSum", (n) => n.textContent)), tag + "every block checks out");
      } else if (job === "SO-J5") {
        /* the banner, saved first; a spare port opened but not saved; the laptop's Ethernet in it; the TFTP server started; a copy of
           the RUNNING configuration first (the port open, not saved: the wrong one), caught; then the saved one, twice, read in the
           TFTP tab and listed in the laptop's own Command Prompt; the cable pulled and the port shut again */
        const lapIp = await BJ(p, () => window.__e4b.T.v.lapIp), esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), back = plan.hostname.toLowerCase() + "-confg";
        await dev(p, "tech"); await ser(p, "");
        for (const l of [plan.console, "enable", plan.secret, "configure terminal", "banner motd #" + plan.banner + "#", "end", "copy running-config startup-config", "", "exit", ""]) await ser(p, l);
        const wake = await term(p);
        check(wake.lastIndexOf(plan.banner) > wake.lastIndexOf("con0 is now available") && wake.lastIndexOf(plan.banner) < wake.lastIndexOf("User Access Verification"), tag + "the console wakes with the banner, then asks for the password");
        /* cabled first, into a port still shut: no link, no address; then the port opened from the console brings both */
        await lay(p, "tech", "ETH", "msw", "4");
        check(/Your laptop, ETHERNET[^]*?No link/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "your laptop's Ethernet in port 4, still shut: in the runs table, no link");
        await dev(p, "tech"); await tab(p, "TFTP server");
        check(/Stopped/.test(await p.$eval(".tftp", (n) => n.textContent)), tag + "the TFTP server tab: stopped at first");
        await p.click('.tftp button:text-is("Start the TFTP server")'); await p.waitForTimeout(40);
        check(/Running[^]*No network: Ethernet has no link/.test(await p.$eval(".tftp", (n) => n.textContent)), tag + "started on a port still shut: no link, nothing to listen on");
        await tab(p, "Serial terminal");
        for (const l of [plan.console, "enable", plan.secret, "configure terminal", "interface gi0/4", "no shutdown", "end"]) await ser(p, l);
        check(/Your laptop, ETHERNET[^]*?Link, 1 Gb\/s/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "port 4 opened: the laptop's run has a link");
        await tab(p, "TFTP server");
        check(new RegExp("Running[^]*" + esc(lapIp) + ", UDP port 69").test(await p.$eval(".tftp", (n) => n.textContent)), tag + "started: it listens on the address the office's router gave the laptop");
        await tab(p, "Serial terminal"); await ser(p, "copy running-config tftp:");
        check((await promptNow(p)) === "Address or name of remote host []? ", tag + "copy asks for the server's address");
        await ser(p, lapIp); check((await promptNow(p)) === "Destination filename [" + back + "]? ", tag + "then the file name, offering the switch's own (" + back + ")");
        await ser(p, ""); check(/!!\n\d+ bytes copied in/.test(await term(p)), tag + "!! and the bytes copied");
        t = await checkJob(p); check(/differs from show startup-config/.test(t), tag + "a copy of the running configuration with the port open, not saved: the check says it isn't the saved one");
        await dev(p, "tech");
        for (const l of ["copy startup-config tftp:", lapIp, "", "copy startup-config tftp:", lapIp, plan.baseline]) await ser(p, l);
        await tab(p, "TFTP server");
        const files = await p.$$eval(".tftp .tfiles li b", (l) => l.map((x) => x.textContent));
        check(files.length === 2 && files[0] === back && files[1] === plan.baseline, tag + "the TFTP tab lists the backup (replaced) and the baseline");
        await p.click('.tftp button[aria-label="Read ' + plan.baseline + '"]'); await p.waitForTimeout(40);
        const txt = await p.$eval(".tftpfile pre", (n) => n.textContent);
        check(txt.includes("banner motd ^C" + plan.banner + "^C") && /interface GigabitEthernet0\/4\n shutdown\n/.test(txt), tag + "Read: the baseline holds the banner, and port 4 shut, as saved");
        await tab(p, "Command Prompt"); await type(p, "ipconfig");
        check(new RegExp("IPv4 Address[ .]*: " + esc(lapIp)).test(await term(p)) && /C:\\Users\\tech>/.test(await promptNow(p)), tag + "your laptop's own Command Prompt: its address by ipconfig");
        await type(p, "dir C:\\TFTP-Root"); check(new RegExp(esc(plan.baseline)).test(await term(p)) && /2 File\(s\)/.test(await term(p)), tag + "dir C:\\TFTP-Root lists the two files");
        await p.click('#runs tr:has-text("Your laptop, ETHERNET") button:text-is("Pull")'); await p.waitForTimeout(40);
        t = await checkJob(p); check(/not disabled/.test(t), tag + "the cable pulled, the port still open: the check says so");
        await dev(p, "tech"); await tab(p, "Serial terminal");
        for (const l of ["configure terminal", "interface gi0/4", "shutdown", "end"]) await ser(p, l);
        await tab(p, "Physical"); await p.waitForTimeout(60);
        check(/ETHERNET: empty\./.test(await p.$eval(".pane", (n) => n.textContent)) && /USB serial adapter is plugged in/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "your laptop's Physical tab: Ethernet empty, the serial adapter in");
      } else if (job === "SO-J6") {
        /* the replacement from its box: cabled as the backup says, a temporary address of the records' own on VLAN 1, your laptop on a
           spare port, the backup copied in (the prompt takes the office's name), the keys made again, the changed key seen at the front
           desk and checked against the switch's own fingerprint before it's forgotten, saved, the laptop's cable pulled */
        const lapIp = await BJ(p, () => window.__e4b.T.v.lapIp), back = plan.hostname.toLowerCase() + "-confg", esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        check(/Managed switch/.test(await p.$eval(".tray", (n) => n.textContent).catch(() => "")), tag + "the replacement is in the box tray");
        await place(p, "msw", "closet"); await lay(p, "tech", "USB-C", "msw", "CONSOLE");
        await lay(p, "router", "LAN 1", "msw", "1"); await lay(p, "msw", "2", "pc", "NIC"); await lay(p, "msw", "3", "printer", "NET");
        await dev(p, "tech"); await ser(p, "");
        check((await promptNow(p)) === "Switch>", tag + "the replacement wakes with its factory prompt, asking for nothing");
        for (const l of ["enable", "configure terminal", "interface vlan 1", "ip address " + plan.ip + " " + plan.mask, "no shutdown", "end"]) await ser(p, l);
        await lay(p, "tech", "ETH", "msw", "4");
        await dev(p, "tech"); await tab(p, "TFTP server");
        const files = await p.$$eval(".tftp .tfiles li b", (l) => l.map((x) => x.textContent));
        check(files.indexOf(back) >= 0 && files.indexOf(plan.baseline) >= 0, tag + "the TFTP tab still holds last visit's backup and baseline");
        await p.click('.tftp button:text-is("Start the TFTP server")'); await p.waitForTimeout(40);
        await tab(p, "Serial terminal"); await ser(p, "copy tftp: running-config");
        check((await promptNow(p)) === "Address or name of remote host []? ", tag + "copy tftp: asks for the server");
        await ser(p, lapIp); check((await promptNow(p)) === "Source filename []? ", tag + "then the file to fetch");
        await ser(p, back); check((await promptNow(p)) === "Destination filename [running-config]? ", tag + "then where it goes, offering running-config");
        await ser(p, "");
        check(new RegExp("Loading " + esc(back) + " from " + esc(lapIp) + " \\(via Vlan1\\): !\\n\\[OK - \\d+ bytes\\]").test(await term(p)) && (await promptNow(p)) === plan.hostname + "#", tag + "the backup loads, and the prompt takes the office's name");
        t = await checkJob(p); check(/connection refused/.test(t) && !/factory settings/.test(t), tag + "the check: the configuration is back; SSH is refused (no keys)");
        await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ssh " + plan.user + "@" + plan.ip);
        check(/port 22: Connection refused/.test(await term(p)), tag + "SSH from the front desk PC: refused, no keys on the new switch");
        await dev(p, "tech"); for (const l of ["configure terminal", "crypto key generate rsa modulus 2048", "end", "show crypto key mypubkey rsa"]) await ser(p, l);
        const own = ((await term(p)).match(/Fingerprint \(SHA256, as SSH clients show it\): (SHA256:\S+)/g) || []).pop() || "";
        await dev(p, "pc"); await type(p, "ssh " + plan.user + "@" + plan.ip);
        const warn = await term(p), fp = (warn.match(/The fingerprint for the RSA key sent by the remote host is\n(SHA256:\S+)\./) || [])[1];
        check(/REMOTE HOST IDENTIFICATION HAS CHANGED/.test(warn) && !!fp && own.indexOf(fp) >= 0, tag + "the front desk PC warns the key changed; its fingerprint is the new switch's own");
        await type(p, "ssh-keygen -R " + plan.ip); check(/known_hosts updated/.test(await term(p)), tag + "ssh-keygen -R forgets the old key");
        await type(p, "ssh " + plan.user + "@" + plan.ip); check(/Permanently added/.test(await term(p)), tag + "SSH again: the new key is added");
        await type(p, plan.userPw); check((await promptNow(p)) === plan.hostname + ">", tag + "and the office's login works (the backup's hashed secret)");
        await type(p, "exit");
        await dev(p, "tech"); await ser(p, "copy running-config startup-config"); await ser(p, "");
        await p.click('#runs tr:has-text("Your laptop, ETHERNET") button:text-is("Pull")'); await p.waitForTimeout(40);
      } else if (job === "SO-J7") {
        /* the new hire's PC unboxed at their desk and cabled to a spare port (shut, so no link), the port opened and named, the PC online
           by itself, saved; the backup goes stale and the check says so; refreshed from your laptop on the router's spare port */
        const lapIp = await BJ(p, () => window.__e4b.T.v.lapIp), esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        check(/New hire's PC/.test(await p.$eval(".tray", (n) => n.textContent).catch(() => "")), tag + "the new hire's PC is in the box tray");
        await place(p, "hire", "open"); await lay(p, "msw", "5", "hire", "NIC");
        check(/New hire's PC, NIC[^]*?12 m[^]*?No link|Managed switch, port 5[^]*?New hire's PC[^]*?No link/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "the 12 m run to the new desk: no link, its port is shut");
        await dev(p, "tech"); await ser(p, "");
        for (const l of [plan.console, "enable", plan.secret, "show interfaces status"]) await ser(p, l);
        check(/Gi0\/5\s+disabled/.test(await term(p)), tag + "show interfaces status: Gi0/5 disabled, as every spare");
        for (const l of ["configure terminal", "interface gi0/5", "description " + plan.desc.hire, "no shutdown", "end"]) await ser(p, l);
        await dev(p, "hire"); await tab(p, "Command Prompt"); await type(p, "ipconfig");
        const hip = ((await term(p)).match(/IPv4 Address[ .]*: ([\d.]+)/) || [])[1] || "";
        check(!!hip && !/^169\.254/.test(hip), tag + "the port opened: the new hire's PC has its address from the router (" + hip + ")");
        await type(p, "ping " + (await BJ(p, () => window.__e4b.T.sim.d.printer.ifaces[0].cfg.ip)));
        check(/Reply from/.test(await term(p)), tag + "and it reaches the printer");
        await dev(p, "tech"); await ser(p, "copy running-config startup-config"); await ser(p, "");
        t = await checkJob(p); check(/differs from show startup-config/.test(t), tag + "saved: the backup on your laptop is now out of date, and the check says so");
        await lay(p, "tech", "ETH", "router", "LAN 2");
        await dev(p, "tech"); await tab(p, "TFTP server"); await p.click('.tftp button:text-is("Start the TFTP server")'); await p.waitForTimeout(40);
        await tab(p, "Serial terminal");
        for (const l of ["copy startup-config tftp:", lapIp, ""]) await ser(p, l);
        check(/!!\n\d+ bytes copied in/.test(await term(p)), tag + "the saved configuration copied again under the switch's own name");
        await p.click('#runs tr:has-text("Your laptop, ETHERNET") button:text-is("Pull")'); await p.waitForTimeout(40);
        void esc;
      } else if (job === "SO-J8") {
        /* the printer offline in the manager's office: its new run found in the runs table, on a shut port; the port opened with the
           printer's settings, and show interfaces proves the duplex; the old port's label taken off and the port shut; the backup refreshed */
        const lapIp = await BJ(p, () => window.__e4b.T.v.lapIp), np = await BJ(p, () => window.__e4b.T.v.newPort), prIp = await BJ(p, () => window.__e4b.T.sim.d.printer.ifaces[0].cfg.ip);
        const runs = await p.$eval("#runs", (n) => n.textContent);
        check(new RegExp("Managed switch, port " + np + "[^]*?Office printer, NET[^]*?22 m[^]*?No link").test(runs), tag + "the runs table: the cabler's 22 m run from the printer lands on port " + np + ", no link");
        check(/Managed switch, port 3[^]*?Open-plan wall jack/.test(runs) && !!(await p.$('#devtabs [data-d="ojack"]')), tag + "the old run is still in port 3, to the open-plan office's wall jack, which has a device button");
        await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + prIp);
        check(/Request timed out|Destination host unreachable/.test(await term(p)), tag + "the front desk PC can't reach the printer");
        await dev(p, "tech"); await ser(p, "");
        for (const l of [plan.console, "enable", plan.secret, "show interfaces status"]) await ser(p, l);
        check(new RegExp("Gi0/" + np + "\\s+disabled").test(await term(p)) && new RegExp("Gi0/3\\s+" + plan.desc.printer + "\\s+notconnect").test(await term(p)), tag + "show interfaces status: the new port disabled, the old one still named for the printer, notconnect");
        for (const l of ["configure terminal", "interface gi0/" + np, "description " + plan.desc.printer, "speed 100", "duplex full", "no shutdown", "interface gi0/3", "no description", "no speed", "no duplex", "shutdown", "end", "show interfaces gi0/" + np]) await ser(p, l);
        const sh = await term(p); check(/Full-duplex, 100Mb\/s/.test(sh.slice(sh.lastIndexOf("GigabitEthernet0/" + np + " is"))), tag + "show interfaces on the new port: full duplex, 100 Mb/s");
        await dev(p, "pc"); await type(p, "ping " + prIp); check(/Reply from/.test(await term(p)), tag + "the front desk PC reaches the printer again");
        await dev(p, "tech"); await ser(p, "copy running-config startup-config"); await ser(p, "");
        await lay(p, "tech", "ETH", "router", "LAN 2");
        await dev(p, "tech"); await tab(p, "TFTP server"); await p.click('.tftp button:text-is("Start the TFTP server")'); await p.waitForTimeout(40);
        await tab(p, "Serial terminal"); for (const l of ["copy startup-config tftp:", lapIp, ""]) await ser(p, l);
        await p.click('#runs tr:has-text("Your laptop, ETHERNET") button:text-is("Pull")'); await p.waitForTimeout(40);
      } else if (job === "SO-J9") {
        /* no cord and no map: the runs table hides which back port each run is on; each run toned at its far end (the three desks and both
           empty wall jacks) and found with the probe; the panel's back takes no cord; each desk patched to the switch port named for it; the
           map written and saved */
        const v = await BJ(p, () => ({ P: window.__e4b.T.v.P, set: window.__e4b.T.v.set })), found = {};
        const runs = await p.$eval("#runs", (n) => n.textContent);
        check((runs.match(/Patch panel, a run punched down at the back/g) || []).length === 5 && !/punched down at the back\)/.test(runs), tag + "the runs table lists the five runs at the panel's back, without saying which port each is on");
        p.setDefaultTimeout(30000);   /* each Physical tab builds its 3D model: on a busy machine that holds the page for seconds */
        for (const id of ["pc", "printer", "hire", "ojack", "mjack"]) {
          await dev(p, id); if (!/jack$/.test(id)) await tab(p, "Physical");
          await p.click('.cabs li:has-text("' + (/jack$/.test(id) ? "run from this jack" : "wall jack") + '") button:text-is("Put the tone generator on it")'); await p.waitForTimeout(40);
          await dev(p, "pp"); await p.click("#probeBtn"); await p.waitForTimeout(40);
          found[id] = ((await p.$eval(".phys", (n) => n.textContent)).match(/The probe screams at the back of port (\d+)/) || [])[1];
        }
        p.setDefaultTimeout(5000);
        check(Object.keys(v.P).every((id) => found[id] === v.P[id]), tag + "the tone and the probe find every run's panel port (" + Object.keys(found).map((k) => k + " " + found[k]).join(", ") + ")");
        await p.selectOption("#bmAd", "pp");
        check(!(await p.$$eval("#bmAp option", (l) => l.some((o) => /R$/.test(o.value)))), tag + "the Lay form offers only the panel's front ports");
        await dev(p, "tech"); await ser(p, ""); for (const l of [plan.console, "enable", plan.secret, "show interfaces status"]) await ser(p, l);
        const st = await term(p);
        check(["pc", "printer", "hire"].every((id) => new RegExp(v.set[id].replace("GigabitEthernet", "Gi").replace("/", "\\/") + "\\s+" + plan.desc[id] + "\\s+notconnect").test(st)), tag + "show interfaces status: each desk's port named, notconnect");
        for (const id of ["pc", "printer", "hire"]) await lay(p, "pp", found[id], "msw", v.set[id].replace("GigabitEthernet0/", ""));
        check(/Patch panel, port \d+[^]*?0\.5 m/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "each patch cord is 0.5 m");
        t = await checkJob(p); check(/cable map is empty/.test(t), tag + "patched: the check says the map is still empty");
        const room = { pc: "front", printer: "manager", hire: "open", ojack: "open", mjack: "meeting" };
        for (const id of Object.keys(room)) await p.selectOption("#cm" + found[id], room[id]);
        await p.click("#cmapSave"); await p.waitForTimeout(60);
        check(/Saved/.test(await p.$eval("#cmapSum", (n) => n.textContent)), tag + "the map says Saved");
        await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping 203.0.113.80"); check(/Reply from 203\.0\.113\.80/.test(await term(p)), tag + "the front desk PC is online through the panel");
      } else if (job === "SO-J10") {
        /* the back office switch placed; the fibre refused into empty slots; a single-mode module tried at the closet end and caught by the
           check, swapped for an SX; the closet's fibre port opened and named, light in both directions; the back office PC online; the
           closet switch saved and backed up; your laptop carried to the back office for the new switch's console, named, locked, saved */
        const lapIp = await BJ(p, () => window.__e4b.T.v.lapIp), prIp = await BJ(p, () => window.__e4b.T.sim.d.printer.ifaces[0].cfg.ip);
        check(/Back office switch/.test(await p.$eval(".tray", (n) => n.textContent).catch(() => "")), tag + "the back office switch is in the box tray");
        await place(p, "bsw", "closet"); check(/goes in the back office/.test(await p.$eval("#bmPmsg", (n) => n.textContent)), tag + "the back office switch has its own place, in the back office");
        await place(p, "bsw", "meeting");
        await lay(p, "msw", "SFP1", "bsw", "SFP1"); check(/Put a module in the .*SFP1 first: the fibre's LC plug goes into the module/.test(await p.$eval("#bmLmsg", (n) => n.textContent)), tag + "no module, no fibre: the Lay form says so");
        p.setDefaultTimeout(30000);   /* a Physical tab builds its 3D model */
        await dev(p, "msw"); await tab(p, "Physical");
        await p.click('.acts:has-text("SFP1: empty") button:text-is("Put in a 1000BASE-LX module")'); await p.waitForTimeout(60);
        await dev(p, "bsw"); await tab(p, "Physical");
        await p.click('.acts:has-text("SFP1: empty") button:text-is("Put in a 1000BASE-SX module")'); await p.waitForTimeout(60);
        p.setDefaultTimeout(5000);
        await lay(p, "msw", "SFP1", "bsw", "SFP1");
        check(/Managed switch, SFP1[^]*?Back office switch, SFP1[^]*?35 m/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "the fibre run, 35 m, between the two SFP1 slots");
        await lay(p, "bsw", "1", "mpc", "NIC");
        t = await checkJob(p); check(/single-mode/.test(t), tag + "an LX at the closet end: the check reads the module against the run");
        p.setDefaultTimeout(30000); await dev(p, "msw"); await tab(p, "Physical");
        await p.click('.acts:has-text("SFP1: 1000BASE-LX") button:text-is("Swap in a 1000BASE-SX module")'); await p.waitForTimeout(60); p.setDefaultTimeout(5000);
        await dev(p, "tech"); await tab(p, "Serial terminal"); await ser(p, "");
        for (const l of [plan.console, "enable", plan.secret, "show interfaces status"]) await ser(p, l);
        check(/Gi0\/25\s+disabled/.test(await term(p)), tag + "show interfaces status: the fibre port Gi0/25 disabled, as every spare");
        for (const l of ["configure terminal", "interface gi0/25", "description " + plan.desc.fibre, "no shutdown", "end", "show interfaces transceiver"]) await ser(p, l);
        check(/Gi0\/25\s+33\.8\s+3\.29\s+-5\.6\s+-6\.1/.test(await term(p)), tag + "show interfaces transceiver: light both ways on Gi0/25");
        await ser(p, "copy running-config startup-config"); await ser(p, "");
        await dev(p, "mpc"); await tab(p, "Command Prompt"); await type(p, "ipconfig");
        if (/169\.254\./.test(await term(p))) await type(p, "ipconfig /renew");
        await type(p, "ping " + prIp); check(/Reply from/.test(await term(p)), tag + "the back office PC reaches the printer across the fibre");
        await lay(p, "tech", "ETH", "router", "LAN 2");
        await dev(p, "tech"); await tab(p, "TFTP server"); await p.click('.tftp button:text-is("Start the TFTP server")'); await p.waitForTimeout(40);
        await tab(p, "Serial terminal"); for (const l of ["copy startup-config tftp:", lapIp, ""]) await ser(p, l);
        await p.click('#runs tr:has-text("Your laptop, ETHERNET") button:text-is("Pull")'); await p.waitForTimeout(40);
        await p.click('#runs tr:has-text("Your laptop, USB-C") button:text-is("Pull")'); await p.waitForTimeout(40);
        await lay(p, "tech", "USB-C", "bsw", "CONSOLE"); check(/same room/.test(await p.$eval("#bmLmsg", (n) => n.textContent)), tag + "the console cable doesn't reach the back office from the closet");
        await place(p, "tech", "meeting"); await lay(p, "tech", "USB-C", "bsw", "CONSOLE");
        await dev(p, "tech"); await tab(p, "Serial terminal"); await ser(p, "");
        check((await promptNow(p)) === "Switch>", tag + "the back office switch's console: a factory prompt");
        for (const l of ["enable", "configure terminal", "hostname " + plan.bswHost, "enable secret " + plan.secret, "line console 0", "password " + plan.console, "login", "end", "copy running-config startup-config", ""]) await ser(p, l);
        check((await promptNow(p)) === plan.bswHost + "#", tag + "named " + plan.bswHost + " and saved");
      } else if (job === "SO-J3") {
        /* the printer's port, as found: half duplex, and the late collisions climb each time you look */
        await dev(p, "tech"); await ser(p, "");
        for (const l of [plan.console, "enable", plan.secret]) await ser(p, l);
        await ser(p, "show interfaces gi0/3"); const t1 = await term(p); await ser(p, "show interfaces gi0/3");
        const lates = [...(await term(p)).matchAll(/(\d+) late collision/g)].map((m) => +m[1]);
        check(/Half-duplex, 100Mb\/s/.test(t1) && lates.length >= 2 && lates[lates.length - 1] > lates[lates.length - 2], tag + "show interfaces on the printer's port: half duplex, late collisions climbing (" + lates.slice(-2).join(" then ") + ")");
        t = await checkJob(p); check(/late collisions climb/.test(t) || (await p.$$("#check .rq.bad")).length === 3, tag + "the first check finds the descriptions, the printer's port and the unused ports to do");
        for (const l of ["configure terminal", "interface gi0/1", "description " + plan.desc.router, "interface gi0/2", "description " + plan.desc.pc, "interface gi0/3", "description " + plan.desc.printer, "speed 100", "duplex full"]) await ser(p, l);
        check((await promptNow(p)) === plan.hostname + "(config-if)#", tag + "interface configuration mode in the prompt");
        await ser(p, "interface range gi0/4 - 28");
        check((await promptNow(p)) === plan.hostname + "(config-if-range)#", tag + "interface range mode in the prompt");
        await ser(p, "shutdown"); await ser(p, "end"); await ser(p, "show interfaces status");
        const st = await term(p);
        check(new RegExp("Gi0/3\\s+" + plan.desc.printer + "\\s+connected\\s+1\\s+full\\s+100\\b").test(st), tag + "show interfaces status: the printer's port named, connected, full duplex, 100");
        check(/Gi0\/4\s+disabled/.test(st) && /Gi0\/28\s+disabled/.test(st), tag + "show interfaces status: the spare ports and fibre slots disabled");
        await ser(p, "show interfaces gi0/3"); const t3 = await term(p);
        check(/Full-duplex, 100Mb\/s/.test(t3.slice(t3.lastIndexOf("GigabitEthernet0/3 is"))) && /\b0 late collision/.test(t3.slice(t3.lastIndexOf("GigabitEthernet0/3 is"))), tag + "the printer's port now full duplex with no late collisions");
        t = await checkJob(p); check((await p.$$("#check .rq.bad")).length === 1, tag + "not saved yet: only the saving line is not met");
        await dev(p, "tech"); await ser(p, "copy running-config startup-config"); await ser(p, "");
      } else {
        for (const port of ["2", "3"]) { await p.click('#runs tr:has-text("Old 8-port switch, port ' + port + '") button:text-is("Pull")'); await p.waitForTimeout(40); }
        await p.click('#runs tr:has-text("Office router, LAN 1") button:text-is("Pull")'); await p.waitForTimeout(40);
        await lay(p, "router", "LAN 1", "msw", "1"); await lay(p, "msw", "2", "pc", "NIC"); await lay(p, "msw", "3", "printer", "NET");
        check(/18 m, the network closet to the front desk/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "the run to the front desk is 18 m");
        await dev(p, "tech"); await ser(p, "");
        check((await p.getAttribute(".term .cmdin", "type")) === "password", tag + "the saved console password is asked for after the move");
        for (const l of [plan.console, "enable", plan.secret, "configure terminal", "interface vlan 1"]) await ser(p, l);
        check((await promptNow(p)) === plan.hostname + "(config-if)#", tag + "interface configuration mode in the prompt");
        for (const l of ["ip address " + plan.ip + " " + plan.mask, "no shutdown", "exit", "ip default-gateway " + plan.gw, "ip domain-name " + plan.domain, "crypto key generate rsa modulus 2048", "username " + plan.user + " secret " + plan.userPw, "line vty 0 15", "login local", "transport input ssh", "end"]) await ser(p, l);
        /* SSH from the front desk PC before saving: it works now; the check still wants it saved */
        await dev(p, "pc"); await tab(p, "Command Prompt");
        await type(p, "telnet " + plan.ip); check(/Could not open connection to the host, on port 23/.test(await term(p)), tag + "Telnet from the PC is refused");
        await type(p, "ssh " + plan.user + "@" + plan.ip);
        check((await promptNow(p)) === plan.user + "@" + plan.ip + "'s password: " && (await p.getAttribute(".term .cmdin", "type")) === "password", tag + "ssh asks for the user's password, hidden");
        await type(p, plan.userPw); check((await promptNow(p)) === plan.hostname + ">", tag + "SSH from the PC logs in to the switch");
        await type(p, "show ip interface brief"); check(new RegExp("Vlan1\\s+" + plan.ip.replace(/\./g, "\\.")).test(await term(p)), tag + "show ip interface brief over SSH shows VLAN 1's address");
        await type(p, "exit"); check(new RegExp("Connection to " + plan.ip.replace(/\./g, "\\.") + " closed").test(await term(p)) && /C:\\Users\\/.test(await promptNow(p)), tag + "exit closes the SSH session, back at Windows' prompt");
        t = await checkJob(p); check((await p.$$("#check .rq.bad")).length === 1, tag + "not saved yet: only the saving line is not met");
        await dev(p, "tech"); await ser(p, "copy running-config startup-config"); await ser(p, "");
        await p.click("#vLog"); await p.waitForTimeout(40);
        check(new RegExp(plan.ip.replace(/\./g, "\\.")).test(await p.$eval('#net [data-d="msw"]', (n) => n.textContent)), tag + "the logical diagram shows the switch's management address");
        await p.click("#vPhy");
      }
      t = await checkJob(p);
      const n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(t) && /Job .* done/.test(t), tag + "every line met through the page (" + (t.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      await p.click("#vLog"); await p.waitForTimeout(60);
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the finished office's logical diagram: all " + pn.n + " port names on it, clear of every label, tile and other port name" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(40);
      const fp = await labelsClear(p, "plan"); check(fp.n > 0 && !fp.out.length, tag + "the finished office's floor plan: all " + fp.n + " names of devices and rooms on it, clear of each other and of every tile" + (fp.out.length ? " (" + fp.out.join("; ") + ")" : ""));
      await dysClear(p, tag + "the finished office");
      await p.reload(); await p.waitForTimeout(350);
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)) && /done 1×|Done 1×/.test(await p.$eval('#queue [data-j="' + job + '"]', (n) => n.textContent)), tag + "still done after a reload, and the list counts it");
      if (job === "SO-J2") check(new RegExp("1 of " + LEVELS[1].jobs.length + " work orders done").test((await lv(p, 2)).text) && !/on the way/.test((await lv(p, 2)).text), tag + "the level counts its work orders, and says nothing more is coming (" + (await lv(p, 2)).text + ")");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }
}

/* the small business complete (16 November 2026: its 10 work orders and 15 tickets all built, SB-15 the last): with every ticket
   solved and every work order but the last done, finishing the last one finishes Level 3 and opens the campus (Level 4, stage 1) */
if (!process.env.ONLY || process.env.ONLY === "business" || process.env.ONLY === "tickets-business") {
  const { LEVELS } = await import("../js/desk/levels.js");
  const net = { t: {}, solved: Object.fromEntries(LEVELS[0].tickets.concat(LEVELS[1].tickets, LEVELS[2].tickets).map((id) => [id, 1])) };
  const lastJob = LEVELS[2].jobs[LEVELS[2].jobs.length - 1];
  const built = { j: {}, done: Object.fromEntries(LEVELS[0].jobs.concat(LEVELS[1].jobs, LEVELS[2].jobs.slice(0, -1)).map((id) => [id, 1])) };
  const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addInitScript(([n, b]) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify(n)); localStorage.setItem("e4-build-v1", JSON.stringify(b)); sessionStorage.setItem("seeded", "1"); } }, [net, built]);
  const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on("pageerror", (e) => errs.push("business finished: " + e.message));
  const tag = "levels, the small business finished: ";
  try {
    await p.goto(base + "index.html"); await p.waitForTimeout(350);
    const before = await p.$eval('#left [data-level="3"]', (n) => n.textContent);
    check(before === "Level 3 · Small business15 of 15 tickets, 9 of 10 work orders done", tag + "before the last work order, Level 3 counts 15 of 15 tickets and 9 of 10 work orders, and says nothing more is coming (" + before + ")");
    await p.click('#left [data-level="3"]'); await p.waitForTimeout(60);
    check(!/on the way|built later/i.test(await p.$eval("#queue", (n) => n.textContent)), tag + "the desk's queue for the small business says nothing more is coming");
    await p.goto(base + "build.html"); await p.waitForTimeout(350);
    await p.evaluate((id) => { const c = window.__e4b; c.openJob(id, true, 2026); const J = c.T; J.def.solve(J.v, J.sim).forEach((a) => c.act(a)); }, lastJob);
    await p.click("#doCheck"); await p.waitForTimeout(150);   /* the real button: it's what counts a job done */
    const box = await p.$eval("#check", (n) => n.textContent);
    check(/Level 3 finished/.test(box) && /The campus is open: level 4/.test(box) && !/on the way|so far|still being built/.test(box), tag + lastJob + "'s done box says Level 3 is finished and the campus is open (" + box.slice(box.indexOf("Level 3"), box.indexOf("Level 3") + 70) + ")");
    await p.goto(base + "index.html"); await p.waitForTimeout(350);
    const L3 = await p.$eval('#left [data-level="3"]', (n) => n.textContent), L4 = await p.$eval('#left [data-level="4"]', (n) => n.textContent);
    check(/Finished: 15 of 15 tickets, 10 of 10 work orders/.test(L3), tag + "Level 3 says finished, 15 of 15 tickets and 10 of 10 work orders (" + L3 + ")");
    const nT4b = LEVELS[3].tickets.length; check(L4 === "Level 4 · Campus0 of " + nT4b + " ticket" + (nT4b === 1 ? "" : "s") + ", 0 of " + LEVELS[3].jobs.length + " work orders done" + (LEVELS[3].coming ? " · " + LEVELS[3].coming : "") && !/built later/.test(L4) && !(await p.$eval('#left [data-level="4"]', (n) => n.parentNode.classList.contains("locked"))), tag + "Level 4 is open, counts its tickets and work orders, and says more are on the way (" + L4 + ")");
  } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
  await ctx.close();
}

/* the campus complete (23 November 2026: its 10 work orders and 15 tickets all built, CP-15 the last): with every ticket solved and every
   work order but the last done, finishing the last one finishes Level 4 and opens the enterprise level (24 November 2026: EN-J1 built;
   before that, it said the enterprise level was built later) (campus-desk too: the desk's plants on the levels need it) */
if (!process.env.ONLY || process.env.ONLY === "campus" || process.env.ONLY === "tickets-campus" || process.env.ONLY === "campus-desk") {
  const { LEVELS } = await import("../js/desk/levels.js");
  const net = { t: {}, solved: Object.fromEntries(LEVELS.slice(0, 4).flatMap((L) => L.tickets).map((id) => [id, 1])) };
  const lastJob = LEVELS[3].jobs[LEVELS[3].jobs.length - 1];
  const built = { j: {}, done: Object.fromEntries(LEVELS.slice(0, 3).flatMap((L) => L.jobs).concat(LEVELS[3].jobs.slice(0, -1)).map((id) => [id, 1])) };
  const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addInitScript(([n, b]) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify(n)); localStorage.setItem("e4-build-v1", JSON.stringify(b)); sessionStorage.setItem("seeded", "1"); } }, [net, built]);
  const p = await ctx.newPage(); p.setDefaultTimeout(20000); p.on("pageerror", (e) => errs.push("campus finished: " + e.message));
  const tag = "levels, the campus finished: ";
  try {
    await p.goto(base + "index.html", { timeout: 60000 }); await p.waitForTimeout(350);
    const before = await p.$eval('#left [data-level="4"]', (n) => n.textContent);
    check(before === "Level 4 · Campus15 of 15 tickets, 9 of 10 work orders done", tag + "before the last work order, Level 4 counts 15 of 15 tickets and 9 of 10 work orders, and says nothing more is coming (" + before + ")");
    await p.click('#left [data-level="4"]'); await p.waitForTimeout(60);
    check(!/on the way|built later/i.test(await p.$eval("#queue", (n) => n.textContent)), tag + "the desk's queue for the campus says nothing more is coming");
    await p.goto(base + "build.html", { timeout: 60000 }); await p.waitForTimeout(350);
    await p.evaluate((id) => { const c = window.__e4b; c.openJob(id, true, 2026); const J = c.T; J.def.solve(J.v, J.sim).forEach((a) => c.act(a)); }, lastJob);
    await p.click("#doCheck"); await p.waitForTimeout(400);   /* the real button: it's what counts a job done */
    const box = await p.$eval("#check", (n) => n.textContent);
    check(/Level 4 finished/.test(box) && /The enterprise level is open: level 5/.test(box) && !/on the way|so far|still being built/.test(box), tag + lastJob + "'s done box says Level 4 is finished and the enterprise level is open (" + box.slice(box.indexOf("Level 4"), box.indexOf("Level 4") + 70) + ")");
    await p.goto(base + "index.html", { timeout: 60000 }); await p.waitForTimeout(350);
    const L4 = await p.$eval('#left [data-level="4"]', (n) => n.textContent), L5 = await p.$eval('#left [data-level="5"]', (n) => n.textContent);
    check(/Finished: 15 of 15 tickets, 10 of 10 work orders/.test(L4), tag + "Level 4 says finished, 15 of 15 tickets and 10 of 10 work orders (" + L4 + ")");
    const nT5 = LEVELS[4].tickets.length, nJ5 = LEVELS[4].jobs.length, parts5 = [nT5 ? "0 of " + nT5 + " ticket" + (nT5 === 1 ? "" : "s") : "", "0 of " + nJ5 + " work order" + (nJ5 === 1 ? "" : "s")].filter(Boolean).join(", ");
    check(L5 === "Level 5 · Enterprise" + parts5 + " done" + (LEVELS[4].coming ? " · " + LEVELS[4].coming : "") && !/built later/.test(L5) && !(await p.$eval('#left [data-level="5"]', (n) => n.parentNode.classList.contains("locked"))), tag + "Level 5 is open, counts its tickets and work orders, and says more are on the way (" + L5 + ")");
  } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
  await ctx.close();
}

/* the enterprise complete (5 December 2026: its 10 work orders and 15 tickets all built, EN-15 the last): with every ticket solved and every
   work order but the last done, finishing the last one finishes Level 5, the last level: its done box says every level is finished, nothing
   more is coming anywhere (enterprise-desk too: the desk's plants on the levels need it) */
if (!process.env.ONLY || process.env.ONLY === "enterprise" || process.env.ONLY === "tickets-enterprise" || process.env.ONLY === "enterprise-desk") {
  const { LEVELS } = await import("../js/desk/levels.js");
  const net = { t: {}, solved: Object.fromEntries(LEVELS.flatMap((L) => L.tickets).map((id) => [id, 1])) };
  const lastJob = LEVELS[4].jobs[LEVELS[4].jobs.length - 1];
  const built = { j: {}, done: Object.fromEntries(LEVELS.slice(0, 4).flatMap((L) => L.jobs).concat(LEVELS[4].jobs.slice(0, -1)).map((id) => [id, 1])) };
  const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addInitScript(([n, b]) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify(n)); localStorage.setItem("e4-build-v1", JSON.stringify(b)); sessionStorage.setItem("seeded", "1"); } }, [net, built]);
  const p = await ctx.newPage(); p.setDefaultTimeout(120000); p.on("pageerror", (e) => errs.push("enterprise finished: " + e.message));
  const tag = "levels, the enterprise finished: ";
  try {
    await p.goto(base + "index.html", { timeout: 60000 }); await p.waitForTimeout(350);
    const before = await p.$eval('#left [data-level="5"]', (n) => n.textContent);
    check(before === "Level 5 · Enterprise15 of 15 tickets, 9 of 10 work orders done", tag + "before the last work order, Level 5 counts 15 of 15 tickets and 9 of 10 work orders, and says nothing more is coming (" + before + ")");
    await p.click('#left [data-level="5"]'); await p.waitForTimeout(60);
    check(!/on the way|built later/i.test(await p.$eval("#queue", (n) => n.textContent)), tag + "the desk's queue for the enterprise says nothing more is coming");
    await p.goto(base + "build.html", { timeout: 60000 }); await p.waitForTimeout(350);
    await p.evaluate((id) => { const c = window.__e4b; c.openJob(id, true, 2026); const J = c.T; J.def.solve(J.v, J.sim).forEach((a) => c.act(a)); }, lastJob);
    await p.click("#doCheck"); await p.waitForTimeout(400);   /* the real button: it's what counts a job done */
    const box = await p.$eval("#check", (n) => n.textContent);
    check(/Level 5 finished/.test(box) && /every level finished: the home level, the small office, the small business, the campus and the enterprise level\./.test(box) && !/on the way|so far|still being built|level 6/.test(box), tag + lastJob + "'s done box says Level 5 is finished, and every level (" + box.slice(box.indexOf("Level 5"), box.indexOf("Level 5") + 120) + ")");
    await p.goto(base + "index.html", { timeout: 60000 }); await p.waitForTimeout(350);
    const L5 = await p.$eval('#left [data-level="5"]', (n) => n.textContent);
    check(/Finished: 15 of 15 tickets, 10 of 10 work orders/.test(L5) && !/on the way/.test(L5), tag + "Level 5 says finished, 15 of 15 tickets and 10 of 10 work orders (" + L5 + ")");
    const all = await p.$$eval('#left [data-level]', (l) => l.map((n) => n.textContent));
    check(all.length === 5 && all.every((t) => /Finished: /.test(t)), tag + "every level says finished (" + all.map((t) => t.slice(0, 40)).join(" | ") + ")");
  } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
  await ctx.close();
}

/* the small office complete (18 October 2026: its 10 work orders and 15 tickets all built): with every ticket solved and every work
   order but the last done, finishing the last one finishes the level and opens the small business (19 October 2026) */
if (!process.env.ONLY || process.env.ONLY === "office") {
  const { LEVELS } = await import("../js/desk/levels.js");
  const net = { t: {}, solved: Object.fromEntries(LEVELS[0].tickets.concat(LEVELS[1].tickets).map((id) => [id, 1])) };
  const lastJob = LEVELS[1].jobs[LEVELS[1].jobs.length - 1];
  const built = { j: {}, done: Object.fromEntries(LEVELS[0].jobs.concat(LEVELS[1].jobs.slice(0, -1)).map((id) => [id, 1])) };
  const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addInitScript(([n, b]) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify(n)); localStorage.setItem("e4-build-v1", JSON.stringify(b)); sessionStorage.setItem("seeded", "1"); } }, [net, built]);
  const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on("pageerror", (e) => errs.push("office finished: " + e.message));
  const tag = "levels, the small office finished: ";
  try {
    await p.goto(base + "build.html"); await p.waitForTimeout(350);
    if (plant) await p.evaluate(plant);
    check(/More work orders/i.test(await p.$eval("#queue", (n) => n.textContent)) === false, tag + "the small office's work orders list says nothing more is coming");
    await p.evaluate((id) => { const c = window.__e4b; c.openJob(id, true, 2026); const J = c.T; J.def.solve(J.v, J.sim).forEach((a) => c.act(a)); }, lastJob);
    await p.click("#doCheck"); await p.waitForTimeout(150);   /* the real button: it's what counts a job done */
    const box = await p.$eval("#check", (n) => n.textContent);
    check(/Level 2 finished/.test(box) && /The small business is open: level 3/.test(box), tag + lastJob + "'s done box says Level 2 is finished, and the small business is open");
    check(!/on the way/.test(box), tag + "and no longer says more is on the way");
    await p.goto(base + "index.html"); await p.waitForTimeout(350);
    const L2 = await p.$eval('#left [data-level="2"]', (n) => n.textContent), L3 = await p.$eval('#left [data-level="3"]', (n) => n.textContent);
    check(/Finished: 15 of 15 tickets, 10 of 10 work orders/.test(L2), tag + "Level 2 says finished, 15 of 15 tickets and 10 of 10 work orders (" + L2 + ")");
    check(L3 === "Level 3 · Small business0 of " + BUSINESS_TICKETS.length + " ticket" + (BUSINESS_TICKETS.length === 1 ? "" : "s") + ", 0 of 10 work orders done" && !(await p.$eval('#left [data-level="3"]', (n) => n.parentNode.classList.contains("locked"))), tag + "Level 3 is open, counts its work orders, and says nothing more is coming (" + L3 + ")");
    await p.click('#left [data-level="2"]'); await p.waitForTimeout(60);
    check(!/on the way|built later/i.test(await p.$eval("#queue", (n) => n.textContent)), tag + "the desk's queue for the small office says nothing more is coming");
  } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
  await ctx.close();
}

/* Level 3, the small business (19 October 2026): the lock (the small office not finished, then finished), then SB-J1 and SB-J2
   done entirely through the page, every step as a student takes it: the Place and Lay forms, the Pull buttons in the runs table,
   the serial terminal on the router's and the switch's console, each PC's Command Prompt. Along the way, what the page shows:
   the router's prompt, passwords hidden, its Lights and Physical tabs, NAT's translations, the trunk, both drawings */
if (!process.env.ONLY || process.env.ONLY === "business") {
  const { LEVELS } = await import("../js/desk/levels.js");
  const solvedTo = (n) => ({ t: {}, solved: Object.fromEntries(LEVELS.slice(0, n).flatMap((L) => L.tickets).map((id) => [id, 1])) });
  const doneTo = (n) => Object.fromEntries(LEVELS.slice(0, n).flatMap((L) => L.jobs).map((id) => [id, 1]));
  async function zpage(file, o) {
    const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
    await ctx.addInitScript((o) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify(o.net)); localStorage.setItem("e4-build-v1", JSON.stringify(o.build)); sessionStorage.setItem("seeded", "1"); } }, o);
    const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on("pageerror", (e) => errs.push("business " + file + ": " + e.message));
    await p.goto(base + file); await p.waitForTimeout(350);
    if (plant) await p.evaluate(plant);
    return { p, ctx };
  }
  const lv = (p, n) => p.$eval('#left [data-level="' + n + '"]', (b) => ({ text: b.textContent, locked: b.parentNode.classList.contains("locked"), dashed: getComputedStyle(b).borderStyle === "dashed", lock: !!b.querySelector('.lk[aria-hidden="true"]') }));
  /* the small office not finished: Level 3 locked, three ways; finished: open, and the desk links its work orders into Build */
  {
    const { p, ctx } = await zpage("build.html", { net: solvedTo(1), build: { j: {}, done: doneTo(1) } }); const tag = "levels, the small office not finished: ";
    try {
      const L = await lv(p, 3);
      check(L.locked && L.lock && L.dashed && /Locked: opens when Small office is finished/.test(L.text), tag + "Level 3 is locked, marked three ways");
      await p.click('#left [data-level="3"]'); await p.waitForTimeout(60);
      check(await p.$$eval("#queue button.locked", (l) => l.length >= 2 && l.every((b) => b.getAttribute("aria-disabled") === "true")), tag + "its work orders are listed, locked");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }
  {
    const { p, ctx } = await zpage("index.html", { net: solvedTo(2), build: { j: {}, done: doneTo(2) } }); const tag = "levels, the small office finished: ";
    try {
      check(!(await lv(p, 3)).locked, tag + "Level 3 is open on the Ticket Desk");
      await p.click('#left [data-level="3"]'); await p.waitForTimeout(60);
      check((await p.$$('#left a[href="build.html#job=SB-J1"]')).length === 1, tag + "the desk links the small business's work orders into Build");
      await p.click('#left a[href="build.html#job=SB-J1"]'); await p.waitForTimeout(400);
      check((await BJ(p, () => window.__e4b.T.def.id)) === "SB-J1" && /Level 3 · Small business/.test(await p.$eval("#labtitle", (n) => n.textContent)), tag + "the link opens SB-J1 in Build, titled Level 3 · Small business");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }
  /* one step of a solution, the way a student takes it on the page */
  const step = async (p, a) => {
    if (a.t === "place") return place(p, a.dev, a.room);
    if (a.t === "lay") return lay(p, a.a.dev, a.a.port, a.b.dev, a.b.port);
    if (a.t === "pull") { const i = await p.evaluate((id) => window.__e4b.T.sim.net.cables.findIndex((c) => c.id === id), a.cable); check(i >= 0, "the cable to pull, " + a.cable + ", is in the runs table"); await p.click("#runs tbody tr:nth-child(" + (i + 1) + ") button"); await p.waitForTimeout(40); return; }
    if (a.t === "cmd" && a.cli) { if ((await p.$eval("#devtabs [aria-pressed=true]", (n) => n.dataset.d).catch(() => "")) !== "tech") await dev(p, "tech"); if (!(await p.$('.win-tabs button[aria-selected="true"]:text-is("Serial terminal")'))) await tab(p, "Serial terminal"); return type(p, a.line); }
    if (a.t === "cmd") { await dev(p, a.dev); await tab(p, "Command Prompt"); return type(p, a.line); }
    if (a.t === "cabinet") {   /* the closet cabinet's buttons, on its Physical tab (SB-J6) */
      const k = Object.keys(a.values)[0], v = a.values[k], t = k === "open" ? (v ? "Open the door" : "Shut the door") : k === "locked" ? (v ? "Lock it" : "Unlock it") : v ? "Put the key in" : "Take the key out";
      await dev(p, "cab"); await tab(p, "Physical"); await p.click('.win-body button:text-is("' + t + '")'); await p.waitForTimeout(40); return;
    }
    if (a.t === "radio") { await dev(p, a.dev); await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("' + (a.on ? "Turn Wi-Fi on" : "Turn Wi-Fi off") + '")'); await p.waitForTimeout(60); return; }   /* a phone's Wi-Fi switch */
    if (a.t === "joinssid") {   /* a phone joins a network it hears, its password typed in */
      await dev(p, a.dev); await tab(p, "Wi-Fi"); const li = p.locator(".pane .cabs li", { hasText: a.ssid });
      await li.locator('input[name="pass"]').fill(a.pass); await li.locator("button").click(); await p.waitForTimeout(60); return;
    }
    if (a.t === "client" && a.dev === "printer") {   /* the printer's own control panel (SB-J8) */
      await dev(p, "printer"); await tab(p, "Control panel"); await p.check('.pane input[name="mode"][value="' + a.values.mode + '"]');
      if (a.values.mode === "static") for (const k of ["ip", "mask", "gw"]) await p.fill('.pane input[name="' + k + '"]', a.values[k] || "");
      await p.click('.pane .devform button[type="submit"]'); await p.waitForTimeout(60); return;
    }
    if (a.t === "tftp") { await dev(p, "tech"); await tab(p, "TFTP server"); await p.click('.tftp button:text-is("' + (a.on ? "Start the TFTP server" : "Stop the TFTP server") + '")'); await p.waitForTimeout(40); return; }   /* your laptop's TFTP server (SB-J9) */
    if (a.t === "client" && a.dev === "tech") {   /* your laptop's Network settings: an address by hand (SB-J9) */
      await dev(p, "tech"); await tab(p, "Network settings"); await p.check('.pane input[name="mode"][value="' + a.values.mode + '"]');
      if (a.values.mode === "static") for (const k of ["ip", "mask", "gw"]) await p.fill('.pane input[name="' + k + '"]', a.values[k] || "");
      await p.click('.pane form:has(input[name="dns1"]) button[type="submit"]'); await p.waitForTimeout(60); return;
    }
    if (a.t === "pcprinter") { await dev(p, "pc"); await tab(p, "Printers"); await p.fill('.pane input[name="port"]', a.ip); await p.click('.pane form:has(input[name="port"]) button[type="submit"]'); await p.waitForTimeout(60); return; }   /* the reception PC's printer port */
    throw new Error("no page step for " + JSON.stringify(a));
  };
  const promptNow = (p) => p.$eval(".term .prompt", (n) => n.textContent);
  for (const job of ["SB-J1", "SB-J2"].filter((k) => !process.env.JOB || k === process.env.JOB)) for (const seed of [11, 2025, 777777]) {
    const { p, ctx } = await zpage("build.html", { net: solvedTo(2), build: { current: job, j: { [job]: { seed } }, done: doneTo(2) } });
    const tag = "business " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan), rooms = await BJ(p, () => window.__e4b.T.sim.net.roomNames);
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed && /Level 3 · Small business/.test(await p.$eval("#labtitle", (n) => n.textContent)), tag + "opens the job on the business asked for, under Level 3");
      check(await p.$$eval("#bmRoom option", (l) => l.map((o) => o.textContent).join("|")) === Object.values(rooms).join("|"), tag + "the Place form lists the business's own rooms (" + Object.values(rooms).join(", ") + ")");
      const lim = await p.$eval(".limits", (n) => n.textContent);
      check([plan.rtHost, plan.rtSecret, plan.rtConsole].concat(job === "SB-J2" ? [plan.swHost, plan.swSecret, plan.swConsole, plan.vlans.staff.name, plan.vlans.staff.gw] : [plan.lanGw]).every((x) => lim.indexOf(x) >= 0), tag + "the limits carry the business's records the job needs");
      await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === (await BJ(p, () => window.__e4b.T.def.reqs.filter((q) => (window.__e4b.T.def.already || []).indexOf(q.id) < 0).length)), tag + "the first check finds the work to do");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      if (job === "SB-J1") {
        check(!(await p.$('#plan [data-d="rtr"]')) && /Business router/.test(await p.$eval(".tray", (n) => n.textContent)), tag + "the business router starts in its box, off the plan");
        await place(p, "rtr", "counter"); check(/Not placed/.test(await p.$eval("#bmPmsg", (n) => n.textContent)), tag + "the router has its place in the closet rack: anywhere else is refused");
        await step(p, sol[0]);
        check((await p.getAttribute('#plan [data-d="rtr"] use', "href")) === "#p-brouter" && !!(await p.$('#devtabs [data-d="rtr"]')), tag + "unboxed: on the plan with its own icon, and a device button");
        await step(p, sol[1]);
        check(/Console: connected/.test(await p.$eval("#runs", (n) => n.textContent)), tag + "the console cable is in the runs table, connected");
        await step(p, sol[2]); check((await promptNow(p)) === "Router>", tag + "Enter wakes the router's console: Router>");
        let k = 3;
        for (; k < sol.length && sol[k].t === "cmd" && sol[k].cli; k++) await step(p, sol[k]);
        check((await promptNow(p)) === plan.rtHost + "#", tag + "the router's command line took every line: its prompt is " + plan.rtHost + "#");
        check(!/% Invalid|% Incomplete|% Ambiguous/.test(await term(p)), tag + "no line was refused");
        for (; k < sol.length; k++) await step(p, sol[k]);
        await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8");
        check(/Reply from 8\.8\.8\.8/.test(await term(p)), tag + "the " + (await BJ(p, () => window.__e4b.T.sim.d.pc.label)) + " pings out through the new router");
        const pcIp = await BJ(p, () => window.__e4b.T.sim.addr("pc").ip);
        await step(p, { t: "cmd", dev: "tech", cli: true, line: "show ip nat translations" });
        check(new RegExp(pcIp.replace(/\./g, "\\.") + ":\\d+").test(await term(p)), tag + "show ip nat translations lists the PC's address, translated");
        await dev(p, "rtr"); await tab(p, "Lights");
        const L = await p.$eval(".win-body", (n) => n.innerText);
        check(/GE 0\/0[\s\S]*cable modem/.test(L) && /GE 0\/1[\s\S]*closet switch/.test(L) && /PWR\s*on/.test(L), tag + "the router's Lights tab: power on, GE 0/0 to the modem, GE 0/1 to the closet switch");
        await p.click("#vLog"); await p.waitForTimeout(40);
        check(new RegExp(plan.lanGw.replace(/\./g, "\\.")).test(await p.$eval('#net [data-d="rtr"]', (n) => n.textContent)), tag + "the logical diagram shows the router's inside address");
        await p.click("#vPhy");
      } else {
        check(!(await p.$('#devtabs [data-d="router"]')) && !(await p.$('#plan [data-d="router"]')), tag + "the provider's router is gone: no device button, not on the plan");
        for (const a of sol) {
          await step(p, a);
          if (a.t === "cmd" && a.line === plan.swConsole) check((await p.getAttribute(".term .cmdin", "type")) === "password" || /#|>$/.test(await promptNow(p)), tag + "the console password is typed hidden");
        }
        check(!/% Invalid|% Incomplete|% Ambiguous/.test(await term(p)), tag + "no line was refused on the router");
        await step(p, { t: "cmd", dev: "tech", cli: true, line: "show ip interface brief" });
        check(new RegExp(plan.lanPort.replace(/\//g, "\\/") + "\\." + plan.vlans.staff.id + "\\s+" + plan.vlans.staff.gw.replace(/\./g, "\\.")).test(await term(p)), tag + "show ip interface brief lists the staff subinterface at its gateway");
        await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ipconfig");
        check(new RegExp(plan.vlans.staff.net.replace(/\.0$/, "").replace(/\./g, "\\.") + "\\.").test(await term(p)), tag + "the PC has a staff address");
        const pr = await BJ(p, () => window.__e4b.T.sim.d.printer.ifaces[0].cfg.ip);
        await type(p, "ping " + pr); check(new RegExp("Reply from " + pr.replace(/\./g, "\\.")).test(await term(p)), tag + "the PC on the staff VLAN reaches the printer on the old network, through the router");
      }
      const t = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(t) && /Job .* done/.test(t), tag + "every line met through the page (" + (t.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      await p.click("#vLog"); await p.waitForTimeout(60);
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the finished business's logical diagram: every port name and device name on it, clear of each other and every tile" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(40);
      const fp = await labelsClear(p, "plan"); check(fp.n > 0 && !fp.out.length, tag + "the finished business's floor plan: all " + fp.n + " names of devices and rooms on it, clear of each other and of every tile" + (fp.out.length ? " (" + fp.out.join("; ") + ")" : ""));
      await dysClear(p, tag + "the finished business");
      await p.reload(); await p.waitForTimeout(350);
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)) && /done 1×|Done 1×/.test(await p.$eval('#queue [data-j="' + job + '"]', (n) => n.textContent)), tag + "still done after a reload, and the list counts it");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }
  /* SB-J3 (stage 2): the guest Wi-Fi on the ceiling access point, through the page. The access point's address is found as a
     student finds it (the router's DHCP bindings), its page opened in the manager's PC's web browser and the guest network added
     with the page's own form; the visitor's phone joins by name with the password typed in (a wrong one first) */
  let leases = [];
  const go = async (p, url) => { await p.fill('.browser input[name="url"]', url); await p.click(".browser .urlbar button"); await p.waitForTimeout(60); return p.$eval(".browser", (n) => n.textContent); };
  for (const seed of !process.env.JOB || process.env.JOB === "SB-J3" ? [11, 2025, 777777] : []) {
    const job = "SB-J3", { p, ctx } = await zpage("build.html", { net: solvedTo(2), build: { current: job, j: { [job]: { seed } }, done: doneTo(2) } });
    const tag = "business " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan);
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed, tag + "opens the job on the business asked for");
      check(!(await p.$('#plan [data-d="ap"]')) && !(await p.$('#devtabs [data-d="ap"]')) && /access point/i.test(await p.$eval(".tray", (n) => n.textContent)), tag + "the access point starts in its box: off the plan, no device button");
      await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === (await BJ(p, () => window.__e4b.T.def.reqs.filter((q) => (window.__e4b.T.def.already || []).indexOf(q.id) < 0).length)), tag + "the first check finds the work to do");
      await dev(p, "mgr"); await tab(p, "Web browser");
      check(/Type an address/.test(await p.$eval(".browser", (n) => n.textContent)), tag + "the manager's PC has a web browser, its address bar empty");
      let W = await go(p, plan.lanGw);
      check(/refused to connect/.test(W) && /ERR_CONNECTION_REFUSED/.test(W), tag + "the router's address in the browser: refused (it's managed from its command line)");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      for (const a of sol) {
        if (a.t === "apnet") {
          await step(p, { t: "cmd", dev: "tech", cli: true, line: "show ip dhcp binding" });
          const out = await term(p), pre = plan.lan.replace(/\.0$/, "."), ips = [...out.matchAll(/^(\d+\.\d+\.\d+\.\d+)\s/gm)].map((m) => m[1]).filter((ip) => ip.startsWith(pre));
          check(!/% Invalid|% Incomplete|% Ambiguous/.test(out), tag + "no line was refused on the router");
          const apIp = await BJ(p, () => window.__e4b.T.sim.addr("ap").ip);
          check(ips.length === 1 && ips[0] === apIp, tag + "show ip dhcp binding on the router: one lease on the old network, the access point's (" + ips.join(", ") + ")");
          check(!(await p.$eval('#net [data-d="ap"]', (n) => n.textContent)).includes(apIp), tag + "the logical diagram doesn't give the access point's address away");
          await dev(p, "mgr"); await tab(p, "Web browser"); W = await go(p, ips[0]);
          check(/Access point/.test(W) && /isn't broadcasting any network yet/.test(W), tag + "that address in the manager's PC's browser: the access point's page, no networks yet");
          await p.fill('.webpage input[name="ssid"]', a.net.ssid); await p.selectOption('.webpage select[name="sec"]', a.net.sec);
          await p.fill('.webpage input[name="psk"]', "short"); await p.fill('.webpage input[name="vlan"]', String(a.net.vlan));
          await p.click('.webpage button[type="submit"]'); await p.waitForTimeout(60);
          check(/Not saved: A WPA2 or WPA3 password is 8 to 63 characters/.test(await p.$eval(".webpage", (n) => n.textContent)), tag + "a password too short: not saved, and the page says why");
          await p.fill('.webpage input[name="psk"]', a.net.psk); await p.click('.webpage button[type="submit"]'); await p.waitForTimeout(60);
          W = await p.$eval(".webpage", (n) => n.textContent);
          check(new RegExp("Saved: " + a.net.ssid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " is broadcasting, tagged VLAN " + a.net.vlan).test(W) && /VLAN \d+Remove/.test(W), tag + "Save: the guest network is listed, tagged");
          continue;
        }
        if (a.t === "joinssid") {
          await dev(p, "guest"); await tab(p, "Wi-Fi");
          const li = () => p.locator(".pane .cabs li", { hasText: a.ssid });
          check(await li().count() === 1, tag + "the visitor's phone hears the guest network");
          await li().locator('input[name="pass"]').fill("not-the-password"); await li().locator("button").click(); await p.waitForTimeout(60);
          check(/the password was refused/.test(await p.$eval(".pane", (n) => n.textContent)), tag + "a wrong password typed on the phone: refused");
          await li().locator('input[name="pass"]').fill(a.pass); await li().locator("button").click(); await p.waitForTimeout(60);
          W = await p.$eval(".pane", (n) => n.textContent);
          check(/joined, address \d+\.\d+\.\d+\.\d+\. Internet: OK/.test(W) && /Connected to/.test(W), tag + "the guest password: joined, an address, the internet");
          continue;
        }
        await step(p, a);
      }
      const t = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(t) && /Job .* done/.test(t), tag + "every line met through the page (" + (t.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      await dev(p, "ap"); await tab(p, "Physical");
      check(/light ring round its face: on, blue: on the network, broadcasting 1 network/.test(await p.$eval(".m3d-says", (n) => n.textContent)), tag + "the access point's Physical tab: its ring on, blue, broadcasting one network");
      await p.click("#vLog"); await p.waitForTimeout(60);
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the finished business's logical diagram: every name and port dot clear" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(40);
      const fp = await labelsClear(p, "plan"); check(fp.n > 0 && !fp.out.length, tag + "the finished business's floor plan: every name clear" + (fp.out.length ? " (" + fp.out.join("; ") + ")" : ""));
      await dysClear(p, tag + "the finished business");
      await p.reload(); await p.waitForTimeout(350);
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)), tag + "still done after a reload");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0] + (process.env.STACK ? " " + (String(e.stack).match(/drive\.mjs:\d+/g) || []).join(" ") : "")); }
    await ctx.close();
  }
  /* SB-J4 (stage 3): the back of house on its own switch, joined to the closet switch by a trunk. The new switch set up at its own
     console in the back room (the console cable only reaches a switch in the same room), then the closet end, then the PC moved */
  for (const seed of !process.env.JOB || process.env.JOB === "SB-J4" ? [11, 2025, 777777] : []) {
    const job = "SB-J4", { p, ctx } = await zpage("build.html", { net: solvedTo(2), build: { current: job, j: { [job]: { seed } }, done: doneTo(2) } });
    const tag = "business " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan), S = plan.vlans.staff, N = plan.vlans.native, Tr = plan.trunk;
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed, tag + "opens the job on the business asked for");
      check(!(await p.$('#plan [data-d="bsw"]')) && !(await p.$('#devtabs [data-d="bsw"]')) && /Back switch/.test(await p.$eval(".tray", (n) => n.textContent)), tag + "the back switch starts in its box: off the plan, no device button");
      const lim = await p.$eval(".limits", (n) => n.textContent);
      check([plan.bswHost, plan.swSecret, plan.swConsole, Tr.closetDesc, Tr.backDesc, S.name, N.name, plan.desc["4"]].every((x) => lim.indexOf(x) >= 0), tag + "the limits carry the records the job needs: the new switch's name, the trunk's ports and descriptions, its VLANs");
      await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === (await BJ(p, () => window.__e4b.T.def.reqs.filter((q) => (window.__e4b.T.def.already || []).indexOf(q.id) < 0).length)), tag + "the first check finds the work to do");
      await place(p, "bsw", "closet"); check(/goes in the .*wall shelf/.test(await p.$eval("#bmPmsg", (n) => n.textContent)), tag + "the back switch has its place in the back room: the closet is refused, and the form says where it goes");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      const at = (f) => sol.findIndex(f), cBack = at((a) => a.t === "lay" && a.b.dev === "bsw" && a.b.port === "CONSOLE"), cCloset = at((a) => a.t === "lay" && a.b.dev === "msw" && a.b.port === "CONSOLE");
      for (let k = 0; k < sol.length; k++) {
        const a = sol[k];
        if (k === cBack - 1) {   /* before your laptop is carried there: its console cable from the closet is too short for the back room */
          await lay(p, "tech", "USB-C", "bsw", "CONSOLE");
          check(/1\.8 m long: your laptop has to be in the same room/.test(await p.$eval("#bmLmsg", (n) => n.textContent).catch(() => "")), tag + "the console cable laid from the closet to the back switch: refused, it's 1.8 m");
        }
        await step(p, a);
        if (k === 0) check((await p.getAttribute('#plan [data-d="bsw"] use', "href")) === "#p-mswitch" && !!(await p.$('#devtabs [data-d="bsw"]')), tag + "unboxed: on the plan as a managed switch, with a device button");
        if (k === cBack + 1) check((await promptNow(p)) === "Switch>", tag + "Enter wakes the new switch's console: Switch>, from the box, no password");
        if (k === cBack + 1) {
          await p.click("#vLog"); await p.waitForTimeout(60);
          const mid = await labelsClear(p, "net"); check(mid.n > 0 && !mid.out.length, tag + "your laptop at the back switch: the logical diagram's names and port dots all clear" + (mid.out.length ? " (" + mid.out.join("; ") + ")" : ""));
          await dysClear(p, tag + "your laptop at the back switch");
          await p.click("#vPhy"); await p.waitForTimeout(40);
        }
        if (k === cCloset - 3) check((await promptNow(p)) === plan.bswHost + "#" && !/% Invalid|% Incomplete|% Ambiguous/.test(await term(p)), tag + "the back switch took every line: its prompt is " + plan.bswHost + "#");
      }
      check(!/% Invalid|% Incomplete|% Ambiguous/.test(await term(p)), tag + "no line was refused on the closet switch");
      await step(p, { t: "cmd", dev: "tech", cli: true, line: "show interfaces trunk" });
      const tr = await term(p);
      check(new RegExp("Gi0/" + Tr.closet + "\\s+on\\s+802\\.1q\\s+trunking\\s+" + N.id).test(tr) && new RegExp("Gi0/" + Tr.closet + "\\s+" + S.id + "\\s*$", "m").test(tr), tag + "show interfaces trunk on the closet switch: Gi0/" + Tr.closet + " trunking, native VLAN " + N.id + ", only VLAN " + S.id + " allowed");
      await dev(p, "bpc"); await tab(p, "Command Prompt"); await type(p, "ping 8.8.8.8");
      check(/Reply from 8\.8\.8\.8/.test(await term(p)), tag + "the back PC pings out over the trunk");
      const t = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(t) && /Job .* done/.test(t), tag + "every line met through the page (" + (t.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      await dev(p, "bsw"); await tab(p, "Physical"); await p.waitForTimeout(400);
      check(/port/i.test(await p.$eval(".m3d-says", (n) => n.textContent).catch(() => "")), tag + "the back switch's Physical tab: drawn, its ports in words");
      await p.click("#vLog"); await p.waitForTimeout(60);
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the finished business's logical diagram: every name and port dot clear" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(40);
      const fp = await labelsClear(p, "plan"); check(fp.n > 0 && !fp.out.length, tag + "the finished business's floor plan: every name clear" + (fp.out.length ? " (" + fp.out.join("; ") + ")" : ""));
      await dysClear(p, tag + "the finished business");
      await p.reload(); await p.waitForTimeout(350);
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)), tag + "still done after a reload");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
    await ctx.close();
  }

  /* SB-J5 (stage 4): the two dome cameras on their own VLAN. Each powered by its own injector, their ports and the trunks, the
     router's subinterface and pool; then, as a technician would, the cameras' leases found with show ip dhcp binding, each one's
     page opened from the manager's PC and its fixed address set there; the access list, the port forwards, and the test the
     owner chose: the manager's phone on mobile data */
  let camLeases = [];
  for (const seed of !process.env.JOB || process.env.JOB === "SB-J5" ? [11, 2025, 777777] : []) {
    const job = "SB-J5", { p, ctx } = await zpage("build.html", { net: solvedTo(2), build: { current: job, j: { [job]: { seed } }, done: doneTo(2) } });
    const tag = "business " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan), cv = plan.vlans.cameras, wan = await BJ(p, () => window.__e4b.T.sim.net.isp.wanIp), n3 = cv.net.replace(/\.0$/, ".");
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed, tag + "opens the job on the business asked for");
      check(!(await p.$('#plan [data-d="cam1"]')) && !(await p.$('#devtabs [data-d="cam2"]')) && /Ceiling camera[\s\S]*Back door camera/.test(await p.$eval(".tray", (n) => n.textContent)), tag + "the cameras and their injectors start in their boxes: off the plan, no device buttons");
      const lim = await p.$eval(".limits", (n) => n.textContent);
      check([plan.camAcl, cv.name, cv.gw, plan.cams[0].desc, plan.cams[1].desc, n3 + "11", n3 + "12", ":" + plan.cams[0].ext, ":" + plan.cams[1].ext].every((x) => lim.indexOf(x) >= 0), tag + "the limits carry the records the job needs: the list's name, the VLAN, the ports' descriptions, the fixed addresses, the outside ports");
      /* the manager's phone: a device button, off the diagram; its Wi-Fi off, on mobile data; nothing forwarded yet */
      check(!!(await p.$('#devtabs [data-d="mphone"]')) && !(await p.$('#net [data-d="mphone"]')) && !!(await p.$('#plan [data-d="mphone"]')), tag + "the manager's phone: a device button and on the plan (on the manager's desk), not on the logical diagram");
      await dev(p, "mphone"); await tab(p, "Wi-Fi");
      check(/Wi-FiOff/.test(await p.$eval(".pane", (n) => n.textContent)) && /Mobile data/.test(await p.$eval(".pane", (n) => n.textContent)) && !!(await p.$('.pane button:text-is("Turn Wi-Fi on")')), tag + "the phone's Wi-Fi tab: off, on mobile data, with its switch");
      await tab(p, "Web browser"); await go(p, "https://" + wan + ":" + plan.cams[0].ext);
      check(/refused to connect/.test(await p.$eval(".browser", (n) => n.textContent)), tag + "from outside before the work: the business's address on port " + plan.cams[0].ext + " refuses");
      await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === (await BJ(p, () => window.__e4b.T.def.reqs.filter((q) => (window.__e4b.T.def.already || []).indexOf(q.id) < 0).length)), tag + "the first check finds the work to do");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      const at = (f) => sol.findIndex(f), cBack = at((a) => a.t === "lay" && a.b.dev === "bsw" && a.b.port === "CONSOLE"), firstClient = at((a) => a.t === "client");
      for (let k = 0; k < sol.length; k++) {
        const a = sol[k];
        if (k === 4) {   /* both of the ceiling camera's runs laid, its switch port still shut: powered, not on the network */
          check(!!(await p.$('#devtabs [data-d="cam1"]')) && !!(await p.$('#devtabs [data-d="cinj1"]')), tag + "the ceiling camera and its injector out of their boxes: each has a device button");
          check((await p.getAttribute('#plan [data-d="cam1"] use', "href")) === "#p-dome" && (await p.getAttribute('#net [data-d="cam1"] use', "href")) === "#i-dome", tag + "the ceiling camera placed: a dome on the plan and on the diagram");
          await dev(p, "cam1"); await tab(p, "Physical"); await p.waitForTimeout(300);
          check(/status light[^.]*blinking blue: it has power, but isn't on the network yet/.test(await p.$eval(".m3d-says", (n) => n.textContent).catch(() => "")), tag + "the ceiling camera's Physical tab: its status light blinks, powered, not on the network (its switch port is still shut)");
        }
        if (a.t === "client") {   /* its page, found as a technician finds it: the router's leases, then each address opened from the manager's PC */
          if (k === firstClient) {
            await step(p, { t: "cmd", dev: "tech", cli: true, line: "show ip dhcp binding" });
            camLeases = ((await term(p)).split("show ip dhcp binding").pop().match(new RegExp(n3.replace(/\./g, "\\.") + "\\d+", "g")) || []).filter((x, i, l) => l.indexOf(x) === i);
            check(camLeases.length === 2 && camLeases.every((ip) => +ip.split(".")[3] > plan.camExcl), tag + "show ip dhcp binding: two leases on the cameras' network, above the twenty kept back (" + camLeases.join(", ") + ")");
          }
          const want = plan.cams.find((c) => c.id === a.dev).tag;
          await dev(p, "mgr"); await tab(p, "Web browser");
          let found = null;
          for (const ip of camLeases) { await go(p, "https://" + ip); if (new RegExp("Camera name" + want).test(await p.$eval(".browser", (n) => n.textContent))) { found = ip; break; } }
          check(!!found, tag + "the manager's PC opens " + want + "'s page at its lease");
          await p.check('.browser input[name="mode"][value="static"]'); await p.fill('.browser input[name="ip"]', a.values.ip); await p.fill('.browser input[name="mask"]', a.values.mask); await p.fill('.browser input[name="gw"]', a.values.gw);
          await p.click('.browser .devform button[type="submit"]:text-is("Save")'); await p.waitForTimeout(60);
          check(new RegExp("Saved\\. " + want + " now has the fixed address " + a.values.ip.replace(/\./g, "\\.") + ": this page was at").test(await p.$eval(".browser", (n) => n.textContent)) && /took too long to respond/.test(await p.$eval(".browser", (n) => n.textContent)), tag + want + "'s page: saved, and the browser left at the old address says so (the page is gone from there)");
          await go(p, "https://" + a.values.ip); check(/IP address[^A-Z]*\(fixed\)/.test(await p.$eval(".browser", (n) => n.textContent)), tag + want + "'s page at its new address: fixed");
          continue;
        }
        await step(p, a);
        if (k === cBack + 1) {
          await p.click("#vLog"); await p.waitForTimeout(60);
          const mid = await labelsClear(p, "net"); check(mid.n > 0 && !mid.out.length, tag + "your laptop at the back switch, the cameras placed: the logical diagram's names and port dots all clear" + (mid.out.length ? " (" + mid.out.join("; ") + ")" : ""));
          await dysClear(p, tag + "your laptop at the back switch");
          await p.click("#vPhy"); await p.waitForTimeout(40);
        }
      }
      check(!/% Invalid|% Incomplete|% Ambiguous/.test(await term(p)), tag + "no line was refused on the router");
      /* the test the owner chose: the manager's phone, Wi-Fi off, on mobile data */
      await dev(p, "mphone"); await tab(p, "Web browser");
      for (const c of plan.cams) { await go(p, "https://" + wan + ":" + c.ext); const t = await p.$eval(".browser", (n) => n.textContent); check(new RegExp("Camera name" + c.tag).test(t) && /Reached from outside/.test(t) && !(await p.$('.browser input[name="ip"]')), tag + "the phone on mobile data: port " + c.ext + " opens " + c.tag + "'s page, its settings shown but not changeable from outside"); }
      await go(p, "https://" + n3 + "11"); check(/took too long to respond/.test(await p.$eval(".browser", (n) => n.textContent)), tag + "the phone on mobile data: a camera's private address means nothing out there");
      await go(p, "http://" + wan + ":" + plan.cams[0].ext); check(/400 Bad Request/.test(await p.$eval(".browser", (n) => n.textContent)), tag + "plain http to the forward: the camera's secure page answers 400");
      await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Turn Wi-Fi on")'); await p.waitForTimeout(60);
      check(!/Wi-FiOff/.test(await p.$eval(".pane", (n) => n.textContent)) && !!(await p.$('.pane button:text-is("Turn Wi-Fi off")')), tag + "the phone's switch turns its Wi-Fi on (the tab no longer says Off; its button now turns it off)");
      await p.fill(".pane input[name=pass]", plan.guestPw).catch(() => { }); const join = await p.$('.pane button:has-text("Join ' + plan.guestSsid + '")'); if (join) { await join.click(); await p.waitForTimeout(60); }
      await tab(p, "Web browser"); await go(p, "https://" + wan + ":" + plan.cams[0].ext);
      check(/refused to connect/.test(await p.$eval(".browser", (n) => n.textContent)), tag + "the phone on the guest Wi-Fi: the business's own address refuses (the router doesn't loop its forwards back inside): test from outside");
      await tab(p, "Wi-Fi"); await p.click('.pane button:text-is("Turn Wi-Fi off")'); await p.waitForTimeout(60);
      await tab(p, "Web browser"); await go(p, "https://" + wan + ":" + plan.cams[0].ext); check(/Camera name/.test(await p.$eval(".browser", (n) => n.textContent)), tag + "Wi-Fi off again: on mobile data, the forward works");
      const t = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(t) && /Job .* done/.test(t), tag + "every line met through the page (" + (t.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      for (const id of ["cam1", "cam2"]) { await dev(p, id); await tab(p, "Physical"); await p.waitForTimeout(400); check(/status light[^.]*on, blue: on the network/.test(await p.$eval(".m3d-says", (n) => n.textContent).catch(() => "")), tag + id + "'s Physical tab: drawn, its status light on: on the network"); }
      await p.click("#vLog"); await p.waitForTimeout(60);
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the finished business's logical diagram: every name and port dot clear" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      check(+(await p.getAttribute("#net", "viewBox")).split(" ")[3] > 546, tag + "the diagram is drawn taller, the cameras on rows of their own");
      await p.click("#vPhy"); await p.waitForTimeout(40);
      const fp = await labelsClear(p, "plan"); check(fp.n > 0 && !fp.out.length, tag + "the finished business's floor plan: every name clear" + (fp.out.length ? " (" + fp.out.join("; ") + ")" : ""));
      check(/OUTSIDE THE BACK DOOR/.test(await p.$eval("#plan", (n) => n.textContent)), tag + "the plan shows the back door camera outside the back door");
      await dysClear(p, tag + "the finished business");
      await p.reload(); await p.waitForTimeout(350);
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)), tag + "still done after a reload");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0] + (process.env.STACK ? " " + (String(e.stack).match(/drive\.mjs:\d+/g) || []).join(" ") + " open=" + (await p.$eval("#devtabs [aria-pressed=true]", (n) => n.dataset.d).catch(() => "?")) + " tabs=" + (await p.$$eval(".win-tabs button", (l) => l.map((b) => b.textContent).join("|")).catch(() => "?")) + " devtabs=" + (await p.$$eval("#devtabs [data-d]", (l) => l.map((b) => b.dataset.d).join(",")).catch(() => "?")) : "")); }
    await ctx.close();
  }
  /* SB-J6 (stage 5): hardening after the card processor's PCI DSS check, worked entirely through the page: the router on its console
     (SSH only, its list, encryption, timeouts, LLDP off outside), the closet switch and the back switch on theirs (port security,
     parked spares, the printer's port, snooping and ARP inspection), every staff PC renewed and the visitor's phone joined again, and
     the closet cabinet shut, locked and its key taken out on its own Physical tab. A cable laid at the rack with the door shut is
     refused, and the page says why */
  for (const seed of !process.env.JOB || process.env.JOB === "SB-J6" ? [11, 2025, 777777] : []) {
    const job = "SB-J6", { p, ctx } = await zpage("build.html", { net: solvedTo(2), build: { current: job, j: { [job]: { seed } }, done: doneTo(2) } });
    const tag = "business " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan), mgr = await BJ(p, () => window.__e4b.T.sim.net.client.manager);
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed, tag + "opens the job on the business asked for");
      const lim = await p.$eval(".limits", (n) => n.textContent);
      check([plan.vtyAcl, plan.domain, plan.user, plan.userPw, "VLAN " + plan.vlans.parking.id, plan.vlans.parking.name, plan.idle + " minutes", plan.wanPort, mgr].every((x) => lim.indexOf(x) >= 0), tag + "the limits carry the findings' records: the list's name, the domain, the user, the parking VLAN, the minutes, the outside port, who gets the key");
      check(/PCI DSS/.test(await p.$eval("#tk", (n) => n.textContent)), tag + "the manager's words name the PCI DSS check");
      /* the closet cabinet: a device button, its Physical tab, on the plan round the router and the closet switch, not on the diagram */
      check(!!(await p.$('#devtabs [data-d="cab"]')) && !(await p.$('#net [data-d="cab"]')) && !!(await p.$('#plan [data-d="cab"]')), tag + "the closet cabinet: a device button and a frame on the plan, not on the logical diagram");
      check(/CABINET: OPEN/.test(await p.$eval("#plan", (n) => n.textContent)), tag + "the plan says the cabinet is open, in words");
      await dev(p, "cab"); check((await p.$$eval(".win-tabs button", (l) => l.map((b) => b.textContent).join("|"))) === "Physical", tag + "the cabinet has one tab, Physical"); await tab(p, "Physical"); await p.waitForTimeout(300);
      check(/Its door: standing open/.test(await p.$eval(".m3d-says", (n) => n.textContent).catch(() => "")) && /DoorStanding open/.test(await p.$eval(".win-body", (n) => n.textContent)), tag + "its Physical tab: the door standing open, in the model's words and in its table");
      const d0 = await p.waitForFunction(() => import("./js/desk/model3d.js").then((m) => { const g = m.debug() && m.debug().id === "cab" && m.debug().model; if (!g) return null; const d = g.getObjectByName("door"); return d ? { open: d.userData.open, key: !!g.getObjectByName("key") } : null; }), null, { timeout: 60000, polling: 250 }).then((h) => h.jsonValue());
      check(d0.open > 90 && d0.key === true, tag + "the cabinet's 3D model as drawn: its door swung open, the key in the lock (" + JSON.stringify(d0) + ")");
      await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === (await BJ(p, () => window.__e4b.T.def.reqs.filter((q) => (window.__e4b.T.def.already || []).indexOf(q.id) < 0).length)), tag + "the first check finds the work to do");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      const shut = sol.findIndex((a) => a.t === "cabinet" && a.values.open === false), back = sol.findIndex((a) => a.t === "lay" && a.b.dev === "bsw" && a.b.port === "CONSOLE");
      for (let k = 0; k < sol.length; k++) {
        await step(p, sol[k]);
        if (k === back - 3) {   /* the closet switch done and saved, the console still in it: what the student would read off it */
          await dev(p, "tech"); await tab(p, "Serial terminal");
          for (const l of ["show port-security", "show ip dhcp snooping"]) await type(p, l);
          const t = await term(p);
          check(/Gi0\/1\s+1\s+1\s+0\s+Shutdown/.test(t) || /GigabitEthernet0\/1\s+1\s+1\s+0\s+Shutdown/.test(t), tag + "show port-security on the closet switch: the front PC's port, one address, shut on a violation");
          check(/Switch DHCP snooping is enabled/.test(t) && /GigabitEthernet0\/24\s+yes/.test(t), tag + "show ip dhcp snooping on the closet switch: on, its way to the router trusted");
        }
        if (k === shut) {   /* the door shut: a cable at the rack is refused, and the page says why */
          await lay(p, "pc", "NIC", "msw", "10");
          check(/Not laid: The closet switch is in the closet cabinet, and its door is shut: open it first/.test(await p.$eval("body", (n) => n.innerText)), tag + "with the cabinet's door shut, a cable laid at the closet switch is refused, in words");
          const pc = await p.evaluate(() => window.__e4b.T.sim.net.cables.findIndex((c) => (c.a.dev === "pc" || c.b.dev === "pc") && (c.a.dev === "msw" || c.b.dev === "msw")));
          await p.click("#runs tbody tr:nth-child(" + (pc + 1) + ") button"); await p.waitForTimeout(40);
          check(/Not pulled: The closet switch is in the closet cabinet, and its door is shut: open it first/.test(await p.$eval("body", (n) => n.innerText)) && (await p.evaluate(() => window.__e4b.T.sim.net.cables.some((c) => c.a.dev === "pc" || c.b.dev === "pc"))), tag + "and Pull on the front PC's run: refused, said so, the cable still in");
          await dev(p, "cab"); await tab(p, "Physical");
        }
      }
      await dev(p, "tech"); await tab(p, "Serial terminal");
      check(!/% Invalid|% Incomplete|% Ambiguous|Command rejected/.test(await term(p)), tag + "no line was refused on the back switch");
      await dev(p, "cab"); await tab(p, "Physical"); await p.click('.win-body button:text-is("Open the door")'); await p.waitForTimeout(40);
      check(/It's locked: unlock it first/.test(await p.$eval(".win-body .res", (n) => n.textContent)), tag + "the cabinet locked: Open the door is refused, in words");
      check(/Its door: shut/.test(await p.$eval(".m3d-says", (n) => n.textContent).catch(() => "")) && /No key in it/.test(await p.$eval(".m3d-says", (n) => n.textContent).catch(() => "")) && /KeyTaken out/.test(await p.$eval(".win-body", (n) => n.textContent)), tag + "its Physical tab: shut, locked, no key in it");
      const drawn = async () => { await p.waitForFunction(() => import("./js/desk/model3d.js").then((m) => !!(m.debug() && m.debug().model && m.debug().id === "cab")), null, { timeout: 60000, polling: 250 }); return p.evaluate(() => import("./js/desk/model3d.js").then((m) => { const g = m.debug().model, d = g.getObjectByName("door"), l = g.getObjectByName("latch"); return { open: d ? d.userData.open : null, locked: l ? l.userData.locked : null, key: !!g.getObjectByName("key") }; })); };
      const dl = await drawn(); check(dl.open === 0 && dl.locked === true && dl.key === false, tag + "the cabinet's 3D model as drawn: its door shut, the latch locked, no key (" + JSON.stringify(dl) + ")");
      const t = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(t) && /Job .* done/.test(t), tag + "every line met through the page (" + (t.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      await p.click("#vPhy"); await p.waitForTimeout(40);
      check(/CABINET: LOCKED/.test(await p.$eval("#plan", (n) => n.textContent)) && !/KEY IN/.test(await p.$eval("#plan", (n) => n.textContent)), tag + "the plan says the cabinet is locked");
      const fp = await labelsClear(p, "plan"); check(fp.n > 0 && !fp.out.length, tag + "the finished business's floor plan: every name clear" + (fp.out.length ? " (" + fp.out.join("; ") + ")" : ""));
      await dev(p, "rtr"); await tab(p, "Physical"); await p.waitForTimeout(300);
      check(/It's in the closet cabinet: the door is shut and locked/.test(await p.$eval(".m3d-says", (n) => n.textContent).catch(() => "")), tag + "the router's Physical tab says it's in the locked cabinet");
      await dysClear(p, tag + "the finished business");
      await p.reload(); await p.waitForTimeout(350);
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)), tag + "still done after a reload");
      check(await BJ(p, () => window.__e4b.T.sim.d.cab.locked && !window.__e4b.T.sim.d.cab.key), tag + "the cabinet still locked, its key out, after a reload");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0] + (process.env.STACK ? " " + (String(e.stack).match(/drive\.mjs:\d+/g) || []).join(" ") : "")); }
    await ctx.close();
  }
  /* SB-J7: the provider's fixed address, worked entirely through the page, as the walk-through does it: over SSH from the manager's
     PC (SB-J6 let the staff VLAN in), the address from the letter's CIDR, the default route to the provider's gateway, saved; then
     the manager's phone on mobile data at the fixed address, and the old address reaching nothing */
  for (const seed of !process.env.JOB || process.env.JOB === "SB-J7" ? [11, 2025, 777777] : []) {
    const job = "SB-J7", { p, ctx } = await zpage("build.html", { net: solvedTo(2), build: { current: job, j: { [job]: { seed } }, done: doneTo(2) } });
    const tag = "business " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan), F = plan.fixed, old = await BJ(p, () => window.__e4b.T.sim.net.isp.wanIp), gw = plan.vlans.staff.gw;
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed, tag + "opens the job on the business asked for");
      const lim = await p.$eval(".limits", (n) => n.textContent);
      check([F.ip + "/" + F.len, F.gw, old, plan.user, plan.userPw].every((x) => lim.indexOf(x) >= 0) && lim.indexOf(F.mask) < 0, tag + "the limits carry the provider's letter in CIDR only (no mask spelled out), the old address, the SSH login");
      const rtrSub = async () => p.$eval('#net [data-d="rtr"]', (n) => n.textContent).catch(() => "");
      await p.click("#vLog"); await p.waitForTimeout(40);
      check((await rtrSub()).indexOf(plan.lanGw) >= 0, tag + "the diagram labels the router with the business's gateway");
      await p.click("#vPhy"); await p.waitForTimeout(40);
      await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === 3, tag + "the first check finds the three lines to do");
      await dev(p, "mphone"); await tab(p, "Web browser"); await go(p, "https://" + F.ip + ":" + plan.cams[0].ext);
      check(/took too long to respond/.test(await p.$eval(".browser", (n) => n.textContent)), tag + "before the move: the fixed address reaches nothing from the phone");
      await go(p, "https://" + old + ":" + plan.cams[0].ext);
      check(/Camera name/.test(await p.$eval(".browser", (n) => n.textContent)), tag + "before the move: the old address still opens the camera (switch-over day)");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      for (const a of sol) await step(p, a);
      const t = await term(p);
      check(/Permanently added/.test(t) && /#$|#\s*$/.test((t.match(/[^\n]*$/) || [""])[0]) || /closed/.test(t), tag + "SSH from the manager's PC to the router: its key added, logged in, and out again");
      check(!/% Invalid|% Incomplete|% Ambiguous|Bad mask/.test(t), tag + "no line was refused on the router");
      const done = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(done) && /Job .* done/.test(done), tag + "every line met through the page (" + (done.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      await dev(p, "mphone"); await tab(p, "Web browser");
      for (const c of plan.cams) { await go(p, "https://" + F.ip + ":" + c.ext); check(new RegExp("Camera name" + c.tag).test(await p.$eval(".browser", (n) => n.textContent)), tag + "after: the phone on mobile data opens " + c.tag + " at the fixed address"); }
      await go(p, "https://" + old + ":" + plan.cams[0].ext); check(/took too long to respond/.test(await p.$eval(".browser", (n) => n.textContent)), tag + "after: the old address reaches nothing");
      await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "tracert 8.8.8.8");
      check(new RegExp(F.gw.replace(/\./g, "\\.")).test((await term(p)).split("tracert 8.8.8.8").pop()), tag + "tracert from the reception PC goes out by the provider's gateway for the fixed block");
      await p.click("#vLog"); await p.waitForTimeout(40);
      check((await rtrSub()).indexOf(plan.lanGw) >= 0 && (await rtrSub()).indexOf(F.ip) < 0, tag + "after: the diagram still labels the router with the gateway, not its public address");
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the finished business's logical diagram: every name and port dot clear" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(40);
      await dysClear(p, tag + "the finished business");
      await p.reload(); await p.waitForTimeout(350);
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)), tag + "still done after a reload");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0] + (process.env.STACK ? " " + (String(e.stack).match(/drive\.mjs:\d+/g) || []).join(" ") : "")); }
    await ctx.close();
  }
  /* SB-J8: the printers' VLAN, worked entirely through the page, as the walk-through does it: over SSH from the manager's PC to the
     closet switch (across the router) and then the router, the guests' line put in by its sequence number; the printer's own
     control panel; the reception PC's printer port. Test pages before and after, the guests' list read back with its numbers */
  for (const seed of !process.env.JOB || process.env.JOB === "SB-J8" ? [11, 2025, 777777] : []) {
    const job = "SB-J8", { p, ctx } = await zpage("build.html", { net: solvedTo(2), build: { current: job, j: { [job]: { seed } }, done: doneTo(2) } });
    const tag = "business " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan), P = plan.vlans.printers, G = plan.vlans.guest, old = await BJ(p, () => window.__e4b.T.sim.d.printer.ifaces[0].cfg.ip);
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed, tag + "opens the job on the business asked for");
      const lim = await p.$eval(".limits", (n) => n.textContent);
      check([String(P.id), P.name, P.net, P.gw, plan.printerIp, plan.guestAcl, plan.swIp, plan.user, plan.userPw].every((x) => lim.indexOf(x) >= 0), tag + "the limits carry the printers' VLAN, the printer's new address, the guests' list and the SSH login");
      await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === 6, tag + "the first check finds the six lines to do");
      await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); await p.waitForTimeout(40);
      check(new RegExp("Test page sent to " + old.replace(/\./g, "\\.") + ": it printed").test(await p.$eval(".pane .res", (n) => n.textContent)), tag + "before: the reception PC's test page prints, through the router, at the printer's old address");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      for (const a of sol) await step(p, a);
      await dev(p, "mgr"); await tab(p, "Command Prompt"); const t = await term(p);
      check(t.indexOf(plan.swHost + "(config-if)#") >= 0 && t.indexOf(plan.rtHost + "(config-ext-nacl)#") >= 0 && !/% Invalid|% Incomplete|% Ambiguous|% Duplicate|timed out/.test(t), tag + "SSH from the manager's PC to the closet switch and the router: in each one's configuration, every line taken");
      for (const l of ["ssh " + plan.user + "@" + plan.vlans.staff.gw, plan.userPw, "enable", plan.rtSecret, "show access-lists " + plan.guestAcl]) await type(p, l);
      const acl = (await term(p)).split("show access-lists " + plan.guestAcl).pop();
      check(new RegExp("30 deny ip [^\\n]*\\n\\s*35 deny ip " + G.net.replace(/\./g, "\\.") + " 0\\.0\\.0\\.255 " + P.net.replace(/\./g, "\\.") + " 0\\.0\\.0\\.255\\s*\\n\\s*40 permit ip").test(acl), tag + "show access-lists: the printers' line went in as 35, between 30 and 40");
      await type(p, "exit");
      const done = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(done) && /Job .* done/.test(done), tag + "every line met through the page (" + (done.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); await p.waitForTimeout(40);
      check(new RegExp("Test page sent to " + plan.printerIp.replace(/\./g, "\\.") + ": it printed").test(await p.$eval(".pane .res", (n) => n.textContent)), tag + "after: the test page prints at the printer's new address");
      await dev(p, "printer"); await tab(p, "Control panel");
      check((await p.$eval('.pane input[name="ip"]', (n) => n.value)) === plan.printerIp && (await p.$eval('.pane input[name="gw"]', (n) => n.value)) === P.gw, tag + "the printer's control panel shows its new address and gateway");
      await p.click("#vLog"); await p.waitForTimeout(40);
      check((await p.$eval('#net [data-d="printer"]', (n) => n.textContent)).indexOf(plan.printerIp) >= 0, tag + "the diagram labels the printer with its new address");
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the finished business's logical diagram: every name and port dot clear" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(40);
      await dysClear(p, tag + "the finished business");
      await p.reload(); await p.waitForTimeout(350);
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)), tag + "still done after a reload");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0] + (process.env.STACK ? " " + (String(e.stack).match(/drive\.mjs:\d+/g) || []).join(" ") : "")); }
    await ctx.close();
  }
  /* SB-J9: the router rebuilt from its backup, entirely through the page, as the walk-through does it: the cabinet opened with the
     manager's key, the router racked and cabled as the backup has it, your laptop carried in, given an address by hand in its
     Network settings, its TFTP server started; the backup copied into startup and the router reloaded (no to saving), the keys
     made again, saved; the manager's PC shown the changed key, then told to forget the old one; the cabinet locked again */
  for (const seed of !process.env.JOB || process.env.JOB === "SB-J9" ? [11, 2025, 777777] : []) {
    const job = "SB-J9", { p, ctx } = await zpage("build.html", { net: solvedTo(2), build: { current: job, j: { [job]: { seed } }, done: doneTo(2) } });
    const tag = "business " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan), mgrName = await BJ(p, () => window.__e4b.T.sim.net.client.manager), gw = plan.vlans.staff.gw;
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed, tag + "opens the job on the business asked for");
      const lim = await p.$eval(".limits", (n) => n.textContent);
      check([plan.backup.name, mgrName, plan.user, plan.userPw, plan.rtConsole, plan.rtSecret].every((x) => lim.indexOf(x) >= 0), tag + "the limits carry the backup's name, who has the key, the SSH login and the router's records");
      await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === 7, tag + "the first check finds the seven lines to do");
      check(!(await p.$('#devtabs [data-d="rtr"]')) && /Business router/.test(await p.$eval(".tray", (n) => n.textContent)), tag + "the replacement in its box: no device button, in the tray");
      await place(p, "rtr", "closet"); check(/Not placed/.test(await p.$eval("#bmPmsg", (n) => n.textContent)) && /cabinet/i.test(await p.$eval("#bmPmsg", (n) => n.textContent)), tag + "the cabinet locked: the router can't go in its rack, and the page says why");
      await dev(p, "tech"); await tab(p, "TFTP server");
      const files = await p.$eval(".tftp", (n) => { const ul = n.querySelector("ul.tfiles"); return ul ? ul.textContent : ""; });   /* the files received list itself: the backup's name is in the server log too */
      check(files.indexOf(plan.backup.name) >= 0 && /Stopped/.test(await p.$eval(".tftp", (n) => n.textContent)), tag + "your laptop's TFTP server: stopped, the backup in its list of files received");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      const keygen = sol.findIndex((a) => a.t === "cmd" && a.dev === "mgr");
      for (let k = 0; k < sol.length; k++) {
        const a = sol[k];
        if (k === keygen) {   /* before the old key is forgotten: what the manager's PC says, and the fingerprint on the router */
          await step(p, { t: "cmd", dev: "mgr", line: "ssh " + plan.user + "@" + gw });
          const warn = (await term(p)).split("ssh " + plan.user + "@" + gw).pop(), fp = (warn.match(/SHA256:\S+/) || [""])[0].replace(/\.$/, "");
          check(/REMOTE HOST IDENTIFICATION HAS CHANGED/.test(warn) && !!fp, tag + "SSH from the manager's PC: the changed key's warning, with its fingerprint");
          await step(p, { t: "cmd", dev: "tech", line: "show crypto key mypubkey rsa", cli: true });
          check((await term(p)).indexOf(fp) >= 0, tag + "the router's own key, read on its console, has the fingerprint the warning gave");
        }
        await step(p, a);
        if (a.t === "cmd" && a.cli && a.line === "" && sol[k - 1] && sol[k - 1].line === plan.backup.name) check(/\[OK - \d+ bytes\]/.test(await term(p)), tag + "the backup came across from your laptop: [OK - n bytes]");
        if (a.t === "client") { check(/Saved/.test(await p.$eval(".pane", (n) => n.textContent)) && (await p.$eval('.pane input[name="ip"]', (n) => n.value)) === a.values.ip, tag + "your laptop's address set by hand in its Network settings"); }
      }
      await step(p, { t: "cmd", dev: "mgr", line: "ssh " + plan.user + "@" + gw });
      check(/password/i.test(await p.$eval(".term .prompt", (n) => n.textContent).catch(() => "")) || /password/i.test((await term(p)).split("\n").slice(-2).join(" ")), tag + "after: SSH from the manager's PC asks for the password");
      await type(p, plan.userPw); await type(p, "exit");
      const done = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(done) && /Job .* done/.test(done), tag + "every line met through the page (" + (done.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      await dev(p, "pc"); await tab(p, "Printers"); await p.click('.pane button:text-is("Print a test page")'); await p.waitForTimeout(40);
      check(/it printed/.test(await p.$eval(".pane .res", (n) => n.textContent)), tag + "after: the reception PC prints again");
      await p.click("#vLog"); await p.waitForTimeout(40);
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the finished business's logical diagram: every name and port dot clear" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(40);
      await dysClear(p, tag + "the finished business");
      await p.reload(); await p.waitForTimeout(350);
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)), tag + "still done after a reload");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0] + (process.env.STACK ? " " + (String(e.stack).match(/drive\.mjs:\d+/g) || []).join(" ") : "")); }
    await ctx.close();
  }
  /* SB-J10: a new department, end to end, entirely through the page, as the walk-through does it: the PCs placed in the new room
     and cabled to the back switch; over SSH from the manager's PC, the closet switch and the router (the subinterface, the pool,
     the manager's reservation, NAT's list, the department's list); your laptop to the back switch's console; then each PC asks
     again. The records worked out by hand on the limits, the new room on the plan, the reservation in the router's bindings,
     the manager let in and the rest of the staff kept off, read on the PCs' own prompts */
  for (const seed of !process.env.JOB || process.env.JOB === "SB-J10" ? [11, 2025, 777777] : []) {
    const job = "SB-J10", { p, ctx } = await zpage("build.html", { net: solvedTo(2), build: { current: job, j: { [job]: { seed } }, done: doneTo(2) } });
    const tag = "business " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan), D = plan.vlans.dept, dp = plan.dept, room = await BJ(p, () => window.__e4b.T.sim.net.roomNames.dept);
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed, tag + "opens the job on the business asked for");
      const lim = await p.$eval(".limits", (n) => n.textContent);
      check([String(D.id), D.name, D.net + "/" + D.len, dp.acl, plan.mgrIp, dp.desc[0], dp.desc[1], plan.printerIp, plan.swIp, plan.user].every((x) => lim.indexOf(x) >= 0), tag + "the limits carry the department's VLAN, its block in CIDR, its ports, its list, the manager's address and the SSH login");
      check([D.mask, D.gw, D.wild, D.bcast].every((x) => lim.indexOf(x) < 0), tag + "and not the block's mask, gateway, wildcard or broadcast: those are worked out");
      await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === 10, tag + "the first check finds the ten lines to do");
      check(!(await p.$('#plan [data-d="dpc1"]')) && !(await p.$('#net [data-d="dpc1"]')), tag + "the PCs in their boxes are on neither drawing");
      check(await p.$$eval("#bmRoom option", (l, r) => l.some((o) => o.value === "dept" && o.textContent.indexOf(r) >= 0), room), tag + "the Place form offers the new room, by its name");
      check(await p.$$eval("#bmDev option", (l) => ["dpc1", "dpc2"].every((id) => l.some((o) => o.value === id))), tag + "the Place form offers both of the department's PCs");
      check((await p.$eval("#plan", (n) => n.textContent)).indexOf(room.toUpperCase()) >= 0, tag + "the floor plan shows the new room, named");
      await planBothFonts(p, tag + "at the start, the business");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      for (const [i, a] of sol.entries()) { await step(p, a); if (i === 3) { check(!!(await p.$('#devtabs [data-d="dpc1"]')) && !!(await p.$('#devtabs [data-d="dpc2"]')), tag + "out of their boxes, both of the department's PCs have device buttons"); await planBothFonts(p, tag + "with the department's PCs cabled, the business"); } }
      await dev(p, "mgr"); await tab(p, "Command Prompt"); const t = await term(p);
      check(t.indexOf(plan.swHost + "(config-if)#") >= 0 && t.indexOf(plan.rtHost + "(dhcp-config)#") >= 0 && t.indexOf(plan.rtHost + "(config-ext-nacl)#") >= 0 && !/% Invalid|% Incomplete|% Ambiguous|% Bad mask|% This pool|timed out/.test(t), tag + "SSH from the manager's PC to the closet switch and the router: the pools and the list, every line taken");
      await type(p, "ipconfig"); check(new RegExp("IPv4 Address[ .]*: " + plan.mgrIp.replace(/\./g, "\\.") + "\\b").test((await term(p)).split("ipconfig").pop()), tag + "ipconfig on the manager's PC: its reserved address");
      for (const l of ["ssh " + plan.user + "@" + plan.vlans.staff.gw, plan.userPw, "enable", plan.rtSecret, "show ip dhcp binding"]) await type(p, l);
      const bind = (await term(p)).split("show ip dhcp binding").pop();
      check(new RegExp(plan.mgrIp.replace(/\./g, "\\.") + "\\s+01[0-9a-f]{2}\\.[0-9a-f]{4}\\.[0-9a-f]{4}\\.[0-9a-f]{2}\\s+Infinite\\s+Manual").test(bind), tag + "show ip dhcp binding: the manager's address, by its client ID, Manual");
      await type(p, "exit");
      const ip1 = await BJ(p, () => window.__e4b.T.sim.addr("dpc1").ip);
      await dev(p, "dpc1"); await tab(p, "Command Prompt"); await type(p, "ipconfig");
      const ic = (await term(p)).split("ipconfig").pop();
      check(ic.indexOf(ip1) >= 0 && ic.indexOf(D.mask) >= 0 && ic.indexOf(D.gw) >= 0, tag + "ipconfig on the department's first PC: an address in the block, the block's mask and gateway");
      await type(p, "ping 8.8.8.8"); check(/Reply from 8\.8\.8\.8/.test((await term(p)).split("ping 8.8.8.8").pop()), tag + "the department's PC is online");
      await dev(p, "pc"); await tab(p, "Command Prompt"); await type(p, "ping " + ip1);
      check(!/Reply from/.test((await term(p)).split("ping " + ip1).pop()), tag + "from the counter PC, the department's PC doesn't answer");
      await dev(p, "mgr"); await tab(p, "Command Prompt"); await type(p, "ping " + ip1);
      check(new RegExp("Reply from " + ip1.replace(/\./g, "\\.")).test((await term(p)).split("ping " + ip1).pop()), tag + "from the manager's PC, it does");
      const done = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(done) && /Job .* done/.test(done), tag + "every line met through the page (" + (done.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      const inRoom = await p.evaluate(async () => { const R = (await import("./js/net/business.js")).BUSINESS_ROOM_BOX.dept, r = [...document.querySelectorAll("#plan rect.room")].map((x) => [+x.getAttribute("x"), +x.getAttribute("y"), +x.getAttribute("width"), +x.getAttribute("height")]).find((b) => b[0] === R[0] && b[1] === R[1]); return ["dpc1", "dpc2"].every((id) => { const g = document.querySelector('#plan [data-d="' + id + '"]'), m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(g ? g.getAttribute("transform") : ""); return r && m && +m[1] > r[0] && +m[1] < r[0] + r[2] && +m[2] > r[1] && +m[2] < r[1] + r[3]; }); });
      check(inRoom, tag + "the floor plan draws both PCs inside the new room");
      await p.click("#vLog"); await p.waitForTimeout(40);
      check(!!(await p.$('#net [data-d="dpc1"]')) && !!(await p.$('#net [data-d="dpc2"]')), tag + "the diagram draws both of the department's PCs");
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the finished business's logical diagram: every name and port dot clear" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(40);
      await dysClear(p, tag + "the finished business");
      await planBothFonts(p, tag + "the finished business");
      await p.reload(); await p.waitForTimeout(350);
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)), tag + "still done after a reload");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0] + (process.env.STACK ? " " + (String(e.stack).match(/drive\.mjs:\d+/g) || []).join(" ") : "")); }
    await ctx.close();
  }
  /* every business work order's floor plan (9 November 2026, the owner: "Yes, fix all fourteen"): at its start and once it's
     done, on six businesses, in both fonts: no run under a device it doesn't join, no name, label or tile on a wall. Each work
     order's own drive above checks the plan only where its story needs it; this holds every one of them to the rule */
  if (!process.env.JOB || process.env.JOB === "plans") {
    const { p, ctx } = await zpage("build.html", { net: solvedTo(2), build: { j: {}, done: doneTo(2) } });
    for (const job of LEVELS[2].jobs) for (const seed of [1, 2, 3, 4, 5, 10]) for (const at of ["start", "key", "done"]) {
      const tag = "business " + job + " " + seed + " " + (at === "key" ? "with the cabinet's key in its lock" : at) + ": ";
      try {   /* "key": part way, the key just put in the cabinet's lock, its label at its longest ("LOCKED, KEY IN"); only where the work order does that */
        const here = await p.evaluate(([job, seed, at]) => { const c = window.__e4b; c.openJob(job, true, seed); const J = c.T, sol = J.def.solve(J.v, J.sim), k = sol.findIndex((a) => a.t === "cabinet" && a.values && a.values.key === true);
          if (at === "key" && k < 0) return false; (at === "done" ? sol : at === "key" ? sol.slice(0, k + 1) : []).forEach((a) => c.act(a)); return true; }, [job, seed, at]);
        if (!here) continue;
        if (at === "key") check(/KEY IN/.test(await p.$eval("#plan .cabl", (n) => n.textContent)), tag + "the cabinet's label says the key is in");
        await planBothFonts(p, tag + "the business");
      } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
    }
    await ctx.close();
  }
}

/* Level 4, the campus (stage 1, 16 November 2026: CP-J1 to CP-J4). The lock: Level 4 shut until the small business is finished,
   then open, its work orders linked from the desk into Build. Each work order through the page on three campuses: the work to do at
   the first check, every step of its walk-through typed into the page's own terminals and forms (SSH from a desk PC's Command
   Prompt; CP-J4 from the console of your laptop, its cable moved between the two devices), every line met, a show command or a
   desk PC proving it, both drawings measured in both fonts, still done after a reload. Then every work order's floor plan, at its
   start and done, on six campuses, in both fonts */
if (!process.env.ONLY || process.env.ONLY === "campus") {
  const { LEVELS } = await import("../js/desk/levels.js");
  const solvedTo = (n) => ({ t: {}, solved: Object.fromEntries(LEVELS.slice(0, n).flatMap((L) => L.tickets).map((id) => [id, 1])) });
  const doneTo = (n) => Object.fromEntries(LEVELS.slice(0, n).flatMap((L) => L.jobs).map((id) => [id, 1]));
  async function cpage(file, o) {
    const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
    await ctx.addInitScript((o) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify(o.net)); localStorage.setItem("e4-build-v1", JSON.stringify(o.build)); sessionStorage.setItem("seeded", "1"); } }, o);
    const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on("pageerror", (e) => errs.push("campus " + file + ": " + e.message));
    await p.goto(base + file); await p.waitForTimeout(350);
    if (plant) await p.evaluate(plant);
    return { p, ctx };
  }
  const lv = (p, n) => p.$eval('#left [data-level="' + n + '"]', (b) => ({ text: b.textContent, locked: b.parentNode.classList.contains("locked"), dashed: getComputedStyle(b).borderStyle === "dashed", lock: !!b.querySelector('.lk[aria-hidden="true"]') }));
  if (!process.env.JOB || process.env.JOB === "lock") {   /* JOB=lock: the lock alone (the page plants' run) */
    {
      const { p, ctx } = await cpage("build.html", { net: solvedTo(2), build: { j: {}, done: doneTo(2) } }); const tag = "campus levels, the small business not finished: ";
      try {
        const L = await lv(p, 4);
        check(L.locked && L.lock && L.dashed && /Locked: opens when Small business is finished/.test(L.text), tag + "Level 4 is locked, marked three ways (" + L.text + ")");
        await p.click('#left [data-level="4"]'); await p.waitForTimeout(60);
        check(await p.$$eval("#queue button.locked", (l) => l.length >= 4 && l.every((b) => b.getAttribute("aria-disabled") === "true")), tag + "its work orders are listed, locked");
      } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
      await ctx.close();
    }
    {
      const { p, ctx } = await cpage("index.html", { net: solvedTo(3), build: { j: {}, done: doneTo(3) } }); const tag = "campus levels, the small business finished: ";
      try {
        const L = await lv(p, 4);
        const nT4 = LEVELS[3].tickets.length; check(!L.locked && new RegExp("0 of " + nT4 + " ticket" + (nT4 === 1 ? "" : "s") + ", 0 of " + LEVELS[3].jobs.length + " work orders done" + (LEVELS[3].coming ? " · " + LEVELS[3].coming : "$")).test(L.text), tag + "Level 4 is open on the Ticket Desk, counts its tickets and work orders and says more tickets are coming (" + L.text + ")");
        await p.click('#left [data-level="4"]'); await p.waitForTimeout(60);
        check((await p.$$('#left a[href="build.html#job=CP-J1"]')).length === 1, tag + "the desk links the campus's work orders into Build");
        await p.click('#left a[href="build.html#job=CP-J1"]'); await p.waitForTimeout(400);
        check((await BJ(p, () => window.__e4b.T.def.id)) === "CP-J1" && /Level 4 · Campus/.test(await p.$eval("#labtitle", (n) => n.textContent)), tag + "the link opens CP-J1 in Build, titled Level 4 · Campus");
      } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
      await ctx.close();
    }
  }
  const step = async (p, a) => {
    if (a.t === "place") return place(p, a.dev, a.room);   /* the 4F access switch out of its box, your laptop carried upstairs (CP-J7): the Place form */
    if (a.t === "lay") return lay(p, a.a.dev, a.a.port, a.b.dev, a.b.port);
    if (a.t === "sfp") { await dev(p, a.dev); await tab(p, "Physical"); await p.click('.acts:has-text("' + a.slot + ':") button:has-text("in a ' + a.type + ' module")'); await p.waitForTimeout(80); return; }   /* a module from the van, on the switch's Physical tab (CP-J8) */
    if (a.t === "cmd" && a.cli && (a.dev === "fsrv" || a.dev === "bksrv")) {   /* a rack server's own console (CP-J9) */
      if ((await p.$eval("#devtabs [aria-pressed=true]", (n) => n.dataset.d).catch(() => "")) !== a.dev) { await dev(p, a.dev); await tab(p, "Console"); }
      if (a.line === "^O") { await p.fill(".term .nano-text", a.text); await p.press(".term .nano-text", "Control+o"); await p.click(".term .nano-ok"); await p.waitForTimeout(40); return; }   /* nano (CP-J10): the file typed in, written out, its name kept */
      if (a.line === "^X") { await p.press(".term .nano-text", "Control+x"); await p.waitForTimeout(40); return; }
      return type(p, a.line);
    }
    if (a.t === "pull") { const i = await p.evaluate((id) => window.__e4b.T.sim.net.cables.findIndex((c) => c.id === id), a.cable); check(i >= 0, "the cable to pull, " + a.cable + ", is in the runs table"); await p.click("#runs tbody tr:nth-child(" + (i + 1) + ") button"); await p.waitForTimeout(40); return; }
    if (a.t === "cmd" && a.cli) { if ((await p.$eval("#devtabs [aria-pressed=true]", (n) => n.dataset.d).catch(() => "")) !== "tech") await dev(p, "tech"); if (!(await p.$('.win-tabs button[aria-selected="true"]:text-is("Serial terminal")'))) await tab(p, "Serial terminal"); return type(p, a.line); }
    if (a.t === "cmd") { if ((await p.$eval("#devtabs [aria-pressed=true]", (n) => n.dataset.d).catch(() => "")) !== a.dev) { await dev(p, a.dev); await tab(p, "Command Prompt"); } return type(p, a.line); }
    throw new Error("no page step for " + JSON.stringify(a));
  };
  const re = (x) => new RegExp(String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const ssh = async (p, plan, ip, lines) => { for (const l of ["ssh " + plan.user + "@" + ip, plan.userPw, "enable", plan.secret].concat(lines)) await step(p, { t: "cmd", dev: "sd1", line: l }); const out = await term(p); await step(p, { t: "cmd", dev: "sd1", line: "exit" }); return out; };
  for (const job of LEVELS[3].jobs.filter((k) => !process.env.JOB || k === process.env.JOB)) for (const seed of [11, 2025, 777777]) {
    const { p, ctx } = await cpage("build.html", { net: solvedTo(3), build: { current: job, j: { [job]: { seed } }, done: doneTo(3) } });
    const tag = "campus " + job + " " + seed + ": ";
    try {
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan);
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed && /Level 4 · Campus/.test(await p.$eval("#labtitle", (n) => n.textContent)), tag + "opens the job on the campus asked for, under Level 4 · Campus");
      const lim = await p.$eval(".limits", (n) => n.textContent);
      check([plan.secret].concat(job === "CP-J4" ? [plan.console, plan.vlans.mgmt.gw] : job === "CP-J5" ? [plan.console, plan.sw.core1.host, plan.sw.core2.host] : job === "CP-J6" ? [plan.console, plan.sw.dist1.ip, plan.sw.dist2.ip] : job === "CP-J7" ? [plan.console, plan.userPw, plan.sw.acc4.host, plan.sw.acc4.ip, plan.train.name] : job === "CP-J8" ? [plan.console, plan.userPw, plan.annex.core.host, plan.annex.acc.host, plan.annex.acc.ip, plan.annex.link.hqIp, plan.annex.link.anxIp, plan.annex.cls.gw, plan.annex.cls.name] : job === "CP-J9" ? [plan.console, plan.srv.user, plan.srv.pw, plan.srv.bksrv.host, plan.srv.bksrv.ip, plan.srv.bksrv.bip, plan.srv.fsrv.bip, plan.backup.name, "BKSRV-BACKUP", "8972"] : job === "CP-J10" ? [plan.console, plan.srv.user, plan.srv.pw, plan.srv.fsrv.host, plan.srv.fsrv.ip, plan.dhcp.resv.ip, String(plan.dhcp.lease), "INTERFACESv4", "/etc/dhcp/dhcpd.conf", plan.train.gw, plan.annex.cls.gw] : [plan.user, plan.userPw]).every((x) => lim.indexOf(x) >= 0), tag + "the limits carry the campus's records the job needs");
      await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === (await BJ(p, () => window.__e4b.T.def.reqs.filter((q) => (window.__e4b.T.def.already || []).indexOf(q.id) < 0).length)), tag + "the first check finds the work to do");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      let wrote = 0;
      for (const a of sol) {
        if (job === "CP-J10" && a.line === "^O" && !wrote) {   /* nano open on the DHCP server's file: its whole path, what it read, its keys on screen */
          const st = await p.evaluate(() => ({ path: document.querySelector(".term .nano-path").textContent, status: document.querySelector(".term .nano-status").textContent, keys: [...document.querySelectorAll(".term .nano-keys button")].map((b) => { const r = b.getBoundingClientRect(), t = document.querySelector(".term").getBoundingClientRect(); return r.height > 0 && r.bottom <= innerHeight && r.bottom <= t.bottom + 0.5 && r.top >= t.top; }), out: document.querySelector(".term pre").hidden }));
          check(st.path === "/etc/dhcp/dhcpd.conf" && st.status === "[ Read 71 lines ]" && st.keys.length === 2 && st.keys.every(Boolean) && st.out, tag + "nano on the DHCP server's file: its whole path, [ Read 71 lines ], Write Out and Exit on screen, the screen given over to it");
        }
        await step(p, a);
        if (job === "CP-J10" && a.line === "^O" && !wrote++) check(/^\[ Wrote \d+ lines \]$/.test(await p.$eval(".term .nano-status", (n) => n.textContent)), tag + "nano wrote the file out: [ Wrote ... lines ]");
        if (job === "CP-J10" && a.t === "lay" && a.b.dev === "anxc" && a.b.port === "CONSOLE") {   /* part way: your laptop carried to the Annex's comms room, on the Annex core's console: the floor plan's names and tiles clear.
             Not its runs: with your laptop out of the data room, core switch 1's run to distribution switch 2 passes under "Distribution switch 1"
             (CP-J8's part way the same, live since 22 November 2026): the data room has no clear curve for it. Known, not fixed: see the CP-J10 notes */
          await p.click("#vPhy"); await p.waitForTimeout(60); const mp = await labelsClear(p, "plan"); check(mp.n > 0 && !mp.out.length, tag + "part way, your laptop in the Annex comms room: the floor plan's names clear" + (mp.out.length ? " (" + mp.out.join("; ") + ")" : ""));
        }
        if (job === "CP-J9" && a.t === "lay" && a.b.dev === "acc2" && a.b.port === "CONSOLE") {   /* part way: your laptop carried to the 2F closet, on the 2F switch's console, the floor plan clear */
          await p.click("#vPhy"); await p.waitForTimeout(60); const mp = await labelsClear(p, "plan"); check(mp.n > 0 && !mp.out.length, tag + "part way, your laptop in the 2F closet: the floor plan's names clear" + (mp.out.length ? " (" + mp.out.join("; ") + ")" : ""));
          await planBothFonts(p, tag + "part way, your laptop in the 2F closet");
        }
      }
      check(!/% Invalid|% Incomplete|% Ambiguous|Permission denied|Connection refused/.test(await term(p)), tag + "no line was refused");
      const t = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(t) && /Job .* done/.test(t), tag + "every line met through the page (" + (t.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      if (job === "CP-J1") { const o = await ssh(p, plan, plan.sw.acc2.ip, ["show port-security"]); check(/Gi0\/1[\s\S]*Shutdown/.test(o) && /Gi0\/2/.test(o) && !/Gi0\/2[34]\b/.test(o.slice(o.lastIndexOf("show port-security"))), tag + "show port-security on the 2F switch: its desk ports secured, shutdown on a violation, the uplinks not"); }
      if (job === "CP-J2") { const o = await ssh(p, plan, plan.sw.dist1.ip, ["show spanning-tree vlan " + plan.vlans.svc.id]); check(/This bridge is the root/.test(o.slice(o.lastIndexOf("show spanning-tree"))), tag + "show spanning-tree on distribution switch 1: This bridge is the root"); }
      if (job === "CP-J2" && seed === 11) {   /* the Physical tabs: the MSW-3900X says its model is borrowed; a desk PC has its own */
        await dev(p, "dist1"); await tab(p, "Physical"); await p.waitForTimeout(400);
        { const pt = await p.$eval(".win-body", (n) => n.textContent); check(/Printed on the front: LAYER 3 MANAGED SWITCH, MODEL: MSW-3900X/.test(pt) && !/Drawn with the MSW-2800G/.test(pt) && !!(await p.$(".m3d-canvas, .m3d-still")), tag + "distribution switch 1's Physical tab: the MSW-3900X's own model (from the owner's photograph), its print in words"); }
        await dev(p, "sd1"); await tab(p, "Physical"); await p.waitForTimeout(400);
        check(/What you can see on it[\s\S]*LAN: cable plugged in/.test(await p.$eval(".win-body", (n) => n.textContent)), tag + "the service desk PC has its Physical tab, its model and words");
      }
      if (job === "CP-J3") { const o = await ssh(p, plan, plan.sw.dist2.ip, ["show etherchannel summary"]); const s2 = o.slice(o.lastIndexOf("show etherchannel")); check(/Po1\(SU\)/.test(s2) && /Gi0\/21\(P\)/.test(s2) && /Gi0\/22\(P\)/.test(s2), tag + "show etherchannel summary on distribution switch 2: Po1(SU), both ports (P)"); }
      if (job === "CP-J4") {
        const b = plan.vlans.svc.net.split(".")[1];
        await step(p, { t: "cmd", dev: "sd1", line: "tracert -d 8.8.8.8" }); const tr = await term(p);
        check(re(plan.vlans.svc.gw).test(tr) && re("10." + b + ".255.1").test(tr), tag + "tracert from the service desk: its gateway on distribution switch 1, then the edge router across the link");
        await step(p, { t: "cmd", dev: "sd1", line: "ipconfig /release" }); await step(p, { t: "cmd", dev: "sd1", line: "ipconfig /renew" });
        check(re("10." + b + "." + plan.vlans.svc.id + ".").test(await term(p)) && (await BJ(p, () => window.__e4b.T.sim.addr("sd1").kind)) === "dhcp", tag + "the service desk PC gets its address again, relayed to the edge router's pool");
        await step(p, { t: "cmd", dev: "sd1", line: "ping 8.8.8.8" }); check(/Reply from 8\.8\.8\.8/.test(await term(p)), tag + "and pings out");
      }
      if (job === "CP-J5") {   /* OSPF across the core, seen from the desks and from distribution switch 1 */
        const b = plan.vlans.svc.net.split(".")[1], o = await ssh(p, plan, plan.vlans.mgmt.gw, ["show ip ospf neighbor", "show ip route"]), nb = o.slice(o.lastIndexOf("show ip ospf neighbor"), o.lastIndexOf("show ip route")), rt = o.slice(o.lastIndexOf("show ip route"));
        check((nb.match(/FULL/g) || []).length === 2 && re("10." + b + ".255.17").test(nb) && re("10." + b + ".255.21").test(nb), tag + "show ip ospf neighbor on distribution switch 1: both core switches, FULL");
        check(new RegExp("O\\*E2\\s+0\\.0\\.0\\.0/0 \\[110/1\\] via 10\\." + b + "\\.255\\.17, \\S+\\n\\s+\\[110/1\\] via 10\\." + b + "\\.255\\.21").test(rt) && !/^S\*/m.test(rt), tag + "show ip route on distribution switch 1: the default by OSPF through both core switches, no static default");
        await step(p, { t: "cmd", dev: "sd1", line: "tracert -d 8.8.8.8" }); const tr = await term(p), tt = tr.slice(tr.lastIndexOf("tracert"));
        check(re(plan.vlans.svc.gw).test(tt) && /10\.\d+\.255\.(17|21)\b/.test(tt) && /10\.\d+\.255\.(5|9)\b/.test(tt) && !re("10." + b + ".255.1 ").test(tt), tag + "tracert from the service desk: its gateway, a core switch, then the edge router, not the old link");
        await step(p, { t: "cmd", dev: "sd1", line: "ipconfig /release" }); await step(p, { t: "cmd", dev: "sd1", line: "ipconfig /renew" });
        check(re("10." + b + "." + plan.vlans.svc.id + ".").test(await term(p)) && (await BJ(p, () => window.__e4b.T.sim.addr("sd1").kind)) === "dhcp", tag + "the service desk PC still gets its address, relayed to the edge router's new address");
      }
      if (job === "CP-J6") {   /* every gateway shared: switch 1 active with preempt, switch 2 standby, the gateway answering */
        const o1 = await ssh(p, plan, plan.sw.dist1.ip, ["show standby brief"]), b1 = o1.slice(o1.lastIndexOf("show standby brief"));
        const o2 = await ssh(p, plan, plan.sw.dist2.ip, ["show standby brief"]), b2 = o2.slice(o2.lastIndexOf("show standby brief"));
        const ids = ["svc", "bench", "office", "servers", "printers", "mgmt"].map((k) => plan.vlans[k]);
        check(ids.every((V) => new RegExp("Vl" + V.id + "\\s+" + V.id + "\\s+110 P Active\\s+local\\s+" + V.gw.replace(/\.1$/, ".3").replace(/\./g, "\\.") + "\\s+" + V.gw.replace(/\./g, "\\.")).test(b1)), tag + "show standby brief on distribution switch 1: every VLAN's group Active, priority 110 with preempt, switch 2 standby, the gateway the virtual address");
        check(ids.every((V) => new RegExp("Vl" + V.id + "\\s+" + V.id + "\\s+100\\s+Standby").test(b2)), tag + "show standby brief on distribution switch 2: Standby in every group");
        await step(p, { t: "cmd", dev: "sd1", line: "ping " + plan.vlans.mgmt.gw }); check(new RegExp("Reply from " + plan.vlans.mgmt.gw.replace(/\./g, "\\.")).test(await term(p)), tag + "the management VLAN's gateway, a virtual address, answers a ping from the service desk");
      }
      if (job === "CP-J7") {   /* the new floor from its desks: an address in the training network, out through a distribution switch; the 4F switch over SSH */
        const T = plan.train, b = plan.vlans.svc.net.split(".")[1];
        await step(p, { t: "cmd", dev: "tr1", line: "ipconfig" }); check(re("10." + b + "." + T.id + ".").test(await term(p)), tag + "Training PC 1 has an address in the training network");
        await step(p, { t: "cmd", dev: "tr1", line: "tracert -d 8.8.8.8" }); const tt = (await term(p)).split("tracert").pop();
        check(re(T.gw).test(tt) && /10\.\d+\.255\.(17|21)\b/.test(tt) && /Trace complete/.test(tt), tag + "tracert from Training PC 1: its gateway, a core switch, out to the internet");
        const o = await ssh(p, plan, plan.sw.acc4.ip, ["show interfaces trunk", "show port-security"]), tr = o.slice(o.lastIndexOf("show interfaces trunk"), o.lastIndexOf("show port-security")), ps = o.slice(o.lastIndexOf("show port-security"));
        check(new RegExp("Gi0/23\\s+on \\(no DTP\\)\\s+802\\.1q\\s+trunking\\s+" + plan.vlans.native.id).test(tr) && new RegExp("Gi0/24\\s+on \\(no DTP\\)\\s+802\\.1q\\s+trunking").test(tr) && new RegExp("Gi0/23\\s+" + T.id + "," + plan.vlans.mgmt.id).test(tr), tag + "show interfaces trunk on the 4F access switch, over SSH: both uplinks trunking, the training VLAN allowed");
        check(/Gi0\/1\s+1\s+1\s+0\s+Shutdown/.test(ps) && /Gi0\/2\s+1\s+1\s+0\s+Shutdown/.test(ps), tag + "show port-security on the 4F access switch: both desk ports secured, one device each, shut down on a violation");
      }
      if (job === "CP-J8") {   /* the Annex from a classroom desk, across the fibre; OSPF across it at core switch 2; the access switch from the service desk; the fibre's stubs on the diagram */
        const A = plan.annex, b = plan.vlans.svc.net.split(".")[1];
        await step(p, { t: "cmd", dev: "cl1", line: "ipconfig" }); check(re("10." + b + "." + A.cls.id + ".").test(await term(p)), tag + "Classroom PC 1 has an address in the classroom network");
        await step(p, { t: "cmd", dev: "cl1", line: "tracert -d 8.8.8.8" }); const tt = (await term(p)).split("tracert").pop();
        check(re(A.cls.gw).test(tt) && re(A.link.hqIp).test(tt) && /Trace complete/.test(tt), tag + "tracert from Classroom PC 1: its gateway on the Annex core, then core switch 2 across the fibre, out to the internet");
        const o = await ssh(p, plan, A.link.hqIp, ["show ip ospf neighbor"]), nb = o.slice(o.lastIndexOf("show ip ospf neighbor"));
        check(nb.split("\n").some((l) => l.indexOf(A.link.anxIp) >= 0 && /FULL/.test(l)), tag + "show ip ospf neighbor on core switch 2, over SSH from the service desk: the Annex core, FULL across the fibre");
        const o2 = await ssh(p, plan, A.acc.ip, ["show interfaces trunk"]), tr = o2.slice(o2.lastIndexOf("show interfaces trunk"));
        check(new RegExp("Gi0/" + A.up.acc + "\\s+on \\(no DTP\\)\\s+802\\.1q\\s+trunking\\s+" + plan.vlans.native.id).test(tr) && new RegExp("Gi0/" + A.up.acc + "\\s+" + A.cls.id + "[-,]" + A.mgmt.id).test(tr), tag + "show interfaces trunk on the Annex access switch, over SSH from the service desk: its uplink a trunk, native VLAN " + plan.vlans.native.id + ", the classroom and its management VLAN");
        await p.click("#vLog"); await p.waitForTimeout(80);
        const tags = await p.evaluate(() => [...document.querySelectorAll("#net text.pl")].map((t) => t.textContent));
        check(tags.indexOf("To the Annex core switch") >= 0 && tags.indexOf("To core switch 2") >= 0 && !!(await p.$("#net rect.zone")), tag + "the logical diagram: the Annex in a block of its own, the fibre a stub at each end saying where it goes");
        const subs = await p.evaluate(() => [...document.querySelectorAll("#net text.ns")].map((t) => t.textContent));
        check(subs.indexOf(A.core.ip) >= 0 && subs.indexOf(A.acc.ip) >= 0, tag + "the logical diagram: each Annex switch under its management address (" + A.core.ip + ", " + A.acc.ip + ")");
        await p.click("#vPhy"); await p.waitForTimeout(80);
        const rooms = await p.evaluate(() => [...document.querySelectorAll("#plan text.rl")].map((t) => t.textContent)), duct = await p.evaluate(() => [...document.querySelectorAll("#plan path.run-fib")].map((x) => x.getAttribute("d")).join(" | "));
        check(rooms.indexOf("ANNEX COMMS ROOM") >= 0 && rooms.indexOf("CLASSROOM (ANNEX)") >= 0 && rooms.some((r) => /THE TRAINING ANNEX/.test(r)), tag + "the floor plan: the Annex's band under the main building, its two rooms and its caption");
        check(/L 215 \d+ L 215 975 L 370 975 /.test(duct), tag + "the floor plan: the fibre down the riser and out through the duct, as the installers pulled it (" + duct.slice(0, 80) + ")");
      }
      if (job === "CP-J9") {   /* the backup network from the servers: over SSH from the service desk to the backup server, its MTU and a big ping that mustn't be cut up; the jumbo MTU on distribution switch 2; the servers on both drawings, the rack server's Physical tab */
        const S = plan.srv, sv = async (lines) => { for (const l of ["ssh " + S.user + "@" + S.bksrv.ip, S.pw].concat(lines)) await step(p, { t: "cmd", dev: "sd1", line: l }); const out = await term(p); await step(p, { t: "cmd", dev: "sd1", line: "exit" }); return out; };
        const o = await sv(["ip link show eno2", "ping -M do -s 8972 -c 3 " + S.fsrv.bip]), lk = o.slice(o.lastIndexOf("ip link show eno2")), pg = o.slice(o.lastIndexOf("ping -M do"));
        check(/eno2: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 9000/.test(lk), tag + "ip link show eno2 on the backup server, over SSH from the service desk: up, MTU 9000");
        check(/8972\(9000\) bytes of data/.test(pg) && /8980 bytes from/.test(pg) && /3 packets transmitted, 3 received, 0% packet loss/.test(pg), tag + "ping -M do -s 8972 from the backup server to the file server's backup address: every one back, whole");
        const o2 = await ssh(p, plan, plan.sw.dist2.ip, ["show system mtu", "show interfaces gi0/" + plan.up.acc2]), sm = o2.slice(o2.lastIndexOf("show system mtu"));
        check(/System Jumbo MTU size is 9000 bytes/.test(sm) && !/On next reload/.test(sm.split("show interfaces")[0]) && /MTU 9000 bytes/.test(sm), tag + "show system mtu on distribution switch 2, over SSH: the jumbo MTU 9000 in effect, nothing waiting; its port to the 2F switch at MTU 9000");
        await p.click("#vLog"); await p.waitForTimeout(80);
        const subs = await p.evaluate(() => [...document.querySelectorAll("#net text.ns")].map((t) => t.textContent)), names = await p.evaluate(() => [...document.querySelectorAll("#net text.nl")].map((t) => t.textContent));
        check(names.indexOf("File server") >= 0 && names.indexOf("Backup server") >= 0 && subs.indexOf(S.fsrv.ip) >= 0 && subs.indexOf(S.bksrv.ip) >= 0, tag + "the logical diagram: both servers, each under its address");
        await p.click("#vPhy"); await p.waitForTimeout(80);
        const pnames = await p.evaluate(() => [...document.querySelectorAll("#plan text")].map((t) => t.textContent));
        check(pnames.indexOf("File server") >= 0 && pnames.indexOf("Backup server") >= 0, tag + "the floor plan: the file server in the data room, the backup server in the 2F closet");
        if (seed === 11) { await dev(p, "bksrv"); await tab(p, "Physical"); await p.waitForTimeout(200); const pt = await p.$eval(".win-body", (n) => n.textContent); check(/On its front display: rit-backup/.test(pt) && /Port 2 \(eno2\) on its back: cable plugged in/.test(pt) && !/still to be built/.test(pt), tag + "the backup server's Physical tab: its own model, its name and address on its display, its cables on its back, in words"); }
      }
      if (job === "CP-J10") {   /* every desk's lease from the file server, seen from the desks; the server over SSH: running, enabled, its leases; the relays and the edge router */
        const S = plan.srv, R = plan.dhcp.resv, sv = async (lines) => { for (const l of ["ssh " + S.user + "@" + S.fsrv.ip, S.pw].concat(lines)) await step(p, { t: "cmd", dev: "sd1", line: l }); const out = await term(p); await step(p, { t: "cmd", dev: "sd1", line: "exit" }); return out; };
        await step(p, { t: "cmd", dev: "bn1", line: "ipconfig /all" }); const ia = (await term(p)).split("ipconfig /all").pop();
        check(new RegExp("DHCP Server[ .]*: " + S.fsrv.ip.replace(/\./g, "\\.")).test(ia) && new RegExp("Default Gateway[ .]*: " + plan.vlans.bench.gw.replace(/\./g, "\\.")).test(ia), tag + "ipconfig /all on Bench PC 1: its lease from the file server, its gateway the bench network's");
        await step(p, { t: "cmd", dev: "hd1", line: "ipconfig" }); check(re(R.ip).test((await term(p)).split("ipconfig").pop()), tag + "the help desk PC is on its reserved address, " + R.ip);
        const o = await sv(["systemctl status isc-dhcp-server", "dhcp-lease-list"]), st = o.slice(o.lastIndexOf("systemctl status"), o.lastIndexOf("dhcp-lease-list")), ll = o.slice(o.lastIndexOf("dhcp-lease-list"));
        check(/Active: active \(running\)/.test(st) && /; enabled; preset: enabled\)/.test(st) && / eno1\n/.test(st), tag + "systemctl status on the file server, over SSH from the service desk: running, enabled, on eno1");
        check((ll.match(/^[0-9a-f:]{17}\s+10\./gm) || []).length >= 10 && re(R.ip).test(ll), tag + "dhcp-lease-list on the file server: every desk's lease, the help desk PC's reserved address among them");
        const o2 = await ssh(p, plan, plan.sw.dist2.ip, ["show running-config | include helper"]), hl = o2.slice(o2.lastIndexOf("show running-config"));
        check(hl.split("\n").filter((l) => /ip helper-address/.test(l)).length === 4 && hl.split("\n").filter((l) => /ip helper-address/.test(l)).every((l) => l.indexOf(S.fsrv.ip) >= 0), tag + "show running-config | include helper on distribution switch 2: four relays, every one to the file server");
        if (seed === 11) {   /* nano's other ways out: changes not written (it asks), and a file opened without sudo (it won't write) */
          const L = async (l) => step(p, { t: "cmd", dev: "sd1", line: l });
          await L("ssh " + S.user + "@" + S.fsrv.ip); await L(S.pw); await L("nano /etc/dhcp/dhcpd.conf");
          check(/is unwritable/.test(await p.$eval(".term .nano-status", (n) => n.textContent)), tag + "nano over SSH without sudo: the file opens, [ File ... is unwritable ]");
          await p.press(".term .nano-text", "End"); await p.type(".term .nano-text", "# not mine"); await p.press(".term .nano-text", "Control+o"); await p.click(".term .nano-ok"); await p.waitForTimeout(40);
          check(/Error writing \/etc\/dhcp\/dhcpd\.conf: Permission denied/.test(await p.$eval(".term .nano-status", (n) => n.textContent)), tag + "Ctrl+O without sudo: [ Error writing ...: Permission denied ]");
          await p.press(".term .nano-text", "Control+x"); check(/Save modified buffer\?/.test(await p.$eval(".term .nano-q", (n) => n.textContent)), tag + "Ctrl+X with changes not written: nano asks Save modified buffer?");
          const on = await p.evaluate(() => { const t = document.querySelector(".term").getBoundingClientRect(); return [...document.querySelectorAll(".term .nano-a button, .term .nano-keys button")].map((b) => { const r = b.getBoundingClientRect(); return r.height > 0 && r.top >= t.top && r.bottom <= t.bottom + 0.5 && r.bottom <= innerHeight; }); });
          check(on.length === 5 && on.every(Boolean), tag + "the question's three answers and nano's two keys inside the terminal and on screen (" + on.join(",") + ")");
          await p.click(".term .nano-no"); await p.waitForTimeout(40); await L("cat /etc/dhcp/dhcpd.conf");
          check(!/# not mine/.test(await term(p)) && await p.isVisible(".term .cmdin"), tag + "No: nano leaves, the file as it was, the prompt back");
          await L("exit");
        }
      }
      if (job === "CP-J4" && seed === 11) {   /* the bars over a long title, easier reading's font in: the sticky columns sit under them (16 November 2026: their height was measured only at load) */
        await p.click("#dys"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250);
        const ch = await p.evaluate(() => [document.querySelector(".chrome").offsetHeight, parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--chromeH"))]);
        check(Math.abs(ch[0] - ch[1]) < 1, tag + "with easier reading on, the bars' height and the columns' allowance for them agree (" + ch.join(" and ") + ")");
        await p.click("#dys"); await p.waitForTimeout(100);
      }
      await p.click("#vLog"); await p.waitForTimeout(60);
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the finished campus's logical diagram: every port name and device name on it, clear of each other and every tile" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(40);
      const fp = await labelsClear(p, "plan"); check(fp.n > 0 && !fp.out.length, tag + "the finished campus's floor plan: all " + fp.n + " names of devices and rooms on it, clear of each other and of every tile" + (fp.out.length ? " (" + fp.out.join("; ") + ")" : ""));
      await dysClear(p, tag + "the finished campus");
      await planBothFonts(p, tag + "the finished campus");
      await p.reload({ timeout: 15000 }); await p.waitForTimeout(350);   /* a campus work order rebuilds its starting campus from every one before it: about four seconds on an idle machine (CP-J9 and CP-J10 alike), over the five a click is given on a busy one */
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)) && /done 1×|Done 1×/.test(await p.$eval('#queue [data-j="' + job + '"]', (n) => n.textContent)), tag + "still done after a reload, and the list counts it");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0] + (process.env.STACK ? " " + (String(e.stack).match(/drive\.mjs:\d+/g) || []).join(" ") : "")); }
    await ctx.close();
  }
  if (!process.env.JOB || process.env.JOB === "plans") {
    const { p, ctx } = await cpage("build.html", { net: solvedTo(3), build: { j: {}, done: doneTo(3) } });
    for (const job of LEVELS[3].jobs.filter((k) => !process.env.PLANJOB || k === process.env.PLANJOB)) for (const seed of [1, 2, 3, 4, 5, 10]) for (const at of ["start", "done"]) {   /* PLANJOB=<id>: one job's drawings */
      const tag = "campus " + job + " " + seed + " " + at + ": ";
      try {
        await p.evaluate(([job, seed, at]) => { const c = window.__e4b; c.openJob(job, true, seed); const J = c.T; if (at === "done") J.def.solve(J.v, J.sim).forEach((a) => c.act(a)); }, [job, seed, at]);
        await p.click("#vLog"); await p.waitForTimeout(40);
        const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the logical diagram's names clear" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
        await planBothFonts(p, tag + "the campus");
      } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
    }
    await ctx.close();
  }
}

/* Level 5, the enterprise (24 November 2026, the owner: "Yes to the Level 5 plan, build it out"): the lock, then each work order on three
   campuses, every step through the page's own terminals. EN-J1: the file server's chrony and rsyslog set up in nano on its console, then
   every switch and the edge router by SSH from the service desk PC; proved from the gear's side and from the server's */
if (!process.env.ONLY || process.env.ONLY === "enterprise") {
  const { LEVELS } = await import("../js/desk/levels.js");
  const { GEAR, gearAddr } = await import("../js/build/enterprise.js");
  const SV = await import("../js/net/svc.js"), DHm = await import("../js/net/dhcpd.js");
  const solvedTo = (n) => ({ t: {}, solved: Object.fromEntries(LEVELS.slice(0, n).flatMap((L) => L.tickets).map((id) => [id, 1])) });
  const doneTo = (n) => Object.fromEntries(LEVELS.slice(0, n).flatMap((L) => L.jobs).map((id) => [id, 1]));
  async function epage(file, o) {
    const ctx = await B.newContext({ viewport: { width: 1400, height: 900 } });
    await ctx.addInitScript((o) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("e4-network-v1", JSON.stringify(o.net)); localStorage.setItem("e4-build-v1", JSON.stringify(o.build)); sessionStorage.setItem("seeded", "1"); } }, o);
    const p = await ctx.newPage(); p.setDefaultTimeout(20000); p.on("pageerror", (e) => errs.push("enterprise " + file + ": " + e.message));   /* an enterprise work order rebuilds the finished campus first: a few seconds */
    await p.goto(base + file, { timeout: 60000 }); await p.waitForTimeout(350);
    if (plant) await p.evaluate(plant);
    return { p, ctx };
  }
  const lv = (p, n) => p.$eval('#left [data-level="' + n + '"]', (b) => ({ text: b.textContent, locked: b.parentNode.classList.contains("locked"), dashed: getComputedStyle(b).borderStyle === "dashed", lock: !!b.querySelector('.lk[aria-hidden="true"]') }));
  if (!process.env.JOB || process.env.JOB === "lock") {
    {   /* the campus all but finished (one ticket left): Level 5 locked */
      const net = solvedTo(4); delete net.solved[LEVELS[3].tickets[LEVELS[3].tickets.length - 1]];
      const { p, ctx } = await epage("build.html", { net, build: { j: {}, done: doneTo(4) } }); const tag = "enterprise levels, the campus one ticket short: ";
      try {
        const L = await lv(p, 5);
        check(L.locked && L.lock && L.dashed && /Locked: opens when Campus is finished/.test(L.text), tag + "Level 5 is locked, marked three ways (" + L.text + ")");
        await p.click('#left [data-level="5"]'); await p.waitForTimeout(60);
        check(await p.$$eval("#queue button.locked", (l) => l.length >= 1 && l.every((b) => b.getAttribute("aria-disabled") === "true")), tag + "its work orders are listed, locked");
      } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
      await ctx.close();
    }
    {
      const { p, ctx } = await epage("index.html", { net: solvedTo(4), build: { j: {}, done: doneTo(4) } }); const tag = "enterprise levels, the campus finished: ";
      try {
        const L = await lv(p, 5);
        const nT5 = LEVELS[4].tickets.length, nJ5 = LEVELS[4].jobs.length, parts5 = [nT5 ? "0 of " + nT5 + " ticket" + (nT5 === 1 ? "" : "s") : "", "0 of " + nJ5 + " work order" + (nJ5 === 1 ? "" : "s")].filter(Boolean).join(", ");
        check(!L.locked && L.text === "Level 5 · Enterprise" + parts5 + " done" + (LEVELS[4].coming ? " · " + LEVELS[4].coming : "") && !/on the way/.test(LEVELS[4].coming ? "" : L.text), tag + "Level 5 is open on the Ticket Desk, counts its tickets and work orders, and says more are coming only while it's still being built (" + L.text + ")");
        await p.click('#left [data-level="5"]'); await p.waitForTimeout(60);
        check((await p.$$('#left a[href="build.html#job=EN-J1"]')).length === 1, tag + "the desk links the enterprise's work orders into Build");
        await p.click('#left a[href="build.html#job=EN-J1"]'); await p.waitForTimeout(400);
        await p.waitForFunction(() => window.__e4b && window.__e4b.T && window.__e4b.T.def.id === "EN-J1", null, { timeout: 30000 }).catch(() => {});
        check((await BJ(p, () => window.__e4b.T.def.id)) === "EN-J1" && /Level 5 · Enterprise/.test(await p.$eval("#labtitle", (n) => n.textContent)), tag + "the link opens EN-J1 in Build, titled Level 5 · Enterprise");
      } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0]); }
      await ctx.close();
    }
  }
  const step = async (p, a) => {
    if (a.t === "cmd" && a.cli && (a.dev === "fsrv" || a.dev === "bksrv")) {   /* a rack server's own console, nano in it */
      if ((await p.$eval("#devtabs [aria-pressed=true]", (n) => n.dataset.d).catch(() => "")) !== a.dev) { await dev(p, a.dev); await tab(p, "Console"); }
      if (a.line === "^O") { await p.fill(".term .nano-text", a.text); await p.press(".term .nano-text", "Control+o"); await p.click(".term .nano-ok"); await p.waitForTimeout(40); return; }
      if (a.line === "^X") { await p.press(".term .nano-text", "Control+x"); await p.waitForTimeout(40); return; }
      return type(p, a.line);
    }
    if (a.t === "cmd" && !a.cli) {   /* a desk's own Command Prompt: back to that tab when another of the same device's tabs is open (the field laptop's Secure client, EN-J8) */
      if ((await p.$eval("#devtabs [aria-pressed=true]", (n) => n.dataset.d).catch(() => "")) !== a.dev) { await dev(p, a.dev); await tab(p, "Command Prompt"); }
      else if (!(await p.$('.win-tabs button[aria-selected="true"]:text-is("Command Prompt")'))) await tab(p, "Command Prompt");
      return type(p, a.line);
    }
    if (a.t === "lay") return lay(p, a.a.dev, a.a.port, a.b.dev, a.b.port);   /* the file server's eno3 to the 1F access switch (EN-J2): the Lay form */
    /* the branch (EN-J3): the router out of its box and your laptop carried there (the Place form), a module from the van in each router's slot
       (its Physical tab), the console cable pulled (the runs table), the branch router's own console (your laptop's serial terminal) */
    if (a.t === "place") return place(p, a.dev, a.room);
    if (a.t === "vpnconnect") {   /* the field laptop's Secure client tab (EN-J8): the gateway, the group, the login, Connect */
      await dev(p, a.dev); await tab(p, "Secure client");
      for (const k of ["server", "group", "user", "pass"]) await p.fill('#win form.devform input[name="' + k + '"]', a[k]);
      await p.click('#win form.devform button[type="submit"]'); await p.waitForTimeout(80); return;
    }
    if (a.t === "sfp") { await dev(p, a.dev); await tab(p, "Physical"); await p.click('.acts:has-text("' + a.slot + ':") button:has-text("in a ' + a.type + ' module")'); await p.waitForTimeout(80); return; }
    if (a.t === "pull") { const i = await p.evaluate((id) => window.__e4b.T.sim.net.cables.findIndex((c) => c.id === id), a.cable); check(i >= 0, "the cable to pull, " + a.cable + ", is in the runs table"); await p.click("#runs tbody tr:nth-child(" + (i + 1) + ") button"); await p.waitForTimeout(40); return; }
    if (a.t === "cmd" && a.cli && a.dev === "tech") { if ((await p.$eval("#devtabs [aria-pressed=true]", (n) => n.dataset.d).catch(() => "")) !== "tech") await dev(p, "tech"); if (!(await p.$('.win-tabs button[aria-selected="true"]:text-is("Serial terminal")'))) await tab(p, "Serial terminal"); return type(p, a.line); }
    throw new Error("no page step for " + JSON.stringify(a));
  };
  const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const refused = /% Invalid|% Incomplete|% Ambiguous|Permission denied|Connection refused|command not found|Failed to/;
  if (process.env.JOB && process.env.JOB !== "lock" && LEVELS[4].jobs.indexOf(process.env.JOB) < 0) check(false, "enterprise: JOB=" + process.env.JOB + " isn't one of Level 5's work orders (" + LEVELS[4].jobs.join(", ") + ")");   /* or a work order left off the level would pass with nothing driven */
  for (const job of LEVELS[4].jobs.filter((k) => !process.env.JOB || k === process.env.JOB)) for (const seed of [11, 2025, 777777]) {
    const { p, ctx } = await epage("build.html", { net: solvedTo(4), build: { current: job, j: { [job]: { seed } }, done: doneTo(4) } });
    const tag = "enterprise " + job + " " + seed + ": ";
    try {
      await p.waitForFunction(() => window.__e4b && window.__e4b.T, null, { timeout: 30000 });
      const plan = await BJ(p, () => window.__e4b.T.sim.net.plan), S = plan.srv, fs = S.fsrv.ip, b16 = fs.split(".").slice(0, 2).join(".") + ".0.0/16";
      check((await BJ(p, () => window.__e4b.T.def.id)) === job && (await BJ(p, () => window.__e4b.T.seed)) === seed && /Level 5 · Enterprise/.test(await p.$eval("#labtitle", (n) => n.textContent)), tag + "opens the job on the campus asked for, under Level 5 · Enterprise");
      const lim = await p.$eval(".limits", (n) => n.textContent);
      const DCp = plan.dc || { sw: { spine1: {}, spine2: {}, leaf1: {}, leaf3: {} }, fabric: {}, border: {}, srv: [], links: [], up: [] }, MN = plan.mon || {}, BRn = plan.branch || {}, SHp = plan.shop || {}, BGn = plan.bgp || {}, FW = plan.fw || {}, VPn = plan.vpn || { C: {}, tun: {}, desc: {} }, RAn = plan.ra || { techs: [{}, {}] }, CLp = plan.cloud || { pub: {}, priv: {}, inside: {}, keys: [] };
      const need = job === "EN-J1" ? [plan.secret, plan.user, plan.userPw, S.user, S.pw, S.fsrv.host, fs, SV.CHRONY_CONF, SV.RSYSLOG_CONF, "/var/log/syslog", b16].concat(GEAR.map((id) => gearAddr(plan, id)))
        : job === "EN-J2" ? [plan.secret, plan.user, plan.userPw, S.user, S.pw, fs, MN.user, MN.group, MN.authPw, MN.privPw, MN.file, "port " + MN.src, "port " + MN.dst, "eno3", "/etc/snmp/snmptrapd.conf"].concat(GEAR.map((id) => gearAddr(plan, id)))
        : job === "EN-J3" ? [plan.secret, plan.console, plan.user, plan.userPw, plan.domain, S.user, S.pw, BRn.host, BRn.link.net + "/30", BRn.lan.gw, BRn.lan.net + "/24", BRn.hqDesc, BRn.brDesc, BRn.lanDesc, BRn.hqPort, BRn.lanPort, "port " + BRn.swPort, BRn.km + " km", DHm.CONF, "1000BASE-LX"]
        : job === "EN-J10" ? [plan.secret, plan.console, plan.user, plan.userPw, plan.domain, S.user, S.pw, DCp.sw.spine1.host, DCp.sw.spine2.host, DCp.sw.leaf1.host, DCp.sw.leaf3.host, DCp.fabric.block + "/24", DCp.border.net + "/30", DCp.border.da, DCp.border.db, "port " + DCp.border.ap, "port " + DCp.up[0], "port " + DCp.up[1], "HV1"].concat(DCp.srv.map((x) => x.net + "/24"), DCp.srv.map((x) => x.name))
        : job === "EN-J9" ? [plan.secret, plan.user, plan.userPw, S.user, S.pw, fs, CLp.provider, "region " + CLp.region, CLp.vpc, CLp.cidr, CLp.pub.name, CLp.pub.cidr, CLp.priv.name, CLp.priv.cidr, CLp.igw, CLp.rtPub, CLp.rtPriv, CLp.sgWeb, CLp.sgDb, CLp.campus, String(CLp.dbPort), CLp.web, CLp.imgWeb, CLp.db, CLp.imgDb, CLp.vgw, CLp.cgw, CLp.vpn, "policy " + CLp.policy, CLp.ts, CLp.prof, CLp.desc, FW.out && FW.out.edgeIp, "cloudctl vpn config"]
        : job === "EN-J8" ? [plan.secret, plan.user, plan.userPw, RAn.pub, RAn.poolEnd, RAn.pool, RAn.start, RAn.end, RAn.split, RAn.gp, RAn.tg, "as " + RAn.alias, RAn.techs[0].user, RAn.techs[0].pw, RAn.techs[1].user, RAn.techs[1].pw, RAn.customer, FW.ins && FW.ins.ip, FW.out && FW.out.edgeIp, FW.out && FW.out.ip]
        : job === "EN-J7" ? [plan.secret, plan.user, plan.userPw, VPn.C.name, VPn.C.ours, VPn.C.mask, VPn.C.peer, VPn.C.port, VPn.desc.wan, VPn.tun.net, VPn.tun.mask, VPn.tun.hq, VPn.tun.br, VPn.hqSrc, VPn.hqPub, "policy " + VPn.policy, "group " + VPn.group, VPn.key, VPn.ts, VPn.prof, "(1000)", BRn.link.br, FW.out && FW.out.edgeIp]
        : job === "EN-J6" ? [plan.secret, plan.user, plan.userPw, FW.host, FW.out.port, FW.out.ip, FW.out.mask, FW.out.edgePort, FW.out.edgeIp, FW.out.edgeDesc, FW.ins.port, "port " + FW.ins.corePort, FW.ins.ip, FW.dmz.port, FW.dmz.ip, FW.dmz.mask, FW.web.host, FW.web.ip, FW.web.pub, FW.poolEnd, FW.oldCore2, FW.campus + "/16", SHp.lan.net + "/24", FW.acl, "level 0", "level 100", "level 50"]
        : job === "EN-J5" ? [plan.secret, plan.console, BGn.A.name, BGn.B.name, BGn.A.ours, BGn.A.peer, BGn.B.ours, BGn.B.peer, BGn.A.mask, "our AS " + BGn.A.as, "our AS " + BGn.B.as, "yours " + BGn.as, BGn.block.net + "/29", BGn.block.first, BGn.block.last, BGn.pool, "weight " + BGn.weight, BGn.bDesc, BGn.A.port, BGn.B.port]
        : job === "EN-J4" ? [plan.secret, plan.console, SHp.name, SHp.host, SHp.secret, SHp.console, SHp.user, SHp.userPw, "autonomous system " + SHp.as, SHp.link.net + "/30", SHp.brDesc, SHp.shopDesc, SHp.brPort, SHp.shopPort, SHp.run + " m", "bandwidth 1000000 kb/s", "delay 10", "reliability 255", "MTU 1500", "external type 2"] : [plan.secret];
      check(need.every((x) => lim.indexOf(x) >= 0), tag + "the limits carry the campus's records the job needs" + (need.filter((x) => lim.indexOf(x) < 0).length ? " (missing " + need.filter((x) => lim.indexOf(x) < 0).join(", ") + ")" : ""));
      const first = await checkJob(p);
      check((await p.$$("#check .rq.bad")).length === (await BJ(p, () => window.__e4b.T.def.reqs.filter((q) => (window.__e4b.T.def.already || []).indexOf(q.id) < 0).length)), tag + "the first check finds the work to do");
      if (job === "EN-J1") check(/chrony\.conf on the file server: no allow line/.test(first) && /show running-config \| include ntp on the edge router: nothing/.test(first) && /rsyslog\.conf: the imudp lines start with #/.test(first) && /show logging on the edge router: no Logging to line/.test(first), tag + "the first check says what it saw, line by line: chrony's file with no allow line, the edge router with no NTP server, rsyslog's UDP lines commented out, the edge router with no log host");
      if (job === "EN-J3") check(/The work order's van list: the branch router, in its box/.test(first) && /show ip interface brief on the edge router: GigabitEthernet0\/9 unassigned/.test(first) && /show ip protocols on the branch router: nothing/.test(first) && /ping \S+ from the branch PC 1; tracert/.test(first), tag + "the first check says what it saw, line by line: the branch router in its box, the edge router's Gi0/9 unassigned, no OSPF at the branch, branch PC 1 getting no answer from the file server");
      if (job === "EN-J10") check(/The work order's van list: spine switch 1, in its box/.test(first) && /show ip protocols on spine switch 1: nothing/.test(first) && /show ip ospf interface brief on leaf switch 1: Gi0\/1 missing/.test(first) && new RegExp("ping -c 4 " + esc((DCp.srv[0] || {}).gw) + " on VM host 1").test(first), tag + "the first check says what it saw: spine switch 1 in its box, no OSPF, leaf 1's server network not advertised, VM host 1's gateway silent");
      if (job === "EN-J9") check(new RegExp("cloudctl vpc list on the file server: no " + esc(CLp.vpc)).test(first) && /cloudctl igw list on the file server/.test(first) && /show ip interface brief on the edge router\./.test(first) && /cloudctl instance list on the file server/.test(first), tag + "the first check says what it saw: no VPC, no internet gateway, no tunnel on the edge router, no servers");
      if (job === "EN-J8") check(new RegExp("show ip nat translations on the edge router: no static entry for " + esc(RAn.pub)).test(first) && /show running-config ip local pool on the firewall: nothing/.test(first) && /The field laptop's secure client, with the records' gateway, group and login: "The secure gateway didn't answer/.test(first) && /The field laptop's Secure client tab: Disconnected/.test(first), tag + "the first check says what it saw: the VPN's address not published, no pool, the secure client unanswered, the laptop disconnected");
      if (job === "EN-J7") check(/The Cable runs table: nothing from the branch's fibre ONT/.test(first) && new RegExp("show ip interface brief on the branch router: GigabitEthernet0/2 unassigned").test(first) && /show ip interface brief on the edge router: no Tunnel0/.test(first) && /show interfaces tunnel 0 on the branch router, with the leased line pulled/.test(first), tag + "the first check says what it saw: the fibre ONT not cabled, the branch router's Gi0/2 unassigned, no tunnel yet, nothing to fall back on with the line pulled");
      if (job === "EN-J6") check(/The work order's van list: the firewall, in its box/.test(first) && /show nameif on the firewall/.test(first) && new RegExp("show ip interface brief on the edge router: GigabitEthernet0/2 " + esc(FW.ins.ip)).test(first) && /show running-config router on the firewall: nothing/.test(first) && /show ip interface brief on the edge router: GigabitEthernet0\/3 up/.test(first) && new RegExp("show ip nat translations on the edge router: no static entry for " + esc(FW.web.ip)).test(first), tag + "the first check says what it saw: the firewall in its box, nothing named, the edge router on its old address, no OSPF on the firewall, core switch 2's link up, the website not mapped");
      if (job === "EN-J5") check(/The Cable runs table: nothing from provider B's fibre ONT/.test(first) && /show ip interface brief on the edge router: GigabitEthernet0\/0, method DHCP/.test(first) && /show ip bgp summary on the edge router: % BGP not active/.test(first) && new RegExp("show ip bgp on the edge router: no " + esc(BGn.block.net)).test(first), tag + "the first check says what it saw, line by line: the fibre ONT not cabled, Gi0/0 on DHCP, no BGP, the block not announced");
      if (job === "EN-J4") check(/show ip interface brief on the branch router: GigabitEthernet0\/1 administratively down/.test(first) && /show ip protocols on the branch router: no EIGRP/.test(first) && new RegExp("show ip route " + esc(fs) + " on the shop router: a static route via " + esc(SHp.lan.vpn)).test(first) && /show ip route on the shop router: Gateway of last resort is not set/.test(first), tag + "the first check says what it saw, line by line: the branch router's end of the run shut, no EIGRP at the branch, the shop router's static route to the old VPN box, no way out at the shop");
      if (job === "EN-J2") check(/show running-config \| include community on/.test(first) && /show snmp group on the edge router/.test(first) && /show snmp host on the edge router: nothing/.test(first) && /The runs table: eno3/.test(first) && /ip link show eno3 on the file server/.test(first), tag + "the first check says what it saw, line by line: a community still there, no group on the edge router, no notification host, nothing on eno3, eno3 down");
      const sol = await BJ(p, () => { const T = window.__e4b.T; return T.def.solve(T.v, T.sim); });
      let nano = 0, ntp = 0, polls = 0;
      const sdIp = await BJ(p, () => (window.__e4b.T.sim.addr("sd1") || {}).ip);
      for (const a of sol) {
        if (job === "EN-J1" && a.line === "^O" && !nano) {   /* nano open on chrony's file: its whole path, what it read */
          const st = await p.evaluate(() => ({ path: document.querySelector(".term .nano-path").textContent, status: document.querySelector(".term .nano-status").textContent }));
          check(st.path === SV.CHRONY_CONF && /^\[ Read \d+ lines \]$/.test(st.status), tag + "nano on chrony's file: its whole path, [ Read ... lines ] (" + st.path + ", " + st.status + ")");
        }
        await step(p, a);
        if (job === "EN-J3") {
          const last = async (w) => (await term(p)).split(w).pop();
          if (a.t === "sfp" && a.dev === "brt") check(new RegExp(esc(BRn.brPort) + ": 1000BASE-LX · 1310 nm · single-mode · up to 10 km").test(await p.$eval("#win", (n) => n.textContent)), tag + "the branch router's Physical tab: the module in " + BRn.brPort + ", its label");
          if (a.line === "show ip ospf neighbor") check(new RegExp(esc(BRn.link.br) + "\\s+1\\s+FULL/\\S+\\s+\\S+\\s+" + esc(BRn.link.br) + "\\s+GigabitEthernet0/9").test(await last("show ip ospf neighbor")), tag + "show ip ospf neighbor on the edge router: the branch router FULL across the line (" + BRn.link.br + ")");
          if (a.line === "sudo systemctl restart isc-dhcp-server") check(!/failed|Job for/.test(await last("restart isc-dhcp-server")), tag + "the DHCP server restarted on its file with the branch's subnet");
          if (a.dev === "bpc1" && a.line === "ipconfig /renew") check(new RegExp("IPv4 Address[ .]*: " + esc(BRn.lan.first) + "\\b").test(await last("ipconfig /renew")) && new RegExp("Default Gateway[ .]*: " + esc(BRn.lan.gw)).test(await last("ipconfig /renew")), tag + "ipconfig /renew on branch PC 1: the branch's first address from the file server (" + BRn.lan.first + "), the branch's gateway");
          continue;
        }
        if (job === "EN-J6") {   /* the firewall's console: each interface named with its level announced, the configuration written */
          const last = async (w) => (await term(p)).split(w).pop();
          if (a.line === "nameif outside") check(/INFO: Security level for "outside" set to 0 by default\./.test(await last("nameif outside")), tag + "nameif outside on the firewall's console: level 0 by default");
          if (a.line === "nameif inside") check(/INFO: Security level for "inside" set to 100 by default\./.test(await last("nameif inside")), tag + "nameif inside: level 100 by default");
          if (a.line === "write memory") check(/\[OK\]/.test(await last("write memory")), tag + "write memory on the firewall: [OK]");
          continue;
        }
        if (job === "EN-J5") {
          const last = async (w) => (await term(p)).split(w).pop();
          if (a.line === "show ip bgp summary") { const o = await last("show ip bgp summary"); check(new RegExp("^" + esc(BGn.A.peer) + "\\s+4\\s+" + BGn.A.as + "\\s.*\\s1$", "m").test(o) && new RegExp("^" + esc(BGn.B.peer) + "\\s+4\\s+" + BGn.B.as + "\\s.*\\s1$", "m").test(o), tag + "show ip bgp summary on the edge router's console: both providers Established, a prefix from each"); }
          continue;
        }
        if (job === "EN-J4") {
          const last = async (w) => (await term(p)).split(w).pop();
          if (a.line === "show ip route") { const o = await last("show ip route"); check(new RegExp("^D\\*EX\\s+0\\.0\\.0\\.0/0 \\[170/\\d+\\] via " + esc(SHp.link.br)).test(o.split("\n").find((l) => /^D\*EX/.test(l)) || "") && new RegExp("^D EX\\s+" + esc(plan.vlans.servers.net) + "/24 \\[170/").test(o.split("\n").find((l) => l.indexOf(plan.vlans.servers.net + "/24") > 0) || ""), tag + "show ip route on the shop router, on its console: the way out and the file server's network, both EIGRP externals, the old static gone"); }
          continue;
        }
        if (job === "EN-J2") {
          const last = async (w) => (await term(p)).split(w).pop();
          if (/^snmpget /.test(a.line || "") && !polls++) check(/SNMPv2-MIB::sysName\.0 = STRING: \S+/.test(await last(a.line)), tag + "snmpget at authPriv from the file server's console: the edge router's name");
          if (/^sudo tcpdump .* -w /.test(a.line || "")) { const o = await last("-w " + MN.file); check(/tcpdump: listening on eno3, link-type EN10MB \(Ethernet\), snapshot length 262144 bytes/.test(o) && /^40 packets captured$/m.test(o), tag + "tcpdump -w on eno3: listening, 40 packets captured to the file"); }
          if (/^tcpdump -n -r /.test(a.line || "")) { const o = await last("-r " + MN.file); check(new RegExp("IP " + esc(sdIp) + "\\.\\d+ > ").test(o) && new RegExp(" > " + esc(sdIp) + "\\.\\d+: ").test(o), tag + "tcpdump -r on the capture: the service desk PC's traffic, sent and received (" + sdIp + ")"); }
          if (a.line === "grep snmptrapd /var/log/syslog") { const o = await last("grep snmptrapd"); check(new Set((o.match(/\[UDP: \[(10\.[\d.]+)\]:/g) || [])).size === GEAR.length, tag + "grep snmptrapd /var/log/syslog: an inform from each of the " + GEAR.length + " devices"); }
          continue;
        }
        if (job !== "EN-J1") continue;
        if (a.line === "^O" && !nano++) check(/^\[ Wrote \d+ lines \]$/.test(await p.$eval(".term .nano-status", (n) => n.textContent)), tag + "nano wrote chrony's file out: [ Wrote ... lines ]");
        if (a.line === "chronyc sources") check(/^\^\* \S+/m.test((await term(p)).split("chronyc sources").pop()), tag + "chronyc sources on the file server's console: locked to an internet time server (^*)");
        if (a.line === "sudo ss -ulpn") { const o = (await term(p)).split("sudo ss -ulpn").pop(); check(/0\.0\.0\.0:514 .*"rsyslogd"/.test(o) && /0\.0\.0\.0:123 .*"chronyd"/.test(o), tag + "sudo ss -ulpn on the file server: rsyslogd on UDP 514 and chronyd on 123, open to the network"); }
        if (a.line === "show ntp status" && !ntp++) check(new RegExp("Clock is synchronized, stratum 3, reference is " + esc(fs) + "\\b").test((await term(p)).split("show ntp status").pop()), tag + "show ntp status on the edge router, over SSH: synchronized to the file server, stratum 3");
      }
      const tconsole = (await p.$(".term pre")) ? await term(p) : "";   /* the last step's terminal: none when it ended on a form (the field laptop's Secure client, EN-J8) */
      check(!refused.test(tconsole), tag + "no line was refused on the file server's console" + (refused.test(tconsole) ? " (" + tconsole.match(refused)[0] + ")" : ""));
      if (job === "EN-J6") check(!/^ERROR:/m.test(tconsole), tag + "no line refused on the console with ERROR:" + (/^ERROR:.*$/m.test(tconsole) ? " (" + tconsole.match(/^ERROR:.*$/m)[0] + ")" : ""));
      if (job === "EN-J1") check((new Set((tconsole.split("tail -n 20").pop().match(/^Nov \d+ [\d:]+ (10\.[\d.]+) \d+: .*%SYS-5-CONFIG_I/gm) || []).map((l) => l.split(" ")[3]))).size >= 5, tag + "tail on the file server: configuration lines arriving from the gear's addresses");
      await dev(p, "sd1"); await tab(p, "Command Prompt"); const tdesk = await term(p);
      check(!refused.test(tdesk), tag + "no line was refused at the service desk PC" + (refused.test(tdesk) ? " (" + tdesk.match(refused)[0] + ")" : ""));
      const t = await checkJob(p), n = await BJ(p, () => window.__e4b.T.def.reqs.length);
      check(new RegExp(n + " of " + n + " met").test(t) && /Job .* done/.test(t), tag + "every line met through the page (" + (t.match(/\d+ of \d+ met/) || ["?"])[0] + ")");
      if (job === "EN-J3") {   /* from the branch: the internet, and the way to the file server hop by hop; from HQ: the edge router's route to the branch and its translations; the module in 3D */
        const L = (d, l) => step(p, { t: "cmd", dev: d, line: l });
        for (const l of ["ping 8.8.8.8", "tracert -d " + fs, "ipconfig /all"]) await L("bpc1", l);
        const o = await term(p), pg = o.slice(o.lastIndexOf("ping 8.8.8.8"), o.lastIndexOf("tracert -d")), tr = o.slice(o.lastIndexOf("tracert -d"), o.lastIndexOf("ipconfig /all")), ia = o.slice(o.lastIndexOf("ipconfig /all"));
        check(/Reply from 8\.8\.8\.8: bytes=32/.test(pg), tag + "ping 8.8.8.8 from branch PC 1: replies, through the line and the edge router's translation");
        check(new RegExp("^\\s+1\\s.*\\s" + esc(BRn.lan.gw) + "\\s*$", "m").test(tr) && new RegExp("^\\s+2\\s.*\\s" + esc(BRn.link.hq) + "\\s*$", "m").test(tr) && new RegExp("\\s" + esc(fs) + "\\s*$", "m").test(tr), tag + "tracert -d to the file server from branch PC 1: the branch router, then the edge router's end of the line, then on to the file server");
        check(new RegExp("DHCP Server[ .]*: " + esc(fs)).test(ia), tag + "ipconfig /all on branch PC 1: its DHCP server is the file server (" + fs + ")");
        for (const l of ["ssh " + plan.user + "@" + gearAddr(plan, "edge"), plan.userPw, "enable", plan.secret, "show ip route " + BRn.lan.net, "show ip nat translations", "exit"]) await L("sd1", l);
        const e = await term(p), rt = e.slice(e.lastIndexOf("show ip route " + BRn.lan.net), e.lastIndexOf("show ip nat translations")), nt = e.slice(e.lastIndexOf("show ip nat translations"));
        check(new RegExp("Known via \"ospf 1\"[\\s\\S]*" + esc(BRn.link.br) + "[\\s\\S]*GigabitEthernet0/9").test(rt) || new RegExp("O\\s+" + esc(BRn.lan.net) + "/24 \\[110/\\d+\\] via " + esc(BRn.link.br)).test(rt), tag + "show ip route on the edge router: the branch's network learned by OSPF, via the branch router across the line");
        check(new RegExp("\\s" + esc(BRn.lan.first) + ":\\d+\\s").test(nt), tag + "show ip nat translations on the edge router: branch PC 1's address translated (" + BRn.lan.first + ")");
        await dev(p, "brt"); await tab(p, "Physical"); await p.waitForTimeout(150);
        const ph = await p.$eval("#win", (n) => n.textContent);
        check(/GE 0\/9: a module, its label 1000BASE-LX · 1310 nm · single-mode · up to 10 km, its bail latch blue/.test(ph), tag + "the branch router's Physical tab says what's on it: the LX module in GE 0/9, its blue latch");
        /* both drawings (6 December 2026: a plant drawing the leased line straight across the diagram, and one leaving a band's boxes off the
           floor plan, went unseen): the branch a block of its own with the line a stub at each end saying where it goes; every room's name in its box */
        await p.click("#vLog"); await p.waitForTimeout(80);
        const tags3 = await p.evaluate(() => [...document.querySelectorAll("#net text.pl")].map((t) => t.textContent));
        check(tags3.indexOf("To the edge router") >= 0 && tags3.indexOf("To the branch router") >= 0 && (await p.$$("#net rect.zone")).length >= 2, tag + "the logical diagram: the branch a block of its own, the leased line a stub at each end saying where it goes (" + tags3.filter((t) => /^To /.test(t)).join(", ") + ")");
        await p.click("#vPhy"); await p.waitForTimeout(80);
        const outside3 = await roomNamesOutside(p);
        check(outside3.length === 0 && (await p.evaluate(() => [...document.querySelectorAll("#plan text.rl")].some((t) => /BRANCH, ACROSS TOWN/.test(t.textContent)))), tag + "the floor plan: the branch's band, every room's name inside its room's box (" + outside3.join(", ") + ")");
      }
      if (job === "EN-J8") {   /* the Secure client tab connected; the laptop's adapters and both ways out; the firewall's session and the client's host route; the
         laptop on the logical diagram and not on the floor plan */
        const L = (d, l) => step(p, { t: "cmd", dev: d, line: l });
        await dev(p, "rlap"); await tab(p, "Secure client"); const vt = await p.$eval("#win", (n) => n.textContent);
        check(/Connected/.test(vt) && vt.indexOf(RAn.start) >= 0 && vt.indexOf(RAn.techs[0].user) >= 0, tag + "the field laptop's Secure client tab: Connected, as the first technician, on the pool's first address");
        await L("rlap", "ipconfig"); check(/Ethernet adapter Secure Client:/.test((await term(p)).split("ipconfig").pop()), tag + "ipconfig on the field laptop: the Secure Client adapter");
        await L("rlap", "tracert -d " + fs); check(new RegExp("^\\s+1\\s.*\\s" + esc(FW.out.ip) + "$", "m").test((await term(p)).split("tracert -d " + fs).pop()), tag + "tracert to the file server from the field laptop: through the tunnel, the firewall first");
        await L("rlap", "tracert -d 8.8.8.8"); check(/^\s+1\s.*\s192\.168\.20\.1$/m.test((await term(p)).split("tracert -d 8.8.8.8").pop()), tag + "tracert to the internet from the field laptop: straight out, the customer's router first");
        for (const l of ["ssh " + plan.user + "@" + FW.ins.ip, plan.userPw, "enable", plan.secret, "show vpn-sessiondb ssl-client", "show route", "exit"]) await L("sd1", l);
        const e = await term(p), ses = e.slice(e.lastIndexOf("show vpn-sessiondb ssl-client"), e.lastIndexOf("show route")), rt = e.slice(e.lastIndexOf("show route"));
        check(ses.indexOf("Username     : " + RAn.techs[0].user) >= 0 && ses.indexOf("Assigned IP  : " + RAn.start) >= 0, tag + "show vpn-sessiondb ssl-client on the firewall, over SSH from the service desk: the technician's session");
        check(new RegExp("^V\\s+" + esc(RAn.start) + " 255\\.255\\.255\\.255 connected by VPN \\(advertised\\), outside$", "m").test(rt), tag + "show route on the firewall: the client's host route, V");
        await p.click("#vLog"); await p.waitForTimeout(60); const ln = await p.$$eval("#net [data-d]", (ns) => ns.map((n) => n.dataset.d));
        await p.click("#vPhy"); await p.waitForTimeout(40); const pn = await p.$$eval("#plan [data-d]", (ns) => ns.map((n) => n.dataset.d));
        check(ln.indexOf("rlap") >= 0 && pn.indexOf("rlap") < 0, tag + "the field laptop on the logical diagram, not on the floor plan (it's off-site)");
      }
      if (job === "EN-J10") {   /* leaf switch 2 over SSH from the service desk: both spines FULL, two equal paths to each other leaf's servers; spine switch 1: its three
         leaves; tracert from the service desk in through the border leaf; VM host 3's console: VM host 1 and the file server; the hall on both drawings,
         the riser's run a labelled stub at each end; the switches' and the hosts' Physical tabs */
        const L = (d, l) => step(p, { t: "cmd", dev: d, line: l });
        const l2 = DCp.links.find((l) => l.a === "spine1" && l.b === "leaf2"), s2l2 = DCp.links.find((l) => l.a === "spine2" && l.b === "leaf2");
        for (const l of ["ssh " + plan.user + "@" + l2.ib, plan.userPw, "enable", plan.secret, "show ip ospf neighbor", "show ip route", "exit"]) await L("sd1", l);
        const e = await term(p), nb = e.slice(e.lastIndexOf("show ip ospf neighbor"), e.lastIndexOf("show ip route")), rt = e.slice(e.lastIndexOf("show ip route"));
        check((nb.match(/FULL/g) || []).length === 2, tag + "show ip ospf neighbor on leaf switch 2, over SSH from the service desk: both spines FULL");
        check([DCp.srv[0], DCp.srv[2]].every((S0) => new RegExp("^O\\s+" + esc(S0.net) + "/24 \\[110/(\\d+)\\] via " + esc(l2.ia) + ", GigabitEthernet0/23\\n\\s+\\[110/\\1\\] via " + esc(s2l2.ia) + ", GigabitEthernet0/24$", "m").test(rt)), tag + "show ip route on leaf switch 2: leaf 1's and leaf 3's networks each by both spines, at the same cost");
        for (const l of ["ssh " + plan.user + "@" + l2.ia, plan.userPw, "enable", plan.secret, "show ip ospf neighbor", "exit"]) await L("sd1", l);
        check(((await term(p)).split("show ip ospf neighbor").pop().match(/FULL/g) || []).length === 3, tag + "show ip ospf neighbor on spine switch 1: its three leaves FULL");
        await L("sd1", "tracert -d " + DCp.srv[1].ip); const tr = (await term(p)).split("tracert -d " + DCp.srv[1].ip).pop();
        check(new RegExp("\\s" + esc(DCp.border.ib) + "\\s*$", "m").test(tr) && new RegExp("\\s" + esc(DCp.srv[1].ip) + "\\s*$", "m").test(tr), tag + "tracert from the service desk to VM host 2: in through the border leaf (" + DCp.border.ib + "), out at the host");
        await dev(p, "hv3"); await tab(p, "Console");
        for (const l of ["", S.user, S.pw, "ping -c 2 " + DCp.srv[0].ip, "ping -c 2 " + fs]) await type(p, l);
        const hc = await term(p), h1 = hc.slice(hc.lastIndexOf("ping -c 2 " + DCp.srv[0].ip), hc.lastIndexOf("ping -c 2 " + fs)), h2 = hc.slice(hc.lastIndexOf("ping -c 2 " + fs));
        check(/2 received/.test(h1) && /2 received/.test(h2), tag + "ping from VM host 3's console: VM host 1 and the file server answer");
        const HALL = ["spine1", "spine2", "leaf1", "leaf2", "leaf3", "hv1", "hv2", "hv3"];
        await p.click("#vLog"); await p.waitForTimeout(60); const ln = await p.$$eval("#net [data-d]", (ns) => ns.map((n) => n.dataset.d)), nt = await p.$eval("#net", (n) => n.textContent);
        check(HALL.every((id) => ln.indexOf(id) >= 0) && /THE DATA HALL, IN HQ'S BASEMENT/.test(nt) && /To core switch 1/.test(nt) && /To leaf switch 1/.test(nt), tag + "the logical diagram: the hall's block, its eight devices, the border link a labelled stub at each end");
        await p.click("#vPhy"); await p.waitForTimeout(40); const pn = await p.$$eval("#plan [data-d]", (ns) => ns.map((n) => n.dataset.d)), pt = await p.$eval("#plan", (n) => n.textContent);
        check(HALL.every((id) => pn.indexOf(id) >= 0) && /DATA HALL \(BASEMENT\)/.test(pt) && /UP THE RISER TO CORE SWITCH 1/.test(pt) && /TO THE DATA HALL/.test(pt), tag + "the floor plan: the hall's band, its eight devices, the riser's run labelled at each end");
        await dev(p, "spine1"); await tab(p, "Physical"); await p.waitForTimeout(150);
        check(/Printed on the front: LAYER 3 MANAGED SWITCH, MODEL: MSW-3900X/.test(await p.$eval("#win", (n) => n.textContent)), tag + "spine switch 1's Physical tab: the MSW-3900X's own model, its print in words");
        await dev(p, "hv1"); await tab(p, "Physical"); await p.waitForTimeout(80);
        check(/On its front display: rit-hv1/.test(await p.$eval("#win", (n) => n.textContent)), tag + "VM host 1's Physical tab: the rack server's model, its name on its display, in words");
      }
      if (job === "EN-J9") {   /* the service desk's sessions refused nothing; the provider's own settings on the page; the site and both servers from the service desk;
         the edge router's two tunnels; the field laptop shut out of SSH; the cloud's Account tab; the cloud on the logical diagram, not the floor plan */
        const L = (d, l) => step(p, { t: "cmd", dev: d, line: l });
        await dev(p, "sd1"); await tab(p, "Command Prompt"); const t0 = await term(p);
        check(!/% Invalid|% Incomplete|% Ambiguous|An error occurred|command not found|Could not connect/.test(t0), tag + "no line refused in the service desk's SSH sessions" + (/(% Invalid|% Incomplete|% Ambiguous|An error occurred|command not found|Could not connect).*$/m.test(t0) ? " (" + t0.match(/(% Invalid|% Incomplete|% Ambiguous|An error occurred|command not found|Could not connect).*$/m)[0] + ")" : ""));
        check(new RegExp("pre-shared key\\s+" + esc(CLp.keys[0]) + "$", "m").test(t0) && new RegExp("the provider\\s+" + esc(CLp.endpoint) + "$", "m").test(t0) && /transform\s+esp-gcm 256/.test(t0), tag + "cloudctl vpn config on the page: the key, the provider's outside address and the transform the edge router was given");
        const CI = await BJ(p, () => Object.values(window.__e4b.T.sim.net.cloud.insts).filter((i) => i.state === "running").map((i) => ({ name: i.name, ip: i.ip, pub: i.pub })));
        const W9 = CI.find((i) => i.name === CLp.web) || {}, D9 = CI.find((i) => i.name === CLp.db) || {};
        await L("sd1", "curl -kI https://" + W9.pub); check(/HTTP\/1\.1 200 OK/.test((await term(p)).split("curl -kI https://" + W9.pub).pop()), tag + "curl from the service desk: the site answers at the web front's public address");
        await L("sd1", "ssh ubuntu@" + D9.ip); check(new RegExp("ubuntu@" + esc(D9.ip) + ": Permission denied \\(publickey\\)\\.").test((await term(p)).split("ssh ubuntu@" + D9.ip).pop()), tag + "ssh from the service desk to the database's private address: reached through the tunnel, refused without its key");
        for (const l of ["ssh " + plan.user + "@" + FW.out.edgeIp, plan.userPw, "enable", plan.secret, "show crypto isakmp sa", "show interfaces tunnel 1", "exit"]) await L("sd1", l);
        const e = await term(p), ik = e.slice(e.lastIndexOf("show crypto isakmp sa"), e.lastIndexOf("show interfaces tunnel 1")), tn = e.slice(e.lastIndexOf("show interfaces tunnel 1"));
        check(new RegExp(esc(CLp.endpoint) + "\\s+" + esc(CLp.cgwIp) + "\\s+QM_IDLE").test(ik) && new RegExp(esc(VPn.C.ours) + "\\s+" + esc(CLp.cgwIp) + "\\s+QM_IDLE").test(ik), tag + "show crypto isakmp sa on the edge router: the cloud's tunnel and the branch's, both QM_IDLE");
        check(/Tunnel1 is up, line protocol is up/.test(tn) && new RegExp("Tunnel protection via IPSec \\(profile \"" + CLp.prof + "\"\\)").test(tn), tag + "show interfaces tunnel 1 on the edge router: up, protected by the cloud's profile");
        await L("rlap", "ssh ubuntu@" + W9.pub); check(/Connection timed out/.test((await term(p)).split("ssh ubuntu@" + W9.pub).pop()), tag + "ssh from the field laptop, out on the internet, to the web front: it times out");
        await dev(p, "cloud"); await tab(p, "Account"); const ac = await p.$eval("#win", (n) => n.textContent);
        check(ac.indexOf(CLp.vpc + " " + CLp.cidr) >= 0 && ac.indexOf(CLp.web) >= 0 && new RegExp(CLp.vpn + ": tunnel UP").test(ac), tag + "the cloud's Account tab: the VPC, the servers, the VPN connection's tunnel UP");
        await p.click("#vLog"); await p.waitForTimeout(60); const ln = await p.$$eval("#net [data-d]", (ns) => ns.map((n) => n.dataset.d));
        await p.click("#vPhy"); await p.waitForTimeout(40); const pn = await p.$$eval("#plan [data-d]", (ns) => ns.map((n) => n.dataset.d));
        check(ln.indexOf("cloud") >= 0 && pn.indexOf("cloud") < 0, tag + "the cloud on the logical diagram, not on the floor plan (it's the provider's)");
      }
      if (job === "EN-J7") {   /* the service desk's two SSH sessions refused nothing; then the edge router over SSH: phase 1 up, the IPsec SAs, the tunnel up with
         its protection, OSPF full across it, the branch by the leased line; branch PC 1's tracert by the line; the fibre ONT's Lights tab; both drawings carry it */
        const L = (d, l) => step(p, { t: "cmd", dev: d, line: l });
        await dev(p, "sd1"); await tab(p, "Command Prompt"); const t0 = await term(p);
        check(!/% Invalid|% Incomplete|% Ambiguous|ERROR:|% IPSec profile/.test(t0), tag + "no line refused in the service desk's SSH sessions" + (/(% Invalid|% Incomplete|% Ambiguous|ERROR:|% IPSec profile).*$/m.test(t0) ? " (" + t0.match(/(% Invalid|% Incomplete|% Ambiguous|ERROR:|% IPSec profile).*$/m)[0] + ")" : ""));
        for (const l of ["ssh " + plan.user + "@" + FW.out.edgeIp, plan.userPw, "enable", plan.secret, "show crypto isakmp sa", "show crypto ipsec sa", "show interfaces tunnel 0", "show ip ospf neighbor", "show ip route", "exit"]) await L("sd1", l);
        const e = await term(p), cut = (a2, b2) => e.slice(e.lastIndexOf(a2), b2 ? e.lastIndexOf(b2) : undefined);
        const ik = cut("show crypto isakmp sa", "show crypto ipsec sa"), ip = cut("show crypto ipsec sa", "show interfaces tunnel 0"), tn = cut("show interfaces tunnel 0", "show ip ospf neighbor"), nb = cut("show ip ospf neighbor", "show ip route"), rt = cut("show ip route");
        check(new RegExp(esc(VPn.C.ours) + "\\s+" + esc(VPn.hqPub) + "\\s+QM_IDLE\\s+\\d+ ACTIVE").test(ik), tag + "show crypto isakmp sa on the edge router, over SSH from the service desk: QM_IDLE to the branch's address");
        const sasIn = ip.slice(ip.indexOf("inbound esp sas:"), ip.indexOf("inbound ah sas:")), sasOut = ip.slice(ip.indexOf("outbound esp sas:"));   /* both directions' SAs, each with its transform (a plant took the inbound one's away and the outbound one still matched) */
        check(ip.indexOf("inbound esp sas:") >= 0 && ip.indexOf("outbound esp sas:") >= 0 && /transform: esp-256-aes esp-sha256-hmac ,/.test(sasIn) && /transform: esp-256-aes esp-sha256-hmac ,/.test(sasOut) && /#pkts encaps: 0,/.test(ip), tag + "show crypto ipsec sa on the edge router: an inbound and an outbound ESP SA, each with AES 256 and SHA-256, nothing through it while the line is up");
        check(/Tunnel0 is up, line protocol is up/.test(tn) && /Tunnel protocol\/transport IPSEC\/IP/.test(tn) && new RegExp("Tunnel protection via IPSec \\(profile \"" + VPn.prof + "\"\\)").test(tn), tag + "show interfaces tunnel 0 on the edge router: up, IPsec, protected by the records' profile");
        check(new RegExp(esc(VPn.tun.br) + "\\s+Tunnel0").test(nb), tag + "show ip ospf neighbor on the edge router: the branch router across the tunnel");
        check(new RegExp("^O\\s+" + esc(BRn.lan.net) + "/24 \\[110/\\d+\\] via " + esc(BRn.link.br) + ", GigabitEthernet0/9$", "m").test(rt), tag + "show ip route on the edge router: the branch by the leased line, not the tunnel");
        await L("bpc1", "tracert -d " + fs); check(new RegExp("\\s" + esc(BRn.link.hq) + "\\s").test((await term(p)).split("tracert -d " + fs).pop()), tag + "tracert from branch PC 1 to the file server: by the leased line (HQ's end of it is the second hop)");
        await dev(p, "bont"); await tab(p, "Lights"); const lt = await p.$eval("#win", (n) => n.textContent);
        check(/PON/.test(lt) && /ETHERNET/.test(lt), tag + "the branch's fibre ONT has a Lights tab: PON and ETHERNET");
        await p.click("#vLog"); await p.waitForTimeout(60);
        check((await p.$$eval("#net [data-d]", (ns) => ns.map((n) => n.dataset.d))).indexOf("bont") >= 0, tag + "the logical diagram: the branch's fibre ONT on it");
        await p.click("#vPhy"); await p.waitForTimeout(40);
        check((await p.$$eval("#plan [data-d]", (ns) => ns.map((n) => n.dataset.d))).indexOf("bont") >= 0, tag + "the floor plan: the branch's fibre ONT in the branch office");
        const ro = await runOnRuns(p, "bont brt"); check(ro.found && ro.len <= 16, tag + "the floor plan: the branch router's run to its fibre ONT keeps clear of every other run (drawn as an ordinary run it rides on the leased line out of the router)" + (ro.len > 16 ? " (on " + ro.other + " for " + Math.round(ro.len) + " units)" : "") + (ro.found ? "" : " (no such run)"));
      }
      if (job === "EN-J6") {   /* from the service desk: a ping out, then the firewall over SSH (names and levels, routes, the list, packet-tracer, what it tracks), curl to the
         website; from the web server's own console: the file server out of reach; the firewall's Physical tab; both drawings carry the firewall and the web server */
        const L = (d, l) => step(p, { t: "cmd", dev: d, line: l });
        await L("sd1", "ping 8.8.8.8"); check(/Reply from 8\.8\.8\.8: bytes=32/.test((await term(p)).split("ping 8.8.8.8").pop()), tag + "ping 8.8.8.8 from the service desk: replies, through the firewall");
        for (const l of ["ssh " + plan.user + "@" + FW.ins.ip, plan.userPw, "enable", plan.secret, "show nameif", "show route", "packet-tracer input outside tcp 203.0.113.50 51000 " + FW.web.ip + " 443", "packet-tracer input outside tcp 203.0.113.50 51000 " + fs + " 22", "show conn", "exit"]) await L("sd1", l);
        const e = await term(p), cut = (a2, b2) => e.slice(e.lastIndexOf(a2), b2 ? e.lastIndexOf(b2) : undefined);
        const nm = cut("show nameif", "show route"), rt = cut("show route", "packet-tracer input outside tcp 203.0.113.50 51000 " + FW.web.ip), p1 = cut("packet-tracer input outside tcp 203.0.113.50 51000 " + FW.web.ip, "packet-tracer input outside tcp 203.0.113.50 51000 " + fs), p2 = cut("packet-tracer input outside tcp 203.0.113.50 51000 " + fs, "show conn"), cn = cut("show conn");
        check(/outside\s+0\s*$/m.test(nm) && /inside\s+100\s*$/m.test(nm) && /dmz\s+50\s*$/m.test(nm), tag + "show nameif on the firewall, over SSH from the service desk: outside 0, inside 100, dmz 50");
        check(new RegExp("^O\\*E2\\s+0\\.0\\.0\\.0 0\\.0\\.0\\.0 \\[110/1\\] via " + esc(FW.out.edgeIp) + ", .*, outside$", "m").test(rt), tag + "show route on the firewall: the way out by OSPF from the edge router, on the outside");
        check(/Action: allow/.test(p1) && /Action: drop/.test(p2) && /acl-drop/.test(p2), tag + "packet-tracer on the firewall: HTTPS from the internet to the web server allowed, SSH to the file server dropped by the list");
        check(/^ICMP outside 8\.8\.8\.8 inside /m.test(cn), tag + "show conn on the firewall: the service desk's ping it tracked");
        await L("sd1", "curl -kI https://" + FW.web.ip); check(/^HTTP\/1\.1 200 OK$/m.test((await term(p)).split("curl -kI https://" + FW.web.ip).pop()), tag + "curl -kI https://" + FW.web.ip + " from the service desk: 200 OK from the web server");
        await dev(p, "web"); await tab(p, "Console");
        for (const l of ["", S.user, S.pw, "ping -c 2 " + fs]) await type(p, l);
        check(/2 packets transmitted, 0 received, 100% packet loss/.test((await term(p)).split("ping -c 2 " + fs).pop()), tag + "ping from the web server's console to the file server: nothing comes back (the screened subnet can't call the inside)");
        await dev(p, "fw"); await tab(p, "Physical"); { const fwt = await p.$eval("#win", (n) => n.textContent); check(/Printed on the front: FW-2110, SECURITY APPLIANCE/.test(fwt) && /Port GE 0\/0, Gi0\/0: cable plugged in/.test(fwt) && !/still to be built/.test(fwt), tag + "the firewall's Physical tab: its own model, its print and its cables in words"); }
        await p.click("#vLog"); await p.waitForTimeout(60);
        check((await p.$$eval("#net [data-d]", (ns) => ns.map((n) => n.dataset.d))).filter((d) => d === "fw" || d === "web").length === 2, tag + "the logical diagram: the firewall and the web server on it");
        await p.click("#vPhy"); await p.waitForTimeout(40);
        check((await p.$$eval("#plan [data-d]", (ns) => ns.map((n) => n.dataset.d))).filter((d) => d === "fw" || d === "web").length >= 2, tag + "the floor plan: the firewall and the web server in the data room");
      }
      if (job === "EN-J5") {   /* the way out by provider A, translated to the block; the fibre ONT's lights; provider A's line pulled through the runs table: out through provider B; laid back */
        const L = (d, l) => step(p, { t: "cmd", dev: d, line: l }), K = BGn.block;
        for (const l of ["ssh " + plan.user + "@" + gearAddr(plan, "edge"), plan.userPw, "enable", plan.secret, "show ip bgp", "show ip route", "exit"]) await L("sd1", l);
        const e = await term(p), tb = e.slice(e.lastIndexOf("show ip bgp"), e.lastIndexOf("show ip route")), rt = e.slice(e.lastIndexOf("show ip route"));
        check(new RegExp("^ \\*>  0\\.0\\.0\\.0\\s+" + esc(BGn.A.peer) + "\\s+0\\s+200 " + BGn.A.as + " i$", "m").test(tb) && new RegExp("^ \\*>  " + esc(K.net) + "/29$", "m").test(tb), tag + "show ip bgp on the edge router: provider A's default the best path at weight 200; the block Rafiki's own");
        check(new RegExp("^B\\*\\s+0\\.0\\.0\\.0/0 \\[20/0\\] via " + esc(BGn.A.peer)).test(rt.split("\n").find((x) => /^B\*/.test(x)) || "") && new RegExp("^S\\s+" + esc(K.net) + "/29 is directly connected, Null0", "m").test(rt), tag + "show ip route on the edge router: the default by BGP at distance 20, the block to Null0");
        await dev(p, "ont2"); await tab(p, "Lights"); const lt = await p.$eval("#win", (n) => n.textContent);
        const lr = await p.$$eval("#win ul.leds li", (ls) => Object.fromEntries(ls.map((li) => { const n = li.querySelector("b"), t = n && n.nextElementSibling; return [n ? n.textContent : "", t && t.firstChild ? t.firstChild.textContent : ""]; })));   /* each light's own row: a pattern over the whole tab took a later light's "on (steady)" for the provider's */
        check(lr.PON === "on (steady)" && lr.ALARM === "off" && lr.ETHERNET === "on (steady)" && /PON/.test(lt), tag + "the fibre ONT's Lights tab: the provider's light steady, the alarm off, the Ethernet to the router lit " + JSON.stringify(lr));
        const mi = await p.evaluate(() => window.__e4b.T.sim.net.cables.findIndex((c) => [c.a.dev, c.b.dev].includes("modem") && [c.a.dev, c.b.dev].includes("edge")));
        check(mi >= 0, tag + "the modem's run to the edge router is in the runs table"); await p.click("#runs tbody tr:nth-child(" + (mi + 1) + ") button"); await p.waitForTimeout(60);
        await L("sd1", "tracert -d 8.8.8.8"); const tr = (await term(p)).split("tracert -d 8.8.8.8").pop();
        check(new RegExp("^\\s+\\d+\\s.*\\s" + esc(BGn.B.peer) + "\\s*$", "m").test(tr) && /\s8\.8\.8\.8\s*$/m.test(tr), tag + "provider A's line pulled: tracert -d 8.8.8.8 from the service desk goes out through provider B");
        await lay(p, "modem", "ETH", "edge", BGn.A.port); await L("sd1", "tracert -d 8.8.8.8"); const tr2 = (await term(p)).split("tracert -d 8.8.8.8").pop();
        check(new RegExp("^\\s+\\d+\\s.*\\s" + esc(BGn.A.peer) + "\\s*$", "m").test(tr2), tag + "provider A's line laid back: the traffic is back on provider A");
        await p.click("#vLog"); await p.waitForTimeout(60);
        check((await p.$$eval("#net [data-d]", (ns) => ns.map((n) => n.dataset.d))).indexOf("ont2") >= 0, tag + "the logical diagram: the fibre ONT on it");
      }
      if (job === "EN-J4") {   /* from the shop: the internet and the file server hop by hop; from HQ: the shop's network as OSPF external type 2, the translation; the branch router's two protocols */
        const L = (d, l) => step(p, { t: "cmd", dev: d, line: l });
        for (const l of ["ping 8.8.8.8", "tracert -d " + fs, "ipconfig"]) await L("spc1", l);
        const o = await term(p), pg = o.slice(o.lastIndexOf("ping 8.8.8.8"), o.lastIndexOf("tracert -d")), tr = o.slice(o.lastIndexOf("tracert -d"), o.lastIndexOf("ipconfig")), ip = (o.slice(o.lastIndexOf("ipconfig")).match(/IPv4 Address[ .]*: ([\d.]+)/) || [])[1];
        check(/Reply from 8\.8\.8\.8: bytes=32/.test(pg), tag + "ping 8.8.8.8 from the shop's counter PC: replies, through the branch and the edge router's translation");
        check(new RegExp("^\\s+1\\s.*\\s" + esc(SHp.lan.gw) + "\\s*$", "m").test(tr) && new RegExp("^\\s+2\\s.*\\s" + esc(SHp.link.br) + "\\s*$", "m").test(tr) && new RegExp("^\\s+3\\s.*\\s" + esc(BRn.link.hq) + "\\s*$", "m").test(tr) && new RegExp("\\s" + esc(fs) + "\\s*$", "m").test(tr), tag + "tracert -d to the file server from the shop's counter PC: the shop router, the branch router, the edge router, on to the file server");
        for (const l of ["ssh " + plan.user + "@" + gearAddr(plan, "edge"), plan.userPw, "enable", plan.secret, "show ip route " + SHp.lan.net, "show ip nat translations", "exit"]) await L("sd1", l);
        const e = await term(p), rt = e.slice(e.lastIndexOf("show ip route " + SHp.lan.net), e.lastIndexOf("show ip nat translations")), nt = e.slice(e.lastIndexOf("show ip nat translations"));
        check(new RegExp("O E2\\s+" + esc(SHp.lan.net) + "/24 \\[110/20\\] via " + esc(BRn.link.br)).test(rt), tag + "show ip route on the edge router: the shop's network, OSPF external type 2 at metric 20, via the branch router");
        check(!!ip && new RegExp("\\s" + esc(ip) + ":\\d+\\s").test(nt), tag + "show ip nat translations on the edge router: the shop's counter PC translated (" + ip + ")");
        for (const l of ["ssh " + plan.user + "@" + BRn.lan.gw, plan.userPw, "enable", plan.secret, "show ip protocols", "show ip eigrp neighbors", "exit"]) await L("sd1", l);
        const b = await term(p), pr = b.slice(b.lastIndexOf("show ip protocols"), b.lastIndexOf("show ip eigrp neighbors")), nb = b.slice(b.lastIndexOf("show ip eigrp neighbors"));
        check(new RegExp("Routing Protocol is \"ospf 1\"[\\s\\S]*eigrp " + SHp.as + ", includes subnets in redistribution[\\s\\S]*Routing Protocol is \"eigrp " + SHp.as + "\"[\\s\\S]*Redistributing: ospf 1").test(pr), tag + "show ip protocols on the branch router, over SSH: OSPF taking EIGRP's routes with subnets, EIGRP taking OSPF's");
        check(new RegExp("^0\\s+" + esc(SHp.link.shop) + "\\s+Gi0/1\\s", "m").test(nb), tag + "show ip eigrp neighbors on the branch router: the shop router across the run");
        await p.click("#vLog"); await p.waitForTimeout(60);
        check((await p.$$eval("#net [data-d]", (ns) => ns.map((n) => n.dataset.d))).filter((d) => ["srt", "ssw", "spc1"].indexOf(d) >= 0).length === 3, tag + "the logical diagram: the shop router, its switch and the counter PC on it");
        await p.click("#vPhy"); await p.waitForTimeout(40);
        const pt = await p.$eval("#plan", (n) => n.textContent);
        check(/SHOP BACK ROOM/.test(pt) && /SHOP FLOOR/.test(pt) && (pt.match(/TO HQ, /g) || []).length === 1 && (pt.match(/LEASED LINE/g) || []).length === 1 && (pt.match(/TO THE [A-Z]+ BRANCH/g) || []).length === 1, tag + "the floor plan: the shop's back room and floor, and one leased line tag at each end (the run to the shop is no leased line)");
        const outside4 = await roomNamesOutside(p);   /* 6 December 2026: the shop's band left off (its boxes gone, its names still drawn) went unseen */
        check(outside4.length === 0, tag + "the floor plan: every room's name inside its room's box, the shop's band drawn (" + outside4.join(", ") + ")");
      }
      if (job === "EN-J2") {   /* the 1F access switch from the service desk: the mirror and its port, the monitoring user; the server: the old community gone, the port up, a capture refused in a home folder */
        const L = (l) => step(p, { t: "cmd", dev: "sd1", line: l });
        for (const l of ["ssh " + plan.user + "@" + gearAddr(plan, "acc1"), plan.userPw, "enable", plan.secret, "show monitor session all", "show interfaces status", "show snmp user"]) await L(l);
        const o = await term(p), ms = o.slice(o.lastIndexOf("show monitor session"), o.lastIndexOf("show interfaces status")), st = o.slice(o.lastIndexOf("show interfaces status"), o.lastIndexOf("show snmp user")), su = o.slice(o.lastIndexOf("show snmp user"));
        check(new RegExp("Both\\s+: Gi0/" + MN.src + "\\nDestination Ports\\s+: Gi0/" + MN.dst).test(ms), tag + "show monitor session all on the 1F access switch: the service desk PC's port both ways, to the port eno3 is on");
        check(new RegExp("^Gi0/" + MN.dst + "\\s.*\\smonitoring\\s", "m").test(st), tag + "show interfaces status on the 1F access switch: the mirror's port says monitoring");
        check(new RegExp("User name: " + esc(MN.user) + "[\\s\\S]*Privacy Protocol: AES128").test(su), tag + "show snmp user on the 1F access switch: the monitoring user, AES 128");
        await L("exit");
        for (const l of ["ssh " + S.user + "@" + fs, S.pw, "snmpget -v2c -c public " + gearAddr(plan, "acc1") + " sysName.0", "ip link show eno3", "sudo tcpdump -i eno3 -n -c 5 -w servicedesk.pcap", S.pw]) await L(l);
        const sv = await term(p), v2 = sv.slice(sv.lastIndexOf("-c public")), lk = sv.slice(sv.lastIndexOf("ip link show eno3")), hm = sv.slice(sv.lastIndexOf("-w servicedesk.pcap"));
        check(new RegExp("Timeout: No Response from " + esc(gearAddr(plan, "acc1"))).test(v2), tag + "snmpget -v2c -c public on the file server: no answer, the old community is gone");
        check(/eno3: <BROADCAST,MULTICAST,UP,LOWER_UP>/.test(lk), tag + "ip link show eno3 on the file server: up, with a link");
        check(/tcpdump: servicedesk\.pcap: Permission denied/.test(hm), tag + "tcpdump -w into the home folder: Permission denied (it writes as its own user)");
        await L("exit");
      }
      if (job === "EN-J1") {   /* from the server's side, over SSH from the service desk: a line from every device, chrony serving every one; from the gear's: the edge router */
        const L = (l) => step(p, { t: "cmd", dev: "sd1", line: l });
        for (const l of ["ssh " + S.user + "@" + fs, S.pw, "grep CONFIG_I /var/log/syslog", "sudo chronyc clients", S.pw, "timedatectl"]) await L(l);
        const o = await term(p), g = o.slice(o.lastIndexOf("grep CONFIG_I"), o.lastIndexOf("sudo chronyc clients")), c = o.slice(o.lastIndexOf("sudo chronyc clients"), o.lastIndexOf("timedatectl")), td = o.slice(o.lastIndexOf("timedatectl"));
        const from = new Set((g.match(/^Nov \d+ [\d:]+ (10\.[\d.]+) \d+: /gm) || []).map((l) => l.split(" ")[3])), served = (c.match(/^10\.[\d.]+\s+\d+\s+0\s/gm) || []).length;
        check(from.size === GEAR.length, tag + "grep CONFIG_I /var/log/syslog on the file server: a configuration line from each of the " + GEAR.length + " devices' addresses (" + from.size + ")");
        check(served === GEAR.length, tag + "sudo chronyc clients on the file server: all " + GEAR.length + " devices asking it for time (" + served + ")");
        check(/System clock synchronized: yes/.test(td) && /NTP service: active/.test(td), tag + "timedatectl on the file server: its own clock synchronized, NTP active");
        await L("exit");
        for (const l of ["ssh " + plan.user + "@" + gearAddr(plan, "edge"), plan.userPw, "enable", plan.secret, "show ntp associations", "show clock", "show logging"]) await L(l);
        const e = await term(p), as = e.slice(e.lastIndexOf("show ntp associations"), e.lastIndexOf("show clock")), ck = e.slice(e.lastIndexOf("show clock"), e.lastIndexOf("show logging")), lg = e.slice(e.lastIndexOf("show logging"));
        check(new RegExp("^\\*~" + esc(fs) + "\\s").test(as.split("\n").find((l) => /^\*~/.test(l)) || ""), tag + "show ntp associations on the edge router: the file server, configured (~) and its peer (*)");
        check(/^\d\d:\d\d:\d\d\.\d{3} UTC Sun Nov 22 2026$/m.test(ck), tag + "show clock on the edge router: the network's date, not marked * as its own count");
        check(new RegExp("Logging to " + esc(fs) + "  \\(udp port 514").test(lg) && /Trap logging: level informational/.test(lg), tag + "show logging on the edge router: logging to the file server over UDP 514, at informational");
        await L("exit");
      }
      await p.click("#vLog"); await p.waitForTimeout(60);
      const pn = await labelsClear(p, "net"); check(pn.n > 0 && !pn.out.length, tag + "the logical diagram: every port name and device name on it, clear of each other and every tile" + (pn.out.length ? " (" + pn.out.join("; ") + ")" : ""));
      await p.click("#vPhy"); await p.waitForTimeout(40);
      const fp = await labelsClear(p, "plan"); check(fp.n > 0 && !fp.out.length, tag + "the floor plan: all " + fp.n + " names of devices and rooms on it, clear of each other and of every tile" + (fp.out.length ? " (" + fp.out.join("; ") + ")" : ""));
      await dysClear(p, tag + "the finished job");
      await planBothFonts(p, tag + "the finished job");
      await p.reload({ timeout: 60000 }); await p.waitForTimeout(350); await p.waitForFunction(() => window.__e4b && window.__e4b.T, null, { timeout: 30000 });
      check(/Job .* done/.test(await p.$eval("#check", (n) => n.textContent)) && /done 1×|Done 1×/.test(await p.$eval('#queue [data-j="' + job + '"]', (n) => n.textContent)), tag + "still done after a reload, and the list counts it");
    } catch (e) { check(false, tag + "stopped: " + String(e.message).split("\n")[0] + (process.env.STACK ? " " + (String(e.stack).match(/drive\.mjs:\d+/g) || []).join(" ") : "")); }
    await ctx.close();
  }
}

console.log(errs.length ? "PAGE ERRORS\n" + [...new Set(errs)].join("\n") : "no page errors");
console.log(bad.length ? "FAIL\n" + bad.join("\n") : "PASS: " + steps + " checks, every built ticket worked end to end through the page (three houses each, plus one for every variant of a fault those missed), the views, the instructor tools, the reload");
await B.close(); srv.close();
process.exit(bad.length || errs.length ? 1 : 0);
