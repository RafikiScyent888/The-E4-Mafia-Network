/* The campus template (level 4): Rafiki's IT Services' own headquarters (the owner, 15 November 2026: "Go with your
   recommendations, Rafiki's HQ"; the plan approved 16 November 2026: "Yes to the level 4 plans, build it out"). Three floors:
   1F the service desk and the data room, 2F the technicians' bench, 3F management. As the technician finds it, before the
   first work order:
   - the edge router in the data room runs everything between the VLANs, router-on-a-stick: a subinterface per VLAN on its
     trunk to distribution switch 1, each the VLAN's gateway with a DHCP pool, NAT to the provider (work order 2 moves the
     gateways onto the distribution switch);
   - two layer 3 distribution switches (MSW-3900X) with routing still off, joined by two trunks (not yet bundled: work order 3);
   - an access switch on each floor (MSW-2800G), each uplinked to both distribution switches; left at its defaults, the 2F
     switch has the lowest address, so it's every VLAN's spanning-tree root (work order 4);
   - the two core switches still in their boxes in the data room (work order 5);
   - each switch named, locked, SSH only, its management address on the management VLAN, saved.
   The seed decides the site's addresses, its VLAN numbers and its passwords. */
import { rng, mac } from "./util.js";
import { newSwitch, session, exec } from "./swcli.js";
import { newRouter } from "./rtcli.js";
import { newFirewall } from "./fwcli.js";
import * as DH from "./dhcpd.js";
import * as SV from "./svc.js";
import { newAccount } from "./cloud.js";

const SECRETS = ["Core!Riser7", "Dist#Uplink4", "Bench*Floor22", "Riser&Fibre9", "Data!Room31", "Tier3#Mgmt8"];
const CONSOLES = ["Console#HQ5", "Serial!Rack2", "Blue*Line44", "Con0!Desk9"];
const USERS = ["netops", "rafiki", "hqadmin"];
const USERPW = ["Ops-SSH*26", "Rafiki#Vty41", "HQ!Remote17"];
/* the VLAN numbers, one set per site */
const VLAN_SETS = [
  { svc: 10, bench: 20, office: 30, servers: 40, printers: 50, mgmt: 99, native: 999, parking: 998 },
  { svc: 110, bench: 120, office: 130, servers: 140, printers: 150, mgmt: 199, native: 919, parking: 918 },
  { svc: 210, bench: 220, office: 230, servers: 240, printers: 250, mgmt: 254, native: 929, parking: 928 }   /* every addressed VLAN under 255: its number is its subnet's third octet */
];
/* the training floor's VLAN (work order 7, a new floor end to end), one per set: like the others, its number is its subnet's third octet */
const TRAIN_V = [60, 160, 235];
/* the Training Annex's VLANs (work order 8), one pair per set: the classroom and the Annex's own management network. Behind a routed
   link they're the Annex's alone, but each still gets a subnet of its own, its number its third octet */
const ANNEX_V = [{ cls: 70, mgmt: 71 }, { cls: 170, mgmt: 171 }, { cls: 236, mgmt: 237 }];
/* the backup network (work order 9), one per set: the servers' second ports, for the nightly backup in jumbo frames. Not routed: its frames
   stay on layer 2, server to server, so it has no gateway; like the others, its number is its subnet's third octet */
const BACKUP_V = [80, 180, 238];
const SRV_USERS = ["sysadmin", "srvadmin", "opsadmin"], SRV_PW = ["Rack!Files26", "Backup#Night9", "Tape*Vault31"];
const NAMES = { svc: "SERVICE-DESK", bench: "BENCH", office: "OFFICE", servers: "SERVERS", printers: "PRINTERS", mgmt: "MGMT", native: "NATIVE-UNUSED", parking: "PARKING" };
/* the rooms, floor by floor, and the cable runs between them (metres; the riser carries the uplinks up the building) */
export const CAMPUS_FLOORS = { data: 1, svc: 1, c2: 2, bench: 2, c3: 3, office: 3, c4: 4, train: 4, acomms: "A", class: "A", bcomms: "B", boffice: "B", scomms: "S", sfloor: "S", hall: "B1" };   /* the data hall in HQ's basement (Level 5, work order 10) */   /* the repair shop next door to the branch (Level 5, work order 4) */   /* the branch office across town (Level 5, work order 3) */   /* the fourth floor, the training room (work order 7); the Annex across the car park (work order 8) */
export const CAMPUS_RUN = { data: { svc: 22, c2: 38, bench: 52, c3: 54, office: 68, c4: 70, train: 84 }, svc: { c2: 50, bench: 60, c3: 66, office: 76, c4: 82, train: 92 }, c2: { bench: 18, c3: 26, office: 40, c4: 34, train: 48 }, bench: { c3: 40, office: 48, c4: 52, train: 58 }, c3: { office: 16, c4: 18, train: 32 }, office: { c4: 30, train: 40 }, c4: { train: 16 },
  /* the Training Annex, across the car park (work order 8): every run from the main building there goes out through the duct, well past copper's 100 m */
  acomms: { data: 185, svc: 195, c2: 210, bench: 220, c3: 225, office: 235, c4: 240, train: 250, class: 14 },
  /* the branch office across town (Level 5, work order 3): only the provider's leased fibre pair reaches it, 8.4 km from the data room */
  /* the data hall in HQ's basement (Level 5, work order 10): down the riser from the data room, under it */
  hall: { data: 30, svc: 40, c2: 48, bench: 60, c3: 62, office: 76, c4: 78, train: 92, acomms: 205, class: 216, bcomms: 8420, boffice: 8432, scomms: 8458, sfloor: 8466 },
  bcomms: { data: 8400, boffice: 12, scomms: 38, sfloor: 46 }, scomms: { data: 8438, boffice: 46, sfloor: 10 }, sfloor: { data: 8446, boffice: 52 }, class: { data: 196, svc: 206, c2: 221, bench: 231, c3: 236, office: 246, c4: 251, train: 261 } };
