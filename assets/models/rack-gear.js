/* =====================================================================
   Rack gear, matched part by part to the owner's photographs of 7 December
   2026: the campus's layer 3 switch (MSW-3900X), the firewall (FW-2110),
   the 2U rack server, the network label printer, the SFP+ transceivers and
   the LC duplex fibre cord. Real millimetres; front faces +Z; sits on y = 0.
   Brand names and logos are left off, as ruled; garbled print in the
   photos is replaced with correct wording (each difference is listed with
   its model on the preview page); serial numbers and MAC addresses are
   covered. Every port is a named group ("port:7") the viewer lights and
   cables from the simulation.
   ===================================================================== */
import * as THREE from "three";
import { COL, mat, rbox, box, cyl, at, named, text, COVERED, led, ledPipe, rj45Jack, iecInlet, fanGrille, screw, usbA } from "./parts.js";
import { rj45Plug, plugInto, cableFrom, iecC13 } from "./cables.js";
import { tubeVar } from "./cable-kit.js";
import { perforated, printLines, label, paintedSteel, brushed, rubber, plastic, barcodeTex } from "./surface.js";
import { shapeRR, slotHole, inkPlane, usbIcon, powerIcon, sfpCage, sfpModule } from "./office-gear.js";

const BACK = Math.PI;
const ink = function (s, w, h, o) { return text(s, w, h, Object.assign({ color: "#eceee9", weight: "600" }, o || {})); };
const dark = function (s, w, h, o) { return text(s, w, h, Object.assign({ color: "#25282d", weight: "600" }, o || {})); };
function patch(jack, boot, jacket) { return plugInto(jack, rj45Plug({ standard: "T568B", boot: boot, jacket: jacket == null ? boot : jacket })); }
/* a strip of vent holes on its dark backing, as between the port blocks in the photographs */
function ventStrip(w, h, o) {
  o = o || {}; const g = new THREE.Group();
  g.add(at(box(w, h, 0.1, mat(0x050506, { rough: 1 })), 0, 0, 0.02));
  const pf = perforated(w, h, { pitch: o.pitch || 2.3, d: o.d || 1.5, shape: o.shape || "round", material: o.material || paintedSteel(o.color == null ? 0x1a1b1e : o.color, { rough: 0.5 }) });
  pf.position.z = 0.12; g.add(pf); return g;
}
/* rack ears: an L of painted steel each side, holes in the face, two screws into the side */
function ears(g, W, H, D, Y0, finish, holes) {
  [-1, 1].forEach(function (sd) {
    g.add(at(box(21.3, H, 2, finish), sd * (W / 2 + 10.65), Y0 + H / 2, D / 2 + 1));
    g.add(at(box(2, H, 32, finish), sd * (W / 2 + 1), Y0 + H / 2, D / 2 - 15));
    holes.forEach(function (y) { g.add(at(slotHole(10, 6.4), sd * (W / 2 + 12), Y0 + y, D / 2 + 2.05)); });
    [-6, -24].forEach(function (z) { const s = screw(2.4, 0x9a9da2); s.rotation.y = sd * Math.PI / 2; s.position.set(sd * (W / 2 + 2.05), Y0 + H / 2, D / 2 + z); g.add(s); });
  });
}
const feet = function (g, W, D, Y0) { [[-W / 2 + 30, D / 2 - 30], [W / 2 - 30, D / 2 - 30], [-W / 2 + 30, -D / 2 + 30], [W / 2 - 30, -D / 2 + 30]].forEach(function (p) { g.add(at(cyl(5, Y0, rubber(0x18191b), 20), p[0], Y0 / 2, p[1])); }); };

/* ------------------------------------------------------- the layer 3 switch */
/* The campus's layer 3 switch (MSW-3900X), 1U, as photographed: the black chassis and black ears with two
   slots each; top left LAYER 3 MANAGED SWITCH and the model, POWER and STATUS, FAN and the MODE button, SYST
   over the console port, the PSU light beside it; vent strips between the blocks and at each end; 24 ports
   in two blocks of twelve in their light frames, numbered odd on top and even below (the photo's numbers
   repeat: 7 twice, 11 and 13 out of place); the four fibre slots in their printed bracket, each named under
   it. The photo prints "10G SFP+": this switch's slots are 1 Gb/s SFP, gi0/25 to gi0/28, as the simulation
   has them, so it says SFP and 25 to 28. The rear isn't in the photo: drawn as usual (the inlet, two fans,
   the labels). Options as the managed switch's: o.plugged, o.lights, o.sfp, o.sfpBail, o.sfpText,
   o.sfpBare, o.console */
