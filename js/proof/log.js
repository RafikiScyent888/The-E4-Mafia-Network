/* The command log behind a technician's report (the hands-on proof pilot, 7 December 2026). Every command a student types is already
   kept, in order, so a ticket or a work order can be replayed; this stamps each one, as it is typed, with where it was typed (the
   prompt it answered) and whether it was a secret (a password or passphrase asked for). A secret is replayed like any other line but
   never shown: a report says only that a password was typed. Pure: no page code. */
import { prompt, secretNext } from "../net/cmd.js";

/* called with the action before it runs (both engines): the prompt it answers, and whether the terminal was asking for a secret */
export function stamp(sim, a) {
  if (a && a.t === "pull" && !a.ends) { const c = (sim.net.cables || []).find(function (k) { return k.id === a.cable; }); if (c) a.ends = [[c.a.dev, c.a.port], [c.b.dev, c.b.port]]; return a; }   /* its ends, while it's still there */
  if (!a || a.t !== "cmd" || !sim.d[a.dev]) return a;
  try { a.at = prompt(sim, a.dev, a.win); } catch (e) { a.at = ""; }
  try { if (secretNext(sim, a.dev, a.win)) a.secret = true; } catch (e) { }
  return a;
}

/* where a line was typed, as a technician would say it: the computer itself, or the device it was logged in to and how. A line answering
   a device's own question (a password, "Destination filename?", a confirm) was typed where the line before it was: prev */
