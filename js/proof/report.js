/* The technician's report (the hands-on proof pilot, 7 December 2026): what the lab fills in from a solved ticket or a finished work
   order. The student adds their own two parts on the page (the root cause, and how they'd explain it to the customer); those, and their
   name, stay in their browser. What a report never carries: a password (the command log marks each one), hints used, wrong picks, time
   taken. Pure: no page code, so the tests check exactly what the page shows. */
import { stepsOf, whereOf, knownSecrets, redactLine } from "./log.js";

export const LAB = "The E4 Mafia Network";
export const STAMP = "Simulated lab";

/* a solved ticket: the complaint, what the commands showed (the notebook, in the order found), the commands in order, the fix, the check
   that proved it. Null until it's solved. */
export function ticketReport(T, level) {
  if (!T || !T.solved) return null;
  const D = T.def, v = T.v, sim = T.sim, S = D.summary ? D.summary(v, sim) : {};
  const a = T.proofAt != null ? T.net[T.proofAt] : null, known = knownSecrets(v, sim.d);
  return {
    kind: "ticket", lab: LAB, stamp: STAMP, id: D.id, title: D.title, level: level ? { n: level.n, name: level.name } : null,
    priority: D.priority || null, due: D.due || null,
    complaint: (D.brief(v, sim) || {}).quote || "",
    evidence: (T.evidence || []).map(function (e) { return e.text; }),
    steps: stepsOf(sim, T.net, known),
    fix: S.fix || "",
    proof: { what: D.proofText || "", where: a ? whereOf(sim, a) : null, line: a && a.t === "cmd" && !a.secret ? redactLine(a.line, known).line : null },
    result: "Fixed and proven"
  };
}

/* a finished work order: the client's words, every line of the order as the last check found it, the commands in order. Null until it's
   done. */
export function jobReport(J, level) {
  if (!J || !J.done) return null;
  const D = J.def, res = (J.last && J.last.res) || [], known = knownSecrets(J.v, J.sim.d);
  return {
    kind: "job", lab: LAB, stamp: STAMP, id: D.id, title: D.title, level: level ? { n: level.n, name: level.name } : null,
    complaint: D.brief ? ((D.brief(J.v, J.sim) || {}).quote || "") : "",
    lines: res.map(function (r) { return { text: r.text, ok: !!r.ok }; }),
    steps: stepsOf(J.sim, J.net, known),
    checks: J.checks || 0,
    result: "Every line of the work order met"
  };
}
