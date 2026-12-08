/* The terminal on the right: one device at a time, its tabs, and what is on
   them. The Command Prompt keeps its scrollback per device while the ticket
   is open. Every change goes through ctx.act, so the ticket sees it. */
import { el } from "./store.js";
import { tabsFor, page } from "../net/pages.js";
import { prompt, cliSession, secretNext, editingOf } from "../net/cmd.js";
import { complete } from "../net/swcli.js";
import { physicalState } from "../net/physical.js";

/* the 3D viewer is loaded the first time a Physical tab opens, never before */
let m3dLoad = null, m3d = null;
function load3d() { return m3dLoad || (m3dLoad = import("./model3d.js").then(function (m) { m3d = m; return m; })); }

const terms = {};            /* device id (your laptop's Command Prompt: "tech/win") -> { node, out, input, hist, hi } for the open ticket */
const physLog = {};          /* device id -> last physical result per cable end */
const said = {};             /* device id -> last result of a page button (test page, speed test, rejoin) */
export function forgetTerminals() { for (const k in terms) delete terms[k]; for (const k in physLog) delete physLog[k]; for (const k in said) delete said[k]; for (const k in browserAt) delete browserAt[k]; if (m3d) m3d.forget(); }

export function renderWindow(host, ctx) {
  const T = ctx.T, id = ctx.open, tabs = tabsFor(T.sim, id);
  if (!tabs.some(function (t) { return t.key === ctx.tab; })) ctx.tab = tabs[0].key;
  host.innerHTML = "";
  const bar = el("div", { class: "win-tabs", role: "tablist", "aria-label": T.sim.d[id].label + " tabs" });
  tabs.forEach(function (t) {
    bar.appendChild(el("button", { type: "button", role: "tab", "aria-selected": String(t.key === ctx.tab), onclick: function () { ctx.tab = t.key; ctx.view(id, t.key); renderWindow(host, ctx); if (t.key === "cmd" || t.key === "wcmd") focusCmd(id, t.key === "wcmd"); } }, t.title));
  });
  host.appendChild(bar);
  const body = el("div", { class: "win-body", role: "tabpanel" });
  host.appendChild(body);
  if (ctx.tab === "cmd" || ctx.tab === "wcmd") body.appendChild(cmdPane(id, ctx, ctx.tab === "wcmd"));   /* wcmd: your laptop's Windows Command Prompt, beside its serial terminal */
  else body.appendChild(pagePane(id, ctx.tab, ctx, function () { renderWindow(host, ctx); }));
}
export function focusCmd(id, win) { const t = terms[win ? id + "/win" : id]; if (t) t.input.focus({ preventScroll: true }); }