export function l3Switch(o = {}) {
  const g = new THREE.Group(), W = 440, H = 44, D = 300, Y0 = 1.4;
  const body = paintedSteel(0x1b1c1f, { rough: 0.48 }), face = paintedSteel(0x141518, { rough: 0.52 }), lid = paintedSteel(0x232529, { rough: 0.46 });
  g.add(at(rbox(W, H, D, 1.2, body), 0, Y0 + H / 2, 0));
  g.add(at(box(W - 1, 0.6, D - 3, lid), 0, Y0 + H + 0.05, -1));
  g.add(at(rbox(W, H, 2.4, 0.8, face), 0, Y0 + H / 2, D / 2 + 1.2));
  feet(g, W, D, Y0);
  ears(g, W, H, D, Y0, paintedSteel(0x18191c, { rough: 0.44 }), [11, 33]);
  const front = new THREE.Group(); front.name = "panel:Front"; at(front, 0, Y0, D / 2 + 2.45); g.add(front);
  const F = 0.05, inkAt = function (s, w, h, x, y, o2) { const t = ink(s, w, h, o2); front.add(at(t, x, y, F)); return t; };
  /* top left: the name and model, POWER and STATUS, FAN and the MODE button */
  inkAt("LAYER 3 MANAGED SWITCH", 46, 2.6, -192, 41.2, { weight: "700", align: "left" });
  inkAt("MODEL: MSW-3900X", 46, 2.4, -192, 38.1, { weight: "600", align: "left" });
  /* each light to the left of its word */
  [["POWER", -212, 33.6, "POWER"], ["STATUS", -191, 33.6, "SYSTEM"], ["FAN", -212, 28.4, "FAN"]].forEach(function (r) {
    const l = led(COL.ledGreen, true, 1.0); l.userData.role = r[3]; front.add(at(l, r[1], r[2], 0.4));
    inkAt(r[0], 13, 2.4, r[1] + 8.6, r[2], { weight: "600", align: "left" });
  });
  inkAt("MODE", 10, 2.4, -186.4, 28.4, { weight: "600", align: "left" });
  const mb = rbox(4.2, 2.6, 1.2, 0.6, mat(0x2a2c30, { rough: 0.6 })); front.add(at(mb, -176, 28.4, 0.6)); named(mb, "button:MODE");
  /* SYST over the console port; the PSU light beside it */
  inkAt("SYST", 9, 2.4, -211.5, 22.4, { weight: "600", align: "left" });
  const sy = led(COL.ledGreen, true, 1.0); sy.userData.role = "SYST"; front.add(at(sy, -207, 18.6, 0.4));
  const con = rj45Jack({ name: "CONSOLE", metal: true, leds: false }); at(con, -195, 13.6, 0.8); front.add(con);
  inkAt("CONSOLE", 18, 2.6, -195, 3.7, { weight: "600" });
  inkAt("PSU", 8, 2.4, -180, 20, { weight: "600" });
  const ps = led(COL.ledGreen, true, 1.0); ps.userData.role = "PSU"; front.add(at(ps, -180, 15.6, 0.4));
  /* the vent strips: after the left panel, between the blocks, after the second block, at the right end */
  [[-168, 6.4], [-40.3, 8], [80.5, 6], [212.5, 5]].forEach(function (v) { const s = ventStrip(v[1], 34); at(s, v[0], 21.6, F + 0.01); front.add(s); });
  /* the 24 ports: twelve columns in two blocks of six, in their light frames */
  const PX = 17.4, colX = function (c) { return -146 + c * PX + (c >= 6 ? 20 : 0); }, TOP = 28.6, BOT = 13.6;
  [[0, 5], [6, 11]].forEach(function (b) { const x0 = colX(b[0]) - PX / 2 - 0.6, x1 = colX(b[1]) + PX / 2 + 0.6; front.add(at(rbox(x1 - x0, 32.4, 0.8, 0.6, mat(0xc5c8cc, { metal: 0.55, rough: 0.4 })), (x0 + x1) / 2, (TOP + BOT) / 2, 0.4)); });
  const plugged = o.plugged || Array.from({ length: 24 }, function (_, i) { return i < 2; });
  const jacks = {};
  for (let c = 0; c < 12; c++) {
    [[2 * c + 1, TOP, false], [2 * c + 2, BOT, true]].forEach(function (pp) {
      const n = pp[0], lit = o.lights ? o.lights[n - 1] : !!plugged[n - 1];
      const j = rj45Jack({ name: String(n), metal: true, on: [lit, lit], actColor: COL.ledGreen });
      at(j, colX(c), pp[1], 0.8); if (pp[2]) j.rotation.z = Math.PI;
      front.add(j); jacks[n] = j;
      inkAt(String(n), 6, 2.8, colX(c), pp[2] ? 3.7 : 37.4, { weight: "500" });
    });
  }
  /* the four fibre slots in their printed bracket, SFP over them, each one's number under it */
  const SX = [97, 124, 151, 178], sfps = [], sfpCol = o.sfp || [null, null, null, null];
  front.add(at(printLines(108, 34, [[0, -1.2, 104, 27, 1.2]], { color: "#d8dbdf", width: 0.35 }), 137.5, 21.4, F));
  inkAt("SFP", 14, 3.0, 137.5, 35.4, { weight: "700", bg: "#141518" });
  SX.forEach(function (x, k) {
    const lit = !!sfpCol[k] && (o.sfpLights ? o.sfpLights[k] : true);
    const cg = sfpCage("SFP" + (k + 1), { on: [lit, lit] }); at(cg, x, 19.8, 0.1); front.add(cg); sfps.push(cg);
    inkAt("SFP " + (25 + k), 15, 3.0, x, 6.7, { weight: "600", bg: "#141518" });
  });
  /* ---- the rear (not in the photo): the name, the AC inlet and its rating, two fans, the labels ---- */
  const back = new THREE.Group(); back.name = "panel:Rear"; at(back, 0, Y0, -D / 2 - 0.02, 0, BACK, 0); g.add(back);
  back.add(at(ink("LAYER 3 MANAGED SWITCH\nMSW-3900X", 52, 7.4, { weight: "700" }), -168, 37.4, 0.05));
  const ac = iecInlet("AC IN"); at(ac, -168, 20.6, 0.05); back.add(ac);
  back.add(at(ink("AC INPUT  100-240V~  50/60Hz  2.5A", 58, 2.8, { weight: "600" }), -168, 4.4, 0.05));
  [-104, -56].forEach(function (x) {
    const fan = fanGrille(36, 0x2b2e33); at(fan, x, 22, 0.05); back.add(fan);
    [[-15, 15], [15, 15], [-15, -15], [15, -15]].forEach(function (q) { const s = screw(1.8, 0x8a8d92); s.rotation.x = -Math.PI / 2; s.position.set(x + q[0], 22 + q[1], 0.05); back.add(s); });
  });
  const reg = label(["LAYER 3 MANAGED SWITCH · MODEL: MSW-3900X", "100-240V~ 50/60Hz 2.5A · CLASS A", "S/N: " + COVERED], { w: 62, h: 15, marks: true, bg: "#eceae4" }); at(reg, 150, 31, 0.05); back.add(reg);
  const mac = label(["MAC: ██:██:██:██:██:██"], { w: 62, h: 11, barcode: "msw3900-mac", boldFirst: false, bg: "#f2f1ec" }); at(mac, 150, 12.6, 0.05); back.add(mac);
  /* ---- the cables: grey patch cords where the simulation has them, fibre in the slots ---- */
  for (let n = 1; n <= 24; n++) {
    if (!plugged[n - 1]) continue;
    const c = Math.floor((n - 1) / 2), x = colX(c), p = patch(jacks[n], 0xa4a8ad);
    cableFrom(g, p, [[x - 26, Y0 + 6, D / 2 + 70], [x - 70, 3.05, D / 2 + 130], [x - 210, 3.05, D / 2 + 260]], { straight: 24 });
  }
  sfps.forEach(function (cg, k) {
    if (!sfpCol[k] && o.sfpBare && o.sfpBare[k]) { plugInto(cg, sfpModule({ bare: true, bail: o.sfpBail && o.sfpBail[k] }), { y: 0, z: 0.4 }); return; }
    if (!sfpCol[k]) return;
    const m = plugInto(cg, sfpModule({ cable: sfpCol[k], bail: o.sfpBail && o.sfpBail[k], text: o.sfpText && o.sfpText[k] }), { y: 0, z: 0.4 }), x = SX[k];
    cableFrom(g, m, [[x + 14 + k * 4, Y0 + 8, D / 2 + 76], [x + 40 + k * 10, 1.6, D / 2 + 128 + k * 6], [x + 230 + k * 16, 1.6, D / 2 + 200 + k * 10]], { straight: 16, r: 1.6 });
  });
  if (o.console) {
    const cp = plugInto(con, rj45Plug({ standard: "T568B", boot: 0xa9adb2, jacket: 0xa9adb2 }));
    cableFrom(g, cp, [[-205, Y0 + 10, D / 2 + 70], [-215, 3.05, D / 2 + 130], [-260, 3.05, D / 2 + 260]], { straight: 24 });
  }
  return named(g, "device:Layer 3 switch", { type: "l3-switch", w: W + 42.6, h: H + Y0, d: D });
}

