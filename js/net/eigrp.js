/* EIGRP (Level 5, work order 4: the acquired shop's router runs it; the plan approved 24 November 2026). Pure: given each router's EIGRP
   interfaces and which of them share a segment, it works out what the real protocol settles on:
   - neighbours: two routers' interfaces on one segment, both in EIGRP, neither passive, in the same autonomous system, on the same
     subnet with the same mask (a different AS number makes no neighbour at all: the classic one);
   - each router's routes: the best path to every network another router has in EIGRP, by the composite metric with the default K
     values (bandwidth and delay): 256 x (10,000,000 / the slowest bandwidth on the way in kb/s + the delays on the way in tens of
     microseconds). A network a router redistributes into EIGRP (from OSPF, with a seed metric) is an external route: its own seed
     bandwidth and delay start it off. Equal-cost paths are all kept, up to four (the default maximum-paths), each its own next hop;
   - for show ip eigrp topology: each route's feasible distance and, for each path, what the neighbour itself reports (the reported
     distance).
   Nothing here knows the simulation or the command line. */
const n4 = function (s) { return s.split(".").reduce(function (a, p) { return a * 256 + +p; }, 0); };
const s4 = function (n) { return [24, 16, 8, 0].map(function (b) { return Math.floor(n / Math.pow(2, b)) % 256; }).join("."); };
export const netOf = function (ip, mask) { const b = mask.split(".").map(function (p) { return (+p).toString(2); }).join("").replace(/0/g, "").length; return s4(n4(ip) - n4(ip) % Math.pow(2, 32 - b)); };
/* the composite metric, with the default K values */
export function composite(bw, delay) { return 256 * (Math.floor(10000000 / Math.max(1, bw)) + delay); }
/* a gigabit interface: 1,000,000 kb/s and 10 microseconds (1 in tens of microseconds), as the real thing reports them */
export const GIG = { bw: 1000000, delay: 1 };
const MAXPATHS = 4;
const byNh = function (a, b) { return n4(a.nh) - n4(b.nh); };

/* routers: { id: { as, rid, ifs: [{ name, ip, mask, passive, bw, delay, seg }], extern: [{ net, mask, bw, delay }] } }.
   Returns { nbrs: { id: [{ ip, iface, as, rid }] }, routes: { id: [{ code: "D", ext, net, mask, metric, nh, iface, paths, rd }] } } */
export function solve(routers) {
  const ids = Object.keys(routers), out = { nbrs: {}, routes: {} };
  ids.forEach(function (id) { out.nbrs[id] = []; out.routes[id] = []; });
  const segs = {};
  ids.forEach(function (id) { routers[id].ifs.forEach(function (f) { if (f.passive || !f.seg) return; (segs[f.seg] = segs[f.seg] || []).push({ id: id, f: f }); }); });
  const hears = function (a, b) { return a.id !== b.id && routers[a.id].as === routers[b.id].as && a.f.mask === b.f.mask && netOf(a.f.ip, a.f.mask) === netOf(b.f.ip, b.f.mask); };
  /* each router's neighbours: [{ id, ip, iface (this router's), f (this router's interface) }] */
  const adj = {}; ids.forEach(function (id) { adj[id] = []; });
  Object.keys(segs).forEach(function (sg) {
    segs[sg].forEach(function (m) { segs[sg].forEach(function (o) {
      if (!hears(m, o)) return;
      out.nbrs[m.id].push({ ip: o.f.ip, iface: m.f.name, as: routers[o.id].as, rid: routers[o.id].rid });
      adj[m.id].push({ id: o.id, ip: o.f.ip, iface: m.f.name, f: m.f });
    }); });
  });
  /* what every router advertises: its EIGRP interfaces' networks (passive ones too), and its externals */
  const ads = {};
  ids.forEach(function (id) {
    const A = [];
    routers[id].ifs.forEach(function (f) { A.push({ net: netOf(f.ip, f.mask), mask: f.mask, bw: f.bw || GIG.bw, delay: f.delay || GIG.delay, ext: false }); });
    (routers[id].extern || []).forEach(function (e) { A.push({ net: e.net, mask: e.mask, bw: e.bw, delay: e.delay, ext: true }); });
    ads[id] = A;
  });
  /* each router's best (bandwidth, delay) to every advertised network: relaxed until nothing improves (the graphs here are a handful of
     routers; the metric is the composite of the slowest link and the summed delay, compared by its value) */
  const best = {};   /* best[id][key] = { bw, delay, metric, ext, paths: [{ nh, iface, rd }] } */
  ids.forEach(function (id) {
    best[id] = {};
    ads[id].forEach(function (a) { const k = a.net + "/" + a.mask; const m = composite(a.bw, a.delay); if (!best[id][k] || m < best[id][k].metric) best[id][k] = { bw: a.bw, delay: a.delay, metric: m, ext: a.ext, own: true, paths: [] }; });
  });
  for (let round = 0; round < ids.length + 2; round++) {
    let changed = false;
    ids.forEach(function (id) {
      adj[id].forEach(function (n) {
        Object.keys(best[n.id]).forEach(function (k) {
          const via = best[n.id][k]; if (via.own === false && via.paths.some(function (p) { return p.nhId === id; })) return;   /* split horizon: never back to where it came from */
          const bw = Math.min(via.bw, n.f.bw || GIG.bw), delay = via.delay + (n.f.delay || GIG.delay), m = composite(bw, delay), cur = best[id][k];
          const hop = { nh: n.ip, iface: n.iface, rd: via.metric, nhId: n.id };
          if (cur && cur.own) return;   /* its own network: connected */
          if (!cur || m < cur.metric || (cur.ext && !via.ext && m === cur.metric)) { best[id][k] = { bw: bw, delay: delay, metric: m, ext: via.ext, own: false, paths: [hop] }; changed = true; }
          else if (m === cur.metric && !cur.paths.some(function (p) { return p.nh === hop.nh; }) && cur.paths.length < MAXPATHS) { cur.paths.push(hop); changed = true; }
        });
      });
    });
    if (!changed) break;
  }
  ids.forEach(function (id) {
    out.routes[id] = Object.keys(best[id]).filter(function (k) { return !best[id][k].own; }).map(function (k) {
      const b = best[id][k], [net, mask] = k.split("/"), paths = b.paths.slice().sort(byNh).map(function (p) { return { nh: p.nh, iface: p.iface, rd: p.rd }; });
      return { code: "D", ext: b.ext ? "EX" : "", net: net, mask: mask, metric: b.metric, nh: paths[0].nh, iface: paths[0].iface, rd: paths[0].rd, paths: paths };
    });
  });
  return out;
}