/* your laptop's serial terminal: what a terminal program shows when it opens the USB serial adapter's port */
const SERIAL_INTRO = "Serial terminal · COM3 (the USB serial adapter) · 9600 baud, 8 data bits, no parity, 1 stop bit, no flow control.\nWhat the switch or router on the other end of the console cable sends shows here. Press Enter to wake its console.\n\n";
const SERVER_INTRO = "The server's own console, on the rack's keyboard and screen. Log in with the user name and password in the records; type help once you're in.\n\n";   /* a rack server (work order 9) */
function cmdPane(id, ctx, win) {
  const key = win ? id + "/win" : id, W = win ? { win: true } : {};
  let t = terms[key];
  const sim = function () { return ctx.T.sim; }, serialDev = sim().d[id].kind === "techlaptop" && !win, lxDev = sim().d[id].kind === "server" && !win, name = sim().d[id].label;
  if (!t) {
    const out = el("pre", { "aria-live": "polite" });
    out.textContent = serialDev ? SERIAL_INTRO : lxDev ? SERVER_INTRO : "Type help to see the commands you can use here.\n\n";
    const input = el("input", { class: "cmdin", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": "Command for the " + name });
    const label = el("span", { class: "prompt", "aria-hidden": "true" }, prompt(sim(), id, win));
    const line = el("div", { class: "line" }, label, input);
    const node = el("div", { class: "term", role: "log", "aria-label": name + (serialDev ? " serial terminal" : lxDev ? " console" : " Command Prompt"), onclick: function (e) { if (!window.getSelection().toString()) input.focus({ preventScroll: true }); } }, out, line);
    /* the prompt says where you are and which mode you're in; a password asked for isn't shown as it's typed */
    const sync = function () {
      const s = secretNext(sim(), id, win); label.textContent = prompt(sim(), id, win); input.type = s ? "password" : "text";
      input.setAttribute("aria-label", s ? "Password, not shown as you type" : "Command for the " + name);
    };
    t = terms[key] = { node: node, out: out, input: input, line: line, hist: [], hi: 0, sync: sync };
    t.nano = nanoBox(t, id, ctx, W, win, sync);
    input.addEventListener("keydown", function (e) {
      const S = cliSession(sim(), id, win);   /* on a switch's command line, ready for a command: ? and Tab work as they do there */
      if (e.key === "Enter") {
        const v = input.value, hide = input.type === "password"; input.value = "";
        const sw = serialDev || lxDev || !!(sim().cli && sim().cli[key]);   /* talking to a switch: every line goes to it, an empty one too (it wakes the console) */
        if (v.trim() && !hide) { t.hist.push(v); } t.hi = t.hist.length;
        out.textContent += prompt(sim(), id, win) + (hide ? "" : v) + "\n";
        if (v.trim() || sw) {
          const r = ctx.act(Object.assign(sw ? { t: "cmd", dev: id, line: v, cli: true } : { t: "cmd", dev: id, line: v }, W));
          if (r && r.clear) out.textContent = "";
          else if (r) out.textContent += (r.out || "") + (r.cli || r.serial ? "" : "\n");   /* a switch puts no blank line before its next prompt; Windows does */
          if (r && r.edit) t.nano.open(r.edit);   /* nano opened a file (work order 10) */
        }
        sync();
        node.scrollTop = node.scrollHeight;
      } else if (e.key === "Tab" && S) {   /* complete the word, if only one command starts with it; on an empty line Tab still moves on */
        const c = complete(S, input.value);
        if (c !== input.value) { e.preventDefault(); input.value = c; } else if (input.value.trim()) e.preventDefault();
      } else if (e.key === "?" && S) {   /* help at once, without Enter, and the line comes back to finish */
        e.preventDefault();
        const v = input.value, r = ctx.act(Object.assign({ t: "cmd", dev: id, line: v + "?" }, W));
        out.textContent += prompt(sim(), id, win) + v + "?\n" + ((r && r.out) || "");
        input.value = r && r.keep != null ? r.keep : v;
        node.scrollTop = node.scrollHeight;
      } else if (e.key === "ArrowUp") { if (t.hi > 0) { t.hi--; input.value = t.hist[t.hi]; } e.preventDefault(); }
      else if (e.key === "ArrowDown") { if (t.hi < t.hist.length) { t.hi++; input.value = t.hist[t.hi] || ""; } e.preventDefault(); }
    });
  }
  t.sync();   /* the network may have changed since (a power cut, a cable pulled): the prompt says where it is now */
  const E = editingOf(ctx.T.sim, id, win); if (E && !t.nano.isOpen()) t.nano.open(E); else if (!E && t.nano.isOpen()) t.nano.close();   /* the editor still open on the server, or gone with it (a reboot) */
  return t.node;
}

/* nano, the server's text editor (work order 10): it takes the place of the prompt while a file is open. ^O writes the file out (nano asks
   for the file name; Enter keeps it), ^X leaves (asking first if there are changes not written). Each write and the leaving are lines sent
   to the server, so they're done, undone and replayed like any other; what's typed in the editor stays here until it's written out. */
function nanoBox(t, id, ctx, W, win, sync) {
  const keyBtn = function (k, label, cls, fn, sc) { return el("button", { type: "button", class: "nano-key " + cls, "aria-keyshortcuts": sc, onclick: fn }, el("kbd", null, k), " " + label); };
  const path = el("span", { class: "nano-path" }), mod = el("span", { class: "nano-mod" });
  const head = el("div", { class: "nano-head", "aria-hidden": "true" }, el("span", null, "GNU nano 7.2"), path, mod);
  const ta = el("textarea", { class: "nano-text", spellcheck: "false", autocapitalize: "off", autocomplete: "off", rows: "12", wrap: "off" });
  const status = el("p", { class: "nano-status", role: "status" });
  const askText = el("span", { class: "nano-q" }), askBtns = el("span", { class: "nano-a" });
  const ask = el("div", { class: "nano-ask" }, askText, askBtns);
  const keys = el("div", { class: "nano-keys" }, keyBtn("^O", "Write Out", "nano-write", function () { askWrite(false); }, "Control+O"), keyBtn("^X", "Exit", "nano-exit", function () { exit(); }, "Control+X"));
  const box = el("div", { class: "nano", role: "group" }, head, ta, status, ask, keys);
  let S = null;   /* { path, saved, ro } while a file is open */
  const send = function (line, text) { const a = Object.assign({ t: "cmd", dev: id, line: line, cli: true }, W); if (text != null) a.text = text; return ctx.act(a); };
  const modified = function () { return !!S && ta.value !== S.saved; };
  const paint = function () { mod.textContent = modified() ? "Modified" : ""; };
  const hideAsk = function () { ask.hidden = true; askText.textContent = ""; askBtns.textContent = ""; };
  const asking = function (q, opts) {
    askText.textContent = q; askBtns.textContent = "";
    opts.forEach(function (o) { askBtns.appendChild(keyBtn(o[0], o[1], o[2], function () { hideAsk(); o[3](); ta.focus({ preventScroll: true }); }, o[4])); });
    ask.hidden = false; const first = askBtns.querySelector("button"); if (first) { first.focus({ preventScroll: true }); box.scrollIntoView({ block: "nearest" }); }   /* the question and its answers on screen */
  };
  const write = function (then) {
    const r = send("^O", ta.value); const e = r && r.edit; status.textContent = e ? e.status : "";
    const ok = !!(r && r.facts && r.facts.ok); if (ok) S.saved = ta.value; paint();
    if (ok && then) then();
  };
  const askWrite = function (then) { asking("File Name to Write: " + S.path, [["Enter", "Write it", "nano-ok", function () { write(then); }, "Enter"], ["^C", "Cancel", "nano-cancel", function () { status.textContent = "[ Cancelled ]"; }, "Control+C"]]); };
  const leave = function () { send("^X"); close(); sync(); t.input.focus({ preventScroll: true }); t.node.scrollTop = t.node.scrollHeight; };
  const exit = function () {
    if (!modified()) return leave();
    asking("Save modified buffer?", [["Y", "Yes", "nano-yes", function () { askWrite(leave); }, "Y"], ["N", "No", "nano-no", leave, "N"], ["^C", "Cancel", "nano-cancel", function () { status.textContent = ""; }, "Control+C"]]);
  };
  const close = function () { S = null; box.remove(); t.line.hidden = false; t.out.hidden = false; t.node.classList.remove("editing"); hideAsk(); };   /* the screen as it was, as nano leaves it */
  ta.addEventListener("input", paint);
  box.addEventListener("keydown", function (e) {
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k === "o") { e.preventDefault(); askWrite(false); }
    else if (e.ctrlKey && k === "x") { e.preventDefault(); exit(); }
    else if (!ask.hidden && (e.key === "Escape" || (e.ctrlKey && k === "c"))) { e.preventDefault(); const c = askBtns.querySelector(".nano-cancel"); if (c) c.click(); }
    else if (!ask.hidden && e.target === ta && e.key === "Enter") { e.preventDefault(); const b = askBtns.querySelector("button"); if (b) b.click(); }
  });
  hideAsk();
  return {
    open: function (E) {
      S = { path: E.path, saved: E.text, ro: E.ro }; path.textContent = E.path; ta.value = E.text; status.textContent = E.status || "";
      ta.setAttribute("aria-label", "Editing " + E.path + " in nano" + (E.ro ? ", which you can't write to as yourself" : "") + ". Ctrl+O writes it out, Ctrl+X leaves.");
      box.setAttribute("aria-label", "nano, editing " + E.path);
      paint(); hideAsk(); t.line.hidden = true; t.out.hidden = true; t.node.classList.add("editing"); t.node.scrollTop = 0; t.node.appendChild(box); ta.focus({ preventScroll: true }); ta.setSelectionRange(0, 0); ta.scrollTop = 0;
    },
    close: close, isOpen: function () { return !!S; }
  };
}

function pagePane(id, key, ctx, rerender) {
  const T = ctx.T, P = page(T.sim, id, key, { url: browserAt[id] }), x = T.sim.d[id];
  const pane = el("div", { class: "pane" });
  if (id === "router" && key !== "physical") pane.appendChild(el("p", { class: "addr" }, "Router admin page · http://" + x.lan.ip + " · signed in as admin" + (x.admin && x.admin.gen === 1 ? ", with the password on the router's label" : "")));
  if (id === "modem" && key === "status") pane.appendChild(el("p", { class: "addr" }, "The modem's own page · http://192.168.100.1"));
  if (id === "camera" && key === "web") pane.appendChild(el("p", { class: "addr" }, "The camera's own page"));
  if (P.kind === "rows") {
    const tb = el("tbody");
    P.rows.forEach(function (r) { tb.appendChild(el("tr", null, el("th", { scope: "row" }, r[0]), el("td", null, r[1]))); });
    pane.appendChild(el("table", { class: "kv" }, tb));
    if (P.log) { pane.appendChild(el("p", { class: "note" }, "Event log")); pane.appendChild(el("div", { class: "log" }, P.log.join("\n"))); pane.lastChild.style.whiteSpace = "pre-wrap"; }
    if (P.ipForm) pane.appendChild(ipForm(id, P.ipForm, ctx, rerender));
    if (P.speedTest) pane.appendChild(button(id, "speed", "Run a speed test", ctx, rerender, function () { const r = ctx.act({ t: "speed", dev: id }); const x = r && r.result; return x && x.ok ? "Speed test: " + x.down + " Mb/s down, " + x.up + " Mb/s up (the plan is " + x.plan + " Mb/s)." : "Speed test: can't reach the test server."; }));
    if (P.networks) pane.appendChild(networksList(id, P, ctx, rerender));
    if (P.radio) pane.appendChild(button(id, "radio", P.radio.on ? "Turn Wi-Fi off" : "Turn Wi-Fi on", ctx, rerender, function () { const r = ctx.act({ t: "radio", dev: id, on: !P.radio.on }); const x = r && r.result; return !x || !x.ok ? "No change." : x.on ? "Wi-Fi on: it joins a network it knows, if it hears one." : "Wi-Fi off: the phone is on mobile data, out on the internet."; }));   /* the manager's phone (SB-J5) */
    if (P.heard) pane.appendChild(heardList(id, P, ctx, rerender));
    if (P.admin) pane.appendChild(button(id, "admin", "Change the admin password", ctx, rerender, function () { const r = ctx.act({ t: "router", page: "admin", values: { newPassword: true } }); return r && r.result && r.result.ok ? "Saved: a new admin password for the router's pages, written down for the client. The one on the label no longer opens them." : "Not saved."; }));
    if (P.join) pane.appendChild(button(id, "join", "Join " + P.join + " (enter the password)", ctx, rerender, function () { const r = ctx.act({ t: "join", dev: id }); const f = r && r.facts; return f && f.ap ? "Joined " + P.join + ": address " + f.ip + ". Internet: " + (f.internet ? "OK" : "none") + "." : "Couldn't join " + P.join + "."; }));
    else if (said[id] && said[id].join) pane.appendChild(el("p", { class: "res", role: "status" }, said[id].join));   /* joined: the button goes, what happened stays */
    if (P.reenter) pane.appendChild(button(id, "reenter", "Re-enter the Wi-Fi password", ctx, rerender, function () { const r = ctx.act({ t: "join", dev: id }); const f = r && r.facts; return f && f.ap ? "Joined with the new password: address " + f.ip + ". Internet: " + (f.internet ? "OK" : "none") + "." : "Still can't join."; }));
    if (P.rejoin) pane.appendChild(button(id, "rejoin", "Turn Wi-Fi off and on", ctx, rerender, function () { const r = ctx.act({ t: "rejoin", dev: id }); const f = r && r.facts; return f && f.ip ? "Rejoined the Wi-Fi: address " + f.ip + (f.apipa ? " (no address came; it gave itself this one)" : "") + ". Internet: " + (f.internet ? "OK" : "none") + "." : "Can't see the Wi-Fi network."; }));
    if (P.cameraApp) pane.appendChild(button(id, "camera", "Open the camera app on mobile data", ctx, rerender, function () { const r = ctx.act({ t: "outside", port: 8443 }); const x = r && r.result; return x && x.ok ? "Camera app: connected. The porch camera's picture comes up." : "Camera app: can't connect to the camera" + (x && x.why === "refused" ? " (the connection was refused)" : x && x.why === "nobody" ? " (nothing answered)" : "") + "."; }));
  } else if (P.kind === "printers") {
    pane.appendChild(el("table", { class: "kv" }, el("tbody", null, el("tr", null, el("th", { scope: "row" }, "Printer"), el("td", null, P.name)), el("tr", null, el("th", { scope: "row" }, "Printer port (its address)"), el("td", null, P.port)))));
    pane.appendChild(button(id, "print", "Print a test page", ctx, rerender, function () { const r = ctx.act({ t: "print" }); const x = r && r.result; return x && x.ok ? "Test page sent to " + x.port + (x.slow ? ": it printed, but slowly: the page took over a minute to come out." : ": it printed.") : "Test page sent to " + (x && x.port) + ": nothing printed. Windows says the printer is offline."; }));
    const msg = el("p", { class: "msg", role: "status" });
    const f = el("form", { class: "devform", novalidate: true, style: "margin-top:12px" }, el("fieldset", null, el("legend", null, "Change the printer port"), field("Printer's IP address", "port", P.port), el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Save"))), msg);
    f.addEventListener("submit", function (e) { e.preventDefault(); const r = ctx.act({ t: "pcprinter", ip: new FormData(f).get("port") }); if (r && r.result && r.result.ok) { ctx.flash = "Saved: the office printer is now at " + new FormData(f).get("port") + "."; rerender(); } else { msg.className = "msg err"; msg.textContent = "Not saved: " + ((r && r.result && r.result.errs) || []).join(". ") + "."; } });
    if (ctx.flash) { msg.className = "msg ok"; msg.textContent = ctx.flash; ctx.flash = null; }
    pane.appendChild(f);
  } else if (P.kind === "table") {
    const head = el("tr"); P.head.forEach(function (h) { head.appendChild(el("th", { scope: "col" }, h)); });
    const tb = el("tbody"); P.rows.forEach(function (r) { tb.appendChild(el("tr", null, el("td", null, r[0]), el("td", { class: "mono" }, r[1]), el("td", { class: "mono" }, r[2]), el("td", null, r[3] !== "DHCP" || !P.reserve ? r[3] : el("button", { type: "button", class: "btn ghost small", "aria-label": "Reserve " + r[2] + " for " + r[0], onclick: function () { const x = ctx.act({ t: "router", page: "reservation-add", values: { name: r[0], mac: r[1], ip: r[2] } }); ctx.flash = x && x.result && x.result.ok ? "Reserved " + r[2] + " for " + r[0] + "." : "Not reserved."; rerender(); } }, "Reserve")))); });
    pane.appendChild(el("table", { class: "grid" }, el("thead", null, head), tb));
    if (P.note) pane.appendChild(el("p", { class: "note" }, P.note));
    if (P.reserve) pane.appendChild(reservations(P, ctx, rerender));
  } else if (P.kind === "lights") {
    const ul = el("ul", { class: "leds" });
    P.lights.forEach(function (L) { ul.appendChild(el("li", null, el("span", { class: "led " + L.state, "aria-hidden": "true" }), el("b", null, L.name), el("span", null, L.text, el("span", { class: "mean" }, " · " + L.mean)))); });
    pane.appendChild(ul);
  } else if (P.kind === "lights-ports") {
    const ul = el("ul", { class: "leds" });
    if (P.lights) P.lights.forEach(function (L) { ul.appendChild(el("li", null, el("span", { class: "led " + L.state, "aria-hidden": "true" }), el("b", null, L.name), el("span", null, L.text, el("span", { class: "mean" }, " · " + L.mean)))); });   /* a managed switch's own lights first */
    P.ports.forEach(function (p) { ul.appendChild(el("li", null, el("span", { class: "led " + (p.up ? (p.speed === 1000 || P.lights ? "on" : "amber") : "off"), "aria-hidden": "true" }), el("b", null, "Port " + p.port), el("span", null, p.state, p.who ? el("span", { class: "mean" }, " · cable to " + p.who) : null))); });   /* a managed switch's port lights are green at any speed */
    if (P.lights && !P.ports.length) ul.appendChild(el("li", null, el("span", { class: "led off", "aria-hidden": "true" }), el("b", null, "Ports 1 to 24"), el("span", null, "off (nothing plugged in)")));
    pane.appendChild(ul);
    pane.appendChild(el("p", { class: "note" }, P.note));
  } else if (P.kind === "form" && P.form === "router-dhcp") pane.appendChild(dhcpForm(P.values, ctx, rerender));
  else if (P.kind === "form" && P.form === "router-wifi") pane.appendChild(wifiForm(P.values, ctx, rerender));
  else if (P.kind === "form" && P.form === "router-forward") pane.appendChild(forwardForm(P, ctx, rerender));
  else if (P.kind === "form" && P.form === "printer") pane.appendChild(printerForm(P, ctx, rerender));
  else if (P.kind === "form" && P.form === "rogue") pane.appendChild(rogueForm(P, ctx, rerender));
  else if (P.kind === "form" && P.form === "vpn-client") pane.appendChild(vpnForm(P, ctx, rerender));
  else if (P.kind === "physical") pane.appendChild(physicalPane(id, P, ctx, rerender));
  else if (P.kind === "tftp") pane.appendChild(tftpPane(id, P, ctx, rerender));
  else if (P.kind === "browser") pane.appendChild(browserPane(id, P, ctx, rerender));
  return pane;
}

/* a business PC's web browser: the address bar, then the page, or the browser's own words for why there's none */
const browserAt = {};        /* device id -> the address last opened in its browser */
function browserPane(id, P, ctx, rerender) {
  const wrap = el("div", { class: "browser" });
  const f = el("form", { class: "devform", novalidate: true }, el("div", { class: "urlbar" }, field("Address", "url", P.url, { inputmode: "url", spellcheck: "false" }), el("button", { class: "btn", type: "submit" }, "Go")));
  f.addEventListener("submit", function (e) { e.preventDefault(); browserAt[id] = String(new FormData(f).get("url") || "").trim(); rerender(); });
  wrap.appendChild(f);
  if (ctx.flash && P.status !== "ap" && P.status !== "cam") { wrap.appendChild(el("p", { class: "msg ok", role: "status" }, ctx.flash)); ctx.flash = null; }   /* a camera moved to its new address: what was saved, over the page it left behind */
  if (P.status === "blank") wrap.appendChild(el("p", { class: "note" }, "Type an address and press Go. A device with a web page of its own shows it here."));
  else if (P.status === "ap") wrap.appendChild(apPage(P, ctx, rerender));
  else if (P.status === "cam") wrap.appendChild(camPage(P, ctx, rerender));
  else wrap.appendChild(el("div", { class: "nopage", role: "status" }, el("h3", null, P.head), el("p", null, P.text), el("p", { class: "code" }, P.code)));
  return wrap;
}
/* the ceiling access point's own page: what it is, the networks it broadcasts (each on its VLAN), and adding or changing one */
function apPage(P, ctx, rerender) {
  const box = el("div", { class: "webpage" }, el("p", { class: "addr" }, P.title + " · " + P.shown));
  const tb = el("tbody"); P.rows.forEach(function (r) { tb.appendChild(el("tr", null, el("th", { scope: "row" }, r[0]), el("td", null, r[1]))); });
  box.appendChild(el("table", { class: "kv" }, tb));
  box.appendChild(el("h3", { style: "margin-top:12px" }, "Wireless networks"));
  if (!P.networks.length) box.appendChild(el("p", { class: "note" }, "None: this access point isn't broadcasting any network yet."));
  else {
    const rows = el("tbody");
    P.networks.forEach(function (n) {
      rows.appendChild(el("tr", null, el("td", null, n.ssid), el("td", null, n.sec === "Open" ? "Open (no password)" : n.sec), el("td", null, n.vlan ? "VLAN " + n.vlan : "None: untagged, on the access point's own network"),
        el("td", null, el("button", { type: "button", class: "btn ghost small", "aria-label": "Remove the network " + n.ssid, onclick: function () { const x = ctx.act({ t: "apnet", dev: P.dev, remove: n.ssid }); ctx.flash = x && x.result && x.result.ok ? "Removed " + n.ssid + ": it isn't broadcast any more." : "Not removed."; rerender(); } }, "Remove"))));
    });
    box.appendChild(el("table", { class: "grid" }, el("thead", null, el("tr", null, el("th", { scope: "col" }, "Name (SSID)"), el("th", { scope: "col" }, "Security"), el("th", { scope: "col" }, "VLAN tag"), el("th", { scope: "col" }, ""))), rows));
  }
  const sec = el("select", { name: "sec" }); [["", "Choose the security"], ["WPA2-Personal", "WPA2-Personal"], ["WPA2/WPA3-Personal", "WPA2/WPA3-Personal (transition)"], ["WPA3-Personal", "WPA3-Personal"], ["Open", "Open (no password)"]].forEach(function (o) { sec.appendChild(el("option", { value: o[0] }, o[1])); });
  const msg = el("p", { class: "msg", role: "status" });
  const f = el("form", { class: "devform", novalidate: true, style: "margin-top:12px" }, el("fieldset", null, el("legend", null, "Add or change a network"),
    el("div", { class: "row2" }, field("Name (SSID)", "ssid", "", { inputmode: "text", spellcheck: "false" }), el("label", { class: "f" }, "Security", sec)),
    el("div", { class: "row2" }, field("Password", "psk", "", { inputmode: "text", spellcheck: "false" }), field("VLAN tag (blank: untagged)", "vlan", "", { inputmode: "numeric" })),
    el("p", { class: "note", style: "margin:0" }, "A name already in the list is changed, not added. Up to four networks."),
    el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Save"))), msg);
  f.addEventListener("submit", function (e) {
    e.preventDefault(); const d = new FormData(f), t = function (k) { return String(d.get(k) || ""); };
    const x = ctx.act({ t: "apnet", dev: P.dev, net: { ssid: t("ssid"), sec: t("sec"), psk: t("psk"), vlan: t("vlan").trim() } });
    if (x && x.result && x.result.ok) { ctx.flash = "Saved: " + x.result.ssid + " is broadcasting" + (t("vlan").trim() ? ", tagged VLAN " + t("vlan").trim() : ", untagged") + "."; rerender(); }
    else { msg.className = "msg err"; msg.textContent = "Not saved: " + ((x && x.result && x.result.errs) || []).join(". ") + "."; }
  });
  if (ctx.flash) { msg.className = "msg ok"; msg.textContent = ctx.flash; ctx.flash = null; }
  box.appendChild(f);
  return box;
}
/* a dome camera's own page (SB-J5): its live picture, what it is, and its network settings. Reached from outside (the manager's phone,
   through a port forward) the settings are shown, not changed: a change there would cut off the page it's on */
function camPage(P, ctx, rerender) {
  const box = el("div", { class: "webpage" }, el("p", { class: "addr" }, P.title + " · " + P.shown));
  box.appendChild(liveView(P.live));
  const tb = el("tbody"); P.rows.forEach(function (r) { tb.appendChild(el("tr", null, el("th", { scope: "row" }, r[0]), el("td", null, r[1]))); });
  box.appendChild(el("table", { class: "kv" }, tb));
  const v = P.net, msg = el("p", { class: "msg", role: "status" });
  if (P.remote) {
    box.appendChild(el("h3", { style: "margin-top:12px" }, "Network"));
    box.appendChild(el("table", { class: "kv" }, el("tbody", null, el("tr", null, el("th", { scope: "row" }, "Addressing"), el("td", null, v.mode === "static" ? "Fixed" : "DHCP")), el("tr", null, el("th", { scope: "row" }, "Subnet mask"), el("td", null, v.mask || "--")), el("tr", null, el("th", { scope: "row" }, "Gateway"), el("td", null, v.gw || "--")))));
    box.appendChild(el("p", { class: "note" }, "Reached from outside, through the business's router: settings are changed from inside the business."));
    return box;
  }
  const f = el("form", { class: "devform", novalidate: true, style: "margin-top:12px" });
  f.appendChild(el("fieldset", null, el("legend", null, "Network settings (IPv4)"), el("div", { class: "radio" }, radio("mode", "dhcp", v.mode !== "static", "DHCP"), radio("mode", "static", v.mode === "static", "Fixed (static)")),
    el("div", { class: "row2" }, field("IP address", "ip", v.ip), field("Subnet mask", "mask", v.mask)), el("div", { class: "row2" }, field("Gateway", "gw", v.gw), field("DNS server", "dns", v.dns))));
  f.appendChild(el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Save")));
  f.appendChild(msg);
  f.addEventListener("submit", function (e) {
    e.preventDefault(); const d = new FormData(f), t = function (k) { return String(d.get(k) || "").trim(); };
    const values = d.get("mode") === "static" ? { mode: "static", ip: t("ip"), mask: t("mask"), gw: t("gw"), dns: [t("dns")] } : { mode: "dhcp" };
    const x = ctx.act({ t: "client", dev: P.dev, values: values });
    if (x && x.result && x.result.ok) { const moved = values.mode !== "static" || values.ip !== v.ip; ctx.flash = "Saved. " + P.live.tag + (values.mode === "static" ? " now has the fixed address " + values.ip : " asks the network for an address") + (moved ? ": this page was at " + v.ip + ", so it's gone from here. Open its new address to reach it again." : "."); rerender(); }
    else { msg.className = "msg err"; msg.textContent = "Not saved: " + ((x && x.result && x.result.errs) || []).join(". ") + "."; }
  });
  if (ctx.flash) { msg.className = "msg ok"; msg.textContent = ctx.flash; ctx.flash = null; }
  box.appendChild(f);
  return box;
}
/* the camera's live picture, as its page shows it: greyscale, its name and LIVE on a black band over the top. Drawn, not a photo */
function liveView(L) {
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 320 180"); svg.setAttribute("class", "live"); svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Live picture from " + L.tag + ": " + (L.mount === "ceiling" ? "looking down over " + L.where.toLowerCase() + ", chairs along the walls, the door to the street at the far side" : "looking out and down at the back door, the step outside it and the path to the gate") + ".");
  const scene = L.mount === "ceiling"
    ? '<rect width="320" height="180" fill="#5d5f62"/><ellipse cx="160" cy="112" rx="190" ry="112" fill="#77797c"/>' +
      [0, 1, 2, 3, 4].map(function (i) { return '<rect x="' + (40 + i * 52) + '" y="138" width="34" height="26" rx="4" fill="#3c3e41"/><rect x="' + (42 + i * 52) + '" y="132" width="30" height="8" rx="3" fill="#2f3134"/>'; }).join("") +
      [0, 1, 2].map(function (i) { return '<rect x="14" y="' + (58 + i * 30) + '" width="24" height="22" rx="4" fill="#3c3e41"/><rect x="282" y="' + (58 + i * 30) + '" width="24" height="22" rx="4" fill="#3c3e41"/>'; }).join("") +
      '<rect x="128" y="34" width="64" height="34" fill="#9a9c9f"/><rect x="132" y="38" width="56" height="30" fill="#c9cacc"/><rect x="118" y="88" width="84" height="26" rx="10" fill="#4a4c4f"/>'
    : '<rect width="320" height="180" fill="#6a6c6f"/><polygon points="0,180 0,120 320,120 320,180" fill="#4f5154"/><rect x="104" y="20" width="112" height="112" fill="#3b3d40"/><rect x="112" y="28" width="96" height="104" fill="#808285"/>' +
      '<circle cx="196" cy="82" r="4" fill="#d6d7d9"/><polygon points="88,132 232,132 252,150 68,150" fill="#909295"/><polygon points="150,150 170,150 200,180 120,180" fill="#a4a6a9"/><rect x="250" y="88" width="34" height="46" rx="3" fill="#2f3134"/>';
  svg.innerHTML = scene + '<rect width="320" height="28" fill="#000"/><text x="8" y="18" font-size="12" style="color:#fff">' + L.tag + ' · ' + String(L.where).replace(/[<&>]/g, "") + '</text><rect x="258" y="2" width="58" height="24" fill="#fff"/><text x="287" y="18" font-size="11" text-anchor="middle" font-weight="700" textLength="36" lengthAdjust="spacingAndGlyphs" style="color:#000">LIVE</text>';   /* painted in currentColor, as the diagrams' text is: the AAA check reads the colour and can hide it. LIVE is held to 36 units on a plate with room round it, so a wider font (easier reading) never takes it over the plate's edge onto the black band: at 44 by 15 it measured 6.33:1 on a phone with easier reading on (1 November 2026) */
  return svg;
}
/* a phone at the business: the networks it hears, each joined by name with the password typed in */
function heardList(id, P, ctx, rerender) {
  said[id] = said[id] || {};
  const wrap = el("div", { style: "margin-top:12px" }, el("h3", null, "Networks it hears"));
  if (!P.heard.length) wrap.appendChild(el("p", { class: "note" }, "None: no Wi-Fi network reaches it here."));
  const ul = el("ul", { class: "cabs" });
  P.heard.forEach(function (n) {
    const li = el("li", null, el("p", { class: "nm" }, n.ssid), el("p", { style: "margin:0 0 6px" }, (n.open ? "Open: no password" : "Secured (" + n.sec + ")") + " · signal " + n.signal + "%" + (n.now ? " · connected" : "")));
    if (!n.now) {
      const pw = n.open ? null : el("input", { type: "text", name: "pass", autocomplete: "off", spellcheck: "false" });
      const f = el("form", { class: "devform", novalidate: true }, pw ? el("label", { class: "f" }, "Password for " + n.ssid, pw) : null, el("div", { class: "acts" }, el("button", { class: "btn ghost small", type: "submit" }, "Join " + n.ssid)));
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        const r = ctx.act(n.open ? { t: "joinssid", dev: id, ssid: n.ssid } : { t: "joinssid", dev: id, ssid: n.ssid, pass: pw.value }), fx = r && r.facts, why = page(ctx.T.sim, id, "wifi").facts.reason;
        said[id].heard = "Join " + n.ssid + ": " + (fx && fx.ap ? "joined, address " + fx.ip + (fx.apipa ? " (no address came; it gave itself this one)" : "") + ". Internet: " + (fx.internet ? "OK" : "none") + "." : why === "auth" ? "it didn't join: the password was refused." : why === "security" ? "it didn't join: this phone can't use that network's security." : "it didn't join.");
        rerender();
      });
      li.appendChild(f);
    }
    ul.appendChild(li);
  });
  wrap.appendChild(ul);
  const res = el("p", { class: "res", role: "status" }); if (said[id].heard) res.textContent = said[id].heard; else res.hidden = true;
  wrap.appendChild(res);
  return wrap;
}

/* your laptop's TFTP server: start or stop it, what it listens on, and the files it has been sent (each one opens to read) */
const tftpView = {};         /* device id -> the name of the file open for reading */
function tftpPane(id, P, ctx, rerender) {
  const wrap = el("div", { class: "tftp" });
  const where = !P.on ? "Nothing: the server is stopped" : P.addr ? P.addr + ", UDP port 69 (Ethernet)" : !P.linked ? "No network: Ethernet has no link" : P.apipa ? "No address from the network (Ethernet gave itself a 169.254 address)" : "No address yet";
  wrap.appendChild(el("table", { class: "kv" }, el("tbody", null,
    el("tr", null, el("th", { scope: "row" }, "Server"), el("td", null, P.on ? "Running" : "Stopped")),
    el("tr", null, el("th", { scope: "row" }, "Listening on"), el("td", null, where)),
    el("tr", null, el("th", { scope: "row" }, "Its folder"), el("td", { class: "mono" }, P.root)))));
  wrap.appendChild(button(id, "tftp", P.on ? "Stop the TFTP server" : "Start the TFTP server", ctx, rerender, function () { const r = ctx.act({ t: "tftp", dev: id, on: !P.on }); return r && r.result && r.result.on ? "Started: it takes files sent to this laptop's address." : "Stopped: nothing can send it files now."; }));
  wrap.appendChild(el("h3", { class: "sub" }, "Files received"));
  if (!P.files.length) wrap.appendChild(el("p", { class: "note" }, "None yet."));
  else {
    const ul = el("ul", { class: "tfiles" });   /* a list, not a table: it fits a phone's width */
    P.files.forEach(function (f) {
      const open = tftpView[id] === f.name;
      ul.appendChild(el("li", null, el("b", { class: "mono" }, f.name), el("span", null, f.bytes.toLocaleString("en-US") + " bytes, sent from " + f.from),
        el("button", { type: "button", class: "btn ghost small", "aria-expanded": String(open), "aria-label": (open ? "Close " : "Read ") + f.name, onclick: function () { tftpView[id] = open ? null : f.name; rerender(); } }, open ? "Close" : "Read")));
    });
    wrap.appendChild(ul);
    const f = P.files.find(function (x) { return x.name === tftpView[id]; });
    if (f) { const pre = el("pre"); pre.textContent = f.text; wrap.appendChild(el("div", { class: "tftpfile", tabindex: "0", role: "region", "aria-label": "The file " + f.name }, pre)); }   /* the box scrolls, the file inside it: as the terminals do */
  }
  if (P.log.length) { wrap.appendChild(el("p", { class: "note" }, "Server log")); const lg = el("div", { class: "log" }, P.log.join("\n")); lg.style.whiteSpace = "pre-wrap"; wrap.appendChild(lg); }
  return wrap;
}

function radio(name, value, checked, text) { const i = el("input", { type: "radio", name: name, value: value }); i.checked = !!checked; return el("label", { class: "radio" }, i, text); }
function field(label, name, value, attrs) { const i = el("input", Object.assign({ type: "text", name: name, value: value == null ? "" : value, inputmode: "decimal", autocomplete: "off" }, attrs || {})); return el("label", { class: "f" }, label, i); }

function dhcpForm(v, ctx, rerender) {
  const msg = el("p", { class: "msg", role: "status" });
  const f = el("form", { class: "devform", novalidate: true });
  f.appendChild(el("fieldset", null, el("legend", null, "LAN"), el("div", { class: "row2" }, field("Router address", "lanIp", v.lanIp, { readonly: true }), field("Subnet mask", "mask", v.mask, { readonly: true }))));
  f.appendChild(el("fieldset", null, el("legend", null, "DHCP server"), el("div", { class: "radio" }, radio("on", "1", v.on, "On"), radio("on", "0", !v.on, "Off")),
    el("div", { class: "row2" }, field("Start address", "start", v.start), field("End address", "end", v.end)), field("Lease time (hours)", "leaseH", v.leaseH, { inputmode: "numeric" })));
  f.appendChild(el("fieldset", null, el("legend", null, "DNS servers handed out"), radio("dnsMode", "router", v.dnsMode === "router", "The router itself (it passes questions to the provider)"), radio("dnsMode", "manual", v.dnsMode === "manual", "These servers:"),
    el("div", { class: "row2" }, field("Primary DNS", "dns1", v.dns1), field("Secondary DNS", "dns2", v.dns2))));
  f.appendChild(el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Save")));
  f.appendChild(msg);
  f.addEventListener("submit", function (e) {
    e.preventDefault();
    const d = new FormData(f);
    const values = { on: d.get("on") === "1", start: d.get("start"), end: d.get("end"), leaseH: d.get("leaseH"), dnsMode: d.get("dnsMode"), dns1: d.get("dns1"), dns2: d.get("dns2") };
    const r = ctx.act({ t: "router", page: "dhcp", values: values });
    const res = r && r.result;
    if (res && res.ok) { ctx.flash = "Saved. Devices pick up DHCP changes the next time they ask for an address."; rerender(); }
    else { msg.className = "msg err"; msg.textContent = "Not saved: " + ((res && res.errs) || ["check the fields"]).join(". ") + "."; }
  });
  if (ctx.flash) { msg.className = "msg ok"; msg.textContent = ctx.flash; ctx.flash = null; }
  return f;
}

function wifiForm(v, ctx, rerender) {
  const msg = el("p", { class: "msg", role: "status" });
  const f = el("form", { class: "devform", novalidate: true });
  const s24 = el("select", { name: "ch24" }); [["auto", "Auto (now " + v.ch24now + ")"]].concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (c) { return [String(c), String(c)]; })).forEach(function (o) { const op = el("option", { value: o[0] }, o[1]); if (o[0] === v.ch24) op.selected = true; s24.appendChild(op); });
  const sec = el("select", { name: "sec" }); [["WPA2-Personal", "WPA2-Personal"], ["WPA2/WPA3-Personal", "WPA2/WPA3-Personal (transition)"], ["WPA3-Personal", "WPA3-Personal"]].forEach(function (o) { const op = el("option", { value: o[0] }, o[1]); if (o[0] === v.sec) op.selected = true; sec.appendChild(op); });
  const s5 = el("select", { name: "ch5" }); [36, 40, 44, 48, 149, 153, 157, 161].forEach(function (c) { const op = el("option", { value: String(c) }, String(c)); if (String(c) === v.ch5) op.selected = true; s5.appendChild(op); });
  f.appendChild(el("fieldset", null, el("legend", null, "Network"), field("Network name (SSID)", "ssid", v.ssid, { readonly: !v.rename, inputmode: "text", maxlength: "32" }), el("label", { class: "f" }, "Security", sec), field("Password", "pw", "••••••••••", { readonly: true, inputmode: "text", "aria-label": "Password, covered" })));
  if (v.factory) f.appendChild(el("p", { class: "note" }, "The Wi-Fi password is the one printed on the router's label."));
  if (v.bssids) f.appendChild(el("p", { class: "note" }, "This router's radios (BSSIDs): " + v.bssids.map(function (b) { return b[0] + " " + b[1]; }).join(", ")));
  f.appendChild(el("fieldset", null, el("legend", null, "Channels"), el("div", { class: "row2" }, el("label", { class: "f" }, "2.4 GHz channel", s24), el("label", { class: "f" }, "5 GHz channel", s5))));
  f.appendChild(el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Save")));
  f.appendChild(msg);
  f.addEventListener("submit", function (e) {
    e.preventDefault();
    const d = new FormData(f);
    const values = { ch24: d.get("ch24"), ch5: d.get("ch5"), sec: d.get("sec") };
    if (v.rename && String(d.get("ssid") || "").trim() !== v.ssid) values.ssid = d.get("ssid");   /* a new name only when it was changed: the same name saved again moves nobody */
    const r = ctx.act({ t: "router", page: "wifi", values: values });
    if (r && r.result && r.result.ok) { ctx.flash = "Saved. Wi-Fi devices reconnect with the new settings within a few seconds."; rerender(); }
    else { msg.className = "msg err"; msg.textContent = "Not saved: " + ((r && r.result && r.result.errs) || []).join(". ") + "."; }
  });
  if (ctx.flash) { msg.className = "msg ok"; msg.textContent = ctx.flash; ctx.flash = null; }
  const pw = el("div", { class: "acts", style: "margin-top:10px" }, el("button", { type: "button", class: "btn ghost small", onclick: function () { const r = ctx.act({ t: "router", page: "wifi", values: { newPassword: true } }); if (r && r.result && r.result.ok) { ctx.flash = "Saved: a new Wi-Fi password. Every Wi-Fi device has to be given it again."; rerender(); } } }, "Change the Wi-Fi password"),
    v.client ? el("button", { type: "button", class: "btn ghost small", onclick: function () { const r = ctx.act({ t: "router", page: "wifi", values: { clientPassword: true } }); if (r && r.result && r.result.ok) { ctx.flash = "Saved: the Wi-Fi password is now the client's own, from the card on the fridge."; rerender(); } } }, "Type in the client's Wi-Fi password (the card on the fridge)") : null);
  return el("div", null, f, pw, v.changed ? el("p", { class: "note" }, "The Wi-Fi password was changed today.") : null, v.guest ? guestForm(v.guest, ctx, rerender) : null);
}
/* build mode: the router's guest network, its own name and password, on its own subnet, kept off the home network or not */
function guestForm(g, ctx, rerender) {
  const msg = el("p", { class: "msg", role: "status" });
  const iso = el("input", { type: "checkbox", name: "isolate" }); iso.checked = !!g.isolate;
  const f = el("form", { class: "devform", novalidate: true, style: "margin-top:14px" }, el("fieldset", null, el("legend", null, "Guest network"),
    el("div", { class: "radio" }, radio("gon", "1", g.on, "On"), radio("gon", "0", !g.on, "Off")),
    field("Guest network name (SSID)", "gssid", g.ssid, { inputmode: "text", maxlength: "32" }),
    el("label", { class: "radio" }, iso, "Keep guests off the home network (they get the internet only)"),
    el("p", { class: "note", style: "margin:0" }, "Guests get addresses on their own subnet, " + g.subnet + ". " + (g.on ? (g.open ? "No password yet: anyone in range can join." : "It has a password of its own.") : "")),
    el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Save the guest network"))), msg);
  f.addEventListener("submit", function (e) {
    e.preventDefault(); const d = new FormData(f);
    const x = ctx.act({ t: "router", page: "guest", values: { on: d.get("gon") === "1", ssid: d.get("gssid"), isolate: iso.checked } });
    if (x && x.result && x.result.ok) { ctx.flash2 = "Saved the guest network."; rerender(); } else { msg.className = "msg err"; msg.textContent = "Not saved: " + ((x && x.result && x.result.errs) || []).join(". ") + "."; }
  });
  if (ctx.flash2) { msg.className = "msg ok"; msg.textContent = ctx.flash2; ctx.flash2 = null; }
  const pw = el("div", { class: "acts", style: "margin-top:8px" }, el("button", { type: "button", class: "btn ghost small", onclick: function () { const r = ctx.act({ t: "router", page: "guest", values: { newPassword: true } }); if (r && r.result && r.result.ok) { ctx.flash2 = "Saved: a password for the guest network, its own, written on a card for the client's visitors."; rerender(); } } }, "Set a guest password"));
  return el("div", null, f, pw);
}

/* "Office PC" reads "office PC" mid-sentence; "IP camera" stays as it is */
function lowerFirst(s) { return /^[A-Z][a-z]+(\s|$)/.test(s) ? s[0].toLowerCase() + s.slice(1) : s; }
const ACT_TEXT = { look: "Look at the plug", reseat: "Reseat the plug", unplug: "Unplug it", test: "Test with the cable tester", replace: "Swap in a new cable", crossover: "Swap in a crossover cable", tighten: "Tighten the connector", tone: "Put the tone generator on it", polarity: "Swap the LC pair over at this end" };
function physicalPane(id, P, ctx, rerender) {
  const wrap = el("div", { class: "phys" });
  const S = physicalState(ctx.T.sim, id);
  if (S) wrap.appendChild(modelFigure(S, P));
  else if (P.noModel) wrap.appendChild(el("p", { class: "note" }, P.noModel));   /* a device whose model waits for photographs (a rack server) says so */
  const ul = el("ul", { class: "cabs" });
  physLog[id] = physLog[id] || {};
  P.cables.forEach(function (c) {
    const key = c.cable + ":" + c.end;
    const res = el("p", { class: "res", role: "status" }); if (physLog[id][key]) res.textContent = physLog[id][key]; else res.hidden = true;
    const acts = el("div", { class: "acts" });
    c.acts.forEach(function (a) {
      if (a === "repatch") {   /* a patch cord in the panel's front: moved to another port */
        const sel = el("select", { id: "rp-" + c.cable, "aria-label": "Port to move this cord to" }); (P.freePorts || []).forEach(function (p) { sel.appendChild(el("option", { value: p }, "Port " + p)); });
        acts.appendChild(el("span", { class: "repatch" }, el("label", { for: "rp-" + c.cable }, "Move this cord to "), sel, el("button", { type: "button", class: "btn ghost small", onclick: function () {
          const r = ctx.act({ t: "repatch", cable: c.cable, port: sel.value }); physLog[id][key] = "Move the cord: " + (r ? r.text : ""); rerender();
        } }, "Move the cord")));
        return;
      }
      const label = (c.labels && c.labels[a]) || (c.cable === "c-coax" && a === "look" ? "Look at the connector" : ACT_TEXT[a]);
      acts.appendChild(el("button", { type: "button", class: "btn ghost small", onclick: function () {
        const r = ctx.act(a === "test" || a === "replace" || a === "crossover" || a === "tone" || a === "polarity" ? { t: a, cable: c.cable } : { t: a, cable: c.cable, end: c.end });
        physLog[id][key] = label + ": " + (r ? r.text : ""); rerender();
      } }, label));
    });
    ul.appendChild(el("li", null, el("p", { class: "nm" }, c.name), acts, res));
  });
  if (P.cabinet) {   /* the closet cabinet (SB-J6): its door, its lock and its key, as they are, and the hands-on actions; a refusal says why */
    const K = P.cabinet, cr = el("p", { class: "res", role: "status" }); if (physLog[id]["cab"]) cr.textContent = physLog[id]["cab"]; else cr.hidden = true;
    const row = function (k, v) { return el("tr", null, el("th", { scope: "row" }, k), el("td", null, v)); };
    const doIt = function (values, said) { const r = ctx.act({ t: "cabinet", values: values }), x = r && r.result; physLog[id]["cab"] = x && x.ok ? said : x && x.errs ? x.errs[0] + "." : "Nothing changed."; rerender(); };
    const b = function (text, values, said) { return el("button", { type: "button", class: "btn ghost small", onclick: function () { doIt(values, said); } }, text); };
    wrap.appendChild(el("table", { class: "kv" }, el("tbody", null, row("Door", K.open ? "Standing open" : "Shut"), row("Lock", K.locked ? "Locked" : "Not locked"), row("Key", K.key ? "In the lock" : "Taken out: you have it"), row("Inside", K.holds.join(", ")))));
    wrap.appendChild(el("div", { class: "acts", style: "margin-top:10px" },
      b(K.open ? "Shut the door" : "Open the door", { open: !K.open }, K.open ? "Shut the door." : "Opened the door: what's inside can be reached."),
      b(K.locked ? "Unlock it" : "Lock it", { locked: !K.locked }, K.locked ? "Unlocked it: the keyway turned back." : "Locked it: the keyway turned across."),
      b(K.key ? "Take the key out" : "Put the key in", { key: !K.key }, K.key ? "Took the key out: you have it." : "Put the key back in the lock.")));
    wrap.appendChild(cr);
  } else if (P.cables.length) wrap.appendChild(ul); else wrap.appendChild(el("p", { class: "note" }, P.gone ? "Taken away: it's off the network, with nothing of it plugged in." : "No cables: this device is on Wi-Fi."));
  if (P.sfp && P.sfp.length) {   /* the switch's SFP modules (SO-10): each one, and the other kind of 1 Gb/s module from the van */
    const sr = el("p", { class: "res", role: "status" }); if (physLog[id]["sfp"]) sr.textContent = physLog[id]["sfp"]; else sr.hidden = true;
    P.sfp.forEach(function (m) {
      wrap.appendChild(el("div", { class: "acts", style: "margin-top:10px" }, el("p", { class: "nm" }, m.slot + ": " + m.label), ...m.swaps.map(function (t) {
        return el("button", { type: "button", class: "btn ghost small", onclick: function () { const r = ctx.act({ t: "sfp", dev: id, slot: m.slot, type: t }); physLog[id]["sfp"] = (m.type ? "Swapped the module in " + m.slot + " for a " + t + " from the van." : "Put a " + t + " module from the van into " + m.slot + ".") + (r && r.facts && r.facts.link ? " The slot's link light comes on." : " The slot's link light stays off."); rerender(); } }, (m.type ? "Swap in a " : "Put in a ") + t + " module");   /* an empty slot (build mode) takes a module; a full one swaps it */
      })));
    });
    wrap.appendChild(sr);
  }
  if (P.probe) {   /* the inductive probe, run along the back of the patch panel: it sounds where the toned run lands */
    const pr = el("p", { class: "res", role: "status" }); if (physLog[id]["probe"]) pr.textContent = physLog[id]["probe"]; else pr.hidden = true;
    wrap.appendChild(el("div", { class: "acts", style: "margin-top:10px" }, el("button", { type: "button", class: "btn ghost small", id: "probeBtn", onclick: function () { const r = ctx.act({ t: "probe", dev: id }); physLog[id]["probe"] = "The probe: " + (r ? r.text : ""); rerender(); } }, "Run the probe along the back of the panel")));
    wrap.appendChild(pr);
  }
  const rr = el("p", { class: "res", role: "status" }); if (physLog[id]["power"]) rr.textContent = physLog[id]["power"]; else rr.hidden = true;
  if (P.restart) wrap.appendChild(el("div", { class: "acts", style: "margin-top:10px" }, el("button", { type: "button", class: "btn ghost small", onclick: function () { const r = ctx.act({ t: "power", dev: id }); physLog[id]["power"] = r ? r.text : ""; rerender(); } }, "Restart (power off and on)")));
  if (P.injector) {   /* the injector's own power adapter, and swapping the injector itself */
    const j = P.injector, say = function (r) { const f = r && r.facts; return f ? "The injector's power is " + (f.power ? "plugged in" : "unplugged") + ". The camera: " + (f.camera ? "it powers up (its lights come on)" : "still dark") + "." : ""; };
    wrap.appendChild(el("div", { class: "acts", style: "margin-top:10px" },
      el("button", { type: "button", class: "btn ghost small", onclick: function () { const r = ctx.act({ t: "injector", dev: id, values: { power: !j.power } }); physLog[id]["power"] = (j.power ? "Unplugged its power adapter. " : "Plugged its power adapter in. ") + say(r); rerender(); } }, j.power ? "Unplug its power adapter" : "Plug its power adapter in"),
      j.swap ? el("button", { type: "button", class: "btn ghost small", onclick: function () { const r = ctx.act({ t: "injector", dev: id, values: { swap: true } }); physLog[id]["power"] = "Swapped in a new 802.3af PoE injector, same cables and adapter. " + say(r); rerender(); } }, "Swap in a new 802.3af injector") : null));
  }
  if (P.stray) wrap.appendChild(el("div", { class: "acts", style: "margin-top:10px" }, el("button", { type: "button", class: "btn ghost small", onclick: function () { const r = ctx.act({ t: "unstray", dev: id }); physLog[id]["power"] = r ? r.text : ""; rerender(); } }, P.stray.label)));   /* CP-15: a switch nobody recorded, taken away */
  wrap.appendChild(rr);
  return wrap;
}

/* the device's 3D model as it is right now, the buttons to turn it, and what it shows in words */
function modelFigure(S, P) {
  const holder = el("div", { class: "m3d-stage" });
  const bar = el("div", { class: "m3d-bar", role: "group", "aria-label": "Turn the " + lowerFirst(S.label) + "'s model" });
  const note = el("p", { class: "m3d-note", role: "status" }, "Loading the 3D model...");
  const says = el("ul", { class: "m3d-says" }); S.says.forEach(function (t) { says.appendChild(el("li", null, t)); });
  const fig = el("figure", { class: "m3d" }, holder, note, bar, el("figcaption", null, el("b", null, "What you can see on it"), says));
  function still() {
    holder.className = "m3d-still"; holder.innerHTML = "";
    if (P.still) holder.appendChild(el("img", { src: P.still, alt: "The " + S.label + " as photographed for its model, every cable in and every light on", width: "520", height: "406" }));
    note.textContent = "3D isn't available in this browser, so " + (P.still ? "this is a still of the model with every cable in: it doesn't show today's lights or plugs. " : "") + "The list below says what the model shows right now.";
  }
  load3d().then(function (m) {
    if (!holder.isConnected) return;               /* the tab was redrawn before the model loaded */
    let h; try { h = m.mount(holder, S); } catch (e) { still(); return; }
    note.textContent = "Drag to turn it, scroll or pinch to zoom, or use these buttons.";
    turnButtons(bar, h);
    bar.appendChild(el("button", { type: "button", class: "btn small", onclick: function () { enlarge(m, S, holder); } }, "Enlarge"));
  }).catch(still);
  return fig;
}
function turnButtons(bar, h) {
  h.views.forEach(function (v) { bar.appendChild(el("button", { type: "button", class: "btn ghost small", onclick: function () { h.look(v); } }, v)); });
  [["Turn left", function () { h.turn(-30); }], ["Turn right", function () { h.turn(30); }], ["Closer", function () { h.zoom(0.8); }], ["Further", function () { h.zoom(1.25); }], ["Reset view", function () { h.reset(); }]].forEach(function (b) {
    bar.appendChild(el("button", { type: "button", class: "btn ghost small", onclick: b[1] }, b[0]));
  });
}
/* the same model, big: for a closer look, and for anyone who needs it larger */
function enlarge(m, S, back) {
  const big = el("div", { class: "m3d-stage big" }), bar = el("div", { class: "m3d-bar", role: "group", "aria-label": "Turn the model" });
  const says = el("ul", { class: "m3d-says" }); S.says.forEach(function (t) { says.appendChild(el("li", null, t)); });
  const close = el("button", { type: "button", class: "btn ghost small x" }, "Close");
  const d = el("dialog", { class: "m3d-dialog", "aria-labelledby": "m3dh" }, el("div", { class: "dh" }, el("h2", { id: "m3dh" }, S.label + ": 3D model"), close),
    el("div", { class: "db" }, big, bar, el("p", { class: "m3d-note" }, "Drag to turn it, scroll or pinch to zoom, or use the buttons."), el("p", { style: "margin:10px 0 0" }, el("b", null, "What you can see on it")), says));
  document.body.appendChild(d);
  close.addEventListener("click", function () { d.close(); });
  d.addEventListener("close", function () { d.remove(); if (back.isConnected) m.mount(back, S); });
  d.showModal();
  turnButtons(bar, m.mount(big, S));
  close.focus();
}

/* a page button whose result stays on the page */
function button(id, key, label, ctx, rerender, run) {
  said[id] = said[id] || {};
  const res = el("p", { class: "res", role: "status" }); if (said[id][key]) res.textContent = said[id][key]; else res.hidden = true;
  return el("div", { style: "margin-top:10px" }, el("button", { type: "button", class: "btn ghost small", onclick: function () { said[id][key] = run(); rerender(); } }, label), res);
}

function forwardForm(P, ctx, rerender) {
  const wrap = el("div", { class: "devform" });
  wrap.appendChild(el("p", { class: "note", style: "margin:0" }, "Connections from the internet to " + P.wan + " on an outside port go to the device below."));
  if (!P.rules.length) wrap.appendChild(el("p", { class: "note" }, "No port forwards are set up."));
  P.rules.forEach(function (r) {
    const msg = el("p", { class: "msg", role: "status" });
    const f = el("form", { novalidate: true }, el("fieldset", null, el("legend", null, r.name + ": outside port " + r.ext), el("div", { class: "row2" }, field("Goes to address", "ip", r.ip), field("Port on that device", "port", r.port, { readonly: true })), el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Save"))), msg);
    f.addEventListener("submit", function (e) { e.preventDefault(); const x = ctx.act({ t: "router", page: "forward", values: { ext: r.ext, ip: new FormData(f).get("ip") } }); if (x && x.result && x.result.ok) { ctx.flash = "Saved."; rerender(); } else { msg.className = "msg err"; msg.textContent = "Not saved: " + ((x && x.result && x.result.errs) || []).join(". ") + "."; } });
    wrap.appendChild(f);
  });
  if (P.add) {   /* a router fresh from its box: forwards are added here (and can be taken away) */
    P.rules.forEach(function (r) { wrap.appendChild(el("div", { class: "acts" }, el("button", { type: "button", class: "btn ghost small", "aria-label": "Remove the forward for outside port " + r.ext, onclick: function () { ctx.act({ t: "router", page: "forward-del", values: { ext: r.ext } }); ctx.flash = "Removed the forward for outside port " + r.ext + "."; rerender(); } }, "Remove the forward for port " + r.ext))); });
    const msg = el("p", { class: "msg", role: "status" });
    const f = el("form", { novalidate: true }, el("fieldset", null, el("legend", null, "Add a port forward"), field("Name", "name", "", { inputmode: "text" }),
      el("div", { class: "row2" }, field("Outside port", "ext", "", { inputmode: "numeric" }), field("Goes to address", "ip", "")), field("Port on that device", "port", "", { inputmode: "numeric" }),
      el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Add"))), msg);
    f.addEventListener("submit", function (e) { e.preventDefault(); const d = new FormData(f); const x = ctx.act({ t: "router", page: "forward-add", values: { name: d.get("name"), ext: d.get("ext"), ip: d.get("ip"), port: d.get("port") } }); if (x && x.result && x.result.ok) { ctx.flash = "Added: outside port " + String(d.get("ext")).trim() + " goes to " + String(d.get("ip")).trim() + ", port " + String(d.get("port")).trim() + "."; rerender(); } else { msg.className = "msg err"; msg.textContent = "Not added: " + ((x && x.result && x.result.errs) || []).join(". ") + "."; } });
    wrap.appendChild(f);
  }
  if (ctx.flash) { wrap.appendChild(el("p", { class: "msg ok", role: "status" }, ctx.flash)); ctx.flash = null; }
  return wrap;
}

function reservations(P, ctx, rerender) {
  const wrap = el("div", { style: "margin-top:12px" });
  wrap.appendChild(el("h3", null, "Reserved addresses"));
  if (P.reservations.length) {
    const tb = el("tbody");
    P.reservations.forEach(function (r) { tb.appendChild(el("tr", null, el("td", null, r[0]), el("td", { class: "mono" }, r[1]), el("td", { class: "mono" }, r[2]), el("td", null, el("button", { type: "button", class: "btn ghost small", "aria-label": "Remove the reservation for " + r[0], onclick: function () { ctx.act({ t: "router", page: "reservation-del", values: { mac: r[1] } }); ctx.flash = "Removed the reservation for " + r[0] + "."; rerender(); } }, "Remove")))); });
    wrap.appendChild(el("table", { class: "grid" }, el("thead", null, el("tr", null, el("th", { scope: "col" }, "Device"), el("th", { scope: "col" }, "Hardware address"), el("th", { scope: "col" }, "IP address"), el("th", { scope: "col" }, ""))), tb));
  } else wrap.appendChild(el("p", { class: "note" }, "None. A reserved address is kept for one device, by its hardware address."));
  const msg = el("p", { class: "msg", role: "status" });
  const f = el("form", { class: "devform", novalidate: true, style: "margin-top:8px" }, el("fieldset", null, el("legend", null, "Add a reservation"), field("Device name", "name", "", { inputmode: "text" }), el("div", { class: "row2" }, field("Hardware address", "mac", "", { inputmode: "text" }), field("IP address", "ip", "")), el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Add"))), msg);
  f.addEventListener("submit", function (e) { e.preventDefault(); const d = new FormData(f); const x = ctx.act({ t: "router", page: "reservation-add", values: { name: d.get("name") || "Device", mac: d.get("mac"), ip: d.get("ip") } }); if (x && x.result && x.result.ok) { ctx.flash = "Reserved " + d.get("ip") + "."; rerender(); } else { msg.className = "msg err"; msg.textContent = "Not added: " + ((x && x.result && x.result.errs) || []).join(". ") + "."; } });
  wrap.appendChild(f);
  if (ctx.flash) { msg.className = "msg ok"; msg.textContent = ctx.flash; ctx.flash = null; }
  return wrap;
}

/* the networks in range, as Windows lists them to pick from, and forgetting the one it has saved */
function networksList(id, P, ctx, rerender) {
  said[id] = said[id] || {};
  const wrap = el("div", { style: "margin-top:12px" }, el("h3", null, "Networks in range"));
  const ul = el("ul", { class: "cabs" });
  P.networks.forEach(function (n) {
    const label = n.open ? "Open: no password" : "Secured (" + n.sec + ")";
    ul.appendChild(el("li", null, el("p", { class: "nm" }, n.ssid), el("p", { style: "margin:0 0 6px" }, label + " · signal " + n.signal + "%" + (n.now ? " · connected" : "")),
      n.now ? null : el("div", { class: "acts" }, el("button", { type: "button", class: "btn ghost small", onclick: function () { const r = ctx.act({ t: "join", dev: id, open: n.open, ssid: n.ssid }); const f = r && r.facts; said[id].net = "Connect to " + n.ssid + (n.open ? " (open)" : "") + ": " + (f && f.ap ? "connected, address " + f.ip + ". Internet: " + (f.internet ? "OK" : "none") + "." : "couldn't connect."); rerender(); } }, "Connect" + (n.open ? " (open)" : " (enter the password)")))));
  });
  wrap.appendChild(ul);
  if (P.forget) wrap.appendChild(el("div", { class: "acts", style: "margin-top:8px" }, el("button", { type: "button", class: "btn ghost small", onclick: function () { ctx.act({ t: "forget", dev: id }); said[id].net = "Forgot the saved network: the laptop won't join it again by itself."; rerender(); } }, "Forget the saved network")));
  const res = el("p", { class: "res", role: "status" }); if (said[id].net) res.textContent = said[id].net; else res.hidden = true;
  wrap.appendChild(res);
  return wrap;
}

/* Windows' "Edit IP settings": automatic, or every number typed by hand */
function ipForm(id, v, ctx, rerender) {
  const msg = el("p", { class: "msg", role: "status" });
  const f = el("form", { class: "devform", novalidate: true, style: "margin-top:12px" });
  f.appendChild(el("fieldset", null, el("legend", null, "Edit IP settings (IPv4)"), el("div", { class: "radio" }, radio("mode", "dhcp", v.mode !== "static", "Automatic (DHCP)"), radio("mode", "static", v.mode === "static", "Manual")),
    el("div", { class: "row2" }, field("IP address", "ip", v.ip), field("Subnet mask", "mask", v.mask)), field("Gateway", "gw", v.gw),
    el("div", { class: "row2" }, field("Preferred DNS", "dns1", v.dns1), field("Alternate DNS", "dns2", v.dns2))));
  f.appendChild(el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Save")));
  f.appendChild(msg);
  f.addEventListener("submit", function (e) {
    e.preventDefault(); const d = new FormData(f), t = function (k) { return String(d.get(k) || "").trim(); };
    const values = d.get("mode") === "static" ? { mode: "static", ip: t("ip"), mask: t("mask"), gw: t("gw"), dns: [t("dns1"), t("dns2")] } : { mode: "dhcp" };
    const x = ctx.act({ t: "client", dev: id, values: values });
    if (x && x.result && x.result.ok) { ctx.flash = "Saved. Windows applied the new IP settings."; rerender(); }
    else { msg.className = "msg err"; msg.textContent = "Not saved: " + ((x && x.result && x.result.errs) || []).join(". ") + "."; }
  });
  if (ctx.flash) { msg.className = "msg ok"; msg.textContent = ctx.flash; ctx.flash = null; }
  return f;
}

function printerForm(P, ctx, rerender) {
  const v = P.values, msg = el("p", { class: "msg", role: "status" });
  const f = el("form", { class: "devform", novalidate: true });
  f.appendChild(el("table", { class: "kv" }, el("tbody", null, el("tr", null, el("th", { scope: "row" }, "Status"), el("td", null, P.status)), el("tr", null, el("th", { scope: "row" }, "Hardware address"), el("td", null, P.mac)), P.link ? el("tr", null, el("th", { scope: "row" }, "Ethernet"), el("td", null, P.link)) : null)));
  f.appendChild(el("fieldset", null, el("legend", null, "Network > TCP/IP"), el("div", { class: "radio" }, radio("mode", "static", v.mode === "static", "Manual (static)"), radio("mode", "dhcp", v.mode === "dhcp", "Automatic (DHCP)")),
    field("IP address", "ip", v.ip), el("div", { class: "row2" }, field("Subnet mask", "mask", v.mask), field("Gateway", "gw", v.gw))));
  f.appendChild(el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Save")));
  f.appendChild(msg);
  f.addEventListener("submit", function (e) {
    e.preventDefault(); const d = new FormData(f);
    const values = d.get("mode") === "dhcp" ? { mode: "dhcp" } : { mode: "static", ip: String(d.get("ip")).trim(), mask: String(d.get("mask")).trim(), gw: String(d.get("gw")).trim() };
    const x = ctx.act({ t: "client", dev: P.dev || "printer", values: values });
    if (x && x.result && x.result.ok) { ctx.flash = "Saved. The printer restarted its network with the new settings."; rerender(); }
    else { msg.className = "msg err"; msg.textContent = "Not saved: " + ((x && x.result && x.result.errs) || []).join(". ") + "."; }
  });
  if (ctx.flash) { msg.className = "msg ok"; msg.textContent = ctx.flash; ctx.flash = null; }
  return f;
}

/* the field laptop's secure client (Level 5, work order 8): what it's connected to, or the last thing it said; the gateway's address, the group,
   the login; Connect or Disconnect. The words are the client's own: nothing here names an address or a group */
function vpnForm(P, ctx, rerender) {
  const msg = el("p", { class: "msg", role: "status" });
  const f = el("form", { class: "devform", novalidate: true });
  const tb = el("tbody"); P.rows.forEach(function (r) { tb.appendChild(el("tr", null, el("th", { scope: "row" }, r[0]), el("td", null, r[1]))); });
  f.appendChild(el("table", { class: "kv" }, tb));
  if (!P.up) {
    const field = function (name, label, type) { const i = el("input", { name: name, type: type || "text", autocomplete: "off", spellcheck: "false" }); return el("label", { class: "f" }, el("span", null, label), i); };
    f.appendChild(field("server", "Secure gateway (its address)")); f.appendChild(field("group", "Group")); f.appendChild(field("user", "Username")); f.appendChild(field("pass", "Password", "password"));
    f.appendChild(el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Connect")));
    f.addEventListener("submit", function (e) { e.preventDefault(); const d = new FormData(f), r0 = ctx.act({ t: "vpnconnect", dev: P.dev, server: d.get("server"), group: d.get("group"), user: d.get("user"), pass: d.get("pass") }), r = (r0 && r0.result) || r0; ctx.flash = r && r.ok ? "Connected." : null; ctx.err = r && !r.ok ? r.msg || "Connection attempt has failed." : null; rerender(); });
  } else {
    f.appendChild(el("div", { class: "acts" }, el("button", { class: "btn", type: "button", id: "vpnOff" }, "Disconnect")));
    f.querySelector("#vpnOff").addEventListener("click", function () { ctx.act({ t: "vpndisconnect", dev: P.dev }); ctx.flash = "Disconnected."; rerender(); });
  }
  f.appendChild(msg);
  if (ctx.err) { msg.className = "msg bad"; msg.textContent = ctx.err; ctx.err = null; }
  else if (ctx.flash) { msg.className = "msg ok"; msg.textContent = ctx.flash; ctx.flash = null; }
  else if (P.msg) { msg.className = "msg bad"; msg.textContent = P.msg; }
  return f;
}
function rogueForm(P, ctx, rerender) {
  const msg = el("p", { class: "msg", role: "status" });
  const f = el("form", { class: "devform", novalidate: true });
  const tb = el("tbody"); P.rows.forEach(function (r) { tb.appendChild(el("tr", null, el("th", { scope: "row" }, r[0]), el("td", null, r[1]))); });
  f.appendChild(el("table", { class: "kv" }, tb));
  f.appendChild(el("fieldset", null, el("legend", null, "DHCP server"), el("div", { class: "radio" }, radio("dhcpOn", "1", P.values.dhcpOn, "On"), radio("dhcpOn", "0", !P.values.dhcpOn, "Off"))));
  f.appendChild(el("div", { class: "acts" }, el("button", { class: "btn", type: "submit" }, "Save")));
  f.appendChild(msg);
  f.addEventListener("submit", function (e) { e.preventDefault(); ctx.act({ t: "rogue", values: { dhcpOn: new FormData(f).get("dhcpOn") === "1" } }); ctx.flash = "Saved."; rerender(); });
  if (ctx.flash) { msg.className = "msg ok"; msg.textContent = ctx.flash; ctx.flash = null; }
  return f;
}