/* ------------------------------------------------------------ the firewall */
/* The firewall (FW-2110), 1U, as photographed: the grey chassis, the charcoal front and black ears; top left
   the model, SECURITY APPLIANCE and two small vents; the power button with its light under the power symbol;
   POWER, STATUS, HA and ALARM; CONSOLE; two USB ports under the USB symbol; the network ports in the photo's
   white-outlined blocks with their two lights each; the two SFP+ cages; vents to the right. The photo's
   eighteen jacks (MGMT, WAN 1 and 2, 1 to 7, LAN 1 to 6, DMZ, some named twice) become this firewall's eight,
   GE 0/0 to GE 0/7, as the simulation has them (Gi0/0 to Gi0/7), odd below even as stacked jacks are; its
   SFP+ cages hold dust plugs (the firewall's eight copper ports are all the simulation uses). The logo is
   left off. The rear isn't in the photo: drawn as usual. o.plugged: GE 0/0 to 0/7; o.lights; o.console */
export function firewall(o = {}) {
  const g = new THREE.Group(), W = 440, H = 44, D = 280, Y0 = 1.4;
  const body = paintedSteel(0x6c6f73, { rough: 0.5 }), face = paintedSteel(0x2b2d31, { rough: 0.55 }), lid = paintedSteel(0x74777b, { rough: 0.5 });
  g.add(at(rbox(W, H, D, 1.2, body), 0, Y0 + H / 2, 0));
  g.add(at(box(W - 1, 0.6, D - 3, lid), 0, Y0 + H + 0.05, -1));
  g.add(at(rbox(W, H, 2.4, 0.8, face), 0, Y0 + H / 2, D / 2 + 1.2));
  feet(g, W, D, Y0);
  ears(g, W, H, D, Y0, paintedSteel(0x1c1d20, { rough: 0.44 }), [11, 33]);
  const front = new THREE.Group(); front.name = "panel:Front"; at(front, 0, Y0, D / 2 + 2.45); g.add(front);
  const F = 0.05, inkAt = function (s, w, h, x, y, o2) { const t = ink(s, w, h, o2); front.add(at(t, x, y, F)); return t; };
  inkAt("FW-2110", 34, 4.6, -196, 37.6, { weight: "700", align: "left" });
  inkAt("SECURITY APPLIANCE", 34, 2.4, -196, 32.2, { weight: "600", align: "left" });
  [-201, -180].forEach(function (x) { const s = ventStrip(17, 8, { pitch: 2.0, d: 1.3, color: 0x2b2d31 }); at(s, x, 12, F + 0.01); front.add(s); });
  /* the power button, its light under the power symbol */
  front.add(at(powerIcon(4.2), -158, 32.5, F));
  const pb = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 1.4, 24), mat(0x1c1d20, { rough: 0.5 })); pb.rotation.x = Math.PI / 2; front.add(at(pb, -158, 22, 0.7)); named(pb, "button:POWER");
  const pl = led(COL.ledGreen, true, 0.9); pl.userData.role = "POWER"; front.add(at(pl, -158, 15.5, 0.4));
  [["POWER", 35, "POWER"], ["STATUS", 28.6, "STATUS"], ["HA", 22.2, "HA"], ["ALARM", 15.8, "ALARM"]].forEach(function (r) {
    inkAt(r[0], 14, 2.4, -142, r[1], { weight: "600", align: "right" });
    const l = led(r[2] === "ALARM" ? COL.ledRed : COL.ledGreen, r[2] === "POWER" || r[2] === "STATUS", 0.9); l.userData.role = r[2]; front.add(at(l, -133.4, r[1], 0.4));
  });
  const con = rj45Jack({ name: "CONSOLE", metal: true, leds: false }); at(con, -114, 21, 0.8); front.add(con);
  inkAt("CONSOLE", 18, 2.6, -114, 7, { weight: "600" });
  front.add(at(usbIcon(2.6), -91, 37.2, F));
  [27, 15].forEach(function (y, i) { const u = usbA("USB " + (i + 1)); u.rotation.z = 0; at(u, -91, y, 0.1); front.add(u); });
  inkAt("USB", 10, 2.6, -91, 7, { weight: "600" });
  /* the eight network ports in two outlined blocks, GE 0/0 and 0/1 one over the other, and so on */
  const COLS = [-46.4, -29, 2.6, 20], TOP = 28.6, BOT = 13.6, jacks = {};
  front.add(at(printLines(40, 36, [[0, 0, 37.4, 33.6, 1.0]], { color: "#d8dbdf", width: 0.35 }), -37.7, 21.1, F));
  front.add(at(printLines(40, 36, [[0, 0, 37.4, 33.6, 1.0]], { color: "#d8dbdf", width: 0.35 }), 11.3, 21.1, F));
  const plugged = o.plugged || [true, true, true, false, false, false, false, false];
  COLS.forEach(function (x, c) {
    [[2 * c, TOP, false], [2 * c + 1, BOT, true]].forEach(function (pp) {
      const n = pp[0], lit = o.lights ? o.lights[n] : !!plugged[n];
      const j = rj45Jack({ name: "GE 0/" + n, metal: true, on: [lit, lit], actColor: COL.ledAmber });
      at(j, x, pp[1], 0.8); if (pp[2]) j.rotation.z = Math.PI;
      front.add(j); jacks[n] = j;
      inkAt("GE 0/" + n, 13, 2.5, x, pp[2] ? 4.4 : 40.2, { weight: "600" });
    });
  });
  /* vents where the photo's further ports are, then the SFP+ cages with their dust plugs, then the end vents */
  const mid = ventStrip(76, 30, { pitch: 2.2, d: 1.4, color: 0x2b2d31 }); at(mid, 74, 21, F + 0.01); front.add(mid);
  [[143, 1], [168, 2]].forEach(function (s) {
    const cg = sfpCage("SFP+ " + s[1], { leds: false }); at(cg, s[0], 21, 0.1); front.add(cg);
    const dp = new THREE.Group(); dp.add(at(rbox(13, 8.2, 3, 0.8, rubber(0x101113)), 0, 0, 1.0)); dp.add(at(box(6, 2.2, 2.4, rubber(0x101113)), 0, 0, 3.4)); at(dp, s[0], 21, 0.4); front.add(dp);
    inkAt(String(s[1]), 5, 2.6, s[0], 31.4, { weight: "600" });
    inkAt("SFP+ " + s[1], 14, 2.5, s[0], 9, { weight: "600" });
  });
  const rv = ventStrip(24, 30, { pitch: 2.2, d: 1.4, color: 0x2b2d31 }); at(rv, 198, 21, F + 0.01); front.add(rv);
  /* ---- the rear (not in the photo) ---- */
  const back = new THREE.Group(); back.name = "panel:Rear"; at(back, 0, Y0, -D / 2 - 0.02, 0, BACK, 0); g.add(back);
  const ac = iecInlet("AC IN"); at(ac, -170, 20.6, 0.05); back.add(ac);
  back.add(at(ink("100-240V~  50/60Hz  3A", 44, 2.8, { weight: "600" }), -170, 4.4, 0.05));
  [-110, -62].forEach(function (x) { const fan = fanGrille(36, 0x45484d); at(fan, x, 22, 0.05); back.add(fan); });
  const reg = label(["SECURITY APPLIANCE · MODEL: FW-2110", "100-240V~ 50/60Hz 3A · CLASS A", "S/N: " + COVERED], { w: 62, h: 15, marks: true, bg: "#eceae4" }); at(reg, 150, 26, 0.05); back.add(reg);
  /* ---- the cables ---- */
  for (let n = 0; n < 8; n++) {
    if (!plugged[n]) continue;
    const x = COLS[Math.floor(n / 2)], p = patch(jacks[n], [0x2f63c4, 0xd0453b, 0x2f9a4c, 0xd6b325][n % 4]);
    /* each run drops inside its own column before it turns along the bench, the top row's further out than the bottom row's, so no
       cable crosses in front of another port's lights (the bottom row's jacks are upside down, their lights at the bottom edge); then
       each runs left along the bench close to the faceplate, as dressed in a rack, not out toward whoever's looking */
    const c = Math.floor(n / 2), J = Y0 + (n % 2 ? BOT : TOP), R = n % 2 ? 10 : 24, z0 = D / 2 + 52, zb = z0 + R + (n % 2 ? 6 : 12) + c * 5;
    const bend = [30, 60, 90].map(function (deg) { const t = deg * Math.PI / 180; return [x, J - R + R * Math.cos(t), z0 + R * Math.sin(t)]; });
    cableFrom(g, p, bend.concat([[x - 8, 3.05, zb], [x - 44, 3.05, zb + 4], [-262, 3.05, zb + 6]]), { straight: 10 });   /* the plug and boot reach 41 mm out: the bend starts past them */
  }
  if (o.console) { const cp = plugInto(con, rj45Plug({ standard: "T568B", boot: 0xa9adb2, jacket: 0xa9adb2 })); cableFrom(g, cp, [[-124, Y0 + 10, D / 2 + 70], [-140, 3.05, D / 2 + 130], [-190, 3.05, D / 2 + 260]], { straight: 24 }); }
  return named(g, "device:Firewall", { type: "firewall", w: W + 42.6, h: H + Y0, d: D });
}

