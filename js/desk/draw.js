/* Drawing the network from the simulation: the logical diagram (our own
   icons, links with their real state) and the house floor plan (rooms,
   devices, cable runs). A link that is really down is drawn dashed red with
   a diamond at each end: shape as well as colour, never colour alone. */
import { LAYOUT } from "../net/home.js";
import { OFFICE_LAYOUT, OFFICE_ROOM_BOX } from "../net/office.js";
import { BUSINESS_LAYOUT, BUSINESS_ROOM_BOX } from "../net/business.js";
import { CAMPUS_LAYOUT, CAMPUS_ROOM_BOX } from "../net/campus.js";

const NS = "http://www.w3.org/2000/svg";
export const ICONS = {
  cloud: '<path d="M16 46h34a10 10 0 0 0 0-20 14 14 0 0 0-27-3A10 10 0 0 0 16 46z" class="ib"/><path d="M24 38h18M28 32h12" class="il"/>',
  modem: '<rect x="22" y="8" width="20" height="48" rx="5" class="ib"/><circle cx="32" cy="18" r="2.2" class="ok"/><circle cx="32" cy="25" r="2.2" class="ok"/><circle cx="32" cy="32" r="2.2" class="ok"/><circle cx="32" cy="39" r="2.2" class="on"/><circle cx="32" cy="46" r="2.2" class="ok"/>',
  router: '<path d="M18 30v-16M46 30v-16" class="il"/><rect x="10" y="28" width="44" height="20" rx="6" class="ib"/><path d="M21 38h8l-3-3M43 38h-8l3 3" class="il"/><circle cx="16" cy="44" r="1.6" class="ok"/>',
  switch: '<rect x="6" y="22" width="52" height="22" rx="4" class="ib"/><path d="M14 30h12l-3-3M50 36H38l3 3" class="il"/><rect x="12" y="38" width="5" height="3" class="ip"/><rect x="20" y="38" width="5" height="3" class="ip"/><rect x="28" y="38" width="5" height="3" class="ip"/><rect x="36" y="38" width="5" height="3" class="ip"/><rect x="44" y="38" width="5" height="3" class="ip"/>',
  pc: '<rect x="8" y="12" width="34" height="24" rx="3" class="ib"/><rect x="12" y="16" width="26" height="16" class="is"/><path d="M20 42h10M25 36v6" class="il"/><rect x="46" y="12" width="12" height="36" rx="2" class="ib"/><circle cx="52" cy="18" r="1.8" class="ok"/>',
  laptop: '<rect x="14" y="14" width="36" height="24" rx="3" class="ib"/><rect x="18" y="18" width="28" height="16" class="is"/><path d="M8 42h48l-4 6H12z" class="ib"/>',
  printer: '<rect x="16" y="10" width="32" height="12" class="ib"/><rect x="8" y="22" width="48" height="20" rx="4" class="ib"/><rect x="16" y="36" width="32" height="16" class="is2"/><circle cx="48" cy="28" r="2" class="ok"/>',
  tv: '<rect x="6" y="12" width="52" height="32" rx="2" class="ib"/><rect x="10" y="16" width="44" height="24" class="is"/><path d="M22 52h20M32 44v8" class="il"/>',
  camera: '<path d="M14 40a18 18 0 0 1 36 0z" class="ib"/><rect x="10" y="40" width="44" height="8" rx="3" class="ib"/><circle cx="32" cy="32" r="6" class="is"/>',
  mesh: '<rect x="20" y="10" width="24" height="44" rx="11" class="ib"/><circle cx="32" cy="44" r="3" class="ok"/><path d="M26 20q6-5 12 0M28 25q4-3 8 0" class="il"/>',
  phone: '<rect x="22" y="8" width="20" height="48" rx="4" class="ib"/><rect x="25" y="13" width="14" height="34" class="is"/>',
  server: '<rect x="14" y="8" width="36" height="14" rx="2" class="ib"/><rect x="14" y="25" width="36" height="14" rx="2" class="ib"/><rect x="14" y="42" width="36" height="14" rx="2" class="ib"/><circle cx="20" cy="15" r="1.8" class="ok"/><circle cx="20" cy="32" r="1.8" class="ok"/><circle cx="20" cy="49" r="1.8" class="ok"/>',
  firewall: '<rect x="8" y="14" width="48" height="36" rx="3" class="ib"/><path d="M8 26h48M8 38h48M24 14v12M40 14v12M16 26v12M32 26v12M48 26v12M24 38v12M40 38v12" class="il"/>',
  injector: '<rect x="10" y="22" width="44" height="22" rx="4" class="ib"/><path d="M35 25l-7 9h7l-5 8" class="il"/><circle cx="18" cy="29" r="1.8" class="ok"/>',
  mswitch: '<rect x="4" y="22" width="56" height="20" rx="3" class="ib"/><rect x="9" y="27" width="4" height="3" class="ip"/><rect x="15" y="27" width="4" height="3" class="ip"/><rect x="21" y="27" width="4" height="3" class="ip"/><rect x="27" y="27" width="4" height="3" class="ip"/><rect x="33" y="27" width="4" height="3" class="ip"/><rect x="9" y="34" width="4" height="3" class="ip"/><rect x="15" y="34" width="4" height="3" class="ip"/><rect x="21" y="34" width="4" height="3" class="ip"/><rect x="27" y="34" width="4" height="3" class="ip"/><rect x="33" y="34" width="4" height="3" class="ip"/><rect x="44" y="28" width="10" height="8" rx="1" class="is"/><circle cx="49" cy="18" r="2" class="ok"/><path d="M44 18h-6" class="il"/>',
  brouter: '<rect x="4" y="22" width="56" height="20" rx="3" class="ib"/><circle cx="16" cy="32" r="7" class="is"/><path d="M11 32h10M16 27v10M19 29l2 3-2 3M13 29l-2 3 2 3" class="il"/><rect x="28" y="29" width="4" height="3" class="ip"/><rect x="34" y="29" width="4" height="3" class="ip"/><rect x="40" y="29" width="4" height="3" class="ip"/><rect x="46" y="29" width="4" height="3" class="ip"/><rect x="52" y="28" width="5" height="5" rx="1" class="is"/>',
  l3switch: '<rect x="4" y="22" width="56" height="20" rx="3" class="ib"/><circle cx="15" cy="32" r="7" class="is"/><path d="M10 32h10M15 27v10" class="il"/><rect x="27" y="27" width="4" height="3" class="ip"/><rect x="33" y="27" width="4" height="3" class="ip"/><rect x="39" y="27" width="4" height="3" class="ip"/><rect x="45" y="27" width="4" height="3" class="ip"/><rect x="27" y="34" width="4" height="3" class="ip"/><rect x="33" y="34" width="4" height="3" class="ip"/><rect x="39" y="34" width="4" height="3" class="ip"/><rect x="45" y="34" width="4" height="3" class="ip"/><circle cx="54" cy="28" r="1.6" class="ok"/>',
  ap: '<ellipse cx="32" cy="38" rx="20" ry="8" class="ib"/><path d="M22 26q10-8 20 0M26 20q6-5 12 0" class="il"/>',
  dome: '<rect x="10" y="18" width="44" height="9" rx="3" class="ib"/><path d="M15 27h34a17 17 0 0 1-34 0z" class="ib"/><circle cx="32" cy="34" r="6" class="is"/><circle cx="46" cy="22.5" r="1.8" class="ok"/>',
  patchpanel: '<rect x="4" y="22" width="56" height="20" rx="2" class="ib"/><rect x="9" y="26" width="8" height="3" class="is"/><rect x="20" y="26" width="8" height="3" class="is"/><rect x="31" y="26" width="8" height="3" class="is"/><rect x="42" y="26" width="8" height="3" class="is"/><rect x="10" y="32" width="6" height="5" class="ip"/><rect x="21" y="32" width="6" height="5" class="ip"/><rect x="32" y="32" width="6" height="5" class="ip"/><rect x="43" y="32" width="6" height="5" class="ip"/><path d="M13 42v8M35 42v8" class="il"/>',
  jack: '<rect x="20" y="10" width="24" height="44" rx="3" class="ib"/><rect x="26" y="22" width="12" height="10" rx="1" class="ip"/><path d="M29 32v-4M35 32v-4" class="il"/>'
};
const ICON_OF = { isp: "cloud", modem: "modem", router: "router", switch: "switch", pc: "pc", laptop: "laptop", printer: "printer", printer2: "printer", intruder: "laptop", tv: "tv", camera: "camera", mesh: "mesh", phone: "phone", guest: "phone", rogue: "router", injector: "injector", injector2: "injector", msw: "mswitch", tech: "laptop", meet: "switch", mpc: "pc", pp: "patchpanel", mjack: "jack", ojack: "jack", mgr: "pc", bsw: "mswitch", hire: "pc", rtr: "brouter", bpc: "pc", ap: "ap", cam1: "dome", cam2: "dome", cinj1: "injector", cinj2: "injector", mphone: "phone", dpc1: "pc", dpc2: "pc" };
function defs(svg, prefix) {
  const d = document.createElementNS(NS, "defs");
  d.innerHTML = Object.keys(ICONS).map(function (k) { return '<symbol id="' + prefix + k + '" viewBox="0 0 64 64">' + ICONS[k] + "</symbol>"; }).join("");
  svg.appendChild(d);
}
function mk(tag, a) { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); return n; }

/* where a device sits: most never move; the laptop moves with its room. The office and the business each have their own
   layout, rooms, names and fixed runs */
const SITES = {
  office: { layout: OFFICE_LAYOUT, box: OFFICE_ROOM_BOX, rooms: officeRooms, names: officeNames, runs: { "c-coax": ["M40 120 L 96 120"] }, plan: { switch: "Old 8-port switch", pc: "Front desk PC", printer: "Printer", tech: "Your laptop", meet: "Back office switch", bsw: "Back office switch", mpc: "Back office PC" } },
  campus: { layout: CAMPUS_LAYOUT, box: CAMPUS_ROOM_BOX, rooms: campusRooms, names: campusNames, runs: { "c-coax": ["M30 110 L 96 110"] }, plan: {} },
  business: { layout: BUSINESS_LAYOUT, box: BUSINESS_ROOM_BOX, rooms: businessRooms, names: businessNames, runs: { "c-coax": ["M40 120 L 96 120"] }, plan: { router: "Provider's router", rtr: "Business router", msw: "Closet switch", modem: "Cable modem", printer: "Printer", tech: "Your laptop" } }
};
const siteOf = function (sim) { return SITES[sim.net.site] || null; };
/* a device's icon: by its id on the older sites, by what it is on the campus (its devices are named by floor) */
const KIND_ICON = { pc: "pc", printer: "printer", brouter: "brouter", modem: "modem", techlaptop: "laptop", isp: "cloud", cloud: "cloud", server: "server", switch: "switch", ont: "modem" };   /* provider B's fibre terminal (Level 5, work order 5): a provider's box, as the modem is */   /* the shop's five-port switch (Level 5, work order 4) */   /* the rack servers (work order 9) */
const iconOf = function (sim, id) { const x = sim.d[id]; if (sim.net.site === "campus" && x.fw) return "firewall"; if (sim.net.site === "campus") return x.kind === "mswitch" ? (x.sw && x.sw.os === "l3switch" ? "l3switch" : "mswitch") : KIND_ICON[x.kind] || ICON_OF[id]; return ICON_OF[id]; };
const campus = function (sim) { return sim.net.site === "campus"; };
/* the Training Annex (work order 8) is on the floor plan once anything of it is out of its box: before then the plan is the main building's */
/* the servers (work order 9): once the file server is in the data room, that room is drawn wider (the service desk has room to spare), and so is the
   2F closet, where the backup server goes, so each server sits beside its switch, clear of the runs the earlier floor plans already route (every
   earlier work order's plan stays exactly as it was) */
