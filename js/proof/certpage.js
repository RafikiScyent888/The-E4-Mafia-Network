/* The level certificate page (the pilot, step 4, 7 December 2026): certificate.html#L=3. Shown only for a level finished in this browser.
   The student types their name and the code their instructor sent; the code must be one of these certificates' codes, for this level. The
   tier is read from the hub's verify list (same address, so the page can read it): "Instructor verified" only when the list has this code
   with this name at that tier; otherwise "Completed (guided practice)". LinkedIn's form is opened with the values beside it to copy. */
import { LEVELS, finished, progress } from "../desk/levels.js";
import { dyslexia, el } from "../desk/store.js";
import { ISSUER, SIGNER, VERIFY_URL, LIST_PATH, TIERS, SKILLS, parseCode, prettyCode, lookUp, levelDay, linkedInUrl, certTitle, normName, verifyLink } from "./cert.js";

const $ = function (id) { return document.getElementById(id); };
const MINE = "e4-reports-v1", MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const read = function (k) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } };
const mine = function () { const m = read(MINE); m.r = m.r || {}; m.codes = m.codes || {}; return m; };
const keep = function (m) { try { localStorage.setItem(MINE, JSON.stringify(m)); } catch (e) { } };
const today = function () { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };   /* the local date, never UTC */
const day = function (iso) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? (+m[3]) + " " + MONTHS[+m[2] - 1] + " " + m[1] : null; };
dyslexia($("dys"));