/* ------------------------------------------------------------ the rack server */
/* A 2U rack server, as photographed: the black chassis and its ears with six slots each; top left the power
   button with its blue ring, PWR, HDD, ID and NET, two USB ports and the front display (the photo's display
   reads "SER9_91" and "192.268.1.10", not an address any network can have: this one shows the server's own
   name and address, o.lcd); the long grille along the top; the drive bays, three rows of four, the first
   under the controls a vent; each carrier's grille, its release button with the lock, its lever and lights.
   The rear isn't in the photo: drawn as usual for a server like it: two power supplies, the network ports 1
   to 4 (eno1 to eno4), the management port, VGA, USB, serial, two expansion brackets. o.plugged: which of
   ports 1 to 4 have a cable; o.lights: their link lights; o.power: both supplies corded */
export function rackServer(o = {}) {
  const g = new THREE.Group(), W = 440, H = 86.5, D = 660, Y0 = 1.4;
  const body = paintedSteel(0x1a1b1e, { rough: 0.48 }), face = paintedSteel(0x16171a, { rough: 0.5 }), lid = paintedSteel(0x222428, { rough: 0.46 });
  g.add(at(rbox(W, H, D, 1.2, body), 0, Y0 + H / 2, 0));
  g.add(at(box(W - 1, 0.6, D - 3, lid), 0, Y0 + H + 0.05, -1));
  [[-120, 120], [120, 120]].forEach(function (v) { const s = ventStrip(60, 14, { pitch: 2.4, d: 1.6, color: 0x222428 }); s.rotation.x = -Math.PI / 2; at(s, v[0], Y0 + H + 0.4, v[1]); g.add(s); });   /* the vents in the lid */
  g.add(at(rbox(W, H, 2.4, 0.8, face), 0, Y0 + H / 2, D / 2 + 1.2));
  feet(g, W, D, Y0);
  ears(g, W, H, D, Y0, paintedSteel(0x17181b, { rough: 0.44 }), [8, 22, 36, 50.5, 64.5, 78.5]);
  const front = new THREE.Group(); front.name = "panel:Front"; at(front, 0, Y0, D / 2 + 2.45); g.add(front);
  const F = 0.05, inkAt = function (s, w, h, x, y, o2) { const t = ink(s, w, h, o2); front.add(at(t, x, y, F)); return t; };
  /* the controls: the power button and its ring, the four lights, two USB ports, the display */
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.55, 10, 32), new THREE.MeshStandardMaterial({ color: 0x1e5fff, emissive: o.on === false ? 0x000000 : 0x2a6cff, emissiveIntensity: o.on === false ? 0 : 1.4, roughness: 0.4 }));
  front.add(at(ring, -205, 76, 0.6)); ring.userData.role = "ring";
  const btn = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 1.4, 24), mat(0x2a2c30, { rough: 0.45 })); btn.rotation.x = Math.PI / 2; front.add(at(btn, -205, 76, 0.7)); named(btn, "button:POWER");
  front.add(at(powerIcon(3.2), -205, 76, 1.45));
  [["PWR", 82, COL.ledGreen, "PWR"], ["HDD", 78.2, COL.ledGreen, "HDD"], ["ID", 74.4, COL.ledBlue, "ID"], ["NET", 70.6, COL.ledGreen, "NET"]].forEach(function (r) {
    inkAt(r[0], 7, 2.0, -187.2, r[1], { weight: "600", align: "left" });
    const l = led(r[2], r[3] !== "ID", 0.75); l.userData.role = r[3]; front.add(at(l, -192.4, r[1], 0.35));
  });
  [-172, -160].forEach(function (x, i) { const u = usbA("USB " + (i + 1)); u.rotation.z = Math.PI / 2; at(u, x, 75, 0.1); front.add(u); });
  front.add(at(usbIcon(2.2), -166, 84.2, F));
  front.add(at(rbox(58, 15, 1.0, 0.8, mat(0x0d0e10, { rough: 0.4 })), -118, 75.6, 0.4));
  const lcd = o.lcd || ["rit-files", "10.20.30.10"];
  const scr = text(lcd[0] + "\n" + lcd[1], 50, 11, { color: "#dfe9ff", weight: "500", align: "left", font: "'DejaVu Sans Mono', 'Courier New', monospace", screen: true, bg: "#0a1530" });
  front.add(at(scr, -120, 75.6, 1.0)); scr.userData.role = "lcd"; scr.userData.text = lcd.join("\n");   /* what it shows, for the checks */
  /* the long grille along the top */
  const grille = ventStrip(262, 17, { pitch: 1.8, d: 1.2, shape: "hex", color: 0x16171a }); at(grille, 80, 75.6, F + 0.01); front.add(grille);
  front.add(at(printLines(266, 20, [[0, 0, 264, 18.6, 0.8]], { color: "#3a3d42", width: 0.5 }), 80, 75.6, F));
  /* the drive bays: three rows of four, a vent under the controls */
  const BX = [-160.5, -53.5, 53.5, 160.5], BY = [55.2, 34.2, 13.2];
  BY.forEach(function (y, r) { BX.forEach(function (x, c) {
    if (r === 0 && c === 0) { const v = ventStrip(102, 18.6, { pitch: 1.8, d: 1.2, shape: "hex", color: 0x16171a }); at(v, x, y, F + 0.01); front.add(v); return; }
    const bay = new THREE.Group(); at(bay, x, y, 0.1); front.add(bay); named(bay, "bay:" + (r * 4 + c));
    bay.add(at(rbox(103, 19.4, 1.6, 0.6, mat(0x26282c, { rough: 0.5 })), 0, 0, 0.8));
    const m = ventStrip(58, 13, { pitch: 1.7, d: 1.15, shape: "hex", color: 0x26282c }); at(m, 2, 0, 1.65); bay.add(m);
    bay.add(at(rbox(8.6, 6.2, 1.2, 0.8, mat(0x8a8d92, { metal: 0.5, rough: 0.4 })), -42, 0, 2.0));   /* the release button, its lock */
    bay.add(at(inkPlane(4, 4, function (x2, cw, ch) { x2.fillStyle = "#1c1d20"; x2.fillRect(cw * 0.22, ch * 0.45, cw * 0.56, ch * 0.45); x2.lineWidth = cw * 0.1; x2.strokeStyle = "#1c1d20"; x2.beginPath(); x2.arc(cw / 2, ch * 0.45, cw * 0.2, Math.PI, 0); x2.stroke(); }), -42, 0, 2.65));
    bay.add(at(rbox(16, 13, 2.4, 1.2, mat(0x313337, { rough: 0.45 })), 40, 0, 2.2));                 /* the lever */
    bay.add(at(box(3, 9, 1.0, mat(0x1a1b1e, { rough: 0.5 })), 45.5, 0, 3.4));
    const a = led(COL.ledGreen, true, 0.6); a.userData.role = "HDD"; bay.add(at(a, 50.2, 4.2, 1.8));
    const b = led(COL.ledAmber, false, 0.6); b.userData.role = "drive fault"; bay.add(at(b, 50.2, -4.2, 1.8));
  }); });
  /* ---- the rear (not in the photo): expansion brackets, the onboard ports, two power supplies ---- */
  const back = new THREE.Group(); back.name = "panel:Rear"; at(back, 0, Y0, -D / 2 - 0.02, 0, BACK, 0); g.add(back);
  const binkAt = function (s, w, h, x, y, o2) { const t = ink(s, w, h, o2); back.add(at(t, x, y, 0.06)); return t; };
  [-170, -146].forEach(function (x) { back.add(at(box(18, 64, 0.8, brushed(0xb9bdc2, "y", { rough: 0.4 })), x, 50, 0.4)); const v = ventStrip(10, 40, { pitch: 2.2, d: 1.4, color: 0xb9bdc2 }); at(v, x, 54, 0.85); back.add(v); });
  const vga = new THREE.Group(); vga.add(at(rbox(17, 8.6, 1.4, 1.2, mat(0x2a5bd6, { rough: 0.5 })), 0, 0, 0.7)); at(vga, -110, 10, 0); back.add(vga); binkAt("VGA", 10, 2.4, -110, 3, {});
  const ser = new THREE.Group(); ser.add(at(rbox(17, 8.6, 1.4, 1.2, mat(0x2c2e32, { rough: 0.5 })), 0, 0, 0.7)); at(ser, -110, 24, 0); back.add(ser); binkAt("SERIAL", 14, 2.4, -110, 31, {});
  [-90, -90].forEach(function (x, i) { const u = usbA("USB R" + (i + 1)); at(u, x, 9 + i * 9, 0.1); back.add(u); });
  const bmc = rj45Jack({ name: "MGMT", metal: true, on: [true, false] }); at(bmc, -68, 14, 0.1); back.add(bmc); binkAt("MGMT", 12, 2.4, -68, 3.4, {});
  const RX = [-44, -26, -8, 10], njacks = {}, plugged = o.plugged || [true, true, false, false];
  RX.forEach(function (x, i) {
    const lit = o.lights ? o.lights[i] : !!plugged[i];
    const j = rj45Jack({ name: String(i + 1), metal: true, on: [lit, lit], actColor: COL.ledAmber }); at(j, x, 14, 0.1); back.add(j); njacks[i] = j;
    binkAt(String(i + 1), 5, 2.6, x, 25.2, {}); binkAt("eno" + (i + 1), 12, 2.2, x, 3.4, {});
  });
  back.add(at(printLines(76, 30, [[0, 0, 74, 28, 1]], { color: "#cfd2d6", width: 0.35 }), -17, 15, 0.06));
  [[110, "PSU 1"], [178, "PSU 2"]].forEach(function (p, k) {
    const ps = new THREE.Group(); at(ps, p[0], 22, 0.1); back.add(ps);
    ps.add(at(rbox(64, 40, 2, 1, paintedSteel(0x2a2c30, { rough: 0.5 })), 0, 0, 1));
    const fan = fanGrille(26, 0x3a3d42); at(fan, -14, 2, 2.05); ps.add(fan);
    const inlet = iecInlet("AC " + (k + 1)); inlet.scale.set(0.8, 0.8, 0.8); at(inlet, 17, 4, 2.05); ps.add(inlet);
    const pl2 = led(COL.ledGreen, o.on !== false, 0.8); pl2.userData.role = "PSU"; ps.add(at(pl2, 17, -12, 2.2));
    ps.add(at(rbox(30, 4, 6, 1.6, mat(0x1c1d20, { rough: 0.5 })), 0, -24, 3));   /* its handle */
    ps.add(at(ink(p[1], 14, 2.4, {}), -14, -15.2, 2.1));
    if (o.power !== false) { const pc = plugInto(inlet, iecC13()); cableFrom(back, pc, [[p[0] + 17, 30, 70], [p[0] + 40, -Y0 + 1.6, 140], [p[0] + 100, -Y0 + 1.6, 260]], { straight: 30, r: 3.2 }); }
  });
  /* ---- the network cables ---- */
  RX.forEach(function (x, i) {
    if (!plugged[i]) return;
    const pc = patch(njacks[i], [0x2f63c4, 0xd6b325, 0x2f9a4c, 0xd0453b][i]);
    cableFrom(back, pc, [[x - 8, 22, 70], [x - 40, -Y0 + 1.6, 140], [x - 120, -Y0 + 1.6, 260]], { straight: 24 });
  });
  return named(g, "device:Rack server", { type: "rack-server", w: W + 42.6, h: H + Y0, d: D });
}

