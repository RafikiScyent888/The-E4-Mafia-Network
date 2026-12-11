/* Resume lines and interview cards (the hands-on proof pilot, step 3, 7 December 2026). Plan: "Honestly worded lines for each lab, matched to
   its CompTIA objective and to job-posting wording", in a "Hands-on Lab Training" section with a copy button; and "the report turned into a
   ready 'tell me about a time you fixed something' answer". Only what this browser has finished is claimed; every heading says it was a
   simulated lab. The objectives are the Network+ (V9) items in the owner's "All updated Objectives" doc, word for word (read 7 December
   2026; tools/objectives-netplus-2026-12-07.md is that read, and a test holds every reference here to it). Pure: no page code. */

/* the doc's Network+ (V9) domains and the items under each, as the doc names them */
export const NETPLUS = {
  "Networking concepts": ["OSI model layers", "Networking appliances", "Cloud concepts", "Ports and protocols", "Traffic types", "Transmission media", "Transceivers and connectors", "Network topologies", "IPv4 addressing"],
  "Network implementation": ["Routing technologies", "Switching technologies", "Wireless devices", "Physical installations"],
  "Network operations": ["Documentation", "Life-cycle management", "Change management", "Configuration management", "Network monitoring", "Disaster recovery", "Network services", "Access and management"],
  "Network security": ["Logical security", "Physical security", "Deception technologies", "Security terminology", "Audits and compliance", "Network segmentation", "Types of attacks", "Security features and defense"],
  "Network troubleshooting": ["Troubleshooting methodology", "Cabling and physical interface issues", "Network services issues", "Performance issues", "Tools and protocols"]
};
const O = function (item, what) { const dom = Object.keys(NETPLUS).find(function (d) { return NETPLUS[d].indexOf(item) >= 0; }); return { domain: dom, item: item, what: what || "" }; };

/* each level's network, as a resume would name the project */
export const SETTING = {
  1: "a home network: router, Wi-Fi, mesh node, PoE camera",
  2: "a small office's managed switch",
  3: "a two-switch small-business network",
  4: "a three-tier campus with a collapsed-core annex",
  5: "an enterprise: a branch, two providers, a firewall, VPNs, a cloud VPC, a data hall"
};