/* the fibre a run between two rooms is laid on, where it isn't the office's OM2 multimode: the duct to the Annex carries OS2 single-mode */
export const CAMPUS_FIBRE = { "acomms|data": { fiber: "SMF", jacket: "OS2 9/125 µm SINGLE-MODE", extra: 0 }, "bcomms|data": { fiber: "SMF", jacket: "OS2 9/125 µm SINGLE-MODE · LEASED PAIR", extra: 0 } };
/* the logical diagram (three tiers, the provider at the top) and the floor plan (three floors, one band each) */
export const CAMPUS_LAYOUT = {
  isp: { x: 10, y: 40 }, modem: { x: 210, y: 40, px: 120, py: 110, room: "data" }, edge: { x: 560, y: 40, lab: "right", px: 290, py: 110, room: "data" },
  core1: { x: 300, y: 150, lab: "left", px: 460, py: 110, room: "data" }, core2: { x: 820, y: 150, lab: "right", px: 460, py: 195, room: "data" },
  dist1: { x: 380, y: 270, lab: "left", px: 290, py: 195, room: "data" }, dist2: { x: 740, y: 270, lab: "right", px: 120, py: 280, room: "data" },
  tech: { x: 30, y: 240, px: 120, py: 195, room: "data", alt: { c4: { x: 1040, y: 270, px: 265, py: 855 }, acomms: { x: 120, y: 1100, px: 320, py: 1100 }, bcomms: { x: 120, y: 1430, px: 320, py: 1360 }, scomms: { x: 120, y: 1770, px: 320, py: 1620 } } },   /* carried to the Annex's comms room (work order 8): under the Annex core, in its block */   /* carried to the 4F closet (work order 7): beside the new switch on both drawings */
  /* the access row in four (the fourth floor, work order 7), in the same width (a wider diagram would shrink every name on it):
     staggered, 1F and 3F up, 2F and 4F down, so no two names share a line; the desks on two rows under them */
  acc1: { x: 100, y: 410, lab: "right", px: 460, py: 280, room: "data" }, acc2: { x: 370, y: 470, lab: "right", px: 115, py: 455, room: "c2" }, acc3: { x: 630, y: 410, lab: "right", px: 115, py: 655, room: "c3" }, acc4: { x: 860, y: 470, lab: "right", px: 115, py: 855, room: "c4" },
  sd1: { x: 60, y: 590, px: 650, py: 120, room: "svc", srv: { x: 165, px: 750, py: 120 }, fwv: { px: 875, py: 90 } }, hd1: { x: 150, y: 700, px: 880, py: 120, room: "svc", srv: { x: 95, px: 905, py: 120 }, fwv: { px: 875, py: 270 } }, pr1: { x: 250, y: 590, px: 765, py: 250, room: "svc", srv: { x: 302, px: 840, py: 250 }, fwv: { px: 875, py: 180 } },   /* srv: once the file server is in, the data room is drawn wider (work order 9) */
  bn1: { x: 345, y: 700, px: 480, py: 455, room: "bench", srv: { x: 432, px: 565 } },   /* srv: on the logical diagram the 1F and 2F desks step aside for the servers' lanes down to their row (work order 9) */ bn2: { x: 440, y: 590, px: 740, py: 455, room: "bench", srv: { x: 495 } },
  mgr: { x: 545, y: 700, px: 440, py: 655, room: "office", srv: { x: 565 } }, fin: { x: 640, y: 600, px: 650, py: 655, room: "office" }, pr3: { x: 745, y: 700, px: 860, py: 655, room: "office" },
  tr1: { x: 815, y: 590, px: 540, py: 855, room: "train" }, tr2: { x: 960, y: 700, px: 780, py: 855, room: "train" },
  /* the Training Annex (work order 8): on the logical diagram a block of its own under the main building (the fibre between them drawn as
     a labelled stub at each end, as a diagram of two buildings shows it); on the floor plan its own band under the main building */
  anxc: { x: 120, y: 960, lab: "right", px: 150, py: 1055, room: "acomms" }, anxa: { x: 380, y: 1100, px: 150, py: 1145, room: "acomms" },
  cl1: { x: 620, y: 1020, px: 540, py: 1075, room: "class" }, cl2: { x: 840, y: 1100, px: 780, py: 1075, room: "class" },
  /* the rack servers (work order 9): on the logical diagram a row of their own under the desks, each below its access switch; on the floor
     plan the file server in the data room, the backup server in the 2F closet beside its switch */
  fsrv: { x: 0, y: 810, lab: "right", px: 600, py: 280, room: "data" }, bksrv: { x: 370, y: 810, lab: "right", px: 290, py: 455, room: "c2" },
  /* the branch office (Level 5, work order 3): a block of its own under the Annex on the logical diagram (the leased fibre a labelled stub at
     each end), a band of its own under the Annex on the floor plan */
  brt: { x: 120, y: 1290, lab: "right", px: 150, py: 1315, room: "bcomms" }, bsw2: { x: 380, y: 1430, px: 150, py: 1405, room: "bcomms" },
  bpc1: { x: 620, y: 1350, px: 540, py: 1335, room: "boffice" }, bpc2: { x: 840, y: 1430, px: 780, py: 1335, room: "boffice" },
  ont2: { x: 900, y: -60, lab: "right", px: 600, py: 175, room: "data" },
  bont: { x: 430, y: 1240, lab: "right", px: 900, py: 1290, room: "boffice" },
  rlap: { x: 10, y: -170, lab: "right", room: "away" }, cloud: { x: 640, y: -170, lab: "right", room: "cloud" },   /* the cloud (Level 5, work order 9): on the logical diagram only, out on the internet beside the field laptop */   /* the field laptop, out on the internet (Level 5, work order 8): on the logical diagram only */   /* the branch's own fibre line (Level 5, work order 7) */
  /* the firewall and the web server in its screened subnet (Level 5, work order 6): on the logical diagram on the top row with provider B's
     terminal, the firewall left of the edge router and the web server left of it; on the floor plan in the data room's two free places */
  fw: { x: 420, y: -60, lab: "right", px: 700, py: 110, room: "data" }, web: { x: 120, y: -60, lab: "right", px: 700, py: 205, room: "data" },   /* on the floor plan a column of their own: the data room is drawn wider once the firewall is out of its box */   /* provider B's fibre terminal on the data room's wall (Level 5, work order 5): above the edge router on the logical diagram (it grows upward for it), on the data room's top strip on the plan */
  srt: { x: 0, y: 1650, lab: "right", px: 150, py: 1575, room: "scomms" }, ssw: { x: 380, y: 1770, px: 150, py: 1665, room: "scomms" }, spc1: { x: 660, y: 1700, px: 600, py: 1600, room: "sfloor" },   /* the repair shop next door to the branch (Level 5, work order 4) */
  /* the data hall in HQ's basement (Level 5, work order 10): on the logical diagram a block of its own under the shop's, the spines above,
     each leaf under them with its host beneath it; on the floor plan a band of its own under the shop's: the spines' rack in the middle, each
     leaf at the top of its own rack with its host below it */
  spine1: { x: 300, y: 2020, lab: "left", px: 470, py: 1845, room: "hall" }, spine2: { x: 760, y: 2020, lab: "right", px: 730, py: 1845, room: "hall" },
  leaf1: { x: 120, y: 2190, lab: "right", px: 340, py: 1950, room: "hall" }, leaf2: { x: 500, y: 2190, lab: "right", px: 600, py: 1950, room: "hall" }, leaf3: { x: 880, y: 2190, lab: "right", px: 860, py: 1950, room: "hall" },
  hv1: { x: 120, y: 2330, lab: "right", px: 220, py: 2050, room: "hall" }, hv2: { x: 500, y: 2330, lab: "right", px: 480, py: 2050, room: "hall" }, hv3: { x: 880, y: 2330, lab: "right", px: 740, py: 2050, room: "hall" },
  /* CP-15's switch on the bench, nobody's records: on the floor plan only, at the bench's far end */
  dsw: { px: 900, py: 420, room: "bench" }
};
/* CP-15: a switch nobody recorded, on the technicians' bench. "customer": a customer's managed switch in for repair, from its box
   (spanning tree on, as every managed switch comes), the bench's run from the 2F access switch's port 1 moved into its port 1 and bench
   PC 1 into its port 2. "loop": a little unmanaged 8-port switch "so the laptops being repaired can have a cable too", both bench runs
   (ports 1 and 2) in it, both bench PCs on it. The runs keep their ids: taking it away puts each run's plug back in its PC. */
export function addDeskSwitch(sim, kind) {
  const net = sim.net, r = rng(net.seed ^ 0x15b9), m = mac(r), L = net.rooms;
  const lead = function (id, a, ap, b) { return { id: id, kind: "cat6", a: { dev: a, port: ap, seated: true }, b: { dev: b, port: "NIC", seated: true }, cond: "good", length: 2 }; };
  if (kind === "customer") {
    const mm = "00e0.4c77." + m.replace(/-/g, "").slice(8);
    net.devices.dsw = { id: "dsw", kind: "mswitch", label: "Customer's switch", sub: "not on the diagram", on: true, undocumented: true, mac: mm, sw: newSwitch({ mac: mm }) };
  } else net.devices.dsw = { id: "dsw", kind: "switch", label: "Desk switch", sub: "not on the diagram", on: true, undocumented: true, ports: 8 };
  const moves = [], leads = [], pcs = kind === "customer" ? ["bn1"] : ["bn1", "bn2"];
  pcs.forEach(function (pc, i) {
    const c = net.cables.find(function (k) { return k.id === "c-acc2-" + pc; });
    moves.push({ cable: c.id, end: "b", dev: pc, port: "NIC" }); c.b = { dev: "dsw", port: String(i + 1), seated: true };
    const id = "c-dsw-" + pc; net.cables.push(lead(id, "dsw", String(pcs.length + i + 1), pc)); leads.push(id);
  });
  L.dsw = "bench"; sim.arp.dsw = {};
  net.extra.stray = { dev: "dsw", moves: moves, leads: leads, take: kind === "customer" ? "Take the customer's switch off the network: bench PC 1's cable back in" : "Take the desk switch away: each bench PC's cable back in" };
}
export const CAMPUS_ROOM_BOX = { data: [30, 30, 560, 345], svc: [560, 30, 980, 345], c2: [30, 365, 260, 545], bench: [260, 365, 980, 545], c3: [30, 565, 260, 745], office: [260, 565, 980, 745], c4: [30, 765, 330, 945], train: [330, 765, 980, 945], acomms: [30, 985, 400, 1205], class: [400, 985, 980, 1205], bcomms: [30, 1245, 400, 1465], boffice: [400, 1245, 980, 1465], scomms: [30, 1505, 400, 1725], sfloor: [400, 1505, 980, 1725], hall: [30, 1765, 980, 2115] };   /* the data hall, in HQ's basement (Level 5, work order 10) */   /* the shop next door, below the branch (Level 5, work order 4) */   /* the branch's band, below the Annex (Level 5) */   /* the Annex's band, below the main building (work order 8) */
const swMac = function (hi, lo) { return "00e0.4c" + hi.toString(16).padStart(2, "0") + "." + lo.toString(16).padStart(4, "0"); };
const run = function (sw, lines) { const S = session(sw); ["", "enable", "configure terminal"].concat(lines, ["end", "copy running-config startup-config", ""]).forEach(function (l) { exec(S, l); }); return sw; };

/* every switch's name and locks, as Rafiki's HQ sets them up: the secret, the console password, SSH only with a local user */
const lockLines = function (plan, host) { return ["hostname " + host, "enable secret " + plan.secret, "line console 0", "password " + plan.console, "login", "exit", "ip domain-name " + plan.domain, "username " + plan.user + " secret " + plan.userPw, "crypto key generate rsa modulus 2048", "line vty 0 15", "login local", "transport input ssh", "exit"]; };

/* the core's routed links (work order 5 on), as the records give them: seven /30s in 10.b.255.0/24 after the edge router's link to
   distribution switch 1 (10.b.255.0/30, work order 4), the end nearer the provider on the first usable address. Each: the two
   ends (device and port, as the cable names it), the block, each end's address and its port's description */
export const CORE_LINKS = [["edge", "Gi0/2", "core1", "24"], ["edge", "Gi0/3", "core2", "24"], ["core1", "21", "core2", "21"], ["core1", "1", "dist1", "19"], ["core2", "1", "dist1", "20"], ["core1", "2", "dist2", "19"], ["core2", "2", "dist2", "20"]];
const CORE_DESC = { edge: "EDGE-ROUTER", core1: "CORE1", core2: "CORE2", dist1: "DIST1", dist2: "DIST2" };
export function coreLinks(plan) {
  const b = plan.vlans.svc.net.split(".")[1];
  return CORE_LINKS.map(function (L, i) { const n = 4 * (i + 1); return { id: "c-core-" + (i + 1), a: L[0], ap: L[1], b: L[2], bp: L[3], net: "10." + b + ".255." + n, cidr: "10." + b + ".255." + n + "/30", ia: "10." + b + ".255." + (n + 1), ib: "10." + b + ".255." + (n + 2), mask: "255.255.255.252", da: CORE_DESC[L[2]], db: CORE_DESC[L[0]] }; });
}
/* the installer's night (work order 5): both core switches racked in the data room, out of their boxes, named and locked, routing on,
   each routed port addressed and described from the records, the spares shut, saved; the links cabled (only those `cable` takes:
   work order 5 leaves distribution switch 2's two uncabled until it joins in work order 6). Nothing runs OSPF yet, and the edge
   router's and the distribution switches' ends are left for the technician */