/* ------------------------------------------------------- the label printer */
/* A desktop label printer, as photographed: the black body and front, the grey side panels with their oval
   insets, the open roll bay at the back with the roll of labels on its spindle and its clear flange; on the
   front's top the power light, the lit button and FEED; the label slot and a label coming out of it, its
   barcode and print. The photo's brand on the front and its model on the side are left off, and its label's
   garbled date ("OCT 26 D023") is written out. The photo's printer is USB only; this one is on the network
   (SB-14 has it on the printers' VLAN), so its back has an Ethernet port, a link light and the adapter's
   socket; the photo's USB and power cords become its Ethernet cable and the adapter's cord. o.cable: the
   Ethernet cable plugged in; o.link: its link light; o.on */
export function labelPrinter(o = {}) {
  const g = new THREE.Group(), Wd = 128, L = 186, on = o.on !== false;
  const blk = plastic(0x17181a, { rough: 0.42 }), grey = plastic(0x8f9296, { rough: 0.38 }), light = plastic(0xb4b7ba, { rough: 0.36 });
  /* the profile seen from the side: a low back, the roll bay, the rounded nose at the front */
  const prof = new THREE.Shape(); prof.moveTo(-L / 2, 0); prof.lineTo(L / 2 - 30, 0); prof.quadraticCurveTo(L / 2 + 4, 2, L / 2, 40); prof.quadraticCurveTo(L / 2 - 4, 78, L / 2 - 48, 84);
  prof.lineTo(-L / 2 + 22, 84); prof.quadraticCurveTo(-L / 2, 84, -L / 2, 62); prof.lineTo(-L / 2, 0);
  const side = function (sd, mt, inset) {
    const geo = new THREE.ExtrudeGeometry(prof, { depth: 3, bevelEnabled: true, bevelSize: 1.2, bevelThickness: 1.2, bevelSegments: 3, curveSegments: 18 });
    const m = new THREE.Mesh(geo, mt); m.rotation.y = -Math.PI / 2; m.position.x = sd * (Wd / 2) + (sd > 0 ? 3 : 0); g.add(m);
    if (inset) {   /* the oval inset in the grey panel */
      const ov = new THREE.Shape(); ov.absellipse(0, 0, 58, 26, 0, Math.PI * 2, false);
      const om = new THREE.Mesh(new THREE.ExtrudeGeometry(ov, { depth: 1, bevelEnabled: true, bevelSize: 1, bevelThickness: 0.6, bevelSegments: 2, curveSegments: 40 }), light);
      om.rotation.y = sd * Math.PI / 2; om.position.set(sd * (Wd / 2 + 4.4), 38, 6); g.add(om);
    }
  };
  side(-1, grey, true); side(1, grey, true);
  /* the black body between the side panels: the nose, the top, the base, the back */
  const core = new THREE.Mesh(new THREE.ExtrudeGeometry(prof, { depth: Wd, bevelEnabled: false, curveSegments: 24 }), blk); core.rotation.y = -Math.PI / 2; core.position.x = Wd / 2; core.scale.set(1, 0.985, 0.995); g.add(core);
  /* the roll bay: an open cradle at the back, the roll of labels on its spindle, the clear flange */
  g.add(at(box(Wd - 6, 6, 70, mat(0x0d0e10, { rough: 0.8 })), 0, 81.5, -40));
  [-1, 1].forEach(function (sd) { g.add(at(rbox(4, 44, 74, 2, blk), sd * (Wd / 2 - 4), 100, -40)); });
  g.add(at(rbox(Wd - 4, 46, 4, 2, blk), 0, 101, -77));
  const roll = new THREE.Group(); at(roll, 0, 108, -40); g.add(roll);
  const rollM = mat(0xf2f1ec, { rough: 0.85 });
  const rl = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 62, 48), rollM); rl.rotation.z = Math.PI / 2; roll.add(rl);
  const core2 = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 64, 32), mat(0x1b1c1e, { rough: 0.5 })); core2.rotation.z = Math.PI / 2; roll.add(core2);
  const spin = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 104, 24), mat(0x0f1012, { rough: 0.4 })); spin.rotation.z = Math.PI / 2; roll.add(spin);
  const fl = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 1.6, 64), new THREE.MeshPhysicalMaterial({ color: 0xe8eef2, transparent: true, opacity: 0.32, roughness: 0.15, metalness: 0, clearcoat: 1 }));
  fl.rotation.z = Math.PI / 2; fl.position.x = -36; fl.material.userData.clear = true; roll.add(fl);
  /* the paper from the roll down into the printer */
  g.add(at(box(60, 0.4, 30, rollM), 0, 84.6, -12, -0.5, 0, 0));
  /* the controls on the nose's top: the power light, the lit button, FEED */
  const top = new THREE.Group(); top.name = "panel:Controls"; at(top, 0, 81, L / 2 - 52, -0.38, 0, 0); g.add(top);
  const pw = led(COL.ledGreen, on, 1.3); pw.userData.role = "POWER"; top.add(at(pw, -30, 0.6, 4));
  const lb = rbox(15, 1.4, 7.5, 2.4, new THREE.MeshStandardMaterial({ color: 0x2bd65a, emissive: on ? 0x22cc4c : 0x000000, emissiveIntensity: on ? 0.9 : 0, roughness: 0.35 }));
  top.add(at(lb, -12, 0.6, 4)); named(lb, "button:FORM FEED"); lb.userData.role = "button light";
  const feed = rbox(15, 1.4, 7.5, 2.4, mat(0x2c2e31, { rough: 0.5 })); top.add(at(feed, 8, 0.6, 4)); named(feed, "button:FEED");
  const ft = ink("FEED", 10, 3, { weight: "700" }); ft.rotation.x = -Math.PI / 2; top.add(at(ft, 8, 1.36, 4));
  /* the label slot and its lip, the label coming out of it */
  g.add(at(rbox(108, 5.2, 3, 2.4, mat(0x9ea1a5, { metal: 0.3, rough: 0.35 })), 0, 60, L / 2 - 1.6));
  g.add(at(box(100, 1.6, 1, mat(0x050506, { rough: 1 })), 0, 60, L / 2 - 0.2));
  const lab = new THREE.Group(); at(lab, 0, 60, L / 2 + 0.2, 0.32, 0, 0); g.add(lab);
  const lbl = o.label || ["SKU: 20417-B | ITEM: BRAKE PADS", "QTY: 24 | DATE: 26 OCT 2026"];
  const cvs = document.createElement("canvas"); cvs.width = 1240; cvs.height = 1000; const cx = cvs.getContext("2d");
  cx.fillStyle = "#f6f5f1"; cx.fillRect(0, 0, 1240, 1000); cx.fillStyle = "#151515";
  cx.drawImage(barcodeTex("label-" + lbl[0]).image, 80, 330, 780, 300);
  cx.font = "700 78px Arial, Helvetica, sans-serif"; const fit = Math.min(1, 1120 / Math.max(cx.measureText(lbl[0]).width, cx.measureText(lbl[1]).width));   /* never off the label's edge */
  cx.font = "700 " + Math.floor(78 * fit) + "px Arial, Helvetica, sans-serif"; cx.fillText(lbl[0], 60, 740); cx.fillText(lbl[1], 60, 860);
  cx.font = "500 44px Arial, Helvetica, sans-serif"; cx.fillText("PART  20417-B   BIN  C-12", 60, 120); cx.fillText("ROW 4   SHELF 2", 60, 190);
  cx.strokeRect(930, 380, 200, 200); cx.font = "700 40px Arial"; cx.fillText("OK", 990, 495);
  const tex = new THREE.CanvasTexture(cvs); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(96, 66, 1, 10), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }));   /* as wide as the slot, as photographed */
  /* its top edge at the slot, its print reading upright to someone facing the printer, drooping more the further it comes out */
  const pa = paper.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); pa.setZ(i, -0.0032 * (33 - y) * (33 - y)); } paper.geometry.computeVertexNormals();
  paper.rotation.x = -Math.PI / 2; paper.position.z = 33; lab.add(paper); paper.userData.print = true;
  /* ---- the back: the Ethernet port with its link light, the adapter's socket ---- */
  const back = new THREE.Group(); back.name = "panel:Back"; at(back, 30, 22, -L / 2 - 0.05, 0, BACK, 0); g.add(back);
  back.add(at(box(64, 30, 0.6, mat(0x111214, { rough: 0.6 })), 0, 0, 0.1));
  const eth = rj45Jack({ name: "NETWORK", metal: true, on: [!!o.link, !!o.link], actColor: COL.ledAmber }); at(eth, -14, 0, 0.3); back.add(eth);
  back.add(at(ink("NETWORK", 18, 2.6, {}), -14, -11, 0.45));
  const dc = new THREE.Group(); dc.add(at(cyl(4.2, 2, mat(0x0d0e10, { rough: 0.5 }), 24), 0, 0, 1)); dc.children[0].rotation.x = Math.PI / 2; dc.add(at(cyl(1.1, 2.4, mat(0xc9ccd0, { metal: 0.9, rough: 0.3 }), 12), 0, 0, 1.2)); dc.children[1].rotation.x = Math.PI / 2;
  at(dc, 16, 0, 0.3); back.add(dc); named(dc, "port:DC IN", { type: "dc" });
  back.add(at(ink("24V ⎓ 1.75A", 22, 2.6, {}), 16, -11, 0.45));
  if (o.cable !== false) { const p = patch(eth, 0x2f63c4); cableFrom(g, p, [[30, 26, -L / 2 - 60], [60, 1.6, -L / 2 - 120], [140, 1.6, -L / 2 - 220]], { straight: 22 }); }
  const dcc = new THREE.Group(); dcc.add(at(cyl(4.6, 14, mat(0x111214, { rough: 0.5 }), 20), 0, 0, -7)); dcc.children[0].rotation.x = Math.PI / 2; named(dcc, "plug:DC"); dc.add(at(dcc, 0, 0, 1)); dcc.rotation.y = Math.PI;   /* its cable leaves outward, along the plug's -z */
  dcc.userData.exitZ = -14; dcc.userData.cable = { r: 1.9, color: 0x141517 };
  cableFrom(g, dcc, [[52, 20, -L / 2 - 50], [80, 1.6, -L / 2 - 100], [170, 1.6, -L / 2 - 180]], { straight: 20, r: 1.9 });
  return named(g, "device:Label printer", { type: "label-printer", w: Wd + 8, h: 140, d: L });
}