/* every work order: what it proves, in job-posting wording, and the Network+ items it matches */
export const WORK = {
  J1: ["Set up a home router: its internet connection, a renamed Wi-Fi network with a new password, and a changed admin password", [O("Wireless devices", "SSID, encryption"), O("Security features and defense", "device hardening")]],
  J2: ["Gave a network printer a fixed address outside the DHCP range and pointed a PC at it", [O("IPv4 addressing"), O("Network services", "DHCP")]],
  J3: ["Powered an outdoor camera over PoE within its power budget and reached it from outside with a port forward", [O("Physical installations", "power considerations"), O("Routing technologies", "NAT, PAT")]],
  J4: ["Placed a mesh node to bring Wi-Fi to every room, wired or wireless back to the router", [O("Wireless devices", "access points")]],
  J5: ["Set up a guest Wi-Fi network kept off the home network", [O("Network segmentation", "guest"), O("Wireless devices", "guest networks")]],
  J6: ["Replaced a failed router, keeping the Wi-Fi as every device knew it", [O("Wireless devices"), O("Configuration management")]],
  J7: ["Gave a PC a fixed address that keeps its names working", [O("IPv4 addressing"), O("Network services", "DNS")]],
  J8: ["Chose a clear Wi-Fi channel from a survey for an older 2.4 GHz laptop", [O("Wireless devices", "channels, frequency options"), O("Documentation", "wireless surveys")]],
  J9: ["Moved a home network to WPA3 transition mode, keeping an older WPA2 laptop online", [O("Wireless devices", "encryption, authentication")]],
  J10: ["Moved and re-cabled a TV and a printer, the printer keeping its fixed address", [O("Physical installations")]],
  "SO-J1": ["Named and secured a new managed switch from its console: enable secret, console password, saved configuration", [O("Access and management", "console"), O("Security features and defense", "device hardening")]],
  "SO-J2": ["Moved an office onto the managed switch and set up remote management over SSH only", [O("Access and management", "SSH")]],
  "SO-J3": ["Configured switch ports: descriptions, a fixed speed and duplex for an older printer, unused ports shut", [O("Switching technologies", "interface configuration"), O("Security features and defense", "device hardening")]],
  "SO-J4": ["Subnetted an office by hand with VLSM and recorded the plan in an IPAM sheet", [O("IPv4 addressing", "subnetting (VLSM, CIDR)"), O("Documentation", "IPAM")]],
  "SO-J5": ["Added a login banner and saved backup and baseline configurations to a TFTP server", [O("Configuration management", "backup, baseline configurations")]],
  "SO-J6": ["Rebuilt a failed switch from its backup configuration and re-verified SSH", [O("Configuration management", "backup")]],
  "SO-J7": ["Brought a new hire's desk online on its own documented switch port", [O("Switching technologies", "interface configuration")]],
  "SO-J8": ["Re-homed a moved printer onto a new run and port, its documentation kept true", [O("Switching technologies", "interface configuration"), O("Documentation")]],
  "SO-J9": ["Traced every run with a tone generator and probe and wrote the patch panel's cable map", [O("Documentation", "cable maps"), O("Tools and protocols", "cable testers")]],
  "SO-J10": ["Installed a multimode fibre link between two switches with matching SFP transceivers", [O("Transceivers and connectors", "LC"), O("Transmission media", "fiber")]],
  "SB-J1": ["Installed a business router with NAT/PAT and a DHCP pool, replacing the provider's router", [O("Routing technologies", "NAT, PAT"), O("Network services", "DHCP")]],
  "SB-J2": ["Configured a staff VLAN, an 802.1Q trunk and a router subinterface for inter-VLAN routing", [O("Switching technologies", "VLANs"), O("Routing technologies", "subinterfaces")]],
  "SB-J3": ["Put guest Wi-Fi on its own VLAN behind an access list, kept away from the business", [O("Network segmentation", "guest"), O("Security features and defense", "ACL"), O("Wireless devices", "SSID, guest networks")]],
  "SB-J4": ["Joined a second switch over an 802.1Q trunk with its allowed list and native VLAN", [O("Switching technologies", "VLANs")]],
  "SB-J5": ["Put IP cameras on their own VLAN, kept apart, and reachable from outside through port forwards", [O("Network segmentation", "IoT"), O("Routing technologies", "NAT")]],
  "SB-J6": ["Hardened a network after a card-payment check: SSH only, encrypted passwords, port security, DHCP snooping, ARP inspection, a locked cabinet", [O("Security features and defense", "device hardening"), O("Types of attacks", "ARP poisoning/spoofing, rogue devices/services"), O("Audits and compliance", "PCI DSS"), O("Physical security", "locks")]],
  "SB-J7": ["Set a provider's static address and default route, working the mask out from the CIDR block", [O("IPv4 addressing", "CIDR"), O("Routing technologies", "static")]],
  "SB-J8": ["Moved the printers onto a VLAN of their own and amended the guests' access list", [O("Switching technologies", "VLANs"), O("Security features and defense", "ACL")]],
  "SB-J9": ["Rebuilt a failed router from its backup configuration over TFTP", [O("Configuration management", "backup")]],
  "SB-J10": ["Brought a new department online end to end: its VLAN, address block, DHCP pool and reservation, and an access list", [O("Switching technologies", "VLANs"), O("IPv4 addressing"), O("Network services", "DHCP"), O("Security features and defense", "ACL")]],
  "CP-J1": ["Locked down every access port with port security, PortFast and BPDU guard", [O("Security features and defense"), O("Switching technologies", "spanning tree")]],
  "CP-J2": ["Placed the spanning-tree root on the primary distribution switch, with a backup root", [O("Switching technologies", "spanning tree")]],
  "CP-J3": ["Bundled two links between distribution switches into an LACP port-channel", [O("Switching technologies", "interface configuration")]],
  "CP-J4": ["Moved every VLAN's gateway onto a layer 3 distribution switch, retiring router-on-a-stick", [O("Routing technologies"), O("Switching technologies", "VLANs")]],
  "CP-J5": ["Configured OSPF across the campus core with a default route from the edge, retiring static routes", [O("Routing technologies", "dynamic routing (OSPF)")]],
  "CP-J6": ["Shared every gateway between two switches with first-hop redundancy", [O("Routing technologies", "FHRP, VIP")]],
  "CP-J7": ["Brought a new floor online end to end: its access switch, VLAN, spanning-tree root, gateway and DHCP", [O("Switching technologies", "VLANs, spanning tree"), O("Routing technologies", "FHRP"), O("Network services", "DHCP")]],
  "CP-J8": ["Joined a collapsed-core annex over single-mode fibre, routed and in OSPF", [O("Network topologies", "collapsed core"), O("Transceivers and connectors", "LC"), O("Routing technologies", "OSPF")]],
  "CP-J9": ["Configured jumbo frames end to end for a backup network between two Linux servers", [O("Switching technologies", "MTU, jumbo frames")]],
  "CP-J10": ["Moved a campus to a central Linux DHCP server behind relays", [O("Network services", "DHCP")]],
  "EN-J1": ["Put every switch and router on one NTP clock and logging to a central syslog server", [O("Network services", "NTP"), O("Network monitoring", "log aggregation")]],
  "EN-J2": ["Set up SNMPv3 monitoring and captured a mirrored port with tcpdump", [O("Network monitoring", "SNMP, packet capture, port mirroring")]],
  "EN-J3": ["Connected a branch office over a leased point-to-point fibre line, routed in OSPF", [O("Network topologies", "point-to-point"), O("Routing technologies", "OSPF")]],
  "EN-J4": ["Joined an acquired site's EIGRP to OSPF and worked out which route wins", [O("Routing technologies", "EIGRP, route selection")]],
  "EN-J5": ["Connected a second internet provider with BGP, announcing the company's block to both", [O("Routing technologies", "BGP")]],
  "EN-J6": ["Installed a firewall with inside, outside and screened-subnet zones for a public website", [O("Security features and defense", "trusted vs. untrusted zones, screened subnet"), O("Networking appliances", "firewalls")]],
  "EN-J7": ["Built a site-to-site IPsec VPN to a branch as a backup path", [O("Access and management", "VPNs"), O("Logical security", "encryption (data in transit)")]],
  "EN-J8": ["Set up a remote-access VPN on the firewall with split tunnelling", [O("Access and management", "VPNs")]],
  "EN-J9": ["Built a cloud VPC with subnets, security groups and a VPN back to the network", [O("Cloud concepts", "VPC, network security groups, cloud gateways")]],
  "EN-J10": ["Built a spine-and-leaf data hall with every link routed and every path in use", [O("Network topologies", "spine and leaf"), O("Routing technologies", "OSPF")]]
};
const TROUBLE = [O("Troubleshooting methodology"), O("Tools and protocols", "command line tools")];

