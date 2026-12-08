/* curl, on Windows (curl.exe) and on the Linux servers (Level 5, work order 6): ask a web server for a page. The request goes through the
   simulation as TCP to port 443 (https://) or 80 (http://), so a firewall, an access list or a missing route stops it for the real reason.
   Only something listening on that port answers; the web server in the screened subnet serves Rafiki's site with nginx: its certificate
   is for the site's name, so asked by address curl refuses it unless told to accept it (-k); plain HTTP is sent on to HTTPS. Pure: no page
   code. Returns { out: [lines], facts } */
import { lookup as rtLookup } from "./rtcli.js";
const H = function (site, code, len) {
  return ["HTTP/1.1 " + code, "Server: nginx/1.24.0 (Ubuntu)", "Date: Tue, 01 Dec 2026 10:12:44 GMT", "Content-Type: text/html", "Content-Length: " + len, "Connection: keep-alive"]
    .concat(/^301/.test(code) ? ["Location: https://" + site + "/"] : ["Last-Modified: Mon, 30 Nov 2026 16:20:11 GMT", 'ETag: "674b3a1b-728"', "Accept-Ranges: bytes"]);
};
const PAGE = function (site) { return ["<!doctype html>", "<html lang=\"en\">", "<head><meta charset=\"utf-8\"><title>Rafiki's IT Services</title></head>", "<body>", "<h1>Rafiki's IT Services</h1>", "<p>Network installation, support and repairs. Call us, or visit " + site + ".</p>", "</body>", "</html>"]; };
const MOVED = ["<html>", "<head><title>301 Moved Permanently</title></head>", "<body>", "<center><h1>301 Moved Permanently</h1></center>", "<hr><center>nginx/1.24.0 (Ubuntu)</center>", "</body>", "</html>"];
export function curl(sim, id, args) {
  const facts = { cmd: "curl", dev: id };
  let k = false, head = false, url = null;
  args.forEach(function (a) { if (/^-[a-zA-Z]+$/.test(a)) { if (/k/.test(a)) k = true; if (/I/.test(a)) head = true; } else if (a === "--insecure") k = true; else if (a === "--head") head = true; else if (!url) url = a; });
  if (!url) return { out: ["curl: try 'curl --help' for more information"], facts: Object.assign(facts, { usage: true }) };
  const m = /^(?:(https?):\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/i.exec(url); if (!m) return { out: ["curl: (3) URL rejected: Malformed input to a URL function"], facts: facts };
  const scheme = (m[1] || "http").toLowerCase(), host = m[2], port = m[3] ? +m[3] : scheme === "https" ? 443 : 80;
  Object.assign(facts, { host: host, port: port, scheme: scheme });
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) return { out: ["curl: (6) Could not resolve host: " + host], facts: Object.assign(facts, { ok: false, why: "name" }) };
  let rt = sim.route(id, host, { proto: "tcp", port: port, sport: 50000 + (port % 1000) });
  /* from out on the internet (the field laptop at a customer's site) to one of our own published addresses: the request comes in as the
     internet's do, through the edge router's mapping and the firewall (sim.fromInternet); the route alone stops at "the internet" with
     nobody answering, and curl read who answered from it (found 2 December 2026 building EN-10: it crashed) */
  if (!rt.fail && rt.internet && !(rt.owner && rt.owner.length) && sim.fromInternet) {
    const q = sim.fromInternet(host, port, "tcp");
    rt = q && q.ok ? Object.assign({}, rt, { owner: [q.who] }) : Object.assign({}, rt, { fail: q && q.why === "firewall" ? "blocked" : "timeout", routed: false });
  }
  const fail = function (code, why) { return { out: ["curl: (" + code + ") Failed to connect to " + host + " port " + port + " after " + (code === 28 ? "21045" : "3") + " ms: Couldn't connect to server"], facts: Object.assign(facts, { ok: false, why: why, fw: rt.fw }) }; };
  if (rt.fail === "no-link" || rt.fail === "no-route") return { out: ["curl: (7) Failed to connect to " + host + " port " + port + " after 0 ms: Couldn't connect to server"], facts: Object.assign(facts, { ok: false, why: "unreachable" }) };
  if (rt.fail || !(rt.local || rt.routed)) return fail(28, rt.fail === "blocked" ? "blocked" : "timeout");
  const who = rt.owner[0], d = rt.cloudDev || sim.d[who];   /* a cloud server answers as itself (Level 5, work order 9) */
  if ((d.listens || []).indexOf(port) < 0) return d.kind === "pc" ? fail(28, "firewall") : fail(7, "refused");   /* a Windows PC's firewall drops it; anything else refuses */
  if (rt.fwVia && sim.d[rt.fwVia] && rt.addr) {   /* the conversation the firewall tracks (show conn) */
    const fw = sim.d[rt.fwVia], R = sim.rtView(rt.fwVia), live = sim.rtLive(rt.fwVia), side = function (ip) { const q = rtLookup(R, ip, live); return q && R.ifs[q.iface] ? R.ifs[q.iface].nameif || q.iface : "?"; };
    const c = { proto: "tcp", inN: side(rt.addr.ip), in: rt.addr.ip + ":" + (50000 + (port % 1000)), outN: side(host), out: host + ":" + port, bytes: 1832 }; c.k = c.proto + c.in + c.out; fw.conns = (fw.conns || []).concat([c]).slice(-24);
  }
  const site = d.site || host;
  if (scheme === "https" && !k && d.site) return { out: ["curl: (60) SSL: no alternative certificate subject name matches target host name '" + host + "'", "More details here: https://curl.se/docs/sslcerts.html", "", "curl failed to verify the legitimacy of the server and therefore could not", "establish a secure connection to it. To learn more about this situation and", "how to fix it, please visit the web page mentioned above."], facts: Object.assign(facts, { ok: false, why: "cert", who: who }) };
  const moved = scheme === "http" && !!d.site, code = moved ? "301 Moved Permanently" : "200 OK", body = moved ? MOVED : PAGE(site);
  return { out: head ? H(site, code, body.join("\n").length) : body, facts: Object.assign(facts, { ok: true, who: who, code: +code.slice(0, 3) }) };
}