export function installCore(net, cable) {
  const plan = net.plan, D = net.devices, L = coreLinks(plan);
  ["core1", "core2"].forEach(function (id) {
    const mine = L.filter(function (l) { return l.a === id || l.b === id; }), used = mine.map(function (l) { return +(l.a === id ? l.ap : l.bp); });
    const lines = lockLines(plan, plan.sw[id].host).concat(["ip routing"]);
    mine.forEach(function (l) { const me = l.a === id; lines.push("interface gi0/" + (me ? l.ap : l.bp), "description " + (me ? l.da : l.db), "no switchport", "ip address " + (me ? l.ia : l.ib) + " " + l.mask, "no shutdown", "exit"); });
    const spare = []; for (let k = 1; k <= 28; k++) if (used.indexOf(k) < 0) spare.push(k);
    lines.push("interface range " + spare.map(function (k) { return "gi0/" + k; }).join(" , "), "shutdown", "exit");
    run(D[id].sw, lines); delete D[id].boxed;
  });
  coreCables(net, cable);
  return L;
}
/* the core's links cabled (only those `cable` takes), each 2 m across the data room */
export function coreCables(net, cable) {
  coreLinks(net.plan).filter(cable || function () { return true; }).forEach(function (l) { if (!net.cables.some(function (c) { return c.id === l.id; })) net.cables.push({ id: l.id, kind: "cat6", a: { dev: l.a, port: l.ap, seated: true }, b: { dev: l.b, port: l.bp, seated: true }, cond: "good", length: 2 }); });
}

/* the file server as CP-J9 finds it (work order 9): racked in the data room since last month, its port 1 on the 1F access switch's port 5 (an
   access port in the servers VLAN, an edge port with BPDU guard, described), its port 2's cable in port 6, parked and shut: nothing for it
   to carry yet */
export function fileServer(net) {
  const plan = net.plan, S = plan.srv.fsrv, x = net.devices.fsrv, acc = net.devices[S.sw].sw;
  delete x.boxed;
  ["eno1", "eno2"].forEach(function (n) { const id = "c-fsrv-" + n; if (!net.cables.some(function (c) { return c.id === id; })) net.cables.push({ id: id, kind: "cat6", a: { dev: "fsrv", port: n, seated: true }, b: { dev: S.sw, port: S.ports[n], seated: true }, cond: "good", length: 3 }); });
  const S2 = session(acc);   /* the 1F access switch is locked by now: log in first */
  ["", plan.console, "enable", plan.secret, "configure terminal", "interface gi0/" + S.ports.eno1, "description FSRV-" + plan.vlans.servers.name, "switchport mode access", "switchport access vlan " + plan.vlans.servers.id, "spanning-tree portfast", "spanning-tree bpduguard enable", "no shutdown", "end", "copy running-config startup-config", "", "exit"].forEach(function (l) { exec(S2, l); });
  return x;
}
/* the central DHCP server (work order 10): isc-dhcp-server put on the file server by the installer last month. Ubuntu starts a package's
   service as it installs it; with nothing but the sample file it found no subnet to serve and stopped, and the installer disabled it until
   it was set up. Its two files as the package left them; the journal of that first start */
