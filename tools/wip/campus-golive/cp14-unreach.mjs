/* CP-14: every pair of modules the van offers, at the Annex core's end and core switch 2's: which ones bring the classroom online? */
const R = process.argv[2];
const T = await import(R + "/js/tickets/campus.js"), E = await import(R + "/js/tickets/engine.js");
const D = (T.CAMPUS_TICKETS || T.default || []).find ? (T.CAMPUS_TICKETS).find((t) => t.id === "CP-14") : null;
const MODS = ["1000BASE-SX", "1000BASE-LX", "10GBASE-SR"];
for (const seed of [11, 2025, 4242]) {
  const t = E.open ? E.open(D, seed) : null, sim = t.sim, v = t.v, hq = v.plan.annex.link.hqPort, ok = [];
  for (const a of MODS) for (const b of MODS) {
    E.act(t, { t: "sfp", dev: "anxc", slot: v.slot, type: a }); E.act(t, { t: "sfp", dev: "core2", slot: hq, type: b });
    for (const pc of ["cl1", "cl2"]) E.act(t, { t: "cmd", dev: pc, line: "ipconfig /renew" });
    const on = !!sim.route("cl1", "8.8.8.8").internet && !!sim.route("cl2", "8.8.8.8").internet;
    if (on) ok.push(a + " | " + b);
  }
  console.log(seed, v.kind, "online with:", JSON.stringify(ok));
}
