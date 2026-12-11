/* The level certificate, its code and its verify fingerprint (the hands-on proof pilot, step 4, 7 December 2026). The plan: a certificate
   counts only once Instructor 1 issues its code; the verify list on GitHub holds only a scrambled fingerprint of each code with its name,
   never a name. The tier on a certificate comes only from that list: "Instructor verified" shows only when the list has this code with this
   name at that tier; otherwise it reads "Completed (guided practice)". Pure (crypto.subtle is the browser's and Node's own). */

export const ISSUER = "Cyber Warrior Program";
export const SIGNER = "Instructor 1";
export const LAB = "The E4 Mafia Network";
export const HUB = "https://rafikiscyent888.github.io/Cyber-Warrior-Command-Center-2.0/";
export const VERIFY_URL = HUB + "verify.html";
export const LIST_PATH = "/Cyber-Warrior-Command-Center-2.0/verify-list.json";   /* the same origin as the labs on GitHub Pages */
export const TIERS = { C: "Completed (guided practice)", V: "Instructor verified (no-hints capstone)" };

/* a name as typed on the certificate and on the verify page: case, extra spaces and accented forms don't matter */
export function normName(s) { return String(s == null ? "" : s).normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase(); }
/* a code as typed: dashes, spaces and case don't matter */
export function normCode(s) { return String(s == null ? "" : s).toUpperCase().replace(/[^A-Z0-9]/g, ""); }
const ALPHA = "ABCDEFGHJKMNPQRSTVWXYZ23456789";   /* no I, L, O, U, 0 or 1: nothing to misread */
/* a new code for a level: CWP-E4-L4-7QK3-M9TD, eight characters from a random source (rand(n) gives n random bytes) */
export function newCode(level, rand) {
  const b = rand(8); let s = "";
  for (let i = 0; i < 8; i++) s += ALPHA[b[i] % ALPHA.length];
  return "CWP-E4-L" + level + "-" + s.slice(0, 4) + "-" + s.slice(4);
}
/* the code's level, or null when it isn't one of these certificates' codes */
export function parseCode(code) { const m = /^CWPE4L([1-5])([A-Z0-9]{8})$/.exec(normCode(code)); return m && [...m[2]].every(function (c) { return ALPHA.indexOf(c) >= 0; }) ? { level: +m[1] } : null; }
export function prettyCode(code) { const n = normCode(code), m = /^CWPE4L([1-5])([A-Z0-9]{4})([A-Z0-9]{4})$/.exec(n); return m ? "CWP-E4-L" + m[1] + "-" + m[2] + "-" + m[3] : String(code || "").trim(); }
/* what is fingerprinted: the code and the name together, so neither alone finds anything */
export function fingerprintText(code, name) { return "cwp-verify-v1|" + normCode(code) + "|" + normName(name); }
export async function fingerprint(code, name) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprintText(code, name)));
  return Array.from(new Uint8Array(d)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
}
/* the instructor's issue: the code to send the student, and the line for the verify list (no name in it) */
export async function issue(o, rand) {
  const level = +o.level, tier = o.tier === "V" ? "V" : "C";
  if (!(level >= 1 && level <= 5)) throw new Error("level");
  if (!normName(o.name)) throw new Error("name");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date || "")) throw new Error("date");
  const code = newCode(level, rand);
  return { code: code, entry: { f: await fingerprint(code, o.name), lab: "E4", level: level, tier: tier, date: o.date } };
}
/* look a code and name up in the verify list: the entry, or null */
export async function lookUp(list, code, name) {
  if (!Array.isArray(list) || !parseCode(code) || !normName(name)) return null;
  const f = await fingerprint(code, name);
  return list.find(function (e) { return e && e.f === f; }) || null;
}
/* the day a level was finished: the last of its pieces' days, if every one was recorded */
export function levelDay(L, onNet, onBld) {
  const days = L.tickets.map(function (id) { return onNet && onNet[id]; }).concat(L.jobs.map(function (id) { return onBld && onBld[id]; }));
  return days.every(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || ""); }) ? days.sort().pop() : null;
}
/* LinkedIn's Add to Profile link, as LinkedIn documents it (addtoprofile.linkedin.com). LinkedIn's help centre says it no longer fills the
   form in: it opens LinkedIn's own form, and the student types the values the certificate page shows beside it. */
export function linkedInUrl(c) {
  const q = new URLSearchParams({ startTask: "CERTIFICATION_NAME", name: c.title, organizationName: ISSUER, issueYear: c.date.slice(0, 4), issueMonth: String(+c.date.slice(5, 7)), certUrl: verifyLink(c.code), certId: prettyCode(c.code) });
  return "https://www.linkedin.com/profile/add?" + q.toString();
}
/* the address that checks one certificate: the hub's verify page with the code filled in (verify.html#code=...), so whoever follows it
   from a profile types only the name */
export function verifyLink(code) { return VERIFY_URL + "#code=" + prettyCode(code); }
export function certTitle(L) { return LAB + ", Level " + L.n + ": " + L.name + " (simulated lab)"; }
/* each level's skills, as the certificate says them */
export const SKILLS = {
  1: "home routers and Wi-Fi, DHCP and fixed addresses, power over Ethernet, mesh coverage, a guest network kept apart, WPA3",
  2: "a managed switch from its console, SSH, port settings, subnetting by hand (VLSM), backups and baselines, cable maps, fibre transceivers",
  3: "VLANs and 802.1Q trunks, inter-VLAN routing, DHCP scopes, access lists, NAT and PAT, guest Wi-Fi on its own VLAN, device hardening",
  4: "layer 3 switching, spanning tree, link aggregation (LACP), OSPF, first-hop redundancy, MTU and jumbo frames, port security, a central DHCP server",
  5: "NTP and syslog, SNMPv3 and port mirroring, OSPF, EIGRP and BGP, a firewall with a screened subnet, site-to-site and remote-access VPNs, a cloud VPC, spine and leaf"
};