export function dhcpKit(net) {
  const x = net.devices.fsrv, at = "Nov 20 16:24";
  x.lx.files = Object.assign({}, x.lx.files, { [DH.CONF]: { text: DH.SAMPLE, at: at }, [DH.DEFAULTS]: { text: DH.DEFAULTS_TEXT, at: at } });
  const r = DH.start(DH.SAMPLE, DH.DEFAULTS_TEXT, x.ifaces.map(function (f) { return { name: f.name, ip: f.cfg && f.cfg.ip, mask: f.cfg && f.cfg.mask, mac: f.mac }; }));
  const st = function (t, who, l) { return "Nov 20 " + t + " " + x.host + " " + who + ": " + l; };
  const J = [st("16:24:03", "systemd[1]", "Started isc-dhcp-server.service - ISC DHCP IPv4 server.")].concat(r.log.map(function (l) { return st("16:24:03", "dhcpd[1187]", l); }),
    [st("16:24:03", "systemd[1]", "isc-dhcp-server.service: Main process exited, code=exited, status=1/FAILURE"), st("16:24:03", "systemd[1]", "isc-dhcp-server.service: Failed with result 'exit-code'.")]);
  x.lx.dhcpd = { enabled: false, state: "failed", pid: 1187, run: null, leases: [], journal: J, since: { day: "Nov 20", hms: "16:24:03", s: -151440 } };
  return x;
}
export function makeCampus(seed) {
  const r = rng(seed ^ 0x4c41), V = VLAN_SETS[r.int(0, VLAN_SETS.length - 1)], b = r.pick([16, 27, 38, 49, 63]), TV = TRAIN_V[VLAN_SETS.indexOf(V)];
  const net24 = function (v) { return "10." + b + "." + v + ".0"; }, ip = function (v, h) { return "10." + b + "." + v + "." + h; };
  const vl = {}; Object.keys(V).forEach(function (k) { vl[k] = k === "native" || k === "parking" ? { id: V[k], name: NAMES[k] } : { id: V[k], name: NAMES[k], net: net24(V[k]), gw: ip(V[k], 1) }; });   /* the native and parking VLANs carry no addresses */
  const plan = {
    tag: "RIT", domain: "rafiki-it.lan", secret: r.pick(SECRETS), console: r.pick(CONSOLES), user: r.pick(USERS), userPw: r.pick(USERPW), mask: "255.255.255.0",
    vlans: vl, dns: ["203.0.113.53", "203.0.113.54"], excl: 20,
    dhcp: { resv: { dev: "hd1", ip: ip(V.svc, 15) }, lease: 86400 },   /* the central DHCP server's records (work order 10): the help desk PC's reservation, a day's lease */
    edge: { host: "RIT-EDGE", wan: "GigabitEthernet0/0", lan: "GigabitEthernet0/1" },
    sw: { dist1: { host: "RIT-DIST1", ip: ip(V.mgmt, 2) }, dist2: { host: "RIT-DIST2", ip: ip(V.mgmt, 3) }, acc1: { host: "RIT-ACC-1F", ip: ip(V.mgmt, 11) }, acc2: { host: "RIT-ACC-2F", ip: ip(V.mgmt, 12) }, acc3: { host: "RIT-ACC-3F", ip: ip(V.mgmt, 13) }, core1: { host: "RIT-CORE1" }, core2: { host: "RIT-CORE2" } },
    printers: { pr1: ip(V.printers, 10), pr3: ip(V.printers, 11) },
    /* the access ports: each switch's desk ports, what's on them and its VLAN */
    desks: { acc1: { "1": ["sd1", "svc"], "2": ["hd1", "svc"], "3": ["pr1", "printers"] }, acc2: { "1": ["bn1", "bench"], "2": ["bn2", "bench"] }, acc3: { "1": ["mgr", "office"], "2": ["fin", "office"], "3": ["pr3", "printers"] } },
    /* the uplinks: each access switch's port 23 to distribution 1, port 24 to distribution 2; between the distribution switches, ports 21 and 22 */
    up: { acc1: "1", acc2: "2", acc3: "3", acc4: "4" }, distLinks: ["21", "22"], edgePort: "24",
    /* the fourth floor (work order 7): the training VLAN, the 4F access switch, its desks */
    train: { id: TV, name: "TRAINING", net: net24(TV), gw: ip(TV, 1) }, desks4: { "1": ["tr1", "train"], "2": ["tr2", "train"] }
  };
  /* the Training Annex (work order 8): a collapsed core, one layer 3 switch as core and distribution, an access switch for the classroom.
     The fibre from core switch 2's SFP1 to the Annex core's SFP1 is a routed link, the next /30 of the core's block after its seven;
     the Annex core is its classroom's gateway and its own management network's (on the first address of each) */
  const AV = ANNEX_V[VLAN_SETS.indexOf(V)], lk = "10." + b + ".255.";
  plan.annex = { cls: { id: AV.cls, name: "CLASSROOM", net: net24(AV.cls), gw: ip(AV.cls, 1) }, mgmt: { id: AV.mgmt, name: "ANNEX-MGMT", net: net24(AV.mgmt), gw: ip(AV.mgmt, 1) },
    core: { host: "RIT-ANX-CORE", ip: ip(AV.mgmt, 1) }, acc: { host: "RIT-ANX-ACC", ip: ip(AV.mgmt, 11) },
    link: { hq: "core2", hqPort: "SFP1", hqIf: "GigabitEthernet0/25", anxPort: "SFP1", anxIf: "GigabitEthernet0/25", net: lk + "32", hqIp: lk + "33", anxIp: lk + "34", mask: "255.255.255.252", hqDesc: "ANNEX-FIBRE", anxDesc: "HQ-CORE2" },
    up: { core: "1", acc: "24" }, desks: { "1": ["cl1", "cls"], "2": ["cl2", "cls"] } };
  plan.sw.acc4 = { host: "RIT-ACC-4F", ip: ip(V.mgmt, 14) };
  /* the servers and the backup network (work order 9): the file server in the data room, on the 1F access switch; the backup server, a copy
     kept on another floor, in the 2F closet on the 2F access switch. Each server's port 1 (eno1) on the servers VLAN, its port 2 (eno2) on the
     backup network. Their own stream, so every other part of the campus is drawn as before */
  const BV = BACKUP_V[VLAN_SETS.indexOf(V)], r4 = rng(seed ^ 0x5e4f);
  plan.backup = { id: BV, name: "BACKUP", net: net24(BV), mtu: 9000 };
  plan.srv = { user: r4.pick(SRV_USERS), pw: r4.pick(SRV_PW),
    fsrv: { host: "rit-files", ip: ip(V.servers, 10), bip: ip(BV, 10), sw: "acc1", ports: { eno1: "5", eno2: "6" } },
    bksrv: { host: "rit-backup", ip: ip(V.servers, 11), bip: ip(BV, 11), sw: "acc2", ports: { eno1: "5", eno2: "6" } } };
  const all = Object.keys(V).filter(function (k) { return k !== "native" && k !== "parking"; }).map(function (k) { return V[k]; }).sort(function (x, y) { return x - y; });
  const vlanLines = Object.keys(V).flatMap(function (k) { return ["vlan " + V[k], "name " + NAMES[k], "exit"]; });
  const lock = function (host) { return lockLines(plan, host); };
  const trunk = function (ports) { return ["interface range " + ports, "switchport trunk native vlan " + V.native, "switchport trunk allowed vlan " + all.join(","), "switchport mode trunk", "switchport nonegotiate", "exit"]; };
  const mgmt = function (id) { return ["interface vlan " + V.mgmt, "ip address " + plan.sw[id].ip + " " + plan.mask, "no shutdown", "exit", "ip default-gateway " + vl.mgmt.gw]; };
  /* the switches: the 2F access switch has the lowest address of all (left at the defaults, it's the root of every VLAN) */
  const dist = function (id, hi) { const sw = newSwitch({ l3: true, mac: swMac(hi, 0x0201 + (id === "dist2" ? 1 : 0)) });
    const spare = id === "dist1" ? "gi0/4 - 20 , gi0/23 , gi0/25 - 28" : "gi0/4 - 20 , gi0/23 - 28";   /* distribution 1's port 24 is the edge router's trunk */
    return run(sw, lock(plan.sw[id].host).concat(vlanLines, trunk("gi0/1 - 3 , gi0/21 - 22"), id === "dist1" ? trunk("gi0/24") : [], mgmt(id), ["interface range " + spare, "switchport access vlan " + V.parking, "shutdown", "exit"])); };
  const access = function (id, lo) { const sw = newSwitch({ mac: swMac(0x10, lo) }), D = plan.desks[id], lines = lock(plan.sw[id].host).concat(vlanLines, trunk("gi0/23 - 24"), mgmt(id));
    Object.keys(D).forEach(function (p) { lines.push("interface gi0/" + p, "description " + D[p][0].toUpperCase() + "-" + NAMES[D[p][1]], "switchport mode access", "switchport access vlan " + V[D[p][1]], "exit"); });
    const used = Object.keys(D).map(Number), spare = []; for (let n = 1; n <= 22; n++) if (used.indexOf(n) < 0) spare.push(n);
    if (spare.length) lines.push("interface range " + spare.map(function (n) { return "gi0/" + n; }).join(" , "), "switchport mode access", "switchport access vlan " + V.parking, "shutdown", "exit");
    lines.push("interface range gi0/25 - 28", "shutdown", "exit"); return run(sw, lines); };
  const sws = { dist1: dist("dist1", 0x30), dist2: dist("dist2", 0x30), acc1: access("acc1", 0x0303), acc2: access("acc2", 0x0101), acc3: access("acc3", 0x0404) };
  /* the edge router: the provider on Gi0/0, a subinterface per VLAN on its trunk to distribution 1, each the gateway with a pool */
  const rt = newRouter({ mac: swMac(0x40, 0x0001) }), RS = session(rt);   /* the router's command line runs through the same session (registerOS) */
  const rlines = ["", "enable", "configure terminal", "hostname " + plan.edge.host, "enable secret " + plan.secret, "line console 0", "password " + plan.console, "login", "exit", "ip domain-name " + plan.domain, "username " + plan.user + " secret " + plan.userPw, "crypto key generate rsa modulus 2048", "line vty 0 15", "login local", "transport input ssh", "exit",
    "interface " + plan.edge.wan, "ip address dhcp", "ip nat outside", "no shutdown", "exit", "interface " + plan.edge.lan, "no shutdown", "exit"];
  ["svc", "bench", "office", "servers", "printers", "mgmt"].forEach(function (k) { rlines.push("interface " + plan.edge.lan + "." + V[k], "encapsulation dot1Q " + V[k], "ip address " + vl[k].gw + " " + plan.mask, "ip nat inside", "exit"); });
  ["svc", "bench", "office"].forEach(function (k) { rlines.push("ip dhcp excluded-address " + ip(V[k], 1) + " " + ip(V[k], plan.excl), "ip dhcp pool " + NAMES[k], "network " + vl[k].net + " " + plan.mask, "default-router " + vl[k].gw, "dns-server " + plan.dns.join(" "), "exit"); });
  rlines.push("access-list 1 permit 10." + b + ".0.0 0.0.255.255", "ip nat inside source list 1 interface " + plan.edge.wan + " overload", "end", "copy running-config startup-config", "");
  rlines.forEach(function (l) { exec(RS, l); });
  const nic = function (rr, cfg) { return [{ name: "Ethernet", type: "eth", port: "NIC", mac: mac(rr), desc: "Gigabit Network Connection", cfg: cfg || { mode: "dhcp", dnsMode: "auto" }, lease: null, apipa: null }]; };
  const pc = function (id, label, user) { return { id: id, kind: "pc", label: label, sub: "DHCP", on: true, os: "windows", user: user, host: "RIT-" + label.toUpperCase().replace(/[^A-Z0-9]+/g, "-"), ifaces: nic(r) }; };
  const printer = function (id, label, addr, room) { return { id: id, kind: "printer", label: label, sub: addr, on: true, ifaces: [{ name: "Wired", type: "eth", port: "NET", mac: mac(r), cfg: { mode: "static", ip: addr, mask: plan.mask, gw: vl.printers.gw, dns: [vl.printers.gw] }, lease: null, apipa: null }] }; };
  const swDev = function (id, label, sub, l3) { return { id: id, kind: "mswitch", label: label, sub: sub, on: true, mac: sws[id] ? sws[id].mac : null, sw: sws[id] }; };
  const dev = {
    isp: { id: "isp", kind: "isp", label: "ISP", sub: "Internet" }, wall: { id: "wall", kind: "wall", label: "Wall outlet", sub: "the provider's line" },
    modem: { id: "modem", kind: "modem", label: "Provider's modem", sub: "the provider's", on: true, mgmt: "192.168.100.1", mac: mac(r) },
    edge: { id: "edge", kind: "brouter", label: "Edge router", sub: "BR-4200", on: true, sw: rt, sfp: { "Gi0/8": null, "Gi0/9": null } },
    dist1: swDev("dist1", "Distribution switch 1", "MSW-3900X"), dist2: swDev("dist2", "Distribution switch 2", "MSW-3900X"),
    acc1: swDev("acc1", "1F access switch", "MSW-2800G"), acc2: swDev("acc2", "2F access switch", "MSW-2800G"), acc3: swDev("acc3", "3F access switch", "MSW-2800G"),
    core1: { id: "core1", kind: "mswitch", label: "Core switch 1", sub: "MSW-3900X", on: true, boxed: true, mac: swMac(0x50, 0x0001), sw: newSwitch({ l3: true, mac: swMac(0x50, 0x0001) }) },
    core2: { id: "core2", kind: "mswitch", label: "Core switch 2", sub: "MSW-3900X", on: true, boxed: true, mac: swMac(0x50, 0x0002), sw: newSwitch({ l3: true, mac: swMac(0x50, 0x0002) }) },
    sd1: pc("sd1", "Service desk PC", "servicedesk"), hd1: pc("hd1", "Help desk PC", "helpdesk"), bn1: pc("bn1", "Bench PC 1", "bench"), bn2: pc("bn2", "Bench PC 2", "bench"),
    mgr: pc("mgr", "Manager's PC", "rafiki"), fin: pc("fin", "Finance PC", "finance"),
    pr1: printer("pr1", "1F printer", plan.printers.pr1), pr3: printer("pr3", "3F printer", plan.printers.pr3),
    acc4: { id: "acc4", kind: "mswitch", label: "4F access switch", sub: "MSW-2800G", on: true, boxed: true, fixed: ["c4", "in the 4F closet, on its shelf"], mac: swMac(0x10, 0x0505), sw: newSwitch({ mac: swMac(0x10, 0x0505) }) },   /* in its box, from the factory (work order 7) */
    tech: { id: "tech", kind: "techlaptop", label: "Your laptop", sub: "console", on: true, os: "windows", user: "tech", host: "RAFIKI-TECH",
      ifaces: [{ name: "Ethernet", type: "eth", port: "ETH", mac: mac(rng(seed ^ 0x7ec4)), desc: "Ethernet Connection (USB-C dock)", cfg: { mode: "dhcp", dnsMode: "auto" }, lease: null, apipa: null }], tftp: { on: false, root: "C:\\TFTP-Root", files: [], log: [] } }
  };
  const r2 = rng(seed ^ 0x4f4f);   /* the training floor's PCs (work order 7): their own stream, so every other part of the campus is drawn as before */
  ["tr1", "tr2"].forEach(function (id, i) { dev[id] = { id: id, kind: "pc", label: "Training PC " + (i + 1), sub: "DHCP", on: true, boxed: true, os: "windows", user: i ? "trainee" : "trainer", host: "RIT-TRAINING-PC-" + (i + 1), ifaces: nic(r2) }; });
  const r3 = rng(seed ^ 0xa11e);   /* the Annex's classroom PCs (work order 8): their own stream too */
  dev.anxc = { id: "anxc", kind: "mswitch", label: "Annex core switch", sub: "MSW-3900X", on: true, boxed: true, fixed: ["acomms", "in the Annex's comms room, in its rack"], mac: swMac(0x60, 0x0001), sw: newSwitch({ l3: true, mac: swMac(0x60, 0x0001) }), sfp: { SFP1: null, SFP2: null, SFP3: null, SFP4: null } };
  dev.anxa = { id: "anxa", kind: "mswitch", label: "Annex access switch", sub: "MSW-2800G", on: true, boxed: true, fixed: ["acomms", "in the Annex's comms room, in its rack"], mac: swMac(0x10, 0x0606), sw: newSwitch({ mac: swMac(0x10, 0x0606) }) };
  ["cl1", "cl2"].forEach(function (id, i) { dev[id] = { id: id, kind: "pc", label: "Classroom PC " + (i + 1), sub: "DHCP", on: true, boxed: true, os: "windows", user: i ? "student" : "instructor", host: "RIT-CLASSROOM-PC-" + (i + 1), ifaces: nic(r3) }; });
  /* the rack servers (work order 9), in their boxes: each with two ports, set up by the supplier from the records (eno1 on the servers VLAN with
     its gateway, eno2 on the backup network with none), every port at the standard MTU, 1500 */
  const server = function (id, label, room, where) {
    const S = plan.srv[id], np = { eno1: { addr: S.ip + "/24", gw: vl.servers.gw, dns: plan.dns.slice() }, eno2: { addr: S.bip + "/24" } };
    const f = function (n, cfg) { return { name: n, type: "eth", port: n, mac: mac(r4), desc: "Gigabit Ethernet port " + n.slice(-1), cfg: cfg, lease: null, apipa: null, mtu: 1500 }; };
    return { id: id, kind: "server", label: label, sub: S.ip, on: true, boxed: true, os: "linux", host: S.host, fixed: [room, where],
      ifaces: [f("eno1", { mode: "static", ip: S.ip, mask: plan.mask, gw: vl.servers.gw, dns: plan.dns.slice() }), f("eno2", { mode: "static", ip: S.bip, mask: plan.mask })],
      lx: { users: { [plan.srv.user]: plan.srv.pw }, netplan: np } };
  };
  dev.fsrv = server("fsrv", "File server", "data", "in the data room's rack");
  dev.bksrv = server("bksrv", "Backup server", "c2", "in the 2F closet's rack, on its shelf");
  const cab = function (id, a, ap, b2, bp, len) { return { id: id, kind: "cat6", a: { dev: a, port: ap, seated: true }, b: { dev: b2, port: bp, seated: true }, cond: "good", length: len }; };
  const rooms = {}; Object.keys(CAMPUS_LAYOUT).forEach(function (id) { if (CAMPUS_LAYOUT[id].room) rooms[id] = CAMPUS_LAYOUT[id].room; });   /* the provider (on the logical diagram only) has no room */
  const len = function (a, b2) { const A = rooms[a], B = rooms[b2]; return A === B ? 3 : (CAMPUS_RUN[A] && CAMPUS_RUN[A][B]) || (CAMPUS_RUN[B] && CAMPUS_RUN[B][A]) || 40; };
  const cables = [{ id: "c-coax", kind: "coax", a: { dev: "wall", port: "F", tight: true }, b: { dev: "modem", port: "CABLE IN", tight: true }, cond: "good" },
    cab("c-modem-edge", "modem", "ETH", "edge", "Gi0/0", 1), cab("c-edge-dist1", "edge", "Gi0/1", "dist1", plan.edgePort, 1),
    cab("c-dist-21", "dist1", "21", "dist2", "21", 1), cab("c-dist-22", "dist1", "22", "dist2", "22", 1)];
  ["acc1", "acc2", "acc3"].forEach(function (a) { cables.push(cab("c-" + a + "-d1", a, "23", "dist1", plan.up[a], len(a, "dist1")), cab("c-" + a + "-d2", a, "24", "dist2", plan.up[a], len(a, "dist2"))); });
  Object.keys(plan.desks).forEach(function (a) { const D = plan.desks[a]; Object.keys(D).forEach(function (p) { const d = D[p][0]; cables.push(cab("c-" + a + "-" + d, a, p, d, d.indexOf("pr") === 0 ? "NET" : "NIC", len(a, d))); }); });
  return {
    seed: seed, site: "campus", client: { name: "Rafiki's IT Services", street: "HQ", manager: "Rafiki", tag: plan.tag }, mask: plan.mask, plan: plan,
    isp: { up: true, outage: false, plan: 1000, gw: "198.51.100.1", core: "203.0.113.1", dns: plan.dns.slice(), wanIp: "198.51.100." + r.int(20, 240), mask: "255.255.255.0" },
    devices: dev, cables: cables, neighbours: [], ports: {}, rooms: rooms,
    roomNames: { data: "Data room (1F)", svc: "Service desk (1F)", c2: "2F closet", bench: "Technicians' bench (2F)", c3: "3F closet", office: "Management (3F)", c4: "4F closet", train: "Training room (4F)", acomms: "Annex comms room", class: "Classroom (Annex)" }, floors: CAMPUS_FLOORS, runs: CAMPUS_RUN, fibre: CAMPUS_FIBRE,
    extra: { build: true }
  };
}

