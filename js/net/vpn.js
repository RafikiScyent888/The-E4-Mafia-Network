/* A site-to-site VPN (Level 5, work order 7): a tunnel interface on each router, IKE phase 1 (ISAKMP policies and pre-shared keys) and
   phase 2 (IPsec transform sets, through an IPsec profile) worked out between the two routers' settings. Pure: no simulation, no page.
   The simulation decides whether each end can reach the other over the internet (sim.tunnels); this says whether the two ends agree */
export const isTun = function (n) { return /^Tunnel\d+$/.test(n); };
/* a tunnel interface, made by naming it: up from the start (a logical interface isn't shut from the box), GRE until told otherwise */
export function newTunnel() { return { desc: "", ip: null, mask: null, shutdown: false, tunnel: true, src: null, dst: null, mode: "gre", prot: null, nat: null, aclIn: null, aclOut: null }; }
/* "tu0", "tunnel 0", "Tunnel0" → "Tunnel0" */
export function tunName(tokens, i) {
  const t = (tokens[i] || "").toLowerCase(), m = /^(tu|tun|tunn|tunne|tunnel)(\d+)?$/.exec(t); if (!m) return null;
  let num = m[2], used = 1; if (num == null) { num = tokens[i + 1]; used = 2; }
  if (num == null) return { err: "incomplete", used: used };
  if (!/^\d+$/.test(num) || +num > 2147483647) return { err: "invalid", used: used };
  return { name: "Tunnel" + (+num), used: used };
}
/* ISAKMP policies: what a new one starts as (the defaults this kind of router gives), and the words each setting takes */
export function newPolicy(n) { return { n: n, encr: "des", hash: "sha", auth: "rsa-sig", group: 1, life: 86400 }; }
export const ENCR_WORDS = { "des": "DES - Data Encryption Standard (56 bit keys).", "3des": "Three key triple DES", "aes": "AES - Advanced Encryption Standard.", "aes 192": "AES - Advanced Encryption Standard.", "aes 256": "AES - Advanced Encryption Standard." };
export const ENCR_TEXT = { "des": "DES - Data Encryption Standard (56 bit keys).", "3des": "Three key triple DES", "aes": "AES - Advanced Encryption Standard (128 bit keys).", "aes 192": "AES - Advanced Encryption Standard (192 bit keys).", "aes 256": "AES - Advanced Encryption Standard (256 bit keys)." };
export const HASH_TEXT = { "sha": "Secure Hash Standard", "sha256": "Secure Hash Standard 2 (256 bit)", "sha384": "Secure Hash Standard 2 (384 bit)", "md5": "Message Digest 5" };
export const AUTH_TEXT = { "pre-share": "Pre-Shared Key", "rsa-sig": "Rivest-Shamir-Adleman Signature" };
export const GROUP_TEXT = { 1: "#1 (768 bit)", 2: "#2 (1024 bit)", 5: "#5 (1536 bit)", 14: "#14 (2048 bit)", 15: "#15 (3072 bit)", 19: "#19 (256 bit elliptic curve)", 20: "#20 (384 bit elliptic curve)", 24: "#24 (2048 bit, 256 bit subgroup)" };
const sortN = function (o) { return Object.keys(o || {}).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return o[k]; }); };
/* phase 1: the responder takes the first of its own policies (lowest number first) that matches one the initiator offers, setting by
   setting; the lifetime needn't match (the shorter is used). null: no proposal chosen */
export function ikeMatch(A, B) {
  const pa = sortN(A && A.isakmp && A.isakmp.policies), pb = sortN(B && B.isakmp && B.isakmp.policies);
  for (const b of pb) for (const a of pa) if (a.encr === b.encr && a.hash === b.hash && a.auth === b.auth && a.group === b.group) return { a: a, b: b };
  return null;
}
/* the pre-shared key a router keeps for one peer's address */
export function keyFor(r, ip) { return (r && r.isakmp && r.isakmp.keys && r.isakmp.keys[ip]) || null; }
/* a transform set from its words: "esp-aes 256 esp-sha256-hmac" → { esp: "esp-aes 256", auth: "esp-sha256-hmac", mode: "tunnel" }; null if not valid */
export const ESP_ENC = ["esp-aes", "esp-3des", "esp-des", "esp-null", "esp-gcm"], ESP_AUTH = ["esp-sha-hmac", "esp-sha256-hmac", "esp-sha384-hmac", "esp-md5-hmac"];
export function parseTransforms(a) {
  const t = { esp: null, auth: null, mode: "tunnel" };
  for (let i = 0; i < a.length; i++) {
    const w = a[i].toLowerCase();
    if (ESP_ENC.indexOf(w) >= 0) { if (t.esp) return null; let k = w; if ((w === "esp-aes" || w === "esp-gcm") && /^(128|192|256)$/.test(a[i + 1] || "")) { k = w + " " + a[i + 1]; i++; } else if (w === "esp-aes" || w === "esp-gcm") k = w + " 128"; t.esp = k; continue; }
    if (ESP_AUTH.indexOf(w) >= 0) { if (t.auth) return null; t.auth = w; continue; }
    return null;
  }
  return t.esp || t.auth ? t : null;
}
export function transformText(t) { return [t.esp ? t.esp.replace(/^esp-aes 128$/, "esp-aes") : null, t.auth].filter(Boolean).join(" "); }
/* the transform set a tunnel's IPsec profile names, or why there isn't one */
export function profileTs(r, prof) {
  const P = r && r.ipsecProfiles && r.ipsecProfiles[prof]; if (!P) return { why: "no-profile" };
  const T = P.ts && r.transformSets && r.transformSets[P.ts]; if (!T) return { why: "no-ts", profile: P };
  return { ts: T, profile: P };
}
/* phase 2: the two ends' transform sets agree (encryption, integrity, mode) */
export function tsMatch(a, b) { return !!a && !!b && a.esp === b.esp && a.auth === b.auth && (a.mode || "tunnel") === (b.mode || "tunnel"); }
/* the IPsec SA's spi for one direction, steady for a pair of addresses */
export function spiOf(a, b) { let h = 2166136261; const s = a + ">" + b; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; }
