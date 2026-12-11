/* The hands-on proof pilot (7 December 2026): the command log behind a technician's report, and the report the lab fills in from a solved
   ticket or a finished work order. Every command is kept in order with where it was typed; a password is typed and replayed like any
   line but never shown; a ticket's proof is the action that proved it; progress saved before the log was stamped is stamped as it
   replays. No password from the records may appear anywhere in a report. */
import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../js/tickets/engine.js";
import * as B from "../js/build/engine.js";
import { CAMPUS_TICKETS } from "../js/tickets/campus.js";
import { ENTERPRISE_TICKETS } from "../js/tickets/enterprise.js";
import { OFFICE_JOBS } from "../js/build/office.js";
import { LEVELS } from "../js/desk/levels.js";
import { ticketReport, jobReport } from "../js/proof/report.js";
import { redactLine, knownSecrets } from "../js/proof/log.js";

const on = (dev) => (line, text) => (text === undefined ? { t: "cmd", dev: dev, line: line } : { t: "cmd", dev: dev, line: line, text: text });
/* every password and passphrase a plan holds, wherever it sits */
const secretsOf = (p) => { const out = []; const walk = (o, k) => { if (o == null) return; if (typeof o === "string") { if (/secret|console|pw|pass|key/i.test(k || "") && o.length >= 4) out.push(o); return; } if (typeof o === "object") for (const kk of Object.keys(o)) walk(o[kk], kk); }; walk(p, ""); return out; };
const noSecrets = (rep, p, what) => { const s = JSON.stringify(rep); for (const x of secretsOf(p)) assert.ok(s.indexOf(x) < 0, what + ": the report carries a password from the records (" + x.length + " characters)"); };

const CP01 = CAMPUS_TICKETS.find((d) => d.id === "CP-01");
/* CP-01 solved through the desk as a student would: ipconfig on the dead PC, SSH from another desk, the port shut and opened, the ping */
const solve01 = (T) => { const v = T.v, p = v.plan, o = CP01.other(v), ip = p.sw[v.sw].ip, f = on(o), d = on(v.dev);
  return [d("ipconfig"), f("ssh " + p.user + "@" + ip), f(p.userPw), f("enable"), f(p.secret), f("show interfaces status"), f("show port-security interface gi0/" + v.port),
    f("configure terminal"), f("interface gi0/" + v.port), f("shutdown"), f("no shutdown"), f("end"), f("exit"), d("ping 8.8.8.8")]; };

test("a solved campus ticket's report: the complaint, the notebook, every command in order with where it was typed, the fix and the ping that proved it; the two passwords typed over SSH never shown", () => {
  const T = E.open(CP01, 11), v = T.v;
  assert.equal(ticketReport(T, LEVELS[3]), null, "nothing to report before it's solved");
  for (const a of solve01(T)) E.act(T, a);
  E.guess(T, "right"); assert.equal(T.solved, true, "solved");
  const R = ticketReport(T, LEVELS[3]);
  assert.equal(R.kind, "ticket"); assert.equal(R.id, "CP-01"); assert.equal(R.stamp, "Simulated lab"); assert.deepEqual(R.level, { n: 4, name: "Campus" });
  assert.equal(R.complaint, CP01.brief(v, T.sim).quote, "the complaint is the ticket's own");
  assert.deepEqual(R.evidence, T.evidence.map((e) => e.text), "what the commands showed is the notebook, in the order found");
  assert.ok(R.evidence.length >= 3, "the notebook has the evidence: " + R.evidence.length);
  assert.equal(R.steps.length, 14, "every command, in order");
  assert.deepEqual(R.steps.map((s) => s.line), ["ipconfig", "ssh " + v.plan.user + "@" + v.plan.sw[v.sw].ip, null, "enable", null, "show interfaces status", "show port-security interface gi0/" + v.port, "configure terminal", "interface gi0/" + v.port, "shutdown", "no shutdown", "end", "exit", "ping 8.8.8.8"]);
  assert.equal(R.steps[2].said, "A password, typed and never recorded"); assert.equal(R.steps[4].said, "A password, typed and never recorded");
  assert.equal(R.steps[0].where, T.sim.d[v.dev].label, "typed at the dead PC itself");
  assert.match(R.steps[5].where, new RegExp("^" + v.plan.sw[v.sw].host + ", over SSH from "), "typed on the switch, over SSH: " + R.steps[5].where);
  assert.equal(R.proof.line, "ping 8.8.8.8", "the check that proved it"); assert.equal(R.proof.where, T.sim.d[v.dev].label); assert.equal(R.proof.what, CP01.proofText);
  assert.equal(R.fix, CP01.summary(v).fix);
  noSecrets(R, v.plan, "CP-01");
  assert.ok(!/wrong|rung|hint/i.test(JSON.stringify({ k: Object.keys(R) })), "nothing about hints or wrong picks");
});

