/* The instructor's tools, behind the instructor PIN: open any ticket on a
   chosen house for a demonstration, see the current ticket's fault and fix,
   see all of Mason's help at once, open every level, and clear this
   computer's progress.
   Everything shows here, in the instructor's window, never on the student's
   board. The PIN isn't written in the page (only a hash of it is); a static
   site can't truly hide it, so this keeps answers out of casual reach rather
   than locking them away. It unlocks for this browser tab only. */
import { el } from "./store.js";
import { hash } from "../net/util.js";
import * as E from "../tickets/engine.js";
import { openHere, setOpenHere, LEVELS } from "./levels.js";
import { issue, TIERS, VERIFY_URL } from "../proof/cert.js";

const PIN_HASH = 4061435687;                       /* hash("e4-instructor:" + PIN) */
const KEY = "e4-instructor";
const unlocked = function () { try { return sessionStorage.getItem(KEY) === "1"; } catch (e) { return false; } };

export function setupInstructor(ctx, api) {
  const d = el("dialog", { id: "inst", "aria-labelledby": "insth" });
  const body = el("div", { class: "db" });
  const close = el("button", { type: "button", class: "btn ghost small x" }, "Close");
  d.appendChild(el("div", { class: "dh" }, el("h2", { id: "insth" }, "Instructor"), close));
  d.appendChild(body);
  document.body.appendChild(d);
  close.addEventListener("click", function () { d.close(); });
  document.getElementById("mInst").addEventListener("click", function () { draw(); d.showModal(); const f = d.querySelector("input, select"); if (f) f.focus(); });

  function draw() { body.innerHTML = ""; if (unlocked()) tools(); else lock(); }
  function lock() {
    const msg = el("p", { class: "msg", role: "status" });
    const pin = el("input", { type: "password", name: "pin", inputmode: "numeric", autocomplete: "off", id: "instpin" });
    const f = el("form", { class: "devform", novalidate: true }, el("label", { class: "f", for: "instpin" }, "Instructor PIN", pin), el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Unlock")), msg);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      if (hash("e4-instructor:" + String(pin.value).trim()) === PIN_HASH) { try { sessionStorage.setItem(KEY, "1"); } catch (err) {} draw(); if (api.levels) api.levels(); const s = body.querySelector("select"); if (s) s.focus(); }
      else { msg.className = "msg err"; msg.textContent = "That PIN isn't right."; pin.value = ""; pin.focus(); }
    });
    body.appendChild(el("p", null, "For the instructor: demonstrations, answers and progress. Students don't need this."));
    body.appendChild(f);
  }
  function tools() {
    if (api.render) { api.render(body, function () { draw(); }, function () { d.close(); }); certificates(); levels(); lockButton(); return; }   /* a page with tools of its own (build mode) */
    const T = ctx.T, def = T.def;
    /* a demonstration: any ticket, on a house of your choosing (the same number gives the same house every time) */
    const sel = el("select", { name: "ticket", id: "instt" });
    ctx.list.filter(function (t) { return t.built; }).forEach(function (t) { const o = el("option", { value: t.id }, t.id + " · " + t.title); if (t.id === def.id) o.selected = true; sel.appendChild(o); });
    const seed = el("input", { type: "text", name: "seed", inputmode: "numeric", autocomplete: "off", id: "insts" });
    const demo = el("form", { class: "devform", novalidate: true }, el("fieldset", null, el("legend", null, "Open a ticket for a demonstration"),
      el("label", { class: "f", for: "instt" }, "Ticket", sel), el("label", { class: "f", for: "insts" }, "House number (leave empty for a new one)", seed),
      el("p", { class: "note" }, "Opens a fresh copy. Any work saved on that ticket in this browser is replaced."),
      el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Open it"))));
    demo.addEventListener("submit", function (e) { e.preventDefault(); const n = parseInt(String(seed.value).trim(), 10); api.demo(sel.value, isNaN(n) ? null : n >>> 0); draw(); });
    body.appendChild(demo);
    body.appendChild(el("p", null, "Open now: " + def.id + " on house number " + T.seed + ". The same number always builds the same house."));
    /* the answer, and every rung of help, for the ticket that's open */
    const out = el("div", { class: "inst-out" });
    const show = function (what) {
      out.innerHTML = "";
      if (what === "answer") {
        const right = T.opts.find(function (o) { return o.right; }), s = def.summary(T.v, T.sim);
        out.appendChild(el("h3", null, "The fault and the fix"));
        out.appendChild(el("p", null, el("b", null, "Right answer: "), right.text));
        out.appendChild(el("p", null, el("b", null, "Cause: "), s.cause));
        out.appendChild(el("p", null, el("b", null, "Fix: "), s.fix));
        const ol = el("ol"); def.fixHints(T.v, T.sim).forEach(function (h) { ol.appendChild(el("li", null, h)); });
        out.appendChild(el("p", null, el("b", null, "Mason's fix hints, in order:"))); out.appendChild(ol);
        out.appendChild(el("p", null, el("b", null, "Proof that counts: "), def.proofText + "."));
      } else {
        const keep = E.live(Object.assign({}, T, { reds: [], struck: [] })).filter(function (o) { return !o.right; });
        out.appendChild(el("h3", null, "All of Mason's help for " + def.id));
        out.appendChild(el("p", null, el("b", null, "Rung 1 (after the third wrong pick), where to look: "), def.rung1(T.v, T.sim)));
        out.appendChild(el("p", null, el("b", null, "Rung 2 (after the fourth), the principle: "), def.rung2(T.v, T.sim)));
        out.appendChild(el("p", null, el("b", null, "Rung 3 (the fifth and every one after) strikes wrong options with their reasons, always leaving two:")));
        const ul = el("ul"); keep.forEach(function (o) { ul.appendChild(el("li", null, o.text + ": " + o.why)); }); out.appendChild(ul);
      }
    };
    body.appendChild(el("div", { class: "acts" }, el("button", { type: "button", class: "btn ghost small", onclick: function () { show("answer"); } }, "Show the fault and the fix"),
      el("button", { type: "button", class: "btn ghost small", onclick: function () { show("help"); } }, "Show all of Mason's help")));
    body.appendChild(out);
    /* this computer's progress */
    const sure = el("button", { type: "button", class: "btn small", hidden: true, onclick: function () { api.clear(); d.close(); } }, "Yes, clear it");
    body.appendChild(el("h3", null, "Progress on this computer"));
    body.appendChild(el("div", { class: "acts" }, el("button", { type: "button", class: "btn ghost small", onclick: function () { sure.hidden = false; sure.focus(); } }, "Clear all progress"), sure));
    certificates(); levels(); lockButton();
  }
  /* Issue a level certificate's code (the hands-on proof pilot, 7 December 2026): the code to send the student, and the line for the hub's
     verify list, which holds a scrambled fingerprint of the code with the name, never the name. Nothing typed here is kept in this browser. */
  function certificates() {
    const nm = el("input", { type: "text", id: "icName", autocomplete: "off", maxlength: "80" });
    const lv = el("select", { id: "icLevel" }); LEVELS.forEach(function (L) { lv.appendChild(el("option", { value: String(L.n) }, "Level " + L.n + ": " + L.name)); });
    const tr = el("select", { id: "icTier" }); Object.keys(TIERS).forEach(function (k) { tr.appendChild(el("option", { value: k }, TIERS[k])); });
    const now = new Date(), dt = el("input", { type: "date", id: "icDate", value: now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0") });
    const out = el("div", { class: "inst-out", id: "icOut", role: "status" });
    const f = el("form", { class: "devform", novalidate: true }, el("fieldset", null, el("legend", null, "Issue a level certificate's code"),
      el("label", { class: "f", for: "icName" }, "The student's name, exactly as it goes on the certificate", nm), el("label", { class: "f", for: "icLevel" }, "Level", lv),
      el("label", { class: "f", for: "icTier" }, "Tier", tr), el("label", { class: "f", for: "icDate" }, "Date signed", dt),
      el("p", { class: "note" }, "Instructor verified is for an unseen ticket or work order worked with no hints, live on a video call with the student's screen shared."),
      el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Issue the code"))), out);
    f.addEventListener("submit", function (e) {
      e.preventDefault(); out.textContent = "";
      issue({ name: nm.value, level: lv.value, tier: tr.value, date: dt.value }, function (n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; }).then(function (r) {
        const line = JSON.stringify(r.entry);
        out.appendChild(el("p", null, el("b", null, "The code: "), el("span", { class: "mono", id: "icCode" }, r.code)));
        out.appendChild(el("p", null, "Send it to the student. On their certificate page they type it with their name exactly as you typed it here."));
        out.appendChild(el("p", null, el("b", null, "The verify list's line"), " (no name in it): give it to Claude to add to the hub's list, or add it to verify-list.json on the hub yourself. Until it's there, " + VERIFY_URL.replace(/^https:\/\//, "") + " says \u201cnot issued\u201d."));
        out.appendChild(el("pre", { class: "mono", id: "icLine", style: "white-space:pre-wrap;overflow-wrap:anywhere" }, line));
      }, function (err) { out.appendChild(el("p", { class: "msg err" }, err.message === "name" ? "Type the student's name." : err.message === "date" ? "Choose the date it's signed." : "That couldn't be issued: " + err.message + ".")); });
    });
    body.appendChild(el("h3", null, "Certificates"));
    body.appendChild(f);
  }
  /* the owner: "instructor pin unlocks everything". Unlocked, every level is open in this tab; a student can also be let
     ahead on one computer, which stays open after the tools are locked, until it's locked again here */
  function levels() {
    const on = openHere();
    body.appendChild(el("h3", null, "Levels"));
    body.appendChild(el("p", null, "While these tools are unlocked, every level is open in this browser tab. Lock the tools, or close the tab, and the levels lock again as the student's own progress says."));
    body.appendChild(el("p", null, on ? "Every level is open on this computer, for whoever uses it, until you lock them again here." : "To let a student work ahead on this computer, open every level here: they stay open after you lock the tools."));
    body.appendChild(el("div", { class: "acts" }, el("button", { type: "button", class: "btn ghost small", id: "instLevels", onclick: function () { setOpenHere(!on); if (api.levels) api.levels(); draw(); const b = document.getElementById("instLevels"); if (b) b.focus(); } }, on ? "Lock the levels again on this computer" : "Open every level on this computer")));
  }
  function lockButton() { body.appendChild(el("div", { class: "acts", style: "margin-top:12px" }, el("button", { type: "button", class: "btn ghost small", onclick: function () { try { sessionStorage.removeItem(KEY); } catch (e) {} draw(); if (api.levels) api.levels(); } }, "Lock the instructor tools"))); }
}