/* ------------------------------------------------- the SFP+ pair and the cord */
/* The owner's photograph of two SFP+ modules side by side on the bench, faces towards the camera: the blue-
   sleeved one single-mode (10GBASE-LR, 1310 nm), the black multimode (10GBASE-SR, 850 nm); each label says
   its own type (the photo's labels both say "SMF/MMF") */
export function sfpPair() {
  const g = new THREE.Group();
  [[-16, 0x2f6fd0, ["10GBASE-LR SFP+", "1310 nm · SMF · LC DUPLEX"], "SMF"], [16, 0x1d1e21, ["10GBASE-SR SFP+", "850 nm · MMF · LC DUPLEX"], "MMF"]].forEach(function (m) {
    const s = sfpModule({ bare: true, bail: m[1], type: m[2], fiber: m[3] }); s.rotation.y = Math.PI; s.position.set(m[0], 4.25, 0); g.add(s);
  });
  return named(g, "device:SFP+ modules", { type: "sfp-pair" });
}
/* one end of an LC duplex cord: two LC bodies with their levers, the duplex clip and its trigger, the boot; front at +z */
function lcEnd(mm) {
  const g = new THREE.Group(), lc = mat(mm ? 0xd9cdb0 : 0x2f63c4, { rough: 0.42 }), clipM = mat(mm ? 0xcfc2a2 : 0x2a58b0, { rough: 0.45 });
  [-3.125, 3.125].forEach(function (x) {
    g.add(at(box(4.5, 4.5, 11, lc), x, 0, 5.5));
    const fer = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.2, 14), mat(0xf3f1ea, { rough: 0.25 })); fer.rotation.x = Math.PI / 2; g.add(at(fer, x, 0, 12));
    const lever = box(2.4, 0.7, 8, lc); lever.position.set(x, 2.75, 5.6); lever.rotation.x = -0.2; g.add(lever);
    g.add(at(box(2.4, 1.4, 1.2, lc), x, 3.35, 1.9));
  });
  g.add(at(rbox(12.4, 7, 7, 1, clipM), 0, 0.2, -2.5));
  g.add(at(rbox(6.2, 1.6, 6, 0.7, clipM), 0, 4.4, -1.6, -0.15, 0, 0));
  const geo = tubeLike(-6, -26, 4.2, 2.0); g.add(new THREE.Mesh(geo, clipM));
  return g;
}
function tubeLike(z0, z1, r0, r1) { const geo = new THREE.CylinderGeometry(r1, r0, Math.abs(z1 - z0), 20); geo.rotateX(Math.PI / 2); geo.translate(0, 0, (z0 + z1) / 2); geo.scale(1.25, 1, 1); return geo; }
/* The owner's photograph of a coiled OM3 duplex cord (7 December 2026): the aqua jacket coiled and held by four
   aqua hook-and-loop ties, its print along it, the two ends out at the front. The photo has an SC and an LC at
   each end, which isn't a cord anyone makes: both ends here are LC duplex, beige as multimode connectors are */