/* Level 5, work order 1: the file server's time and log services as the installer left them (Ubuntu's chrony and rsyslog, running and
   enabled since the server went in on Friday): chrony keeps the server's own time from the internet's pool and serves nobody; rsyslog
   logs only what happens on the server itself, its network reception commented out */
/* Level 5, work order 2: watching the network. The records: the monitoring user and group, its passphrases (no "!", which a real shell
   would try to expand), the old template's read-write community, the capture's file and the mirror's ports. The file server's third
   port (eno3: no address, no netplan entry, so down until brought up); snmptrapd running there, set up for the monitoring user. Their
   own random stream, so every other part of the campus is drawn as before */
const MON_USERS = ["rit-nms", "noc-poller", "mon-svc"], MON_GROUPS = ["RIT-MON", "NOC-V3", "MON-PRIV"], MON_AUTH = ["Poll-Mon-2026", "Watch.Tower44", "Mib_Reader88"], MON_PRIV = ["Priv-Wire-31", "Seal.Packet57", "Cipher_Lane19"], MON_RW = ["private", "rit-rw", "admin2019"];
/* Level 5, work order 3: the branch office across town. Its own random stream, so every other part of the campus is drawn as before.
   The records: its name, its router's name, its LAN (one per VLAN set, its third octet free on every campus) and the leased line's /30
   (the next of the core's routed links after the Annex's, HQ the first usable). The installer racked the branch switch (from its box, as it
   comes) and cabled both desks to it; the branch router is in its box in the comms cupboard; the provider's fibre pair lands there and in
   HQ's data room, the edge router's Gi0/9 still empty */
const BRANCHES = ["Eastside", "Harbour", "Northgate"], BRANCH_V = [90, 190, 239];
export function branchKit(net) {
  const p = net.plan, r = rng(net.seed ^ 0xb2a7), D = net.devices, b = p.vlans.svc.net.split(".")[1], set = [10, 110, 210].indexOf(p.vlans.svc.id), lan = "10." + b + "." + BRANCH_V[set < 0 ? 0 : set] + ".", lk = "10." + b + ".255.";
  const name = r.pick(BRANCHES);
  p.branch = { name: name, host: "RIT-BR-" + name.toUpperCase(), lan: { net: lan + "0", mask: "255.255.255.0", gw: lan + "1", first: lan + "21" }, link: { net: lk + "36", mask: "255.255.255.252", hq: lk + "37", br: lk + "38" }, hqPort: "Gi0/9", brPort: "Gi0/9", lanPort: "Gi0/0", swPort: "24", km: 8.4, hqDesc: name.toUpperCase() + "-LEASED", brDesc: "HQ-LEASED", lanDesc: "BRANCH-SWITCH" };
  const nic = function () { return [{ name: "Ethernet", type: "eth", port: "NIC", mac: mac(r), desc: "Gigabit Network Connection", cfg: { mode: "dhcp", dnsMode: "auto" }, lease: null, apipa: null }]; };
  D.brt = { id: "brt", kind: "brouter", label: "Branch router", sub: "BR-4200", on: true, boxed: true, fixed: ["bcomms", "in the branch's comms cupboard, in its rack"], sw: newRouter({ mac: swMac(0x41, 0x0001) }), sfp: { "Gi0/8": null, "Gi0/9": null } };
  D.bsw2 = { id: "bsw2", kind: "mswitch", label: "Branch switch", sub: "MSW-2800G", on: true, fixed: ["bcomms", "in the branch's comms cupboard, in its rack"], mac: swMac(0x12, 0x0b01), sw: newSwitch({ mac: swMac(0x12, 0x0b01) }) };
  ["bpc1", "bpc2"].forEach(function (id, i) { D[id] = { id: id, kind: "pc", label: "Branch PC " + (i + 1), sub: "DHCP", on: true, os: "windows", user: i ? "staff" : "branchmgr", host: "RIT-" + name.toUpperCase() + "-PC-" + (i + 1), ifaces: nic() }; });
  net.roomNames.bcomms = "Branch comms cupboard"; net.roomNames.boffice = "Branch office";
  ["brt", "bsw2", "bpc1", "bpc2"].forEach(function (id) { net.rooms[id] = CAMPUS_LAYOUT[id].room; });
  [["bpc1", "1"], ["bpc2", "2"]].forEach(function (q) { const id = "c-" + q[0]; if (!net.cables.some(function (c) { return c.id === id; })) net.cables.push({ id: id, kind: "cat6", a: { dev: "bsw2", port: q[1], seated: true }, b: { dev: q[0], port: "NIC", seated: true }, cond: "good", length: 12 }); });
}
/* the repair shop next door to the branch, bought last month (Level 5, work order 4): its own router as its old contractor left it, running
   EIGRP from when it swapped routes with the VPN box it used to reach Rafiki's file server (the box went back with the old internet
   line, and its route stayed); a five-port switch; the counter's PC. The cabler's run through the wall from the branch router's Gi0/1
   to the shop router's Gi0/2 is in, both ends shut */
