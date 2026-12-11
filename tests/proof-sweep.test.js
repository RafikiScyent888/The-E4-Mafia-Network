/* The hands-on proof pilot (7 December 2026): every work order's own way through, reported, carries no password: not one from its records,
   nor one the network ended up holding. The work orders set passwords in configuration lines (enable secret, line passwords, SNMPv3
   passphrases, VPN keys), so this is where a report would leak one. One seed each; the levels' own tests cover the work orders themselves. */
import test from "node:test";
import assert from "node:assert/strict";
import * as B from "../js/build/engine.js";
import { JOBS } from "../js/build/jobs.js";
import { OFFICE_JOBS } from "../js/build/office.js";
import { BUSINESS_JOBS } from "../js/build/business.js";
import { CAMPUS_JOBS } from "../js/build/campus.js";
import { ENTERPRISE_JOBS } from "../js/build/enterprise.js";
import { LEVELS } from "../js/desk/levels.js";
import { jobReport } from "../js/proof/report.js";
import { knownSecrets } from "../js/proof/log.js";

const LISTS = [[JOBS, 0], [OFFICE_JOBS, 1], [BUSINESS_JOBS, 2], [CAMPUS_JOBS, 3], [ENTERPRISE_JOBS, 4]];
for (const [list, lv] of LISTS) for (const def of list) {
  if (typeof def.solve !== "function") continue;
  test(def.id + ": its report holds no password from its records or its network", () => {
    const J = B.open(def, 11);
    for (const a of def.solve(J.v, J.sim)) B.act(J, a);
    B.check(J);
    if (!J.done) return;   /* a solution that needs the page's own steps: the level's drive covers it */
    const R = jobReport(J, LEVELS[lv]), s = JSON.stringify(R.steps), known = knownSecrets(J.v, J.sim.d);
    for (const x of known) assert.ok(s.indexOf(x) < 0, def.id + ": a password held by the records or the network is in its steps (" + x.length + " characters)");
    assert.ok(R.steps.length > 0, "the steps are there");
  });
}