let LIST = null, listTried = false;
async function list() {
  if (listTried) return LIST; listTried = true;
  try { const r = await fetch(LIST_PATH, { cache: "no-store" }); if (r.ok) { const j = await r.json(); LIST = Array.isArray(j) ? j : (j && Array.isArray(j.entries) ? j.entries : null); } } catch (e) { LIST = null; }
  return LIST;
}
function level() { const m = /^#L=([1-5])$/.exec(location.hash || ""); return m ? LEVELS[+m[1] - 1] : null; }

async function draw() {
  const L = level(), st = $("status");
  if (!L) { st.className = "rstatus err"; st.textContent = "No level was named. "; st.appendChild(el("a", { href: "portfolio.html" }, "Back to your hands-on proof")); return; }
  $("ch").textContent = "Your Level " + L.n + " certificate";
  document.title = "Level " + L.n + " certificate · The E4 Mafia Network";
  if (!finished(L, progress())) { st.className = "rstatus err"; st.textContent = "Level " + L.n + " isn't finished in this browser yet: its certificate comes when every ticket and work order on it is done. "; st.appendChild(el("a", { href: "index.html" }, "Back to the Ticket Desk")); $("cert").hidden = true; $("tools").hidden = true; $("li").hidden = true; return; }
  const M = mine(), name = M.name || "", code = M.codes[L.n] || "", p = parseCode(code), good = !!p && p.level === L.n;
  const msg = $("codeMsg");
  msg.className = "small"; msg.textContent = !code ? "No code yet: the certificate reads “not issued yet” until you add it." : !p ? "That isn't a certificate code: they read CWP-E4-L" + L.n + "- and eight more letters and numbers." : p.level !== L.n ? "That code is for Level " + p.level + ", not Level " + L.n + "." : "";
  if (code && !good) msg.className = "small err";
  const entry = good && normName(name) ? await lookUp(await list(), code, name) : null;
  const tier = entry && entry.level === L.n && entry.tier === "V" ? "V" : "C";
  if (good && LIST && !entry) { msg.className = "small err"; msg.textContent = "That code and name aren't on the verify list. Check both for typing mistakes, and that your name is written as your instructor has it."; }
  else if (good && entry) msg.textContent = "On the verify list: genuine.";
  else if (good && !LIST) msg.textContent = "The verify list can't be read from here just now; employers check it on the hub's verify page.";
  const net = read("e4-network-v1"), bld = read("e4-build-v1"), when = (entry && entry.date) || levelDay(L, net.on, bld.on);
  const C = $("cert"); C.textContent = "";
  C.appendChild(el("p", { class: "org" }, ISSUER));
  C.appendChild(el("p", { class: "what" }, "Certificate of hands-on lab training"));
  C.appendChild(el("p", { style: "margin:0" }, "This certifies that"));
  C.appendChild(el("p", { class: "name", id: "certName" }, name || "Your name"));
  C.appendChild(el("p", null, "completed Level " + L.n + ": " + L.name + " of the E4 Mafia Network, a simulated network lab: " + L.jobs.length + " work orders and " + L.tickets.length + " troubleshooting tickets, done at the command line" + (when ? ", finished " + day(when) : "") + "."));
  C.appendChild(el("p", { class: "fine" }, "Skills practised: " + SKILLS[L.n] + "."));
  C.appendChild(el("span", { class: "tier" }, "✓ " + TIERS[tier] + (tier === "V" ? ": an unseen ticket worked with no hints, live on a video call" : "")));
  C.appendChild(el("div", { class: "sign" },
    el("div", null, el("b", null, SIGNER), el("br"), el("span", { class: "fine" }, entry ? "Signed on " + day(entry.date) : good ? "Signed when the code was issued" : "Signs when the code is issued")),
    el("div", null, el("b", null, "Certificate code"), el("br"), el("span", { class: "mono", id: "certCodeOut" }, good ? prettyCode(code) : "Not issued yet"), el("br"), el("span", { class: "fine" }, "Check it on the Cyber Warrior Program hub's verify page: " + VERIFY_URL.replace(/^https:\/\//, "")))));
  C.appendChild(el("p", { class: "fine", style: "margin-top:20px" }, "Simulated lab training, not work experience. Not affiliated with, endorsed by, or sponsored by CompTIA®."));
  C.hidden = false; $("tools").hidden = false; st.className = "rstatus"; st.textContent = "Your Level " + L.n + " certificate.";
  /* LinkedIn: only for a code that's right for this level */
  $("li").hidden = !(good && normName(name));
  if (good && normName(name)) {
    const vals = { title: certTitle(L), code: code, date: when || today() };
    $("liBtn").href = linkedInUrl(vals);
    const dl = $("liVals"); dl.textContent = "";
    [["Name", vals.title], ["Issuing organization", ISSUER], ["Issue date", MONTHS[+vals.date.slice(5, 7) - 1] + " " + vals.date.slice(0, 4)], ["Credential ID", prettyCode(code)], ["Credential URL", verifyLink(code)]].forEach(function (r) {
      const b = el("button", { type: "button", class: "btn ghost small" }, "Copy");
      b.addEventListener("click", function () { try { navigator.clipboard.writeText(r[1]).then(function () { b.textContent = "Copied"; }, function () { b.textContent = "Select it and copy"; }); } catch (e) { b.textContent = "Select it and copy"; } });
      dl.appendChild(el("dt", null, r[0])); dl.appendChild(el("dd", null, el("span", { class: "mono" }, r[1]), " ", b));
    });
  }
}
$("techName").value = mine().name || "";
const L0 = level(); if (L0) $("certCode").value = mine().codes[L0.n] || "";
$("techName").addEventListener("input", function () { const m = mine(); m.name = $("techName").value.trim(); keep(m); draw(); });
$("certCode").addEventListener("input", function () { const L = level(); if (!L) return; const m = mine(); m.codes[L.n] = $("certCode").value.trim(); keep(m); draw(); });
$("printBtn").addEventListener("click", function () { try { window.print(); } catch (e) { } });
window.addEventListener("hashchange", function () { const L = level(); if (L) $("certCode").value = mine().codes[L.n] || ""; draw(); });
draw();
window.__e4c = { draw: draw, resetList: function () { listTried = false; LIST = null; } };   /* for the checks that drive this page */