/* the resume section from what this browser has finished: levels [{n, name}], their ticket and work order ids, and progress {t, j} */
export function resumeFor(levels, P) {
  const out = [];
  levels.forEach(function (L) {
    const jobs = L.jobs.filter(function (id) { return P.j && P.j[id] && WORK[id]; }), fixed = L.tickets.filter(function (id) { return P.t && P.t[id]; });
    if (!jobs.length && !fixed.length) return;
    const bullets = jobs.map(function (id) { return { id: id, text: WORK[id][0], objectives: WORK[id][1] }; });
    if (fixed.length) bullets.push({ id: "tickets", text: "Diagnosed and fixed " + fixed.length + " simulated network fault" + (fixed.length === 1 ? "" : "s") + " from the command line, finding each cause from the evidence and proving each fix with a test", objectives: TROUBLE });
    out.push({ level: L.n, heading: "The E4 Mafia Network (simulated lab), Level " + L.n + ": " + L.name + ": " + SETTING[L.n], bullets: bullets });
  });
  return out;
}
/* the section as plain text, ready to paste into a resume */
export function resumeText(sections) {
  if (!sections.length) return "";
  return "HANDS-ON LAB TRAINING\n" + sections.map(function (s) { return s.heading + "\n" + s.bullets.map(function (b) { return "- " + b.text + "."; }).join("\n"); }).join("\n\n");
}

/* the interview card: a solved ticket's report as a ready answer to "Tell me about a time you fixed something" (situation, task, action,
   result), in the first person, with the student's own root cause and explanation where they've written them. Never a password: it's built
   only from the report, which never carries one. */
export function interviewCard(R, own) {
  if (!R || R.kind !== "ticket") return null;
  own = own || {};
  const cmds = R.steps.filter(function (s) { return s.line; }).map(function (s) { return s.line; });
  const firstLook = cmds.slice(0, 3), proof = R.proof && R.proof.line;
  return {
    question: "Tell me about a time you fixed something.",
    situation: "In a simulated lab (The E4 Mafia Network, " + (R.level ? "Level " + R.level.n + ": " + R.level.name : "") + "), a ticket came in: " + lowerFirst(R.complaint),
    task: "Find what was really wrong and fix it at its source, then prove the fix worked.",
    action: "I gathered evidence before changing anything" + (firstLook.length ? ", starting with " + firstLook.join(", ") : "") + ". " + (R.evidence.length ? "What I found: " + R.evidence.map(lowerFirst).join("; ") + ". " : "") + (own.cause ? "The cause, in my words: " + own.cause.trim().replace(/\.?$/, ".") + " " : "") + "The fix: " + lowerFirst(R.fix),
    result: (proof ? "I proved it with " + proof + (R.proof.where ? " on the " + lowerFirst(R.proof.where) : "") + ": " + lowerFirst(R.proof.what || "it worked") + ". " : "") + (own.explain ? "How I explained it to the customer: " + own.explain.trim().replace(/\.?$/, ".") : "")
  };
}
function lowerFirst(s) { s = String(s || ""); return /^[A-Z](?=[a-z])/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