const SHOPS = ["Mill Lane", "Station Road", "Market Street"], SHOP_V = [40, 64, 118], SHOP_AS = [200, 300, 450];
const SHOP_PW = [["Sh0pFix!24", "c0unter#7", "fixit", "W0rkb3nch!"], ["R3pair$hop", "b3nch#22", "techie", "Scr3wdr1ver!"], ["Kw1kM3nd!", "t1ll#45", "mender", "S0ld3r1ng!"]];
export function shopKit(net) {
  const p = net.plan, r = rng(net.seed ^ 0x5b0f), D = net.devices, b = p.vlans.svc.net.split(".")[1];
  const i = SHOPS.indexOf(r.pick(SHOPS)), s = SHOP_V[i], lan = "172.16." + s + ".", lk = "10." + b + ".255.", pw = SHOP_PW[i], name = SHOPS[i];
  const host = name.toUpperCase().replace(/[^A-Z]/g, "") + "-RTR";
  p.shop = { name: name + " Repairs", host: host, as: SHOP_AS[i], lan: { net: lan + "0", mask: "255.255.255.0", gw: lan + "1", vpn: lan + "254" }, link: { net: lk + "40", mask: "255.255.255.252", br: lk + "41", shop: lk + "42" },
    brPort: "Gi0/1", shopPort: "Gi0/2", lanPort: "Gi0/0", oldWan: "Gi0/1", isp: { ip: "192.0.2." + (8 + i * 8 + 2), gw: "192.0.2." + (8 + i * 8 + 1), mask: "255.255.255.248" },
    secret: pw[0], console: pw[1], user: pw[2], userPw: pw[3], brDesc: "SHOP-NEXT-DOOR", shopDesc: "RIT-BRANCH", run: 38 };
  const P = p.shop, srv = p.vlans.servers.net;
  const rt = newRouter({ mac: swMac(0x42, 0x0001) }), RS = session(rt);
  ["", "enable", "configure terminal", "hostname " + host, "enable secret " + P.secret, "line console 0", "password " + P.console, "login", "exit", "ip domain-name " + name.toLowerCase().replace(/[^a-z]/g, "") + ".local", "username " + P.user + " secret " + P.userPw, "crypto key generate rsa modulus 2048", "line vty 0 4", "login local", "transport input ssh", "exit",
    "interface " + P.lanPort, "description SHOP-LAN", "ip address " + P.lan.gw + " " + P.lan.mask, "ip nat inside", "no shutdown", "exit",
    "interface " + P.oldWan, "description OLD-PROVIDER (CANCELLED)", "ip address " + P.isp.ip + " " + P.isp.mask, "ip nat outside", "no shutdown", "exit",
    "ip dhcp excluded-address " + lan + "1 " + lan + "20", "ip dhcp pool SHOP", "network " + P.lan.net + " " + P.lan.mask, "default-router " + P.lan.gw, "dns-server " + p.dns.join(" "), "exit",
    "router eigrp " + P.as, "network 172.16.0.0", "passive-interface " + P.lanPort, "exit",
    "ip route 0.0.0.0 0.0.0.0 " + P.isp.gw, "ip route " + srv + " " + p.mask + " " + P.lan.vpn,
    "access-list 1 permit " + P.lan.net + " 0.0.0.255", "ip nat inside source list 1 interface " + P.oldWan + " overload", "end", "copy running-config startup-config", ""].forEach(function (l) { exec(RS, l); });
  const nic = function () { return [{ name: "Ethernet", type: "eth", port: "NIC", mac: mac(r), desc: "Gigabit Network Connection", cfg: { mode: "dhcp", dnsMode: "auto" }, lease: null, apipa: null }]; };
  D.srt = { id: "srt", kind: "brouter", label: "Shop router", sub: "BR-4200", on: true, fixed: ["scomms", "on the shelf in the shop's back room"], sw: rt, sfp: { "Gi0/8": null, "Gi0/9": null } };
  D.ssw = { id: "ssw", kind: "switch", label: "Shop switch", sub: "5-port", on: true, fixed: ["scomms", "on the shelf in the shop's back room"] };
  D.spc1 = { id: "spc1", kind: "pc", label: "Shop counter PC", sub: "DHCP", on: true, os: "windows", user: "counter", host: host.replace(/-RTR$/, "") + "-COUNTER", ifaces: nic() };
  net.roomNames.scomms = "Shop back room"; net.roomNames.sfloor = "Shop floor";
  ["srt", "ssw", "spc1"].forEach(function (id) { net.rooms[id] = CAMPUS_LAYOUT[id].room; });
  const cab = function (id, a, bb, len) { if (!net.cables.some(function (c) { return c.id === id; })) net.cables.push({ id: id, kind: "cat6", a: a, b: bb, cond: "good", length: len }); };
  cab("c-shop-lan", { dev: "srt", port: P.lanPort, seated: true }, { dev: "ssw", port: "1", seated: true }, 1);
  cab("c-spc1", { dev: "ssw", port: "2", seated: true }, { dev: "spc1", port: "NIC", seated: true }, 10);
  cab("c-shop-link", { dev: "brt", port: P.brPort, seated: true }, { dev: "srt", port: P.shopPort, seated: true }, P.run);   /* the cabler's run through the wall */
}
/* the second provider (Level 5, work order 5): provider A's line upgraded to a business service (a fixed /30 handoff, BGP), provider B's
   fibre brought in (its terminal on the data room's wall, for the edge router's free Gi0/4, a fixed /30, BGP), Rafiki's own public /29 (from
   provider A, carried by both) and its own private AS. Both providers' ASes are from the documentation range */
const PROV_A = ["Northline Business", "Cityband Business", "Ridgeway Business"], PROV_B = ["Lumen Fibre Co", "Harbourline Fibre", "Brightpath Fibre"];
export function bgpKit(net) {
  const p = net.plan, r = rng(net.seed ^ 0xb6b5), i = Math.floor(r() * 3), isp = net.isp;
  const A = { name: PROV_A[i], as: 64500, peer: "198.51.100.245", ours: "198.51.100.246", mask: "255.255.255.252", net: "198.51.100.244", port: "Gi0/0" };
  const B = { name: PROV_B[i], as: 64510, peer: "192.0.2.137", ours: "192.0.2.138", mask: "255.255.255.252", net: "192.0.2.136", port: "Gi0/4" };
  p.bgp = { as: 65010, A: A, B: B, block: { net: "198.51.100.248", mask: "255.255.255.248", first: "198.51.100.249", last: "198.51.100.254" }, pool: "RIT-PUBLIC", weight: 200, aDesc: "ISP-A-" + A.name.split(" ")[0].toUpperCase(), bDesc: "ISP-B-" + B.name.split(" ")[0].toUpperCase() };
  isp.name = A.name; isp.fixed = { ip: A.ours, mask: A.mask, gw: A.peer }; isp.bgp = { as: A.as, peer: A.peer, rid: "203.0.113.1", cust: A.ours, custAs: 65010 };
  net.isp2 = { name: B.name, up: true, outage: false, core: "192.0.2.1", peer: B.peer, cust: B.ours, mask: B.mask, bgp: { as: B.as, peer: B.peer, rid: "192.0.2.1", cust: B.ours, custAs: 65010 } };
  net.devices.ont2 = { id: "ont2", kind: "ont", label: "Fibre ONT", sub: B.name, on: true, fixed: ["data", "on the data room's wall, where provider B's fibre comes in"] };
  net.rooms.ont2 = "data";
}
/* the branch's own internet line, and the VPN's records (Level 5, work order 7): the leased line is the branch's only way to HQ, and last
   month roadworks cut its duct for a day. The owner wants a backup with no second cable across town: a business fibre line from a local
   provider at the branch (its terminal on the office's front wall, a fixed /30 handed over on the branch router's Gi0/2), and a
   site-to-site IPsec tunnel from the branch router to the edge router over the internet, which OSPF uses only while the leased line is
   down. The records: the tunnel's own /30 (10.b.255.48), the ISAKMP policy (AES 256, SHA-256, a pre-shared key, group 14), the key, the
   transform set's and the profile's names, the descriptions */
const PROV_C = ["Riverside Fibre", "Northgate Fibre", "Kestrel Broadband"], VPN_KEYS = ["Tunn3l!Br4nch#26", "B4ckup.L1nk!77", "S1te2S1te#Key9"];
export function vpnKit(net) {
  const p = net.plan, r = rng(net.seed ^ 0x7c3d), i = Math.floor(r() * 3), lk = p.branch.link.net.split(".").slice(0, 3).join(".") + ".";
  const C = { name: PROV_C[i], peer: "192.0.2.41", ours: "192.0.2.42", mask: "255.255.255.252", net: "192.0.2.40", port: "Gi0/2" };
  net.isp3 = { name: C.name, up: true, outage: false, core: "192.0.2.33", peer: C.peer, cust: C.ours, mask: C.mask };
  p.vpn = { C: C, key: VPN_KEYS[Math.floor(r() * 3)], policy: 10, encr: "aes 256", hash: "sha256", group: 14, life: 86400, ts: "RIT-TS", prof: "RIT-VPN", tunIf: "Tunnel0",
    tun: { net: lk + "48", mask: "255.255.255.252", hq: lk + "49", br: lk + "50" }, hqSrc: "Gi0/0", hqPub: p.bgp.A.ours,
    desc: { hq: p.branch.name.toUpperCase() + "-VPN", br: "HQ-VPN", wan: "ISP-C-" + C.name.split(" ")[0].toUpperCase() } };
  net.devices.bont = { id: "bont", kind: "ont", isp: "isp3", label: "Fibre ONT", sub: C.name, on: true, fixed: ["boffice", "on the branch office's front wall, where the local provider's fibre comes in"] };
  net.rooms.bont = "boffice";
}
/* remote access for the field technicians (Level 5, work order 8): the technicians work from customers' sites and need the file server and the
   ticket system from wherever they are; neither goes on the internet. A remote-access VPN on the firewall, reached at the block's last-but-one
   address (the edge router publishes HTTPS there to the firewall's outside; the desks' pool shortened to stop below it). The records: the
   VPN's own pool (10.b.251.10 to .250, a /24 no campus network uses on any of the three VLAN sets: 250 is the printers' VLAN on one), the split tunnel's list, the group policy's and tunnel group's names,
   the alias on the client's list, each technician's own login. The field laptop is the first technician's, at a customer's site on its guest
   Wi-Fi: its own address there, the internet straight out through the customer's line */
