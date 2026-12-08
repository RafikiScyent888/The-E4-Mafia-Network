/* BGP at the edge (Level 5, work order 5: two providers, the plan approved 24 November 2026). Pure: given the business router's BGP settings,
   its interfaces and the routes in its table, and the providers as they're set up for this customer, it works out what the real protocol
   settles on:
   - each neighbour's session: Established only when the router's neighbour statement names the provider's own end of the link with the
     provider's AS, the router's own AS is the one the provider was given, the router's end of the link is up on the address the provider
     expects, and the provider's line is up. Otherwise: Idle when an AS is wrong either way (the OPEN is refused with a notification), Idle
     (Admin) when shut, Active while nothing answers at that address (the wrong address, the link down, the provider's line down);
   - what each side sends: each provider its default route (its AS on the path); the router, to every Established neighbour, each network
     statement that matches a route in its own table exactly (a network statement is never a route of its own: no exact route, nothing sent);
   - the best path to each network: the highest weight (32768 for its own), the highest local preference (100 here), the shortest AS path,
     the origin, then the lowest router ID of the neighbour it came from.
   Nothing here knows the simulation or the command line. */
const n4 = function (s) { return s.split(".").reduce(function (a, p) { return a * 256 + +p; }, 0); };
const s4 = function (n) { return [24, 16, 8, 0].map(function (b) { return Math.floor(n / Math.pow(2, b)) % 256; }).join("."); };
const bits = function (m) { return m.split(".").map(function (p) { return (+p).toString(2); }).join("").replace(/0/g, "").length; };
export const netOf = function (ip, mask) { return s4(n4(ip) - n4(ip) % Math.pow(2, 32 - bits(mask))); };
export const LOCAL_WEIGHT = 32768;

/* me: { as, rid, neighbors: [{ ip, remoteAs, weight, shutdown, desc }], nets: [{ net, mask }], ifs: [{ name, ip, mask, up }], rib: [{ net, mask }] };
   providers: [{ id, name, as, ip, rid, cust: { ip, as }, up, iface (the router's interface cabled to it), sends: [{ net, mask }] }].
   Returns { sessions: [{ ip, remoteAs, state, why, provider, iface, rcvd, sent, weight, desc }], table: [{ net, mask, paths: [{ nh, weight, path, rid,
   own, best, iface }] }], routes: [{ code, net, mask, nh, iface, metric: 0 }], announced: { providerId: [{ net, mask }] } } */
export function solve(me, providers) {
  const out = { sessions: [], table: [], routes: [], announced: {} };
  if (!me) return out;
  const own = me.nets.filter(function (n) { return me.rib.some(function (r) { return r.net === n.net && r.mask === n.mask; }); });
  me.neighbors.forEach(function (nb) {
    const P = providers.find(function (q) { return q.ip === nb.ip; }) || null;
    const f = P ? me.ifs.find(function (q) { return q.name === P.iface; }) : null;
    let state = "Established", why = null;
    if (nb.shutdown) { state = "Idle (Admin)"; why = "shut"; }
    else if (!P) { state = "Active"; why = "no-reply"; }   /* nothing answers on port 179 at that address */
    else if (!f || !f.up || !f.ip || netOf(f.ip, f.mask) !== netOf(P.ip, f.mask)) { state = "Active"; why = "down"; }
    else if (!P.up) { state = "Active"; why = "provider"; }
    else if (f.ip !== P.cust.ip) { state = "Active"; why = "their-config"; }   /* the provider is set up for the customer's address, and no other */
    else if (nb.remoteAs !== P.as) { state = "Idle"; why = "wrong-as"; }   /* the provider's OPEN carries its real AS: refused */
    else if (me.as !== P.cust.as) { state = "Idle"; why = "their-as"; }   /* the router's OPEN carries an AS the provider wasn't given: refused */
    const up = state === "Established";
    out.sessions.push({ ip: nb.ip, remoteAs: nb.remoteAs, state: state, why: why, provider: P ? P.id : null, iface: P ? P.iface : null, rid: P ? P.rid : null, weight: nb.weight || 0, desc: nb.desc || "",
      rcvd: up ? P.sends.map(function (s) { return { net: s.net, mask: s.mask, path: [P.as] }; }) : [], sent: up ? own.map(function (n) { return { net: n.net, mask: n.mask, path: [me.as] }; }) : [] });
    if (up && P) out.announced[P.id] = own.map(function (n) { return { net: n.net, mask: n.mask }; });
  });
  /* the table: its own networks first, then what each Established neighbour sent */
  const T = {};
  const key = function (n) { return n.net + "/" + n.mask; };
  own.forEach(function (n) { T[key(n)] = { net: n.net, mask: n.mask, paths: [{ nh: "0.0.0.0", weight: LOCAL_WEIGHT, path: [], rid: me.rid, own: true }] }; });
  out.sessions.forEach(function (s) { s.rcvd.forEach(function (r) { const k = key(r); (T[k] = T[k] || { net: r.net, mask: r.mask, paths: [] }).paths.push({ nh: s.ip, weight: s.weight, path: r.path, rid: s.rid, own: false, iface: s.iface }); }); });
  const better = function (a, b) {   /* a beats b? */
    if (a.weight !== b.weight) return a.weight > b.weight;
    if (a.path.length !== b.path.length) return a.path.length < b.path.length;
    return n4(a.rid || "255.255.255.255") < n4(b.rid || "255.255.255.255");
  };
  Object.keys(T).sort(function (a, b) { const x = T[a], y = T[b]; return n4(x.net) - n4(y.net) || bits(x.mask) - bits(y.mask); }).forEach(function (k) {
    const e = T[k]; let best = e.paths[0]; e.paths.forEach(function (p) { if (better(p, best)) best = p; }); best.best = true;
    out.table.push(e);
    if (!best.own) out.routes.push({ code: e.net === "0.0.0.0" && e.mask === "0.0.0.0" ? "B*" : "B", net: e.net, mask: e.mask, nh: best.nh, iface: best.iface, metric: 0 });
  });
  return out;
}
