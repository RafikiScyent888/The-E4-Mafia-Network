/* The cloud (Level 5, work order 9): Rafiki's account with a public cloud provider (our own unbranded names), driven from its command-line
   tool, cloudctl, on the file server. A VPC with subnets, an internet gateway, route tables, security groups, servers launched from images,
   and a site-to-site VPN: a VPN gateway, a customer gateway (Rafiki's edge router) and the connection between them, whose provider end is the
   far end of a tunnel on the edge router. Pure: no simulation, no page. The simulation asks it whether traffic arriving from the internet or
   out of the tunnel reaches a server (cloudIn), and what the provider's end of the tunnel is set to (vpnSide) */
import { ip2n, n2ip, isIp, isPrivate, isPublic, hash, pad } from "./util.js";

/* a block "a.b.c.d/n": its network, mask and size; null if not one */
export function cidr(s) {
  const m = /^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/.exec(String(s || "").trim()); if (!m || !isIp(m[1]) || +m[2] > 32) return null;
  const n = +m[2], mask = n === 0 ? 0 : (4294967295 << (32 - n)) >>> 0, a = ip2n(m[1]), net = (a & mask) >>> 0;
  return { text: n2ip(net) + "/" + n, ip: m[1], net: n2ip(net), mask: n2ip(mask), bits: n, start: net, end: (net | (~mask >>> 0)) >>> 0, exact: net === a };
}
const inBlock = function (ip, b) { const n = ip2n(ip); return n !== null && !!b && n >= b.start && n <= b.end; };
const overlaps = function (a, b) { return a.start <= b.end && b.start <= a.end; };
const within = function (a, b) { return a.start >= b.start && a.end <= b.end; };
const vals = function (o) { return Object.keys(o || {}).map(function (k) { return o[k]; }); };

/* the account as the provider has it before anyone touches it: no VPC of Rafiki's, the agency's two images shared with the account */
export function newAccount(o) {
  return { provider: o.provider, region: o.region, account: o.account, api: o.api, endpoint: o.endpoint, inside: o.inside, ike: o.ike, ts: o.ts, keys: o.keys,
    images: o.images, pubPool: o.pubPool, seed: o.seed || 1, seq: 0, vpcs: {}, subnets: {}, igws: {}, rtbs: {}, sgs: {}, insts: {}, vgws: {}, cgws: {}, vpns: {} };
}
const idOf = function (C, kind, name) { C.seq++; return kind + "-0" + (hash(kind + ":" + name + ":" + C.seq + ":" + C.seed) >>> 0).toString(16).padStart(8, "0").slice(0, 8); };
const find = function (coll, key) { if (!key) return null; return coll[key] || vals(coll).find(function (x) { return x.id === key; }) || null; };

/* the route table a subnet uses: the one associated with it, or its VPC's main table */
export function rtbFor(C, subnet) {
  const S = find(C.subnets, subnet); if (!S) return null;
  return vals(C.rtbs).find(function (t) { return (t.assoc || []).indexOf(S.name) >= 0; }) || vals(C.rtbs).find(function (t) { return t.main && t.vpc === S.vpc; }) || null;
}
/* longest match in a route table; a route to a gateway that's gone or detached is a blackhole */
export function rtLookup(C, T, ip) {
  if (!T) return null; let best = null;
  T.routes.forEach(function (r) { const b = cidr(r.dest); if (b && inBlock(ip, b) && (!best || b.bits > best.b.bits)) best = { r: r, b: b }; });
  if (!best) return null; return Object.assign({}, best.r, { state: routeState(C, T, best.r) });
}
function routeState(C, T, r) {
  if (r.target === "local") return "active";
  const g = C.igws[r.target] || C.vgws[r.target]; return g && g.vpc === T.vpc ? "active" : "blackhole";
}
/* does a security group let this in? Each rule: a protocol (tcp, udp, icmp, all), a port or range (tcp and udp), a source (a block, or
   another group: traffic from a server in that group). Groups are stateful: what a server sends out, and the replies, always pass */
export function sgAllows(C, inst, pk) {
  return (inst.sgs || []).some(function (g) {
    const G = C.sgs[g]; if (!G) return false;
    return G.rules.some(function (r) {
      if (r.proto !== "all" && r.proto !== (pk.proto === "icmp" ? "icmp" : pk.proto)) return false;
      if ((r.proto === "tcp" || r.proto === "udp") && !(pk.port >= r.from && pk.port <= r.to)) return false;
      if (r.sg) { const src = vals(C.insts).find(function (i) { return i.ip === pk.src && i.state === "running"; }); return !!src && src.sgs.indexOf(r.sg) >= 0; }
      const b = cidr(r.source); return !!b && inBlock(pk.src, b);
    });
  });
}
/* the server that has an address: its private one (through the VPN) or its public one (through the internet gateway) */
export function instAt(C, ip, pub) { return vals(C.insts).find(function (i) { return i.state === "running" && (pub ? i.pub === ip : i.ip === ip); }) || null; }
export function ownsPublic(C, ip) { return !!C && vals(C.insts).some(function (i) { return i.pub === ip; }); }
/* traffic arriving at the cloud: through the internet gateway (to a public address) or out of a VPN tunnel (to a private one). It reaches the
   server only if the way in exists (the gateway attached to the server's VPC), the server's group lets it in, and the server's route table
   has a way back to the sender through that same gateway. why: what stopped it, for the checks; never shown to the student as such */