const TECHS = [["amara.okafor", "F1eld#Amara7"], ["jonas.berg", "R0ad!Jonas22"], ["priya.nair", "Van#Pr1ya09"]], TECHS2 = [["leo.mensah", "Kerb!Le0x31"], ["sofia.ruiz", "Site#S0fia44"], ["tomas.kral", "Call!T0mas18"]];
const CUSTOMERS = ["Harbourside Dental", "Millbrook Vets", "Larch Street Bakery"];
export function raKit(net) {
  const p = net.plan, r = rng(net.seed ^ 0x4a11), b = p.vlans.svc.net.split(".")[1], K = p.bgp.block, q = K.last.split("."), at = function (d) { return q.slice(0, 3).concat([+q[3] - d]).join("."); };
  const i = Math.floor(r() * 3), t1 = TECHS[i], t2 = TECHS2[Math.floor(r() * 3)], cust = CUSTOMERS[Math.floor(r() * 3)];
  p.ra = { pool: "RIT-VPN", start: "10." + b + ".251.10", end: "10." + b + ".251.250", mask: "255.255.255.0", net: "10." + b + ".251.0", split: "RIT-SPLIT", gp: "RIT-FIELD", tg: "RIT-FIELD", alias: "FIELD",
    pub: at(1), poolEnd: at(2), techs: [{ user: t1[0], pw: t1[1] }, { user: t2[0], pw: t2[1] }], customer: cust };
  net.devices.rlap = { id: "rlap", kind: "pc", label: "Field laptop", sub: "away", on: true, os: "windows", user: t1[0].split(".")[0], host: "RIT-FIELD-01",
    remote: { ip: "192.168.20.57", mask: "255.255.255.0", gw: "192.168.20.1", dns: ["192.168.20.1"], server: "192.168.20.1", ssid: cust.split(" ")[0] + "-Guest", pub: "203.0.113.77", where: cust },
    vpn: { up: false }, ifaces: [{ name: "Wi-Fi", type: "wifi", port: "WLAN", mac: mac(r), desc: "Dual Band Wireless-AC Adapter", cfg: { mode: "dhcp", dnsMode: "auto" }, lease: { hours: 24 }, apipa: null }] };
  net.rooms.rlap = "away"; net.roomNames.away = "At a customer's site";
}
/* the firewall (Level 5, work order 6): Rafiki's insurer wants one between the internet and the campus, and the new public website on a
   network of its own that the internet can reach and the campus is kept apart from (a screened subnet). The firewall is in its box in the
   data room; the web server came built by the agency that made the site (Ubuntu, nginx, its address and gateway set from the records),
   racked beside it, not yet cabled. The records: the firewall takes the edge router's old address on core switch 1's link, so the core
   needs no change; a new /30 between the edge router and the firewall; the screened subnet 10.b.252.0/28; the website published at the
   block's last address, the desks' pool stopping one short of it */
export function fwKit(net) {
  const p = net.plan, D = net.devices, r = rng(net.seed ^ 0xf1a6), b = p.vlans.svc.net.split(".")[1], lk = "10." + b + ".255.", dz = "10." + b + ".252.", L = coreLinks(p)[0], K = p.bgp.block;
  const last = K.last.split("."), M30 = "255.255.255.252";
  p.fw = { host: "RIT-FW", acl: "OUTSIDE-IN",
    out: { port: "Gi0/0", ip: lk + "46", net: lk + "44", mask: M30, edgeIp: lk + "45", edgePort: L.ap, desc: "EDGE-ROUTER", edgeDesc: "FIREWALL", name: "outside", sec: 0 },
    ins: { port: "Gi0/1", ip: L.ia, net: L.net, mask: L.mask, coreIp: L.ib, corePort: L.bp, desc: "CORE1", name: "inside", sec: 100 },
    dmz: { port: "Gi0/2", ip: dz + "1", net: dz + "0", mask: "255.255.255.240", desc: "DMZ-WEB", name: "dmz", sec: 50 },
    web: { host: "rit-web", ip: dz + "10", pub: K.last, site: "www.rafiki-it.example" },
    poolEnd: last.slice(0, 3).concat([+last[3] - 1]).join("."), oldCore2: "Gi0/3", campus: "10." + b + ".0.0" };
  const W = p.fw;
  D.fw = { id: "fw", kind: "brouter", fw: true, label: "Firewall", sub: "FW-2110", on: true, boxed: true, fixed: ["data", "in the data room's rack, above the edge router"], sw: newFirewall({ mac: swMac(0x50, 0x0001) }) };
  const f = function (n, cfg) { return { name: n, type: "eth", port: n, mac: mac(r), desc: "Gigabit Ethernet port " + n.slice(-1), cfg: cfg, lease: null, apipa: null, mtu: 1500 }; };
  D.web = { id: "web", kind: "server", label: "Web server", sub: W.web.ip, on: true, os: "linux", host: W.web.host, fixed: ["data", "in the data room's rack, beside the firewall"], listens: [22, 80, 443], site: W.web.site,
    ifaces: [f("eno1", { mode: "static", ip: W.web.ip, mask: W.dmz.mask, gw: W.dmz.ip, dns: p.dns.slice() }), f("eno2", { mode: "none" })],
    lx: { users: { [p.srv.user]: p.srv.pw }, netplan: { eno1: { addr: W.web.ip + "/28", gw: W.dmz.ip, dns: p.dns.slice() } } } };
  net.rooms.fw = "data"; net.rooms.web = "data";
}
export function monKit(net) {
  const p = net.plan, r = rng(net.seed ^ 0x5a4d), x = net.devices.fsrv, used = net.cables.filter(function (c) { return c.a.dev === "acc1" || c.b.dev === "acc1"; }).map(function (c) { return c.a.dev === "acc1" ? c.a.port : c.b.port; });
  let spare = 7; while (used.indexOf(String(spare)) >= 0) spare++;
  const sd = Object.keys(p.desks.acc1).find(function (k) { return p.desks.acc1[k][0] === "sd1"; });
  p.mon = { user: r.pick(MON_USERS), group: r.pick(MON_GROUPS), authPw: r.pick(MON_AUTH), privPw: r.pick(MON_PRIV), rw: r.pick(MON_RW), file: "/tmp/servicedesk.pcap", session: 1, sw: "acc1", src: sd, dst: String(spare), nic: "eno3" };
  if (!x.ifaces.some(function (f) { return f.name === "eno3"; })) x.ifaces.push({ name: "eno3", type: "eth", port: "eno3", mac: mac(r), desc: "Gigabit Ethernet port 3", cfg: { mode: "none" }, lease: null, apipa: null, mtu: 1500, admin: "down" });
  x.lx.mon = true;
  const F = x.lx.files || (x.lx.files = {}), M = p.mon, conf = SV.TRAPD_HEAD + "\n# The monitoring user: notifications from the network's gear (set up when the server went in)\ncreateUser " + M.user + " SHA \"" + M.authPw + "\" AES \"" + M.privPw + "\"\nauthUser log " + M.user + " priv\n";
  F[SV.TRAPD_CONF] = { text: conf, at: "Nov 20 16:24" };
  const since = { day: "Nov 20", hms: "16:31:02", s: -113338 };
  x.lx.svc = x.lx.svc || {};
  x.lx.svc.snmptrapd = { state: "active", enabled: true, since: since, pid: 1342, run: Object.assign({ text: conf }, SV.parseTrapd(conf)),
    journal: ["Nov 20 16:31:02 " + x.host + " systemd[1]: Starting snmptrapd.service - Simple Network Management Protocol (SNMP) Trap Daemon....", "Nov 20 16:31:02 " + x.host + " snmptrapd[1342]: NET-SNMP version 5.9.4.pre2", "Nov 20 16:31:02 " + x.host + " systemd[1]: Started snmptrapd.service - Simple Network Management Protocol (SNMP) Trap Daemon.."] };
}
export function svcKit(net) {
  const x = net.devices.fsrv, F = x.lx.files || (x.lx.files = {}), since = { day: "Nov 20", hms: "16:31:02", s: -113338 };
  F[SV.CHRONY_CONF] = { text: SV.CHRONY_DEFAULT, at: "Nov 20 16:20" }; F[SV.RSYSLOG_CONF] = { text: SV.RSYSLOG_DEFAULT, at: "Nov 20 16:20" };
  const j = function (who, L) { return L.map(function (l) { return "Nov 20 16:31:02 " + x.host + " " + who + ": " + l; }); };
  x.lx.svc = {
    chrony: { state: "active", enabled: true, since: since, pid: 811, run: Object.assign({ text: SV.CHRONY_DEFAULT }, SV.parseChrony(SV.CHRONY_DEFAULT)),
      journal: j("systemd[1]", ["Starting chrony.service - chrony, an NTP client/server..."]).concat(j("chronyd[811]", ["chronyd version 4.5 starting (+CMDMON +NTP +REFCLOCK +RTC +PRIVDROP +SCFILTER +SIGND +ASYNCDNS +NTS +SECHASH +IPV6 -DEBUG)", "Loaded seccomp filter (level 1)"]), j("systemd[1]", ["Started chrony.service - chrony, an NTP client/server."]), j("chronyd[811]", ["Selected source 185.125.190.57 (ntp.ubuntu.com)", "System clock TAI offset set to 37 seconds"])) },
    rsyslog: { state: "active", enabled: true, since: since, pid: 798, run: Object.assign({ text: SV.RSYSLOG_DEFAULT }, SV.parseRsyslog(SV.RSYSLOG_DEFAULT)),
      journal: j("systemd[1]", ["Starting rsyslog.service - System Logging Service..."]).concat(j("rsyslogd", ["imuxsock: Acquired UNIX socket '/run/systemd/journal/syslog' (fd 3) from systemd.  [v8.2312.0]", "[origin software=\"rsyslogd\" swVersion=\"8.2312.0\" x-pid=\"798\" x-info=\"https://www.rsyslog.com\"] start"]), j("systemd[1]", ["Started rsyslog.service - System Logging Service."])) }
  };
  x.lx.syslog = ["Nov 22 09:17:01 " + x.host + " CRON[2211]: (root) CMD (cd / && run-parts --report /etc/cron.hourly)", "Nov 22 10:17:01 " + x.host + " CRON[2344]: (root) CMD (cd / && run-parts --report /etc/cron.hourly)",
    "Nov 22 10:30:12 " + x.host + " systemd[1]: Starting apt-daily.service - Daily apt download activities...", "Nov 22 10:30:19 " + x.host + " systemd[1]: apt-daily.service: Deactivated successfully.", "Nov 22 10:30:19 " + x.host + " systemd[1]: Finished apt-daily.service - Daily apt download activities."];
}
/* the ticket system moves to a public cloud (Level 5, work order 9): Rafiki's account with a provider (our own names, one by campus), the
   agency's two images shared with it, the provider's VPN settings for a router of the edge's kind, and its command-line tool already signed
   in on the file server for the network team. The records: the VPC's block (a 172.x /16 nothing of Rafiki's uses), its two subnets, every
   resource's name, the database's port, the campus's /16 for the VPN's route. Rafiki's end of the VPN is the edge router at its provider-A
   address, as the branch's tunnel is; the provider's end and the inside addresses come from the provider */
