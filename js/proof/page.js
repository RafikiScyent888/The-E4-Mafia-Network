/* The technician's report page (the hands-on proof pilot, 7 December 2026). report.html#t=CP-01 (a ticket) or #j=SO-J1 (a work order):
   the ticket or work order is rebuilt from this browser's own save (its seed and every action, as the Ticket Desk and Build replay them),
   the lab fills in the report (js/proof/report.js), and the student adds their name and their two parts, kept in this browser
   (e4-reports-v1). Printing uses the browser's own print window, which can save a PDF. Nothing is sent anywhere. */
import * as E from "../tickets/engine.js";
import * as B from "../build/engine.js";
import { HOME_TICKETS } from "../tickets/home.js";
import { OFFICE_TICKETS } from "../tickets/office.js";
import { BUSINESS_TICKETS } from "../tickets/business.js";
import { CAMPUS_TICKETS } from "../tickets/campus.js";
import { ENTERPRISE_TICKETS } from "../tickets/enterprise.js";
import { JOBS } from "../build/jobs.js";
import { OFFICE_JOBS } from "../build/office.js";
import { BUSINESS_JOBS } from "../build/business.js";
import { CAMPUS_JOBS } from "../build/campus.js";
import { ENTERPRISE_JOBS } from "../build/enterprise.js";
import { LEVELS, levelOfJob } from "../desk/levels.js";
import { dyslexia, el } from "../desk/store.js";
import { ticketReport, jobReport } from "./report.js";
import { interviewCard } from "./resume.js";

const $ = function (id) { return document.getElementById(id); };
const TICKETS = [].concat(HOME_TICKETS, OFFICE_TICKETS, BUSINESS_TICKETS, CAMPUS_TICKETS, ENTERPRISE_TICKETS);
const ORDERS = [].concat(JOBS, OFFICE_JOBS, BUSINESS_JOBS, CAMPUS_JOBS, ENTERPRISE_JOBS).filter(function (d) { return !d.free; });
const MINE = "e4-reports-v1";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const read = function (k) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } };
const mine = function () { const m = read(MINE); m.r = m.r || {}; return m; };
const keep = function (m) { try { localStorage.setItem(MINE, JSON.stringify(m)); } catch (e) { /* a private window: kept for this visit only */ } };
const day = function (iso) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? (+m[3]) + " " + MONTHS[+m[2] - 1] + " " + m[1] : null; };

dyslexia($("dys"));

function fail(msg, href, label) {
  const st = $("status"); st.textContent = ""; st.className = "rstatus err";
  st.append(msg + " ");
  if (href) st.appendChild(el("a", { href: href }, label));
}

function which() {
  const m = /^#([tj])=(.+)$/.exec(location.hash || "");
  return m ? { kind: m[1] === "t" ? "ticket" : "job", id: decodeURIComponent(m[2]) } : null;
}

/* the paper, built with textContent throughout: everything on it came from the lab's own data or the student's typing */
function section(n, title, who, body) {
  const s = el("section", { class: "sec" }, el("h3", null, el("span", { class: "n" }, String(n)), title));
  if (who) s.appendChild(el("p", { class: "who" }, who));
  if (body) s.appendChild(body);
  return s;
}
function ownPart(key, name, label, prompt) {
  const M = mine(), saved = (M.r[key] && M.r[key][name]) || "";
  const id = "own-" + name, ta = el("textarea", { id: id, rows: "5", maxlength: "1500" }), out = el("p", { class: "print-only" });
  ta.value = saved; out.textContent = saved || "Not written yet.";
  ta.addEventListener("input", function () { const m = mine(); m.r[key] = m.r[key] || {}; m.r[key][name] = ta.value; keep(m); out.textContent = ta.value || "Not written yet."; });
  return el("div", { class: "own" }, el("p", { class: "who" }, "Written by you, in your own words"), el("label", { for: id }, prompt), ta, out);
}
function commands(steps) {
  const tb = el("tbody");
  steps.forEach(function (s, i) {
    const what = s.line != null ? el("td", null, el("code", null, s.line), s.said ? el("span", { class: "said" }, " (" + s.said.replace(/^./, function (c) { return c.toLowerCase(); }) + ")") : null) : el("td", null, el("span", { class: "said" }, s.said));
    tb.appendChild(el("tr", null, el("td", { class: "k" }, String(i + 1)), el("td", null, s.where), what));
  });
  return el("div", { class: "scroll" }, el("table", null, el("thead", null, el("tr", null, el("th", { scope: "col" }, "#"), el("th", { scope: "col" }, "Typed at"), el("th", { scope: "col" }, "Command or action"))), tb));
}