export function cloudIn(C, pk, via, vpn) {
  if (!C) return { ok: false, why: "nocloud" };
  const I = instAt(C, pk.dst, via === "igw"); if (!I) return { ok: false, why: "nohost" };
  const S = C.subnets[I.subnet], T = rtbFor(C, I.subnet);
  if (via === "igw") {
    const G = vals(C.igws).find(function (g) { return g.vpc === S.vpc; }); if (!G) return { ok: false, why: "no-igw", inst: I.name };
    const back = rtLookup(C, T, pk.src); if (!back || back.target !== G.name || back.state !== "active") return { ok: false, why: "no-route-back", inst: I.name };
  } else {
    const V = vpn && C.vpns[vpn], G = V && C.vgws[V.vgw]; if (!G || G.vpc !== S.vpc) return { ok: false, why: "no-vgw", inst: I.name };
    if (!(V.routes || []).some(function (r) { const b = cidr(r); return b && inBlock(pk.src, b); })) return { ok: false, why: "vpn-route", inst: I.name };
    const back = rtLookup(C, T, pk.src); if (!back || back.target !== G.name || back.state !== "active") return { ok: false, why: "no-route-back", inst: I.name };
  }
  if (!sgAllows(C, I, pk)) return { ok: false, why: "sg", inst: I.name };
  return { ok: true, inst: I.name, dev: { kind: "server", os: "linux", listens: I.listens.slice(), site: I.site || null, label: I.name, cloud: true, user: I.user } };
}
/* the provider's end of each VPN connection, as the edge router's tunnel sees it: its outside address, the customer gateway's address it
   expects, and its IKE and IPsec settings in the router's own terms (for vpn.js's matching) */
export function vpnSides(C) {
  if (!C) return [];
  return vals(C.vpns).map(function (V) {
    const G = C.cgws[V.cgw]; if (!G) return null;
    return { vpn: V.name, src: C.endpoint, dst: G.ip, mode: "ipsec", prot: "cloud", inside: C.inside,
      sw: { isakmp: { policies: { 1: Object.assign({ n: 1 }, C.ike) }, keys: { [G.ip]: V.psk } }, transformSets: { cloud: Object.assign({}, C.ts) }, ipsecProfiles: { cloud: { ts: "cloud" } } } };
  }).filter(Boolean);
}

/* ------------------------------------------------------------ cloudctl */
const HELP = ["Usage: cloudctl <resource> <action> [name] [--option value ...]", "",
  "Resources and actions:",
  "  vpc       create <name> --cidr <block> | list | show <name> | delete <name>",
  "  subnet    create <name> --vpc <vpc> --cidr <block> | list | delete <name>",
  "  igw       create <name> | attach <igw> --vpc <vpc> | detach <igw> | list | delete <name>",
  "  rtb       create <name> --vpc <vpc> | list | show <name> | delete <name>",
  "            route add <rtb> --dest <block> --target <gateway> | route del <rtb> --dest <block>",
  "            associate <rtb> --subnet <subnet> | disassociate <rtb> --subnet <subnet>",
  "  sg        create <name> --vpc <vpc> | list | show <name> | delete <name>",
  "            rule add <sg> --proto tcp|udp|icmp|all [--port <n>|<n-m>] --source <block>|<group> | rule del <sg> <number>",
  "  image     list",
  "  instance  launch <name> --image <image> --subnet <subnet> --sg <group>[,<group>] [--public-ip] | list | show <name> | terminate <name>",
  "  vgw       create <name> | attach <vgw> --vpc <vpc> | detach <vgw> | list | delete <name>",
  "  cgw       create <name> --ip <address> | list | delete <name>",
  "  vpn       create <name> --vgw <vgw> --cgw <cgw> --route <block>[,<block>] | list | show <name> | config <name> | delete <name>",
  "", "A name or an ID works wherever a resource is named."];
const err = function (code, msg) { return { out: ["An error occurred (" + code + "): " + msg], err: code }; };
const ok = function (lines, changed) { return { out: lines, changed: !!changed }; };
function opts(args) {
  const o = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (/^--[a-z-]+$/.test(a)) { const k = a.slice(2); if (k === "public-ip") { o[k] = true; continue; } const v = args[i + 1]; if (v === undefined || /^--/.test(v)) { o[k] = null; continue; } o[k] = v; i++; }
    else o._.push(a);
  }
  return o;
}
const table = function (head, rows) {
  const w = head.map(function (h, i) { return Math.max(h.length, ...rows.map(function (r) { return String(r[i] == null ? "-" : r[i]).length; })); });
  const line = function (r) { return r.map(function (c, i) { return i === r.length - 1 ? String(c == null ? "-" : c) : pad(c == null ? "-" : c, w[i] + 2); }).join("").replace(/\s+$/, ""); };
  return [line(head)].concat(rows.length ? rows.map(line) : ["(none)"]);
};
const need = function (o, k, what) { return o[k] ? null : err("MissingParameter", "the option --" + k + " is required" + (what ? " (" + what + ")" : "") + "."); };
const nameOk = function (n) { return /^[a-z0-9][a-z0-9-]{0,62}$/i.test(n || ""); };

