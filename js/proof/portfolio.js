/* "Your hands-on proof" (the pilot, step 3, 7 December 2026): resume lines for what this browser has finished (js/proof/resume.js), each
   with the Network+ items it matches, a copy button, and the technician's reports. Reads the two pages' own saves; sends nothing. */
import { LEVELS, titleOf, finished } from "../desk/levels.js";
import { dyslexia, el } from "../desk/store.js";
import { resumeFor, resumeText } from "./resume.js";

const $ = function (id) { return document.getElementById(id); };
const read = function (k) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } };
dyslexia($("dys"));

function draw() {
  const net = read("e4-network-v1"), bld = read("e4-build-v1"), P = { t: net.solved || {}, j: bld.done || {} };
  const S = resumeFor(LEVELS, P), box = $("resume"); box.textContent = "";
  $("rnone").hidden = S.length > 0; $("rbar").hidden = !S.length; $("resumeText").hidden = !S.length; $("rtl").hidden = !S.length;
  S.forEach(function (s) {
    const ul = el("ul", { class: "pfb" });
    s.bullets.forEach(function (b) {
      const obj = el("p", { class: "obj" }, "Network+ (V9): " + b.objectives.map(function (o) { return o.domain + ", " + o.item + (o.what ? " (" + o.what + ")" : ""); }).join("; "));
      ul.appendChild(el("li", null, el("span", null, b.text + "."), obj));
    });
    box.appendChild(el("div", { class: "pfsec" }, el("h3", null, s.heading), ul));
  });
  $("resumeText").value = resumeText(S);
  const R = $("reports"); R.textContent = "";
  LEVELS.forEach(function (L) {
    L.jobs.filter(function (id) { return P.j[id]; }).forEach(function (id) { R.appendChild(el("li", null, el("a", { href: "report.html#j=" + encodeURIComponent(id) }, id + ": " + titleOf(id)), " (work order, Level " + L.n + ")")); });
    L.tickets.filter(function (id) { return P.t[id]; }).forEach(function (id) { R.appendChild(el("li", null, el("a", { href: "report.html#t=" + encodeURIComponent(id) }, id + ": " + titleOf(id)), " (ticket, Level " + L.n + ")")); });
  });
  if (!R.children.length) R.appendChild(el("li", null, "None yet: solve a ticket on the Ticket Desk or finish a work order in Build."));
  const Cs = $("certs"); Cs.textContent = "";
  LEVELS.forEach(function (L) { if (finished(L, P)) Cs.appendChild(el("li", null, el("a", { href: "certificate.html#L=" + L.n }, "Your Level " + L.n + " certificate: " + L.name))); });
  if (!Cs.children.length) Cs.appendChild(el("li", null, "None yet: a level's certificate comes when every ticket and work order on it is done."));
}
$("copyResume").addEventListener("click", function () {
  const t = $("resumeText").value, say = function (m) { $("copied").textContent = m; };
  const fallback = function () { const a = $("resumeText"); a.focus(); a.select(); say("Selected below: copy it with Ctrl+C (Cmd+C on a Mac)."); };
  try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { say("Copied."); }, fallback); else fallback(); } catch (e) { fallback(); }
});
draw();
window.__e4p = { draw: draw };   /* for the checks that drive this page */