const srvIn = function (sim, id) { return !!(sim && sim.d && sim.d[id] && !sim.d[id].boxed); };
const campusBox = function (sim) { const B = Object.assign({}, CAMPUS_ROOM_BOX); if (srvIn(sim, "fsrv")) Object.assign(B, { data: [30, 30, 660, 345], svc: [660, 30, 980, 345], c2: [30, 365, 490, 545], bench: [490, 365, 980, 545] }); if (srvIn(sim, "fw")) Object.assign(B, { data: [30, 30, 770, 345], svc: [770, 30, 980, 345] }); return B; };   /* the firewall (Level 5, work order 6): the data room a column wider for it and the web server, the service desk's three devices in one column */   /* the 2F closet too, with room for your laptop beside the backup server */
const annexOn = function (sim) { return campus(sim) && ["anxc", "anxa", "cl1", "cl2"].some(function (id) { return sim.d[id] && !sim.d[id].boxed; }); };
/* the branch office across town (Level 5, work order 3): a block of its own under the Annex on the logical diagram, a band of its own under the
   Annex on the floor plan, once anything of it is out of its box (the installer racked its switch: from the start of that work order) */
const branchOn = function (sim) { return campus(sim) && ["brt", "bsw2", "bpc1", "bpc2"].some(function (id) { return sim.d[id] && !sim.d[id].boxed; }); };
/* the repair shop next door to the branch (Level 5, work order 4): under the branch's block and band, once it's on the network's records */
const shopOn = function (sim) { return branchOn(sim) && ["srt", "ssw", "spc1"].some(function (id) { return sim.d[id] && !sim.d[id].boxed; }); };
/* the data hall in HQ's basement (Level 5, work order 10): a block of its own under the shop's on the logical diagram, a band of its own under the
   shop's on the floor plan, once anything of it is out of its box (the installer racked its three VM hosts: from the start of that work order) */
const HALL_IDS = ["spine1", "spine2", "leaf1", "leaf2", "leaf3", "hv1", "hv2", "hv3"];
const hallOn = function (sim) { return shopOn(sim) && HALL_IDS.some(function (id) { return sim.d[id] && !sim.d[id].boxed; }); };
const office = function (sim) { return !!siteOf(sim); };   /* a site of its own (the office, the business), not a house */
const layOf = function (sim) { return office(sim) ? siteOf(sim).layout : LAYOUT; };
const CAM_H = 716;   /* the business's diagram's height with the cameras on it */
function pos(sim, id) {
  const L = Object.assign({}, layOf(sim)[id]);
  if (sim.net.site === "business" && sim.d.cam1 && L.cams) Object.assign(L, L.cams);   /* the cameras' job (SB-J5) draws some devices elsewhere, to give the cameras room */
  if (sim.net.site === "business" && sim.net.roomNames.dept && L.dept) Object.assign(L, L.dept);   /* and the department's room (SB-J10) moves the back switch along its wall */
  if (campus(sim) && L.srv && srvIn(sim, "fsrv")) Object.assign(L, L.srv);
  if (campus(sim) && L.fwv && srvIn(sim, "fw")) Object.assign(L, L.fwv);   /* and once the firewall is in, the service desk's devices in one column (Level 5, work order 6) */   /* the service desk's devices along, once the data room is drawn wider (work order 9) */
  if (office(sim)) { const alt = L.alt && L.alt[sim.net.rooms[id]]; if (alt && alt.x != null) Object.assign(L, { x: alt.x, y: alt.y, lab: alt.lab || L.lab }); return L; }   /* a device carried to another room can sit elsewhere on the diagram too (your laptop at the back office's switch) */
  if (id === "laptop" && sim.net.rooms.laptop === "living") Object.assign(L, { x: 770, y: 150, px: 610, py: 235 });
  if (id === "laptop" && sim.net.rooms.laptop === "kitchen") Object.assign(L, { px: 640, py: 360 });
  return L;
}
/* build mode puts devices where the student chooses: each one in its usual spot when that's its room and the spot
   is clear, otherwise the first clear place in the room it's in, its tile and its name kept off everything else's */
/* a build house's upstairs is the back bedroom and the landing at the top of the stairs, drawn taller in the space below */
const ROOM_BOX = { office: [30, 30, 420, 300], living: [420, 30, 760, 300], garage: [30, 300, 420, 520], kitchen: [420, 300, 760, 520], upstairs: [790, 30, 980, 200], landing: [790, 200, 980, 330], porch: [764, 340, 990, 490] };
function planSpots(sim, ids) {
  const out = {}, taken = [], LAY = layOf(sim), BOX = campus(sim) ? campusBox(sim) : office(sim) ? siteOf(sim).box : ROOM_BOX;
  if (!sim.net.extra.build && sim.net.site !== "business") { for (const id of ids) { const p = pos(sim, id); out[id] = { px: p.px, py: p.py }; } return out; }   /* the tickets' houses and offices are drawn exactly as laid out; a business ticket starts from the work orders done, each device where they put it, so it's drawn as they draw it (your laptop in the back room, on the back switch's console) */
  const off = office(sim);
  const box = function (x, y) { return [x - 44, y - 26, x + 44, y + 54]; };
  const clear = function (b) { return taken.every(function (t) { return b[2] < t[0] || b[0] > t[2] || b[3] < t[1] || b[1] > t[3]; }); };
  const extra = (sim.d.printer2 && sim.net.rooms.printer2 === "counter") || (sim.d.intruder && sim.net.rooms.intruder === "counter");
  const usual = function (id) { if (LAY[id].lp && extra && sim.net.rooms[id] === LAY[id].room) return LAY[id].lp;   /* a device of a ticket's own at the counter (SB-14's label printer, SB-15's laptop): the counter's PC and printer move up to make room for it */
    const p = pos(sim, id), room = sim.net.rooms[id], a0 = LAY[id].alt && LAY[id].alt[room], alt = a0 && a0.dept && sim.net.roomNames && sim.net.roomNames.dept ? Object.assign({}, a0, a0.dept) : a0; if (alt && alt.px != null) return alt; return p.px != null && room !== "upstairs" && (!LAY[id].room || LAY[id].room === room || (id === "laptop" && (room === "living" || room === "kitchen"))) ? p : null; };   /* upstairs is laid out afresh: it's split in two; alt: a device's own spot in another room (one with no spot on the plan is placed there afresh) */
  for (const id of ids) { const p = usual(id); if (p && clear(box(p.px, p.py))) { out[id] = { px: p.px, py: p.py }; taken.push(box(p.px, p.py)); } }
  for (const id of ids) {
    if (out[id]) continue;
    const R = BOX[sim.net.rooms[id]] || BOX[Object.keys(BOX)[0]], rn = off ? String((sim.net.roomNames || {})[sim.net.rooms[id]] || "") : "";
    taken.push([R[0], R[1], R[0] + Math.max(140, rn.length * 11.2 + 14), R[1] + 42]);   /* the room's name, top left */
    let spot = null;
    for (let y = R[1] + 44; y <= R[3] - 56 && !spot; y += 26) for (let x = R[0] + 50; x <= R[2] - 50 && !spot; x += 30) if (clear(box(x, y))) spot = { px: x, py: y };
    taken.pop();
    out[id] = spot || { px: (R[0] + R[2]) / 2, py: (R[1] + R[3]) / 2 };
    taken.push(box(out[id].px, out[id].py));
  }
  return out;
}
const shown = function (sim, id) { return !!sim.d[id] && !sim.d[id].boxed; };   /* a device still in its box isn't on either drawing */
function subOf(sim, id) {
  const x = sim.d[id];
  if (id === "router") return x.lan.ip;
  if (x.kind === "brouter") { const f = Object.keys(x.sw.ifs).filter(function (k) { return !(x.sw.links[k] && x.sw.links[k].far === "modem"); }).map(function (k) { return x.sw.ifs[k]; }).find(function (q) { return q.ip && q.ip !== "dhcp" && !q.shutdown; }); return f ? f.ip : x.sub; }   /* its first address set by hand once it has one, on the business's side: the provider's side, even with the fixed address set by hand (SB-J7), isn't the gateway anyone here uses */
  if (id === "printer") return x.ifaces[0].cfg.mode === "static" ? x.ifaces[0].cfg.ip : "DHCP";
  if (x.kind === "mswitch" && campus(sim)) { const A = sim.net.plan.annex, m = x.sw.svis && (x.sw.svis[sim.net.plan.vlans.mgmt.id] || (A && /^anx/.test(id) && x.sw.svis[A.mgmt.id])); return m && m.ip && !m.shutdown ? m.ip : x.sub; }   /* the campus's switches are managed on their management VLAN (the Annex's on its own, CP-J8) */
  if (x.kind === "mswitch") return x.sw.vlan1.ip && !x.sw.vlan1.shutdown ? x.sw.vlan1.ip : x.sub;   /* its management address once it has one */
  if (x.kind === "bap") return "DHCP";   /* the ceiling access point: its address is the student's to find (the router's DHCP list, the switch's neighbours), so the diagram doesn't give it */
  if (x.kind === "dcam") return x.ifaces[0].cfg.mode === "static" ? x.ifaces[0].cfg.ip : "DHCP";   /* a dome camera (SB-J5): its fixed address once it has one, as the records give it */
  if (x.kind === "injector" && /, CAM-/.test(x.label)) return x.label.replace(/^.*, /, "");   /* a camera's own injector: the camera it's labelled for */
  if (id === "camera") { const r = sim.d.router.dhcp.reservations.find(function (v) { return v.mac === x.ifaces[0].mac; }); return r ? r.ip : "DHCP"; }
  return x.sub || "";
}