export function cloudctl(C, args, ctx) {
  ctx = ctx || {};
  if (!args.length || args[0] === "help" || args[0] === "--help" || args[0] === "-h") return ok(HELP);
  if (!C) return { out: ["cloudctl: command not found"], err: "missing" };
  if (ctx.api === false) return { out: ["", "Could not connect to the endpoint URL: \"https://" + C.api.host + "/\""], err: "Connect" };
  const res = args[0], act = args[1], o = opts(args.slice(2)), nm = o._[0];
  const R = RES[res]; if (!R) return { out: ["cloudctl: error: argument resource: invalid choice: '" + res + "' (choose from vpc, subnet, igw, rtb, sg, image, instance, vgw, cgw, vpn)"], err: "usage" };
  let fn = R[act];
  if ((res === "rtb" && act === "route") || (res === "sg" && act === "rule")) { fn = R[act + " " + (o._[0] || "")]; o._.shift(); }
  if (!fn) return { out: ["cloudctl: error: argument action: invalid choice: '" + (act || "") + "' (choose from " + Object.keys(R).join(", ") + ")"], err: "usage" };
  return fn(C, o, ctx, o._[0]);
}

const RES = {
  vpc: {
    create: function (C, o, ctx, n) {
      if (!nameOk(n)) return err("InvalidParameter", "give the VPC a name: letters, digits and hyphens."); if (find(C.vpcs, n)) return err("AlreadyExists", "a VPC named " + n + " already exists.");
      const e = need(o, "cidr", "the VPC's address block"); if (e) return e;
      const b = cidr(o.cidr); if (!b) return err("InvalidParameter", "'" + o.cidr + "' isn't a block: write it as an address and a prefix length, a.b.c.d/n.");
      if (!b.exact) return err("InvalidParameter", "a block must start at its own network address: " + o.cidr + " has host bits set.");
      if (b.bits < 16 || b.bits > 28) return err("InvalidParameter", "a VPC's block must be between /16 and /28.");
      if (!isPrivate(b.net)) return err("InvalidParameter", "a VPC's block must be private (RFC 1918): " + b.text + " isn't.");
      if (Object.keys(C.vpcs).length >= 5) return err("VpcLimitExceeded", "the account's limit of 5 VPCs in " + C.region + " is reached.");
      const id = idOf(C, "vpc", n); C.vpcs[n] = { name: n, id: id, cidr: b.text, state: "available" };
      const mt = n + "-main"; C.rtbs[mt] = { name: mt, id: idOf(C, "rtb", mt), vpc: n, main: true, assoc: [], routes: [{ dest: b.text, target: "local" }] };
      C.sgs[n + "-default"] = { name: n + "-default", id: idOf(C, "sg", n + "-default"), vpc: n, rules: [{ proto: "all", from: 0, to: 65535, sg: n + "-default", source: n + "-default" }] };
      return ok(["Created VPC " + n + " (" + id + ")", "  block            " + b.text, "  main route table " + mt + " (local route only)", "  default group    " + n + "-default"], true);
    },
    list: function (C) { return ok(table(["NAME", "ID", "CIDR", "STATE"], vals(C.vpcs).map(function (v) { return [v.name, v.id, v.cidr, v.state]; }))); },
    show: function (C, o, ctx, n) {
      const V = find(C.vpcs, n); if (!V) return err("NotFound", "no VPC named '" + (n || "") + "'.");
      const sn = vals(C.subnets).filter(function (s) { return s.vpc === V.name; }), ig = vals(C.igws).find(function (g) { return g.vpc === V.name; }), vg = vals(C.vgws).find(function (g) { return g.vpc === V.name; });
      return ok(["VPC " + V.name + " (" + V.id + ") · " + V.cidr + " · " + V.state, "  subnets           " + (sn.map(function (s) { return s.name + " " + s.cidr; }).join(", ") || "(none)"),
        "  internet gateway  " + (ig ? ig.name : "(none attached)"), "  VPN gateway       " + (vg ? vg.name : "(none attached)"),
        "  route tables      " + vals(C.rtbs).filter(function (t) { return t.vpc === V.name; }).map(function (t) { return t.name + (t.main ? " (main)" : ""); }).join(", "),
        "  security groups   " + vals(C.sgs).filter(function (g) { return g.vpc === V.name; }).map(function (g) { return g.name; }).join(", ")]);
    },
    delete: function (C, o, ctx, n) {
      const V = find(C.vpcs, n); if (!V) return err("NotFound", "no VPC named '" + (n || "") + "'.");
      const dep = vals(C.subnets).some(function (s) { return s.vpc === V.name; }) || vals(C.igws).some(function (g) { return g.vpc === V.name; }) || vals(C.vgws).some(function (g) { return g.vpc === V.name; });
      if (dep) return err("DependencyViolation", "the VPC still has subnets or gateways attached: delete or detach them first.");
      Object.keys(C.rtbs).forEach(function (k) { if (C.rtbs[k].vpc === V.name) delete C.rtbs[k]; }); Object.keys(C.sgs).forEach(function (k) { if (C.sgs[k].vpc === V.name) delete C.sgs[k]; });
      delete C.vpcs[V.name]; return ok(["Deleted VPC " + V.name], true);
    }
  },
  subnet: {
    create: function (C, o, ctx, n) {
      if (!nameOk(n)) return err("InvalidParameter", "give the subnet a name: letters, digits and hyphens."); if (find(C.subnets, n)) return err("AlreadyExists", "a subnet named " + n + " already exists.");
      const e = need(o, "vpc") || need(o, "cidr", "the subnet's block"); if (e) return e;
      const V = find(C.vpcs, o.vpc); if (!V) return err("NotFound", "no VPC named '" + o.vpc + "'.");
      const b = cidr(o.cidr), vb = cidr(V.cidr); if (!b) return err("InvalidParameter", "'" + o.cidr + "' isn't a block: write it as a.b.c.d/n.");
      if (!b.exact) return err("InvalidParameter", "a block must start at its own network address: " + o.cidr + " has host bits set.");
      if (b.bits > 28) return err("InvalidParameter", "a subnet must be /28 or larger.");
      if (!within(b, vb)) return err("InvalidSubnet.Range", "the block " + b.text + " isn't inside the VPC's " + V.cidr + ".");
      const clash = vals(C.subnets).find(function (s) { return s.vpc === V.name && overlaps(cidr(s.cidr), b); });
      if (clash) return err("InvalidSubnet.Conflict", "the block " + b.text + " overlaps " + clash.name + " (" + clash.cidr + ").");
      const id = idOf(C, "subnet", n); C.subnets[n] = { name: n, id: id, vpc: V.name, cidr: b.text };
      return ok(["Created subnet " + n + " (" + id + ") in " + V.name, "  block " + b.text + ", " + (b.end - b.start + 1 - 5) + " addresses free (the provider keeps the first four and the last)"], true);
    },
    list: function (C) { return ok(table(["NAME", "ID", "VPC", "CIDR", "ROUTE TABLE", "FREE"], vals(C.subnets).map(function (s) { const b = cidr(s.cidr), T = rtbFor(C, s.name), used = vals(C.insts).filter(function (i) { return i.subnet === s.name && i.state === "running"; }).length; return [s.name, s.id, s.vpc, s.cidr, T ? T.name + (T.main ? " (main)" : "") : "-", b.end - b.start + 1 - 5 - used]; }))); },
    delete: function (C, o, ctx, n) {
      const S = find(C.subnets, n); if (!S) return err("NotFound", "no subnet named '" + (n || "") + "'.");
      if (vals(C.insts).some(function (i) { return i.subnet === S.name && i.state === "running"; })) return err("DependencyViolation", "the subnet still has servers in it: terminate them first.");
      vals(C.rtbs).forEach(function (t) { t.assoc = (t.assoc || []).filter(function (a) { return a !== S.name; }); }); delete C.subnets[S.name]; return ok(["Deleted subnet " + S.name], true);
    }
  },
  igw: {
    create: function (C, o, ctx, n) { if (!nameOk(n)) return err("InvalidParameter", "give the gateway a name: letters, digits and hyphens."); if (find(C.igws, n)) return err("AlreadyExists", "an internet gateway named " + n + " already exists."); const id = idOf(C, "igw", n); C.igws[n] = { name: n, id: id, vpc: null }; return ok(["Created internet gateway " + n + " (" + id + "), detached"], true); },
    attach: function (C, o, ctx, n) {
      const G = find(C.igws, n); if (!G) return err("NotFound", "no internet gateway named '" + (n || "") + "'."); const e = need(o, "vpc"); if (e) return e;
      const V = find(C.vpcs, o.vpc); if (!V) return err("NotFound", "no VPC named '" + o.vpc + "'.");
      if (G.vpc) return err("Resource.AlreadyAssociated", n + " is already attached to " + G.vpc + ".");
      if (vals(C.igws).some(function (g) { return g.vpc === V.name; })) return err("Resource.AlreadyAssociated", V.name + " already has an internet gateway attached.");
      G.vpc = V.name; return ok(["Attached " + G.name + " to " + V.name], true);
    },
    detach: function (C, o, ctx, n) { const G = find(C.igws, n); if (!G) return err("NotFound", "no internet gateway named '" + (n || "") + "'."); if (!G.vpc) return err("Gateway.NotAttached", n + " isn't attached."); const v = G.vpc; G.vpc = null; return ok(["Detached " + G.name + " from " + v], true); },
    list: function (C) { return ok(table(["NAME", "ID", "ATTACHED TO"], vals(C.igws).map(function (g) { return [g.name, g.id, g.vpc || "(detached)"]; }))); },
    delete: function (C, o, ctx, n) { const G = find(C.igws, n); if (!G) return err("NotFound", "no internet gateway named '" + (n || "") + "'."); if (G.vpc) return err("DependencyViolation", n + " is attached to " + G.vpc + ": detach it first."); delete C.igws[G.name]; return ok(["Deleted internet gateway " + G.name], true); }
  },
  rtb: {
    create: function (C, o, ctx, n) {
      if (!nameOk(n)) return err("InvalidParameter", "give the route table a name: letters, digits and hyphens."); if (find(C.rtbs, n)) return err("AlreadyExists", "a route table named " + n + " already exists.");
      const e = need(o, "vpc"); if (e) return e; const V = find(C.vpcs, o.vpc); if (!V) return err("NotFound", "no VPC named '" + o.vpc + "'.");
      const id = idOf(C, "rtb", n); C.rtbs[n] = { name: n, id: id, vpc: V.name, main: false, assoc: [], routes: [{ dest: V.cidr, target: "local" }] };
      return ok(["Created route table " + n + " (" + id + ") in " + V.name + " with its local route (" + V.cidr + ")"], true);
    },
    list: function (C) { return ok(table(["NAME", "ID", "VPC", "MAIN", "ASSOCIATED SUBNETS", "ROUTES"], vals(C.rtbs).map(function (t) { return [t.name, t.id, t.vpc, t.main ? "yes" : "no", (t.assoc || []).join(",") || (t.main ? "(any not associated)" : "(none)"), t.routes.length]; }))); },
    show: function (C, o, ctx, n) {
      const T = find(C.rtbs, n); if (!T) return err("NotFound", "no route table named '" + (n || "") + "'.");
      return ok(["Route table " + T.name + " (" + T.id + ") in " + T.vpc + (T.main ? " · main" : "") + " · associated: " + ((T.assoc || []).join(", ") || (T.main ? "every subnet not associated with another table" : "(none)"))].concat(
        table(["DESTINATION", "TARGET", "STATE"], T.routes.map(function (r) { return [r.dest, r.target, routeState(C, T, r)]; }))));
    },
    "route add": function (C, o, ctx, n) {
      const T = find(C.rtbs, n); if (!T) return err("NotFound", "no route table named '" + (n || "") + "'."); const e = need(o, "dest", "a block") || need(o, "target", "a gateway"); if (e) return e;
      const b = cidr(o.dest); if (!b || !b.exact) return err("InvalidParameter", "'" + o.dest + "' isn't a block that starts at its network address.");
      if (o.target === "local") return err("InvalidParameter", "the local route is made with the table; it can't be added.");
      const G = find(C.igws, o.target) || find(C.vgws, o.target); if (!G) return err("NotFound", "no gateway named '" + o.target + "'.");
      if (G.vpc !== T.vpc) return err("Gateway.NotAttached", G.name + " isn't attached to " + T.vpc + ".");
      if (T.routes.some(function (r) { return r.dest === b.text; })) return err("RouteAlreadyExists", "the table already has a route for " + b.text + ": delete it first.");
      T.routes.push({ dest: b.text, target: G.name }); return ok(["Added route " + b.text + " → " + G.name + " to " + T.name], true);
    },
    "route del": function (C, o, ctx, n) {
      const T = find(C.rtbs, n); if (!T) return err("NotFound", "no route table named '" + (n || "") + "'."); const e = need(o, "dest"); if (e) return e;
      const b = cidr(o.dest), i = b ? T.routes.findIndex(function (r) { return r.dest === b.text; }) : -1; if (i < 0) return err("NotFound", "the table has no route for '" + o.dest + "'.");
      if (T.routes[i].target === "local") return err("InvalidParameter", "the local route can't be deleted."); T.routes.splice(i, 1); return ok(["Deleted route " + b.text + " from " + T.name], true);
    },
    associate: function (C, o, ctx, n) {
      const T = find(C.rtbs, n); if (!T) return err("NotFound", "no route table named '" + (n || "") + "'."); const e = need(o, "subnet"); if (e) return e;
      const S = find(C.subnets, o.subnet); if (!S) return err("NotFound", "no subnet named '" + o.subnet + "'."); if (S.vpc !== T.vpc) return err("InvalidParameter", S.name + " is in " + S.vpc + ", not " + T.vpc + ".");
      if (T.main) return err("InvalidParameter", T.name + " is the main table: subnets not associated with another table already use it.");
      vals(C.rtbs).forEach(function (t) { t.assoc = (t.assoc || []).filter(function (a) { return a !== S.name; }); }); T.assoc.push(S.name);
      return ok(["Associated " + S.name + " with " + T.name], true);
    },
    disassociate: function (C, o, ctx, n) { const T = find(C.rtbs, n); if (!T) return err("NotFound", "no route table named '" + (n || "") + "'."); const e = need(o, "subnet"); if (e) return e; const S = find(C.subnets, o.subnet); if (!S || T.assoc.indexOf(S.name) < 0) return err("NotFound", "'" + o.subnet + "' isn't associated with " + T.name + "."); T.assoc = T.assoc.filter(function (a) { return a !== S.name; }); return ok(["Disassociated " + S.name + " from " + T.name + ": it uses the main table now"], true); },
    delete: function (C, o, ctx, n) { const T = find(C.rtbs, n); if (!T) return err("NotFound", "no route table named '" + (n || "") + "'."); if (T.main) return err("DependencyViolation", "the main table goes with its VPC."); if (T.assoc.length) return err("DependencyViolation", T.name + " is associated with " + T.assoc.join(", ") + ": disassociate it first."); delete C.rtbs[T.name]; return ok(["Deleted route table " + T.name], true); }
  },
  sg: {
    create: function (C, o, ctx, n) {
      if (!nameOk(n)) return err("InvalidParameter", "give the group a name: letters, digits and hyphens."); if (find(C.sgs, n)) return err("AlreadyExists", "a security group named " + n + " already exists.");
      const e = need(o, "vpc"); if (e) return e; const V = find(C.vpcs, o.vpc); if (!V) return err("NotFound", "no VPC named '" + o.vpc + "'.");
      const id = idOf(C, "sg", n); C.sgs[n] = { name: n, id: id, vpc: V.name, rules: [] };
      return ok(["Created security group " + n + " (" + id + ") in " + V.name, "  inbound: nothing allowed until you add a rule · outbound: everything"], true);
    },
    list: function (C) { return ok(table(["NAME", "ID", "VPC", "INBOUND RULES"], vals(C.sgs).map(function (g) { return [g.name, g.id, g.vpc, g.rules.length]; }))); },
    show: function (C, o, ctx, n) {
      const G = find(C.sgs, n); if (!G) return err("NotFound", "no security group named '" + (n || "") + "'.");
      return ok(["Security group " + G.name + " (" + G.id + ") in " + G.vpc, "INBOUND"].concat(table(["#", "PROTO", "PORT", "SOURCE"], G.rules.map(function (r, i) { return [i + 1, r.proto, r.proto === "tcp" || r.proto === "udp" ? (r.from === r.to ? r.from : r.from + "-" + r.to) : "all", r.source]; })), ["OUTBOUND", "   all    all    0.0.0.0/0"]));
    },
    "rule add": function (C, o, ctx, n) {
      const G = find(C.sgs, n); if (!G) return err("NotFound", "no security group named '" + (n || "") + "'."); const e = need(o, "proto", "tcp, udp, icmp or all") || need(o, "source", "a block or a group"); if (e) return e;
      const p = String(o.proto).toLowerCase(); if (["tcp", "udp", "icmp", "all"].indexOf(p) < 0) return err("InvalidParameter", "--proto takes tcp, udp, icmp or all.");
      let from = 0, to = 65535; if (p === "tcp" || p === "udp") { const m = /^(\d+)(?:-(\d+))?$/.exec(o.port || ""); if (!m) return err("MissingParameter", "a " + p + " rule needs --port <n> or <n-m>."); from = +m[1]; to = m[2] ? +m[2] : from; if (from < 1 || to > 65535 || from > to) return err("InvalidParameter", "ports run from 1 to 65535."); }
      else if (o.port) return err("InvalidParameter", "an " + p + " rule takes no port.");
      const sgSrc = find(C.sgs, o.source), b = sgSrc ? null : cidr(o.source);
      if (!sgSrc && (!b || !b.exact)) return err("InvalidParameter", "--source takes a block that starts at its network address (a.b.c.d/n) or a security group's name.");
      if (sgSrc && sgSrc.vpc !== G.vpc) return err("InvalidParameter", sgSrc.name + " is in another VPC.");
      const r = { proto: p, from: from, to: to, source: sgSrc ? sgSrc.name : b.text, sg: sgSrc ? sgSrc.name : null };
      if (G.rules.some(function (x) { return x.proto === r.proto && x.from === r.from && x.to === r.to && x.source === r.source; })) return err("InvalidPermission.Duplicate", "the group already has that rule.");
      G.rules.push(r); return ok(["Added rule " + G.rules.length + " to " + G.name + ": " + p + (p === "tcp" || p === "udp" ? " " + (from === to ? from : from + "-" + to) : "") + " from " + r.source], true);
    },
    "rule del": function (C, o, ctx, n) { const G = find(C.sgs, n); if (!G) return err("NotFound", "no security group named '" + (n || "") + "'."); const i = (/^\d+$/.test(o._[1] || "") ? +o._[1] : NaN) - 1; if (!(i >= 0 && i < G.rules.length)) return err("NotFound", "the group has no rule " + (o._[1] || "") + ": cloudctl sg show " + G.name + " numbers them."); const r = G.rules.splice(i, 1)[0]; return ok(["Deleted rule " + (i + 1) + " from " + G.name + " (" + r.proto + " from " + r.source + ")"], true); },
    delete: function (C, o, ctx, n) { const G = find(C.sgs, n); if (!G) return err("NotFound", "no security group named '" + (n || "") + "'."); if (/-default$/.test(G.name) && C.vpcs[G.vpc]) return err("CannotDelete", "the default group goes with its VPC."); if (vals(C.insts).some(function (i) { return i.state === "running" && i.sgs.indexOf(G.name) >= 0; })) return err("DependencyViolation", "a server is still in " + G.name + "."); delete C.sgs[G.name]; return ok(["Deleted security group " + G.name], true); }
  },
  image: { list: function (C) { return ok(table(["NAME", "OWNER", "DESCRIPTION"], C.images.map(function (m) { return [m.name, m.owner, m.desc]; }))); } },
  instance: {
    launch: function (C, o, ctx, n) {
      if (!nameOk(n)) return err("InvalidParameter", "give the server a name: letters, digits and hyphens."); if (vals(C.insts).some(function (i) { return i.name === n && i.state === "running"; })) return err("AlreadyExists", "a running server named " + n + " already exists.");
      const e = need(o, "image") || need(o, "subnet"); if (e) return e;
      const M = C.images.find(function (m) { return m.name === o.image; }); if (!M) return err("InvalidImage.NotFound", "no image named '" + o.image + "' is shared with this account: cloudctl image list.");
      const S = find(C.subnets, o.subnet); if (!S) return err("NotFound", "no subnet named '" + o.subnet + "'.");
      const gs = o.sg ? String(o.sg).split(",") : [S.vpc + "-default"], G = gs.map(function (g) { return find(C.sgs, g); });
      const bad = gs.find(function (g, i) { return !G[i]; }); if (bad) return err("InvalidGroup.NotFound", "no security group named '" + bad + "'.");
      const other = G.find(function (g) { return g.vpc !== S.vpc; }); if (other) return err("InvalidParameter", other.name + " is in " + other.vpc + ", not " + S.vpc + " where " + S.name + " is.");
      const b = cidr(S.cidr), used = vals(C.insts).filter(function (i) { return i.state === "running"; }).map(function (i) { return i.ip; });
      let ip = null; for (let k = b.start + 10; k < b.end; k++) { const a = n2ip(k); if (used.indexOf(a) < 0) { ip = a; break; } }
      if (!ip) return err("InsufficientFreeAddresses", S.name + " has no free address left.");
      let pub = null; if (o["public-ip"]) { const pu = vals(C.insts).filter(function (i) { return i.state === "running"; }).map(function (i) { return i.pub; }); pub = C.pubPool.find(function (a) { return pu.indexOf(a) < 0; }) || null; if (!pub) return err("AddressLimitExceeded", "no public address left in the account's allowance."); }
      const id = idOf(C, "i", n); C.insts[id] = { name: n, id: id, image: M.name, subnet: S.name, vpc: S.vpc, sgs: G.map(function (g) { return g.name; }), ip: ip, pub: pub, state: "running", listens: M.listens.slice(), site: M.site || null, user: M.user };
      return ok(["Launched " + n + " (" + id + ") from " + M.name, "  subnet      " + S.name + " (" + S.cidr + ")", "  private IP  " + ip, "  public IP   " + (pub || "(none)"), "  groups      " + G.map(function (g) { return g.name; }).join(", "), "  state       running"], true);
    },
    list: function (C) { return ok(table(["NAME", "ID", "STATE", "SUBNET", "PRIVATE IP", "PUBLIC IP", "GROUPS"], vals(C.insts).filter(function (i) { return i.state === "running"; }).map(function (i) { return [i.name, i.id, i.state, i.subnet, i.ip, i.pub || "-", i.sgs.join(",")]; }))); },
    show: function (C, o, ctx, n) {
      const I = vals(C.insts).find(function (i) { return (i.name === n || i.id === n) && i.state === "running"; }); if (!I) return err("NotFound", "no running server named '" + (n || "") + "'.");
      const T = rtbFor(C, I.subnet);
      return ok(["Server " + I.name + " (" + I.id + ") · " + I.state, "  image        " + I.image, "  subnet       " + I.subnet + " in " + I.vpc + " (route table " + (T ? T.name : "-") + ")", "  private IP   " + I.ip, "  public IP    " + (I.pub || "(none)"), "  groups       " + I.sgs.join(", "), "  login        " + I.user + ", by SSH key only (the key is in the network team's vault)", "  listening    " + I.listens.map(function (p) { return "tcp " + p; }).join(", ")]);
    },
    terminate: function (C, o, ctx, n) { const I = vals(C.insts).find(function (i) { return (i.name === n || i.id === n) && i.state === "running"; }); if (!I) return err("NotFound", "no running server named '" + (n || "") + "'."); I.state = "terminated"; return ok(["Terminated " + I.name + " (" + I.id + "): its addresses are released"], true); }
  },
  vgw: {
    create: function (C, o, ctx, n) { if (!nameOk(n)) return err("InvalidParameter", "give the gateway a name: letters, digits and hyphens."); if (find(C.vgws, n)) return err("AlreadyExists", "a VPN gateway named " + n + " already exists."); const id = idOf(C, "vgw", n); C.vgws[n] = { name: n, id: id, vpc: null }; return ok(["Created VPN gateway " + n + " (" + id + "), detached"], true); },
    attach: function (C, o, ctx, n) {
      const G = find(C.vgws, n); if (!G) return err("NotFound", "no VPN gateway named '" + (n || "") + "'."); const e = need(o, "vpc"); if (e) return e;
      const V = find(C.vpcs, o.vpc); if (!V) return err("NotFound", "no VPC named '" + o.vpc + "'."); if (G.vpc) return err("Resource.AlreadyAssociated", n + " is already attached to " + G.vpc + ".");
      if (vals(C.vgws).some(function (g) { return g.vpc === V.name; })) return err("Resource.AlreadyAssociated", V.name + " already has a VPN gateway attached.");
      G.vpc = V.name; return ok(["Attached " + G.name + " to " + V.name], true);
    },
    detach: function (C, o, ctx, n) { const G = find(C.vgws, n); if (!G) return err("NotFound", "no VPN gateway named '" + (n || "") + "'."); if (!G.vpc) return err("Gateway.NotAttached", n + " isn't attached."); const v = G.vpc; G.vpc = null; return ok(["Detached " + G.name + " from " + v], true); },
    list: function (C) { return ok(table(["NAME", "ID", "ATTACHED TO"], vals(C.vgws).map(function (g) { return [g.name, g.id, g.vpc || "(detached)"]; }))); },
    delete: function (C, o, ctx, n) { const G = find(C.vgws, n); if (!G) return err("NotFound", "no VPN gateway named '" + (n || "") + "'."); if (G.vpc) return err("DependencyViolation", n + " is attached to " + G.vpc + ": detach it first."); if (vals(C.vpns).some(function (v) { return v.vgw === G.name; })) return err("DependencyViolation", "a VPN connection still uses " + G.name + "."); delete C.vgws[G.name]; return ok(["Deleted VPN gateway " + G.name], true); }
  },
  cgw: {
    create: function (C, o, ctx, n) {
      if (!nameOk(n)) return err("InvalidParameter", "give the customer gateway a name: letters, digits and hyphens."); if (find(C.cgws, n)) return err("AlreadyExists", "a customer gateway named " + n + " already exists.");
      const e = need(o, "ip", "your router's public address"); if (e) return e; if (!isIp(o.ip) || !isPublic(o.ip)) return err("InvalidParameter", "a customer gateway's address must be a public IPv4 address: " + o.ip + " isn't.");
      const id = idOf(C, "cgw", n); C.cgws[n] = { name: n, id: id, ip: o.ip }; return ok(["Created customer gateway " + n + " (" + id + ") at " + o.ip], true);
    },
    list: function (C) { return ok(table(["NAME", "ID", "IP ADDRESS"], vals(C.cgws).map(function (g) { return [g.name, g.id, g.ip]; }))); },
    delete: function (C, o, ctx, n) { const G = find(C.cgws, n); if (!G) return err("NotFound", "no customer gateway named '" + (n || "") + "'."); if (vals(C.vpns).some(function (v) { return v.cgw === G.name; })) return err("DependencyViolation", "a VPN connection still uses " + G.name + "."); delete C.cgws[G.name]; return ok(["Deleted customer gateway " + G.name], true); }
  },
  vpn: {
    create: function (C, o, ctx, n) {
      if (!nameOk(n)) return err("InvalidParameter", "give the connection a name: letters, digits and hyphens."); if (find(C.vpns, n)) return err("AlreadyExists", "a VPN connection named " + n + " already exists.");
      const e = need(o, "vgw") || need(o, "cgw") || need(o, "route", "the blocks behind your router"); if (e) return e;
      const G = find(C.vgws, o.vgw); if (!G) return err("NotFound", "no VPN gateway named '" + o.vgw + "'."); const K = find(C.cgws, o.cgw); if (!K) return err("NotFound", "no customer gateway named '" + o.cgw + "'.");
      const rs = String(o.route).split(","), bs = rs.map(cidr), bad = rs.find(function (r, i) { return !bs[i] || !bs[i].exact; }); if (bad) return err("InvalidParameter", "'" + bad + "' isn't a block that starts at its network address.");
      if (vals(C.vpns).some(function (v) { return v.cgw === K.name && v.vgw === G.name; })) return err("AlreadyExists", "a connection between " + G.name + " and " + K.name + " already exists.");
      const id = idOf(C, "vpn", n), psk = C.keys[Object.keys(C.vpns).length % C.keys.length];
      C.vpns[n] = { name: n, id: id, vgw: G.name, cgw: K.name, routes: bs.map(function (b) { return b.text; }), psk: psk };
      return ok(["Created VPN connection " + n + " (" + id + "): " + G.name + " to " + K.name + " (" + K.ip + ")", "  static routes " + bs.map(function (b) { return b.text; }).join(", "), "  your router's settings: cloudctl vpn config " + n], true);
    },
    list: function (C, o, ctx) { return ok(table(["NAME", "ID", "VPN GATEWAY", "CUSTOMER GATEWAY", "TUNNEL"], vals(C.vpns).map(function (v) { const t = ctx.tun ? ctx.tun(v.name) : null; return [v.name, v.id, v.vgw, v.cgw, t && t.up ? "UP" : "DOWN"]; }))); },
    show: function (C, o, ctx, n) {
      const V = find(C.vpns, n); if (!V) return err("NotFound", "no VPN connection named '" + (n || "") + "'."); const K = C.cgws[V.cgw], t = ctx.tun ? ctx.tun(V.name) : { up: false };
      return ok(["VPN connection " + V.name + " (" + V.id + "): " + V.vgw + " to " + V.cgw + " (" + (K ? K.ip : "?") + ")", "  static routes  " + V.routes.join(", ")].concat(
        table(["TUNNEL", "OUTSIDE IP", "INSIDE (PROVIDER / YOU)", "STATUS", "DETAIL"], [[1, C.endpoint, C.inside.provider + " / " + C.inside.ours, t.up ? "UP" : "DOWN", t.up ? "IPsec established" : tunWhy(t.why)]])));
    },
    config: function (C, o, ctx, n) {
      const V = find(C.vpns, n); if (!V) return err("NotFound", "no VPN connection named '" + (n || "") + "'."); const K = C.cgws[V.cgw], vpc = vals(C.vpcs).find(function (x) { const g = C.vgws[V.vgw]; return g && g.vpc === x.name; });
      return ok(["# VPN connection " + V.name + " (" + V.id + ")", "# The provider's settings for your router, tunnel 1", "",
        "IKE (phase 1): version 1, main mode", "  encryption       " + C.ike.encr, "  integrity        " + C.ike.hash, "  authentication   pre-shared key", "  pre-shared key   " + V.psk, "  DH group         " + C.ike.group, "  lifetime         " + C.ike.life + " seconds", "",
        "IPsec (phase 2): ESP, tunnel mode", "  transform        " + C.ts.esp + (C.ts.auth ? " " + C.ts.auth : "") + " (no separate integrity: GCM carries its own)", "",
        "Outside addresses", "  the provider     " + C.endpoint, "  your router      " + (K ? K.ip : "?") + " (the customer gateway)", "",
        "Inside addresses (" + C.inside.net + "/30)", "  the provider     " + C.inside.provider, "  your router      " + C.inside.ours, "",
        "Routing: static. The provider sends " + V.routes.join(", ") + " into the tunnel" + (vpc ? "; send " + vpc.cidr + " to it" : "; the VPN gateway isn't attached to a VPC yet") + "."]);
    },
    delete: function (C, o, ctx, n) { const V = find(C.vpns, n); if (!V) return err("NotFound", "no VPN connection named '" + (n || "") + "'."); delete C.vpns[V.name]; return ok(["Deleted VPN connection " + V.name], true); }
  }
};
/* what the provider's console says about a tunnel that isn't up: in its own words, never naming the setting to change */
export function tunWhy(w) {
  return { far: "no IKE from the customer gateway's address", "ike-policy": "IKE phase 1: no proposal chosen", "ike-key": "IKE phase 1: authentication failed",
    "ike-nokey": "IKE phase 1: authentication failed", "ike-farkey": "IKE phase 1: authentication failed", ts: "IPsec phase 2: no proposal chosen", "ts-none": "IPsec phase 2: no proposal chosen",
    "ts-farnone": "IPsec phase 2: no proposal chosen", mode: "no IKE from the customer gateway's address", prot: "no IKE from the customer gateway's address", acl: "no IKE from the customer gateway's address" }[w] || "no IKE from the customer gateway's address";
}