function draw(R, key, when) {
  const P = $("paper"), M = mine(); P.textContent = "";
  const techLi = el("li", null, el("b", null, "Technician"), el("span", { id: "techOut" }, M.name || "Not given yet"));
  P.appendChild(el("div", { class: "head" }, el("div", null, el("p", { class: "org" }, "Cyber Warrior Program"), el("h2", null, "Technician's report")), el("div", { class: "stamp" }, R.stamp, el("small", null, "A training record, not work experience"))));
  const meta = el("ul", { class: "meta" }, techLi,
    el("li", null, el("b", null, "Date"), when || "Not recorded: finished before reports were kept"),
    el("li", null, el("b", null, "Lab"), R.lab + (R.level ? ", Level " + R.level.n + ": " + R.level.name : "")),
    el("li", null, el("b", null, R.kind === "ticket" ? "Ticket" : "Work order"), R.id + (R.priority ? ", priority " + R.priority : "") + (R.due ? ", due in " + R.due : "")),
    el("li", null, el("b", null, "Title"), R.title),
    el("li", null, el("b", null, "Result"), el("span", { class: "ok" }, "✓ " + R.result)));
  P.appendChild(meta);
  let n = 1;
  P.appendChild(section(n++, R.kind === "ticket" ? "The complaint" : "The client's words", null, el("p", { class: "quote" }, R.complaint)));
  if (R.kind === "ticket") {
    const ev = el("ol", { class: "ev" }); R.evidence.forEach(function (t) { ev.appendChild(el("li", null, t)); });
    P.appendChild(section(n++, "What the commands showed", "Filled in by the lab, in the order found", R.evidence.length ? ev : el("p", null, "Nothing was written in the notebook.")));
  } else {
    const ul = el("ul", { class: "lines" }); R.lines.forEach(function (l) { ul.appendChild(el("li", null, l.text)); });
    P.appendChild(section(n++, "The work order, line by line", "Checked by the network itself, " + R.checks + " check" + (R.checks === 1 ? "" : "s") + " in all", ul));
  }
  P.appendChild(section(n++, "The commands, in order", "Filled in by the lab. Passwords are never recorded.", commands(R.steps)));
  if (R.kind === "ticket") {
    P.appendChild(section(n++, "The fix", "Filled in by the lab", el("p", { style: "margin:0" }, R.fix)));
    const pr = el("div", { class: "proof" });
    if (R.proof.line) pr.appendChild(el("span", null, el("code", null, R.proof.line), R.proof.where ? " on " + R.proof.where : ""));
    pr.appendChild(el("span", { class: "ok" }, "✓ " + (R.proof.what || "Proven").replace(/^./, function (c) { return c.toUpperCase(); })));
    P.appendChild(section(n++, "The check that proved it", "Filled in by the lab", pr));
    P.appendChild(section(n++, "Root cause", null, ownPart(key, "cause", "Root cause", "What was really wrong, and why it caused what the customer saw")));
  } else {
    P.appendChild(section(n++, "What I built, and why", null, ownPart(key, "cause", "What I built", "What you built, and why each part is there")));
  }
  P.appendChild(section(n++, "How I'd explain it to the customer", null, ownPart(key, "explain", "To the customer", "In plain words, as you'd say it to the customer")));
  P.appendChild(el("div", { class: "foot" }, el("span", { class: "tier" }, "✓ Completed (guided practice)"), el("span", null, "A simulated lab in the Cyber Warrior Program. Not affiliated with, endorsed by, or sponsored by CompTIA®.")));
  P.hidden = false; $("tools").hidden = false;
  /* the interview card under a ticket's report: kept in step with what the student writes */
  const old = $("icard"); if (old) old.remove();
  if (R.kind === "ticket") {
    const card = el("section", { class: "icard", id: "icard", "aria-labelledby": "icardh" });
    P.after(card);
    const paint = function () {
      const m = mine(), C = interviewCard(R, m.r[key] || {}); card.textContent = "";
      card.appendChild(el("h2", { id: "icardh" }, "Your interview card"));
      card.appendChild(el("p", { class: "q" }, "Asked: “" + C.question + "” Practise saying this aloud, in your own words."));
      const dl = el("dl"); [["Situation", C.situation], ["Task", C.task], ["Action", C.action], ["Result", C.result || "Write how you'd explain it to the customer above, and it joins the result."]].forEach(function (r) { dl.appendChild(el("dt", null, r[0])); dl.appendChild(el("dd", null, r[1])); });
      card.appendChild(dl);
    };
    paint(); P.querySelectorAll("textarea").forEach(function (t) { t.addEventListener("input", paint); });
  }
  const st = $("status"); st.className = "rstatus"; st.textContent = "Your report for " + R.id + " is ready.";
  document.title = "Technician's report, " + R.id + " · The E4 Mafia Network";
}