const IOS_PROMPT = /^([\w.-]+)(\([\w./-]+\))?[>#] ?$/, LX_PROMPT = /^[\w.-]+@([\w.-]+):[^$#]*[$#] ?$/;
export function whereOf(sim, a, prev) {
  const x = sim.d[a.dev], me = (x && x.label) || a.dev, at = (a.at || "").trim();
  if (!at || /^[A-Z]:\\.*>$/.test(at)) return me;                       /* Windows' own Command Prompt, or a console not yet woken */
  const lx = at.match(LX_PROMPT), ios = at.match(IOS_PROMPT), host = lx ? lx[1] : ios ? ios[1] : null;
  if (!host) return prev || me;                                         /* a question asked by whatever it was logged in to */
  if (host === me) return me;
  if (x && x.kind === "server" && !a.win) return host + ", on its console";
  if (x && x.kind === "techlaptop" && !a.win) return host + ", over the console cable from " + lowerFirst(me);
  return host + ", over SSH from " + lowerFirst(me);
}
function lowerFirst(s) { return /^[A-Z](?=[a-z])/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }

/* a page action said in words, never with what was typed into it (a page can carry a Wi-Fi or admin password) */
const SAID = {
  reseat: "Reseated a plug", unplug: "Unplugged a cable", replace: "Swapped in a new cable", crossover: "Swapped in a crossover cable",
  tighten: "Tightened the coax connector", power: "Turned a device off and on", router: "Saved a page of the router's settings",
  client: "Saved the network settings on a computer", rogue: "Changed the old router found on the network", print: "Printed a test page",
  speed: "Ran a speed test", outside: "Tried the camera from outside the house", rejoin: "Turned a phone's Wi-Fi off and on",
  pcprinter: "Pointed a computer's printer at an address", forget: "Forgot a Wi-Fi network on a laptop", join: "Joined a Wi-Fi network",
  injector: "Changed the PoE injector", tftp: "Started or stopped the TFTP server", ipam: "Saved the IPAM sheet", tone: "Put the tone generator on a cable",
  repatch: "Moved a patch cord", cablemap: "Saved the cable map", sfp: "Swapped an SFP module", polarity: "Swapped the LC pair at one end",
  unstray: "Took away a device nobody recorded", joinssid: "Joined a phone to a network", apnet: "Saved a network on the access point",
  radio: "Turned a phone's Wi-Fi off and on", cabinet: "Locked or unlocked the closet cabinet", vpnconnect: "Connected the secure client",
  vpndisconnect: "Disconnected the secure client", place: "Placed a device", lay: "Laid a cable", pull: "Pulled a cable", probe: "Ran the probe along the panel"
};

/* A secret typed inside a command line (a configuration line that sets a password or key, or a poll with its passphrases), hidden by the
   command's shape, abbreviations included (the command lines take any unique abbreviation), and backed by every secret the network and its
   records hold: a token equal to one of those is hidden wherever it turns up. Hiding something harmless costs a report nothing; showing a
   password is never allowed. */
export const HIDDEN = "********";
const pre = (t, word, min) => !!t && t.length >= min && word.indexOf(t.toLowerCase()) === 0;
const isIface = (t) => /^(gi|fa|te|eth|vl|lo|tu|po|se)[a-z]*\d|^\d+\/\d+/i.test(t || "");
const TRAIL = ["privilege", "encrypted", "address", "ro", "rw"];
export function redactLine(line, known) {
  const toks = String(line).split(/(\s+)/), w = [];                     /* words at the even places, the spaces between kept as typed */
  for (let i = 0; i < toks.length; i += 2) w.push(toks[i]);
  const hide = new Set();
  let s = 0; while (/^(do|sudo|no)$/i.test(w[s] || "")) s++;          /* do, sudo, no in front */
  const rest = (j) => { while (j < w.length && w[j] !== "" && !TRAIL.some((k) => pre(w[j], k, k.length > 3 ? 4 : k.length))) hide.add(j++); };
  const typeThen = (j) => (/^[0-9]$/.test(w[j] || "") && w[j + 1] ? j + 1 : j);
  const tool = (w[s] || "").toLowerCase();
  if (/^snmp(get|walk|bulkwalk|bulkget|set|getnext|trap|table)$/.test(tool)) {   /* the net-snmp tools: -A and -X passphrases, -c community */
    for (let j = s + 1; j < w.length; j++) {
      const m = (w[j] || "").match(/^-(A|X|c)(.*)$/);
      if (m) { if (m[2]) hide.add(j); else if (w[j + 1] != null) hide.add(++j); }
    }
  } else {
    for (let i = s; i < w.length; i++) {
      const t = w[i], tl = (t || "").toLowerCase(), prevW = (w[i - 1] || "").toLowerCase();
      if (!t) continue;
      if (pre(t, "secret", 3) || (pre(t, "password", 4) && !(w[i + 1] && (/^default$/i.test(w[i + 1]) || isIface(w[i + 1]) && i === s)))) { if (w[i + 1] != null) rest(typeThen(i + 1)); break; }
      if (pre(t, "community", 4)) { if (w[i + 1] != null) hide.add(i + 1); break; }
      if (pre(t, "pre-shared-key", 5) || pre(t, "key-string", 5) || pre(t, "authentication-key", 15)) { if (w[i + 1] != null) rest(typeThen(i + 1)); break; }
      if (tl === "key" && pre(prevW, "isakmp", 3)) { const j = typeThen(i + 1); if (w[j] != null) hide.add(j); break; }
      if ((tl === "md5" || /^sha\d*$/.test(tl)) && w[i + 1] != null && !pre(w[i + 1], "priv", 3) && !pre(w[i + 1], "key-string", 5) && !pre(w[i + 1], "key-chain", 5)) { hide.add(i + 1); i++; continue; }
      if (pre(t, "priv", 3) && pre(w[s] || "", "snmp-server", 4)) { let j = i + 1; if (/^(des|3des|aes)$/i.test(w[j] || "")) j++; if (/^(128|192|256)$/.test(w[j] || "")) j++; if (w[j] != null) hide.add(j); break; }
      if (pre(t, "authentication", 4) && pre(w[s] || "", "standby", 3)) { let j = i + 1; if (/^text$/i.test(w[j] || "")) j++; if (w[j] != null && !/^md5$/i.test(w[j])) hide.add(j); }
    }
  }
  for (let j = 0; j < w.length; j++) if (w[j] && known && known.has(w[j])) hide.add(j);
  if (!hide.size) return { line: String(line), hid: false };
  for (const j of hide) toks[j * 2] = HIDDEN;
  return { line: toks.join(""), hid: true };
}

/* every secret the network and its records hold: string values under a key that names one (a hash is never typed, so it does no harm).
   devices: the simulation's devices by id; an id is a name, not a field (the business's access point is "ap") */
const SECRET_KEY = /secret|passw|^pw$|pw$|^pass$|psk|communit|^keys?$|preshared|^auth(pass|key)$|^privpass$/i, SECRET_LEAF = /^(console|con|vty)$/i;   /* a leaf: only a string held right there */
export function knownSecrets(records, devices) {
  const out = new Set(), seen = new Set();
  const walk = (o, hot, depth) => {
    if (o == null || depth > 8) return;
    if (typeof o === "string") { if (hot && o.length >= 4 && /[A-Za-z]/.test(o) && !/\s/.test(o)) out.add(o); return; }
    if (typeof o !== "object" || seen.has(o)) return; seen.add(o);
    for (const k of Object.keys(o)) walk(o[k], hot || SECRET_KEY.test(k) || (typeof o[k] === "string" && SECRET_LEAF.test(k)), depth + 1);
  };
  walk(records, false, 0);
  for (const id of Object.keys(devices || {})) walk(devices[id], false, 1);
  return out;
}

/* the commands and actions in the order they were done, each said safely; known: knownSecrets() of the network and its records */
export function stepsOf(sim, net, known) {
  const out = []; let prev = null;
  for (const a of net || []) {
    if (a.t === "cmd") {
      const where = whereOf(sim, a, prev); prev = where;
      if (a.secret) out.push({ where: where, line: null, said: "A password, typed and never recorded" });
      else if (!String(a.line == null ? "" : a.line).trim()) continue;   /* Enter pressed on its own: to wake a console, or take a default */
      else if (a.text != null) out.push({ where: where, line: redactLine(a.line, known).line, said: "Saved the file in nano" });
      else { const r = redactLine(a.line, known); out.push(r.hid ? { where: where, line: r.line, said: "The password in it is never recorded" } : { where: where, line: a.line }); }
    } else if ((a.t === "lay" && a.a && a.b) || (a.t === "pull" && a.ends)) {   /* a cable: its two ends, by the names printed on the ports */
      const e = a.t === "lay" ? [[a.a.dev, a.a.port], [a.b.dev, a.b.port]] : a.ends, lab = function (d) { return (sim.d[d] && sim.d[d].label) || d; };
      out.push({ where: lab(e[0][0]), line: null, said: (a.t === "lay" ? "Laid a cable from its " : "Pulled the cable from its ") + e[0][1] + " to the " + lowerFirst(lab(e[1][0])) + "'s " + e[1][1] });
    } else if (SAID[a.t]) {
      const x = sim.d[a.dev];
      out.push({ where: (x && x.label) || "", line: null, said: SAID[a.t] });
    }
  }
  return out;
}