export function lcCordCoil() {
  const g = new THREE.Group(), aqua = mat(0x3fbfb7, { rough: 0.5 }), tie = mat(0x34aca4, { rough: 0.85 });
  for (let k = 0; k < 9; k++) {
    const r = 128 + (k % 3) * 2.6, t = new THREE.Mesh(new THREE.TorusGeometry(r, 1.7, 10, 140), aqua);
    t.rotation.x = Math.PI / 2; t.position.set(Math.sin(k) * 1.5, 1.8 + Math.floor(k / 3) * 3.3, Math.cos(k * 1.3) * 1.5); g.add(t);
  }
  [0.35, 1.95, 3.5, 5.1].forEach(function (a) {   /* the four ties round the bundle */
    const b = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 9.6, 17, 28, 1, true), tie); tie.side = THREE.DoubleSide;   /* a flat strap 17 mm wide, wrapped round the bundle */
    b.rotation.order = "YXZ"; b.rotation.set(Math.PI / 2, -a, 0); b.scale.set(1, 1, 0.62); b.position.set(Math.cos(a) * 130.5, 5.6, Math.sin(a) * 130.5); g.add(b);
  });
  const legend = text("OM3 50/125 µm Duplex Fibre Optic Cable · LSZH · AQUA", 120, 2.6, { color: "#1f4744", weight: "600" });
  legend.position.set(0, 9.4, 133.8); g.add(legend);
  [[-1, -60], [1, 60]].forEach(function (e) {   /* the two ends, out to the front */
    const end = lcEnd(true); end.position.set(e[0] * 92, 4.25, 205); end.rotation.y = e[0] * 0.5; g.add(end);
    const p0 = end.localToWorld(new THREE.Vector3(0, 0, -24)); end.updateMatrixWorld(true);
    const a = end.position.clone().add(new THREE.Vector3(-Math.sin(end.rotation.y) * 28, 0, -Math.cos(end.rotation.y) * 28));
    const pts = [a, new THREE.Vector3(e[0] * 110, 2.2, 150), new THREE.Vector3(e[0] * 122, 2.0, 70 * Math.sign(1)), new THREE.Vector3(e[0] * 128, 1.9, e[1] * 0.2)];
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 1.7, 10, false), aqua));
    void p0;
  });
  return named(g, "device:LC duplex cord", { type: "lc-cord" });
}
