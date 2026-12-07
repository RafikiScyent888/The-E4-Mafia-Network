/* A ticket saved, reloaded, worked on and saved again keeps everything done before the reload (found 7 December 2026, building the
   hands-on proof's command log): restore() replayed the saved actions but didn't keep them, so the next save held only what came after
   the reload, and a second reload lost the student's earlier work. Every level's tickets run on this engine. */
import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../js/tickets/engine.js";
import { HOME_TICKETS } from "../js/tickets/home.js";

const D = HOME_TICKETS.find((d) => d.id === "HOME-02");
const cmd = (line) => ({ t: "cmd", dev: "laptop", line: line });
const round = (T) => E.restore(D, JSON.parse(JSON.stringify(E.save(T))));

test("a ticket reloaded twice, with work between, holds every action and the same network as one never reloaded", () => {
  const acts = [cmd("ipconfig"), { t: "router", dev: "router", page: "lan", values: { dhcpOn: true } }, cmd("ipconfig /renew"), cmd("ping -n 2 8.8.8.8")];
  const A = E.open(D, 7); for (const a of acts) E.act(A, JSON.parse(JSON.stringify(a)));
  let B = E.open(D, 7); E.act(B, JSON.parse(JSON.stringify(acts[0]))); E.act(B, JSON.parse(JSON.stringify(acts[1])));
  B = round(B); assert.equal(B.net.length, 2, "after a reload the ticket still holds what was done before it");
  E.act(B, JSON.parse(JSON.stringify(acts[2]))); B = round(B);
  E.act(B, JSON.parse(JSON.stringify(acts[3]))); B = round(B);
  assert.equal(B.net.length, A.net.length, "every action kept across two reloads");
  assert.equal(JSON.stringify(B.sim.net), JSON.stringify(A.sim.net), "the same network as never reloaded");
  assert.equal(B.fixed, A.fixed, "fixed the same");
});