function build() {
  const w = which();
  if (!w) return fail("No ticket or work order was named.", "index.html", "Back to the Ticket Desk");
  let R = null, key = (w.kind === "ticket" ? "t:" : "j:") + w.id, when = null;
  if (w.kind === "ticket") {
    const def = TICKETS.find(function (d) { return d.id === w.id; }), S = read("e4-network-v1"), saved = S.t && S.t[w.id];
    if (!def) return fail("There's no ticket " + w.id + ".", "index.html", "Back to the Ticket Desk");
    if (!saved || !saved.solved) return fail("Ticket " + w.id + " isn't solved in this browser yet: its report is written once it's solved.", "index.html", "Back to the Ticket Desk");
    const T = E.restore(def, saved); R = ticketReport(T, LEVELS[(def.level || 1) - 1]); when = day(S.on && S.on[w.id]);
  } else {
    const def = ORDERS.find(function (d) { return d.id === w.id; }), S = read("e4-build-v1"), saved = S.j && S.j[w.id];
    if (!def) return fail("There's no work order " + w.id + ".", "build.html", "Back to Build");
    if (!saved || !saved.done) return fail("Work order " + w.id + " isn't finished in this browser yet: its report is written once it's done.", "build.html", "Back to Build");
    const J = B.restore(def, saved); R = jobReport(J, levelOfJob(def.id)); when = day(S.on && S.on[w.id]);
  }
  if (!R) return fail("Its report couldn't be built from what's saved.", "index.html", "Back to the Ticket Desk");
  draw(R, key, when);
}

$("techName").value = mine().name || "";
$("techName").addEventListener("input", function () { const m = mine(); m.name = $("techName").value.trim(); keep(m); const o = $("techOut"); if (o) o.textContent = m.name || "Not given yet"; });
$("printBtn").addEventListener("click", function () { try { window.print(); } catch (e) { /* no print window here */ } });
window.addEventListener("hashchange", function () { setTimeout(build, 0); });
setTimeout(function () { try { build(); } catch (e) { fail("Its report couldn't be built: " + e.message + ".", "index.html", "Back to the Ticket Desk"); } }, 30);   /* the status line paints first */
window.__e4r = { build: build };   /* for the checks that drive this page */