test("progress saved before the log was stamped: replayed, its passwords are found and hidden all the same, and the proof is kept", () => {
  const T = E.open(CP01, 11); for (const a of solve01(T)) E.act(T, a); E.guess(T, "right");
  const saved = JSON.parse(JSON.stringify(E.save(T)));
  for (const a of saved.net) { delete a.at; delete a.secret; }   /* as a student's browser kept it before the pilot */
  const R = E.restore(CP01, saved);
  assert.equal(R.solved, true); assert.equal(R.proofAt, T.proofAt, "the proof's place is saved");
  const rep = ticketReport(R, LEVELS[3]);
  assert.deepEqual(rep.steps.map((s) => s.line), ticketReport(T, LEVELS[3]).steps.map((s) => s.line), "the same report");
  noSecrets(rep, R.v.plan, "CP-01 restored");
});

test("a finished office work order's report: the client's words, every line met, the console's passwords never shown", () => {
  const def = OFFICE_JOBS.find((d) => d.id === "SO-J1"), J = B.open(def, 5005);
  assert.equal(jobReport(J, LEVELS[1]), null, "nothing to report before it's done");
  for (const a of def.solve(J.v, J.sim)) B.act(J, a);
  B.check(J); assert.equal(J.done, true, "done");
  const R = jobReport(J, LEVELS[1]);
  assert.equal(R.kind, "job"); assert.equal(R.id, "SO-J1"); assert.deepEqual(R.level, { n: 2, name: "Small office" });
  assert.equal(R.complaint, def.brief(J.v, J.sim).quote);
  assert.equal(R.lines.length, def.reqs.length); assert.ok(R.lines.every((l) => l.ok), "every line met");
  const typed = R.steps.filter((s) => s.line != null || s.said);
  assert.ok(typed.length >= 6, "the commands are there: " + typed.length);
  const hid = R.steps.filter((s) => s.said === "The password in it is never recorded").map((s) => s.line);
  assert.ok(hid.indexOf("enable secret ********") >= 0 && hid.indexOf("password ********") >= 0, "the passwords set in configuration lines hidden, the lines kept: " + hid.join(" | "));
  assert.ok(!R.steps.some((s) => s.line === ""), "Enter pressed on its own isn't a step");
  assert.ok(R.steps.every((s) => s.where), "every step says where it was done: " + JSON.stringify(R.steps.filter((s) => !s.where)));
  assert.ok(R.steps.some((s) => /^Laid a cable from its USB-C to the managed switch's CONSOLE$/.test(s.said || "")), "the console cable laid, said by its ends: " + R.steps.map((s) => s.said).filter(Boolean).join(" | "));
  assert.ok(R.steps.some((s) => /, over the console cable from /.test(s.where)), "typed on the switch over the console cable: " + R.steps.map((s) => s.where).join(" | "));
  noSecrets(R, J.v.plan, "SO-J1");
});

test("an enterprise ticket with sudo and a file saved in nano: the sudo password hidden, the file's contents never in the report", () => {
  const EN06 = ENTERPRISE_TICKETS.find((d) => d.id === "EN-06");
  let s = 6100; const T = (() => { for (;; s += 7919) { const X = E.open(EN06, s); if (X.v.kind === "nosub") return X; } })();
  const S = T.v.plan.srv, f = on("sd1"), conf = "/etc/dhcp/dhcpd.conf", text = T.sim.d.fsrv.lx.files[conf].text + "\n" + T.v.block0;
  for (const a of [f("ssh " + S.user + "@" + S.fsrv.ip), f(S.pw), f("sudo nano " + conf), f(S.pw), f("^O", text), f("^X"), f("sudo systemctl restart isc-dhcp-server"), f("exit"), on("bpc1")("ipconfig /renew"), on("bpc2")("ipconfig /renew"), on("bpc2")("ping -n 2 " + T.v.fs)]) E.act(T, a);
  E.guess(T, "right"); assert.equal(T.solved, true, "solved (" + T.v.kind + ")");
  const R = ticketReport(T, LEVELS[4]);
  assert.equal(R.steps.filter((x) => x.said === "A password, typed and never recorded").length, 2, "the SSH login's and sudo's passwords both hidden");
  assert.ok(R.steps.some((x) => x.said === "Saved the file in nano"), "the save said in words");
  assert.ok(JSON.stringify(R).indexOf(T.v.block0.trim().split("\n")[1] || "subnet") < 0, "the file's contents aren't in the report");
  assert.ok(R.steps.some((x) => /, over SSH from /.test(x.where) && x.line === "sudo systemctl restart isc-dhcp-server"), "typed on the server over SSH");
  noSecrets(R, T.v.plan, "EN-06");
});

test("a secret typed inside a command line is hidden by the command's shape, abbreviations too; the rest of the line is kept", () => {
  const none = new Set();
  const cases = [
    ["enable secret Closet-Key9", "enable secret ********"], ["ena sec 5 $1$Rk3T$abc", "ena sec 5 ********"], ["password Closet42!", "password ********"],
    ["pass 7 0822455D0A16", "pass 7 ********"], ["username tech password Tech-Pw1 privilege 15", "username tech password ******** privilege 15"],
    ["username admin privilege 15 secret 0 My Pass", "username admin privilege 15 secret 0 ******** ********"],
    ["snmp-server user netmon NETMON v3 auth sha AuthPass1 priv aes 128 PrivPass2", "snmp-server user netmon NETMON v3 auth sha ******** priv aes 128 ********"],
    ["snmp-server community public RO", "snmp-server community ******** RO"], ["crypto isakmp key 0 Kx-9 address 203.0.113.9", "crypto isakmp key 0 ******** address 203.0.113.9"],
    ["ikev1 pre-shared-key Kx-9", "ikev1 pre-shared-key ********"], ["neighbor 203.0.113.1 password BgpKey7", "neighbor 203.0.113.1 password ********"],
    ["standby 10 authentication md5 key-string Hs-Key", "standby 10 authentication md5 key-string ********"], ["ip ospf message-digest-key 1 md5 Ospf-K", "ip ospf message-digest-key 1 md5 ********"],
    ["snmpget -v3 -l authPriv -u netmon -a SHA -A AuthPass1 -x AES -X PrivPass2 10.1.1.1 sysName.0", "snmpget -v3 -l authPriv -u netmon -a SHA -A ******** -x AES -X ******** 10.1.1.1 sysName.0"],
    ["sudo snmpwalk -v2c -c public 10.1.1.1", "sudo snmpwalk -v2c -c ******** 10.1.1.1"]];
  for (const [l, want] of cases) assert.equal(redactLine(l, none).line, want, l);
  for (const l of ["ping -c 4 10.1.1.1", "passive-interface default", "pass default", "crypto key generate rsa modulus 2048", "authentication pre-share", "no enable secret",
    "service password-encryption", "show running-config | include secret", "do show ip interface brief", "security-level 0", "login local"])
    assert.equal(redactLine(l, none).line, l, "nothing secret in: " + l);
  assert.equal(redactLine("echo Zz9!word", new Set(["Zz9!word"])).line, "echo ********", "a token equal to a secret the network holds is hidden anywhere");
  assert.ok(knownSecrets({ plan: { console: "Con0!Desk9", secret: "Closet-Key9", user: "officeit" } }).has("Con0!Desk9"), "the console password is a secret");
  assert.ok(!knownSecrets({ plan: { user: "officeit", hostname: "CP-CLOSET-SW1" } }).size, "a user name or host name isn't");
  assert.ok(!knownSecrets({}, { ap: { ifaces: [{ name: "Ethernet" }] }, pw: { label: "Desk PC" } }).size, "a device's id is a name, not a field: the access point is \"ap\"");
});

/* Step 3: resume lines matched to the owner's Network+ objectives word for word, only what's finished claimed, always "simulated lab"; the
   interview card built from a report, never a password */
import fs from "node:fs";
import { NETPLUS, WORK, SETTING, resumeFor, resumeText, interviewCard } from "../js/proof/resume.js";
test("resume lines: every item named is in the owner's Network+ list, every work order has a line, only finished work is claimed", () => {
  const doc = fs.readFileSync(new URL("../tools/objectives-netplus-2026-12-07.md", import.meta.url), "utf8");
  for (const d of Object.keys(NETPLUS)) { assert.ok(doc.indexOf("### **" + d + " (") >= 0, "the domain " + d + " is the doc's"); for (const it of NETPLUS[d]) assert.ok(doc.indexOf("**" + it + ":**") >= 0, it + " is an item in the doc"); }
  const docItems = (doc.match(/\*\*([^*:]+):\*\*/g) || []).map((m) => m.slice(2, -3)); assert.equal(docItems.length, Object.values(NETPLUS).flat().length, "every item in the doc is in the list, no more, no fewer");
  for (const L of LEVELS) for (const id of L.jobs) { assert.ok(WORK[id], id + " has a resume line"); for (const o of WORK[id][1]) { assert.ok(o.domain && NETPLUS[o.domain].indexOf(o.item) >= 0, id + ": " + o.item + " is one of the doc's items"); if (o.what) { const line = doc.split("\n").find((l) => l.indexOf("**" + o.item + ":**") >= 0); o.what.split(/,\s*/).forEach((w) => assert.ok(line.toLowerCase().indexOf(w.replace(/\s*\(.*$/, "").toLowerCase()) >= 0, id + ": \"" + w + "\" is named under " + o.item)); } } }
  for (const n of [1, 2, 3, 4, 5]) assert.ok(SETTING[n]);
  assert.deepEqual(resumeFor(LEVELS, { t: {}, j: {} }), [], "nothing finished, nothing claimed");
  const R = resumeFor(LEVELS, { t: { "SB-01": 1, "SB-02": 2 }, j: { "SB-J1": 1, "SB-J2": 1 } });
  assert.equal(R.length, 1); assert.equal(R[0].level, 3); assert.match(R[0].heading, /\(simulated lab\), Level 3: Small business/);
  assert.equal(R[0].bullets.length, 3, "two work orders and the faults fixed"); assert.match(R[0].bullets[2].text, /^Diagnosed and fixed 2 simulated network faults/);
  const txt = resumeText(R); assert.match(txt, /^HANDS-ON LAB TRAINING\n/); assert.ok(!/SB-J3|guest Wi-Fi on its own VLAN/.test(txt), "a work order not finished isn't claimed");
});
test("the interview card: situation, task, action and result from a solved ticket's report and the student's own words, no password", () => {
  const T = E.open(CP01, 11); for (const a of solve01(T)) E.act(T, a); E.guess(T, "right");
  const R = ticketReport(T, LEVELS[3]), C = interviewCard(R, { cause: "The port allows one device and remembers the PC", explain: "Your sockets are locked to the computer at each desk" });
  assert.equal(C.question, "Tell me about a time you fixed something.");
  assert.match(C.situation, /^In a simulated lab \(The E4 Mafia Network, Level 4: Campus\), a ticket came in: the finance PC/);
  assert.match(C.action, /The cause, in my words: The port allows one device and remembers the PC\./); assert.match(C.result, /^I proved it with ping 8\.8\.8\.8/);
  assert.match(C.result, /How I explained it to the customer: Your sockets are locked/);
  noSecrets(C, T.v.plan, "CP-01's interview card");
  assert.equal(interviewCard(null), null); assert.ok(!/in my words/.test(interviewCard(R, {}).action), "no cause of their own written, none put in their mouth");
});

/* Step 4: the certificate's code, its fingerprint (code and name together, never the name alone), the tier only from the verify list, and
   LinkedIn's link as LinkedIn documents it */
import crypto from "node:crypto";
import { normName, normCode, newCode, parseCode, prettyCode, fingerprintText, fingerprint, issue, lookUp, levelDay, linkedInUrl, certTitle, VERIFY_URL, ISSUER } from "../js/proof/cert.js";
test("certificate codes and the verify fingerprint", async () => {
  const fixed = (n) => Uint8Array.from({ length: n }, (_, i) => i * 37 + 5);
  const code = newCode(4, fixed);
  assert.match(code, /^CWP-E4-L4-[A-HJKMNP-TV-Z2-9]{4}-[A-HJKMNP-TV-Z2-9]{4}$/, "the approved form, no letters to misread: " + code);
  assert.deepEqual(parseCode(code), { level: 4 }); assert.deepEqual(parseCode(code.toLowerCase().replace(/-/g, " ")), { level: 4 }, "case, dashes and spaces don't matter");
  assert.equal(parseCode("CWP-E4-L6-AAAA-AAAA"), null, "no Level 6"); assert.equal(parseCode("CWP-E4-L4-AAAA-AAA"), null, "too short"); assert.equal(parseCode("CWP-E4-L4-IIII-0000"), null, "letters that aren't used");
  assert.equal(prettyCode(normCode(code)), code);
  assert.equal(normName("  Sample   STUDENT "), "sample student");
  assert.equal(fingerprintText(code, " Sample Student"), "cwp-verify-v1|" + normCode(code) + "|sample student");
  assert.equal(await fingerprint(code, "Sample Student"), crypto.createHash("sha256").update(fingerprintText(code, "Sample Student")).digest("hex"), "SHA-256 of the code and the name together");
  const r = await issue({ name: "Sample Student", level: 4, tier: "V", date: "2026-12-07" }, fixed);
  assert.equal(r.code, code); assert.deepEqual(Object.keys(r.entry).sort(), ["date", "f", "lab", "level", "tier"]);
  assert.ok(!/sample|student/i.test(JSON.stringify(r.entry)), "the verify line never holds the name");
  assert.deepEqual(await lookUp([r.entry], code.toLowerCase(), "sample  student"), r.entry, "found however the code and name are typed");
  assert.equal(await lookUp([r.entry], code, "Sample Studnet"), null, "a name spelled wrong finds nothing");
  assert.equal(await lookUp([r.entry], newCode(4, (n) => Uint8Array.from({ length: n }, () => 9)), "Sample Student"), null, "another code finds nothing");
  await assert.rejects(issue({ name: " ", level: 2, tier: "C", date: "2026-12-07" }, fixed), /name/);
  const L = LEVELS[1], on = {}; L.tickets.concat(L.jobs).forEach((id, i) => { on[id] = "2026-12-0" + (1 + (i % 5)); });
  assert.equal(levelDay(L, on, on), "2026-12-05", "the day its last piece was finished");
  delete on[L.jobs[0]]; assert.equal(levelDay(L, on, on), null, "a piece with no day: not recorded");
  const u = new URL(linkedInUrl({ title: certTitle(LEVELS[3]), code: code, date: "2026-12-07" }));
  assert.equal(u.origin + u.pathname, "https://www.linkedin.com/profile/add");
  assert.equal(u.searchParams.get("startTask"), "CERTIFICATION_NAME"); assert.equal(u.searchParams.get("name"), "The E4 Mafia Network, Level 4: Campus (simulated lab)");
  assert.equal(u.searchParams.get("organizationName"), ISSUER); assert.equal(u.searchParams.get("issueYear"), "2026"); assert.equal(u.searchParams.get("issueMonth"), "12");
  assert.equal(u.searchParams.get("certUrl"), VERIFY_URL + "#code=" + code); assert.equal(u.searchParams.get("certId"), code);
  assert.ok(!u.searchParams.has("organizationId"), "organizationName and organizationId aren't both sent");
});
/* The hub's verify page (Cyber-Warrior-Command-Center-2.0, verify.html) makes the same fingerprint in its own copy of these rules; its check
   (verify/verify-page.mjs) holds it to these same vectors, so the two can't drift apart without one of them failing. */
const VECTORS = [
  ["CWP-E4-L1-7QK3-M9TD", "Sample Student", "140f0433c562fecc9bcb99137fa2198f022b5dd2d3c3d903e7a505854f663e38"],
  ["cwp e4 l1 7qk3 m9td", "  sample   STUDENT ", "140f0433c562fecc9bcb99137fa2198f022b5dd2d3c3d903e7a505854f663e38"],
  ["CWP-E4-L4-ABCD-2345", "José Núñez", "824d3c4885f8cd2b081f1cf443f55d9298a8e14707465be2b2322a8d439c42ea"],
  ["CWP-E4-L4-ABCD-2345", "José Núñez", "824d3c4885f8cd2b081f1cf443f55d9298a8e14707465be2b2322a8d439c42ea"],
  ["CWP-E4-L5-ZZZZ-9999", "Ｓａｍ Lee", "d1b88530f97889b173f9a892ff7b02822e3737eccd073f5ff2175a6c33dd72f1"],
  ["CWP-E4-L2-HJKM-NPQR", "O'Brien-Smith", "e2475d418de06a161ec2d3f1734201fea8ca11ccbb2e9632740e8a72ab453e00"]
];
test("the verify fingerprint matches the vectors the hub's verify page is held to", async () => {
  for (const [c, n, f] of VECTORS) assert.equal(await fingerprint(c, n), f, c + " with " + JSON.stringify(n));
});