const CLOUD_PROV = ["Harbour Cloud", "Meridian Cloud", "Lantern Cloud"], CLOUD_KEYS = [["Hc7#vpnTun3l!q", "Hc7#vpnTun3l!r"], ["Mer1d!an#Ke9z", "Mer1d!an#Ke9y"], ["L4ntern.Tun#5w", "L4ntern.Tun#5v"]];
export function cloudKit(net) {
  const p = net.plan, r = rng(net.seed ^ 0xc10d), i = Math.floor(r() * 3), b = p.vlans.svc.net.split(".")[1], x2 = [20, 24, 28][Math.floor(r() * 3)], pre = "172." + x2 + ".";
  const prov = CLOUD_PROV[i], dom = prov.split(" ")[0].toLowerCase() + ".example";
  p.cloud = { provider: prov, region: "north-1", api: "api.north-1." + dom, vpc: "rit-vpc", cidr: pre + "0.0/16", net: pre + "0.0", mask: "255.255.0.0",
    pub: { name: "rit-public", cidr: pre + "1.0/24" }, priv: { name: "rit-private", cidr: pre + "2.0/24" }, igw: "rit-igw", vgw: "rit-vgw", cgw: "rafiki-hq", cgwIp: p.bgp.A.ours,
    vpn: "rit-hq-vpn", rtPub: "rit-public-rt", rtPriv: "rit-private-rt", sgWeb: "rit-web-sg", sgDb: "rit-db-sg", web: "rit-tickets-web", db: "rit-tickets-db",
    imgWeb: "rit-tickets-web-2611", imgDb: "rit-tickets-db-2611", dbPort: 5432, campus: "10." + b + ".0.0/16", site: "tickets.rafiki-it.example",
    endpoint: "203.0.113.165", inside: { net: "169.254.21.0", mask: "255.255.255.252", provider: "169.254.21.1", ours: "169.254.21.2" },
    keys: CLOUD_KEYS[i].slice(), policy: 20, ts: "CLOUD-TS", prof: "CLOUD-VPN", tunIf: "Tunnel1", tunSrc: "Gi0/0", desc: prov.split(" ")[0].toUpperCase() + "-VPN" };
  const P = p.cloud;
  net.cloud = newAccount({ provider: prov, region: P.region, account: "rafiki-it", api: { host: P.api, ip: "203.0.113.10" }, endpoint: P.endpoint, inside: P.inside,
    ike: { encr: "aes 256", hash: "sha384", auth: "pre-share", group: 20, life: 28800 }, ts: { esp: "esp-gcm 256", auth: null, mode: "tunnel" }, keys: CLOUD_KEYS[i],
    images: [{ name: P.imgWeb, owner: "the agency", desc: "Ticket system web front (nginx, HTTPS)", listens: [22, 443], site: P.site, user: "ubuntu" },
      { name: P.imgDb, owner: "the agency", desc: "Ticket system database (PostgreSQL)", listens: [22, P.dbPort], user: "ubuntu" }],
    pubPool: ["203.0.113.141", "203.0.113.142", "203.0.113.143", "203.0.113.144"], seed: net.seed });
  net.devices.cloud = { id: "cloud", kind: "cloud", label: "Cloud", sub: prov, on: true, cloud: true };
  net.rooms.cloud = "cloud"; net.roomNames.cloud = prov + ", region " + P.region;
  net.devices.fsrv.lx.cloud = true;   /* the provider's command-line tool, signed in for the network team */
}

/* the data hall (Level 5, work order 10): Rafiki's starts hosting customers' servers. The basement under HQ is fitted out as a small data hall;
   most of its traffic will run server to server (east-west), so it's built as a spine and leaf: two spine switches, three leaf (top-of-rack)
   switches, every leaf joined to both spines and nothing across a tier, every link routed (no spanning tree to block a path, every path in use,
   OSPF sharing the load over equal-cost paths). Leaf 1 is the border leaf: a routed link of its own up the riser to core switch 1's spare port
   22, the next /30 of the core's block (after the branch's tunnel). The five switches are in their boxes (MSW-3900X, the campus's layer 3
   model); the three VM hosts (Ubuntu rack servers) were racked by the installer, one at the foot of each leaf's rack, set up from the records:
   each on its leaf's server network, its leaf the gateway. The records: each fabric link's /30 from 10.b.253.0/24 (the spine the first usable
   address, the leaf the second), each leaf's server network (10.b.201 to 203, a /24 each, its leaf on the first address), the names, the
   ports. Their own random stream, so every other part of the campus is drawn as before */
export const DC_SPINES = ["spine1", "spine2"], DC_LEAVES = ["leaf1", "leaf2", "leaf3"], DC_HOSTS = ["hv1", "hv2", "hv3"];
export function dcKit(net) {
  const p = net.plan, D = net.devices, r = rng(net.seed ^ 0xdc10), b = p.vlans.svc.net.split(".")[1], f = "10." + b + ".253.", lk = "10." + b + ".255.", M30 = "255.255.255.252";
  const links = [];
  DC_SPINES.forEach(function (s, i) { DC_LEAVES.forEach(function (l, j) { const n = 4 * (3 * i + j);
    links.push({ id: "c-dc-s" + (i + 1) + "l" + (j + 1), a: s, ap: String(j + 1), b: l, bp: String(23 + i), net: f + n, ia: f + (n + 1), ib: f + (n + 2), mask: M30, da: "LEAF" + (j + 1), db: "SPINE" + (i + 1) }); }); });
  const border = { id: "c-dc-border", a: "core1", ap: "22", b: "leaf1", bp: "22", net: lk + "52", ia: lk + "53", ib: lk + "54", mask: M30, da: "DC-LEAF1", db: "CORE1" };
  const srv = DC_LEAVES.map(function (l, j) { const pre = "10." + b + "." + (201 + j) + "."; return { leaf: l, port: "1", host: DC_HOSTS[j], name: "rit-hv" + (j + 1), net: pre + "0", mask: "255.255.255.0", gw: pre + "1", ip: pre + "10", desc: "HV" + (j + 1) }; });
  p.dc = { sw: { spine1: { host: "RIT-SPINE1" }, spine2: { host: "RIT-SPINE2" }, leaf1: { host: "RIT-LEAF1" }, leaf2: { host: "RIT-LEAF2" }, leaf3: { host: "RIT-LEAF3" } },
    fabric: { block: f + "0", mask: "255.255.255.0" }, links: links, border: border, srv: srv, up: ["23", "24"], area: 0 };
  const sw = function (id, label, lo, where) { D[id] = { id: id, kind: "mswitch", label: label, sub: "MSW-3900X", on: true, boxed: true, fixed: ["hall", where], mac: swMac(0x70, lo), sw: newSwitch({ l3: true, mac: swMac(0x70, lo) }) }; };
  sw("spine1", "Spine switch 1", 0x0001, "in the data hall's middle rack"); sw("spine2", "Spine switch 2", 0x0002, "in the data hall's middle rack");
  DC_LEAVES.forEach(function (l, j) { sw(l, "Leaf switch " + (j + 1), 0x0011 + j, "at the top of rack " + (j + 1) + " in the data hall"); });
  srv.forEach(function (S, j) {
    const nic = function (n, cfg) { return { name: n, type: "eth", port: n, mac: mac(r), desc: "Gigabit Ethernet port " + n.slice(-1), cfg: cfg, lease: null, apipa: null, mtu: 1500 }; };
    D[S.host] = { id: S.host, kind: "server", label: "VM host " + (j + 1), sub: S.ip, on: true, os: "linux", host: S.name, fixed: ["hall", "at the foot of rack " + (j + 1) + " in the data hall"],
      ifaces: [nic("eno1", { mode: "static", ip: S.ip, mask: S.mask, gw: S.gw, dns: p.dns.slice() }), nic("eno2", { mode: "none" })],
      lx: { users: { [p.srv.user]: p.srv.pw }, netplan: { eno1: { addr: S.ip + "/24", gw: S.gw, dns: p.dns.slice() } } } };
  });
  DC_SPINES.concat(DC_LEAVES, DC_HOSTS).forEach(function (id) { net.rooms[id] = "hall"; });
  net.roomNames.hall = "Data hall (basement)";
}