/* the links as the simulation sees them right now */
export function linksOf(sim) {
  const out = [];
  const coax = sim.cable("c-coax");
  out.push({ a: "isp", b: "modem", kind: "coax", up: sim.cableUp(coax) && sim.net.isp.up, pa: "", pb: "CABLE IN", cable: "c-coax" });
  for (const c of sim.net.cables) {
    if (c.kind === "coax") continue;
    if (sim.d[c.a.dev].undocumented || sim.d[c.b.dev].undocumented) continue;
    if (sim.panelEnd(c)) {   /* the logical diagram leaves the patch panel out: a patched path is one link, switch to device, drawn from its cord */
      const pe = sim.panelEnd(c), v = /R$/.test(pe.port) ? null : sim.viaPanel(c);
      if (v) out.push({ a: v.a.dev, b: v.b.dev, kind: "copper", up: sim.cableUp(c), pa: v.a.port, pb: v.b.port, cable: c.id });
      continue;
    }   /* the diagram is the documentation: an undocumented box isn't on it */
    out.push({ a: c.a.dev, b: c.b.dev, kind: c.kind === "console" ? "console" : c.kind === "fibre" ? "fibre" : "copper", up: sim.cableUp(c), pa: sim.d[c.a.dev].kind === "injector" ? "" : c.a.port, pb: sim.d[c.b.dev].kind === "injector" ? "" : c.b.port, cable: c.id });   /* the injector's own port names are on its Physical tab: the diagram has no room for them */
  }
  const m = sim.d.mesh;
  if (m && shown(sim, "mesh") && shown(sim, "router") && sim.meshLink().kind !== "wired") out.push({ a: "router", b: "mesh", kind: "wifi", up: sim.meshLink().ok });   /* wired: its cable is drawn with the others */
  for (const id of ["phone", "laptop", "guest"]) { if (!sim.d[id]) continue; const l = sim.wifiLink(id); if (l && l.connected && !(sim.d[l.ap.id] && sim.d[l.ap.id].undocumented)) out.push({ a: l.ap.id, b: id, kind: "wifi", up: true }); }   /* joined to something not in the house: no line to draw */
  return out;
}

export function drawLogical(svg, sim, o) {
  svg.innerHTML = ""; defs(svg, "i-");
  const ids = ["isp", "modem", "router", "rtr", "tv", "switch", "msw", "meet", "bsw", "mpc", "mgr", "tech", "pc", "bpc", "hire", "printer", "injector", "injector2", "ap", "camera", "mesh", "phone", "laptop", "guest", "cinj1", "cam1", "cinj2", "cam2", "dpc1", "dpc2"].concat(campus(sim) ? ["edge", "core1", "core2", "dist1", "dist2", "acc1", "acc2", "acc3", "acc4", "sd1", "hd1", "pr1", "bn1", "bn2", "fin", "pr3", "tr1", "tr2", "anxc", "anxa", "cl1", "cl2", "fsrv", "bksrv", "spine1", "spine2", "leaf1", "leaf2", "leaf3", "hv1", "hv2", "hv3", "brt", "bsw2", "bpc1", "bpc2", "srt", "ssw", "spc1", "ont2", "bont", "fw", "web", "rlap", "cloud"] : []).filter(function (id) { return shown(sim, id) && !sim.d[id].undocumented; });
  /* the business with its cameras (SB-J5) is drawn taller: their injectors and cameras get rows of their own */
  const up5 = campus(sim) && (shown(sim, "ont2") || branchOn(sim)) ? (shown(sim, "rlap") ? 184 : 74) : 0;   /* the field laptop, out on the internet above the website (Level 5, work order 8) */   /* the branch's leased line leaves the edge router upward (Level 5, work order 3), and provider B's fibre terminal sits above it (work order 5): the diagram grows upward for them, every earlier one exactly as it was */
  svg.setAttribute("viewBox", campus(sim) ? "-44 " + (-26 - up5) + " 1150 " + ((hallOn(sim) ? 2420 : shopOn(sim) ? 1910 : branchOn(sim) ? 1540 : annexOn(sim) ? 1210 : 820) + up5) : sim.net.site === "business" && (shown(sim, "dpc1") || shown(sim, "dpc2")) ? "-180 -26 1016 " + CAM_H : "-6 -26 836 " + (sim.net.site === "business" && sim.d.cam1 ? CAM_H : 546));   /* the department's PCs (SB-J10), once out of their boxes, get a column of their own left of the back switch */
  const P = {}; ids.forEach(function (id) { P[id] = pos(sim, id); });
  if (P.injector && P.injector2) Object.assign(P.injector2, { x: 520, y: 190 });   /* both injectors out of the van: the second one moves up out of the way */
  const below = function (id) { return !P[id].lab || P[id].lab === "below"; };
  const gl = mk("g", {}), gn = mk("g", {}), gp = mk("g", {});
  svg.appendChild(gl); svg.appendChild(gn); svg.appendChild(gp);   /* port dots and labels sit above every line and device */
  const R = 34, links = linksOf(sim), pair = function (l) { return [l.a, l.b].sort().join("|"); }, many = {};
  /* the Training Annex (work order 8) is a block of its own under the main building: a link between the two (the fibre) is drawn as a
     labelled stub at each end, as a diagram of two buildings shows it, not as one line across everything between them */
  /* the branch across town (Level 5) likewise, a block of its own under the Annex's: its leased line a labelled stub at each end */
  if (annexOn(sim) || branchOn(sim)) {
    const blockOf = function (id) { return !P[id] ? -1 : P[id].y > HALL_Y ? 3 : P[id].y > BRANCH_Y ? 2 : P[id].y > ANNEX_Y ? 1 : 0; };   /* the data hall (work order 10): a building of its own on the diagram, though it's HQ's basement: the riser's run drawn as a stub at each end */
    for (let i = links.length - 1; i >= 0; i--) {
      const l = links[i]; if (!P[l.a] || !P[l.b] || blockOf(l.a) === blockOf(l.b)) continue;
      const sa = "_s:" + l.cable + ":a", sb = "_s:" + l.cable + ":b";
      P[sa] = stubEnd(P[l.a], blockOf(l.a), l.a); P[sb] = stubEnd(P[l.b], blockOf(l.b), l.b);
      links.splice(i, 1, { a: l.a, b: sa, pa: l.pa, pb: "", kind: l.kind, up: l.up, cable: l.cable, to: l.b }, { a: l.b, b: sb, pa: l.pb, pb: "", kind: l.kind, up: l.up, cable: l.cable, to: l.a });
    }
    if (annexOn(sim)) {
      gl.appendChild(mk("rect", { class: "zone", x: -30, y: ANNEX_Y + 10, width: 1120, height: 1172 - ANNEX_Y, rx: 14 }));
      const zt = mk("text", { class: "ns", x: 1074, y: ANNEX_Y + 38, "text-anchor": "end" }); zt.textContent = "THE TRAINING ANNEX, ACROSS THE CAR PARK"; gl.appendChild(zt);
    }
    if (branchOn(sim)) {
      const Bn = sim.net.plan.branch;
      gl.appendChild(mk("rect", { class: "zone", x: -30, y: BRANCH_Y + 10, width: 1120, height: 322, rx: 14 }));
      const zt = mk("text", { class: "ns", x: 1074, y: BRANCH_Y + 38, "text-anchor": "end" }); zt.textContent = "THE " + Bn.name.toUpperCase() + " BRANCH, ACROSS TOWN (" + Bn.km + " KM)"; gl.appendChild(zt);
    }
    if (shopOn(sim)) {   /* next door to the branch: its own block under the branch's, the cabler's run between the two routers drawn straight across */
      gl.appendChild(mk("rect", { class: "zone", x: -30, y: SHOP_Y + 10, width: 1120, height: 316, rx: 14 }));
      const zt = mk("text", { class: "ns", x: 1074, y: SHOP_Y + 38, "text-anchor": "end" }); zt.textContent = sim.net.plan.shop.name.toUpperCase() + ", NEXT DOOR TO THE BRANCH"; gl.appendChild(zt);
    }
    if (hallOn(sim)) {   /* the data hall, in HQ's basement: its own block under the shop's, the spines above the leaves, each leaf's host under it */
      gl.appendChild(mk("rect", { class: "zone", x: -30, y: HALL_Y + 10, width: 1120, height: 456, rx: 14 }));
      const zt = mk("text", { class: "ns", x: 1074, y: HALL_Y + 38, "text-anchor": "end" }); zt.textContent = "THE DATA HALL, IN HQ'S BASEMENT"; gl.appendChild(zt);
    }
  }
  const deg = {}; links.forEach(function (l) { many[pair(l)] = (many[pair(l)] || 0) + 1; deg[l.a] = (deg[l.a] || 0) + 1; deg[l.b] = (deg[l.b] || 0) + 1; });   /* two cables between the same two devices (your laptop's console and Ethernet to the switch) run side by side, fanning out from the busier device, where other ports' labels sit close */
  for (const id of ids) {
    const n = sim.d[id], p = P[id];
    const g = mk("g", { class: "nd" + (o.open === id ? " open" : ""), tabindex: "0", role: "button", transform: "translate(" + p.x + " " + p.y + ")", "aria-label": n.label + (subOf(sim, id) ? ", " + subOf(sim, id) : "") + ". Open it in the terminal." });
    g.dataset.d = id;
    g.appendChild(mk("rect", { x: -R, y: -R, width: R * 2, height: R * 2, rx: 12, class: "tile" }));
    g.appendChild(mk("use", { href: "#i-" + iconOf(sim, id), x: -R * 0.8, y: -R * 0.8, width: R * 1.6, height: R * 1.6 }));
    const ps = p.lab === "above" ? [0, -R - 30, 0, -R - 11, "middle"] : p.lab === "left" ? [-R - 12, -6, -R - 12, 13, "end"] : p.lab === "right" ? [R + 12, -6, R + 12, 13, "start"] : [0, R + 20, 0, R + 38, "middle"];
    const t1 = mk("text", { x: ps[0], y: ps[1], "text-anchor": ps[4], class: "nl" }); t1.textContent = n.kind === "injector" && /, CAM-/.test(n.label) ? "PoE injector" : n.label; g.appendChild(t1);   /* a camera's injector: the camera it's for under its name */
    const sub = subOf(sim, id); if (sub) { const t2 = mk("text", { x: ps[2], y: ps[3], "text-anchor": ps[4], class: "ns" }); t2.textContent = sub; g.appendChild(t2); }
    gn.appendChild(g);
  }
  /* every device's label, measured as drawn (in the font in use): a port marker never sits on one */
  const boxes = [];
  gn.querySelectorAll(".nd").forEach(function (g) { const p = P[g.dataset.d]; g.querySelectorAll(".nl, .ns").forEach(function (t) { let b; try { b = t.getBBox(); } catch (e) { return; } if (b.width) boxes.push({ x: p.x + b.x, y: p.y + b.y, w: b.width, h: b.height }); }); });
  const onLabel = function (x, y) { return boxes.some(function (b) { return x + 9 > b.x - 3 && x - 9 < b.x + b.w + 3 && y + 9 > b.y - 3 && y - 9 < b.y + b.h + 3; }); };
  const onPortName = function (x, y) { return [].slice.call(gp.querySelectorAll("text.pl")).some(function (t) { let b; try { b = t.getBBox(); } catch (er) { return false; } return x + 8 > b.x - 4 && x - 8 < b.x + b.width + 4 && y + 8 > b.y - 2 && y - 8 < b.y + b.height + 2; }); };
  /* the dots already drawn, as painted: a dot 6 across its middle and its ring 1 more; a diamond reaches 8.5 and its ring 1 more */
  const painted = function () { return [].slice.call(gp.querySelectorAll(".pd")).map(function (x) { const round = x.hasAttribute("cx"), cx = round ? +x.getAttribute("cx") : +x.getAttribute("x") + 6, cy = round ? +x.getAttribute("cy") : +x.getAttribute("y") + 6, r = round ? 7 : 9.5; return { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }; }); };
  /* a dot never sits on another: two lines leaving a device a few degrees apart carry their dots on until they part (the back switch's
     trunk and your laptop's console line reached the closet switch 9 degrees apart, their dots on each other) */
  const onDots = function (x, y, up) { const r = up ? 7 : 9.5; return painted().some(function (z) { return x - r < z.x + z.w + 2 && x + r > z.x - 2 && y - r < z.y + z.h + 2 && y + r > z.y - 2; }); };
  const seen = {}, runs = [];
  for (const l of links) {   /* every line first, so each port's name and dot can be kept off every other cable's line */
    const A0 = P[l.a], B0 = P[l.b]; if (!A0 || !B0) continue;
    const n = many[pair(l)], k = seen[pair(l)] = (seen[pair(l)] == null ? 0 : seen[pair(l)] + 1), sh = n >= 3 ? (k - (n - 1) / 2) * 30 : k * 30;   /* the first stays where it always ran; the next one runs beside it. Three or more (the file server's eno3, Level 5) sit either side of the straight line, so each still ends on its tiles (R 34) */
    const L0 = Math.hypot(B0.x - A0.x, B0.y - A0.y), nx = -(B0.y - A0.y) / L0, ny = (B0.x - A0.x) / L0, sg = l.a < l.b ? 1 : -1;
    const ea = deg[l.a] > deg[l.b] ? 0.4 : 1, eb = deg[l.b] > deg[l.a] ? 0.4 : 1;
    /* three or more: the busier device's end fans out to one side only, as a pair's second cable does (k * 12), clear of the device's other
       lines; the other end sits either side of the straight line (30 apart), so each still ends on its tile. In the same order at both ends,
       so they never cross */
    const shAt = function (e) { return n >= 3 ? (e < 1 ? k * 12 : (k - (n - 1) / 2) * 30) : sh * e; }, sa = shAt(ea), sb = shAt(eb);
    const A = Object.assign({}, A0, { x: A0.x + nx * sa * sg, y: A0.y + ny * sa * sg }), B = Object.assign({}, B0, { x: B0.x + nx * sb * sg, y: B0.y + ny * sb * sg });
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    const Rb = l.to ? 0 : R;   /* a stub's far end is the end of the line, not a device */
    const run = { l: l, k: k, A: A, B: B, L: L, ux: ux, uy: uy, x1: A.x + ux * R, y1: A.y + uy * R, x2: B.x - ux * Rb, y2: B.y - uy * Rb };
    run.lineEl = gl.appendChild(mk("line", { x1: run.x1, y1: run.y1, x2: run.x2, y2: run.y2, class: "lk lk-" + l.kind + (l.up ? "" : " lk-down"), "data-cable": l.cable || "wifi-" + l.b }));
    if (l.to) {   /* the stub's tag: where the line goes (placed again below, once every line is drawn) */
      const up = Math.abs(ux) < 0.2, t = mk("text", { class: "pl", "data-cable": l.cable, x: B.x + (up ? 10 : 6), y: B.y + (up ? 4 : -6), "text-anchor": "start" });
      t.textContent = "To " + stubName(sim, l.to); gp.appendChild(t); run.tagEl = t;
    }
    runs.push(run);
  }
  /* does a box (x, y, width, height) touch a line? (the line clipped to the box: Liang-Barsky) */
  const crosses = function (b, s) {
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1, P4 = [-dx, dx, -dy, dy], Q4 = [s.x1 - b.x, b.x + b.width - s.x1, s.y1 - b.y, b.y + b.height - s.y1]; let t0 = 0, t1 = 1;
    for (let i = 0; i < 4; i++) { if (P4[i] === 0) { if (Q4[i] < 0) return false; continue; } const r = Q4[i] / P4[i]; if (P4[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } }
    return true;
  };
  /* a stub's tag, placed once every line is drawn (EN-J3's drive, 1 December 2026: down from the edge router, "To the branch router" sat on
     core switch 2's link, and with easier reading on on "Gi0/9"): the first of a few lengths and sides where the tag touches no other line,
     no device's name and no tile, and stays on the diagram. The stub's line follows it; its port name and dot are placed on it after */
  const vb = (svg.getAttribute("viewBox") || "0 0 0 0").split(" ").map(Number);
  const segX = function (p1, p2, q1, q2) { const d = function (a, b, c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }; return d(p1, p2, q1) * d(p1, p2, q2) < 0 && d(q1, q2, p1) * d(q1, q2, p2) < 0; };   /* two lines cross */
  runs.filter(function (r) { return r.l.to && r.tagEl; }).forEach(function (run) {
    const A = run.A, t = run.tagEl, L0 = run.L, was = ["x", "y", "text-anchor"].map(function (k) { return t.getAttribute(k); });
    const tiles = ids.map(function (id) { return { x: P[id].x - R, y: P[id].y - R, w: 2 * R, h: 2 * R }; }), own = { x: A.x - R, y: A.y - R, w: 2 * R, h: 2 * R };
    const ovl = function (b, q) { return b.x < q.x + q.w && b.x + b.width > q.x && b.y < q.y + q.h && b.y + b.height > q.y; };
    const others = runs.filter(function (s) { return s !== run && s.l.kind !== "wifi"; });
    const lineOk = function (ux, uy, len) {   /* the stub's own line, from its device's edge to its end: across no other line, no name, no other tile */
      const p1 = { x: A.x + ux * (R + 2), y: A.y + uy * (R + 2) }, p2 = { x: A.x + ux * len, y: A.y + uy * len }, sg = { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
      return !others.some(function (s) { return segX(p1, p2, { x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }); }) && !boxes.some(function (q) { return crosses({ x: q.x, y: q.y, width: q.w, height: q.h }, sg); }) && !tiles.some(function (q) { return q.x !== own.x || q.y !== own.y ? crosses({ x: q.x, y: q.y, width: q.w, height: q.h }, sg) : false; });
    };
    const tagOk = function () {
      let b; try { b = t.getBBox(); } catch (e) { return true; } if (!b.width) return true;
      const pb = { x: b.x - 4, y: b.y - 2, width: b.width + 8, height: b.height + 4 };
      return pb.x >= vb[0] && pb.x + pb.width <= vb[0] + vb[2] && pb.y >= vb[1] && !boxes.some(function (q) { return ovl(pb, q); }) && !tiles.some(function (q) { return ovl(pb, q); }) && !others.some(function (s) { return crosses(pb, s); });
    };
    const turn = function (deg) { const r = deg * Math.PI / 180, c = Math.cos(r), n = Math.sin(r); return [run.ux * c - run.uy * n, run.ux * n + run.uy * c]; };
    for (const deg of [0, 70, -70, 50, -50, 85, -85]) {   /* its own way first; then round to either side, where there's room */
      const u = turn(deg), ux = u[0], uy = u[1], vert = Math.abs(ux) < 0.35;
      for (const len of [L0, L0 + 28, L0 + 56]) {
        if (!lineOk(ux, uy, len)) continue;
        const ex = A.x + ux * len, ey = A.y + uy * len;
        const spots = vert ? [[ex + 10, ey + 4, "start"], [ex - 10, ey + 4, "end"], [ex, ey + (uy > 0 ? 18 : -10), "middle"]] : [[ex + (ux > 0 ? 6 : -6), ey + (uy > 0 ? 16 : -8), ux > 0 ? "start" : "end"], [ex + (ux > 0 ? 6 : -6), ey + (uy > 0 ? -8 : 16), ux > 0 ? "start" : "end"]];
        for (const q of spots) {
          t.setAttribute("x", q[0]); t.setAttribute("y", q[1]); t.setAttribute("text-anchor", q[2]);
          if (tagOk()) { Object.assign(run, { B: { x: ex, y: ey }, L: len, ux: ux, uy: uy, x1: A.x + ux * R, y1: A.y + uy * R, x2: ex, y2: ey }); ["x1", "y1", "x2", "y2"].forEach(function (k) { run.lineEl.setAttribute(k, run[k]); }); return; }
        }
      }
    }
    ["x", "y", "text-anchor"].forEach(function (k, i) { t.setAttribute(k, was[i]); });   /* nowhere clear: where it was first put */
  });
  /* a stub's port name first (EN-J10's drive, 7 December 2026: the data hall's stub up from core switch 1 is too short to find a clear spot
     once core switch 2's "21" had taken the corner, so its "22" fell back on top of it); a long line's name has room to move along it */
  for (const run of runs.filter(function (r) { return r.l.to; }).concat(runs.filter(function (r) { return !r.l.to; }))) {
    const l = run.l, k = run.k, A = run.A, B = run.B, L = run.L, ux = run.ux, uy = run.uy;
    if (l.kind === "wifi") continue;
    /* on another cable's line, a port's name or dot reads as that cable's (SB-J4: the trunk's "23" under your laptop's console line) */
    const onLine = function (b) { return runs.some(function (s) { return s !== run && crosses(b, s); }); };
    const dotOnLine = function (x, y) { const r = (l.up ? 7 : 9.5) + 3; return onLine({ x: x - r, y: y - r, width: 2 * r, height: 2 * r }); };   /* a dot clear of every other line, with room to see it is */
    [[l.a, 1, l.pa, A], [l.b, -1, l.pb, B]].forEach(function (e) {
      if (String(e[0]).indexOf("_s:") === 0) return;   /* a stub's far end: no port there */
      const D = e[3], dx2 = ux * e[1], dy2 = uy * e[1];
      let off = (dy2 > 0.5 ? (below(e[0]) ? R + 56 : R + 24) : R + 12) + (k && deg[e[0]] > 2 ? 22 : 0);   /* the second cable's port on a busy device: further along, clear of the first's */
      let px = D.x + dx2 * off, py = D.y + dy2 * off; const off0 = off;
      for (let g = 0; (onLabel(px, py) || (!e[2] && onPortName(px, py)) || onDots(px, py, l.up) || dotOnLine(px, py)) && g < 40 && off + 4 < L / 2; g++) { off += 4; px = D.x + dx2 * off; py = D.y + dy2 * off; }   /* slide along its line until it's clear of every label and every dot (a dot with no name: of every port name too) */
      if (e[2]) {
        /* the port's name, measured as drawn: where the near end's rule puts it if that's clear (across: above the line, the far end's
           below, so two never collide; up or down: beside it); else the other side of the line; else both again further along; else on the
           line itself. Clear
           means on the diagram and off every device's label and tile and every port name already placed. The dot goes with it */
        const t = mk("text", { class: "pl", "data-cable": l.cable || "" }); t.textContent = e[2]; gp.appendChild(t);
        const ov = function (b, q) { return b.x < q.x + q.w && b.x + b.width > q.x && b.y < q.y + q.h && b.y + b.height > q.y; };
        const placed = [].slice.call(gp.querySelectorAll("text.pl")).filter(function (x) { return x !== t; }).map(function (x) { try { const b = x.getBBox(); return { x: b.x, y: b.y, w: b.width, h: b.height }; } catch (er) { return null; } }).filter(Boolean);
        const tiles = ids.map(function (id) { return { x: P[id].x - R, y: P[id].y - R, w: 2 * R, h: 2 * R }; });
        /* the dots already drawn, and this port's own: a dot is drawn over whatever is under it, so neither may sit on the name's plate
           (with easier reading on, port 1's own dot sat on the bottom of its "1") */
        const dots = painted();
        const plate = function () { let b; try { b = t.getBBox(); } catch (er) { return null; } return b.width ? { x: b.x - 4, y: b.y - 2, width: b.width + 8, height: b.height + 4 } : null; };
        const dotAt = function (q) { const r = l.up ? 7 : 9.5; return { x: q[0] - r, y: q[1] - r, w: 2 * r, h: 2 * r }; };
        const grow = function (z) { const g = z.w > 15 ? DOT_GAP : 0; return { x: z.x - g, y: z.y - g, w: z.w + 2 * g, h: z.h + 2 * g }; };   /* a diamond (19 across as painted) */
        const onDot = function (q) { const pb = plate(); return !!pb && (ov(pb, dotAt(q)) || dots.some(function (z) { return ov(pb, grow(z)); })); };   /* its own dot sits beside it by design: the gap is from other cables' dots */
        const put = function (o, flip) {
          const qx = D.x + dx2 * o, qy = D.y + dy2 * o; let tx, ty, anc;
          if (flip === "on") { t.setAttribute("text-anchor", "middle"); for (let s = 20; s <= 80; s += 4) { t.setAttribute("x", qx + dx2 * s); t.setAttribute("y", qy + dy2 * s + 5); if (!onDot([qx, qy])) break; } return [qx, qy]; }   /* on its own line just past its dot, on its plate, like a label on the cable */
          if (Math.abs(dy2) < 0.5) { tx = qx; ty = (e[1] === 1) !== flip ? qy - 15 : qy + 27; anc = dx2 > 0 ? "start" : "end"; }
          else { let side = Math.abs(dx2) < 0.2 ? 1 : Math.sign(dx2); if (flip) side = -side; tx = qx + side * 18; ty = qy + 5; anc = side > 0 ? "start" : "end"; }
          t.setAttribute("x", tx); t.setAttribute("y", ty); t.setAttribute("text-anchor", anc); return [qx, qy];
        };
        const clear = function (q) { let b; try { b = t.getBBox(); } catch (er) { return true; } if (!b.width) return true; const d = dotAt(q), gg = l.up ? 0 : DOT_GAP, db = { x: d.x - 4 - gg, y: d.y - 2 - gg, width: d.w + 8 + 2 * gg, height: d.h + 4 + 2 * gg }; return !onLabel(q[0], q[1]) && b.x >= -4 && b.x + b.width <= 828 && !boxes.some(function (z) { return ov(b, z); }) && !placed.some(function (z) { return ov(b, z) || ov(db, z); }) && !tiles.some(function (z) { return ov(b, z); }) && !onDot(q) && !onDots(q[0], q[1], l.up) && (!strict || (!dotOnLine(q[0], q[1]) && !onLine({ x: b.x + 1, y: b.y + 1, width: b.width - 2, height: b.height - 2 }))); };
        let at = null, strict = true;
        /* first clear of every other cable's line too, in its own half of its line; where lines crowd too close for that (three meeting at
           a switch's corner), clear of every name, tile and dot as before; and where a short line's half is all taken (its dot on the
           switch's own name), further along its line, its dot still before the far end's own (the printer's "3" at the closet switch, 25 October 2026). A crowded corner never ends with one name on another */
        /* (17 November 2026) and, before giving up on other lines, nearer its own device than the rule's spot: on a short link whose rule
           spot is where another link crosses it (distribution switch 2's port to the 2F access switch, CP-J6), the clear spot is nearer */
        for (const [st, from, to] of [[true, off, L / 2], [true, R + 12, off], [false, off0, L / 2], [false, off0, L - R - 26]]) {
          strict = st;
          for (let o = from; o + 4 < to && !at; o += 8) for (const flip of [false, true]) { const q = put(o, flip); if (clear(q)) { at = q; break; } }
          for (let o = from; o + 4 < to && !at; o += 8) { const q = put(o, "on"); if (clear(q)) at = q; }   /* neither side clear anywhere: on the line itself */
          if (at) break;
        }
        if (!at) at = put(off, false);   /* nowhere clear: where the rule puts it */
        px = at[0]; py = at[1];
      }
      if (l.up) gp.appendChild(mk("circle", { cx: px, cy: py, r: 6, class: "pd pd-up", "data-cable": l.cable || "" }));
      else gp.appendChild(mk("rect", { x: px - 6, y: py - 6, width: 12, height: 12, transform: "rotate(45 " + px + " " + py + ")", class: "pd pd-down", "data-cable": l.cable || "" }));
    });
  }
  plates(svg, ".nl, .ns, .pl");
}

/* a dead link's diamond never touches another port name's plate (18 November 2026): on a phone, where the diagram is drawn small, the
   diamond touching "Gi0/2"'s plate bled into the name's own pixels (6.47:1, CP-J7 on campus 4242). It keeps this much clear of every
   plate (only the diamond: the round dots sit as close on every level and measure clean) */
const DOT_GAP = 4;
/* the Training Annex's block on the logical diagram (CP-J8): everything drawn below this line is in the other building */
const HALL_Y = 1920;   /* the data hall's block (Level 5, work order 10), under the shop's */
const ANNEX_Y = 850, BRANCH_Y = 1180, BRANCH_ROOMS = ["bcomms", "boffice"], SHOP_Y = 1550, TOWN_ROOMS = ["bcomms", "boffice", "scomms", "sfloor"];   /* the shop next door to the branch, across town too (work order 4) */   /* and below this one, in the branch across town (Level 5, work order 3) */
/* up from the Annex's or the branch's end; up and right from the main building's, but down from the edge router, at the top of the diagram */
const stubEnd = function (p, block, id) { return block > 0 ? { x: p.x, y: p.y - 72 } : id === "edge" ? { x: p.x, y: p.y - 72 } : { x: p.x + 50, y: p.y - 62 }; };   /* the edge router's: straight up, into room the diagram grows for it (EN-J3's drive, 1 December 2026: down, it landed among the core's links) */
const stubName = function (sim, id) { const L = sim.d[id].label; return /^Annex /.test(L) || / router$/.test(L) ? "the " + L.replace(/^[A-Z](?=[a-z])/, function (m) { return /^Annex /.test(L) ? m : m.toLowerCase(); }) : L.replace(/^[A-Z](?=[a-z])/, function (m) { return m.toLowerCase(); }); };
/* the house: rooms, devices, and the cable runs as they really are */
const RUNS = {
  "c-coax": ["M722 38 C 706 66 676 92 652 108"],
  "c-modem-router": ["M650 110 L560 150"],
  "c-router-tv": ["M560 150 C 600 196 640 228 680 240"],
  "c-router-switch": ["M560 150 C 500 150 460 110 420 110", "M420 110 L 250 200"],
  "c-switch-pc": ["M250 200 L 110 140"],
  "c-switch-printer": ["M250 200 L 360 140"],
  "c-switch-inj": ["M250 200 L 170 222"],
  "c-inj-camera": ["M170 222 C 200 420 600 440 720 448"],
  "c-rogue": ["M250 200 L 330 235"]
};
/* the office's and the business's runs and names are in SITES: the provider's line comes in on the closet wall, beside the modem */
const PLAN_NAME = { ap: "Access point", rtr: "Business router", bpc: "Back PC", hire: "New hire's PC", bsw: "Back office switch", pp: "Patch panel", mgr: "Manager's PC", mjack: "Wall jack", ojack: "Wall jack", msw: "Managed switch", meet: "Back office switch", mpc: "Back office PC", tech: "Your laptop", injector: "PoE injector", injector2: "PoE+ injector", modem: "Modem", router: "Router", tv: "Smart TV", switch: "Switch", pc: "Office PC", printer: "Printer", camera: "Camera", mesh: "Mesh node", laptop: "Laptop", phone: "Phone", guest: "Guest's phone", rogue: "Old router",
  cinj1: "PoE injector", cam1: "Ceiling camera", cinj2: "PoE injector", cam2: "Back door camera", mphone: "Manager's phone", dpc1: "Department PC", dpc2: "Department PC", printer2: "Label printer", intruder: "Unknown laptop" };
export function drawPlan(svg, sim, o) {
  svg.innerHTML = ""; defs(svg, "p-");
  svg.setAttribute("viewBox", "20 20 970 " + (hallOn(sim) ? 2135 : shopOn(sim) ? 1745 : branchOn(sim) ? 1485 : annexOn(sim) ? 1225 : campus(sim) ? 975 : sim.net.site === "business" && sim.net.roomNames.dept ? 765 : sim.net.site === "business" && sim.d.cam2 ? 600 : 510));   /* with the department's room (SB-J10) below the back room: taller again */   /* the business with its cameras (SB-J5): a strip outside, under the back door, for the back door camera */
  const build = sim.net.extra.build, off = office(sim);   /* a build house shows upstairs as the back bedroom and the landing; the office is its own plan */
  const site = siteOf(sim);
  let h = off ? site.rooms(sim) : '<rect class="room" x="30" y="30" width="390" height="270"/><rect class="room" x="420" y="30" width="340" height="270"/><rect class="room" x="30" y="300" width="390" height="220"/><rect class="room" x="420" y="300" width="340" height="220"/>' +
    (build ? '<rect class="room" x="790" y="30" width="190" height="170"/><rect class="room" x="790" y="200" width="190" height="130"/><path class="door" d="M850 200h40"/>' : '<rect class="room" x="790" y="30" width="190" height="230"/>') +
    '<path class="door" d="M380 300h30M520 300h40M420 400v40"/><rect class="plate" x="413" y="98" width="14" height="24"/><rect class="plate" x="714" y="32" width="16" height="10"/>';
  /* the rooms' names go above the cable runs: a run the student lays can cross one, and the name stays on its own plate */
  const names = off ? site.names(sim) : '<text class="rl" x="46" y="60">OFFICE</text><text class="rl" x="436" y="60">LIVING ROOM</text><text class="rl" x="46" y="330">GARAGE</text><text class="rl" x="436" y="330">KITCHEN</text>' +
    (build ? '<text class="rl" x="806" y="60">BACK BEDROOM</text><text class="rl" x="806" y="230">LANDING</text>' : '<text class="rl" x="806" y="60">UPSTAIRS</text>') + '<text class="rl" x="800" y="512">FRONT DOOR</text>';
  const FIXED_RUNS = off ? site.runs : RUNS, nameOf = function (id) { const x = sim.d[id]; if (x.kind === "injector" && /, CAM-/.test(x.label)) return "Injector " + x.label.replace(/^.*, /, ""); return (off && site.plan[id]) || ((sim.net.site === "business" || campus(sim)) && x.label) || PLAN_NAME[id]; };   /* a camera's injector (SB-J5) by the camera it's labelled for */   /* the business's PCs by their own names (the reception PC, the till) */
  const ids = (campus(sim) ? Object.keys(CAMPUS_LAYOUT).filter(function (id) { return id !== "isp" && !(sim.d[id] && (sim.d[id].remote || sim.d[id].cloud)); }) : Object.keys(PLAN_NAME)).filter(function (id) { return shown(sim, id); }), P = planSpots(sim, ids);
  let anyDown = false;
  const runs = [], routed = sim.net.site === "business" || campus(sim);
  for (const c of sim.net.cables) {
    if ([c.a, c.b].some(function (e) { return sim.d[e.dev] && sim.d[e.dev].kind === "patchpanel" && !/R$/.test(e.port); })) continue;   /* the patch cords stay inside the rack: the plan shows the runs out to the rooms */
    let paths = FIXED_RUNS[c.id] && !build ? FIXED_RUNS[c.id] : null;
    if (c.id === "c-coax") paths = FIXED_RUNS[c.id];
    /* the campus's duct to the Training Annex (CP-J8): the fibre goes down the riser beside the closets and out under the car park, as the
       installers pulled it, not across the floors in between */
    if (!paths && campus(sim) && c.kind === "fibre" && (sim.net.rooms[c.a.dev] === "acomms") !== (sim.net.rooms[c.b.dev] === "acomms")) {
      const X = sim.net.rooms[c.a.dev] === "acomms" ? P[c.a.dev] : P[c.b.dev], H = X === P[c.a.dev] ? P[c.b.dev] : P[c.a.dev];
      if (X && H) { runs.push({ c: c, d: ["M" + H.px + " " + H.py + " L 375 250 L 375 330 L 215 330 L 215 975 L 370 975 L 370 1050 L " + X.px + " " + X.py], mid: [215, 650] }); continue; }   /* down between the data room's names, along under them to the riser, out under the car park and in by the comms room's far wall */
    }
    /* the branch's leased line (Level 5, work order 3): the provider's fibre runs 8.4 km across town, so the plan shows each end of it, labelled,
       as a plan of two buildings does: up from the HQ end to its room's wall, and from the branch's end along and up to the branch's wall */
    if (!paths && branchOn(sim) && (TOWN_ROOMS.indexOf(sim.net.rooms[c.a.dev]) >= 0) !== (TOWN_ROOMS.indexOf(sim.net.rooms[c.b.dev]) >= 0)) {   /* the shop next door is across town too: its run to the branch is an ordinary one */
      const inB = TOWN_ROOMS.indexOf(sim.net.rooms[c.a.dev]) >= 0, X = P[inB ? c.a.dev : c.b.dev], H = P[inB ? c.b.dev : c.a.dev], Hb = campusBox(sim)[sim.net.rooms[inB ? c.b.dev : c.a.dev]];
      if (X && H && Hb) { runs.push({ c: c, d: ["M" + H.px + " " + (H.py - 24) + " L " + H.px + " " + Hb[1], "M" + (X.px + 24) + " " + X.py + " L 360 " + X.py + " L 360 1245"], mid: [360, Math.round((X.py + 1245) / 2)], tags: [[H.px + 8, Hb[1] + 20, "LEASED LINE"], [H.px + 8, Hb[1] + 44, "TO THE " + sim.net.plan.branch.name.toUpperCase() + " BRANCH"], [368, 1237, "TO HQ, " + sim.net.plan.branch.km + " KM"]] }); continue; }
    }
    /* a run up the riser between the data hall in HQ's basement and the building above it (Level 5, work order 10): the hall is drawn as a band
       of its own at the foot of the plan, so the run is shown as each end of it, labelled, as the leased line is: from the hall's end straight
       up to the hall's top wall; from the other end steeply up and right, short of its room's top wall (provider B's run to its fibre ONT arcs over core switch 1:
       a shallow stub met it there and read as part of it; a steep one crosses it). Both tags are kept clear by the runs routed after them (rtag) */
    if (!paths && hallOn(sim) && (sim.net.rooms[c.a.dev] === "hall") !== (sim.net.rooms[c.b.dev] === "hall")) {
      const inH = sim.net.rooms[c.a.dev] === "hall", X = P[inH ? c.a.dev : c.b.dev], H = P[inH ? c.b.dev : c.a.dev], Hb = campusBox(sim)[sim.net.rooms[inH ? c.b.dev : c.a.dev]], top = campusBox(sim).hall[1];
      const far = sim.d[inH ? c.b.dev : c.a.dev].label.toUpperCase();
      if (X && H && Hb) { runs.push({ c: c, d: ["M" + X.px + " " + (X.py - 24) + " L " + X.px + " " + top, "M" + (H.px + 20) + " " + (H.py - 24) + " L " + (H.px + 40) + " " + (Hb[1] + 14)], mid: [X.px, Math.round((X.py - 24 + top) / 2)], tags: [[X.px + 8, top + 22, "UP THE RISER TO " + far, "rtag"], [H.px + 48, Hb[1] + 20, "TO THE DATA HALL", "rtag"]] }); continue; }
    }
    /* the cabler's run from the branch router to the shop router next door (Level 5, work order 4): out of the router's lower right, down a lane
       of its own and in from the right, clear of the branch switch's name and the shop's room name (EN-J4's drive, 1 December 2026: drawn as an
       ordinary bowed run it passed under "SHOP BACK ROOM") */
    if (!paths && shopOn(sim) && [c.a.dev, c.b.dev].sort().join() === "brt,srt" && P.brt && P.srt) { runs.push({ c: c, d: ["M" + (P.brt.px + 24) + " " + (P.brt.py + 14) + " L 300 " + (P.brt.py + 14) + " L 300 " + P.srt.py + " L " + (P.srt.px + 24) + " " + P.srt.py], mid: [300, Math.round((P.brt.py + P.srt.py) / 2)] }); continue; }
    /* the branch router to the branch's own fibre ONT on the office's front wall (Level 5, work order 7): out of the router's upper right, above
       the leased line and the shop's run, into the office and along under its name to the terminal */
    if (!paths && [c.a.dev, c.b.dev].sort().join() === "bont,brt" && P.brt && P.bont) { runs.push({ c: c, d: ["M" + (P.brt.px + 24) + " " + (P.brt.py - 12) + " L 410 " + (P.brt.py - 12) + " L 410 " + P.bont.py + " L " + (P.bont.px - 24) + " " + P.bont.py], mid: [640, P.bont.py] }); continue; }
    /* the edge router to the firewall (Level 5, work order 6): bowed downward, under core switch 1's tile and clear of the leased line's label
       above (bowed up, it ran through "TO THE ... BRANCH") */
    const pair = [c.a.dev, c.b.dev].sort().join();
    if (!paths && campus(sim) && pair === "edge,fw" && P.edge && P.fw) { runs.push({ c: c, d: ["M" + (P.edge.px + 24) + " " + P.edge.py + " L 360 " + P.edge.py + " L 360 164 L 530 164 L 530 " + (P.fw.py + 12) + " L " + (P.fw.px - 24) + " " + (P.fw.py + 12)], mid: [445, 164] }); continue; }   /* down the gap between the row's names, along under them, up beside core switch 1 and into the firewall's side */
    if (!paths && campus(sim) && pair === "core1,fw" && P.core1 && P.fw) { runs.push({ c: c, d: ["M" + (P.core1.px + 24) + " " + (P.core1.py - 10) + " L " + (P.fw.px - 24) + " " + (P.fw.py - 10)], mid: [Math.round((P.core1.px + P.fw.px) / 2), P.core1.py - 10] }); continue; }   /* straight across the top */
    /* the service desk's three runs once the data room is wider (Level 5, work order 6): down from the 1F access switch, along the bottom of the
       data room, up beside the service desk's wall and in to each device, so none passes under another device's name */
    const svcIx = ["acc1,sd1", "acc1,pr1", "acc1,hd1"].indexOf(pair);
    if (!paths && campus(sim) && srvIn(sim, "fw") && svcIx >= 0 && P.acc1) { const D = P[c.a.dev === "acc1" ? c.b.dev : c.a.dev], ly = 339, lx = 762;   /* one bundle: along under the bottom row's names, up between the web server's name and the wall */ if (D) { runs.push({ c: c, d: ["M" + (P.acc1.px - 8 + svcIx * 8) + " " + (P.acc1.py + 24) + " L " + (P.acc1.px - 8 + svcIx * 8) + " " + ly + " L " + lx + " " + ly + " L " + lx + " " + D.py + " L " + (D.px - 24) + " " + D.py], mid: [lx, Math.round((ly + D.py) / 2)] }); continue; } }
    if (!paths) {   /* a run the student laid (or any run in build mode): drawn between where its two devices really are, bowed a little so two never sit on one line */
      const A = P[c.a.dev], Bp = P[c.b.dev]; if (!A || !Bp) continue;
      if (routed) { runs.push({ c: c, A: A, B: Bp, d: null, mid: null }); continue; }   /* the business's runs find their own way, once the devices and their names are drawn (below) */
      const dx = Bp.px - A.px, dy = Bp.py - A.py, L = Math.hypot(dx, dy) || 1, k = 0.12 * L * (runs.length % 2 ? -1 : 1);
      const cx = (A.px + Bp.px) / 2 - dy / L * k, cy = (A.py + Bp.py) / 2 + dx / L * k;
      runs.push({ c: c, d: ["M" + A.px + " " + A.py + " Q " + Math.round(cx) + " " + Math.round(cy) + " " + Bp.px + " " + Bp.py], mid: [(A.px + 2 * cx + Bp.px) / 4, (A.py + 2 * cy + Bp.py) / 4] });
      continue;
    }
    const n = (paths[paths.length - 1].match(/-?\d+/g) || []).map(Number);   /* halfway along the run itself: a straight line's middle, or a curve's */
    const mid = n.length === 8 ? [(n[0] + 3 * n[2] + 3 * n[4] + n[6]) / 8, (n[1] + 3 * n[3] + 3 * n[5] + n[7]) / 8] : n.length >= 4 ? [(n[0] + n[n.length - 2]) / 2, (n[1] + n[n.length - 1]) / 2] : null;
    runs.push({ c: c, d: paths, mid: mid });
  }
  const runClass = function (r, up) { return up ? (r.c.kind === "coax" ? "run-coax" : r.c.kind === "console" ? "run-con" : r.c.kind === "fibre" ? "run-fib" : "run") : "run-bad"; };
  for (const r of runs) {
    const up = sim.cableUp(r.c); if (!up) anyDown = true;
    if (!r.d) continue;
    for (const d of r.d) h += '<path data-ends="' + r.c.a.dev + ' ' + r.c.b.dev + '" class="' + runClass(r, up) + '" d="' + d + '"/>';
  }
  const tags = runs.filter(function (r) { return r.tags; }).map(function (r) { return r.tags.map(function (t) { return '<text class="ns' + (t[3] ? " " + t[3] : "") + '" x="' + t[0] + '" y="' + t[1] + '">' + t[2].replace(/'/g, "&#39;") + "</text>"; }).join(""); }).join("");   /* the branch's leased line: where each end goes */
  svg.innerHTML += h + names + tags;
  const K = sim.d.cab, inK = K ? K.holds.filter(function (d) { return !!P[d]; }) : [];
  if (K && inK.length) {   /* the closet cabinet (SB-J6): a frame round what it holds, its state in words between them; it opens the cabinet's window */
    const xs = inK.map(function (d) { return P[d].px; }), ys = inK.map(function (d) { return P[d].py; }), x0 = Math.min.apply(null, xs) - 32, x1 = Math.max.apply(null, xs) + 32, y0 = Math.min.apply(null, ys) - 32, y1 = Math.max.apply(null, ys) + 32;
    const st = K.open ? "OPEN" : K.locked ? (K.key ? "LOCKED, KEY IN" : "LOCKED") : "SHUT";
    const g = mk("g", { class: "pcab" + (o.open === "cab" ? " open" : ""), tabindex: "0", role: "button", "aria-label": "Open the closet cabinet in the terminal. Its door: " + st.toLowerCase() + "." });
    g.dataset.d = "cab";
    g.appendChild(mk("rect", { class: "cabframe", x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 10 }));
    const t = mk("text", { class: "cabl", x: (x0 + x1) / 2, y: Math.max.apply(null, ys) - 30, "text-anchor": "middle" }); t.textContent = "CABINET: " + st; g.appendChild(t);   /* just above the lowest device's tile, so it sits between them, or over the one it holds (SB-J9's start, the router still boxed: at the frame's middle it fell behind the switch's tile) */
    svg.appendChild(g);
    try { const b = t.getBBox(), C = BUSINESS_ROOM_BOX.closet, w = b.width + 8; t.setAttribute("x", Math.round(Math.min(Math.max((x0 + x1) / 2, C[0] + 6 + w / 2), C[2] - 6 - w / 2))); } catch (e) {}   /* inside the closet's walls, however long its state ("LOCKED, KEY IN") */
  }
  for (const id of ids) {
    const p = P[id];
    const g = mk("g", { class: "pdev" + (o.open === id ? " open" : ""), tabindex: "0", role: "button", transform: "translate(" + p.px + " " + p.py + ")", "aria-label": "Open " + sim.d[id].label + " in the terminal" });
    g.dataset.d = id;
    g.appendChild(mk("rect", { class: "tile", x: -24, y: -24, width: 48, height: 48, rx: 9 }));
    g.appendChild(mk("use", { href: "#p-" + iconOf(sim, id), x: -20, y: -20, width: 40, height: 40 }));
    const t = mk("text", { class: "ns", y: 47, "text-anchor": "middle" }); t.textContent = id === "laptop" && sim.d.laptop.label === "New laptop" ? "New laptop" : nameOf(id); g.appendChild(t);
    svg.appendChild(g);
  }
  if (routed) routeRuns(svg, runs.filter(function (r) { return !r.d; }).sort(function (p, q) { return Math.hypot(p.B.px - p.A.px, p.B.py - p.A.py) - Math.hypot(q.B.px - q.A.px, q.B.py - q.A.py); }), ids, P, function (r) { return runClass(r, sim.cableUp(r.c)); }, K ? K.holds : []);
  /* a diamond on each run that's down, and the words for it. It starts halfway along the run and slides along it to the first
     spot clear of every name (with its plate), tile and diamond already drawn: halfway, SB-J9's router-to-modem run put it on
     "Business router" and the cabinet's label (AAA 1.08:1). Where halfway is clear, it stays there */
  const words = [], tiles = [];   /* what a diamond may not cover: words first (a diamond on a name or the cabinet's label makes it unreadable), then tiles */
  svg.querySelectorAll(".ns, .rl, .cabl").forEach(function (n) { let b; try { b = n.getBBox(); } catch (e) { return; } if (!b.width) return; const tf = n.closest("[transform]"), m = tf && /translate\(([-\d.]+) ([-\d.]+)\)/.exec(tf.getAttribute("transform")), dx = m ? +m[1] : 0, dy = m ? +m[2] : 0; words.push([b.x + dx - 4, b.y + dy - 2, b.x + dx + b.width + 4, b.y + dy + b.height + 2]); });
  for (const id of ids) tiles.push([P[id].px - 24, P[id].py - 24, P[id].px + 24, P[id].py + 24]);
  const clearOf = function (x, y, list) { const q = [x - 12.5, y - 12.5, x + 12.5, y + 12.5]; return list.every(function (b) { return q[2] < b[0] || q[0] > b[2] || q[3] < b[1] || q[1] > b[3]; }); };   /* the diamond turned 45 degrees reaches 11.3 from its middle, and its ring a little more */
  for (const r of runs) {
    if (sim.cableUp(r.c) || !r.mid) continue;
    let x = r.mid[0], y = r.mid[1];
    const all = words.concat(tiles);
    if (!clearOf(x, y, all)) {   /* along the run: first a spot clear of everything; on a run that is covered end to end (SB-J9's router to its switch, under the router's name and the cabinet's label), a spot clear of the words, on a tile's edge */
      const tp = mk("path", { d: r.d[r.d.length - 1], fill: "none" }); svg.appendChild(tp);
      try { const L = tp.getTotalLength(), at = []; for (let k = 1; k <= 18; k++) at.push(0.5 + k * 0.025, 0.5 - k * 0.025);
        const pt = function (s) { return tp.getPointAtLength(L * s); };
        let q = at.map(pt).find(function (v) { return clearOf(v.x, v.y, all); });
        if (!q && !clearOf(x, y, words)) q = at.map(pt).find(function (v) { return clearOf(v.x, v.y, words); });
        if (q) { x = q.x; y = q.y; } } catch (e) {}
      tp.remove();
    }
    words.push([x - 12.5, y - 12.5, x + 12.5, y + 12.5]);
    svg.appendChild(mk("rect", { x: x - 8, y: y - 8, width: 16, height: 16, transform: "rotate(45 " + x + " " + y + ")", class: "pd-down" }));
  }
  if (anyDown) { const t = mk("text", { class: "ns", x: 46, y: hallOn(sim) ? 2137 : shopOn(sim) ? 1747 : branchOn(sim) ? 1487 : annexOn(sim) ? 1227 : campus(sim) ? 977 : 505 }); t.textContent = "red dashed run: no link"; svg.appendChild(t); }   /* the campus's: under its third floor */   /* on the garage floor (the office's entrance): nothing else is there */
  plates(svg, ".rl, .ns, .cabl", "#f4f6fb");
}
/* the small office: the network closet (the provider's line comes in on its wall), the front desk, the manager's office,
   the open-plan office, the meeting room, and the entrance under the closet */
function officeRooms() {
  const B = OFFICE_ROOM_BOX, r = function (k) { const b = B[k]; return '<rect class="room" x="' + b[0] + '" y="' + b[1] + '" width="' + (b[2] - b[0]) + '" height="' + (b[3] - b[1]) + '"/>'; };
  return r("closet") + r("front") + r("manager") + r("open") + r("meeting") + '<rect class="room" x="30" y="370" width="270" height="150"/>' +
    '<path class="door" d="M300 300v40M220 370h50M640 200v40M660 420v40M420 270h40M120 520h60"/><rect class="plate" x="26" y="108" width="14" height="24"/>';
}
/* the small business: the network closet (the provider's line on its wall), the counter or reception, the manager's office,
   the waiting area or café floor, the back (treatment rooms, kitchen, workshop), and the entrance under the closet. Its rooms'
   names are the business's own */
/* the business's runs (busier than a house's or the office's): each one a curve between its two devices, the least bent of the
   curves that pass under no other device's tile or name (with its plate and a little room round both), stay on the plan, keep
   off the rooms' names and the cabinet's label, and don't run alongside a run already drawn (crossing one is fine; running
   beside it reads as one cable). Where no curve is clear, the one that covers least. The bends tried: each third of the way
   along, pushed to one side or the other, so a run can swing round a device or thread between two. The shortest runs are laid
   first, so a short one (a console cable, a run inside one room) goes straight and the long ones find their way round it */
const BEND = [0, 12, -12, 24, -24, 36, -36, 50, -50, 65, -65, 80, -80, 100, -100, 120, -120, 145, -145, 170, -170];
const CURVES = (function () {
  const out = [], w = function (p) { return Math.abs(p[0]) + Math.abs(p[1]) + 0.5 * Math.abs(p[0] - p[1]); };
  for (const a of BEND) for (const b of BEND) out.push([a, b]);
  return out.sort(function (p, q) { return w(p) - w(q); });
})();
const ROUTES = new Map();
function routeRuns(svg, todo, ids, P, cls, held) {
  if (!todo.length) return;
  const vb = svg.getAttribute("viewBox").split(" ").map(Number), X0 = vb[0] + 4, Y0 = vb[1] + 4, X1 = vb[0] + vb[2] - 4, Y1 = vb[1] + vb[3] - 4;
  const boxOf = function (n, px, py) {
    let b; try { b = n.getBBox(); } catch (e) { return null; } if (!b.width) return null;
    const tf = n.closest("[transform]"), m = tf && /translate\(([-\d.]+) ([-\d.]+)\)/.exec(tf.getAttribute("transform")), dx = m ? +m[1] : 0, dy = m ? +m[2] : 0;
    return [b.x + dx - px, b.y + dy - py, b.x + dx + b.width + px, b.y + dy + b.height + py];
  };
  const R = 5, dev = [], lab = [], cab = [], walls = [];   /* R: the room kept round a tile or a name's plate (4 by 2, as plates() draws it) */
  for (const id of ids) dev.push([[P[id].px - 24 - R, P[id].py - 24 - R, P[id].px + 24 + R, P[id].py + 24 + R], id]);
  svg.querySelectorAll(".pdev .ns").forEach(function (t) { const b = boxOf(t, 4 + R, 2 + R); if (b) dev.push([b, t.closest(".pdev").dataset.d]); });
  svg.querySelectorAll(".rl, .rtag").forEach(function (t) { const b = boxOf(t, 4, 2); if (b) lab.push(b); });   /* rtag: the data hall's riser tag (Level 5, work order 10); the branch's tags, drawn before it, are left as they were */
  svg.querySelectorAll(".cabl").forEach(function (t) { const b = boxOf(t, 4, 2); if (b) cab.push(b); });   /* the cabinet's label: a run between two things it holds may pass behind it, straight down the cabinet */
  svg.querySelectorAll("rect.room").forEach(function (q) { const x = +q.getAttribute("x"), y = +q.getAttribute("y"), w = +q.getAttribute("width"), h = +q.getAttribute("height"); walls.push([0, y, x, x + w], [0, y + h, x, x + w], [1, x, y, y + h], [1, x + w, y, y + h]); });
  const byWall = function (p) { return walls.some(function (w) { return w[0] ? Math.abs(p[0] - w[1]) < 6 && p[1] > w[2] - 2 && p[1] < w[3] + 2 : Math.abs(p[1] - w[1]) < 6 && p[0] > w[2] - 2 && p[0] < w[3] + 2; }); };   /* a run running along a wall reads as the wall */
  const before = svg.querySelector("text.rl") || svg.querySelector(".pcab, .pdev");
  const put = function (r, d) { const pe = mk("path", { "data-ends": r.c.a.dev + " " + r.c.b.dev, class: cls(r), d: d }); if (before) svg.insertBefore(pe, before); else svg.appendChild(pe); };
  /* the same devices, names and runs give the same routes: kept, so the plan redrawn after every action costs nothing more */
  const R0 = function (v) { return Math.round(v); }, sig = vb.join(" ") + "|" + dev.map(function (o) { return o[1] + ":" + o[0].map(R0).join(","); }).join(";") + "|" + lab.map(function (q) { return q.map(R0).join(","); }).join(";") + "|" + todo.map(function (r) { return [r.c.a.dev, r.c.b.dev, r.A.px, r.A.py, r.B.px, r.B.py].join(","); }).join(";");
  const kept = ROUTES.get(sig);
  if (kept) { todo.forEach(function (r, i) { r.d = [kept[i].d]; r.mid = kept[i].mid; put(r, kept[i].d); }); return; }
  const found = [];
  const grid = {}, G = 6, key = function (x, y) { return Math.floor(x / G) + "," + Math.floor(y / G); };   /* the runs already drawn, as points in 6-unit cells */
  const nearDrawn = function (x, y) { const i = Math.floor(x / G), j = Math.floor(y / G); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) if (grid[(i + u) + "," + (j + v)]) return true; return false; };
  const inside = function (p, q) { return p[0] > q[0] && p[0] < q[2] && p[1] > q[1] && p[1] < q[3]; };
  for (const r of todo) {
    const a = r.A, b = r.B, ends = [r.c.a.dev, r.c.b.dev], dx = b.px - a.px, dy = b.py - a.py, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const n = Math.max(24, Math.ceil(L / 5)), others = dev.filter(function (o) { return ends.indexOf(o[1]) < 0; }).map(function (o) { return o[0]; });
    const step = L / n, inCab = held.indexOf(ends[0]) >= 0 && held.indexOf(ends[1]) >= 0;
    const curve = function (k) {
      const c1 = [a.px + dx / 3 + nx * k[0], a.py + dy / 3 + ny * k[0]], c2 = [a.px + 2 * dx / 3 + nx * k[1], a.py + 2 * dy / 3 + ny * k[1]], pts = [];
      for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([u * u * u * a.px + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b.px, u * u * u * a.py + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b.py]); }
      return { c1: c1, c2: c2, pts: pts };
    };
    let best = null, bestCost = Infinity;
    for (const k of CURVES) {
      const cv = curve(k);
      let hit = 0, near = 0, room = 0, word = 0, wall = 0;
      for (const p of cv.pts) {
        if (p[0] < X0 || p[0] > X1 || p[1] < Y0 || p[1] > Y1) hit++;
        else for (const q of others) if (inside(p, q)) { hit++; break; }
        if (1000 * hit >= bestCost) break;
        for (const q of lab) if (inside(p, q)) { room++; break; }
        if (!inCab) for (const q of cab) if (inside(p, q)) { word++; break; }
        if (Math.hypot(p[0] - a.px, p[1] - a.py) > 30 && Math.hypot(p[0] - b.px, p[1] - b.py) > 30) { if (nearDrawn(p[0], p[1])) near++; if (byWall(p)) wall++; }
      }
      const along = wall * step;   /* how far it runs beside a wall: a crossing at a shallow angle is some way, running along one is far */
      const c = 1000 * hit + 500 * room + 40 * word + 20 * Math.max(0, near - 3) + 3 * Math.max(0, along - 15) + (along > 70 ? 500 * (along - 70) : 0);   /* a device covered, or a room's name hiding the run, is never worth it; nor is running along a wall; beside the cabinet's label, another run or a wall, avoided where a curve can */
      if (c < bestCost) { best = cv; bestCost = c; }
      if (c === 0) break;
    }
    const f = function (v) { return Math.round(v); };
    r.d = ["M" + a.px + " " + a.py + " C " + f(best.c1[0]) + " " + f(best.c1[1]) + " " + f(best.c2[0]) + " " + f(best.c2[1]) + " " + b.px + " " + b.py];
    r.mid = [(a.px + 3 * best.c1[0] + 3 * best.c2[0] + b.px) / 8, (a.py + 3 * best.c1[1] + 3 * best.c2[1] + b.py) / 8];
    for (const p of best.pts) grid[key(p[0], p[1])] = 1;
    found.push({ d: r.d[0], mid: r.mid }); put(r, r.d[0]);
  }
  if (ROUTES.size > 60) ROUTES.clear();
  ROUTES.set(sig, found);
}
function businessRooms(sim) {
  const B = BUSINESS_ROOM_BOX, r = function (k) { const b = B[k]; return '<rect class="room" x="' + b[0] + '" y="' + b[1] + '" width="' + (b[2] - b[0]) + '" height="' + (b[3] - b[1]) + '"/>'; };
  const X = B.closet[2];   /* the closet's right wall: the counter and the waiting area start there, and the entrance is as wide */
  const E = B.closet[3];   /* the closet's floor: the entrance is under it, down to the front wall */
  return r("closet") + r("counter") + r("office") + r("guest") + r("back") + '<rect class="room" x="30" y="' + E + '" width="' + (X - 30) + '" height="' + (520 - E) + '"/>' +
    '<path class="door" d="M' + X + ' 200v40M640 150v40M420 270h50M780 270h40M660 400v40M' + X + ' ' + (E + 40) + 'v40M120 520h60"/><rect class="plate" x="26" y="108" width="14" height="24"/>' +
    (sim && sim.d.cam2 ? '<path class="door" d="M700 520h40"/>' : "") +   /* the back door: the back door camera (SB-J5) is on the wall outside it */
    (sim && sim.net.roomNames.dept ? r("dept") + '<path class="door" d="M900 520h40"/>' : "");   /* the department's room (SB-J10), through a door in the back room's wall */
}
function businessNames(sim) {
  const N = sim.net.roomNames, B = BUSINESS_ROOM_BOX, up = function (k) { return String(N[k] || "").toUpperCase().replace(/&/g, "&amp;").replace(/'/g, "&#39;"); };
  return ["closet", "counter", "office", "guest", "back"].map(function (k) { return '<text class="rl" x="' + (B[k][0] + 16) + '" y="' + (B[k][1] + 30) + '">' + up(k) + "</text>"; }).join("") + '<text class="rl" x="46" y="' + (B.closet[3] + 30) + '">ENTRANCE</text>' + (sim.d.cam2 ? '<text class="rl" x="450" y="572">OUTSIDE THE BACK DOOR</text>' : "") + (N.dept ? '<text class="rl" x="' + (B.dept[0] + 16) + '" y="' + (B.dept[3] - 14) + '">' + up("dept") + "</text>" : "");   /* the department's room's name at its foot: its runs come in at the top */
}
/* the campus (Rafiki's HQ): four floors, one band each (the fourth, the training room, since work order 7): 1F the data room and the service desk, 2F its closet and the bench, 3F its
   closet and management. The provider's line comes in on the data room's wall, beside the modem */
function campusRooms(sim) {
  const B = campusBox(sim), r = function (k) { const b = B[k]; return '<rect class="room" x="' + b[0] + '" y="' + b[1] + '" width="' + (b[2] - b[0]) + '" height="' + (b[3] - b[1]) + '"/>'; };
  return r("data") + r("svc") + r("c2") + r("bench") + r("c3") + r("office") + r("c4") + r("train") + (sim && annexOn(sim) ? r("acomms") + r("class") : "") + (sim && branchOn(sim) ? r("bcomms") + r("boffice") : "") + (sim && shopOn(sim) ? r("scomms") + r("sfloor") : "") + (sim && hallOn(sim) ? r("hall") : "") + '<path class="door" d="M'  + B.data[2] + ' 160v40M' + B.c2[2] + ' 470v40M260 670v40M330 870v40' + (sim && annexOn(sim) ? "M400 1090v40" : "") + (sim && branchOn(sim) ? "M400 1350v40" : "") + (sim && shopOn(sim) ? "M400 1610v40" : "") + (sim && hallOn(sim) ? "M70 1765h40" : "") + '"/><rect class="plate" x="26" y="98" width="14" height="24"/>';
}
function campusNames(sim) {
  const N = sim.net.roomNames, B = campusBox(sim), up = function (k) { return String(N[k] || "").toUpperCase().replace(/&/g, "&amp;").replace(/'/g, "&#39;"); };
  return ["data", "svc", "c2", "bench", "c3", "office", "c4", "train"].concat(annexOn(sim) ? ["acomms", "class"] : [], branchOn(sim) ? ["bcomms", "boffice"] : [], shopOn(sim) ? ["scomms", "sfloor"] : [], hallOn(sim) ? ["hall"] : []).map(function (k) { return '<text class="rl" x="' + (B[k][0] + 16) + '" y="' + (B[k][1] + 30) + '">' + up(k) + "</text>"; }).join("") + (annexOn(sim) ? '<text class="rl" x="560" y="972">THE TRAINING ANNEX, ACROSS THE CAR PARK</text>' : "") +
    (branchOn(sim) ? '<text class="rl" x="560" y="1232">THE ' + sim.net.plan.branch.name.toUpperCase() + ' BRANCH, ACROSS TOWN</text>' : "") +
    (shopOn(sim) ? '<text class="rl" x="560" y="1492">' + sim.net.plan.shop.name.toUpperCase().replace(/&/g, "&amp;") + ', NEXT DOOR</text>' : "") +
    (hallOn(sim) ? '<text class="rl" x="560" y="1752">THE DATA HALL, IN HQ&#39;S BASEMENT</text>' : "");
}
function officeNames() {
  return '<text class="rl" x="46" y="60">NETWORK CLOSET</text><text class="rl" x="316" y="60">FRONT DESK</text><text class="rl" x="656" y="60">MANAGER\'S OFFICE</text>' +
    '<text class="rl" x="316" y="300">OPEN-PLAN OFFICE</text><text class="rl" x="776" y="300">MEETING ROOM</text><text class="rl" x="46" y="400">ENTRANCE</text>';
}

/* a solid plate behind every label, so its ground is one colour where a line passes behind it */
export function plates(svg, sel, fill) {
  svg.querySelectorAll(".lpbg").forEach(function (r) { r.remove(); });
  svg.querySelectorAll(sel).forEach(function (t) {
    let b; try { b = t.getBBox(); } catch (e) { return; } if (!b.width) return;
    const r = mk("rect", { x: b.x - 4, y: b.y - 2, width: b.width + 8, height: b.height + 4, rx: 3, class: "lpbg" });
    if (fill) r.style.fill = fill;
    t.parentNode.insertBefore(r, t);
  });
}
